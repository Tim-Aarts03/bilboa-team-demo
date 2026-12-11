// The manager side, made for a laptop (Tim, 10 Dec 2026): overview, schedule with suggestion,
// approving hours, requests, payroll connection (simulated in the demo), the team and the learning card.

import { cardAct, cardSubmit, cardTab } from "./card-admin.js?v=31b1476192";
import { fullName } from "./demo-data.js?v=31b1476192";
import { t, tr } from "./i18n.js?v=31b1476192";
import {
  addDays, availabilityWindow, formatHours, leaveBalance, leaveHours, localTime, mondayOf, monthOf,
  paidMinutes,
} from "./model.js?v=31b1476192";
import {
  approveRecord, approveSwap, blocker, costOf, dayWarnings, extraSlot, hasSkill, isoWeek, learnHabits, leaveConflicts,
  payrollCsv, payrollRows, publishWeek, recordFlags, sendPayroll, suggestWeek, toApprove, usePlannedEnd, weekDays,
  weekStatus,
} from "./planner.js?v=31b1476192";
import { CONTRACT, DEPT, POSITION, ROLE, dateLabel, esc, euro, shortDate, teamList, time } from "./ui.js?v=31b1476192";

const TABS = ["", "rooster", "uren", "verzoeken", "salaris", "team", "kaart"];

// Screen-only choices; not part of the saved demo data.
const ui = { week: null, month: null, flash: "", error: "" };
let ctx;

const emp = (id) => ctx.state.employees.find((e) => e.id === id);
const nameOf = (id) => (id ? esc(fullName(emp(id))) : "");
const firstOf = (id) => esc(emp(id).first);
const hours = (min) => formatHours(Math.round(min));
const now = () => localTime();
const weekLabel = (monday) => t`Week ${isoWeek(monday)} · ${dateLabel(monday, { day: "numeric", month: "short" })} – ${dateLabel(addDays(monday, 6), { day: "numeric", month: "short" })}`;
const monthLabel = (month) => dateLabel(`${month}-01`, { month: "long", year: "numeric" });
const lastMonth = () => monthOf(addDays(`${monthOf(ctx.state.today)}-01`, -1));

const flash = () => {
  const out = ui.error ? `<p class="alert" role="alert">${ui.error}</p>`
    : ui.flash ? `<p class="ok" role="status">${ui.flash}</p>` : "";
  ui.error = "";
  ui.flash = "";
  return out;
};

const tabLabel = (tab) => ({
  "": t`Overzicht`, rooster: t`Rooster`, uren: t`Uren`, verzoeken: t`Verzoeken`, salaris: t`Salaris`, team: t`Team`, kaart: t`Kaart`,
})[tab];

// --- shared counts ---

function counts() {
  const { state } = ctx;
  const hrs = toApprove(state.records, state.today, now());
  return {
    hours: hrs.length,
    forgotten: hrs.filter((r) => !r.out).length,
    swaps: state.swaps.filter((w) => w.status === "accepted").length, // colleague said yes; manager decides
    leave: state.leave.filter((l) => l.status === "pending").length,
  };
}

/** Weeks the manager can open: two back, up to the last week people can give availability for. */
function weekRange() {
  const { today } = ctx.state;
  return { first: addDays(mondayOf(today), -14), last: mondayOf(availabilityWindow(today).to) };
}

const STATUS = () => ({ published: t`Gepubliceerd`, draft: t`Concept`, empty: t`Nog geen rooster` });

// --- overview ---

