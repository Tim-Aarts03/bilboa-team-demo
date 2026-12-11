// Rules of the learning screen "Leren": levels, quiz questions made from the card, streak and badges.
// Pure functions without browser code, so the tests can check them. Questions only use the card itself:
// every wrong answer is the real value of another wine or cheese, so nothing is invented (Tim).

import { rng } from "./random.js?v=31b1476192";
import { addDays } from "./model.js?v=31b1476192";
import { text } from "./learn-cards.js?v=31b1476192";

export const QUIZ_LENGTH = 8;
export const PASS_MARK = 7; // 7 of 8 right passes the level (Tim)
export const MAX_OPTIONS = 4;
export const STREAK_BADGES = [7, 30, 100];

/** Chapter 1. `fields` is what the learning cards show before the quiz. Names are the Dutch keys for tr(). */
export const LEVELS = [
  { level: 1, name: "Kennismaken", fields: ["kind", "color"] },
  { level: 2, name: "Druif en melk", fields: ["grape", "milk"] },
  { level: 3, name: "Herkomst", fields: ["region"] },
  { level: 4, name: "Smaak", fields: ["taste"] },
  { level: 5, name: "Het verhaal", fields: ["story"] },
  { level: 6, name: "Meester", fields: ["kind", "color", "grape", "milk", "region", "taste", "story"] },
];
export const LAST_LEVEL = LEVELS.length;

/** Badges that exist once; a "chapter-<n>" badge is added per finished chapter. */
export const BADGES = ["first-level", "perfect", ...STREAK_BADGES.map((n) => `streak-${n}`)];

// --- questions ---

const valueOf = (item, field) => (field === "color" ? item.color : text(item[field], "nl"));

/** Two values that would both be a right answer. Rioja and Rioja Alavesa overlap, so they never meet. */
function clash(field, a, b) {
  if (a === b) return true;
  if (field !== "region") return false;
  const place = (v) => v.split(",")[0].trim().toLowerCase();
  return place(a).includes(place(b)) || place(b).includes(place(a));
}

function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Up to `max` items whose value for `field` differs from the subject's and from each other's. */
function distractors(subject, candidates, field, rand, max = MAX_OPTIONS - 1) {
  const chosen = [];
  for (const item of shuffle(candidates, rand)) {
    if (item.id === subject.id || item[field] == null) continue;
    const v = valueOf(item, field);
    if (clash(field, v, valueOf(subject, field))) continue;
    if (chosen.some((c) => clash(field, v, valueOf(c, field)))) continue;
    chosen.push(item);
    if (chosen.length === max) break;
  }
  return chosen;
}

const question = (key, type, subject, others, rand, extra = {}) => ({
  key, type, subject: subject.id, answer: subject.id, options: shuffle([subject, ...others], rand).map((i) => i.id), ...extra,
});

/** The story split into sentences: each one becomes a question in "Het verhaal". */
export const storySentences = (item, lang = "nl") => (text(item.story, lang) ?? "").split(/(?<=[.!?])\s+/).filter(Boolean);

/** A sentence with the item's own name hidden, so the question does not give the answer away. */
export function maskedSentence(item, index, lang = "nl") {
  const sentence = storySentences(item, lang)[index] ?? "";
  const name = item.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return sentence.replace(new RegExp(name, "gi"), "…");
}

const CATEGORY = { white: (i) => i.color === "white", red: (i) => i.color === "red", cheese: (i) => i.kind === "cheese" };
const categoryOf = (i) => (i.kind === "cheese" ? "cheese" : i.color);

/**
 * Every question one level can ask. Types:
 * - "ask-value": the subject's name is given, options show their value of `field` (white/red, grape, …).
 * - "ask-item": the subject's value of `field` is given, options show names.
 * - "category": "which of these is a red wine / white wine / cheese?", options show names.
 * - "story": one sentence of the subject's story (name hidden), options show names.
 * Wrong options always come from the same kind (wine or cheese), except in "category".
 */
