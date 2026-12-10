// The app shell: the employee app (phone), the clock-in screen in the restaurant and the
// manager side (laptop). Phase 1 keeps everything in this browser, with made-up demo data.

import { bindClock, clockView, resetClock } from "./clock-view.js?v=cb7979ec1d";
import { arrive, gateView, isOpen, liftGate, tryOpen } from "./gate.js?v=cb7979ec1d";
import { buildDemo } from "./demo-data.js?v=cb7979ec1d";
import { bindEmployee, employeeView, mountEmployee } from "./employee-view.js?v=cb7979ec1d";
import { lang, t } from "./i18n.js?v=cb7979ec1d";
import { bindManager, managerView } from "./manager-view.js?v=cb7979ec1d";
import { localTime, localToday } from "./model.js?v=cb7979ec1d";

const STORE = "bilboa-team-demo";
const VIEWS = ["medewerker", "inklokken", "manager"];

// --- data ---

function load() {
  const today = localToday();
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved?.version === 4 && saved.today === today) return saved;
  } catch { /* broken or missing: start fresh */ }
  const fresh = buildDemo(today, undefined, localTime());
  localStorage.setItem(STORE, JSON.stringify(fresh));
  return fresh;
}

let state = load();
const save = () => localStorage.setItem(STORE, JSON.stringify(state));

// --- shell ---

let lastRoute = "";
let gateError = false;


document.querySelector("#main").addEventListener("submit", async (ev) => {
  const form = ev.target.closest("form[data-gate]");
  if (!form) return;
  ev.preventDefault();
  gateError = !(await tryOpen(new FormData(form).get("password")));
  if (gateError) return render();
  const main = document.querySelector("#main");
  const veil = liftGate(main);
  render();
  await arrive(veil, main);
});
history.scrollRestoration = "manual"; // after a reload the app opens at the top, like a fresh start

function render() {
  const route = location.hash.slice(1);
  const [first, sub] = route.split("/");
  const view = VIEWS.includes(first) ? first : "medewerker";
  if (view !== "inklokken") resetClock(); // a half-finished clock-out never stays behind on the iPad
  document.documentElement.lang = lang;
  document.body.dataset.view = view;
  document.querySelector("#maker").textContent = t`Concept van T.A Intelligence`;
  document.querySelector("#notice").textContent = t`Alle namen en cijfers zijn verzonnen`;
  document.querySelector("#reset").textContent = t`Demo opnieuw beginnen`;
  const main = document.querySelector("#main");
  if (!isOpen()) {
    document.body.dataset.view = "gate";
    main.innerHTML = gateView(gateError);
    return;
  }
  const ctx = { state, save, render, sub };
  main.innerHTML = view === "manager" ? managerView(ctx, sub) : view === "inklokken" ? clockView(ctx) : employeeView(ctx);
  if (view === "medewerker") {
    bindEmployee(main, ctx);
    mountEmployee(main);
  }
  if (view === "inklokken") bindClock(main, ctx);
  if (view === "manager") bindManager(main, ctx);
  if (route !== lastRoute) scrollTo(0, 0); // a new screen starts at the top
  lastRoute = route;
}

// A full reload, so every open screen, menu and choice starts fresh too, not only the data (Tim:
// the button seemed to do nothing). The view stays (employee or manager); a note confirms it.
const RESET = "bilboa-team-reset";
document.querySelector("#reset").addEventListener("click", () => {
  localStorage.removeItem(STORE);
  try { sessionStorage.setItem(RESET, "1"); } catch { /* private mode: no note */ }
  history.replaceState(null, "", "#" + document.body.dataset.view);
  scrollTo(0, 0);
  location.reload();
});
addEventListener("hashchange", render);
render();

function noteReset() {
  try {
    if (!sessionStorage.getItem(RESET)) return;
    sessionStorage.removeItem(RESET);
  } catch { return; }
  const note = document.createElement("p");
  note.className = "toast";
  note.setAttribute("role", "status");
  note.textContent = t`De demo staat weer op het begin.`;
  document.body.append(note);
  setTimeout(() => note.remove(), 3200);
}
noteReset();
