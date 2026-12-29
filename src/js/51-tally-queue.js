/* ================================================================== */
/* Posting from any computer: the queue in FinCom's cloud (build 199)  */
/* ================================================================== */
// On the computer with Tally, FinCom posts through the bridge there, as before. On any other computer, when the client's
// books are in the cloud, the entries are queued in the cloud (tally_post_jobs); the bridge on the Tally computer takes
// them with its heartbeat (within a minute), posts them with its usual job (FinCom's ID stamped in each entry, and Tally
// checked for those IDs first, so nothing is posted twice), and writes each entry's result back, with Tally's own words
// when it refused one. The checks before posting (the ledgers, entries already in Tally) read the cloud copy instead.

// how this computer reaches the client's Tally: "bridge" (here), "cloud" (the queue), or null
function tallyVia(co){
  if (!co) return null;
  if (bridgeLive(co)) return "bridge";
  return typeof TCloud === "object" && TCloud.on() && TCloud.has(co.id) ? "cloud" : null;
}
function tallyCoName(co){
  const o = typeof Bridge === "object" && Bridge.up() ? Bridge.openFor(co) : null;
  return o ? o.name : ((typeof TCloud === "object" && TCloud.book(co.id) || {}).company || co.tallyName || co.name);
}
// a read the bridge answers (/ledgers, /ledgerlines, /vouchers), from the bridge here or from the cloud copy
function tallyCall(co, url, body, timeout){
  return tallyVia(co) === "cloud" ? CloudTally.call(co, url) : Bridge.call(url, body, timeout);
}
const CloudTally = {
  async call(co, url){
    const q = new URLSearchParams(url.split("?")[1] || ""), path = url.split("?")[0];
    if (path === "/ledgers"){
      const bk = TCloud.book(co.id);
      // the client's ledgers as the cloud copy holds them: twins kept from a trial balance file are not ledgers of their
      // own, and a name with line breaks is the name its entries use (one count everywhere: review of 02-Oct-2026)
      const rows = bk ? await TCloud.restAll("tally_ledgers?select=name,parent&merged_into=is.null&book_id=eq." + encodeURIComponent(bk.book) + "&order=name.asc") : [];
      const by = new Map(); rows.forEach(r => { const n = ledNm(r.name); if (n && !by.has(n)) by.set(n, {name: n, group: r.parent || ""}); });
      return {ok: true, via: "cloud", ledgers: Array.from(by.values()), groups: []};
    }
    if (path === "/ledgerlines" || path === "/vouchers"){
      const types = (q.get("types") || "").split(",").map(s => s.trim()).filter(Boolean);
      const vs = await TCloud.rpc("tally_vouchers_in", {p_client: co.id, p_from: TCloud.iso(q.get("from")), p_to: TCloud.iso(q.get("to")),
        p_ledger: q.get("ledger") || null, p_types: types.length ? types : null});
      return {ok: true, via: "cloud", vouchers: [].concat(vs || [])};
    }
    throw {code: "cloud", message: "This needs the Tally computer (" + path + ")."};
  }
};
// next-dup-cloud-only (the owner, 23-Nov-2026): FinCom never reads Tally before posting. The duplicate check of sales,
// bank lines and bills reads FinCom's cloud copy only (CloudTally: tally_vouchers_in, the read of any other computer).
// "It should flow" (20:25 IST): the same entry found there is marked In Tally quietly, with Tally's number, not posted;
// everything else posts; no data for the day, or the copy not there or not answering: posted, no note, no warning (at
// most DUP_NOT_CHECKED on a sales invoice's own panel). Nothing stops or holds a batch
const DUP_NOT_CHECKED = "Not checked for duplicates: FinCom's copy of Tally did not answer.";
function dupCopy(co, url){ return typeof TCloud === "object" && TCloud.on() && TCloud.has(co.id) ? CloudTally.call(co, url) : Promise.reject({code: "cloud", message: DUP_NOT_CHECKED}); }
const CloudPost = {
  uuid(){
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20);
  },
  async row(id){ const r = await Cloud.api("tally_post_jobs?select=id,status,done,n,message,results,checking,company&id=eq." + id); return (r || [])[0] || null; },
  // the same answer as Bridge.postChecked: {ok, company, results: [{id, ok, message, ...}], checking, job}
  async run(cid, payload, onProgress, onChecked, opt){
    // (review 8, L3) a posting run's own only when called from its step (now, or through Bridge.post: opt.inRun), never
    // payroll's or another posting for the same client made while a run waits
    const fromRun = !!(opt && opt.inRun) || (typeof PostRun === "object" && !!PostRun.cur);
    let id = this.uuid(); const sleep = ms => new Promise(r => setTimeout(r, ms));
    const ids = [].concat(payload.masters || [], payload.vouchers || []).map(x => x.id);
    // FinCom Bridge 2.3.0 (migration 54): the bridge it goes through (the owner's pick, else the member's own): named;
    // none: the cloud chooses the poster's own bridge, or says what to do
    const target = (opt && opt.target) || (typeof TCloud.postTargetFor === "function" ? TCloud.postTargetFor(cid) : "");
    // the owner's rule of 05-Oct-2026: this browser's own bridge, not linked yet, is linked to the member first
    if (target && typeof TCloud.linkIfLocal === "function") await TCloud.linkIfLocal(target);
    const args = {p_id: id, p_client: cid, p_payload: {masters: payload.masters || [], vouchers: typeof vchNoMark === "function" ? vchNoMark(S.companies && S.companies[cid], payload.vouchers) : payload.vouchers || [], ledger: payload.ledger || ""}};
    // review M3: the bridge is named with its computer (the cloud checks the bridge id is bound to it)
    const trow = target ? TCloud.bridgesHeard().find(x => x.id === target) : null;
    const r = target ? await TCloud.rpc("tally_post_enqueue_to", Object.assign(args, {p_target: target, p_device: trow ? trow.device.id : null})) : await TCloud.rpc("tally_post_enqueue", args);
    // 02-Oct-2026 (B14): the cloud's own check of the company the client may post to: nothing was queued, nothing sent,
    // and it is not Tally's reason; the entries stay waiting
    if (r && !r.ok && r.notAllowed) return {ok: true, company: r.company || payload.company, notAllowed: true, viaCloud: true,
      results: ids.map(x => ({id: x, ok: false, notAllowed: true, message: r.error || "Choose the Tally company this client may post to (Client setup \u2192 Tally)."}))};
    // migration 184 (item C): the entries an earlier posting holds (r.dupes: [{id, job, status}]) are not queued again:
    // each is followed in the posting that holds it (every one of them, not only the first), beside the new posting
    const dup = new Map([].concat((r && r.dupes) || []).map(d => [d.id, d]));
    if (!(r && r.none && dup.size) && (!r || !r.ok)) throw {code: "cloud_post", message: r && r.error ? postCloudSay(r.error) : "The entries could not be queued."};
    const own = r.none ? "" : id, jobOf = x => dup.has(x) ? dup.get(x).job : own, rows = new Map();
    ids.forEach(x => { if (jobOf(x)){ rows.set(jobOf(x), null); postMarkNew(cid, [x], jobOf(x)); } });
    // (re-review 22-Nov-2026: an automatic run is told only its own posting, the new id when every entry is held by an
    // earlier one: that one may be someone's posting by hand, and Undo must see it as held, never cancel it as the run's)
    const mine = own || id;
    id = own || dup.values().next().value.job;
    if (typeof AutoPost === "object" && AutoPost.jobSeen) AutoPost.jobSeen(cid, ids, mine);
    try { lsSet("tdsdesk:cloudpost", JSON.stringify({id, own: mine, cid, at: Date.now(), n: ids.length, ids: ids.slice(0, 500)})); } catch (e){}
    // audit 22-Nov-2026 (low 1): the slot is cleared only while it still holds this posting (a later one took it over)
    const slotDel = () => { try { const m = JSON.parse(lsGet("tdsdesk:cloudpost") || "null"); if (!m || m.id === id) lsDel("tdsdesk:cloudpost"); } catch (e){} };
    const tell = j => { try { onProgress && onProgress(j); } catch (e){} };
    tell({done: 0, total: ids.length, job: id});   // next-payroll (seventh review): the posting's id the moment it is queued
    const t0 = Date.now(), fin = j => !!j && ["done", "failed", "cancelled"].includes(j.status), far = j => /^Queued: posts/.test((j && j.message) || "");
    // (next-fix-basics-2, review 6) the posting this tab waits on, for the words of a second press (PostRun.refuse); only
    // a posting run's (review 7, L5: never payroll's or another posting outside one), and own: whether it is this press's
    // own posting (L2: every entry held by an earlier posting, maybe another person's, is not cancelled from here)
    const inRun = fromRun && typeof PostRun === "object" && PostRun.active > 0 && !!PostRun.now && PostRun.now.cid === cid;
    const now = j => { if (inRun) this.now = {id, cid, company: (j && j.company) || payload.company, status: j ? j.status : "waiting", message: (j && j.message) || "", own: !!own}; };
    now(null);
    // waiting for Tally: the cloud's own words when it is queued for no computer (migration 185), else the company; never
    // a computer named (review of b3a99b3a8)
    const waits = j => far(j) ? String(j.message).replace(/( is opened in Tally on ).+?( with FinCom Bridge)/, "$1a computer$2") : "Waiting for " + ((j && j.company) || payload.company) + " to be opened in Tally on the Tally computer";
    let j = null;
    for (;;){
      await sleep(j ? 2500 : 1200);
      for (const k of rows.keys()) if (!fin(rows.get(k))){ try { rows.set(k, await this.row(k) || rows.get(k)); } catch (e){ /* the internet: tried again */ } }
      const open = [...rows.values()].filter(x => !fin(x));
      j = rows.get(id) || j;
      if (j) now(j);
      if (!open.length) break;
      const w = open.find(x => x);
      if (w) tell({done: w.done || 0, total: w.n || ids.length, message: w.status === "waiting" ? waits(w) : (w.message || "Posting on the Tally computer")});
      // item A: a posting still waiting for Tally (30 minutes; queued for no computer: a minute) is never called failed
      // here: it stays queued in the cloud, its entries stay as they are (held), and its result is marked on them when it
      // comes (postReconcile)
      // (taken or running that long: the same; nothing is ever sent again from here)
      if (Date.now() - t0 > (open.every(x => x && x.status === "waiting") && open.some(far) ? 1 : 30) * 60000) break;
    }
    j = j || {}; if (this.now && this.now.id === id) this.now = null;
    const resultsOf0 = at => ids.filter(jobOf).map(x => {
      const jj = (at && jobOf(x) === id ? at : rows.get(jobOf(x))) || {}, got = [].concat(jj.results || []).find(y => y.id === x);
      // (24-Nov-2026) an earlier posting's answer is said to be one: never a new posting of the entry
      // (only a posting already settled, done or failed, when this one was queued; one still going posts it itself)
      if (got) return jobOf(x) !== own && dup.has(x) && ["done", "failed"].includes(dup.get(x).status) && !dup.get(x).resend ? Object.assign({}, got, {earlier: jobOf(x)}) : got;
      const o = {id: x, ok: false, job: jobOf(x), status: jj.status};
      if (!fin(jj)) return Object.assign(o, {held: true, message: (!jj.status ? "Not heard from the cloud for 30 minutes" : jj.status === "waiting" ? waits(jj) : "Being posted " + (dup.has(x) ? "in an earlier posting" : "on the Tally computer")) + ": it stays queued and posts by itself."});
      // (next-fix-gone-repost) its answer there is under another id (a bank statement uploaded again): that posting's
      // answer all the same, so FinCom's copy decides it and says why (src/js/96 postEarlier), never held for good
      if (dup.has(x) && jj.status === "done") return Object.assign(o, {held: true}, dup.get(x).resend ? {message: "Already posted in an earlier posting (it stays queued there until its result is marked here); not sent twice."} : {earlier: jobOf(x)});
      return Object.assign(o, {message: jj.status === "done" ? "Not posted." : (jj.message ? postCloudSay(jj.message) : "The posting stopped.")});
    });
    // next-fix-exact-rewrite (15-Dec-2026): an entry an earlier posting holds was NOT queued with this press's contents:
    // its answer (or its waiting) is that earlier posting's, built before, and is marked so (fromJob) for a caller whose
    // entry may have other contents under the same id now (Tally Payroll's parts): never taken as the answer to the new one
    const resultsOf = at => resultsOf0(at).map(r => (r && jobOf(r.id) && jobOf(r.id) !== own) ? Object.assign({}, r, {fromJob: jobOf(r.id)}) : r);
    const results = resultsOf();
    if (j.checking){
      results.forEach(x => { if (x.ok && x.verified == null) x.pendingCheck = true; });
      (async () => {
        for (let n = 0; n < 400; n++){
          await sleep(n < 10 ? 2000 : 5000);
          let k; try { k = await this.row(id); } catch (e){ continue; }
          if (k && !k.checking){ slotDel(); try { onChecked && onChecked({results: resultsOf(k)}); } catch (e){} return; }
        }
      })();
    } else if (fin(j)) slotDel();
    return {ok: true, company: j.company || payload.company, results, checking: !!j.checking, viaCloud: true, job: {id, status: j.status, message: j.message}};
  }
};
// the Post button: on the Tally computer, or anywhere once the client's books are in the cloud
function canPostTally(co){
  if (Bridge.on() && Bridge.up()) return true;
  if (!co || typeof TCloud !== "object" || !TCloud.on()) return false;
  const s = TCloud.st[co.id];
  if (!s || !s.at){ TCloud.st[co.id] = {at: Date.now(), books: null}; TCloud.status(co.id, true).then(() => { if (TCloud.has(co.id)) render(); }, () => {}); return false; }
  return TCloud.has(co.id);
}
// a posting queued before this page was reloaded or closed: how it ended (it goes on in the cloud and on the Tally
// computer by itself). Post again for anything left: entries already in Tally are recognised and not posted twice
async function cloudPostLeftover(){
  let m = null; try { m = JSON.parse(lsGet("tdsdesk:cloudpost") || "null"); } catch (e){}
  if (!m || !m.id || typeof TCloud !== "object" || !TCloud.on()) return;
  try {
    const j = await CloudPost.row(m.id);
    if (!j){ if (Date.now() - (m.at || 0) > 7 * 86400000) lsDel("tdsdesk:cloudpost"); return; }
    if (["waiting", "taken", "running"].includes(j.status) || j.checking){ toast("An earlier posting to " + j.company + " is " + (j.status === "waiting" ? "still queued for the Tally computer" : "going on at the Tally computer: " + (j.done || 0) + " of " + j.n + " done") + "."); return; }
    lsDel("tdsdesk:cloudpost");
    const ok = [].concat(j.results || []).filter(r => r.ok).length;
    toast("The earlier posting to " + j.company + (j.status === "cancelled" ? " was cancelled: " : " finished: ") + ok + " of " + j.n + " in Tally. Post again for any left; entries already in Tally are not sent twice.");
  } catch (e){}
}
setTimeout(() => { try { cloudPostLeftover(); } catch (e){} }, 9000);
// The postings queued in FinCom's cloud (tally_post_jobs), read from the server (review of 02-Oct-2026: "Everything sent
// to Tally" showed 0 although job b3785b05 had posted FA/ELEC/013, and job aebb6c15, failed at 01:53, was nowhere): the
// list of what went to Tally is made from them, with this browser's own log only for postings made here without the queue.
const CloudJobs = {
  list: null, at: 0, busy: false, err: "", tried: {}, dismissOk: true,
  async load(force){
    // read at most once a minute, also after a failure (the page draws again after each try); the list changes by itself
    // when FinCom's cloud says a posting changed (Live, migration-26)
    // (audit 22-Nov-2026, tally-sync 3: a forced read asked while one is going is read again after it, never dropped)
    if (this.busy && force) this.again = true;
    if (typeof TCloud !== "object" || !TCloud.on() || this.busy || (!force && Date.now() - this.at < 60000)) return;
    this.busy = true; this.again = false;
    try {
      const cols = "id,client_id,company,status,done,n,message,results,created_by,created_at,updated_at,attempts";
      // each entry's state (items) from migration-24 on; the entries' ids and dismissing from migration-26 on; the
      // bridge's timing of the posting (round 15, B4: {reqs: [{n, seconds, …}], secondsTotal}) from migration 43 on
      // (next-posting-never-stuck: the bridge it waits for, migration 54, for the words of a posting that waits: Tally
      // closed there, the company not open; app/src/lib/postWait.js)
      const dis = ",items,entry_ids,dismissed_at,dismissed_by,dismiss_note,dismiss_auto", more = [dis + ",timing,target_bridge,taken_by,stop_reason,checking", dis + ",timing,target_bridge,taken_by", dis + ",timing", dis, ",items", ""];
      for (let i = 0; ; i++){
        // (a posting made between two pages shifts the next page by one: each posting once, the first read)
        try { const seen = new Set(); this.list = (await TCloud.restAll("tally_post_jobs?select=" + cols + more[i] + "&order=created_at.desc,id.desc")).filter(j => !seen.has(j.id) && seen.add(j.id)); this.dismissOk = i <= 3; break; }
        catch (e){ if (i < more.length - 1 && /items|entry_ids|dismiss|timing|target_bridge|taken_by|stop_reason|checking|column/i.test(String(e && e.message))) continue; throw e; }
      }
      this.err = ""; this.at = Date.now();
    } catch (e){ this.err = (e && e.message) || String(e); this.at = Date.now(); }
    this.busy = false;
    if (this.again){ this.again = false; return this.load(true); }
    this.after();
  },
  after(){
    this.autoDismiss();
    // round 17a: the entries a finished posting put in Tally, marked on each client loaded here (never sent again)
    if (this.list && typeof postReconcile === "function") [...new Set(this.list.map(j => j.client_id))].forEach(cid => { if (S.data[cid] && S.data[cid].loaded) { try { postReconcile(cid); } catch (e){ console.error(e); } } });
    // without the live connection, a posting still going is looked at again soon
    clearTimeout(this.soonT);
    if ((this.list || []).some(j => ["waiting", "taken", "running"].includes(j.status) || j.checking) && !(typeof Live === "object" && Live.postsLive))
      this.soonT = setTimeout(() => this.load(true), 15000);
    render();
  },
  // a change to a posting, from the live connection: read again (a burst of changes is read once). Audit 22-Nov-2026
  // (tally-sync 5): every change read the firm's whole history again (results and items of every posting ever made, on
  // every open browser, for each request of a posting). Now the row that came (d.record, the whole row) is put in the
  // list in its place; the whole list is read only when the row did not come whole (too big: d.errors) or no list is here
  changed(d){
    const r = d && d.record, cols = this.list && this.list[0];
    if (r && r.id && cols && !(d.errors && d.errors.length) && !this.busy && d.type !== "DELETE"){
      const keep = Object.keys(cols), row = {}, i = this.list.findIndex(j => j.id === r.id);
      keep.forEach(k => { if (k in r) row[k] = r[k]; });
      // (re-review 22-Nov-2026: Realtime leaves unchanged large columns, results and items, out of an UPDATE's record: a
      // posting already here keeps its own values of those, the columns that came are taken)
      if (keep.every(k => k in r) || (i >= 0 && d.type === "UPDATE")){
        this.list = i >= 0 ? this.list.map((j, n) => n === i ? Object.assign({}, j, row) : j) : [row].concat(this.list);
        clearTimeout(this.chT); this.chT = setTimeout(() => this.after(), 800);
        return;
      }
    }
    clearTimeout(this.chT); this.chT = setTimeout(() => this.load(true), 800);
  },
  // Retry: the same posting again under its id; entries already in Tally are found by FinCom's tag, not posted twice.
  // Round 14c: a bill of it deleted in FinCom since (C5a): refused here, no call; any refusal is kept on the row
  // (refused[job id], shown by Post.jsx beside Retry), not said in a toast alone (C3)
  refused: {},
  async retry(j){
    const no = typeof postRetryRefusal === "function" ? postRetryRefusal(j) : "";
    if (no){ this.refused[j.id] = no; render(); return; }
    try {
      const r = await TCloud.rpc("tally_post_enqueue", {p_id: j.id, p_client: j.client_id, p_payload: {}});
      if (!r || !r.ok) throw new Error((r && r.error) || "It could not be queued again.");
      delete this.refused[j.id];
      toast("Queued again for the Tally computer.");
    } catch (e){ this.refused[j.id] = "Retry not possible: " + postCloudSay(plainMsg((e && e.message) || String(e))); toast(this.refused[j.id]); }
    await this.load(true);
  },
  // Dismiss (request of 02-Oct-2026): a failed or cancelled posting off the list; kept on the server with who and when
  async dismiss(j, auto){
    try {
      const r = await TCloud.rpc("tally_post_dismiss", {p_id: j.id, p_auto: !!auto});
      if (!r || !r.ok) throw new Error(r && /Only a failed or cancelled/.test(r.error || "") ? "FinCom’s cloud can dismiss only failed postings until migration-27 is applied." : (r && r.error) || "It could not be dismissed.");
      if (!auto) toast("Dismissed. It stays under “Show older and dismissed”.");
    } catch (e){ if (!auto) toast(postCloudSay((e && e.message) || String(e))); }
    await this.load(true);
  },
  // a failed or cancelled posting whose every entry a later posting put in: dismissed by FinCom (the server checks it again)
  autoDismiss(){
    if (!this.dismissOk) return;
    (this.list || []).forEach(j => {
      if (!["failed", "cancelled"].includes(j.status) || j.dismissed_at || this.tried[j.id] || !this.postedLater(j)) return;
      this.tried[j.id] = true; this.dismiss(j, true);
    });
  },
  forClient(cid){ return (this.list || []).filter(j => !cid || j.client_id === cid); },
  idsOf(j){ return Array.isArray(j.entry_ids) ? j.entry_ids.map(String) : null; },
  // next-fix-dashstall (FINCOM-APP-STAGING-K, 19-Nov-2026: 2 s in the click opening a client from Clients): a posting's
  // results and items by id (the first of each id, as find gave it) and the ids it put in Tally (okIn), made once for the
  // posting as read (a posting read again is a new object; its lists are never changed in place, and a list replaced or
  // grown makes them again). They were looked up with find for every entry of the posting, and okIn made again for every
  // entry (leftToSend, inTally): the square of the entries posted, in every drawing of a client's page
  _idx: new WeakMap(),
  idx(j){
    const n = l => (l || []).length, by = l => { const m = new Map(); [].concat(l || []).forEach(x => { if (x && !m.has(String(x.id))) m.set(String(x.id), x); }); return m; };
    let c = this._idx.get(j);
    if (!c || c.r !== j.results || c.i !== j.items || c.nr !== n(j.results) || c.ni !== n(j.items)) this._idx.set(j, c = {r: j.results, i: j.items, nr: n(j.results), ni: n(j.items), res: by(j.results), it: by(j.items), ok: null});
    return c;
  },
  // an entry this posting put in Tally, or found there already (bridge 2.1.4: "Already in Tally (voucher no. …)")
  okIn(j){ const c = this.idx(j); return c.ok || (c.ok = new Set([].concat(j.results || []).filter(r => r && (r.ok || postAlready(r))).map(r => String(r.id)))); },
  // when every entry of a posting went in through a later posting of the same client; null when one has not
  postedLater(j){
    const ids = this.idsOf(j);
    if (!ids || !ids.length) return null;
    const later = (this.list || []).filter(k => k.id !== j.id && k.client_id === j.client_id && k.created_at > j.created_at);
    let at = "";
    for (const id of ids){
      const k = later.filter(x => this.okIn(x).has(id)).sort((a, b) => String(a.updated_at).localeCompare(String(b.updated_at)))[0];
      if (!k) return null;
      if (String(k.updated_at || "") > at) at = k.updated_at;
    }
    return at || null;
  },
  // an entry of a posting already in Tally: put in by this posting or a later one, or known to be in Tally here (a bill,
  // or a bank line of the statement open)
  // (rows: the bank lines open by id, made once by leftToSend for all the entries of the posting)
  inTally(j, id, rows){
    if (this.okIn(j).has(id)) return true;
    if ((this.list || []).some(k => k.client_id === j.client_id && k.id !== j.id && this.okIn(k).has(id))) return true;
    const d = S.data[j.client_id], e = d && d.entries && d.entries[id];
    if (e) return typeof billInTally === "function" && billInTally(e);
    const b = S.bank && S.bank.cid === j.client_id ? S.bank : null, r = b && (rows ? rows.get(id) : (b.rows || []).find(x => x.id === id));
    return !!(r && (r.state === "sent" || r.state === "intally") && !r.goneFromTally);
  },
  // how many entries are still to be sent (null: not known, as before migration-26)
  leftToSend(j){
    const ids = this.idsOf(j);
    if (!ids) return null;
    const b = S.bank && S.bank.cid === j.client_id ? S.bank : null, rows = new Map();
    if (b) (b.rows || []).forEach(x => { if (x && !rows.has(x.id)) rows.set(x.id, x); });
    return ids.filter(id => !this.inTally(j, id, rows)).length;
  },
  // the queue's postings still going or stopped: waiting for the Tally computer, being posted, or failed
  open(cid){ return this.forClient(cid).filter(j => ["waiting", "taken", "running", "failed"].includes(j.status)); },
  // review of 02-Oct-2026 (item 5): the postings of a client as people think of them. A failed or cancelled posting
  // whose every entry a later posting put in is one with that later posting ("Posted 07:51 (second try)", without the
  // old error); one still failed, not dismissed, with something left to send, needs a decision (Retry, Dismiss);
  // everything else is history, hidden behind "History (N)". Successful postings are never dismissed.
  stopped(j){ return ["failed", "cancelled"].includes(j.status); },
  live(j){ return ["waiting", "taken", "running"].includes(j.status) || !!j.checking; },
  // the later posting that put in every entry of a stopped one (the one that finished it), or null
  absorber(j){
    const ids = this.idsOf(j);
    if (!this.stopped(j) || !ids || !ids.length) return null;
    const later = (this.list || []).filter(k => k.id !== j.id && k.client_id === j.client_id && k.created_at > j.created_at && !this.stopped(k));
    let last = null;
    for (const id of ids){
      const k = later.filter(x => this.okIn(x).has(id)).sort((a, b) => String(a.updated_at || a.created_at).localeCompare(String(b.updated_at || b.created_at)))[0];
      if (!k) return null;
      if (!last || String(k.updated_at || k.created_at) > String(last.updated_at || last.created_at)) last = k;
    }
    return last;
  },
  // (once a drawing: postBills asks it for every count of Post to Tally; postRev, src/js/59)
  needing(cid){
    return perRender(this.needing, postRev(cid), () => this.forClient(cid).filter(j => this.stopped(j) && !j.dismissed_at && !this.absorber(j) && this.leftToSend(j) !== 0));
  },
  // [{job, tries: [the stopped postings it absorbed], state: posted | partly | failed | cancelled | nothing, at}]: newest first
  history(cid){
    const jobs = this.forClient(cid), need = new Set(this.needing(cid).map(j => j.id)), by = new Map(), out = [];
    jobs.forEach(j => { const a = this.absorber(j); if (a){ if (!by.has(a.id)) by.set(a.id, []); by.get(a.id).push(j); } });
    jobs.forEach(j => {
      if (need.has(j.id) || this.live(j) || this.absorber(j)) return;
      const ok = this.okIn(j).size, n = num(j.n) || (this.idsOf(j) || []).length;
      const state = j.status === "done" ? (ok >= n || !n ? "posted" : "partly") : this.leftToSend(j) === 0 ? "nothing" : j.status;
      out.push({job: j, tries: (by.get(j.id) || []).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))), state, ok, n, at: j.updated_at || j.created_at});
    });
    return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  },
  // one line a posted entry: what it was (the bill, bank line or sale named by its id), the voucher Tally made
  rows(cid){
    const out = [];
    this.forClient(cid).forEach(j => {
      [].concat(j.results || []).filter(r => r && r.ok && r.kind !== "master").forEach(r => {
        const e = (S.data[j.client_id] && S.data[j.client_id].entries[r.id]) || null;
        out.push({at: j.updated_at || j.created_at, job: j.id, co: j.client_id, what: e ? "bill" : r.kind === "voucher" ? "entry" : r.kind || "entry",
          ref: r.vchNumber || (e && e.x.invoiceNo) || "", party: e ? e.x.vendorName : "", amount: e ? num(e.x.total) : 0, verified: r.verified === true, already: !!r.alreadyThere,
          tally: {vchType: r.vchType || "", masterId: r.masterId || "", guid: r.guid || "", company: j.company, vchDate: r.vchDate || ""}, by: j.created_by || "", fromQueue: true});
      });
    });
    return out;
  }
};
// who queued a posting: the firm member's name or e-mail (the queue keeps their user id)
function memberName(uid){
  const m = ((typeof Cloud === "object" && Cloud.st && Cloud.st.members) || []).find(x => x.user_id === uid);
  return m ? (m.name || m.email || "—") : uid ? "a member of the firm" : "—";
}
// Bills marked as in Tally, checked against Tally's own entries in FinCom's cloud copy (review of 02-Oct-2026:
// FA/ELEC/013, posted on 29-Sep as voucher …66b4, was deleted in Tally afterwards and still counted as in Tally). A bill
// is taken as gone from Tally only when the cloud copy has read its date again after it was posted (the day is not among
// those still to be read) and its voucher is not there; found again, it counts again.
const TallyProof = {
  at: {},
  // round 5 (C3): the cloud copy keeps an entry deleted in Tally, marked (tally_vouchers.deleted_at, migration-32/37): the
  // proof reads live entries only. A cloud without the column (hasDel false after a 42703) is read as before.
  hasDel: null,
  async live(path){
    if (this.hasDel !== false){
      try { const r = await Cloud.api(path + "&deleted_at=is.null"); this.hasDel = true; return r; }
      catch (e){ if (!/deleted_at|42703/i.test(String((e && e.message) || e))) throw e; this.hasDel = false; }
    }
    return Cloud.api(path);
  },
  // the GUIDs of the entries deleted in Tally on the days asked (q: "&day=eq.…" or "&day=in.(…)"), read page by page; none
  // on a cloud without the column
  async deletedIn(book, q){
    if (this.hasDel === false) return new Set();
    try { const r = await TCloud.restPages("tally_vouchers?select=guid&book_id=eq." + encodeURIComponent(book) + q + "&deleted_at=not.is.null&source=neq.fincom&order=guid.asc"); this.hasDel = true; return new Set((r || []).map(x => x.guid)); }
    catch (e){ if (/deleted_at|42703/i.test(String((e && e.message) || e))) this.hasDel = false; return new Set(); }
  },
  async check(cid, force){
    if (typeof TCloud !== "object" || !TCloud.on() || !TCloud.has(cid)) return 0;
    if (!force && Date.now() - (this.at[cid] || 0) < 5 * 60000) return 0;
    this.at[cid] = Date.now();
    const bk = TCloud.book(cid), st = (bk && bk.state) || {}, d = S.data[cid];
    if (!bk || !d || !d.loaded) return 0;
    const readAt = Date.parse(bk.daysAt || 0) || 0, doneTo = String(st.doneTo || ""), skipped = new Set([].concat(st.skipped || []));
    const list = Object.values(d.entries).filter(e => e.exportedAt && e.tally && e.tally.guid && (billInTally(e) || e.goneFromTally));
    if (!list.length) return 0;
    // (as bank lines, GoneSure) a bill is gone only when missing by Tally's id AND by FinCom's tag (TDSDesk:<id>, the
    // copy's fincom_id), in the Tally company it was posted into; both asked in the one read. Without GoneSure: by id, as before
    const G = typeof GoneSure === "object" ? GoneSure : null, found = new Set(), tags = new Set(), co = CO(cid);
    const gid = e => String(e.tally.guid).replace(/["(),]/g, "");
    for (let i = 0; i < list.length; i += 80){
      const p = list.slice(i, i + 80), gs = p.map(gid);
      const q = G ? G.q(p.map(e => String(e.id).replace(/["(),]/g, "")), gs) : "&guid=in.(" + encodeURIComponent(gs.map(x => '"' + x + '"').join(",")) + ")";
      const rows = await this.live("tally_vouchers?select=guid,cancelled" + (G ? ",fincom_id" : "") + "&book_id=eq." + encodeURIComponent(bk.book) + "&source=neq.fincom" + q);
      (rows || []).forEach(r => { if (!r.cancelled){ found.add(r.guid); if (r.fincom_id) tags.add(String(r.fincom_id)); } });
    }
    let n = 0;
    list.forEach(e => {
      const day = String(e.tally.vchDate || "").replace(/-/g, ""), read = day && doneTo >= day && !skipped.has(day) && readAt > (Date.parse(e.tally.at || e.exportedAt) || 0);
      const gone = !found.has(e.tally.guid) && !found.has(gid(e)) && !tags.has(String(e.id)) && !!read && (!G || G.sameCo(bk, co, e));
      if (gone !== !!e.goneFromTally){ e.goneFromTally = gone ? new Date().toISOString() : null; if (!gone) delete e.goneFromTally; Store.saveEntry(cid, e); n++; }
    });
    if (n){ refreshStats(cid); render(); }
    return n;
  },
  // the same for bank lines: a line posted (its voucher's id) or found when reconciling (no id: a line of the account's
  // ledger on that day for that amount) that the cloud copy, having read the day again, no longer has
  bankAt: {},
  async checkBank(cid, force){
    const b = S.bank;
    if (!b || b.cid !== cid || typeof TCloud !== "object" || !TCloud.on() || !TCloud.has(cid)) return 0;
    if (!force && Date.now() - (this.bankAt[cid] || 0) < 5 * 60000) return 0;
    this.bankAt[cid] = Date.now();
    const bk = TCloud.book(cid), st = (bk && bk.state) || {}, readAt = Date.parse(bk.daysAt || 0) || 0, doneTo = String(st.doneTo || ""), skipped = new Set([].concat(st.skipped || []));
    const d8 = x => String(x || "").replace(/-/g, "").slice(0, 8);
    const read = (r, at) => { const day = d8(r.date); return day && doneTo >= day && !skipped.has(day) && readAt > (Date.parse(at || 0) || 0); };
    const rows = b.rows.filter(r => r.state === "sent" || r.state === "intally");
    if (!rows.length) return 0;
    // (next-fix-gone-sure: src/js/96 GoneSure) a voucher gone by its id is gone only when gone by FinCom's tag too, in the
    // company it was posted into: both asked in the one read; without GoneSure (its file not loaded) never called gone
    const G = typeof GoneSure === "object" ? GoneSure : null, fidOf = r => fpHash(r.fp || r.id), withId = rows.filter(r => r.tally && r.tally.guid), found = new Set(), tags = new Set();
    for (let i = 0; i < withId.length; i += 80){
      const p = withId.slice(i, i + 80), g = p.map(r => String(r.tally.guid).replace(/["(),]/g, ""));
      const got = G ? await this.live("tally_vouchers?select=guid,cancelled,fincom_id&book_id=eq." + encodeURIComponent(bk.book) + "&source=neq.fincom" + G.q(p.map(fidOf), g)) : [];
      (got || []).forEach(x => { if (!x.cancelled){ found.add(x.guid); if (x.fincom_id) tags.add(String(x.fincom_id)); } });
    }
    // no voucher id: the account's ledger on that day, for that amount
    const noId = rows.filter(r => !(r.tally && r.tally.guid)), lines = {};
    // the lines of an entry deleted in Tally stay in the cloud copy (migration-37) and are left out here by its GUID
    // speed (11-Nov-2026: 16 days of a statement were 32 calls one after another): the days asked at once, 31 to a
    // query (day=in.(...)), the lines read page by page; the same lines as day by day
    const dayList = Array.from(new Set(noId.map(r => d8(r.date)))).filter(Boolean);
    for (let i = 0; i < dayList.length; i += 31){
      const part = dayList.slice(i, i + 31), q = part.length === 1 ? "&day=eq." + Audit.iso(part[0]) : "&day=in.(" + part.map(d => Audit.iso(d)).join(",") + ")";
      const gone = await this.deletedIn(bk.book, q);
      const got = await TCloud.restPages("tally_lines?select=ledger,amount,guid,day&book_id=eq." + encodeURIComponent(bk.book) + q + "&order=day.asc,guid.asc,ledger.asc,amount.asc");
      part.forEach(d => { lines[d] = []; });
      (got || []).forEach(x => { const d = part.length === 1 ? part[0] : d8(x.day); if (lines[d] && !gone.has(x.guid)) lines[d].push(x); });
    }
    const ledOf = r => { const s2 = (b.stmts || []).find(x => x.id === String(r.id || "").split("-")[0]) || {}; return ledNm(accountFor(s2).ledger || "").toLowerCase(); };
    let n = 0;
    rows.forEach(r => {
      let gone;
      if (r.tally && r.tally.guid) gone = !!G && !found.has(r.tally.guid) && !tags.has(fidOf(r)) && read(r, r.tally.at || r.sentAt) && G.sameCo(bk, CO(cid), r);
      else { const amt = r2(num(r.debit) || num(r.credit)), l = ledOf(r);
        // without the account's Tally ledger chosen there is nothing to look for: not called gone (review of 02-Oct-2026)
        gone = !!l && read(r, 0) && !(lines[d8(r.date)] || []).some(x => Math.abs(Math.abs(num(x.amount)) - amt) < 0.01 && ledNm(x.ledger).toLowerCase() === l); }
      if (!!gone !== !!r.goneFromTally){ if (gone){ r.goneFromTally = new Date().toISOString(); delete r.goneCheck; } else delete r.goneFromTally; n++; }
    });
    if (n){ saveBank({rows: true}); render(); }
    return n;
  }
};
// the bank lines no longer in Tally: back to "ready", to be posted again (Tally is checked for FinCom's tag first)
