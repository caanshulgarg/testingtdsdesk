// next-tally-progress-always (the owner, 30-Nov-2026, said "multiple times": "while FinCom is reading a company's masters
// and entries from Tally, no progress bar shows at all"; he wants a bar for masters and for entries every time reading
// happens, and a plain "Updated up to <date>"). The Tally page's ONE source for that: FinCom's cloud's tally_progress_now()
// (migration 224), every book of the firm in one call, whichever way the reading happens (Update from Tally pressed here
// or anywhere, the bridge's own check and nightly run, Import ledgers, Bring books, the days FinCom brings by itself):
//   masters {live, read, of, done, at}   entries {live, left, done, at}   upTo "YYYY-MM-DD" | null   upAt
// Read every 4 s while something is being read, every 10 s otherwise, only while the Tally page's table is on screen and
// the tab is seen; nothing while hidden. A cloud without 224 (the function missing) or a failure: null for every book
// (the page then shows what it showed before) and asked again after 10 minutes. Nothing is asked of a bridge or Tally.
// Loaded with the Tally page's own chunk only (TallyProgress.jsx), never in the app's first file.
const N = { firm: "", v: null, at: 0, busy: false, wait: 0, t: 0, off: false };
const LIVE_MS = 4000, IDLE_MS = 10000, FAIL_MS = 600000;
const on = () => typeof TCloud === "object" && TCloud.on && TCloud.on() && TCloud.rpc && typeof Cloud === "object" && !!(Cloud.st && Cloud.st.firm);
const seen = () => (typeof pollOk !== "function" || pollOk()) && (typeof document !== "object" || document.visibilityState !== "hidden");
const firmOf = () => { const f = Cloud.st.firm; return f && typeof f === "object" ? String(f.id || "") : String(f || ""); };
const shown = () => typeof document !== "object" || !!document.querySelector("#app [data-tsm-table]");
const redraw = () => { if (typeof soonRender === "function") soonRender(); else if (typeof render === "function") render(); };
export const anyLive = (v) => !!v && v.books.some((b) => b && ((b.masters && b.masters.live) || (b.entries && b.entries.live)));

function load() {
  if (!on() || N.busy) return;
  const f = firmOf(); if (f !== N.firm) { N.firm = f; N.v = null; N.at = 0; N.wait = 0; N.off = false; }
  N.busy = true; N.at = Date.now();
  Promise.resolve().then(() => TCloud.rpc("tally_progress_now", {})).then((j) => {
    if (f !== N.firm) return;
    const ok = !!(j && j.ok && Array.isArray(j.books)), was = JSON.stringify(N.v && N.v.books);
    N.v = ok ? { books: j.books, at: j.at } : null; N.off = !ok; N.wait = ok ? 0 : FAIL_MS;
    if (JSON.stringify(N.v && N.v.books) !== was) redraw();
  }, () => { if (f !== N.firm) return; const was = !!N.v; N.v = null; N.off = true; N.wait = FAIL_MS; if (was) redraw(); })
    .finally(() => { N.busy = false; });
}
// the one timer: every second it looks whether a read is due (4 s while something is read, 10 s otherwise); it stops
// once the Tally page's table is gone
function beat() {
  if (!shown()) { clearInterval(N.t); N.t = 0; return; }
  if (!seen()) return;
  const due = N.wait || (anyLive(N.v) ? LIVE_MS : IDLE_MS);
  if (Date.now() - N.at >= due) load();
}
function watch() {
  if (N.t || typeof setInterval !== "function") return;
  N.t = setInterval(beat, 1000);
  if (!N.at || Date.now() - N.at > IDLE_MS) load();
}
// the cloud's progress of one book: {masters, entries, upTo, upAt} | null (null also on a cloud without 224)
export function nowOf(book) {
  watch();
  if (!book || !N.v || firmOf() !== N.firm) return null;
  return N.v.books.find((b) => b && b.book === book) || null;
}
// true once FinCom's cloud answers tally_progress_now (224 there): the page's one source for the bars
export const nowOn = () => !!N.v;
export function nowForget() { N.v = null; N.at = 0; N.wait = 0; N.off = false; }

// the words and bars, plain (tested in run_tally_progress_always.py)
const nf = (n) => Number(n || 0).toLocaleString("en-IN");
// masters being read: {read, of, pct (null: no total known, a moving bar), words}; null when none is being read
export function mastersNow(x) {
  const m = x && x.masters;
  if (!m || !m.live) return null;
  const of = Number(m.of) || 0, read = Math.max(0, Math.min(Number(m.read) || 0, of || Infinity));
  return { read, of, pct: of > 0 ? Math.min(99, Math.round((read * 100) / of)) : null,
    words: of > 0 ? nf(read) + " of " + nf(of) + " ledgers" : read > 0 ? nf(read) + (read === 1 ? " ledger" : " ledgers") + " so far" : "Starting with the ledgers" };
}
// days being brought: {done, all, pct, words} ("12 of 40 days"); null when none is being read
export function entriesNow(x) {
  const e = x && x.entries;
  if (!e || !e.live) return null;
  const done = Math.max(0, Number(e.done) || 0), left = Math.max(0, Number(e.left) || 0), all = done + left;
  return { done, all, pct: all > 0 ? Math.min(99, Math.round((done * 100) / all)) : null, words: nf(done) + " of " + nf(all) + (all === 1 ? " day" : " days") };
}
if (typeof globalThis === "object") globalThis.FCTallyNow = { nowOf, nowOn, nowForget, mastersNow, entriesNow, state: () => ({ on: !!N.v, off: N.off, at: N.at, timer: !!N.t }) };