function overview() {
  const { state } = ctx;
  const c = counts();
  const monday = mondayOf(state.today);
  const week = state.shifts.filter((s) => s.date >= monday && s.date <= addDays(monday, 6));
  const cost = costOf(week, state.employees);
  const ready = payrollRows(state, lastMonth()).reduce((a, r) => a + r.amount, 0);
  const { first, last } = weekRange();
  const weeks = [];
  for (let m = monday; m <= last; m = addDays(m, 7)) if (m >= first) weeks.push(m);
  return `
    <section class="grid four">
      <a class="card tile" href="#manager/rooster"><p class="label">${t`Loonkosten deze week`}</p><p class="big">${euro(cost.amount)}</p>
        <p class="small">${t`${hours(cost.minutes)} uur gepland`}</p></a>
      <a class="card tile ${c.hours ? "todo" : ""}" href="#manager/uren"><p class="label">${t`Uren goed te keuren`}</p><p class="big">${c.hours}</p>
        <p class="small">${t`Daarvan ${c.forgotten} niet uitgeklokt`}</p></a>
      <a class="card tile ${c.swaps + c.leave ? "todo" : ""}" href="#manager/verzoeken"><p class="label">${t`Verzoeken`}</p><p class="big">${c.swaps + c.leave}</p>
        <p class="small">${t`${c.swaps} ruilen · ${c.leave} verlof`}</p></a>
      <a class="card tile" href="#manager/salaris"><p class="label">${t`Klaar voor salaris`}</p><p class="big">${euro(Math.round(ready * 100) / 100)}</p>
        <p class="small">${monthLabel(lastMonth())}</p></a>
    </section>
    <section class="grid two">
      <article class="card">
        <h2>${t`Vandaag, ${dateLabel(state.today)}`}</h2>
        ${teamList({ ...state, me: null }, state.today)}
      </article>
      <article class="card">
        <h2>${t`Roosters`}</h2>
        <ul class="rows weeks">${weeks.map((m) => {
          const status = weekStatus(state, m);
          return `<li><span>${weekLabel(m)}</span><span class="badge ${status}">${STATUS()[status]}</span>
            <a class="link" href="#manager/rooster" data-act="open-week" data-week="${m}">${status === "empty" ? t`Voorstel maken` : t`Bekijken`}</a></li>`;
        }).join("")}</ul>
      </article>
    </section>`;
}

// --- schedule ---

const WARN = (w) => ({
  short: () => t`${tr(DEPT[w.dept])}: ${w.have} van ${w.need}`,
  opener: () => t`Geen opener`,
  bar: () => t`Geen bar-opener`,
  double: () => t`${firstOf(w.empId)} staat er twee keer in`,
  open: () => t`${w.count} niet ingevuld`,
})[w.kind]();

const BLOCK = () => ({ busy: t`werkt al`, leave: t`verlof`, unavailable: t`kan niet`, unknown: t`niet ingevuld` });

function chip(s, draft, all) {
  const role = `<span class="role">${tr(ROLE[s.role])} · ${time(s)}</span>`;
  if (!draft) return `<li class="chip"><span class="who">${nameOf(s.empId)}</span>${role}</li>`;
  const { state } = ctx;
  const options = state.employees.filter((e) => e.dept === s.dept && hasSkill(e, s.role))
    .map((e) => ({ e, why: blocker(state, e.id, s.date, all, s.id) }))
    .sort((a, b) => Number(Boolean(a.why)) - Number(Boolean(b.why)) || a.e.first.localeCompare(b.e.first));
  const problem = s.empId && blocker(state, s.empId, s.date, all, s.id);
  return `<li class="chip edit ${s.empId ? "" : "open"} ${problem ? "warn" : ""}">
    <select data-act="assign" data-id="${s.id}" aria-label="${t`Wie werkt deze dienst`}">
      <option value="">${t`Niet ingevuld`}</option>
      ${options.map(({ e, why }) => `<option value="${e.id}" ${e.id === s.empId ? "selected" : ""}>${esc(fullName(e))}${why ? ` (${BLOCK()[why]})` : ""}</option>`).join("")}
    </select>
    ${role}
    ${problem ? `<span class="chip-note">${BLOCK()[problem]}</span>` : s.why ? `<span class="chip-note soft" title="${t`Zo vaak stond deze persoon de afgelopen ${learned().weeks} weken op deze weekdag ingeroosterd`}">${t`${s.why} van ${learned().weeks} weken`}</span>` : ""}
    <button type="button" class="x" data-act="remove" data-id="${s.id}" aria-label="${t`Dienst weghalen`}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
  </li>`;
}

