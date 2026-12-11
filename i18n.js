// Interface language: Dutch, English or Spanish. The Dutch text is the key, so a missing
// translation shows Dutch, and the tests catch it. By default the app follows the phone's
// language (Tim); someone can pick another one in the menu, remembered on this device.

import en from "./lang-en.js?v=5770383364";
import es from "./lang-es.js?v=5770383364";

export const LANGS = { nl: "Nederlands", en: "English", es: "Español" };
const DICTS = { en, es };
const KEY = "bilboa-team-lang";

/** The phone's own language when the app speaks it, otherwise English. */
export function phoneLang(languages = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language]) {
  for (const l of languages) {
    const code = String(l ?? "").toLowerCase().slice(0, 2);
    if (LANGS[code]) return code;
  }
  return "en";
}

const saved = () => {
  try { return localStorage.getItem(KEY); } catch { return null; }
};

/** "auto" (follow the phone) or a fixed language code. */
export let langChoice = typeof document === "undefined" ? "nl" : LANGS[saved()] ? saved() : "auto";
export let lang = typeof document === "undefined" ? "nl" : langChoice === "auto" ? phoneLang() : langChoice; // tests read Dutch

/** For a moment only (the clock-in screen speaks the employee's language); not remembered. */
export function setLang(code) {
  lang = code;
}

export function chooseLang(choice) {
  langChoice = choice;
  lang = choice === "auto" ? phoneLang() : choice;
  try {
    if (choice === "auto") localStorage.removeItem(KEY); else localStorage.setItem(KEY, choice);
  } catch { /* private mode: the choice lasts until the page closes */ }
}

export const locale = () => ({ nl: "nl-NL", en: "en-GB", es: "es-ES" })[lang];

/** Translated text from a tagged template: t`Nog ${n} dagen` looks up "Nog {0} dagen". */
export function t(strings, ...values) {
  const key = strings.reduce((text, part, i) => `${text}{${i - 1}}${part}`);
  const text = lang === "nl" ? key : DICTS[lang]?.[key] ?? key;
  return text.replace(/\{(\d+)\}/g, (_, i) => values[i]);
}

/** Translated text that comes from data, such as a role name. */
export const tr = (text) => (lang === "nl" || !text ? text : DICTS[lang]?.[text] ?? text);

export const DICTIONARIES = DICTS;
