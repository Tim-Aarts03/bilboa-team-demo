// The learning screen "Leren" in the employee app (Tim, 11 Dec 2026): the fourth swipe screen with the
// chapter, levels, streak, trophy cabinet and the team's progress, and a full screen to play a level:
// learning cards to swipe through, then a quiz of 8 questions. Fun, not a control tool: the manager side
// gets no overview of who is where. All facts come from the card (learn-cards.js), nothing is added here.

import { fullName } from "./demo-data.js?v=31b1476192";
import { lang, t, tr } from "./i18n.js?v=31b1476192";
import { CARD, text } from "./learn-cards.js?v=31b1476192";
import {
  LAST_LEVEL, LEVELS, PASS_MARK, STREAK_BADGES, canPlay, finishRound, isCorrect, makeQuiz, maskedSentence, newProgress,
  streak, unlockedLevel,
} from "./learn.js?v=31b1476192";
import { DEPT, esc, shortDate } from "./ui.js?v=31b1476192";

// The card the manager keeps in the tab "Kaart"; Bilboa's own card until the manager changes it.
let card = CARD;
let byId = Object.fromEntries(CARD.map((i) => [i.id, i]));
export function useCard(list = CARD) {
  if (list === card) return;
  card = list;
  byId = Object.fromEntries(list.map((i) => [i.id, i]));
}

/** The round being played; screen-only, so a reload simply starts the level again. */
let round = null;
let shownStep = "";
export const resetLearn = () => { round = null; };

