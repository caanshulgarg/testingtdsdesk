// Clients' books (the owner's approved v4 design, 30-Dec-2026): every client's row says ONE of five words. This file maps
// the Tally page's own row states (parts/TallySimple.jsx pageOf / mastersPage) and a Zoho Books connection to them, with
// a short detail line and the one button. No imports, so node tests read it as it is (tests/run_clientbooks_status.mjs).
//   ok       ✓ Up to date     green   Check again
//   reading  ↻ Reading        blue    (no button)
//   open     ● Open in Tally  amber   Check again       (Tally clients only)
//   need     ! Needs you      red     Pick / Read again / Fix / Sign in again
//   none     ✕ Not linked     grey    Link ▾
export const WORDS = { ok: "✓ Up to date", reading: "↻ Reading", open: "● Open in Tally", need: "! Needs you", none: "✕ Not linked" };
export const CLS = { ok: "yes", reading: "notyet", open: "no", need: "cb-bad", none: "dash" };
export const ACT = { check: "Check again", read: "Read again", pick: "Pick", fix: "Fix", signin: "Sign in again", link: "Link" };
const shown = (s) => String(s || "").replace(/\s+/g, " ").trim();
// at most n words, "…" when cut
export const short = (s, n = 8) => { const w = shown(s).replace(/[.:;]+$/, "").split(" ").filter(Boolean); return w.length > n ? w.slice(0, n).join(" ") + "…" : w.join(" "); };

// pg: pageOf's {kind, say, why, btn}; x: {pick (two companies wait for a choice), run (this client's read going now),
// found (a Tally company of its name seen), zoho ({status, error} of its Zoho Books organisation, or {} for a Zoho book
// with no connection read yet)}. -> {st, det, act ("" = no button)}
export function statusOf(pg, x = {}) {
  if (x.zoho) {
    const z = x.zoho;
    if (z.status === "needs_sign_in") return { st: "need", det: "Zoho sign-in ended — sign in again", act: "signin" };
    if (z.error) return { st: "need", det: "Zoho Books: " + short(z.error, 6), act: "fix" };
    return { st: "ok", det: "", act: "check" };
  }
  const p = pg || {};
  if (x.pick || p.say === "Choose the company") return { st: "need", det: "Two Tally companies match — pick one", act: "pick" };
  if (p.kind === "free") return { st: "none", det: x.found ? "Found in Tally: “" + shown(x.found) + "” — link it" : "Choose where their books are", act: "link" };
  if (p.kind === "open" || p.kind === "company") return { st: "none", det: "Open in your Tally — link it", act: "link" };
  if (x.run) return { st: "reading", det: "Reading from Tally now", act: "" };
  switch (p.kind) {
    case "ok": return { st: "ok", det: "", act: "check" };
    case "reading": return { st: "reading", det: p.say === "Reading from Tally" ? "Reading ledgers from Tally" : "Reading entries from Tally", act: "" };
    // waiting for the company to be opened: Open in Tally; waiting for Tally to be free or a quiet moment: Reading
    case "waiting": return p.btn === "again" ? { st: "open", det: "Waiting — open it in Tally", act: "check" } : { st: "reading", det: "Waiting its turn to read", act: "" };
    case "away": return { st: "open", det: p.say === "Not connected" ? "No FinCom Bridge heard — open Tally" : "Not open in Tally anywhere", act: "check" };
    case "stuck": return { st: "need", det: "Nothing came from Tally — read again", act: "read" };
    case "need":
      if (p.say === "Entries missing") return { st: "need", det: "Entries missing — read again", act: "read" };
      if (p.say === "Opening balances differ") return { st: "need", det: "Opening balances differ", act: "fix" };
      return { st: "need", det: short(p.why) || "See what to do", act: "read" };
    default: return { st: "none", det: "Choose where their books are", act: "link" };
  }
}

// the order of the list: Needs you (red and amber) first, then the rest; A–Z within each
const RANK = { need: 0, open: 0, reading: 1, ok: 1, none: 2 };
export const byNeed = (a, b) => RANK[a.st] - RANK[b.st] || String(a.name).localeCompare(String(b.name), "en", { sensitivity: "base" });
// the 4 chips: All · Needs you (red and amber) · Up to date · Not linked
export const CHIPS = [["all", "All"], ["need", "Needs you"], ["ok", "Up to date"], ["none", "Not linked"]];
export const inChip = (st, chip) => chip === "all" || (chip === "need" ? st === "need" || st === "open" : st === chip);
export const chipCounts = (sts) => Object.fromEntries(CHIPS.map(([k]) => [k, sts.filter((s) => inChip(s, k)).length]));
