// Manager rules (step 4): learning from past schedules, the schedule suggestion, staffing warnings,
// approving hours, requests and the payroll batch. No browser code, so the tests check every rule.

import {
  BREAKS, WAGE, addDays, checkCorrection, daysBetween, dayTemplate, isKnownHoliday, newPin, mondayOf, monthOf, paidMinutes, plannedMinutes, spanMinutes, staffingFor,
  toMinutes, wageFor, weekday, isForgotten,
} from "./model.js?v=5770383364";

/** The suggestion learns from the last 13 weeks (about three months) of schedules. */
export const HISTORY_WEEKS = 13;
/** Clocked time that differs more than this from the plan gets a flag for the manager. */
export const DIFF_FLAG_MIN = 15;

/** ISO week number, as Dutch staff say it ("week 51"). */
export function isoWeek(iso) {
  const thursday = addDays(mondayOf(iso), 3);
  const jan4 = `${thursday.slice(0, 4)}-01-04`;
  return Math.round((Date.parse(mondayOf(thursday)) - Date.parse(mondayOf(jan4))) / 604_800_000) + 1;
}

export const weekDays = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

// --- learning from the past schedules ---

/**
 * What the past schedules say: per employee on which weekdays and in which roles the manager
 * puts them, and at most how many shifts a week; per weekday how many floor staff are usual.
 */
export function learnHabits(shifts, before, weeks = HISTORY_WEEKS) {
  const from = addDays(mondayOf(before), -weeks * 7);
  const past = shifts.filter((s) => s.empId && s.date >= from && s.date < before);
  const habits = {};
  const perWeek = {};
  const floorPerDay = {};
  for (const s of past) {
    const h = (habits[s.empId] ??= { total: 0, days: [0, 0, 0, 0, 0, 0, 0], roles: {}, maxPerWeek: 0, first: s.date });
    h.total++;
    if (s.date < h.first) h.first = s.date;
    h.days[weekday(s.date)]++;
    h.roles[s.role] = (h.roles[s.role] ?? 0) + 1;
    const key = `${s.empId}|${mondayOf(s.date)}`;
    perWeek[key] = (perWeek[key] ?? 0) + 1;
    if (s.dept === "floor") floorPerDay[s.date] = (floorPerDay[s.date] ?? 0) + 1;
  }
  for (const [key, n] of Object.entries(perWeek)) {
    const h = habits[key.split("|")[0]];
    h.maxPerWeek = Math.max(h.maxPerWeek, n);
  }
  // Weeks the app has known someone: a colleague who joined a month ago is not compared over three months.
  for (const h of Object.values(habits)) h.weeks = Math.min(weeks, Math.max(1, Math.ceil(daysBetween(mondayOf(h.first), before) / 7)));
  const sums = Array.from({ length: 7 }, () => ({ n: 0, days: 0 }));
  for (const [date, n] of Object.entries(floorPerDay)) {
    sums[weekday(date)].n += n;
    sums[weekday(date)].days++;
  }
  return { habits, floorSize: sums.map((x) => (x.days ? x.n / x.days : null)), shiftCount: past.length, weeks, from };
}

// --- closed days and holidays (Anouk, test rounds 1 and 2: Christmas came out as a normal Friday) ---

/** The manager's mark on a date: { kind: "closed" } or { kind: "holiday", floor, kitchen }, or null. */
export const dayMark = (state, date) => state.days?.[date] ?? null;
export const isClosed = (state, date) => dayMark(state, date)?.kind === "closed";

/** Staffing of a day: nobody when closed, the manager's own numbers on a holiday, else the usual. */
export function staffingOn(date, mark) {
  if (mark?.kind === "closed") return { floor: [0, 0], kitchen: [0, 0] };
  if (mark?.kind === "holiday") return { floor: [mark.floor, mark.floor], kitchen: [mark.kitchen, mark.kitchen] };
  return staffingFor(date);
}

export const MAX_PER_DEPT = 12;

// --- who can work a slot ---

export const hasSkill = (employee, role) => (role === "opener" || role === "bar" ? employee.skills.includes(role) : true);

/** Approved or requested leave on that date keeps someone out of the suggestion. */
export const onLeave = (leave, empId, date) =>
  leave.some((l) => l.empId === empId && (l.status === "approved" || l.status === "pending") && l.from <= date && date <= l.to);

