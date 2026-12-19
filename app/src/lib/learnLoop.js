// FinCom learns only from people and from Tally (the ML plan's phase 0, 18-Dec-2026; backtest on staging, SELECT only).
// Loaded with the bank engine (lib/bankCard.js: the Bank screen, Purchase › Credit cards, an upload, every posting of bank
// lines) and by the Rules panel; kept out of legacy.js (its size budget) and out of the React app's first file. It puts
// its rules on the names the bank code calls, as lib/autopostBoot.js and src/js/96-bank-card.js do:
//  1. Suspense is parking, not an answer: a ledger under Suspense A/c, or named Suspense, is never learned (no party rule,
//     no remembered decision, nothing in the firm's cross-client book). The rules learned before this build stay listed
//     (the Rules panel deletes them all at once) and may still be offered, but never make a line ready by themselves.
//  2. Learned only from what a person set or confirmed (userSet), a line found in Tally as entered there (not FinCom's own
//     posting), and Tally's own entries. A line FinCom made ready by itself and posted untouched taught FinCom its own
//     guesses (learnRows(posted, "sent"): 2,500+ lines on staging): no longer learned, and such entries remembered before
//     (marked by lib/autopostBoot.js: guess-posted, auto, rule-written) no longer count.
//  3. Tally's own Payment and Receipt entries, entered by hand (not posted by FinCom), from FinCom's copy of Tally the app
//     already holds (S.books, from tally_vouchers / tally_lines), count as history for suggestions, recent months more
//     (half the weight every 6 months). Tally's word alone suggests; it never makes a line ready by itself.
//  4. Every confirm, correction, undo, set-aside and "not this" on a bank line is one labelled example (ml_examples,
//     migration 246): kept here and sent in one write a little after the press's own save, never per key, never in the
//     way of posting. A cloud without the function waits (asked again 10 minutes later and on the next load), a refusal
//     stops it for that person, any other failure retries with a growing wait, and each of these, and examples dropped
//     past 1,000 waiting, is told once to Sentry. A page closed or hidden sends what waits (keepalive) and keeps a copy.
//  5. The firm's shared book (another client's choices) offers only THIS client's own ledger, by the same name or by a
//     generic kind (bank charges, GST, TDS, PF, salary, ...), never another client's ledger name nor that others use it;
//     never Suspense. The owner can clean the Suspense out of it once.
//  6. Sales: a customer's ledger is learned only from a person's choice or confirmation, or a GSTIN match; never
//     Suspense; a past invoice FinCom guessed and posted with no person never makes the next one sure.
//  7. A line brought back from "set aside" keeps FinCom's ledger but is not a person's choice until confirmed or changed;
//     a line following a person's line of the same party is theirs only while that line is the person's.
/* global S, Cloud, Ledgers */
const W = window;
// (S, Cloud and Ledgers are legacy.js's top-level consts: reached by name, they are not on window)
const gS = () => (typeof S === "object" ? S : null), gCloud = () => (typeof Cloud === "object" ? Cloud : null), gLed = () => (typeof Ledgers === "object" ? Ledgers : null);
const SUSP = /suspense/i;
const BANK_G = /bank accounts|bank od|cash-in-hand/i;
const OLD_GUESS = { "guess-posted": 1, auto: 1, "rule-written": 1 };
const HALF_LIFE = 6, MIN_W = 0.3;

function info(name) {
  try { const k = W.knownLedgers && W.knownLedgers(); return (k && k.get(String(name || "").trim().toLowerCase())) || (W.ledgerInfo && W.ledgerInfo(name)) || null; } catch (e) { return null; }
}
// a suspense ledger: its name says Suspense, or its group or any group above it (Ledgers.chain) is Suspense A/c. Kept per
// client and ledger list, so each line asks once per ledger
let SC = { k: "", m: new Map() };
export function isSuspense(name) {
  if (!name) return false;
  const n = String(name).trim();
  if (SUSP.test(n)) return true;
  const L = gLed(), b = W.B && W.B(), cid = (L && typeof L.cid === "function" && L.cid()) || (b && b.cid) || "";
  const bs = gS() && gS().books, k = cid + "|" + (L ? L.ver : "") + "|" + (b && b.ledgers ? b.ledgers.importedAt || "" : "") + "|" + (bs && bs.cid === cid ? (bs.groups ? 1 : 0) + ":" + (bs.vouchers || []).length : "");
  if (SC.k !== k) SC = { k, m: new Map() };
  let x = SC.m.get(n);
  if (x === undefined) {
    let chain = [];
    try { chain = L && typeof L.chain === "function" ? L.chain(cid, n) || [] : []; } catch (e) { chain = []; }
    const l = info(n);
    x = SUSP.test(chain.join(" | ") + " | " + String((l && l.group) || ""));
    SC.m.set(n, x);
  }
  return x;
}
// what may be learned from a line booked to this ledger: a person's choice, or a line found in Tally as entered there
export function learnOk(r, ledger) {
  if (!r || !ledger || isSuspense(ledger)) return false;
  // brought back from "set aside": FinCom's ledger, not the person's, until they confirm or change the line
  if (r.restored) return false;
  // a line that followed another of the same party: the person's only while that line is the person's
  if (r.userSet && r.follow) { const b = W.B && W.B(), src = b && (b.rows || []).find((x) => x.id === r.follow); return !!(src && src.userSet === true && !src.restored && !src.follow); }
  if (r.userSet) return true;
  // (found in Tally by a reconciling: the entry was made there; every way FinCom marks its own posting says "FinCom")
  return r.state === "intally" && !!r.tallyHow && !/FinCom/i.test(String(r.tallyHow));
}
function wrap(obj, name, make, tag) {
  const f = obj && obj[name], t = "__ml" + (tag || "");
  if (typeof f !== "function" || f[t]) return false;
  const g = make(f); g[t] = true; if (f.__ml) g.__ml = true;
  try { obj[name] = g; } catch (e) { return false; }
  return true;
}