let learnedCache = null;
function learned() {
  const key = `${ctx.state.today}:${ctx.state.shifts.length}`;
  if (learnedCache?.key !== key) learnedCache = { key, value: learnHabits(ctx.state.shifts, ctx.state.today) };
  return learnedCache.value;
}

function schedule() {
  const { state } = ctx;
  const { first, last } = weekRange();
  const monday = ui.week ?? addDays(mondayOf(state.today), 7);
  const status = weekStatus(state, monday);
  const draft = status === "draft";
  const list = (draft ? state.drafts : state.shifts).filter((s) => s.date >= monday && s.date <= addDays(monday, 6));
  const week = costOf(list, state.employees);
  const warnings = weekDays(monday).map((d) => (status === "empty" ? [] : dayWarnings(d, list)));
  const warnCount = warnings.flat().length;
  const lead = {
    published: t`Gepubliceerd: medewerkers zien dit rooster. Wijzigingen lopen via ruilverzoeken.`,
    draft: t`Concept: alleen jij ziet dit. Kies per dienst wie er werkt en publiceer daarna.`,
    empty: t`Nog geen rooster voor deze week.`,
  }[status];
  const nav = `<div class="weekbar">
    <button type="button" class="btn small ghost" data-act="week" data-week="${addDays(monday, -7)}" ${monday <= first ? "disabled" : ""}>${t`Vorige week`}</button>
    <h2>${weekLabel(monday)} <span class="badge ${status}">${STATUS()[status]}</span></h2>
    <button type="button" class="btn small ghost" data-act="week" data-week="${addDays(monday, 7)}" ${monday >= last ? "disabled" : ""}>${t`Volgende week`}</button>
  </div>`;
  if (status === "empty") {
    const l = learned();
    return `${nav}${flash()}
      <section class="card suggest">
        <p class="sub">${lead}</p>
        <p class="muted">${t`Het voorstel volgt de vaste regels (opener, bar-opener, extra in het weekend, tot 01:30), kijkt wie beschikbaar is en leert van ${l.shiftCount} diensten uit de afgelopen ${l.weeks} weken wie je wanneer inroostert.`}</p>
        <div class="row-actions"><button type="button" class="btn" data-act="suggest" data-week="${monday}">${t`Maak voorstel`}</button>
          <button type="button" class="btn ghost" data-act="blank" data-week="${monday}">${t`Leeg rooster`}</button></div>
      </section>`;
  }
  const days = weekDays(monday).map((date, i) => {
    const day = list.filter((s) => s.date === date).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    const cost = costOf(day, state.employees);
    return `<section class="rday ${date === state.today ? "today" : ""}">
      <header><strong>${dateLabel(date, { weekday: "short" })}</strong><span>${dateLabel(date, { day: "numeric", month: "short" })}</span>
        <span class="rcost">${euro(cost.amount)}</span></header>
      ${warnings[i].length ? `<ul class="warns">${warnings[i].map((w) => `<li>${WARN(w)}</li>`).join("")}</ul>` : `<p class="fine">${t`Bezetting op orde`}</p>`}
      ${["floor", "kitchen"].map((dept) => `<h3 class="dept">${tr(DEPT[dept])} <span class="count">${day.filter((s) => s.dept === dept && s.empId).length}</span></h3>
        <ul class="chips">${day.filter((s) => s.dept === dept).map((s) => chip(s, draft, list)).join("")}</ul>
        ${draft ? `<button type="button" class="link add" data-act="add" data-date="${date}" data-dept="${dept}">${t`Dienst erbij`}</button>` : ""}`).join("")}
    </section>`;
  }).join("");
  return `${nav}<p class="muted">${lead}</p>${flash()}
    <div class="roster">${days}</div>
    <section class="card weekfoot">
      <div><p class="label">${t`Gepland`}</p><p class="sub">${t`${hours(week.minutes)} uur`}</p></div>
      <div><p class="label">${t`Loonkosten week`}</p><p class="sub">${euro(week.amount)}</p></div>
      <div><p class="label">${t`Waarschuwingen`}</p><p class="sub">${warnCount}</p></div>
      ${draft ? `<div class="row-actions end">
        <button type="button" class="btn ghost" data-act="suggest" data-week="${monday}">${t`Opnieuw voorstellen`}</button>
        <button type="button" class="btn ghost" data-act="discard" data-week="${monday}">${t`Concept weggooien`}</button>
        <button type="button" class="btn" data-act="publish" data-week="${monday}">${t`Publiceren`}</button></div>` : ""}
    </section>
    <p class="small">${t`Loonkosten zijn geplande uren maal het uurloon, voor pauzes.`}</p>`;
}