/** Why someone cannot simply be put on a date: null when they can. */
export function blocker(state, empId, date, shifts, ignoreId = null) {
  if (shifts.some((s) => s.date === date && s.empId === empId && s.id !== ignoreId)) return "busy";
  if (onLeave(state.leave, empId, date)) return "leave";
  const said = state.availability[`${empId}:${date}`];
  if (said === "no") return "unavailable";
  if (said !== "yes") return "unknown";
  return null;
}

// --- newcomers (Sara, test round 2: 1 shift in week 53, on New Year's Day, though she said yes to all 7 days) ---

/** Fewer past shifts than this and the suggestion cannot learn someone's habits yet. */
export const NEW_SHIFTS = 6;
const PLAIN = new Set(["floor", "extra", "kitchen"]);

/**
 * Days a newcomer gets in this week's suggestion: a fair number (the average of the department's colleagues,
 * at most the contract), on days they said yes, not on a holiday or closed day when other days are possible,
 * busy days first so there are colleagues to learn from.
 */
export function newcomerDays(monday, state, learned, employee) {
  const colleagues = Object.entries(learned.habits).filter(([id, h]) =>
    h.total >= NEW_SHIFTS && state.employees.find((e) => e.id === id)?.dept === employee.dept);
  const avg = colleagues.length ? colleagues.reduce((n, [, h]) => n + h.total, 0) / colleagues.length / learned.weeks : 2;
  const want = Math.max(1, Math.min(employee.contractMax ?? 3, Math.round(avg)));
  const holiday = (d) => dayMark(state, d)?.kind === "holiday" || isKnownHoliday(d);
  const plainSlots = (d) => staffingOn(d, dayMark(state, d))[employee.dept][0];
  const days = weekDays(monday)
    .filter((d) => !isClosed(state, d) && !blocker(state, employee.id, d, []) && plainSlots(d) > 0)
    .sort((a, b) => Number(holiday(a)) - Number(holiday(b)) || plainSlots(b) - plainSlots(a) || a.localeCompare(b));
  return days.slice(0, want);
}

/** At most this many shifts a week: the contract for newcomers, else what the history shows. */
const weekCap = (e, learned) => {
  const h = learned.habits[e.id];
  if (!h || h.total < NEW_SHIFTS) return e.contractMax ?? 3;
  return Math.max(1, Math.min(e.contractMax ?? Infinity, h.maxPerWeek));
};

// Scarce skills first, so the few openers and bar staff are not used up on plain floor shifts.
const ROLE_ORDER = { opener: 0, bar: 1, kitchen: 2, extra: 3, floor: 4 };

/**
 * A schedule suggestion for one week: the fixed day rules (opener, bar opener, weekend extra, 01:30),
 * filled with people who said yes, who are not on leave, and whom the manager usually puts on that
 * weekday and role. Slots nobody can fill stay open (empId null), so the manager sees them.
 */
export function suggestWeek(monday, state, learned) {
  const drafts = [];
  const weekCount = {};
  const reserved = {}; // newcomer id -> days set aside for them
  for (const e of state.employees) {
    const h = learned.habits[e.id];
    if (!h || h.total < NEW_SHIFTS) reserved[e.id] = new Set(newcomerDays(monday, state, learned, e));
  }
  for (const date of weekDays(monday)) {
    const mark = dayMark(state, date);
    if (mark?.kind === "closed") continue; // a closed day gets no shifts at all
    const need = staffingOn(date, mark);
    const [min, max] = need.floor;
    const usual = learned.floorSize[weekday(date)];
    const floor = mark ? min : Math.min(max, Math.max(min, Math.round(usual ?? min)));
    const slots = dayTemplate(date, { floor, kitchen: need.kitchen[0] })
      .map((slot, i) => ({ ...slot, i }))
      .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.i - b.i);
    const day = [];
    for (const { i, ...slot } of slots) {
      const pool = state.employees.filter((e) =>
        e.dept === slot.dept && hasSkill(e, slot.role) && !blocker(state, e.id, date, day) &&
        (weekCount[e.id] ?? 0) < weekCap(e, learned));
      const score = (e) => {
        // A newcomer goes first on a plain shift of a day set aside for them; on other days only when nobody else can.
        if (reserved[e.id]) return reserved[e.id].has(date) && PLAIN.has(slot.role) ? 100 : -1;
        const h = learned.habits[e.id];
        if (!h) return -1;
        return h.days[weekday(date)] / (h.weeks ?? learned.weeks) * 2 + (h.roles[slot.role] ?? 0) / h.total - (weekCount[e.id] ?? 0) * 0.3;
      };
      pool.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
      const chosen = pool[0] ?? null;
      if (chosen) weekCount[chosen.id] = (weekCount[chosen.id] ?? 0) + 1;
      day.push({
        id: `d-${date}-${i}`, date, empId: chosen?.id ?? null, ...slot,
        why: chosen ? learned.habits[chosen.id]?.days[weekday(date)] ?? 0 : 0,
        ...(chosen && reserved[chosen.id]?.has(date) ? { fresh: true } : {}),
      });
    }
    drafts.push(...day.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true })));
  }
  return drafts;
}

