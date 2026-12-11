// The employee app, made for a phone (Tim, 10 Dec 2026): four screens to swipe between
// (my week, team, messages, learning: learn-view.js) and a menu button for the things you need now and then.

import { fullName } from "./demo-data.js?v=5770383364";
import { LANGS, chooseLang, langChoice, phoneLang, t, tr } from "./i18n.js?v=5770383364";
import {
  BREAKS, addDays, availabilityDays, canCorrect, canSetAvailability, fillAvailability, checkCorrection, checkLeave, daysBetween, earnedInMonth, inbox,
  isRunning, LEAVE_HOURS_PER_DAY, lastPublishedDay, leaveBalance, leaveHours, localTime, monthOf, myWeeks,
  nextAvailability, onboarding, paidMinutes, formatHours, swapCandidates, weekday,
} from "./model.js?v=5770383364";
import { isoWeek } from "./planner.js?v=5770383364";
import { learnAct, learnPanel, learnSheet, learnTitle, mountLearn, resetLearn } from "./learn-view.js?v=5770383364";
import { CONTRACT, ROLE, dateLabel, esc, euro, shortDate, teamList, time } from "./ui.js?v=5770383364";

const SHEETS = ["beschikbaar", "verlof", "ruilen", "uren", "taal", "leren"];

// Screen-only choices (which screen, which form is open); not part of the saved demo data.
const ui = { panel: 0, menu: false, showPin: false, day: null, editing: null, swapShift: "", error: "", flash: "", draft: {} };
let ctx;

const emp = (id) => ctx.state.employees.find((e) => e.id === id);
const shiftById = (id) => ctx.state.shifts.find((s) => s.id === id);
const me = () => emp(ctx.state.me);
const upcoming = (id) => ctx.state.shifts
  .filter((s) => s.empId === id && s.date >= ctx.state.today)
  .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));

const breakLabel = (min) => ({ 0: t`Geen pauze`, 15: t`15 min (rookpauze)`, 30: t`30 min`, 60: t`1 uur` })[min];
const RECORD_STATUS = () => ({ approved: t`Goedgekeurd`, pending: t`Wacht op goedkeuring`, open: t`Niet uitgeklokt` });
const LEAVE_STATUS = () => ({ pending: t`Aangevraagd`, approved: t`Goedgekeurd`, declined: t`Afgewezen` });
const SWAP_STATUS = () => ({
  requested: t`Wacht op collega`, accepted: t`Wacht op manager`, declined: t`Collega kan niet`, approved: t`Goedgekeurd`,
  rejected: t`Afgewezen`,
});
const badge = (status, label) => `<span class="badge ${status}">${label}</span>`;
const relDay = (iso) => {
  const diff = daysBetween(ctx.state.today, iso);
  return diff === 0 ? t`Vandaag` : diff === 1 ? t`Morgen` : dateLabel(iso, { weekday: "long" });
};