// --- hours ---

const BREAK = (min) => (min ? t`${min} min` : t`Geen`);
const FLAG = (f) => ({
  forgot: () => t`Niet uitgeklokt`,
  unplanned: () => t`Niet ingeroosterd`,
  corrected: () => t`Aangepast door medewerker`,
  plannedEnd: () => t`Eindtijd uit rooster`,
  late: () => t`${f.min} min later begonnen`,
  longer: () => t`${f.min} min langer`,
  shorter: () => t`${f.min} min korter`,
  nobreak: () => t`Geen pauze bij lange dienst`,
})[f.kind]();

function hoursTab() {
  const { state } = ctx;
  const list = toApprove(state.records, state.today, now())
    .sort((a, b) => b.date.localeCompare(a.date) || emp(a.empId).first.localeCompare(emp(b.empId).first));
  const shiftOf = (r) => state.shifts.find((s) => s.id === r.shiftId) ?? null;
  const routine = list.filter((r) => !recordFlags(r, shiftOf(r)).length);
  if (!list.length) return `<h2>${t`Uren`}</h2>${flash()}<section class="card"><p class="muted">${t`Alle uren zijn goedgekeurd.`}</p></section>`;
  const dates = [...new Set(list.map((r) => r.date))];
  return `<div class="tabhead"><h2>${t`Uren goed te keuren`} <span class="count">${list.length}</span></h2>
      ${routine.length ? `<button type="button" class="btn" data-act="approve-routine">${t`Alles zonder opmerkingen goedkeuren (${routine.length})`}</button>` : ""}</div>
    <p class="muted">${t`Pas na goedkeuring gaan uren naar de salarisadministratie. Uren met een opmerking keur je één voor één goed.`}</p>
    ${flash()}
    ${dates.map((date) => `<section class="card">
      <h3 class="dayhead">${dateLabel(date)}</h3>
      <table class="table hours">
        <thead><tr><th>${t`Naam`}</th><th class="num">${t`Gepland`}</th><th class="num">${t`Geklokt`}</th><th>${t`Pauze`}</th><th>${t`Maaltijd`}</th><th class="num">${t`Betaald`}</th><th>${t`Let op`}</th><th></th></tr></thead>
        <tbody>${list.filter((r) => r.date === date).map((r) => {
          const s = shiftOf(r);
          const flags = recordFlags(r, s);
          return `<tr>
            <td>${nameOf(r.empId)}</td>
            <td class="num">${s ? time(s) : "–"}</td>
            <td class="num">${r.in}–${r.out ?? "?"}</td>
            <td>${r.out ? BREAK(r.breakMin) : "–"}</td>
            <td>${r.meal ? t`Ja` : "–"}</td>
            <td class="num">${r.out ? hours(paidMinutes(r)) : "–"}</td>
            <td>${flags.map((f) => `<span class="badge ${f.kind === "forgot" ? "open" : "note"}">${FLAG(f)}</span>`).join(" ")}</td>
            <td class="act">${r.out
              ? `<button type="button" class="btn small" data-act="approve" data-id="${r.id}">${t`Goedkeuren`}</button>`
              : s ? `<button type="button" class="btn small ghost" data-act="planned-end" data-id="${r.id}">${t`Eindtijd rooster gebruiken`}</button>` : ""}</td>
          </tr>`;
        }).join("")}</tbody>
      </table>
    </section>`).join("")}`;
}

// --- requests ---

