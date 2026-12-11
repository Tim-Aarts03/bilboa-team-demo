// Manager tab "Kaart" (step 3 of the learning screen, Tim 11 Dec 2026): the manager keeps the wines and
// cheeses that staff learn under "Leren", and starts a new chapter. On purpose no overview of who is at
// which level: learning must stay fun, not a control tool (Tim).

import { CARD, text } from "./learn-cards.js?v=31b1476192";
import { MIN_PER_KIND, removeItem, saveItem, startChapterForAll } from "./learn.js?v=31b1476192";
import { t } from "./i18n.js?v=31b1476192";
import { dateLabel, esc } from "./ui.js?v=31b1476192";

/** Screen-only: which item is open, a question waiting for "yes", and what the manager typed. */
export const cardUi = { edit: null, confirm: null, draft: null, problems: [] };

const cardOf = (state) => state.card ?? CARD;
const chapterOf = (state) => state.chapter ?? { n: 1, since: null };
const nl = (v) => text(v, "nl") ?? "";

const PROBLEM = (code, kind) => ({
  "missing:name": t`Vul een naam in.`,
  "missing:grape": t`Vul de druif in.`,
  "missing:milk": t`Vul de melk in.`,
  "missing:region": kind === "wine" ? t`Vul het gebied in.` : t`Vul de herkomst in.`,
  "missing:taste": t`Vul de smaak in.`,
  "missing:story": t`Vul het verhaal in.`,
  color: t`Kies wit of rood.`,
  "double-name": t`Deze naam staat al op de kaart.`,
})[code];

function itemRow(item) {
  const facts = [item.kind === "wine" ? item.grape : nl(item.milk), nl(item.region)].map((v) => esc(v)).join(" · ");
  const open = cardUi.edit === item.id;
  return `<li class="${open ? "mine" : ""}"><div><p class="strong">${esc(item.heading ?? item.name)}</p><p class="small">${facts}</p></div>
    <button type="button" class="btn small ghost" data-act="card-edit" data-id="${item.id}" ${open ? 'aria-pressed="true"' : ""}>${t`Bewerken`}</button></li>`;
}

function group(title, items) {
  return `<article class="card"><h3 class="sub">${title} <span class="count">${items.length}</span></h3>
    <ul class="rows reqs">${items.map(itemRow).join("")}</ul></article>`;
}

function field(name, label, value, { area = false, hint = "" } = {}) {
  const input = area
    ? `<textarea name="${name}" rows="4">${esc(value)}</textarea>`
    : `<input type="text" name="${name}" value="${esc(value)}" autocomplete="off">`;
  return `<label class="${area ? "wide" : ""}">${label}${input}${hint ? `<span class="small">${hint}</span>` : ""}</label>`;
}

