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
// (next-fix-bank-open: every drawing of the Bank page asked it, each ledger's group chain: 4,188 ledgers, 60-90 ms of a
// 4x slower CPU a drawing) kept while the list, its groups and the books are the same
let bankLedsK = null;
function bankLedsOf(cid, list){ try {
  const l = list || Ledgers.list(cid) || [], bk = S.books, k = [cid, l, l.length, Ledgers.ver, bk, bk && bk.groups, bk && bk.ledInfo, S.bank && S.bank.ledgers, Ledgers.st[cid], Ledgers.st[cid] && Ledgers.st[cid].parents, typeof knownLedgers === "function" && knownLedgers()];
  if (!bankLedsK || k.some((x, i) => x !== bankLedsK.k[i])) bankLedsK = {k, v: l.filter(x => x && x.name && bankLedIs(cid, x))};
  return bankLedsK.v.slice();
} catch (e){ return []; } }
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
  // (review 12, low 2) an IFSC beside the number is left out; a mask of 11 places whose 5th place is 0 ("XXXX0XX4455") is not one
  s = String(s || "").replace(/\b([A-Z]{4})0[A-Z0-9]{6}\b/gi, (m, b) => /^x{4}$/i.test(b) ? m : " ").replace(/\b(br|brn|branch)\.?(\s*code)?\s*[:#-]?\s*\d+/gi, " ").replace(/(^|[^#\w*•●])#(?=[\s:]+[0-9x*•#●])/gi, "$1 ");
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
  // (fix round 6) a kept last 4 that is only the last digits of the mask's own digit run ("00112233XXXX" kept with
  // "2233", as an upload keeps it) is not its end (bankEnd4): never laid on the mask's last places
  return {F: "", p: n.pat, head: n.head, tail: n.tail.length >= 4 || l4.length !== 4 || (n.masked && l4 === bankDigits(a.acct).slice(-4)) ? n.tail : l4};
}
// (fix round 4) an account's last 4 digits, only when they are known to be its end: its full number's, the last places
// of its stored mask, or a last 4 kept beside it; never the first digits of a mask whose end is unknown ("0011XXXXXXXX"),
// nor a kept last 4 that is only the last digits of such a mask's digit run ("1122XXXXXX44" kept with "2244", as an
// upload makes it). "" when the end is not known
function bankEnd4(a){
  const n = bankStNo(a && a.acct), l4 = bankDigits(a && a.last4).slice(-4);
  if (n.masked && n.tail.length >= 4) return n.tail.slice(-4);
  if (l4.length === 4 && !(n.masked && l4 === bankDigits(a.acct).slice(-4))) return l4;
  return n.full ? n.full.slice(-4) : !n.masked && n.tail.length >= 4 ? n.tail.slice(-4) : "";
}
// (review 11) THE RULE, one for every account, however it is known. The account's number in the forms it may be printed
// in: a full number as kept, with its leading zeros dropped (one by one) and with zeros before it up to the printed
// length (closed: no place before or after it); else what is known of it, a stored mask (its last 4 laid on its last
// places) or its last 4 alone (open: places before it are not known). (review 12) A stored mask whose first places hold
// digits knows its first places as a full number does (head: compared from the start too).
function bankForms(a, L){
  const k = bankKnow(a), out = [];
  if (k.F){ for (let x = k.F; ; x = x.slice(1)){ out.push({s: x, closed: true}); if (!/^0/.test(x) || x.length < 2) break; }
    for (let z = 1; k.F.length + z <= L; z++) out.push({s: "0".repeat(z) + k.F, closed: true});
    return out; }
  let s = k.p || k.tail;
  if (k.p && k.tail.length >= 4 && bankDigits(k.p.slice(-4)).length < 4) s = k.p.slice(0, -4) + k.p.slice(-4).split("").map((c, i) => /\d/.test(c) ? c : k.tail.slice(-4)[i]).join("");
  return /\d/.test(s) ? [{s, closed: false, head: !!(k.p && k.head)}] : [];
}
// the printed number (n, from bankStNo) against an account (a): "yes" (it fits: some alignment has no known digit that
// contradicts and at least two known digits compared), "no" (every alignment has a contradicting digit), "place" (none
// contradicts, but fewer than two digits could be compared), "prefix" (review 12: the account's full number is printed
// whole at the end, with other digits before it, a branch code maybe: it may be this account, but it is not its number
// as kept), or null (nothing to compare: no digit printed, or the account shows none). The alignments, the same for
// every account: from the end always; from the start (the printed first digits on the account's first places, every
// other digit from the end) when the account's first places are known (its full number, or a stored mask that shows its
// first digits) and the printed number is a mask that shows a first digit. A printed digit on a place the account does
// not have contradicts when the account's full number is known, else that place is not known.
function bankNoCmp(a, n){
  const P = n.full || n.pat || n.tail || "", L = P.length, H = n.pat ? (n.head || "").length : 0, F = bankKnow(a).F;
  // (fix round 3, high 3) a mask with as many places as the number kept is laid on it place by place, or on the number
  // printed without ANY of its leading zeros (review 11); never on one with only some of them dropped ("01XXXXXX44" is
  // not 0011223344)
  const forms = n.pat && F.length === L ? bankForms(a, L).filter(f => f.s === F || !/^0/.test(f.s)) : bankForms(a, L);
  if (!/\d/.test(P) || !forms.length) return null;
  let best = "no";
  const rank = {no: 0, place: 1, prefix: 2};
  for (const f of forms) for (const start of (f.closed || f.head) && H ? [false, true] : [false]){
    let bad = false, pre = false, hit = 0;
    for (let i = 0; i < L && !bad; i++){
      const c = P[i]; if (c < "0" || c > "9") continue;
      const at = start && i < H ? i : f.s.length - L + i;
      if (at < 0 || at >= f.s.length){ if (f.closed){ if (at < 0 && !start) pre = true; else bad = true; } continue; }
      const w = f.s[at]; if (w < "0" || w > "9") continue;
      if (w !== c) bad = true; else hit++;
    }
    if (!bad && !pre && hit >= 2) return "yes";
    const got = bad ? "no" : pre ? (hit === f.s.length && hit >= 6 ? "prefix" : "no") : "place";
    if (rank[got] > rank[best]) best = got;
  }
  return best;
}
// true (fits), false (asked), or null (nothing to compare)
function bankNoFits(a, n){ const c = bankNoCmp(a, n); return c === "yes" ? true : c == null ? null : false; }
// (review 12) the rule's answer says the printed number is not this one as kept: a contradicting digit, or digits before it
const bankNoNot = c => c === "no" || c === "prefix";
// an account in words: its bank and last 4 ("Zeta Bank ··4455"); (review 13, lows 1, 2, 9) ONE label for the words and the
// options of the question: no last 4 known, the number as stored ("Zeta Bank 1122XXXXXX"), never "··?" nor its first
// digits as its last; among: the accounts said with it, and when another of them would read the same, the number known
// tells them apart ("Zeta Bank 001122334455")
function bankAccNo(a){ const k = bankKnow(a), t = bankEnd4(a);   // (fix round 6) its last 4 only when known to be its end
  return t ? "··" + t : /\d/.test(k.p) ? String(a.acct).replace(/\s+/g, " ").trim() : ""; }
// (review 14, low) two that still read the same (the same bank and the same known number, or none): told apart by their
// place in the client's bank accounts (co), as Bank settings lists them
const bankAccOther = (o, a) => o && o !== a && !(a && a.id && o.id === a.id);
function bankAccSay1(a, among){
  const nm = (a && a.bank) || "Bank", no = bankAccNo(a), say = nm + (no ? " " + no : " (no number saved)");
  const twin = (among || []).some(o => bankAccOther(o, a) && ((o.bank || "Bank") === nm && bankAccNo(o) === no));
  const k = bankKnow(a), whole = k.F || (/\d/.test(k.p) ? String(a.acct).replace(/\s+/g, " ").trim() : "");
  return twin && whole && whole !== no ? nm + " " + whole : say;
}
function bankAccSay(a, among, co){
  const s = bankAccSay1(a, among);
  if (!co || !(among || []).some(o => bankAccOther(o, a) && bankAccSay1(o, among) === s)) return s;
  const i = (co.bankAccounts || []).findIndex(x => x && a && (x === a || (a.id && x.id === a.id)));
  return i < 0 ? s : s + " (account " + (i + 1) + " in Bank settings)";
}
// the statement's number in words: as printed; its last digits ("··4455") only for a plain number whose last 4 are not
// vs4 (the last 4 it is said against)
function bankNoSay(raw, vs4){ const n = bankStNo(raw), d = n.full || (n.pat ? "" : n.tail), p = String(raw || "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (n.none) return ""; return d && vs4 && d.slice(-4) !== vs4 ? "··" + d.slice(-4) : p; }
// the last 4 of a new account made from the statement: only when 4 last digits are printed
function bankNoLabel(raw){ const n = bankStNo(raw), d = n.full || n.tail; return d.length >= 4 ? "··" + d.slice(-4) : ""; }
function bankSameBank(x, y){ const a = bankWords(x).split(" ")[0], b = bankWords(y).split(" ")[0]; return !a || !b || a === b; }
// a person said which account the statement is (Post to Tally's question): asked no more
function bankStmtOk(st){ return !!(st && st.acctOk && st.acctOk === (bankDigits(st.acct) || "none")); }
// the statement against its account: null (its account is the only one it fits, or its account shows no number and no
// other account fits), or {why: number | none (no number printed) | bank (another bank's), fits: EVERY account of the
// client it fits (its own among them when it fits), other: the one other account it fits when its own does not, cmp:
// the rule's answer for its own account}
function bankStmtCheck(co, acc, raw, bank){
  if (!acc) return null;
  const n = bankStNo(raw), all = ((co && co.bankAccounts) || []).filter(a => a && a.id);
  if (n.none) return {other: null, why: "none", fits: []};
  // (review 12, 5) another account whose whole number is printed with digits before it may be the statement's too
  // (review 14, low) ... but not when the printed number is this account's own full number as kept (its zeros aside):
  // the digits before the other's number are then this account's, not a branch code
  const F = bankKnow(acc).F, own = !!(n.full && F && bankNo0(n.full) === bankNo0(F));
  const cmp = bankNoCmp(acc, n), fits = all.filter(a => { const r = a.id === acc.id ? cmp : bankNoCmp(a, n); return r === "yes" || (a.id !== acc.id && r === "prefix" && !(own && cmp === "yes")); }), oth = fits.filter(a => a.id !== acc.id);
  if (oth.length || (cmp !== "yes" && cmp != null)) return {other: cmp !== "yes" && oth.length === 1 ? oth[0] : null, why: "number", fits, cmp};
  if (bank && acc.bank && !bankSameBank(bank, acc.bank)) return {other: null, why: "bank", fits};
  return null;
}
function bankStmtDiffers(co, acc, stNo){ return bankStmtCheck(co, acc, stNo, ""); }
// the words for "which account is it?" (why number), from what the rule found and nothing else
function bankWhichSay(co, acc, raw, d){
  const fits = (d && d.fits) || [], p = bankNoSay(raw), a4 = bankKnow(acc).tail.slice(-4), nm = (co && co.name) || "this client";
  const all = fits.concat([acc]), mine = bankAccNo(acc) || "no number saved", n = bankStNo(raw), k = bankKnow(acc);
  if (fits.length >= 2) return "This statement’s number (" + p + ") fits more than one of " + nm + "’s bank accounts: " + fits.map(a => bankAccSay(a, all, co)).join(", ") + ".";
  // (review 12, low 1) its own account has no number to compare: said so, never "··?"
  if (fits.length === 1 && d && d.cmp == null) return "This statement’s number (" + p + ") fits " + bankAccSay(fits[0], all, co) + "; this bank account (" + ((acc && acc.bank) || "Bank") + ") has no number saved to compare.";
  if (fits.length === 1) return "This statement’s number (" + p + ") fits " + bankAccSay(fits[0], all, co) + ", not this bank account (" + bankAccSay(acc, all, co) + ").";
  // (review 13, low 10) the account's whole number printed with other digits before it: said so
  if (d && d.cmp === "prefix") return "This statement’s number (" + p + ") has extra digits before this bank account’s number (" + mine + ").";
  // (review 13, low 4) a mask showing only first digits is said against the account's first digits, when they are known
  const head = n.pat && n.head && !n.tail ? (k.F || k.head || "").slice(0, Math.max(n.head.length, 4)) : "";
  if (d && bankNoNot(d.cmp)) return n.pat ? "The digits this statement shows of its account number (" + p + ") are not this bank account’s (" + (head ? "starts " + head + "…" : mine) + ")."
    : "This statement’s account number (" + bankNoSay(raw, a4) + ") is not this bank account’s (" + mine + ").";
  return "This statement shows only a few digits of its account number (" + p + "), so FinCom cannot tell which account it is.";
}
// st (the statement, when there is one): its number and bank checked against the account unless a person said which
// account it is; a statement with no number is never confirmed by FinCom; stNo: a number alone ("" none printed; null: no
// statement, the guess FinCom keeps)
function bankLedgerDecide(co, acc, stNo, list, st){
  const out = (kind, o) => Object.assign({kind, pre: null, suggest: null}, o || {});
  if (!co || !acc || !acc.id) return out("ask");
  const leds = bankLedsOf(co.id, list), has = n => leds.find(l => bankNmK(l.name) === bankNmK(n)), c = choiceGet(co, "bank:" + acc.id);
  const raw = st ? st.acct : stNo, chk = st ? !bankStmtOk(st) : stNo != null, n = bankStNo(chk ? raw : ""), noNum = !!st ? !bankDigits(st.acct) : chk && n.none;
  const diff = chk ? bankStmtCheck(co, acc, raw, st ? st.bank : "") : null;
  // (fix round 1, high 1) a person's "this account" (acctOk) skips only the account check above: the statement's printed
  // number (nl) is still laid on the confirmed ledger's Tally number below, and only st.ledOk overrides a contradiction
  const nl = st ? bankStNo(raw) : n;
  if (diff) return out("which", diff);
  const aNo = bankNoFull(acc.acct), sNo = n.full ? (aNo && bankNoFits(acc, n) ? aNo : n.full) : "", a4 = bankEnd4(acc);
  // (fix round 4) a4: the account's last 4 only when they are known to be its end (bankEnd4); when they are not, a ledger's
  // number is never said to be "not this account's" and the posting goes on, as on staging
  // (M2; review 4) the confirmed ledger's own full number against the account's number (always) and the statement's digits
  // (full, or the start and end a masked or short one shows): any contradiction is asked, never posted into; unless a
  // person picked that ledger again for this very statement (st.ledOk)
  const cl = c && c.state === "confirmed" && c.value && has(c.value), cn = cl && bankNoFull(cl.acNo);
  // (review 8, review 9) a ledger number that is only a last 4 or a mask ("XXXX4499") is compared too; the statement against
  // the ledger's number by the same rule (bankNoCmp: a digit it shows that is not the ledger's at its place is asked); the
  // ledger's number that is the account's own without its leading zeros is the account's number (lz), and the statement
  // is laid on the ledger's number as Tally has it
  const lk = cl && !cn ? bankKnow({acct: cl.acNo}) : null, lk4 = lk && lk.tail.length >= 4 ? lk.tail.slice(-4) : "", lz = !!(cn && aNo && bankNo0(cn) === bankNo0(aNo));
  // (review 12, 2) the statement against a ledger's number: not it when THE RULE finds it is not; a ledger's full number
  // that is the account's own, zeros aside, is the account's number (the statement is laid on either form)
  const con = (x, m = n) => { if (!bankNoNot(bankNoCmp({acct: x}, m))) return false; const xf = bankNoFull(x); return !(xf && aNo && xf !== aNo && bankNo0(xf) === bankNo0(aNo) && !bankNoNot(bankNoCmp({acct: aNo}, m))); };
  const said = st && st.ledOk && (typeof st.ledOk === "string" ? {name: st.ledOk, no: ""} : st.ledOk);
  // (review 5) their say holds while that ledger's number in Tally is the one it had when they said it
  const vs = cn || (cl ? cl.acNo : "");
  // (fix round 3) which of the two it is, for the words: the ledger's number is not what is kept of the account (acctNot:
  // its full number, else its last 4), the statement's printed number is not the ledger's (stNot)
  // a ledger's number in Tally against what is kept of the account: not it when both are full and differ (zeros aside),
  // or its last 4 are not the account's
  // (fix round 5) or, the account kept as a mask, THE RULE finds its full number against the digits the mask shows
  const accNot = l => { const f = bankNoFull(l.acNo), k = f ? null : bankKnow({acct: l.acNo}), k4 = k && k.tail.length >= 4 ? k.tail.slice(-4) : "";
    return !!((f && aNo && bankNo0(f) !== bankNo0(aNo)) || (f && !aNo && a4.length === 4 && !f.endsWith(a4)) || (!f && k4 && a4.length === 4 && k4 !== a4) || (f && !aNo && /\d/.test(bankKnow(acc).p) && bankNoCmp(acc, bankStNo(f)) === "no")); };
  const acctNot = !!cl && accNot(cl), stNot = !!vs && con(vs, nl);
  const mism = !!((cn || (lk && /\d/.test(lk.p || lk.tail))) && !(said && bankNmK(said.name) === bankNmK(c.value) && (said.no || "") === (cn || "")) && (
    acctNot ||
    // (review 11) the statement as printed against the ledger's own number by THE RULE (its leading zeros dropped or kept):
    // a digit the rule finds contradicting in every alignment is asked
    // (fix round 1, high 1) after a person's "this account" too, whatever that ledger's number is: their say settles which
    // account, never the ledger
    stNot));
  if (cl && !mism) return out("ready");
  const no = sNo && aNo ? (sNo === aNo ? aNo : "") : sNo || aNo, ref = sNo || aNo, mk = (k, o) => out(k, Object.assign(mism ? {mismatch: c.value, ledNo: vs, acctNot, stNot} : {}, {not: k === "auto" ? [] : leds.filter(l => /\d/.test(String(l.acNo || "")) && con(bankNoFull(l.acNo) || l.acNo, nl)).map(l => l.name)}, o));
  const others = (co.bankAccounts || []).filter(a => a && a.id !== acc.id), twin = no && others.some(a => bankNo0(bankNoFull(a.acct)) === bankNo0(no) && bankNoFull(a.acct));
  // a person's earlier value for this account (saved before, unconfirmed, or confirmed and gone): never replaced quietly
  const person = c && c.value && (c.state === "confirmed" || c.old || c.unok || (c.by && c.by !== "FinCom")) ? c.value : "";
  const bank = bankWords(acc.bank), bw = bank.split(" ").filter(Boolean), l4 = a4;
  const otherBanks = others.map(a => bankWords(a.bank)).filter(w => w && w !== bank);
  const ok = l => {
    if (bankLedOwner(co, acc, l.name, true)) return false;
    const ln = bankNoFull(l.acNo), lm = bankDigits(l.acNo), nm = (String(l.name).match(/(\d{4,})\s*$/) || [])[1] || "", lw = " " + bankWords(l.name) + " ";
    if (ln && ref && bankNo0(ln) !== bankNo0(ref)) return false;
    // (fix round 2) the statement's printed number (nl) after a person's 'This account' too: a ledger it contradicts is never
    // suggested; nor the confirmed ledger the question names as not matching (mism)
    // (fix round 3) whatever is kept of that ledger's number in Tally: full, a last 4 or a mask
    // ... nor one whose number is not what is kept of the account: taken, it would be asked about at once
    if (/\d/.test(String(l.acNo || "")) && (con(ln || l.acNo, nl) || accNot(l))) return false;
    if (mism && bankNmK(l.name) === bankNmK(c.value)) return false;
    if (ln && others.some(a => bankNoFull(a.acct) && bankNo0(bankNoFull(a.acct)) === bankNo0(ln)) && !(ref && bankNo0(ref) === bankNo0(ln))) return false;
    if (l4.length === 4 && ((!ln && lm.length >= 4 && !lm.endsWith(l4)) || (nm && !nm.endsWith(l4)))) return false;
    const xb = (String(l.name).toLowerCase().match(/([a-z]+)\s+bank\b/) || [])[1];
    if (xb && bw.length && !bw.includes(xb)) return false;
    if (otherBanks.some(w => lw.includes(" " + w + " ")) && !(bank && lw.includes(" " + bank + " "))) return false;
    return true;
  };
  if (no && !twin){
    // (review 4) the same number with its leading zeros dropped is the same number; nothing else is
    // (review 10, 6) never a ledger whose own number the statement as printed contradicts
    // (fix round 1, high 1) after a person's "this account" too: the statement as printed (nl) against each ledger's number
    // (fix round 2) never the confirmed ledger the question names as not matching (mism)
    const by = leds.filter(l => bankNoFull(l.acNo) && bankNo0(bankNoFull(l.acNo)) === bankNo0(no) && !con(bankNoFull(l.acNo), nl) && !(mism && bankNmK(l.name) === bankNmK(c.value)));
    // FinCom confirms only from a statement printing its full number (or, a statement a person tied, the account's own);
    // (review 10, 3) that number exactly, its leading zeros aside (a number that is only the end of it is asked)
    if (by.length === 1 && !bankLedOwner(co, acc, by[0].name, false)){
      // (and never while another bank ledger carries the same digits, too short to be a full number: "9955" and "000009955")
      const twinLed = leds.some(l => l !== by[0] && !bankNoFull(l.acNo) && !new RegExp("[" + BANK_MK + "]|\\.{2,}", "i").test(String(l.acNo || "")) && bankDigits(l.acNo) && bankNo0(bankDigits(l.acNo)) === bankNo0(no));
      // (fix round 1, high 2) nor while another bank ledger's number (full, a mask or a last 4) may be this number too: one
      // that ends with it or is its end (the rule's "yes" or "prefix"), nor, when the account keeps no full number of its
      // own (the statement is the only witness), into a ledger named for another bank: those are a suggestion for a person
      // to confirm, as on staging
      const nN = bankStNo(no), rival = leds.some(l => l !== by[0] && /\d/.test(String(l.acNo || "")) && ["yes", "prefix"].includes(bankNoCmp({acct: l.acNo}, nN)));
      const bw0 = bankWords(acc.bank).split(" ").filter(Boolean), xb0 = (String(by[0].name).toLowerCase().match(/([a-z]+)\s+bank\b/) || [])[1], lw0 = " " + bankWords(by[0].name) + " ";
      const elseBank = !aNo && (!!(xb0 && bw0.length && !bw0.includes(xb0)) || others.some(a => { const w = bankWords(a.bank); return w && w !== bankWords(acc.bank) && lw0.includes(" " + w + " ") && !(bankWords(acc.bank) && lw0.includes(" " + bankWords(acc.bank) + " ")); }));
      // (fix round 1, high 1) never over a confirmed ledger whose number the statement contradicts (mism): asked
      if (!mism && !noNum && !twinLed && !rival && !elseBank && !(chk && !n.full) && !(chk && bankNo0(n.full) !== bankNo0(bankNoFull(by[0].acNo))) && (!person || bankNmK(person) === bankNmK(by[0].name))) return mk("auto", {pre: by[0].name, how: "the only bank ledger with account number " + no});
      // (fix round 2) when another ledger may be this account (rival) or the one ledger is named for another bank (elseBank),
      // it is the suggestion only if it passes ok() (never another bank's ledger); else the named candidates below decide
      if ((!rival && !elseBank) || ok(by[0])) return mk("suggest", {suggest: by[0].name});
      // (fix round 3, low 4) ... and when it carries the account's own full number and is not the suggestion (named for
      // another bank), no other ledger is suggested in its place
      if (aNo) return mk("ask");
    }
  }
  const named = l => (bank && (" " + bankWords(l.name) + " ").includes(" " + bank + " ")) || (l4.length === 4 && bankDigits(l.name).endsWith(l4)) || (ref && bankNoFull(l.acNo) && bankNo0(bankNoFull(l.acNo)) === bankNo0(ref));
  const cand = new Map();
  leds.forEach(l => { if (named(l) && ok(l)) cand.set(bankNmK(l.name), l.name); });
  if (c && c.value && c.state !== "confirmed"){ const g = has(c.value); if (g && ok(g)) cand.set(bankNmK(g.name), g.name); }
  return cand.size === 1 ? mk("suggest", {suggest: Array.from(cand.values())[0]}) : mk("ask");
}
// (fix round 3) why the confirmed ledger (d.mismatch) is asked about, the true cause and nothing else: its number in Tally
// is not what is kept of the account (the statement fits it: never "not this statement's"), or the statement's printed
// number is not the ledger's (the ledger's fits the account: never "not this account's"), or neither (q: the question
// names the statement; a line's own Post says both)
function bankLedWhy(acc, raw, d, q){
  // (fix round 4) a number is said only with 4 digits or more known to be its end: never "(··)" nor a mask's first digits
  const l = bankKnow({acct: d.ledNo}), a = bankKnow(acc), lt = l.F || l.tail, at = a.F || bankEnd4(acc), same = lt.slice(-4) === at.slice(-4), no = x => same ? x : "··" + x.slice(-4), br = x => x.length >= 4 ? " (" + no(x) + ")" : "";
  const s = bankNoSay(raw, lt.slice(-4)) || "··" + bankDigits(raw).slice(-4);
  // (fix round 5) the end not known: the account is named by its mask as kept ("0011XXXXXX55")
  const am = at.length >= 4 ? br(at) : /\d/.test(a.p) ? " (" + String(acc.acct).replace(/\s+/g, " ").trim() + ")" : "";
  if (!d.stNot) return "The number of " + d.mismatch + " in Tally" + br(lt) + " is not this bank account’s number" + am + ".";
  if (d.acctNot && !q) return "The number of " + d.mismatch + ", this bank account’s Tally ledger, is not this account’s or this statement’s (" + s + ").";
  return "This statement’s account number (" + s + ") is not the number of " + d.mismatch + ", this bank account’s Tally ledger.";
}
// a statement not fit to post into its account's ledger until a person says which account it is (or which ledger): the
// words, or ""
function bankStmtWhy(co, acc, st){
  if (!st || !acc) return "";
  const d = bankLedgerDecide(co, acc, null, null, st), a4 = (acc.last4 || bankDigits(acc.acct).slice(-4)) || "?", tail = " Press Post to Tally to say which account it is. Nothing was posted.";
  if (d.mismatch) return bankLedWhy(acc, st.acct, d) + " Press Post to Tally to choose the ledger. Nothing was posted.";
  if (d.kind !== "which" || bankStmtOk(st)) return "";
  if (d.why === "none") return "This statement shows no account number." + tail;
  if (d.why === "bank") return "This statement is of " + (st.bank || "another bank") + ", not of " + (acc.bank || "this bank account’s bank") + "." + tail;
  // (review 11) what THE RULE found, and nothing else
  return bankWhichSay(co, acc, st.acct, d) + tail;
}

// a bank line's answer from Tally (x); c: {b, cid, tname, now, pressAt, jobId, guesses, split}.
// Marks the line; returns {kind: posted | held | guard | unconfirmed | review | none | refused, x}
function bankAnswer(r, x1, c){
  const sp = c.split && c.split.get(String(r.id));
  if (sp && sp.refused){ r.postError = sp.refused; return {kind: "refused"}; }
  if (sp && sp.held){ delete r.release; bankReviewMark(r, sp.held, c.jobId); return {kind: "review"}; }
  if (sp && sp.taken){ bankPosted(c.cid, r, Object.assign({}, sp.taken, {vchGuess: sp.guess, jobId: c.jobId}), c.tname, c.now, {queuedAt: c.pressAt, b: c.b}); return {kind: "posted", x: sp.taken}; }
  // bridge 2.1.4: the same voucher found in Tally just before posting: in Tally, with that voucher, not failed
  const x0 = x1 && postTaken(x1) ? Object.assign({}, x1, {vchGuess: (c.guesses && c.guesses.get(String(r.id))) || "", jobId: c.jobId}) : x1;
  const x = postAlready(x0) ? Object.assign({}, x0, {ok: true, verified: true, vchNumber: x0.vchNumber || x0.vchNo || ""}) : x0;
  // (next-zero-exceptions) held back by the check before sending (lib/zeroExc.js): nothing went to Tally; never "already in
  // an earlier posting": the line stays to post, with why (counted with the lines not posted)
  if (x && x.gate){ r.postError = plainMsg(x.message); return {kind: "gate"}; }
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
  // (second review F3) sent once more already and set aside again: held, never a third time
  else if (x && bankParked(x) && num(r.parkedSent) >= 1){ delete r.release; bankReviewMark(r, Object.assign({}, x, {again: true}), x.jobId || c.jobId); out = {kind: "review"}; }
  else if (x && bankParked(x)){ bankParkedMark(r, x, x.jobId || c.jobId); out = {kind: "none"}; }
  else { if (x && !x.alreadySent) delete r.release; r.postError = plainMsg(x && x.message) || "Tally did not confirm this entry."; out = {kind: "refused"}; }
  if (x && (x.ok || postAlready(x))){ delete r.release; delete r.postReview; delete r.postParked; }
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
  if (x && x.gate){ e.postError = plainMsg(x.message); return "gate"; }   // (next-zero-exceptions) held before sending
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
  // (review 13, low 6) it had already ended and nothing posts now: this press goes on, never "when it has ended"
  if ((!r || r.ok === false) && (PostRun.busy() || !again || again.going || (starts != null && PostRun.starts !== starts))){ toast("It has already started or finished." + notSent); return; }
  // (review 14) {ok: false} is taken, being posted or finished: the posting is looked at, and only a posting that ended is
  // said to have finished (one the Tally computer has is said so: it cannot be stopped from here); the press goes on,
  // and says itself what it posts (pressPost), or why nothing (never "now posting" before that is known)
  if (!r || r.ok === false){
    again.going = true;
    let j = null; try { j = typeof CloudPost === "object" && CloudPost.row ? await CloudPost.row(cp.id) : null; } catch (e){}
    const st = j && j.status;
    // (check round 1, low 2) the Tally computer has that posting and the refused press is the same client's: never sent
    // again on top of it (it may hold the same lines); said once, with the one next step
    // (fix round 1, low 7) one held for its check with Tally is the Tally computer's too
    const chkg = !!(j && j.checking), ended = ["done", "failed", "cancelled"].includes(st) && !chkg, onTally = !ended && (["taken", "running"].includes(st) || chkg);
    const held = onTally && !!again.cid && again.cid === cp.cid;
    toast(ended ? "That posting had already finished, so nothing was cancelled."
      : onTally ? (chkg && !["taken", "running"].includes(st) ? "That posting is being checked with Tally now, so it could not be cancelled." : "That posting is being posted on the Tally computer now, so it could not be cancelled.") + (held ? " So this Post was not sent: press Post again when it has ended." : "")
      : "That posting had already started or finished, so it could not be cancelled.");
    try { CloudJobs.load(true); } catch (e){}
    if (held) return;
    if (!PostRun.busy() && (starts == null || PostRun.starts === starts)) again();
    else toast("Another posting started meanwhile, so this Post was not sent: press Post again when it has ended.");
    return;
  }
  toast((r.warn && postCloudSay(r.warn)) || "Cancelled; nothing of it was sent to Tally.");
  if (again) again.going = true;      // (a second click of the same Cancel: this press goes on from the first)
  try { CloudJobs.load(true); } catch (e){}
  for (let i = 0; i < 40 && PostRun.busy(); i++) await new Promise(r => setTimeout(r, 500));
  // (review 7, L4) the press goes on only if no posting started since it was refused (a press made meanwhile is its own)
  // (review 13, low 5; review 14) the press goes on and says itself what it sends (pressPost, once it is known something
  // can go), or why nothing was posted: never "now posting" before that is known
  if (!PostRun.busy() && again && (starts == null || PostRun.starts === starts)) again();
  else if (PostRun.busy() && again) toast("That posting has not ended yet." + notSent);
}
// next-fix-bank-narration (review of 61954fea3): a line's fingerprint (bankNewRows, src/js/22) ends with its narration's
// first 30 letters, so a statement read again by a newer reader (its narration read better: the footer or the reference
// out of it) gives some lines a new fingerprint. A line posted, its statement deleted, the statement uploaded again: such
// a line is still known by its date, amounts and the balance after it (bankFpBal; never a line with no balance or no
// amount). Each line FinCom knows posted gets a tag by that too, beside its own, naming the line it came from
// (bankTagBal: at each posting, as a statement opens, as one is deleted; taken off with its own: bankUntag, src/js/22).
// Such a match is never taken as In Tally by itself (two lines of one day can share date, amount and balance: 100 out,
// 100 in, 100 out): the line is asked about, as one posted from a deleted statement (bankBalSeen; markGone and
// bankGoneAsk, app/src/parts/bank/goneSent.js), never posted without that answer (bankGuard1).
function bankFpBal(fp){ const p = String(fp || "").split("|"); return p.length > 5 && p[4] !== "" && (+p[2] || +p[3]) ? p.slice(0, 5).join("|") : ""; }
function bankTagBal(b, rows){
  const t = b.postedTags = b.postedTags || {};
  let n = 0;
  (rows || b.rows || []).forEach(r => { const k = r && bankFpBal(r.fp), h = k && fpHash(r.fp || r.id), v = h && t[h]; if (v && !t["b:" + fpHash(k)]){ t["b:" + fpHash(k)] = v + "\n" + h; n++; } });
  return n;
}
// when this line was posted as another reading of it, by date, amounts and balance ("" when not, or not sure): never
// a line with a tag of its own, nor where the statement open has two lines of that key, or the line the tag came from
// (ix: the statement's lines' tags and how many lines have each key, worked out once for many lines: bankBalIdx)
function bankBalIdx(b){
  const h = new Set(), c = new Map();
  (b.rows || []).forEach(x => { h.add(fpHash(x.fp || x.id)); const k = bankFpBal(x.fp); if (k) c.set(k, (c.get(k) || 0) + 1); });
  return {h, c};
}
function bankBalSeen(b, r, ix){
  const t = (b && b.postedTags) || {}, k = r && bankFpBal(r.fp), v = k && t["b:" + fpHash(k)];
  if (!v || t[fpHash(r.fp || r.id)]) return "";
  const [at, src] = String(v).split("\n"), x = ix || bankBalIdx(b);
  if (/^optional:/.test(at) || x.h.has(src) || x.c.get(k) > 1) return "";
  return at.replace(/^(tally|unconfirmed):/, "") || "?";
}
// guard 1: this computer's own record of lines already posted, whatever happened to the statement since (never one
// posted as an Optional voucher: not in the books, next-posting-followups). A line known only by date, amounts and
// balance not answered for (goneSent.ok: Post again) is left out of this posting, marked, and said. Returns the ids to
// post, or false when none is left.
function bankGuard1(b, ids){
  bankTagBal(b);
  const t = b.postedTags, out = [], ix = bankBalIdx(b);
  b.rows.forEach(r => {
    if (r.state !== "ready" || (ids && !ids.includes(r.id))) return;
    const tag = t[fpHash(r.fp || r.id)], seen = !tag && bankBalSeen(b, r, ix);
    if (tag && !/^optional:/.test(tag)){ r.prevState = r.state; r.state = "intally"; r.matchedAt = new Date().toISOString(); r.tallyHow = "posted by FinCom on " + fmtDate(String(tag).slice(0, 10)); }
    else if (seen && !(r.goneSent && r.goneSent.ok)){ r.goneSent = r.goneSent || {at: seen, bal: 1}; out.push(r.id); }
  });
  if (!out.length) return ids;
  toast(out.length + (out.length === 1 ? " line looks" : " lines look") + " posted to Tally before (same date, amount and balance as one FinCom posted), so " + (out.length === 1 ? "it was" : "they were") + " not posted: press Post to be asked.");
  const rest = b.rows.filter(r => r.state === "ready" && (!ids || ids.includes(r.id)) && !out.includes(r.id)).map(r => r.id);
  return rest.length ? rest : false;
}
if (typeof globalThis === "object") Object.assign(globalThis, {bankFpBal, bankTagBal, bankBalIdx, bankBalSeen, bankGuard1, bankStNo, bankKnow, bankEnd4, bankAccNo, bankNoCmp, bankForms, bankAccSay, bankNoSay, bankNoLabel, bankWhichSay, bankNoFits, bankNoNot, bankSameBank, bankStmtOk, bankStmtCheck, bankStmtDiffers, bankLedgerDecide, bankStmtWhy, bankLedWhy, bankAnswer, billAnswer, bankLedIs, bankLedsOf, postWaitSay, postWaitCancel});
/* @react-lazy: end */
