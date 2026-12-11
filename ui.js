// Small formatting helpers shared by the screens.

import { fullName } from "./demo-data.js?v=5770383364";
import { locale, t, tr } from "./i18n.js?v=5770383364";

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const euro = (n) => new Intl.NumberFormat(locale(), { style: "currency", currency: "EUR" }).format(n);
export const dateLabel = (iso, opts = { weekday: "long", day: "numeric", month: "long" }) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(locale(), { ...opts, timeZone: "UTC" }).format(Date.UTC(y, m - 1, d));
};
export const shortDate = (iso) => dateLabel(iso, { weekday: "short", day: "numeric", month: "short" });

export const ROLE = { opener: "Opener", bar: "Bar", extra: "Extra", floor: "Bediening", kitchen: "Keuken" };
export const DEPT = { floor: "Bediening", kitchen: "Keuken" };
export const POSITION = { floor: "Bediening", chef: "Chef", cook: "Kok", dishwasher: "Afwas" };
export const CONTRACT = { zero: "Nul-urencontract", fixed: "Vast contract" };

export const time = (s) => `${s.start}–${s.end}`;

/** Who works on a date, per department. */
export function teamList(state, date) {
  const day = state.shifts.filter((s) => s.date === date);
  if (!day.length && state.days?.[date]?.kind === "closed") return `<p class="muted">${t`Bilboa is deze dag dicht.`}</p>`;
  if (!day.length) return `<p class="muted">${t`Niemand ingeroosterd.`}</p>`;
  const emp = (id) => state.employees.find((e) => e.id === id);
  return ["floor", "kitchen"].map((dept) => {
    const rows = day.filter((s) => s.dept === dept).sort((a, b) => a.start.localeCompare(b.start));
    return `<h3 class="dept">${tr(DEPT[dept])} <span class="count">${rows.length}</span></h3>
      <ul class="rows">${rows.map((s) => `<li ${s.empId === state.me ? 'class="mine"' : ""}><span>${esc(fullName(emp(s.empId)))}</span>
        <span class="role">${tr(ROLE[s.role])}</span><span class="time">${time(s)}</span></li>`).join("")}</ul>`;
  }).join("");
}
