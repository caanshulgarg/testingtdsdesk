/* @react-lazy: begin 96-not-in-tally.js (the React app loads this file with the Sales, Bank and purchase bill screens) */
// next-fix-reupload-posted (24-Nov-2026; the owner's rules: an entry that is not really in the books never counts as
// posted; "dont read from tally"; FinCom does what it needs itself on the button press). A sales invoice FinCom posted as an
// Optional voucher was deleted in Tally and posted again: FinCom's cloud held its FinCom id for the earlier posting
// (migration 184: not queued again), the page took that posting's old answer for a new one and called it "Posted" today,
// and nothing was sent.
//
// Now an entry an earlier posting holds is decided by FinCom's own copy of Tally (tally_vouchers, by the entry's FinCom
// id), by the cloud itself (migration 219, tally_post_copy_resend), never by asking Tally:
//   only deleted, Optional or cancelled vouchers there: the id released (an owner's release, the copy's state as the
//     reason) and the earlier posting handed back to send that entry alone; the posting computer's record lets it go once;
//   a regular voucher there: In Tally (posted before); nothing is sent;
//   nothing there, the copy not up to date since the posting's send or Tally's acceptance newer than its deletion
//     ("unsure": a stale copy never releases an entry that may be in Tally), or the cloud cannot answer yet: said plainly,
//     in the cloud's own words; nothing is sent.
// On the Post press (salesEarlier from postSalesRun; postEarlier from the bills' and bank lines' posting), and by "Not in
// Tally? Post again" on a posted invoice, bill or bank line (the same rule, for one marked posted before this). The review
// of 24-Nov-2026: Posted only when the copy has it as a regular entry, or when that earlier posting was taken by Tally and
// the copy has nothing of it; otherwise the entry keeps its state with the words as its red note (a failed earlier
// posting is never called posted). A client posting Optional vouchers by its setting: the Optional voucher IS the
// posting, so nothing is asked and nothing sent again.
const NotInTally = {
  busy: {},
  LABEL: "Not in Tally? Post again",
  on(id){ return !!this.busy[String(id)]; },
  // an entry whose Optional voucher is its posting: one FinCom itself sent as an Optional voucher (x.sentOptional: the
  // client's setting as it sent it), never one Tally or its copy calls Optional (a voucher type Optional by default in
  // Tally is not FinCom's choice: the re-upload polish 3). An entry with no such record: the client's setting now, bills
  // and invoices (createOptional), bank lines their own (bankOptional, src/js/22 bankVoucherXml)
  optional(co, kind, x){ return x && typeof x.sentOptional === "boolean" ? x.sentOptional : !!(co && (kind === "bank" ? co.bankOptional : co.createOptional)); },
  fid(id){ return String(id || "").replace(/[^A-Za-z0-9]/g, ""); },
  // the posting that holds the entry's FinCom id (live), else ""
  async holder(co, fid){
    const rows = await Cloud.api("tally_post_ids?select=job_id&live=is.true&client_id=eq." + encodeURIComponent(co.id) + "&fincom_id=eq." + encodeURIComponent(fid));
    return String(([].concat(rows || [])[0] || {}).job_id || "");
  },
  // the cloud decides by its copy: {state: optional|deleted|cancelled (sent again), there, none, elsewhere, busy, blocked,
  // notready, unable; resent, vno, vtype, day, words}; when: when FinCom posted it (the words when the copy cannot tell)
  async resend(job, id, kind, when){
    let r;
    try { r = await TCloud.rpc("tally_post_copy_resend", {p_job: job, p_id: String(id)}); }
    catch (e){ return this.failed(e); }
    return this.say(r, kind, when);
  },
  failed(e){
    const m = String((e && e.message) || e);
    if (/tally_post_copy_resend|PGRST202|Could not find the function|schema cache|does not exist|\b404\b/i.test(m)) return {state: "notready", words: "FinCom can't check this yet. Nothing was sent."};
    return {state: "unable", words: "FinCom's cloud did not answer (" + plainMsg(m) + "), so nothing was sent."};
  },
  // next-fix-gone-repost (30-Nov-2026): every entry one earlier posting holds, decided at once by the same rules and that
  // posting handed back once for all those sent again (migration 223; 219 hands it back for one entry, so the next one of
  // the same posting was "still being sent"); list: [{id, when}]; the decisions in that order, or null when the cloud has
  // no such function yet (asked one by one then)
  async resendMany(job, list, kind){
    let r;
    try { r = await TCloud.rpc("tally_post_copy_resend_many", {p_job: job, p_ids: list.map(x => String(x.id))}); }
    catch (e){ const f = this.failed(e); return f.state === "notready" ? null : list.map(() => f); }
    if (!r || !Array.isArray(r.items)) return r && r.ok === false && r.error ? list.map(x => this.say(r, kind, x.when)) : null;
    const by = new Map(r.items.map(x => [String(x.id), x]));
    return list.map(x => this.say(by.get(String(x.id)) || {state: "unable", error: "FinCom's cloud gave no answer for it, so nothing was sent."}, kind, x.when));
  },
  // the cloud's answer for one entry, in plain words
  say(r, kind, when){
    r = r || {};
    const st = String(r.state || (r.ok ? "optional" : "unable"));
    const what = {deleted: "FinCom's copy of Tally shows it deleted in Tally", optional: "FinCom's copy of Tally has it only as an Optional voucher", cancelled: "FinCom's copy of Tally has it only as a cancelled voucher"}[st];
    let words;
    if (r.resent) words = what + ": sent again. It posts by itself; FinCom marks it when Tally answers.";
    else if (r.released) words = what + ": " + (plainMsg(r.error) || "released, not sent yet.");
    // (polish 2) the copy cannot tell: said once, never "not sent again" beside "can't tell"
    else if (st === "none") words = (when ? "Posted by FinCom on " + fmtDate(String(when).slice(0, 10)) + ". FinCom's copy of Tally doesn't show it" : "FinCom's copy of Tally doesn't show this " + (kind || "entry")) + ", so it can't tell if it is still there. Nothing was sent.";
    else if (st === "there") words = "In Tally (FinCom's copy: " + [r.vtype, r.vno ? "no. " + r.vno : "", r.day ? "of " + fmtDate(String(r.day).slice(0, 10)) : ""].filter(Boolean).join(" ") + "), posted before by FinCom; nothing was sent.";
    else words = plainMsg(r.error) || "Nothing was sent.";
    return Object.assign({}, r, {state: st, words});
  },
  // next-fix-cloud3 (the owner: "Post again" always sends on a person's press): FinCom's copy still shows it posted, has
  // nothing of it, or is not up to date: sent all the same (migration 229, 219's checks without its decision), said in one
  // line with the copy's date. Live in the copy and sent without FinCom's REMOTEID (a resend would double it): 229 answers
  // there_ask and the person is asked (force: "Post again" pressed). 'busy', a refusal, or a cloud without 229: what 219
  // said (r), as before
  async again(job, id, r, force){
    let a;
    try { a = await TCloud.rpc("tally_post_person_resend", Object.assign({p_job: job, p_id: String(id)}, force ? {p_force: true} : {})); } catch (e){ return r; }
    const t = Date.parse((a && a.posted_at) || ""), d = a && a.day ? String(a.day).slice(0, 10) : t ? new Date(t + 19800000).toISOString().slice(0, 10) : "", m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d);
    const on = m ? " on " + m[3] + "-" + "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ")[+m[2] - 1] : "";
    if (a && a.state === "there_ask") return Object.assign({}, a, {words: "FinCom's copy of Tally shows this posted" + on + (a.vno ? " as voucher " + a.vno : "") + ". Post it again anyway?"});
    if (!a || !a.resent) return a && a.released && a.error ? Object.assign({}, a, {words: plainMsg(a.error)}) : r;
    const says = {none: "Not found in FinCom's copy of Tally", deleted: "FinCom's copy of Tally shows it deleted in Tally", optional: "FinCom's copy of Tally has it only as an Optional voucher",
      cancelled: "FinCom's copy of Tally has it only as a cancelled voucher"}[a.copy] || "FinCom's copy of Tally still shows this posted" + on;
    return Object.assign({}, a, {state: "resent", words: says + ". Posting it again."});
  },
  // one entry marked posted (a button): the posting that holds it, then the cloud's decision; o: {co, id, fid, kind, what,
  // entry (its sentOptional), when (when FinCom posted it), sent(r), there(r)}
  async run(o){
    const k = String(o.id);
    if (this.busy[k]) return null;
    if (this.optional(o.co, o.kind === "bank line" ? "bank" : "", o.entry)){ toast("This client posts Optional vouchers by its setting, so the Optional voucher in Tally is the posting itself. Nothing was sent."); return null; }
    if (!(typeof TCloud === "object" && TCloud.on() && TCloud.has(o.co.id))){ toast("FinCom keeps no copy of this client's Tally books, so it cannot tell whether " + o.what + " is in Tally. Nothing was sent."); return null; }
    this.busy[k] = true; render();
    try {
      let job = "";
      try { job = await this.holder(o.co, o.fid || this.fid(o.id)); } catch (e){ toast("FinCom's cloud could not be read (" + plainMsg(e.message) + "). Nothing was sent."); return null; }
      if (!job){ toast("No posting of FinCom holds " + o.what + " now, so there is nothing to release. Nothing was sent."); return null; }
      // (next-fix-gone-repost) the cloud is asked by the entry's FinCom id when it has one: a bank line of a statement
      // uploaded again has a new id here, its posting knows the old one
      let r = await this.resend(job, o.fid || o.id, o.kind, o.when);
      // next-fix-cloud3 (migration 229): a person's press always sends; the copy's word is said, not obeyed
      if (["there", "none", "unsure"].includes(r.state)) r = await this.again(job, o.fid || o.id, r);
      this.done(o, job, r);
      return r;
    } finally { delete this.busy[k]; render(); }
  },
  // the answer said; there_ask: one plain question, "Post again" sends it (p_force), "Keep it" leaves it as it is
  done(o, job, r){
    const what = o.what.charAt(0).toUpperCase() + o.what.slice(1) + ": ";
    if (r.resent && o.sent) o.sent(r, job);
    if (r.state === "there" && o.there) o.there(r);
    if (r.state !== "there_ask") return toast(what + r.words);
    toast(what + r.words, {stay: true, actions: [{label: "Post again", run: () => this.force(o, job, r)}, {label: "Keep it", run(){}}]});
  },
  async force(o, job, r0){
    const k = String(o.id);
    if (this.busy[k]) return null;
    this.busy[k] = true; render();
    try { const r = await this.again(job, o.fid || o.id, r0, true); this.done(o, job, r.state === "there_ask" ? Object.assign({}, r, {state: "unable", words: "Nothing was sent."}) : r); return r; }
    finally { delete this.busy[k]; render(); }
  }
};
const salesWhen = (r) => { const t = Date.parse((r && r.sentAt) || ""); return t ? new Date(t).toISOString() : ""; };
// what the Post press does with an entry an earlier posting holds (r: that posting's answer; d: the cloud's decision, or
// null for a client posting Optional vouchers by its setting): sent (queued on that posting again), posted (posted before:
// in Tally by the copy, or Tally took that posting and the copy has nothing of it), or keep (its state kept, the words as
// its red note: that posting's own words when it failed)
function earlierWay(r, d){
  if (d && d.resent) return {way: "sent", words: d.words};
  if (d && d.state === "there") return {way: "posted", there: true, words: d.words};
  if ((!d || d.state === "none") && r && r.ok && postTaken(r)) return {way: "posted", words: d ? d.words : ""};
  return {way: "keep", words: (r && !r.ok && plainMsg(r.message)) || (d && d.words) || "Not sent again."};
}
// next-auto-finish: Tally's reply to an earlier posting of the entry said it made nothing (created 0 and altered 0, with
// exceptions or errors counted, nothing ignored, an answer), or the entry is marked so (a bank line set aside: postParked)
function postMadeNothing(r, x){
  // review F4: a missing ledger or master named, or a number given: Tally holds it in its Import Exceptions; never again
  if (r && typeof bankResendKind === "function" && !bankResendKind(r)) return false;
  // (second review F3) one fresh send per entry: a line FinCom sent once more already never goes this way again
  if (x && num(x.parkedSent) >= 1) return false;
  if (x && (x.postParked || (typeof bankParkedIs === "function" && bankParkedIs(x)))) return true;
  if (!r || r.ok === true || r.outcomeUnknown === true || r.alreadySent === true || r.notAnswered === true) return false;
  const c = k => r[k] === undefined || r[k] === null || r[k] === "" ? NaN : num(r[k]);
  if (c("created") === 0) return !(c("altered") > 0) && !(num(r.ignored) > 0) && (num(r.exceptions) > 0 || num(r.errors) > 0) && !String(r.vchId || "").trim();
  // (Tally's counts there, not 0: it made something; none there: its reply line says)
  return c("created") !== c("created") && typeof bankParkedSaid === "function" && bankParkedSaid(r.message || r.reason);
}
// the words of the Post press for those entries (n: {sent, there, posted, keep}), plain and counted
function earlierLine(n, what){
  const c = k => n[k] + " " + what + (n[k] === 1 ? " was" : "s were");
  return [n.sent ? c("sent") + " posted before by FinCom and " + (n.sent === 1 ? "is" : "are") + " not in the books: sent again, " + (n.sent === 1 ? "it posts" : "they post") + " by " + (n.sent === 1 ? "itself" : "themselves") : "",
    n.there ? c("there") + " posted before by FinCom and " + (n.there === 1 ? "is" : "are") + " in Tally: not sent again" : "",
    n.posted ? c("posted") + " posted before by FinCom and not sent again" : "",
    n.keep ? n.keep + " not sent: see the red note on " + (n.keep === 1 ? "it" : "each") : ""].filter(Boolean).join("; ");
}
// the Post press (sales): the invoices an earlier posting holds ([invoice, that posting's answer]); returns the words
// (review 3: a part of the run, kept on its client and sales list while the cloud answers: PostRun.keep)
const salesEarlier = PostRun.keep(function* (early, co){
  const n = {sent: 0, there: 0, posted: 0, keep: 0};
  for (const [v, r] of early){
    const opt = NotInTally.optional(co, "", v), d = opt ? null : yield NotInTally.resend(r.earlier, v.id, "invoice", salesWhen(r)), w = earlierWay(r, d);
    n[w.there ? "there" : w.way]++;
    if (w.way === "sent"){ v.postJob = r.earlier; v.postError = w.words; v.postNote = ""; delete v.postWhy; }
    else if (w.way === "posted"){
      v.status = "posted"; v.postedAt = salesWhen(r) || v.postedAt || new Date().toISOString(); v.postError = ""; v.postedInto = r.company || "";
      v.postedOptional = opt; delete v.postJob;
      if (w.there){ v.postNote = "Posted before by FinCom; in Tally"; delete v.postWhy; v.tallyMatch = {number: String(d.vno || ""), date: String(d.day || ""), type: String(d.vtype || "")}; }
      else { v.postNote = "Posted before by FinCom, not sent again"; if (w.words) v.postWhy = w.words; else delete v.postWhy; }
    } else { v.postError = w.words; v.postJob = v.postJob || r.earlier; }
  }
  saveSales();
  return earlierLine(n, "invoice");
});
// a posting is still going in FinCom's cloud for this invoice: it stays out of the next Post press
function salesJobLive(v){
  return !!(v && v.postJob && typeof CloudJobs === "object" && [].concat(CloudJobs.list || []).some(j => j && j.id === v.postJob && ["waiting", "taken", "running"].includes(j.status)));
}
// the bills' and bank lines' Post press (src/js/24 postBillsToTally, postBankToTally): the same decision; returns its line
// for the caller's own toast and report (polish 2: one toast, the sales way)
// (review 3, H1: a part of the run, kept on its client while the cloud answers, its marks and saving on the run's bank
// data b, never the bank open now)
const postEarlier = PostRun.keep(function* (kind, co, early, tname, b){
  const n = {sent: 0, there: 0, posted: 0, keep: 0}, cid = co.id, what = kind === "bill" ? "bill" : "bank line";
  // (next-fix-gone-repost) a bank line is known to the cloud by its FinCom id (its fingerprint, as its voucher carries it):
  // a statement uploaded again gives the line a new id here, the earlier posting holds the old one
  const cloudId = x => kind === "bank" ? fpHash(x.fp || x.id) : x.id;
  // the cloud's decisions: each earlier posting asked once for all its entries (223), else one by one (219)
  const dec = new Map(), groups = new Map();
  // next-auto-finish (migration 234): an entry Tally made nothing of in that earlier posting (set aside in its Import
  // Exceptions, or refused while the bridge kept it on its record) is released there and sent again by the cloud itself,
  // every such entry of a posting at once; anything else (or a cloud without 234) goes on to the copy's decision below
  const made0 = new Map();
  early.forEach(([x, r]) => { if (!NotInTally.optional(co, kind, x) && postMadeNothing(r, x)){ const g = made0.get(r.earlier) || []; g.push([x, r]); made0.set(r.earlier, g); } });
  for (const [job, g] of made0){
    let a = null;
    try { a = yield TCloud.rpc("tally_post_parked_resend", {p_job: job, p_ids: g.map(([x]) => String(cloudId(x)))}); } catch (e){ a = null; }
    const by = new Map(((a && a.items) || []).map(i => [String(i.id), i]));
    g.forEach(([x]) => { const i = by.get(String(cloudId(x))); if (i && i.resent && kind === "bank") x.parkedSent = num(x.parkedSent) + 1;
      if (i && i.resent) dec.set(x, {state: "made0", resent: true, words: "Tally made nothing of it (set aside in its Import Exceptions, or refused), so it is not in the books: sent again, with a voucher number where FinCom Bridge can give one. It posts by itself. Leave the copy in Tally’s Import Exceptions as it is: do not accept it there by hand."});
      else if (i && i.released && i.review) dec.set(x, {state: "made0", words: plainMsg(i.error) || "Released; it goes with the next press."});
      // (second review F3) the cloud holds it (Tally holds that copy in its Import Exceptions) or sent it once more already: held
      // with the cloud's words, never asked of the copy's decision
      else if (i && (i.state === "held" || i.state === "again")) dec.set(x, {state: i.state, held: true, words: plainMsg(i.error).replace(/\s*Nothing was changed\.?\s*$/, "")}); });
  }
  early.forEach(([x, r]) => { if (!dec.has(x) && !NotInTally.optional(co, kind, x)){ const g = groups.get(r.earlier) || []; g.push([x, r]); groups.set(r.earlier, g); } });
  for (const [job, g] of groups){
    const many = g.length > 1 ? yield NotInTally.resendMany(job, g.map(([x, r]) => ({id: cloudId(x), when: salesWhen(r)})), what) : null;
    for (let i = 0; i < g.length; i++) dec.set(g[i][0], many ? many[i] : yield NotInTally.resend(job, cloudId(g[i][0]), what, salesWhen(g[i][1])));
  }
  for (const [x, r] of early){
    const d = dec.has(x) ? dec.get(x) : null;
    if (d && d.held){
      n.keep++; x.postError = d.words;
      if (kind === "bank"){ delete x.postParked; delete x.release; x.postJob = r.earlier; x.postReview = {job: String(r.earlier || ""), created: 0, n: 1, batchEnd: "", unknown: false, accepted: true, held: d.state === "again" ? "again" : "cloud", at: String(r.sentAt || ""), words: [d.words]}; }
      else Store.saveEntry(cid, x);
      continue;
    }
    const w = earlierWay(r, d);
    n[w.there ? "there" : w.way]++;
    const when = salesWhen(r) || new Date().toISOString(), ans = Object.assign({}, r, {ok: true, verified: true, vchNumber: (d && d.vno) || r.vchNumber || r.vchNo || ""});
    if (kind === "bill"){
      if (w.way === "posted"){ billPosted(cid, x, ans, tname, when, {quiet: true, earlier: true}); x.postNote = w.there ? "Posted before by FinCom; in Tally" : "Posted before by FinCom, not sent again"; }
      else { x.postError = w.words; if (w.way === "sent") x.postJobNew = r.earlier; }
      Store.saveEntry(cid, x);
    } else {
      if (w.way === "posted") bankPosted(cid, x, ans, tname, when, {quiet: true, earlier: true, b: b || B()});
      else { x.postError = w.words; if (w.way === "sent"){ x.postJob = r.earlier; delete x.postParked; delete x.postReview; } }
    }
  }
  if (kind === "bank") saveBank({rows: true, posted: true}, b || B()); else refreshStats(cid);
  render();
  return earlierLine(n, kind === "bill" ? "bill" : "bank line");
});
// a sales invoice marked Posted
async function salesNotInTally(id){
  const s = SL(), v = s && s.list.find(x => x.id === id);
  if (!v || v.status !== "posted") return null;
  return NotInTally.run({co: CO(s.cid), id: v.id, kind: "invoice", what: "invoice " + (v.x.number || v.id), entry: v, when: v.postedAt,
    sent: (r, job) => { v.status = "ready"; delete v.postedAt; v.postJob = job; v.postNote = ""; delete v.postWhy; v.postError = r.words; v.postedOptional = false; delete v.sentOptional; saveSales(); },
    there: r => { v.postNote = "Posted before by FinCom; in Tally"; delete v.postWhy; v.tallyMatch = {number: String(r.vno || ""), date: String(r.day || ""), type: String(r.vtype || "")}; saveSales(); }});
}
// a purchase bill sent to Tally
async function billNotInTally(id){
  const cid = S.coId, e = D().entries[id];
  if (!e || e.status !== "approved" || !e.exportedAt) return null;
  return NotInTally.run({co: CO(cid), id: e.id, kind: "bill", what: "bill " + ((e.x && e.x.invoiceNo) || e.id), entry: e, when: e.exportedAt,
    sent: r => { e.postUndo = {why: r.words, at: new Date().toISOString(), by: postMyName()}; billClearPosting(e); Store.saveEntry(cid, e); refreshStats(cid); if (typeof CloudJobs === "object") CloudJobs.load(true); }});
}
// a bank line FinCom posted (its FinCom id: the line's fingerprint, as its voucher carries it)
async function bankNotInTally(id){
  const b = B(), r = b && b.rows.find(x => x.id === id);
  if (!r || !(r.state === "sent" || (r.state === "intally" && bankOwnPost(r)))) return null;
  return NotInTally.run({co: CO(b.cid), id: r.id, fid: fpHash(r.fp || r.id), kind: "bank line", what: "the bank line of " + fmtDate(r.date), entry: r, when: r.sentAt,
    sent: (x, job) => { bankClearPosting(r, "ready"); r.postJob = job; r.postError = x.words; if (b.postedTags) delete b.postedTags[fpHash(r.fp || r.id)]; saveBank({rows: true, posted: true}); }});
}
// next-fix-gone-repost (the owner, 27/30-Nov-2026: bank entries "show as posted, but after being deleted from Tally we are
// not able to post them again"; staging: some 300 lines of one client deleted in Tally on 27-Nov stayed In Tally here, and
// those of the statement uploaded again stayed "Already posted in an earlier posting"). The cloud copy removes an entry
// the moment it is deleted in Tally, so a bank line FinCom posted whose voucher FinCom's copy has only as deleted (by the
// line's FinCom id, deleted after FinCom sent it; no live voucher of it) goes back to ready to post by itself, all
// such lines at once when the Bank screen opens (every 5 minutes at most); the Post press then sends it again on its
// earlier posting (postEarlier). Never a line found in Tally by its amount (not FinCom's posting), never one FinCom
// posted as an Optional voucher (that voucher is its posting), nothing asked of Tally. A ready line still saying an earlier
// posting holds it, or "posted before from a deleted statement", gets the copy's words instead.
// next-fix-gone-sure (the owner, 08-Dec-2026: "flip only when sure"; staging that morning: 144 lines of one client went
// back to ready by FinCom's tag alone, 19 of them still in Tally). A posted line goes back to ready ONLY when (a) FinCom's
// copy has read the voucher's day for that book after the line was posted (the day read through, not skipped, the
// book's read time newer than the posting), (b) the voucher is missing by FinCom's tag AND by Tally's own id recorded at
// posting (one read, both asked at once), and (c) the copy is of the Tally company the line was posted into. Otherwise
// it stays posted, saying "Checking with Tally — not posted again yet" (goneCheck: not Ready, not counted by Post), and
// is asked again on the next read. The "no longer in Tally" banner (TallyProof.checkBank) asks the same.
const GoneSure = {
  WORDS: "Checking with Tally — not posted again yet", TAG: ["warn", "Checking with Tally"],
  d8(x){ return String(x || "").replace(/-/g, "").slice(0, 8); },
  nm(x){ return String(x || "").trim().replace(/\s+/g, " ").toLowerCase(); },
  // (a) the copy has read the line's day for this book since `at` (ms)
  read(bk, day, at){
    const st = (bk && bk.state) || {}, done = this.d8(st.doneTo), d = this.d8(day);
    return !!d && !!done && done >= d && ![].concat(st.skipped || []).some(x => this.d8(x) === d) && (Date.parse((bk && bk.daysAt) || "") || 0) > at;
  },
  // (c) the copy's company is the one the line was posted into (unknown on either side counts as the same)
  sameCo(bk, co, r){ const p = this.nm(r.tally && r.tally.company), c = this.nm(bk && bk.company); return !p || !c || p === c; },
  day(r){ return (r.tally && r.tally.vchDate) || r.date; },
  at(r){ return Date.parse(r.sentAt || (r.tally && r.tally.at) || r.matchedAt || "") || 0; },
  guid(r){ return String((r.tally && r.tally.guid) || "").replace(/["(),]/g, ""); },
  // (a) and (c): sure that a line its copy has as deleted is not in that Tally company
  sure(bk, co, r){ const at = this.at(r); return at > 0 && this.read(bk, this.day(r), at) && this.sameCo(bk, co, r); },
  // the copy read by FinCom's tags and Tally's ids at once: one read, as by the tags alone before
  q(fids, guids){
    const f = fids.map(x => '"' + x + '"').join(","), g = guids.map(x => '"' + x + '"').join(",");
    return guids.length ? "&or=" + encodeURIComponent("(fincom_id.in.(" + f + "),guid.in.(" + g + "))") : "&fincom_id=in.(" + encodeURIComponent(f) + ")";
  }
};
const BankCopyGone = {at: {}, NOTE: "Deleted in Tally (FinCom's copy of Tally): ready to post again."};
async function bankCopyGone(cid, force){
  const b = B();
  if (!b || b.cid !== cid || b.busy || b.loading || typeof TCloud !== "object" || !TCloud.on() || !TCloud.has(cid)) return 0;
  if (!force && Date.now() - (BankCopyGone.at[cid] || 0) < 5 * 60000) return 0;
  BankCopyGone.at[cid] = Date.now();
  const bk = TCloud.book(cid), co = CO(cid);
  if (!bk || !bk.book) return 0;
  // (when FinCom sent it: a line posted again after the deletion waits for the copy; a line found in Tally by its tag
  // carries only when it was found, not when it was posted)
  const fidOf = r => fpHash(r.fp || r.id), when = r => Date.parse(r.sentAt || "") || 0;
  const posted = r => (r.state === "sent" || (r.state === "intally" && bankOwnPost(r))) && !NotInTally.optional(co, "bank", r);
  const held = r => r.state === "ready" && (r.goneSent || /^Already posted in an earlier posting/.test(r.postError || ""));
  const rows = b.rows.filter(r => posted(r) || held(r) || r.goneCheck);
  if (!rows.length) return 0;
  const got = new Map(), live = new Set();
  try {
    for (let i = 0; i < rows.length; i += 80){
      const part = rows.slice(i, i + 80), fids = Array.from(new Set(part.map(fidOf))), guids = Array.from(new Set(part.map(r => GoneSure.guid(r)).filter(Boolean)));
      const vs = await Cloud.api("tally_vouchers?select=fincom_id,guid,deleted_at&book_id=eq." + encodeURIComponent(bk.book) + GoneSure.q(fids, guids));
      [].concat(vs || []).forEach(v => {
        if (v.guid && !v.deleted_at) live.add(String(v.guid));
        const k = String(v.fincom_id || ""); if (!k) return;
        const g = got.get(k) || {live: false, del: 0}; if (!v.deleted_at) g.live = true; else g.del = Math.max(g.del, Date.parse(v.deleted_at) || 0); got.set(k, g);
      });
    }
  } catch (e){ return 0; }
  if (B() !== b || b.busy) return 0;          // a posting begun while the copy was read is left alone
  let n = 0, said = 0, ch = 0;
  const unCheck = r => { if (r.goneCheck){ delete r.goneCheck; ch++; } };
  rows.forEach(r => {
    const g = got.get(fidOf(r)), id = GoneSure.guid(r);
    if (!posted(r) && !held(r)){ unCheck(r); return; }                       // taken back or released since: no longer asked
    // (b) live by its tag or by Tally's own id (the tag edited away in Tally): in Tally
    if (!g || g.live || !g.del || (id && live.has(id))){ unCheck(r); return; }
    if (posted(r)){
      if (g.del <= when(r)){ unCheck(r); return; }
      if (!GoneSure.sure(bk, co, r)){ if (!r.goneCheck){ r.goneCheck = new Date().toISOString(); ch++; } return; }
      unCheck(r); bankClearPosting(r); n++;
    }
    // (copyGone: FinCom's copy has answered for this line, so the deleted statement's mark is not put back: markGone)
    delete r.goneSent; r.copyGone = true; r.postError = BankCopyGone.NOTE; said++;
  });
  if (!said && !ch) return 0;
  saveBank({rows: true, posted: true});
  if (n) toast(n + (n === 1 ? " bank line was" : " bank lines were") + " deleted in Tally: " + (n === 1 ? "it is" : "they are") + " ready to post again.");
  render();
  return n;
}
if (typeof globalThis === "object") Object.assign(globalThis, {NotInTally, postMadeNothing, salesEarlier, salesJobLive, postEarlier, salesNotInTally, billNotInTally, bankNotInTally, BankCopyGone, bankCopyGone, GoneSure});
/* @react-lazy: end */