/* ---------- 1-2. what is learned ---------- */
function installLearn() {
  // a decision that may not be learned is marked (x) as it is made, so it never counts (also the one Tally's reconciling
  // writes straight into the history, src/js/22 matchTallyBook)
  // (a line found in Tally as entered there: Tally's own answer, its own source "tally", which counts; lib/autopostBoot.js
  // would have called it a guess)
  wrap(W, "histEntry", (f) => function (r, ledger) {
    const h = f.apply(this, arguments);
    if (h && !learnOk(r, ledger)) h.x = 1;
    else if (h && r && !r.userSet && r.state === "intally") { h.h = "tally"; h.by = ""; }
    return h;
  });
  // learnRows keeps the line's earlier entry where nothing may be learned now; a person's Suspense forgets it (the line is
  // parked, its old answer no longer holds). Undo (its return) still puts back what was there before
  wrap(W, "learnRows", (f) => function (rows) {
    const prev = f.apply(this, arguments), b = W.B && W.B();
    if (!b || !b.hist || !prev) return prev;
    let n = 0;
    (rows || []).forEach((r) => {
      const e = r && r.fp && b.hist.rows[r.fp];
      if (!e || !e.x) return;
      if (prev[r.fp] && !(r.userSet && isSuspense(r.ledger)) && !prev[r.fp].x) b.hist.rows[r.fp] = prev[r.fp]; else delete b.hist.rows[r.fp];
      n++;
    });
    if (n) { b.histVer++; try { W.saveBank({ hist: true }); } catch (e) { /* saved with the next change */ } }
    return prev;
  });
  wrap(W, "learnAcrossClients", (f) => function (rows) { return f.call(this, (rows || []).filter((r) => learnOk(r, r && r.ledger))); });
  // a ledger set to Suspense keeps no party rule: the rule it would have replaced stays
  wrap(W, "setLedgerFor", (f) => function (rows, ledger) {
    const b = W.B && W.B();
    if (!b) return f.apply(this, arguments);
    const mine = new Set((rows || []).map((r) => r && r.id)), was = new Map((b.rows || []).map((r) => [r.id, r.ledger + "|" + r.why]));
    (rows || []).forEach((r) => { if (r) { delete r.follow; delete r.restored; } });
    const before = (b.rules || []).slice(), had = new Set(before), out = f.apply(this, arguments);
    // the lines that followed (setLedgerFor: "same party as a row you set"): the person's while their line is
    const src = (rows || []).find((r) => r && r.userSet === true);
    (b.rows || []).forEach((r) => { if (!mine.has(r.id) && r.why === "same party as a row you set" && was.get(r.id) !== r.ledger + "|" + r.why) { if (src) r.follow = src.id; } else if (mine.has(r.id)) delete r.follow; });
    if (!isSuspense(ledger)) return out;
    const made = (b.rules || []).filter((x) => !had.has(x) && isSuspense(x.ledger));
    if (made.length) {
      const keys = new Set(made.map((x) => x.key));
      b.rules = b.rules.filter((x) => !made.includes(x)).concat(before.filter((x) => keys.has(x.key) && !b.rules.includes(x) && !isSuspense(x.ledger)));
      try { W.saveBank({ rules: true }); } catch (e) { /* */ }
    }
    return out;
  });
  // a Suspense rule (or a history of Suspense) may be offered, never makes a line ready by itself. Tally's word: with
  // people's decisions it weighs in (suggestRow's own history); alone, it is offered only where nothing better is (no
  // suggestion, another client's, or a name only near a ledger), and never makes a line ready by itself
  wrap(W, "suggestRow", (f) => function (row) {
    let s;
    softOn = false;
    try { s = f.apply(this, arguments); } finally { softOn = true; }
    if (s && s.source === "history") {
      const h = lastH.get(row), x = h && h.ranked.find((y) => W.exactLedger(y.l) === s.ledger);
      if (x && !x.hn) { s.label = "Tally entries (" + Math.round(x.tn) + ")"; if (s.level === "auto") s.level = "suggest"; }
    }
    if (s && (s.level === "none" || s.source === "firm" || (s.source === "ledger" && s.level !== "auto"))) {
      const h = historyFor(row), top = h && h.soft && h.ranked.map((x) => ({ x, l: W.exactLedger(x.l) })).find((y) => y.l);
      if (top) s = { ledger: top.l, level: "suggest", why: tallyWhy(h), label: "Tally entries (" + Math.round(top.x.tn) + ")", source: "history" };
    }
    if (s && s.level === "auto" && s.ledger && isSuspense(s.ledger)) { s.level = "suggest"; s.why = (s.why || "") + " (Suspense is never filled in by itself: please check)"; }
    return s;
  });
  // "Make rules from what you have done" (src/js/22 suggestRules) reads the remembered decisions as they may teach: never
  // Suspense, x, an old guess or FinCom's own posting found in Tally
  wrap(W, "suggestRules", (f) => function () {
    const b = W.B && W.B();
    if (!b || !b.hist || !b.hist.rows) return f.apply(this, arguments);
    const all = b.hist.rows, ok = {};
    Object.keys(all).forEach((fp) => { if (histOk(fp, all[fp], b)) ok[fp] = all[fp]; });
    b.hist.rows = ok;
    try { return f.apply(this, arguments); } finally { if (b.hist.rows === ok) b.hist.rows = all; }
  });
  wrap(W, "historyFor", () => historyFor);
  // the firm's shared book: this client's own ledgers only (src/js/21 crossSuggest is a stub until this is in)
  wrap(W, "crossSuggest", () => crossSuggest);
  wrap(W, "historyWhy", (f) => function (h) { return h && h.tally ? tallyWhy(h) : f.apply(this, arguments); });
}

