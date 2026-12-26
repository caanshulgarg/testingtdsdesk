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
  by: {}, readable: null, busy: {}, missingAt: 0, GIVE_UP: 30000, WAIT_MS: 20000,   // (WAIT_MS: a Bank Post or Tally file waits this long for its first read)
  COLS: "fincom_id,entry_id,kind,company,state,master_id,id_inferred,vch_type,vch_no,vch_date,amount,tally_words,job_id,source,changed_by,changed_at,queued_at,sent_at,settled_at,book_id",   // book_id: 2.5.39, Tally's parked list of its book (migration 259)
  // (next-problem-tabs) the reason's code (migration 240) and an owner's close (migration 243), in the same one read; a cloud
  // without them: read without them (MORE off for the page), nothing else changes
  // (and migration 244's claimed_by: the one line uploaded again that may post a deleted entry afresh)
  MORES: [",sub_code,closed_at,closed_as,closed_note,claimed_by", ",sub_code,closed_at,closed_as,closed_note", ""], moreLvl: 0,
  // the client's postings as this page knows them: a new posting, or a posting's change, reads the register again
  key(cid){ return (typeof CloudJobs === "object" ? CloudJobs.forClient(cid) : []).map(j => j.id + ":" + j.status + ":" + (j.updated_at || "")).join(","); },
  missing(m){ return /\b(42P01|PGRST205|PGRST202|404)\b|does not exist|schema cache/i.test(String(m || "")); },
  async load(cid, force){
    // (a read that never comes back is given up after 30 seconds, so the register can be read again)
    if (!cid || typeof TCloud !== "object" || !TCloud.on() || (this.busy[cid] && Date.now() - this.busy[cid] < this.GIVE_UP)) return;
    if (this.readable === false && Date.now() - this.missingAt < 600000 && !force) return;
    const s = this.by[cid], key = this.key(cid);
    // speed round (27-Oct-2026): a posting's change (CloudJobs, live) reads it at once; else every 5 minutes while seen
    if (!force && s && s.key === key && (Date.now() - s.at < SLOW_MS || !pollOk())) return;
    const mine = this.busy[cid] = Date.now();
    try {
      const ask = lvl => TCloud.restAll("tally_post_register?select=" + this.COLS + this.MORES[lvl] + "&client_id=eq." + encodeURIComponent(cid) + "&order=changed_at.desc");
      let got;
      for (;;){
        try { got = await ask(this.moreLvl); break; }
        catch (e0){ if (this.moreLvl >= this.MORES.length - 1 || !/42703|sub_code|closed_(at|as|note)|claimed_by/i.test(String((e0 && e0.message) || e0))) throw e0; this.moreLvl++; }
      }
      const rows = [].concat(got || []);
      // (re-check 3, N3) a read given up and answered late never writes over the read made after it
      if (this.busy[cid] !== mine) return;
      const m = new Map();
      rows.forEach(r => { [r.entry_id, r.fincom_id].filter(Boolean).forEach(k => { if (!m.has(String(k))) m.set(String(k), r); }); });
      const sg = JSON.stringify(rows.map(r => [r.fincom_id, r.state, r.master_id, r.id_inferred, r.source, r.changed_at, r.job_id]));
      const changed = !s || s.sg !== sg;
      this.by[cid] = {at: Date.now(), got: Date.now(), key, m, rows, sg}; this.readable = true;
      // (next-fix-posted-marks) the lines brought in step with what was read, then the one drawing a new read always had
      if (changed){ postRegStep(cid, {noDraw: true}).catch(e => console.error(e)); if (typeof render === "function") render(); }
    } catch (e){
      if (this.busy[cid] !== mine) return;
      if (this.missing((e && e.message) || e)){ this.readable = false; this.missingAt = Date.now(); delete this.by[cid]; }
      else if (s) s.at = Date.now();
    } finally { if (this.busy[cid] === mine) delete this.busy[cid]; }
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
  async release(cid, x, held){
    const no = (x.d && x.d.no) || x.id;
    // (re-review) a line Tally holds in its Import Exceptions goes again only once a person says it was deleted there
    const a = await askConfirm({title: no + (held ? ": deleted from Tally’s Import Exceptions?" : ": not in Tally?"), ok: held ? "Deleted in Tally – post again" : "Not in Tally – post again", danger: true,
      body: (held ? "<p>Only if you deleted this entry from Tally’s Import Exceptions (it was never accepted there). If it is still there, accept it in Tally instead: sending it again books it twice.</p>" : "") +
        "<p>Before anything is sent, the FinCom Bridge looks in Tally for this entry. If it is there, it is marked posted with Tally’s id; if it is not, a person confirms and it is sent again, once. Your name, the time and the reason are kept.</p>" +
        '<div class="bk-form one"><label><span>Reason (what you saw in Tally)</span><input id="regWhy" maxlength="500" placeholder="Not in the Day Book of …"></label></div>',
      read: () => ({why: ((document.getElementById("regWhy") || {}).value || "").trim()}), validate: d => d && d.why ? "" : "Say what you saw in Tally."});
    if (!a || !a.ok) return;
    // (fifth review) held: a fresh check (tally_post_settle_ask), never the register's release, which lets it go at once on
    // any check confirmed before (an earlier round's). The server's release would still do so if called directly; only this
    // page calls it
    if (held) return this.call(cid, "tally_post_settle_ask", {p_job: String(x.reg.job_id), p_id: String(x.reg.entry_id || x.reg.fincom_id), p_why: "Deleted from Tally’s Import Exceptions: " + a.data.why}, "The FinCom Bridge looks in Tally first; " + no + " is sent again only if it is not there.");
    return this.call(cid, "tally_post_register_release", {p_fincom_id: String(x.reg.fincom_id), p_why: a.data.why}, "The FinCom Bridge looks in Tally first; " + no + " is sent again only if it is not there.");
  },
  // (fourth review, 1) the confirm after the bridge did not see a held line: worded for Import Exceptions; its reason says so
  async confirmHeld(cid, x, job){
    if (!job) return;
    const no = (x.d && x.d.no) || x.id;
    const a = await askConfirm({title: no + ": deleted from Tally’s Import Exceptions?", ok: "I deleted it from Tally’s Import Exceptions and Tally does not have it – post again", danger: true,
      body: "<p>The FinCom Bridge did not find this entry in Tally. Confirm only if you deleted it from Tally’s Import Exceptions: if the copy is still there and is accepted later, it is booked twice. It is then sent again, once; your name, the time and the reason are kept.</p>" +
        '<div class="bk-form one"><label><span>Reason (what you did in Tally)</span><input id="heldWhy" maxlength="400" placeholder="Deleted it from Import Exceptions on …"></label></div>',
      read: () => ({why: ((document.getElementById("heldWhy") || {}).value || "").trim()}), validate: d => d && d.why ? "" : "Say what you did in Tally."});
    if (!a || !a.ok) return;
    // (fifth review) the cloud's own words when it did not send it again now
    return this.call(cid, "tally_post_check_confirm", {p_job: job.id, p_id: String(x.id), p_why: "Deleted from Tally’s Import Exceptions: " + a.data.why}, r => r && r.resent === false && r.words ? no + ": " + r.words + "." : no + " is sent again, once.");
  },
  async call(cid, fn, args, done){
    try {
      const r = await TCloud.rpc(fn, args);
      if (r && r.ok === false) throw new Error(r.error || "It was not done.");
      toast(typeof done === "function" ? done(r) : done);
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
    // (re-check 3, N1) a record in a Tally company that is not this client's is never "posted" here (postReconcile would
    // mark the entry with the other company's voucher): the entry waits under Errors with those words, or, once a person
    // let it go here (regOther), has no state from it
    if (!postRegMine(cid, r)){
      const x = postRegEntry(cid, id);
      if (r.state !== "refused" && r.state !== "released" && !(x && x.regOther === r.fincom_id)) out.set(id, {st: "review", job: postRegJob(cid, r), reason: (r.state === "in_tally" ? "In Tally in " : "Sent to Tally in ") + String(r.company).trim() + ", not this client\u2019s Tally company", reg: r, other: true});
      return;
    }
    out.set(id, {st: POST_REG_ST[r.state] || "", job: postRegJob(cid, r), reason: r.tally_words || "", reg: r});
  });
  // (next-fix-posted-marks) a bill uploaded again after its first copy was deleted in FinCom: that copy's record
  postRegTwins(cid).forEach((r, id) => { if (!out.has(id)) out.set(id, {st: POST_REG_ST[r.state] || "", job: postRegJob(cid, r), reason: r.tally_words || "", reg: r, twin: true}); });
  return out;
}
// postBucket (src/js/59) from the register; null: decided as before (a refusal older than the bill's approval, a release)
function postRegBucket(e, js){
  const r = js.reg;
  if (js.other) return "review";   // (in another Tally company: under Errors with its words and Post it here)
  if (e.ntDel || (r.closed_at && (r.state === "refused" || r.state === "needs_review"))) return "closed";   // (next-problem-tabs: never posted from a list)
  if (r.state === "in_tally") return "intally";
  if (r.state === "queued" || r.state === "sent") return "sending";
  if (r.state === "needs_review") return "review";
  if (r.state === "refused" && String(r.queued_at || "") >= String(e.approvedAt || "")) return postRegWait(r) && !e.exportedAt ? "ready" : "refused";
  return null;
}
// (next-problem-tabs) what the posting register's record says of its entry: "gone" (Didn't go through: refused, held in
// Tally's Import Exceptions, stuck), "closed" (an owner closed it as a duplicate or superseded: in no tab), "" as before
// (app/src/lib/notThrough.js FCGone, loaded with the pages; without it: as before)
function postRegGone(g, cid){ return g && typeof FCGone === "object" ? FCGone.tabOf(g, cid || S.coId) : ""; }
// a refusal that is a wait (the bridge off, Tally or the company not open): its entry stays under Ready to post
function postRegWait(g){ const p = g && typeof FCGone === "object" ? FCGone.problem(g, S.coId) : null; return !!p && !p.closed && p.main === "waiting"; }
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
  if (!r || !postRegMine(cid, r)) return undefined;   // (never another Tally company's voucher as this entry's own)
  if (r.state !== "in_tally") return null;
  const by = r.source === "owner" && r.changed_by && typeof memberName === "function" ? memberName(r.changed_by) : "";
  const vch = r.master_id ? r.master_id + (r.id_inferred ? " (inferred from the batch)" : "") : r.vch_no ? "not given (voucher no. " + r.vch_no + ")" : "not given";
  return {vch, company: r.company || "", at: r.settled_at || r.changed_at || "", by, job: r.job_id || "", register: r.source};
}
// one line for a bank line not in Tally by the register: "" when there is no record (or it is in Tally: the stamp says it)
function postRegLine(cid, id){
  const r = id && typeof id === "object" ? postRegBank(cid, id) : postRegOf(cid, id);
  if (!r || r.state === "in_tally" || (r.state === "refused" && postRegWait(r))) return "";   // (a wait: its grey line says it)
  const w = typeof postReasonText === "function" ? postReasonText(r.tally_words) : String(r.tally_words || "");
  return {queued: "Waiting to be sent to Tally", sent: "With the Tally computer now", needs_review: "Needs review: " + (w || "the outcome in Tally is not known") + " · settle it on Post to Tally",
    refused: "Refused by Tally: " + (w || "Tally did not take it"), released: "Not in Tally (released" + (w ? ": " + w : "") + ")"}[r.state] || "";
}
// (re-review, 16-Dec-2026) the register's needs_review of an entry Tally holds in its Import Exceptions: its words count
// exceptions or name a missing master or "Voucher No. is missing", or its bank line here is held (src/js/96 bankHeldIs)
const REG_HELD_SAY = "Tally is holding this entry in its Import Exceptions. Accept it there (create the missing ledger first if Tally asks). If you deleted it from Import Exceptions, press ‘Deleted in Tally – post again’.";
// (fourth review, 2/4) the Bank page's own rule (src/js/96 bankHeldIs / bankRegHeld), for a bank line only
function postRegExcHeld(r, e){
  if (!r || typeof bankHeldIs !== "function" || !(r.kind === "bank" || (e && !e.x && e.dec))) return false;
  // (next-auto-finish) the kind Tally made nothing of that goes again by itself is not held (src/js/96 bankParkedIs)
  if (typeof bankParkedIs === "function" && bankParkedIs(e && !e.x ? e : {state: "ready"}, {k: "review", reg: r})) return "";
  if (e && !e.x && e.postReview) return bankHeldIs(e);
  return bankRegHeld(typeof postReasonText === "function" ? postReasonText(r.tally_words) : String(r.tally_words || ""));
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
  // (fourth re-check) a record in a Tally company that is not this client's: said as that, with Post it here (never
  // "Tally refused it" or "No answer from Tally", which were not true of it)
  if (!postRegMine(job.client_id || S.coId, r)) return Object.assign(mk(6, (r.state === "in_tally" ? "In Tally in " : "Sent to Tally in ") + String(r.company).trim() + " by FinCom\u2019s posting record, not this client\u2019s Tally company. Post it here too only if it belongs in both.",
    {kind: "postHere", label: "Post it here"}, {id: {ids: []}, posted: at, reg: r, other: true}), {words: "In another Tally company"});
  switch (r.state){
    case "queued": return mk(4, "In the queue: waiting for the Tally computer to take it.", job.status === "waiting" && !job.stub ? {kind: "cancel", label: "Cancel"} : null, more);
    case "sent": return mk(5, "Tally is taking it now. Nothing to do.", null, more);
    case "in_tally":
      if (deleted) return mk(10, (idSay ? idSay + ". " : "") + (ctx.missing ? "The bill is no longer in FinCom, so there is nothing to restore. The entry stays in Tally." : "Restore the bill in FinCom to keep its record with the entry in Tally."), ctx.missing ? null : {kind: "restore", label: "Restore the bill"}, more);
      if (r.source === "owner") return Object.assign(mk(3, "Marked posted by " + (who(r.changed_by) || "a member") + (r.changed_at ? " on " + when(r.changed_at) : "") + (r.master_id ? "; Tally id " + r.master_id : "") + (words ? " (" + words + ")" : "") + ".", null, more), {words: "Posted, marked by " + (who(r.changed_by) || "a member")});
      if (r.source !== "reply") return mk(2, "Nothing to do. FinCom found it in Tally" + (r.master_id ? " (Tally id " + r.master_id + ")" : "") + " " + ({recorder: "from Tally's own line", daybook: "in the Day Book", bridge: "by the FinCom Bridge's check"}[r.source] || "") + " on " + when(r.changed_at) + ".", null, more);
      return mk(1, (idSay ? idSay + ". " : "") + "Nothing to do.", null, more);
    case "needs_review": {
      // (re-review, 16-Dec-2026) a bank line Tally holds in its Import Exceptions is never in the Day Book: no "Not in Tally –
      // post again" (it would be sent twice once the held copy is accepted); accept it there, or, deleted there, the one press
      let ns = ctx.check && ctx.check.state === "notseen" ? ctx.check : null, ck = ctx.check && ctx.check.state === "waiting" ? ctx.check : null;
      // (fourth review, 1) the press it leads to: the check it asked, then the bridge's "not there", then the confirm worded
      // for Import Exceptions (PostReg.confirmHeld): never a loop of checks
      const hk = bill ? "" : postRegExcHeld(r, e);
      if (hk){
        // (fifth review) only a check asked after the held reply counts (an earlier round's is not this one's)
        const hAt = Date.parse(String((e && e.postReview && e.postReview.at) || r.sent_at || r.changed_at || "")) || 0, after = c => (Date.parse(String((c && c.asked_at) || "")) || 0) > hAt;
        if (ns && !after(ns)) ns = null;
        if (ck && !after(ck)) ck = null;
        const hx = {reason: {id: "held", reason: "Held in Tally’s Import Exceptions", fix: ""}, accepted: true, held: true}, hs = {kind: "settle", label: "It is in Tally: mark posted (Tally id)"};
        if (ck) return mk(6, "Checking Tally before it is sent again: " + (postReasonText(ck.last_words) || "waiting for the FinCom Bridge to look in Tally") + ". Nothing is sent until the bridge finds it is not there.", hs, Object.assign(hx, {check: ck}, more));
        if (ns) return mk(6, "The FinCom Bridge did not find it in Tally" + (ns.checked_at ? " (" + when(ns.checked_at) + ")" : "") + ". If you deleted it from Tally’s Import Exceptions, press ‘I deleted it from Tally’s Import Exceptions and Tally does not have it – post again’; if it is still there, accept it in Tally instead.", hs, Object.assign(hx, {notSeen: ns}, more));
        return mk(6, hk === "part" ? "Tally made only some of the batch this entry was sent in and holds the rest in its Import Exceptions. If this entry is there, accept it in Tally (create the missing ledger first if Tally asks). If you deleted it from Import Exceptions, press ‘Deleted in Tally – post again’." : REG_HELD_SAY, hs, Object.assign(hx, more));
      }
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
function postRegBank(cid, r){ const s = r && postRegHere(cid); if (!s) return undefined; return postRegRow(cid, s, typeof B === "function" ? B() : null, r, true) || null; }
// (the review of 08-Dec-2026, L1) a record of another Tally company never speaks for this client's entry: the record's
// company is one the client posts to or is linked to (its Tally name, its posting company, the books linked to it); a
// record with no company, or a client with none known, as before
function postRegMine(cid, g){
  if (!g || !g.company) return !!g;
  const P = PostStep;
  if (!P.cos || P.cosFor !== cid){
    const co = S.companies[cid] || {}, lc = postRegCoKey, set = new Set([co.tallyName, co.postTo].map(lc).filter(Boolean));
    (((typeof TCloud === "object" && TCloud.st && TCloud.st[cid]) || {}).books || []).forEach(k => { if (k && k.company) set.add(lc(k.company)); });
    P.cos = set; P.cosFor = cid; P.cosOk = new Map(); Promise.resolve().then(() => { P.cos = null; });
  }
  // (N2: each company's answer once, not the name worked out again for every line)
  let v = P.cosOk.get(g.company);
  if (v === undefined) P.cosOk.set(g.company, v = !P.cos.size || P.cos.has(postRegCoKey(g.company)));
  return v;
}
// (re-check M-c) a Tally company's name as compared: lower case, every kind of space as one, no punctuation, and no
// financial year at its end ("... (2025-26)", "... 2025-26", "... 25-26", "... 2025")
function postRegCoKey(t){
  return String(t || "").toLowerCase().replace(/[\s\u00a0\u2000-\u200b\u202f\u3000]+/g, " ").replace(/[\s(\[-]*(?:fy\s*)?(?:19|20)?\d{2}\s*[-\u2013\/]\s*(?:(?:19|20)?\d{2})\s*[)\]]?\s*$/, "").replace(/[\s(\[-]*(?:19|20)\d{2}\s*[)\]]?\s*$/, "")
    .replace(/[^a-z0-9 ]+/g, "").replace(/ +/g, " ").trim();
}
// the entry an id names for this client: its bill, its open statement's line, its invoice (looked for only for a record of
// another Tally company, which is rare)
function postRegEntry(cid, id){
  const d = S.data[cid], e = d && d.entries && d.entries[id]; if (e) return e;
  const b = S.bank && S.bank.cid === cid ? S.bank : null, r = b && b.rows.find(q => String(q.id) === id); if (r) return r;
  const s = S.sales && S.sales.cid === cid ? S.sales : null; return (s && s.list && s.list.find(v => String(v.id) === id)) || null;
}
// (a record of another company is still returned: it is never marked from, and the line is held with its words: postRegShown)
function postRegGet(cid, s, id){ return s.m.get(String(id)); }
// a bank line's record in a read s: its own (by id), else (tag) the one its fingerprint's tag names, unless FinCom knew the
// voucher deleted in Tally when the line's first statement was deleted (M3: hist.notIn, src/js/23 deleteStatement) and
// the record has not changed since
function postRegRow(cid, s, b, r, tag){
  const own = postRegGet(cid, s, r.id); if (own || !tag) return own;
  const g = postRegGet(cid, s, postRegTag(r)); if (!g) return undefined;
  // (next-problem-tabs) a record DELETED from FinCom's list (postRegAfresh) never speaks for ANOTHER line of the same
  // fingerprint: the statement uploaded again after the delete is posted afresh. One closed as a duplicate still holds it
  // ONE line only: the one that claimed it (migration 244's claimed_by, else the account's fingerprint index b.keys: the
  // statement it names); any other copy is held with the record (closed)
  if (String(g.entry_id || "") !== String(r.id) && postRegAfresh(g) && postRegClaims(g, r, b)) return undefined;
  const ni = b && b.hist && b.hist.notIn && r.fp ? b.hist.notIn[r.fp] : "";
  return ni && !(String(g.changed_at || "") > String(ni)) ? undefined : g;
}
// (next-problem-tabs) a record a person deleted from FinCom's list (Didn't go through › Delete: closed as superseded, its
// note "Deleted from FinCom…"), by the record alone (its line may be in a statement not open): the same line uploaded
// again, in any statement, is posted afresh; never a record closed as a duplicate (Tally has it) or a payroll copy closed
function postRegAfresh(g){ return !!(g && g.closed_at && g.closed_as === "superseded" && /^Deleted from FinCom/.test(String(g.closed_note || ""))); }
// a bank line whose fingerprint's record was deleted from the list (the statement upload's checks: not "already here")
// the statement a line id names ("<statement id>-<n>")
function postRegSidOf(b, id){ const st = b && (b.stmts || []).find(x => String(id || "").startsWith(x.id + "-")); return st ? st.id : ""; }
// the line r may post the deleted entry g afresh: g claimed by r (cloud), or not claimed and the account's fingerprint
// index names r's own statement (the first upload again took it; a later upload finds that copy "already here")
// the line that claimed a record is gone, as the account's index shows it: its statement is not among the account's, or
// the line here is deleted from the list (the cloud checks it again: migration 244's p_force_if_gone)
function postRegHolderGone(b, id){ if (!b || !id) return false; if (!postRegSidOf(b, id)) return true; const h = (b.rows || []).find(x => String(x.id) === String(id)); return !!(h && h.ntDel); }
function postRegClaims(g, r, b){
  if (g.claimed_by && String(g.claimed_by) !== String(r.id) && !postRegHolderGone(b, g.claimed_by)) return false;
  if (g.claimed_by && String(g.claimed_by) === String(r.id)) return true;
  const k = b && b.keys && r.fp ? b.keys[r.fp] : "";
  return !k || k === postRegSidOf(b, r.id);
}
// the line deleted from the list itself (its record's line, or marked ntDel), while no copy uploaded again holds its
// fingerprint: an upload's checks do not count it as "already here" (src/js/96-bank-overlap.js)
function postRegDelTag(r){
  const b = S.bank, s = b && PostReg.by[b.cid]; if (!s || !r || !(r.fp || r.id)) return false;
  const g = s.m.get(String(postRegTag(r))); if (!g || !postRegAfresh(g) || !(r.ntDel || String(g.entry_id || "") === String(r.id))) return false;
  if (g.claimed_by && String(g.claimed_by) !== String(r.id)) return false;
  const k = b.keys && r.fp ? b.keys[r.fp] : "";
  return !k || k === postRegSidOf(b, r.id) || !(b.stmts || []).some(x => x.id === k);
}
// a line that posts a deleted entry afresh: the record, or null (lib/notThrough.js: its bridge release, its claim)
function postRegAfreshFor(r){
  const b = S.bank, s = b && b.cid && PostReg.by[b.cid]; if (!s || !r || !r.fp) return null;
  const g = s.m.get(String(postRegTag(r)));
  return g && String(g.entry_id || "") !== String(r.id) && postRegAfresh(g) && postRegClaims(g, r, b) ? g : null;
}
// made ready again on purpose: the register's "in Tally" is not laid on it
function postRegKept(r){ return !!(r.goneFromTally || r.copyGone || r.release || r.notTally || (r.goneSent && r.goneSent.ok)); }
const REG_SHOW = {
  queued: ["sending", ["ok", "Sending · in the queue"], ["nl-ready", "Sending · in the queue"]],
  sent: ["sending", ["ok", "Sending · with the Tally computer now"], ["nl-ready", "Sending · with the Tally computer now"]],
  in_tally: ["posted", ["ok", "In Tally"], ["ok", "Done · in Tally"]],
  needs_review: ["review", ["warn", "Needs review"], ["warn", "To review · Tally’s reply needs a look"]],
  refused: ["refused", ["bad", "Refused by Tally"], ["bad", "Problem · refused by Tally"]]
};
function postRegWords(r){
  const w = typeof postReasonText === "function" ? postReasonText(r.tally_words) : String(r.tally_words || "");
  return {queued: "Waiting to be sent to Tally", sent: "With the Tally computer now", in_tally: "In Tally by FinCom’s posting record",
    needs_review: "Needs review: " + (w || "the outcome in Tally is not known") + " · settle it on Post to Tally", refused: "Refused by Tally: " + (w || "Tally did not take it")}[r.state] || "";
}
const REG_WORDS = new WeakMap(), REG_JOB = new WeakMap();
// the posting a record names, looked for once a record and a list of postings (postRegJob looks through the list)
function postRegJobOnce(cid, g){
  const l = (typeof CloudJobs === "object" && CloudJobs.list) || null, c = REG_JOB.get(g);
  if (c && c.l === l) return c.j;
  const j = postRegJob(cid, g); REG_JOB.set(g, {l, j}); return j;
}
function postRegShown(cid, x, g){
  const d = g && REG_SHOW[g.state]; if (!d) return null;
  // (re-check M-c) in Tally, or on its way, in a Tally company that is not this client's: never marked, never plain Ready:
  // held with its words until a person lets it go here (postRegOtherOk)
  if (!postRegMine(cid, g)){
    if (g.state === "refused" || x.regOther === g.fincom_id || postRegKept(x)) return null;
    const w = (g.state === "in_tally" ? "In Tally in " : g.state === "needs_review" ? "Sent to Tally in " : "On its way to Tally in ") + String(g.company).trim() + " by FinCom’s posting record, not this client’s Tally company. Post it here too only if it belongs in both";
    return {k: "other", old: ["warn", "In another Tally company"], nl: ["warn", "To review · in another Tally company"], line: w, bad: true, reg: g, other: true};
  }
  // (re-check H-d) a mark taken back since (the register said released): only a record changed after that speaks again
  if (g.state === "in_tally" && x.regBack && !(String(g.changed_at || "") > String(x.regBack))) return null;
  if ((g.state === "in_tally" || g.state === "needs_review") && (postRegKept(x) || postOld(x, postRegJobOnce(cid, g)))) return null;
  // (N2: a record's words and its status once a record, shared by every drawing while the read stands)
  let w = REG_WORDS.get(g);
  if (!w){
    w = {k: d[0], old: d[1], nl: d[2], line: postRegWords(g), bad: g.state === "refused" || g.state === "needs_review", reg: g};
    // (next-problem-tabs) Tally was not reached (the bridge off, Tally or the company not open): a wait, not a refusal
    if (g.state === "refused" && postRegWait(g)) Object.assign(w, {old: ["warn", "Waiting for Tally"], nl: ["nl-ready", "Ready · waiting for Tally"], bad: false, wait: true});
    REG_WORDS.set(g, w);
  }
  return w;
}
// what the register says of a bank line still open here (no ledger, suggested, ready): null when it says nothing, else
// {k: sending | posted | review | refused, old / nl: the status [class, words] of each look, line: its words, bad, reg}
// (re-check 3, N2: asked of each line several times in a drawing, by its status, its tab, the tabs' counts and the Post
// button: worked out once a line while one drawing or one run of code lasts, postRegMemo)
// (fourth re-check: kept from one drawing to the next, not for one run of code only: while the register's read, the saves
// of the bank lines, invoices and bills (BANK_REV, SALES_REV, ENTRY_REV: every setter of a line's marks saves) and the
// list of postings are the same; and each line's answer only while its own state and marks are as they were, so a
// mark set and drawn before any save is never answered from before)
function postRegMemo(cid){
  const P = PostStep, s = PostReg.by[cid] || null, br = typeof BANK_REV === "number" ? BANK_REV : 0, sr = typeof SALES_REV === "number" ? SALES_REV : 0, er = typeof ENTRY_REV === "number" ? ENTRY_REV : 0, jl = (typeof CloudJobs === "object" && CloudJobs.list) || null, k = P.mk;
  if (!P.memo || !k || k.s !== s || k.br !== br || k.sr !== sr || k.er !== er || k.jl !== jl || k.cid !== cid || k.rd !== PostReg.readable){ P.memo = new WeakMap(); P.mk = {s, br, sr, er, jl, cid, rd: PostReg.readable}; }
  return P.memo;
}
function postRegSame(c, x){ return c.st === (x.state || x.status) && c.a === x.release && c.b === x.copyGone && c.c === x.notTally && c.d === x.goneSent && c.e === x.goneFromTally && c.f === x.regOther && c.g === x.regBack && c.h === x.postClearedMark && c.i === x.postedVia && c.j === x.postJob && c.k === x.exportedAt; }
function postRegKeep(M, x, v){ M.set(x, {v, st: x.state || x.status, a: x.release, b: x.copyGone, c: x.notTally, d: x.goneSent, e: x.goneFromTally, f: x.regOther, g: x.regBack, h: x.postClearedMark, i: x.postedVia, j: x.postJob, k: x.exportedAt}); return v; }
function postRegShow(cid, r){
  if (!r || !REG_OPEN[r.state]) return null;
  postRegHere(cid);
  const M = postRegMemo(cid), c = M.get(r); if (c && postRegSame(c, r)) return c.v;
  return postRegKeep(M, r, postRegShown(cid, r, postRegBank(cid, r)));
}
// the same for a sales invoice to review or ready (its own record only)
function postRegSales(cid, v){
  if (!v || (v.status !== "ready" && v.status !== "review") || (v.refused && v.status === "review")) return null;
  const s = postRegHere(cid);
  if (!s) return null;
  const M = postRegMemo(cid), c = M.get(v); if (c && postRegSame(c, v)) return c.v;
  return postRegKeep(M, v, postRegSalesNow(cid, s, v));
}
function postRegSalesNow(cid, s, v){
  const own = postRegGet(cid, s, v.id), tw = own ? null : postRegSalesTwins(cid), a = tw && tw.amb && tw.amb.get(String(v.id));
  // (re-check M-a) two or more invoices here fit ONE record: none is marked, all are held until a person says which is not it
  if (a){ const g = a.g, at = g.sent_at || g.settled_at || g.changed_at || "", inT = g.state === "in_tally";
    return {k: "review", old: ["warn", "Needs you"], nl: ["warn", "To review · one of these is in Tally"], bad: true, reg: g, amb: true,
      line: "One of these " + a.n + " invoices is already " + (inT ? "in Tally" : "on its way to Tally") + " (" + [g.vch_type, g.vch_no].filter(Boolean).join(" ") + (inT && at ? ", posted by FinCom on " + fmtDate(String(at).slice(0, 10)) : "") + "): press Not this Tally entry on the other"}; }
  return postRegShown(cid, v, own || tw.get(String(v.id)));
}
// "Not this Tally entry" on an invoice held that way: kept on it (salesNotOf), so the record speaks for the other
async function postRegNotThis(id){
  const s = typeof SL === "function" ? SL() : null, v = s && s.list.find(x => String(x.id) === String(id)), g = v && postRegSales(s.cid, v);
  if (!g || !g.amb) return;
  const a = await askConfirm({title: "Not this Tally entry?", ok: "Not that entry", body: '<p class="note">' + esc("Invoice " + (v.x.number || "") + " of " + (v.x.customerName || v.customerLedger || "this customer") + " is NOT the " + [g.reg.vch_type, g.reg.vch_no].filter(Boolean).join(" ") + " FinCom already posted? If it really is that entry, posting it puts it in Tally twice.") + "</p>"});
  if (!a || a.ok === false) return;
  v.notTally = (v.notTally || []).concat("reg:" + g.reg.fincom_id); PostStep.memo = null; saveSales(); render();
}
// a line or invoice held because its record is in another Tally company: a person lets it go in this client's company
async function postRegOtherOk(kind, id){
  const b = typeof B === "function" ? B() : null, s = typeof SL === "function" ? SL() : null;
  const d = S.data[S.coId], bill = kind === "bill" && d && d.entries ? d.entries[id] : null;
  const x = bill || (kind === "bank" ? b && b.rows.find(r => String(r.id) === String(id)) : kind === "sales" ? s && s.list.find(v => String(v.id) === String(id)) : null);
  const g = x && (bill ? postRegBill(S.coId, x) : kind === "bank" ? postRegShow(b.cid, x) : postRegSales(s.cid, x));
  if (!g || !g.other) return;
  const a = await askConfirm({title: "Post it in this company too?", ok: "Post it here", body: '<p class="note">' + esc("FinCom’s posting record has this entry in " + String(g.reg.company).trim() + ", which is not this client’s Tally company. If that is the same books under another name, posting it here puts it in Tally twice.") + "</p>"});
  if (!a || a.ok === false) return;
  x.regOther = g.reg.fincom_id; PostStep.memo = null;
  if (bill){ Store.saveEntry(S.coId, x); refreshStats(S.coId); } else if (kind === "bank") saveBank({rows: true}, b); else saveSales();
  render();
}
// (review H1, M1) invoices uploaded again: an invoice to review or ready with no record of its own, the same number,
// financial year, voucher type and amount (within 1) as a record in Tally, waiting or with the Tally computer whose own
// invoice is no longer here: id -> that record. A record speaks for ONE invoice: when two or more invoices here fit it
// (the same number to two customers), it speaks for none, and they stay as they are. Once a read and a save of the invoices
function postRegSalesTwins(cid){
  const s = PostReg.readable === true && PostReg.by[cid], sl = S.sales && S.sales.cid === cid && !S.sales.loading ? S.sales : null, P = PostStep;
  if (!s || !sl || !sl.list) return P.none;
  const key = revOf(sl.list) + ":" + sl.list.length + ":" + (typeof SALES_REV === "number" ? SALES_REV : 0);
  if (s.st && s.stKey === key) return s.st;
  const out = new Map(), here = new Set(sl.list.map(v => String(v.id))), byNo = new Map(), fits = new Map(), lc = t => String(t || "").trim().toLowerCase();
  s.rows.forEach(g => { if ((g.state !== "in_tally" && g.state !== "queued" && g.state !== "sent") || !g.vch_no || !g.vch_date || here.has(String(g.entry_id || g.fincom_id)) || !postRegMine(cid, g)) return;
    const k = normInvNo(g.vch_no); if (!k) return; const a = byNo.get(k); if (a) a.push(g); else byNo.set(k, [g]); });
  if (byNo.size) sl.list.forEach(v => {
    if ((v.status !== "ready" && v.status !== "review") || v.postJob || !v.x || !v.x.number || !v.x.date || s.m.has(String(v.id))) return;
    const c = byNo.get(normInvNo(v.x.number)); if (!c) return;
    const not = typeof salesNotOf === "function" ? salesNotOf(v) : [], vt = lc(salesVt(v.x)), fy = fyLabel(v.x.date), tot = Math.abs(num(v.x.total));
    const g = c.find(q => fyLabel(String(q.vch_date).slice(0, 10)) === fy && lc(q.vch_type) === vt && Math.abs(Math.abs(num(q.amount)) - tot) <= 1 && !not.includes("reg:" + q.fincom_id));
    if (g){ const a = fits.get(g); if (a) a.push(v); else fits.set(g, [v]); }
  });
  out.amb = new Map();
  fits.forEach((vs, g) => { if (vs.length === 1) out.set(String(vs[0].id), g); else vs.forEach(v => out.amb.set(String(v.id), {g, n: vs.length})); });
  s.st = out; s.stKey = key;
  return out;
}
// (review M4) the tab a line held by the register is listed and counted under, so the Ready tab and the Post button
// agree: in review -> To review; waiting, with the Tally computer or in Tally -> Done; else "" (its own state's tab)
// (re-check M-b) one waiting or with the Tally computer stays under Ready (never counted as posted), labelled Sending, and
// the Ready tab says how many are sending (postRegSending, parts/StateBar.jsx), so the tab and the button agree in words
// (next-problem-tabs) a line or invoice whose record did not go through is under Didn't go through ("gone"), one closed by an
// owner under none ("closed"); a record of another Tally company stays where it was
function postRegTab(r){ if (r.ntDel && r.state !== "sent" && r.state !== "intally") return "closed"; const b = typeof B === "function" ? B() : null, g = b && r.state === "ready" ? postRegShow(b.cid, r) : null; if (g && !g.other){ const t = postRegGone(g.reg, b.cid); if (t) return t; } return g && (g.k === "review" || g.k === "other") ? "review" : ""; }
function postRegSt(v){
  if (v.ntDel && (v.status === "ready" || v.status === "review")) return "closed";   // (deleted from FinCom's list: Closed)
  const s = typeof SL === "function" ? SL() : null;
  if (s && v.status === "review" && v.refused && typeof FCGone === "object"){ const h = postRegHere(s.cid), own = h && postRegGet(s.cid, h, v.id); if (own && postRegMine(s.cid, own)){ const t = postRegGone(own, s.cid); if (t) return t; } return ""; }
  const g = s && v.status === "ready" ? postRegSales(s.cid, v) : null;
  if (g && !g.other){ const t = postRegGone(g.reg, s.cid); if (t) return t; }
  return g && (g.k === "review" || g.k === "other") ? "review" : "";
}
// the Ready lines of the page (bank | sales) that are on their way to Tally (waiting, with the Tally computer, or in
// Tally and about to be marked): listed under Ready, not sent by Post
function postRegSending(page){ return typeof perRender === "function" ? perRender(postRegSending, page + "|" + (typeof BANK_REV === "number" ? BANK_REV : 0) + "|" + (typeof SALES_REV === "number" ? SALES_REV : 0), () => postRegSendingNow(page)) : postRegSendingNow(page); }
function postRegSendingNow(page){
  const held = g => !!g && (g.k === "sending" || g.k === "posted");
  if (page === "bank"){ const b = typeof B === "function" ? B() : null; return b && !b.loading ? bankRangeRows().filter(r => r.state === "ready" && !bankAside(r) && held(postRegShow(b.cid, r)) && !postRegTab(r)).length : 0; }
  if (page === "sales"){ const s = typeof SL === "function" ? SL() : null; return s && !s.loading ? s.list.filter(v => v.status === "ready" && held(postRegSales(s.cid, v)) && !postRegSt(v)).length : 0; }
  return 0;
}
// (review M2) asked by a Post press before it chooses what to send: the lines brought in step with the register. Only
// when FinCom's cloud is on and the register has never been read for this client (the first moments after a page is
// opened) it waits for that read; read already, nothing is waited for. Bills and sales: 2 seconds at most, then the press
// goes on as before. (bank audit BANK-02) the Bank page's Post and Tally file pass hold: they wait up to PostReg.WAIT_MS
// and get false when the register could not be read, so nothing is sent unread (a phone, or another computer, has no
// record of its own of the lines posted: the register is the only one). A cloud without the register: true, as before
async function postRegReady(cid, b, hold){
  if (!cid || typeof TCloud !== "object" || !TCloud.on()) return true;
  const W = PostStep.waited = PostStep.waited || {}, ms = hold ? PostReg.WAIT_MS : 2000;
  // (re-check, low) a read that did not come in time is not waited for again in this page: later presses go at once
  // (a held press always asks again: it never goes on unread)
  if (!PostReg.by[cid] && PostReg.readable !== false && (hold || !W[cid])){
    PostReg.load(cid, !!hold);
    for (const t0 = Date.now(); !PostReg.by[cid] && PostReg.busy[cid];){ if (Date.now() - t0 >= ms){ W[cid] = 1; break; } await new Promise(r => setTimeout(r, 40)); }
  }
  if (PostReg.readable === true && PostReg.by[cid]){ await postRegStep(cid, {quiet: true, run: true, b: b || (typeof B === "function" ? B() : null)}); return true; }
  return PostReg.readable === false || !hold;
}
const POST_REG_UNREAD = "FinCom could not read its record of what is already in Tally (the posting register), so to be sure nothing goes to Tally twice";
// an invoice the Post press leaves out: the register has it waiting, with the Tally computer, in Tally or in review
// (next-problem-tabs) nor one under Didn't go through (sent only by its own Send again) or closed by an owner
// (next-problem-tabs) nor one deleted from the list (ntDel: also when the register is not read), closed, or under Didn't go
// through (sent only by its own Send again)
function postRegHeld(cid, v){
  if (v.ntDel) return true;
  const t = v.status === "ready" || (v.status === "review" && v.refused) ? postRegSt(v) : "";
  if (t === "closed" || (t === "gone" && !FCGone.sendingNow(v.id))) return true;
  // (re-review) an invoice not confirmed (needsCheck): its Try again looks in Tally first, never held by a record in review
  if (v.status === "review" && v.needsCheck && !v.refused){ const own = postRegOf(cid, v.id); return !!(own && own.closed_at); }
  const g = postRegSales(cid, v); return !!g && g.k !== "refused";
}
// the same for an approved bill not yet marked posted (its own record, or the deleted bill's it was uploaded again from)
function postRegBill(cid, e){
  if (!e || e.status !== "approved" || e.exportedAt) return null;
  const s = postRegHere(cid);
  return s ? postRegShown(cid, e, postRegGet(cid, s, e.id) || postRegTwins(cid).get(String(e.id))) : null;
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
  s.rows.forEach(g => { if (g.state !== "in_tally" && g.state !== "sent" && g.state !== "queued") return; const e = d.entries[String(g.entry_id || g.fincom_id)]; if (e && e.status === "deleted" && e.x && s.m.get(String(e.id)) === g && postRegMine(cid, g) &&
      // (review H2) never a copy FinCom knew gone from Tally, or released: its record says nothing of the bill uploaded since
      !(e.goneFromTally || e.copyGone || e.release || e.ownerRelease || e.notTally || e.deletedInTally || e.postUndo)) gone.push([e, g]); });
  if (gone.length){
    const by = new Map();
    Object.values(d.entries).forEach(o => { if (!o || !o.x || o.status === "deleted" || o.status === "duplicate") return; const k = invKey(o.x); if (!k || s.m.has(String(o.id))) return; const a = by.get(k); if (a) a.push(o); else by.set(k, [o]); });
    // (review H2) the same bill AND the same total (within 1: a corrected bill is a new entry); a record speaks for one
    // bill: two or more bills here fitting it, it speaks for none
    gone.forEach(([e, g]) => { const f = (by.get(invKey(e.x)) || []).filter(o => !out.has(String(o.id)) && sameBill(e.x, o.x) && Math.abs(num(o.x.total) - num(e.x.total)) <= 1); if (f.length === 1) out.set(String(f[0].id), g); });
  }
  s.tw = out; s.twKey = key;
  return out;
}
const PostStep = {sig: {}, busy: false, t: 0, asked: "", none: new Map(), fresh: {}, last: null, cos: null, cosFor: ""};
function postRegSig(cid){
  const s = PostReg.readable === true && PostReg.by[cid]; if (!s) return "";
  const b = S.bank && S.bank.cid === cid && !S.bank.loading && !S.bank.busy ? S.bank : null, sl = S.sales && S.sales.cid === cid && !S.sales.loading ? S.sales : null, d = S.data[cid];
  return [revOf(s), b ? b.cur + ":" + revOf(b.rows) + ":" + b.rows.length : "-", sl ? revOf(sl.list) + ":" + sl.list.length + ":" + postRegSalesTwins(cid).size + ":" + ((postRegSalesTwins(cid).amb || PostStep.none).size) : "-", d && d.loaded ? "e" + postRegTwins(cid).size : "-"].join("|");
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
  const P = PostStep, n = {bank: 0, again: 0, bills: 0, sales: 0, back: 0}, s = PostReg.readable === true && PostReg.by[cid];
  if (!cid || !s || P.busy) return n;
  // a posting running on this page marks its own lines: looked at again when it ends (the drawing after it)
  // (o.run: asked by that posting itself, before it sends: src/js/96 bankSentHealRun, with its own bank data o.b)
  if (!(o && o.run) && ((S.billPost && S.billPost.busy) || (typeof PostRun === "object" && PostRun.cur))) return n;
  const sig = postRegSig(cid);
  P.busy = true; P.memo = null;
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
      // (fourth review, 1) a held line the posting record says released since it was held (only the deliberate confirm on
      // Post to Tally releases a held line): no longer held, released for the bridge, goes again once
      // (fifth review) any held line (bankHeldIs: an old one with no mark too), only by a check asked and confirmed after the
      // held reply (bankHeldFreeOk, times as times)
      if (r.state === "ready" && r.postReview && typeof bankHeldFree === "function" && bankHeldIs(r)){
        const q = postRegRow(cid, s, b, r, true), ck = q && typeof PostChecks === "object" ? PostChecks.of(cid, q.job_id, String(r.id)) || PostChecks.of(cid, q.job_id, String(q.entry_id || "")) : null;
        if (q && postRegMine(cid, q) && bankHeldFree(r, q, ck)){ n.again++; continue; }
      }
      // (review E) a line this marking put in Tally that the register no longer has there (released by a person in
      // another browser, sent again): its mark is taken back, and the line says where it stands; never kept over that
      if (r.byReg && !open){
        const q = postRegRow(cid, s, b, r, true);
        if (q && q.state !== "in_tally" && String(q.changed_at || "") > String(r.byReg)){
          const tg = postRegTag(r); if (b.postedTags) delete b.postedTags[tg]; bankUntag(b, r);
          Object.assign(r, {state: REG_OPEN[r.prevState] === 1 && r.state === "intally" ? r.prevState : r.ledger ? "ready" : "attention", sentAt: "", matchedAt: "", postVerified: false, postByReply: false, tally: null, tallyRef: "", tallyHow: "", checking: false, postedOptional: false});
          // (re-check H-d) every posting mark off it, postedVia too (postOld, src/js/59, would call each later posting old and
          // leave the line plain Ready): the register's next word, in Tally again or waiting under any posting, is laid on it
          delete r.sentOptional; delete r.byReg; delete r.postedVia; delete r.postClearedJobs; delete r.postClearedMark; delete r.postJobNew; r.regBack = String(q.changed_at || ""); n.back++; continue;
        }
      }
      if (!open && !(r.state === "sent" && !r.checking && r.postVerified !== true && r.postByReply !== true)) continue;
      const own = postRegGet(cid, s, r.id), g = own || (open ? postRegRow(cid, s, b, r, true) : null);
      if (!g || g.state !== "in_tally" || postRegKept(r) || !postRegMine(cid, g)) continue;
      if (r.regBack && !(String(g.changed_at || "") > String(r.regBack))) continue;   // (a read made before the release)
      if ((open && postOld(r, jobOf(g))) || released(String(r.id)) || released(String(g.fincom_id))) continue;
      const x = postRegResult(g), at = x.sentAt || now, by = who(g);
      if (own && r.state !== "attention" && r.state !== "suggested"){
        bankPosted(cid, r, Object.assign(x, {id: String(r.id), jobId: g.job_id || ""}), g.company || "", at, {by, quiet: true, queuedAt: g.queued_at || "", b});
        if (!by && r.tally) r.tally.by = "";
        r.byReg = String(g.changed_at || ""); delete r.regBack; n.bank++;
      } else {
        // its first posting is under another line's id (the statement uploaded again), or the line was taken back to
        // review after it was posted: Already in Tally, as FinCom's own record of lines posted marks one (postedTags)
        const tag = postRegTag(r), tags = b.postedTags = b.postedTags || {};
        r.prevState = r.state; r.state = "intally"; r.matchedAt = now; r.postError = ""; delete r.postJob;
        r.tallyHow = "posted by FinCom on " + fmtDate(String(at).slice(0, 10)); r.tallyRef = [g.vch_type, g.vch_no].filter(Boolean).join(" · ");
        if (!tags[tag] || /^(tally|optional|unconfirmed):/.test(String(tags[tag]))) tags[tag] = at;
        r.byReg = String(g.changed_at || ""); delete r.regBack; n.again++;
      }
    }
    if ((n.bank || n.again || n.back) && b.rows === rows) saveBank({rows: true, posted: true}, b);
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
        if (g.state === "in_tally" && postRegMine(cid, g)) mark(d.entries[id], g, false);
      }
      if (same()) postRegTwins(cid).forEach((g, id) => { if (g.state === "in_tally") mark(d.entries[id], g, true); });
      if (n.bills || n.again > again0) refreshStats(cid);
    }
    // ---- the sales invoices: its own record in Tally; and an invoice uploaded again (the same number, financial year,
    // voucher type and amount as a record in Tally whose invoice is no longer here): Already in Tally
    const sl = S.sales && S.sales.cid === cid && !S.sales.loading ? S.sales : null, list = sl ? sl.list : [];
    if (same() && sl && list.length){
      const co = S.companies[cid], twins = postRegSalesTwins(cid), stale = Date.now() - (s.got || 0) > 15000;
      let wait = 0, sv = 0;
      for (let i = 0; i < list.length; i++){
        if (due(i)){ await turn(); if (!(same() && S.sales === sl && sl.list === list)) break; }
        const v = list[i];
        if (v.status !== "ready" && v.status !== "review") continue;
        const own = postRegGet(cid, s, v.id);
        if (own){
          if (own.state !== "in_tally" || v.status !== "ready" || !postRegMine(cid, own)) continue;
          // sent again on purpose a moment ago (Not in Tally? Post again): only a read of the register made since says so
          if (v.postJob && stale){ wait++; continue; }
          v.status = "posted"; v.postedAt = own.sent_at || own.settled_at || own.changed_at || now; v.postError = ""; v.postNote = ""; delete v.postWhy; delete v.postJob;
          v.postedInto = own.company || ""; v.postedOptional = !!(co && co.createOptional); v.sentOptional = typeof salesSentOptional === "function" ? salesSentOptional(co, own.queued_at || v.postedAt) : false;
          if (typeof learnCustomer === "function") learnCustomer(v);
          n.sales++; sv++; continue;
        }
        // (uploaded again: postRegSalesTwins; one waiting or with the Tally computer is only shown and held, never marked)
        const g = twins.get(String(v.id));
        if (!g || g.state !== "in_tally") continue;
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
  P.memo = null;
  P.last = {cid, n, longest: Math.round(longest * 10) / 10, tasks, at: Date.now()};
  if (n.bank || n.again || n.bills || n.sales || n.back){
    if (!(o && o.quiet)){
      const c = (k, one, many) => k ? k + " " + (k === 1 ? one : many) : "";
      const bits = [c(n.bank, "bank line", "bank lines"), c(n.bills, "bill", "bills"), c(n.sales, "invoice", "invoices")].filter(Boolean).join(", ");
      const alr = c(n.again, "entry", "entries");
      toast([bits ? bits + " marked as in Tally from FinCom\u2019s posting record" : "", alr ? alr + " uploaded again " + (n.again === 1 ? "is" : "are") + " already in Tally: not sent again" : "",
        n.back ? c(n.back, "bank line is", "bank lines are") + " no longer in Tally by FinCom\u2019s posting record: " + (n.back === 1 ? "it says" : "each says") + " where it stands" : ""].filter(Boolean).join("; ") +
        (cid !== S.coId && S.companies[cid] ? " (" + S.companies[cid].name + ")" : "") + ".");
    }
    // (noDraw: the caller draws the page itself, right after; a marking that took several tasks draws when it ends)
    // (N2: a marking of thousands of lines and the drawing after it are never one long task)
    if (typeof render === "function" && !(o && o.noDraw && tasks === 1)){ if (performance.now() - t0 > 6) await new Promise(r => setTimeout(r, 0)); render(); }
  }
  return n;
}
if (typeof globalThis === "object") Object.assign(globalThis, {PostReg, postRegOn, postRegOf, postRegJob, postRegStates, postRegBucket, postRegResult, postRegMark, postRegLine, postRegStatus, postRegBank, postRegShow, postRegSales, postRegHeld, postRegExcHeld, postRegBill, postRegStep, postRegStepSoon, postRegTwins, postRegSalesTwins, postRegTab, postRegSt, postRegReady, POST_REG_UNREAD, postRegMine, postRegSending, postRegMemo, postRegNotThis, postRegOtherOk, PostStep, postRegGone, postRegWait, postRegTag, postRegAfresh, postRegDelTag, postRegAfreshFor, postRegClaims, postRegSidOf, postRegHolderGone});
/* @react-lazy: end */