/** A shift added by hand: the usual times for that department and day. */
export function extraSlot(date, dept, existing) {
  // The last slot of a full template is a plain shift at the usual time (floor at opening, kitchen 11:00).
  const plain = dayTemplate(date, dept === "floor" ? { floor: 9, kitchen: 0 } : { floor: 0, kitchen: 1 })
    .filter((s) => s.dept === dept).at(-1);
  let n = existing.length;
  while (existing.some((s) => s.id === `d-${date}-x${n}`)) n++;
  return { id: `d-${date}-x${n}`, date, empId: null, ...plain, why: 0 };
}

// --- staffing warnings and wage costs ---

/**
 * What is wrong on a day: too few people, no opener, no bar opener, someone twice, open slots.
 * A closed day has no warnings, unless shifts are still on it; a holiday uses the manager's own numbers.
 */
export function dayWarnings(date, shifts, mark = null) {
  const day = shifts.filter((s) => s.date === date);
  const filled = day.filter((s) => s.empId);
  if (mark?.kind === "closed") return filled.length ? [{ kind: "closed", count: filled.length }] : [];
  const need = staffingOn(date, mark);
  const out = [];
  for (const dept of ["floor", "kitchen"]) {
    const have = filled.filter((s) => s.dept === dept).length;
    if (have < need[dept][0]) out.push({ kind: "short", dept, have, need: need[dept][0] });
    // Only on a holiday: the manager chose a lower number, and a week published before still has the usual crowd.
    if (mark?.kind === "holiday" && have > need[dept][1]) out.push({ kind: "over", dept, have, need: need[dept][1] });
  }
  if (need.floor[0] >= 1 && !filled.some((s) => s.role === "opener")) out.push({ kind: "opener" });
  if (need.floor[0] >= 2 && !filled.some((s) => s.role === "bar")) out.push({ kind: "bar" });
  const seen = new Set();
  for (const s of filled) {
    if (seen.has(s.empId)) out.push({ kind: "double", empId: s.empId });
    seen.add(s.empId);
  }
  const open = day.length - filled.length;
  if (open) out.push({ kind: "open", count: open });
  return out;
}

/** Planned wage cost (planned time, before breaks) of the filled shifts. */
export function costOf(shifts, employees) {
  const wage = (id) => employees.find((e) => e.id === id)?.wage ?? WAGE;
  let minutes = 0;
  let amount = 0;
  for (const s of shifts) {
    if (!s.empId) continue;
    minutes += plannedMinutes(s);
    amount += (plannedMinutes(s) / 60) * wage(s.empId);
  }
  return { minutes, amount: Math.round(amount * 100) / 100 };
}

/** Published (employees see it), draft (only the manager sees it) or empty. */
export function weekStatus(state, monday) {
  const end = addDays(monday, 6);
  const inWeek = (s) => s.date >= monday && s.date <= end;
  if (state.shifts.some(inWeek)) return "published";
  if (state.drafts.some(inWeek)) return "draft";
  return "empty";
}

/** Publishing: filled draft shifts become real shifts; open slots are left out. */
export function publishWeek(state, monday) {
  const end = addDays(monday, 6);
  const week = state.drafts.filter((s) => s.date >= monday && s.date <= end);
  const first = Number(nextShiftId(state).slice(1));
  const added = week.filter((s) => s.empId).map(({ why, fresh, ...s }, i) => ({ ...s, id: `s${first + i}` }));
  state.shifts.push(...added);
  state.drafts = state.drafts.filter((s) => !week.includes(s));
  return added.length;
}

// Ids are counted from the highest one, not the list length: a removed shift must never free an id
// that clock records or swaps still point to.
export function nextShiftId(state) {
  const max = state.shifts.reduce((m, s) => Math.max(m, Number(s.id.match(/^s(\d+)$/)?.[1] ?? 0)), 0);
  return `s${max + 1}`;
}