/* ---------- 3. history: people's decisions, then Tally's own entries ---------- */
let HI = { k: null, idx: null }, TI = { k: null, idx: null, cid: null }, softOn = true;
const lastH = new WeakMap();
function bump(map, key, l, dir, w, day) {
  if (!key) return;
  let m = map.get(key); if (!m) { m = new Map(); map.set(key, m); }
  let v = m.get(l); if (!v) { v = { n: 0, c: 0, out: 0, inn: 0, last: "" }; m.set(l, v); }
  v.n += w; v.c++; if (dir === "out") v.out += w; else v.inn += w;
  if (day > v.last) v.last = day;
}
function index(add) {
  const byKey = new Map(), bySig = new Map(), tokIdx = new Map();
  let size = 0;
  add((keys, sig, l, dir, w, day) => {
    size++;
    keys.forEach((k) => bump(byKey, k, l, dir, w, day));
    if (sig) { bump(bySig, sig, l, dir, w, day); sig.split(" ").forEach((t) => { let s = tokIdx.get(t); if (!s) { s = new Set(); tokIdx.set(t, s); } s.add(sig); }); }
  });
  return { byKey, bySig, tokIdx, size };
}
// FinCom's own postings of this client: a line's fingerprint tagged as posted by FinCom (b.postedTags, not "tally:"), or
// FinCom's id or TDSDesk tag on an entry of the books (S.books: v.fid, the narration)
let OWN = { vs: null, set: null };
function ownTags() {
  const bs = gS() && gS().books, vs = (bs && bs.vouchers) || null;
  if (OWN.vs === vs && OWN.set) return OWN.set;
  const set = new Set();
  (vs || []).forEach((v) => { if (!v) return; if (v.fid) set.add(String(v.fid).replace(/^tdsdesk:/i, "").toLowerCase()); const m = String(v.narr || "").match(/TDSDesk:(\w+)/i); if (m) set.add(m[1].toLowerCase()); });
  OWN = { vs, set };
  return set;
}
export function finComOwn(b, fp) {
  if (!fp || typeof W.fpHash !== "function") return false;
  const h = String(W.fpHash(fp)), t = b && b.postedTags ? b.postedTags[h] : undefined;
  if (t != null && !/^tally:/.test(String(t))) return true;
  return ownTags().has(h.toLowerCase());
}
const fromTally = (e) => e.s === "tally" || e.h === "tally";
// may this remembered decision teach (people's or Tally's)? never x, Suspense, an old guess, nor FinCom's own posting
export function histOk(fp, e, b) {
  if (!e || !e.l || e.x || isSuspense(e.l)) return false;
  if (fromTally(e)) return !finComOwn(b, fp);
  return !OLD_GUESS[e.h];
}
const keysOf = (e) => [e.k, typeof e.p === "string" && e.p !== e.k ? e.p : ""].filter((x) => typeof x === "string" && x);
// the decisions remembered for this client. People's (hn: can make a line ready, "booked the same way twice") apart from
// the ones Tally's answer gave (found in Tally when reconciling: s or h "tally"), which weigh with Tally's entries (tn):
// they suggest, never make a line ready by themselves. FinCom's own postings found in Tally teach nothing
export function humanIndex(b) {
  b = b || (W.B && W.B());
  const none = () => ({ byKey: new Map(), bySig: new Map(), tokIdx: new Map(), size: 0 });
  if (!b || !b.hist) return Object.assign(none(), { byFp: new Map(), tal: none() });
  const bs = gS() && gS().books, vs = bs ? bs.vouchers : null;
  if (HI.b === b && HI.v === b.histVer && HI.cid === b.cid && HI.vs === vs && HI.pt === b.postedTags) return HI.idx;
  const k = b.cid + "|" + b.histVer;
  const byFp = new Map(), rows = Object.entries(b.hist.rows || {}).filter(([fp, e]) => histOk(fp, e, b));
  const idx = index((put) => rows.forEach(([fp, e]) => { if (fromTally(e)) return; byFp.set(fp, e); put(keysOf(e), e.t, e.l, e.d, 1, e.dt || ""); }));
  idx.tal = index((put) => rows.forEach(([, e]) => { if (fromTally(e)) put(keysOf(e), e.t, e.l, e.d, 1, e.dt || ""); }));
  idx.byFp = byFp;
  HI = { k, b, v: b.histVer, cid: b.cid, vs, pt: b.postedTags, idx };
  return idx;
}
const mon = (d) => { const s = String(d || "").replace(/-/g, ""); return +s.slice(0, 4) * 12 + +s.slice(4, 6); };
const iso = (d) => { const s = String(d || "").replace(/-/g, ""); return s.length >= 8 ? s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8) : ""; };
// Tally's own Payment and Receipt entries of this client (entered in Tally, not posted by FinCom), each to the ledger
// on the other side of the bank, weighted by age: 1 this month, half 6 months back, a quarter a year back; the last 24
// months only (older ones weigh under a sixteenth). A large book is read behind the page, in slices (never one long
// wait while a statement is suggested); meanwhile the last index of the client serves, and once it is in, the lines
// left with nothing better are suggested again
const EMPTY = { byKey: new Map(), bySig: new Map(), tokIdx: new Map(), size: 0 };
const SYNC_MAX = 300, SLICE_MS = 12, KEEP_MONTHS = 24;
const keyCache = new Map(), stats = {};
let building = null, readyWait = [];
function tallyPlan(b) {
  const books = gS() && gS().books, vs = books && b && books.cid === b.cid ? books.vouchers || [] : [];
  return { b, vs, k: [b && b.cid, vs.length, gLed() ? gLed().ver : ""].join("|") };
}
function* tallyBuild(plan) {
  const { b, vs } = plan, co = W.CO ? W.CO(b.cid) : null, cname = (co && co.name) || "";
  const own = new Set(((co && co.bankAccounts) || []).map((a) => String(a.ledger || "").toLowerCase()).filter(Boolean));
  const bankish = new Map(), isBank = (l) => { let x = bankish.get(l); if (x === undefined) { const i = info(l); x = own.has(l.toLowerCase()) || BANK_G.test(String((i && i.group) || "")) || /^(cash|petty cash)$/i.test(l); bankish.set(l, x); } return x; };
  const susp = new Map(), isS = (l) => { let x = susp.get(l); if (x === undefined) { x = isSuspense(l); susp.set(l, x); } return x; };
  const picked = [];
  let top = 0;
  for (let i = 0; i < vs.length; i++) {
    const v = vs[i];
    if (!(i & 1023)) yield;
    if (!v || v.cancel || v.opt || v.fid || !v.ent || !v.ent.length) continue;
    const dir = /payment|pymt/i.test(v.type || "") ? "out" : /receipt|rcpt/i.test(v.type || "") ? "in" : "";
    const narr = String(v.narr || "");
    if (!dir || narr.replace(/[^A-Za-z]/g, "").length < 4 || /TDSDESK:/i.test(narr)) continue;
    let best = null;
    for (const e of v.ent) if (e && e.l && !isBank(e.l) && (!best || Math.abs(e.a) > Math.abs(best.a))) best = e;
    if (!best || isS(best.l)) continue;
    const m = mon(v.date);
    if (m > top) top = m;
    picked.push([narr, best.l, dir, m, v.date]);
  }
  const byKey = new Map(), bySig = new Map(), tokIdx = new Map();
  let size = 0, n = 0;
  for (const [narr, l, dir, m, d] of picked) {
    if (!(++n & 255)) yield;
    if (top - m > KEEP_MONTHS) continue;
    const w = Math.pow(0.5, Math.max(0, top - m) / HALF_LIFE);
    let ks = keyCache.get(narr);
    if (!ks) {
      let keys = [], sig = "";
      try { const dd = W.decodeNarr(narr, cname); keys = Array.from(new Set([dd.key, W.partyKey(dd)].filter(Boolean))); } catch (e) { keys = []; }
      try { sig = W.narrTokens({ narr }).join(" "); } catch (e) { sig = ""; }
      ks = [keys, sig];
      if (keyCache.size > 60000) keyCache.clear();
      keyCache.set(narr, ks);
    }
    size++;
    ks[0].forEach((k) => bump(byKey, k, l, dir, w, iso(d)));
    if (ks[1]) { bump(bySig, ks[1], l, dir, w, iso(d)); ks[1].split(" ").forEach((t) => { let x = tokIdx.get(t); if (!x) { x = new Set(); tokIdx.set(t, x); } x.add(ks[1]); }); }
  }
  return { byKey, bySig, tokIdx, size };
}
function tallyDone(plan, idx, quiet) {
  TI = { k: plan.k, vs: plan.vs, n: plan.vs.length, ver: gLed() ? gLed().ver : "", cid: plan.b.cid, idx };
  const w = readyWait; readyWait = [];
  w.forEach((f) => { try { f(idx); } catch (e) { /* */ } });
  if (!quiet && idx.size) setTimeout(() => again(plan.b), 0);
}
// the lines with nothing better (no suggestion, another client's, a name only near a ledger), suggested again with Tally's
// entries in, in parts (suggestAll's go: never one long run); a line a person decided, or that is ready, is left as it is
function again(b) {
  try {
    if (!W.B || W.B() !== b || !b.rows || typeof W.suggestAll !== "function") return;
    const rows = b.rows.filter((r) => !r.userSet && (r.state === "attention" || r.state === "suggested") && (r.level === "none" || r.source === "firm" || (r.source === "ledger" && r.level !== "auto") || !r.ledger));
    if (!rows.length) return;
    const was = rows.map((r) => r.ledger + "|" + r.state), all = b.rows, t = performance.now();
    const go = () => W.B && W.B() === b && b.rows === all;
    Promise.resolve(W.suggestAll(rows, true, go)).then((done) => {
      stats.again = { n: rows.length, ms: Math.round(performance.now() - t), done: !!done };
      // kept, and shown with the page's next drawing (no drawing of its own: a statement's drawing is the page's longest task)
      if (done && go() && rows.some((r, i) => r.ledger + "|" + r.state !== was[i])) W.saveBank({ rows: true });
    }).catch(() => {});
  } catch (e) { /* never in the way */ }
}
export function tallyIndex(b) {
  b = b || (W.B && W.B());
  if (!b) return EMPTY;
  // (each line asks: the same books, the same ledger list, the same answer, at the cost of three comparisons)
  const bs = gS() && gS().books, ver = gLed() ? gLed().ver : "";
  if (TI.vs && bs && bs.cid === b.cid && TI.vs === bs.vouchers && TI.n === TI.vs.length && TI.ver === ver) return TI.idx;
  if (!bs || bs.cid !== b.cid || !(bs.vouchers || []).length) return EMPTY;
  const plan = tallyPlan(b);
  if (TI.k === plan.k && TI.vs === plan.vs) return TI.idx;
  if (plan.vs.length <= SYNC_MAX) { const g = tallyBuild(plan); let r; do { r = g.next(); } while (!r.done); tallyDone(plan, r.value, true); return r.value; }
  if (!building || building.k !== plan.k || building.vs !== plan.vs) {
    const g = tallyBuild(plan), me = building = { k: plan.k, vs: plan.vs };
    const step = () => {
      if (building !== me) return;
      const t = performance.now();
      let r;
      do { r = g.next(); } while (!r.done && performance.now() - t < SLICE_MS);
      stats.slice = Math.max(stats.slice || 0, Math.round(performance.now() - t));
      if (r.done) { building = null; tallyDone(plan, r.value); } else setTimeout(step, 0);
    };
    setTimeout(step, 0);
  }
  return TI.cid === b.cid ? TI.idx : EMPTY;
}
// (tests) resolves once this client's Tally entries are read
export function tallyReady() { const b = W.B && W.B(); tallyIndex(b); return !building ? Promise.resolve(TI.idx) : new Promise((r) => readyWait.push(r)); }
function merged(map, keys) {
  const out = new Map();
  keys.forEach((k) => { const m = map.get(k); if (m) m.forEach((v, l) => { const x = out.get(l); if (!x || v.n > x.n) out.set(l, { n: v.n, c: v.c, out: v.out, inn: v.inn, last: x && x.last > v.last ? x.last : v.last }); }); });
  return out;
}
// Tally's entries and Tally's answers remembered, as one weight per ledger
function sum(a, b) {
  if (!b.size) return a;
  if (!a.size) return b;
  const out = new Map(a);
  b.forEach((v, l) => { const x = out.get(l); out.set(l, x ? { n: x.n + v.n, c: x.c + v.c, out: x.out + v.out, inn: x.inn + v.inn, last: x.last > v.last ? x.last : v.last } : v); });
  return out;
}
const dw = (v, dir) => (dir === "out" ? v.out + v.inn * 0.5 : v.inn + v.out * 0.5);
// people's count (hn; n as suggestRow reads it: people's count, or Tally's for a ledger only Tally knows, which then never
// stands alone with people's, so never makes a line ready) and Tally's count and weight (tn, tw), ranked by both
function rank(hm, tm, dir) {
  const all = new Map();
  hm.forEach((v, l) => all.set(l, { l, n: v.n, hn: v.n, w: dw(v, dir), last: v.last, tn: 0, tw: 0 }));
  // a ledger only Tally knows joins people's when it weighs at least half their top one (an odd old entry does not
  // unsettle a party booked the same way every time); alone, from MIN_W
  let hTop = 0; all.forEach((x) => { if (x.w > hTop) hTop = x.w; });
  tm.forEach((v, l) => {
    const w = dw(v, dir), x = all.get(l);
    if (x) { x.w += w; x.tn = v.c; x.tw = w; if (v.last > x.last) x.last = v.last; }
    else if (w >= MIN_W && w >= hTop * 0.5) all.set(l, { l, n: v.c, hn: 0, w, last: v.last, tn: v.c, tw: w });
  });
  return Array.from(all.values()).sort((a, c) => c.w - a.w || c.last.localeCompare(a.last));
}
function similar(I, toks) {
  const cands = new Set();
  toks.forEach((w) => { const set = I.tokIdx.get(w); if (set && set.size < 400) set.forEach((sig) => cands.add(sig)); });
  let best = null;
  cands.forEach((sig) => {
    const st = sig.split(" "), inter = st.filter((w) => toks.includes(w)).length, jac = inter / (st.length + toks.length - inter);
    if (jac >= 0.6 && (!best || jac > best.jac)) best = { sig, jac };
  });
  return best;
}
// what the history says about one line (src/js/21 historyFor, read by suggestRow): the same shape
export function historyFor(r) {
  const out = historyFor1(r);
  if (out && r) lastH.set(r, out);
  return out;
}
function historyFor1(r) {
  if (!r || !r.dec) return null;
  const H = humanIndex(), T = tallyIndex(), A = H.tal;
  if (!H.size && !T.size && !A.size) return null;
  const dir = r.debit ? "out" : "in", own = r.fp && H.byFp.get(r.fp);
  const keys = Array.from(new Set([r.dec.key, W.partyKey(r.dec)].filter(Boolean)));
  const hm = merged(H.byKey, keys), tm = sum(merged(T.byKey, keys), merged(A.byKey, keys));
  if (hm.size) { const ranked = rank(hm, tm, dir); return { kind: own ? "same" : "party", ranked, own, tally: ranked.some((x) => x.tn) }; }
  if (own) return { kind: "same", ranked: [{ l: own.l, n: 1, hn: 1, w: 1, last: own.dt, tn: 0, tw: 0 }], own };
  if (softOn && tm.size) { const ranked = rank(new Map(), tm, dir); if (ranked.length) return { kind: "party", ranked, tally: true, soft: true }; }
  const toks = W.narrTokens(r);
  if (toks.length < 2) return null;
  const hs = H.size && similar(H, toks);
  if (hs) return { kind: "similar", ranked: rank(H.bySig.get(hs.sig), new Map(), dir), jac: hs.jac };
  const as = softOn && A.size && similar(A, toks), ts = as || (softOn && T.size && similar(T, toks));
  if (ts) { const ranked = rank(new Map(), (as ? A : T).bySig.get(ts.sig), dir); if (ranked.length) return { kind: "similar", ranked, jac: ts.jac, tally: true, soft: true }; }
  return null;
}
const times = (n) => n + " time" + (n === 1 ? "" : "s");
function tallyWhy(h) {
  const top = h.ranked[0], when = top.last ? " (last " + W.fmtDate(top.last) + ")" : "";
  const tn = Math.round(top.tn || 0);
  const base = top.hn ? (h.kind === "similar" ? "narration like one you booked to " + top.l : "booked to " + top.l + " " + times(Math.round(top.hn)) + " before for this party") + (tn ? ", and " + tn + " like it in Tally" : "") + when
    : (h.kind === "similar" ? "In Tally, an entry with a narration like this went to " + top.l : "In Tally, " + tn + " entr" + (tn === 1 ? "y" : "ies") + " for this party went to " + top.l) + when;
  const others = h.ranked.slice(1, 3).map((x) => x.l + " " + (x.hn ? Math.round(x.hn) + "\u00d7" : Math.round(x.tn) + "\u00d7 in Tally")).join(", ");
  return base + (others ? "; also used: " + others : "");
}

