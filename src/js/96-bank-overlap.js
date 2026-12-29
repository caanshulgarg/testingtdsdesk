/* @react-lazy: begin 96-bank-overlap.js (the React app loads this file with the Bank screen, and an upload loads it first: app/src/screens/Bank.jsx, app/src/lib/bankOverlap.js through window.loadBankOverlap, app/src/main.jsx; build.py react_parts) */
/* ================================================================== */
/* A statement that overlaps one already here (owner-approved design,  */
/* next-bank-overlap, 08-Nov-2026)                                     */
/* ================================================================== */
// April uploaded, then a file of April and May: the April lines are already here, so only May is added, and that is said
// plainly ("April already uploaded (31 entries kept as they are). Only May added (28 entries)."). The new statement is
// labelled with the dates it really holds, and its opening, closing and totals are those of its own lines.
// A line whose fingerprint is here (src/js/22 bankNewRows) is skipped, as before, and listed (st.dupIds) so it can be
// checked. Against the lines of the same bank account's earlier statements still in the list whose dates overlap, a new
// line that is not exactly the same can still be the same entry (another download of the statement: the narration wrapped
// differently, Excel against PDF):
//   - the same UTR / reference / cheque number and amount within 2 days, or the same date, amount and running balance
//     after it: held aside ("Repeat of <date> entry"), not in the books and never posted until "Keep it" or "It's a repeat";
//   - the same amount within a day, with no reference and no balance to compare: added, marked "Possible repeat — check"
//     (r.rep), and not posted to Tally until confirmed (bankRepOpen, src/js/22: postBankToTally, the Tally file, automatic
//     posting, the Post page, the reconciliation);
// a line marked "It's a repeat" is kept aside, never deleted, and can be brought back.
// Review of 08-Nov-2026: held lines and repeats stay among the statement's lines, in their place (b.rows is synced to the
// firm account in parts by position: a line taken out or put in would shift the parts other computers hold), state
// "ignored" with the mark r.rep (bankAside, src/js/22): the line itself says what it is, and older versions of the app
// see an ignored line (never posted, not in To do). Out of the tabs, the totals, the suggestions and Tally matching.
// A reference counts only when it can name one entry: a UTR (four letters and digits) or a 12-digit UPI / IMPS number, a
// cheque number (compared as a number, 4 digits or more); never words ("TRANSFER TO 1234…"), never a number shaped like an
// account number, never one that is on two lines of the same file or of the earlier statements (a beneficiary's account,
// a loan number, a fixed column text). The nearest date wins.
// The join check: a statement's opening against the closing of the same account's statement before it, and missing days.
// Each earlier line is matched once (occurrence by occurrence). Kept with the statement record (bank_stmt) and its rows
// (bank_rows), as before: new fields only.
const BankOverlap = (() => {
  const CF_WHY = "Looks like a page carry-forward line, not a transaction — check before posting";
  const MN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  // a value that can name one entry: "U:<UTR>" or "C:<cheque number>", or "" (see above)
  function refKey(v, chq){
    const t = String(v || "").trim().toUpperCase();
    if (!t || /\s/.test(t)) return "";
    const c = t.replace(/[^A-Z0-9]/g, "");
    if (/^\d+$/.test(c)){
      if (chq || c.length <= 8) return c.length >= 4 && c.length <= 8 && +c > 0 ? "C:" + +c : "";
      return c.length === 12 ? "U:" + c : "";
    }
    return /^[A-Z]{4}[RNH0-9][0-9A-Z]{9,17}$/.test(c) && (c.match(/\d/g) || []).length >= 4 ? "U:" + c : "";
  }
  const refsAll = r => [...new Set([refKey((r.dec || {}).utr), refKey((r.dec || {}).chq, true), refKey(r.ref)].filter(Boolean))];
  // the references of a line that can name it: not the account's own number, not on two lines of one file / statement
  let many = new Set(), own = "";
  const refsOf = r => refsAll(r).filter(x => !many.has(x) && !(own && x.slice(2) && (own.endsWith(x.slice(2)) || x.slice(2).endsWith(own))));
  function manyOf(lists){
    const out = new Set();
    lists.forEach(list => { const n = {}; list.forEach(r => refsAll(r).forEach(x => { n[x] = (n[x] || 0) + 1; })); Object.keys(n).forEach(x => { if (n[x] > 1) out.add(x); }); });
    return out;
  }
  const refWords = x => (x[0] === "C" ? "cheque " : "reference ") + x.slice(2);
  const hasBal = r => r.balance !== null && r.balance !== undefined && r.balance !== "";
  const days = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5);
  const amtOf = r => r2(num(r.debit) || num(r.credit));
  const sameAmt = (a, b) => !!a.debit === !!b.debit && Math.abs(amtOf(a) - amtOf(b)) <= 0.005;
  const andList = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  // "April", "April and May 2026", "March to June 2026", "December 2025 and January 2026"
  function monthsWords(ms){
    const ys = new Set(ms.map(m => m.slice(0, 4))), nm = m => MN[+m.slice(5, 7) - 1] + (ys.size > 1 ? " " + m.slice(0, 4) : "");
    const seq = ms.length > 2 && ms.every((m, i) => !i || (+m.slice(0, 4) * 12 + +m.slice(5, 7)) - (+ms[i - 1].slice(0, 4) * 12 + +ms[i - 1].slice(5, 7)) === 1);
    return (seq ? nm(ms[0]) + " to " + nm(ms[ms.length - 1]) : andList(ms.map(nm))) + (ys.size === 1 ? " " + [...ys][0] : "");
  }
  const monthsOf = dates => [...new Set(dates.map(d => String(d).slice(0, 7)))].sort();
  const span = dates => { const s = dates.slice().sort(); return s[0] === s[s.length - 1] ? fmtDate(s[0]) : fmtDate(s[0]) + " to " + fmtDate(s[s.length - 1]); };
  // the words for the two sets of dates: months when no month is in both, else the dates
  function periodWords(a, b){
    const ma = monthsOf(a), mb = monthsOf(b);
    return ma.some(m => mb.includes(m)) ? [span(a), span(b)] : [monthsWords(ma), monthsWords(mb)];
  }
  // a statement's own figures, from the lines it holds (all: the file's lines in order, when known)
  function figures(rows, all, meta){
    const s = rows.slice().sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    const f = s[0], l = s[s.length - 1], out = {n: rows.length, from: f && f.date, to: l && l.date};
    out.totDr = r2(rows.reduce((a, r) => a + num(r.debit), 0)); out.totCr = r2(rows.reduce((a, r) => a + num(r.credit), 0));
    if (f){
      const j = all ? all.indexOf(f) : -1, p = j > 0 ? all[j - 1] : null;
      out.opening = hasBal(f) ? r2(num(f.balance) + num(f.debit) - num(f.credit)) : p && hasBal(p) ? num(p.balance) : j === 0 && meta ? meta.opening : undefined;
      out.closing = hasBal(l) ? num(l.balance) : all && all[all.length - 1] === l && meta ? meta.closing : undefined;
    }
    out.summaryOk = out.opening !== undefined && out.closing !== undefined ? Math.abs(r2(out.opening - out.totDr + out.totCr) - out.closing) <= 0.011 : null;
    return out;
  }
  async function rowsOf(cid, sid){
    const b = B();
    if (b && b.cid === cid && b.cur === sid) return b.rows;
    return (await BankDB.get("stmt:" + cid + ":" + sid)) || [];
  }
  // the near-match of a new line among earlier lines not yet matched: {e, kind, why} or null
  // strong: the same reference and amount within 2 days (the nearest date), or the same date, amount and balance after it
  function nearOf(r, pool, used){
    const rr = refsOf(r);
    let strong = null, sGap = 9, weak = null, gap = 9;
    for (const e of pool){
      if (used.has(e) || !sameAmt(r, e)) continue;
      const er = refsOf(e), d = days(r.date, e.date), x = rr.find(y => er.includes(y));
      if (x && d <= 2 && d < sGap){ strong = {e, kind: "strong", why: "same " + refWords(x) + " and amount" + (d ? ", " + (d === 1 ? "a day" : d + " days") + " apart" : "")}; sGap = d; continue; }
      if (r.date === e.date && hasBal(r) && hasBal(e) && Math.abs(num(r.balance) - num(e.balance)) <= 0.01 && d < sGap){ strong = {e, kind: "strong", why: "same date, amount and balance after it"}; sGap = d; continue; }
      if (d <= 1 && !(rr.length && er.length) && !(hasBal(r) && hasBal(e)) && d < gap){ weak = {e, kind: "weak", why: "same amount " + (d ? "a day apart" : "on the same date") + "; no reference or balance to compare"}; gap = d; }
    }
    return strong || weak;
  }
  const lineOf = r => ({id: r.id, date: r.date, narr: r.narr, debit: r.debit, credit: r.credit, balance: r.balance});
  // an upload: the lines to add, the record of the statement and what to say. ctx: {cid, keys, stmts}
  async function take(parsed, acc, ctx, sid, name, chk, file, hash){
    const all = parsed.rows, meta = parsed.meta || {};
    const x = bankNewRows(all, acc, ctx.keys, ctx.stmts, sid, name), skipped = all.filter(r => !r.id);
    const dates = all.map(r => r.date).filter(Boolean).sort(), lo = dates[0], hi = dates[dates.length - 1];
    // the earlier lines: the statements holding the skipped lines, and the same account's statements whose dates overlap
    const want = new Set(skipped.map(r => ctx.keys[r.fp]).filter(Boolean));
    ctx.stmts.forEach(s => { if (s.acctId === acc.id && s.from && s.to && !(s.to < lo && days(s.to, lo) > 2) && !(s.from > hi && days(s.from, hi) > 2)) want.add(s.id); });
    const earlier = [], pool = [], lists = [all], gone = e => !!(e && (e.ntDel || (window.postRegDelTag && postRegDelTag(e)))), near = e => e && e.id && e.date && !bankAside(e) && !gone(e) && !(e.date < lo && days(e.date, lo) > 2) && !(e.date > hi && days(e.date, hi) > 2);
    for (const s of ctx.stmts) if (want.has(s.id)){ const l = await rowsOf(ctx.cid, s.id); lists.push(l); l.forEach(e => { earlier.push(e); if (s.acctId === acc.id && near(e)) pool.push(e); }); }
    many = manyOf(lists); own = String(acc.acct || "").replace(/\D/g, "").replace(/^0+/, "");
    const byFp = new Map(), used = new Set(), dupIds = [];
    // (next-problem-tabs) a line deleted from FinCom's list (ntDel: Didn't go through › Delete) is not "already here"
    earlier.forEach(e => { if (e && e.fp && !gone(e) && !byFp.has(e.fp)) byFp.set(e.fp, e); });
    skipped.forEach(r => { const e = byFp.get(r.fp); if (e && !used.has(e)){ used.add(e); dupIds.push(e.id); } });
    // near-matches only among the same account's lines (pool): an earlier statement of another account is never compared
    // a held line stays among the lines (in its place, ignored, marked): its own state says it is held (bankAside)
    const held = [], rows = [];
    let weak = 0;
    x.rows.forEach(r => {
      const m = nearOf(r, pool, used);
      if (m) used.add(m.e);
      if (m && m.kind === "strong"){ held.push(Object.assign(r, {state: "ignored", rep: {kind: "strong", of: m.e.date, ofId: m.e.id, why: m.why}})); return; }
      if (m){ r.rep = {kind: "weak", of: m.e.date, ofId: m.e.id, why: m.why}; weak++; }
      rows.push(r);
    });
    many = new Set(); own = "";
    // (next-fix-nobal-1229) a line with no balance whose whole narration is a carried / brought forward balance ("Balance
    // C/F" at a page's foot, "Balance B/F" at the next page's head): held for review, never posted until a person chooses
    // (r.rep, bankRepOpen: Keep it, a transaction; Not a transaction, set aside). The ends of a table are its opening and
    // closing already (rowsFromCells)
    let cf = 0;
    rows.forEach(r => { if (!r.rep && !hasBal(r) && !r.needBal && rowsFromCells.CF.test(String(r.narr || "").trim())){ r.rep = {kind: "cf", why: CF_WHY}; cf++; } });
    // (next-fix-bank-narration) the statement read again by a newer reader: each line not found by its fingerprint (its
    // narration read better) has the date, amount and balance of a line of one statement here, the one holding the others
    // when some were found: every line is already here, so that statement opens (no new statement of held lines only)
    const sidOf = id => String(id || "").replace(/-[^-]*$/, ""), byId = new Map(earlier.map(e => [e.id, e]));
    const same = h => { const e = byId.get(h.rep.ofId); return e && e.date === h.date && sameAmt(h, e) && hasBal(h) && hasBal(e) && Math.abs(num(h.balance) - num(e.balance)) <= 0.01; };
    const top = x.top || (held[0] && sidOf(held[0].rep.ofId));
    // (two lines or more; said so on the file's card, with Add them anyway: bankSayHeld, src/js/96-bank-upload-say.js,
    // which uploads the file again with ctx.rereadKeep, and its lines come in held as repeats, each with Keep it)
    const keepAll = ctx.rereadKeep === file.name; if (keepAll) delete ctx.rereadKeep;
    if (!keepAll && !rows.length && held.length > 1 && top && ctx.stmts.some(s => s.id === top) && held.every(h => same(h) && sidOf(h.rep.ofId) === top)){
      held.forEach(h => { delete h.rep; delete x.nk[h.fp]; });
      ctx.reread = {sid: top, n: held.length, file: file.name};
      return {rows: [], held: 0, nk: {}, top, st: null, say: "", reread: held.length};
    }
    const cut = rows.length !== all.length, f = figures(rows.length ? rows : held, all, meta);
    const st = {id: sid, fileName: file.name, hash, bank: acc.bank, acctId: acc.id, acct: meta.acct || "", ifsc: meta.ifsc || "",
      from: f.from || meta.from, to: f.to || meta.to, fileFrom: meta.from || lo, fileTo: meta.to || hi, n: rows.length, dupRows: x.dupRows,
      // the period the statement prints (both ends), not only its lines' dates: only then is a gap to the next one sure (join)
      printed: !!(meta.from && meta.to),
      badRows: chk.bad, okRows: chk.okRows || 0, gapRows: chk.gaps || 0, fixedRows: chk.fixed, source: parsed.source, method: parsed.method || "", uploadedAt: new Date().toISOString()};
    Object.assign(st, cut ? {opening: rows.length ? f.opening : undefined, closing: rows.length ? f.closing : undefined, totDr: rows.length ? f.totDr : 0, totCr: rows.length ? f.totCr : 0, summaryOk: rows.length ? f.summaryOk : null}
      : {opening: meta.opening, closing: meta.closing, totDr: chk.totDr, totCr: chk.totCr, summaryOk: chk.summaryOk});
    if (dupIds.length) st.dupIds = dupIds;
    // (next-fix-nobal-1229) no running balance printed on any line: completeness is proved only by an opening and a closing
    // (printed, or entered by a person on the statement: FixBanner's ask, app/src/parts/BankChecks.jsx); until then the
    // statement is said to be not balance-checked
    if (all.length && !all.some(r => hasBal(r) || r.needBal)) st.noBal = true;
    // a PDF with more pages than are read (readStatement: parsed.cut): said here and on the statement (Bank.jsx)
    if (parsed.cut) st.cut = parsed.cut;
    // a sheet read by the columns FinCom's AI (or a person) gave for its layout: said on the statement (parts/bank/ColsRead.jsx)
    if (parsed.cols) st.cols = parsed.cols;
    let say;
    if (x.dupRows){
      const w = periodWords(skipped.map(r => r.date), rows.map(r => r.date));
      st.dupSay = w[0];
      say = w[0] + " already uploaded (" + entries(x.dupRows) + (x.dupRows === 1 ? " kept as it is). " : " kept as they are). ") + (rows.length ? "Only " + w[1] + " added (" + entries(rows.length) + ")." : "Nothing new added.");
    } else say = rows.length + " transactions" + (chk.bad ? ", " + chk.bad + " failing the balance check" : "") + ".";
    if (held.length) say += " " + (held.length === 1 ? "1 entry is" : held.length + " entries are") + " held aside as a repeat of an earlier entry: choose Keep it or It’s a repeat.";
    if (cf) say += " " + (cf === 1 ? "1 line looks" : cf + " lines look") + " like a page carry-forward line, not a transaction: held for review, not posted until you choose.";
    if (weak) say += " " + (weak === 1 ? "1 entry is" : weak + " entries are") + " marked Possible repeat — check: not posted until you confirm.";
    if (x.dupRows && chk.bad) say += " " + chk.bad + " failing the balance check.";
    if (st.cut) say += " " + cutWords(st.cut);
    if (st.noBal) say += " " + noBalWords(st);
    if (chk.odMaybe) say += " " + odWords(chk.odMaybe);
    // rows: every line of the statement, held ones too (in the file's order); held: how many are held
    return {rows: x.rows, held: held.length, nk: x.nk, top: x.top, st, say};
  }
  // a statement with no running balance: whether its lines were checked against an opening and a closing
  function noBalWords(st){
    return st.summaryOk === true ? "No running balance is printed on its lines; they agree with its opening and closing balance."
      : st.summaryOk === false ? "No running balance is printed on its lines, and they do not agree with its opening and closing balance: check the statement."
      : "Not balance-checked: no running balance is printed, so FinCom cannot tell whether a line is missing. Open the statement and enter its opening and closing balance.";
  }
  /* ---------- after the upload ---------- */
  // the line's own state is what counts (a statement record cannot bring a line back or lose one): bankAside, src/js/22
  // a marked line in the books not confirmed (any mark: after an Undo or an older version's Restore too): never posted
  const isOpen = r => bankRepOpen(r);
  const isHeld = r => bankAside(r) && !r.rep.gone;
  const isRepeat = r => bankAside(r) && !!r.rep.gone;
  const stOf = () => curStmt();
  // a statement's dates and figures again from its lines in the books (not those held or kept aside)
  function refigure(st, all){
    const rows = all.filter(r => !bankAside(r)), f = figures(rows, null, null);
    Object.assign(st, {n: rows.length, totDr: f.totDr, totCr: f.totCr});
    if (rows.length){ st.from = f.from; st.to = f.to; if (f.opening !== undefined) st.opening = f.opening; if (f.closing !== undefined) st.closing = f.closing; }
    st.summaryOk = st.opening !== undefined && st.closing !== undefined ? Math.abs(r2(st.opening - st.totDr + st.totCr) - st.closing) <= 0.011 : null;
    delete st.held; delete st.repeats;
  }
  // an Undo from before would put a line back without its mark: it is cleared
  function done(st, b, why){ b.undo = null; refigure(st, b.rows); st.counts = countStates(b.rows); saveBank({rows: true, stmts: true}); toast(why); render(); }
  const now = () => new Date().toISOString();
  // "Keep it": a held line goes into the books, or a marked line is confirmed
  function keep(id){
    const b = B(), st = stOf(); if (!b || !st) return;
    const r = b.rows.find(x => x.id === id);
    if (!r || !r.rep) return;
    if (isOpen(r)){ r.rep = Object.assign({}, r.rep, {ok: true, at: now()}); delete r.rep.gone; return done(st, b, r.rep.kind === "cf" ? "Kept: this line is a transaction, and can be posted." : "Kept: this entry is not a repeat, and can be posted."); }
    if (!isHeld(r)) return;
    r.rep = Object.assign({}, r.rep, {ok: true, at: now()});
    Object.assign(r, {state: "attention", ledger: "", userSet: false}); delete r.prevState;
    suggestAll([r]);
    const acc = (CO(b.cid).bankAccounts || []).find(a => a.id === st.acctId);
    if (acc) matchTallyBook(acc, b.rows);
    done(st, b, "Kept: the entry of " + fmtDate(r.date) + " is added to this statement.");
  }
  // "It's a repeat": kept aside (never deleted, never taken out of the lines), out of the books
  function repeat(id){
    const b = B(), st = stOf(); if (!b || !st) return;
    const r = b.rows.find(x => x.id === id);
    if (!r || !r.rep || !(isHeld(r) || isOpen(r))) return;
    if (!isHeld(r)) r.prevState = r.state;
    r.rep = Object.assign({}, r.rep, {gone: now()}); delete r.rep.ok;
    r.state = "ignored"; b.sel.delete(id); if (b.drawer === id) b.drawer = null;
    done(st, b, r.rep.kind === "cf" ? "Set aside: not a transaction (a carry-forward line). Bring it back from the list of repeats at any time." : "Kept aside as a repeat of the entry of " + fmtDate(r.rep.of) + ". Bring it back from the list of repeats at any time.");
  }
  // "Bring back": a repeat kept aside is held again, to choose
  function back(id){
    const b = B(), st = stOf(); if (!b || !st) return;
    const r = b.rows.find(x => x.id === id);
    if (!isRepeat(r)) return;
    // (a carry-forward line comes back among the lines, marked and held again: a strong mark would keep it out of them)
    if (r.rep.kind === "cf"){ r.rep = {kind: "cf", why: CF_WHY}; r.state = r.prevState || "attention"; delete r.prevState; }
    else r.rep = {kind: "strong", of: r.rep.of, ofId: r.rep.ofId, why: r.rep.why};
    done(st, b, "Brought back: choose Keep it or It’s a repeat.");
  }
  // the lines skipped as already uploaded, from the statements still holding them
  async function skipped(st){
    const b = B(), out = [], by = {};
    (st.dupIds || []).forEach(id => { const s = String(id).split("-")[0]; (by[s] = by[s] || []).push(id); });
    for (const s of Object.keys(by)){
      const there = b.stmts.find(x => x.id === s);
      if (!there) continue;
      const rows = await rowsOf(b.cid, s), want = new Set(by[s]);
      rows.forEach(r => { if (want.has(r.id)) out.push(Object.assign(lineOf(r), {state: r.state, ledger: r.ledger, sid: s, stmt: there})); });
    }
    return out;
  }
  // the same account's statement before this one (by date), and how the two join
  function join(stmts, st){
    if (!st || !st.from) return null;
    const prev = stmts.filter(x => x !== st && x.id !== st.id && x.acctId === st.acctId && x.to && x.to <= st.from && x.from < st.from)
      .sort((a, b) => (a.to !== b.to ? (a.to < b.to ? 1 : -1) : String(b.uploadedAt || "").localeCompare(String(a.uploadedAt || ""))))[0];
    if (!prev) return null;
    const out = {prev};
    if (prev.closing !== undefined && prev.closing !== null && st.opening !== undefined && st.opening !== null){
      const d = r2(num(st.opening) - num(prev.closing));
      if (Math.abs(d) > 0.01) out.diff = {amt: Math.abs(d), from: prev.to, to: st.from, words: money(Math.abs(d)) + " difference between " + fmtDate(prev.to) + " and " + fmtDate(st.from)};
    }
    // sure: both statements print their periods (audit of 22-Nov-2026: the dates of the lines were taken for the period, so
    // a quarter whose last line was on the 28th showed "No statement for 29-Jun to 30-Jun")
    // a statement saved before "printed" was kept (re-review): printed when its period differs from its lines' dates;
    // when that cannot be told, a gap is said as possible (maybeGap), never dropped
    const pr = x => x.printed !== undefined ? (x.printed ? 1 : 0) : (x.fileFrom && x.fileTo && (x.fileFrom !== x.from || x.fileTo !== x.to)) ? 1 : 0.5;
    const end = prev.fileTo || prev.to, start = st.fileFrom || st.from, sure = Math.min(pr(prev), pr(st));
    const add = (iso, n) => { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
    if (start > end && days(start, end) > 1 && (sure || out.diff)){
      const a = add(end, 1), z = add(start, -1), g = {from: a, to: z, words: "No statement for " + (a === z ? fmtDate(a) : fmtDate(a) + " to " + fmtDate(z))};
      if (sure === 1 || out.diff) out.gap = g; else out.maybeGap = Object.assign(g, {words: "Possibly no statement for " + g.words.slice(17) + " (unless the earlier statement’s period ends on its last entry)"});
    }
    return out.diff || out.gap || out.maybeGap ? out : null;
  }
  // the pages of a long PDF left unread
  function cutWords(c){ return /^off:/.test(c[2] || "") ? "Claude stopped after page " + c[0] + ": " + bankChargeWhy(c[2].slice(4)) + ". Pages " + (c[0] + 1) + " to " + c[1] + " were not read (nor charged)."
    : c[2] === "credit" ? "The firm's credit ran out after page " + c[0] + ": pages " + (c[0] + 1) + " to " + c[1] + " were not read (nor charged). Add credit, then press With Claude to read the file again."
    : c[2] === "claude" ? "Claude could not read pages " + (c[0] + 1) + " to " + c[1] + " of " + c[1] + ": the entries on them are not here. Press With Claude to read the file again."
    : "Only pages 1 to " + c[0] + " of " + c[1] + " were read: the entries on pages " + (c[0] + 1) + " to " + c[1] + " are not here. Split the PDF and upload the rest."; }
  // an overdraft or cash-credit statement (balances printed without Dr) with a line or two misread: checkBalances odMaybe
  function odWords(n){ return "The balances fit an overdraft or cash-credit account (debit balances printed without “Dr”) but for " + (n === 1 ? "1 line" : n + " lines") + ": if this is such an account, check " + (n === 1 ? "that line" : "those lines") + " against the statement; the lines were left as printed."; }
  return {take, figures, keep, repeat, back, skipped, join, isOpen, isHeld, isRepeat, nearOf, refKey, periodWords, cutWords, odWords};
})();
/* ---------- a statement kept for a client not open now ---------- */
// The statement's lines, record and fingerprints written straight to that client's bank records (read afresh, so
// nothing written there meanwhile is lost); suggested when its page is opened (openStatement). "open": that client's
// page is the one open now (opened again while the file was read), and has it in its list
async function bankFileAway(cid, st, rows, nk, file){
  const [s0, k0] = await Promise.all([BankDB.get("stmts:" + cid), BankDB.get("keys:" + cid)]);
  st.counts = countStates(rows);
  S.files["st:" + st.id] = file; FileStore.put(cid, "st:" + st.id, file); CloudDocs.add(cid, "st:" + st.id, file, "stmt");
  unsentMark("bank", cid + ":" + st.id); unsentMark("bank", cid);   // not sent until that client's page is open (src/js/27)
  await BankDB.set("stmt:" + cid + ":" + st.id, rows);
  await Promise.all([BankDB.set("stmts:" + cid, (s0 || []).filter(x => x.id !== st.id).concat([st])), BankDB.set("keys:" + cid, Object.assign(k0 || {}, nk))]);
  // the same client's page opened afresh meanwhile (the inbox, or X, Y, X): it read the records before this was written,
  // so the statement and its fingerprints go onto it too, or its next save would write the list without them
  // (re-review of the bank audit: the statement left the list, its lines and fingerprints were left behind)
  const nb = B();
  if (nb && nb.cid === cid){
    if (!(nb.stmts || (nb.stmts = [])).some(x => x.id === st.id)) nb.stmts.push(st);
    Object.assign(nb.keys || (nb.keys = {}), nk);
    return "open";
  }
}