function requestsTab() {
  const { state } = ctx;
  const shift = (id) => state.shifts.find((s) => s.id === id);
  const accepted = state.swaps.filter((w) => w.status === "accepted");
  const waiting = state.swaps.filter((w) => w.status === "requested");
  const leave = state.leave.filter((l) => l.status === "pending");
  const upcomingLeave = state.leave.filter((l) => l.status === "approved" && l.to >= state.today);
  return `<h2>${t`Verzoeken`}</h2>${flash()}
    <section class="grid two">
      <article class="card">
        <h3 class="sub">${t`Diensten ruilen`} <span class="count">${accepted.length}</span></h3>
        ${accepted.length ? `<ul class="rows reqs">${accepted.map((w) => {
          const s = shift(w.shiftId);
          return `<li><div><p class="strong">${t`${firstOf(w.from)} geeft dienst aan ${firstOf(w.to)}`}</p>
            <p class="small">${s ? `${shortDate(s.date)} · ${time(s)} · ${tr(ROLE[s.role])}` : ""}</p>
            ${w.message ? `<p class="quote small">${esc(w.message)}</p>` : ""}</div>
            <div class="row-actions"><button type="button" class="btn small" data-act="swap-approve" data-id="${w.id}">${t`Goedkeuren`}</button>
            <button type="button" class="btn small ghost" data-act="swap-reject" data-id="${w.id}">${t`Afwijzen`}</button></div></li>`;
        }).join("")}</ul>` : `<p class="muted">${t`Geen ruilverzoeken om te beslissen.`}</p>`}
        ${waiting.length ? `<p class="small">${t`${waiting.length} verzoek wacht nog op een collega.`}</p>` : ""}
      </article>
      <article class="card">
        <h3 class="sub">${t`Verlof`} <span class="count">${leave.length}</span></h3>
        ${leave.length ? `<ul class="rows reqs">${leave.map((l) => {
          const e = emp(l.empId);
          const h = leaveHours(l.from, l.to);
          const bal = e.contract === "fixed" ? leaveBalance(e, state.leave) : null;
          const clash = leaveConflicts(state, l);
          return `<li><div><p class="strong">${esc(fullName(e))}</p>
            <p class="small">${shortDate(l.from)} – ${shortDate(l.to)} · ${t`${h} uur`}</p>
            <p class="small">${bal ? t`Saldo na goedkeuring: ${bal.left} uur` : t`Nul-urencontract: geen saldo`}</p>
            ${l.note ? `<p class="quote small">${esc(l.note)}</p>` : ""}
            ${clash.length ? `<p class="alert small">${t`Staat ingeroosterd op ${clash.map((s) => shortDate(s.date)).join(", ")}`}</p>` : ""}</div>
            <div class="row-actions"><button type="button" class="btn small" data-act="leave-approve" data-id="${l.id}">${t`Goedkeuren`}</button>
            <button type="button" class="btn small ghost" data-act="leave-reject" data-id="${l.id}">${t`Afwijzen`}</button></div></li>`;
        }).join("")}</ul>` : `<p class="muted">${t`Geen verlofaanvragen om te beslissen.`}</p>`}
        ${upcomingLeave.length ? `<h3 class="dept">${t`Goedgekeurd verlof`}</h3><ul class="rows">${upcomingLeave.map((l) =>
          `<li><span>${nameOf(l.empId)}</span><span class="small">${shortDate(l.from)} – ${shortDate(l.to)}</span></li>`).join("")}</ul>` : ""}
      </article>
    </section>`;
}

// --- payroll ---