export function levelQuestions(card, level, rand = rng(1)) {
  if (level === LAST_LEVEL) return LEVELS.slice(0, -1).flatMap((l) => levelQuestions(card, l.level, rand));
  const out = [];
  const sameKind = (item) => card.filter((i) => i.kind === item.kind);
  const both = (field) => {
    for (const item of card.filter((i) => i[field] != null)) {
      const others = distractors(item, sameKind(item), field, rand);
      if (!others.length) continue;
      out.push(question(`ask-value:${field}:${item.id}`, "ask-value", item, others, rand, { field }));
      out.push(question(`ask-item:${field}:${item.id}`, "ask-item", item, others, rand, { field }));
    }
  };
  if (level === 1) {
    for (const item of card.filter((i) => i.kind === "wine")) {
      const others = distractors(item, sameKind(item), "color", rand, 1);
      if (others.length) out.push(question(`ask-value:color:${item.id}`, "ask-value", item, others, rand, { field: "color" }));
    }
    for (const item of card) {
      const category = categoryOf(item);
      const others = shuffle(card.filter((i) => !CATEGORY[category](i)), rand).slice(0, MAX_OPTIONS - 1);
      if (others.length) out.push(question(`category:${category}:${item.id}`, "category", item, others, rand, { category }));
    }
  }
  if (level === 2) { both("grape"); both("milk"); }
  if (level === 3) both("region");
  if (level === 4) both("taste");
  if (level === 5) {
    for (const item of card) {
      const others = shuffle(sameKind(item).filter((i) => i.id !== item.id), rand).slice(0, MAX_OPTIONS - 1);
      if (!others.length) continue;
      storySentences(item).forEach((_, sentence) => {
        out.push(question(`story:${item.id}:${sentence}`, "story", item, others, rand, { sentence }));
      });
    }
  }
  return out;
}

/**
 * One quiz round of up to 8 questions. The same seed gives the same round. It spreads the questions over
 * as many wines and cheeses as it can; "Meester" also spreads them over the five earlier levels.
 */
export function makeQuiz(card, level, seed = Date.now()) {
  const rand = rng(seed);
  const groups = level === LAST_LEVEL
    ? LEVELS.slice(0, -1).map((l) => shuffle(levelQuestions(card, l.level, rand), rand))
    : [shuffle(levelQuestions(card, level, rand), rand)];
  const picked = [];
  const subjects = new Set();
  for (const fresh of [true, false]) {
    let added = true;
    while (picked.length < QUIZ_LENGTH && added) {
      added = false;
      for (const group of groups) {
        if (picked.length === QUIZ_LENGTH) break;
        const i = group.findIndex((q) => !fresh || !subjects.has(q.subject));
        if (i === -1) continue;
        const [q] = group.splice(i, 1);
        picked.push(q);
        subjects.add(q.subject);
        added = true;
      }
    }
  }
  return picked;
}

export const isCorrect = (q, optionId) => optionId === q.answer;

// --- progress of one employee ---

/** Level = the highest level passed in the current chapter (0 = none yet). */
export const newProgress = () => ({ chapter: 1, level: 0, days: [], rounds: [], badges: [], past: [] });

export const unlockedLevel = (p) => Math.min(p.level + 1, LAST_LEVEL);
export const canPlay = (p, level) => Number.isInteger(level) && level >= 1 && level <= unlockedLevel(p);
export const passes = (correct, total) => total > 0 && total - correct <= QUIZ_LENGTH - PASS_MARK;

/** Days in a row with at least one round, up to today; a streak stays alive until today is over. */
export function streak(days, today) {
  const played = new Set(days);
  let day = played.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (played.has(day)) { n++; day = addDays(day, -1); }
  return n;
}

