// Manager rules (step 4): learning from past schedules, the schedule suggestion, staffing warnings,
// approving hours, requests and the payroll batch. No browser code, so the tests check every rule.

import {
  WAGE, addDays, dayTemplate, mondayOf, monthOf, paidMinutes, plannedMinutes, spanMinutes, staffingFor,
  toMinutes, wageFor, weekday, isForgotten,
} from "./model.js?v=cb7979ec1d";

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
    const h = (habits[s.empId] ??= { total: 0, days: [0, 0, 0, 0, 0, 0, 0], roles: {}, maxPerWeek: 0 });
    h.total++;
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
  const sums = Array.from({ length: 7 }, () => ({ n: 0, days: 0 }));
  for (const [date, n] of Object.entries(floorPerDay)) {
    sums[weekday(date)].n += n;
    sums[weekday(date)].days++;
  }
  return { habits, floorSize: sums.map((x) => (x.days ? x.n / x.days : null)), shiftCount: past.length, weeks, from };
}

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
  for (const date of weekDays(monday)) {
    const need = staffingFor(date);
    const [min, max] = need.floor;
    const usual = learned.floorSize[weekday(date)];
    const floor = Math.min(max, Math.max(min, Math.round(usual ?? min)));
    const slots = dayTemplate(date, { floor, kitchen: need.kitchen[0] })
      .map((slot, i) => ({ ...slot, i }))
      .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.i - b.i);
    const day = [];
    for (const { i, ...slot } of slots) {
      const pool = state.employees.filter((e) =>
        e.dept === slot.dept && hasSkill(e, slot.role) && !blocker(state, e.id, date, day) &&
        (weekCount[e.id] ?? 0) < Math.max(1, learned.habits[e.id]?.maxPerWeek ?? 1));
      const score = (e) => {
        const h = learned.habits[e.id];
        if (!h) return -1;
        return h.days[weekday(date)] / learned.weeks * 2 + (h.roles[slot.role] ?? 0) / h.total - (weekCount[e.id] ?? 0) * 0.3;
      };
      pool.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
      const chosen = pool[0] ?? null;
      if (chosen) weekCount[chosen.id] = (weekCount[chosen.id] ?? 0) + 1;
      day.push({ id: `d-${date}-${i}`, date, empId: chosen?.id ?? null, ...slot, why: chosen ? learned.habits[chosen.id]?.days[weekday(date)] ?? 0 : 0 });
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

/** What is wrong on a day: too few people, no opener, no bar opener, someone twice, open slots. */
export function dayWarnings(date, shifts) {
  const day = shifts.filter((s) => s.date === date);
  const filled = day.filter((s) => s.empId);
  const need = staffingFor(date);
  const out = [];
  for (const dept of ["floor", "kitchen"]) {
    const have = filled.filter((s) => s.dept === dept).length;
    if (have < need[dept][0]) out.push({ kind: "short", dept, have, need: need[dept][0] });
  }
  if (!filled.some((s) => s.role === "opener")) out.push({ kind: "opener" });
  if (!filled.some((s) => s.role === "bar")) out.push({ kind: "bar" });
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
  let n = state.shifts.length;
  const added = week.filter((s) => s.empId).map(({ why, ...s }) => ({ ...s, id: `s${++n}` }));
  state.shifts.push(...added);
  state.drafts = state.drafts.filter((s) => !week.includes(s));
  return added.length;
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