/* ---------- 5. the firm's shared book: generic patterns only ---------- */
// what kind of ledger a name is, in any client's books (src/js/21 STD_FIND: bank charges, interest, GST cash, TDS, advance
// tax, PF, ESI, salary, cash)
/* global STD_FIND */
function kindOf(name) {
  const F = typeof STD_FIND === "object" ? STD_FIND : null, t = String(name || "").trim();
  if (!F) return "";
  for (const k of Object.keys(F)) if (F[k].test(t)) return k;
  return "";
}
// this client's own ledger for what the firm's shared book says of this payee: the same name in this client's list, or
// this client's ledger of the same generic kind; never another client's name, never Suspense, never "near"
export function crossSuggest(row, ctx) {
  try {
    const book = gS() && gS().firm && gS().firm.crossBook, b = W.B && W.B();
    if (!book || !row || !b) return null;
    const text = W.steadyPart(row.narr) || W.normName((row.dec && row.dec.name) || "").toUpperCase();
    if (!text || text.length < 4) return null;
    const e = book[text.toUpperCase() + "|" + (row.debit ? "out" : "in")] || book[text.toUpperCase() + "|any"];
    if (!e || !Object.keys(e.clients || {}).some((x) => x !== b.cid)) return null;
    const co = (ctx && ctx.co) || (W.CO && W.CO(b.cid));
    for (const [name] of Object.entries(e.leds || {}).sort((x, y) => y[1] - x[1])) {
      if (SUSP.test(name)) continue;
      let l = W.exactLedger(name), how = "has a ledger of this name";
      if (!l) { const k = kindOf(name); l = k && co && typeof W.stdLedger === "function" ? W.stdLedger(co, k) : null; how = "its usual ledger for this kind of payment"; }
      if (l && !isSuspense(l)) return { ledger: l, why: "A common kind of payee: this client " + how + ", \u201c" + l + "\u201d. Please check.", label: "Common pattern" };
    }
  } catch (x) { /* none */ }
  return null;
}
// the firm's shared book with Suspense taken out (the owner, once, asked first: Rules panel); how many entries changed
export function crossSuspense() {
  const book = (gS() && gS().firm && gS().firm.crossBook) || {};
  return Object.values(book).filter((e) => e && Object.keys(e.leds || {}).some((l) => SUSP.test(l))).length;
}
export function crossClean() {
  const F = gS() && gS().firm, book = (F && F.crossBook) || {};
  let n = 0;
  Object.keys(book).forEach((k) => {
    const e = book[k], bad = Object.keys((e && e.leds) || {}).filter((l) => SUSP.test(l));
    if (!bad.length) return;
    n++;
    bad.forEach((l) => { e.n = Math.max(0, (e.n || 0) - (e.leds[l] || 0)); delete e.leds[l]; });
    if (!Object.keys(e.leds).length) delete book[k];
  });
  if (F) { F.crossBookCleanAt = new Date().toISOString(); try { if (typeof Store === "object" && Store) Store.saveFirm(); } catch (x) { /* saved with the next change */ } }
  return n;
}
/* global Store */