function payrollTab() {
  const { state } = ctx;
  const months = [...new Set(state.records.map((r) => monthOf(r.date)))].sort();
  const month = ui.month ?? lastMonth();
  const i = months.indexOf(month);
  const rows = payrollRows(state, month).filter((r) => r.minutes || r.sentMinutes || r.waiting);
  const total = rows.reduce((a, r) => ({
    minutes: a.minutes + r.minutes, meals: a.meals + r.meals, amount: a.amount + r.amount,
    sent: a.sent + r.sentMinutes, waiting: a.waiting + r.waiting,
  }), { minutes: 0, meals: 0, amount: 0, sent: 0, waiting: 0 });
  const amount = Math.round(total.amount * 100) / 100;
  const sent = state.payroll.filter((b) => b.month === month);
  return `<div class="weekbar">
      <button type="button" class="btn small ghost" data-act="month" data-month="${months[i - 1] ?? ""}" ${i <= 0 ? "disabled" : ""}>${t`Vorige maand`}</button>
      <h2>${t`Salaris ${monthLabel(month)}`}</h2>
      <button type="button" class="btn small ghost" data-act="month" data-month="${months[i + 1] ?? ""}" ${i >= months.length - 1 ? "disabled" : ""}>${t`Volgende maand`}</button>
    </div>
    ${flash()}
    <section class="grid two">
      <article class="card">
        <p class="label">${t`Koppeling salarisadministratie`}</p>
        <p class="sub"><span class="badge approved">${t`Verbonden (demo)`}</span></p>
        <p class="small">${t`Goedgekeurde uren gaan met één klik naar het salarispakket. Pakketten zoals Nmbrs en Loket.nl nemen uren aan via hun koppeling (API). In deze demo wordt niets echt verstuurd.`}</p>
      </article>
      <article class="card">
        <p class="label">${t`Klaar om te versturen`}</p>
        <p class="big">${euro(amount)}</p>
        <p class="small">${t`${hours(total.minutes)} uur · ${total.meals} maaltijden`}</p>
        <div class="row-actions">
          <button type="button" class="btn" data-act="send" data-month="${month}" ${total.minutes ? "" : "disabled"}>${t`Versturen naar salarisadministratie`}</button>
          <button type="button" class="btn ghost" data-act="csv" data-month="${month}" ${total.minutes ? "" : "disabled"}>${t`Download als reserve`}</button>
        </div>
      </article>
    </section>
    ${total.waiting ? `<p class="alert">${t`${total.waiting} diensten wachten nog op goedkeuring en gaan pas mee als ze zijn goedgekeurd.`} <a href="#manager/uren">${t`Naar uren`}</a></p>` : ""}
    <section class="card">
      <table class="table">
        <thead><tr><th>${t`Naam`}</th><th>${t`Contract`}</th><th class="num">${t`Uren klaar`}</th><th class="num">${t`Maaltijden`}</th><th class="num">${t`Bedrag`}</th><th class="num">${t`Al verstuurd`}</th><th class="num">${t`Wacht op goedkeuring`}</th></tr></thead>
        <tbody>${rows.map((r) => `<tr><td>${nameOf(r.empId)}</td><td>${tr(CONTRACT[emp(r.empId).contract])}</td>
          <td class="num">${hours(r.minutes)}</td><td class="num">${r.meals}</td><td class="num">${euro(r.amount)}</td>
          <td class="num">${r.sentMinutes ? hours(r.sentMinutes) : "–"}</td><td class="num">${r.waiting || "–"}</td></tr>`).join("")}</tbody>
        <tfoot><tr><td>${t`Totaal`}</td><td></td><td class="num">${hours(total.minutes)}</td><td class="num">${total.meals}</td>
          <td class="num">${euro(amount)}</td><td class="num">${total.sent ? hours(total.sent) : "–"}</td><td class="num">${total.waiting || "–"}</td></tr></tfoot>
      </table>
    </section>
    ${sent.length ? `<section class="card"><h3 class="sub">${t`Verstuurd`}</h3><ul class="rows">${sent.map((b) =>
      `<li><span>${dateLabel(b.at, { day: "numeric", month: "long" })}</span><span class="small">${t`${b.people} medewerkers · ${hours(b.minutes)} uur · ${b.meals} maaltijden`}</span><span class="time">${euro(b.amount)}</span></li>`).join("")}</ul></section>` : ""}
    <p class="small">${t`Wat er precies mee moet naar de salarisadministratie, vullen de eigenaren later in.`}</p>`;
}

// --- team ---

