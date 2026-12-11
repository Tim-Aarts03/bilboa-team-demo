// The clock-in iPad at the entrance: clock in and out with a personal PIN.
// At clock-out the employee enters the break and ticks the staff meal (spec: knowledge/roster_app.md).

import { fullName } from "./demo-data.js?v=5770383364";
import { lang, setLang, t, tr } from "./i18n.js?v=5770383364";
import {
  BREAKS, PIN_LENGTH, clockIn, clockOut, findByPin, formatHours, isForgotten, isRunning, localTime, paidMinutes,
  elapsedMinutes, runningRecord,
} from "./model.js?v=5770383364";
import { DEPT, ROLE, dateLabel, esc, time } from "./ui.js?v=5770383364";

const DONE_SECONDS = 8; // a finished screen goes back to the keypad by itself, ready for the next person

// Screen state of the iPad; not part of the saved demo data.
const ui = { step: "pin", pin: "", empId: null, recordId: null, breakMin: null, meal: false, at: "", error: "", prevLang: null };
let ctx;
let backTimer = null;

const emp = (id) => ctx.state.employees.find((e) => e.id === id);
const now = () => localTime();

const breakLabel = (min) => ({ 0: t`Geen pauze`, 15: t`15 min (rookpauze)`, 30: t`30 min`, 60: t`1 uur` })[min];

/** Back to the empty keypad, in the language the iPad had before this person. */
export function resetClock() {
  clearTimeout(backTimer);
  if (ui.prevLang) setLang(ui.prevLang);
  Object.assign(ui, { step: "pin", pin: "", empId: null, recordId: null, breakMin: null, meal: false, at: "", error: "", prevLang: null });
}

// --- screens ---

function keypad() {
  const dots = Array.from({ length: PIN_LENGTH }, (_, i) => `<span class="dot ${i < ui.pin.length ? "full" : ""}"></span>`).join("");
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => `<button type="button" data-act="digit" data-d="${d}">${d}</button>`).join("");
  return `
    <p class="big">${t`Typ je pincode`}</p>
    <div class="dots" aria-label="${t`${ui.pin.length} van ${PIN_LENGTH} cijfers`}" role="img">${dots}</div>
    ${ui.error ? `<p class="alert" role="alert">${ui.error}</p>` : `<p class="small">${t`Inklokken bij binnenkomst, uitklokken als je naar huis gaat.`}</p>`}
    <div class="keypad">
      ${keys}
      <button type="button" class="soft" data-act="clear">${t`Wis`}</button>
      <button type="button" data-act="digit" data-d="0">0</button>
      <button type="button" class="soft" data-act="back" aria-label="${t`Laatste cijfer wissen`}">&larr;</button>
    </div>`;
}

function clockedIn() {
  const { state } = ctx;
  const person = emp(ui.empId);
  const record = state.records.find((r) => r.id === ui.recordId);
  const shift = state.shifts.find((s) => s.id === record.shiftId);
  const forgotten = state.records.filter((r) => r.empId === person.id && r.id !== record.id && isForgotten(r, state.today, ui.at));
  return `
    <p class="label">${t`Ingeklokt om ${record.in}`}</p>
    <p class="big hello">${t`Welkom, ${esc(person.first)}`}</p>
    ${shift ? `<p>${t`Je dienst vandaag: ${time(shift)} · ${tr(ROLE[shift.role])}`}</p>`
      : `<p class="alert">${t`Je staat vandaag niet op het rooster. De manager ziet dat je bent ingeklokt.`}</p>`}
    ${forgotten.map((r) => `<p class="alert">${t`Je bent op ${dateLabel(r.date)} niet uitgeklokt. Vul je eindtijd in de app in.`}</p>`).join("")}
    <button type="button" class="btn wide-btn" data-act="done">${t`Klaar`}</button>`;
}

function clockingOut() {
  const person = emp(ui.empId);
  const record = ctx.state.records.find((r) => r.id === ui.recordId);
  const options = BREAKS.map((b) => `<button type="button" class="choice" data-act="break" data-min="${b}" aria-pressed="${ui.breakMin === b}">${breakLabel(b)}</button>`).join("");
  return `
    <p class="label">${t`Uitklokken om ${ui.at} · ingeklokt om ${record.in}`}</p>
    <p class="big hello">${t`Tot ziens, ${esc(person.first)}`}</p>
    <p class="strong">${t`Hoeveel pauze heb je gehad?`}</p>
    <div class="choices">${options}</div>
    <button type="button" class="choice meal" data-act="meal" aria-pressed="${ui.meal}">
      <span class="box" aria-hidden="true">${ui.meal ? "&#10003;" : ""}</span>${t`Ik heb de personeelsmaaltijd gegeten`}</button>
    ${ui.error ? `<p class="alert" role="alert">${ui.error}</p>` : ""}
    <div class="row-actions center">
      <button type="button" class="btn" data-act="out">${t`Uitklokken`}</button>
      <button type="button" class="btn ghost" data-act="cancel">${t`Annuleren`}</button>
    </div>`;
}

function clockedOut() {
  const person = emp(ui.empId);
  const record = ctx.state.records.find((r) => r.id === ui.recordId);
  return `
    <p class="label">${t`Uitgeklokt om ${record.out}`}</p>
    <p class="big hello">${t`Bedankt, ${esc(person.first)}`}</p>
    <p>${t`${formatHours(paidMinutes(record))} uur gewerkt (${record.in}–${record.out}, ${breakLabel(record.breakMin).toLowerCase()}).`}</p>
    <p class="small">${t`De manager keurt je uren goed. Klopt er iets niet? Pas het aan in de app.`}</p>
    <button type="button" class="btn wide-btn" data-act="done">${t`Klaar`}</button>`;
}

