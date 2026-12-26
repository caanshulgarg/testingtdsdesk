// next-tally-progress (07-Nov-2026), made simpler in next-tally-simple2 (the owner's approved "Tally simple page v4":
// one connection card, one table, one main button a row, More ▾ for the rest). The parts of each client's row:
//   MastersCell / EntriesCell   the table's two columns: Masters (ledgers & groups) always shown: ✓ Up to date with the
//                 counts and when, Reading now with its bar, Not brought yet; Entries: Up to <day> · N days to bring, Next
//                 after masters / Bringing with its bar, ✓ Up to date with the last entry, Not brought yet.
//   BringMasters, BringBooks, PullButtons   the row's actions (the masters' read, this year's missing days, Pause /
//                 Resume / Stop of Bring books), the same RPCs as before.
//   History       the Update history (tally_ledger_rounds, Bring books, the Update from Tally pressed here, the bridge's wait),
//                 read from FinCom's cloud only while it is open under More.
//   DayBookDrop   "Or drop a Day Book file here" (next-tally-daybook), unchanged.
// The numbers are the cloud's and the bridge's own (FinCom's counts of ledgers and groups, the read's progress, the
// rounds, the books' summary): none is made up; a count not known says "—"; a read with no total known says the count so
// far. Nothing new is asked of Tally.
import { useEffect, useRef, useState } from "react";
import { LED_N, ledBook, ledgersOf, ledgersHeld, cloudLedgerCount, groupCount, GRP, runPress, runWords, runBusy, keepWaitOf, cloudBook, d8Of, daybookHeld, readOf, EMPTY_WORDS, lpEmpty } from "./TallyCompanies.jsx";
import { tallyDevs, openOn, pcLive, coKey, coRows } from "../lib/tallyState.js";
import { pcSay } from "../lib/pcLabels.js";   // next-auto-read: the computer by its label, never its name
import { soonDraw } from "../lib/soonDraw.js";
import { bookSum, pctOf, partWords, etaWords, nf, rpc, summary, fyNow, whyWords, pullWatch, missing } from "./TallyFetch.jsx";
import { noAnswer } from "../lib/readFollow.js";   // next-link-follow: a result line when no Tally can answer
import { press, busyOf, lockOf, Said, useSaid, errWords } from "./TallyBtn.jsx";   // next-buttons: every click says what came of it
import { ackSnap } from "../lib/pickAck.js";   // bridge 2.5.10: what the bridge said of it
import { localOpen, mineState, ownState, untoldWords } from "../lib/ownBridge.js";   // next-fix-mastersread: open in this user's own Tally
import { troubleOf } from "../lib/tallySimple.js";   // next-fix-mastersread: the book's trouble, said one way
import { nowOf, nowOn, nowWatch, mastersNow, entriesNow } from "../lib/tallyNow.js";   // next-tally-progress-always: the cloud's one progress (224)
import { autoMastersText } from "./AutoMastersWords.jsx";   // next-fix-auto-masters: the quiet refresh's words

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const ist = (ms) => new Date(ms + 5.5 * 3600e3);
const hhmm = (at) => { const t = Date.parse(at || ""); if (!t) return ""; const d = ist(t); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
// "today 17:28" / "yesterday 02:10" / "5-Nov 14:02"
export function whenWords(at) {
  const t = Date.parse(at || ""); if (!t) return "";
  const d = ist(t).toISOString().slice(0, 10), now = ist(Date.now()), today = now.toISOString().slice(0, 10), y = new Date(now.getTime() - 86400e3).toISOString().slice(0, 10);
  return (d === today ? "Today " : d === y ? "Yesterday " : Number(d.slice(8, 10)) + "-" + MON[Number(d.slice(5, 7)) - 1] + " ") + hhmm(at);
}
const day8w = (d8) => /^\d{8}$/.test(d8) ? Number(d8.slice(6, 8)) + "-" + MON[Number(d8.slice(4, 6)) - 1] + "-" + d8.slice(0, 4) : "";
// "today 12:09" / "yesterday 02:10" / "5-Nov 14:02", inside a line ("Updated today 12:09")
const whenIn = (at) => whenWords(at).replace(/^Today/, "today").replace(/^Yesterday/, "yesterday");
const today8 = () => ist(Date.now()).toISOString().slice(0, 10).replace(/-/g, "");
const daysBetween = (a8, b8) => Math.max(0, Math.round((Date.parse(b8.slice(0, 4) + "-" + b8.slice(4, 6) + "-" + b8.slice(6, 8)) - Date.parse(a8.slice(0, 4) + "-" + a8.slice(4, 6) + "-" + a8.slice(6, 8))) / 86400e3));
const mayChange = () => !(typeof S === "object" && S.account && S.account.me) || ["owner", "staff"].includes(S.account.me.role);

// ---------- next-masters-progress (the owner, 11-Nov-2026: "reading masters does not have progress bar.. we could not know
// whether it is working or not"): the ledgers' read as FinCom's cloud holds it (tally_ledger_progress, read with
// tally_period_status's ledger, as the press's own bar reads it), for a read nobody pressed on this page: the bridge's own
// count (Import ledgers, the cloud's "ledgers" wake) or tally-ingest's from each ledger_list batch (Update from Tally, the nightly
// run). Read every 5 s while it moves, every 20 s while the company is open in Tally on a computer that is on (a company
// open nowhere is not read by any bridge: not asked). {st: reading | empty | done, read, of, at}, or null
const LP = {}, FRESH_MS = 3 * 60000;
export const ledProgForget = () => { Object.keys(LP).forEach((k) => delete LP[k]); };
const openNow = (company) => { try { return !!company && tallyDevs().some((d) => pcLive(d) && openOn(d).some((o) => coKey(o) === coKey(company))); } catch (e) { return false; } };
// reliability (11-Nov-2026; the audit: one timer and one cloud call per company row, 100 companies open on a shared Tally
// server = about 300 calls a minute and 100 drawings every 5 s). Now ONE timer for the whole table (rowWatch) and ONE
// queue for the rows' reads of FinCom's cloud (cloudAsk): a read is asked once per book however many rows want it, two
// at a time at most, none while the tab is hidden (pollOk). A row is drawn again only when what it shows changed.
// (No function reads the progress of many books in one call yet. The one wanted: tally_fetch_summary giving each book's
// `ledger` {round, read, of, done, at} and its count of ledgers beside `pull`, or tally_ledger_progress_many(p_books
// uuid[]); the summary is already read once for the page, so the per-book calls below would then go.)
const seen = () => typeof pollOk !== "function" || pollOk();
const Q = { run: 0, wait: [], keys: new Set() }, Q_MAX = 2;
function pump() {
  while (Q.run < Q_MAX && Q.wait.length) {
    const j = Q.wait.shift(); Q.run++;
    Promise.resolve().then(j.fn).catch(() => null).finally(() => { Q.run--; Q.keys.delete(j.key); pump(); });
  }
}
// false: the same read (key) is already waiting or on its way
export function cloudAsk(key, fn) {
  if (Q.keys.has(key)) return false;
  Q.keys.add(key); Q.wait.push({ key, fn }); pump();
  return true;
}
export const cloudAskState = () => ({ run: Q.run, wait: Q.wait.length });
export function cloudProg(cid, company) {
  const bk = ledBook(cid); if (!bk || !bk.book || typeof TCloud !== "object" || !TCloud.rpc) return null;
  const k = LP[cid] && LP[cid].book === bk.book ? LP[cid] : (LP[cid] = { book: bk.book, at: 0, v: null, busy: false });
  // (next-tally-progress-always: FinCom's cloud's one progress of every book, migration 224, when the cloud has it: no
  // call of its own)
  const nw = nowOf(bk.book);
  // (review 2: the cloud's own word decides "reading": a round finished without a progress row is not read again here)
  if (nw && nw.masters) { k.v = nw.masters; const r = liveOf(k.v, bk); return r && r.st === "reading" && nw.masters.live === false ? null : r; }
  const v = k.v, t = v ? Date.parse(v.at) || 0 : 0, going = !!v && !v.done && Date.now() - t < FRESH_MS;
  // (a company open nowhere is not being read: nothing asked; what was read stays)
  // (next-fix-mastersread, the owner: "it is in the dark": every 3 s while a read runs; every 20 s otherwise, as before)
  if (!k.busy && seen() && (going || openNow(company)) && Date.now() - k.at > (going ? 3000 : 20000)) {
    const was = JSON.stringify(k.v), key = "prog:" + bk.book, say = (e) => { if (typeof TStale === "object") { if (e) TStale.fail(key, e, () => { k.at = 0; cloudProg(cid, company); }); else TStale.ok(key); } };
    // (a read that failed is said, TStale: what was read before stays, with its time; the next look asks again)
    k.busy = cloudAsk("prog:" + bk.book, () => TCloud.rpc("tally_period_status", { p_book: bk.book }).then((p) => { k.v = (p && p.ledger) || null; say(); }, (e) => { if (!missing(e)) say(e); })
      .finally(() => { k.at = Date.now(); k.busy = false; if (JSON.stringify(k.v) !== was) soonDraw(); }));
  }
  return liveOf(k.v, bk);
}
// the table's one timer: every 2 s, for the rows whose masters are being read or whose company is open in Tally (the
// only ones that register), the row's state is worked out again (which asks FinCom's cloud only as often as cloudProg
// says, through the queue), FinCom's own count of the ledgers arrived each 10 s while they are read, and the row drawn
// only when its words or numbers changed. It stops with the last row that leaves
const ROWS = new Set(); let rowT = 0, rowN = 0;
export const rowTimers = () => ({ rows: ROWS.size, on: !!rowT });
function rowBeat() {
  rowN++;
  if (!seen()) return;
  ROWS.forEach((w) => {
    try {
      const r = w.row();
      if (w.sigOf) { const s = w.sigOf(r); if (s !== w.sig) { w.sig = s; w.tick(); } return; }     // next-auto-read: a row's own words
      const m = mastersOf(r.cid, r.company);
      if ((m.st === "reading" || (m.st === "waiting" && !m.idle)) && rowN % 5 === 0) cloudAsk("led:" + r.cid, () => cloudLedgerCount(r.cid, false, 9000));
      const sig = JSON.stringify([m.st, m.read, m.of, m.n, m.g, m.words, m.sub, m.readLine]);
      if (sig !== w.sig) { w.sig = sig; w.tick(); }
    } catch (e) { /* the next beat */ }
  });
}
export function rowWatch(w) {
  ROWS.add(w);
  if (!rowT) rowT = setInterval(rowBeat, 2000);
  return () => { ROWS.delete(w); if (!ROWS.size && rowT) { clearInterval(rowT); rowT = 0; } };
}
export function liveOf(v, bk) {
  if (!v || typeof v !== "object") return null;
  const t = Date.parse(v.at) || 0, age = Date.now() - t, of = Number(v.of) || 0, read = Math.min(Number(v.read) || 0, of || Infinity);
  // (next-fix-mastersread, review N5: a read's start with nothing read since: reading for a minute at most)
  if (!v.done) return age < (Number(v.read) > 0 ? FRESH_MS : 60000) ? { st: "reading", read, of, at: v.at } : null;
  // (an empty read is said until a later list came: the book's ledger time after it)
  if (lpEmpty(v)) return age < 86400e3 && !(Date.parse((bk && bk.ledgersAt) || "") > t) ? { st: "empty", read: 0, of: 0, at: v.at } : null;
  return age < 12 * 3600e3 ? { st: "done", read: Number(v.read) || 0, of, at: v.at } : null;
}
// "1,200 of 4,191 ledgers" (the total only where the read itself counted it) / "1,200 ledgers so far"
const readingWords = (read, of) => (of > 0 ? nf(read) + " of " + nf(of) + " ledgers" : nf(read) + (read === 1 ? " ledger" : " ledgers") + " so far");
// ---------- next-fix-mastersread (the owner: "how would I know whether masters are being read — it is in the dark"). The
// Masters line is always one of four plain states: Reading from Tally now · N ledgers so far | Up to date (checked today
// HH:MM, or not checked today and why) | Waiting: open <company> in your own Tally / Tally is busy, it reads when typing
// stops | Not read: <Tally's own words>. Read from what FinCom already holds (the book's state, the computers' beats)
// the bridge's trouble with the book (tally_books.state.trouble.why): why its last read did not go
export { troubleOf };
// when the company was last read in full: the newest of the computers' beats' companies[].lastRead ("" when none)
export function lastReadOf(company) {
  let best = "";
  try { tallyDevs().forEach((d) => [].concat(((d && d.info) || {}).beat && d.info.beat.companies || []).forEach((c) => {
    if (c && c.lastRead && coKey(c.name) === coKey(company) && Date.parse(c.lastRead) && (!best || Date.parse(c.lastRead) > Date.parse(best))) best = String(c.lastRead); })); } catch (e) { best = ""; }
  return best;
}
const isToday = (at) => { const t = Date.parse(at || ""); return !!t && ist(t).toISOString().slice(0, 10) === ist(Date.now()).toISOString().slice(0, 10); };
// open in this user's own Tally, or (a person with no bridge of their own) in any Tally FinCom hears now
// next-fix-freezes-6: this user's bridge's state read once a drawing (perRender), as the table's rows read it once
// (tallySimple.js opts.own), not again for each company of the page; outside a drawing read each time, as before
const OWN_PR = {};
const ownNow = () => (typeof perRender === "function" ? perRender(OWN_PR, "own", ownState) : ownState());
const openHere = (company) => { let h = ""; try { h = localOpen(company, ownNow()); } catch (e) { h = ""; } return h === "yes" || ((h === "none" || h === "away") && openNow(company)); };
export const BUSY_WORDS = "Tally is busy, it reads when typing stops";
const waitWords = (kw) => (!kw ? "" : /typ|working in Tally|click/i.test(kw) ? BUSY_WORDS : kw.replace(/^waiting:?\s*/i, ""));
// what keeps the masters from being read now ("" : nothing known)
function waitOf(company) {
  if (!company) return "";
  // (the final review of next-fix-linkedguid: open only in a Tally whose owner Windows cannot tell, while it tells another's:
  // the posting's own words, as the bridge's)
  if (!openHere(company)) { let u = null; try { const o = mineState(); u = o && o.untold ? o.untold.get(coKey(company)) : null; } catch (e) { u = null; } return u ? untoldWords(u) : "open " + company + " in your own Tally"; }
  return waitWords(keepWaitOf(company));
}
// ---------- Step 1 · Masters: {st: reading | waiting | done | none | why, n, g, read, of, pct, words, sub, at}
// next-fix-freezes-6 (the Tally page after a live beat: asked 5-6 times for each row in a drawing, by the row, its cells and
// its tags): worked out once a drawing for each client and company (perRender: what it reads is what it is for the whole
// drawing; the cloud's count asked for at the first ask, as before), each caller its own copy; outside a drawing afresh
const MASTERS_PR = {};
export function mastersOf(cid, company) {
  return Object.assign({}, typeof perRender === "function" ? perRender(MASTERS_PR, String(cid) + "\u0001" + String(company), () => mastersNow0(cid, company)) : mastersNow0(cid, company));
}
function mastersNow0(cid, company) {
  const x = readOf(cid, company), n = ledgersOf(cid), g = (GRP[cid] || {}).n, held = ledgersHeld(cid), bk = ledBook(cid) || {};
  const rw = runWords(cid, company), at = bk.ledgersAt || "", ln = LED_N.get(cid), nKnown = n > 0 || !!(ln && ln.book === bk.book);
  const running = !!(x && !x.end && !x.err && !x.late) || runBusy(cid);
  const of = x && x.prog ? Number(x.prog.of) || 0 : 0, read = x && x.prog ? Math.min(Number(x.prog.read) || 0, of || Infinity) : 0;
  const kw = company ? keepWaitOf(company) : "";
  const base = { n: nKnown ? n : null, g: g == null ? null : g, at, held };
  // next-tally-progress-always (the owner: "no progress bar shows at all"): FinCom's cloud says the masters are being read
  // (by any way: pressed here or anywhere, the bridge's own check or nightly run, Import ledgers): reading, with its bar
  const nw = mastersNow(nowOf(bk.book));
  // (next-fix-masters-bar, the review: read 0 of 0 is sent again while the bridge waits for typing to stop: its reason then)
  if (nw && nw.pre && kw) return Object.assign(base, { st: "waiting", words: "Waiting: " + waitWords(kw), read: 0, of: 0, pct: 0 });
  if (nw) return Object.assign(base, { st: "reading", live: true, pre: nw.pre, read: nw.read, of: nw.of, pct: nw.pct == null ? 0 : nw.pct, words: nw.words });
  if (running) {
    // (next-fix-mastersread: the bridge's own count in FinCom's cloud, when the press has none yet: reading, not waiting)
    const lq = read > 0 ? null : cloudProg(cid, company);
    if (lq && lq.st === "reading" && lq.read > 0) return Object.assign(base, { st: "reading", live: true, read: lq.read, of: lq.of, pct: lq.of > 0 ? Math.min(99, Math.round((lq.read * 100) / lq.of)) : 0, words: readingWords(lq.read, lq.of) });
    if (kw && !(read > 0)) return Object.assign(base, { st: "waiting", words: "Waiting: " + waitWords(kw), read, of, pct: 0 });
    if (of > 0) return Object.assign(base, { st: "reading", read, of, pct: Math.min(99, Math.round((read * 100) / of)), words: "Reading · " + nf(read) + " of " + nf(of) });
    if (read > 0) return Object.assign(base, { st: "reading", read, of: 0, pct: 0, words: "Reading… " + nf(read) + " so far" });
    // next-masters-progress: a bridge that sends no progress (it reads on its own, or an older one): FinCom's own count of
    // the ledgers arrived so far (read again each 10 s while the cell shows it), never a blank "Reading…". Only on a first
    // read (no masters in FinCom before it: x.la0 "", known once the read took its snapshot): an Update from Tally's count would be the old ones
    if (nKnown && n > 0 && x && x.la0 === "" && !(rw && rw.phase === "waiting")) return Object.assign(base, { st: "reading", read: n, of: 0, pct: 0, words: "Reading… " + nf(n) + " so far" });
    // (the read asked, nothing from Tally yet and a reason known: "Not started yet: …", amber)
    if (rw && rw.phase === "waiting") return Object.assign(base, { st: "waiting", read: 0, of: 0, pct: 0, words: rw.text });
    return Object.assign(base, { st: "reading", read: 0, of: 0, pct: 0, words: rw && rw.text ? rw.text : "Reading…" });
  }
  // (review S1: a failed read is said only while FinCom holds no masters; over held masters the line stays Up to date)
  if (rw && rw.phase === "why" && !held) return Object.assign(base, { st: "why", empty: !!(x && x.empty), words: "Not read: " + rw.text.replace(/^Not updated:\s*/, "") });
  if (x && (x.err || x.late) && !held) return Object.assign(base, { st: "why", empty: !!x.empty, words: "Not read: " + (x.err || x.why || "no answer from Tally in 3 minutes") });
  // next-masters-progress: a read nobody pressed here (FinCom's cloud's count), or one that ended with nothing
  // (next-tally-progress-always: also once a read pressed here has ended; before, a tab where Update from Tally had been
  // pressed once never showed the bridge's own reads again)
  const lp = cloudProg(cid, company);
  if (lp && lp.st === "reading") return Object.assign(base, { st: "reading", live: true, read: lp.read, of: lp.of, pct: lp.of > 0 ? Math.min(99, Math.round((lp.read * 100) / lp.of)) : 0, words: readingWords(lp.read, lp.of) });
  // next-fix-mastersread: no masters held and the bridge's last read of them failed: its reason (Tally's own words)
  const tr = held ? "" : troubleOf(bk);
  if (tr) return Object.assign(base, { st: "why", empty: false, words: "Not read: " + tr });
  if (lp && lp.st === "empty" && !held) return Object.assign(base, { st: "why", empty: true, words: "Not read: " + EMPTY_WORDS });
  if (held && lp && lp.st === "done" && lp.read > 0) base.readLine = "Ledgers read: " + nf(lp.read) + (lp.read === 1 ? " ledger, " : " ledgers, ") + hhmm(lp.at);
  // (the cloud's count not read yet, or not read: "—", never a made-up 0)
  if (held) {
    // next-fix-mastersread (item 8): checked today (the last full read: the beats' lastRead, FinCom's ledger time, the
    // read's end), or not checked today and why
    const last = [lastReadOf(company), at, lp && lp.st === "done" ? lp.at : ""].filter((v) => Date.parse(v || "")).sort((a, b) => Date.parse(b) - Date.parse(a))[0] || "";
    const why = isToday(last) ? "" : waitOf(company) || troubleOf(bk) || "FinCom checks at the next quiet moment in Tally";
    return Object.assign(base, { st: "done", words: "✓ " + countWords(nKnown ? n : null, g),
      sub: (at ? "updated " + hhmm(at) + " · " : "") + "changes every 10 min", done: rw && rw.phase === "done" ? rw.text : "", checkedAt: last,
      checked: why ? "Not checked today: " + why : "Checked today " + hhmm(last) });
  }
  // next-fix-mastersread (item 9): never read, nothing failed: what it waits for (was "Not brought yet" with nothing to do)
  const wo = waitOf(company);
  return Object.assign(base, { st: "waiting", idle: true, wait: wo, words: "Waiting: " + (wo || "FinCom reads them at the next quiet moment in Tally") });
}
// ---------- Step 2 · Entries: {st: going | after | paused | stopped | done | uptodate | behind | none, words, sub, pct, p}
export function entriesOf(cid, ms, last) {
  const b = bookSum(cid), p = b && b.pull, bk = cloudBook(cid) || {}, to = d8Of(bk.to), t8 = today8();
  if (p && !p.done && (p.state === "going" || p.state === "paused" || p.state === "stopped")) {
    const y = Number(p.y || 0), x = Math.min(Number(p.x || 0), y), xy = y ? nf(x) + " of " + nf(y) : "";
    // (next-fix-mastersread: masters not in FinCom, read or not, failed or waiting: the entries wait for them)
    const st = p.state === "going" ? (ms && (ms.st === "reading" || ms.st === "waiting" || !ms.held) ? "after" : "going") : p.state;
    const word = st === "after" ? "After masters" : st === "going" ? "Bringing" : st === "paused" ? "Paused" : "Stopped";
    return { st, p, b, pct: pctOf(p), mastersFirst: st === "after" && !!ms && ms.st !== "reading", words: word + (xy ? " · " + xy : p.counting ? " · counting the year in Tally" : ""),
      sub: [partWords(p), p.state === "going" && Number(p.etaMin) > 0 ? etaWords(p.etaMin) + " left" : "", p.state === "going" && Number(p.rate) > 0 ? nf(p.rate) + " entries a minute" : ""].filter(Boolean).join(" · ") };
  }
  // next-tally-progress-always: FinCom's cloud's one progress (migration 224): the days being brought by any way (FinCom's
  // own day import, Bring missing days, the checks; Bring books above), and the day up to which its copy is complete;
  // "Last updated" is when FinCom last brought a day of the book (never an entry's own time). A cloud without 224: the
  // lines below, as before
  const x = nowOf((b && b.book) || bk.book || (ledBook(cid) || {}).book);
  if (x) {
    const en = entriesNow(x), up = String(x.upTo || "").replace(/-/g, ""), sub = x.upAt ? "Last updated " + whenIn(x.upAt) : "";
    if (en) return { st: "going", run: "days", p: null, b, pct: en.pct == null ? 0 : en.pct, indet: en.pct == null, words: "Bringing · " + en.words, sub: en.words };
    if (/^\d{8}$/.test(up)) {
      const behind = daysBetween(up, t8);
      return { st: behind <= 1 ? "uptodate" : "behind", now: true, date: day8w(up), days: behind, p: p && p.done ? p : null, b, pct: behind <= 1 ? 100 : 0, words: "Updated up to " + day8w(up), sub };
    }
    // (entries in FinCom, but not one unbroken run from the year's start yet: never "Not brought yet")
    if (x.upAt && !(p && p.done)) return { st: "behind", now: true, days: 0, p: null, b, pct: 0, words: "Not complete yet", sub };
  }
  if (p && p.done) return { st: "done", p, b, pct: 100, words: "✓ " + partWords(p) + " in FinCom", sub: last ? "last " + hhmm(last) : "" };
  if (/^\d{8}$/.test(to) && daybookHeld(cid)) {
    const behind = daysBetween(to, t8);
    if (behind <= 1) return { st: "uptodate", p: null, b, pct: 100, words: "✓ Up to date" + (last ? " · last " + hhmm(last) : "") };
    return { st: "behind", p: null, b, pct: 0, words: "Up to " + day8w(to), sub: behind + (behind === 1 ? " day" : " days") + " to bring" };
  }
  return { st: "none", p: null, b, pct: 0, words: ms && ms.st !== "done" ? "After masters" : "Not brought in yet" };
}
// reliability: while a read of FinCom's cloud fails (TStale, src/js/49) a tick is not said afresh: the same words without
// it, as last known ("Up to date" · as of 14:02 IST); the page's one line above the table says why
// (keys: the reads this cell is made of: the computers', and its book's progress or the summary)
function known(head, cls, keys) {
  const st = typeof TStale === "object" ? TStale.now(keys) : null;
  return st && cls === " ok" ? [head.replace(/^✓ /, ""), " muted", st.as] : [head, cls, ""];
}
// (pct null: no total known: a moving bar, aria-valuenow left out, as for a progress of unknown length)
function Bar({ pct, kind, label }) {
  if (pct == null) return <div className="tpg-bar indet" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} data-tpg-pct=""><i className={kind} /></div>;
  return <div className="tpg-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct || 0} data-tpg-pct={pct || 0}>
    <i className={kind} style={{ width: Math.max(2, pct || 0) + "%" }} /></div>;
}
// ---------- the table's two columns
// "N ledgers · M groups" ("—" for a count not known yet, never a made-up 0)
// (TALLY-15: a count not known is said in words, never "— ledgers")
const countWords = (n, g) => [n == null ? "Ledgers not counted yet" : nf(n) + (n === 1 ? " ledger" : " ledgers"), g == null ? "" : nf(g) + (g === 1 ? " group" : " groups")].filter(Boolean).join(" · ");
export function MastersCell({ row }) {
  const [, tick] = useState(0);
  // the counts of ledgers and groups in FinCom's cloud (each kept a minute; the ledgers' the table's own count)
  useEffect(() => { let on = true; if (ledgersHeld(row.cid)) Promise.all([cloudLedgerCount(row.cid).catch(() => null), groupCount(row.cid).catch(() => null)]).then(() => { if (on) tick((k) => k + 1); });
    return () => { on = false; }; }, [row.cid, (ledBook(row.cid) || {}).ledgersAt]);
  const m = mastersOf(row.cid, row.company), live = m.st === "reading" || (m.st === "waiting" && !m.idle);
  // (reliability: no timer of its own: the table's one timer, rowWatch, while the masters are read or the company is
  // open in Tally; it draws this row only when what it shows changed)
  const need = live || openNow(row.company), ref = useRef(row); ref.current = row;
  useEffect(() => (need ? rowWatch({ row: () => ref.current, tick: () => tick((k) => k + 1) }) : undefined), [need, row.cid]);
  // (a row no longer shown, or showing another book: its progress's mark goes with it)
  const mBook = (ledBook(row.cid) || {}).book || "";
  useEffect(() => () => { if (mBook && typeof TStale === "object") TStale.forget("prog:" + mBook); }, [mBook]);
  let head, sub = "", sub2 = "", cls = "";
  // ux-wins (the review: "✓ Up to date" over "0 ledgers · 0 groups"): a read that brought no ledger is not "up to date"
  // next-fix-mastersread (item 9): one of four plain states. Up to date: checked today HH:MM, or not checked today and why
  if (m.st === "done" && m.n !== 0) { head = "✓ Up to date"; cls = " ok"; sub = countWords(m.n, m.g); sub2 = m.checked || m.readLine || (m.at ? "Updated " + whenIn(m.at) : ""); }
  // (the groups only once FinCom holds this client's masters: a first read has no count yet, never "0 groups")
  // (next-fix-masters-bar: nothing counted yet: the words as they are, the cloud's "Reading from
  // Tally… ledgers next" or the press's "Reading…"; was "0 ledgers so far" for words that began with "Reading")
  else if (m.st === "reading") { head = "Reading from Tally now"; cls = " read"; sub = (m.of > 0 || m.read > 0 ? readingWords(m.read, m.of) : m.words) + (m.held && m.g != null && !m.pre ? " · " + nf(m.g) + (m.g === 1 ? " group" : " groups") : ""); }
  // (TALLY-16: never a bare "Waiting:")
  else if (m.st === "waiting") { head = "Waiting for Tally"; cls = " warn"; sub = m.words.replace(/^Waiting:\s*/, ""); }
  // (Not read: Tally's own words under it, two lines at most; the whole of it on hover)
  else if (m.st === "why") { head = "Not read:"; cls = " bad"; sub = m.words.replace(/^Not (done|read):\s*/, ""); }
  // (0 only when FinCom's book for it is known and says no ledger ever came; else "—")
  else { const bk = ledBook(row.cid); head = "Not brought yet"; cls = " bad"; sub = m.n != null || (bk && !bk.ledgersAt) ? (m.n != null ? nf(m.n) : "0") + " ledgers in FinCom" : "Ledgers not counted yet"; sub2 = "TDS and GST need these"; }
  let as; [head, cls, as] = known(head, cls, ["light", "prog:" + mBook]); if (as) sub2 = as;
  // next-fix-auto-masters: the list asked of the bridge by itself (lib/autoMasters.js), said where its date is
  const aw = autoMastersText(row.cid); if (aw) sub2 = aw.text;
  return <div className="tpg-cell" data-tpg-masters={m.st} data-tpg-stale={as ? "" : undefined}>
    <span className={"tpg-words" + cls} data-tpg-mw="">{head}</span>
    {live && <Bar pct={m.st === "reading" && !(m.of > 0) ? null : m.pct} kind="read" label={"Ledgers of " + row.client} />}
    {sub && <span className={"tpg-sub" + (m.st === "why" ? " two" : "")} data-tpg-ms="" title={m.st === "why" ? sub : undefined}>{sub}</span>}
    {sub2 && <span className="tpg-sub2">{sub2}</span>}
  </div>;
}
// bridge 2.5.16 (migration 197): the days FinCom is bringing in from Tally by itself in the day (missed days: a period's
// days and checked days whose entries FinCom does not hold whole), from FinCom's cloud each minute while the company is
// open in Tally: "Bringing in 12 missed days from Tally, 3 left"; "" when none are left, or the cloud does not count them
const CU = {};
export const catchupWords = (v) => {
  const n = Math.max(Number(v && v.n) || 0, Number(v && v.left) || 0), l = Number(v && v.left) || 0;
  return l > 0 ? "Bringing in " + nf(n) + " missed day" + (n === 1 ? "" : "s") + " from Tally, " + nf(l) + " left" : "";
};
export function catchupOf(cid, company) {
  const bk = ledBook(cid); if (!bk || !bk.book || typeof TCloud !== "object" || !TCloud.rpc) return "";
  const k = CU[cid] && CU[cid].book === bk.book ? CU[cid] : (CU[cid] = { book: bk.book, at: 0, v: null, busy: false, off: false });
  if (!k.busy && !k.off && seen() && openNow(company) && Date.now() - k.at > 60000) {
    const was = JSON.stringify(k.v);
    k.busy = cloudAsk("cu:" + bk.book, () => TCloud.rpc("tally_catchup_status", { p_book: bk.book }).then((v) => { k.v = v || null; }, (e) => { if (missing(e)) k.off = true; })
      .finally(() => { k.at = Date.now(); k.busy = false; if (JSON.stringify(k.v) !== was) soonDraw(); }));
  }
  return catchupWords(k.v);
}
// next-auto-read (the owner, 19-Dec-2026: "I want 100% reading"; migration 250): while the company is not open in Tally and
// FinCom lacks entries Tally counts, one plain line says what to open and where; it clears once they are read. From the
// cloud each 5 minutes (tally_unread_status); "" when none, or the cloud has no 250
const UR = {};
export const unreadWords = (v, company, pc) => {
  const n = Number(v && v.n) || 0; if (n <= 0) return "";
  const a = day8w(String((v && v.from) || "")), b = day8w(String((v && v.to) || ""));
  return nf(n) + (n === 1 ? " entry" : " entries") + (a ? " from " + (a === b ? a : a + "–" + b) : "") + " " + (n === 1 ? "is" : "are") + " not read yet. Open " + company + " in Tally" + (pc ? " on " + pc : "") + " and leave it open; FinCom reads them by itself.";
};
export function unreadOf(cid, company) {
  const bk = ledBook(cid); if (!bk || !bk.book || !company || typeof TCloud !== "object" || !TCloud.rpc || openNow(company)) return "";
  const k = UR[cid] && UR[cid].book === bk.book ? UR[cid] : (UR[cid] = { book: bk.book, at: 0, v: null, busy: false, off: false });
  if (!k.busy && !k.off && seen() && Date.now() - k.at > 300000) {
    const was = JSON.stringify(k.v);
    k.busy = cloudAsk("ur:" + bk.book, () => TCloud.rpc("tally_unread_status", { p_book: bk.book }).then((v) => { k.v = v || null; }, (e) => { if (missing(e)) k.off = true; })
      .finally(() => { k.at = Date.now(); k.busy = false; if (JSON.stringify(k.v) !== was) soonDraw(); }));
  }
  // the computer that last had the company (its label: "Computer K7R", "this computer")
  const dev = coRows(company).filter((r) => r && r.device_id).sort((x, y) => String(y.last_seen || "").localeCompare(String(x.last_seen || "")))[0];
  return unreadWords(k.v, company, dev ? pcSay(dev.device_id) : "");
}
// (the owner, 24-Dec-2026) Bring books going while no Tally of the firm has the company open: nothing moves, so the row
// says "Paused — open <company> …" and offers no Pause. Only once the computers are known (none loaded yet: not said)
export const notOpenIdle = (e, company) => { let n = 0; try { n = tallyDevs().length; } catch (x) { n = 0; } return !!e && e.st === "going" && n > 0 && !openNow(company); };
export function EntriesCell({ row }) {
  // (next-tally-progress-always: with FinCom's cloud's one progress, its bar says the days; the old line is not said too)
  const ms = mastersOf(row.cid, row.company), e = entriesOf(row.cid, ms, row.last), p = e.p, cu = nowOn() || e.run ? "" : catchupOf(row.cid, row.company); const ur = unreadOf(row.cid, row.company);
  // next-auto-read: while the line shows, the table's one timer looks again (asked each 5 minutes), so it clears by itself
  const ref = useRef(row), [, tick] = useState(0); ref.current = row;
  useEffect(() => (ur ? rowWatch({ row: () => ref.current, sigOf: (r) => unreadOf(r.cid, r.company), tick: () => tick((k) => k + 1) }) : undefined), [!!ur, row.cid]);
  const xy = p && Number(p.y) ? nf(Math.min(Number(p.x || 0), Number(p.y))) + " of " + nf(p.y) : p && p.counting ? "counting the year in Tally" : "";
  let head, sub = "", cls = "", idle = false;
  // (with 224, the owner's plain words: "Updated up to <date>", when FinCom last brought a day under it; no warning colour)
  if (e.st === "behind") { head = e.words; cls = e.now ? "" : " warn"; sub = e.sub; }
  else if (e.run === "days") { head = "Reading from Tally now"; cls = " read"; sub = e.sub; }
  // (the owner, 24-Dec-2026: "Bringing now" beside "Not open" read as stuck; no Tally of the firm has it open, so nothing moves)
  // (TALLY-09: everything read already: said so, and what opening the company brings)
  else if (notOpenIdle(e, row.company)) { const all = !!p && Number(p.y) > 0 && Number(p.x || 0) >= Number(p.y);
    head = all ? "Paused: all " + nf(p.y) + " read; open " + row.company + " in Tally to read new entries" : "Paused — open " + row.company + " in Tally to continue" + (p && Number(p.y) ? " (" + xy + " read)" : ""); cls = " warn"; idle = true; }
  else if (e.st === "after" || e.st === "going") { head = e.st === "after" ? "Next, after masters" : "Bringing now"; cls = e.st === "going" ? " read" : " muted";
    sub = e.mastersFirst ? "Starts once the masters are in" : [xy, p.state === "going" && Number(p.etaMin) > 0 ? etaWords(p.etaMin) : ""].filter(Boolean).join(" · "); }
  else if (e.st === "paused" || e.st === "stopped") { head = e.st === "paused" ? "Paused" : "Stopped"; cls = " warn"; sub = [partWords(p), xy].filter(Boolean).join(" · "); }
  else if (e.st === "uptodate" && e.now) { head = "✓ " + e.words; cls = " ok"; sub = e.sub; }
  else if (e.st === "uptodate") { head = "✓ Up to date"; cls = " ok"; sub = row.last ? "Last entry " + whenIn(row.last) : ""; }
  else if (e.st === "done") { head = e.words; cls = " ok"; sub = row.last ? "Last entry " + whenIn(row.last) : ""; }
  else { head = "Not brought yet"; cls = " muted"; sub = ms.st !== "done" ? "Comes after masters" : ""; }
  // (Bring books asked, not moving: why, in the words of Books › From Tally: the computer, reading of older entries off,
  // Tally busy, stopped. Not while it waits for the masters, which the head says)
  if (ur && (e.st === "uptodate" || e.st === "done")) { head = "Not all read"; cls = " warn"; }     // next-auto-read: never "Up to date" above the line
  // (TALLY-08: a stopped Bring books is begun again by the row's Bring books, never a Resume this page does not show)
  const wait = p && !p.done && e.st !== "after" && !idle ? whyWords(p, e.b).replace(/; press Resume\.$/, "; press Bring books to begin again.") : "";
  let as; [head, cls, as] = known(head, cls, ["light", "sum"]); if (as) sub = [sub, as].filter(Boolean).join(" · ");
  return <div className="tpg-cell" data-tpg-entries={e.st} data-tpg-stale={as ? "" : undefined}>
    {/* (a date never broken over two lines: "12-" / "Oct-2026") */}
    <span className={"tpg-words" + cls} data-tpg-ew="">{e.date && head.includes(e.date) ? <>{head.slice(0, head.indexOf(e.date))}<span className="tpg-date" style={{ whiteSpace: "nowrap" }}>{e.date}</span>{head.slice(head.indexOf(e.date) + e.date.length)}</> : head}</span>
    {e.run === "days" && <Bar pct={e.indet ? null : e.pct} kind="read" label={"Entries of " + row.client} />}
    {p && !p.done && (e.st === "going" || (e.st === "after" && !e.mastersFirst) || e.st === "paused") && <Bar pct={e.pct} kind={e.st === "going" && !idle ? "read" : "wait"} label={"Entries of " + row.client} />}
    {sub && <span className="tpg-sub" data-tpg-es="">{sub}</span>}
    {cu && <span className="tpg-sub" data-tpg-catchup="" role="status">{cu}</span>}
    {ur && <span className="tpg-sub2 warn" data-tpg-unread="" role="status">{ur}</span>}
    {wait && <span className="tpg-sub2 warn" data-tpg-ewait="" role="status">{wait}</span>}
  </div>;
}
// "Apr 2025 – today" / "Apr 2026 – 12-Oct-2026" / "" (the client's books in FinCom: their first and last day)
export function rangeWords(cid) {
  const bk = cloudBook(cid) || {}, from = d8Of(bk.from), to = d8Of(bk.to);
  if (!/^\d{8}$/.test(from) || !/^\d{8}$/.test(to)) return "";
  return MON[Number(from.slice(4, 6)) - 1] + " " + from.slice(0, 4) + " – " + (daysBetween(to, today8()) <= 1 ? "today" : day8w(to));
}
// Bring masters (= Bring ledgers & groups, masters missing): the masters' read, as Update from Tally (FinCom's Update from Tally: never
// a second read)
export function BringMasters({ row, primary = true, link = false }) {
  const [busy, setBusy] = useState(false), x = readOf(row.cid, row.company), running = busy || runBusy(row.cid) || !!(x && !x.end && !x.err && !x.late);
  if (!mayChange()) return null;
  // (link: under More, the masters alone read again; never the row's main button)
  const go = () => { if (running) return; setBusy(true); runPress(row.cid, row.company).catch(() => {}).finally(() => setBusy(false)); };
  const why = undefined;
  if (link) return <button type="button" className="linkbtn" data-tpt-masters-more={row.cid} disabled={running} title={why}
    onClick={go}>{running ? "Reading ledgers…" : "Read ledgers"}</button>;
  return <button type="button" className={"btn tpt-btn" + (primary ? " primary" : "")} data-tpt-main="masters" data-tpg-bring={row.cid} disabled={running} title={why}
    onClick={go}>{running ? "Reading…" : "Read ledgers"}</button>;
}
// Pause / Resume / Stop of Bring books, the same RPCs as Books › From Tally's (tally_period_pause / cancel). only: the
// buttons to draw ("pause", "resume", "stop"); main: the row's one main button (its look and data-tpt-main)
export function PullButtons({ e, only = ["pause", "resume", "stop"], main = false, link = false, company = "" }) {
  useSaid();
  const p = e.p, book = e.b && e.b.book, k = "pull:" + (book || ""), busy = busyOf(k) ? (PULL_ON[k] || "x") : "";
  if (!p || !book || !mayChange() || p.done) return null;
  const DONE = { pause: "Paused. The Tally computer stops after the day it is on.", resume: "Resumed. The Tally computer goes on within a minute.", stop: "Stopped. Press Bring books to begin again." };
  const act = (fn, args, what) => { PULL_ON[k] = what; PULL_FROM[k] = main ? "main" : "link";
    press(k, () => rpc(fn, args).then((r) => { summary(true); return r && r.ok === false ? { text: "Not done: " + String(r.error || "FinCom did not take it").replace(/[.\s]+$/, "") + ".", bad: true } : DONE[what]; })); };
  const cls = link ? "linkbtn" : "btn tpt-btn", has = (k) => only.includes(k);
  return <>
    {has("pause") && p.state === "going" && !(company && notOpenIdle(e, company)) && <button type="button" className={cls} data-tpg-pause="" data-tpt-main={main ? "pause" : undefined} disabled={!!busy} onClick={() => act("tally_period_pause", { p_book: book, p_pause: true }, "pause")}>{busy === "pause" ? "Pausing…" : "Pause"}</button>}
    {has("resume") && p.state === "paused" && <button type="button" className={cls + (main ? " primary" : "")} data-tpg-resume="" data-tpt-main={main ? "resume" : undefined} disabled={!!busy} onClick={() => act("tally_period_pause", { p_book: book, p_pause: false }, "resume")}>{busy === "resume" ? "Resuming…" : "Resume"}</button>}
    {has("stop") && (p.state === "going" || p.state === "paused") && <button type="button" className={cls} data-tpg-stop="" disabled={!!busy} onClick={() => act("tally_period_cancel", { p_book: book }, "stop")}>{busy === "stop" ? "Stopping…" : "Stop"}</button>}
    {(main ? PULL_FROM[k] !== "link" : PULL_FROM[k] === "link") && <Said k={k} hook="pull" className="tsm-note tpg-said" />}
  </>;
}
const PULL_ON = {}, PULL_FROM = {};
export const HELD_WHY = "FinCom is asking for this client’s books from Tally now; one moment.";
// Bring books: this year's days FinCom lacks (as Books › From Tally's Start), the row's main button or a link under More
export function BringBooks({ row, e, main = true }) {
  useSaid();
  const book = e.b && e.b.book, k = "books:" + row.cid, busy = busyOf(k), held = !busy && lockOf("choose:" + book);
  if (!mayChange()) return null;
  // next-buttons (the owner: "Bring books waits with no reason"): asked, with what happens and when; a Tally computer that
  // does not start on it in 2 minutes: "Not started: <why>" (Said's watch: the pull's own count moving, or its state).
  // The words are the row's (Tally page: Row), so they stay when the row's button turns into Pause
  const start = () => press(k, async () => {
    const args = { p_book: book, p_fy_start: fyNow() + "-04-01", p_part: "year" }, seen = pullWatch((bookSum(row.cid) || {}).pull || null), acks = ackSnap(book, ["period"]);
    const r = await rpc("tally_period_choose_lean", args).catch((er) => { if (/PGRST202|Could not find the function|schema cache|does not exist|\b404\b/i.test(String((er && er.message) || er))) return rpc("tally_period_choose", args); throw er; });
    summary(true);
    if (r && r.ok === false) return { text: "Not started: " + String(r.error || "FinCom did not take it").replace(/[.\s]+$/, "") + ".", bad: true };
    // next-link-follow: no Tally can answer now (the linked computer offline, the company open nowhere): said at once
    const na = noAnswer(row.company); if (na) return { text: "Queued. " + na, bad: true };
    const started = () => seen((bookSum(row.cid) || {}).pull);
    return { text: "Asked: FinCom brings this year’s missing days from Tally. The Tally computer starts within a minute, while nobody is working in Tally.",
      watch: { started, cid: row.cid, company: row.company, acks } };
  }, undefined, "choose:" + book);
  const off = !book ? "FinCom’s cloud has no books of this client from Tally yet: press Update from Tally first." : "";
  return <>
    <button type="button" className={main ? "btn tpt-btn primary" : "linkbtn"} data-tpt-main={main ? "books" : undefined} data-tpg-bring-books={row.cid} disabled={busy || held || !book} title={off || (held ? HELD_WHY : undefined)} onClick={start}>{busy ? "Starting…" : "Bring books"}</button>
    {off && <div className="tsm-note" data-tpg-books-why="">{off}</div>}
  </>;
}
// the update history: the rounds of the ledgers' reads (tally_ledger_rounds), Bring books, the Update from Tally pressed here
function useRounds(cid) {
  const [st, setSt] = useState({ rows: null, err: "" }), bk = ledBook(cid) || {};
  useEffect(() => { let on = true, t = 0;
    const read = () => { if (!bk.book || typeof Cloud !== "object") { setSt({ rows: [], err: "" }); return; }
      Cloud.api("tally_ledger_rounds?select=round_id,started_at,last_seen_at,rows_received,rows_read,complete,batches&order=started_at.desc&limit=20&book_id=eq." + encodeURIComponent(bk.book))
        .then((r) => { if (!on) return; const rows = Array.isArray(r) ? r : []; setSt({ rows, err: "" });
          // (a round still going: read again in 15 s while these details are open)
          if (rows.some((x) => x && !x.complete && Date.now() - Date.parse(x.last_seen_at || "") < 180000)) t = setTimeout(read, 15000); },
          () => { if (on) setSt({ rows: [], err: "FinCom’s cloud did not answer; the history shows again in a minute." }); }); };
    read(); return () => { on = false; clearTimeout(t); }; }, [cid, bk.book]);
  return st;
}
export function historyRows(rounds, m, e, kw) {
  const out = [], rs = [].concat(rounds || []).filter(Boolean);
  const whole = rs.filter((r) => r.complete && r.rows_read != null && !(Number(r.rows_received) < Number(r.rows_read)));
  const total = whole.length ? Number(whole[0].rows_read) || 0 : 0;
  if (kw && (m.st === "waiting")) out.push({ at: new Date().toISOString(), what: "Masters", how: "FinCom Bridge", res: kw, k: "wait" });
  for (const r of rs) {
    const rec = Number(r.rows_received) || 0, rd = r.rows_read == null ? null : Number(r.rows_read);
    const live = !r.complete && Date.now() - Date.parse(r.last_seen_at || "") < 180000;
    const how = rd != null && !(rec < rd) ? "Whole list" : rd != null ? "Changes check" : "Read";
    const res = r.complete ? (how === "Whole list" ? "Whole list read · " + nf(rd) + (rd === 1 ? " ledger" : " ledgers") : rec ? nf(rec) + " new or changed" : "No changes in Tally")
      : live ? "Reading · " + nf(rec) + (total ? " of " + nf(total) : " so far") : "Not finished (" + nf(rec) + " received)";
    out.push({ at: r.started_at, what: "Masters", how, res, k: r.complete ? "ok" : live ? "live" : "wait" });
  }
  if (m.done) out.unshift({ at: new Date().toISOString(), what: "Masters", how: "Update from Tally (here)", res: m.done, k: "ok" });
  const p = e && e.p;
  if (p && p.chosenAt) out.push({ at: p.chosenAt, what: "Entries " + partWords(p), how: "Bring books", k: p.done ? "ok" : p.state === "stopped" ? "wait" : "live",
    res: p.done ? "All in FinCom" : (p.state === "going" ? "Bringing" : p.state === "paused" ? "Paused" : "Stopped") + (Number(p.y) ? " at " + nf(Math.min(Number(p.x || 0), Number(p.y))) + " of " + nf(p.y) : "") });
  return out.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
}
// "Or drop a Day Book file here" (next-tally-daybook): the file read into THIS client's books by ../lib/dayBookDrop.js
// (loaded on the first drop), which takes the client, its record and its books explicitly and never swaps the open
// client (review of 0b3c34839). One drop at a time on the page (DROP.on: every other box says so); a viewer only reads
// why; its progress and result lines stay under the box (DROP.lines) while the page is left and come back
const DROP = { on: "", lines: {}, step: {}, subs: new Set() };
const dropTell = () => DROP.subs.forEach((f) => f());
export function DayBookDrop({ cid }) {
  const [over, setOver] = useState(false), [, tick] = useState(0);
  useEffect(() => { const f = () => tick((k) => k + 1); DROP.subs.add(f); return () => { DROP.subs.delete(f); }; }, []);
  const may = mayChange(), busy = DROP.on, lines = DROP.lines[cid] || [], step = busy === cid ? DROP.step[cid] : "";
  const go = async (files) => {
    files = Array.from(files || []);
    if (!files.length || DROP.on || !mayChange()) return;
    DROP.on = cid; DROP.lines[cid] = []; DROP.step[cid] = "Opening the file…"; dropTell();
    const say = (l) => { DROP.lines[cid] = (DROP.lines[cid] || []).concat([l]); dropTell(); }, at = (t) => { DROP.step[cid] = t; dropTell(); };
    try { await (await import("../lib/dayBookDrop.js")).dropDayBook(cid, files, { say, step: at }); }
    catch (e) { say({ ok: false, text: "Not read: " + String((e && e.message) || e).replace(/[.\s]+$/, "") + "." }); }
    finally { DROP.on = ""; DROP.step[cid] = ""; dropTell(); }
  };
  const off = !!busy || !may, stop = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
  return <div className="tpg-drop-wrap">
    <label className={"tpg-drop" + (over && !off ? " over" : "") + (off ? " off" : "")} data-tpg-drop={cid} aria-disabled={off ? "true" : undefined}
      onDragOver={(ev) => { stop(ev); if (!off) setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(ev) => { stop(ev); setOver(false); if (!off) go(ev.dataTransfer && ev.dataTransfer.files); }}>
      {may && <input type="file" className="sr-only" data-tpg-drop-file={cid} accept=".xml,.json,.zip" multiple disabled={off} onChange={(ev) => { const f = Array.from(ev.target.files || []); ev.target.value = ""; go(f); }} />}
      {!may ? "A member of the firm who may make changes uploads a Day Book." : busy === cid ? "Reading the file…" : busy ? "Another file is being read…" : "Or drop a Day Book file here"}</label>
    {(step || lines.length > 0) && <div className="tsm-note" data-tpg-drop-say="" role="status">
      {step && <div data-tpg-drop-step="">{step}</div>}
      {lines.map((l, k) => <div key={k} className={l.ok === false ? "bad" : ""} data-tpg-drop-line={l.ok === false ? "bad" : "ok"}>{l.text}</div>)}</div>}
  </div>;
}
// the Update history, under More (the rounds read from FinCom's cloud only while it is open)
export function History({ row }) {
  const cid = row.cid, m = mastersOf(cid, row.company), e = entriesOf(cid, m, row.last), h = useRounds(cid), kw = row.company ? keepWaitOf(row.company) : "";
  const hist = h.rows ? historyRows(h.rows, m, e, kw) : null;
  return <div className="tpg-hist-in" data-tpg-history="">
    {h.err && <p className="tsm-note bad">{h.err}</p>}
    {!hist ? <p className="tsm-note">Reading…</p> : !hist.length ? <p className="tsm-note">No update yet.</p>
      : <ul className="tpg-hlist">{hist.map((r, k) => <li key={k} className={"tpg-h " + r.k} data-tpg-h={r.k}><span data-tpg-h-what="">{[whenWords(r.at), r.what, r.how].filter(Boolean).join(" · ")}</span><span data-tpg-h-res="">{r.res}</span></li>)}</ul>}
  </div>;
}

// review S7: the Tally page's rows (lib/tallySimple.js, in the main bundle) read the Masters state through this, never
// importing this part
if (typeof globalThis === "object") globalThis.FCMastersOf = mastersOf;
// next-tally-progress-always (review A2): a row drawn again only when its own book's answer from FinCom's cloud changed
export { nowWatch };
