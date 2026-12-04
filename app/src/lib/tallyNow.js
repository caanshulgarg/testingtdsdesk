// next-tally-progress-always (the owner, 30-Nov-2026, said "multiple times": "while FinCom is reading a company's masters
// and entries from Tally, no progress bar shows at all"; he wants a bar for masters and for entries every time reading
// happens, and a plain "Updated up to <date>"). The Tally page's ONE source for that: FinCom's cloud's tally_progress_now()
// (migration 224), every book of the firm in one call, whichever way the reading happens (Update from Tally pressed here
// or anywhere, the bridge's own check and nightly run, Import ledgers, Bring books, the days FinCom brings by itself):
//   masters {live, read, of, done, at}   entries {live, left, done, at}   upTo "YYYY-MM-DD" | null   upAt
// Read every 4 s while something is being read, every 10 s otherwise, while the Tally page's table is on screen (elsewhere:
// below) and the tab is seen; nothing while hidden. Nothing is asked of a bridge or Tally. Loaded with the Tally page's own chunk only.
//   a cloud without 224 (the function missing): null for every book, the page as before; asked again after 10 minutes
//   any other failure (offline, a timeout, a 500, ok false): the last answer stays on screen, asked again in 30 s
//   another firm signed in: the cache is that firm's from the first look; asked at once
//   an answer: only the rows whose book's answer changed are drawn again (nowWatch, the row's own tick); the whole page
//   only when the answer appears or goes (224 found, or found missing), and once at midnight (India's time) for the
//   "today HH:MM" words
// next-fix-masters-bar (an independent review, 03-Dec-2026):
//   - the last answer is kept through failures for 3 minutes at most (STALE_MS, from the last GOOD answer): after that it
//     is nothing, as without 224, so the reads' own late / "Not updated" ways and Update from Tally come back; a kept
//     answer older than a minute (GAP_MS) is not shown when its place comes on screen again (it was asked again at once)
//   - the Tally page as before (every 4 s while any book of the firm is read, 10 s otherwise); elsewhere (Books › From
//     Tally's masters line, the Ledgers page, the Tally icon's popover: each marks itself data-tally-now="<its book>")
//     about once a minute (AWAY_MS), every 4 s only while the masters of a book on screen are read, or for 3 minutes after
//     Update from Tally is pressed (nowSoon), so its read shows within seconds
//   - "N min so far" (since) starts again when polling stopped (nothing on screen) or no good answer came for GAP_MS
const N = { firm: "", v: null, at: 0, good: 0, hurry: 0, busy: false, wait: 0, t: 0, off: false, sig: new Map(), subs: new Map(), redraws: 0, day: "", since: new Map() };
const LIVE_MS = 4000, IDLE_MS = 10000, AWAY_MS = 60000, RETRY_MS = 30000, MISSING_MS = 600000, STALE_MS = 180000, GAP_MS = 75000;
const on = () => typeof TCloud === "object" && TCloud.on && TCloud.on() && TCloud.rpc && typeof Cloud === "object" && !!(Cloud.st && Cloud.st.firm);
const seen = () => (typeof pollOk !== "function" || pollOk()) && (typeof document !== "object" || document.visibilityState !== "hidden");
const firmOf = () => { try { const f = Cloud.st.firm; return f && typeof f === "object" ? String(f.id || "") : String(f || ""); } catch (e) { return ""; } };
// the Tally page's table on screen; else the books another place on screen shows a read of (data-tally-now="<book>")
const page = () => typeof document !== "object" || !!document.querySelector("#app [data-tsm-table]");
const marked = () => { const s = new Set(); if (typeof document === "object") document.querySelectorAll("[data-tally-now]").forEach((el) => { const b = el.getAttribute("data-tally-now"); if (b) s.add(b); }); return s; };
const shown = () => page() || marked().size > 0;
const redraw = () => { N.redraws++; if (typeof soonRender === "function") soonRender(); else if (typeof render === "function") render(); };
const missing = (e) => /PGRST202|Could not find the function|schema cache|does not exist/i.test(String((e && e.message) || e));
const istDay = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
const stale = () => !!N.v && Date.now() - N.good > STALE_MS;
export const anyLive = (v) => !!v && v.books.some((b) => b && ((b.masters && b.masters.live) || (b.entries && b.entries.live)));

