// The app shell: the employee app (phone), the clock-in screen in the restaurant and the
// manager side (laptop). Phase 1 keeps everything in this browser, with made-up demo data.

import { bindClock, clockView, resetClock } from "./clock-view.js";
import { gateView, isOpen, leaveGate, tryOpen } from "./gate.js";
import { buildDemo } from "./demo-data.js";
import { bindEmployee, employeeView, mountEmployee } from "./employee-view.js";
import { lang, t } from "./i18n.js";
import { bindManager, managerView } from "./manager-view.js";
import { localTime, localToday } from "./model.js";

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
  if (!gateError) await leaveGate(document.querySelector("#main"));
  render();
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

document.querySelector("#reset").addEventListener("click", () => {
  localStorage.removeItem(STORE);
  state = load();
  render();
});
addEventListener("hashchange", render);
render();
