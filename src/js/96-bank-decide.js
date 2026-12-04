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
// (review 3, M1; review 4) the number a statement prints, read from its longest run of digits and masks (an IFSC-style
// word beside it, "ZETA0001234 0011…", or words after it, "XXXX9900 (SB)", are not part of it): {full (unmasked, 6 digits
// or more), head/tail (the digits a masked or short one shows: "0011XXXXXX55", "XXXX4455", "4455"), masked, none}
function bankStNo(s){
  s = String(s || "").replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/gi, " ");
  const t = (s.match(/[0-9x*•](?:[0-9x*•\s.-]*[0-9x*•])?/gi) || []).reduce((a, x) => bankDigits(x).length > bankDigits(a).length ? x : a, "");
  // (review 6) the digits a mask shows are read from the number with its spaces, dots and dashes taken out: all the digits
  // before the first mask, all the digits after the last ("XXXX XXXX XX12 34" ends in 1234, never in 34)
  const p = t.replace(/[\s.-]/g, ""), masked = /[x*•]/i.test(p), d = bankDigits(p), full = !masked && d.length >= 6 ? d : "";
  return {full, head: masked ? (p.match(/^\d+/) || [""])[0] : "", tail: full ? "" : masked ? (p.match(/\d+$/) || [""])[0] : d, masked, none: !d, pat: masked ? p : ""};
}
// does a number fit the account: true, false, or null (nothing to compare). A full number fits the account's own (leading
// zeros aside), or is a part of it of 6 digits or more (the last 8 printed), or it with a prefix (the branch's digits); a
// masked or short one by the digits it shows, place by place against the full number when the lengths agree (review 5:
// never with its leading zeros dropped; an all-zero start is digits like any other; review 7: every digit it shows,
// wherever it sits, "XXXX XXXX 99XX" too); a mask showing only middle digits, of another length than the account's
// number, cannot be placed: it does not fit (asked); an account with no full number by its last 4 digits. Null only when
// the statement shows no digit to compare
function bankNoFits(a, n){
  const fa = bankFullNo(a && a.acct), af = bankNo0(fa), l4 = bankDigits(a && (a.last4 || a.acct)).slice(-4);
  // (review 7, L3) a part of the number compared with its zeros: "036189" is a part of 54189036189
  if (n.full){ const y = bankNo0(n.full); return af ? af === y || fa.endsWith(n.full) || (y.length >= 6 && (af.endsWith(y) || y.endsWith(af))) : l4.length === 4 ? n.full.endsWith(l4) : null; }
  const mid = !!n.pat && /\d/.test(n.pat) && !(n.head || n.tail);
  if (fa && n.pat && n.pat.length === fa.length) return [...n.pat].every((ch, i) => !/\d/.test(ch) || ch === fa[i]);
  if (fa && mid) return false;
  if (!(n.head || n.tail)) return null;
  if (fa) return (!n.tail || fa.endsWith(n.tail)) && (!n.head || fa.startsWith(n.head));
  return l4.length === 4 && n.tail ? (n.tail.length >= 4 ? n.tail.endsWith(l4) : l4.endsWith(n.tail)) : null;
}
function bankSameBank(x, y){ const a = bankWords(x).split(" ")[0], b = bankWords(y).split(" ")[0]; return !a || !b || a === b; }
// a person said which account the statement is (Post to Tally's question): asked no more
function bankStmtOk(st){ return !!(st && st.acctOk && st.acctOk === (bankDigits(st.acct) || "none")); }
// the statement against its account: null (it fits), or {other: the account of the client it is, or null; why: number |
// none (no number printed) | bank (another bank's)}
function bankStmtCheck(co, acc, raw, bank){
  if (!acc) return null;
  const n = bankStNo(raw), others = ((co && co.bankAccounts) || []).filter(a => a && a.id && a.id !== acc.id);
  if (n.none) return {other: null, why: "none"};
  const exact = a => !!n.full && !!bankFullNo(a.acct) && bankNo0(bankFullNo(a.acct)) === bankNo0(n.full);
  // (review 7, L3) another account counts as fitting a full number by its digits with leading zeros dropped too (asked:
  // "094781" may be 901294781's), its own account only by the digits as printed
  const loose = a => { const x = bankNo0(bankFullNo(a.acct)), y = bankNo0(n.full); return !!(x && y && (x.endsWith(y) || y.endsWith(x))); };
  const fit = bankNoFits(acc, n), oth = others.filter(a => bankNoFits(a, n) === true || loose(a)), other = others.find(exact) || (oth.length === 1 ? oth[0] : null);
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
  const aNo = bankFullNo(acc.acct), sNo = n.full ? (aNo && bankNoFits(acc, n) ? aNo : n.full) : "", a4 = bankDigits(acc.last4 || acc.acct).slice(-4);
  // (M2; review 4) the confirmed ledger's own full number against the account's number (always) and the statement's digits
  // (full, or the start and end a masked or short one shows): any contradiction is asked, never posted into; unless a
  // person picked that ledger again for this very statement (st.ledOk)
  const cl = c && c.state === "confirmed" && c.value && has(c.value), cn = cl && bankFullNo(cl.acNo);
  const said = st && st.ledOk && (typeof st.ledOk === "string" ? {name: st.ledOk, no: ""} : st.ledOk);
  // (review 5) their say holds while that ledger's number in Tally is the one it had when they said it
  const mism = !!(cn && !(said && bankNmK(said.name) === bankNmK(c.value) && (said.no || "") === (cn || "")) && ((aNo && bankNo0(cn) !== bankNo0(aNo)) || (!aNo && a4.length === 4 && !cn.endsWith(a4)) ||
    (chk && (sNo ? bankNo0(cn) !== bankNo0(sNo) : bankNoFits({acct: cn}, n) === false))));
  if (cl && !mism) return out("ready");
  const no = sNo && aNo ? (sNo === aNo ? aNo : "") : sNo || aNo, ref = sNo || aNo, mk = (k, o) => out(k, Object.assign(mism ? {mismatch: c.value} : {}, o));
  const others = (co.bankAccounts || []).filter(a => a && a.id !== acc.id), twin = no && others.some(a => bankNo0(bankFullNo(a.acct)) === bankNo0(no) && bankFullNo(a.acct));
  // a person's earlier value for this account (saved before, unconfirmed, or confirmed and gone): never replaced quietly
  const person = c && c.value && (c.state === "confirmed" || c.old || c.unok || (c.by && c.by !== "FinCom")) ? c.value : "";
  if (no && !twin){
    // (review 4) the same number with its leading zeros dropped is the same number; nothing else is
    const by = leds.filter(l => bankFullNo(l.acNo) && bankNo0(bankFullNo(l.acNo)) === bankNo0(no));
    // FinCom confirms only from a statement printing its full number (or, a statement a person tied, the account's own)
    if (by.length === 1 && !bankLedOwner(co, acc, by[0].name, false)){
      if (!noNum && !(chk && !n.full) && (!person || bankNmK(person) === bankNmK(by[0].name))) return mk("auto", {pre: by[0].name, how: "the only bank ledger with account number " + no});
      return mk("suggest", {suggest: by[0].name});
    }
  }
  const bank = bankWords(acc.bank), bw = bank.split(" ").filter(Boolean), l4 = bankDigits(acc.last4 || acc.acct).slice(-4);
  const otherBanks = others.map(a => bankWords(a.bank)).filter(w => w && w !== bank);
  const ok = l => {
    if (bankLedOwner(co, acc, l.name, true)) return false;
    const ln = bankFullNo(l.acNo), lm = bankDigits(l.acNo), nm = (String(l.name).match(/(\d{4,})\s*$/) || [])[1] || "", lw = " " + bankWords(l.name) + " ";
    if (ln && ref && bankNo0(ln) !== bankNo0(ref)) return false;
    if (ln && others.some(a => bankFullNo(a.acct) && bankNo0(bankFullNo(a.acct)) === bankNo0(ln)) && !(ref && bankNo0(ref) === bankNo0(ln))) return false;
    if (l4.length === 4 && ((!ln && lm.length >= 4 && !lm.endsWith(l4)) || (nm && !nm.endsWith(l4)))) return false;
    const xb = (String(l.name).toLowerCase().match(/([a-z]+)\s+bank\b/) || [])[1];
    if (xb && bw.length && !bw.includes(xb)) return false;
    if (otherBanks.some(w => lw.includes(" " + w + " ")) && !(bank && lw.includes(" " + bank + " "))) return false;
    return true;
  };
  const named = l => (bank && (" " + bankWords(l.name) + " ").includes(" " + bank + " ")) || (l4.length === 4 && bankDigits(l.name).endsWith(l4)) || (ref && bankFullNo(l.acNo) && bankNo0(bankFullNo(l.acNo)) === bankNo0(ref));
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
  if (d.mismatch) return "The number of " + d.mismatch + ", this bank account’s Tally ledger, is not this account’s or this statement’s (··" + (n4 || a4) + "). Press Post to Tally to choose the ledger. Nothing was posted.";
  if (d.kind !== "which" || bankStmtOk(st)) return "";
  if (d.why === "none") return "This statement shows no account number." + tail;
  if (d.why === "bank") return "This statement is of " + (st.bank || "another bank") + ", not of " + (acc.bank || "this bank account’s bank") + "." + tail;
  // (review 7) only middle digits shown, of another length than the account's number: said so
  const sn = bankStNo(st.acct), af = bankFullNo(acc.acct);
  if (af && sn.pat && /\d/.test(sn.pat) && !(sn.head || sn.tail) && sn.pat.length !== af.length) return "This statement shows only a few digits from the middle of its account number, so FinCom cannot tell which account it is." + tail;
  // (review 5) the same last digits shown: said as another account, not "··4455 is not ··4455"
  if (bankNoFits(acc, sn) === true) return "This statement’s number fits more than one of this client’s bank accounts." + tail;
  // (review 7) a mask that does not end in digits: the digits it shows said as printed ("XXXX XXXX 99XX"), not "··99"
  if (sn.pat && !sn.tail) return "The digits this statement shows of its account number (" + String(st.acct).trim().slice(0, 40) + ") are not this bank account’s (··" + a4 + ")." + tail;
  return (n4 && n4 === a4 ? "This statement is of a different account that also ends in " + n4 + "." : "This statement’s account number (··" + n4 + ") is not this bank account’s (··" + a4 + ").") + tail;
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
  e.postFailedAt = c.now;          // (the second review) it stays Approved, with Tally's reason on it, under Errors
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
  if (!r || r.ok === false){ toast("It has already started or finished."); return; }
  toast((r.warn && postCloudSay(r.warn)) || "Cancelled; nothing of it was sent to Tally.");
  try { CloudJobs.load(true); } catch (e){}
  for (let i = 0; i < 40 && PostRun.busy(); i++) await new Promise(r => setTimeout(r, 500));
  // (review 7, L4) the press goes on only if no posting started since it was refused (a press made meanwhile is its own)
  if (!PostRun.busy() && again && (starts == null || PostRun.starts === starts)) again();
}
if (typeof globalThis === "object") Object.assign(globalThis, {bankStNo, bankNoFits, bankSameBank, bankStmtOk, bankStmtCheck, bankStmtDiffers, bankLedgerDecide, bankStmtWhy, bankAnswer, billAnswer, bankLedIs, bankLedsOf, postWaitSay, postWaitCancel});
/* @react-lazy: end */
