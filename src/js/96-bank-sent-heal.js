/* @react-lazy: begin 96-bank-sent-heal.js (the React app loads this file with the Bank screen and Post automatically: app/src/screens/Bank.jsx, app/src/lib/autopost.js; build.py react_parts) */
/* ================================================================== */
/* Bank lines a posting of this computer already put in Tally          */
/* (owner, 26-Oct-2026 19:31 IST, ITSEasy Solutions: 41 lines)         */
/* ================================================================== */
// Tally created the 41 vouchers of job 3cca4219 (ids up to 2447), but the page had stopped following that job before its
// last request was answered, so the 41 stayed ready; pressed again, the bridge's resend guard refused them all ("already
// sent from this computer on … job 3cca4219") and the page called them "41 not posted". Callers in src/js/24 and 20 check
// that these names exist (a page that never opened the Bank screen behaves as before).
// 26-Oct-2026 (ITSEasy, 41 lines): the Tally id of each line of a batch Tally took whole (CREATED = n, no errors): the n
// ids end at LASTVCHID in the order sent (batchEnd-n+1 .. batchEnd). Only an inference, kept apart (vchGuess, inferred),
// never as the line's voucher id; only for a request every one of whose n answers is here and taken. Map id -> id guessed
function bankBatchGuesses(results){
  const out = new Map(), groups = new Map();
  [].concat(results || []).forEach(x => {
    if (!x || !postTaken(x) || x.vchId || num(x.altered) > 0 || !/^\d+$/.test(String(x.batchEnd || "")) || !(num(x.batchN) > 1)) return;   // (an altered one: ids not in order)
    const k = x.batchEnd + "|" + (x.sentAt || "");
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(x);
  });
  groups.forEach(g => { const n = num(g[0].batchN), end = +g[0].batchEnd; if (g.length === n) g.forEach((x, i) => out.set(String(x.id), String(end - n + 1 + i))); });
  return out;
}
// The resend guard's own record (owner, 26-Oct-2026, ITSEasy): a line the bridge would not send again ("already sent
// from this computer on … job X") IS in Tally when that job's answer for it was taken (Tally's reply, read back, altered).
// The job's record on the bridge (/jobs?id=X, kept on that computer) settles it: such a line is marked posted from that
// answer (its batch's ids, the job, when it went), never sent again. A job whose answer for the line was not taken (Tally
// created fewer than it was sent, a line error, no answer) leaves the line for review. Also for a line whose posting this
// page stopped following before the job ended (notAnswered, r.postJob). Returns {n, at, batchEnd, rows}.
async function bankJobAnswers(jobId, memo){
  if (memo && memo.has(jobId)) return memo.get(jobId);
  let j = null;
  try { j = await Bridge.call("/jobs?id=" + encodeURIComponent(jobId), null, 15000); } catch (e){ j = null; }
  const got = j && ["done", "failed", "cancelled"].includes(j.status) ? j : null;
  if (memo) memo.set(jobId, got);
  return got;
}
function bankJobOf(r){
  if (r.postJob) return String(r.postJob);
  const m = String(r.postError || "").match(/already sent from this computer on .*?, job ([A-Za-z0-9-]{8,64})/);
  return m ? m[1] : "";
}
// (a part of a posting run: its client kept while it waits, src/js/00-core.js PostRun)
function bankSentHeal(cid, rows, tname, ids){ return PostRun.with(PostRun.cur, bankSentHealRun(cid, rows, tname, ids)); }
function* bankSentHealRun(cid, rows, tname, ids){
  const out = {n: 0, at: "", batchEnd: "", rows: [], refused: [], review: []};
  const b = B();
  // next-fix-posted-marks: first, the lines FinCom's posting register already has in Tally (its copy as read: nothing
  // is asked of the cloud or of Tally for it, and with no register read nothing is marked): never sent again
  // (review M2: in the first moments after a page is opened, the register's first read is waited for, 2 seconds at most)
  if (b && b.cid === cid && typeof postRegReady === "function") try { yield postRegReady(cid, b); } catch (e){ console.error(e); }
  if (!b || b.cid !== cid || typeof Bridge !== "object" || !Bridge.on() || !Bridge.up()) return out;
  const todo = [].concat(rows || []).filter(r => r.state === "ready" && (!ids || ids.has(r.id)) && bankJobOf(r));
  if (!todo.length) return out;
  const memo = new Map(), co = CO(cid), rowOf = new Map(b.rows.map(q => [String(q.id), q]));
  tname = tname || co.tallyName || (TCloud.book(cid) || {}).company || co.name;
  // migration 111: with the cloud's posting register, the register alone says whether a line is in Tally (never this page's
  // reading of a job's answer): in_tally -> marked posted from the record; refused -> Tally's words; anything else stays
  if (typeof PostReg === "object"){ yield PostReg.load(cid, true); }
  for (const r of todo){
    const rg = typeof postRegOf === "function" ? postRegOf(cid, r.id) : undefined;
    if (rg && (typeof postRegMine !== "function" || postRegMine(cid, rg))){   // (never from a record of another Tally company)
      if (rg.state === "in_tally"){ const x = postRegResult(rg); bankPosted(cid, r, Object.assign({}, x, {jobId: rg.job_id}), rg.company || tname, x.sentAt, {by: postMyName(), queuedAt: rg.queued_at || ""}); out.n++; out.rows.push(r); if (!out.at || x.sentAt > out.at) out.at = x.sentAt; }
      else if (rg.state === "refused"){ r.postError = "Not in Tally: Tally refused this line (" + (postReasonText(rg.tally_words) || "no words") + ")."; delete r.postJob; out.refused.push(r); }
      continue;
    }
    // (16-Dec-2026) a line of a batch made in part that Check with Tally did not find: held, never read back to "part"
    if (r.postReview && r.postReview.held === "out") continue;
    let job = bankJobOf(r), x = null, j = null;
    // the job named, or the earlier one its own record names (at most three steps back)
    for (let hop = 0; hop < 3 && job; hop++){
      j = yield bankJobAnswers(job, memo);
      x = j && [].concat(j.results || []).find(q => q && String(q.id) === String(r.id));
      if (x && !x.ok && x.alreadySent && x.sentJob && x.sentJob !== job){ job = String(x.sentJob); continue; }
      break;
    }
    // a request Tally took all but the lines its errors name (bankPartialSplit): those lines say why, the rest are posted
    const sp = x && !x.ok && x.needsReview ? bankPartialSplit(j.results, rowOf).get(String(r.id)) : null;
    if (sp && sp.refused){ r.postError = sp.refused; delete r.postJob; out.refused.push(r); continue; }
    if (sp && sp.held){ delete r.release; bankReviewMark(r, sp.held, job); out.review.push(r); continue; }
    if (sp && sp.taken) x = sp.taken;
    // 30-Oct-2026 (Fingate, job 488f8f64: Tally created 8 of 50 and 16 of 37): a line of a batch Tally made only partly
    // keeps Tally's own words and the batch's counts, never the guard's "already sent from this computer"
    if (x && bankNoneMade(x)){ bankNoneMark(r, Object.assign({company: j.company || tname}, x)); out.refused.push(r); continue; }
    // (second review F3) a line FinCom sent once more already, set aside again: held, never a third time
    if (x && bankParked(x) && num(r.parkedSent) >= 1){ delete r.release; bankReviewMark(r, Object.assign({}, x, {again: true}), job); out.review.push(r); continue; }
    if (x && bankParked(x)){ bankParkedMark(r, x, job); out.refused.push(r); continue; }
    // (review F6 of 16-Dec-2026) held in Tally's Import Exceptions: its release taken away, as bankAnswer does
    if (x && !postTaken(x) && bankInReview(x)){ if (bankParkedHeld(x)) delete r.release; bankReviewMark(r, x, job); out.review.push(r); continue; }
    if (!x || !postTaken(x)) continue;
    const guess = sp ? sp.guess : bankBatchGuesses(j.results).get(String(r.id));
    const at = x.sentAt || j.finishedAt || j.updatedAt || new Date().toISOString();
    bankPosted(cid, r, Object.assign({}, x, {jobId: job, vchGuess: guess || ""}), j.company || tname, at, {by: postMyName(), queuedAt: j.startedAt || ""});
    out.n++; out.rows.push(r);
    if (!out.at || at > out.at) out.at = at;
    if (+x.batchEnd > +(out.batchEnd || 0)) out.batchEnd = String(x.batchEnd);
  }
  if (out.n){ learnRows(out.rows, "sent"); saveBank({rows: true, posted: true}); }
  else if (out.refused.length || out.review.length) saveBank({rows: true});
  return out;
}
// ---------- a batch Tally made only partly (owner, 30-Oct-2026, Fingate Advisory Services) ----------
// Bridge 2.4.9 sends bank lines 50 to a request. Tally's reply to a request counts what it made (CREATED, LASTVCHID) and
// gives its line errors, never WHICH voucher it refused; so every line of a request where it made fewer than it was sent
// needs review (the bridge's rule A2), and the bridge keeps them all on its record as sent (its resend guard). Before
// this, the page put Tally's words on the line once, and the next Post replaced them with the guard's "already sent
// from this computer on …", and the line sat "ready" for ever: 87 lines of one statement (24 of them in Tally, 63 not)
// with no word of Tally's left. Now each such line keeps r.postReview {job, created, n, batchEnd, at, words}, its
// postError says what Tally said, and Check with Tally (bankCheckReview) settles it from a read of the bank ledger.
function bankInReview(x){ return !!(x && !bankNoneMade(x) && !bankParked(x) && (x.needsReview === true || x.outcomeUnknown === true || (x.ok === false && x.accepted === true) || bankParkedHeld(x))); }
// review F3 (16-Dec-2026): Tally holds the entry in its Import Exceptions (bridge 2.5.31 parked; exceptions counted with a
// missing ledger or master named; a reply it took in part with exceptions counted). Not in the books, so a read of the
// bank ledger never finds it, yet accepting it there later books it: never released, never sent again.
// Its kind (the second review of 16-Dec-2026, F2/F3): "" not held | master (a ledger or other master not in Tally) |
// number (no voucher number, or no word at all) | given (a number FinCom gave it, and no word why) | part (a batch Tally
// made only some of, no word of this line's own: Check with Tally finds whether it is in) | out (that, and not found).
// F2: Tally refused it outright in its own words (every line it did not make has a word, none of them a missing master
// or voucher number, e.g. "Voucher totals do not match!"): refused, not held, whatever the batch's exceptions count
const BANK_MISSING_RE = /does\s*not\s*exist|referenced master|master\s*is\s*missing|not\s*found|could\s*not\s*find/i;
const BANK_NONO_RE = /voucher\s*no\.?\s*is\s*missing/i;
const BANK_LEDNM_RE = /Ledger\s*['‘’"]([^'‘’"]+)['‘’"]\s*does\s*not\s*exist/gi;
// (re-review, 16-Dec-2026) the FinCom Bridge's own notes on a reply (why it gave no voucher number; 2.5.32's "Tally holds it
// in its Import Exceptions list ..."): read apart, never said as Tally's words
const BANK_NOTE_RE = /\s*(?:Tally numbers .{1,120}? by hand; FinCom could not |FinCom sent no voucher number for |Tally holds it in its Import Exceptions list|how Tally numbers this voucher type|the entry has no date to find|this computer's record of the numbers|the copy (?:holds|does not cover))[\s\S]*$/;
function bankHeldOwn(x){ return [].concat((x && x.lineError) || []).map(e => plainMsg(e)).filter(Boolean); }
function bankHeldKind(x){
  if (!x || x.ok === true || x.outcomeUnknown === true || x.alreadySent === true) return "";
  if (x.again === true) return "again";
  const exc = num(x.exceptions) > 0, own = bankHeldOwn(x), w = own.concat(x.tally_words || [], x.message || "").join(" ");
  if (!(x.parked === true || (exc && BANK_MISSING_RE.test(w)) || (exc && x.needsReview === true && x.accepted === true))) return "";
  const n = Math.max(1, num(x.batchN)), made = num(x.created) + num(x.altered);
  // (re-review) the bridge's parked mark is this line's own verdict (2.5.31 / 2.5.32: set aside, read back and not found),
  // in a batch made in part too
  const own1 = x.parked === true || x.heldOwn === true;
  if (!own1 && own.length && !own.some(e => BANK_MISSING_RE.test(e) || BANK_NONO_RE.test(e)) && own.length >= n - made) return "";
  if (!own1 && n > 1 && made > 0) return "part";
  if (BANK_MISSING_RE.test(w.replace(BANK_NOTE_RE, ""))) return "master";
  if (!own.length && String(x.vchNumber || "").trim()) return "given";
  // (re-review) "no voucher number" only when Tally said so; no words: Tally did not say why
  return own.some(e => BANK_NONO_RE.test(e)) || BANK_NONO_RE.test(String(x.message || "").replace(BANK_NOTE_RE, "")) ? "number" : "unsaid";
}
function bankParkedHeld(x){ return !!bankHeldKind(x); }
// a stored line (r.postReview) Tally holds: its kind as marked, or, for a line put in review before 16-Dec-2026 (no held
// mark), from its stored words when they count exceptions or name Import Exceptions (F1 of the second review: with no
// record of the job to read, on another computer or with the FinCom Bridge down, it was released and sent again)
const BANK_EXC_RE = /exceptions [1-9]|Import Exceptions/i, BANK_REPLY_RE = /^Tally('s reply| reported an exception)/i;
// (fourth review) the counts as stored: exceptions only when the words or counts show them (or Tally took the line and
// made nothing, which only an exception does); Tally's words after the reply's counts read as its own
function bankHeldOld(r){
  const v = r.postReview, ws = [].concat(v.words || []).map(String), all = ws.concat(r.postError || "").join(" ");
  // (fifth review, 2) the counts FinCom's posting record keeps for it, where read; still none, with Tally's words of a missing
  // master on a line it took: cannot tell, so held (the two steps release it)
  const reg = typeof PostReg === "object" && PostReg.readable === true && typeof B === "function" && B() && PostReg.by[B().cid] && PostReg.by[B().cid].m ? PostReg.by[B().cid].m.get(String(r.id)) : null;
  const all2 = all + " " + (reg && typeof reg.tally_words === "string" ? reg.tally_words : "");
  const ec = all2.match(/exceptions\s+(\d+)/i), er = /errors\s+[1-9]/i.test(all2), counted = /created\s+\d+\s+of\s+\d+/i.test(all2);
  const exc = ec ? num(ec[1]) : /Import Exceptions/i.test(ws.join(" ")) || ws.some(w => BANK_NONO_RE.test(w)) || (v.accepted === true && num(v.created) === 0 && !er) || (v.accepted === true && !er && !counted && BANK_MISSING_RE.test(ws.join(" "))) ? 1 : 0;
  const own = ws.filter(w => !BANK_REPLY_RE.test(w)).concat(...ws.filter(w => /^Tally's reply:/i.test(w)).map(w => w.replace(BANK_NOTE_RE, "").replace(/^[\s\S]*?created \d+ of \d+(?:,\s*[a-z]+\s+\d+)*\s*:?/i, "").split(/\s*\|\s*/).map(g => g.trim()).filter(Boolean)));
  return {ok: false, needsReview: true, accepted: true, exceptions: exc, errors: er ? 1 : 0, batchN: num(v.n) || 1, created: num(v.created),
    lineError: own, message: ws.filter(w => BANK_REPLY_RE.test(w)).join(" ")};
}
// a register's words (FinCom's posting record, needs review: the bridge took it) read by the same rule (src/js/98)
function bankRegHeld(w){
  const t = String(w || ""), m = t.match(/created\s+(\d+)\s+of\s+(\d+)/i);
  return bankHeldIs({state: "ready", postReview: {words: [t], created: m ? num(m[1]) : 0, n: m ? num(m[2]) : 1, accepted: true}, postError: ""});
}
// (fourth review, 1) a held line the person released on the Post page ("I deleted it from Tally's Import Exceptions and
// Tally does not have it"), the posting record saying released since it was held: no longer held, goes again once
// (fifth review) only by a check asked AND confirmed after the held reply (its time, r.postReview.at, compared as a time:
// unknown, never), the posting record released or sending since: a check confirmed on an earlier round never frees it.
// The cloud sending it again itself (the check's resent, or the record queued / sent): said, and not released here (the
// posting record's guard keeps the page from sending it too)
const bankAt = x => Date.parse(String(x || "")) || 0;
function bankHeldFreeOk(r, g, ck){
  const h = bankAt(r && r.postReview && r.postReview.at);
  return !!(h && g && ["released", "queued", "sent"].includes(g.state) && bankAt(g.changed_at) > h && ck && ck.state === "confirmed" && bankAt(ck.asked_at) > h && bankAt(ck.confirmed_at) > h);
}
function bankHeldFree(r, g, ck){
  if (!bankHeldFreeOk(r, g, ck)) return false;
  const sending = g.state !== "released" || ck.resent === true;
  delete r.postReview;
  if (sending){ delete r.release; if (g.job_id) r.postJob = String(g.job_id); }
  else r.release = {at: String(g.changed_at), by: "FinCom", why: "Deleted from Tally's Import Exceptions and not in Tally, confirmed on Post to Tally"};
  r.postError = "Deleted from Tally's Import Exceptions and not in Tally (confirmed on Post to Tally): " + (sending ? "FinCom is sending it again now." : "it goes again with the next Post to Tally, once.");
  return true;
}
function bankHeldIs(r){
  const v = r && r.postReview;
  if (!v || v.unknown) return "";
  if (v.held) return typeof v.held === "string" ? v.held : (bankHeldKind(bankHeldOld(r)) || "number");
  // (next-auto-finish) the kind Tally made nothing of that goes again by itself (bankParkedIs) is not held
  if (bankParkedIs(r)) return "";
  // (re-review HIGH) a line Tally took (accepted) that kept Tally's own words of a missing master or voucher number: held
  const ws = [].concat(v.words || []).join(" ");
  return BANK_EXC_RE.test(ws + " " + (r.postError || "")) || BANK_NONO_RE.test(ws) || (v.accepted === true && BANK_MISSING_RE.test(ws)) ? bankHeldKind(bankHeldOld(r)) : "";
}
// held for certain (not a line of a batch made in part, which Check with Tally may still find): the post report's count
function bankHeldFirm(r){ const k = bankHeldIs(r); return !!k && k !== "part"; }
// a line stored before 16-Dec-2026 that Tally holds: marked held with words of its kind (never "Post it again")
function bankHeldUp(r){
  const k = bankHeldIs(r);
  if (!k || (r.postReview.held && r.postReview.held === k)) return k;
  r.postReview.held = k; delete r.release;
  r.postError = bankHeldSay(k, bankHeldOld(r));
  return k;
}
// the words for a held line, by its kind, plain (never a computer's name, never the bridge's numbering note)
function bankHeldSay(k, x){
  const own = bankHeldOwn(x), msg = plainMsg(x.message || "").replace(BANK_NOTE_RE, "").replace(/^[\s\S]*?created \d+ of \d+(?:,\s*[a-z]+\s+\d+)*\s*:?/i, "").trim();
  const led = [...new Set(own.concat(msg).join(" | ").match(BANK_LEDNM_RE) || [])].map(m => m.replace(BANK_LEDNM_RE, "$1").trim());
  const said = (own.length ? own.join("; ") : msg).replace(/[.!\s]+$/, "");
  if (k === "master") return led.length === 1
    ? "Tally is holding this entry in its Import Exceptions because the ledger '" + led[0] + "' is not in Tally. Create that ledger in Tally and accept the entry there; FinCom will not send it again."
    : "Tally is holding this entry in its Import Exceptions because a ledger or other master it uses is not in Tally" + (said ? " (Tally said: " + said + ")" : "") + ". Create it in Tally and accept the entry there; FinCom will not send it again.";
  if (k === "again") return "Tally set this entry aside in its Import Exceptions again after FinCom sent it once more, so FinCom does not send it a third time. Look at it in Tally and accept it there; FinCom will not send it again.";
  if (k === "part") return "Tally made only some of this batch (" + (num(x.created) + num(x.altered)) + " of the " + num(x.batchN) + " lines sent together) and does not say which. FinCom checks the bank ledger in Tally to see whether this one is in: press Check with Tally. FinCom will not send it again by itself.";
  if (k === "given") return "Tally is holding this entry in its Import Exceptions; its reply does not say why (it was sent with voucher no. " + String(x.vchNumber).trim() + "). Look at it in Tally and accept it there; FinCom will not send it again by itself.";
  // (the review that passed, nit) words of Tally's that name no master: said as they are
  if (k === "unsaid" && said && own.length) return "Tally is holding this entry in its Import Exceptions. Tally said: " + said + ". Look at it in Tally and accept it there; FinCom will not send it again by itself.";
  if (k === "unsaid") return "Tally is holding this entry in its Import Exceptions; Tally did not say why. Look at it in Tally and accept it there; FinCom will not send it again by itself.";
  return "Tally is holding this entry in its Import Exceptions (no voucher number). FinCom will not send it again by itself.";
}
// 19-Nov-2026 (owner): a request Tally refused whole ("created 0 of 39": "Could not set 'SVCurrentCompany' to ...") is
// not in review: Tally said plainly it made none, and the bridge keeps no record of it (bridge-go/post.go
// acceptedForgetMany), so the line may go again. Only with Tally's counts there, both 0, an answer, nothing accepted
function bankNoneMade(x){
  return !!(x && x.ok === false && x.needsReview === true && x.outcomeUnknown !== true && x.accepted !== true && x.alreadySent !== true &&
    x.created !== undefined && x.created !== null && x.created !== "" && num(x.created) === 0 && num(x.altered) === 0);
}
// next-auto-finish (the owner, 16-Dec-2026: "if any entry is pending, it should automatically come and entry should not be
// held..it should go"; staging: 144 lines of one statement answered "created 0 of 1, exceptions 1", Tally's Import
// Exceptions, "Voucher No. is missing", all "Needs review" and nothing ready to post): Tally made nothing of the line's
// request (created 0, altered 0, exceptions or errors counted, nothing ignored, an answer) though the bridge kept it on its
// record (accepted: set aside). Not in the books: the line is ready to post again at once; the press asks FinCom's cloud
// to release it from its earlier posting and send it again (migration 234, postEarlier), with a voucher number where
// bridge 2.5.31 can give one. Never in review, never Check with Tally
function bankParked(x){
  return !!(x && x.ok === false && x.accepted === true && x.outcomeUnknown !== true && x.alreadySent !== true && x.notAnswered !== true && x.held !== true &&
    x.created !== undefined && x.created !== null && x.created !== "" && num(x.created) === 0 && num(x.altered) === 0 && num(x.ignored) === 0 && (num(x.exceptions) > 0 || num(x.errors) > 0) && !String(x.vchId || "").trim() && bankResendKind(x));
}
// review F4 (16-Dec-2026): only the "Voucher No. is missing" kind goes again by itself: no number given, no missing ledger or
// master named, and (set aside in Import Exceptions) no words of Tally's or those words. Anything else Tally holds there is
// held as F3 (bankParkedHeld): accepting the held copy books it, so a second send would book it twice
const BANK_VNO_RE = /voucher\s*(?:no\.?|number)\s*(?:is\s*)?missing/i;
// The second review of next-auto-finish (16-Dec-2026), as migration 234's tally_post_parked_resend: F1 a number given back
// (vchNumber; numberGiven is not set when Tally made nothing) is held too; F4 numberGiven as the text "true", lineError or
// tally_words as an object (read as its JSON), the reply's reason when it has no message (payrollPost.js replyOf); F2 only
// when EVERY word is the voucher-number kind, a master "not found" / "could not find" named too; F5 the bridge's "could
// not place the number" tail read apart; F3 (payrollPost.js parkedResendOk) set aside in Import Exceptions goes again only
// when the bridge said no number could be given (numberWhy, or its tail on the reply) or the bridge is older than 2.5.31
// (its reply carries neither parked nor numberGiven: it never numbered); and once (r.parkedSent, the cloud's 'again')
const bankTxt = v => v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v.map(e => e && typeof e === "object" ? JSON.stringify(e) : String(e)) : typeof v === "object" ? [JSON.stringify(v)] : [String(v)];
const bankReplyOf = x => String((x && (x.message || x.reason)) || "");
function bankNumberWhy(x){ return String((x && x.numberWhy) || (bankReplyOf(x).match(BANK_NUM_TAIL) || [""])[0]).trim(); }
function bankVnoOnly(w){ return String(w || "").split(/\s*(?:\||;|\n)\s*/).map(g => g.trim()).filter(Boolean).every(g => /^voucher\s*(?:no\.?|number)\s*(?:is\s*)?missing\s*[.!]*$/i.test(g)); }
const bankAfterCounts = m => String(m || "").replace(/^[\s\S]*?created \d+ of \d+(?:,\s*[a-z]+\s+\d+)*\s*:?/i, "");
function bankResendKind(x){
  if (!x) return false;
  const tw = bankTxt(x.lineError).concat(bankTxt(x.tally_words)), m = bankReplyOf(x).replace(BANK_NUM_TAIL, "");
  if (x.numberGiven === true || x.numberGiven === 1 || /^(true|1)$/i.test(String(x.numberGiven).trim()) || String(x.vchNumber || "").trim() || BANK_MISSING_RE.test(tw.concat(m).join(" "))) return false;
  if (!(num(x.exceptions) > 0)) return true;
  return bankVnoOnly(tw.concat(bankAfterCounts(m)).join(" | ")) && (BANK_SOLVABLE.test(bankNumberWhy(x)) || bankOlder(x.bridgeVer, x.sentAt));
}
// bridge 2.5.34's review (migration 237, as payrollPost.js SOLVABLE): sent again only for words a read of Tally's books
// settles; an outlier series, a type Tally does not list, a word FinCom does not know: a second send makes a second copy
const BANK_SOLVABLE = /not known on this computer yet|Update now|nightly read|change number|has not read yet|has changes the copy/i;
const BANK_PARKED_WARN = "Leave the copy Tally set aside in its Import Exceptions as it is: do not accept it there by hand, or it is booked twice.";
// bridge 2.5.31 appends why it gave no voucher number to its reply line: read apart from Tally's words
const BANK_NUM_TAIL = /\s*(?:Tally numbers .{1,120}? by hand; FinCom could not (?:work out the next number: |place the number in the entry)|FinCom sent no voucher number for )[\s\S]*$/;
function bankParkedWords(x){
  const m = String((x && x.message) || ""), w = String((x && x.numberWhy) || (m.match(BANK_NUM_TAIL) || [""])[0]).trim(), tw = [].concat((x && x.lineError) || []).map(e => plainMsg(e)).filter(Boolean).join("; ");
  const exc = num(x && x.exceptions) > 0 || /exceptions\s+[1-9]/i.test(m.replace(BANK_NUM_TAIL, ""));
  return (exc && !tw ? "Tally set this line aside in its Import Exceptions" + (w ? " (no voucher number could be given: " + w + ")" : "") : "Tally made nothing of this line" + (tw ? " (" + tw + ")" : "")) +
    ", so it is not in the books. It goes again when you press Post to Tally." + (exc ? " " + BANK_PARKED_WARN : "");
}
function bankParkedMark(r, x, job){
  delete r.postReview; delete r.release;
  r.postParked = {job: String(job || x.jobId || r.postJob || ""), at: String(x.sentAt || ""), why: String(x.numberWhy || "").slice(0, 300)};
  if (r.postParked.job) r.postJob = r.postParked.job;
  r.postError = bankParkedWords(x);
}
// a ready line set aside so (its mark, a review stored before 16-Dec-2026 from such a reply, or FinCom's posting register's
// words for it, rg): ready to post again
const PARKED_RE = /created 0 of \d+((,\s*(errors|exceptions)\s+\d+)+)\s*(:|$)/i;
// (second review F3) words alone carry no parked / numberGiven mark: with no number tail, only a send before bridge 2.5.31
// came out (16-Dec-2026) is from a bridge that never numbered; anything later stays held
// (third review M2) one rule with migration 234 and payroll (payrollPost.js olderBridge): older than 2.5.31 by the posting
// bridge's version when the result keeps it (bridgeVer, stamped by tally-ingest), else sent before 2.5.31's first build
// (16-Dec-2026 12:38:26 UTC, commit 565f2c447); neither known: not older. Never by the parked / numberGiven keys.
// (the review that passed) a full ISO time with a zone only, its date as written (no 30 February): as migration 234
const BANK_2531_AT = Date.parse("2026-12-16T12:38:26Z");
const BANK_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?(Z|[+-](0\d|1[0-4]):[0-5]\d)$/;
function bankIsoAt(at){
  const a = String(at || "").trim(), m = a.match(BANK_ISO_RE); if (!m) return 0;
  const d = new Date(0); d.setUTCFullYear(+m[1], +m[2] - 1, +m[3]);
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? Date.parse(a.replace(/(\.\d{3})\d+/, "$1")) || 0 : 0;
}
function bankOlder(ver, at){
  const v = String(ver || "").trim();
  if (/^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(v)) return v.split(".").map(Number).reduce((c, n, i) => c || n - [2, 5, 31][i], 0) < 0;
  const t = bankIsoAt(at); return !!t && t < BANK_2531_AT;
}
function bankBefore2531(at){ return bankOlder("", at); }
function bankParkedSaid(w, at){
  const s0 = String(w || ""), tail = (s0.match(BANK_NUM_TAIL) || [""])[0].trim(), s = s0.replace(BANK_NUM_TAIL, ""), m = s.match(PARKED_RE), t = m ? s.slice(m.index + m[0].length).trim() : "";
  if (!m || !/[1-9]/.test(m[1]) || /altered\s+[1-9]|ignored\s+[1-9]/i.test(s) || BANK_MISSING_RE.test(s)) return false;
  if (!/exceptions\s+[1-9]/i.test(m[1])) return true;
  return (!t || bankVnoOnly(t)) && (BANK_SOLVABLE.test(tail) || bankBefore2531(at));
}
function bankParkedIs(r, rg){
  if (!r || r.state !== "ready" || (r.postReview && r.postReview.held) || num(r.parkedSent) >= 1) return false;
  if (r.postParked) return true;
  const v = r.postReview;
  if (v && !v.unknown && num(v.created) === 0 && [].concat(v.words || []).some(w => bankParkedSaid(w, v.at))) return true;
  return !v && !!rg && rg.k === "review" && !!rg.reg && bankParkedSaid(rg.reg.tally_words, rg.reg.sent_at || rg.reg.queued_at);
}
// the words for it, from Tally's: {n, words, company}
function bankNoneWords(n, words, company){
  const said = [...new Set([].concat(words || []).map(w => plainMsg(w).replace(BANK_NOTE_RE, "").replace(/^Tally's reply: created \d+ of \d+[^:]*:\s*/, "").trim()).filter(Boolean))].join("; ");
  const co = (said.match(/Could not set\s*['\u2018\u2019"]?SVCurrentCompany['\u2018\u2019"]?\s*to\s*['\u2018\u2019"]([^'\u2018\u2019"]*)['\u2018\u2019"]/i) || [])[1];
  return (n > 1 ? "Tally made none of the " + n + " lines. " : "Tally did not make this line. ") + (co !== undefined
    ? "Tally could not open " + (co || company || "the company") + ": open it in Tally (and close any screen or login prompt in it), then post again."
    : "Tally said: " + (said.replace(/\.+$/, "") || "no reason given") + (/[.!?]$/.test(said.replace(/\.+$/, "")) ? "" : ".") + " Nothing was posted; fix this in Tally and post again.");
}
function bankNoneMark(r, x){
  delete r.postReview; delete r.postJob; delete r.release;
  r.postError = bankNoneWords(num(x.batchN), [].concat(x.lineError || []).length ? x.lineError : [x.message], x.company);
}
// a line stored in review from such a reply before 19-Nov-2026 (r.postReview {created: 0, ...}, "Tally made 0 of the N
// lines sent together ..."; a no-answer line said "no answer came", never this): the same words, out of review
function bankNoneIs(r){
  const v = r && r.state === "ready" && r.postReview;
  return !!v && !v.unknown && !v.accepted && num(v.created) === 0 && /^Tally made 0 of the \d+ lines sent together/.test(r.postError || "") && !bankHeldIs(r);
}
function bankNoneHeal(rows){
  let n = 0;
  [].concat(rows || []).forEach(r => {
    if (!bankNoneIs(r)) return;
    const v = r.postReview;
    delete r.postReview; delete r.postJob;
    r.postError = bankNoneWords(num(v.n), v.words, (CO(B() && B().cid) || {}).tallyName); n++;
  });
  return n;
}
// next-fix-basics-2 (F5 of the review of 03-Dec-2026): ONE answer to "does this bank line go when Post to Tally (or
// Create Tally file) is pressed?", for the number on the button (app/src/parts/postPress.jsx bankSendable) and for what
// is sent (postBankToTally, exportBankXml): "" when it goes, else why not: state (not Ready), repeat (a Possible repeat
// to answer), notTally (a person said it is not the Tally entry it matched), misread (not the running balance), posted
// (already in FinCom's record of lines posted), own (its ledger is this bank account's own), review (waits for a check
// with Tally; a line Tally made none of goes again: bankNoneIs), nolist (no ledger list of the client held), ledger (its
// ledger, or its TDS ledger, is not in the ledger list held), date (no proper date), vch (its voucher would not add up)
function bankSendWhy(r, b){
  b = b || (typeof B === "function" ? B() : null);
  if (!r || r.state !== "ready") return "state";
  // (bank audit BANK-02) a line carrying Tally's receipt or a sentAt went to Tally once: never again until a check with
  // Tally that reads its days clears it (bankClearPosting), whatever this browser or the register says
  // (next-bank-held-release) and one Check with Tally held on the register's word (bankCheckKeep): a person's way out only
  if (r.sentAt || r.checkKeep || (typeof bankHasReceipt === "function" && bankHasReceipt(r))) return "posted";
  if (!toTallyDate(r.date)) return "date";
  if (bankRepOpen(r)) return "repeat";
  if (r.notTally && !r.userSet) return "notTally";
  if (r.balOk === false || (r.amtOk && typeof bankAmtOkValid === "function" && !bankAmtOkValid(r))) return "misread";
  const tag = b && b.postedTags ? b.postedTags[fpHash(r.fp || r.id)] : "";
  if (tag && !/^optional:/.test(tag)) return "posted";
  // next-fix-posted-marks: what FinCom's posting register says of the line (by its id, or its fingerprint when the
  // statement was uploaded again; src/js/98 postRegShow): in Tally, waiting or with the Tally computer, or its outcome
  // to be settled: not sent again. A line Tally refused goes again; the register not read: as before, nothing held
  const rg = b && typeof postRegShow === "function" ? postRegShow(b.cid, r) : null;
  if (rg && rg.k !== "refused" && !(rg.k === "review" && bankParkedIs(r, rg))) return rg.k === "sending" ? "sending" : rg.k === "posted" ? "posted" : "review";
  if (isOwnBank(r, r.ledger)) return "own";
  if (r.postReview && (!r.release || bankHeldIs(r)) && !bankNoneIs(r) && !bankParkedIs(r)) return "review";
  const co = b ? CO(b.cid) : null, need = [r.ledger].concat(r.tdsAtPay ? [r.tdsLedger || (co ? bankLedgers(co).tds : "")] : []);
  // (a bank line's split parts are kept only when Tally has their ledgers: with no ledger list held nothing goes)
  if (!hasLedgerList()) return "nolist";
  if (need.some(n => !exactLedger(n))) return "ledger";
  if (typeof bankLineProblem === "function" && bankLineProblem(r)) return "vch";
  return "";
}
function bankReviewWords(x){
  const n = num(x.batchN), made = num(x.created) + num(x.altered);
  const tw = [].concat(x.lineError || []).map(e => plainMsg(e)).filter(Boolean);
  const said = tw.length ? tw.join("; ") : plainMsg(x.message || "").replace(BANK_NOTE_RE, "") || "no reason given";
  const k = bankHeldKind(x);
  if (k) return bankHeldSay(k, x);
  if (x.outcomeUnknown) return "Sent to Tally, and no answer came, so FinCom cannot tell whether Tally made it. Tally said: " + said + ". Press Check with Tally.";
  return "Tally made " + made + " of the " + n + " lines sent together" + (x.batchEnd ? " (Tally ids up to " + x.batchEnd + ")" : "") +
    " and does not say which. Tally said: " + said + ". Press Check with Tally to find which of them are in Tally.";
}
function bankReviewMark(r, x, job){
  delete r.postParked;
  r.postReview = {job: String(job || x.jobId || x.sentJob || r.postJob || ""), created: num(x.created) + num(x.altered), n: num(x.batchN), batchEnd: String(x.batchEnd || ""), unknown: x.outcomeUnknown === true, accepted: x.accepted === true,
    held: bankHeldKind(x) || undefined, at: x.sentAt || "", words: [].concat(x.lineError || []).map(e => plainMsg(e)).filter(Boolean).concat(x.lineError && x.lineError.length ? [] : [plainMsg(x.message || "")]).filter(Boolean).slice(0, 5)};
  if (r.postReview.job) r.postJob = r.postReview.job;
  r.postError = bankReviewWords(x);
}
// Check with Tally for the open statement: the bank ledger read for the lines' dates (the bridge here, else FinCom's
// copy). Only a read that holds those days settles anything (copyNotCovered: "not checked", never "not in Tally"):
//   found (FinCom's tag in the narration; else the one entry of that amount on that day): posted, with Tally's voucher;
//   not found: released for the FinCom Bridge (its record lets it go once more) and back to Post, with why. The bridge
//   still looks in Tally for each line just before it posts it, so nothing goes twice.
// Which lines: those in review (a partly made batch, no answer), or every line marked posted (opts.all). -> {found,
// missing, notCovered, error}
async function bankCheckReview(opts){
  opts = opts || {};
  const b = B(), co = b && CO(b.cid), st = b && curStmt();
  const out = {found: [], missing: [], notCovered: false, error: ""};
  if (!st) return out;
  const acc = (co.bankAccounts || []).find(a => a.id === st.acctId), ledger = acc && exactLedger(acc.ledger);
  if (!ledger){ out.error = "Choose the Tally ledger for this bank account first."; toast(out.error); return out; }
  // (BANK-02) a Ready line still carrying Tally's receipt or a sentAt is checked too: found -> posted, not found -> cleared
  const wait = r => r.state === "ready" && (r.postReview || bankJobOf(r) || r.sentAt || bankHasReceipt(r) || r.checkKeep);
  const rows = b.rows.filter(r => opts.all ? ["sent", "intally"].includes(r.state) || wait(r) : wait(r));
  if (!rows.length){ toast("No lines wait for a check with Tally."); return out; }
  if (!(await postClearReady())){ out.error = "FinCom\u2019s cloud postings could not be read"; return out; }
  const ds = rows.map(r => r.date).filter(Boolean).sort(), from = addDays(ds[0], -15), to = addDays(ds[ds.length - 1], 15);
  const tname = (typeof tallyCoName === "function" ? tallyCoName(co) : "") || co.tallyName || co.name;
  b.busy = "Reading " + ledger + " from Tally for " + fmtDate(from) + " to " + fmtDate(to) + "…"; render();
  // (review of ed5bbc156, HOLD) only a read of Tally itself, through the FinCom Bridge here, in the linked company (its GUID),
  // may take Tally's receipt off a line it did not find: FinCom's cloud copy (tallyVia "cloud") can be empty for those days
  // or another year's book (a March line read in the April company), and "not found" there proves nothing
  const live = typeof tallyVia === "function" && tallyVia(co) === "bridge";
  let lg = {guid: ""}; if (live) try { lg = (await linkGuid(co, tname)) || {guid: ""}; } catch (e){ lg = {guid: ""}; }
  let j;
  try { j = await tallyCall(co, ledgerLinesUrl(tname, ledger, from, to), null, 600000); }
  catch (e){ b.busy = ""; out.error = "Tally could not be read (" + ((e && e.message) || e) + "); nothing was changed."; b.reviewCheck = Object.assign({at: Date.now()}, out); render(); return out; }
  b.busy = "";
  if (copyNotCovered(j) || !Array.isArray(j && j.vouchers)){
    out.notCovered = true;
    // (F4) the lines held in Tally's Import Exceptions are said apart: never offered to post again
    rows.forEach(r => { if (bankHeldIs(r)) bankHeldUp(r); });
    // (fourth review, 5) held counts only lines held for certain (bankHeldFirm, as the post report); a line of a batch made
    // in part is said apart: it waits for a check that can read its days, never posted again unread
    const all = rows.filter(r => bankHeldIs(r)), hd = all.filter(r => bankHeldFirm(r)), pt = all.filter(r => !bankHeldFirm(r));
    if (all.length) saveBank({rows: true});
    b.reviewCheck = Object.assign({at: Date.now(), ledger, n: rows.length - all.length, held: hd.map(r => r.id), part: pt.map(r => r.id)}, out);
    render(); return out;
  }
  const now = new Date().toISOString(), me = (typeof postMyName === "function" ? postMyName() : "") || (Cloud.st && Cloud.st.email) || "";
  const vs = [].concat(j.vouchers || []).filter(v => !/^yes$/i.test(v.cancelled || "")).map(v => {
    const be = [].concat(v.entries || []).find(e => norm(e.ledger) === norm(ledger));
    return be ? {v, date: tallyToIso(v.date), eff: r2(-(parseFloat(String(be.amount).replace(/,/g, "")) || 0)), tag: ((String(v.narration || "").match(/TDSDesk:([A-Za-z0-9]+)/i) || [])[1] || "").toLowerCase()} : null;
  }).filter(Boolean);
  const used = new Set();
  // FinCom's tag first, for every line; then amount and day, only where exactly one untagged entry fits
  const hit = new Map();
  rows.forEach(r => { const t = fpHash(r.fp || r.id).toLowerCase(), k = vs.findIndex((x, i) => !used.has(i) && x.tag === t); if (k >= 0){ used.add(k); hit.set(r.id, vs[k]); } });
  rows.forEach(r => {
    if (hit.has(r.id)) return;
    const c = vs.map((x, i) => i).filter(i => !used.has(i) && !vs[i].tag && vs[i].date === r.date && Math.abs(vs[i].eff - bankEffect(r)) < 0.01);
    const same = rows.filter(q => !hit.has(q.id) && q.date === r.date && Math.abs(bankEffect(q) - bankEffect(r)) < 0.01).length;
    if (c.length === 1 && same === 1){ used.add(c[0]); hit.set(r.id, vs[c[0]]); }
  });
  rows.forEach(r => {
    const x = hit.get(r.id);
    delete r.checkKeep;   // (held again below only if this read still cannot prove it gone)
    if (x){
      if (["sent", "intally"].includes(r.state)) return;
      const v = x.v;
      bankPosted(b.cid, r, {ok: true, verified: true, guid: v.guid || "", masterId: v.masterId || v.masterid || "", vchType: v.type || "", vchDate: v.date || "", vchNumber: v.number || "", jobId: (r.postReview && r.postReview.job) || r.postJob || ""}, tname, now, {by: me});
      if (r.tally && v.number) r.tally.number = String(v.number);
      r.tallyHow = "found in " + ledger + " at a check with Tally on " + fmtDate(now.slice(0, 10)) + (v.number ? " (" + (v.type || "voucher") + " no. " + v.number + ")" : "");
      delete r.postReview; delete r.release;
      out.found.push(r);
    } else if (bankHeldIs(r)){
      // held in Tally's Import Exceptions: never released (accepting it there books it); a line stored before 16-Dec-2026
      // gets the held words; a line of a batch made in part, not found: now said held
      bankHeldUp(r); delete r.release;
      if (r.postReview.held === "part"){
        r.postReview.held = "out";
        r.postError = "Not in " + ledger + " at a check with Tally on " + fmtDate(now.slice(0, 10)) + ": Tally made only some of the batch this line was sent in; this one may be in its Import Exceptions. If it is there, accept it in Tally; if you deleted it there, press ‘Deleted in Tally – post again’ on Post to Tally. FinCom will not send it again by itself.";
      }
      out.held = (out.held || []).concat([r]);
    } else if (bankCheckKeep(b, r, live && j.readDays !== false && /^(copy|daybook)$/.test(String(j.via || "")), lg.guid)){
      // FinCom's posting record has it in Tally, or it carries Tally's receipt and this read cannot prove it gone: held, its
      // receipt kept, never released (never in a Tally file or a Post): a person looks in Tally
      out.kept = (out.kept || []).concat([r]);
    } else {
      const was = r.postReview && r.postReview.words && r.postReview.words.length ? " (Tally had said: " + r.postReview.words.join("; ") + ")" : "";
      // (fourth review, 3) Tally's words name a ledger it does not have and nothing shows an exception: said as a refusal
      const led = [...new Set((((r.postReview && r.postReview.words) || []).join(" | ").match(BANK_LEDNM_RE) || []))].map(m => m.replace(BANK_LEDNM_RE, "$1").trim());
      if (bankInTally(r) || r.sentAt || bankHasReceipt(r)) bankClearPosting(r, "ready");   // (BANK-02: proven gone by bankCheckKeep)
      r.release = {at: now, by: me || "FinCom", why: "Not in " + ledger + " at a check with Tally on " + fmtDate(now.slice(0, 10))};
      r.postError = led.length === 1 ? "Not in " + ledger + " at a check with Tally on " + fmtDate(now.slice(0, 10)) + ". Tally did not take this entry because the ledger '" + led[0] + "' is not in Tally. Create the ledger in Tally, then press Post again."
        : "Not in Tally: " + ledger + " read on " + fmtDate(now.slice(0, 10)) + " for " + fmtDate(from) + " to " + fmtDate(to) + " has no entry for this line" + was + ". Post it again: the FinCom Bridge looks in Tally for it once more just before it posts it.";
      out.missing.push(r);
    }
  });
  if (out.found.length) learnRows(out.found, "sent");
  saveBank({rows: true, posted: true});
  b.reviewCheck = {at: Date.now(), ledger, from, to, n: rows.length, found: out.found.map(r => r.id), missing: out.missing.map(r => r.id), held: (out.held || []).map(r => r.id), kept: (out.kept || []).map(r => r.id), notCovered: false, error: ""};
  render();
  return out;
}
// (review of ed5bbc156, HOLD) a line Check with Tally did not find that must not be released: FinCom's posting register has
// it in Tally (this client's company), or it carries Tally's receipt (sent, in Tally, a sentAt, a voucher) and the read is
// not proof (proof: a read of Tally by the bridge here that covered the days, in the linked company whose GUID starts the
// receipt's voucher GUID). Marked with why, held as it is; true when kept
function bankCheckKeep(b, r, proof, coGuid){
  const g = typeof postRegBank === "function" ? postRegBank(b.cid, r) : null;
  const reg = !!g && g.state === "in_tally" && (typeof postRegMine !== "function" || postRegMine(b.cid, g));
  const carries = bankInTally(r) || !!r.sentAt || bankHasReceipt(r), vg = String((r.tally && r.tally.guid) || "").toLowerCase();
  const proven = !!proof && !!coGuid && !!vg && vg.startsWith(String(coGuid).toLowerCase());
  if (!reg && (!carries || proven)) return false;
  delete r.release; r.checkKeep = new Date().toISOString();   // (next-bank-held-release: its two ways out, bankKeptMark / bankKeptRelease)
  r.postError = reg ? "FinCom\u2019s record says it is in Tally, but the read did not find it \u2014 check in Tally."
    : "FinCom has Tally\u2019s voucher for this line, but this read could not prove it is gone (" + (proof ? "the voucher is not of the linked company" : "read from FinCom\u2019s copy, not from Tally") + ") \u2014 check in Tally.";
  return true;
}
// next-bank-held-release (the review of 59c8701ed / 721f3bbaa): a Ready line FinCom will not send because it went to Tally
// once (Tally's receipt or a sentAt on it, or Check with Tally held it on the register's "in Tally": bankCheckKeep) and no
// read proved it gone. Under Didn't go through (bankTabOf), with a person's two ways out, each after a look in Tally:
//   It's in Tally - mark posted (a member who may post): posted, its receipt kept, who and when; nothing sent anywhere
//   Not in Tally - release (an owner, a reason): FinCom's cloud releases its posting (tally_post_bank_release, migration
//   285: never while a posting of it is queued or being taken); then back to Ready, where every check of Post applies
function bankKeptIs(r){ return !!r && r.state === "ready" && !!(r.sentAt || bankHasReceipt(r) || r.checkKeep); }
// "owner" | "post" (staff) | "look"; no account (this computer alone): the owner
function bankKeptRole(){ const a = S.account, r = a && (a.me || {}).role; return !a || r === "owner" ? "owner" : r === "staff" ? "post" : "look"; }
function bankKeptWords(r){ return [fmtDate(r.date), (r.dec && r.dec.name) || r.ledger || String(r.narr || "").slice(0, 40), money0(num(r.debit) || num(r.credit))].filter(Boolean).join(", "); }
const BANK_KEPT_LOOK = "A look-only member cannot change it: ask a member of the firm who may post.", BANK_KEPT_ASK = "Ask an owner to release it.";
const BANK_KEPT_UNREAD = "FinCom\u2019s record of what is in Tally hasn\u2019t loaded yet \u2014 try again in a moment.";
const BANK_KEPT_BUSY = "A posting of this line is queued or being sent to Tally; wait for it to finish, then look again.";
// a posting of the line waiting or being taken (FinCom's list of postings), or the register has it on its way
function bankKeptBusy(b, r){
  const g = typeof postRegBank === "function" ? postRegBank(b.cid, r) : null;
  if (g && (g.state === "queued" || g.state === "sent")) return true;
  const ids = [r.postJob, r.tally && r.tally.job, g && g.job_id].filter(Boolean).map(String);
  return typeof CloudJobs === "object" && (CloudJobs.list || []).some(j => j && ids.includes(String(j.id)) && ["waiting", "taken", "running"].includes(j.status));
}
async function bankKeptMark(id){
  const b = B(), r = bankRow(id);
  if (!bankKeptIs(r)) return toast("This line is not held for a check in Tally.");
  if (bankKeptRole() === "look") return toast(BANK_KEPT_LOOK);
  const a = await askConfirm({title: "It\u2019s in Tally \u2013 mark posted?", ok: "It\u2019s in Tally \u2013 mark posted",
    body: '<p class="note">' + esc("You found " + bankKeptWords(r) + " in Tally. FinCom marks this line posted and keeps its Tally voucher, with your name, the time and where you saw it. Nothing is sent to Tally.") + "</p>" +
      '<div class="bk-form one"><label><span>Where you saw it in Tally</span><input id="keptSeen" maxlength="300" placeholder="Day Book, the voucher\u2019s number"></label></div>',
    read: () => ((document.getElementById("keptSeen") || {}).value || "").trim(), validate: w => w.length < 3 ? "Say where you saw it in Tally." : ""});
  if (!a || !a.ok || !bankKeptIs(r)) return;
  const now = new Date().toISOString(), by = (typeof postMyName === "function" && postMyName()) || whoAmI(), fp = fpHash(r.fp || r.id), why = a.data;
  r.checking = false;   // (first: bankMatched does not count a line still being read back)
  r.state = "sent"; if (!bankMatched(r)) r.state = "intally";   // (no voucher of Tally's kept: a line in Tally, not one in a Tally file)
  r.sentAt = r.sentAt || now; r.postError = ""; r.markedPosted = {at: now, by, why};
  r.tallyHow = "marked posted by " + by + " on " + fmtDate(now.slice(0, 10)) + " (seen in Tally)";
  delete r.checkKeep; delete r.release;
  b.postedTags = b.postedTags || {}; if (!b.postedTags[fp]) b.postedTags[fp] = now;
  auditEvent("bank_marked_posted", bankKeptWords(r) + ": it is in Tally (" + why + "), marked posted by " + by + "; nothing was sent to Tally", b.cid);
  saveBank({rows: true, posted: true}); toast("Marked posted: it is in Tally."); render();
}
async function bankKeptRelease(id){
  const b = B(), r = bankRow(id);
  if (!bankKeptIs(r)) return toast("This line is not held for a check in Tally.");
  const role = bankKeptRole();
  if (role !== "owner") return toast(role === "look" ? BANK_KEPT_LOOK : BANK_KEPT_ASK);
  // FinCom's record of what is in Tally read first (with FinCom's cloud on): until then, nothing is released
  const unread = () => typeof TCloud === "object" && TCloud.on && TCloud.on() && postRegBank(b.cid, r) === undefined;
  if (unread()) return toast(BANK_KEPT_UNREAD);
  if (bankKeptBusy(b, r)) return toast(BANK_KEPT_BUSY);
  const a = await askConfirm({title: "Not in Tally \u2013 release?", ok: "Not in Tally \u2013 release", danger: true,
    body: '<p class="note" data-kept-warn=""><b>' + esc("Only do this after looking in Tally for " + bankKeptWords(r) + ". If it is there, this will put it in Tally twice.") + "</b></p>" +
      '<p class="note">' + esc("It goes back to Ready to post, and Post checks it as any line. Your name, the time and the reason are kept.") + "</p>" +
      '<div class="bk-form one"><label><span>Reason (where you looked in Tally)</span><input id="keptWhy" maxlength="300" placeholder="Not in the bank book for that day"></label></div>',
    read: () => ((document.getElementById("keptWhy") || {}).value || "").trim(), validate: w => w.length < 3 ? "Say where you looked in Tally." : ""});
  if (!a || !a.ok || !bankKeptIs(r)) return;
  if (bankKeptBusy(b, r)) return toast(BANK_KEPT_BUSY);
  const why = a.data, g = typeof postRegBank === "function" ? postRegBank(b.cid, r) : null, job = String((g && g.job_id) || (r.tally && r.tally.job) || r.postJob || "");
  // FinCom's cloud first: a line its register or a posting holds is released there, or nothing changes here
  if (job) try {
    const j = await TCloud.rpc("tally_post_bank_release", {p_job: job, p_id: String((g && (g.entry_id || g.fincom_id)) || r.id), p_why: why});
    if (!j || j.ok === false) throw new Error((j && j.error) || "not released");
  } catch (e){
    const m = String((e && e.message) || e).replace(/^ERROR:\s*/i, "");
    return toast("FinCom\u2019s cloud did not release it: " + (/tally_post_bank_release|PGRST202|Could not find the function|does not exist/i.test(m) ? "it is not ready for this yet (migration 285)" : m.replace(/\.$/, "")) + ". Nothing was changed.");
  }
  else if (unread()) return toast(BANK_KEPT_UNREAD);
  else if (g !== null && g !== undefined) return toast("FinCom\u2019s record has this line, but not its posting: open Post to Tally and try again. Nothing was changed.");
  const now = new Date().toISOString(), by = (typeof postMyName === "function" && postMyName()) || whoAmI(), what = bankKeptWords(r);
  bankClearPosting(r);
  r.release = {at: now, by, why: "Not in Tally (an owner looked): " + why};
  auditEvent("bank_held_released", what + ": released by " + by + ", not in Tally (" + why + "). If it is in Tally, it will be posted twice.", b.cid);
  saveBank({rows: true, posted: true});
  if (typeof PostReg === "object" && PostReg.load) PostReg.load(b.cid, true);
  toast("Released: back in Ready to post; Post checks it as any line."); render();
}
// 26-Oct-2026 (ITSEasy, 19-Feb-2026 receipt of 1,500 to "Software"): one request of 41, Tally created 40 (ids up to
// 2447, the request before ended at 2407) and refused one line; the bridge put all 41 under review with Tally's words, so
// the 40 in Tally stayed ready and the one refused was not told apart. When Tally's line errors name the ledgers it has not
// got ("Ledger 'Software' does not exist!") and exactly the lines using them make up what it did not create, those lines
// are refused with Tally's words and the others are posted (ids inferred in order). Anything else stays for review.
// Map id -> {taken: result, guess} | {refused: words}
function bankPartialSplit(results, rowOf){
  const out = new Map(), groups = new Map();
  // (bank audit BANK-04) also with the cloud's posting register read: its record of each line of the batch is needs_review
  // (Tally's reply never says which voucher failed), so a line refused here stays held by that record until settled (never
  // sent again by Post), while the lines the split proves made are posted instead of waiting with it. Only the proof below
  // splits: every line error names a missing ledger, and exactly the lines using those ledgers make up the shortfall
  [].concat(results || []).forEach(x => { if (x && !x.ok && x.needsReview && x.accepted && /^\d+$/.test(String(x.batchEnd || ""))){ const k = x.batchEnd + "|" + (x.sentAt || ""); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); } });
  const nm = v => ledNm(v || "").toLowerCase();
  groups.forEach(g => {
    const x0 = g[0], n = num(x0.batchN), made = num(x0.created) + num(x0.altered), errs = [].concat(x0.lineError || []).map(e => plainMsg(e));
    if (g.length !== n || made <= 0 || made >= n) return;
    const names = new Set(), all = errs.every(e => { const m = e.match(/Ledger\s*['\u2018\u2019"]([^'\u2018\u2019"]+)['\u2018\u2019"]\s*does not exist/i); if (m) names.add(nm(m[1])); return !!m; });
    if (!all || !names.size) return;
    const uses = r => [r.ledger, r.tdsAtPay ? r.tdsLedger : ""].concat((r.splits || []).map(p => p.ledger)).some(l => l && names.has(nm(l)));
    const rows = g.map(x => rowOf.get(String(x.id)));
    if (rows.some(r => !r)) return;
    const bad = rows.filter(uses);
    if (bad.length !== n - made) return;
    let i = 0;
    g.forEach((x, k) => {
      const r = rows[k];
      if (bad.includes(r) && num(x0.exceptions) > 0) out.set(String(x.id), {held: Object.assign({}, x, {heldOwn: true})});
      else if (bad.includes(r)) out.set(String(x.id), {refused: "Not in Tally: Tally refused this line (" + errs.join("; ") + "); it created the other " + made + " of the batch."});
      else out.set(String(x.id), {taken: Object.assign({}, x, {ok: true, byReply: true, verified: false, needsReview: false, message: ""}), guess: num(x0.altered) ? "" : String(+x.batchEnd - made + 1 + i++)});
    });
  });
  return out;
}
// the quiet line for lines settled from the resend guard's record: "41 already in Tally (sent 19:26, Tally ids up to
// 2447) — marked as posted."
function bankAlreadyLine(h){
  const t = h.at ? fmtIST(h.at).replace(/^.* (\d\d:\d\d) IST$/, "$1") : "";
  const bits = [t ? "sent " + t : "", h.batchEnd ? "Tally ids up to " + h.batchEnd : ""].filter(Boolean).join(", ");
  return h.n + " already in Tally" + (bits ? " (" + bits + ")" : "") + " \u2014 marked as posted.";
}
// on opening a statement: its lines a posting of this computer already put in Tally (the job's record on the bridge
// says Tally took them) show as posted, In Tally. Nothing is sent; once per statement per page load while the bridge answers
async function bankHealOpen(){
  const b = B(), st = b && curStmt();
  if (!b || !st || b.busy) return 0;
  if (bankNoneHeal(b.rows)){ saveBank({rows: true}); render(); }
  const k = b.cid + ":" + st.id;
  bankHealOpen.done = bankHealOpen.done || {};
  if (bankHealOpen.done[k]) return 0;
  if (!b.rows.some(r => r.state === "ready" && bankJobOf(r))) return 0;
  if (!(Bridge.on() && Bridge.up())) return 0;
  bankHealOpen.done[k] = 1;
  const h = await bankSentHeal(b.cid, b.rows);
  if (h.n && B() === b){ b.postReport = {at: Date.now(), posted: 0, skipped: 0, movedBack: 0, failed: [], already: h.n, alreadyLine: bankAlreadyLine(h), dismiss: "bankReportOk"}; render(); }
  return h.n;
}
// the Bank screen's actions that take lines out of Tally or post them afresh (were in src/js/24 and 51): with that screen
async function reconPost(){
  const b = B(), R = S.recon;
  if (!R) return;
  const ids = R.missing.filter(id => { const r = b.rows.find(x => x.id === id); return r && ["ready", "sent", "intally"].includes(r.state) && !bankAside(r) && !bankRepOpen(r) && r.ledger && exactLedger(r.ledger); });
  if (!ids.length || !(await postClearReady())) return;
  // lines marked as posted that Tally does not have: posted afresh
  b.rows.forEach(r => { if (ids.includes(r.id) && bankInTally(r)) bankClearPosting(r, "ready"); });
  b.tallyLook = null; lsDel(wideCheckKey());
  saveBank({rows: true, posted: true});
  await postBankToTally(ids);
  await reconcileBank({stay: true});
}
async function reconDelete(which){
  const b = B(), R = S.recon;
  if (!R) return;
  const list = which === "replace" ? R.differ.map(d => R.T[d.ti]) : Array.from(R.pick).map(i => R.T[i]);
  if (!list.length) return;
  const total = list.reduce((a, t) => a + Math.abs(t.eff), 0);
  // the linked company's GUID (the bridge deletes only in the open company with it); none: nothing is sent, said first
  let lg = await linkGuid(CO(b.cid), R.company);
  if (!lg.guid){ toast(lg.why); return; }
  const a = await askConfirm({title: which === "replace" ? "Replace " + list.length + " entr" + (list.length === 1 ? "y" : "ies") + " in " + R.company + "?" : "Delete " + list.length + " entr" + (list.length === 1 ? "y" : "ies") + " from " + R.company + "?", ok: which === "replace" ? "Replace them" : "Delete them",
    body: '<p class="note">' + list.slice(0, 12).map(t => esc(fmtDate(t.date) + " " + [t.type, t.number].filter(Boolean).join(" ") + " " + t.party + " " + INR.format(Math.abs(t.eff)))).join("<br>") + (list.length > 12 ? "<br>and " + (list.length - 12) + " more" : "") +
      "<br><br>" + (which === "replace" ? "Each Tally entry is deleted and the statement line is posted again with the statement’s amount." : "Total " + INR.format(total) + ".") + " This cannot be undone from FinCom: take a Tally backup first if you have not.</p>"});
  if (!a || which === "replace" && !(await postClearReady())) return;
  { const again = await linkGuid(CO(b.cid), R.company); if (again.guid !== lg.guid){ toast(again.why || LINK_CHANGED); return; } lg = lg.guid; }   // (asked again right before)
  let ok = 0, bad = 0, cut = "";
  const why = [], gone = new Set();
  for (let k = 0; k < list.length; k++){
    const t = list[k];
    b.busy = (which === "replace" ? "Replacing " : "Deleting ") + (k + 1) + " of " + list.length + " in Tally…"; render();
    try {
      const j = await Bridge.call("/unpost", {company: R.company, companyGuid: lg, guid: t.guid, masterId: t.masterId, vchType: t.type, vchDate: t.vdate, vchNumber: t.number}, 60000);
      if (j && j.ok !== false){ ok++; gone.add(t.i); logPosting({what: "bank", id: t.guid, action: "removed", co: b.cid, ref: "reconciliation " + [t.type, t.number].join(" "), party: t.party, amount: Math.abs(t.eff), tally: {guid: t.guid, vchType: t.type, vchDate: t.vdate, company: R.company}, by: (Cloud.st && Cloud.st.email) || ""}); }
      else { bad++; why.push(fmtDate(t.date) + " " + [t.type, t.number].filter(Boolean).join(" ") + ": " + ((j && (j.message || j.error)) || "Tally did not delete it")); }
    } catch (e){ bad++; if (e && e.code === "bridge_blocked") cut = Bridge.say(e); why.push(fmtDate(t.date) + " " + [t.type, t.number].filter(Boolean).join(" ") + ": " + (e.message || e)); }
  }
  b.busy = ""; b.tallyLook = null;
  toast(ok + (which === "replace" ? " removed from Tally" : " deleted from Tally") + (bad ? "; " + bad + " not deleted \u2014 " + (cut || "Tally\u2019s reason is shown in the reconciliation") : "") + ".");
  if (which === "replace"){
    // the statement lines go in again with their own amount, only where the old entry really went
    const ids = R.differ.filter(d => gone.has(d.ti)).map(d => d.rowId);
    b.rows.forEach(r => { if (ids.includes(r.id)) bankClearPosting(r, r.ledger && exactLedger(r.ledger) ? "ready" : "attention"); });
    lsDel(wideCheckKey()); saveBank({rows: true, posted: true});
    await postBankToTally(ids.filter(id => (b.rows.find(r => r.id === id) || {}).state === "ready"));
  }
  const R2 = await reconcileBank({stay: true});
  if (R2 && why.length){ R2.deleteProblems = why; render(); }
}
async function goneBack(){
  if (!(await postClearReady())) return;
  const b = B(), g = b.gone;
  if (!g) return;
  const ids = new Set(g.ids);
  let n = 0;
  b.rows.forEach(r => {
    if (!ids.has(r.id) || !["sent", "intally"].includes(r.state)) return;
    n++;
    bankClearPosting(r, r.ledger && exactLedger(r.ledger) ? "ready" : "attention");
  });
  b.gone = null; b.focus = null; b.filter = "ready"; b.tallyLook = null;
  lsDel(wideCheckKey());
  saveBank({rows: true, posted: true});
  toast(n + " line" + (n === 1 ? " is" : "s are") + " back in Post to Tally. Press Post to send " + (n === 1 ? "it" : "them") + " to Tally again.");
  render();
}
async function removeTallyDuplicates(which){
  const d = S.dupFind;
  const list = d ? (which === "wrong" ? d.wrongDate : d.extra) : [];
  if (!list.length) return;
  const b = B(), cid = b.cid;   // (one client, taken before the confirm: both link checks are its own)
  let lg = await linkGuid(CO(cid), d.company);   // the linked company's GUID; none: nothing is sent, said first
  if (!lg.guid){ toast(lg.why); return; }
  const what = which === "wrong" ? list.length + " wrong-date entr" + (list.length === 1 ? "y" : "ies") : list.length + " extra cop" + (list.length === 1 ? "y" : "ies");
  const a = await askConfirm({title: "Remove " + what + " from " + d.company + "?", ok: "Remove them",
    body: '<p class="note">' + (which === "wrong" ? "Only the copies under the wrong date are removed. The lines then show as not posted, and Post puts them in with the right date." : "Only the later copy of each double entry is removed; the first stays.") + " This cannot be undone from FinCom, so take a Tally backup first if you have not.</p>"});
  if (!a || which === "wrong" && !(await postClearReady())) return;
  { const again = await linkGuid(CO(cid), d.company); if (again.guid !== lg.guid){ toast(again.why || LINK_CHANGED); return; } lg = lg.guid; }   // (asked again right before)
  let ok = 0, bad = 0, cut = "";
  const gone = new Set();
  for (let i = 0; i < list.length; i++){
    const v = list[i];
    b.busy = "Removing " + (i + 1) + " of " + list.length + "…"; render();
    try {
      const j = await Bridge.call("/unpost", {company: d.company, companyGuid: lg, guid: v.guid || "", vchType: v.type, vchDate: v.date, vchNumber: v.number || ""}, 60000);
      if (j && j.ok !== false){
        ok++; if (v.rowId) gone.add(v.rowId);
        logPosting({what: "bank", id: v.guid, action: "removed", co: b.cid, ref: (which === "wrong" ? "wrong date " : "double entry ") + (v.number || ""), party: v.party, amount: d.amountOf(v), tally: {guid: v.guid, vchType: v.type, vchDate: v.date, company: d.company}, by: (Cloud.st && Cloud.st.email) || ""});
      } else bad++;
    } catch (e){ bad++; if (e && e.code === "bridge_blocked") cut = Bridge.say(e); }
  }
  // a line whose only copy in Tally was under a wrong date is not posted any more: back to ready, so Post sends it
  if (which === "wrong") b.rows.forEach(r => {
    if (!gone.has(r.id) || !d.badOnly.includes(r.id)) return;
    bankUntag(b, r);
    if (bankInTally(r)) bankClearPosting(r, "ready");
    r.postError = "";
  });
  saveBank({rows: true, posted: true});
  b.busy = "";
  toast(ok + " removed from Tally" + (bad ? ", " + bad + " could not be removed" + (cut ? ". " + cut.replace(/\.$/, "") : " — delete those in Tally") : "") + "." + (which === "wrong" && ok ? " Post the lines again to put them in with the right date." : ""));
  S.dupFind = null;
  lsDel(wideCheckKey());
  render();
}
async function bankRepostGone(){
  if (!(await postClearReady())) return;
  const b = B(), gone = b.rows.filter(r => r.goneFromTally);
  gone.forEach(r => bankClearPosting(r, "ready"));
  saveBank({rows: true}); toast(gone.length + " line" + (gone.length === 1 ? " is" : "s are") + " ready to post again."); render();
}
// one plain line for a Post press: every line counted with its reason (next-bank-none-left, the owner 30-Nov-2026: "no
// entry should be left behind"); the report (app/src/parts/BankChecks.jsx PostReport) says the same, with each line's words
function bankPostSay(rep){
  // (next-fix-basics-2) a line skipped because its ledger is not in Tally is said as what it needs: "3 need a ledger"
  const nl = (rep.failed || []).filter(x => x.id && x.needLedger).length, n = k => rep[k] || 0, f = (rep.failed || []).filter(x => x.id && !x.needLedger).length, ok = n("posted"), bits = [];
  if (nl) bits.push(nl + (nl === 1 ? " needs a ledger" : " need a ledger"));
  if (n("skipped") + n("already")) bits.push(n("skipped") + n("already") + " already in Tally (not posted again)");
  if (rep.earlier) bits.push(rep.earlier);
  if (n("queued")) bits.push(n("queued") + " already in an earlier posting (not sent twice; " + (n("queued") === 1 ? "its note says" : "each one\u2019s note says") + " where it stands)");
  if (n("repeat")) bits.push(n("repeat") + " marked Possible repeat \u2014 check (choose Keep it or It\u2019s a repeat)");
  if (n("misread")) bits.push(n("misread") + (n("misread") === 1 ? " does" : " do") + " not fit the running balance (check " + (n("misread") === 1 ? "its amount" : "their amounts") + ")");
  if (n("movedBack")) bits.push(n("movedBack") + " moved back to review (ledger not in Tally)");
  if (n("notTally")) bits.push(n("notTally") + " waiting for you to choose " + (n("notTally") === 1 ? "its" : "their") + " entry");
  if (f) bits.push(f + " not posted (each says why)");
  if (n("notSent")) bits.push(n("notSent") + " not sent: choose the Tally company first");
  return !ok && !bits.length ? "" : (ok || !rep.earlier ? [ok + " posted to Tally"] : []).concat(bits).join(", ") + ".";
}
if (typeof globalThis === "object") Object.assign(globalThis, {bankPostSay, reconPost, reconDelete, goneBack, removeTallyDuplicates, bankRepostGone, bankPartialSplit, bankBatchGuesses, bankJobAnswers, bankJobOf, bankSentHeal, bankAlreadyLine, bankHealOpen, bankInReview, bankParkedHeld, bankHeldKind, bankHeldIs, bankHeldFirm, bankHeldUp, bankHeldSay, bankHeldOld, bankHeldFree, bankHeldFreeOk, bankRegHeld, bankNoneMade, bankParked, bankResendKind, bankParkedMark, bankParkedIs, bankParkedSaid, bankNoneWords, bankNoneMark, bankNoneIs, bankNoneHeal, bankSendWhy, bankCheckKeep, bankReviewWords, bankReviewMark, bankCheckReview, bankKeptIs, bankKeptRole, bankKeptMark, bankKeptRelease, BANK_KEPT_ASK});
/* @react-lazy: end */