// another firm (or signed out and in again): nothing of the first firm's is shown, and the new firm's is asked at once
function sameFirm() {
  const f = firmOf();
  if (f !== N.firm) { const had = !!N.v; nowForget(); N.firm = f; if (had) redraw(); return false; }
  return true;
}
function tell(books) {
  const next = new Map();
  books.forEach((b) => { if (b && b.book) next.set(b.book, JSON.stringify(b)); });
  const changed = new Set();
  next.forEach((s, k) => { if (N.sig.get(k) !== s) changed.add(k); });
  N.sig.forEach((s, k) => { if (!next.has(k)) changed.add(k); });
  N.sig = next;
  changed.forEach((k) => (N.subs.get(k) || new Set()).forEach((f) => { try { f(); } catch (e) { /* the next answer */ } }));
}
function load() {
  if (!on() || N.busy) return;
  sameFirm();
  const f = N.firm;
  N.busy = true; N.at = Date.now();
  Promise.resolve().then(() => TCloud.rpc("tally_progress_now", {})).then((j) => {
    if (f !== firmOf() || f !== N.firm) return;
    if (!(j && j.ok && Array.isArray(j.books))) { N.wait = RETRY_MS; return; }   // (an answer that is not one: kept, asked again)
    const was = !!N.v;
    if (Date.now() - N.good > GAP_MS) N.since = new Map();   // (no good answer for a while: the minutes start again)
    N.v = { books: j.books, at: j.at }; N.off = false; N.wait = 0; N.good = Date.now();
    pre(j.books);
    if (!was) { N.sig = new Map(j.books.filter((b) => b && b.book).map((b) => [b.book, JSON.stringify(b)])); redraw(); }
    else tell(j.books);
  }, (e) => {
    if (f !== N.firm) return;
    if (missing(e)) { const was = !!N.v; N.v = null; N.sig = new Map(); N.off = true; N.wait = MISSING_MS; if (was) redraw(); }
    else N.wait = RETRY_MS;   // (offline, a timeout, the cloud's own error: what was read stays on screen, STALE_MS at most)
  }).finally(() => { N.busy = false; });
}
// the kept answer is nothing now (too old): its rows drawn again without it; redraw: the whole page too (not in a drawing)
function drop(draw) {
  const books = Array.from(N.sig.keys());
  N.v = null; N.sig = new Map(); N.since = new Map();
  if (!draw) return;
  books.forEach((k) => (N.subs.get(k) || new Set()).forEach((f) => { try { f(); } catch (e) { /* the next answer */ } }));
  redraw();
}
// next-fix-masters-bar: since when (this tab's clock) each book's masters have been read before the ledgers (read 0 of 0:
// the bridge reading the groups, natures, cost centres and opening bills first), for the words' "3 min so far"
function pre(books) {
  const seen = new Set();
  books.forEach((b) => { const m = b && b.masters; if (!b || !b.book || !m || !m.live || Number(m.read) > 0 || Number(m.of) > 0) return;
    seen.add(b.book); if (!N.since.has(b.book)) N.since.set(b.book, Date.now()); });
  Array.from(N.since.keys()).forEach((k) => { if (!seen.has(k)) N.since.delete(k); });
}
// how long until the next look: the Tally page as before; elsewhere quick only while a book on screen has its masters read
function due() {
  if (N.wait) return N.wait;
  if (page()) return anyLive(N.v) ? LIVE_MS : IDLE_MS;
  if (Date.now() < N.hurry) return LIVE_MS;   // (Update from Tally just pressed: its read shows within seconds)
  const b = marked();
  return N.v && N.v.books.some((x) => x && b.has(x.book) && x.masters && x.masters.live) ? LIVE_MS : AWAY_MS;
}
// the one timer: every second it looks whether a read is due; it stops once nothing that shows a read is on screen
function beat() {
  if (!shown()) { clearInterval(N.t); N.t = 0; N.since = new Map(); return; }
  if (stale()) drop(true);
  const d = istDay(); if (N.day && d !== N.day && N.v) redraw(); N.day = d;   // (A7: "today 23:58" is "yesterday" after midnight)
  if (!seen()) return;
  if (!sameFirm()) { load(); return; }
  if (Date.now() - N.at >= due()) load();
}
function watch() {
  if (typeof setInterval !== "function") return;
  if (!sameFirm()) load();
  if (N.t) return;
  // (on screen again: an answer kept from before is not shown as now when it is more than a minute old; asked at once)
  const old = !!N.v && Date.now() - N.good > GAP_MS;
  if (old) drop(false);
  N.t = setInterval(beat, 1000); N.day = istDay();
  if (!N.at || old || Date.now() - N.at > IDLE_MS) load();
}
// the cloud's progress of one book: {masters, entries, upTo, upAt} | null (null also on a cloud without 224)
export function nowOf(book) {
  watch();
  if (!book || !N.v || firmOf() !== N.firm || stale()) return null;
  return N.v.books.find((b) => b && b.book === book) || null;
}
// true while FinCom's cloud answers tally_progress_now for the firm signed in (224 there): the page's one source
export const nowOn = () => !!N.v && firmOf() === N.firm && !stale();
// Update from Tally pressed (anywhere: firstSync, tallyUpdateNow): every 4 s for the next 3 minutes, and a look soon
export function nowSoon(ms = 180000) { N.hurry = Date.now() + ms; if (!N.wait) N.at = 0; }
export function nowForget() { N.v = null; N.at = 0; N.good = 0; N.wait = 0; N.off = false; N.sig = new Map(); N.since = new Map(); }
// a row's own redraw when its book's answer changes (the row's tick); returns the way to stop
export function nowWatch(book, fn) {
  if (!book || typeof fn !== "function") return () => {};
  const s = N.subs.get(book) || new Set(); s.add(fn); N.subs.set(book, s);
  return () => { s.delete(fn); if (!s.size) N.subs.delete(book); };
}