/* ---------- 6. sales: learned from a person, or a GSTIN ---------- */
let salesPerson = 0;
function installSales() {
  // a person's own press on an invoice (set its ledger, confirm, write it): what it learns is theirs
  ["setCustomerLedger", "salesBulk", "salesRowAct", "salesClick", "saveDraft"].forEach((n) => wrap(W, n, (f) => function () {
    salesPerson++;
    let out;
    // (the press's own synchronous run only: a reply that comes later is not the person's press)
    try { out = f.apply(this, arguments); } finally { salesPerson--; }
    return out;
  }, "s"));
  wrap(W, "learnCustomer", (f) => function (v) {
    if (!v || !v.customerLedger || isSuspense(v.customerLedger)) return;
    // a person's press now, or (a posting's reply, behind the page) a line whose ledger a person chose or confirmed
    if (!(salesPerson > 0 || v.userLedger || v.mlPerson)) return;
    if (salesPerson > 0) v.mlPerson = 1;
    const out = f.apply(this, arguments);
    try { const k = W.salesHistKey(v), h = k && W.SL().hist[k]; if (h && h.l === v.customerLedger) h.p = 1; } catch (e) { /* */ }
    return out;
  });
  // a customer's past invoices make the next one sure only when a person chose or confirmed them (h.p), never Suspense
  wrap(W, "customerLedgerFor", (f) => function (v) {
    const c = f.apply(this, arguments);
    try {
      if (c && c.sure && c.ledger && isSuspense(c.ledger)) c.sure = false;
      if (c && c.sure && /^Past invoices/.test(c.label || "")) { const k = W.salesHistKey(v), h = k && W.SL().hist[k]; if (!h || !h.p) c.sure = false; }
    } catch (e) { /* as it was */ }
    return c;
  });
}

