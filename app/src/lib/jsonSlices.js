// next-fix-asst-hang (FINCOM-APP-STAGING-1Y, staging 18-Dec-2026): JSON.stringify a slice at a time. The pass that sends a
// client's changed items (BookItems.pushNow, src/js/54) reads every part of the books as text (BookSync.openWorkParts,
// src/js/41) to tell which changed; a large client's audit run alone is 10 MB of text, one JSON.stringify of 0.1 s, 0.4 s
// on an office PC, in one task. Here the same text is made a piece at a time: an object or a list two levels down is
// written member by member (each member by JSON.stringify), and the browser gets its turn whenever the slice's time is up
// (the slicer: Books.slicer, a message not a timer). The text is JSON.stringify's own, character for character
// (tests/run_hang_asst_push.py compares every part): only plain objects and lists are taken apart (not one with toJSON,
// a Date, a Map...), a member that JSON leaves out (undefined, a function) is left out, and is null in a list.
// Out of legacy.js (its size budget, tests/run_stability.py): fetched once the page is up (main.jsx), it puts its own
// BookSync.openWorkParts in place of legacy.js's (the same parts, each part's text the same; pushNow awaits either one).
const apart = (v) => {
  if (!v || typeof v !== "object" || typeof v.toJSON === "function") return false;
  if (Array.isArray(v)) return true;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
// next-fix-asst-hang2: below two levels, a container of few members (64 at most) is taken apart too, down to six levels: a
// few large members, as the audit's last findings (16 of them, 2.9 MB at 51,758 made-up entries: one piece of 0.2 s at 4x),
// never a long list row by row (its rows stay one JSON.stringify each). A member that is not taken apart is not awaited
export async function jsonSliced(v, sl, depth = 2) {
  if (depth <= -4 || !sl || !apart(v)) return JSON.stringify(v);
  const out = [], list = Array.isArray(v), ks = list ? null : Object.keys(v), n = list ? v.length : ks.length, deep = depth > 1 || n <= 64;
  for (let i = 0; i < n; i++) {
    const x = list ? v[i] : v[ks[i]], t = deep && apart(x) ? await jsonSliced(x, sl, depth - 1) : JSON.stringify(x);
    if (list) out.push(t === undefined ? "null" : t);
    else if (t !== undefined) out.push(JSON.stringify(ks[i]) + ":" + t);
    if (sl.due()) await sl.give();
  }
  return list ? "[" + out.join(",") + "]" : "{" + out.join(",") + "}";
}
// the open client's work part as text, part by part ({key: its JSON}), else null (BookSync.openWorkParts, src/js/41): a part
// at a time, each a slice at a time, the browser given its turn between; null when other books were opened meanwhile
// next-fix-asst-hang2 (review of 378086e58: a pass saved during twice read the books in one task, 0.9-4 s at 4x): the read
// stays sliced, whatever is saved meanwhile. Each part's text is checked against these books' own saves (b.saveN, saveBooks):
//  - a part read with no save during it is a state it really had (never half of one edit and half of the next);
//  - parts read before a later save are read again once: a small one (under SMALL characters, a few ms) in one go, a large
//    one only if a save came during its own read (torn), again in slices;
//  - a part torn twice is left out ($torn: the pass neither sends nor removes any of its items; it is read next pass);
//  - $cut: every part read at the same save, the books as they were at one moment; when not, the pass sends what changed
//    but holds back every removal (an item moved from one part to another must never look gone from both)
// next-fix-asst-hang3 (review of 4b95372c4: under a save at every turn, a large part stayed $torn and every removal was held
// for as long as the saves went on). Progress whatever is saved, never with a whole-books task:
//  - a large part read again in slices with a save during that read too is taken when its text is the first read's, char
//    for char: a save tears a part only when it changed members on both sides of the reader, and the second read (all of
//    it after the first) would then differ on one side. So saves of OTHER parts (the usual: an allocation, an upload)
//    never hold a part back, and the audit run's 10 MB is never read in one task for them;
//  - a part that really changed during both reads, TEARS passes in a row (counted per books: tears), is read the next
//    time in one go, alone (one JSON.stringify of that part, never the whole books), so it is never left out more than
//    TEARS passes running;
//  - $was: the key of every item (BookItems.split) as the books were when the read began, taken in one step (keys only:
//    no text). With $cut false an item missing here is removed when it was missing then too (BookItems.pushNow): an item
//    moved from one part to another after that is in $was under its old part, so its removal waits for the next pass and
//    it is never gone from both; a removal made before the pass began goes with it
export const SMALL = 5e5, TEARS = 2;
const tears = new WeakMap();
export async function openWorkParts(cid) {
  // (S, Books, BookSync: legacy.js's globals, as the app's other modules read them)
  const b = S.books, o = {}, at = {}, sl = Books.slicer(), rv = () => b.saveN || 0;
  if (!b || b.cid !== cid || (b.loading && !b.cached)) return null;
  const tn = tears.get(b) || {}, w = {};
  tears.set(b, tn);
  // (BOOKS_KEYS less FROM_TALLY: BookSync.keys(), not called here so a caller's own keys() is read once, by the loop below)
  BOOKS_KEYS.forEach((k) => { if (BookSync.FROM_TALLY.indexOf(k) < 0 && b[k] !== undefined) w[k] = b[k]; });
  const was = new Set(BookItems.split(w).keys());
  const one = async (k, whole) => {
    const v = rv(), t0 = o[k];
    if (b[k] === undefined) delete o[k];
    else { const t = whole ? JSON.stringify(b[k]) : await jsonSliced(b[k], sl); if (t === undefined) delete o[k]; else o[k] = t; }
    at[k] = rv() === v || (t0 !== undefined && o[k] === t0) ? v : -1;
    if (sl.due()) await sl.give();
  };
  for (const k of BookSync.keys()) await one(k, tn[k] >= TEARS);
  for (const k of Object.keys(at)) {
    const small = (o[k] || "").length < SMALL;
    if (at[k] !== rv() && (small || at[k] < 0)) await one(k, small || tn[k] >= TEARS);
  }
  if (S.books !== b) return null;
  const now = rv(), torn = Object.keys(at).filter((k) => at[k] < 0);
  Object.keys(at).forEach((k) => { if (at[k] < 0) tn[k] = (tn[k] || 0) + 1; else delete tn[k]; });
  torn.forEach((k) => { delete o[k]; });
  Object.defineProperty(o, "$torn", { value: torn });
  Object.defineProperty(o, "$was", { value: was });
  Object.defineProperty(o, "$cut", { value: Object.keys(at).every((k) => at[k] === now) });
  return o;
}
if (typeof window === "object") {
  window.jsonSliced = jsonSliced;
  if (typeof BookSync === "object" && BookSync && typeof Books === "object") BookSync.openWorkParts = openWorkParts;
}
