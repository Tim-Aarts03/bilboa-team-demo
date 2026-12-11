// Made-up demo data: 20 invented employees, 2 managers and three months of history.
// No real person is in here. The same seed always gives the same data, so tests are stable.

import {
  addDays, availabilityWindow, dayTemplate, isWeekend, mondayOf, plannedMinutes, staffingFor, spanMinutes,
  toMinutes, fromMinutes, weekday, openingTime,
} from "./model.js?v=5770383364";
import { sendPayroll } from "./planner.js?v=5770383364";
import { rng } from "./random.js?v=5770383364";
import { LAST_LEVEL, finishRound, newProgress } from "./learn.js?v=5770383364";
import { CARD } from "./learn-cards.js?v=5770383364";

export { rng };

// Invented names; any match with a real person is chance.
const FLOOR = [
  ["Noor", "Vermeer"], ["Daan", "Kuipers"], ["Sanne", "Wolters"], ["Luuk", "Brandsma"],
  ["Fleur", "Hoekstra"], ["Thijs", "Mulder"], ["Iris", "Bakker"], ["Jesse", "Verbeek"],
  ["Lotte", "Smits"], ["Milan", "de Graaf"], ["Eva", "Postma"], ["Ruben", "Koster"],
  ["Julia", "van Dam"],
];
const KITCHEN = [
  ["Bram", "Jansen"], ["Mila", "Dekker"], ["Sem", "Visser"], ["Yara", "Peeters"],
  ["Finn", "Hendriks"], ["Lars", "Willems"], ["Mateo", "García"],
];
const MANAGERS = [["Anouk", "Meijer"], ["Tom", "Schouten"]];