// --- changing a published week (Anouk, test round 1: Christmas, illness, approved leave) ---

/** A published shift can still change from today on, as long as nobody clocked in on it. */
export const canEditShift = (state, shift) =>
  Boolean(shift) && shift.date >= state.today && !state.records.some((r) => r.shiftId === shift.id);

/**
 * Marks a day as closed or as a holiday, or makes it a normal day again (kind null), before or after
 * publishing. Closing takes the day's concept shifts out, and in a published week every shift of that day,
 * with one message per employee. Returns { removed } or { error }: past, locked (someone already clocked in).
 */
export function setDayKind(state, date, kind, counts = {}) {
  if (date < state.today) return { error: "past" };
  const days = (state.days ??= {});
  if (!kind) {
    delete days[date];
    return { removed: 0 };
  }
  if (kind === "holiday") {
    const usual = staffingFor(date);
    const fit = (value, fallback) => {
      const n = Number(value);
      return value !== undefined && value !== "" && Number.isInteger(n) && n >= 0 && n <= MAX_PER_DEPT ? n : fallback;
    };
    const was = days[date]?.kind === "holiday" ? days[date] : null;
    days[date] = {
      kind,
      floor: fit(counts.floor, was?.floor ?? usual.floor[0]),
      kitchen: fit(counts.kitchen, was?.kitchen ?? usual.kitchen[0]),
    };
    return { removed: 0 };
  }
  const live = state.shifts.filter((s) => s.date === date);
  if (live.some((s) => !canEditShift(state, s))) return { error: "locked" };
  const drafts = state.drafts.filter((s) => s.date === date).length;
  state.drafts = state.drafts.filter((s) => s.date !== date);
  for (const s of live) {
    if (s.empId) notify(state, s.empId, "closed", s);
    cancelSwaps(state, s.id);
  }
  state.shifts = state.shifts.filter((s) => s.date !== date);
  days[date] = { kind: "closed" };
  return { removed: live.length, drafts };
}

/** The employee sees the change under Messages; the shift is copied so the message outlives it. */
function notify(state, empId, kind, shift) {
  const notices = (state.notices ??= []);
  const { date, start, end, role, dept } = shift;
  notices.push({ id: `n${notices.length + 1}`, empId, kind, at: state.today, shift: { date, start, end, role, dept } });
}

/** Swaps on a shift the manager changed no longer make sense; they end as cancelled. */
function cancelSwaps(state, shiftId) {
  for (const w of state.swaps) {
    if (w.shiftId === shiftId && (w.status === "requested" || w.status === "accepted")) w.status = "cancelled";
  }
}

/**
 * Gives a published shift to someone else. Returns null, or why not: gone, locked (past or clocked
 * in), same, skill (cannot do this role), busy (already works that day, the same rule as publishing).
 * Leave, "cannot" and staffing are warnings on screen, not blocks: the manager decides.
 */
export function reassignShift(state, shiftId, empId) {
  const shift = state.shifts.find((s) => s.id === shiftId);
  const e = state.employees.find((x) => x.id === empId);
  if (!shift || !e) return "gone";
  if (!canEditShift(state, shift)) return "locked";
  if (shift.empId === empId) return "same";
  if (e.dept !== shift.dept || !hasSkill(e, shift.role)) return "skill";
  if (blocker(state, empId, shift.date, state.shifts, shift.id) === "busy") return "busy";
  notify(state, shift.empId, "removed", shift);
  shift.empId = empId;
  notify(state, empId, "assigned", shift);
  cancelSwaps(state, shiftId);
  return null;
}

/** Takes a published shift out of the schedule; the employee gets a message. */
export function removeShift(state, shiftId) {
  const shift = state.shifts.find((s) => s.id === shiftId);
  if (!shift) return "gone";
  if (!canEditShift(state, shift)) return "locked";
  notify(state, shift.empId, "removed", shift);
  cancelSwaps(state, shiftId);
  state.shifts = state.shifts.filter((s) => s !== shift);
  return null;
}

/** Adds a plain shift (usual time for the department) to a published day, straight to one person. */
export function addPublishedShift(state, date, dept, empId) {
  const e = state.employees.find((x) => x.id === empId);
  if (!e || e.dept !== dept) return { error: "skill" };
  if (date < state.today) return { error: "locked" };
  if (isClosed(state, date)) return { error: "closed" };
  if (blocker(state, empId, date, state.shifts) === "busy") return { error: "busy" };
  const { why, ...slot } = extraSlot(date, dept, []);
  const shift = { ...slot, id: nextShiftId(state), empId };
  state.shifts.push(shift);
  notify(state, empId, "assigned", shift);
  return { shift };
}