// Simple line icons (no emojis: Tim wants it business-like).
const ICON = {
  calendar: '<path d="M4 7h16v13H4zM4 11h16M8 4v5M16 4v5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>',
  swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/>',
  desk: '<path d="M3 5h18v11H3zM8 20h8M12 16v4"/>',
  pad: '<path d="M6 3h12v18H6zM11 18h2"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
};
const icon = (name) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICON[name]}</svg>`;

const flash = () => {
  const out = ui.error ? `<p class="alert" role="alert">${ui.error}</p>`
    : ui.flash ? `<p class="ok" role="status">${ui.flash}</p>` : "";
  ui.error = "";
  ui.flash = "";
  return out;
};

// --- the three swipe screens ---

function shiftCard(s, next) {
  const team = ctx.state.shifts.filter((x) => x.date === s.date && x.dept === s.dept && x.empId !== s.empId)
    .map((x) => esc(emp(x.empId).first));
  return `<li class="shift ${next ? "next" : ""}">
    <div class="when"><span class="day">${relDay(s.date)}</span><span class="date">${dateLabel(s.date, { day: "numeric", month: "long" })}</span></div>
    <div class="what"><span class="hours">${time(s)}</span><span class="role">${tr(ROLE[s.role])}</span></div>
    ${team.length ? `<p class="with">${t`Met ${team.join(", ")}`}</p>` : ""}
  </li>`;
}

/** Welcome card for a new employee (Sara, test round 2): what to do first, when the schedule comes, who to ask. */
function welcome() {
  const { state } = ctx;
  const ob = onboarding(state, state.me);
  if (!ob.show) return "";
  const person = me();
  const managers = state.managers.map((m) => esc(fullName(m))).join(t` en `);
  const step = (done, label, action = "") => `<li class="${done ? "done" : ""}"><span class="tick" aria-hidden="true"></span>
    <span>${label}${done ? `<span class="sr-only"> ${t`(klaar)`}</span>` : ""}</span>${done ? "" : action}</li>`;
  const first = ob.first
    ? t`Je eerste dienst: ${dateLabel(ob.first.date)}, ${time(ob.first)}.`
    : t`Je eerste dienst: nog niet gepland. Het rooster staat steeds twee weken vooruit; zodra je bent ingeroosterd, zie je je diensten hier onder Mijn week.`;
  return `<section class="card welcome">
    <h2 class="title">${t`Welkom bij Bilboa, ${esc(person.first)}`}</h2>
    <p>${first}</p>
    <ul class="checklist">
      ${step(ob.steps.pin, t`Bekijk je inklokcode bovenaan. Die is alleen van jou: deel hem niet.`)}
      ${step(ob.steps.availability, t`Vul je beschikbaarheid in`, `<a class="link" href="#medewerker/beschikbaar">${t`Invullen`}</a>`)}
      ${step(ob.steps.learn, t`Speel je eerste ronde Leren`, `<button type="button" class="link" data-act="panel" data-i="3">${t`Naar Leren`}</button>`)}
    </ul>
    <p class="small">${t`Je contract: ${tr(CONTRACT[person.contract]).toLowerCase()}, hooguit ${person.contractMax ?? 3} diensten per week.`}
      ${t`Vragen? Je leidinggevenden zijn ${managers}.`}</p>
  </section>`;
}

function weekPanel() {
  const { thisWeek, nextWeek } = myWeeks(ctx.state.shifts, ctx.state.me, ctx.state.today);
  const first = thisWeek[0] ?? nextWeek[0];
  const list = (shifts) => `<ul class="shifts">${shifts.map((s) => shiftCard(s, s === first)).join("")}</ul>`;
  return `${welcome()}
    <h2 class="title">${t`Deze week`}</h2>
    ${thisWeek.length ? list(thisWeek) : `<p class="empty">${t`Je hebt deze week geen diensten meer.`}</p>`}
    <h2 class="title soft">${t`Volgende week`}</h2>
    ${nextWeek.length ? list(nextWeek) : `<p class="empty">${t`Nog geen diensten volgende week.`}</p>`}`;
}

function teamPanel() {
  const { state } = ctx;
  const last = lastPublishedDay(state.today);
  const days = [];
  for (let d = state.today; d <= last; d = addDays(d, 1)) days.push(d);
  if (!days.includes(ui.day)) ui.day = state.today;
  const working = new Set(upcoming(state.me).map((s) => s.date));
  return `
    <h2 class="title">${t`Wie werkt wanneer`}</h2>
    <div class="days" role="group" aria-label="${t`Kies een dag`}">
      ${days.map((d) => `<button type="button" data-act="day" data-day="${d}" aria-pressed="${d === ui.day}" class="${working.has(d) ? "work" : ""}">
        <span>${dateLabel(d, { weekday: "short" })}</span><strong>${Number(d.slice(8))}</strong></button>`).join("")}
    </div>
    <div class="card">
      <h3 class="dayhead">${dateLabel(ui.day)}</h3>
      ${teamList(state, ui.day)}
    </div>
    <p class="hint">${t`Een rood randje: daar werk jij ook.`}</p>`;
}

function messagesPanel() {
  const { state } = ctx;
  const { action, info } = inbox(state, state.me, localTime());
  const actionItem = (a) => {
    if (a.kind === "clockout") {
      return `<li class="msg act"><p>${t`Je bent op ${dateLabel(a.date)} niet uitgeklokt.`}</p>
        <a class="btn small" href="#medewerker/uren" data-act="fix" data-id="${a.id}">${t`Eindtijd invullen`}</a></li>`;
    }
    if (a.kind === "availability") {
      return `<li class="msg act"><p>${t`Nog ${a.count} dagen beschikbaarheid in te vullen.`}</p>
        <a class="btn small" href="#medewerker/beschikbaar">${t`Invullen`}</a></li>`;
    }
    const w = state.swaps.find((x) => x.id === a.id);
    const s = shiftById(w.shiftId);
    return `<li class="msg act"><p><strong>${esc(fullName(emp(w.from)))}</strong> ${t`vraagt of je deze dienst wilt overnemen:`}</p>
      <p class="strong">${dateLabel(s.date)} · ${time(s)} · ${tr(ROLE[s.role])}</p>
      ${w.message ? `<p class="quote">${esc(w.message)}</p>` : ""}
      <div class="row-actions">
        <button type="button" class="btn small" data-act="swap-accept" data-id="${w.id}">${t`Overnemen`}</button>
        <button type="button" class="btn small ghost" data-act="swap-decline" data-id="${w.id}">${t`Kan niet`}</button>
      </div></li>`;
  };
  const infoItem = (i) => {
    if (i.kind === "notice") {
      const n = state.notices.find((x) => x.id === i.id);
      if (n.kind === "hours") {
        const r = n.record;
        return `<li class="msg"><p>${t`Je manager heeft je uren aangepast:`}</p>
          <p class="strong">${dateLabel(r.date)} · ${r.in}–${r.out} · ${breakLabel(r.breakMin)}</p>
          <p class="small">${t`Eerst: ${n.was.in}–${n.was.out ?? "?"} · ${breakLabel(n.was.breakMin)}`}</p></li>`;
      }
      const when = `${dateLabel(n.shift.date)} · ${time(n.shift)} · ${tr(ROLE[n.shift.role])}`;
      const what = { assigned: t`Je manager heeft je ingeroosterd:`, removed: t`Je manager heeft deze dienst van je weggehaald:`,
        closed: t`Bilboa is die dag dicht. Je dienst vervalt:` }[n.kind];
      return `<li class="msg"><p>${what}</p>
        <p class="strong">${when}</p></li>`;
    }
    if (i.kind === "leave") {
      const l = state.leave.find((x) => x.id === i.id);
      return `<li class="msg"><p>${t`Verlof ${shortDate(l.from)} – ${shortDate(l.to)}`}</p>${badge(l.status, LEAVE_STATUS()[l.status])}</li>`;
    }
    const w = state.swaps.find((x) => x.id === i.id);
    const s = shiftById(w.shiftId);
    return `<li class="msg"><p>${t`Ruilen ${shortDate(s.date)} met ${esc(emp(w.to).first)}`}</p>${badge(w.status, SWAP_STATUS()[w.status])}</li>`;
  };
  const changes = info.filter((i) => i.kind === "notice");
  const requests = info.filter((i) => i.kind !== "notice");
  return `
    <h2 class="title">${t`Berichten`}</h2>
    ${flash()}
    ${action.length ? `<ul class="msgs">${action.map(actionItem).join("")}</ul>` : `<p class="empty">${t`Er wacht niets op je.`}</p>`}
    ${changes.length ? `<h2 class="title soft">${t`Wijzigingen van je manager`}</h2><ul class="msgs">${changes.map(infoItem).join("")}</ul>` : ""}
    ${requests.length ? `<h2 class="title soft">${t`Je aanvragen`}</h2><ul class="msgs">${requests.map(infoItem).join("")}</ul>` : ""}`;
}

// --- menu screens: things you need now and then ---

/** One line per sheet that says which weeks already stand, so nobody fills in days that change nothing. */
function fixedNote(fixed) {
  if (!fixed.size) return "";
  const weeks = [...new Set([...fixed].map(isoWeek))];
  const which = weeks.length === 1 ? t`Week ${weeks[0]} staat al vast` : t`Week ${weeks.join(", ")} staan al vast`;
  return `<p class="note-fixed">${which}${t`: het rooster is gepubliceerd. Die dagen kun je niet meer aanpassen; je ziet er je dienst of Vrij.`}</p>`;
}

function availabilitySheet() {
  const { state } = ctx;
  const win = availabilityDays(state, state.me);
  const cells = [];
  for (let i = 0; i < weekday(win.from); i++) cells.push(`<span></span>`);
  for (const d of win.days) {
    // Approved leave: shown as "Verlof" and not tappable, whatever was filled in before.
    if (win.leave.has(d)) {
      cells.push(`<span class="cell leave" aria-label="${dateLabel(d)}: ${t`verlof`}"><span class="num">${Number(d.slice(8))}</span>
        <span class="mark">${t`Verlof`}</span></span>`);
      continue;
    }
    // Published week: the schedule stands, so the day shows the own shift (or "Vrij") and cannot be tapped.
    if (win.fixed.has(d)) {
      const shift = state.shifts.find((s) => s.empId === state.me && s.date === d);
      const mark = shift ? shift.start : t`Vrij`;
      const label = shift ? t`rooster staat vast, dienst ${time(shift)}` : t`rooster staat vast, vrij`;
      cells.push(`<span class="cell fixed${shift ? " has-shift" : ""}" aria-label="${dateLabel(d)}: ${label}"><span class="num">${Number(d.slice(8))}</span>
        <span class="mark">${mark}</span></span>`);
      continue;
    }
    const value = state.availability[`${state.me}:${d}`];
    const status = value === "yes" ? t`beschikbaar` : value === "no" ? t`niet beschikbaar` : t`niet ingevuld`;
    cells.push(`<button type="button" data-act="avail" data-day="${d}" class="cell ${value ?? "unset"}"
      aria-label="${dateLabel(d)}: ${status}"><span class="num">${Number(d.slice(8))}</span>
      <span class="mark">${value === "yes" ? t`Ja` : value === "no" ? t`Nee` : ""}</span></button>`);
  }
  const heads = [0, 1, 2, 3, 4, 5, 6].map((i) => `<span class="head">${dateLabel(addDays(win.from, i), { weekday: "short" })}</span>`);
  return `
    <p class="lead">${t`${dateLabel(win.from)} tot en met ${dateLabel(win.to)}. Tik op een dag: ja, nee of leeg. De manager maakt hiermee het rooster.`}</p>
    <div class="card">
      <p class="strong">${t`${win.filled} van ${win.total} dagen ingevuld`}</p>
      ${fixedNote(win.fixed)}
      ${win.leave.size ? `<p class="small">${t`Dagen met goedgekeurd verlof staan op Verlof; daar plant de manager je niet in.`}</p>` : ""}
      <div class="cal">${heads.join("")}${cells.join("")}</div>
    </div>
    <button type="button" class="btn ghost full" data-act="avail-all" data-value="yes">${t`Lege dagen op ja`}</button>`;
}

function leaveSheet() {
  const { state } = ctx;
  const person = me();
  const mine = state.leave.filter((l) => l.empId === person.id && l.status !== "cancelled")
    .sort((a, b) => a.from.localeCompare(b.from));
  const fixed = person.contract === "fixed";
  const bal = fixed ? leaveBalance(person, state.leave) : null;
  const min = addDays(state.today, 1);
  return `
    ${fixed ? `<div class="card accent"><p class="label">${t`Saldo over`}</p><p class="big">${t`${bal.left} uur`}</p>
      <p class="small">${t`van ${bal.total} uur dit jaar · ${bal.approved} uur goedgekeurd · ${bal.pending} uur aangevraagd`}</p>
    </div>` : `<p class="lead">${t`Je hebt een nul-urencontract: je hebt geen verlofsaldo. Vraag hier vrije dagen aan, dan plant de manager je die dagen niet in.`}</p>`}
    <div class="card">
      <h3 class="sub">${t`Verlof aanvragen`}</h3>
      ${flash()}
      <form class="form" data-form="leave">
        <label>${t`Van`}<input type="date" name="from" min="${min}" value="${esc(ui.draft.from ?? "")}" required></label>
        <label>${t`Tot en met`}<input type="date" name="to" min="${min}" value="${esc(ui.draft.to ?? "")}" required></label>
        <label class="wide">${t`Toelichting (niet verplicht)`}<input type="text" name="note" maxlength="140" value="${esc(ui.draft.note ?? "")}"></label>
        <button class="btn" type="submit">${t`Aanvragen`}</button>
      </form>
      ${fixed ? `<p class="small">${t`Een verlofdag telt als ${LEAVE_HOURS_PER_DAY} uur.`}</p>` : ""}
    </div>
    <div class="card">
      <h3 class="sub">${t`Mijn aanvragen`}</h3>
      <ul class="rows">${mine.map((l) => `<li>
        <span>${shortDate(l.from)} – ${shortDate(l.to)}${l.note ? `<br><span class="small">${esc(l.note)}</span>` : ""}</span>
        <span class="role">${fixed ? t`${leaveHours(l.from, l.to)} uur` : ""}</span>
        <span>${badge(l.status, LEAVE_STATUS()[l.status])}
          ${l.status === "pending" ? `<button type="button" class="link" data-act="leave-cancel" data-id="${l.id}">${t`Intrekken`}</button>` : ""}</span>
      </li>`).join("") || `<li class="muted">${t`Nog geen aanvragen.`}</li>`}</ul>
    </div>`;
}

function swapSheet() {
  const { state } = ctx;
  const person = me();
  const active = (w) => ["requested", "accepted"].includes(w.status);
  const outgoing = state.swaps.filter((w) => w.from === person.id && w.status !== "cancelled");
  const taken = new Set(state.swaps.filter(active).map((w) => w.shiftId));
  const offerable = upcoming(person.id).filter((s) => s.date > state.today && !taken.has(s.id));
  if (!offerable.some((s) => s.id === ui.swapShift)) ui.swapShift = offerable[0]?.id ?? "";
  const chosen = shiftById(ui.swapShift);
  const candidates = chosen ? swapCandidates(chosen, state.employees, state.shifts) : [];
  return `
    <p class="lead">${t`Vraag een collega om een dienst over te nemen. Zegt die ja, dan keurt de manager de ruil goed.`}</p>
    <div class="card">
      ${flash()}
      ${offerable.length ? `<form class="form" data-form="swap">
        <label class="wide">${t`Welke dienst`}<select name="shift" data-act="swap-shift">
          ${offerable.map((s) => `<option value="${s.id}" ${s.id === ui.swapShift ? "selected" : ""}>${shortDate(s.date)} · ${time(s)} · ${tr(ROLE[s.role])}</option>`).join("")}
        </select></label>
        ${candidates.length ? `<label class="wide">${t`Aan wie`}<select name="to">
          ${candidates.map((e) => `<option value="${e.id}">${esc(fullName(e))}</option>`).join("")}</select></label>
          <label class="wide">${t`Kort bericht`}<input type="text" name="message" maxlength="140"></label>
          <button class="btn" type="submit">${t`Verzoek sturen`}</button>`
        : `<p class="muted wide">${t`Niemand van je afdeling is die dag vrij en kan deze dienst doen.`}</p>`}
      </form>
      <p class="small">${t`Je ziet alleen collega's van je afdeling die die dag vrij zijn.`}</p>`
      : `<p class="muted">${t`Je hebt geen diensten die je kunt ruilen.`}</p>`}
    </div>
    <div class="card">
      <h3 class="sub">${t`Mijn ruilverzoeken`}</h3>
      <ul class="rows">${outgoing.map((w) => {
        const s = shiftById(w.shiftId);
        return `<li><span>${shortDate(s.date)} · ${time(s)}<br><span class="small">${t`aan ${esc(fullName(emp(w.to)))}`}</span></span>
          <span></span>
          <span>${badge(w.status, SWAP_STATUS()[w.status])}
          ${w.status === "requested" ? `<button type="button" class="link" data-act="swap-cancel" data-id="${w.id}">${t`Intrekken`}</button>` : ""}</span></li>`;
      }).join("") || `<li class="muted">${t`Nog geen ruilverzoeken.`}</li>`}</ul>
    </div>`;
}

function hoursSheet() {
  const { state } = ctx;
  const person = me();
  const month = monthOf(state.today);
  const mine = state.records.filter((r) => r.empId === person.id && monthOf(r.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date));
  const earned = earnedInMonth(state.records, person.id, month, person.wage);
  const at = localTime();
  const row = (r) => {
    const running = isRunning(r, state.today, at);
    if (ui.editing === r.id) {
      return `<li class="edit"><form class="form" data-form="correct" data-id="${r.id}">
        <p class="wide strong">${dateLabel(r.date)}</p>
        <label>${t`Begin`}<input type="time" name="in" value="${r.in}" required></label>
        <label>${t`Eind`}<input type="time" name="out" value="${r.out ?? ""}" required></label>
        <label class="wide">${t`Pauze`}<select name="breakMin">${BREAKS.map((b) => `<option value="${b}" ${b === r.breakMin ? "selected" : ""}>${breakLabel(b)}</option>`).join("")}</select></label>
        <label class="check wide"><input type="checkbox" name="meal" ${r.meal ? "checked" : ""}> ${t`Personeelsmaaltijd gehad`}</label>
        <div class="row-actions wide">
          <button class="btn" type="submit">${t`Opslaan`}</button>
          <button class="btn ghost" type="button" data-act="edit-cancel">${t`Annuleren`}</button>
        </div></form></li>`;
    }
    return `<li class="hours">
      <span>${shortDate(r.date)}<br><span class="small">${r.in}–${r.out ?? "?"} · ${breakLabel(r.breakMin)}${r.corrected ? ` · ${t`aangepast`}` : ""}</span></span>
      <span class="time">${r.out ? formatHours(paidMinutes(r)) : ""}</span>
      <span>${running ? badge("working", t`Ingeklokt`) : badge(r.status, RECORD_STATUS()[r.status])}
        ${canCorrect(r) && !running ? `<button type="button" class="link" data-act="edit" data-id="${r.id}">${t`Aanpassen`}</button>` : ""}</span></li>`;
  };
  return `
    <div class="card accent">
      <p class="label">${t`Verdiend in ${dateLabel(state.today, { month: "long" })}`}</p>
      <p class="big">${euro(earned.amount)}</p>
      <p class="small">${t`${euro(earned.approvedAmount)} goedgekeurd · ${euro(earned.amount - earned.approvedAmount)} wacht op goedkeuring · ${euro(person.wage)} per uur`}</p>
    </div>
    <div class="card">
      <h3 class="sub">${t`Mijn uren deze maand`}</h3>
      ${flash()}
      <p class="small">${t`Vergeten uit te klokken of een fout? Pas je tijden aan; de manager keurt ze daarna goed.`}</p>
      <ul class="rows">${mine.map(row).join("") || `<li class="muted">${t`Nog geen uren deze maand.`}</li>`}</ul>
    </div>`;
}

function langSheet() {
  const options = [["auto", t`Automatisch (taal van je telefoon: ${LANGS[phoneLang()]})`], ...Object.entries(LANGS)];
  return `<div class="card"><ul class="choices-list">${options.map(([code, name]) => `<li>
    <button type="button" data-act="lang" data-lang="${code}" aria-pressed="${langChoice === code}">${name}</button></li>`).join("")}</ul></div>`;
}

// --- shell ---

function header() {
  const person = me();
  return `<header class="app-head">
    <span class="word">Bilboa</span>
    <h1>${esc(fullName(person))}</h1>
    <button type="button" class="pin" data-act="pin" aria-pressed="${ui.showPin}">
      <span class="pin-label">${t`Inklokcode`}</span>
      <span class="pin-code">${ui.showPin ? person.pin : "&bull;&bull;&bull;&bull;"}</span>
      <span class="pin-hint">${ui.showPin ? t`Tik om te verbergen` : t`Tik om te zien`}</span>
    </button>
  </header>`;
}

function menu() {
  const item = (href, name, label) => `<li><a href="${href}">${icon(name)}<span>${label}</span>${icon("chevron")}</a></li>`;
  return `<div class="menu" ${ui.menu ? "" : "hidden"} id="menu">
    <button type="button" class="scrim" data-act="menu" aria-label="${t`Menu sluiten`}"></button>
    <nav class="menu-sheet" tabindex="-1" aria-label="${t`Menu`}">
      <ul class="menu-list">
        ${item("#medewerker/beschikbaar", "calendar", t`Beschikbaarheid`)}
        ${item("#medewerker/verlof", "sun", t`Verlof`)}
        ${item("#medewerker/ruilen", "swap", t`Dienst ruilen`)}
        ${item("#medewerker/uren", "clock", t`Gewerkte uren en verdiend`)}
        ${item("#medewerker/taal", "globe", t`Taal`)}
      </ul>
      <p class="menu-demo">${t`Alleen in de demo`}</p>
      <label class="demo-who">${icon("user")}<span>${t`Bekijk als`}</span>
        <select data-act="me">${ctx.state.employees.map((e) => `<option value="${e.id}" ${e.id === ctx.state.me ? "selected" : ""}>${esc(fullName(e))}</option>`).join("")}</select></label>
      <ul class="menu-list">
        ${item("#manager", "desk", t`Bekijk als manager (laptop)`)}
        ${item("#inklokken", "pad", t`Inklokscherm in het restaurant`)}
      </ul>
    </nav>
  </div>`;
}

export function employeeView(context) {
  ctx = context;
  const sheet = SHEETS.includes(ctx.sub) ? ctx.sub : null;
  if (sheet) {
    // Body first, so the title follows a round the learning screen just closed.
    const body = { beschikbaar: availabilitySheet, verlof: leaveSheet, ruilen: swapSheet, uren: hoursSheet, taal: langSheet, leren: () => learnSheet(ctx) }[sheet]();
    const titles = { beschikbaar: t`Beschikbaarheid`, verlof: t`Verlof`, ruilen: t`Dienst ruilen`, uren: t`Gewerkte uren en verdiend`, taal: t`Taal`, leren: learnTitle() };
    return `<div class="app" data-view="employee">
      <header class="sheet-head"><a class="back" href="#medewerker">${icon("back")}<span>${t`Terug`}</span></a><h1>${titles[sheet]}</h1></header>
      <div class="sheet">${body}</div></div>`;
  }
  ui.menu = false;
  const count = inbox(ctx.state, ctx.state.me, localTime()).action.length;
  const labels = [t`Mijn week`, t`Team`, t`Berichten`, t`Leren`];
  return `<div class="app" data-view="employee">
    ${header()}
    <nav class="seg" aria-label="${t`Schermen`}">${labels.map((label, i) => `<button type="button" data-act="panel" data-i="${i}"
      aria-current="${i === ui.panel}">${label}${i === 2 && count ? `<span class="dotcount" aria-label="${t`${count} nieuw`}">${count}</span>` : ""}</button>`).join("")}</nav>
    <div class="pager" data-pager>
      <section class="panel" aria-label="${labels[0]}">${weekPanel()}</section>
      <section class="panel" aria-label="${labels[1]}">${teamPanel()}</section>
      <section class="panel" aria-label="${labels[2]}">${messagesPanel()}</section>
      <section class="panel" aria-label="${labels[3]}">${learnPanel(ctx.state)}</section>
    </div>
    <button type="button" class="fab" data-act="menu" aria-expanded="false" aria-controls="menu">
      <span class="bars" aria-hidden="true"></span>${t`Menu`}</button>
    ${menu()}
  </div>`;
}

/** Marks the tab of the screen in view and fits the pager to that screen's height. */
function showPanel(main, i) {
  ui.panel = i;
  main.querySelectorAll(".seg button").forEach((b, n) => b.setAttribute("aria-current", String(n === i)));
  const pager = main.querySelector("[data-pager]");
  const panel = pager?.children[i];
  if (panel) pager.style.height = `${panel.scrollHeight}px`;
}

/** After every render: put the pager back on the screen the employee was on. */
export function mountEmployee(main) {
  mountLearn(main);
  const pager = main.querySelector("[data-pager]");
  if (!pager) return;
  pager.scrollLeft = ui.panel * pager.clientWidth;
  showPanel(main, ui.panel);
  let settle;
  // Only once the swipe has come to rest, so a tab tap with smooth scrolling is not undone halfway.
  pager.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(() => showPanel(main, Math.round(pager.scrollLeft / pager.clientWidth)), 90);
  }, { passive: true });
}

function toggleMenu(main, open = !ui.menu) {
  ui.menu = open;
  main.querySelector("#menu").hidden = !open;
  main.querySelector(".fab").setAttribute("aria-expanded", String(open));
  if (open) main.querySelector(".menu-sheet")?.focus(); // keyboard users start inside the menu
}

/** A short note at the top that disappears by itself (Daan and Sara, test round 2: "was it saved?"). */
function toast(text) {
  document.querySelectorAll(".toast.saved").forEach((n) => n.remove());
  const note = Object.assign(document.createElement("p"), { className: "toast saved", textContent: text });
  note.setAttribute("role", "status");
  document.body.append(note);
  setTimeout(() => note.remove(), 2400);
}

function act(kind, el, main) {
  const { state } = ctx;
  const find = (list) => list.find((x) => x.id === el.dataset.id);
  if (kind.startsWith("learn-")) {
    if (learnAct(kind, el, ctx)) ctx.render();
    return;
  }
  switch (kind) {
    case "panel": {
      const pager = main.querySelector("[data-pager]");
      showPanel(main, Number(el.dataset.i));
      pager.scrollTo({ left: ui.panel * pager.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return;
    }
    case "menu": toggleMenu(main); return;
    case "pin":
      ui.showPin = !ui.showPin;
      if (ui.showPin) ((state.onboarding ??= {})[state.me] ??= {}).pinSeen = true; // step 1 of the welcome checklist
      break;
    case "lang": chooseLang(el.dataset.lang); break;
    case "fix": ui.editing = el.dataset.id; return; // the link itself opens the hours screen
    case "day": ui.day = el.dataset.day; break;
    case "avail": {
      if (!canSetAvailability(state, state.me, el.dataset.day)) return;
      const key = `${state.me}:${el.dataset.day}`;
      const value = nextAvailability(state.availability[key]);
      if (value) state.availability[key] = value; else delete state.availability[key];
      ctx.save();
      ctx.render();
      toast(t`Opgeslagen`);
      return;
    }
    case "avail-all": {
      const n = fillAvailability(state, state.me);
      ctx.save();
      ctx.render();
      toast(n ? t`Opgeslagen: ${n} dagen op ja.` : t`Alle dagen waren al ingevuld.`);
      return;
    }
    case "leave-cancel": find(state.leave).status = "cancelled"; break;
    case "swap-cancel": find(state.swaps).status = "cancelled"; break;
    case "swap-accept": {
      const w = find(state.swaps);
      const s = shiftById(w.shiftId);
      if (state.shifts.some((x) => x.date === s.date && x.empId === state.me)) {
        ui.error = t`Je werkt die dag al; je kunt deze dienst niet overnemen.`;
      } else {
        w.status = "accepted";
        ui.flash = t`Doorgestuurd naar de manager.`;
      }
      break;
    }
    case "swap-decline": find(state.swaps).status = "declined"; break;
    case "edit": ui.editing = el.dataset.id; break;
    case "edit-cancel": ui.editing = null; break;
    default: return;
  }
  ctx.save();
  ctx.render();
}

function submit(form) {
  const { state } = ctx;
  const data = Object.fromEntries(new FormData(form));
  if (form.dataset.form === "leave") {
    const person = me();
    const bal = person.contract === "fixed" ? leaveBalance(person, state.leave) : null;
    const error = checkLeave(data, state.today, bal);
    ui.draft = error ? data : {};
    if (error) {
      ui.error = {
        missing: t`Vul beide datums in.`, past: t`Verlof kan vanaf morgen.`,
        order: t`De einddatum ligt voor de begindatum.`, balance: t`Je hebt niet genoeg verlofuren over.`,
      }[error];
    } else {
      state.leave.push({ id: `l${state.leave.length + 1}`, empId: person.id, from: data.from, to: data.to, status: "pending", note: data.note.trim() });
      ui.flash = t`Verlof aangevraagd. De manager beslist.`;
    }
  } else if (form.dataset.form === "swap") {
    state.swaps.push({
      id: `w${state.swaps.length + 1}`, shiftId: data.shift, from: state.me, to: data.to,
      message: data.message.trim(), status: "requested",
    });
    ui.flash = t`Verzoek verstuurd naar ${esc(emp(data.to).first)}.`;
  } else if (form.dataset.form === "correct") {
    const error = checkCorrection(data);
    if (error) {
      ui.error = {
        missing: t`Vul begin- en eindtijd in.`, same: t`Begin en eind zijn gelijk.`,
        long: t`Meer dan 14 uur: klopt dat? Controleer de tijden.`,
      }[error];
    } else {
      const r = state.records.find((x) => x.id === form.dataset.id);
      Object.assign(r, { in: data.in, out: data.out, breakMin: Number(data.breakMin), meal: "meal" in data, status: "pending", corrected: true });
      ui.editing = null;
      ui.flash = t`Opgeslagen. De manager keurt je uren goed.`;
    }
  }
  ctx.save();
  ctx.render();
}

/** Listeners go on <main> once; every render replaces only its content. */
export function bindEmployee(main, context) {
  ctx = context;
  if (main.dataset.employeeBound) return;
  main.dataset.employeeBound = "1";
  main.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-act]");
    if (!el?.closest('[data-view="employee"]') || el.tagName === "SELECT") return;
    act(el.dataset.act, el, main);
  });
  main.addEventListener("change", (ev) => {
    if (!ev.target.closest('[data-view="employee"]')) return;
    if (ev.target.dataset.act === "me") {
      ctx.state.me = ev.target.value;
      Object.assign(ui, { panel: 0, showPin: false, editing: null, swapShift: "", error: "", flash: "" });
      resetLearn();
    } else if (ev.target.dataset.act === "swap-shift") {
      ui.swapShift = ev.target.value;
    } else return;
    ctx.save();
    ctx.render();
  });
  main.addEventListener("submit", (ev) => {
    const form = ev.target.closest("form[data-form]");
    if (!form) return;
    ev.preventDefault();
    submit(form);
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && ui.menu && main.querySelector("#menu")) toggleMenu(main, false);
  });
  addEventListener("resize", () => mountEmployee(main));
}