/** Builds the full demo state for the given "today". */
export function buildDemo(today, seed = 7, now = null) {
  const rand = rng(seed);
  const pins = new Set();
  const newPin = () => {
    let pin;
    do pin = String(1000 + Math.floor(rand() * 9000)); while (pins.has(pin)); // a PIN must name one person
    pins.add(pin);
    return pin;
  };
  const pick = (list) => list[Math.floor(rand() * list.length)];

  const employees = [];
  const add = ([first, last], dept, i) => {
    const id = `e${employees.length + 1}`;
    // Hidden habits that make the history look real, so the suggestion has patterns to learn.
    const favDays = [0, 1, 2, 3, 4, 5, 6].filter(() => rand() < 0.55);
    employees.push({
      id,
      first,
      last,
      dept,
      position: dept === "kitchen" ? (first === "Mateo" ? "dishwasher" : i < 2 ? "chef" : "cook") : "floor",
      skills: dept === "floor" ? [i < 4 ? "opener" : null, i % 3 !== 2 ? "bar" : null].filter(Boolean) : [],
      contract: [1, 9].includes(employees.length) || (dept === "kitchen" && i === 0) ? "fixed" : "zero",
      wage: 18,
      pin: newPin(),
      lang: first === "Mateo" ? "es" : "nl",
      breakHabit: pick(["none", "smoke15", "30", "30"]),
      favDays: favDays.length ? favDays : [4, 5],
      maxPerWeek: 2 + Math.floor(rand() * 3),
    });
  };
  FLOOR.forEach((n, i) => add(n, "floor", i));
  KITCHEN.forEach((n, i) => add(n, "kitchen", i));
  for (const e of employees) if (e.contract === "fixed") e.leaveHours = 120 + Math.floor(rand() * 5) * 8;

  const managers = MANAGERS.map(([first, last], i) => ({ id: `m${i + 1}`, first, last }));

  // Schedules: three months back, two weeks ahead (already published).
  const start = mondayOf(addDays(today, -91));
  const end = addDays(mondayOf(today), 13);
  const shifts = [];
  const weekCount = new Map();
  for (let day = start; day <= end; day = addDays(day, 1)) {
    const need = staffingFor(day);
    const counts = {
      floor: need.floor[0] + (rand() < 0.5 ? need.floor[1] - need.floor[0] : 0),
      kitchen: need.kitchen[0],
    };
    const used = new Set();
    for (const slot of dayTemplate(day, counts)) {
      const pool = employees.filter((e) =>
        e.dept === slot.dept && !used.has(e.id) &&
        (slot.role === "opener" ? e.skills.includes("opener") : slot.role === "bar" ? e.skills.includes("bar") : true) &&
        (weekCount.get(`${mondayOf(day)}:${e.id}`) ?? 0) < e.maxPerWeek);
      if (!pool.length) continue;
      // Favourite days weigh three times as much: that is the habit the manager has.
      const weights = pool.map((e) => (e.favDays.includes(weekday(day)) ? 3 : 1));
      let r = rand() * weights.reduce((a, b) => a + b, 0);
      let chosen = pool[pool.length - 1];
      for (let i = 0; i < pool.length; i++) if ((r -= weights[i]) < 0) { chosen = pool[i]; break; }
      used.add(chosen.id);
      const key = `${mondayOf(day)}:${chosen.id}`;
      weekCount.set(key, (weekCount.get(key) ?? 0) + 1);
      shifts.push({ id: `s${shifts.length + 1}`, date: day, empId: chosen.id, ...slot });
    }
  }

  // Clock records for every shift before today: a few minutes off the plan, like in real life.
  const records = [];
  const weekAgo = addDays(today, -7);
  for (const s of shifts) {
    if (s.date >= today) continue;
    const e = employees.find((x) => x.id === s.empId);
    const inAt = fromMinutes(toMinutes(s.start) + Math.round(rand() * 8) - 5);
    const outAt = fromMinutes(toMinutes(s.end) + Math.round(rand() * 30) - 10);
    const ateBefore = toMinutes(s.start) < toMinutes(openingTime(s.date)); // staff meal is before opening
    const long = spanMinutes(inAt, outAt) > 330;
    const breakMin = s.role === "opener" ? 60
      : e.breakHabit === "smoke15" ? 15
      : e.breakHabit === "30" && long ? 30 : 0;
    records.push({
      id: `r${records.length + 1}`,
      shiftId: s.id,
      empId: s.empId,
      date: s.date,
      in: inAt,
      out: outAt,
      breakMin,
      meal: ateBefore,
      status: s.date >= weekAgo ? "pending" : "approved",
    });
  }
  // The demo login: a floor employee on a fixed contract, so every employee screen has something to show.
  const me = employees[1];
  // One forgotten clock-out on the demo employee's last shift, to correct on the employee side.
  const last = records.filter((r) => r.empId === me.id).at(-1) ?? records.at(-1);
  if (last) {
    last.out = null;
    last.status = "open";
  }

  // With the current time given, today's shifts that have started are clocked in, so the iPad shows who is at work.
  if (now) {
    const clockRand = rng(seed + 1); // its own generator, so the time of day never changes the other demo data
    for (const s of shifts) {
      if (s.date !== today || toMinutes(s.start) > toMinutes(now)) continue;
      const inAt = fromMinutes(Math.min(toMinutes(s.start) + Math.round(clockRand() * 8) - 5, toMinutes(now)));
      records.push({ id: `r${records.length + 1}`, shiftId: s.id, empId: s.empId, date: today, in: inAt, out: null, breakMin: 0, meal: false, status: "open" });
    }
  }

  // Availability for the month after the published schedule: most days yes, some no, a few not filled in.
  const availability = {};
  const window = availabilityWindow(today);
  for (const e of employees) {
    for (let day = window.from; day <= window.to; day = addDays(day, 1)) {
      if (e.id === me.id && day > addDays(window.from, 13)) continue; // the demo employee still has days to fill in
      availability[`${e.id}:${day}`] = rand() < (e.favDays.includes(weekday(day)) ? 0.9 : 0.55) ? "yes" : "no";
    }
  }

  const fixed = employees.filter((e) => e.contract === "fixed");
  const leave = [
    { id: "l1", empId: fixed[0].id, from: addDays(today, 20), to: addDays(today, 27), status: "approved", note: "" },
    { id: "l2", empId: employees[4].id, from: addDays(today, 33), to: addDays(today, 36), status: "pending", note: "" },
  ];

  const future = shifts.filter((s) => s.date > today && s.date <= addDays(today, 7));
  const swaps = [];
  const free = (e, date) => !shifts.some((x) => x.date === date && x.empId === e.id);
  const s1 = future.find((x) => x.dept === "floor" && x.role === "floor" && x.empId !== me.id);
  const other = s1 && employees.find((e) => e.dept === s1.dept && e.id !== s1.empId && e.id !== me.id && free(e, s1.date));
  if (other) swaps.push({ id: "w1", shiftId: s1.id, from: s1.empId, to: other.id, message: "", status: "accepted" });
  // A colleague asks the demo employee to take over a shift.
  const s2 = future.find((x) => x.dept === "floor" && x.role !== "opener" && x.empId !== me.id && x.id !== s1?.id && free(me, x.date));
  if (s2) {
    swaps.push({ id: "w2", shiftId: s2.id, from: s2.empId, to: me.id, message: "Kun jij deze dienst overnemen? Ik heb een verjaardag.", status: "requested" });
  }

  // Payroll: the months before last month were sent already; last month is ready to send.
  const learn = demoLearning(employees, me.id, today, seed);
  // The card starts as Bilboa's own card; the manager can change it in the tab "Kaart".
  const state = {
    version: 8, seed, today, me: me.id, employees, managers, shifts, records, availability, leave, swaps, drafts: [], payroll: [], notices: [], days: {},
    learn, card: structuredClone(CARD), chapter: { n: 1, since: null },
  };
  const lastMonth = addDays(`${today.slice(0, 7)}-01`, -1).slice(0, 7);
  const months = [...new Set(records.map((r) => r.date.slice(0, 7)))].filter((m) => m < lastMonth).sort();
  for (const m of months) sendPayroll(state, m, addDays(`${addDays(`${m}-28`, 7).slice(0, 7)}-01`, 2));
  return state;
}