function editor(state) {
  const card = cardOf(state);
  const old = card.find((i) => i.id === cardUi.edit);
  const kind = old?.kind ?? cardUi.edit?.split(":")[1];
  if (!kind) return "";
  const wine = kind === "wine";
  const d = cardUi.draft ?? {
    color: old?.color ?? "", name: old?.name ?? "", heading: old && old.heading !== old.name ? old.heading : "",
    grape: old?.grape ?? "", milk: nl(old?.milk), region: nl(old?.region), taste: nl(old?.taste), story: nl(old?.story),
  };
  const title = old ? t`${esc(old.name)} bewerken` : wine ? t`Nieuwe wijn` : t`Nieuwe kaas`;
  const removing = old && cardUi.confirm === "remove";
  return `<section class="card editor">
    <h3 class="sub">${title}</h3>
    <form class="form" data-card-form>
      <input type="hidden" name="id" value="${old?.id ?? ""}"><input type="hidden" name="kind" value="${kind}">
      ${field("name", t`Naam`, d.name, { hint: t`Zo heet hij in de quiz.` })}
      ${field("heading", t`Kop op de kaart (mag leeg)`, d.heading, { hint: wine ? t`Bijvoorbeeld met de druif erbij.` : "" })}
      ${wine ? `<label>${t`Wit of rood`}<select name="color">
        <option value="" ${d.color ? "" : "selected"}>${t`Kies`}</option>
        <option value="white" ${d.color === "white" ? "selected" : ""}>${t`Witte wijn`}</option>
        <option value="red" ${d.color === "red" ? "selected" : ""}>${t`Rode wijn`}</option></select></label>` : ""}
      ${wine ? field("grape", t`Druif`, d.grape) : field("milk", t`Melk`, d.milk)}
      ${field("region", wine ? t`Gebied` : t`Herkomst`, d.region)}
      ${field("taste", t`Smaak`, d.taste)}
      ${field("story", t`Verhaal`, d.story, { area: true, hint: t`Uit elke zin van het verhaal maakt de quiz een vraag, met de naam weggelaten.` })}
      ${cardUi.problems.length ? `<ul class="alert wide" role="alert">${cardUi.problems.map((p) => `<li>${PROBLEM(p, kind)}</li>`).join("")}</ul>` : ""}
      <p class="small wide">${t`Typ de tekst zoals op de kaart. Verander je een veld, dan zien collega's met de app in het Engels of Spaans daar jouw tekst.`}</p>
      <div class="row-actions wide">
        <button type="submit" class="btn">${t`Opslaan`}</button>
        <button type="button" class="btn ghost" data-act="card-cancel">${t`Annuleren`}</button>
        ${old && !removing ? `<button type="button" class="btn ghost push" data-act="card-remove">${t`Van de kaart halen`}</button>` : ""}
      </div>
      ${removing ? `<div class="confirm wide" role="alert"><p>${t`${esc(old.name)} van de kaart halen? Medewerkers leren hem dan niet meer.`}</p>
        <div class="row-actions"><button type="button" class="btn" data-act="card-remove-yes" data-id="${old.id}">${t`Ja, van de kaart halen`}</button>
        <button type="button" class="btn ghost" data-act="card-no">${t`Nee, laten staan`}</button></div></div>` : ""}
    </form>
  </section>`;
}

function chapterCard(state) {
  const { n, since } = chapterOf(state);
  const asking = cardUi.confirm === "chapter";
  return `<section class="card chapter">
    <div>
      <p class="label">${t`Leren`}</p>
      <p class="big">${t`Hoofdstuk ${n}`}</p>
      <p class="small">${since ? t`Gestart op ${dateLabel(since)}` : t`Het eerste hoofdstuk`}</p>
    </div>
    <div class="chapter-text">
      <p>${t`Een nieuw hoofdstuk start je zelf, bijvoorbeeld als de kaart verandert. Iedereen leert de kaart dan opnieuw vanaf niveau 1. Prijzen, reeksen en oude hoofdstukken blijven bewaard.`}</p>
      <p class="small">${t`Hier staat bewust niet wie op welk niveau zit: Leren is om het leuk te houden, niet om te controleren.`}</p>
      ${asking ? `<div class="confirm" role="alert"><p>${t`Hoofdstuk ${n + 1} starten? Alle medewerkers beginnen weer bij niveau 1. Dit kun je niet terugdraaien.`}</p>
        <div class="row-actions"><button type="button" class="btn" data-act="card-chapter-yes">${t`Ja, start hoofdstuk ${n + 1}`}</button>
        <button type="button" class="btn ghost" data-act="card-no">${t`Annuleren`}</button></div></div>`
        : `<button type="button" class="btn ghost" data-act="card-chapter">${t`Nieuw hoofdstuk`}</button>`}
    </div>
  </section>`;
}

/** The tab. `flash` is the manager side's own message line. */
export function cardTab(state, flash) {
  const card = cardOf(state);
  const of = (test) => card.filter(test);
  return `<div class="tabhead"><h2>${t`Kaart`} <span class="count">${card.length}</span></h2>
      <div class="row-actions"><button type="button" class="btn" data-act="card-new" data-kind="wine">${t`Wijn toevoegen`}</button>
        <button type="button" class="btn ghost" data-act="card-new" data-kind="cheese">${t`Kaas toevoegen`}</button></div></div>
    <p class="muted">${t`Wat op deze kaart staat, leren medewerkers in de app onder Leren. De quiz maakt zijn vragen alleen uit deze tekst.`}</p>
    ${flash}
    ${editor(state)}
    <section class="grid three card-lists">
      ${group(t`Witte wijnen`, of((i) => i.kind === "wine" && i.color === "white"))}
      ${group(t`Rode wijnen`, of((i) => i.kind === "wine" && i.color === "red"))}
      ${group(t`Kazen`, of((i) => i.kind === "cheese"))}
    </section>
    ${chapterCard(state)}`;
}

const close = () => Object.assign(cardUi, { edit: null, confirm: null, draft: null, problems: [] });

/**
 * Handles the card-* buttons. Returns a message for the manager side's flash line ({ flash } or
 * { error }), or {} when there is nothing to say; null when the action is not one of these.
 */
export function cardAct(name, el, state) {
  switch (name) {
    case "card-new": close(); cardUi.edit = `new:${el.dataset.kind}`; return {};
    case "card-edit": close(); cardUi.edit = el.dataset.id; return {};
    case "card-cancel": close(); return {};
    case "card-remove": cardUi.confirm = "remove"; return {};
    case "card-chapter": cardUi.confirm = "chapter"; return {};
    case "card-no": cardUi.confirm = null; return {};
    case "card-remove-yes": {
      const card = cardOf(state);
      const item = card.find((i) => i.id === el.dataset.id);
      const { card: next, error } = removeItem(card, el.dataset.id);
      if (error === "too-few") {
        cardUi.confirm = null;
        return { error: item.kind === "wine" ? t`Er moeten minstens ${MIN_PER_KIND} wijnen op de kaart blijven.` : t`Er moeten minstens ${MIN_PER_KIND} kazen op de kaart blijven.` };
      }
      if (error) return {};
      state.card = next;
      close();
      return { flash: t`${esc(item.name)} is van de kaart gehaald.` };
    }
    case "card-chapter-yes": {
      const n = chapterOf(state).n + 1;
      state.learn = startChapterForAll(state.learn ?? {}, state.employees.map((e) => e.id), n);
      state.chapter = { n, since: state.today };
      close();
      return { flash: t`Hoofdstuk ${n} is gestart. Iedereen ziet het meteen in de app.` };
    }
    default: return null;
  }
}

/** The form's "Opslaan". */
export function cardSubmit(form, state) {
  const input = Object.fromEntries(new FormData(form));
  const { card, item, problems } = saveItem(cardOf(state), input);
  if (problems.length) {
    Object.assign(cardUi, { draft: input, problems });
    return {};
  }
  state.card = card;
  const isNew = !input.id;
  close();
  return { flash: isNew ? t`${esc(item.name)} staat nu op de kaart.` : t`${esc(item.name)} is bijgewerkt.` };
}
