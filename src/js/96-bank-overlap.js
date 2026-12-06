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
    // (review 8) a file read by today's reader whose earlier reader's reading (readStatement: baseAlt) finds more of its
    // lines already here, by their fingerprints (bankNewRows): a statement uploaded before, read by that reader, uploaded
    // again or overlapping. It is taken as that reader reads it, every line already here skipped as before; read the other
    // way, its lines were added a second time with no mark. Read this statement again puts the earlier one right
    const q = parsed.baseAlt;
    if (q && ctx.stmts.length){
      const live = new Set(ctx.stmts.map(s => s.id)), here = rows => { const o = {}; let n = 0; rows.forEach(r => { const f = [acc.id, r.date, r.debit, r.credit, r.balance === null ? "" : r.balance, normName(r.narr).slice(0, 30)].join("|"), k = o[f] = (o[f] || 0) + 1; if (live.has(ctx.keys[k > 1 ? f + "|" + k : f])) n++; }); return n; };
      if (!q.meta.bank) q.meta.bank = (parsed.meta || {}).bank;
      const qc = checkBalances(q.rows, q.meta);
      if (here(q.rows) > here(parsed.rows)){ q.cut = parsed.cut; q.claudeLast = parsed.claudeLast; parsed = q; chk = qc; }
    }
    const all = parsed.rows, meta = parsed.meta || {};
    const x = bankNewRows(all, acc, ctx.keys, ctx.stmts, sid, name), skipped = all.filter(r => !r.id);
    const dates = all.map(r => r.date).filter(Boolean).sort(), lo = dates[0], hi = dates[dates.length - 1];
    // the earlier lines: the statements holding the skipped lines, and the same account's statements whose dates overlap
    const want = new Set(skipped.map(r => ctx.keys[r.fp]).filter(Boolean));
    ctx.stmts.forEach(s => { if (s.acctId === acc.id && s.from && s.to && !(s.to < lo && days(s.to, lo) > 2) && !(s.from > hi && days(s.from, hi) > 2)) want.add(s.id); });
    const earlier = [], pool = [], lists = [all], near = e => e && e.id && e.date && !bankAside(e) && !(e.date < lo && days(e.date, lo) > 2) && !(e.date > hi && days(e.date, hi) > 2);
    const readOf = new Map();          // (an earlier line: was its statement read as the earlier reader read it, st.baseRead)
    for (const s of ctx.stmts) if (want.has(s.id)){ const l = await rowsOf(ctx.cid, s.id); lists.push(l); l.forEach(e => { earlier.push(e); readOf.set(e, s.baseRead); if (s.acctId === acc.id && near(e)) pool.push(e); }); }
    // (an earlier line a line here is marked a repeat of, still waiting for an answer, is never paired again as a line read
    // otherwise: a third upload set aside a line as the repeat of a line already paired; review 5. Only for that pairing
    // (misread, mirror, flip below), and only while the mark is open: a line kept ("Keep it") or confirmed is matched to its
    // own reading again, as the base matched it: a line was added twice after Keep it, review 6)
    const paired = new Set(earlier.filter(e => e && e.rep && e.rep.ofId && !e.rep.gone && !e.rep.ok).map(e => e.rep.ofId));
    many = manyOf(lists); own = String(acc.acct || "").replace(/\D/g, "").replace(/^0+/, "");
    const byFp = new Map(), used = new Set(), dupIds = [];
    earlier.forEach(e => { if (e && e.fp && !byFp.has(e.fp)) byFp.set(e.fp, e); });
    skipped.forEach(r => { const e = byFp.get(r.fp); if (e && !used.has(e)){ used.add(e); dupIds.push(e.id); } });
    // near-matches only among the same account's lines (pool): an earlier statement of another account is never compared
    // a held line stays among the lines (in its place, ignored, marked): its own state says it is held (bankAside)
    const held = [], rows = [];
    let weak = 0, crossN = 0;
    const ms = x.rows.map(r => { const m = nearOf(r, pool, used); if (m) used.add(m.e); return m; });
    // (review 9) a line the earlier reader reads, in this very file, as a line already here (a statement uploaded before,
    // read by that reader: the same fingerprint, or the same date, amount and balance or reference: nearOf, as the base
    // matched it), which today's reading reads otherwise: the same line, already here. The base skipped it or held it
    // aside; set aside here too, never added a second time unmarked. This file's lines and that reader's are paired by
    // their date and the balance after them, in the file's order, only where both readings have as many of them (else
    // the rules below, on their own evidence)
    if (q && q !== parsed && !meta.baseRead){
      const live = new Set(ctx.stmts.map(s => s.id)), cnt = {}, G = new Map(), gk = r => r.date + "|" + Math.abs(r2(num(r.balance))), uq = new Set(), was = new Map();
      q.rows.forEach(b => { const f = [acc.id, b.date, b.debit, b.credit, b.balance === null ? "" : b.balance, normName(b.narr).slice(0, 30)].join("|"), k = cnt[f] = (cnt[f] || 0) + 1, fp = k > 1 ? f + "|" + k : f, e = live.has(ctx.keys[fp]) ? byFp.get(fp) : null; if (e){ was.set(b, e); uq.add(e); } });
      q.rows.forEach(b => { if (was.has(b)) return; const m = nearOf(b, pool, uq); if (m){ uq.add(m.e); if (m.kind === "strong") was.set(b, m.e); } });
      q.rows.forEach(b => { if (!hasBal(b)) return; if (!G.has(gk(b))) G.set(gk(b), {q: [], t: []}); G.get(gk(b)).q.push(was.get(b) || null); });
      all.forEach(r => { const g = hasBal(r) && G.get(gk(r)); if (g) g.t.push(r); });
      G.forEach(g => { if (g.q.length === g.t.length) g.t.forEach((r, k) => {
        const e = g.q[k], i = r.id ? x.rows.indexOf(r) : -1;
        if (i < 0 || ms[i] || !e || used.has(e) || !pool.includes(e)) return;
        used.add(e); ms[i] = {e, kind: "strong", cross: true, why: "same date and balance after it as an entry already here, read " + (Math.abs(amtOf(r) - amtOf(e)) <= 0.005 ? "on the other side" : "with another amount")};
      }); });
    }
    // (review of 04-Dec-2026) then, only for a line still unmatched: the same date and balance after it as a line here still
    // unmatched that shows it was misread (held, a gap, worked out from the balances, turned round, corrected, a "+X"
    // in its narration): the same line read otherwise, held for a person. In doubt the line is added (a possible repeat
    // the duplicate finder shows beats an entry missing in silence)
    // (the amount a "+" statement's line printed, kept in its narration by a reader that read another number as the amount)
    const plusAmt = e => { const m = /(?:^|\s)\+\s?([\d,]+\.\d{2})(?=\s|$)/.exec(e.narr || ""); return m ? r2(num(m[1].replace(/,/g, ""))) : null; };
    // (evidence only when the earlier line was read with another amount and its narration prints this line's: the same
    // amount printed on both says nothing, two real lines can share it)
    // (review 9: any "+X" its narration prints, not only the first: a narration with a "+X" of its own before the amount's)
    const plusIs = (e, r) => Math.abs(amtOf(e) - amtOf(r)) > 0.005 && ((e.narr || "").match(/(?:^|\s)\+\s?[\d,]+\.\d{2}(?=\s|$)/g) || []).some(t => Math.abs(r2(num(t.replace(/[\s+,]/g, ""))) - amtOf(r)) <= 0.005);
    const misread = e => e.balOk === false || e.gap || e.repaired || e.fixedDir || e.amtFix || /(^|\s)\+\s?[\d,]+\.\d{2}(?=\s|$)/.test(e.narr || "");
    // (review 3) only when this is the one new line of that date and balance and the misread line the one line here still
    // unmatched of them: with two of either, which is which cannot be told (a line left out of the earlier reading, its
    // balance the same as a misread one's, was set aside while the misread line's own reading was added): all added
    const same = (a, e) => a.date === e.date && hasBal(a) && hasBal(e) && Math.abs(num(a.balance) - num(e.balance)) <= 0.01;
    // (review 4) and only on evidence that both files hold the same lines up to it: the line before it in this file is the
    // line before the misread one in its statement (matched as the same line). A file that starts with it (a statement
    // starting mid-day), or whose line before it is not matched, holds nothing aside: the line is added (a real line of a
    // day whose balance came back to the same figure was set aside)
    const inDate = l => l.length > 1 && l[0].date > l[l.length - 1].date ? l.slice().reverse() : l;
    const fileRows = inDate(all), listOf = new Map(); lists.slice(1).forEach(l => { const L = inDate(l); L.forEach((e, k) => listOf.set(e, {L, k})); });
    const matchOf = q => { if (!q) return null; if (!q.id) return byFp.get(q.fp) || null; const k = x.rows.indexOf(q); return k >= 0 && ms[k] ? ms[k].e : null; };
    const sameBefore = (r, e) => { const k = fileRows.indexOf(r), w = listOf.get(e); if (k < 1 || !w || w.k < 1) return false; const m = matchOf(fileRows[k - 1]); return !!m && m === w.L[w.k - 1]; };
    // (review 7: or the line after it, for the evidence a line read on the other side needs below)
    const sameAfter = (r, e) => { const k = fileRows.indexOf(r), w = listOf.get(e); if (k < 0 || k + 1 >= fileRows.length || !w || w.k + 1 >= w.L.length) return false; const m = matchOf(fileRows[k + 1]); return !!m && m === w.L[w.k + 1]; };
    // (check round 1 of 06-Dec-2026) the first line of a statement the earlier reader read: no balance before it proves its
    // amount or side (that reader misread it in silence), so a line of this file with its date and balance is taken for it
    const firstOf = e => { const w = listOf.get(e); return !!w && w.k === 0 && readOf.get(e) !== false; };
    // two lines that each print a reference, the two not the same: two entries, never one read two ways (a real line of
    // a day whose balance came back was set aside as the repeat of another line; it is added, as the base added it)
    // (a reference: a number of five digits or more in its reference or narration, never part of an amount)
    const refNums = r => (" " + (r.ref || "") + " " + (r.narr || "")).replace(/[+-]?\d[\d,]*\.\d{2}(?!\d)/g, " ").match(/\d{5,}/g) || [];
    // (and their narrations, the references and amounts aside, are not the same words: the same words with another
    // reference are one line whose reference was read otherwise)
    const words = r => (r.narr || "").toUpperCase().replace(/[+-]?\d[\d,]*\.\d{2}(?!\d)/g, " ").replace(/\S*\d{5,}\S*/g, " ").replace(/[^A-Z0-9]+/g, " ").trim();
    const otherRef = (r, e) => { const a = refNums(r), b = refNums(e); return !!a.length && !!b.length && !a.some(y => b.includes(y)) && words(r) !== words(e); };
    // and never when the two files' own order says they are two lines: a line of that day and of this amount (the entry
    // that took it back) after this one here is, there, a line before the other one, or the other way round: the day's
    // balance came back to the same figure
    const crossed = (r, e) => { const k = fileRows.indexOf(r), w = listOf.get(e); if (k < 0 || !w) return false;
      for (const d of [1, -1]) for (let j = k + d; j >= 0 && j < fileRows.length && fileRows[j].date === r.date; j += d){ const m = Math.abs(amtOf(fileRows[j]) - amtOf(r)) <= 0.005 && matchOf(fileRows[j]), v = m && listOf.get(m); if (v && v.L === w.L && (d > 0 ? v.k < w.k : v.k > w.k)) return true; }
      return false; };
    // (a neighbour of this line's date and amount, matched otherwise than as the very same reading: a day whose balance
    // came back prints such a line twice, so it does not show the two files hold the same lines here)
    const backAt = (r, t) => !!t && !!t.id && t.date === r.date && Math.abs(amtOf(t) - amtOf(r)) <= 0.005;
    const nextTo = (r, e) => { const k = fileRows.indexOf(r); return (sameBefore(r, e) && !backAt(r, fileRows[k - 1])) || (sameAfter(r, e) && !backAt(r, fileRows[k + 1])); };
    // (the earlier line's narration prints amounts, "+X", none of them this line's: its own amount is one of those, another line)
    const plusNot = (e, r) => { const t = (e.narr || "").match(/(?:^|\s)\+\s?[\d,]+\.\d{2}(?=\s|$)/g) || []; return t.length > 0 && !t.some(y => Math.abs(r2(num(y.replace(/[\s+,]/g, ""))) - amtOf(r)) <= 0.005)
      // (unless another line there of that date and balance prints it: which of the two is which a match may have swapped)
      && !pool.some(y => y !== e && absSame(y, e) && plusIs(y, r)); };
    // (the two files do not run alike there: on a side where both have a line beside them, neither of those lines has its
    // date and balance in the other file, and no line beside them pairs: one file ends where the other begins)
    const place = (t, L) => L.some(y => absSame(y, t));
    const apart = (r, e, T, between) => { const k = fileRows.indexOf(r), w = listOf.get(e); if (k < 0 || !w || beside(r, e, T)) return false;
      // (or the line beside this one is there too, with lines between it and the other that this file does not have,
      // or the other way round: this line is not in that place)
      const gap = (A, i, B, j, d) => { const q = A[i + d]; if (!q) return false; let m = -1; for (let n = j + d; n >= 0 && n < B.length && m < 0 && Math.abs(n - j) <= 6; n += d) if (absSame(B[n], q)) m = n;
        return m >= 0 && Math.abs(m - j) > 1 && B.slice(Math.min(m, j) + 1, Math.max(m, j)).every(y => !place(y, A)); };
      return [1, -1].some(d => { const q = fileRows[k + d], y = w.L[w.k + d]; return (!between && !!q && !!y && !place(y, fileRows) && !place(q, w.L)) || gap(fileRows, k, w.L, w.k, d) || gap(w.L, w.k, fileRows, k, d); }); };
    // (a line beside this one pairs with the line beside the other: T, a trial of the pairing; or matched already; or the
    // two have the same date and balance, its sign aside)
    const beside = (r, e, T) => { const k = fileRows.indexOf(r), w = listOf.get(e); return !!w && [1, -1].some(d => { const t = fileRows[k + d], y = w.L[w.k + d], m = t && (T.get(t) || matchOf(t)); return !!t && !!y && (m === y || absSame(t, y)); }); };
    // (review 7) the same date and balance after it, its sign aside, as a line here of a statement read the other way (one
    // as the earlier reader read it, meta.baseRead, the other not), or a line whose narration prints this one's amount
    // ("+X", either way round): the same line, one reading of it misread; held aside, never added a second time unmarked
    // nor marked to check (one of each only)
    const AGAIN = ": one of the two was misread (More \u203a Read this statement again on the earlier statement puts it right)";
    const WAY = "same date and balance after it as a line already here read another way: check whether it is the same entry";
    const absSame = (a, e) => a.date === e.date && hasBal(a) && hasBal(e) && Math.abs(Math.abs(num(a.balance)) - Math.abs(num(e.balance))) <= 0.01;
    // (review 8: a statement uploaded before baseRead was kept was read by the earlier reader; and read two ways is no
    // evidence alone: the same amount too. A day whose balance came back to the same figure, split between two uploads,
    // lost a real line set aside as the other's repeat; another amount is for the rules below, on their evidence)
    const other = e => (readOf.get(e) !== false) !== !!meta.baseRead;
    const twoWays = (r, e) => other(e) && Math.abs(amtOf(r) - amtOf(e)) <= 0.005;
    // (check round 1 of 06-Dec-2026: first as a trial, to know which lines pair beside one another: two lines that print
    // different references are one line only where a line beside them pairs with the line beside the other, the two
    // files running alike there)
    // (and the lines read on the other side, their amount the same, before those paired by a "+X": on a day whose balance
    // came back, the pair that the files' order then contradicts is the "+X" one)
    const trial = {used: new Set(used), of: new Map()};
    x.rows.forEach((r, i) => {
      if (ms[i] || !hasBal(r)) return;
      // (a line already paired with an open mark too, its amount this one's: its other reading set aside, this one with it)
      const es = pool.filter(e => !trial.used.has(e) && (!paired.has(e.id) || Math.abs(amtOf(r) - amtOf(e)) <= 0.005) && absSame(r, e) && (twoWays(r, e) || plusIs(e, r) || plusIs(r, e)));
      if (es.length !== 1 || x.rows.filter(q => absSame(q, r)).length !== 1 || pool.filter(e => !trial.used.has(e) && absSame(r, e)).length !== 1) return;
      trial.used.add(es[0]); trial.of.set(r, es[0]);
    });
    [false, true].forEach(plusOnly => trial.of.forEach((e, r) => {
      // (this statement the one read as before: the earlier line stands, this copy is set aside, nothing to choose; the
      // earlier one read so: Read again on it puts it right)
      const i = x.rows.indexOf(r), amt = Math.abs(amtOf(r) - amtOf(e)) <= 0.005;
      if (amt === plusOnly || ms[i] || used.has(e) || crossed(r, e)) return;
      // (another reference and other words, and no line beside them pairing: two entries, added as the base added them)
      if (otherRef(r, e) && !beside(r, e, trial.of)) return;
      // (paired by a "+X" only, another amount read: not where the two files do not run alike there)
      if (!amt && apart(r, e, trial.of)) return;
      used.add(e); ms[i] = {e, kind: "strong", cross: !!meta.baseRead && other(e), why: "same date and balance after it as an entry already here, read " + (amt ? "on the other side" : "with another amount") + (other(e) && !meta.baseRead ? AGAIN : "")};
    }));
    x.rows.forEach((r, i) => {
      if (ms[i] || !hasBal(r)) return;
      const es = pool.filter(e => !used.has(e) && !paired.has(e.id) && same(r, e) && !sameAmt(r, e) && misread(e));
      if (es.length !== 1 || x.rows.filter(q => same(q, r)).length !== 1 || pool.filter(e => !used.has(e) && same(r, e)).length !== 1) return;
      // (review 6: with no such evidence, nor the same reference, nor this amount printed in its narration ("+X"), the line
      // is added unmarked, as the base added it: a real line was marked a possible repeat and not posted until confirmed)
      const e = es[0], rr = refsOf(r); if (!sameBefore(r, e) && !refsOf(e).some(y => rr.includes(y)) && !plusIs(e, r)) return;
      // (nor on a "+X" alone where the two files do not run alike there)
      if (crossed(r, e) || plusNot(e, r) || (!sameBefore(r, e) && (otherRef(r, e) || (!refsOf(e).some(y => rr.includes(y)) && apart(r, e, trial.of, true))))) return;
      used.add(e); ms[i] = {e, kind: "strong", why: "same date and balance after it as a line already here that was read with another amount: one of the two was misread"};
    });
    // (review 4) the same date and amount as a line here, its balance the other way round (a balance printed without its
    // sign, taken in credit by the earlier reading and as an overdraft now, its side with it or not): the same line read
    // the other way round, one of each only; held aside for a person, never added as a second copy
    // (review 5) only when the earlier line shows it was misread, or was read in credit where this file reads an overdraft
    // (a balance printed without its sign), and both files hold the same line before it: an account crossing zero within a
    // day prints a real line with the mirror of another's balance. Else added, marked a possible repeat to check.
    // (review 5) and the same date, amount and balance as a line here read on the other side (a fresh download of a
    // statement read before, one of its lines then read the other way round): the same line, held aside or marked, never
    // added unmarked; the earlier statement is the one to read again
    // (review 6: and an earlier line read with another amount whose narration prints this one, "+14,161.66": the base read
    // a "+" statement's deposit so, its balance in credit; uploaded again, read right, it was added a second time)
    const mirror = (a, e) => a.date === e.date && hasBal(a) && hasBal(e) && Math.abs(num(a.balance)) > 0.01 && Math.abs(num(a.balance) + num(e.balance)) <= 0.01 && (Math.abs(amtOf(a) - amtOf(e)) <= 0.005 || (misread(e) && plusAmt(e) !== null && Math.abs(plusAmt(e) - amtOf(a)) <= 0.005));
    const flip = (a, e) => same(a, e) && Math.abs(amtOf(a) - amtOf(e)) <= 0.005 && !!num(a.debit) !== !!num(e.debit);
    // (a single mirrored pair, the earlier line not misread: an account crossing zero within a day, two real lines, added
    // as the base added them; a re-reading of an overdraft read in credit before mirrors many lines)
    // (check round 1 of 06-Dec-2026) the same date, amount and side as a line of a statement the earlier reader read, only
    // the balance's sign the other way: that reader read an overdraft printed without its sign in credit. Marked a
    // possible repeat to check, never added a second time unmarked
    // (not two lines that print other references and other words: two entries of a day whose balance came back)
    const signOnly = (r, e) => !meta.baseRead && readOf.get(e) !== false && sameAmt(r, e) && !otherRef(r, e);
    const nMir = x.rows.filter(q => hasBal(q) && pool.some(e => mirror(q, e))).length; let mirSure = 0;
    // (the mirrored balance first, its side the same, then the other side: a line left out of the earlier reading whose
    // balance is a misread line's is never taken for it while that line's own reading is in this file)
    for (const [rel, why] of [[mirror, "same date and amount as a line already here, its balance read the other way round (above or below zero)"], [flip, "same date, amount and balance after it as a line already here read on the other side"]]) x.rows.forEach((r, i) => {
      if (ms[i] || !hasBal(r)) return;
      const es = pool.filter(e => !used.has(e) && !paired.has(e.id) && rel(r, e) && (rel !== mirror || misread(e) || nMir > 1 || signOnly(r, e)));
      if (es.length !== 1 || x.rows.filter((q, k) => !ms[k] && (mirror(q, es[0]) || flip(q, es[0]))).length !== 1) return;
      // (or the earlier line's narration prints this line's amount: the same line, its amount misread then)
      const e = es[0], sure = (sameBefore(r, e) && (rel === flip || misread(e) || (num(e.balance) > 0 && num(r.balance) < 0))) || (rel === mirror && misread(e) && plusIs(e, r));
      // (review 7: with no evidence, the line before or after it matched, the same reference or "+X", it is added unmarked, as the base
      // added it, as for a line read with another amount above)
      // (or this file already shown to read the earlier one's lines the other way round: a line here paired so for sure)
      // (review 8: for a balance read the other way round, the line before or after it matched is no evidence: a real line
      // was marked a possible repeat where the base added it; for a line on the other side, its balance the same, it is)
      // (review 9: a file shown to read the earlier lines the other way round counts only for a line read so too, in
      // credit there and overdrawn here. And the line after it matched does not count where this file starts with the line,
      // the earlier statement, read by today's reader as well, has lines before that one: a file that starts beside a line
      // of the same amount and balance on the other side, the day crossing zero, holds another line; two readings by one
      // reader do not differ. Added unmarked, as the base added it)
      const w0 = listOf.get(e), startsAt = fileRows.indexOf(r) === 0 && !!w0 && w0.k > 0 && readOf.get(e) === false;
      if (!sure && !(rel === mirror && signOnly(r, e)) && !(rel === mirror && mirSure && num(e.balance) > 0 && num(r.balance) < 0) && !(rel === flip && (sameBefore(r, e) || (!startsAt && sameAfter(r, e)))) && !refsOf(e).some(y => refsOf(r).includes(y)) && !plusIs(e, r)) return;
      if (crossed(r, e)) return;
      if (sure && rel === mirror) mirSure++;
      used.add(e); ms[i] = {e, kind: sure ? "strong" : "weak", why: why + (sure ? AGAIN : ": check whether it is the same entry")};
    });
    // (review 9) last, a line still unmatched with the same date and balance after it as a line here still unmatched, of a
    // statement the earlier reader read (that reader misread it, held or in silence: its first line, a "+X" taken for the
    // amount, an overdraft read in credit: the balance's sign aside), as many of each, taken in order, and this file shown to hold that line's place: the line before or
    // after it here is the line before or after that one there, or lines matched on both sides of the two (on one side, the
    // file starting or ending with this line). The same line:
    // marked a possible repeat to check, never added unmarked beside the earlier reading. With no such evidence (a file
    // that starts or ends mid-day beside it) it is added unmarked, as the base added it
    if (!meta.baseRead){
      const at = new Map(); fileRows.forEach((t, k) => { const m = matchOf(t); if (m && !at.has(m)) at.set(m, k); });
      const around = (r, e) => { const k = fileRows.indexOf(r), w = listOf.get(e); if (!w) return false; const lo = w.L.slice(0, w.k).some(y => at.get(y) < k && !backAt(r, fileRows[at.get(y)])), hi = w.L.slice(w.k + 1).some(y => at.get(y) > k && !backAt(r, fileRows[at.get(y)])); return (lo || hi) && (lo || !k) && (hi || k === fileRows.length - 1); };
      const G = new Map(), gk = r => r.date + "|" + Math.abs(r2(num(r.balance))), g = r => G.get(gk(r)) || G.set(gk(r), {t: [], e: []}).get(gk(r));
      fileRows.forEach(r => { const i = r.id ? x.rows.indexOf(r) : -1; if (i >= 0 && !ms[i] && hasBal(r)) g(r).t.push(r); });
      lists.slice(1).forEach(l => inDate(l).forEach(e => { if (pool.includes(e) && !used.has(e) && !paired.has(e.id) && readOf.get(e) !== false && hasBal(e)) g(e).e.push(e); }));
      // (two lines here of that date and balance, one there, whose narration prints the amount of one of them only, "+X":
      // that one is its other reading)
      G.forEach(o => { if (o.t.length > o.e.length && o.e.length === 1){ const e = o.e[0], t = o.t.filter(r => plusIs(e, r)); if (t.length === 1 && misread(e)) o.t = t; } });
      G.forEach(o => { if (o.t.length && o.t.length === o.e.length) o.t.forEach((r, k) => {
        // (check round 1 of 06-Dec-2026: only beside a line that shows it was misread, or the first line of its statement,
        // which needs no line around it; a line read right there and one here of the same balance are two lines of a day
        // whose balance came back: added unmarked, as the base added it)
        // (or its twin there, the same date, amount and balance, shows it and was matched to another line here of them:
        // which of the two is which the match did not tell)
        const e = o.e[k], looks = misread(e) || pool.some(y => y !== e && used.has(y) && same(y, e) && sameAmt(y, e) && misread(y));
        if (!firstOf(e) && !(looks && (nextTo(r, e) || around(r, e)))) return;
        if (crossed(r, e) || plusNot(e, r)) return;
        used.add(e); ms[x.rows.indexOf(r)] = {e, kind: "weak", why: WAY};
      }); });
    }
    x.rows.forEach((r, i) => {
      const m = ms[i];
      if (m && m.kind === "strong"){ held.push(Object.assign(r, {state: "ignored", rep: {kind: "strong", of: m.e.date, ofId: m.e.id, why: m.why}})); if (m.cross) crossN++; return; }
      // (ofAmt: the earlier line's amount where it is not this line's, for the words on the line: app/src/parts/bank/Overlap.jsx)
      if (m){ r.rep = {kind: "weak", of: m.e.date, ofId: m.e.id, why: m.why}; if (Math.abs(amtOf(r) - amtOf(m.e)) > 0.005) r.rep.ofAmt = amtOf(m.e); weak++; }
      rows.push(r);
    });
    many = new Set(); own = "";
    const cut = rows.length !== all.length, f = figures(rows.length ? rows : held, all, meta);
    const st = {id: sid, fileName: file.name, hash, bank: acc.bank, acctId: acc.id, acct: meta.acct || "", ifsc: meta.ifsc || "",
      from: f.from || meta.from, to: f.to || meta.to, fileFrom: meta.from || lo, fileTo: meta.to || hi, n: rows.length, dupRows: x.dupRows,
      // the period the statement prints (both ends), not only its lines' dates: only then is a gap to the next one sure (join)
      printed: !!(meta.from && meta.to), baseRead: !!meta.baseRead,
      badRows: chk.bad, askRows: askOf(x.rows), okRows: chk.okRows || 0, gapRows: chk.gaps || 0, fixedRows: chk.fixed, source: parsed.source, method: parsed.method || "", uploadedAt: new Date().toISOString()};
    Object.assign(st, cut ? {opening: rows.length ? f.opening : undefined, closing: rows.length ? f.closing : undefined, totDr: rows.length ? f.totDr : 0, totCr: rows.length ? f.totCr : 0, summaryOk: rows.length ? f.summaryOk : null}
      : {opening: meta.opening, closing: meta.closing, totDr: chk.totDr, totCr: chk.totCr, summaryOk: chk.summaryOk});
    // the opening and closing the statement prints (a page missing from the file is said: stmtMissing, src/js/22-bank-guards.js)
    // (not when lines are set aside as repeats: the printed figures are then the file's, not its own lines')
    if (!cut && meta.printedOpening !== undefined) st.printedOpening = meta.printedOpening;
    if (!cut && meta.printedClosing !== undefined) st.printedClosing = meta.printedClosing;
    if (!cut && meta.printedClosingLabel) st.printedClosingLabel = meta.printedClosingLabel;
    stmtRefigure(st, x.rows);
    if (dupIds.length) st.dupIds = dupIds;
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
    const ask = held.length - crossN;
    if (crossN) say += " " + (crossN === 1 ? "1 entry was" : crossN + " entries were") + " already here, read another way: set aside, not added again (Keep it in the list adds one back if it is not the same).";
    if (ask) say += " " + (ask === 1 ? "1 entry is" : ask + " entries are") + " held aside as a repeat of an earlier entry: choose Keep it or It’s a repeat.";
    if (weak) say += " " + (weak === 1 ? "1 entry is" : weak + " entries are") + " marked Possible repeat — check: not posted until you confirm.";
    if (x.dupRows && chk.bad) say += " " + chk.bad + " failing the balance check.";
    if (st.cut) say += " " + cutWords(st.cut);
    if (chk.odMaybe) say += " " + odWords(chk.odMaybe);
    // rows: every line of the statement, held ones too (in the file's order); held: how many are held
    return {rows: x.rows, held: held.length, nk: x.nk, top: x.top, st, say};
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
    st.n = rows.length;
    if (rows.length){ st.from = f.from; st.to = f.to; if (f.opening !== undefined) st.opening = f.opening; if (f.closing !== undefined) st.closing = f.closing; }
    // the totals and the check from the lines, a set-aside line between two of its own counted (stmtRefigure, src/js/22-bank-guards.js)
    if (all.some(r => bankAside(r))){ delete st.printedOpening; delete st.printedClosing; }   // the file's figures, not its own lines'
    stmtRefigure(st, all);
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
    if (isOpen(r)){ r.rep = Object.assign({}, r.rep, {ok: true, at: now()}); delete r.rep.gone; return done(st, b, "Kept: this entry is not a repeat, and can be posted."); }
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
    done(st, b, "Kept aside as a repeat of the entry of " + fmtDate(r.rep.of) + ". Bring it back from the list of repeats at any time.");
  }
  // "Bring back": a repeat kept aside is held again, to choose
  function back(id){
    const b = B(), st = stOf(); if (!b || !st) return;
    const r = b.rows.find(x => x.id === id);
    if (!isRepeat(r)) return;
    r.rep = {kind: "strong", of: r.rep.of, ofId: r.rep.ofId, why: r.rep.why};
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
  if (await bankHeal(cid, stmts0, keys0)) [stmts0, keys0] = await get();
  const stmts = stmts0 || [], keys = keys0 || {};
  // already there (26-Oct-2026: it was read and charged, then refused, and this client's empty page stayed): opened there
  const held = stmts.find(x => x.hash === hash), sid = uid("st");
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
  // (an opening or closing Claude saw printed that the lines do not reach stays the statement's: summaryOk false)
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
    st.badRows = Math.max(0, (st.badRows || 0) - 1); st.okRows = (st.okRows || 0) + 1; st.askRows = askOf(b.rows);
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
    st.badRows = (st.badRows || 0) + 1; st.okRows = Math.max(0, (st.okRows || 0) - 1); st.askRows = askOf(b.rows);
  }
  (r.amtLog = r.amtLog || []).push({on: !!on, by, at, date: r.date, debit: r.debit, credit: r.credit});
  st.counts = countStates(b.rows);
  saveBank({rows: true, stmts: true});
  toast(on ? "Amount checked: the line can be posted by a person. It stays marked as checked." : "Not checked: the line is held again.");
  render();
  return true;
}
/* ---------- a line whose side the statement does not show (sideAsk): a person answers Paid out or Received (review 5) ---------- */
// The line takes that side (its type worked out again, its ledger kept as a suggestion), is no longer asked, and is checked
// with the rest; a side the person gave is never turned round (dirSure). A statement whose every line reads two ways (its
// balance printed without a sign, crossing zero: ambAsk) is answered once: overdrawn at its start or not, every such line
// then follows the balance from there.
function bankSideSet(r, side){
  const amt = num(r.debit) || num(r.credit), turn = (side === "dr") !== !!num(r.debit);
  if (turn){ r.debit = side === "dr" ? amt : 0; r.credit = side === "cr" ? amt : 0; if (r.ledger) r.userSet = false; r.vtype = r.ledger && typeof vtypeFor === "function" ? vtypeFor(r, r.ledger) : side === "dr" ? "Payment" : "Receipt"; }
  if (r.ambAsk) r.ambWas = true;
  delete r.sideAsk; delete r.unsure; delete r.ambAsk; delete r.fixedDir; r.dirSure = true;
  return turn;
}
// (opening: the one printed, else the one kept, unless it was worked out from the first line as guessed: then none)
function bankSideDone(b, st, said, opening){
  const chk = checkBalances(b.rows, {opening, closing: st.closing});
  st.badRows = chk.bad; st.askRows = askOf(b.rows); st.okRows = chk.okRows || 0; st.fixedRows = chk.fixed;
  stmtRefigure(st, b.rows); st.counts = countStates(b.rows);
  saveBank({rows: true, stmts: true}); toast(said + (chk.bad ? " " + chk.bad + (chk.bad === 1 ? " line still does" : " lines still do") + " not follow the running balance." : "")); render();
}
function bankSideAnswer(id, side){
  const b = B(), st = curStmt(), r = b && st && b.rows.find(x => x.id === id);
  if (!r || !r.sideAsk || ["sent", "intally"].includes(r.state)) return false;
  (r.sideLog = r.sideLog || []).push({side, by: whoAmI(), at: new Date().toISOString()});
  const amb = !!r.ambAsk;
  bankSideSet(r, side);
  // (review 6) a line of a statement whose every line reads two ways: the lines still asked set from the answers given,
  // once only one way fits every balance (ambResolve)
  const n = amb ? ambResolve(b, st) : 0, R = ambRows(b)[0], pr = st.printedOpening;
  bankSideDone(b, st, (side === "dr" ? "Marked as money paid out." : "Marked as money received.") + (n ? " " + (n === 1 ? "1 more line" : n + " more lines") + " set from the answers given." : ""), has0(pr) ? pr : R === r && !n ? undefined : st.opening);
  return true;
}
function has0(v){ return v !== null && v !== undefined && v !== ""; }
// the statement's lines oldest first
function ambRows(b){ return b.rows.length > 1 && b.rows[0].date > b.rows[b.rows.length - 1].date ? b.rows.slice().reverse() : b.rows; }
// A statement whose balance is printed without a sign and reads two ways (ambAsk): from each balance the first such line
// can follow from (the line before it, the opening printed, else its own balance worked back both ways), signed as the
// person said ("overdrawn at the start" or not: st.ambStart), each line in turn takes the one side and sign that follow from
// the balance before it, a side a person gave being kept (ambWas). A start that leaves a line with no way, or two, is
// dropped. When the starts left all give the same lines, those lines are set (their balances signed); else nothing is
// set and the lines stay asked, never set from a guess (review 6: the first line's guessed side gave every line the
// wrong side). Returns how many lines were set.
function ambResolve(b, st){
  const R = ambRows(b), on = r => r.ambAsk || r.ambWas, i0 = R.findIndex(on); if (i0 < 0) return 0;
  const f = R[i0], q = R[i0 - 1], a0 = num(f.debit) || num(f.credit), B1 = Math.abs(num(f.balance)), over = st.ambStart === "over";
  // (check round 1 of 06-Dec-2026) lines printed without a balance of their own (a balance once a day): a run of them up to
  // the next printed balance is taken whole, as read or every side the other way round, whichever reaches that balance;
  // the first lines, none before them: the starts worked back through them from the first balance printed, both ways
  const sideOf = x => num(x.debit) ? "dr" : "cr", amtOf = x => num(x.debit) || num(x.credit), kept = x => !!x.ambWas && !x.sideAsk;
  const net = (run, flip) => r2(run.reduce((t, x) => t + ((sideOf(x) === "cr") !== flip ? amtOf(x) : -amtOf(x)), 0));
  const runAt = i => { let j = i; while (j < R.length && on(R[j]) && !has0(R[j].balance)) j++; return R.slice(i, j); };
  const lead = runAt(i0), fb = R[i0 + lead.length], Bf = lead.length && fb && on(fb) && has0(fb.balance) ? Math.abs(num(fb.balance)) : null, both = lead.concat(fb || []);
  const starts = q && has0(q.balance) ? [num(q.balance)] : has0(st.printedOpening) && st.ambStart ? [(over ? -1 : 1) * Math.abs(num(st.printedOpening))]
    : has0(f.balance) ? [r2(B1 + a0), r2(B1 - a0), r2(-B1 + a0), r2(-B1 - a0)].filter((v, k, all) => all.indexOf(v) === k && (!st.ambStart || (over ? v < 0 : v >= 0)))
    : Bf !== null ? [r2(Bf - net(both, false)), r2(Bf - net(both, true)), r2(-Bf - net(both, false)), r2(-Bf - net(both, true))].filter((v, k, all) => all.indexOf(v) === k && (!st.ambStart || (over ? v < 0 : v >= 0))) : [];
  const chain = p0 => {
    let p = p0; const set = [];
    for (let i = i0; i < R.length; i++){
      const r = R[i], a = num(r.debit) || num(r.credit);
      if (!on(r)){ p = has0(r.balance) ? num(r.balance) : r2(p - num(r.debit) + num(r.credit)); continue; }
      if (!has0(r.balance)){
        const run = runAt(i), T = R[i + run.length], way = fl => set.length && set.every(x => (x.d !== sideOf(x.r)) === fl);
        const fits = fl => { if (run.some(x => kept(x)) && fl) return false; const p2 = r2(p + net(run, fl));
          // (the statement's last lines, no balance under them: as the lines before them were set)
          if (!T) return way(fl);
          if (!has0(T.balance)) return false;
          if (!on(T)) return Math.abs(r2(p2 - num(T.debit) + num(T.credit)) - num(T.balance)) <= 0.011;
          const aT = amtOf(T), BT = Math.abs(num(T.balance)); return [BT, -BT].some(c => Math.abs(r2(p2 - aT) - c) <= 0.011 || Math.abs(r2(p2 + aT) - c) <= 0.011); };
        let ok = [false, true].filter(fits); if (ok.length === 2) ok = ok.filter(way);
        if (ok.length !== 1) return null;
        run.forEach(x => set.push({r: x, d: (sideOf(x) === "cr") !== ok[0] ? "cr" : "dr", v: null})); p = r2(p + net(run, ok[0])); i += run.length - 1; continue;
      }
      const B0 = Math.abs(num(r.balance)), said = r.ambWas && !r.sideAsk ? (num(r.debit) ? "dr" : "cr") : "", opt = [];
      [B0, -B0].forEach(c => { if (Math.abs(r2(p - a) - c) <= 0.011) opt.push({d: "dr", v: c}); if (Math.abs(r2(p + a) - c) <= 0.011) opt.push({d: "cr", v: c}); });
      const o = opt.filter(x => !said || x.d === said);
      if (!o.length || o.some(x => x.d !== o[0].d || x.v !== o[0].v)) return null;
      set.push({r, d: o[0].d, v: o[0].v}); p = o[0].v;
    }
    return {p0, set};
  };
  const ways = starts.map(chain).filter(Boolean), keys = new Set(ways.map(w => w.set.map(x => x.d + x.v).join("|")));
  if (keys.size !== 1) return 0;
  const w = ways[0], at = new Date().toISOString(); let n = 0;
  w.set.forEach(({r, d, v}) => { if (r.sideAsk){ bankSideSet(r, d); (r.sideLog = r.sideLog || []).push({side: d, by: whoAmI(), at, start: st.ambStart ? (over ? "overdrawn" : "in credit") : "from the answers"}); n++; } if (v !== null) r.balance = v; });
  if (!(q && has0(q.balance)) && !has0(st.printedOpening)) st.opening = w.p0;
  return n;
}
// "Was the account overdrawn at the start of this statement?": the answer kept (st.ambStart), the lines set when only one way
// fits every balance from it; else the first line is asked (BankChecks), its answer then setting the rest (ambResolve)
function bankAmbAnswer(over){
  const b = B(), st = curStmt(); if (!b || !st || !b.rows.some(r => r.sideAsk && r.unsure)) return false;
  st.ambStart = over ? "over" : "credit";
  const n = ambResolve(b, st);
  if (!n){ saveBank({stmts: true}); toast("Noted: " + (over ? "overdrawn" : "in credit") + " at the start. The balances alone do not show which way the first line went: choose Paid out or Received on it, and FinCom sets the other lines once only one way fits."); render(); return false; }
  bankSideDone(b, st, (n === 1 ? "1 line" : n + " lines") + " set from the balance " + (over ? "overdrawn" : "in credit") + " at the start.", st.opening);
  return true;
}
// (review 7) the question is asked only when either answer alone sets every line asked (ambResolve on a copy, both ways);
// else the first line is asked straight away, its answer setting the rest: never a question that only leads to another
function bankAmbWorth(b, st){
  const ask = b.rows.filter(r => r.ambAsk && r.sideAsk && r.unsure).length;
  return [true, false].every(over => ambResolve({rows: b.rows.map(r => Object.assign({}, r, r.sideLog ? {sideLog: r.sideLog.slice()} : {}))}, Object.assign({}, st, {ambStart: over ? "over" : "credit"})) >= ask);
}
// (on globalThis here, beside them: a test or tool that takes this file's functions by name needs none of these)
if (typeof globalThis === "object") Object.assign(globalThis, {bankSideAnswer, bankAmbAnswer, bankAmbWorth, ambRows, ambResolve, has0});
/* ---------- reading a statement without its headings (moved from src/js/20-bank-statements.js for legacy.js's size: readStatement loads this file first, bankOv; review 4) ---------- */
// Heading-free reader: a transaction line has a date on the left and amounts on the right; the balance is the right-most amount.
function parseByLines(pages){
  const rows = [], meta = [];
  let last = null, pageW = 600, curPage = 0, hdr = null, bfNext = null;
  const amtAt = [];
  pages.forEach((pg, pi) => {
    curPage = pg.page || pi + 1;
    const markPage = r => { if (r && !r.page) r.page = curPage; };
    const items = mergeWrapped(joinWrappedDateItems(pg.items)).flatMap(it => splitPiece(it));
    if (!items.length) return;
    pageW = Math.max(...items.map(it => it.x + it.w), 200);
    const minX = Math.min(...items.map(it => it.x));
    const lines = [];
    items.forEach(it => {
      let ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * 0.5);
      if (!ln){ ln = {y: it.y, h: it.h, items: []}; lines.push(ln); }
      ln.items.push(it);
    });
    lines.forEach(l => l.items.sort((a, b) => a.x - b.x));
    lines.sort((a, b) => b.y - a.y);
    const leftLimit = minX + (pageW - minX) * 0.45, rightStart = minX + (pageW - minX) * 0.4;
    const isMoney = t => t.x > rightStart && MONEY_TOKEN.test(fixOcrNumber(t.s).replace(/\s/g, ""));
    const dTok = s => DATE_TOKEN.test(s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?$/i, ""));
    const dayMon = (toks, i) => /^\d{1,2}$/.test(toks[i].s) && toks[i + 1] && /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?$/i.test(toks[i + 1].s) && !(toks[i + 2] && /^\d{2,4}$/.test(toks[i + 2].s));
    // a date wrapped in its cell: "02 Sep" with "2026" on the line below
    lines.forEach((l, li) => {
      for (let i = 0; i < l.items.length && l.items[i].x < leftLimit; i++){
        const joined = /^\d{1,2}[\s\/\-.]*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?[\/\-]?$/i.test(l.items[i].s) || /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]?$/.test(l.items[i].s);
        const splitMon = dayMon(l.items, i) || joined;
        if (!splitMon) continue;
        for (let k = li + 1; k < Math.min(lines.length, li + 3); k++){
          if (l.y - lines[k].y > l.h * 2.2) break;
          const yi = lines[k].items.findIndex(t => /^(19|20)\d{2}$/.test(t.s) && Math.abs(t.x - l.items[i].x) < Math.max(20, l.h * 2));
          if (yi >= 0){
            const y = lines[k].items.splice(yi, 1)[0];
            if (joined){ const t = l.items[i]; t.s = t.s.replace(/[\/\-.]$/, "") + (/[\/\-.]/.test(t.s) && !/[a-z]/i.test(t.s) ? "/" : " ") + y.s; t.w = Math.max(t.w, y.x + y.w - t.x); }
            else l.items.splice(i + 2, 0, Object.assign({}, y, {y: l.y}));
            break;
          }
        }
      }
    });
    // centred cells: a line with the date but no amounts, and a nearby line with amounts but no date, are one transaction
    const hasDate = l => l.items.some(t => t.x < leftLimit && (DATE_TOKEN.test(t.s) || bankDate(t.s)));
    const hasDate3 = l => hasDate(l) || l.items.some((t, i) => t.x < leftLimit && i + 2 < l.items.length && /^\d{1,2}$/.test(t.s) && bankDate(t.s + " " + l.items[i + 1].s + " " + l.items[i + 2].s));
    lines.forEach((l, li) => {
      if (!l.items.length || !hasDate3(l) || l.items.some(isMoney)) return;
      let best = -1, bd = 1e9;
      for (let k = Math.max(0, li - 2); k < Math.min(lines.length, li + 3); k++){
        if (k === li || !lines[k].items.some(isMoney) || hasDate3(lines[k])) continue;
        const d = Math.abs(lines[k].y - l.y);
        if (d < bd && d <= Math.max(l.h, lines[k].h) * 1.8){ bd = d; best = k; }
      }
      if (best >= 0){ l.items = l.items.concat(lines[best].items.map(t => Object.assign({}, t, {y: l.y}))).sort((a, b) => a.x - b.x); lines[best].items = []; }
    });
    const txLines = [];
    const scan = toks => {
      let date = "", dateEnd = -1;
      for (let i = 0; i < toks.length && toks[i].x < leftLimit; i++){
        const one = bankDate(toks[i].s);
        const three = i + 2 < toks.length ? bankDate(toks[i].s + " " + toks[i + 1].s + " " + toks[i + 2].s) : "";
        if (one && (dTok(toks[i].s) || /^\d{1,2}\s+[a-z]{3,9}\.?,?\s+\d{2,4}$/i.test(toks[i].s))){ date = one; dateEnd = i; break; }
        if (three && /^\d{1,2}$/.test(toks[i].s) && /^\d{2,4}$/.test(toks[i + 2].s)){ date = three; dateEnd = i + 2; break; }
      }
      const money0 = toks.map((t, i) => ({t, i, v: isMoney(t) ? bankAmount(fixOcrNumber(t.s)) : null})).filter(m => m.v !== null), lastI = money0.length ? money0[money0.length - 1].i : -1;
      // a "+500.00" with words after it before the line's figures is the narration's ("+500.00 CASHBACK"), never an amount
      const money = money0.filter(m => !(/^\+/.test(m.t.s) && toks.some((t, j) => j > m.i && j < lastI && /[a-z]{2,}/i.test(t.s) && !/^(cr|dr)\.?$/i.test(t.s))));
      return {date, dateEnd, money, far: money.length && money[money.length - 1].t.x > minX + (pageW - minX) * 0.6};
    };
    // where the page's amounts sit (a line's figures before its balance): a dated line whose one figure sits there, left of
    // where a balance would be, is a line printed without its balance (an amount column printed left-aligned), never
    // dropped (review 4)
    // (kept from page to page: a page whose few lines print no balance beside an amount; review 5, a line dropped)
    lines.forEach(l => { const q = l.items.length && scan(l.items); if (q && q.date && q.far && q.money.length >= 2) q.money.slice(0, -1).forEach(m => amtAt.push([m.t.x, m.t.x + m.t.w])); });
    lines.forEach(l => {
      if (!l.items.length) return;
      const toks = l.items, {date, dateEnd, money, far} = scan(toks), m1 = money.length === 1 && money[0].t;
      if (date && money.length && (far || (m1 && amtAt.some(([x, e]) => Math.abs(x - m1.x) <= 3 || Math.abs(e - m1.x - m1.w) <= 3)))){
        const firstMoney = money[0].i;
        const narr = toks.filter((t, i) => i > dateEnd && i < firstMoney && !dTok(t.s) && !TIME_TOKEN.test(t.s) && !/^([-+]|cr|dr)$/i.test(t.s)).map(t => t.s).join(" ");
        const bal = money[money.length - 1], cd = toks.find((t, i) => i > dateEnd && i < bal.i && /^(cr|dr)$/i.test(t.s));
        const after = toks[bal.i + 1];
        let balance = bal.v;
        if (after && /^dr\.?$/i.test(after.s)) balance = -Math.abs(balance);
        // a balance printed with its Dr/Cr or minus states its sign: never read the other way round (review of 04-Dec-2026)
        const balSigned = /(cr|dr)\.?$/i.test(bal.t.s) || /^-/.test(bal.t.s) || !!(after && /^(cr|dr)\.?$/i.test(after.s));
        const amts = money.slice(0, -1).filter(m => Math.abs(m.v) > 0);
        // the amount's printed sign: its own, attached to it ("+12,000.00", "-500.00", "500.00-"), or a lone "+" touching it
        // (a gap under a character). A dash on its own is no sign, wherever it sits: an empty cell's "-" printed tight
        // against a long amount, or run into it ("- 1,23,45,678.00": review 3)
        const am = amts[amts.length - 1], pv = am && toks[am.i - 1], cw = am ? am.t.w / Math.max(1, am.t.s.length) : 0;
        const touch = c => pv && pv.s === c && am.t.x - (pv.x + pv.w) < cw * 1.2, own = am && (/^[-\u2212\u2013\u2014]\d/.test(am.t.s) || /\d-$/.test(am.t.s));
        // a Cr or Dr joined to the amount ("35,765.73Cr"), or printed after it before the balance, states its side (review 2)
        const cdA = am && toks.find((t, i) => i > am.i && i < bal.i && /^(cr|dr)\.?$/i.test(t.s));
        const sg = am ? (/cr\.?$/i.test(am.t.s) ? "cr" : /dr\.?$/i.test(am.t.s) ? "dr" : cdA ? cdA.s.slice(0, 2).toLowerCase() : /^\+/.test(am.t.s) || touch("+") ? "cr" : own ? "dr" : "") : "";
        const minus = !!own && !/(cr|dr)\.?$/i.test(am.t.s) && !cdA;
        const fsg = /cr\.?$/i.test(bal.t.s) || (after && /^cr\.?$/i.test(after.s)) || /^\+/.test(bal.t.s) ? "cr" : /dr\.?$/i.test(bal.t.s) || (after && /^dr\.?$/i.test(after.s)) || /^[-\u2212\u2013\u2014]\d|\d-$/.test(bal.t.s) ? "dr" : "";
        const row = {y: l.y, date, narr, amts, money, balance, balSigned, fsg, fminus: /^[-\u2212\u2013\u2014]\d|\d-$/.test(bal.t.s), cd: cd ? cd.s.toLowerCase() : "", sg, minus, plusSign: sg === "cr" && !/cr\.?$/i.test(am.t.s) && !cdA, pi, cont: [], zeroAmt: money.length >= 2 && !amts.length};
        if (bfNext){ row.bfBefore = bfNext; bfNext = null; }
        row.page = curPage; txLines.push(row); rows.push(row); last = row;
      } else if (!date && !money.length){
        // the Withdrawal and Deposit (Debit and Credit) column headings, both on one line: which amount column is which
        // (a heading's own words after its name: "Withdrawal Amt (Dr)", "Deposit (Cr)", "Debit (Rs.)": review 5)
        const hw = re => toks.find(t => { let w = t.s, v; while ((v = w.replace(/\s*(\((dr|cr|rs|inr|\u20b9)\.?\)|(dr|cr)\.|amt\.?|amount|(rs|inr|\u20b9)\.?)$/i, "")) !== w) w = v; return t.x > rightStart && re.test(w); });
        const W = !hdr && hw(/^(withdrawals?|debits?)$/i), C = W && hw(/^(deposits?|credits?)$/i);
        if (W && C) hdr = {w: W.x + W.w / 2, d: C.x + C.w / 2};
        const text = toks.filter(t => !TIME_TOKEN.test(t.s)).map(t => t.s).join(" ");
        if (!rows.length && !txLines.length) meta.push(text);
        l.contText = text;
      } else {
        if (!rows.length) meta.push(toks.map(t => t.s).join(" "));
        // a "Brought Forward" line without a date: its figure is the balance before the next line (as a dated one, below)
        if (!date && money.length && /brought\s*f(orwa)?r?d|\bb\s*\/\s*f\b/i.test(toks.map(t => t.s).join(" "))){
          const bm = money[money.length - 1], af = toks[bm.i + 1], sg = /(cr|dr)\.?$/i.test(bm.t.s) || /^-/.test(bm.t.s) || !!(af && /^(cr|dr)\.?$/i.test(af.s));
          bfNext = {v: af && /^dr\.?$/i.test(af.s) ? -Math.abs(bm.v) : bm.v, signed: sg};
          // (and the balance before the line above it: printed newest first, one below the oldest line is its opening, as a
          // dated one: anchorOf; review 5)
          if (last) last.bfAfter = bfNext;
        }
        if (date && !money.length){ l.dated = 1; l.contText = toks.filter((t, i) => i > dateEnd && !dTok(t.s) && !TIME_TOKEN.test(t.s)).map(t => t.s).join(" "); }
      }
    });
    // attach narration lines: to the transaction at or above (top-aligned), or the nearest one (centred)
    const conts = lines.filter(l => l.contText && txLines.length);
    const centred = conts.some(l => l.y > txLines[0].y + 2 && txLines.length > 1 && l.y < txLines[0].y + (txLines[0].y - txLines[1].y) / 2);
    lines.forEach(l => {
      if (!l.contText || (l.dated && !centred) || /^page\s*\d+|statement\s*summary|end\s*of|opening\s*balance|closing\s*balance|^total|generated|this\s*is\s*a\s*(computer|system)/i.test(l.contText)) return;
      let target = null;
      if (centred){
        let bd = 1e9; txLines.forEach(t => { const d = Math.abs(t.y - l.y); if (d < bd){ bd = d; target = t; } });
        if (bd > Math.max(30, l.h * 2.2)) target = null;
      } else {
        for (const t of txLines){ if (t.y >= l.y - 2) target = t; else break; }
        if (!target && pi > 0 && rows.length && rows[rows.length - 1 - txLines.length]) target = rows[rows.length - 1 - txLines.length];
        if (target && target.y - l.y > 90 && target.page === pi) target = null;
      }
      if (target) target.cont.push({y: l.y, text: l.contText, page: pi});
    });
  });
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const edge = m => m.t.x + m.t.w;
  // a line with one figure: the balance, unless it sits under the amounts and not under the balances (a line printed
  // without its balance, or a balance printed once a day): then it is the line's amount, never taken for a balance
  const two = rows.filter(r => r.money.length >= 2), balE = med(two.map(r => edge(r.money[r.money.length - 1]))), amtE = two.flatMap(r => r.money.slice(0, -1).map(edge));
  // (never a line that says it is a balance, "BALANCE B/F": its figure is the balance, wherever another column's figures
  // end, a charges column printed near the balances: review 3)
  const BFW = /opening|brought|carried|forward|\bb\s*\/\s*[fd]\b|\bc\s*\/\s*[fd]\b|\bbal(ance)?\b/i;
  // (the line's own words: a page's "BALANCE C/F" below the last line is joined to it as its narration, and that line
  // was taken for a balance and dropped: review 4)
  const saysBal = r => BFW.test(r.narr || r.cont.map(c => c.text).join(" "));
  // (with fewer than three such lines, a balance printed once on a statement of one day: only a figure that ends where the
  // amounts end and well left of the balance: review 5)
  if (two.length && amtE.length) rows.forEach(r => {
    if (r.money.length !== 1 || !(Math.abs(r.money[0].v) > 0) || saysBal(r)) return;
    const e = edge(r.money[0]), da = Math.min(...amtE.map(x => Math.abs(x - e)));
    if (two.length < 3 && !(da <= 3 && Math.abs(e - balE) > 20)) return;
    // (the side printed with the figure, its Cr or Dr joined or after it, a "+" or an attached minus, is the amount's: review 4)
    if (da < Math.abs(e - balE)){ r.amts = r.money.slice(); r.balance = null; r.balSigned = false; r.noBal = true; if (!r.sg && r.fsg){ r.sg = r.fsg; r.minus = r.fsg === "dr" && r.fminus; r.plusSign = /^\+/.test(r.money[0].t.s); } }
  });
  // a dated line with no amount that says it is a balance (opening, brought or carried forward, B/F, C/F, "balance"):
  // never a line, wherever it is printed (a page's "BALANCE B/F" read as a line: review of 04-Dec-2026)
  // Its figure is kept: the balance before the line after it (or, printed newest first, before the line above it), where
  // the running balance starts, as the base read it (review 4: a dated "BALANCE B/F" before the first line was dropped
  // with its figure, and the first line's side guessed)
  for (let i = rows.length - 1; i >= 0; i--){
    const r = rows[i];
    if (r.amts.length || !saysBal(r)) continue;
    if (r.balance !== null && r.balance !== undefined){ const A = {v: r.balance, signed: r.balSigned, dated: true}; if (rows[i + 1]) rows[i + 1].bfBefore = A; if (rows[i - 1]) rows[i - 1].bfAfter = A; }
    rows.splice(i, 1);
  }
  // pages printed last page first, each page in date order (the pages' first dates going down, each page's going up):
  // the pages put back in order
  {
    const pg = []; rows.forEach(r => { const g = pg[pg.length - 1]; if (g && g.p === r.page) g.rows.push(r); else pg.push({p: r.page, rows: [r]}); });
    const f = g => g.rows[0].date, l = g => g.rows[g.rows.length - 1].date;
    if (pg.length > 1 && pg.every(g => g.rows.length >= 2) && pg.every(g => f(g) <= l(g)) && pg.every((g, k) => !k || l(g) <= f(pg[k - 1])) && pg.some(g => f(g) < l(g)) && f(pg[0]) > f(pg[pg.length - 1])){
      rows.length = 0; pg.reverse().forEach(g => rows.push(...g.rows));
    }
  }
  // printed newest first: put in date order before the balance steps, so each line's balance change is measured against
  // the line truly before it (04-Dec-2026: a Kotak statement's deposits were given the amount of the line above, or left
  // out). Known by the running balance: the lines follow it read upwards and not downwards (a statement of one day too);
  // the dates only when the balance says nothing. Turned round, never sorted: one day's lines keep their printed order
  let turned = false;
  {
    const amtOf = r => r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0, has = v => v !== null && v !== undefined;
    let fwd = 0, rev = 0;
    for (let i = 1; i < rows.length; i++){
      const a = rows[i - 1], b = rows[i];
      if (!has(a.balance) || !has(b.balance)) continue;
      const d = Math.abs(r2(Math.abs(b.balance) - Math.abs(a.balance))), d2 = Math.abs(r2(b.balance - a.balance));
      if (amtOf(b) && (Math.abs(d - amtOf(b)) <= 0.011 || Math.abs(d2 - amtOf(b)) <= 0.011)) fwd++;
      if (amtOf(a) && (Math.abs(d - amtOf(a)) <= 0.011 || Math.abs(d2 - amtOf(a)) <= 0.011)) rev++;
    }
    if (rows.length > 1 && (rev > fwd || (rev === fwd && rows[0].date > rows[rows.length - 1].date))){ rows.reverse(); turned = true; }
  }
  const M = statementMeta(meta);
  const has = v => v !== null && v !== undefined, amOf = r => r.amts[r.amts.length - 1], bs = [], rb = [];
  // (review 9: only amounts printed with a "+": a Cr joined to an amount or in a Type column makes no "+" page; a deposit
  // whose Type was the one letter "C" among "Cr" and "Dr" was read as a withdrawal by the page's rule, not held)
  const withAmt = rows.filter(r => r.amts.length).length, nPlus = rows.filter(r => r.plusSign).length;
  const plus = nPlus >= 3 || (nPlus > 0 && nPlus * 3 >= withAmt);
  // its mirror: a statement that prints several withdrawals with a minus ("-500.00", "500.00-") prints its deposits plain
  const nMinus = rows.filter(r => r.minus).length, minusPage = !plus && (nMinus >= 3 || (nMinus > 0 && nMinus * 3 >= withAmt));
  // the amounts' right edges in two groups (withdrawals and deposits printed in columns of their own); with the columns'
  // headings printed, which is which is stated (hdDir: evidence for the reading kept, below)
  const ed = r => { const a = amOf(r); return a ? a.t.x + a.t.w : null; };
  let thr = null;
  {
    const E = rows.map(ed).filter(x => x !== null).sort((a, b) => a - b);
    let g = -1, gap = 0;
    for (let i = 1; i < E.length; i++) if (E[i] - E[i - 1] > gap){ gap = E[i] - E[i - 1]; g = i; }
    if (gap > 12 && g > 0) thr = (E[g - 1] + E[g]) / 2;
    // (each amount by the heading it sits under: the nearer of the two, by clearly more than a few points)
    if (hdr && Math.abs(hdr.w - hdr.d) > 24) rows.forEach(r => { const a = amOf(r); if (!a) return; const c = a.t.x + a.t.w / 2, dw = Math.abs(c - hdr.w), dd = Math.abs(c - hdr.d); if (Math.abs(dw - dd) > 12) r.hdDir = dw < dd ? "dr" : "cr"; });
  }
  const pageSide = r => r.sg || r.hdDir || (amOf(r) ? (plus ? "dr" : minusPage ? "cr" : "") : "");
  // The running balance followed line by line. A balance printed without its sign may be an overdraft: then a run of lines
  // reads two ways that both follow it, from its first balance as printed or as minus (every side and balance the other
  // way round). Which way: the one the evidence follows (a printed side, Dr/Cr, "+" or a minus, is never read the other
  // way, and the run ends there; a "+" or minus page's plain amounts and the columns' headings count against the other
  // way): the run that goes further; alike, as printed, as the base read it (and, after lines printed without a balance,
  // as the balance before them). Each run is decided apart: a statement that crosses zero at a misread line (review 4)
  // both: a balance without its sign may be either; else only as printed. fin: lines printed without a balance carried by
  // their side (segDir, below). ev: a run decided by evidence; neg: a balance printed without a sign taken as minus
  // (printed newest first, a page's "B/F" repeats the balance of the line above it, after it by date: only one below the
  // oldest line is a balance before a line)
  const anchorOf = r => turned ? (r === rows[0] ? r.bfAfter : null) : r.bfBefore, amtOf = r => amOf(r) ? Math.abs(amOf(r).v) : 0;
  // the opening the statement prints: the balance before its first line, as a "BALANCE B/F" (printed without a sign, it
  // may be an overdraft as well: the run decides, and the opening is then taken as followed: M.opening, below)
  if (rows.length && has(M.opening) && !anchorOf(rows[0])) rows[0][turned ? "bfAfter" : "bfBefore"] = {v: M.opening, signed: M.opening < 0 || !!M.crPrinted, open: true};
  // a page that prints a balance with its sign (a minus, Dr or Cr) prints the others plain in credit: every balance on it
  // states its sign, never read as its mirror (review 5: a balance printed once a day crossing zero with a minus, the lines
  // without one read on the wrong side)
  // (an opening or B/F printed plain on a page whose balances carry Dr or Cr may still be an overdraft: only on a page that
  // prints its negative balances with a minus is it in credit)
  const nBalSign = rows.filter(r => has(r.balance) && (r.balSigned || r.fminus)).length;
  if (nBalSign){
    const minusOnly = rows.some(r => has(r.balance) && r.fminus) && !rows.some(r => has(r.balance) && r.fsg && !r.fminus);
    rows.forEach(r => { if (has(r.balance)) r.balSigned = true; if (minusOnly) ["bfBefore", "bfAfter"].forEach(k => { if (r[k]) r[k].signed = true; }); });
  }
  const stepOf = (p, r, both) => {
    const amt = amtOf(r);
    for (const c of r.balSigned || !both ? [r.balance] : [r.balance, -r.balance]){
      if (r.sg !== "cr" && Math.abs(r2(p - amt) - c) <= 0.011) return {d: "dr", v: c};
      if (r.sg !== "dr" && Math.abs(r2(p + amt) - c) <= 0.011) return {d: "cr", v: c};
    }
    return null;
  };
  // how far a run goes from row i taken with sign s (its anchor, or its own balance, as the start), less twice the lines
  // whose side evidence states otherwise
  const runOf = (i, s, both, fromA) => {
    const r0 = rows[i], A = anchorOf(r0);
    let p = fromA ? (A.signed ? A.v : s * Math.abs(A.v)) : r0.balSigned ? r0.balance : s * Math.abs(r0.balance), n = 0;
    for (let k = fromA ? i : i + 1; k < rows.length; k++){
      const r = rows[k], kd = r.noBal && amtOf(r) && (r.sg || pageSide(r) || r.cd);
      // (through a line printed without its balance whose side the page states: review 5)
      if (!has(r.balance) && kd){ p = r2(p + (kd === "cr" ? amtOf(r) : -amtOf(r))); continue; }
      if (!has(r.balance) || !amtOf(r)) break;
      const st = stepOf(p, r, both); if (!st) break;
      n += pageSide(r) && st.d !== pageSide(r) ? -2 : 1; p = st.v;
    }
    return n;
  };
  const follow = (both, fin) => {
    let p = null, last = null, neg = false, ev = 0, open = null; const D = [], V = [];
    const pick = (i, dflt, fromA) => { if (!both) return 1; const a = runOf(i, 1, both, fromA), b = runOf(i, -1, both, fromA); if (a !== b) ev++; return a > b ? 1 : b > a ? -1 : dflt; };
    rows.forEach((r, i) => {
      const A = anchorOf(r);
      if (A && has(A.v)){
        // (alike: a dated "BALANCE B/F" as printed, as the base took it; one without a date, which the base did not read,
        // so that the line after it keeps its balance as printed)
        if (!has(p)){ const up = A.dated || !has(r.balance) || !amtOf(r) || (stepOf(Math.abs(A.v), r, both) || {v: 1}).v > 0; p = A.signed ? A.v : pick(i, up ? 1 : -1, true) * Math.abs(A.v); if (!i) open = p; }
        else if (A.signed) p = A.v;
        else if (Math.abs(Math.abs(A.v) - Math.abs(p)) > 0.011) p = (p < 0 ? -1 : 1) * Math.abs(A.v);
      }
      const amt = amtOf(r);
      let d = "", v = has(r.balance) ? r.balance : null;
      if (has(v) && has(p) && amt){ const st = stepOf(p, r, both); if (st){ d = st.d; v = st.v; } }
      // (from a balance of nothing, "BALANCE B/F 0.00": either sign follows it; the run decides, as at a run's start)
      if (d && has(p) && Math.abs(p) < 0.005 && !r.balSigned && both){ v = pick(i, 1) * Math.abs(r.balance); d = v < 0 ? "dr" : "cr"; }
      if (has(v) && !d && !r.balSigned && both){
        // a run starts here (the first balance, a line with no amount, after lines without a balance, or where the balance
        // before it does not reach); alike, as printed, as the base read it (after lines without a balance: as the one before)
        v = pick(i, has(p) || !has(last) ? 1 : last < 0 ? -1 : 1) * Math.abs(r.balance);
      }
      if (has(v) && v < 0 && !r.balSigned) neg = true;
      D[i] = d; V[i] = v;
      if (has(v)) p = last = v;
      // (a line printed without its balance whose side the page states, its sign or its column's heading, carries the
      // balance to the next one, so that its sign is followed there: review 5, balances printed once a day crossing zero)
      else if (has(p) && amt && (fin || r.noBal)){ const k = fin ? r.segDir || r.sg || r.colDir || pageSide(r) || r.cd : r.sg || pageSide(r) || r.cd; p = k ? r2(p + (k === "cr" ? amt : -amt)) : null; }
      else p = null;
    });
    return {D, V, neg, ev, both, open};
  };
  // the reading kept. A statement with no sign anywhere and nothing to tell the two ways apart (amb), that crosses zero
  // (a balance below zero as followed, or the opening): every line held with that question; shown as the base read it:
  // printed newest first, the balances as printed only (review 4: an unsigned overdraft read the other way round in
  // every line, and lines the base read right turned)
  let how, amb = false, evNone = false;
  {
    const P = follow(true), signedAny = rows.some(r => has(r.balance) && r.balSigned);
    const A0 = rows.length && anchorOf(rows[0]);
    amb = !signedAny && !P.ev && (P.neg || (A0 && !A0.signed && P.open < 0));
    how = turned && amb ? [1, false] : [1, true];
    const F = how[1] ? P : follow(false);
    rows.forEach((r, i) => { bs[i] = F.D[i]; rb[i] = F.V[i]; });
    rb[-1] = F.open;          // (the balance before the first line: the opening or "BALANCE B/F" as followed, for a first run without balances)
    // (every line: the two ways read each side the other way round, and nothing tells which is right: held with that
    // question, never either way in silence)
    if (amb) rows.forEach(r => { if (amOf(r)){ r.unsure = true; r.sideAsk = true; r.ambAsk = true; } });
    evNone = !signedAny && !P.ev && !rows.some(r => r.sg || r.hdDir) && !plus && !minusPage;
  }
  // a figure's column states its side (withdrawals and deposits printed in columns of their own): the amounts' right
  // edges fall in two groups; which group is which is learnt from the sides the balance changes show (and the runs of
  // lines up to a printed balance), and taken only when one way fits clearly better: more than twice as many lines as
  // the other way, and at least 2; else the columns say nothing (colDir; review 3: an overdraft printed without its sign taught
  // the columns the wrong way round)
  if (rows.some(r => r.hdDir)) rows.forEach(r => { if (r.hdDir) r.colDir = r.hdDir; });
  else {
    if (thr !== null){
      const left = r => ed(r) < thr, val = r => Math.abs(amOf(r).v);
      const fitsOf = leftDr => {
        const side = r => left(r) === leftDr ? "dr" : "cr", sd = r => (side(r) === "dr" ? -1 : 1) * val(r);
        let n = rows.filter((r, i) => bs[i] && amOf(r) && bs[i] === side(r)).length;
        for (let i = 0; i < rows.length; i++){
          if (!rows[i].noBal) continue;
          let j = i; while (j < rows.length && rows[j].noBal) j++;
          const P = rb[i - 1], end = rows[j];
          if (has(P) && end && has(end.balance) && rows.slice(i, j + 1).every(amOf)){
            const b = r2(rows.slice(i, j + 1).reduce((x, r) => x + sd(r), P));
            if (Math.abs(b - end.balance) <= 0.011 || (!end.balSigned && Math.abs(b + end.balance) <= 0.011)) n++;
          }
          i = j;
        }
        return n;
      };
      const a = fitsOf(true), b = fitsOf(false), hi = Math.max(a, b), lo = Math.min(a, b);
      if (hi >= 2 * lo + 2) rows.forEach(r => { if (amOf(r)) r.colDir = left(r) === (a > b) ? "dr" : "cr"; });
    }
  }
  // lines printed without their balance (noBal): a side its column or sign states is taken; the sides still unknown, with
  // the next printed balance's line, are worked out together from the balance before them to that one, used only when
  // exactly one way fits; only those lines are held otherwise (unsure)
  for (let i = 0; i < rows.length; i++){
    if (!rows[i].noBal) continue;
    let j = i; while (j < rows.length && rows[j].noBal) j++;
    const P = rb[i - 1], end = rows[j], seg = rows.slice(i, end ? j + 1 : j), a = seg.map(r => r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0);
    // (a "+" or minus page's plain amount states its side as well: review 5)
    const fix = seg.map(r => r.sg || r.colDir || pageSide(r) || ""), unk = seg.map((r, k) => k).filter(k => !fix[k]);
    let n = 0, sol = 0, mir = false;
    const can = has(P) && end && has(end.balance) && unk.length <= 12;
    if (can){
      for (let m = 0; m < (1 << unk.length) && n < 2; m++){
        let b = P;
        seg.forEach((r, k) => { const u = unk.indexOf(k), cr = u >= 0 ? (m >> u) & 1 : fix[k] === "cr"; b += cr ? a[k] : -a[k]; });
        if (Math.abs(r2(b) - end.balance) <= 0.011 || (!end.balSigned && Math.abs(r2(b) + end.balance) <= 0.011)){ n++; sol = m; mir = Math.abs(r2(b) - end.balance) > 0.011; }
      }
    }
    // (reached only as the balance's mirror: the balance, printed without a sign, crossed zero among lines printed without
    // one, and nothing on the page says which side of zero: every line reads two ways, held with that question as a
    // statement that crosses zero line by line, amb; review 5)
    if (n === 1 && mir && evNone && !amb){ amb = true; rows.forEach(r => { if (amOf(r)){ r.unsure = true; r.sideAsk = true; r.ambAsk = true; } }); }
    // no way of reading them reaches the balance: every line of the run is held, its sides as read (review 3)
    seg.forEach((r, k) => { const u = unk.indexOf(k); if (can && !n){ r.unsure = true; if (u < 0) r.segDir = fix[k]; } else if (u < 0) r.segDir = fix[k]; else if (n === 1) r.segDir = (sol >> u) & 1 ? "cr" : "dr"; else r.unsure = true; });
    i = j;
  }
  // direction from the balance movement as followed (follow, the reading kept); then the amount's printed sign (a statement
  // that prints several deposits with a "+" prints its withdrawals plain); unknown rows by the column their amount sits in
  const out = [];
  rows.forEach(r => { r.cont.sort((a, b) => a.page - b.page || b.y - a.y); });
  const drEdges = [], crEdges = [], FF = follow(how[1], true);
  // a "BALANCE B/F" before the first line, no opening printed: the statement's opening (checkBalances checks the first line by it)
  { const r = rows[0], A = r && anchorOf(r); if (A && has(FF.open) && (!has(M.opening) || (!A.signed && M.opening > 0 && !M.crPrinted && Math.abs(M.opening - Math.abs(FF.open)) <= 0.011))) M.opening = A.signed ? A.v : FF.open; }
  rows.forEach((r, i) => {
    const amt = r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0;
    let dir = FF.D[i];
    if (has(r.balance)) r.balance = FF.V[i];
    // a line whose column heading states one side and whose balance change the other: held for a person, never either
    if (dir && r.hdDir && dir !== r.hdDir && !r.sg) r.unsure = true;
    if (dir) r.how = "bal";
    else if ((dir = r.segDir || r.sg || r.hdDir || (r.colDir ? "" : (plus && amt ? "dr" : minusPage && amt ? "cr" : "") || r.cd))) r.how = "ev";
    else if ((dir = r.colDir || (plus && amt ? "dr" : minusPage && amt ? "cr" : "") || r.cd)) r.how = r.colDir ? "col" : "ev";
    r.dir = dir; r.amt = amt;
    if (dir && r.amts.length){ const e = r.amts[r.amts.length - 1].t; (dir === "dr" ? drEdges : crEdges).push(e.x + e.w); }
  });
  // (a statement printed newest first, turned round above, whose withdrawals and deposits end at one place: one column,
  // where an amount sits says nothing of its side; such a line is read as the base read it, a withdrawal, never by the
  // noise of a few points: review 3)
  const drE = med(drEdges), crE = med(crEdges), apart = drE !== null && crE !== null && (!turned || Math.abs(drE - crE) > 8);
  // The first line, with no balance before it (no opening printed, no "BALANCE B/F"), whose side nothing states (no sign,
  // no column of its own): read as the base read it, and held for a person with that question (sideAsk; unsure: held by
  // checkBalances), never a guess left silent (review 4)
  const first = rows.find(r => r.amts.length);
  // (a page that signs a few amounts one way, too few for the page's rule: its plain first line, nothing else stating its
  // side, is the other way, never asked: review 5, a trailing minus on one withdrawal of four)
  if (first && !first.dir && !first.sg && !first.cd){ if (nMinus && !nPlus){ first.dir = "cr"; first.how = "ev"; } else if (nPlus && !nMinus){ first.dir = "dr"; first.how = "ev"; } }
  // nothing on the page gives a side or a sign (no Dr/Cr, no minus, no "+", no headings over the amounts): the columns as
  // learnt read a statement overdrawn throughout exactly as its mirror in credit. The first line, nothing before it to
  // check it by, is read as the base read it (a withdrawal) or held with the question, never turned to the other side in
  // silence (review 5)
  const noSign = !rows.some(r => r.balSigned || r.sg || r.hdDir || r.cd) && !nPlus && !nMinus, A1 = first && anchorOf(first);
  // (from an opening or B/F printed without a sign that the lines follow only as overdrawn, the lines after it as printed:
  // whether the opening or every line is the overdraft nothing tells, so the first line is asked, the rest read as the
  // base read them; review 5)
  if (first && A1 && !A1.signed && !amb && FF.open < 0 && !rows.some(r => has(r.balance) && r.balance < 0)) first.sideAsk = true;
  rows.forEach(r => {
    if (!r.dir && r.amts.length && apart){
      const e = r.amts[r.amts.length - 1].t, x = e.x + e.w;
      r.dir = Math.abs(x - drE) <= Math.abs(x - crE) ? "dr" : "cr"; r.how = Math.abs(drE - crE) > 8 ? "edge" : "";
    }
    if (!r.dir && r.amts.length){ const t = r.amts[r.amts.length - 1].t.s; r.dir = /cr/i.test(t) ? "cr" : "dr"; }
    // (nor by the columns as learnt from a reading whose every side may be the other way round: a statement printed newest
    // first, no sign anywhere, that crosses zero: how[1] false)
    if (r === first && (!r.how || (r.how !== "ev" && r.how !== "bal" && amb) || (noSign && turned && r.dir === "cr" && (r.how === "col" || r.how === "edge"))) && !has(M.opening) && !anchorOf(r)) r.sideAsk = true;
    const up = c => c.page === r.pi && c.y > r.y + 2, narr = r.cont.filter(up).map(c => c.text).concat(r.narr, r.cont.filter(c => !up(c)).map(c => c.text)).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    out.push(Object.assign({date: r.date, valueDate: "", narr, ref: "", page: r.page || curPage, debit: r.dir === "dr" ? r.amt : 0, credit: r.dir === "cr" ? r.amt : 0, balance: r.balance, noAmt: !r.amt}, r.noBal ? {noBal: true} : {}, r.unsure ? {unsure: true} : {}, r.sideAsk ? {sideAsk: true, unsure: true} : {}, r.ambAsk ? {ambAsk: true} : {},
      // a side printed on the line (its Dr/Cr, "+" or minus) is never turned round to fit: held instead (review 3)
      r.sg && r.sg === r.dir && r.amt ? {dirSure: true} : {},
      // (a side the page states another way: the "+" or minus page's rule, the columns' headings: Read again, bankReconcile)
      !r.sg && r.amt && pageSide(r) === r.dir ? {sideSaid: true} : {}, r.zeroAmt && !r.amt ? {zeroAmt: true} : {}));
  });
  // a missing amount is worked out from the balance change only when the balances on both sides confirm it: the line
  // before printed its balance, this line its own, and the next line follows on from it with its own amount. Else the
  // line is kept and held for a person (noAmt, checkBalances); never the first line. A printed amount is never replaced
  const fit = (p, r) => Math.abs(r2(p - r.debit + r.credit) - r.balance) <= 0.011;
  for (let i = 0; i < out.length; i++){
    const r = out[i], prev = i ? out[i - 1].balance : null, amt = r.debit || r.credit;
    if (amt){ if (has(prev) && has(r.balance) && !fit(prev, r)) r.balWarn = true; continue; }
    // (a line printed with an amount of 0.00 moves nothing, first or not: never kept as a line to ask about: review 5)
    if (r.zeroAmt && !has(prev)){ r.drop = true; continue; }
    if (!has(prev) || !has(r.balance)) continue;
    const diff = r2(r.balance - prev), next = out[i + 1];
    if (!diff){ r.drop = true; continue; }        // moves nothing: a balance printed between lines
    if (next && (next.debit || next.credit) && has(next.balance) && fit(r.balance, next)){ r.debit = diff < 0 ? -diff : 0; r.credit = diff > 0 ? diff : 0; r.repaired = true; }
  }
  const kept = out.filter(r => !r.drop), nSign = rows.filter(r => r.plusSign).length; if (nSign) kept.plus = nSign;
  // lines printed without their balance (noBal) before a line the balance check holds or turns round: their sides were worked
  // out to reach that line's balance, so they are no surer than it: held with it (unsure; review 5: only the line carrying
  // the day's balance was held)
  if (kept.some(r => r.noBal)){
    const c = kept.map(r => Object.assign({}, r)); checkBalances(c, Object.assign({}, M));
    for (let i = c.length - 1; i > 0; i--) if (c[i].balOk === false || c[i].fixedDir) for (let j = i - 1; j >= 0 && kept[j].noBal && !has(kept[j].balance); j--) if (kept[j].debit || kept[j].credit) kept[j].unsure = true;
  }
  // (sides stated by the columns' headings: as a "+" page, a reading of its own; readsBetter)
  const nHd = rows.filter(r => r.hdDir).length; if (nHd) kept.hd = nHd;
  if (amb) kept.amb = rows.filter(r => r.unsure && r.sideAsk).length;
  // (nothing on the page states a side or a sign: BankBase.askAll, a statement the earlier reader could not read; review 9)
  // (check round 1 of 06-Dec-2026: one stray mark is not the page stating its sides. An empty cell's dash printed touching an
  // amount switched the question off, and the statement was read as its mirror. Stated: a "+" or minus page, or a Dr/Cr,
  // a sign, a heading's side or a signed balance on three lines or a third of them, as those pages' own rules count)
  const share = f => { const n = rows.filter(f).length; return n >= 3 || (n > 0 && n * 3 >= withAmt); };
  // (a sign on one or two balances states the page's only where every line then follows its balance: a dash touching a balance)
  const balStated = () => nBalSign >= 3 || nBalSign * 3 >= withAmt || (nBalSign > 0 && (() => { const c = kept.map(r => Object.assign({}, r)); checkBalances(c, Object.assign({}, M)); return !c.some(r => r.balOk === false); })());
  if (noSign || !(plus || minusPage || share(r => r.sg) || share(r => r.hdDir) || share(r => r.cd) || balStated())) kept.noSign = true;
  return {rows: kept, meta: M};
}
/* ---------- repairing a statement: read it again, match, correct (moved from src/js/21-repairing-a-statement.js, then src/js/22-bank-guards.js: callers load this file first, bankOv) ---------- */
async function readPagesAgain(file, pages, force, progress){
  if (force === "claude") return (await claudeStatement(file, progress, pages)).rows;
  // a PDF with its text inside (free): read again from its text, every page, by the readers an upload uses (04-Dec-2026:
  // the running balance of the lines on one page needs the pages before and after it)
  if (!force && isPdf(file)) try {
    const tp = await pdfTextPages(file, progress);
    if (tp.reduce((a, p) => a + p.items.reduce((c, it) => c + it.s.length, 0), 0) >= 50){
      const ps = [parseByLines(tp)]; try { ps.push(await parsePdfStatement(file)); } catch (e){}
      const best = ps.filter(p => p && p.rows && p.rows.length).sort((a, c) => scoreParse(c) - scoreParse(a) || (readsBetter(c, a) ? 1 : readsBetter(a, c) ? -1 : 0))[0];
      if (best){ best.rows.meta = best.meta; best.rows.whole = true; return best.rows; }
    }
  } catch (e){}
  const all = await statementImages(file);
  const picked = pages ? pages.map(n => ({canvas: all[n - 1], page: n})).filter(x => x.canvas) : all.map((c, i) => ({canvas: c, page: i + 1}));
  const out = [];
  for (let i = 0; i < picked.length; i++){
    if (progress) progress((force === "google" ? "Google OCR: page " : "Reading page ") + picked[i].page);
    const src = cropCanvas(picked[i].canvas, 0, 0, picked[i].canvas.width, picked[i].canvas.height);
    if (force !== "google") enhanceCanvas(src);
    const words = (force === "google" ? await googleWords(src) : await ocrWords(src))
      .filter(w => (w.conf == null || w.conf > 20) && String(w.s).trim())
      .map(w => ({s: fixOcrNumber(String(w.s).trim()), x: w.x, y: src.height - w.y - w.h, w: w.w, h: w.h}));
    out.push({items: words, page: picked[i].page});
  }
  const byHead = parseByHeadings(out), byLine = parseByLines(out.map(p => ({items: joinOcrWords(p.items), page: p.page})));
  const pick = [byHead, byLine].filter(Boolean).sort((a, c) => (c.rows || []).length - (a.rows || []).length)[0];
  return (pick && pick.rows) || [];
}
// The statement read again (04-Dec-2026, a statement read wrongly before "+" deposits were read): each line read again is
// matched to the statement's line of the same date and printed balance, in date order. A line not in the statement is put
// in its place; a line whose amount or side differs is corrected when the line read again fits the running balance. The
// statement's lines keep everything a person decided (ledger, type, state, splits, notes): only the amount changes. A
// line already in Tally is never changed: counted (inTally) for the words. Nothing is changed here: the caller applies fix.
function bankReconcile(rows, found, accId, keys, opening){
  const near = (a, b2) => a != null && b2 != null && Math.abs(num(a) - num(b2)) <= 0.011, fpOf = r => [accId, r.date, r.debit, r.credit, r.balance === null ? "" : r.balance, normName(r.narr).slice(0, 30)].join("|");
  const F = found.filter(c => c && c.date && c.balance != null && (c.debit || c.credit)).map(c => Object.assign({}, c)), fm = found.meta || {};
  if (F.length > 1 && F[0].date > F[F.length - 1].date) F.reverse();
  // (checked from the opening the reading prints, never one kept from the old reading: review 4)
  checkBalances(F, {opening: fm.opening, closing: fm.closing, crPrinted: fm.crPrinted});
  // the same balance, or its mirror: a balance printed without its sign that the reading again takes as an overdraft
  // (the old reading had it in credit: the same line, read the other way round; review 4, 22 lines added twice)
  const nearBal = (a, b2) => near(a, b2) || (a != null && b2 != null && Math.abs(num(a)) > 0.011 && near(a, -num(b2)));
  // matched day by day, in order (the longest run of lines alike: a day's lines can return to the same balance, so a
  // line is never matched to a later one of that balance past the lines between), a line of the same amount too first
  const at = new Array(F.length).fill(-1), byDay = (list) => { const o = {}; list.forEach((x, i) => (o[x.date] = o[x.date] || []).push(i)); return o; };
  const fd = byDay(F), sd = byDay(rows);
  Object.keys(fd).forEach(d => {
    const A = fd[d], Z = sd[d] || [], n = A.length, m = Z.length, W = m + 1, dp = new Float64Array((n + 1) * W);
    // (the balance as printed before its mirror, and the same side before the other: a stored line is never matched to the
    // line of its day whose balance is its mirror while its own is read too; review 5)
    const sc = (i, j) => { const c = F[A[i]], r = rows[Z[j]], b = near(r.balance, c.balance) ? 2 : nearBal(r.balance, c.balance) ? 1 : 0; return !b ? 0 : b + (near(num(r.debit) + num(r.credit), num(c.debit) + num(c.credit)) ? 1 : 0) + (!!num(r.debit) === !!num(c.debit) ? 0.5 : 0); };
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--){ const q = sc(i, j); dp[i * W + j] = Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1], q ? q + dp[(i + 1) * W + j + 1] : 0); }
    for (let i = 0, j = 0; i < n && j < m;){ const q = sc(i, j); if (q && dp[i * W + j] === q + dp[(i + 1) * W + j + 1]){ at[A[i]] = Z[j]; i++; j++; } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) i++; else j++; }
  });
  // the line read again fits: after the one read before it. The first line: by the opening the reading prints, by the
  // statement's line before its match, or its side printed on it ("+", Dr/Cr, a minus, the page's own rule, the columns'
  // headings: dirSure, sideSaid); else nothing confirms it (doubt: said, never changed; review 4)
  const p0 = at[0] > 0 ? rows[at[0] - 1].balance : null;
  const fits = k => k ? F[k].balOk === true : !F[0].sideAsk && ((fm.opening != null && F[0].balOk === true) || !!(F[0].dirSure || F[0].sideSaid) ||
    (p0 != null && (near(r2(num(p0) - F[0].debit + F[0].credit), F[0].balance) || near(r2(-num(p0) - F[0].debit + F[0].credit), F[0].balance))));
  const fix = [], ins = {}, have = new Set(rows.map(r => r.fp || fpOf(r))), doubt = [];
  let inTally = 0; const tally = [];
  F.forEach((c, k) => {
    const j = at[k];
    if (j >= 0){
      const r = rows[j], same = near(r.debit, c.debit) && near(r.credit, c.credit), mirror = !near(r.balance, c.balance);
      // (the same amount and side, the balance only taken as minus now: the balance put right, nothing decided changes)
      // (a line in Tally too: its balance only, nothing a person decided or sent changes; review 5, its old balance kept in the
      // check stopped the whole statement being read again)
      // (the same, but the statement does not show its side, and the line is not held nor answered by a person: said)
      // (nor when its side is printed on it or the page's rule gives it, read the same both times: review 7)
      if (same){ if (mirror && fits(k)) fix.push({r, debit: c.debit, credit: c.credit, balance: c.balance, balOnly: true}); else if (c.sideAsk && c.unsure && r.balOk !== false && !r.sideLog && !(c.dirSure || c.sideSaid || r.dirSure || r.sideSaid)) doubt.push(r); return; }
      // (an amount the reading again only worked out from the balances never replaces one read from the page)
      if (c.repaired && !r.repaired) return;
      // (any line read again whose side the statement does not show, read the other way now: said too; review 6)
      // (a line whose side a person gave, Paid out or Received: the person's answer stands, nothing said; review 6)
      if (!fits(k)){ if ((!k || (c.sideAsk && c.unsure)) && !r.sideLog) doubt.push(r); return; }
      if (bankInTally(r)){ inTally++; tally.push(Object.assign({r, debit: c.debit, credit: c.credit}, mirror ? {balance: c.balance} : {})); return; }
      fix.push(Object.assign({r, debit: c.debit, credit: c.credit}, mirror ? {balance: c.balance} : {}));
      return;
    }
    // missing: put before the next matched line (at the end when none), when it fits; never a second copy of a line the
    // statement holds unmatched in that place (its balance read otherwise)
    if (!fits(k)) return;
    let next = rows.length; for (let q = k + 1; q < F.length; q++) if (at[q] >= 0){ next = at[q]; break; }
    let prevJ = -1; for (let q = k - 1; q >= 0; q--) if (at[q] >= 0){ prevJ = at[q]; break; }
    if (rows.slice(prevJ + 1, next).some(r => r.date === c.date && near(num(r.debit) + num(r.credit), num(c.debit) + num(c.credit)))) return;
    const fp = fpOf(c);
    if (have.has(fp) || (keys && keys[fp])) return;
    have.add(fp); c.fp = fp; delete c.balOk; delete c.fixedDir;
    (ins[next] = ins[next] || []).push(c);
  });
  const out = [], added = [];
  for (let j = 0; j <= rows.length; j++){ (ins[j] || []).forEach(c => { out.push(c); added.push(c); }); if (j < rows.length) out.push(rows[j]); }
  return {rows: out, added, fix, inTally, tally, doubt, read: F.length, matched: new Set(at.filter(j => j >= 0).map(j => rows[j]))};
}
// a correction put on its line: the amount and side, its narration without the amount the old reading put in it, its
// fingerprint (and the statement's record of it) moved with it
function bankFixApply(f, accId, keys, sid){
  const r = f.r, old = r.fp, from = num(r.debit) || num(r.credit), side = !!num(r.debit) !== !!num(f.debit), was = {ledger: r.ledger, vtype: r.vtype};
  const refp = () => { r.fp = [accId, r.date, r.debit, r.credit, r.balance === null ? "" : r.balance, normName(r.narr).slice(0, 30)].join("|"); if (old && keys[old] === sid) delete keys[old]; keys[r.fp] = sid; };
  if (f.balance !== undefined) r.balance = f.balance;
  // (the balance only: nothing a person decided changes)
  if (f.balOnly){ refp(); return true; }
  r.narr = String(r.narr || "").replace(/(^|\s)\+\s?[\d,]+\.\d{2}(?=\s|$)/, " ").replace(/\s+/g, " ").trim();
  Object.assign(r, {debit: f.debit, credit: f.credit}); delete r.repaired; delete r.fixedDir; delete r.noAmt;
  // its side is the reading's that fits the running balance: never turned back by a later check (review 4: the check turned
  // a corrected line back, its type and note left saying the other side)
  r.dirSure = true;
  refp();
  // (review of 04-Dec-2026) what was decided for the old amount does not hold for the new one: the line goes back to review,
  // its split, bill and invoice links cleared (bankUnlink). Its side changed: its type worked out again and its ledger only
  // a suggestion to confirm. Its amount only: ledger and type kept. Said on the line (amtFix)
  if (typeof bankUnlink === "function") bankUnlink(r);
  r.ledger = was.ledger || "";
  r.vtype = side ? (r.ledger && typeof vtypeFor === "function" ? vtypeFor(r, r.ledger) : r.debit ? "Payment" : "Receipt") : was.vtype;
  if (side) r.userSet = false;
  r.state = r.ledger ? "suggested" : "attention";
  r.amtFix = {from, to: num(r.debit) || num(r.credit), side, at: new Date().toISOString()};
  return true;
}
// lines already in Tally whose amount reads otherwise now: left as they are, said
function tallyLeft(k){ return k ? " " + k + (k === 1 ? " line is" : " lines are") + " already in Tally, so " + (k === 1 ? "it was" : "they were") + " left as " + (k === 1 ? "it is" : "they are") + ": the statement now reads " + (k === 1 ? "its amount" : "their amounts") + " differently, so check " + (k === 1 ? "it" : "them") + " in Tally." : ""; }
// all: the whole statement read again (More › Read this statement again; the banner of a page missing), lines held or not:
// nothing changed unless every line then follows its balance
async function fixBreaks(force, all){
  const b = B(), st = curStmt();
  if (!b || !st) return;
  const bad = breakRows();
  const okN = b.rows.filter(r => r.amtOk && r.balOk !== false).length;
  if (!bad.length && !all){ toast(okN ? "No line is held now: " + okN + (okN === 1 ? " line was" : " lines were") + " checked by a person and still do" + (okN === 1 ? "es" : "") + " not follow the running balance." + stmtStill(st.summaryOk, st.cut) : stmtStill(st.summaryOk, st.cut) ? "No line is held now." + stmtStill(st.summaryOk, st.cut) : "Every line already fits the running balance."); return; }
  // the file: as chosen on this computer, else this browser's copy or the firm's documents; else asked for again
  let file = S.files["st:" + st.id];
  if (!file && (st.docPath || (S.fileIndex && S.fileIndex.has("st:" + st.id)))) try { file = await FileStore.get(b.cid, "st:" + st.id, st.docPath, st.fileName); } catch (e){ file = null; }
  if (!file){ b.fixWant = force || "free"; b.fixAll = !!all; toast("The statement file is not on this computer. Choose " + st.fileName + " again so it can be read again; nothing is changed until then."); const el = document.getElementById("bankIn"); if (el) el.click(); return; }
  const pages = all ? null : pagesToFix(bad);
  if (pages && !pages.length){ toast("These lines do not say which page they came from. Upload the statement again to repair it."); return; }
  const was = bad.length;
  b.busy = (all ? "Reading the statement again" : "Reading " + pages.length + " page" + (pages.length === 1 ? "" : "s") + " again") + " (" + (force === "claude" ? "Claude" : force === "google" ? "Google OCR" : "free") + ")\u2026"; render();
  try {
    const found = await readPagesAgain(file, pages, force, m => { b.busy = m + "\u2026"; render(); });
    const keys = (await BankDB.get("keys:" + b.cid)) || {};
    const merged = bankReconcile(b.rows, found, st.acctId, keys, st.opening);
    // lines in Tally the statement gives another amount: said on each line until a person notes it (TallyDiffs)
    merged.tally.forEach(t => { if (!t.r.tallyDiff || t.r.tallyDiff.debit !== t.debit || t.r.tallyDiff.credit !== t.credit) t.r.tallyDiff = {debit: t.debit, credit: t.credit, at: new Date().toISOString()}; });
    st.tallyDiff = b.rows.filter(x => x.tallyDiff && !x.tallyDiff.ack).length;
    if (!merged.added.length && !merged.fix.length){ b.busy = ""; if (merged.tally.length) saveBank({rows: true, stmts: true}); toast((merged.doubt.length ? (all ? "The statement was read again: nothing was changed." : "Nothing was changed from " + (pages.length === 1 ? "that page." : "those pages.")) + doubtWords(merged.doubt) : all ? "The statement was read again: nothing new was found." : "Nothing new was found on " + (pages.length === 1 ? "that page" : "those pages") + ". The missing entries may not be printed there.") + tallyLeft(merged.inTally)); render(); return; }
    // checked on copies first: nothing is changed unless fewer lines are held (the whole statement: unless none is). A line
    // corrected or added keeps the reading's side (never turned back to fit: review 4); the opening is the reading's own
    // when its first line is one of them (one kept from the old reading may come from that old first line)
    // (a line in Tally the statement reads otherwise is left as it is and said: checked with the statement's amount, so that
    // it never stops the rest being put right)
    const fixed = new Map(merged.fix.map(f => [f.r, f])), addedSet = new Set(merged.added), inT = new Map(merged.tally.map(t => [t.r, t]));
    const copies = merged.rows.map(r => { const f = fixed.get(r) || inT.get(r); return f ? Object.assign({}, r, {debit: f.debit, credit: f.credit, noAmt: false}, f.balance !== undefined ? {balance: f.balance} : {}, f.balOnly ? {} : {dirSure: true}) : addedSet.has(r) ? Object.assign({}, r, {dirSure: true}) : Object.assign({}, r); });
    // (the opening the reading prints, else its own first line's, corrected or not: never one kept from the old reading,
    // which may come from an old first line read wrongly; review 5)
    const c0 = copies[0], fmo = (found.meta || {}).opening, opening = fmo != null ? fmo : c0 && c0.balance != null ? r2(num(c0.balance) + num(c0.debit) - num(c0.credit)) : undefined;
    const chkNew = checkBalances(copies, {opening, closing: st.closing});
    // (and never more lines added than the statement is missing, nor a line added beside one of the same date, amount and
    // balance read the other way round: the same line twice; review 4)
    // (each old line as it would be after its correction)
    // (a stored line the reading matched to one of its own lines is that line: a line added beside it is another line, two
    // lines of one day whose signed balances are opposite; review 5)
    const twin = merged.added.some(c => { const i = merged.rows.indexOf(c); return copies.slice(Math.max(0, i - 2), i + 3).some((r, k) => !addedSet.has(merged.rows[Math.max(0, i - 2) + k]) && !merged.matched.has(merged.rows[Math.max(0, i - 2) + k]) && r.date === c.date && Math.abs((num(r.debit) || num(r.credit)) - (num(c.debit) || num(c.credit))) <= 0.005 && !!num(r.debit) !== !!num(c.debit) && r.balance != null && Math.abs(Math.abs(num(r.balance)) - Math.abs(num(c.balance))) <= 0.011); });
    const tooMany = (all || found.whole) && merged.added.length > Math.max(0, merged.read - b.rows.length);
    if ((all ? chkNew.bad > 0 : chkNew.bad >= was) || twin || tooMany){
      b.busy = ""; render();
      toast(twin || tooMany ? (all ? "The statement was read again" : "Those pages were read again") + " but the new reading would add lines the statement already holds, read the other way round. Nothing was changed: check the lines that do not fit against the bank’s statement."
        : (all ? "The statement was read again but its lines would not all follow the running balance (" : "Those pages were read again but the balances did not improve (") + chkNew.bad + " would not fit). Nothing was changed.");
      return;
    }
    merged.added.forEach((r, i) => Object.assign(r, {id: st.id + "-fix" + Date.now() + "-" + i, dec: decodeNarr(r.narr, CO(b.cid).name), state: "attention", ledger: "", userSet: false}));
    const decided = f => !f.balOnly && (f.r.state !== "attention" || !!f.r.ledger);
    const back = merged.fix.filter(decided).length, sides = merged.fix.filter(f => decided(f) && !!num(f.r.debit) !== !!num(f.debit)).length;
    const unlinked = merged.fix.filter(f => !f.balOnly && ((f.r.splits || []).length || f.r.billId || (f.r.salesIds || []).length || num(f.r.tdsAtPay) > 0)).length;
    const corrected = merged.fix.filter(f => !f.balOnly).length;
    merged.fix.forEach(f => { bankFixApply(f, st.acctId, keys, st.id); f.r.dec = decodeNarr(f.r.narr, CO(b.cid).name); });
    b.rows = merged.rows;
    merged.added.forEach(r => { keys[r.fp] = st.id; r.dirSure = true; });
    const chk = checkBalances(b.rows, {opening, closing: st.closing});
    st.n = b.rows.length; st.badRows = chk.bad; st.askRows = askOf(b.rows); st.okRows = chk.okRows || 0; st.gapRows = chk.gaps || 0; st.fixedRows = chk.fixed;
    // the opening and closing printed, as read again from the whole file (only figures read from the file count as printed)
    const fm = found.whole || all ? found.meta || {} : {}, lb = b.rows.slice().reverse().find(r => r.balance !== null && r.balance !== undefined);
    if (fm.opening !== undefined && fm.opening !== null) st.printedOpening = fm.opening;
    if (fm.closing !== undefined && fm.closing !== null){ const alt = lb && (fm.closings || []).find(x => Math.abs(x.v - num(lb.balance)) <= 0.011); st.printedClosing = alt ? num(lb.balance) : fm.closing; st.printedClosingLabel = alt ? "" : ((fm.closings || []).find(x => Math.abs(x.v - fm.closing) <= 0.011) || {}).label || ""; }
    stmtRefigure(st, b.rows);          // its totals, opening, closing and their check from the lines as they are now
    st.counts = countStates(b.rows);
    await BankDB.set("stmt:" + b.cid + ":" + st.id, b.rows);
    await BankDB.set("keys:" + b.cid, keys);
    saveBank({rows: true, stmts: true});
    b.busy = ""; render();
    const n = (k, w) => k + " " + w + (k === 1 ? "" : "s");
    // (a first line the statement now reads otherwise that nothing confirms: left as it is and said, never "every line fits": review 4)
    const doubtW = doubtWords(merged.doubt);
    toast(([merged.added.length ? n(merged.added.length, "line") + " added" : "", corrected ? n(corrected, "amount") + " corrected" : ""].filter(Boolean).join(" and ") || "Balances put right") + " from the statement. " +
      (chk.bad ? n(chk.bad, "line") + " still do" + (chk.bad === 1 ? "es" : "") + " not fit." : chk.okRows ? "No line is held now; " + chk.okRows + " checked by a person still do" + (chk.okRows === 1 ? "es" : "") + " not follow the running balance." : stmtStill(st.summaryOk, st.cut) || doubtW ? "No line is held now." : "Every line now fits the running balance.") + stmtStill(st.summaryOk, st.cut) + doubtW +
      (back ? " " + n(back, "line") + " went back to review because the statement now reads " + (back === 1 ? "its" : "their") + " amount" + (sides ? " or side" : "") + " differently: " + (sides ? "check the ledger and type, then" : "check and") + " mark " + (back === 1 ? "it" : "them") + " Ready again." : "") +
      (unlinked ? " The split, bill or invoice link and TDS at payment were cleared on " + n(unlinked, "line") + ": set them again for the new amount." : "") + tallyLeft(merged.inTally));
  } catch (e){
    b.busy = ""; render();
    toast("Could not read those pages: " + errCopy(e && e.code));
  }
}