// the words and bars, plain (tested in run_tally_progress_always.py)
const nf = (n) => Number(n || 0).toLocaleString("en-IN");
// masters being read: {read, of, pct (null: no total known, a moving bar), words, pre}; null when none is being read.
// next-fix-masters-bar (staging, 03-Dec-2026: "Starting with the ledgers" for minutes, nothing moving, and the person thought
// it had stopped): read 0 of 0, said with the minutes so far. Plain words that claim nothing that may be false (the
// review): the bridge sends 0 of 0 while it reads the groups and opening bills before the ledgers, but also again each
// time a background read is re-entered while it WAITS for typing in Tally to stop, and for a ledgers-only read whose count
// gave no total (the waiting reason, when known, is said instead: TallyCompanies.jsx cloudWait)
export const PRE_WORDS = "Reading from Tally… ledgers next";
export function mastersNow(x) {
  const m = x && x.masters;
  if (!m || !m.live) return null;
  const of = Number(m.of) || 0, read = Math.max(0, Math.min(Number(m.read) || 0, of || Infinity));
  const t = of > 0 || read > 0 ? 0 : N.since.get(x.book) || 0, min = t ? Math.floor((Date.now() - t) / 60000) : 0;
  return { read, of, pct: of > 0 ? Math.min(99, Math.round((read * 100) / of)) : null, pre: !(of > 0 || read > 0),
    words: of > 0 ? nf(read) + " of " + nf(of) + " ledgers" : read > 0 ? nf(read) + (read === 1 ? " ledger" : " ledgers") + " so far" : PRE_WORDS + (min >= 1 ? " · " + min + " min so far" : "") };
}
// days being brought: {done, all, pct (null: a moving bar), words}; null when none is being read. "12 of 40 days" once
// at least 3 in 100 are done; before that (a long run's start) a moving bar and the days read today, never a bar stuck
// near 0
export function entriesNow(x) {
  const e = x && x.entries;
  if (!e || !e.live) return null;
  const done = Math.max(0, Number(e.done) || 0), left = Math.max(0, Number(e.left) || 0), all = done + left;
  if (all > 0 && done * 100 >= all * 3) return { done, all, pct: Math.min(99, Math.round((done * 100) / all)), words: nf(done) + " of " + nf(all) + (all === 1 ? " day" : " days") };
  return { done, all, pct: null, words: done > 0 ? nf(done) + (done === 1 ? " day" : " days") + " read today" : "Starting with the days" };
}
if (typeof globalThis === "object") globalThis.FCTallyNow = { nowOf, nowOn, nowForget, nowWatch, nowSoon, mastersNow, entriesNow,
  state: () => ({ on: !!N.v, off: N.off, at: N.at, timer: !!N.t, wait: N.wait, redraws: N.redraws, firm: N.firm }) };