/* ---------- 4. labelled examples ---------- */
const Q = [], MAX_Q = 1000, BATCH = 500, MISS_WAIT = 600000, MAX_WAIT = 600000, TELL_AFTER = 3;
const ML = { timer: null, sending: false, state: "ok", until: 0, fails: 0, told: {}, dropped: 0, sent: 0 };
// what the cloud said: the function is not there (yet), the person may not write, the firm's day is full, or anything else
function kindOfErr(e) {
  const m = String((e && e.message) || e || "");
  if (/42501|only the firm.s owner or staff|permission denied/i.test(m)) return "refused";
  if (/Could not find the function[^\n]*ml_examples_add|function (public\.)?ml_examples_add\([^)]*\) does not exist/i.test(m)) return "missing";
  if (/daily limit of [\d,]+ examples/i.test(m)) return "full";
  return "other";
}
function tell(key, err, extra) {
  if (ML.told[key]) return;
  ML.told[key] = 1;
  try { if (W.__fincomReport) W.__fincomReport(err instanceof Error ? err : new Error(String(err)), "ml-examples" + (extra ? ": " + extra : "")); } catch (x) { /* never in the way */ }
}
const eid = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
// (lib/mlShow.js, the ML plan's phase 1) the model's suggestion the person saw on the line, and why none was shown
function snap(b) { const M = W.__mlShow; return new Map((b.rows || []).map((r) => { const m = M ? M.mlFor(r, b) : null;
  return [r.id, { ledger: r.ledger || "", state: r.state, userSet: !!r.userSet, source: r.source || "", level: r.level || "", ml: m && m.why, hint: m && m.show && (m.why === "filled" || M.drawn(r)) ? m.show : null }]; })); }