// A statement with no account number whose bank is another bank's, or one of a client's several accounts: the person
// chooses its account, or a new one (never made silently); in an upload of several files, once for each bank if they
// say so. The account, null for a new one, false when none was chosen
async function bankAskAccount(co, meta, file, files){
  const bk = String(meta.bank || "").toLowerCase(), u = bankAskAccount;
  if (u.sameFor && u.sameFor.files === files && bk in u.sameFor.by) return co.bankAccounts.find(a => a.id === u.sameFor.by[bk]) || null;
  const more = files.length - files.indexOf(file) - 1;
  const ans = await askConfirm({check: more > 0 ? "Use this account for the other " + (more === 1 ? "file" : more + " files") + " from " + (meta.bank || "this bank") + " in this upload" : "", title: "Which bank account is " + file.name + "?", ok: "Use this account",
    body: esc("No account number could be read" + (meta.bank ? "; the statement names " + meta.bank : "") + ". Choose the account it belongs to:") +
      '<p><select id="bankAccPick" style="width:100%">' + co.bankAccounts.map(a => '<option value="' + esc(a.id) + '">' + esc((bankNameOf(a.ledger || "") || a.bank || "Bank") + (a.last4 ? " \u00b7\u00b7" + a.last4 : "") + (a.ledger ? " (" + a.ledger + ")" : "")) + "</option>").join("") +
      '<option value="new">A new ' + esc(meta.bank || "bank") + " account</option></select></p>",
    read: () => (document.getElementById("bankAccPick") || {}).value});
  if (!ans) return false;
  const acc = ans.data === "new" ? null : co.bankAccounts.find(a => a.id === ans.data) || null;
  if (ans.check && acc){ if (!u.sameFor || u.sameFor.files !== files) u.sameFor = {files, by: {}}; u.sameFor.by[bk] = acc.id; }
  return acc;
}
/* ---------- moved from src/js/21-repairing-a-statement.js and src/js/22-bank-guards.js (review 3: out of legacy.js and the first file) ---------- */
// (a line held only to ask its side is not misread: reading a page again cannot answer it; review 5)
function breakRows(){ const b = B(); return b ? b.rows.filter(r => r.balOk === false && !(r.sideAsk && r.unsure)) : []; }
function pagesToFix(rows){
  const b = B(), out = new Set();
  rows.forEach(r => {
    const i = b.rows.indexOf(r);
    [r, b.rows[i - 1], b.rows[i + 1]].forEach(x => { if (x && x.page) out.add(x.page); });
  });
  return Array.from(out).sort((a, c) => a - c);
}
// The owner's credit: checked before reading without charging (bankClaudeCovers); each page paid only once Claude has read
// it and its lines are kept; a page Claude fails on, or credit running out, ends the reading with the pages not read said
// (file.cut.img, as for the 60-page limit), keeping what was read. o.gate: the first page with lines (page 1, else page 2,
// a cover page first) must be a statement's, or nothing more is read. Each line must carry its balance (needBal).
async function claudeStatement(file, progress, onlyPages, o){
  o = o || {};
  if (!claudeReady()) throw {code: "no_engine"};
  await bankOv();
  const all = await statementImages(file);
  const canvases = onlyPages && onlyPages.length ? onlyPages.map(n => all[n - 1]).filter(Boolean) : all, n = canvases.length;
  if (bankClaudeCovers(n) === false) throw {code: "no_credit", pages: n};
  const rows = [], meta = {}, total = file.cut && file.cut.img ? file.cut.img[1] : n;
  const stop = (i, why) => { if (!onlyPages){ (file.cut = file.cut || {}).img = [i, total, why]; } };
  // (the pages paid so far go with every way out, so a reading that kept nothing says what was charged)
  let gateOk = !o.gate, paid = 0;
  const out = (e, k) => Object.assign(e && typeof e === "object" ? e : {code: "error", message: String(e)}, {paid, page: k});
  for (let i = 0; i < n; i++){
    const pageNo = onlyPages && onlyPages.length ? onlyPages[i] : i + 1;
    if (progress) progress("Claude is reading page " + (i + 1) + " of " + n + " (page " + pageNo + " of the statement)\u2026");
    const img = await imgBlob(canvases[i], "page");
    const prompt = "This is page " + (i + 1) + " of a bank statement. List every transaction row in the table, in the order printed.\n" +
      "Reply with only JSON: {\"account\":\"\",\"opening\":null,\"closing\":null,\"rows\":[{\"date\":\"YYYY-MM-DD\",\"narration\":\"\",\"withdrawal\":0,\"deposit\":0,\"balance\":0}]}\n" +
      "Rules: one entry per printed transaction; keep the narration on one line, joining text that wraps; withdrawal and deposit are numbers without commas, 0 when empty; balance is the running balance printed on that row; dates as YYYY-MM-DD; do not invent rows; opening and closing only if printed on this page.";
    let j = {};
    try { j = await claudeRead(prompt, [img], false) || {}; }
    catch (e){ if (!rows.length) throw out(e, i + 1); stop(i, "claude"); break; }
    // paid now that it is read; no credit: this page is not kept (nor paid), the reading ends with what was read
    // (charge.why: the account's reason; only "low_balance" is credit running out)
    if (!(await charge("bills", 1, file.name, "Statement page read by Claude"))){
      const low = (charge.why || "low_balance") === "low_balance";
      if (!rows.length) throw out(low ? {code: "no_credit", pages: n - i, after: i} : {code: "charge_off", why: charge.why}, i + 1);
      stop(i, low ? "credit" : "off:" + charge.why); break;
    }
    paid++;
    const got = [];
    [].concat(j.rows || []).forEach(r => {
      const d = bankDate(String(r.date || ""));
      if (!d) return;
      const deb = num(r.withdrawal), cre = num(r.deposit);
      if (!deb && !cre) return;
      got.push({date: d, page: pageNo, narr: String(r.narration || "").replace(/\s+/g, " ").trim(), debit: deb, credit: cre, balance: r.balance == null || r.balance === "" ? null : num(r.balance), needBal: true});
    });
    // the first page's opening (only when that page prints one: a later page's is a brought-forward balance), the last
    // page's closing (a closing printed on every page is carried forward)
    if (j.account && !meta.acct) meta.acct = String(j.account);
    if (i === 0 && j.opening != null && j.opening !== "") meta.opening = num(j.opening);
    if (j.closing != null && j.closing !== "") meta.closing = num(j.closing);
    if (!gateOk){ if (o.gate(got)) gateOk = true; else if (i >= 1 || got.length) throw out({code: "not_statement"}, i + 1); }
    rows.push(...got);
  }
  const m = statementMeta([meta.acct ? "Account number " + meta.acct : ""].concat(meta.opening != null ? ["Opening balance " + meta.opening.toFixed(2)] : [], meta.closing != null ? ["Closing balance " + meta.closing.toFixed(2)] : []));
  return {rows, meta: m, cut: (file.cut || {}).img || null, paid};
}
function stmtMissingWords(m){
  const f = v => (typeof money === "function" ? money(v) : "\u20b9" + INR.format(v));
  return !m ? "" : m.kind === "last" ? "The statement\u2019s " + (m.label || "closing balance") + " is " + f(m.printed) + " but the last line read ends at " + f(m.read) + " \u2014 the last page may be missing. Read the statement again or upload the missing page."
    : "The statement\u2019s opening balance is " + f(m.printed) + " but the first line read starts from " + f(m.read) + " \u2014 the first page may be missing. Read the statement again or upload the missing page.";
}
// a line in Tally whose amount the statement gives otherwise, noted by a person: no longer holds the statement
function bankTallyDiffAck(id){
  const b = B(), st = curStmt(), r = b && b.rows.find(x => x.id === id);
  if (!r || !r.tallyDiff) return;
  r.tallyDiff.ack = {at: new Date().toISOString(), by: (S.account && S.account.me && S.account.me.email) || "this computer"};
  const chk = checkBalances(b.rows, {opening: st.opening, closing: st.closing});
  st.badRows = chk.bad; st.askRows = askOf(b.rows); st.tallyDiff = b.rows.filter(x => x.tallyDiff && !x.tallyDiff.ack).length;
  saveBank({rows: true, stmts: true}); render();
}
// the held lines held only to ask their side (st.askRows: the Statements list says them as the banner does; review 6)
function askOf(rows){ return rows.filter(r => r.balOk === false && r.sideAsk && r.unsure && !bankAside(r)).length; }
// lines the reading again gives the other way round but nothing on the statement confirms which way (bankReconcile
// doubt): named, left as they are (review 6: "nothing new was found" was said with such lines left wrong)
function doubtWords(list){
  if (!list.length) return "";
  const one = list.length === 1, say = list.slice(0, 3).map(r => fmtDate(r.date) + ", " + INR.format(num(r.debit) || num(r.credit))).join("; ") + (list.length > 3 ? " and " + (list.length - 3) + " more" : "");
  return " " + (one ? "1 line" : list.length + " lines") + " (" + say + ") could be either way round: nothing on the statement shows whether the money was paid out or received. " + (one ? "It was" : "They were") + " left as " + (one ? "it is" : "they are") + ": check " + (one ? "it" : "them") + " against the bank\u2019s statement.";
}
// (next-dash-words-tests) what is still not right with a statement whose lines all fit: never "Every line fits" beside it
function stmtStill(sumOk, cut){ return (sumOk === false ? " The statement\u2019s opening and closing do not agree with its lines." : "") + (cut ? " Some pages were not read." : ""); }
if (typeof globalThis === "object") Object.assign(globalThis, {parseByLines, BankOverlap, bankFileAway, fileStatementFor, bankClaudeOk, bankClaudeLooks, bankClaudeCovers, BankClaudeTried, bankClaudeLast, bankChargeWhy, bankClaudeWords, bankAmtCheck, readPagesAgain, bankReconcile, bankFixApply, tallyLeft, fixBreaks, bankAskAccount, breakRows, pagesToFix, claudeStatement, stmtMissingWords, bankTallyDiffAck, stmtStill, doubtWords, askOf});
/* @react-lazy: end */
