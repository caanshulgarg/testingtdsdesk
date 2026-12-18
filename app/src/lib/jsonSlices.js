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
export async function jsonSliced(v, sl, depth = 2) {
  if (depth <= 0 || !sl || !apart(v)) return JSON.stringify(v);
  const out = [], list = Array.isArray(v);
  const one = async (x) => (depth > 1 && apart(x) ? jsonSliced(x, sl, depth - 1) : JSON.stringify(x));
  if (list) {
    for (let i = 0; i < v.length; i++) {
      const t = await one(v[i]);
      out.push(t === undefined ? "null" : t);
      if (sl.due()) await sl.give();
    }
    return "[" + out.join(",") + "]";
  }
  for (const k of Object.keys(v)) {
    const t = await one(v[k]);
    if (t !== undefined) out.push(JSON.stringify(k) + ":" + t);
    if (sl.due()) await sl.give();
  }
  return "{" + out.join(",") + "}";
}
// the open client's work part as text, part by part ({key: its JSON}), else null (BookSync.openWorkParts, src/js/41): a part
// at a time, each a slice at a time, the browser given its turn between; null when other books were opened meanwhile
export async function openWorkParts(cid) {
  // (S, Books, BookSync: legacy.js's globals, as the app's other modules read them)
  const b = S.books, o = {}, sl = Books.slicer();
  if (!b || b.cid !== cid || (b.loading && !b.cached)) return null;
  for (const k of BookSync.keys()) {
    if (b[k] !== undefined) { const t = await jsonSliced(b[k], sl); if (t !== undefined) o[k] = t; }
    if (sl.due()) await sl.give();
  }
  return S.books === b ? o : null;
}
if (typeof window === "object") {
  window.jsonSliced = jsonSliced;
  if (typeof BookSync === "object" && BookSync && typeof Books === "object") BookSync.openWorkParts = openWorkParts;
}
