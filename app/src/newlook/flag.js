// "New look" (phase 1 of docs/UX-QUICKBOOKS-OF-INDIA.md): a switch per person, on unless turned off, kept like the other
// choices of a person (the rows' density, parts/density.js: localStorage fincom:newlook:<email>; blocked storage: kept
// while the page is open). Only this switch is in the app's first file; everything the new look draws comes in its own
// files (newlook/*.jsx), fetched only while it is on. Off, every page is exactly as before.
// The default (the owner, 03-Dec-2026: "make new as default"): on for a person who never chose; "off" kept is kept. Under
// browser automation (navigator.webdriver) with nothing kept it stays off, as the tests written for the classic look
// expect; tests of the new look keep "on" (tests/run_newlook_default.py)
// Whose: the email of the sign-in kept in this browser (Cloud.sess(), there from the first frame; the account (my_account)
// comes later, and keying on it alone drew the first frames with "local": the review of 03-Dec-2026, F1/F2), else the
// account's, else "local" (signed out); in small letters, so both give the same key. A choice kept under other capitals
// (the account's, before) is still read.
// (next-fix-block2s: Cloud.email, the session's email parsed only when the text kept changed; asked at every part drawn)
const em = () => { try { const s = typeof Cloud === "object" && (typeof Cloud.email === "function" ? { email: Cloud.email() } : Cloud.sess()), a = typeof S === "object" && S && S.account && S.account.me; return String((s && s.email) || (a && a.email) || ""); } catch (e) { return ""; } };
const key = () => "fincom:newlook:" + (em().toLowerCase() || "local");
const mem = {};
export function newLook() {
  const k = key();
  if (!(k in mem)) {
    let v = null;
    try {
      v = localStorage.getItem(k);
      // kept before under other capitals (the account's): read, and kept again under this key
      for (let i = 0; v == null && i < localStorage.length; i++) { const o = localStorage.key(i); if (o && o !== k && o.toLowerCase() === k) { v = localStorage.getItem(o); if (v != null) localStorage.setItem(k, v); } }
    } catch (e) { v = null; }
    mem[k] = v === "on" || (v == null && !(typeof navigator === "object" && navigator.webdriver));
  }
  return mem[k];
}
export function setNewLook(on) {
  const k = key(); mem[k] = !!on;
  try { localStorage.setItem(k, on ? "on" : "off"); } catch (e) { /* kept while the page is open */ }
  if (typeof render === "function") render();
}
// the five status words (New · To review · Ready · Done · Problem) for the states of the upload pages' row of states
export const NL_STATE = { review: "To review", ready: "Ready", errors: "Problem", intally: "Done", ignored: "Set aside", rejected: "Problem · no entry", duplicate: "To review · repeats" };
// the new menu's items, put here by the new look's file once it has come (newlook/Shell.jsx)
export const nlTree = () => (newLook() && window.__nlTree ? window.__nlTree() : null);
if (typeof window === "object") window.FCNewLook = { on: newLook, set: setNewLook };