function teamTab() {
  const { state } = ctx;
  const month = monthOf(state.today);
  const win = availabilityWindow(state.today);
  const days = [];
  for (let d = win.from; d <= win.to; d = addDays(d, 1)) days.push(d);
  return `<h2>${t`Team`} <span class="count">${state.employees.length}</span></h2>
    <section class="card">
      <table class="table">
        <thead><tr><th>${t`Naam`}</th><th>${t`Afdeling`}</th><th>${t`Functie`}</th><th>${t`Contract`}</th>
          <th class="num">${t`Uren deze maand`}</th><th class="num">${t`Verlof over`}</th><th class="num">${t`Beschikbaarheid ingevuld`}</th></tr></thead>
        <tbody>${state.employees.map((e) => {
          const min = state.records.filter((r) => r.empId === e.id && monthOf(r.date) === month).reduce((m, r) => m + paidMinutes(r), 0);
          const filled = days.filter((d) => state.availability[`${e.id}:${d}`]).length;
          return `<tr><td>${esc(fullName(e))}</td><td>${tr(DEPT[e.dept])}</td><td>${tr(POSITION[e.position])}</td><td>${tr(CONTRACT[e.contract])}</td>
            <td class="num">${hours(min)}</td><td class="num">${e.contract === "fixed" ? t`${leaveBalance(e, state.leave).left} uur` : "–"}</td>
            <td class="num ${filled < days.length ? "short" : ""}">${filled}/${days.length}</td></tr>`;
        }).join("")}</tbody>
      </table>
    </section>`;
}

// --- page ---

export function managerView(context, sub = "") {
  ctx = context;
  const tab = TABS.includes(sub) ? sub : "";
  const c = counts();
  const badge = { uren: c.hours, verzoeken: c.swaps + c.leave };
  const body = { "": overview, rooster: schedule, uren: hoursTab, verzoeken: requestsTab, salaris: payrollTab, team: teamTab, kaart: () => cardTab(ctx.state, flash()) }[tab]();
  return `
    <div class="phone-only desk-note">
      <span class="word">Bilboa</span>
      <h1>${t`De managerkant werkt op een laptop`}</h1>
      <p>${t`Roosters maken, uren controleren en goedkeuren gaat makkelijker op een groot scherm. Open deze pagina op je laptop of computer.`}</p>
      <a class="btn" href="#medewerker">${t`Naar de medewerker-app`}</a>
    </div>
    <div class="desk-only desk" data-view="manager">
      <header class="desk-head">
        <span class="word">Bilboa</span><span class="desk-title">${t`Manager`}</span>
        <nav class="other"><a href="#inklokken">${t`Inklokscherm`}</a><a href="#medewerker">${t`Medewerker-app`}</a></nav>
      </header>
      <nav class="tabs" aria-label="${t`Managerkant`}">${TABS.map((x) => `<a href="#manager${x ? `/${x}` : ""}" ${x === tab ? 'aria-current="page"' : ""}>${tabLabel(x)}${badge[x] ? `<span class="dotcount">${badge[x]}</span>` : ""}</a>`).join("")}</nav>
      <div class="desk-body">${body}</div>
    </div>`;
}

// --- actions ---