/**
 * Made-up learning progress (Tim: in the demo colleagues show invented levels, streaks and badges).
 * Built by playing rounds through the real rules, so levels, streaks and badges always fit together.
 * The demo employee has passed level 2, played the last 4 days but not today yet.
 */
export function demoLearning(employees, meId, today, seed = 7) {
  const rand = rng(seed * 31 + 5);
  const out = {};
  for (const e of employees) {
    const mine = e.id === meId;
    const target = mine ? 2 : Math.floor(rand() * (LAST_LEVEL + 1));
    const run = mine ? 4 : rand() < 0.12 ? 30 + Math.floor(rand() * 12) : rand() < 0.35 ? 0 : 1 + Math.floor(rand() * 9);
    const last = mine || rand() < 0.4 ? addDays(today, -1) : today;
    // Days in a row up to `last`, and before that loose days with gaps, so the streak is exactly `run`.
    const days = [];
    for (let i = run - 1; i >= 0; i--) days.push(addDays(last, -i));
    let day = addDays(last, -run - 1);
    for (let n = Math.max(0, target + 1 - run); n > 0; n--) {
      days.unshift(day);
      day = addDays(day, -(2 + Math.floor(rand() * 4)));
    }
    let p = newProgress();
    for (const date of days) {
      const climbing = p.level < target;
      const level = climbing ? p.level + 1 : 1 + Math.floor(rand() * Math.max(1, p.level));
      if (!climbing && p.level === 0) continue; // no level passed yet and none to aim for: this day stays empty
      const correct = climbing ? (rand() < 0.3 ? 8 : 7) : 5 + Math.floor(rand() * 4);
      p = finishRound(p, { level, correct, date }).progress;
    }
    out[e.id] = p;
  }
  return out;
}

export const fullName = (e) => `${e.first} ${e.last}`;
export const hoursPlanned = (shifts) => shifts.reduce((m, s) => m + plannedMinutes(s), 0);
export { isWeekend };