/** Stores a finished round and hands out new badges. Badges are kept forever, also in a new chapter. */
export function finishRound(p, { level, correct, total = QUIZ_LENGTH, date }) {
  if (!canPlay(p, level)) throw new Error(`level ${level} is still locked`);
  if (!(correct >= 0 && correct <= total)) throw new Error("score out of range");
  const passed = passes(correct, total);
  const next = {
    ...p,
    level: passed ? Math.max(p.level, level) : p.level,
    days: [...new Set([...p.days, date])].sort(),
    rounds: [...p.rounds, { date, chapter: p.chapter, level, correct, total, passed }],
    badges: [...p.badges],
  };
  const newBadges = [];
  const give = (id) => {
    if (next.badges.some((b) => b.id === id)) return;
    const badge = { id, date, chapter: p.chapter };
    next.badges.push(badge);
    newBadges.push(badge);
  };
  if (passed) give("first-level");
  if (passed && level === LAST_LEVEL) give(`chapter-${p.chapter}`);
  if (correct === total) give("perfect");
  const days = streak(next.days, date);
  for (const n of STREAK_BADGES) if (days >= n) give(`streak-${n}`);
  return { progress: next, passed, unlocked: passed && level === p.level + 1 && level < LAST_LEVEL, newBadges };
}

/** Only the manager starts a new chapter: everyone back to level 0; badges, streak and old chapters stay. */
export function startChapter(p, chapter = p.chapter + 1) {
  if (chapter <= p.chapter) throw new Error("a new chapter must come after the current one");
  return { ...p, chapter, level: 0, past: [...p.past, { chapter: p.chapter, level: p.level }] };
}

/** Starts the next chapter for every employee at once (manager button "Nieuw hoofdstuk"). */
export function startChapterForAll(learn, employeeIds, chapter) {
  const out = {};
  for (const id of employeeIds) {
    const p = learn[id] ?? { ...newProgress(), chapter: chapter - 1 };
    out[id] = startChapter(p, chapter);
  }
  return out;
}

// --- the card, edited by the manager (tab "Kaart") ---

export const MIN_PER_KIND = 2; // a quiz needs at least one other wine or cheese for its wrong answers
const TEXT_FIELDS = ["name", "heading", "grape", "milk", "region", "taste", "story"];
const REQUIRED = { wine: ["name", "grape", "region", "taste", "story"], cheese: ["name", "milk", "region", "taste", "story"] };

const clean = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

/**
 * What is wrong with an item before it can go on the card. Codes: "missing:<field>", "color", "double-name".
 * The manager types every fact; the app checks only that nothing is empty or named twice.
 */
export function itemProblems(item, card) {
  const out = (REQUIRED[item.kind] ?? []).filter((f) => !clean(text(item[f], "nl"))).map((f) => `missing:${f}`);
  if (item.kind === "wine" && !["white", "red"].includes(item.color)) out.push("color");
  const name = clean(item.name).toLowerCase();
  if (name && card.some((i) => i.id !== item.id && clean(i.name).toLowerCase() === name)) out.push("double-name");
  return out;
}

/**
 * The card with one item added or changed, from the manager's form (Dutch text). A field whose Dutch text
 * stays the same keeps its English and Spanish translation; a changed field becomes one text for every
 * language, so a translation never tells something else than the card.
 */
export function saveItem(card, input) {
  const old = card.find((i) => i.id === input.id);
  const kind = old?.kind ?? input.kind;
  const item = { id: old?.id ?? nextId(card, kind), kind };
  if (kind === "wine") item.color = input.color;
  for (const f of TEXT_FIELDS) {
    if (f === (kind === "wine" ? "milk" : "grape")) continue;
    const typed = clean(input[f]);
    if (f === "heading" && !typed) { item.heading = clean(input.name); continue; }
    item[f] = old && clean(text(old[f], "nl")) === typed ? old[f] : typed;
  }
  const problems = itemProblems(item, card);
  if (problems.length) return { card, item, problems };
  return { card: old ? card.map((i) => (i.id === old.id ? item : i)) : [...card, item], item, problems };
}

function nextId(card, kind) {
  const prefix = kind === "wine" ? "w" : "c";
  const n = Math.max(0, ...card.filter((i) => i.id.startsWith(prefix)).map((i) => Number(i.id.slice(1)) || 0));
  return `${prefix}${n + 1}`;
}

/** Takes an item off the card; refused when fewer than two wines or two cheeses would be left. */
export function removeItem(card, id) {
  const item = card.find((i) => i.id === id);
  if (!item) return { card, error: "missing" };
  if (card.filter((i) => i.kind === item.kind).length <= MIN_PER_KIND) return { card, error: "too-few" };
  return { card: card.filter((i) => i.id !== id), error: null };
}
