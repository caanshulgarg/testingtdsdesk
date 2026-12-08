/* @react-lazy: begin 98-post-register.js (the React app loads this file with Post to Tally, Bank and Post automatically, and the bill page fetches it: app/src/screens/Post.jsx, Bank.jsx, Bill.jsx, app/src/lib/autopost.js) */
/* ================================================================== */
/* The posting register: one record per entry sent to Tally            */
/* (build stabilisation step 3, approved by the owner on 26-Oct-2026)  */
/* ================================================================== */
// FinCom's cloud keeps ONE record per entry FinCom sends to Tally (tally_post_register, migration 111), with one state:
// queued, sent, in_tally, refused, needs_review, released. The cloud alone decides it (Tally's reply by the 7.2 proof's rule,
// the recorder's TDSDesk tag, the Day Book, a person's Mark posted / Not in Tally); this page only reads it. When the cloud
// has the register, the Post page's tabs and counts (postJobStates, postBucket, postStatus), the "Posted to Tally" stamp of a
// bill or bank line (postMarkFor, Bank.jsx) and the marking of finished postings (postReconcile) read their state from it;
// without it (an older cloud, the table not readable) every one of them works as before. Kept out of legacy.js (its size
// budget, tests/run_stability.py): callers in src/js/59, 62 and 96 check that these names exist.
const PostReg = {
  by: {}, readable: null, busy: {}, missingAt: 0,
  COLS: "fincom_id,entry_id,kind,company,state,master_id,id_inferred,vch_type,vch_no,vch_date,amount,tally_words,job_id,source,changed_by,changed_at,queued_at,sent_at,settled_at",
  // the client's postings as this page knows them: a new posting, or a posting's change, reads the register again
  key(cid){ return (typeof CloudJobs === "object" ? CloudJobs.forClient(cid) : []).map(j => j.id + ":" + j.status + ":" + (j.updated_at || "")).join(","); },
  missing(m){ return /\b(42P01|PGRST205|PGRST202|404)\b|does not exist|schema cache/i.test(String(m || "")); },
  async load(cid, force){
    if (!cid || typeof TCloud !== "object" || !TCloud.on() || this.busy[cid]) return;
    if (this.readable === false && Date.now() - this.missingAt < 600000 && !force) return;
    const s = this.by[cid], key = this.key(cid);
    // speed round (27-Oct-2026): a posting's change (CloudJobs, live) reads it at once; else every 5 minutes while seen
    if (!force && s && s.key === key && (Date.now() - s.at < SLOW_MS || !pollOk())) return;
    this.busy[cid] = true;
    try {
      const rows = [].concat(await TCloud.restAll("tally_post_register?select=" + this.COLS + "&client_id=eq." + encodeURIComponent(cid) + "&order=changed_at.desc") || []);
      const m = new Map();
      rows.forEach(r => { [r.entry_id, r.fincom_id].filter(Boolean).forEach(k => { if (!m.has(String(k))) m.set(String(k), r); }); });
      const sg = JSON.stringify(rows.map(r => [r.fincom_id, r.state, r.master_id, r.id_inferred, r.source, r.changed_at, r.job_id]));
      const changed = !s || s.sg !== sg;
      this.by[cid] = {at: Date.now(), got: Date.now(), key, m, rows, sg}; this.readable = true;
      // (next-fix-posted-marks) the lines brought in step with what was read, then the one drawing a new read always had
      if (changed){ postRegStep(cid, {noDraw: true}).catch(e => console.error(e)); if (typeof render === "function") render(); }
    } catch (e){
      if (this.missing((e && e.message) || e)){ this.readable = false; this.missingAt = Date.now(); delete this.by[cid]; }
      else if (s) s.at = Date.now();
    } finally { delete this.busy[cid]; }
  },
  // the two owner actions by FinCom id, for an entry with no bill here (a bank line, a sales invoice): the cloud maps them
  // onto the existing ones (55: Mark posted; Not in Tally = the bridge looks in Tally first)
  async markPosted(cid, x){
    const no = (x.d && x.d.no) || x.id;
    const a = await askConfirm({title: "Mark " + no + " as posted in Tally?", ok: "Mark posted",
      body: "<p>You saw this entry in Tally. FinCom records it as posted, with who marked it and when; nothing is sent to Tally.</p>" +
        '<div class="bk-form one"><label><span>Tally id</span><input id="regVch" maxlength="20" inputmode="numeric" placeholder="Digits only, as Tally shows it"></label>' +
        '<label><span>Reason (kept with your name)</span><input id="regNote" maxlength="300" placeholder="Where you saw it in Tally"></label></div>',
      read: () => ({vch: ((document.getElementById("regVch") || {}).value || "").trim(), note: ((document.getElementById("regNote") || {}).value || "").trim()}),
      validate: d => !d || !/^\d+$/.test(d.vch) ? "Type Tally's id for this entry, digits only (for example 26301)." : d.note ? "" : "Say where you saw it in Tally (kept with your name and the time)."});
    if (!a || !a.ok) return;
    return this.call(cid, "tally_post_register_mark_posted", {p_fincom_id: String(x.reg.fincom_id), p_vch: a.data.vch, p_note: a.data.note}, no + " is marked posted.");
  },
  async release(cid, x){
    const no = (x.d && x.d.no) || x.id;
    const a = await askConfirm({title: no + ": not in Tally?", ok: "Not in Tally – post again", danger: true,
      body: "<p>Before anything is sent, the FinCom Bridge looks in Tally for this entry. If it is there, it is marked posted with Tally’s id; if it is not, a person confirms and it is sent again, once. Your name, the time and the reason are kept.</p>" +
        '<div class="bk-form one"><label><span>Reason (what you saw in Tally)</span><input id="regWhy" maxlength="500" placeholder="Not in the Day Book of …"></label></div>',
      read: () => ({why: ((document.getElementById("regWhy") || {}).value || "").trim()}), validate: d => d && d.why ? "" : "Say what you saw in Tally."});
    if (!a || !a.ok) return;
    return this.call(cid, "tally_post_register_release", {p_fincom_id: String(x.reg.fincom_id), p_why: a.data.why}, "The FinCom Bridge looks in Tally first; " + no + " is sent again only if it is not there.");
  },
  async call(cid, fn, args, done){
    try {
      const r = await TCloud.rpc(fn, args);
      if (r && r.ok === false) throw new Error(r.error || "It was not done.");
      toast(done);
    } catch (e){ toast(this.missing((e && e.message) || e) ? "FinCom’s cloud is not ready for this yet (migration 111)." : String((e && e.message) || e).replace(/^ERROR:\s*/i, "")); }
    if (typeof PostChecks === "object") PostChecks.load(cid, true);
    if (typeof CloudJobs === "object") await CloudJobs.load(true);
    await this.load(cid, true);
    if (typeof render === "function") render();
  }
};
// the register for a client is here (read once at least): true / false
function postRegOn(cid){ if (cid){ PostReg.load(cid); postRegStepSoon(cid); } return PostReg.readable === true && !!(cid && PostReg.by[cid]); }
// one entry's record: the row, null (the register has none for it), or undefined (no register here: decide as before)
function postRegOf(cid, id){ if (!postRegOn(cid)) return undefined; return PostReg.by[cid].m.get(String(id)) || null; }
// the posting a record names: the one this page has, else a stand-in with what the register says
function postRegJob(cid, r){
  const j = typeof CloudJobs === "object" ? (CloudJobs.list || []).find(k => k.id === r.job_id) : null;
  if (j) return j;
  const st = {queued: "waiting", sent: "running", refused: "failed"}[r.state] || "done";
  return {id: r.job_id, client_id: cid, company: r.company || "", status: st, created_at: r.queued_at, updated_at: r.changed_at, results: [], items: [], stub: true};
}
// postJobStates (src/js/59) from the register: id -> {st, job, reason, reg}; null without the register
const POST_REG_ST = {queued: "sending", sent: "sending", in_tally: "posted", needs_review: "review", refused: "refused", released: ""};
function postRegStates(cid){
  if (!postRegOn(cid)) return null;
  const out = new Map();
  PostReg.by[cid].rows.forEach(r => {
    const id = String(r.entry_id || r.fincom_id);
    if (out.has(id)) return;
    out.set(id, {st: POST_REG_ST[r.state] || "", job: postRegJob(cid, r), reason: r.tally_words || "", reg: r});
  });
  // (next-fix-posted-marks) a bill uploaded again after its first copy was deleted in FinCom: that copy's record
  postRegTwins(cid).forEach((r, id) => { if (!out.has(id)) out.set(id, {st: POST_REG_ST[r.state] || "", job: postRegJob(cid, r), reason: r.tally_words || "", reg: r, twin: true}); });
  return out;
}
// postBucket (src/js/59) from the register; null: decided as before (a refusal older than the bill's approval, a release)
function postRegBucket(e, js){
  const r = js.reg;
  if (r.state === "in_tally") return "intally";
  if (r.state === "queued" || r.state === "sent") return "sending";
  if (r.state === "needs_review") return "review";
  if (r.state === "refused" && String(r.queued_at || "") >= String(e.approvedAt || "")) return "refused";
  return null;
}
// a result shaped as the bridge's, from a record in Tally (postReconcile marks the bill or bank line with it)
function postRegResult(r){
  const own = !r.id_inferred && r.master_id ? r.master_id : "";
  return {id: String(r.entry_id || r.fincom_id), ok: true, verified: r.source !== "reply", byReply: r.source === "reply", vchId: own, masterId: own, vchNumber: r.vch_no || "",
    vchGuess: r.id_inferred ? r.master_id || "" : "", inferred: !!r.id_inferred, vchType: r.vch_type || "", vchDate: String(r.vch_date || "").replace(/-/g, ""), company: r.company || "",
    sentAt: r.sent_at || r.changed_at || "", register: r.state};
}
// the "Posted to Tally" stamp from the register: a mark (in_tally), null (not in Tally: no stamp), undefined (no register)
function postRegMark(cid, id){
  const r = postRegOf(cid, id);
  if (r === undefined) return undefined;
  if (!r) return undefined;
  if (r.state !== "in_tally") return null;
  const by = r.source === "owner" && r.changed_by && typeof memberName === "function" ? memberName(r.changed_by) : "";
  const vch = r.master_id ? r.master_id + (r.id_inferred ? " (inferred from the batch)" : "") : r.vch_no ? "not given (voucher no. " + r.vch_no + ")" : "not given";
  return {vch, company: r.company || "", at: r.settled_at || r.changed_at || "", by, job: r.job_id || "", register: r.source};
}
// one line for a bank line not in Tally by the register: "" when there is no record (or it is in Tally: the stamp says it)
function postRegLine(cid, id){
  const r = id && typeof id === "object" ? postRegBank(cid, id) : postRegOf(cid, id);
  if (!r || r.state === "in_tally") return "";
  const w = typeof postReasonText === "function" ? postReasonText(r.tally_words) : String(r.tally_words || "");
  return {queued: "Waiting to be sent to Tally", sent: "With the Tally computer now", needs_review: "Needs review: " + (w || "the outcome in Tally is not known") + " · settle it on Post to Tally",
    refused: "Refused by Tally: " + (w || "Tally did not take it"), released: "Not in Tally (released" + (w ? ": " + w : "") + ")"}[r.state] || "";
}
// postStatus (src/js/62) from the register; undefined: decided as before. mk and tid are postStatus's own
function postRegStatus(r, e, job, mk, tid, ctx){
  const bill = !!(e && e.x), deleted = (bill && e.status === "deleted") || ctx.missing === true, backInReview = bill && !["approved", "deleted"].includes(e.status);
  const when = t => (typeof fmtIST === "function" ? fmtIST(t) : String(t || "")) || "";
  const who = u => !u ? "" : ctx.me && u === ctx.me ? "you" : typeof memberName === "function" ? memberName(u) || "a member" : "a member";
  // the Tally id is the register's alone (never a batch's last id the bridge put on every voucher of a request)
  const id = r.master_id ? {vch: r.master_id, inferred: !!r.id_inferred, ids: [r.master_id]} : {ids: []};
  const idSay = r.master_id ? "Tally id " + r.master_id + (r.id_inferred ? " (inferred from the batch's last id)" : "") : "";
  const at = r.settled_at || r.sent_at || r.changed_at || "";
  const words = typeof postReasonText === "function" ? postReasonText(r.tally_words) : String(r.tally_words || "");
  const again = {kind: "postAgain", label: "Post again"};
  const more = {id, posted: at, reg: r};
  switch (r.state){
    case "queued": return mk(4, "In the queue: waiting for the Tally computer to take it.", job.status === "waiting" && !job.stub ? {kind: "cancel", label: "Cancel"} : null, more);
    case "sent": return mk(5, "Tally is taking it now. Nothing to do.", null, more);
    case "in_tally":
      if (deleted) return mk(10, (idSay ? idSay + ". " : "") + (ctx.missing ? "The bill is no longer in FinCom, so there is nothing to restore. The entry stays in Tally." : "Restore the bill in FinCom to keep its record with the entry in Tally."), ctx.missing ? null : {kind: "restore", label: "Restore the bill"}, more);
      if (r.source === "owner") return Object.assign(mk(3, "Marked posted by " + (who(r.changed_by) || "a member") + (r.changed_at ? " on " + when(r.changed_at) : "") + (r.master_id ? "; Tally id " + r.master_id : "") + (words ? " (" + words + ")" : "") + ".", null, more), {words: "Posted, marked by " + (who(r.changed_by) || "a member")});
      if (r.source !== "reply") return mk(2, "Nothing to do. FinCom found it in Tally" + (r.master_id ? " (Tally id " + r.master_id + ")" : "") + " " + ({recorder: "from Tally's own line", daybook: "in the Day Book", bridge: "by the FinCom Bridge's check"}[r.source] || "") + " on " + when(r.changed_at) + ".", null, more);
      return mk(1, (idSay ? idSay + ". " : "") + "Nothing to do.", null, more);
    case "needs_review": {
      const ns = ctx.check && ctx.check.state === "notseen" ? ctx.check : null, ck = ctx.check && ctx.check.state === "waiting" ? ctx.check : null;
      const settle = {kind: "settle", label: "It is in Tally: mark posted (Tally id)"};
      const why = (job.status === "cancelled" && typeof postReasonFor === "function" && postReasonFor(job.message)) || {id: "review", reason: "Tally’s reply needs a look", fix: ""};
      if (ns) return mk(6, (postReasonText(ns.words) || "Tally has no such voucher on that day. Look in Tally; if it is not there, press ‘I looked in Tally: not there – post again’ (reason required).") + (ns.checked_at ? " (The FinCom Bridge looked on " + when(ns.checked_at) + ".)" : ""), settle, Object.assign({reason: why, accepted: true, notSeen: ns}, more));
      if (ck) return mk(6, "Checking Tally before it is sent again: " + (postReasonText(ck.last_words) || "waiting for the FinCom Bridge to look in Tally") + ". Asked by " + (who(ck.asked_by) || "a member") + (ck.asked_at ? " on " + when(ck.asked_at) : "") + (ck.why ? " (" + ck.why + ")" : "") + ". Nothing is sent until the bridge finds it is not there.", settle, Object.assign({reason: why, accepted: true, check: ck}, more));
      return mk(6, (words ? "Tally’s words: " + words + ". " : "The outcome in Tally is not known. ") + "Look in Tally’s Day Book" + (bill && e.x.invoiceDate ? " for " + (typeof fmtDate === "function" ? fmtDate(e.x.invoiceDate) : e.x.invoiceDate) : "") + ": if it is there, mark it posted; if not, press Not in Tally – post again (the FinCom Bridge looks in Tally first).",
        settle, Object.assign({reason: why, accepted: true}, more));
    }
    case "refused": {
      if (backInReview) return null;
      const why = (typeof postReasonFor === "function" && postReasonFor(words || "Tally did not take it", job.client_id)) || {reason: words || "Tally did not take it", fix: "", again: true};
      return mk(why.kind === "stopped" ? 8 : 7, why.reason + ". " + (why.fix || ""), bill && !deleted && !e.exportedAt && why.again !== false ? again : null, Object.assign({reason: why}, more));
    }
    case "released":
      if (bill && e.status === "approved" && !e.exportedAt) return null;
      return mk(8, (who(r.changed_by) ? who(r.changed_by).replace(/^you$/, "You") + " said it is not in Tally" : "Marked not in Tally") + (r.changed_at ? " on " + when(r.changed_at) : "") + (words ? " (" + words + ")" : "") + ". It can be posted again.",
        deleted || !bill ? null : again, Object.assign({reason: {id: "released", reason: "Not in Tally: released", fix: "It can be posted again."}, released: true}, more));
  }
  return undefined;
}
/* ================================================================== */
/* Every line in step with the register (next-fix-posted-marks,       */
/* the owner's team, 08-Dec-2026)                                      */
/* ================================================================== */
// Entries Tally already had still read "Ready to post": a posting the Tally computer took hours after it was queued, when
// no page was following it, was marked only on the statement open at that moment, in that browser; and a statement
// uploaded again gave every line a new id, so the record of its first posting was not found (double entries). Now the
// register this page already reads (PostReg, one read a client, nothing more asked of the cloud, nothing asked of Tally)
// is laid on the lines whenever it is read anew, a statement is opened or a page that shows them is drawn:
//   in Tally   -> the bill, bank line or invoice is marked posted (kept, so every browser sees it);
//   a bank line whose fingerprint (the TDSDesk tag of its voucher, the register's fincom_id) is in Tally under another
//   line's id (the statement uploaded again), a bill the same as one deleted in FinCom, an invoice of the same number,
//   year, type and amount -> "Already in Tally", not sent again;
//   waiting, with the Tally computer, needs review, refused -> shown as that, with the register's words (postRegShow,
//   postRegSales), never plain "Ready to post"; a bank line waiting or in review is not sent by Post (bankSendWhy).
// Left alone: a line a person or FinCom's copy of Tally made ready again on purpose (taken back, released, "Deleted in
// Tally: ready to post again", not that Tally entry, post again from a deleted statement), by the rule postReconcile
// has (postOld). Without the register (not read yet, an older cloud): nothing is marked, nothing is held back.
// Fast (the owner: "it should not take time"): one pass, each line looked up in the register's Map by its id and its
// tag; never more than about 12 ms of it in one task; nothing waits for it.
const REG_TAG = new WeakMap(), REG_OPEN = {attention: 1, suggested: 1, ready: 1};
function postRegTag(r){ const k = String(r.fp || r.id); let c = REG_TAG.get(r); if (!c || c.k !== k) REG_TAG.set(r, c = {k, t: fpHash(k)}); return c.t; }
// the register as read, without asking for a read at each line (one ask a drawing: PostReg.load works out the postings' key)
function postRegHere(cid){
  if (!cid) return null;
  if (PostStep.asked !== cid){ PostStep.asked = cid; Promise.resolve().then(() => { PostStep.asked = ""; }); postRegOn(cid); }
  return (PostReg.readable === true && PostReg.by[cid]) || null;
}
// a bank line's record: by the line's id, else by its fingerprint's tag; null (none), undefined (no register here)
function postRegBank(cid, r){ const s = r && postRegHere(cid); if (!s) return undefined; return s.m.get(String(r.id)) || s.m.get(postRegTag(r)) || null; }
// made ready again on purpose: the register's "in Tally" is not laid on it
function postRegKept(r){ return !!(r.goneFromTally || r.copyGone || r.release || r.notTally || (r.goneSent && r.goneSent.ok)); }
const REG_SHOW = {
  queued: ["sending", ["ok", "In the queue"], ["nl-ready", "Sent · waiting for the Tally computer"]],
  sent: ["sending", ["ok", "Sent to Tally"], ["nl-ready", "Sent · with the Tally computer now"]],
  in_tally: ["posted", ["ok", "In Tally"], ["ok", "Done · in Tally"]],
  needs_review: ["review", ["warn", "Needs review"], ["warn", "To review · Tally’s reply needs a look"]],
  refused: ["refused", ["bad", "Refused by Tally"], ["bad", "Problem · refused by Tally"]]
};
function postRegWords(r){
  const w = typeof postReasonText === "function" ? postReasonText(r.tally_words) : String(r.tally_words || "");
  return {queued: "Waiting to be sent to Tally", sent: "With the Tally computer now", in_tally: "In Tally by FinCom’s posting record",
    needs_review: "Needs review: " + (w || "the outcome in Tally is not known") + " · settle it on Post to Tally", refused: "Refused by Tally: " + (w || "Tally did not take it")}[r.state] || "";
}
function postRegShown(cid, x, g){
  const d = g && REG_SHOW[g.state]; if (!d) return null;
  if ((g.state === "in_tally" || g.state === "needs_review") && (postRegKept(x) || postOld(x, postRegJob(cid, g)))) return null;
  return {k: d[0], old: d[1], nl: d[2], line: postRegWords(g), bad: g.state === "refused" || g.state === "needs_review", reg: g};
}
// what the register says of a bank line still open here (no ledger, suggested, ready): null when it says nothing, else
// {k: sending | posted | review | refused, old / nl: the status [class, words] of each look, line: its words, bad, reg}
function postRegShow(cid, r){ return r && REG_OPEN[r.state] ? postRegShown(cid, r, postRegBank(cid, r)) : null; }
// the same for a sales invoice to review or ready (its own record only)
function postRegSales(cid, v){
  if (!v || (v.status !== "ready" && v.status !== "review") || (v.refused && v.status === "review")) return null;
  const s = postRegHere(cid);
  return s ? postRegShown(cid, v, s.m.get(String(v.id))) : null;
}
// an invoice the Post press leaves out: the register has it waiting, with the Tally computer, in Tally or in review
function postRegHeld(cid, v){ const g = postRegSales(cid, v); return !!g && g.k !== "refused"; }
// the same for an approved bill not yet marked posted (its own record, or the deleted bill's it was uploaded again from)
function postRegBill(cid, e){
  if (!e || e.status !== "approved" || e.exportedAt) return null;
  const s = postRegHere(cid);
  return s ? postRegShown(cid, e, s.m.get(String(e.id)) || postRegTwins(cid).get(String(e.id))) : null;
}
// bills uploaded again: a bill here that is the same bill (sameBill: number, supplier, financial year) as one deleted in
// FinCom whose record the register holds (in Tally, waiting or with the Tally computer) and that has no record of its
// own: id -> that record. Worked out only when the register holds a deleted bill, once for each read and each save of a bill
function postRegTwins(cid){
  const s = PostReg.readable === true && PostReg.by[cid], d = S.data[cid], P = PostStep;
  if (!s || !d || !d.loaded || !d.entries) return P.none;
  const key = cid + "|" + ENTRY_REV;
  if (s.tw && s.twKey === key) return s.tw;
  const out = new Map(), gone = [];
  s.rows.forEach(g => { if (g.state !== "in_tally" && g.state !== "sent" && g.state !== "queued") return; const e = d.entries[String(g.entry_id || g.fincom_id)]; if (e && e.status === "deleted" && e.x && s.m.get(String(e.id)) === g) gone.push([e, g]); });
  if (gone.length){
    const by = new Map();
    Object.values(d.entries).forEach(o => { if (!o || !o.x || o.status === "deleted" || o.status === "duplicate") return; const k = invKey(o.x); if (!k || s.m.has(String(o.id))) return; const a = by.get(k); if (a) a.push(o); else by.set(k, [o]); });
    gone.forEach(([e, g]) => { (by.get(invKey(e.x)) || []).forEach(o => { if (!out.has(String(o.id)) && sameBill(e.x, o.x)) out.set(String(o.id), g); }); });
  }
  s.tw = out; s.twKey = key;
  return out;
}
const PostStep = {sig: {}, busy: false, t: 0, asked: "", none: new Map(), fresh: {}, last: null};
function postRegSig(cid){
  const s = PostReg.readable === true && PostReg.by[cid]; if (!s) return "";
  const b = S.bank && S.bank.cid === cid && !S.bank.loading && !S.bank.busy ? S.bank : null, sl = S.sales && S.sales.cid === cid && !S.sales.loading ? S.sales : null, d = S.data[cid];
  return [revOf(s), b ? b.cur + ":" + revOf(b.rows) + ":" + b.rows.length : "-", sl ? revOf(sl.list) + ":" + sl.list.length : "-", d && d.loaded ? "e" + postRegTwins(cid).size : "-"].join("|");
}
// asked at every drawing that reads the register and at each read of it: the marking, once, after the drawing, only when
// the register, the open statement's lines, the invoices or the bills are not the ones it last went over
function postRegStepSoon(cid){
  const P = PostStep;
  if (!cid || P.t) return;
  P.t = setTimeout(() => { P.t = 0; const sig = postRegSig(cid); if (sig && P.sig[cid] !== sig && !P.busy) postRegStep(cid).catch(e => { P.busy = false; console.error(e); }); }, 0);
}
// (a statement of the usual size is gone over before the function first waits: a caller that draws right after it, a new
// read of the register or a statement opened (src/js/20 openStatement), shows the lines marked in that same drawing)
// the marking itself. Returns {bank, bills, sales: marked posted from their own record; again: uploaded again, marked
// Already in Tally}; o.quiet: no message
async function postRegStep(cid, o){
  const P = PostStep, n = {bank: 0, again: 0, bills: 0, sales: 0}, s = PostReg.readable === true && PostReg.by[cid];
  if (!cid || !s || P.busy) return n;
  // a posting running on this page marks its own lines: looked at again when it ends (the drawing after it)
  // (o.run: asked by that posting itself, before it sends: src/js/96 bankSentHealRun, with its own bank data o.b)
  if (!(o && o.run) && ((S.billPost && S.billPost.busy) || (typeof PostRun === "object" && PostRun.cur))) return n;
  const sig = postRegSig(cid);
  P.busy = true;
  let t0 = performance.now(), longest = 0, tasks = 1;
  // never a long task: after about 12 ms of it the page gets its turn (a statement of thousands of lines)
  // (due: asked without waiting, so a marking that needs no turn ends before its caller goes on, and draws once)
  const due = i => (i & 63) === 63 && performance.now() - t0 >= 12;
  const turn = async () => { const dt = performance.now() - t0; if (dt > longest) longest = dt; await new Promise(r => setTimeout(r, 0)); t0 = performance.now(); tasks++; };
  try {
    const m = s.m, jobs = new Map(((typeof CloudJobs === "object" && CloudJobs.list) || []).map(j => [j.id, j]));
    const jobOf = g => jobs.get(g.job_id) || postRegJob(cid, g), who = g => (g.queued_by && typeof memberName === "function" ? memberName(g.queued_by) : "");
    const pid = typeof PostIds === "object" ? PostIds.by[cid] : null, released = id => !!(pid && pid.held && pid.held.has(id) && !pid.held.get(id));
    const now = new Date().toISOString(), same = () => PostReg.by[cid] === s && !(S.billPost && S.billPost.busy && !(o && o.run));
    // ---- the open statement's lines
    const bk = (o && o.b) || S.bank, b = bk && bk.cid === cid && !bk.loading && !bk.busy ? bk : null, rows = b ? b.rows : [];
    const bankOk = () => same() && ((o && o.b) || S.bank) === b && b.rows === rows && !b.busy && !b.loading;
    for (let i = 0; i < rows.length; i++){
      if (due(i)){ await turn(); if (!bankOk()) break; }
      const r = rows[i], open = REG_OPEN[r.state] === 1;
      if (!open && !(r.state === "sent" && !r.checking && r.postVerified !== true && r.postByReply !== true)) continue;
      const own = m.get(String(r.id)), g = own || (open ? m.get(postRegTag(r)) : null);
      if (!g || g.state !== "in_tally" || postRegKept(r)) continue;
      if ((open && postOld(r, jobOf(g))) || released(String(r.id)) || released(String(g.fincom_id))) continue;
      const x = postRegResult(g), at = x.sentAt || now, by = who(g);
      if (own && r.state !== "attention" && r.state !== "suggested"){
        bankPosted(cid, r, Object.assign(x, {id: String(r.id), jobId: g.job_id || ""}), g.company || "", at, {by, quiet: true, queuedAt: g.queued_at || "", b});
        if (!by && r.tally) r.tally.by = "";
        n.bank++;
      } else {
        // its first posting is under another line's id (the statement uploaded again), or the line was taken back to
        // review after it was posted: Already in Tally, as FinCom's own record of lines posted marks one (postedTags)
        const tag = postRegTag(r), tags = b.postedTags = b.postedTags || {};
        r.prevState = r.state; r.state = "intally"; r.matchedAt = now; r.postError = ""; delete r.postJob;
        r.tallyHow = "posted by FinCom on " + fmtDate(String(at).slice(0, 10)); r.tallyRef = [g.vch_type, g.vch_no].filter(Boolean).join(" · ");
        if (!tags[tag] || /^(tally|optional|unconfirmed):/.test(String(tags[tag]))) tags[tag] = at;
        n.again++;
      }
    }
    if ((n.bank || n.again) && b.rows === rows) saveBank({rows: true, posted: true}, b);
    // ---- the bills: each record in Tally, and a bill uploaded again after its first copy was deleted here
    const d = S.data[cid], again0 = n.again;
    if (same() && d && d.loaded && d.entries){
      const seen = new Set(), mark = (e, g, twin) => {
        if (!e || e.status !== "approved" || billInTally(e) || e.goneFromTally || e.ownerRelease) return;
        if (postOld(e, jobOf(g)) || released(String(e.id)) || released(String(g.fincom_id))) return;
        const x = postRegResult(g), at = x.sentAt || now, by = who(g);
        billPosted(cid, e, Object.assign(x, {id: String(e.id)}), g.company || "", at, {by, quiet: true, queuedAt: g.queued_at || "", earlier: !!twin});
        if (!by && e.tally) e.tally.by = "";
        if (twin) e.postNote = "Posted before by FinCom; in Tally";
        Store.saveEntry(cid, e); if (twin) n.again++; else n.bills++;
      };
      for (let i = 0; i < s.rows.length; i++){
        if (due(i)){ await turn(); if (!same()) break; }
        const g = s.rows[i], id = String(g.entry_id || g.fincom_id);
        if (seen.has(id)) continue; seen.add(id);
        if (g.state === "in_tally") mark(d.entries[id], g, false);
      }
      if (same()) postRegTwins(cid).forEach((g, id) => { if (g.state === "in_tally") mark(d.entries[id], g, true); });
      if (n.bills || n.again > again0) refreshStats(cid);
    }
    // ---- the sales invoices: its own record in Tally; and an invoice uploaded again (the same number, financial year,
    // voucher type and amount as a record in Tally whose invoice is no longer here): Already in Tally
    const sl = S.sales && S.sales.cid === cid && !S.sales.loading ? S.sales : null, list = sl ? sl.list : [];
    if (same() && sl && list.length){
      const co = S.companies[cid], here = new Set(list.map(v => String(v.id))), byNo = new Map();
      s.rows.forEach(g => { if (g.state !== "in_tally" || !g.vch_no || !g.vch_date || here.has(String(g.entry_id || g.fincom_id))) return; const k = normInvNo(g.vch_no); if (!k) return; const a = byNo.get(k); if (a) a.push(g); else byNo.set(k, [g]); });
      const lc = t => String(t || "").trim().toLowerCase(), stale = Date.now() - (s.got || 0) > 15000;
      let wait = 0, sv = 0;
      for (let i = 0; i < list.length; i++){
        if (due(i)){ await turn(); if (!(same() && S.sales === sl && sl.list === list)) break; }
        const v = list[i];
        if (v.status !== "ready" && v.status !== "review") continue;
        const own = m.get(String(v.id));
        if (own){
          if (own.state !== "in_tally" || v.status !== "ready") continue;
          // sent again on purpose a moment ago (Not in Tally? Post again): only a read of the register made since says so
          if (v.postJob && stale){ wait++; continue; }
          v.status = "posted"; v.postedAt = own.sent_at || own.settled_at || own.changed_at || now; v.postError = ""; v.postNote = ""; delete v.postWhy; delete v.postJob;
          v.postedInto = own.company || ""; v.postedOptional = !!(co && co.createOptional); v.sentOptional = typeof salesSentOptional === "function" ? salesSentOptional(co, own.queued_at || v.postedAt) : false;
          if (typeof learnCustomer === "function") learnCustomer(v);
          n.sales++; sv++; continue;
        }
        if (v.postJob || !v.x || !v.x.number || !v.x.date) continue;
        const no = normInvNo(v.x.number), not = typeof salesNotOf === "function" ? salesNotOf(v) : [], vt = lc(salesVt(v.x)), fy = fyLabel(v.x.date), tot = Math.abs(num(v.x.total));
        const g = (byNo.get(no) || []).find(q => fyLabel(String(q.vch_date).slice(0, 10)) === fy && lc(q.vch_type) === vt && Math.abs(Math.abs(num(q.amount)) - tot) <= 1 && !not.includes("reg:" + q.fincom_id));
        if (!g) continue;
        const at = g.sent_at || g.settled_at || g.changed_at || now;
        v.status = "intally"; v.matchedAt = now; v.postError = ""; v.postNote = "Already in Tally (posted by FinCom on " + fmtDate(String(at).slice(0, 10)) + ")";
        v.tallyMatch = {number: String(g.vch_no), date: String(g.vch_date).slice(0, 10), type: String(g.vch_type || ""), amount: Math.abs(num(g.amount)), key: "reg:" + g.fincom_id};
        n.again++; sv++;
      }
      if (sv && S.sales === sl) saveSales();
      // (one more read of the register, the same read, for an invoice whose posting was handed back: at most one a minute)
      if (wait && Date.now() - (P.fresh[cid] || 0) > 60000){ P.fresh[cid] = Date.now(); PostReg.load(cid, true); }
    }
    P.sig[cid] = postRegSig(cid) === sig ? sig : "";
  } finally { P.busy = false; }
  const dt = performance.now() - t0; if (dt > longest) longest = dt;
  P.last = {cid, n, longest: Math.round(longest * 10) / 10, tasks, at: Date.now()};
  if (n.bank || n.again || n.bills || n.sales){
    if (!(o && o.quiet)){
      const c = (k, one, many) => k ? k + " " + (k === 1 ? one : many) : "";
      const bits = [c(n.bank, "bank line", "bank lines"), c(n.bills, "bill", "bills"), c(n.sales, "invoice", "invoices")].filter(Boolean).join(", ");
      const alr = c(n.again, "entry", "entries");
      toast([bits ? bits + " marked as in Tally from FinCom\u2019s posting record" : "", alr ? alr + " uploaded again " + (n.again === 1 ? "is" : "are") + " already in Tally: not sent again" : ""].filter(Boolean).join("; ") +
        (cid !== S.coId && S.companies[cid] ? " (" + S.companies[cid].name + ")" : "") + ".");
    }
    // (noDraw: the caller draws the page itself, right after; a marking that took several tasks draws when it ends)
    if (typeof render === "function" && !(o && o.noDraw && tasks === 1)) render();
  }
  return n;
}
if (typeof globalThis === "object") Object.assign(globalThis, {PostReg, postRegOn, postRegOf, postRegJob, postRegStates, postRegBucket, postRegResult, postRegMark, postRegLine, postRegStatus, postRegBank, postRegShow, postRegSales, postRegHeld, postRegBill, postRegStep, postRegStepSoon, postRegTwins, PostStep});
/* @react-lazy: end */