function download(name, text) {
  const url = URL.createObjectURL(new Blob([`﻿${text}`], { type: "text/csv;charset=utf-8" })); // BOM: Excel reads the accents
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function act(name, el) {
  const { state } = ctx;
  const id = el.dataset.id;
  const draft = () => state.drafts.find((s) => s.id === id);
  const record = () => state.records.find((r) => r.id === id);
  const shiftOf = (r) => state.shifts.find((s) => s.id === r.shiftId) ?? null;
  const card = cardAct(name, el, state);
  if (card) {
    ui.flash = card.flash ?? "";
    ui.error = card.error ?? "";
    ctx.save();
    ctx.render();
    return;
  }
  switch (name) {
    case "open-week": ui.week = el.dataset.week; return; // the link itself opens the schedule
    case "week": ui.week = el.dataset.week; break;
    case "month": ui.month = el.dataset.month; break;
    case "suggest": {
      const monday = el.dataset.week;
      state.drafts = state.drafts.filter((s) => s.date < monday || s.date > addDays(monday, 6));
      const made = suggestWeek(monday, state, learned());
      state.drafts.push(...made);
      const open = made.filter((s) => !s.empId).length;
      ui.flash = open ? t`Voorstel klaar. ${open} diensten kon niemand doen: kies zelf iemand of laat ze weg.` : t`Voorstel klaar. Controleer het en publiceer.`;
      break;
    }
    case "blank": {
      const monday = el.dataset.week;
      for (const date of weekDays(monday)) for (const dept of ["floor", "kitchen"]) state.drafts.push(extraSlot(date, dept, state.drafts));
      break;
    }
    case "discard": {
      const monday = el.dataset.week;
      state.drafts = state.drafts.filter((s) => s.date < monday || s.date > addDays(monday, 6));
      ui.flash = t`Concept weggegooid.`;
      break;
    }
    case "publish": {
      const monday = el.dataset.week;
      const double = weekDays(monday).some((d) => dayWarnings(d, state.drafts).some((w) => w.kind === "double"));
      if (double) {
        ui.error = t`Iemand staat twee keer op één dag. Pas dat eerst aan.`;
        break;
      }
      const n = publishWeek(state, monday);
      ui.flash = t`Gepubliceerd: ${n} diensten staan nu in de app van de medewerkers.`;
      break;
    }
    case "add": state.drafts.push(extraSlot(el.dataset.date, el.dataset.dept, state.drafts)); break;
    case "remove": state.drafts = state.drafts.filter((s) => s !== draft()); break;
    case "approve": approveRecord(record()); break;
    case "approve-routine": {
      const list = toApprove(state.records, state.today, now()).filter((r) => !recordFlags(r, shiftOf(r)).length);
      list.forEach(approveRecord);
      ui.flash = t`${list.length} diensten goedgekeurd.`;
      break;
    }
    case "planned-end": {
      const r = record();
      usePlannedEnd(r, shiftOf(r));
      break;
    }
    case "swap-approve": {
      const error = approveSwap(state, id);
      if (error === "busy") ui.error = t`Die collega werkt die dag al. Wijs het verzoek af of pas het rooster aan.`;
      else if (!error) ui.flash = t`Ruil goedgekeurd. Het rooster is aangepast.`;
      break;
    }
    case "swap-reject": state.swaps.find((w) => w.id === id).status = "rejected"; break;
    case "leave-approve": {
      const l = state.leave.find((x) => x.id === id);
      l.status = "approved";
      ui.flash = leaveConflicts(state, l).length
        ? t`Verlof goedgekeurd. Let op: deze persoon staat nog ingeroosterd in die periode.` : t`Verlof goedgekeurd.`;
      break;
    }
    case "leave-reject": state.leave.find((x) => x.id === id).status = "declined"; break;
    case "send": {
      const batch = sendPayroll(state, el.dataset.month, state.today);
      if (batch) ui.flash = t`Verstuurd (demo): ${hours(batch.minutes)} uur van ${batch.people} medewerkers, ${euro(batch.amount)}.`;
      break;
    }
    case "csv": download(`bilboa-uren-${el.dataset.month}.csv`, payrollCsv(state, el.dataset.month)); return;
    default: return;
  }
  ctx.save();
  ctx.render();
}

/** Listeners go on <main> once; every render replaces only its content. */
export function bindManager(main, context) {
  ctx = context;
  if (main.dataset.managerBound) return;
  main.dataset.managerBound = "1";
  main.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-act]");
    if (!el?.closest('[data-view="manager"]') || el.tagName === "SELECT" || el.disabled) return;
    act(el.dataset.act, el);
  });
  main.addEventListener("submit", (ev) => {
    const form = ev.target.closest('form[data-card-form]');
    if (!form?.closest('[data-view="manager"]')) return;
    ev.preventDefault();
    const res = cardSubmit(form, ctx.state);
    ui.flash = res.flash ?? "";
    ctx.save();
    ctx.render();
  });
  main.addEventListener("change", (ev) => {
    const el = ev.target;
    if (el.dataset.act !== "assign" || !el.closest('[data-view="manager"]')) return;
    const s = ctx.state.drafts.find((x) => x.id === el.dataset.id);
    s.empId = el.value || null;
    s.why = 0; // chosen by the manager, not by the suggestion
    ctx.save();
    ctx.render();
  });
}