const SVG = {
  flame: '<path d="M12 3c.6 3.6 5 5.4 5 10.2A5 5 0 0 1 7 13.2c0-2.3 1.2-3.6 1.9-5 .7 1.4 1.4 2.2 2.3 2.3C11 8 11 5.6 12 3z"/>',
  star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.8z"/>',
  check: '<circle cx="12" cy="12" r="8.5"/><path d="M8.2 12.4l2.6 2.6 5-5.4"/>',
  crown: '<path d="M4.5 18.5h15M5.5 15.5L4 7.5l4.8 3.6L12 5l3.2 6.1L20 7.5l-1.5 8z"/>',
  medal: '<circle cx="12" cy="14.5" r="5"/><path d="M8.6 3.5L12 9.5l3.4-6M12 12.3v4.4"/>',
  lock: '<rect x="5.5" y="11" width="13" height="9.5" rx="2"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
};
const svg = (name, cls = "icon") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${SVG[name]}</svg>`;

const progressOf = (state, id) => state.learn?.[id] ?? { ...newProgress(), chapter: state.chapter?.n ?? 1 };
const levelName = (n) => tr(LEVELS[n - 1].name);
const LEVEL_WHAT = () => ({
  1: t`Welke wijnen en kazen we hebben, wit of rood`,
  2: t`De druif van elke wijn, de melk van elke kaas`,
  3: t`Waar elke wijn en kaas vandaan komt`,
  4: t`Welke smaak bij welke wijn of kaas hoort`,
  5: t`Details uit de verhalen op de kaart`,
  6: t`Alles door elkaar`,
});

const kindLabel = (item) => (item.kind === "cheese" ? t`Kaas` : item.color === "white" ? t`Witte wijn` : t`Rode wijn`);
const fieldLabel = (field, item) => ({
  grape: t`Druif`, milk: t`Melk`, region: item.kind === "wine" ? t`Gebied` : t`Herkomst`, taste: t`Smaak`,
})[field];

// --- questions as text (pure, so the tests can check every question in every language) ---

/** What an option shows: a value (white/red, grape, region, taste) or the name of a wine or cheese. */
export function optionLabel(q, id) {
  const item = byId[id];
  if (q.type !== "ask-value") return item.name;
  return q.field === "color" ? kindLabel(item) : text(item[q.field], lang);
}

/** The question line (HTML) and, for some types, a clue: the value or story sentence to recognise. */
export function questionText(q) {
  const item = byId[q.subject];
  const wine = item.kind === "wine";
  const name = `<strong>${esc(item.name)}</strong>`;
  if (q.type === "ask-value") {
    const ask = {
      color: t`Is ${name} een witte of een rode wijn?`,
      grape: t`Van welke druif wordt ${name} gemaakt?`,
      milk: t`Van welke melk wordt ${name} gemaakt?`,
      region: t`Waar komt ${name} vandaan?`,
      taste: t`Welke smaak hoort bij ${name}?`,
    }[q.field];
    return { ask, clue: null };
  }
  if (q.type === "ask-item") {
    const ask = {
      grape: t`Welke wijn wordt van deze druif gemaakt?`,
      milk: t`Welke kaas wordt van deze melk gemaakt?`,
      region: wine ? t`Welke wijn komt hiervandaan?` : t`Welke kaas komt hiervandaan?`,
      taste: wine ? t`Welke wijn smaakt zo?` : t`Welke kaas smaakt zo?`,
    }[q.field];
    return { ask, clue: esc(text(item[q.field], lang)) };
  }
  if (q.type === "category") {
    const ask = { white: t`Welke hiervan is een witte wijn?`, red: t`Welke hiervan is een rode wijn?`, cheese: t`Welke hiervan is een kaas?` }[q.category];
    return { ask, clue: null };
  }
  return { ask: wine ? t`Over welke wijn gaat dit?` : t`Over welke kaas gaat dit?`, clue: esc(maskedSentence(item, q.sentence, lang)) };
}

// --- badges ---

/** Name, how to earn it and its picture. Chapter badges exist per chapter. */
export function badgeInfo(id) {
  if (id === "first-level") return { name: t`Eerste niveau`, how: t`Haal je eerste niveau.`, icon: "star" };
  if (id === "perfect") return { name: t`Foutloos`, how: t`Speel een ronde zonder fouten.`, icon: "check" };
  const [kind, n] = id.split("-");
  if (kind === "streak") return { name: t`${n} dagen op rij`, how: t`Speel ${n} dagen op rij een ronde.`, icon: "flame" };
  return { name: t`Hoofdstuk ${n}`, how: t`Haal alle ${LAST_LEVEL} niveaus van hoofdstuk ${n}.`, icon: "crown" };
}

/** Every badge in the cabinet: the fixed ones, every chapter badge earned, and the current chapter's. */
function cabinet(p) {
  const ids = ["first-level", "perfect", ...STREAK_BADGES.map((n) => `streak-${n}`)];
  const chapters = new Set([...p.badges.filter((b) => b.id.startsWith("chapter-")).map((b) => b.id), `chapter-${p.chapter}`]);
  return [...ids, ...[...chapters].sort()].map((id) => ({ id, earned: p.badges.find((b) => b.id === id) }));
}

const medal = (id, earned) => `<span class="medal ${earned ? "on" : ""}">${svg(badgeInfo(id).icon, "medal-icon")}</span>`;

// --- the swipe screen ---

function levelList(p) {
  const what = LEVEL_WHAT();
  const best = (level) => Math.max(-1, ...p.rounds.filter((r) => r.chapter === p.chapter && r.level === level).map((r) => r.correct));
  return `<ol class="levels">${LEVELS.map(({ level }) => {
    const passed = level <= p.level;
    const open = canPlay(p, level);
    const status = passed ? `<span class="lv-status done">${svg("check")}${t`Gehaald`}</span>`
      : open ? `<span class="lv-status open">${t`Open`}</span>`
        : `<span class="lv-status">${svg("lock")}${t`Op slot`}</span>`;
    const score = best(level) >= 0 ? `<span class="small">${t`Beste ronde: ${best(level)} van 8`}</span>` : "";
    const body = `<span class="lv-num">${level}</span>
      <span class="lv-text"><strong>${levelName(level)}</strong><span class="small">${what[level]}</span>${score}</span>${status}`;
    return `<li class="${passed ? "passed" : open ? "open" : "locked"}">${open
      ? `<a href="#medewerker/leren" data-act="learn-start" data-level="${level}">${body}</a>`
      : `<div aria-disabled="true">${body}</div>`}</li>`;
  }).join("")}</ol>`;
}

/** The fourth swipe screen. */
export function learnPanel(state) {
  useCard(state.card);
  const p = progressOf(state, state.me);
  const days = streak(p.days, state.today);
  const today = p.days.includes(state.today);
  const next = unlockedLevel(p);
  const done = p.level === LAST_LEVEL;
  // Everyone, floor and kitchen mixed (Tim, 11 Dec 2026).
  const team = state.employees
    .map((e) => ({ e, p: progressOf(state, e.id), days: streak(progressOf(state, e.id).days, state.today) }))
    .sort((a, b) => b.p.level - a.p.level || b.days - a.days || fullName(a.e).localeCompare(fullName(b.e)));
  const earned = cabinet(p).filter((b) => b.earned).length;
  return `
    <h2 class="title">${t`Leren`}</h2>
    <div class="card accent learn-hero">
      <p class="label">${t`Hoofdstuk ${p.chapter} · wijnen en kazen`}</p>
      <p class="big">${done ? t`Hoofdstuk ${p.chapter} gehaald` : t`Niveau ${p.level} van ${LAST_LEVEL}`}</p>
      <ol class="steps" aria-hidden="true">${LEVELS.map(({ level }) => `<li class="${level <= p.level ? "on" : ""}"></li>`).join("")}</ol>
      <div class="streak ${today ? "today" : ""}">${svg("flame", "flame")}
        <p><strong>${days === 1 ? t`1 dag op rij` : t`${days} dagen op rij`}</strong>
        <span>${today ? t`Vandaag gespeeld. Morgen weer een ronde?` : days ? t`Speel vandaag een ronde, dan blijft je reeks staan.` : t`Speel een ronde en begin een reeks.`}</span></p>
      </div>
      <a class="btn light full" href="#medewerker/leren" data-act="learn-start" data-level="${next}">${done
        ? t`Nog een ronde: ${levelName(next)}` : t`Verder met niveau ${next}: ${levelName(next)}`}</a>
    </div>

    <h2 class="title soft">${t`Niveaus`}</h2>
    ${levelList(p)}

    <h2 class="title soft">${t`Prijzenkast`} <span class="count">${earned}</span></h2>
    <ul class="cabinet">${cabinet(p).map(({ id, earned: b }) => {
      const info = badgeInfo(id);
      return `<li class="${b ? "on" : ""}">${medal(id, b)}<strong>${info.name}</strong>
        <span class="small">${b ? t`Gehaald op ${shortDate(b.date)}` : info.how}</span></li>`;
    }).join("")}</ul>
    <p class="hint">${t`Je prijzen blijven altijd bewaard, ook in een nieuw hoofdstuk.`}</p>

    <h2 class="title soft">${t`Je collega's`}</h2>
    <p class="hint legend">${svg("flame", "flame small")} ${t`dagen op rij`} ${svg("medal", "prize")} ${t`prijzen`}</p>
    <div class="card">
      <ul class="rows learn-team">${team.map(({ e, p: q, days: d }) => `<li ${e.id === state.me ? 'class="mine"' : ""}>
        <span>${esc(fullName(e))}${e.id === state.me ? ` <span class="small">(${t`jij`})</span>` : ""}
          <br><span class="small">${q.level === LAST_LEVEL ? t`Hoofdstuk gehaald` : t`Niveau ${q.level}`} · ${tr(DEPT[e.dept])}</span></span>
        <span class="mini" aria-label="${t`${d} dagen op rij`}">${svg("flame", "flame small")}${d}</span>
        <span class="mini" aria-label="${t`${q.badges.length} prijzen`}">${svg("medal", "prize")}${q.badges.length}</span>
      </li>`).join("")}</ul>
    </div>`;
}

// --- playing a level ---

function learnCard(item, level, index, total) {
  const fields = LEVELS[level - 1].fields.filter((f) => !["kind", "color", "story"].includes(f) && item[f] != null);
  const story = LEVELS[level - 1].fields.includes("story");
  const tone = item.kind === "cheese" ? "cheese" : item.color;
  return `<article class="lcard ${tone}" aria-label="${t`Kaart ${index + 1} van ${total}`}">
    <p class="tag">${kindLabel(item)}</p>
    <h3>${esc(item.heading)}</h3>
    ${fields.length ? `<dl>${fields.map((f) => `<div><dt>${fieldLabel(f, item)}</dt><dd>${esc(text(item[f], lang))}</dd></div>`).join("")}</dl>` : ""}
    ${story ? `<p class="story">${esc(text(item.story, lang))}</p>` : ""}
  </article>`;
}

function cardsStep() {
  const items = card;
  return `
    <p class="lead">${t`Veeg door de kaarten. Daarna volgt een quiz van 8 vragen: ${PASS_MARK} goed en je hebt het niveau.`}</p>
    <div class="lcards" data-carousel tabindex="0" aria-label="${t`Leerkaarten`}">
      ${items.map((item, i) => learnCard(item, round.level, i, items.length)).join("")}
    </div>
    <p class="lcount" data-counter aria-live="polite">1 / ${items.length}</p>
    <button type="button" class="btn full" data-act="learn-quiz">${t`Naar de quiz`}</button>`;
}

function quizStep() {
  const q = round.quiz[round.i];
  const { ask, clue } = questionText(q);
  const answered = round.picked != null;
  const right = answered && isCorrect(q, round.picked);
  const dots = round.quiz.map((_, n) => {
    const a = round.answers[n];
    return `<li class="${a === true ? "right" : a === false ? "wrong" : n === round.i ? "now" : ""}"></li>`;
  }).join("");
  const option = (id) => {
    const cls = !answered ? "" : id === q.answer ? "right" : id === round.picked ? "wrong" : "dim";
    return `<li><button type="button" class="opt ${cls}" data-act="learn-answer" data-id="${id}" ${answered ? "disabled" : ""}>
      ${esc(optionLabel(q, id))}</button></li>`;
  };
  const last = round.i === round.quiz.length - 1;
  return `
    <div class="qhead"><span>${t`Vraag ${round.i + 1} van ${round.quiz.length}`}</span><ol class="qdots" aria-hidden="true">${dots}</ol></div>
    <div class="card qcard">
      <h2 class="q" tabindex="-1" data-focus>${ask}</h2>
      ${clue ? `<blockquote class="clue">${clue}</blockquote>` : ""}
      <ul class="opts">${q.options.map(option).join("")}</ul>
    </div>
    ${answered ? `<div class="feedback ${right ? "ok" : "alert"}" role="status">
      <p><strong>${right ? t`Goed zo.` : t`Net niet.`}</strong> ${right ? "" : t`Het goede antwoord is ${esc(optionLabel(q, q.answer))}.`}</p>
    </div>
    <button type="button" class="btn full" data-act="learn-next">${last ? t`Bekijk je score` : t`Volgende vraag`}</button>` : ""}`;
}

function resultStep() {
  const { correct, total, passed, unlocked, newBadges } = round.result;
  const level = round.level;
  const short = PASS_MARK - correct;
  const nextOpen = passed && level < LAST_LEVEL;
  return `
    <div class="card result ${passed ? "accent" : ""}">
      <p class="label">${t`Niveau ${level} · ${levelName(level)}`}</p>
      <p class="score"><strong>${correct}</strong> ${t`van ${total} goed`}</p>
      <p>${passed ? (level === LAST_LEVEL ? t`Hoofdstuk ${progressOfRound().chapter} gehaald. Je kent de kaart.` : t`Niveau gehaald.`)
        : short === 1 ? t`Nog 1 goed nodig. Probeer het nog eens.` : t`Nog ${short} goed nodig. Probeer het nog eens.`}</p>
      ${unlocked ? `<p class="small">${t`Niveau ${level + 1}, ${levelName(level + 1)}, staat nu open.`}</p>` : ""}
    </div>
    ${newBadges.length ? `<div class="card new-badges"><h3 class="sub">${newBadges.length === 1 ? t`Nieuwe prijs` : t`Nieuwe prijzen`}</h3>
      <ul class="cabinet">${newBadges.map((b) => `<li class="on pop">${medal(b.id, true)}<strong>${badgeInfo(b.id).name}</strong></li>`).join("")}</ul>
    </div>` : ""}
    <div class="stack">
      ${nextOpen ? `<button type="button" class="btn full" data-act="learn-start" data-level="${level + 1}">${t`Door naar niveau ${level + 1}`}</button>` : ""}
      <button type="button" class="btn ${nextOpen ? "ghost" : ""} full" data-act="learn-start" data-level="${level}">${t`Nog een keer`}</button>
      <a class="btn ghost full" href="#medewerker">${t`Terug naar Leren`}</a>
    </div>`;
}

let ctxRef;
const progressOfRound = () => progressOf(ctxRef.state, ctxRef.state.me);

export const learnTitle = () => (round ? `${t`Niveau ${round.level}`} · ${levelName(round.level)}` : t`Leren`);

/** The full screen for a round; without a round (after a reload) it offers the levels to choose from. */
export function learnSheet(ctx) {
  ctxRef = ctx;
  useCard(ctx.state.card);
  const p = progressOf(ctx.state, ctx.state.me);
  if (round && !canPlay(p, round.level)) round = null; // e.g. after "Bekijk als" switched employee
  // The manager changed the card during a round: start the level again with the new card.
  if (round?.quiz?.some((q) => q.options.some((id) => !byId[id]))) round = { level: round.level, step: "cards" };
  if (!round) return `<p class="lead">${t`Kies een niveau.`}</p>${levelList(p)}`;
  return { cards: cardsStep, quiz: quizStep, result: resultStep }[round.step]();
}

/** Handles the learn-* buttons. Returns true when the screen must be drawn again. */
export function learnAct(kind, el, ctx) {
  ctxRef = ctx;
  useCard(ctx.state.card);
  const { state } = ctx;
  const p = progressOf(state, state.me);
  switch (kind) {
    case "learn-start": {
      const level = Number(el.dataset.level);
      if (!canPlay(p, level)) return false;
      round = { level, step: "cards" };
      // A link to the round screen redraws through the address change; a button on that screen itself does not.
      return el.tagName !== "A" || location.hash === "#medewerker/leren";
    }
    case "learn-quiz":
      if (!round) return false;
      Object.assign(round, { step: "quiz", quiz: makeQuiz(card, round.level, Date.now()), i: 0, picked: null, answers: [] });
      return true;
    case "learn-answer":
      if (round?.step !== "quiz" || round.picked != null) return false;
      round.picked = el.dataset.id;
      round.answers[round.i] = isCorrect(round.quiz[round.i], round.picked);
      return true;
    case "learn-next": {
      if (round?.picked == null) return false;
      if (round.i < round.quiz.length - 1) {
        round.i++;
        round.picked = null;
        return true;
      }
      const correct = round.answers.filter(Boolean).length;
      const res = finishRound(p, { level: round.level, correct, total: round.quiz.length, date: state.today });
      state.learn = { ...state.learn, [state.me]: res.progress };
      ctx.save();
      Object.assign(round, { step: "result", result: { ...res, correct, total: round.quiz.length } });
      return true;
    }
    default:
      return false;
  }
}

/** After every render: the card counter follows the swipe, and a new question or step starts at the top. */
export function mountLearn(main) {
  const step = round ? `${round.level}:${round.step}:${round.i ?? ""}` : "";
  if (step !== shownStep && main.querySelector(".sheet")) {
    shownStep = step;
    scrollTo(0, 0);
    main.querySelector("[data-focus]")?.focus({ preventScroll: true });
  }
  const strip = main.querySelector("[data-carousel]");
  const counter = main.querySelector("[data-counter]");
  if (!strip || !counter) return;
  const total = strip.children.length;
  strip.addEventListener("scroll", () => {
    const i = Math.round(strip.scrollLeft / strip.children[0].getBoundingClientRect().width);
    counter.textContent = `${Math.min(total, i + 1)} / ${total}`;
  }, { passive: true });
}