function atWork() {
  const { state } = ctx;
  const at = now();
  const running = state.records.filter((r) => isRunning(r, state.today, at));
  const list = ["floor", "kitchen"].map((dept) => {
    const rows = running.filter((r) => emp(r.empId).dept === dept).sort((a, b) => a.in.localeCompare(b.in));
    return `<h3 class="dept">${tr(DEPT[dept])} <span class="count">${rows.length}</span></h3>
      <ul class="rows">${rows.map((r) => `<li><span>${esc(fullName(emp(r.empId)))}</span>
        <span class="role">${t`sinds ${r.in}`}</span><span class="time">${formatHours(elapsedMinutes(r.in, at))}</span></li>`).join("")
        || `<li class="muted">${t`Niemand ingeklokt.`}</li>`}</ul>`;
  }).join("");
  return `<section class="card"><h2>${t`Nu aan het werk`} <span class="count">${running.length}</span></h2>${list}</section>`;
}

/** Only in the demo: the PINs of today's team, so anyone trying the demo can clock in. */
function demoPins() {
  const { state } = ctx;
  const today = state.shifts.filter((s) => s.date === state.today).sort((a, b) => a.start.localeCompare(b.start));
  return `<details class="card demo">
    <summary>${t`Demo: pincodes van het team van vandaag`}</summary>
    <p class="small">${t`Een echt inklokscherm laat geen pincodes zien. Iedere medewerker krijgt een eigen code.`}</p>
    <ul class="rows">${today.map((s) => `<li><span>${esc(fullName(emp(s.empId)))}</span><span class="role">${time(s)}</span>
      <span class="time">${emp(s.empId).pin}</span></li>`).join("")}</ul></details>`;
}

export function clockView(context) {
  ctx = context;
  const step = { pin: keypad, in: clockedIn, out: clockingOut, done: clockedOut }[ui.step]();
  return `
    <header class="desk-head kiosk-head"><span class="word">Bilboa</span><span class="desk-title">${t`Inklokken`}</span>
      <nav><a href="#medewerker">${t`Medewerker-app`}</a></nav></header>
    <div class="kiosk-grid" data-view="clock">
      <section class="card kiosk">
        <p class="clock" data-clock>${now()}</p>
        <p class="muted">${dateLabel(ctx.state.today)}</p>
        <div class="step">${step}</div>
      </section>
      <div class="stack">${atWork()}${demoPins()}</div>
    </div>`;
}

// --- actions ---

function backLater() {
  clearTimeout(backTimer);
  backTimer = setTimeout(() => {
    resetClock();
    if (location.hash.startsWith("#inklokken")) ctx.render();
  }, DONE_SECONDS * 1000);
}

function enterPin() {
  const { state } = ctx;
  const person = findByPin(state.employees, ui.pin);
  ui.pin = "";
  if (!person) {
    ui.error = t`Deze pincode kennen we niet. Probeer het opnieuw.`;
    return;
  }
  ui.at = now();
  ui.empId = person.id;
  // The screen switches to the employee's own language for this moment (the dishwasher reads Spanish).
  ui.prevLang = lang;
  setLang(person.lang);
  const running = runningRecord(state.records, person.id, state.today, ui.at);
  if (running) {
    Object.assign(ui, { step: "out", recordId: running.id, breakMin: null, meal: false });
  } else {
    const { record } = clockIn(state, person.id, state.today, ui.at);
    Object.assign(ui, { step: "in", recordId: record.id });
    ctx.save();
    backLater();
  }
}

function act(name, el) {
  if (["digit", "back", "clear"].includes(name)) ui.error = "";
  switch (name) {
    case "digit":
      if (ui.pin.length < PIN_LENGTH) ui.pin += el.dataset.d;
      if (ui.pin.length === PIN_LENGTH) enterPin();
      break;
    case "back": ui.pin = ui.pin.slice(0, -1); break;
    case "clear": ui.pin = ""; break;
    case "break": ui.breakMin = Number(el.dataset.min); ui.error = ""; break;
    case "meal": ui.meal = !ui.meal; break;
    case "out": {
      if (ui.breakMin === null) {
        ui.error = t`Kies eerst hoeveel pauze je hebt gehad.`;
        break;
      }
      const record = ctx.state.records.find((r) => r.id === ui.recordId);
      clockOut(record, ui.at, ui.breakMin, ui.meal);
      ui.step = "done";
      ctx.save();
      backLater();
      break;
    }
    case "cancel":
    case "done": resetClock(); break;
    default: return;
  }
  ctx.render();
}

/** Listeners go on <main> and the document once; every render replaces only the content. */
export function bindClock(main, context) {
  ctx = context;
  if (main.dataset.clockBound) return;
  main.dataset.clockBound = "1";
  main.addEventListener("click", (ev) => {
    const el = ev.target.closest("button[data-act]");
    if (el?.closest('[data-view="clock"]')) act(el.dataset.act, el);
  });
  // A keyboard works too (handy on a laptop while trying the demo).
  document.addEventListener("keydown", (ev) => {
    if (!main.querySelector('[data-view="clock"]') || ui.step !== "pin" || ev.target.closest?.("select, input")) return;
    if (/^\d$/.test(ev.key)) act("digit", { dataset: { d: ev.key } });
    else if (ev.key === "Backspace") act("back");
    else if (ev.key === "Escape") act("clear");
  });
  // The big clock follows the real time; the list of who is at work follows with every render.
  setInterval(() => {
    const clock = main.querySelector("[data-clock]");
    if (clock && clock.textContent !== now()) clock.textContent = now();
  }, 5000);
}
