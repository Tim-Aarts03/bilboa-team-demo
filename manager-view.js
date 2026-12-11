// The manager side, made for a laptop (Tim, 10 Dec 2026): overview, schedule with suggestion,
// approving hours, requests, payroll connection (simulated in the demo), the team and the learning card.

import { cardAct, cardSubmit, cardTab } from "./card-admin.js?v=5770383364";
import { fullName } from "./demo-data.js?v=5770383364";
import { t, tr } from "./i18n.js?v=5770383364";
import {
  BREAKS, addDays, availabilityDays, availabilityWindow, formatHours, isNewcomer, leaveBalance, leaveHours, localTime, mondayOf, monthOf,
  paidMinutes,
} from "./model.js?v=5770383364";
import {
  MAX_PER_DEPT, POSITIONS, addEmployee, addPublishedShift, approveRecord, approveSwap, blocker, canEditShift, correctRecord, costOf, dayMark, dayWarnings, extraSlot, hasSkill, isoWeek,
  learnHabits, leaveConflicts, payrollCsv, payrollRows, publishWeek, reassignShift, recordFlags, removeShift, sendPayroll, setDayKind,
  suggestWeek, toApprove, usePlannedEnd, weekDays, weekStatus,
} from "./planner.js?v=5770383364";
import { CONTRACT, DEPT, POSITION, ROLE, dateLabel, esc, euro, shortDate, teamList, time } from "./ui.js?v=5770383364";

const TABS = ["", "rooster", "uren", "verzoeken", "salaris", "team", "kaart"];

// Screen-only choices; not part of the saved demo data.
const ui = { week: null, month: null, flash: "", error: "", confirmRemove: null, editRecord: null, confirmClose: null, addOpen: false, addDraft: null };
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
  closed: () => t`${w.count} diensten op een dichte dag`,
  over: () => t`${tr(DEPT[w.dept])}: ${w.have}, feestdag ${w.need}`,
})[w.kind]();

// --- closed days and holidays (Anouk, test round 2) ---

const DAY_KIND = () => ({ "": t`Gewone dag`, holiday: t`Feestdag`, closed: t`Dicht` });
const HOLIDAY_NAME = (iso) => ({
  "01-01": t`Nieuwjaarsdag`, "04-27": t`Koningsdag`, "12-25": t`Eerste kerstdag`, "12-26": t`Tweede kerstdag`, "12-31": t`Oudejaarsdag`,
})[iso.slice(5)] ?? "";
const holidayTag = (date) => (HOLIDAY_NAME(date) ? `<span class="holiname">${HOLIDAY_NAME(date)}</span>` : "");

/** Normal day, holiday (with the manager's own staffing) or closed; before and after publishing. */
function dayControl(date) {
  const mark = dayMark(ctx.state, date);
  const off = date < ctx.state.today ? "disabled" : "";
  const select = `<select data-act="day-kind" data-date="${date}" aria-label="${t`Soort dag, ${dateLabel(date)}`}" ${off}>
    ${Object.entries(DAY_KIND()).map(([v, label]) => `<option value="${v}" ${v === (mark?.kind ?? "") ? "selected" : ""}>${label}</option>`).join("")}</select>`;
  const staff = mark?.kind === "holiday" ? ["floor", "kitchen"].map((dept) => `<label class="daystaff">${tr(DEPT[dept])}
      <input type="number" min="0" max="${MAX_PER_DEPT}" value="${mark[dept]}" data-act="day-staff" data-date="${date}" data-dept="${dept}" ${off}></label>`).join("") : "";
  return `<div class="daykind">${select}${staff}</div>`;
}

function closeConfirm(date) {
  const n = ctx.state.shifts.filter((s) => s.date === date && s.empId).length;
  return `<div class="confirm small" role="alert"><p>${t`Dag dichtzetten? ${n} diensten vervallen. Iedereen krijgt één bericht.`}</p>
    <div class="row-actions"><button type="button" class="btn small" data-act="close-yes" data-date="${date}">${t`Ja, dichtzetten`}</button>
    <button type="button" class="btn small ghost" data-act="close-no">${t`Nee`}</button></div></div>`;
}