// Keep a statement under the client that owns the bank account (it is matched when that client is opened)
async function fileStatementFor(owner, file, hash, parsed, chk, meta, last4){
  const cid = owner.id;
  const acc = (owner.bankAccounts || []).find(a => bankAccIs(a, meta, last4));
  const get = () => Promise.all([BankDB.get("stmts:" + cid), BankDB.get("keys:" + cid)]);
  let [stmts0, keys0] = await get();
  // (next-fix-dup-stmt-1229) what the firm account holds of that client and this browser has not, brought here first
  const got = await bankCloudFresh(cid, stmts0 || []);
  if (await bankHeal(cid, stmts0, keys0) || got) [stmts0, keys0] = await get();
  const stmts = stmts0 || [], keys = keys0 || {};
  // already there (26-Oct-2026: it was read and charged, then refused, and this client's empty page stayed): opened there
  const held = stmts.find(x => x.hash === hash), sid = uid("st");
  // (next-fix-small-1229) in the firm account but its lines still coming (bankCloudFresh): not saved again, as uploadStatements
  const away = !held && ((bankCloudFresh.away || {})[cid] || []).find(x => x.hash === hash);
  if (away){ toast("This statement is already in FinCom" + (away.at ? " (uploaded " + fmtDate(away.at.slice(0, 10)) + ")" : "") + ", under " + owner.name + ". Its lines are still coming from the firm account: open the Bank page again in a minute."); return false; }
  const x = await bankTake(parsed, acc, {cid, keys, stmts}, sid, owner.name, chk, file, hash), {rows, st} = x;
  if (held || (!rows.length && x.top)){ await bankOpenHeld(cid, held ? held.id : x.top, owner.name); return false; }
  const paid = x.rows.length - x.held;
  if (paid > 0 && !(await charge("bank", paid, file.name, paid + " statement lines"))) return null;
  await bankFileAway(cid, st, rows, x.nk, file);
  toast(file.name + " is for " + owner.name + " (account \u00b7\u00b7" + last4 + "), so it was filed there.");
  return true;
}
/* ---------- Claude, the last reader of a statement (next-bank-none-left) ---------- */
// A reading of Claude's is taken only when it adds up: today's running-balance rule (scoreParse), each line with its balance
// (a line without one is held: needBal, checkBalances), and the opening and closing Claude saw printed agreeing with the
// lines (unless pages were left unread). For "With Claude" and the last try alike (readStatement, src/js/21).
function bankClaudeOk(p){
  if (!p || !p.rows || !p.rows.length) return false;
  const meta = Object.assign({}, p.meta), printed = meta.opening != null && meta.closing != null, chk = checkBalances(p.rows.map(r => Object.assign({}, r)), meta);
  return p.rows.length - chk.bad * 3 > 0 && !(printed && !p.cut && chk.summaryOk === false);
}
// a page of a statement: dated lines, (nearly) every one with its running balance; an account number is not enough
function bankClaudeLooks(rows){ return rows.length > 0 && rows.filter(r => r.balance != null).length >= Math.ceil(rows.length * 0.8); }
// can the firm's credit pay for k pages read by Claude, asked without charging (the account as Plan and credit shows it):
// true, false, or null when FinCom cannot tell (not signed in, the account not read yet: then page by page, as charge())
function bankClaudeCovers(k){
  const a = typeof S === "object" && S.account, m = a && Array.isArray(a.modules) && a.modules.find(x => x.code === "bills");
  if (!Cloud.on() || !a || !a.firm || !m) return null;
  if (m.billing === "free" || (a.firm.plan && a.firm.plan.includes && a.firm.plan.includes.bills)) return true;
  return num(a.firm.balance) >= r2(num(m.price) * k);
}
// files Claude read by itself and could not read (by their hash): never a second automatic try ("Try again" says so). A
// credit stop or a reading that broke off is not one: nothing is marked then
const BankClaudeTried = new Map();
// the last try: the first pages decide whether it is a statement (bankClaudeLooks), each page paid once read
async function bankClaudeLast(file, progress, hash, consider, note, diag){
  if (hash && BankClaudeTried.has(hash)){ diag.claudeTried = true; return; }
  try {
    const p = await claudeStatement(file, progress, null, {gate: bankClaudeLooks});
    if (bankClaudeOk(p)) return consider("Claude read the pages (no other reader could)", p);
    note("Claude read the pages: they do not add up", p); Object.assign(diag, {claudeNo: "sum", claudePaid: p.paid});
  } catch (e){
    note("Claude", null, e);
    if (e && /^(no_credit|charge_off)$/.test(e.code)) throw Object.assign({diag}, e);
    Object.assign(diag, {claudeNo: e && e.code === "not_statement" ? "not_statement" : "error", claudePaid: (e && e.paid) || 0, claudePage: e && e.page});
    if (diag.claudeNo !== "not_statement") return;
  }
  if (hash) BankClaudeTried.set(hash, Date.now());
}
// the account's reason for not charging, in plain words (charge.why, src/js/27)
function bankChargeWhy(w){ return w === "module_off" ? "reading with Claude is switched off for your firm" : w === "firm_off" ? "this firm\u2019s account is switched off" : w === "read_only" ? "your FinCom account is read-only until the monthly fee is paid" : "FinCom\u2019s account did not allow the charge"; }
// the words of a statement Claude read and nothing of it was taken (bankErr, src/js/22): the pages charged, and why; ""
// when Claude had no part in it
function bankClaudeWords(err, d){
  const code = err.code || "", paid = num(d.claudePaid || err.paid), pw = "Claude read " + (paid === 1 ? "1 page" : paid + " pages") + " (charged)";
  if (code === "no_credit") return "no other reader could read it" + (paid ? ". " + pw + ", then the firm\u2019s credit ran out: nothing was kept" : ", and the firm\u2019s credit " + (err.after ? "ran out after page " + err.after : "does not cover Claude reading " + (err.pages === 1 ? "1 page" : (err.pages || "its") + " pages")) + ": nothing was read or charged") + ". Ask the administrator to add credit.";
  if (code === "charge_off") return "no other reader could read it" + (paid ? ". " + pw + ", then" : ", and") + " Claude did not read on: " + bankChargeWhy(err.why) + (paid ? ". Nothing was kept." : ".");
  if (d.claudeTried) return "no reader could read it; Claude already tried this file and could not read it. Press With Claude to try once more.";
  if (!d.claudeNo) return "";
  return "no reader could read it. " + (paid ? pw : "Claude") + (d.claudeNo === "not_statement" ? ": it does not look like a bank statement, so nothing more was read."
    : d.claudeNo === "sum" ? ", but its lines do not add up to the running balance, so they were not taken."
    : (paid ? ", then could not" : " could not") + " read page " + (d.claudePage || 1) + ", so nothing was taken.");
}
/* ---------- a line held by the running-balance check, let through by a person (next-bank-amount-checked) ---------- */
// The owner (30-Nov-2026): "bank posting should not be held". One line at a time, from its own details only: a person who
// checked its date, amount and side against the bank's statement presses Amount checked (on: true), or takes it back
// (on: false: held again). What was confirmed is kept on the line (amtOk: date, withdrawal, deposit, who, when) and in its
// history (amtLog); it holds only while those stay the same (bankAmtOkValid, src/js/22). The line is counted apart
// (st.okRows), stays marked, is never posted by auto-posting, and never lets another line through: the line after one
// Claude read without its balance is checked against the balance before it moved by its amount, and held if it does not
// fit (or if that balance is not known).
function bankAmtCheck(id, on){
  const b = B(), st = curStmt(), r = b && st && b.rows.find(x => x.id === id);
  if (!r || ["sent", "intally"].includes(r.state)) return false;
  const at = new Date().toISOString(), by = whoAmI();
  if (on){
    if (r.balOk !== false) return false;
    r.amtOk = {date: r.date, debit: r.debit, credit: r.credit, by, at}; r.balOk = null;
    if (r.why && /running balance|its balance/.test([].concat(r.why).join(" "))) r.why = [];
    st.badRows = Math.max(0, (st.badRows || 0) - 1); st.okRows = (st.okRows || 0) + 1;
    const has = v => v !== null && v !== undefined && v !== "", i = b.rows.indexOf(r), nx = b.rows[i + 1];
    if (!has(r.balance) && nx && has(nx.balance) && nx.balOk !== false && !bankAmtOkValid(nx)){
      let k = i - 1, carry = r2(num(r.credit) - num(r.debit)), known = false;
      for (; k >= 0; k--){ const q = b.rows[k]; if (has(q.balance)){ carry = r2(carry + num(q.balance)); known = true; break; } if (!q.needBal) break; carry = r2(carry + num(q.credit) - num(q.debit)); }
      if (k < 0 && has(st.opening)){ carry = r2(carry + num(st.opening)); known = true; }
      if (!known || Math.abs(r2(carry - num(nx.debit) + num(nx.credit)) - num(nx.balance)) > 0.011){ nx.balOk = false; st.badRows++; }
    }
  } else {
    if (!r.amtOk) return false;
    delete r.amtOk; r.balOk = false;
    st.badRows = (st.badRows || 0) + 1; st.okRows = Math.max(0, (st.okRows || 0) - 1);
  }
  (r.amtLog = r.amtLog || []).push({on: !!on, by, at, date: r.date, debit: r.debit, credit: r.credit});
  st.counts = countStates(b.rows);
  saveBank({rows: true, stmts: true});
  toast(on ? "Amount checked: the line can be posted by a person. It stays marked as checked." : "Not checked: the line is held again.");
  render();
  return true;
}
if (typeof globalThis === "object") Object.assign(globalThis, {BankOverlap, bankFileAway, fileStatementFor, bankClaudeOk, bankClaudeLooks, bankClaudeCovers, BankClaudeTried, bankClaudeLast, bankChargeWhy, bankClaudeWords, bankAmtCheck});
/* @react-lazy: end */
