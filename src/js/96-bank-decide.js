/* @react-lazy: begin 96-bank-decide.js (the React app loads this file with the Bank screen and the Post press, and soon after the page opens: app/src/main.jsx loadPart("bankdecide")) */
// next-fix-basics-2, review 5: FinCom's decisions about posting, kept out of legacy.js (its size budget):
//   - a statement's number against its bank account and the account's Tally ledger (bankStNo … bankStmtWhy, from
//     src/js/60-choices.js);
//   - ONE answer for what Tally said of a bank line or a bill while the posting runs (postBankToTally, postBillsToTally),
//     the mapping those runs always had, kept in one place.
// Callers wait for this file (window.loadPart("bankdecide")) before they decide; the guess FinCom keeps when a ledger list
// comes in (src/js/24 guessBankLedger) is only a hint and skips it until it is here.
const BANK_GRP = /^(bank\s*accounts?|bank\s*od\s*a\/?c|bank\s*occ\s*a\/?c)$/i;
function bankLedIs(cid, l){
  let ch = [];
  try { ch = typeof Ledgers === "object" && Ledgers.chain ? Ledgers.chain(cid, l.name) || [] : []; } catch (e){ ch = []; }
  return ch.concat([l.group]).some(g => BANK_GRP.test(String(g || "").trim()));
}
function bankLedsOf(cid, list){ try { return (list || Ledgers.list(cid) || []).filter(l => l && l.name && bankLedIs(cid, l)); } catch (e){ return []; } }
// (review 9) ONE reading of a printed number and ONE rule to compare it, for the statement, the account and the ledger.
// The reading (bankStNo): the number is the run of digits and masks with the most places (an IFSC beside it, a branch code
// "Br 0263", words around it and a lone "#" label before it are not part of it); in it every digit is a known digit and
// every mask mark (X x * • # ●, and dots that are more than one separator: "1234....4455") is an unknown place, while
// spaces, dashes, slashes and single dots only separate. It gives {full (no unknown place, 6 digits or more), head / tail
// (the digits before the first / after the last unknown place; a short plain number is its tail), masked, none (no
// digit), pat (the places, "X" unknown, when masked)}
// (review 10) runs of dots at the start or the end of a number are unknown places too ("......334455"); every dash
// (‐ – — −), a comma and a single dot separate; ? _ ∗, the look-alike X letters (Х х Χ χ) are mask marks and an
// ellipsis (…) is a run of unknown places
const BANK_MK = "x*•#●?_∗\u0425\u0445\u03a7\u03c7…", BANK_SEP = "\\s.\\/,\\-\\u2010-\\u2015\\u2212";
const BANK_RUN = new RegExp("(?:\\.{2,}|[0-9" + BANK_MK + "])(?:[0-9" + BANK_MK + BANK_SEP + "]*(?:\\.{2,}|[0-9" + BANK_MK + "]))?", "gi");
const bankPlacesOf = t => String(t).replace(/…/g, "XXX").replace(/\.{2,}/g, m => "X".repeat(m.length)).replace(new RegExp("[" + BANK_SEP + "]", "g"), "").replace(new RegExp("[" + BANK_MK + "]", "gi"), "X");
function bankStNo(s){
  s = String(s || "").replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/gi, " ").replace(/\b(br|brn|branch)\.?(\s*code)?\s*[:#-]?\s*\d+/gi, " ").replace(/(^|[^#\w*•●])#(?=[\s:]+[0-9x*•#●])/gi, "$1 ");
  const p = (s.match(BANK_RUN) || []).filter(x => new RegExp("[0-9" + BANK_MK + "]", "i").test(x)).map(bankPlacesOf).reduce((a, x) => x.length > a.length ? x : a, "");
  const masked = p.includes("X"), d = bankDigits(p), full = !masked && d.length >= 6 ? d : "";
  return {full, head: masked ? (p.match(/^\d+/) || [""])[0] : "", tail: full ? "" : masked ? (p.match(/\d+$/) || [""])[0] : d, masked, none: !d, pat: masked ? p : ""};
}
const bankNoFull = s => bankStNo(s).full;
// what FinCom knows of an account's (or a ledger's) number, read the same way: its full number F, else a stored mask p
// with its first digits (head) and its last digits (tail: the mask's, or the account's last 4)
function bankKnow(a){
  const n = bankStNo(a && a.acct), l4 = bankDigits(a && a.last4).slice(-4);
  if (n.full) return {F: n.full, p: "", head: "", tail: n.full};
  return {F: "", p: n.pat, head: n.head, tail: n.tail.length >= 4 || l4.length !== 4 ? n.tail : l4};
}
// THE RULE: does a printed number (n, from bankStNo) fit an account (a)? "yes", "no" (a digit it shows is not the
// account's at its place, or has no place in it), "place" (no digit could be placed for sure: asked), or null (nothing
// to compare: no digit printed, or the account shows none).
// Each known digit is laid on the account's number: place by place when the lengths agree; when they differ, the digits
// before the first unknown place from the start and every other digit from the end (only a full number may print digits
// before the account's first one: the branch's). It fits only when no digit contradicts and
// a digit whose place is certain agreed: any, when the lengths agree or the number is plain; else its first digits or its
// last 4 places (with the digits joined to them). loose (another account, "may it be that one?"): digits whose place is
// not certain are not held against it.
function bankNoCmp(a, n, loose){
  const k = bankKnow(a), s = n.full || n.pat || n.tail || "", dg = c => c >= "0" && c <= "9";
  if (!/\d/.test(s) || !/\d/.test(k.F || k.p || k.tail)) return null;
  const L = s.length, m = !!n.pat, K = k.F || k.p, same = !!K && K.length === L, H = m ? (n.head || "").length : 0;
  let e = m ? Math.max(4, (n.tail || "").length) : L; while (e < L && dg(s[L - e - 1]) && dg(s[L - e])) e++;
  let hit = 0;
  for (let i = 0; i < L; i++){
    const c = s[i]; if (!dg(c)) continue;
    const j = L - 1 - i, sure = !m || same || i < H || j < e;
    let w, w2 = "";     // the account's digit at this place: a digit, "" (a place FinCom does not know), or null (no such place)
    if (same) w = dg(K[i]) ? K[i] : "";
    else if (k.F){ const F = k.F, x = i < H ? i : F.length - 1 - j; w = x >= F.length ? null : x < 0 ? (n.full ? "" : null) : (i >= H && x < H && !loose) ? null : F[x];
      // (review 10) a first digit in the mask's last 4 places is laid from the end too
      if (i < H && j < 4 && j < F.length) w2 = F[F.length - 1 - j]; }
    // (review 10) an account known by its last 4 (or a mask of another length): a digit in its known last places is laid
    // on them, a first digit too; a first digit is unknown only where FinCom knows neither
    else { w = j < k.tail.length ? k.tail[k.tail.length - 1 - j] : ""; w2 = i < H ? (k.head[i] || "") : ""; if (!w){ w = w2; w2 = ""; } }
    if (loose && !sure) continue;
    if (w === null || (w && w !== c) || (w2 && w2 !== c)) return "no";
    if (w && sure) hit++;
  }
  return hit ? "yes" : "place";
}
// true, false (asked), or null (nothing to compare)
function bankNoFits(a, n){ const c = bankNoCmp(a, n); return c === "yes" ? true : c == null ? null : false; }
// another account "may" be the one printed: by the rule, loose, in any form its number may be printed in (as stored,
// without its leading zeros, or with zeros up to the printed length)
function bankNoMay(a, n){
  const f = bankNoFull(a && a.acct), L = (n.full || n.pat || n.tail || "").length, forms = [a], kl = x => { const k = bankKnow(x); return (k.F || k.p).length; };
  for (let x = f; /^0/.test(x) && x.length > 6;){ x = x.slice(1); forms.push({acct: x}); }
  for (let x = f; x && x.length < L;){ x = "0" + x; forms.push({acct: x}); }
  // (review 10) its number as kept, of the same length as the printed number: the place-by-place answer is final
  if (kl(a) === L) return bankNoCmp(a, n, true) === "yes";
  // (review 10) a mask of another length laid from the end as well (the account may be this one with a digit more before it)
  if (n.pat && L >= 6) forms.slice().forEach(x => { const F = bankNoFull(x.acct); if (F) forms.push({acct: F.length > L ? F.slice(-L) : "X".repeat(L - F.length) + F}); });
  // and, for a mask of another length, by its first and last digits alone, or with the digits between them anywhere in
  // the number between those, in order
  const p = n.pat, h = n.head || "", t = n.tail || "", ends = p ? Object.assign({}, n, {pat: h + "X".repeat(p.length - h.length - t.length) + t}) : null;
  const inOrder = F => { if (!F || !p || F.length === L || !/\d/.test(p) || !F.startsWith(h) || !F.endsWith(t)) return false; let from = h.length; const end = F.length - t.length;
    for (const g of p.slice(h.length, L - t.length).split(/\D+/).filter(Boolean)){ const j = F.indexOf(g, from); if (j < 0 || j + g.length > end) return false; from = j + g.length; } return true; };
  return forms.some(x => bankNoCmp(x, n, true) === "yes" || (!!ends && kl(x) !== L && bankNoCmp(x, ends, true) === "yes") || inOrder(bankNoFull(x.acct)));
}
// the statement's number in words: its last digits ("··4455"), or as printed when a mask shows other digits ("XXXX XXXX
// 99XX", "XXXXXXXX9X55"), never as "··99"
function bankNoSay(raw){ const n = bankStNo(raw); if (n.pat && bankDigits(n.pat) !== n.tail) return String(raw || "").trim().slice(0, 40); const d = n.full || n.tail; return d ? "··" + d.slice(-4) : ""; }
// only middle digits shown, of another length than the account's number (said so)
function bankNoMid(acc, n){ const f = bankNoFull(acc && acc.acct); return !!(f && n.pat && /\d/.test(n.pat) && !(n.head || n.tail) && n.pat.length !== f.length); }
function bankSameBank(x, y){ const a = bankWords(x).split(" ")[0], b = bankWords(y).split(" ")[0]; return !a || !b || a === b; }
// a person said which account the statement is (Post to Tally's question): asked no more
function bankStmtOk(st){ return !!(st && st.acctOk && st.acctOk === (bankDigits(st.acct) || "none")); }
// the statement against its account: null (it fits), or {other: the account of the client it is, or null; why: number |
// none (no number printed) | bank (another bank's)}
function bankStmtCheck(co, acc, raw, bank){
  if (!acc) return null;
  const n = bankStNo(raw), others = ((co && co.bankAccounts) || []).filter(a => a && a.id && a.id !== acc.id);
  if (n.none) return {other: null, why: "none"};
  const exact = a => !!n.full && !!bankNoFull(a.acct) && bankNo0(bankNoFull(a.acct)) === bankNo0(n.full);
  // (review 7, L3) another account counts as fitting a full number by its digits with leading zeros dropped too (asked:
  // "094781" may be 901294781's), its own account only by the digits as printed
  const loose = a => { const x = bankNo0(bankNoFull(a.acct)), y = bankNo0(n.full); return !!(x && y && (x.endsWith(y) || y.endsWith(x))); };
  // (review 9) another account fits by the same rule, loose (bankNoMay)
  const fit = bankNoFits(acc, n), oth = others.filter(a => bankNoMay(a, n) || loose(a)), other = others.find(exact) || (oth.length === 1 ? oth[0] : null);
  // (review 5) another account of the client fitting too: asked
  if (fit === false || others.some(exact) || oth.length) return {other: fit === true ? null : other, why: "number"};
  if (bank && acc.bank && !bankSameBank(bank, acc.bank)) return {other: null, why: "bank"};
  return null;
}
function bankStmtDiffers(co, acc, stNo){ return bankStmtCheck(co, acc, stNo, ""); }
// st (the statement, when there is one): its number and bank checked against the account unless a person said which
// account it is; a statement with no number is never confirmed by FinCom; stNo: a number alone ("" none printed; null: no
// statement, the guess FinCom keeps)
function bankLedgerDecide(co, acc, stNo, list, st){
  const out = (kind, o) => Object.assign({kind, pre: null, suggest: null}, o || {});
  if (!co || !acc || !acc.id) return out("ask");
  const leds = bankLedsOf(co.id, list), has = n => leds.find(l => bankNmK(l.name) === bankNmK(n)), c = choiceGet(co, "bank:" + acc.id);
  const raw = st ? st.acct : stNo, chk = st ? !bankStmtOk(st) : stNo != null, n = bankStNo(chk ? raw : ""), noNum = !!st ? !bankDigits(st.acct) : chk && n.none;
  const diff = chk ? bankStmtCheck(co, acc, raw, st ? st.bank : "") : null;
  if (diff) return out("which", diff);
  const aNo = bankNoFull(acc.acct), sNo = n.full ? (aNo && bankNoFits(acc, n) ? aNo : n.full) : "", a4 = bankDigits(acc.last4 || acc.acct).slice(-4);
  // (M2; review 4) the confirmed ledger's own full number against the account's number (always) and the statement's digits
  // (full, or the start and end a masked or short one shows): any contradiction is asked, never posted into; unless a
  // person picked that ledger again for this very statement (st.ledOk)
  const cl = c && c.state === "confirmed" && c.value && has(c.value), cn = cl && bankNoFull(cl.acNo);
  // (review 8, review 9) a ledger number that is only a last 4 or a mask ("XXXX4499") is compared too; the statement against
  // the ledger's number by the same rule (bankNoCmp: a digit it shows that is not the ledger's at its place is asked); the
  // ledger's number that is the account's own without its leading zeros is the account's number (lz), and the statement
  // is laid on the ledger's number as Tally has it
  const lk = cl && !cn ? bankKnow({acct: cl.acNo}) : null, lk4 = lk && lk.tail.length >= 4 ? lk.tail.slice(-4) : "", lz = !!(cn && aNo && bankNo0(cn) === bankNo0(aNo));
  const said = st && st.ledOk && (typeof st.ledOk === "string" ? {name: st.ledOk, no: ""} : st.ledOk);
  // (review 5) their say holds while that ledger's number in Tally is the one it had when they said it
  const vs = cn || (cl ? cl.acNo : "");
  const mism = !!((cn || (lk && /\d/.test(lk.p || lk.tail))) && !(said && bankNmK(said.name) === bankNmK(c.value) && (said.no || "") === (cn || "")) && (
    (cn && aNo && !lz) || (cn && !aNo && a4.length === 4 && !cn.endsWith(a4)) || (!cn && lk4 && a4.length === 4 && lk4 !== a4) ||
    (chk && (sNo ? (cn ? bankNo0(cn) !== bankNo0(sNo) : bankNoFits({acct: vs}, {full: sNo}) === false) : bankNoCmp({acct: vs}, n) === "no")) ||
    // (review 10, 6) the statement as printed laid on the ledger's own number: extra first digits that are not its own
    (chk && !!vs && bankNoCmp({acct: vs}, n) === "no")));
  if (cl && !mism) return out("ready");
  const no = sNo && aNo ? (sNo === aNo ? aNo : "") : sNo || aNo, ref = sNo || aNo, mk = (k, o) => out(k, Object.assign(mism ? {mismatch: c.value} : {}, o));
  const others = (co.bankAccounts || []).filter(a => a && a.id !== acc.id), twin = no && others.some(a => bankNo0(bankNoFull(a.acct)) === bankNo0(no) && bankNoFull(a.acct));
  // a person's earlier value for this account (saved before, unconfirmed, or confirmed and gone): never replaced quietly
  const person = c && c.value && (c.state === "confirmed" || c.old || c.unok || (c.by && c.by !== "FinCom")) ? c.value : "";
  if (no && !twin){
    // (review 4) the same number with its leading zeros dropped is the same number; nothing else is
    // (review 10, 6) never a ledger whose own number the statement as printed contradicts
    const by = leds.filter(l => bankNoFull(l.acNo) && bankNo0(bankNoFull(l.acNo)) === bankNo0(no) && !(chk && bankNoCmp({acct: bankNoFull(l.acNo)}, n) === "no"));
    // FinCom confirms only from a statement printing its full number (or, a statement a person tied, the account's own);
    // (review 10, 3) that number exactly, its leading zeros aside (a number that is only the end of it is asked)
    if (by.length === 1 && !bankLedOwner(co, acc, by[0].name, false)){
      // (and never while another bank ledger carries the same digits, too short to be a full number: "9955" and "000009955")
      const twinLed = leds.some(l => l !== by[0] && !bankNoFull(l.acNo) && !/[x*•#●]/i.test(String(l.acNo || "")) && bankDigits(l.acNo) && bankNo0(bankDigits(l.acNo)) === bankNo0(no));
      if (!noNum && !twinLed && !(chk && !n.full) && !(chk && bankNo0(n.full) !== bankNo0(bankNoFull(by[0].acNo))) && (!person || bankNmK(person) === bankNmK(by[0].name))) return mk("auto", {pre: by[0].name, how: "the only bank ledger with account number " + no});
      return mk("suggest", {suggest: by[0].name});
    }
  }
  const bank = bankWords(acc.bank), bw = bank.split(" ").filter(Boolean), l4 = bankDigits(acc.last4 || acc.acct).slice(-4);
  const otherBanks = others.map(a => bankWords(a.bank)).filter(w => w && w !== bank);
  const ok = l => {
    if (bankLedOwner(co, acc, l.name, true)) return false;
    const ln = bankNoFull(l.acNo), lm = bankDigits(l.acNo), nm = (String(l.name).match(/(\d{4,})\s*$/) || [])[1] || "", lw = " " + bankWords(l.name) + " ";
    if (ln && ref && bankNo0(ln) !== bankNo0(ref)) return false;
    if (ln && chk && bankNoCmp({acct: ln}, n) === "no") return false;
    if (ln && others.some(a => bankNoFull(a.acct) && bankNo0(bankNoFull(a.acct)) === bankNo0(ln)) && !(ref && bankNo0(ref) === bankNo0(ln))) return false;
    if (l4.length === 4 && ((!ln && lm.length >= 4 && !lm.endsWith(l4)) || (nm && !nm.endsWith(l4)))) return false;
    const xb = (String(l.name).toLowerCase().match(/([a-z]+)\s+bank\b/) || [])[1];
    if (xb && bw.length && !bw.includes(xb)) return false;
    if (otherBanks.some(w => lw.includes(" " + w + " ")) && !(bank && lw.includes(" " + bank + " "))) return false;
    return true;
  };
  const named = l => (bank && (" " + bankWords(l.name) + " ").includes(" " + bank + " ")) || (l4.length === 4 && bankDigits(l.name).endsWith(l4)) || (ref && bankNoFull(l.acNo) && bankNo0(bankNoFull(l.acNo)) === bankNo0(ref));
  const cand = new Map();
  leds.forEach(l => { if (named(l) && ok(l)) cand.set(bankNmK(l.name), l.name); });
  if (c && c.value && c.state !== "confirmed"){ const g = has(c.value); if (g && ok(g)) cand.set(bankNmK(g.name), g.name); }
  return cand.size === 1 ? mk("suggest", {suggest: Array.from(cand.values())[0]}) : mk("ask");
}
// a statement not fit to post into its account's ledger until a person says which account it is (or which ledger): the
// words, or ""
function bankStmtWhy(co, acc, st){
  if (!st || !acc) return "";
  const d = bankLedgerDecide(co, acc, null, null, st), n4 = bankDigits(st.acct).slice(-4), a4 = (acc.last4 || bankDigits(acc.acct).slice(-4)) || "?", tail = " Press Post to Tally to say which account it is. Nothing was posted.";
  if (d.mismatch) return "The number of " + d.mismatch + ", this bank account’s Tally ledger, is not this account’s or this statement’s (" + (bankNoSay(st.acct) || "··" + a4) + "). Press Post to Tally to choose the ledger. Nothing was posted.";
  if (d.kind !== "which" || bankStmtOk(st)) return "";
  if (d.why === "none") return "This statement shows no account number." + tail;
  if (d.why === "bank") return "This statement is of " + (st.bank || "another bank") + ", not of " + (acc.bank || "this bank account’s bank") + "." + tail;
  // (review 7) only middle digits shown, of another length than the account's number: said so
  const sn = bankStNo(st.acct);
  if (bankNoMid(acc, sn)) return "This statement shows only a few digits from the middle of its account number, so FinCom cannot tell which account it is." + tail;
  // (review 8) digits FinCom cannot place against what it knows of the account (its last 4): said so
  if (bankNoCmp(acc, sn) === "place") return "This statement shows only a few digits of its account number, none of its last 4, so FinCom cannot tell which account it is." + tail;
  // (review 5) the same last digits shown: said as another account, not "··4455 is not ··4455"
  if (bankNoFits(acc, sn) === true) return "This statement’s number fits more than one of this client’s bank accounts." + tail;
  // (review 7) a mask that does not end in digits: the digits it shows said as printed ("XXXX XXXX 99XX"), not "··99"
  const t4 = (sn.full || sn.tail || "").slice(-4);
  if (t4 && t4 === a4) return "This statement is of a different account that also ends in " + t4 + "." + tail;
  if (sn.pat && bankDigits(sn.pat) !== sn.tail) return "The digits this statement shows of its account number (" + String(st.acct).trim().slice(0, 40) + ") are not this bank account’s (··" + a4 + ")." + tail;
  return "This statement’s account number (··" + (t4 || n4) + ") is not this bank account’s (··" + a4 + ")." + tail;
}

// a bank line's answer from Tally (x); c: {b, cid, tname, now, pressAt, jobId, guesses, split}.
// Marks the line; returns {kind: posted | held | guard | unconfirmed | review | none | refused, x}
function bankAnswer(r, x1, c){
  const sp = c.split && c.split.get(String(r.id));
  if (sp && sp.refused){ r.postError = sp.refused; return {kind: "refused"}; }
  if (sp && sp.taken){ bankPosted(c.cid, r, Object.assign({}, sp.taken, {vchGuess: sp.guess, jobId: c.jobId}), c.tname, c.now, {queuedAt: c.pressAt, b: c.b}); return {kind: "posted", x: sp.taken}; }
  // bridge 2.1.4: the same voucher found in Tally just before posting: in Tally, with that voucher, not failed
  const x0 = x1 && postTaken(x1) ? Object.assign({}, x1, {vchGuess: (c.guesses && c.guesses.get(String(r.id))) || "", jobId: c.jobId}) : x1;
  const x = postAlready(x0) ? Object.assign({}, x0, {ok: true, verified: true, vchNumber: x0.vchNumber || x0.vchNo || ""}) : x0;
  // held by a posting still going on in FinCom's cloud: the line stays as it is, with those words
  if (x && x.held){ r.postError = plainMsg(x.message); return {kind: "held"}; }
  // the resend guard held it back, or the job's answer never came here: settled from that job's record, never sent again
  if (x && !x.ok && (x.alreadySent === true || (x.notAnswered === true && x.jobId))){
    const jb = x.notAnswered ? x.jobId : x.sentJob;
    if (jb && /^[A-Za-z0-9-]{8,64}$/.test(String(jb))) r.postJob = String(jb);
    r.postError = plainMsg(x.message) || "Tally did not confirm this entry.";
    return {kind: "guard"};
  }
  let out;
  if (x && x.ok && !postTaken(x) && !x.pendingCheck){
    const b = c.b; b.postedTags = b.postedTags || {}; b.postedTags[fpHash(r.fp || r.id)] = "unconfirmed:" + c.now;
    r.postError = billUnconf() + (x.verifyNote ? " [" + x.verifyNote + "]" : ""); out = {kind: "unconfirmed"};
  } else if (x && x.ok){ bankPosted(c.cid, r, x, c.tname, c.now, {queuedAt: c.pressAt, b: c.b}); out = {kind: "posted", x}; }
  else if (x && bankInReview(x)){ delete r.release; bankReviewMark(r, x, x.jobId || c.jobId); out = {kind: "review"}; }
  else if (x && bankNoneMade(x)){ bankNoneMark(r, Object.assign({company: c.tname}, x)); out = {kind: "none"}; }
  else { if (x && !x.alreadySent) delete r.release; r.postError = plainMsg(x && x.message) || "Tally did not confirm this entry."; out = {kind: "refused"}; }
  if (x && (x.ok || postAlready(x))){ delete r.release; delete r.postReview; }
  return out;
}
// a bill's answer from Tally; c: {cid, tname, now, pressAt}. Marks the bill; returns already | checkFailed | posted |
// unverified | held | refused
function billAnswer(e, x, c){
  if (postAlready(x)){ billAlready(c.cid, e, x, c.tname, c.now); return "already"; }
  if (postCheckFail(x)){ e.postCheckFailed = {at: c.now, message: plainMsg(x.message) || "Could not check Tally, not posted. Try again."}; e.postError = ""; return "checkFailed"; }
  if (x && postTaken(x)){ billPosted(c.cid, e, x, c.tname, c.now, {queuedAt: c.pressAt}); return "posted"; }
  // (review 7, M1) no answer came for it, or Tally took the request and its reply needs a look (outcomeUnknown,
  // needsReview, accepted): it may be in Tally, so never Ready and never sent again by a second press; it waits under
  // "Not confirmed in Tally" (Look in Tally's Day Book; It is in Tally: mark posted), as the Post page has such answers.
  // A reply saying Tally made none of it is Tally's refusal (below)
  const none = x && x.needsReview === true && !x.outcomeUnknown && !x.accepted && x.created != null && x.created !== "" && num(x.created) === 0 && !num(x.altered);
  if (x && x.ok === false && !none && (x.outcomeUnknown === true || x.needsReview === true || x.accepted === true)){
    e.postUnconfirmed = {at: c.now, company: x.company || c.tname, optional: false, pending: false};
    e.postError = plainMsg(x.message) || billUnconf(); return "unverified"; }
  if (x && x.ok){ e.postUnconfirmed = {at: c.now, company: x.company || c.tname, optional: /Optional/.test(x.verifyNote || ""), pending: !!x.pendingCheck};
    e.postError = (/Optional/.test(x.verifyNote || "") && x.message) ? plainMsg(x.message) : x.pendingCheck ? "Not confirmed by Tally yet: FinCom checks it in Tally by itself in a moment." : billUnconf() + (x.verifyNote ? " [" + x.verifyNote + "]" : ""); return "unverified"; }
  // held by a posting still going on in FinCom's cloud (waiting for Tally, or an earlier posting has it): the bill stays
  // as it is, with those words; that posting's result is marked on it when it comes (postReconcile)
  if (x && x.held){ e.postError = plainMsg(x.message); return "held"; }
  e.postError = plainMsg(x && x.message) || "Tally did not confirm this entry.";
  // (review 10, 5) no answer for it, or its posting in FinCom's cloud ended with none ("Not posted."), was cancelled or
  // failed: nothing of it reached Tally; back to review as on staging (never sent again by a second press). Only Tally's
  // plain refusal stays Approved
  if ((!x || /^(done|cancelled|failed)$/.test(String(x.status || ""))) && typeof unapply === "function") unapply(e, c.cid, {force: true});
  e.postFailedAt = c.now;          // (the second review) Tally's refusal stays Approved, with Tally's reason on it, under Errors
  return "refused";
}
// (review 6) a second press while a cloud posting waits for its company to be opened in Tally (PostRun.refuse): what waits
// and why, with Cancel that posting (the cancel the Post page has; the new press goes on once it has ended); one the Tally
// computer took and holds cannot be cancelled from here: opening the company in Tally there lets it finish. True when said
function postWaitSay(again){
  const cp = typeof CloudPost === "object" ? CloudPost.now : null, co = cp && S.companies[cp.cid], nm = co ? co.name : "another client", starts = PostRun.starts;
  // (review 7, L2) every entry of it held by an earlier posting (maybe another person's): that one is not this press's to
  // cancel here; said where it is
  if (cp && cp.status === "waiting" && cp.own === false){ toast("An earlier posting of these entries for " + nm + " is still waiting for " + cp.company + " to be opened in Tally. Open it there; that posting is on the Post page."); return true; }
  if (cp && cp.status === "waiting"){ toast("A posting for " + nm + " is waiting for " + cp.company + " to be opened in Tally. Open it there, or cancel that posting.", {actions: [{label: "Cancel that posting", run: () => postWaitCancel(cp, again, starts)}]}); return true; }
  if (cp && /^Waiting for/i.test(cp.message || "")){ toast("A posting for " + nm + " is with the Tally computer, waiting for " + cp.company + " to be opened in Tally there; it cannot be cancelled from here now. Open " + cp.company + " in Tally there and it finishes, then press Post again."); return true; }
  return false;
}
async function postWaitCancel(cp, again, starts){
  // (review 7, L1) the words of the cancel, never an object: a posting no longer waiting ({ok: false}: taken, finished, a
  // second click) said so; a refusal (only the firm's owner or staff may cancel) in the server's own words alone
  const said = e => String((e && typeof e === "object" ? (typeof e.message === "string" && e.message) || (typeof e.error === "string" && e.error) || "" : e) || "");
  let r;
  try { r = await TCloud.rpc("tally_post_cancel", {p_id: cp.id}); }
  catch (e){ const m = said(e); toast(/only the firm|42501/i.test(m + " " + (e && e.code)) ? m : "It could not be cancelled (" + postCloudSay(m || "no answer came") + "): the Tally computer may have taken it. Open " + cp.company + " in Tally there and it finishes."); return; }
  // (review 10, low 3) a refused press is never dropped in silence
  const notSent = again && !again.going ? " So this Post was not sent: press Post again when it has ended." : "";
  if (!r || r.ok === false){ toast("It has already started or finished." + notSent); return; }
  toast((r.warn && postCloudSay(r.warn)) || "Cancelled; nothing of it was sent to Tally.");
  if (again) again.going = true;      // (a second click of the same Cancel: this press goes on from the first)
  try { CloudJobs.load(true); } catch (e){}
  for (let i = 0; i < 40 && PostRun.busy(); i++) await new Promise(r => setTimeout(r, 500));
  // (review 7, L4) the press goes on only if no posting started since it was refused (a press made meanwhile is its own)
  if (!PostRun.busy() && again && (starts == null || PostRun.starts === starts)) again();
  else if (PostRun.busy() && again) toast("That posting has not ended yet." + notSent);
}
if (typeof globalThis === "object") Object.assign(globalThis, {bankStNo, bankKnow, bankNoCmp, bankNoMay, bankNoMid, bankNoSay, bankNoFits, bankSameBank, bankStmtOk, bankStmtCheck, bankStmtDiffers, bankLedgerDecide, bankStmtWhy, bankAnswer, billAnswer, bankLedIs, bankLedsOf, postWaitSay, postWaitCancel});
/* @react-lazy: end */