const BLOCK = () => ({ busy: t`werkt al`, leave: t`verlof`, unavailable: t`kan niet`, unknown: t`niet ingevuld` });

/** People of the department who can do the role, free ones first, each with why they might not fit. */
function personOptions(dept, role, date, all, ignoreId, selected, live = false) {
  const { state } = ctx;
  // Published weeks were never asked for availability, so "not filled in" says nothing there.
  const reason = (id) => {
    const why = blocker(state, id, date, all, ignoreId);
    return live && why === "unknown" ? null : why;
  };
  return state.employees.filter((e) => e.dept === dept && hasSkill(e, role))
    .map((e) => ({ e, why: reason(e.id) }))
    .sort((a, b) => Number(Boolean(a.why)) - Number(Boolean(b.why)) || a.e.first.localeCompare(b.e.first))
    .map(({ e, why }) => `<option value="${e.id}" ${e.id === selected ? "selected" : ""}>${esc(fullName(e))}${why ? ` (${BLOCK()[why]})` : ""}</option>`)
    .join("");
}

const X_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

/** mode: "draft" (concept), "live" (published, still changeable) or "fixed" (past or clocked in). */
function chip(s, mode, all) {
  const role = `<span class="role">${tr(ROLE[s.role])} · ${time(s)}</span>`;
  if (mode === "fixed") return `<li class="chip"><span class="who">${nameOf(s.empId)}</span>${role}</li>`;
  const { state } = ctx;
  const found = s.empId && blocker(state, s.empId, s.date, all, s.id);
  const problem = mode === "live" && found === "unknown" ? null : found;
  const note = problem ? `<span class="chip-note">${BLOCK()[problem]}</span>`
    : mode === "draft" && s.fresh ? `<span class="chip-note soft">${t`Nieuw: eerlijk aandeel`}</span>`
    : mode === "draft" && s.why ? `<span class="chip-note soft" title="${t`Zo vaak stond deze persoon de afgelopen ${learned().weeks} weken op deze weekdag ingeroosterd`}">${t`${s.why} van ${learned().weeks} weken`}</span>` : "";
  if (mode === "live" && ui.confirmRemove === s.id) {
    return `<li class="chip edit warn"><span class="who">${nameOf(s.empId)}</span>${role}
      <div class="confirm small" role="alert"><p>${t`Dienst weghalen? ${firstOf(s.empId)} krijgt een bericht.`}</p>
        <div class="row-actions"><button type="button" class="btn small" data-act="pub-remove-yes" data-id="${s.id}">${t`Ja, weghalen`}</button>
        <button type="button" class="btn small ghost" data-act="pub-remove-no">${t`Nee`}</button></div></div></li>`;
  }
  const live = mode === "live";
  return `<li class="chip edit ${s.empId ? "" : "open"} ${problem ? "warn" : ""}">
    <select data-act="${live ? "pub-assign" : "assign"}" data-id="${s.id}" aria-label="${t`Wie werkt deze dienst`}">
      ${live ? "" : `<option value="">${t`Niet ingevuld`}</option>`}
      ${personOptions(s.dept, s.role, s.date, all, s.id, s.empId, live)}
    </select>
    ${role}
    ${note}
    <button type="button" class="x" data-act="${live ? "pub-remove" : "remove"}" data-id="${s.id}" aria-label="${t`Dienst weghalen`}">${X_ICON}</button>
  </li>`;
}

