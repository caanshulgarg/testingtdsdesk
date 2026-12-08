// next-fix-auto-masters (the owner, 08-Dec-2026: "every 24 hours or if we update in tally, masters and books should come
// instantly"; 10 of 22 Tally companies had ledger lists older than 7 days). A client's ledger list (FinCom's masters: the
// cloud book's ledgersAt, Ledgers.listAt) is asked of the bridge again quietly, page-side only:
//   1. a client open (any of its pages), or the Tally page (each client whose company is open in this bridge): its list
//      older than 24 hours, the bridge here with that client's company open: asked once;
//   2. a posting refused for a ledger FinCom's list lacks (a bank line's or bill's postError: "Ledger “X” is not in Tally",
//      Tally's "Ledger 'X' does not exist", "Needs a ledger FinCom has not read yet"): asked at once, once per ledger and
//      client in this page, when the list is older than 3 minutes (the bridge's own wait between two reads); the line
//      shows as before;
//   3. the words where the list's date is shown (parts/AutoMastersWords.jsx, the Tally page's Masters cell):
//      "Ledgers from Tally: updating…", then "Ledgers from Tally: updated 20:15", or why not and when FinCom asks again.
// The ask is the request the page already sends for this (Ledgers.askTally, the bill's chooser: POST /ledgers/refresh
// {company}); never /keep (a full Update from Tally) and nothing new of the bridge or of Tally. The bridge reads in its own
// gate (postings first, one request at a time, each under 2 s); the page asks one client at a time, never while a posting
// runs here (PostRun.busy, Bridge.posting), while someone types, or while the tab is hidden; the answer within 2 s. Done
// when FinCom's cloud says so (the book's ledger time moved, or its ledger read is done: tally_period_status), then the
// list is read from the cloud (Ledgers.load, cloud only). At most once per client every 30 minutes, kept in this browser
// (a failure: 30 minutes; a list read: 24 hours before the age asks again). tests/run_auto_masters.py
/* global S, CO, Bridge, TCloud, Ledgers, PostRun, bridgeLive, tallyCoName, render */
const DAY = 864e5, GAP = 18e5, POLL = 1e4, WAIT = 36e4, FRESH = 18e4, TICK = 3e3, KEY = "fincom:autoMasters";
const ST = {};            // cid -> {ph: asking | reading | done | failed, at, read, of, why, doneAt, next}
const asked = new Set();  // "cid|ledger" asked for after a refusal, in this page
const pend = new Set();   // clients whose book in FinCom's cloud is being looked up
let busy = false, last = 0;
const T = { POLL, WAIT, TICK };  // (tests shorten the waits)
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LED = /ledger\s*['‘’“”"]([^'‘’“”"]+)['‘’“”"]\s*(?:does\s*not\s*exist|is\s*not\s*in\s*Tally)|has not read yet:\s*[“"]([^”"]+)/i;
function kept() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { return {}; } }
function keep(cid, v) { try { const k = kept(); k[cid] = v; localStorage.setItem(KEY, JSON.stringify(k)); } catch (e) { /* kept while the page is open (ST) */ } }
const hm = (t) => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const nf = (n) => Number(n || 0).toLocaleString("en-IN");
function draw() {
  setTimeout(() => { try { const R = window.FinComReact; if (R && R.redraw) R.redraw({ keep: true }); else if (typeof render === "function") render(); } catch (e) { /* the next drawing shows it */ } }, 0);
}
const typing = () => { const a = typeof document === "object" && document.activeElement; return !!a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.type !== "checkbox"; };
// the gate: postings first, nobody typing, the tab seen, one ask at a time
const posting = () => (typeof PostRun === "object" && !!(PostRun.cur || (PostRun.busy && PostRun.busy()))) || (typeof Bridge === "object" && !!Bridge.posting);
const shut = () => busy || typing() || (typeof document === "object" && document.hidden) || posting();
// the client's company open in the bridge here, and its book in FinCom's cloud known
function here(cid) {
  const co = S.companies && S.companies[cid];
  if (!co || typeof bridgeLive !== "function" || !bridgeLive(co)) return null;
  if (typeof TCloud !== "object" || !TCloud.on()) return null;
  const s = TCloud.st[cid];
  // (not known yet: asked once, the next drawing looks again)
  if (!s || !Array.isArray(s.books)) { if (!pend.has(cid)) { pend.add(cid); Promise.resolve(TCloud.status(cid)).catch(() => {}).finally(() => pend.delete(cid)); } return null; }
  const bk = TCloud.book(cid);
  return bk && bk.book ? { co, bk } : null;
}
const listAt = (cid, bk) => Math.max(typeof Ledgers === "object" && Ledgers.listAt ? Ledgers.listAt(cid) || 0 : 0, Date.parse(bk.ledgersAt || "") || 0);
// the reason a ledger read would be asked now ("" when not)
function due(cid, h, now) {
  const k = kept()[cid], x = ST[cid];
  if (x && (x.ph === "asking" || x.ph === "reading")) return "";
  if (k && now - k.at < (k.ok ? DAY : GAP)) return "";
  // (the cloud says the masters are being read already: nothing asked again)
  const N = globalThis.FCTallyNow; try { if (N && N.mastersNow(N.nowOf(h.bk.book))) return ""; } catch (e) { /* */ }
  const sy = S.tcoSync && S.tcoSync[cid]; if (sy && !sy.end && !sy.err && !sy.late) return "";
  return now - listAt(cid, h.bk) > DAY ? "age" : "";
}
// the ledgers a posting was refused for (bank lines and bills of the client open), not asked for yet in this page
function refused(cid) {
  const out = [], see = (t) => { const m = t && LED.exec(String(t)); const n = m && (m[1] || m[2]); if (n && n !== "(none)" && !asked.has(cid + "|" + n)) out.push(n); };
  const b = S.bank; if (b && b.cid === cid) (b.rows || []).forEach((r) => r && r.postError && see(r.postError));
  const d = S.data && S.data[cid]; if (d && d.entries) Object.values(d.entries).forEach((e) => e && !e.exportedAt && e.postError && see(e.postError));
  return out;
}
async function prog(book) {
  try { const p = await TCloud.rpc("tally_period_status", { p_book: book }); return (p && p.ledger) || null; } catch (e) { return null; }
}
const same = (a, b) => !!a && !!b && a.round === b.round && String(a.at) === String(b.at) && Number(a.read) === Number(b.read) && !!a.done === !!b.done;
function fail(cid, x, why) {
  x.ph = "failed"; x.why = String(why || "FinCom Bridge did not answer").replace(/[.\s]+$/, ""); x.next = Date.now() + GAP;
  keep(cid, { at: Date.now(), ok: 0 }); busy = false; draw();
}
export async function ask(cid, src) {
  const h = here(cid); if (!h || busy) return false;
  busy = true;
  const x = ST[cid] = { ph: "asking", at: Date.now(), src: src || "age", read: 0, of: 0 };
  draw();
  const la0 = String(h.bk.ledgersAt || ""), lp0 = await prog(h.bk.book);
  // (a posting started meanwhile: not asked, nothing kept; asked again once the gate opens)
  if (posting()) { delete ST[cid]; busy = false; draw(); return false; }
  keep(cid, { at: x.at, ok: 0 });
  let a;
  try { a = await Bridge.call("/ledgers/refresh", { company: tallyCoName(h.co) }, 2000); }
  catch (e) { fail(cid, x, Bridge.say ? Bridge.say(e) : (e && e.message) || String(e)); return false; }
  // (asked a moment ago, by this page or the bridge itself: that read's end is waited for as this one's)
  if (!a || (!a.started && !a.debounced)) { fail(cid, x, (a && a.why) || "FinCom Bridge did not start reading the ledgers"); return false; }
  // (the bridge read it a moment ago and FinCom's cloud has that read, done: it is this one's)
  const t0 = lp0 && lp0.done && Number(lp0.read) > 0 ? Date.parse(lp0.at) || 0 : 0;
  if (!a.started && Date.now() - t0 < 3e5) return end(cid, x, t0);
  x.ph = "reading"; draw();
  try { return await watch(cid, h, x, la0, lp0); } catch (e) { fail(cid, x, (e && e.message) || String(e)); return false; }
}
async function watch(cid, h, x, la0, lp0) {
  for (const until = Date.now() + T.WAIT; Date.now() < until;) {
    await sleep(T.POLL);
    try { await TCloud.status(cid, true); } catch (e) { /* the next look */ }
    const bk = TCloud.book(cid) || {}, lp = await prog(bk.book || h.bk.book), mv = !!bk.ledgersAt && String(bk.ledgersAt) !== la0;
    // (the cloud's progress unknown before the ask: a read done after the ask, or the list's own time moving)
    if (mv || (lp && lp.done && (lp0 ? !same(lp, lp0) : (Date.parse(lp.at) || 0) >= x.at - 5000))) {
      return end(cid, x, Date.now());
    }
    if (lp && !same(lp, lp0) && (Number(lp.read) !== x.read || Number(lp.of) !== x.of)) { x.read = Number(lp.read) || 0; x.of = Number(lp.of) || 0; draw(); }
  }
  fail(cid, x, "no new ledger list came from Tally in " + Math.round(T.WAIT / 6e4) + " minutes");
  return false;
}
// the new list read from FinCom's cloud (never Tally), and said
async function end(cid, x, at) {
  try { await Ledgers.load(cid, { fresh: true, cloudOnly: true }); } catch (e) { /* Ledgers.watch reads it */ }
  Object.assign(x, { ph: "done", doneAt: at }); keep(cid, { at: x.at, ok: 1 }); busy = false; draw(); return true;
}
// after each drawing (app/src/store.js render): the client open, or on the Tally page each client open in this bridge
let again = 0;
export function tick() {
  const now = Date.now();
  if (now - last < T.TICK || typeof S !== "object" || !S) return;
  // (the gate shut: looked at again in 5 s, whether or not the page is drawn meanwhile)
  if (shut()) { if (!busy && !again) again = setTimeout(() => { again = 0; tick(); }, 5000); return; }
  last = now;
  try {
    let ids = [];
    if (S.view === "company" && S.coId && !S.loadingCo) ids = [S.coId];
    else if (S.view === "home" && S.homeTab === "tally" && typeof Bridge === "object" && Bridge.up && Bridge.up()) ids = Bridge.openClients().map((c) => c.id);
    for (const cid of ids) {
      const h = here(cid); if (!h) continue;
      const k = kept()[cid], miss = S.view === "company" ? refused(cid) : [];
      if (miss.length && now - listAt(cid, h.bk) > FRESH && !(k && !k.ok && now - k.at < GAP) && !(ST[cid] && /asking|reading/.test(ST[cid].ph))) {
        miss.forEach((n) => asked.add(cid + "|" + n)); ask(cid, "refused"); return;
      }
      if (due(cid, h, now)) { ask(cid, "age"); return; }
    }
  } catch (e) { busy = false; }
}
// the words for a client ({ph, text}), null when nothing was asked in this page
export function words(cid) {
  const x = ST[cid]; if (!x) return null;
  const text = x.ph === "done" ? "Ledgers from Tally: updated " + hm(x.doneAt)
    : x.ph === "failed" ? "Ledgers from Tally: not updated just now (" + x.why + "). FinCom asks again after " + hm(x.next) + "."
    : "Ledgers from Tally: updating…" + (x.of > 0 ? " " + nf(x.read) + " of " + nf(x.of) : x.read > 0 ? " " + nf(x.read) + " so far" : "");
  return { ph: x.ph, text };
}
if (typeof globalThis === "object") globalThis.FCAutoMasters = { tick, words, ask, T, st: ST, reset: () => { Object.keys(ST).forEach((k) => delete ST[k]); asked.clear(); busy = false; last = 0; clearTimeout(again); again = 0; try { localStorage.removeItem(KEY); } catch (e) { /* */ } } };