// --- adding an employee (test rounds 1 and 2: there was no screen for it) ---

export const POSITIONS = { floor: ["floor"], kitchen: ["chef", "cook", "dishwasher"] };
const LANG_CODES = ["nl", "en", "es"];

/**
 * Adds an employee from the Team tab. Returns { employee } or { error }: name, dept, position, contract,
 * max (shifts per week 1–7), wage, leave (hours a year for a fixed contract), lang.
 * The PIN is random and not easy to guess; the new person has no skills (opener, bar) yet.
 */
export function addEmployee(state, data, rand = Math.random) {
  const first = String(data.first ?? "").trim().replace(/\s+/g, " ");
  const last = String(data.last ?? "").trim().replace(/\s+/g, " ");
  if (!first || !last || first.length > 40 || last.length > 40) return { error: "name" };
  if (!POSITIONS[data.dept]) return { error: "dept" };
  if (!POSITIONS[data.dept].includes(data.position)) return { error: "position" };
  if (!["zero", "fixed"].includes(data.contract)) return { error: "contract" };
  const max = Number(data.contractMax);
  if (!Number.isInteger(max) || max < 1 || max > 7) return { error: "max" };
  const wage = Number(String(data.wage ?? "").replace(",", "."));
  if (!Number.isFinite(wage) || wage <= 0 || wage > 100 || Math.round(wage * 100) !== wage * 100) return { error: "wage" };
  const leave = data.contract === "fixed" ? Number(data.leaveHours) : 0;
  if (!Number.isInteger(leave) || leave < 0 || leave > 400) return { error: "leave" };
  if (!LANG_CODES.includes(data.lang)) return { error: "lang" };
  const n = state.employees.reduce((m, e) => Math.max(m, Number(e.id.slice(1)) || 0), 0) + 1;
  const employee = {
    id: `e${n}`, first, last, dept: data.dept, position: data.position, skills: [], contract: data.contract,
    wage, pin: newPin(state.employees, rand), lang: data.lang, contractMax: max, joined: state.today,
    ...(data.contract === "fixed" ? { leaveHours: leave } : {}),
  };
  state.employees.push(employee);
  return { employee };
}

// --- approving hours ---

/** Hours waiting for the manager: sent in at clock-out, or never clocked out. */
export const toApprove = (records, today, now) =>
  records.filter((r) => r.status === "pending" || (r.status === "open" && isForgotten(r, today, now)));

/** Signed difference in minutes between two times on the same evening (handles midnight). */
const diff = (planned, actual) => {
  const d = toMinutes(actual) - toMinutes(planned);
  return d > 720 ? d - 1440 : d < -720 ? d + 1440 : d;
};

/** What the manager should look at before approving; an empty list means routine hours. */
export function recordFlags(record, shift) {
  const flags = [];
  if (!record.out) flags.push({ kind: "forgot" });
  if (record.unplanned || !shift) flags.push({ kind: "unplanned" });
  if (record.corrected) flags.push({ kind: "corrected" });
  if (record.managerFixed) flags.push({ kind: "managerFixed" });
  if (record.byManager) flags.push({ kind: "plannedEnd" }); // the real end time is unknown: approve on purpose
  if (shift && record.out) {
    const late = diff(shift.start, record.in);
    const over = diff(shift.end, record.out);
    if (late > DIFF_FLAG_MIN) flags.push({ kind: "late", min: late });
    if (Math.abs(over) > DIFF_FLAG_MIN) flags.push({ kind: over > 0 ? "longer" : "shorter", min: Math.abs(over) });
  }
  if (record.out && spanMinutes(record.in, record.out) > 330 && !record.breakMin) flags.push({ kind: "nobreak" });
  return flags;
}

/** Only complete hours can be approved; after approval the employee can no longer change them. */
export function approveRecord(record) {
  if (!record.out) return false;
  record.status = "approved";
  return true;
}

/** Forgotten clock-out: the manager may use the planned end time; the employee can still correct it. */
export function usePlannedEnd(record, shift) {
  if (record.out || !shift) return false;
  Object.assign(record, { out: shift.end, status: "pending", byManager: true });
  return true;
}