/** In a published week a new shift needs a person straight away, so "add" is a choice of person. */
const addLive = (date, dept, all) => `<select class="add-live" data-act="pub-add" data-date="${date}" data-dept="${dept}" aria-label="${t`Dienst erbij`}">
    <option value="">${t`+ Dienst erbij`}</option>
    ${personOptions(dept, dept === "floor" ? "floor" : "kitchen", date, all, null, null, true)}
  </select>`;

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
  const warnings = weekDays(monday).map((d) => (status === "empty" ? [] : dayWarnings(d, list, dayMark(state, d))));
  const warnCount = warnings.flat().length;
  const lead = {
    published: t`Gepubliceerd: medewerkers zien dit rooster. Wijzig je hier iets, dan krijgt de medewerker een bericht.`,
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
      </section>
      <section class="card">
        <h3 class="sub">${t`Dichte dagen en feestdagen`}</h3>
        <p class="small">${t`Zet een dag hier op dicht of feestdag voordat je het voorstel maakt. Een dichte dag krijgt geen diensten; bij een feestdag kies je zelf hoeveel mensen er werken.`}</p>
        <ul class="rows daymarks">${weekDays(monday).map((d) => `<li><span>${shortDate(d)} ${holidayTag(d)}</span>${dayControl(d)}</li>`).join("")}</ul>
      </section>`;
  }
  const days = weekDays(monday).map((date, i) => {
    const day = list.filter((s) => s.date === date).sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    const cost = costOf(day, state.employees);
    const closed = dayMark(state, date)?.kind === "closed";
    const head = `<header><strong>${dateLabel(date, { weekday: "short" })}</strong><span>${dateLabel(date, { day: "numeric", month: "short" })}</span>
        <span class="rcost">${euro(cost.amount)}</span></header>
      ${holidayTag(date)}${dayControl(date)}${ui.confirmClose === date ? closeConfirm(date) : ""}`;
    if (closed && !day.length) {
      return `<section class="rday closed ${date === state.today ? "today" : ""}">${head}
        <p class="closed-note">${t`Dicht. Niemand ingeroosterd.`}</p></section>`;
    }
    return `<section class="rday ${date === state.today ? "today" : ""}">
      ${head}
      ${warnings[i].length ? `<ul class="warns">${warnings[i].map((w) => `<li>${WARN(w)}</li>`).join("")}</ul>` : `<p class="fine">${t`Bezetting op orde`}</p>`}
      ${["floor", "kitchen"].map((dept) => `<h3 class="dept">${tr(DEPT[dept])} <span class="count">${day.filter((s) => s.dept === dept && s.empId).length}</span></h3>
        <ul class="chips">${day.filter((s) => s.dept === dept).map((s) => chip(s, draft ? "draft" : canEditShift(state, s) ? "live" : "fixed", list)).join("")}</ul>
        ${draft ? `<button type="button" class="link add" data-act="add" data-date="${date}" data-dept="${dept}">${t`Dienst erbij`}</button>`
          : date >= state.today ? addLive(date, dept, list) : ""}`).join("")}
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
const BREAK_LONG = (min) => ({ 0: t`Geen pauze`, 15: t`15 min (rookpauze)`, 30: t`30 min`, 60: t`1 uur` })[min];

/** The manager's own correction of one hours line: times and break, before approving. */
function hoursForm(r, s) {
  return `<tr class="edit-row"><td colspan="8">
    <form class="form inline" data-hours-form data-id="${r.id}">
      <p class="wide small">${s ? t`Gepland: ${time(s)}` : t`Niet ingeroosterd: er is geen geplande tijd.`}
        ${t`${firstOf(r.empId)} krijgt een bericht in de app.`}</p>
      <label>${t`Begin`}<input type="time" name="in" value="${r.in}" required></label>
      <label>${t`Eind`}<input type="time" name="out" value="${r.out ?? ""}" required></label>
      <label>${t`Pauze`}<select name="breakMin">${BREAKS.map((b) => `<option value="${b}" ${b === r.breakMin ? "selected" : ""}>${BREAK_LONG(b)}</option>`).join("")}</select></label>
      <div class="row-actions"><button class="btn small" type="submit">${t`Opslaan`}</button>
        <button class="btn small ghost" type="button" data-act="hours-edit-cancel">${t`Annuleren`}</button></div>
    </form></td></tr>`;
}

const HOURS_ERROR = () => ({
  missing: t`Vul begin- en eindtijd in.`, same: t`Begin en eind zijn gelijk.`,
  long: t`Meer dan 14 uur: klopt dat? Controleer de tijden.`, break: t`De pauze is langer dan de dienst.`,
  approved: t`Deze uren zijn al goedgekeurd.`, gone: t`Deze uren bestaan niet meer.`,
});
const FLAG = (f) => ({
  forgot: () => t`Niet uitgeklokt`,
  unplanned: () => t`Niet ingeroosterd`,
  corrected: () => t`Aangepast door medewerker`,
  managerFixed: () => t`Aangepast door manager`,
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
          const was = r.orig ? `<span class="was">${t`was ${r.orig.in}–${r.orig.out ?? "?"}, ${BREAK_LONG(r.orig.breakMin).toLowerCase()}`}</span>` : "";
          return `<tr ${ui.editRecord === r.id ? 'class="editing"' : ""}>
            <td>${nameOf(r.empId)}</td>
            <td class="num">${s ? time(s) : "–"}</td>
            <td class="num">${r.in}–${r.out ?? "?"}${was}</td>
            <td>${r.out ? BREAK(r.breakMin) : "–"}</td>
            <td>${r.meal ? t`Ja` : "–"}</td>
            <td class="num">${r.out ? hours(paidMinutes(r)) : "–"}</td>
            <td>${flags.map((f) => `<span class="badge ${f.kind === "forgot" ? "open" : "note"}">${FLAG(f)}</span>`).join(" ")}</td>
            <td class="act">${r.out
              ? `<button type="button" class="btn small" data-act="approve" data-id="${r.id}">${t`Goedkeuren`}</button>`
              : s ? `<button type="button" class="btn small ghost" data-act="planned-end" data-id="${r.id}">${t`Eindtijd rooster gebruiken`}</button>` : ""}
              ${ui.editRecord === r.id ? "" : `<button type="button" class="link" data-act="hours-edit" data-id="${r.id}">${t`Aanpassen`}</button>`}</td>
          </tr>${ui.editRecord === r.id ? hoursForm(r, s) : ""}`;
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

const LANG_NAME = { nl: "Nederlands", en: "English", es: "Español" };

/** Adding an employee (test rounds 1 and 2): the PIN is made by the app, random and not easy to guess. */
function addForm() {
  const d = ui.addDraft ?? { dept: "floor", position: "floor", contract: "zero", contractMax: 3, wage: 18, lang: "nl", leaveHours: 0 };
  const opt = (value, label, chosen) => `<option value="${value}" ${String(value) === String(chosen) ? "selected" : ""}>${label}</option>`;
  if (!ui.addOpen) {
    return `<div class="tabhead"><h2>${t`Team`} <span class="count">${ctx.state.employees.length}</span></h2>
      <button type="button" class="btn" data-act="add-open">${t`Medewerker toevoegen`}</button></div>`;
  }
  return `<h2>${t`Team`} <span class="count">${ctx.state.employees.length}</span></h2>
    <section class="card">
      <h3 class="sub">${t`Medewerker toevoegen`}</h3>
      <form class="form addemp" data-add-form>
        <label>${t`Voornaam`}<input type="text" name="first" maxlength="40" value="${esc(d.first ?? "")}" required></label>
        <label>${t`Achternaam`}<input type="text" name="last" maxlength="40" value="${esc(d.last ?? "")}" required></label>
        <label>${t`Afdeling`}<select name="dept">${Object.keys(POSITIONS).map((k) => opt(k, tr(DEPT[k]), d.dept)).join("")}</select></label>
        <label>${t`Functie`}<select name="position">${Object.entries(POSITIONS).map(([dept, list]) =>
          `<optgroup label="${tr(DEPT[dept])}">${list.map((p) => opt(p, tr(POSITION[p]), d.position)).join("")}</optgroup>`).join("")}</select></label>
        <label>${t`Contract`}<select name="contract">${Object.keys(CONTRACT).map((k) => opt(k, tr(CONTRACT[k]), d.contract)).join("")}</select></label>
        <label>${t`Maximaal diensten per week`}<input type="number" name="contractMax" min="1" max="7" value="${esc(d.contractMax)}" required></label>
        <label>${t`Uurloon (euro)`}<input type="number" name="wage" min="0.01" max="100" step="0.01" value="${esc(d.wage)}" required></label>
        <label>${t`Verlofuren per jaar (alleen vast contract)`}<input type="number" name="leaveHours" min="0" max="400" value="${esc(d.leaveHours ?? 0)}"></label>
        <label>${t`Taal`}<select name="lang">${Object.entries(LANG_NAME).map(([k, name]) => opt(k, name, d.lang)).join("")}</select></label>
        <p class="wide small">${t`De app maakt zelf een inklokcode die niet makkelijk te raden is. De nieuwe medewerker ziet die in de eigen app en krijgt een welkomstscherm.`}</p>
        <div class="row-actions wide"><button class="btn" type="submit">${t`Toevoegen`}</button>
          <button class="btn ghost" type="button" data-act="add-close">${t`Annuleren`}</button></div>
      </form>
    </section>`;
}

const ADD_ERROR = () => ({
  name: t`Vul voor- en achternaam in (hooguit 40 tekens).`,
  dept: t`Kies een afdeling.`,
  position: t`Deze functie hoort niet bij die afdeling.`,
  contract: t`Kies een contract.`,
  max: t`Kies 1 tot 7 diensten per week.`,
  wage: t`Vul een uurloon in, bijvoorbeeld 18,00.`,
  leave: t`Vul de verlofuren in: 0 tot 400.`,
  lang: t`Kies een taal.`,
});

function saveEmployee(form) {
  const data = Object.fromEntries(new FormData(form));
  const res = addEmployee(ctx.state, data, () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32);
  if (res.error) {
    ui.addDraft = data;
    ui.error = ADD_ERROR()[res.error];
  } else {
    const e = res.employee;
    Object.assign(ui, { addOpen: false, addDraft: null });
    ui.flash = t`${esc(fullName(e))} is toegevoegd. Inklokcode: ${e.pin}. Geef die persoonlijk door; ${esc(e.first)} ziet hem ook in de eigen app.`;
  }
  ctx.save();
  ctx.render();
}

function teamTab() {
  const { state } = ctx;
  const month = monthOf(state.today);
  return `${addForm()}${flash()}
    <section class="card">
      <table class="table">
        <thead><tr><th>${t`Naam`}</th><th>${t`Afdeling`}</th><th>${t`Functie`}</th><th>${t`Contract`}</th>
          <th class="num">${t`Uren deze maand`}</th><th class="num">${t`Verlof over`}</th><th class="num">${t`Beschikbaarheid ingevuld`}</th></tr></thead>
        <tbody>${state.employees.map((e) => {
          const min = state.records.filter((r) => r.empId === e.id && monthOf(r.date) === month).reduce((m, r) => m + paidMinutes(r), 0);
          const { filled, total } = availabilityDays(state, e.id); // approved leave needs no answer
          return `<tr><td>${esc(fullName(e))}${isNewcomer(e, state.today) ? ` <span class="badge note">${t`Nieuw`}</span>` : ""}</td><td>${tr(DEPT[e.dept])}</td><td>${tr(POSITION[e.position])}</td><td>${tr(CONTRACT[e.contract])}</td>
            <td class="num">${hours(min)}</td><td class="num">${e.contract === "fixed" ? t`${leaveBalance(e, state.leave).left} uur` : "–"}</td>
            <td class="num ${filled < total ? "short" : ""}">${filled}/${total}</td></tr>`;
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
    case "close-no": ui.confirmClose = null; break;
    case "close-yes": {
      ui.confirmClose = null;
      const date = el.dataset.date;
      const res = setDayKind(state, date, "closed");
      if (res.error) ui.error = DAY_ERROR()[res.error];
      else ui.flash = t`${shortDate(date)} staat op dicht. ${res.removed} diensten vervallen; iedereen krijgt één bericht.`;
      break;
    }
    case "add-open": ui.addOpen = true; break;
    case "add-close": Object.assign(ui, { addOpen: false, addDraft: null }); break;
    case "pub-remove": ui.confirmRemove = id; break;
    case "pub-remove-no": ui.confirmRemove = null; break;
    case "pub-remove-yes": {
      ui.confirmRemove = null;
      const name = firstOf(state.shifts.find((s) => s.id === id)?.empId);
      if (removeShift(state, id)) ui.error = CHANGE_ERROR().locked;
      else ui.flash = t`Dienst weggehaald. ${name} krijgt een bericht.`;
      break;
    }
    case "add": state.drafts.push(extraSlot(el.dataset.date, el.dataset.dept, state.drafts)); break;
    case "remove": state.drafts = state.drafts.filter((s) => s !== draft()); break;
    case "approve": approveRecord(record()); if (ui.editRecord === id) ui.editRecord = null; break;
    case "hours-edit": ui.editRecord = id; break;
    case "hours-edit-cancel": ui.editRecord = null; break;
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

const DAY_ERROR = () => ({
  past: t`Deze dag is al voorbij.`,
  locked: t`Op deze dag is al iemand ingeklokt. Haal de diensten één voor één weg.`,
});

/** The manager chooses normal day, holiday or closed. Closing a published day asks first (it sends messages). */
function changeDay(el) {
  const { state } = ctx;
  const date = el.dataset.date;
  if (el.dataset.act === "day-staff") {
    setDayKind(state, date, "holiday", { [el.dataset.dept]: el.value });
  } else {
    const kind = el.value || null;
    const wasClosed = dayMark(state, date)?.kind === "closed";
    if (kind === "closed" && state.shifts.some((s) => s.date === date)) {
      ui.confirmClose = date;
      ctx.render();
      return;
    }
    ui.confirmClose = null;
    const res = setDayKind(state, date, kind);
    if (res.error) ui.error = DAY_ERROR()[res.error];
    else if (kind === "closed") ui.flash = t`${shortDate(date)} staat op dicht. Het voorstel plant deze dag niet in.`;
    else if (kind === "holiday") ui.flash = t`${shortDate(date)} is een feestdag. Kies hoeveel mensen er werken.`;
    else ui.flash = wasClosed && weekStatus(state, mondayOf(date)) !== "empty"
      ? t`${shortDate(date)} is weer open. Voeg diensten toe of maak het voorstel opnieuw.`
      : t`${shortDate(date)} is weer een gewone dag.`;
  }
  ctx.save();
  ctx.render();
}

const CHANGE_ERROR = () => ({
  busy: t`Die persoon werkt die dag al. Iemand mag maar één dienst per dag hebben.`,
  locked: t`Deze dienst is al begonnen of voorbij en kan niet meer veranderen.`,
  skill: t`Deze persoon kan deze dienst niet doen.`,
  gone: t`Deze dienst bestaat niet meer.`,
  closed: t`Op deze dag is Bilboa dicht.`,
});

/** A change to a published week: the same day rule as publishing, and a message to the employee. */
function changeLive(el) {
  const { state } = ctx;
  if (!el.value) return;
  let error;
  if (el.dataset.act === "pub-add") error = addPublishedShift(state, el.dataset.date, el.dataset.dept, el.value).error;
  else {
    error = reassignShift(state, el.dataset.id, el.value);
    if (error === "same") error = null;
  }
  if (error) ui.error = CHANGE_ERROR()[error];
  else ui.flash = t`Aangepast. ${firstOf(el.value)} krijgt een bericht in de app.`;
  ctx.save();
  ctx.render();
}

/** The manager's correction of an hours line; the employee gets a message, approving stays a separate step. */
function saveHours(form) {
  const data = Object.fromEntries(new FormData(form));
  const r = ctx.state.records.find((x) => x.id === form.dataset.id);
  const error = correctRecord(ctx.state, form.dataset.id, data);
  if (error) ui.error = HOURS_ERROR()[error];
  else {
    ui.editRecord = null;
    ui.flash = t`Uren aangepast. ${firstOf(r.empId)} krijgt een bericht. Keur ze daarna goed.`;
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
    const addFormEl = ev.target.closest("form[data-add-form]");
    if (addFormEl?.closest('[data-view="manager"]')) {
      ev.preventDefault();
      saveEmployee(addFormEl);
      return;
    }
    const hoursForm = ev.target.closest("form[data-hours-form]");
    if (hoursForm?.closest('[data-view="manager"]')) {
      ev.preventDefault();
      saveHours(hoursForm);
      return;
    }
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
    if (!el.closest('[data-view="manager"]')) return;
    if (el.dataset.act === "day-kind" || el.dataset.act === "day-staff") {
      changeDay(el);
      return;
    }
    if (el.dataset.act === "pub-assign" || el.dataset.act === "pub-add") {
      changeLive(el);
      return;
    }
    if (el.dataset.act !== "assign") return;
    const s = ctx.state.drafts.find((x) => x.id === el.dataset.id);
    s.empId = el.value || null;
    s.why = 0; // chosen by the manager, not by the suggestion
    ctx.save();
    ctx.render();
  });
}