function feats(r, label) {
  const d = r.dec || {};
  const o = { narr: String(r.narr || "").slice(0, 160), amt: Number(r.debit || r.credit) || 0, dir: r.debit ? "out" : "in", date: r.date || "", mode: d.mode || "", key: d.key || "", upi: d.upi || "", name: d.name || "" };
  // Suspense is parking, not an answer: sent marked, never trained on (migration 246: is_suspense)
  if (label && isSuspense(label)) o.suspense = true;
  if (r.follow) o.via = "same party";
  return o;
}
function example(b, r, was, event) {
  const label = event === "undo" || event === "ignore" || event === "reject" ? was.ledger : r.ledger;
  const x = { eid: eid(), client_id: String(b.cid), task: "bank_ledger", item_ref: String(r.fp || r.id), event, label: label || null, label_key: label && W.ledgerKey ? W.ledgerKey(label) : null,
    suggested: was.userSet ? null : was.ledger || null, suggested_by: was.userSet ? "you" : was.source || "none", suggested_p: null, features: feats(r, label), is_human: true, decided_at: new Date().toISOString() };
  // the model's suggestion shown (or filled in) and taken or changed: "implemented" or "corrected" in the morning report
  if (was.hint && (event === "confirm" || event === "correct")) Object.assign(x, { suggested: was.hint.ledger, suggested_by: was.hint.shared ? "shared" : "model", suggested_p: Math.round(was.hint.p * 1e4) / 1e4 });
  if (was.ml) x.features.ml = was.ml;
  return x;
}
// the lines a press changed, as examples: confirm (the suggestion kept), correct (another ledger), ignore (set aside),
// reject (made not ready again). A line brought back from "set aside" is marked restored (learnOk: not the person's yet).
// An Undo: for a line whose undone press sent an example, an undo naming that example (undoes: its eid, migration 246
// takes out only that one); for a line whose press sent none, what the line returns to (set aside again, or a person's
// ledger again), or nothing; never an undo that names nothing
function diff(b, before, undo, sent) {
  const out = [];
  (b.rows || []).forEach((r) => {
    const was = before.get(r.id);
    if (!was || (was.ledger === (r.ledger || "") && was.state === r.state && was.userSet === !!r.userSet)) return;
    if (undo && sent && sent.has(r.id)) { const x = example(b, r, was, "undo"); x.undoes = sent.get(r.id); out.push(x); return; }
    if (!undo && was.state === "ignored" && r.state !== "ignored") { r.restored = 1; return; }
    let ev = "";
    if (r.state === "ignored" && was.state !== "ignored") ev = "ignore";
    else if (r.userSet && r.ledger && r.state === "ready") ev = (was.hint && !was.ledger ? was.hint.ledger : was.ledger) !== r.ledger ? "correct" : !was.userSet ? "confirm" : "";
    else if (!undo && was.userSet && !r.userSet && was.state === "ready") ev = "reject";
    if (ev) out.push(example(b, r, was, ev));
  });
  return out;
}
// the examples a press sent, by line, kept on its Undo (b.undo) so an Undo names exactly them
const SENT = new WeakMap();
function sentOf(u) { const m = new Map(); for (let x = u, i = 0; x && i < 10; x = x.prev, i++) { const s = SENT.get(x); if (s) s.forEach((v, k) => { if (!m.has(k)) m.set(k, v); }); } return m; }
// the lines a press acts on, as the person's own choice from now on (a restored line confirmed or changed)
function pre(name, args) {
  try {
    const one = (r) => { if (r) delete r.restored; };
    if (name === "setLedgerFor") (args[0] || []).forEach(one);
    else if (name === "setRowLedger") one(args[0]);
    else if (name === "bankRowAct" && args[0] === "accept") one(W.bankRow(args[1]));
    else if (name === "bulkAction" && (args[0] === "accept" || args[0] === "ledger")) W.bankSelected().forEach(one);
    else if (name === "applyToVisible") W.bankVisibleRows().forEach(one);
    else if (name === "use") (args[0] || []).forEach((id) => one(W.bankRow(id)));
  } catch (e) { /* */ }
}
let depth = 0;
function observe(obj, name, undo) {
  wrap(obj, name, (f) => function () {
    const b = W.B && W.B();
    if (depth || !b || !b.rows) return f.apply(this, arguments);
    pre(name, arguments);
    const before = snap(b), cid = b.cid, sent = undo ? sentOf(b.undo) : null;
    depth++;
    let out;
    try { out = f.apply(this, arguments); } catch (e) { depth--; throw e; }
    const done = () => { try {
      const nb = W.B && W.B(); if (!nb || nb.cid !== cid) return;
      const list = diff(nb, before, undo, sent);
      if (!undo && nb.undo && list.length) { const m = SENT.get(nb.undo) || new Map(); list.forEach((x) => { const r = (nb.rows || []).find((y) => String(y.fp || y.id) === x.item_ref); if (r) m.set(r.id, x.eid); }); SENT.set(nb.undo, m); }
      record(list);
    } catch (e) { /* never in the way */ } };
    if (out && typeof out.then === "function") { out.then(done, () => {}).finally(() => { depth--; }); }
    else { depth--; done(); }
    return out;
  }, "x");
}
// the next send at the earliest of what is asked (a press after a long wait for a sign-in is sent soon after it)
function soon(ms) {
  const at = Date.now() + Math.max(0, ms);
  if (ML.timer && ML.at <= at) return;
  if (ML.timer) clearTimeout(ML.timer);
  ML.at = at; ML.timer = setTimeout(flush, Math.max(0, ms));
}
export function record(list) {
  if (ML.state === "refused" || !list || !list.length) return;
  Q.push(...list); ML.added = (ML.added || 0) + list.length;
  if (Q.length > MAX_Q) { const n = Q.length - MAX_Q; Q.splice(0, n); ML.dropped += n; tell("dropped", new Error("ml examples: over " + MAX_Q + " waiting, the oldest dropped"), ML.dropped + " dropped"); }
  soon(ML.state === "ok" ? 1500 : ML.until - Date.now());
}
// the person signed in (the session as Cloud keeps it: user_id)
function who() { const C = gCloud(), s = C && C.sess && C.sess(); return (s && s.access_token && (s.user_id || (s.user && s.user.id))) || ""; }
/* global LocalOwner, lsGet, lsSet, lsDel */
// a key of the firm's copy here (tdsdesk:…, LocalOwner: put aside with the copy when another person signs in, never read
// by them; the test build's own prefix through LocalOwner.P)
const keepKey = () => (typeof LocalOwner === "object" && LocalOwner ? LocalOwner.P : "tdsdesk:") + "mlq";
// one write for what waits (500 at most, the rest after); never in the way, never lost while the page is open
export async function flush() {
  ML.timer = null;
  if (ML.sending || !Q.length || ML.state === "refused") return 0;
  if (ML.until > Date.now()) { soon(ML.until - Date.now()); return 0; }
  const C = gCloud();
  if (!C || typeof C.api !== "function" || (typeof C.on === "function" && !C.on())) { soon(60000); return 0; }
  const batch = Q.splice(0, BATCH);
  ML.sending = true;
  try {
    await C.api("rpc/ml_examples_add", { method: "POST", body: { p_rows: batch } });
    ML.sent += batch.length; ML.fails = 0; ML.state = "ok"; ML.until = 0; keep();
    if (Q.length) soon(1500);
    return batch.length;
  } catch (e) {
    const k = kindOfErr(e);
    if (k === "refused") { ML.state = "refused"; Q.length = 0; keep(); tell("refused", e); return 0; }
    Q.unshift(...batch);
    if (Q.length > MAX_Q) { const n = Q.length - MAX_Q; Q.splice(0, n); ML.dropped += n; tell("dropped", new Error("ml examples: over " + MAX_Q + " waiting, the oldest dropped"), ML.dropped + " dropped"); }
    if (k === "missing") { ML.state = "missing"; ML.until = Date.now() + MISS_WAIT; }
    else if (k === "full") { const t = new Date(); t.setUTCHours(24, 5, 0, 0); ML.state = "full"; ML.until = t.getTime(); tell("full", e); }
    else { ML.fails++; ML.state = "retry"; ML.until = Date.now() + Math.min(MAX_WAIT, 30000 * Math.pow(2, ML.fails - 1)); if (ML.fails >= TELL_AFTER) tell("fails", e, ML.fails + " failures"); }
    soon(ML.until - Date.now());
    return 0;
  } finally { ML.sending = false; }
}
// what waits, kept in this browser for the same person (a page closed before it went: sent on the next load; each example
// has its own id, so one that did go is not kept twice by the cloud)
function keep() {
  try {
    const u = who(); if (!u || (typeof LocalOwner === "object" && LocalOwner.stale)) return;
    const o = JSON.parse(lsGet(keepKey()) || "null");
    if (o && o.u && o.u !== u) return;                       // another person's, set aside: never touched
    if (Q.length) lsSet(keepKey(), JSON.stringify({ u, q: Q.slice(-MAX_Q) })); else if (o) lsDel(keepKey());
  } catch (e) { /* none kept */ }
}
function restore() {
  try {
    const o = JSON.parse(lsGet(keepKey()) || "null");
    if (o && Array.isArray(o.q) && o.q.length && o.u && o.u === who()) { Q.unshift(...o.q.slice(0, MAX_Q - Q.length)); soon(5000); }
  } catch (e) { /* another person's is left as it is */ }
}
// signed out: what waits and the copy kept go (Cloud.signOut)
function forget() { Q.length = 0; try { const o = JSON.parse(lsGet(keepKey()) || "null"); if (o && (!o.u || o.u === who())) lsDel(keepKey()); } catch (e) { /* */ } }
// the page closed (or hidden with examples new since the last such send): what waits goes now, with keepalive (64 KB at
// most a request), as Cloud.api would send it (LocalOwner.guard: never another person's copy; a sign-in not expired), and
// a copy is kept
function away(ev) {
  if (!Q.length || ML.state === "refused" || ML.until > Date.now()) { keep(); return; }
  keep();
  if (ev && ev.type !== "pagehide" && ML.added === ML.awayAt) return;
  ML.awayAt = ML.added;
  try {
    const C = gCloud(), c = C && C.cfg && C.cfg(), s = C && C.sess && C.sess();
    if (!c || !s || !s.access_token || typeof fetch !== "function") return;
    if (typeof LocalOwner === "object" && LocalOwner && (LocalOwner.stale || LocalOwner.guard("POST", s))) return;
    if (s.at && s.expires_in && Number(s.at) + Number(s.expires_in) * 1000 <= Date.now() + 5000) return;
    let n = 0, size = 20;
    while (n < Q.length && n < BATCH) { const l = JSON.stringify(Q[n]).length + 1; if (size + l > 60000) break; size += l; n++; }
    if (!n) return;
    const batch = Q.slice(0, n);
    fetch(String(c.url).replace(/\/+$/, "") + "/rest/v1/rpc/ml_examples_add", { method: "POST", keepalive: true,
      headers: { apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json" }, body: JSON.stringify({ p_rows: batch }) })
      .then((r) => { if (r.ok) { const gone = new Set(batch); for (let i = Q.length - 1; i >= 0; i--) if (gone.has(Q[i])) Q.splice(i, 1); ML.sent += batch.length; keep(); } })
      .catch(() => {});
  } catch (e) { /* kept for the next load */ }
}
// (src/js/96-bank-newled.js) the lines that followed a new ledger's line: the person's while that line is
function wrapNewLed() {
  if (!W.NewLed) return;
  wrap(W.NewLed, "use", (f) => function (ids) {
    const b = W.B && W.B(), mine = new Set(ids || []), was = new Map(((b && b.rows) || []).map((r) => [r.id, r.ledger + "|" + r.why]));
    const out = f.apply(this, arguments);
    if (b) { const src = (b.rows || []).find((r) => mine.has(r.id) && r.userSet === true);
      (b.rows || []).forEach((r) => { if (!mine.has(r.id) && src && r.why === "same party as a row you set" && was.get(r.id) !== r.ledger + "|" + r.why) r.follow = src.id; }); }
    return out;
  }, "f");
  observe(W.NewLed, "use", false);
}
function installExamples() {
  ["setLedgerFor", "setRowLedger", "bankRowAct", "bulkAction", "bankAcceptRows", "applyToVisible"].forEach((n) => observe(W, n, false));
  observe(W, "undoBank", true);
  wrapNewLed();
  try {
    W.addEventListener("pagehide", away);
    document.addEventListener("visibilitychange", (ev) => { if (document.visibilityState === "hidden") away(ev); });
    const C = gCloud();
    if (C) wrap(C, "signOut", (f) => function () { forget(); return f.apply(this, arguments); }, "o");
  } catch (e) { /* */ }
  restore();
}
export function mlState() { return { queued: Q.length, state: ML.state, until: ML.until, fails: ML.fails, dropped: ML.dropped, sent: ML.sent, sending: ML.sending, gone: ML.state === "missing" }; }
// (tests) ask again now
export function mlRetry(all) { ML.until = 0; if (ML.state !== "refused" || all) ML.state = "ok"; if (ML.timer) { clearTimeout(ML.timer); ML.timer = null; } return flush(); }

export function installLearnLoop() {
  if (W.__learnLoop) { wrapNewLed(); return; }
  if (typeof W.learnRows !== "function" || typeof W.suggestRow !== "function") return;
  installLearn();
  installExamples();
  installSales();
  W.__learnLoop = { isSuspense, learnOk, humanIndex, tallyIndex, tallyReady, flush, mlState, mlRetry, record, stats, crossSuggest, crossSuspense, crossClean, away };
}
installLearnLoop();
