// A password screen for the shared demo link (Tim, 10 Dec 2026). It keeps casual visitors out; it is
// not real security: the site is static, so someone who reads its code can get past it. That is fine
// here because every name and number in the demo is made up. Only a hash of the password is stored.

import { t } from "./i18n.js?v=5770383364";

export const PASS_HASH = "81fdff283ec2829b4002384ad18370f64e7a48618c45058e3d112d965e27f72e";
const KEY = "bilboa-team-open";

/** Capitals and spaces do not matter: a phone often starts a word with a capital. */
export async function hash(text) {
  const data = new TextEncoder().encode(String(text).trim().toLowerCase());
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isOpen() {
  try { return localStorage.getItem(KEY) === PASS_HASH; } catch { return false; }
}

/** Returns true when the password is right; this device then remembers it. */
export async function tryOpen(password) {
  if ((await hash(password)) !== PASS_HASH) return false;
  try { localStorage.setItem(KEY, PASS_HASH); } catch { /* private mode: asks again next visit */ }
  return true;
}

/**
 * Option B, Tim's choice (10 Dec 2026): on Bilboa red the dancers from the back of their menu are
 * painted on in cream, then the name and the form appear. After a wrong password the screen stands
 * still, so the animation does not play again for every attempt.
 */
export function gateView(error) {
  return `
    <section class="gate-stage${error ? " still" : ""}" data-gate-stage>
      <div class="dancers" aria-hidden="true"></div>
      <form class="gate" data-gate>
        <span class="word">Bilboa</span>
        <h1>${t`Team-app (concept)`}</h1>
        <p class="lead">${t`Vul het wachtwoord in dat je hebt gekregen.`}</p>
        <label>${t`Wachtwoord`}<input type="password" name="password" autocomplete="current-password" autocapitalize="none" required autofocus></label>
        ${error ? `<p class="alert" role="alert">${t`Dat wachtwoord klopt niet.`}</p>` : ""}
        <button class="btn full" type="submit">${t`Openen`}</button>
      </form>
    </section>`;
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** Step 1, before the app is drawn: the password screen leaves <main> and stays on top as a veil. */
export function liftGate(main) {
  const stage = main.querySelector("[data-gate-stage]");
  if (!stage || calm()) return null;
  stage.classList.add("still", "veil"); // moving it would replay the painting; it stays as it is now
  document.body.append(stage);
  return stage;
}

/**
 * Step 2, the app is drawn under the veil (Tim chose this "look-through", 10 Dec 2026): a circle opens
 * in the red screen, the dancers grow as you pass them, and the app settles in piece by piece.
 */
export async function arrive(veil, main) {
  if (!veil) return;
  scrollTo(0, 0);
  const parts = main.querySelectorAll(".app-head > *, .seg, .panel:first-child > :not(.shifts), .panel:first-child .shifts > li, .fab");
  parts.forEach((el, i) => {
    el.classList.add("arrive");
    el.style.setProperty("--d", `${380 + Math.min(i, 8) * 70}ms`);
  });
  document.body.classList.add("arriving");
  veil.classList.add("opening");
  await wait(1700);
  veil.remove();
  parts.forEach((el) => el.classList.remove("arrive"));
  document.body.classList.remove("arriving");
}
