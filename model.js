// Pure rules of the roster app: dates, shift times, breaks and wages.
// No browser code here, so the tests can check every calculation.

export const WAGE = 18; // euro per hour; the same for everyone in the concept

/** Opening hours: Mon–Fri 17:00, Sat–Sun 16:00; the bar closes at 01:00, staff stay until 01:30. */
export const CLOSE_STAFF = "01:30";
export const OPENER_END = "22:00";
export const KITCHEN_START = "11:00";
export const KITCHEN_END = "23:00";

export const BREAKS = [0, 15, 30, 60]; // minutes; entered afterwards, at clock-out

// --- dates (always "YYYY-MM-DD" strings, computed in UTC so summer time never shifts a day) ---

const toUtc = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUtc = (ms) => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso, n) => fromUtc(toUtc(iso) + n * 86_400_000);
/** 0 = Monday … 6 = Sunday. */
export const weekday = (iso) => (new Date(toUtc(iso)).getUTCDay() + 6) % 7;
export const isWeekend = (iso) => weekday(iso) >= 4; // Fri, Sat, Sun: the busy days
export const mondayOf = (iso) => addDays(iso, -weekday(iso));
export const monthOf = (iso) => iso.slice(0, 7);
export const daysBetween = (from, to) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000);

export function localToday(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

// --- times ("HH:MM"; an end before the start is on the next day) ---

export const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};
export const fromMinutes = (total) => {
  const m = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Minutes between start and end; crosses midnight when the end is earlier than the start. */
export function spanMinutes(start, end) {
  const s = toMinutes(start);
  let e = toMinutes(end);
  if (e <= s) e += 1440;
  return e - s;
}

export const openingTime = (iso) => (weekday(iso) >= 5 ? "16:00" : "17:00");

/**
 * The shifts a day needs, by the restaurant's fixed rules:
 * floor: one opener 2 hours early (home at 22:00), one bar opener 30 minutes early,
 * on Fri–Sun one extra at opening time, the rest at opening time; all others until 01:30.
 * kitchen: 11:00 until 23:00 (Tim, 10 Dec 2026).
 */
export function dayTemplate(iso, { floor, kitchen }) {
  const open = toMinutes(openingTime(iso));
  const slots = [];
  if (floor >= 1) slots.push({ dept: "floor", role: "opener", start: fromMinutes(open - 120), end: OPENER_END });
  if (floor >= 2) slots.push({ dept: "floor", role: "bar", start: fromMinutes(open - 30), end: CLOSE_STAFF });
  let rest = floor - slots.length;
  if (isWeekend(iso) && rest > 0) {
    slots.push({ dept: "floor", role: "extra", start: fromMinutes(open), end: CLOSE_STAFF });
    rest--;
  }
  for (let i = 0; i < rest; i++) slots.push({ dept: "floor", role: "floor", start: fromMinutes(open), end: CLOSE_STAFF });
  for (let i = 0; i < kitchen; i++) slots.push({ dept: "kitchen", role: "kitchen", start: KITCHEN_START, end: KITCHEN_END });
  return slots;
}

/** How many people a day needs: [min, max] per department (the manager can change these). */
export const STAFFING = {
  kitchen: { weekday: [2, 2], weekend: [3, 3] },
  // Fri and Sat 8 (Tim); Sunday 4–5 is still an assumption.
  floor: { 0: [2, 3], 1: [2, 3], 2: [2, 3], 3: [3, 4], 4: [8, 8], 5: [8, 8], 6: [4, 5] },
};

export function staffingFor(iso) {
  const day = weekday(iso);
  return {
    kitchen: STAFFING.kitchen[isWeekend(iso) ? "weekend" : "weekday"],
    floor: STAFFING.floor[day],
  };
}

/**
 * Public holidays on a fixed date, as a reminder on the schedule; the manager decides whether Bilboa
 * is closed or busy (Easter and Whitsun move each year and are not in this list).
 */
export const FIXED_HOLIDAYS = ["01-01", "04-27", "12-25", "12-26", "12-31"];
export const isKnownHoliday = (iso) => FIXED_HOLIDAYS.includes(iso.slice(5));

// --- hours and money ---

/** Paid minutes of a clock record: clocked time minus the break the employee entered. */
export function paidMinutes(record) {
  if (!record.out) return 0; // still clocked in, or forgot to clock out
  return Math.max(0, spanMinutes(record.in, record.out) - (record.breakMin ?? 0));
}

export const plannedMinutes = (shift) => spanMinutes(shift.start, shift.end);

/** Euros, rounded to cents only at the end so totals add up. */
export const wageFor = (minutes, wage = WAGE) => Math.round((minutes / 60) * wage * 100) / 100;

/** Earnings of one employee in one month: approved and still waiting for approval, kept apart. */
export function earnedInMonth(records, empId, month, wage = WAGE) {
  let approved = 0;
  let pending = 0;
  for (const r of records) {
    if (r.empId !== empId || monthOf(r.date) !== month) continue;
    if (r.status === "approved") approved += paidMinutes(r);
    else pending += paidMinutes(r);
  }
  return {
    approvedMinutes: approved,
    pendingMinutes: pending,
    amount: wageFor(approved + pending, wage),
    approvedAmount: wageFor(approved, wage),
  };
}

/** Planned wage cost of a set of shifts (planned time, before breaks). */
export const plannedCost = (shifts, wage = WAGE) =>
  wageFor(shifts.reduce((sum, s) => sum + plannedMinutes(s), 0), wage);

export const formatHours = (minutes) => `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;

// --- employee side: availability, leave, swaps, corrections ---

/** The schedule is published two weeks ahead; availability is asked for the month after that. */
export const PUBLISHED_WEEKS = 2;
export function availabilityWindow(today) {
  const from = addDays(mondayOf(today), PUBLISHED_WEEKS * 7);
  return { from, to: addDays(from, 30) };
}
export const lastPublishedDay = (today) => addDays(mondayOf(today), PUBLISHED_WEEKS * 7 - 1);

/** Tapping a day cycles: not filled in → available → not available → not filled in. */
export const nextAvailability = (value) => (value === "yes" ? "no" : value === "no" ? undefined : "yes");

/** Approved leave on a date: such a day needs no availability and cannot be tapped (Daan, test round 2). */
export const onApprovedLeave = (leave, empId, date) =>
  leave.some((l) => l.empId === empId && l.status === "approved" && l.from <= date && date <= l.to);

/**
 * Mondays of the weeks that already have a published schedule. Same rule as `weekStatus` in planner.js
 * (a week with a real shift is published); kept here because planner.js imports this module.
 */
export const publishedMondays = (shifts) => new Set(shifts.map((s) => mondayOf(s.date)));

/**
 * One employee's availability window: all days, the approved-leave days, the days of an already published week
 * (fixed: the schedule stands, so an answer changes nothing; Sara, test round 3), and how many of the rest are
 * filled. Closed days and holidays stay normal days here (Tim, 11 Dec 2026): a day the manager does not plan is closed.
 */
export function availabilityDays(state, empId) {
  const win = availabilityWindow(state.today);
  const published = publishedMondays(state.shifts);
  const days = [];
  const leave = new Set();
  const fixed = new Set();
  let filled = 0;
  for (let d = win.from; d <= win.to; d = addDays(d, 1)) {
    days.push(d);
    // Leave first: on a leave day in a published week, "Verlof" tells more than "Vast".
    if (onApprovedLeave(state.leave, empId, d)) leave.add(d);
    else if (published.has(mondayOf(d))) fixed.add(d);
    else if (state.availability[`${empId}:${d}`]) filled++;
  }
  const total = days.length - leave.size - fixed.size;
  return { ...win, days, leave, fixed, filled, total, open: total - filled };
}

/** Days that can still be tapped: not on approved leave and not in a published week. */
export const canSetAvailability = (state, empId, date) => {
  const { days, leave, fixed } = availabilityDays(state, empId);
  return days.includes(date) && !leave.has(date) && !fixed.has(date);
};

/** "Lege dagen op ja": fills the open days only, never a day of approved leave or of a published week. Returns how many it filled. */
export function fillAvailability(state, empId, value = "yes") {
  const { days, leave, fixed } = availabilityDays(state, empId);
  let n = 0;
  for (const d of days) {
    const key = `${empId}:${d}`;
    if (leave.has(d) || fixed.has(d) || state.availability[key]) continue;
    state.availability[key] = value;
    n++;
  }
  return n;
}

// A leave day counts as 8 hours (Tim, 10 Dec 2026).
export const LEAVE_HOURS_PER_DAY = 8;
export const leaveHours = (from, to) => (daysBetween(from, to) + 1) * LEAVE_HOURS_PER_DAY;

/** Leave balance of a fixed-contract employee: approved and requested hours come off the total. */
export function leaveBalance(employee, leave) {
  const mine = leave.filter((l) => l.empId === employee.id);
  const sum = (status) => mine.filter((l) => l.status === status).reduce((h, l) => h + leaveHours(l.from, l.to), 0);
  const total = employee.leaveHours ?? 0;
  const approved = sum("approved");
  const pending = sum("pending");
  return { total, approved, pending, left: total - approved - pending };
}

/** Returns an error key, or null when the leave request is fine. */
export function checkLeave({ from, to }, today, balance) {
  if (!from || !to) return "missing";
  if (from <= today) return "past";
  if (to < from) return "order";
  if (balance && leaveHours(from, to) > balance.left) return "balance";
  return null;
}

/**
 * Colleagues who can take over a shift: same department, not already working that day,
 * and with the skill the role needs (opener or bar).
 */
export function swapCandidates(shift, employees, shifts) {
  const busy = new Set(shifts.filter((s) => s.date === shift.date).map((s) => s.empId));
  return employees.filter((e) =>
    e.dept === shift.dept && e.id !== shift.empId && !busy.has(e.id) &&
    (shift.role === "opener" || shift.role === "bar" ? e.skills.includes(shift.role) : true));
}

/** Only hours the manager has not approved yet can be corrected by the employee. */
export const canCorrect = (record) => record.status !== "approved";

/** Returns an error key, or null when the corrected times are plausible. */
export function checkCorrection({ in: inAt, out }) {
  if (!/^\d{2}:\d{2}$/.test(inAt ?? "") || !/^\d{2}:\d{2}$/.test(out ?? "")) return "missing";
  if (inAt === out) return "same";
  if (spanMinutes(inAt, out) > 14 * 60) return "long";
  return null;
}

// --- clock-in iPad (step 3) ---

export const PIN_LENGTH = 4;
/** After midnight a shift from yesterday is still running until this time (staff leave at 01:30). */
export const NIGHT_END = "06:00";

export function localTime(now = new Date()) {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

/** Time at work so far: unlike spanMinutes, the same start and end time means zero, not a full day. */
export const elapsedMinutes = (from, to) => (toMinutes(to) - toMinutes(from) + 1440) % 1440;

export const findByPin = (employees, pin) => employees.find((e) => e.pin === pin) ?? null;

/**
 * A PIN others could guess: one digit four times, a run up or down (1234, 9876), two pairs (1212, 1122),
 * a round number (1000, 4500) or a year (1950–2039). Sara's 1000 in test round 2 was all of that.
 */
export function isWeakPin(pin) {
  const d = [...pin].map(Number);
  const steps = new Set(d.slice(1).map((x, i) => x - d[i]));
  if (steps.size === 1 && [0, 1, -1].includes([...steps][0])) return true;
  if (pin.slice(0, 2) === pin.slice(2) || (d[0] === d[1] && d[2] === d[3])) return true;
  if (pin.endsWith("00")) return true;
  const year = Number(pin);
  return year >= 1950 && year <= 2039;
}

/** A random PIN that nobody else has and that is not easy to guess. */
export function newPin(employees, rand = Math.random) {
  const taken = new Set(employees.map((e) => e.pin));
  for (;;) {
    const pin = String(Math.floor(rand() * 10_000)).padStart(PIN_LENGTH, "0");
    if (!taken.has(pin) && !isWeakPin(pin)) return pin;
  }
}

/** A record without clock-out that started today, or yesterday while it is still night: the person is at work. */
export function isRunning(record, today, now) {
  if (record.out) return false;
  if (record.date === today) return true;
  return record.date === addDays(today, -1) && toMinutes(now) < toMinutes(NIGHT_END);
}

/** A record without clock-out that is no longer running: the employee forgot to clock out. */
export const isForgotten = (record, today, now) => !record.out && !isRunning(record, today, now);

export const runningRecord = (records, empId, today, now) =>
  records.findLast((r) => r.empId === empId && isRunning(r, today, now)) ?? null;

/** New clock record; linked to today's shift when there is one, so the manager sees unplanned work. */
export function clockIn({ records, shifts }, empId, today, now) {
  const shift = shifts.find((s) => s.empId === empId && s.date === today) ?? null;
  const record = {
    id: `r${records.length + 1}`, shiftId: shift?.id ?? null, empId, date: today,
    in: now, out: null, breakMin: 0, meal: false, status: "open", unplanned: !shift,
  };
  records.push(record);
  return { record, shift };
}

/** Clock-out: the break and the staff meal are entered afterwards; then the hours wait for the manager. */
export function clockOut(record, now, breakMin, meal) {
  if (!BREAKS.includes(breakMin)) throw new Error(`unknown break ${breakMin}`);
  Object.assign(record, { out: now, breakMin, meal: Boolean(meal), status: "pending" });
  return record;
}

// --- employee app: the three swipe screens ---

/** Own shifts from today until Sunday, and those of next week (weeks run Monday to Sunday). */
export function myWeeks(shifts, empId, today) {
  const nextMonday = addDays(mondayOf(today), 7);
  const mine = shifts.filter((s) => s.empId === empId && s.date >= today && s.date < addDays(nextMonday, 7))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  return { thisWeek: mine.filter((s) => s.date < nextMonday), nextWeek: mine.filter((s) => s.date >= nextMonday) };
}

// --- a new employee (Sara, test round 2: "only 'Nog geen diensten', no welcome") ---

/** Someone counts as new for four weeks after joining; demo staff from before have no join date. */
export const NEW_DAYS = 28;
export const isNewcomer = (employee, today) => Boolean(employee?.joined) && daysBetween(employee.joined, today) < NEW_DAYS;

/**
 * The welcome checklist of a new employee: PIN seen, availability filled in, first learning round, and the
 * first shift. The card shows while someone is new and either a step is open or the first shift is still ahead.
 */
export function onboarding(state, empId) {
  const e = state.employees.find((x) => x.id === empId);
  const { open } = availabilityDays(state, empId);
  const mine = state.shifts.filter((s) => s.empId === empId).sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  const worked = mine.some((s) => s.date < state.today);
  const steps = {
    pin: Boolean(state.onboarding?.[empId]?.pinSeen),
    // Once someone has worked, the window has moved on; the reminder under Messages takes over from here.
    availability: open === 0 || worked,
    learn: (state.learn?.[empId]?.rounds?.length ?? 0) > 0,
  };
  const first = mine.find((s) => s.date >= state.today) ?? null;
  const done = Object.values(steps).every(Boolean);
  return { show: isNewcomer(e, state.today) && (!done || !worked), steps, first: worked ? null : first, openDays: open };
}

/** How long a message about corrected hours stays under Messages. */
export const NOTICE_DAYS = 14;

/**
 * The Messages screen: what waits for the employee (action) and news about own requests (info).
 * The number on the tab is the length of action.
 */
export function inbox(state, empId, now) {
  const action = [];
  for (const r of state.records) {
    if (r.empId === empId && isForgotten(r, state.today, now)) action.push({ kind: "clockout", id: r.id, date: r.date });
  }
  for (const w of state.swaps) if (w.to === empId && w.status === "requested") action.push({ kind: "swap", id: w.id });
  const { open } = availabilityDays(state, empId);
  if (open) action.push({ kind: "availability", count: open });
  const info = [
    ...state.leave.filter((l) => l.empId === empId && l.status !== "cancelled" && l.to >= state.today)
      .map((l) => ({ kind: "leave", id: l.id, status: l.status })),
    ...state.swaps.filter((w) => w.from === empId && w.status !== "cancelled")
      .map((w) => ({ kind: "swap-out", id: w.id, status: w.status })),
    // Changes the manager made to a published shift; they stay until the day of that shift has passed.
    // Corrected hours stay for two weeks after the change.
    ...(state.notices ?? []).filter((n) => n.empId === empId &&
      (n.shift ? n.shift.date >= state.today : addDays(n.at, NOTICE_DAYS) >= state.today)).reverse()
      .map((n) => ({ kind: "notice", id: n.id })),
  ];
  return { action, info };
}