/**
 * The manager corrects a clock record before approving (Anouk, test round 2: Bram 04:00–13:45, no break,
 * not scheduled, and Bram never opens the app). Also works without a shift or without a clock-out.
 * Returns null, or why not: gone, approved, missing, same, long, break. The employee gets a message.
 */
export function correctRecord(state, recordId, { in: inAt, out, breakMin }) {
  const r = state.records.find((x) => x.id === recordId);
  if (!r) return "gone";
  if (r.status === "approved") return "approved";
  const error = checkCorrection({ in: inAt, out });
  if (error) return error;
  const pause = Number(breakMin);
  if (!BREAKS.includes(pause) || pause >= spanMinutes(inAt, out)) return "break";
  if (r.in === inAt && r.out === out && r.breakMin === pause) return null; // nothing changed, no message
  const was = { in: r.in, out: r.out, breakMin: r.breakMin };
  r.orig ??= was; // the first clocked times stay visible, however often the manager changes them
  Object.assign(r, { in: inAt, out, breakMin: pause, status: "pending", managerFixed: true });
  delete r.byManager; // the end time is now chosen on purpose, not taken from the schedule
  const notices = (state.notices ??= []);
  notices.push({
    id: `n${notices.length + 1}`, empId: r.empId, kind: "hours", at: state.today,
    record: { date: r.date, in: inAt, out, breakMin: pause }, was,
  });
  return null;
}

// --- requests ---

/** A swap the colleague accepted: the manager approves, and the shift moves to the colleague. */
export function approveSwap(state, swapId) {
  const w = state.swaps.find((x) => x.id === swapId);
  const shift = state.shifts.find((s) => s.id === w?.shiftId);
  if (!w || w.status !== "accepted" || !shift) return "gone";
  if (state.shifts.some((s) => s.date === shift.date && s.empId === w.to && s.id !== shift.id)) return "busy";
  shift.empId = w.to;
  w.status = "approved";
  return null;
}

/** Shifts that fall inside a leave request: the manager sees them before approving. */
export const leaveConflicts = (state, l) =>
  state.shifts.filter((s) => s.empId === l.empId && s.date >= l.from && s.date <= l.to);

// --- payroll ---

/** Per employee for one month: approved hours not yet sent, sent, still waiting, meals, amount. */
export function payrollRows(state, month) {
  return state.employees.map((e) => {
    const mine = state.records.filter((r) => r.empId === e.id && monthOf(r.date) === month);
    const sum = (list) => list.reduce((m, r) => m + paidMinutes(r), 0);
    const ready = mine.filter((r) => r.status === "approved" && !r.payrollId);
    const minutes = sum(ready);
    return {
      empId: e.id,
      minutes,
      meals: ready.filter((r) => r.meal).length,
      amount: wageFor(minutes, e.wage ?? WAGE),
      sentMinutes: sum(mine.filter((r) => r.payrollId)),
      waitingMinutes: sum(mine.filter((r) => r.status !== "approved")),
      waiting: mine.filter((r) => r.status !== "approved").length,
    };
  });
}

/** The (simulated) connection: approved hours of the month go out as one batch and are marked sent. */
export function sendPayroll(state, month, at) {
  const rows = payrollRows(state, month).filter((r) => r.minutes);
  if (!rows.length) return null;
  const batch = {
    id: `p${state.payroll.length + 1}`, month, at, people: rows.length,
    minutes: rows.reduce((m, r) => m + r.minutes, 0),
    meals: rows.reduce((m, r) => m + r.meals, 0),
    amount: Math.round(rows.reduce((a, r) => a + r.amount, 0) * 100) / 100,
  };
  for (const r of state.records) {
    if (r.status === "approved" && !r.payrollId && monthOf(r.date) === month) r.payrollId = batch.id;
  }
  state.payroll.push(batch);
  return batch;
}

/** Backup download: semicolons and decimal commas, so Dutch Excel opens it straight away. */
export function payrollCsv(state, month) {
  const dec = (n) => n.toFixed(2).replace(".", ",");
  const lines = ["personeelsnummer;naam;maand;uren;maaltijden;bedrag"];
  for (const row of payrollRows(state, month)) {
    if (!row.minutes) continue;
    const e = state.employees.find((x) => x.id === row.empId);
    lines.push([e.id, `${e.first} ${e.last}`, month, dec(row.minutes / 60), row.meals, dec(row.amount)].join(";"));
  }
  return `${lines.join("\r\n")}\r\n`;
}
