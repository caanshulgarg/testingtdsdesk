/* ================================================================== */
/* The books in FinCom's cloud: kept in step by the bridge            */
/* ================================================================== */
// The bridge on a computer with Tally sends each linked company's day book (the days that changed), its ledgers and
// the copy's state to the cloud (server/tally-cloud). From there:
//   - the books load into FinCom on any computer, with Tally closed: only the days that changed since last time are
//     downloaded, the rest come from this browser's own store (IndexedDB, "tcday:<book>:<day>");
//   - a large company (more than TCloud.BIG entries) is not loaded at all: the trial balance and ledgers are asked of
//     the cloud's ready totals and come back in a moment, fit for a phone;
//   - the computer with Tally connects itself (TCloud.auto); Settings, Books in the cloud: the computers that send (remove one) and which Tally company is
//     which client.
// speed round (27-Oct-2026, staging: one browser left on the Tally page overnight made about 7,000 requests an hour, with
// nothing changing): what a page reads again by itself is read only while the tab is seen (pollOk), and what changes only
// by a person's action every 5 minutes at most (SLOW_MS); the person's own action reads at once
const pollOk = () => typeof document !== "object" || document.visibilityState !== "hidden";
const SLOW_MS = 300000;
const TCloud = {
  BIG: 60000,
  st: {},                 // cid -> {books, at, err}
  pane: {devices: null, companies: null, busy: "", err: "", at: 0},
  on(){ return typeof Cloud === "object" && Cloud.on() && !!(Cloud.st && Cloud.st.firm); },
  ingestUrl(){ return Cloud.cfg().url.replace(/\/+$/, "") + "/functions/v1/tally-ingest"; },
  iso(d8){ return String(d8).slice(0, 4) + "-" + String(d8).slice(4, 6) + "-" + String(d8).slice(6, 8); },
  d8(iso){ return String(iso || "").replace(/-/g, "").slice(0, 8); },
  rpc(fn, args, q){
    // FinCom Bridge 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now carries the client it was pressed for, so the
    // Tally computer reads that company only (wantUpdate); every caller of tally_want_update goes this way
    if (fn === "tally_want_update" && !q) return this.wantUpdate(args || {});
    return Cloud.api("rpc/" + fn + (q || ""), {method: "POST", body: args || {}});
  },
  // Update now for a client through FinCom's cloud: tally-ingest's wake "now" (the same computers tally_want_update wakes,
  // and the client's company kept for their heartbeat's answer: updateNow {companies}); a cloud without it (400), or any
  // failure, asks tally_want_update as before (the bridge then reads every company open). The answer as the RPC's: {ok, devices}
  async wantUpdate(args){
    try {
      const j = await TCloudUp.post(Object.assign({kind: "wake", what: "now", client: args.p_client}, args.press ? {press: true} : {}), {});
      if (j && j.ok === true && typeof j.asked === "number") return {ok: j.asked > 0, devices: j.asked, companies: Array.isArray(j.companies) ? j.companies : []};
    } catch (e){ /* an older cloud, or not reached: the RPC below */ }
    return Cloud.api("rpc/tally_want_update", {method: "POST", body: {p_client: args.p_client}});
  },
  // a list function, a thousand rows at a time (the database gives at most that many in one answer)
  // Audit 22-Nov-2026 (speed-db 4): each page is a call of its own, so a ledger written by live sync between two pages
  // moves the next page by one and a row comes twice (a trial balance that does not tally). A row seen on two pages: the
  // whole list read once more; again so: an error, never a list counted twice
  // (re-review 22-Nov-2026: a row removed or merged above a page boundary moved the list up by one and a row was skipped
  // without a word. Each later page now starts one row back: that row must be the last row already read, else the list
  // moved (up or down) between the pages, and it is read again the same way)
  // (release review 23-Nov-2026: the database answers 1,000 rows at most, so a later page asked as 1,001 came back
  // 1,000 with the overlap row taken off: 999, read as the last page, and a list of more than 1,999 rows was cut short.
  // Every page is now asked as 1,000 (CAP) starting on the last row read; only a page shorter than CAP is the last)
  async rpcAll(fn, args, again){
    const CAP = 1000;
    let out = [], seen = new Set(), twice = false;
    for (;;){
      const off = out.length ? out.length - 1 : 0;
      const page = await this.rpc(fn, args, "?limit=" + CAP + "&offset=" + off) || [];
      if (!Array.isArray(page)) throw Error("not a list: " + fn);   // (never paged through for ever)
      const full = page.length >= CAP;
      if (out.length){
        const head = page.shift();
        if (!head || JSON.stringify(head) !== JSON.stringify(out[out.length - 1])) twice = true;
        const k = page.map(r => JSON.stringify(r)); twice = twice || k.some(x => seen.has(x)); k.forEach(x => seen.add(x));
      }
      else if (full) page.forEach(r => seen.add(JSON.stringify(r)));
      out = out.concat(page);
      if (!full || twice) break;
    }
    if (!twice) return out;
    if (again) throw Error("The books changed while " + fn + " was read; try again in a moment.");
    return this.rpcAll(fn, args, true);
  },
  // migration-32: a ledger deleted in Tally stays in the cloud, marked (tally_ledgers.deleted_at). Every read of the
  // cloud's ledger list leaves those out; a cloud without the column (migration-32 not applied) is read as before.
  // hasDel: null not known yet, true the column is there, false it is not
  hasDel: null,
  async restAll(path){
    if (/^tally_ledgers\?/.test(path) && !/deleted_at/.test(path) && this.hasDel !== false){
      try { const r = await this.restPages(path + "&deleted_at=is.null"); this.hasDel = true; return r; }
      catch (e){ if (!/deleted_at|42703/i.test(String((e && e.message) || e))) throw e; this.hasDel = false; }
    }
    return this.restPages(path);
  },
  // the names of the ledgers deleted in Tally (none on a cloud without the column), kept per book and ledger time
  async deletedNames(bk){
    if (!bk || !bk.book || this.hasDel === false) return new Set();
    const k = bk.book + "|" + (bk.ledgersAt || ""), c = this._del;
    if (c && c.k === k) return c.set;
    let set = new Set();
    try { set = new Set((await this.restPages("tally_ledgers?select=name&deleted_at=not.is.null&book_id=eq." + encodeURIComponent(bk.book))).map(r => ledNm(r.name))); this.hasDel = true; }
    catch (e){ if (/deleted_at|42703/i.test(String((e && e.message) || e))) this.hasDel = false; }
    this._del = {k, set};
    return set;
  },
  // next-speed-2 (the speed plan, #11): one book's entries in GUID order (the GUID is unique in a book) are read page after
  // page from the last GUID (keyset: guid=gt.), not by an offset the database counts through again for every page; the same
  // rows in the same order. Any other list: by offset, as before
  async restPages(path){
    let keyed = /^tally_vouchers\?select=guid[,&]/.test(path) && /&book_id=eq\./.test(path) && /&order=guid\.asc$/.test(path);
    let out = [], off = 0, after = null;
    for (;;){
      const page = await Cloud.api(path + (keyed ? (after !== null ? "&guid=gt." + encodeURIComponent(after) : "") + "&limit=1000" : "&limit=1000&offset=" + off)) || [];
      if (!Array.isArray(page)) throw Error("not a list");
      // (a server that did not take the GUID filter: the rest by offset, so nothing is read twice)
      if (keyed && after !== null && page.length && !(String(page[0].guid) > after)){ keyed = false; continue; }
      out = out.concat(page);
      if (page.length < 1000) return out;
      off += 1000;
      if (keyed){ const g = page[page.length - 1] && page[page.length - 1].guid; if (typeof g !== "string" || !g) throw Error("an entry without its GUID"); after = g; }
    }
  },
  // next-speed-2 (the speed plan, #11): f over chunks of 40 GUIDs (the gateway's address limit), the answers in the
  // chunks' order. next-fix-load (staging OOM 22-Dec-2026: one browser's ~8 reads at once for 27 minutes): 2 at a time
  async byChunks(g, f){
    const ch = []; for (let i = 0; i < g.length; i += 40) ch.push(g.slice(i, i + 40));
    const out = new Array(ch.length);
    await this.capped(ch.map((c, k) => async () => { out[k] = await f(c); }));
    return out;
  },
  // next-fix-load: the heads of many entries of a book (over 1,000, or a quarter of its rows) are read in 1,000-row
  // keyset pages (read("") orders by GUID) and picked here, not 40 GUIDs a request; fewer: by chunks, as before
  async headsOf(want, total, read){
    if (want.length > 1000 || (want.length > 200 && want.length * 4 > total)){ const w = new Set(want.map(String)); return (await read("")).filter(h => h && w.has(String(h.guid))); }
    return [].concat(...await this.byChunks(want, c => read("&guid=in.(" + c.map(x => encodeURIComponent('"' + x + '"')).join(",") + ")")));
  },
  // (a chunk that fails: no further chunk is asked, the error is the answer)
  async capped(jobs){ let i = 0, bad = false; await Promise.all(Array.from({length: Math.min(2, jobs.length)}, async () => { while (i < jobs.length && !bad){ try { await jobs[i++](); } catch (e){ bad = true; throw e; } } })); },
  // the client's books in the cloud (one per Tally company; the latest first)
  async status(cid, force){
    const s = this.st[cid] = this.st[cid] || {};
    if (!this.on()) return null;
    if (!force && s.books && (Date.now() - s.at < 30000 || !pollOk())) return s.books;   // (speed round: none while hidden)
    try { s.books = await this.rpc("tally_status", {p_client: cid}) || []; s.err = ""; }
    catch (e){ s.books = s.books || []; s.err = (e && e.message) || String(e); if (/tally_status|does not exist|schema cache/i.test(s.err)) s.books = []; }
    s.at = Date.now();
    return s.books;
  },
  // (an answer that is not a list, from an older cloud or a stand-in, is no book)
  // next-split-years (migration 161): a client's earlier-years company (a split Tally) is never its book here: its entries
  // are joined into the current company's (app/src/lib/splitBooks.js)
  book(cid){ const s = this.st[cid], e = s && s.split && s.split.book; return s && Array.isArray(s.books) && s.books.find(b => b && b.from && b.book !== e) || null; },
  // the client's earlier-years company (tally_split_of), asked only when the cloud lists more than one book for it, kept
  // 5 minutes; a cloud without migration 161: none, as before
  async splitLoad(cid, force){
    const s = this.st[cid] = this.st[cid] || {};
    if (!Array.isArray(s.books) || s.books.filter(b => b && b.book).length < 2 || this.splitOff){ s.split = null; return null; }
    if (!force && s.splitAt && Date.now() - s.splitAt < SLOW_MS) return s.split;
    try { s.split = await this.rpc("tally_split_of", {p_client: cid}) || null; }
    catch (e){ if (/tally_split_of|PGRST202|does not exist|schema cache/i.test(String((e && e.message) || e))) this.splitOff = true; s.split = s.split || null; }
    s.splitAt = Date.now();
    return s.split;
  },
  has(cid){ return !!this.book(cid); },
  big(cid){ const b = this.book(cid); return !!(b && b.entries > this.BIG); },
  // ---------- answers from the cloud's ready totals
  async tb(cid, asOn){
    const raw = await this.balRows(cid, asOn);
    const bk = this.book(cid) || {};
    // a ledger whose name in Tally ends in a line break ("MCS Project Pvt Ltd\r\n") is the ledger its entries name
    // without it: one row, its master's group and opening with its entries (review of 02-Oct-2026: the two showed as
    // separate ledgers, one of them with no master, and the trial balance was out by Rs 38,200)
    const by = new Map();
    raw.forEach(r => { const k = ledNm(r.ledger), x = by.get(k);
      if (!x) by.set(k, {ledger: k, parent: r.parent || "", closing: num(r.closing), master: !!r.parent});
      else { x.closing = r2(x.closing + num(r.closing)); if (r.parent){ x.parent = x.parent || r.parent; x.master = true; } } });
    const rows = Array.from(by.values());
    const out = rows.filter(r => Math.abs(num(r.closing)) >= 0.005).map(r => ({l: r.ledger, top: this.top(r.ledger, rows), sub: r.parent || "", bal: -r2(num(r.closing)), noMaster: !r.master && !/^profit & loss a\/c$/i.test(r.ledger)}));
    // round 64: the ledgers' openings' own difference (Tally's "Difference in opening balances"), when the rows carry openings
    const openOff = raw.some(r => r && r.open != null) ? r2(-raw.reduce((t, r) => t + num(r.open), 0)) : null;
    return LK.tbShape({kind: "tb", src: "cloud", asOn, rows: out, openOff, line: copyLine(cid), note: this.noteFor("From the copy in FinCom's cloud (" + (bk.company || "") + ")", cid), noteOf: ["From the copy in FinCom's cloud (" + (bk.company || "") + ")", cid]});
  },
  // the top group of a ledger, from the groups FinCom knows, else the ledger's own group
  top(l, rows){ try { const t = FC.top(l); if (t) return t; } catch (e){} const r = rows.find(x => x.ledger === l); return (r && r.parent) || "Other"; },
  async ledger(cid, led, from, to){
    const j = await this.rpc("tally_ledger", {p_client: cid, p_ledger: led, p_from: this.iso(from), p_to: this.iso(to)});
    if (!j || j.none) throw new Error("The cloud has no copy of these books yet.");
    const open = -r2(num(j.open));
    let run = open, dr = 0, cr = 0;
    const rows = [].concat(j.lines || []).map(([d, type, no, party, narr, a, guid]) => {
      a = num(a); const dd = a < 0 ? -a : 0, c = a > 0 ? a : 0;
      dr = r2(dr + dd); cr = r2(cr + c); run = r2(run + dd - c);
      return {id: guid, date: d, type, no, part: party && party !== led ? party : "", narr: narr || "", dr: dd, cr: c, run};
    });
    const ends = j.to && this.d8(j.to) < to ? " This copy (" + (j.company || "") + ") has entries up to " + FC.when(this.d8(j.to)) + "; a later year kept as another company in Tally is asked separately." : "";
    return {kind: "ledger", src: "cloud", led, from, to, open, close: run, dr, cr, rows, line: copyLine(cid), note: this.noteFor("From the books (" + (j.company || "") + ")", cid, ends), noteOf: ["From the books (" + (j.company || "") + ")", cid, ends]};
  },
  // build 192: a group, month by month, and any entry: worked out by the cloud, not from books loaded here
  inG(l, parent, grp){ try { if (FC.inGroup(l, grp)) return true; } catch (e){} return String(parent || "").toLowerCase() === String(grp || "").toLowerCase(); },
  async period(cid, from, to){ return await this.rpcAll("tally_period", {p_client: cid, p_from: this.iso(from), p_to: this.iso(to)}) || []; },
  async group(cid, grp, from, to){
    const all = await this.period(cid, from, to), bk = this.book(cid) || {};
    const rows = all.filter(r => this.inG(r.ledger, r.parent, grp)).map(r => { const op = -r2(num(r.open)), dr = r2(num(r.dr)), cr = r2(num(r.cr)); return {l: r.ledger, sub: r.parent || "", open: op, dr, cr, close: r2(op + dr - cr)}; })
      .filter(r => r.dr || r.cr || (r.open && Math.abs(r.open) >= 0.5)).sort((a, c) => Math.abs(c.close) - Math.abs(a.close) || a.l.localeCompare(c.l));
    const sum = k => r2(rows.reduce((t, r) => t + (r[k] || 0), 0));
    return {kind: "group", src: "cloud", grp, from, to, rows, open: sum("open"), dr: sum("dr"), cr: sum("cr"), close: sum("close"), line: copyLine(cid), note: this.noteFor("From the books (" + (bk.company || "") + ")", cid), noteOf: ["From the books (" + (bk.company || "") + ")", cid]};
  },
  async monthly(cid, led, grp, from, to){
    const [per, mon] = await Promise.all([this.period(cid, from, to), this.rpcAll("tally_monthly", {p_client: cid, p_from: this.iso(from), p_to: this.iso(to)})]);
    const set = new Set(per.filter(r => led ? r.ledger === led : this.inG(r.ledger, r.parent, grp)).map(r => r.ledger));
    const months = MIS.monthsOf(from, to), m = {};
    months.forEach(k => { m[k] = {dr: 0, cr: 0}; });
    (mon || []).forEach(r => { const x = m[r.ym]; if (x && set.has(r.ledger)){ x.dr = r2(x.dr + num(r.dr)); x.cr = r2(x.cr + num(r.cr)); } });
    let run = -r2(per.filter(r => set.has(r.ledger)).reduce((t, r) => t + num(r.open), 0));
    const open = run, bk = this.book(cid) || {};
    const rows = months.map(k => { const x = m[k]; run = r2(run + x.dr - x.cr); return {ym: k, dr: x.dr, cr: x.cr, net: r2(x.dr - x.cr), close: run}; });
    return {kind: "monthly", src: "cloud", led, grp, from, to, open, rows, dr: r2(rows.reduce((t, r) => t + r.dr, 0)), cr: r2(rows.reduce((t, r) => t + r.cr, 0)), line: copyLine(cid), note: this.noteFor("From the books (" + (bk.company || "") + ")", cid), noteOf: ["From the books (" + (bk.company || "") + ")", cid]};
  },
  FIND_PAGE: 500,
  async find(cid, q, from, to, typ, had){
    const j = await this.rpc("tally_find", {p_client: cid, p_q: q || "", p_from: this.iso(from), p_to: this.iso(to), p_type: typ || null, p_limit: this.FIND_PAGE, p_offset: had ? had.rows.length : 0});
    if (!j || j.none) throw new Error("The cloud has no copy of these books yet.");
    const rows = [].concat(j.rows || []).map(([d, type, no, party, narr, amt, guid, ent, opt]) => {
      const e = [].concat(ent || []).map(([l, a]) => ({l, a: num(a)}));
      return {id: guid, date: d, type, no, party: party || (e.find(x => x.a < 0) || {}).l || "", narr: narr || "", amt: r2(num(amt)), ent: e, opt: opt === true};
    });
    // migration-10: an Optional entry comes marked and is not in the total
    return {kind: "find", src: "cloud", q, from, to, typ, rows: (had ? had.rows : []).concat(rows), n: num(j.n), total: r2(num(j.total)), opt: num(j.opt)};
  },
  // fast-sync (migration-14): MIS and the TDS and GST summaries worked out by the database from the cloud copy's ready
  // totals, so a computer without the books loaded (a new one, or one still bringing them in) shows them in a moment.
  // One answer per client, report and period, kept for the page's life; asked again after a minute
  srv: {},
  report(kind, cid, from, to){
    const fn = {mis: "tally_mis", tds: "tally_tds_summary", gst: "tally_gst_summary"}[kind];
    const k = kind + "|" + cid + "|" + from + "|" + to, x = this.srv[k] = this.srv[k] || {};
    if (!fn || !this.on() || x.busy || (x.at && Date.now() - x.at < 60000)) return x;
    x.busy = true; x.err = ""; const t0 = Date.now();
    this.rpc(fn, {p_client: cid, p_from: this.iso(from), p_to: this.iso(to)}).then(j => { x.res = j; x.ms = Date.now() - t0; }, e => { x.err = (e && e.message) || String(e); if (/tally_mis|tally_tds_summary|tally_gst_summary|does not exist|PGRST202|schema cache/i.test(x.err)) x.missing = true; })
      .finally(() => { x.busy = false; x.at = Date.now(); render(); });
    return x;
  },
  // review M1 of 2.4.0 part 2: the TDS details of Tally's entries in the client's book (migration 62,
  // tally_tds_details_marked: each line with rate_worked_out and exempt), kept for the page's life, asked again after a minute
  tdsl: {},
  tdsLines(cid){
    const bk = this.book(cid), x = this.tdsl[cid] = this.tdsl[cid] || {};
    if (!bk || !bk.book || !this.on() || x.busy || (x.at && Date.now() - x.at < 60000)) return x;
    x.busy = true; x.err = "";
    this.rpc("tally_tds_details_marked", {p_book: bk.book}).then(j => { x.rows = [].concat(j || []); }, e => { x.err = (e && e.message) || String(e); if (/tally_tds_details_marked|does not exist|PGRST202|schema cache/i.test(x.err)) x.missing = true; })
      .finally(() => { x.busy = false; x.at = Date.now(); render(); });
    return x;
  },
  // fast-sync (migration-13): the server's jobs for a client (a day book handed over, the kept day books read again),
  // the latest five; changes come live (Live.joinJobs), else every few seconds while one is going
  jobs: {}, jobsOk: null,
  async jobsLoad(cid){
    if (!this.on() || !cid) return;
    try {
      this.jobs[cid] = await Cloud.api("tally_jobs?select=id,client_id,kind,status,total,done,sealed,bad,message,created_at,updated_at&client_id=eq." + encodeURIComponent(cid) + "&order=created_at.desc&limit=5") || [];
      this.jobsOk = true;
      this.jobs[cid].forEach(j => { if (!this.done[j.id]) this.done[j.id] = j.status; });      // so a change to done is noticed
    } catch (e){ this.jobsOk = false; return; }
    render(); this.jobsPoll(cid);
  },
  jobsPoll(cid){
    clearTimeout(this.jobsT);
    if ((this.jobs[cid] || []).some(j => j.status === "queued" || j.status === "running") && !(typeof Live === "object" && Live.jobsLive)) this.jobsT = setTimeout(() => this.jobsLoad(cid).then(() => this.jobsSeen(cid)), 5000);
  },
  jobsSeen(cid){ (this.jobs[cid] || []).forEach(j => this.jobRow(j, true)); },
  done: {},            // job id -> its status when last seen here
  jobRow(r, quiet){
    if (!r || !r.client_id) return;
    const list = this.jobs[r.client_id] = this.jobs[r.client_id] || [], i = list.findIndex(x => x.id === r.id);
    if (i >= 0) list[i] = Object.assign({}, list[i], r); else list.unshift(r);
    const was = this.done[r.id]; this.done[r.id] = r.status;
    if (was && was !== r.status && (r.status === "done" || r.status === "failed")){
      const co = S.companies[r.client_id] || {name: "The client"}, what = r.kind === "reparse" ? "reading the kept day books again" : "reading the day book" + (r.message && r.status === "done" ? " " + r.message : "");
      toast(co.name + ": the server " + (r.status === "done" ? "has finished " + what + "." : "stopped " + what + ": " + (r.message || "")));
      // what the server read comes in here
      if (r.status === "done" && S.books && S.books.cid === r.client_id){ this.st[r.client_id] = {}; this.openLoad(r.client_id, {full: true}).catch(() => {}); }
    }
    // next-fix-hangs-1212 (FINCOM-APP-STAGING-1S: 548 ms of a client's page in Realtime's message): the page drawn with the
    // background's drawing (soonRender: once for a burst of rows, at the next frame), not the whole page in the message
    if (!quiet) (typeof soonRender === "function" ? soonRender : render)();
    this.jobsPoll(r.client_id);
  },
  jobLine(j){
    // round 20 (d.2): a Day Book that went through Storage, split into days by FinCom's server
    if (j.kind === "upload"){
      const per = typeof TCloudUp === "object" ? TCloudUp.periodOf(j) : "", head = "Day Book" + (per ? " " + per : "");
      if (j.status === "failed") return head + ": stopped. " + (j.message || "");
      if (!num(j.total) && j.status !== "done") return head + ": in FinCom’s cloud, being split into days. It carries on if this page is closed.";
      return head + ": " + num(j.done) + " of " + num(j.total) + " days read" + (j.bad && j.bad.length ? " (" + j.bad.length + " could not be read)" : "") + (j.status === "done" ? ", " + fmtTime(Date.parse(j.updated_at)) + "." : "");
    }
    const unit = j.kind === "reparse" ? "month" : "day", n = j.total, pl = x => x + " " + unit + (x === 1 ? "" : "s");
    const what = j.kind === "reparse" ? "Reading the kept day books again" : "Reading the day book" + (j.message && j.status !== "failed" ? " " + j.message : "");
    if (j.status === "done") return what + ": done, " + pl(j.done) + (j.bad && j.bad.length ? " (" + j.bad.length + " could not be read)" : "") + ", " + fmtTime(Date.parse(j.updated_at)) + ".";
    if (j.status === "failed") return what + ": stopped. " + (j.message || "");
    return what + " on FinCom’s server: " + j.done + " of " + pl(n) + (j.sealed ? "" : " handed over so far") + ". It carries on if this page is closed.";
  },
  // the period a client's cloud copy covers: the financial year of its last entry
  // round 64 (the owner's GB TEXCOAT): the year shown first is the latest financial year that has entries (a book's last
  // day may be an empty day of an upload's period: tally_days keeps every day of it), and a year chosen on the page
  // (S.srvFy[cid], the start year) is kept; {from, to, y, latest, first}
  fyOf(cid){
    const bk = this.book(cid) || {}, s = this.st[cid] || {}, le = s.lastEntry, yOf = (d) => num(d.slice(0, 4)) - (num(d.slice(4, 6)) < 4 ? 1 : 0);
    const last = this.d8(bk.to || "") || Audit.today();
    let lastIn = last;
    if (bk.book && bk.to){ if (le && le.book === bk.book && le.to === bk.to){ if (le.day) lastIn = le.day; } else this.lastEntryLoad(cid, bk); }
    const y0 = yOf(lastIn), first = bk.from ? yOf(this.d8(bk.from)) : y0, pick = num((S.srvFy || {})[cid]);
    const y = pick && pick >= first && pick <= yOf(last) ? pick : y0, end = (y + 1) + "0331";
    return {from: y + "0401", to: last < end ? last : end, y, latest: yOf(last), first};
  },
  // the last day with entries (tally_days_list: the year of the book's last day, else the year before), read once per book
  // and last day
  async lastEntryLoad(cid, bk){
    const s = this.st[cid] = this.st[cid] || {};
    if (s.lastBusy || !this.on()) return;
    s.lastBusy = true;
    let day = "";
    try {
      const to = this.d8(bk.to), y = num(to.slice(0, 4)) - (num(to.slice(4, 6)) < 4 ? 1 : 0);
      for (const fy of [y, y - 1]){
        const list = await this.rpc("tally_days_list", {p_book: bk.book, p_from: fy + "-04-01", p_to: fy === y ? this.iso(to) : (fy + 1) + "-03-31"}, "?limit=1000");
        const hit = (Array.isArray(list) ? list : []).filter(x => x && num(x.n) > 0).map(x => this.d8(x.day)).sort().pop();
        if (hit){ day = hit; break; }
      }
    } catch (e){ day = ""; }
    s.lastEntry = {book: bk.book, to: bk.to, day}; s.lastBusy = false;
    if (day && day.slice(0, 4) + day.slice(4, 6) !== this.d8(bk.to).slice(0, 6)) render();
  },
  // "From the books (GARG SHEKHAR & COMPANY), in step with Tally as of 05-Oct-2026 13:59 IST.": never while a line Tally
  // sent for these books is held (the owner's finding of 05-Oct-2026); then "From the books (…)." and the held line
  // beside it (HeldBooks, app/src/parts/HeldBooks.jsx)
  noteFor(lead, cid, ends){
    const held = typeof booksHeld === "function" && booksHeld(cid), a = held ? "" : this.age(this.book(cid));
    return lead + (a ? ", " + a : "") + "." + (ends || "");
  },
  age(bk){
    if (!bk) return "";
    const st = bk.state || {}, at = String(st.seen || bk.stateAt || bk.daysAt || "");
    return at ? "in step with " + (/^Zoho Books · /.test(String(bk.company || "")) ? "Zoho Books" : "Tally") + " as of " + fmtDateTime(at) : "not updated yet";
  },
  // ---------- one day's day book, from this browser's store or the cloud
  // seen (next-fast-open): the days whose file, fetched again for a new time, is the one kept here (a Day Book uploaded
  // again with the same entries moves every day's time)
  // fast-firstopen (25-Oct-2026): a day is kept packed as it came ({at, gz}: Leads' 560 days 6 MB, not 55 MB of text);
  // one kept before as text ({at, text}) is read as it is
  unzip(z){ return new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream("gzip"))).text(); },
  DAY_MS: 60000,
  // a download of day files (fetch's url and options): {status, ok, type (content-type), gz (the body, an ArrayBuffer,
  // when ok)}. Given up when no byte comes for DAY_MS, however long the whole takes: each wait (the answer, each part
  // of the body) is raced against that timer, as Cloud.timed does, so it ends even if the abort does not end the stream
  async dayGet(url, init){
    const ac = typeof AbortController === "function" ? new AbortController() : null, abort = () => { try { if (ac) ac.abort(); } catch (x){} };
    let tm = null, stop = null, rd = null;
    const stalled = new Promise((_, no) => { stop = no; }); stalled.catch(() => {});
    const poke = () => { clearTimeout(tm); tm = setTimeout(() => {
      const e = new Error("Tally day download stalled; it will be fetched again."); e.timedOut = true; stop(e);
      abort(); if (rd) rd.cancel().catch(() => {});
    }, this.DAY_MS); };
    const race = p => Promise.race([p, stalled]);
    try {
      poke();
      const r = await race(fetch(url, Object.assign({cache: "no-store"}, init, {signal: ac ? ac.signal : undefined})));
      const type = (r.headers && r.headers.get && r.headers.get("content-type")) || "";
      // not wanted: the connection let go at once
      if (!r.ok){ abort(); return {status: r.status, ok: false, type}; }
      if (!r.body || !r.body.getReader) return {status: r.status, ok: true, type, gz: await race(r.arrayBuffer())};
      rd = r.body.getReader(); const parts = []; let n = 0;
      for (;;){ poke(); const x = await race(rd.read()); if (x.done) break; parts.push(x.value); n += x.value.length; }
      const out = new Uint8Array(n); let at = 0; parts.forEach(p => { out.set(p, at); at += p.length; });
      return {status: r.status, ok: true, type, gz: out.buffer};
    } finally { clearTimeout(tm); }
  },
  async day(bk, d, at, seen){
    const k = "tcday:" + bk + ":" + d;
    let kept = null, kt;
    try { kept = await IDBStore.get(k); kt = kept && (kept.gz ? await this.unzip(kept.gz) : kept.text); if (kept && kept.at === at) return kt; } catch (e){}
    await Cloud.fresh().catch(() => {});
    const c = Cloud.cfg(), s = Cloud.sess();
    const url = c.url.replace(/\/+$/, "") + "/storage/v1/object/authenticated/tally-days/" + Cloud.st.firm + "/" + bk + "/" + d.slice(0, 6) + "/" + d + ".xml.gz";
    // a day from which nothing comes for DAY_MS (no answer, or the body stalls) is an error, not a load that never ends;
    // a large day on a slow line still comes in, however long it takes (reviews of 8869affa5 and 425fe18db)
    const get = token => this.dayGet(url, {headers: {apikey: c.key, Authorization: "Bearer " + token}});
    let r = await get(s.access_token);
    if (r.status === 401 || r.status === 400){ await Cloud.refreshToken(s.access_token); r = await get(Cloud.sess().access_token); }
    if (r.status === 404) return "";
    if (!r.ok) throw new Error("Could not fetch " + d + " from the cloud (" + r.status + ").");
    const gz = r.gz, text = await this.unzip(gz);
    if (seen && kept && kt === text) seen[d] = true;
    try { await IDBStore.write([[k, {at, gz}]]); } catch (e){}
    return text;
  },
  // Tally's groups, sent by the bridge from 1.14.7 (review of 01-Oct-2026): each group's parent, so a ledger's chain up
  // to its primary group is known (expenses, incomes, debtors...). A copy sent before has none: the names decide, as before
  async groupsInto(b, book){
    let g = [];
    try { g = await this.restAll("tally_groups?select=name,parent&book_id=eq." + book); } catch (e){ g = []; }
    if (!g.length) return;
    b.groups = Object.assign({}, b.groups || {});
    g.forEach(x => { b.groups[x.name] = x.parent || ""; });
    TallyRead.yearOpen(b);
  },
  // ---------- bring the cloud's copy into FinCom: only the months with a day that changed
  // books-speed (24-Oct-2026): on opening a client the cloud copy's entries were checked one by one every time (Leads: the
  // GUID, AlterID and deletion of 4,414 entries, 396 KB, on each opening and each switch back to the client). A client
  // opened again within FULL_EVERY of its last full check is checked by the bridge's lines since (as the once-a-minute
  // look does); a job of the server finished (jobRow) and a client new to this browser are still checked in full
  FULL_EVERY: 6 * 3600000,
  checkedLately(c, bk){ return !!(c && bk && c.book === bk.book && c.fullAt && Date.now() - Date.parse(c.fullAt) < this.FULL_EVERY); },
  // prefetch-books (the owner, 26-Oct-2026: "can we have it just after login"): p = {b, co, gate} brings a client that is
  // not open into this browser's store the same way (src/js/98, Prefetch): nothing drawn or said, saved with fromCloud (never
  // sent), gate() awaited before each read; what only the open books can work out waits for the first opening (meta.pre)
  // next-cloud-mis: the cloud copy's version of the books brought in (tally_calc_cached: its book and version), asked
  // before the load reads anything and again after; kept (meta.cloud.ver, with MIS.cloudWork) only when the two agree
  // and the load read everything, so MIS uses the cloud's figures only for exactly these books (MIS.cloudFits)
  calcVer(cid){ return this.rpc("tally_calc_cached", {p_client: cid, p_on: this.iso(Audit.today()), p_kind: "mis-now.2", p_args: ""}).catch(() => null); },
  // the loads of the open client's books in progress (they change the books across awaits: the day's audit on its own
  // takes no step meanwhile, Audit.autoLoading)
  loads: 0,
  async load(force, opening, p){
    if (p) return this.loadNow(force, opening, p);
    this.loads++;
    try { return await this.loadOpen(force, opening); } finally { this.loads--; }
  },
  async loadOpen(force, opening){
    const co = CO(), b = S.books, v0 = co && b && b.cid === co.id && this.on() && MIS.cloudOn() ? this.calcVer(co.id) : null;
    this.loadErr = null;
    let r = await this.loadNow(force, opening);
    // next-split-years: a client with an earlier-years company (or one just unlinked): the two books joined, or undone
    const sp = co && b && b.cid === co.id && this.on() && r && r !== "big" ? (this.st[co.id] || {}).split : null;
    if ((sp || (b && b.meta && b.meta.split)) && window.loadSplit){
      try { const m = await loadSplit(); const j = await m.Split.run(b, co, sp, sp && ((this.st[co.id] || {}).books || []).find(x => x && x.book === sp.book)); if (j) r = "new"; }
      catch (e){ toast("Could not join the earlier years: " + ((e && e.message) || e)); }
    }
    if (v0 && b.meta && b.meta.split){ const m = b.meta.cloud; if (m){ delete m.ver; delete m.verWork; } }
    else if (v0){
      const m = (b.meta || {}).cloud, a = await v0, z = m && !this.loadErr && (r === true || r === "new") && !b.meta.fo ? await this.calcVer(b.cid) : null;
      if (m && a && z && a.version && a.version === z.version && a.book === z.book && z.book === m.book && !this.loadErr){ m.ver = z.version; m.verWork = MIS.cloudWork(b); }
      else if (m){ delete m.ver; delete m.verWork; }
    }
    return r;
  },
  async loadNow(force, opening, p){
    const co = p ? p.co : CO(), b = p ? p.b : S.books, g = () => p && p.gate(), draw = () => { if (!p) render(); };
    if (!co || !b || b.cid !== co.id || !this.on()) return false;
    if (!p && booksPlaceholder(b)) return false;     // (next-fix-books-opening) still opening: the opening loads them itself once open
    const books = p && p.bk ? [p.bk] : await this.status(co.id, force) || [];
    const sp = p && p.bk ? null : await this.splitLoad(co.id, force), early = sp && sp.book;
    const bk = books.find(x => x.from && x.book !== early);
    if (!bk) return false;
    const f = p ? {} : LK.fr();
    if (bk.entries > this.BIG){
      // answered from the cloud's totals, not loaded here; only the ledgers and their groups, for choosing and grouping
      const m0 = b.meta = b.meta || {};
      if (!(m0.cloud && m0.cloud.book === bk.book && m0.cloud.big && m0.cloud.ledgersAt === bk.ledgersAt)){
        const led = await this.restAll("tally_ledgers?select=name,parent,open&merged_into=is.null&order=name&book_id=eq." + bk.book);
        b.vouchers = []; TallyRead.balances(b, {ledgers: led.map(l => ({name: l.name, parent: l.parent, open: String(l.open), close: ""}))}, this.d8(bk.from), Audit.today()); b.tb.src = "copy";
        await g(); await this.groupsInto(b, bk.book);
        m0.cloud = {book: bk.book, company: bk.company, ledgersAt: bk.ledgersAt, big: true, at: new Date().toISOString()};
        if (!p) LK.cache = {}; draw();
      }
      return "big";
    }
    const from = this.d8(bk.from), to = Audit.today();
    await g();
    const list = await this.rpcAll("tally_days_list", {p_book: bk.book, p_from: bk.from, p_to: this.iso(to)});
    const meta = b.meta = b.meta || {};
    const same = meta.cloud && meta.cloud.book === bk.book;
    const known = same ? (meta.cloud.days || {}) : {};
    const byMonth = {};
    list.forEach(x => { (byMonth[x.day.slice(0, 6)] = byMonth[x.day.slice(0, 6)] || []).push(x); });
    const todo = Object.keys(byMonth).sort().filter(ym => byMonth[ym].some(x => known[x.day] !== x.at));
    const ledNew = !same || meta.cloud.ledgersAt !== bk.ledgersAt;
    // fast-firstopen (the owner, 25-Oct-2026: "start faster first open"): books new to this browser (or a first opening
    // cut short, meta.fo) are brought in by FirstOpen (src/js/95, loaded with its own chunk): the days newest first, read
    // as they come, the latest year shown as soon as it is in. It hands back what this load puts into the books below,
    // the same way as ever; without the chunk, as before
    const fo = !(p && p.nosave) && !same && todo.length && (!(b.vouchers || []).length || meta.fo === bk.book) && window.loadFirstOpen ? await loadFirstOpen().then(m => m.FirstOpen, () => null) : null;
    // round 44: the entries the bridge sent by itself (the cloud copy), with the Day Book's (BookSrc, src/js/67)
    let copy = null;
    const lately = same && opening && this.checkedLately(meta.copy, bk);
    try { copy = fo ? null : (await g(), await this.copyHeads(b, bk, (force && !lately) || !same)); } catch (e){ if (p && p.stop) throw e; copy = null; }
    if (copy && !copy.changes && same) meta.copy = {book: bk.book, seen: copy.seen || "", at: new Date().toISOString(), daysAt: copy.daysAt || "", fullAt: this.fullAtOf(copy, meta.copy, bk)};
    if (!todo.length && !ledNew && !(copy && (copy.changes || !same))){
      // next-24q-load: nothing new, but the payroll here is missing or not right: read it (next-24q-ready: PayLoad.ensure,
      // app/src/lib/payLoad.js, the one read the 24Q pages share; it checks the copy kept here)
      if (p) return true;
      if (window.PayLoad) await PayLoad.ensure(b, bk.book);
      // books prefetched (meta.pre): what only the open books work out, now that they are open (as below)
      if (meta.pre){ delete meta.pre; try { TDSTally.sync(b); } catch (e){} try { Payroll.carry(b); } catch (e){} TallyRead.after(b, "after changes came from the cloud copy"); LK.cache = {}; await saveBooks(); return "new"; }
      return true;
    }
    // server-books: the progress shows on every Books screen (TDS, GST, MIS, Reports...), not only on Look up.
    // next-fast-open (Leads, 20-Oct-2026: "then it updates books... this should not happen"): books already here are
    // brought up to date behind the page (b.catchUp, never a wait on the page); the progress shows only while a client
    // has no entries here yet
    const quiet = (b.vouchers || []).length > 0;
    const say = t => { if (p) return; if (quiet){ b.catchUp = t; return; } f.busy = b.busy = t; render(); };
    say(todo.length ? "Bringing in " + (todo.length === 1 ? FC.monthLabel(todo[0]) : todo.length + " months") + " from the copy in FinCom's cloud…" : "Bringing in the entries the bridge sent…");
    let changed = false, kept = false;
    try {
      // the days, sixteen at a time (one by one, a year of 365 files took minutes on a new computer; the server answers
      // many at once over one connection)
      const days = {}, want = [].concat(...todo.map(ym => byMonth[ym])), text = {}, seen = {};
      let got = 0, next = 0;
      // next-fix-cloudcopy (staging 18-Dec-2026, Safari: "Could not bring in the cloud copy" on every load since 10-Dec): each
      // worker takes its day BEFORE it waits. Taken after the wait, two workers that both saw one day left took it and the one
      // after it (undefined: "x.day"), whenever the days came from this browser's copy all at once
      const one = async () => { while (next < want.length){ const x = want[next++]; await g(); text[x.day] = await this.day(bk.book, x.day, x.at, seen); days[x.day] = x.at; got++;
        if (got % 10 === 0 || got === want.length) say("Bringing in the books from FinCom's cloud: " + got + " of " + want.length + " days…"); } };
      const pre = fo && await fo.run({b, bk, byMonth, todo, from, to, say, p, co});
      if (pre){ want.forEach(x => { days[x.day] = x.at; }); copy = pre.copy; }
      else await Promise.all(Array.from({length: Math.min(p ? p.dayPar || 1 : 16, want.length)}, one));
      // next-fast-open: a month whose every day is the file read into the books before (a Day Book uploaded again with
      // the same entries) is not read again; when nothing else changed, only the days' new times are kept
      const redo = todo.filter(ym => !byMonth[ym].every(x => seen[x.day] && known[x.day]));
      if (same && !redo.length && !ledNew && !(copy && copy.changes)){
        meta.cloud = Object.assign({}, meta.cloud, {days: Object.assign({}, known, days)});
        if (!(p && p.nosave)) await saveBooks({fromCloud: true}, b); kept = true;
      } else {
        // next-fast-open: everything is read first (the ledgers, each month's entries, the bridge's lines), then put into
        // the books in one go, so a page drawn meanwhile (the books are not covered by a wait any more) never shows them
        // half changed
        let led = pre ? pre.led : null;
        if (ledNew && !led){
          await g();
          // round 44: with each ledger's PAN and GSTIN as the bridge sent them (migration 27), for the returns of an entry
          // the bridge sent; a cloud without them is read as before
          // bridge 2.4.3 (migration 73): with each ledger's TDS settings (nature of payment, special rate, certificates) first
          try { led = await this.restAll("tally_ledgers?select=name,parent,open,pan,gstin,tds_nature,tds_special_rate,tds_ldc&merged_into=is.null&order=name&book_id=eq." + bk.book); }
          catch (e0){
            if (!/tds_|42703|PGRST204|does not exist/i.test(String((e0 && e0.message) || e0))) throw e0;
            try { led = await this.restAll("tally_ledgers?select=name,parent,open,pan,gstin&merged_into=is.null&order=name&book_id=eq." + bk.book); }
            catch (e){ if (!/pan|gstin|42703/i.test(String((e && e.message) || e))) throw e; led = await this.restAll("tally_ledgers?select=name,parent,open&merged_into=is.null&order=name&book_id=eq." + bk.book); }
          }
        }
        const read = [];
        for (const ym of redo){
          const res = pre ? pre.res[ym] : await Books.importDayBook(new Blob(["<ENVELOPE>" + byMonth[ym].map(x => text[x.day] || "").join("") + "</ENVELOPE>"], {type: "text/xml"}));
          const bad = notThisClient((res.meta || {}).gstins, co);
          if (bad.length) throw new Error(panRefusal("The company in the cloud copy", bad, co));
          read.push([ym, res]);
        }
        let rows = null;
        if (copy){
          const redoSet = new Set(redo), held = new Map();
          if (same) (b.vouchers || []).forEach(v => { if (v && v.id && (v.src === "bridge" || !redoSet.has(String(v.date || "").slice(0, 6)))) held.set(v.id, v); });
          read.forEach(([, res]) => (res.vouchers || []).forEach(v => { if (v && v.id) held.set(v.id, v); }));
          await g(); rows = await this.copyRows(b, bk, copy, held);
        }
        if (ledNew){ await g(); await this.groupsInto(b, bk.book); await g(); await this.naturesInto(b, bk.book); }
        if (!same){ b.vouchers = []; b.tb = null; }
        const fromBridge = BookSrc.stash(b);
        if (led){ TallyRead.balances(b, {ledgers: led.map(l => ({name: l.name, parent: l.parent, open: String(l.open), close: ""}))}, from, to); b.tb.src = "copy"; BookSrc.ledgersInto(b, led, bk.ledgersAt); }
        read.forEach(([ym, res]) => {
          const m = TallyRead.months(ym + "01", to).find(z => z.ym === ym) || {from: ym + "01", to: ym + "31"};
          TallyRead.merge(b, res, m.from < from ? from : m.from, m.to);
        });
        BookSrc.restore(b, fromBridge);
        if (copy) this.copyPut(b, bk, copy, rows);
        if (b.tb && String(b.tb.to) < to) b.tb.to = to;
        b.map = Books.mapLedgers(b.vouchers || [], b.map); try { LedMaster.refresh(b); } catch (e){}
        if (!(p && p.nosave)) try { TDSTally.sync(b); } catch (e){}      // bridge 2.4.3: challans, tags, certificates and sections from Tally (src/js/72)
        if (!(p && p.nosave)) try { await g(); await Payroll.into(b, bk.book); Payroll.autoTag(b); Payroll.carry(b); } catch (e){ if (p && p.stop) throw e; }      // bridge 2.4.4: the payroll (src/js/73)
        meta.cloud = {book: bk.book, company: bk.company, ledgersAt: bk.ledgersAt, days: Object.assign({}, known, days), at: new Date().toISOString()};
        meta.at = meta.cloud.at; meta.keep = true; meta.file = "the copy in FinCom's cloud"; meta.from = meta.from && meta.from < from ? meta.from : from; delete meta.fo; delete meta.pre; b.firstOpen = null;
        if (p && p.nosave) changed = true;
        else if (p){ meta.pre = meta.at; changed = true; await g(); await saveBooks({fromCloud: true}, b); }
        else { TallyRead.after(b, "after changes came from the cloud copy"); LK.cache = {}; changed = true; await saveBooks(); }
      }
    } catch (e){ if (p) throw e; this.loadErr = e; try { console.error("[FinCom] cloud copy:", e); if (window.__fincomReport) window.__fincomReport(e, "CloudCopy"); } catch (x){} toast("Could not bring in the cloud copy: " + ((e && e.message) || e)); }
    b.catchUp = "";
    if (!quiet || changed){ f.busy = b.busy = ""; draw(); }
    if (kept && !p && window.PayLoad) await PayLoad.ensure(b, bk.book);
    return changed ? "new" : true;
  },
  // ---------- round 44: the entries the bridge sent by itself, from the cloud copy (tally_vouchers / tally_lines / tally_bills,
  // read as Look up and the ledger checks read them). Every entry is checked when the client is opened (force) or the
  // book changed (next-fast-open: by GUID and AlterID when the books are here, below); in between, only the entries the bridge's lines brought since the last look (tally_recorder_lines'
  // applied_at, the cloud's own clock). Lines and bills are read only for entries new to the books or later than held.
  async copyHeads(b, bk, full){
    const meta = b.meta = b.meta || {}, c = meta.copy && meta.copy.book === bk.book ? meta.copy : null;
    const B = "&book_id=eq." + encodeURIComponent(bk.book);
    // bridge 2.4.2: the GST type columns (migration 72) first; a cloud without them, then without the IRN, read as before
    const read = async (extra) => {
      const cols = [BookSrc.HEADS_FID, BookSrc.HEADS_TDS, BookSrc.HEADS_GST, BookSrc.HEADS, BookSrc.HEADS_OLD];
      for (let i = 0; ; i++){
        try { return await this.restPages("tally_vouchers?select=" + cols[i] + B + extra + "&order=guid.asc"); }
        // review L2: only a missing column (42703, PGRST204, "does not exist") falls back; any other error is the error
        catch (e){ if (i === cols.length - 1 || !(/42703|PGRST204|does not exist/i.test(String((e && e.message) || e) + " " + String((e && e.code) || "")))) throw e; }
      }
    };
    let seen = c ? c.seen || "" : "", heads, checked = false;
    // zoho-books (src/js/74): a Zoho client's copy has no bridge lines to follow; its entries are read again whenever the
    // cloud says its book changed (tally_books.days_at, moved by every read from Zoho)
    if (/^Zoho Books · /.test(String(bk.company || ""))){
      if (!full && c && c.daysAt === (bk.daysAt || "")) return {heads: [], seen, changes: false, daysAt: bk.daysAt || ""};
      full = true;
    }
    // the newest line applied (before reading, so a line applied meanwhile is read again next time, not missed)
    let last = [];
    try { last = await Cloud.api("tally_recorder_lines?select=applied_at&state=eq.applied&applied_at=not.is.null" + B + "&order=applied_at.desc&limit=1") || []; } catch (e){ last = []; }
    // next-fix-applied-empty (Sentry, staging): a last look kept empty or not a time (books opened before the bridge applied
    // a line) is never sent as "applied_at=gt." (the cloud refuses it, and changes were missed): the book is checked from
    // the start, as on opening, and a proper time kept
    const at = t => t && Date.parse(t) ? t : "";
    seen = at(seen);
    const newest = at((last[0] || {}).applied_at) || seen;
    if (c && newest && !seen) full = true;
    const byGuids = (g) => this.headsOf(g, (b.vouchers || []).length, read);
    // next-fast-open (Leads, 20-Oct-2026: 4,414 entries' full heads, 2.8 MB, on every opening): books already here are
    // checked with each entry's GUID, AlterID and deletion; only the entries new, later, deleted, or with Tally's TDS
    // details not here yet are read in full. A cloud without the columns, or a failed read: every head, as before
    if ((full || !c) && c && (b.vouchers || []).length){
      try {
        const thin = await this.restPages("tally_vouchers?select=guid,alter_id,deleted_at,tds_tally_alter_id" + B + "&order=guid.asc");
        const by = BookSrc.index(b.vouchers), list = b.vouchers, alt = x => BookSrc.alt(x);
        heads = await this.headsOf(thin.filter(h => {
          if (!h || !h.guid) return false;
          const v = by.has(h.guid) ? list[by.get(h.guid)] : null;
          if (h.deleted_at) return !!v;
          if (BookSrc.wins(h.alter_id, v)) return true;
          return !!v && !v.tdsx && v.alt != null && v.alt !== "" && h.tds_tally_alter_id != null && h.tds_tally_alter_id !== "" && alt(v.alt) === alt(h.alter_id) && alt(h.tds_tally_alter_id) === alt(h.alter_id);
        }).map(h => String(h.guid)), thin.length, read);
        checked = true;
      } catch (e){ heads = null; }
    }
    if (!heads && (full || !c)){ heads = await read(""); checked = true; }
    else if (!heads){
      if (!newest || newest === seen) return {heads: [], seen, changes: false};
      const ls = await this.restPages("tally_recorder_lines?select=object_guid&state=eq.applied&object_guid=not.is.null" + B + "&applied_at=gt." + encodeURIComponent(seen) + "&order=id.asc");
      heads = await byGuids(Array.from(new Set(ls.map(x => String(x.object_guid)))));
    }
    // changes: a deleted entry held here, a new entry, a later version (a client opened afresh: all of them)
    const by = BookSrc.index(b.vouchers), list = b.vouchers || [];
    const changes = heads.some(h => { if (!h || !h.guid) return false; const v = by.has(h.guid) ? list[by.get(h.guid)] : null;
      return h.deleted_at ? !!v : BookSrc.wins(h.alter_id, v) || !!(v && !v.tdsx && BookSrc.tdsxOf(h) && BookSrc.alt(v.alt) === BookSrc.alt(h.alter_id)); });
    return {heads, seen: newest, changes, daysAt: bk.daysAt || "", fullAt: checked ? new Date().toISOString() : ""};
  },
  // bridge 2.4.3 (migration 73): the natures of payment Tally keeps (their section, rates and thresholds by date); a cloud
  // without the table leaves what is held
  async naturesInto(b, book){
    let rows;
    try { rows = await this.restAll("tally_tds_natures?select=name,guid,categories&book_id=eq." + encodeURIComponent(book) + "&order=name.asc"); } catch (e){ return 0; }
    const o = {};
    (rows || []).forEach(r => { if (r && r.name) o[String(r.name).trim()] = {guid: r.guid, cats: Array.isArray(r.categories) ? r.categories : []}; });
    b.tdsNat = o;
    return Object.keys(o).length;
  },
  // when the entries were last checked in full: now when this read did, else as kept for the same book
  fullAtOf(copy, was, bk){ return (copy && copy.fullAt) || (was && was.book === bk.book ? was.fullAt || "" : ""); },
  async copyInto(b, bk, copy){ return this.copyPut(b, bk, copy, await this.copyRows(b, bk, copy)); },
  // the lines and bills of the entries to take; held (TCloud.load): the entries the books will hold once the months read
  // are put in (guid -> entry), when they are read before anything is put into the books
  async copyRows(b, bk, copy, held){
    const B = "&book_id=eq." + encodeURIComponent(bk.book);
    const need = held ? (copy.heads || []).filter(h => h && h.guid && !h.deleted_at && BookSrc.wins(h.alter_id, held.get(h.guid) || null)).map(h => h.guid) : BookSrc.need(b, copy.heads);
    const got = await this.byChunks(need, async (c) => {
      const g = "&guid=in.(" + c.map(x => encodeURIComponent('"' + x + '"')).join(",") + ")";
      const l = await this.restPages("tally_lines?select=guid,ledger,amount,hsn,rate" + B + g + "&order=guid.asc");
      let bl = []; try { bl = await this.restPages("tally_bills?select=guid,ledger,name,type,amount,credit_days" + B + g + "&order=guid.asc"); } catch (e){}
      return {l, bl};
    });
    return {lines: [].concat(...got.map(x => x.l)), bills: [].concat(...got.map(x => x.bl))};
  },
  copyPut(b, bk, copy, rows){
    const n = BookSrc.apply(b, copy.heads, rows.lines, rows.bills);
    const meta = b.meta = b.meta || {};
    meta.copy = {book: bk.book, seen: copy.seen || "", at: new Date().toISOString(), daysAt: copy.daysAt || "", fullAt: this.fullAtOf(copy, meta.copy, bk)};
    return n;
  },
  // server-books: opening a client on any computer brings its books in from the cloud copy, with no button and no upload
  // (this browser keeps a copy of each day, so only the days that changed are fetched). Then MIS and the audit are
  // worked out again from what came in.
  // o.full: every entry checked again (a job of the server finished), not only what the bridge's lines say changed
  opens: 0,
  async openLoad(cid, o){ this.opens++; try { return await this.openLoad1(cid, o); } finally { this.opens--; } },
  async openLoad1(cid, o){
    if (!this.on() || S.coId !== cid) return false;
    if (S.books && S.books.cid === cid && booksPlaceholder(S.books)) return false;     // (next-fix-books-opening) as loadNow
    const f = LK.fr();
    if (f.busy) return false;
    f.cat = Date.now();
    let r = false;
    const b = S.books, empty = b && b.cid === cid && !(b.vouchers || []).length;
    // the lines this opening shows (each cleared at its end, whatever it says: "Handing the day book to FinCom’s server
    // (100%)…" stayed, and held Look up and the day's audit, review of 8869affa5)
    const mine = new Set(), say = t => { mine.add(t); f.busy = b.busy = t; render(); };
    if (empty) say("Looking for the books in FinCom's cloud…");
    // a day book chosen on this computer that has not reached the cloud yet goes first
    try { if (await TCloudUp.retry(cid, t => { if (S.books && S.books.cid === cid){ mine.add(t); f.busy = S.books.busy = t; render(); } })) this.st[cid] = {}; } catch (e){}
    try { await this.status(cid, true); if (this.has(cid) && S.books && S.books.cid === cid){ if (empty) f.busy = ""; r = await this.load(true, !(o && o.full)); } } catch (e){}
    const ours = t => !!t && (mine.has(t) || /FinCom.s cloud/.test(t));
    let cl = false;
    if (ours(f.busy)){ f.busy = ""; cl = true; }
    if (S.books && S.books.cid === cid && ours(S.books.busy)){ S.books.busy = ""; cl = true; }
    if (cl) render();
    if (r === "new" && S.books && S.books.cid === cid) this.rework(S.books);
    // how long until every entry was in (said on the books' first line, with the time to open)
    if (S.books && S.books.cid === cid && S.books.openAt){ S.books.readyMs = Date.now() - S.books.openAt; render(); }
    return r;
  },
  rework(b){
    try {
      const last = b.mis && b.mis.last;
      const how = "after the books came in from the cloud copy";
      // next-fix-hang (FINCOM-APP-STAGING-H/-G, staging 9-11 Nov 2026: the page held 9.5 s in a timer, on any screen of a
      // linked client): the year's MIS was worked out here at once (1.2-1.7 s on 51,758 made-up entries, about 4x that on
      // an office PC) though TallyRead.after has just marked it out of date, and the MIS tab works it out again behind
      // the page when it is shown (app/src/lib/catchSoon.js): done twice, the first time holding the page. Marked out of
      // date: left to the tab. tests/run_hang_gst_year.py
      if ((b.stale || {}).mis){ /* the MIS tab works it out when shown */ }
      // next-cloud-mis: from the cloud's figures when they fit these books (MIS.cloudGo: else worked out here, as before)
      else if (last && last.from && last.to){
        // (worked out here: in steps behind the page, MIS.runSoon, next-fix-mis-rework)
        // (not when another run was asked for while the cloud's answer was awaited: MIS.asked)
        const k = MIS.asked, go = () => { if (MIS.asked === k) MIS.runSoon(b, {from: last.from, to: last.to, how}); };
        if (MIS.cloudOk(b) && window.loadPart) window.loadPart("mis", true).then(() => MIS.cloudGo(last.from, last.to, how, go)).catch(go);
        else go();
      } else MIS.maybeRun();
      Audit.maybeRun(); saveBooks(); render();
    } catch (e){}
  },
  // ---------- Settings: computers and companies
  // speed round: the page's reads in three paces. o.auto (the page by itself, every 5 minutes while seen): the computers,
  // companies, stops, alerts and books' states; the releases, the rollback, the prefs, the member links, the self-checks
  // and the computers' apart columns once a page open (paneOpen) and on demand. No o (a person's Refresh, Check again, or
  // after an action here): all of it. Between, the computers' beats come from TLight's 30-second read (paneDevs) and the
  // beat channel
  paneOpen(){ const p = this.pane; p.onceAt = 0; if (!p.busy){ p.at = 0; this.paneTick(); } },
  paneTick(){
    if (!this.on() || !pollOk()) return;
    if (typeof TLight === "object") TLight.refresh();
    const p = this.pane;
    if (!p.busy && (p.devices === null || Date.now() - (p.at || 0) >= SLOW_MS)){ p.at = Date.now(); setTimeout(() => this.refreshPane({auto: true}), 0); }
  },
  paneDevs(devs){
    const p = this.pane;
    if (!Array.isArray(p.devices) || !Array.isArray(devs)) return;
    const by = new Map(p.devices.map(d => [d.id, d]));
    devs.forEach(d => { const x = d && by.get(d.id); if (x) ["name", "last_seen", "info", "revoked"].forEach(k => { if (k in d) x[k] = d[k]; }); else if (d && !d.revoked) p.at = 0; });
  },
  paneShown(){ const p = this.pane; if (p.devices && !p.busy && Date.now() - (p.at || 0) >= SLOW_MS && document.querySelector("#app [data-tco-list], #app [data-pc-line]")){ p.at = Date.now(); this.refreshPane({auto: true}); } },
  // next-speed-redraw: a re-read the page makes by itself (o.auto: every few minutes; o.soon: the first-link watcher's
  // 5 s look) is drawn with the background's drawing (soonRender, src/js/01); a click's (Refresh, Check again) at once
  // next-fix-pagespeed: the page's own looks (auto, soon) asked while a read goes on wait for it (the Tally page's first
  // read and every link's check came together: each ask twice). Any other ask (Link, Revoke, Check again, a save) never
  // takes a read that began before it: it waits for the next one, which begins after the one going on (shared by all
  // that ask meanwhile), so what it saved is in it
  async refreshPane(o){
    const p = this.pane, bg = !!(o && (o.auto || o.soon)), was = p.run;
    let r = p.next || (bg && was && (was.once || o.auto && p.onceAt) ? was : null);
    if (r){ if (!bg){ r.o = o; r.once = 1; } }
    else {
      r = p.next = {o, once: !(o && o.auto) || !p.onceAt};
      r.p = (was ? was.p.catch(() => {}) : Promise.resolve()).then(() => { p.next = null; p.run = r; return this.readPane(r.o); }).finally(() => { if (p.run === r) p.run = null; });
    }
    await r.p;
  },
  async readPane(o){
    const bg = !!(o && (o.auto || o.soon)), draw = () => { if (bg) soonRender(); else render(); };
    const p = this.pane; p.busy = "Loading…"; draw();
    const once = !(o && o.auto) || !p.onceAt;
    try {
      // main_bridge from migration-22 on; without it, the list as before
      // created_by: the member whose page made the computer key (the owner's rule of 05-Oct-2026: their own bridge)
      const cols = "id,name,created_at,created_by,last_seen,version,info,revoked";
      // round 15 (F3): the posting settings an owner saved for the computer (migration 43: post_only, post_batch_bills,
      // post_batch_bank, post_settings_at, post_settings_by); without the columns the page says they are not available
      const PS = ",post_only,post_batch_bills,post_batch_bank,post_settings_at,post_settings_by", noPS = m => /post_only|post_batch|post_settings/.test(m);
      const read = extra => Cloud.api("tally_devices?select=" + cols + extra + "&order=created_at.desc");
      const was = new Map((p.devices || []).map(d => [d.id, d]));
      p.devices = await read(",main_bridge" + PS).then(r => { p.noPostSettings = false; return r; }).catch(e => {
        const m = String(e && e.message);
        if (noPS(m)){ p.noPostSettings = true; return read(",main_bridge").catch(e2 => { if (/main_bridge/.test(String(e2 && e2.message))){ p.noMain = true; return read(""); } throw e2; }); }
        if (/main_bridge/.test(m)){ p.noMain = true; return read(PS).then(r => { p.noPostSettings = false; return r; }).catch(e2 => { if (noPS(String(e2 && e2.message))){ p.noPostSettings = true; return read(""); } throw e2; }); }
        throw e; });
      this.seeDevs(p.devices);
      // round 19: "Trial tools on this computer" (migration 46: tally_devices.trial_tools), read apart so a cloud without
      // the column (42703) keeps the rest of the page; the line then says it is not available yet
      // (speed round: these two, and the prefs, links, releases, rollback and self-checks below, once a page open; between,
      // as read last time)
      if (!once) (p.devices || []).forEach(d => { const w = was.get(d.id); if (w) ["trial_tools", "recorder_source"].forEach(k => { if (k in w) d[k] = w[k]; }); });
      if (once) try {
        const tt = [].concat(await Cloud.api("tally_devices?select=id,trial_tools") || []), by = new Map(tt.map(x => [x.id, x.trial_tools]));
        (p.devices || []).forEach(d => { if (by.has(d.id)) d.trial_tools = by.get(d.id) === true; });
        p.noTrialTools = false;
      } catch (e){ p.noTrialTools = /trial_tools|42703/.test(String(e && e.message)); }
      // round 20 (d.3): where a computer's changes come from (migration 47: tally_devices.recorder_source, addon |
      // alterid | both, default addon), read apart: without the column nothing is shown
      if (once) try {
        const rs = [].concat(await Cloud.api("tally_devices?select=id,recorder_source") || []), by = new Map(rs.map(x => [x.id, x.recorder_source]));
        (p.devices || []).forEach(d => { if (by.has(d.id)) d.recorder_source = by.get(d.id) || "addon"; });
        p.noRecorderSource = false;
      } catch (e){ p.noRecorderSource = true; }
      // FinCom Bridge 2.3.0 (migration 54): "Changes only" per bridge, and the bridge each member posts through; without
      // the tables (an older cloud) neither is shown and postings go as before
      if (once) try {
        p.prefs = [].concat(await Cloud.api("tally_bridge_prefs?select=device_id,bridge_id,changes_only") || []);
        p.links = [].concat(await Cloud.api("tally_member_bridges?select=user_id,device_id,bridge_id") || []);
        p.noTarget = false;
      } catch (e){ p.prefs = []; p.links = []; p.noTarget = true; }
      await this.loadBridgeAlerts();
      p.companies = await this.restAll("tally_companies?select=company,client_id,device_id,gstin,last_seen,linked_at,linked_by&order=company.asc");
      // next-fix-clientremove: the firm's removed clients (a company still linked to one is free; clientRemoved)
      try { this.removed = new Set([].concat(await Cloud.api("clients?select=id&deleted=is.true") || []).map(r => String(r && r.id || "")).filter(Boolean)); } catch (e){ /* kept as read before */ }
      // migration-35: the stops and resumes from FinCom with who and when (round 4, item 24: the latest 300 rows; the
      // standing stops and the latest resume a computer are taken out here), and the bridge versions on trial, approved
      // or withdrawn (members may read both); without the migration, none (the lines still show what each heartbeat says)
      try {
        const all = [].concat(await Cloud.api("tally_read_stops?select=id,device_id,action,reason,stopped_at,stopped_by,cleared_at,cleared_by&order=id.desc&limit=300") || []);
        p.stops = all.filter(x => x.action !== "resume" && !x.cleared_at); p.resumes = resumeRows(all); p.noControl = false;
      } catch (e){ p.stops = []; p.resumes = {}; p.noControl = true; }
      if (once){
      const relCols = "version,pilot_device,pilot_started_at,pilot_by,pilot_seen_at,pilot_self_stop,approved_at,approved_by";
      // migration 54: held_* (an owner's hold of a version) and the rollback standing (tally_bridge_rollbacks); without them
      // (an older cloud) the page offers neither
      try { p.releases = [].concat(await Cloud.api("tally_bridge_releases?select=" + relCols + ",withdrawn_at,withdrawn_by,withdrawn_why,held_at,held_by,held_why&order=pilot_started_at.desc") || []); p.noWithdraw = false; p.noHold = false; }
      catch (e){ p.noHold = true; try { p.releases = [].concat(await Cloud.api("tally_bridge_releases?select=" + relCols + ",withdrawn_at,withdrawn_by,withdrawn_why&order=pilot_started_at.desc") || []); p.noWithdraw = false; }
      catch (e){
        // migration 37 not applied: no withdrawal columns yet (the page says FinCom's cloud is not ready for a withdrawal)
        if (/withdrawn|42703/i.test(String(e && e.message))){ p.noWithdraw = true; try { p.releases = [].concat(await Cloud.api("tally_bridge_releases?select=" + relCols + "&order=pilot_started_at.desc") || []); } catch (e2){ p.releases = []; } }
        else p.releases = [];
      } }
      try { p.rollback = ([].concat(await Cloud.api("tally_bridge_rollbacks?select=version,why,set_by,set_at&cleared_at=is.null&order=set_at.desc&limit=1") || []))[0] || null; p.noRollback = false; }
      catch (e){ p.rollback = null; p.noRollback = true; }
      }
      // migration-37 (item 10): each book's reading state (needs_baseline: since when, why; cleared by whom, with the note)
      // and the books, to list them under their computer. Not readable (an older cloud, no select for members): nothing shown
      try { p.cursors = [].concat(await Cloud.api("tally_sync_cursor?select=book_id,state,state_why,state_at,cleared_at,cleared_by,cleared_note") || []); p.noBaselineClear = false; }
      catch (e){
        if (/cleared_note|cleared_by|cleared_at|42703/i.test(String(e && e.message))){ p.noBaselineClear = true; try { p.cursors = [].concat(await Cloud.api("tally_sync_cursor?select=book_id,state,state_why,state_at") || []); } catch (e2){ p.cursors = null; } }
        else p.cursors = null;
      }
      try { p.books = p.cursors && p.cursors.length ? [].concat(await this.restAll("tally_books?select=book_id,client_id,company&order=company.asc") || []) : []; } catch (e){ p.books = []; }
      // next release (item e, migration 65): the nightly self-check of each company, the firm's latest 300 (tally_selfchecks,
      // as row security gives them); a cloud without the table: none, and nothing said
      if (once) try { p.selfchecks = [].concat(await Cloud.api("tally_selfchecks?select=id,book_id,device_id,bridge,company,ran_at,night,result,words,still_missing,fetched,copy_ok&order=ran_at.desc&limit=300") || []); p.noSelfChecks = false; }
      catch (e){ p.selfchecks = []; p.noSelfChecks = true; }
      p.err = ""; p.at = Date.now(); if (once) p.onceAt = p.at;
      linkByGstin(p.companies);
    } catch (e){ p.err = /tally_devices|does not exist|schema cache/i.test(String(e && e.message)) ? "The cloud copy is not set up in this database yet." : (e && e.message) || String(e); }
    p.busy = ""; draw();
  },
  // 02-Oct-2026: every bridge heard from on the firm's computers (tally_devices.info.bridges, kept by tally-ingest from
  // each heartbeat): computer, Windows user, version, test or main, last seen, Tally and the companies open. A bridge
  // 2.0.0 in test mode sent no name of its own: it is shown from info.shadow, to be updated before it can be made main.
  bridgesHeard(){
    const now = Date.now(), rows = [];
    (this.pane.devices || []).filter(d => !d.revoked).forEach(d => {
      const info = d.info || {}, br = info.bridges || {}, main = d.main_bridge || "";
      const beat = info.beat || {}, wu = (x) => String((x && x.user) || "").trim().toLowerCase();
      Object.keys(br).forEach(id => { const b = br[id] || {}, isMain = main ? id === main : b.mode === "main";
        // 2.1.5: its requests to Tally (last, longest today, over 20 s) and whether it stopped reading: its own entry,
        // else the computer's beat when it is the main bridge
        const mine = (k) => b[k] !== undefined ? b[k] : isMain ? beat[k] : undefined;
        // 2.3.0: its own port, its Tally's port and data folder, and the owner's "Changes only"
        const co = this.isChangesOnly(d.id, id);
        // the owner's rule of 05-Oct-2026 (migration 54's tally_bridge_may_post): the main bridge chosen stops only the other
        // bridges of its own Windows user; another user's main bridge on a shared key stops nobody
        const coOn = co === null ? !!b.changesOnly : co;
        const mayPost = !coOn && (main && br[main] && wu(br[main]) === wu(b) ? id === main : b.mode !== "test");
        rows.push({device: d, id, computer: b.computer || info.computer || d.name, user: b.user || "", version: b.version || "", runMode: b.runMode || "",
          port: b.port || null, tallyPort: b.tallyPort || (isMain && beat.tallyPort) || null, dataFolder: b.dataFolder || (isMain && beat.dataFolder) || "", changesOnly: co === null ? !!b.changesOnly : co,
          main: isMain, mayPost, at: b.at, tally: b.tallyState || (b.tally ? "open" : "closed"), open: b.open || [], go: id !== "v1",
          reqs: mine("reqs") || null, readStopped: mine("readStopped") || null, paused: !!mine("paused"), readStop: info.readStop || null,
          // bridge 2.3.1: a request not answered in time and when it tries again by itself ({words, at, next, tries})
          tallyRetry: mine("tallyRetry") || null,
          // bridge 2.3.2: the companies whose entries it no longer asks Tally for (over 2 s to find one), as tally-ingest keeps
          // them on its own entry ({bodies: {company: {off, seconds, at, why}}}); shown only for a 2.3.2 bridge or later
          recorderOff: b.recorderOff || null,
          // next-fix-payroll-flow: what this bridge says it takes beyond the usual (e.g. "payrollEmployees": a payroll
          // employee created in Tally), as its heartbeat names them; none before
          caps: Array.isArray(b.caps) ? b.caps.map(String) : [],
          // bridge 2.5.27: names in Tally that carry a hidden character ([company, kind, shown, exact]), for the warning
          hiddenNames: Array.isArray(b.hiddenNames) ? b.hiddenNames : []}); });
      if (!br.v1 && info.beat) rows.push({device: d, id: "v1", computer: info.computer || d.name, user: info.user || "", version: info.beat.version || d.version || "",
        main: !main, at: info.beat.at, tally: info.beat.tallyState || (info.beat.tally ? "open" : "closed"), open: info.beat.open || [], go: false});
      if (info.shadow && !Object.keys(br).some(id => id !== "v1")) rows.push({device: d, id: "", computer: info.computer || d.name, user: info.user || "", version: info.shadow.version || "",
        main: false, at: info.shadow.at, tally: info.shadow.tally ? "open" : "closed", open: info.shadow.open || [], go: true, old: true});
    });
    rows.forEach(r => { r.online = !!r.at && now - Date.parse(r.at) < 3 * 60000; r.read = this.readState(r); });
    return rows.sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
  },
  // ---------- FinCom Bridge 2.3.0: one bridge for each Windows user on a shared server (migration 54)
  // the owner's "Changes only" for a bridge (tally_bridge_prefs): true / false, null when nothing is set
  isChangesOnly(devId, id){ const x = (this.pane.prefs || []).find(q => q.device_id === devId && q.bridge_id === id); return x ? x.changes_only === true : null; },
  // a bridge in words: "Computer 2 · Windows login 3 · <company>" (the company given, else those open there; this person's own
  // login "your login"); more: with when it was last heard and its version, so an owner choosing between the bridges of one
  // server can tell them apart. Never the computer's name, a Windows login or a data folder: next-fix-no-names
  bridgeWords(r, company, more){
    if (!r) return "";
    const lg = r.user ? PcName.login(r.device.id, r.user) : "";
    return [pcCap(tallyPcLabel(r.device)), lg, company || (r.open || []).join(", "), more && r.at ? "heard " + tallyHm(r.at) : "", more && r.version ? "Bridge " + r.version : ""].filter(Boolean).join(" \u00b7 ");
  },
  // the signed-in member
  me(){ return typeof Cloud === "object" && Cloud.sess ? ((Cloud.sess() || {}).user_id || "") : ""; },
  // the bridge the signed-in member is linked to (by an owner, or by themselves); "" when none
  myBridge(){
    const me = this.me();
    const l = me && (this.pane.links || []).find(x => x.user_id === me && x.bridge_id);
    return l ? l.bridge_id : "";
  },
  // bridge 2.5.16: the local port the member's own bridge said in its last beat (0 when not known): the page tries it
  // before looking through 9100-9199 (the bridge still proves itself there)
  myBridgePort(){
    const id = this.myBridge(); if (!id) return 0;
    const r = this.bridgesHeard().find(x => x.id === id && x.online);
    const p = r ? Number(r.port) || 0 : 0;
    return p >= 9100 && p <= 9199 ? p : 0;
  },
  // the members linked to a bridge
  linkedTo(r){ return (this.pane.links || []).filter(x => x.bridge_id && x.bridge_id === r.id && x.device_id === r.device.id).map(x => x.user_id); },
  // the owner's rule of 05-Oct-2026 (migration 54's tally_bridge_is_own): a member's own bridge is the one they are linked
  // to, or one on a computer key they made on which every bridge is of one Windows user
  isOwn(r){
    const me = this.me();
    if (!me || !r || !r.device) return false;
    if ((this.pane.links || []).some(x => x.user_id === me && x.bridge_id === r.id && x.device_id === r.device.id)) return true;
    if (r.device.created_by !== me) return false;
    const u = (x) => String((x && x.user) || "").trim().toLowerCase(), br = (r.device.info && r.device.info.bridges) || {};
    return Object.keys(br).every(k => u(br[k]) === u(r));
  },
  // next-fix-no-names: the computers' beats as read: their sentences lose other people's logins (PcName.deep)
  seeDevs(l){ (l || []).forEach(d => d && PcName.deep(d.info)); return l; },
  // this browser's own FinCom Bridge (paired here, proved within the last 10 minutes), as a line FinCom has heard from; null
  localRow(){
    if (typeof Bridge !== "object" || !Bridge.cfg) return null;
    const c = Bridge.cfg() || {}, u = String(c.url || "").replace(/\/+$/, ""), at = (Bridge.proven || {})[u];
    if (!c.key || !c.bridgeId || !at || Date.now() - at > 600000) return null;
    return this.bridgesHeard().find(r => r.go && !r.old && r.id === c.bridgeId) || null;
  },
  // the client's Tally company (its link in FinCom's cloud, else the one it may post to)
  companyOf(cid){
    const c = (this.pane.companies || []).find(x => x.client_id === cid && x.company), co = typeof S === "object" && S.companies ? S.companies[cid] : null;
    return (c && c.company) || (co && (co.postTo || co.tallyName)) || "";
  },
  hasOpen(r, company){ const n = (x) => String(x || "").trim().replace(/\s+/g, " ").toLowerCase(); return !company || (r.open || []).some(o => n(o) === n(company)); },
  // the bridges a posting may be sent through: FinCom Bridge 2.x, allowed to post (the main bridge among its own Windows
  // user's on its computer, not changes only)
  postTargets(){ return this.bridgesHeard().filter(r => r.go && !r.old && r.id && r.mayPost); },
  // the bridge a posting of this client goes through: the one an owner picked on the Post screen, else the POSTER'S OWN
  // (the owner's rule of 05-Oct-2026, as migration 54 decides it): the linked one (when it may post, and has the company
  // open or no other of theirs has), else the newest of theirs that may post with the company open, else this browser's
  // own proven bridge (not linked to another member); "" for none: the cloud then says what to do, and never routes into
  // another person's Tally
  postTargetFor(cid){
    if (this.pane.noTarget) return "";
    const t = this.postTargets(), pick = (S.postTarget || {})[cid], company = this.companyOf(cid);
    const own = t.filter(r => this.isOwn(r) && this.hasOpen(r, company)).sort((a, b) => String(b.at || "").localeCompare(String(a.at || "")));
    // next-fix-bridge-rekey (staging 14-Dec-2026: one login's bridge on four computer keys, three silent for hours, all still
    // listing the company open): a pick or a link silent for over 3 minutes gives way to a live bridge of the SAME Windows
    // login on the SAME computer with the company open (the newest heard), never another login's; with none, as before
    const lc = (v) => String(v || "").trim().toLowerCase(), sameLogin = (a, b) => !!lc(a.user) && lc(a.user) === lc(b.user) && lc(a.computer) === lc(b.computer);
    const liveFor = (r) => (r && !r.online && own.find(x => x.online && x.id !== r.id && sameLogin(x, r))) || null;
    const pr = pick && t.find(r => r.id === pick), pl = liveFor(pr);
    if (pr) return pl ? pl.id : pick;
    const mine = this.myBridge(), linked = mine && t.find(r => r.id === mine), ll = liveFor(linked);
    if (ll) return ll.id;
    if (linked && (this.hasOpen(linked, company) || !own.length)) return linked.id;
    if (own.length) return own[0].id;
    const loc = this.localRow(), me = this.me();
    // final review M3: this browser's own proven bridge counts as the member's only on a computer key the member made (an
    // owner may post through any); on another's key it first gets a key of its own (autoOwn)
    if (loc && t.some(r => r.id === loc.id) && this.hasOpen(loc, company) && !this.linkedTo(loc).some(u => u !== me) && this.mayLinkSelf(loc)) return loc.id;
    return "";
  },
  // final review M3: a member links HIMSELF only to a bridge on a computer key he made (migration 54); an owner links anyone
  mayLinkSelf(r){ return !!(r && r.device && ((typeof postOwner === "function" && postOwner()) || r.device.created_by === this.me())); },
  // a posting through this browser's own bridge, not yet linked to the member: linked first (so the cloud knows it is theirs)
  async linkIfLocal(target){
    const loc = this.localRow(), me = this.me();
    if (!loc || loc.id !== target || !me || this.isOwn(loc) || !this.mayLinkSelf(loc)) return;
    await this.rpc("tally_member_bridge_link", {p_user: me, p_device: loc.device.id, p_bridge: loc.id});
    this.pane.links = (this.pane.links || []).filter(x => x.user_id !== me).concat([{user_id: me, device_id: loc.device.id, bridge_id: loc.id}]);
  },
  // the bridge's line that will post a client's entries: the target's; none (null) when the poster has no bridge of their
  // own for it (an older cloud without migration 54: the main bridge of the computer keeping the company, as before)
  postThrough(co){
    const rows = this.bridgesHeard(), id = co ? this.postTargetFor(co.id) : "";
    if (id) return rows.find(r => r.id === id) || null;
    if (!this.pane.noTarget) return null;
    const c = co && (this.pane.companies || []).find(x => x.client_id === co.id && x.device_id), devId = c && c.device_id;
    return rows.find(r => r.go && !r.old && r.main && !r.changesOnly && (!devId || r.device.id === devId)) || null;
  },
  // why the poster has no bridge of their own for a company, and what to do (migration 54's tally_post_own_words)
  noTargetWords(company){
    // (audit 22-Nov-2026, tally-pages 10: no computer's name or Windows login in these words)
    const own = this.bridgesHeard().filter(r => r.go && !r.old && r.id && this.isOwn(r));
    const head = "Nobody can post into " + company + " from your sign-in just now: ";
    // (fix round 2 of the check round, causes 1: the browser may not reach its own bridge: that one cause, never Install)
    if (typeof Bridge === "object" && Bridge.leaveOff && Bridge.leaveOff()) return Bridge.say(null, "");
    if (!own.length) return head + "FinCom has not heard from a FinCom Bridge of yours. Install FinCom Bridge on the computer where you use Tally, as your own Windows user (\u201cJust for me\u201d), and connect it to FinCom; then open " + company + " in Tally there and post again.";
    const has = own.filter(r => this.hasOpen(r, company));
    if (has.length) return head + "your FinCom Bridge has it open but is set to Changes only or only reads Tally. Ask the firm\u2019s owner to switch Changes only off for it (Tally page), then post again.";
    return head + "your FinCom Bridge does not have " + company + " open in Tally. Open " + company + " in Tally on the Tally computer, then post again.";
  },
  // the owner's condition (Fix 2): a computer key refused a bridge id: ONE alert per (id, computer) for the owners, until
  // read or until the identity is released (tally_bridge_alerts, migration 54); none on an older cloud
  async loadBridgeAlerts(){
    const p = this.pane;
    p.bridgeAlertsAt = Date.now();
    // (an older cloud without owner_device_id: read without it, never nothing)
    const q = c => Cloud.api("tally_bridge_alerts?select=id,bridge_id,device_id," + c + "tried_computer,tried_user,words,at,last_at,read_at&cleared_at=is.null&order=at.desc&limit=50");
    try { p.bridgeAlerts = [].concat(await q("owner_device_id,").catch(e => /owner_device_id/.test(String(e && e.message)) ? q("") : Promise.reject(e)) || []); }
    catch (e){ p.bridgeAlerts = []; }
  },
  async bridgeAlertRead(x){
    try { await this.rpc("tally_bridge_alert_read", {p_id: x.id}); x.read_at = new Date().toISOString(); } catch (e){ toast((e && e.message) || String(e)); }
    render();
  },
  // the reading state of a bridge's computer (plan item 14): {state: reading | paused | retrying | fincomstop | offline,
  // text, reason}. A stop from FinCom still standing (tally_read_stops, for this computer or for all of them, or the
  // computer's info.readStop) wins over what the bridge last said, then paused. Bridge 2.3.1 (the owner's last change)
  // never stops reading by itself: a request not answered in time is tried again by itself, said in plain words
  // ("Tally did not answer in time at 12:14; trying again by itself at 12:15"). A bridge before 2.3.1 that stopped by
  // itself is said the same way, with no Resume: 2.3.1 clears such a stop when it starts.
  readState(r){
    if (!r.online) return {state: "offline", text: "Offline" + (r.at ? " since " + fmtDateTime(r.at) : "")};
    const st = this.stopFor(r.device.id), rs = r.readStopped || {};
    if (st) return {state: "fincomstop", text: "Reading stopped from FinCom: " + (st.reason || "no reason given"), reason: st.reason || ""};
    if (rs.by === "fincom") return {state: "fincomstop", text: "Reading stopped from FinCom: " + (rs.reason || "no reason given"), reason: rs.reason || ""};
    if (r.paused) return {state: "paused", text: "Paused"};
    const tr = r.tallyRetry || {};
    if (tr.words) return {state: "retrying", text: String(tr.words), reason: ""};
    if (rs.by === "self") return {state: "retrying", text: "Tally did not answer in time" + (rs.at ? " at " + tallyHm(rs.at) : "") +
      "; reading starts again by itself once FinCom Bridge 2.3.1 is on that computer (it tries again by itself)", reason: rs.reason || ""};
    return {state: "reading", text: "Reading"};
  },
  // the stop from FinCom standing for a computer: the one for all computers ({device_id: null}), else its own; with no
  // list (before migration-35, or not read yet) the computer's info.readStop
  stopFor(devId){
    const list = this.pane.stops;
    if (Array.isArray(list) && !this.pane.noControl){
      const all = list.find(s => !s.device_id && !s.cleared_at), own = list.find(s => s.device_id === devId && !s.cleared_at);
      return all || own || null;
    }
    const d = (this.pane.devices || []).find(x => x.id === devId), rs = d && d.info && d.info.readStop;
    return rs ? {device_id: devId, reason: rs.reason || ""} : null;
  },
  stoppedAll(){ return Array.isArray(this.pane.stops) && !this.pane.noControl && this.pane.stops.some(s => !s.device_id && !s.cleared_at); },
  // the latest resume that holds for a computer (its own, or one for all computers, whichever is later): {by, at}, or null
  resumeFor(devId){
    const r = this.pane.resumes || {}, own = r[devId], all = r.all;
    if (own && all) return String(own.at || "") >= String(all.at || "") ? own : all;
    return own || all || null;
  },
  // item 10: the books of a computer's companies whose reading needs a fresh baseline (tally_sync_cursor.state), and the
  // ones cleared in the last week (who, when, the note): [{book, company, cur}]
  baselines(devId){
    const p = this.pane;
    if (!Array.isArray(p.cursors) || !p.cursors.length) return [];
    const cos = (p.companies || []).filter(c => c.device_id === devId), week = Date.now() - 7 * 86400000, out = [];
    (p.books || []).forEach(b => {
      if (!cos.some(c => c.company === b.company && (!c.client_id || !b.client_id || String(c.client_id) === String(b.client_id)))) return;
      const cur = p.cursors.find(x => x.book_id === b.book_id);
      if (!cur) return;
      if (cur.state === "needs_baseline" || (cur.cleared_at && Date.parse(cur.cleared_at) > week)) out.push({book: b.book_id, company: b.company, cur});
    });
    return out;
  },
  // next release (item e): under a computer, each of its companies' latest nightly self-check (tally_selfchecks):
  // [{book, company, row, old}], old when it ran more than two nights ago (Tally closed at night, or the bridge off). On a
  // shared computer key (2.3.0, one bridge per Windows user) each bridge's line shows the checks that bridge made
  selfChecks(devId, bridgeId){
    const rows = Array.isArray(this.pane.selfchecks) ? this.pane.selfchecks : [], seen = new Set(), out = [];
    rows.filter(r => r && r.device_id === devId && (!bridgeId || !r.bridge || r.bridge === bridgeId)).sort((a, b) => String(b.ran_at || "").localeCompare(String(a.ran_at || ""))).forEach(r => {
      const k = r.book_id || r.company || "";
      if (!k || seen.has(k)) return;
      seen.add(k);
      out.push({book: r.book_id || "", company: String(r.company || ""), row: r, old: !!r.ran_at && Date.now() - Date.parse(r.ran_at) > 2 * 86400000});
    });
    return out.sort((a, b) => a.company.localeCompare(b.company));
  },
  // a request's line: "vouchers 1.2 s at 15:34"
  reqSay(q){ if (!q || !q.kind) return ""; const ms = Number(q.ms) || 0; return q.kind + " " + (ms < 1000 ? ms + " ms" : (ms / 1000).toFixed(1) + " s") + (q.at ? " at " + tallyHm(q.at) : ""); },
  // Stop reading / Resume reading / a pilot / approval (owners; the cloud checks it again): migration-35's RPCs. What
  // was done, or the refusal in plain words, is kept for the page (pane.ctl)
  async control(fn, args, done){
    const p = this.pane; p.ctl = {busy: true}; render();
    try {
      const r = await this.rpc(fn, args);
      if (r && r.ok === false) throw new Error(r.error || "It was not done.");
      p.ctl = {ok: done};
      toast(done);
    } catch (e){
      const m = String((e && e.message) || e), missing = /PGRST202|Could not find the function|schema cache|does not exist|\b404\b/i.test(m);
      const mig = {tally_bridge_changes_only: 54, tally_member_bridge_link: 54, tally_bridge_reset: 54, tally_release_withdraw: 37, tally_baseline_clear: 37, tally_device_post_settings: 43, tally_device_trial_tools: 46, tally_device_recorder_source: 47}[fn] || 35;
      p.ctl = {err: missing && fn === "tally_device_post_settings" ? "Posting settings are not available until migration 43 runs."
        : missing && fn === "tally_device_trial_tools" ? "Trial tools on this computer: not available until migration 46 runs."
        : missing && fn === "tally_device_recorder_source" ? "Changes come from: not available until migration 47 runs."
        : missing ? "FinCom\u2019s cloud is not ready for this yet (migration " + mig + " is not applied)."
        : m.replace(/^ERROR:\s*/i, "").replace(/^./, c => c.toUpperCase())};
    }
    await this.refreshPane();
  },
  // (audit 22-Nov-2026: changesOnly, releaseIdentity, linkMember, postSettings, trialTools and recorderSource, called
  // by the Tally page only, are app/src/lib/tallyActs.js's, to keep legacy.js within its budget)
  async readStop(r){
    const all = !r, where = all ? "every computer" : "the Tally computer";
    const a = await askConfirm({title: all ? "Stop reading Tally on all computers?" : "Stop reading Tally on the Tally computer?", ok: "Stop reading",
      body: "<p>FinCom Bridge on " + esc(where) + " stops reading Tally at its next heartbeat (within 30 seconds). Posting to Tally goes on. Reading starts again only when an owner presses Resume reading.</p>" +
        '<div class="bk-form one"><label><span>Why (shown on the Tally page and by the bridge)</span><input id="readStopWhy" maxlength="300" placeholder="Stopped from FinCom"></label></div>',
      read: () => ({why: ((document.getElementById("readStopWhy") || {}).value || "").trim()})});
    if (!a || !a.ok) return;
    await this.control("tally_read_stop", {p_device: all ? null : r.device.id, p_reason: (a.data && a.data.why) || ""}, "Reading stopped on " + where + "; it stops within 30 seconds.");
  },
  async readResume(r){
    await this.control("tally_read_resume", {p_device: r ? r.device.id : null}, "Reading resumes on " + (r ? "the Tally computer" : "every computer") + " within 30 seconds.");
  },
  // the owner's actions on the release, a book's baseline, the main bridge and an install log: app/src/lib/tallyActs.js
  // (next-fast-open: moved out of legacy.js, at its size budget; put on TCloud when the Tally page loads)
  // The computer with Tally sends by itself: signed in to the firm, with the bridge running, this computer gets its
  // key (once) and the open client's Tally company is linked to that client. Nobody has to press anything.
  // Tried every minute until done, then every 10 minutes; a failed key hand-over waits 30 minutes (no pile of keys).
  autoAt: 0, autoBusy: false,
  async auto(){
    if (this.autoBusy || !this.on() || !Bridge.on() || !Bridge.up() || Date.now() < this.autoAt) return;
    this.autoBusy = true; this.autoAt = Date.now() + 60000;
    try {
      // the owner's condition: a computer key is made, and handed over, only for a bridge that proved itself
      if (!(await Bridge.ensureProven())) return;
      const s = await Bridge.call("/cloudlink", null, 15000);
      if (!s.connected || s.url !== this.ingestUrl()){
        // review M2 of 2.3.0: a computer key is made only when the bridge proved itself in this same step (a squatter that
        // took the port since the call above gets no key made for it); Bridge.call proves it again before handing it over
        if (!(await Bridge.ensureProven())) return;
        this.autoAt = Date.now() + 30 * 60000;
        // 2.3.0: one key per Windows user's bridge: "<PC> · <Windows user>"
        const d = await this.rpc("tally_device_create", {p_name: String([Bridge.st.computer || "Office computer", Bridge.st.user || ""].filter(Boolean).join(" \u00b7 ")).slice(0, 80)});
        // next-fix-bridge-rekey: a key the bridge said it did not take (2.5.28's notTaken: its settings cannot be saved, or
        // FinCom's cloud refused its hello) is removed, once read back with no bridge on it (no line in info.bridges, no
        // tally_bridge_ids row); any other failure (no answer, 5xx, a hello that failed after the bridge moved to it) or a
        // read that fails keeps it: the bridge may live on it
        try { await Bridge.call("/cloudlink", {url: this.ingestUrl(), key: d.key}, 60000); }
        catch (e){ if (e && e.notTaken === true && await this.keyUnused(d.id)){ try { await this.rpc("tally_device_revoke", {p_id: d.id}); } catch (e2){ /* left unused */ } } throw e; }
        this.autoAt = Date.now() + 60000;
      }
      // the owner's rule of 05-Oct-2026: this browser's own bridge is the member's (self-linked); on a computer key shared
      // with another Windows user whose bridge is the main one, it gets a key of its own
      if (await this.autoOwn()) return;
      const co = CO(), o = co && Bridge.openFor(co);
      if (o){
        const row = ((await Cloud.api("tally_companies?select=client_id,linked_at&company=eq." + encodeURIComponent(o.name))) || [])[0];
        if (!row) return;                               // the computer has not reported it yet: next minute
        // linked to another client already: left as it is (changed only by hand). 23-Oct-2026 (next-fix-tally-link): and
        // only when it is certain (tallyAutoClient: the same GSTIN, or the client's NAME equal once the period and Pvt Ltd /
        // LLP / & are taken off; the client not linked to another company), never a company a person unlinked. It was any
        // company Bridge.openFor matched, by the client's typed Tally name too: a name left over from Add client linked the
        // wrong company. The rest is offered on the client's Tally card
        const m = !row.client_id && !row.linked_at ? tallyAutoClient({name: o.name, gstin: o.gstin || ""}) : null;
        if (m && m.client.id === co.id) await this.rpc("tally_company_link", {p_company: o.name, p_client: co.id});
      }
      this.autoAt = Date.now() + 10 * 60000;
    } catch (e){ this.autoErr = (e && e.message) || String(e); }
    finally { this.autoBusy = false; }
  },
  // a computer key no bridge is on: its line has no bridge and no bridge id is bound to it; false when it cannot be read
  async keyUnused(id){
    try {
      const d = [].concat(await Cloud.api("tally_devices?select=id,info&id=eq." + encodeURIComponent(id)) || [])[0];
      const ids = [].concat(await Cloud.api("tally_bridge_ids?select=bridge_id&device_id=eq." + encodeURIComponent(id) + "&reset_at=is.null") || []);
      const br = d && d.info && d.info.bridges;
      return !!d && !ids.length && !(br && typeof br === "object" && Object.keys(br).length);
    } catch (e){ return false; }
  },
  // after pairing (TCloud.auto): #4 the member is linked to this browser's own proven bridge when they are linked to none
  // (or to one FinCom no longer hears from), unless it posts for another member. Final review M3: a member's own bridge is
  // one on a computer key that member made; when this browser's bridge reports through a key another member made (1.15.0's
  // settings carried over), or one whose main bridge is ANOTHER Windows user's (#7), a fresh key is made for this user and
  // handed to the bridge, which moves its identity to it itself (it holds both keys: tally-ingest's own_key; its postings
  // and links go with it); no owner, no member move. The member is linked on the next pass. true when a new key was handed
  // over. An older cloud without migration 54: nothing done
  async autoOwn(){
    const me = this.me(), id = (Bridge.cfg() || {}).bridgeId || "";
    if (!me || !/^go-[0-9a-f]{6,32}$/.test(id)) return false;
    try {
      const devs = [].concat(await Cloud.api("tally_devices?select=id,name,main_bridge,info,created_by,revoked") || []).filter(d => !d.revoked);
      const d = devs.find(x => x.info && x.info.bridges && x.info.bridges[id]);
      // not reported to this firm: to another one (then it follows this login, app/src/lib/bridgeFollow.js), or not yet
      if (!d) return !!(window.loadBridgeFollow && await (await window.loadBridgeFollow()).follow());
      const bs = d.info.bridges, u = (x) => String((x && x.user) || "").trim().toLowerCase();
      const links = [].concat(await Cloud.api("tally_member_bridges?select=user_id,device_id,bridge_id") || []);
      const mine = links.find(l => l.user_id === me && l.bridge_id), taken = links.some(l => l.user_id !== me && l.bridge_id === id && l.device_id === d.id);
      if (taken) return false;
      const shared = d.main_bridge && d.main_bridge !== id && bs[d.main_bridge] && u(bs[d.main_bridge]) !== u(bs[id]);
      if (shared || !this.mayLinkSelf({device: d})){
        this.autoAt = Date.now() + 30 * 60000;                               // one key at a time (no pile of keys if the move is refused)
        const k = await this.rpc("tally_device_create", {p_name: String([Bridge.st.computer || bs[id].computer || "Office computer", Bridge.st.user || bs[id].user || ""].filter(Boolean).join(" \u00b7 ")).slice(0, 80)});
        await Bridge.call("/cloudlink", {url: this.ingestUrl(), key: k.key}, 60000);
        this.autoAt = Date.now() + 60000;
        return true;
      }
      const heard = mine && devs.some(x => x.id === mine.device_id && x.info && x.info.bridges && x.info.bridges[mine.bridge_id]);
      if (!mine || !heard){
        await this.rpc("tally_member_bridge_link", {p_user: me, p_device: d.id, p_bridge: id});
        this.pane.links = links.filter(l => l.user_id !== me).concat([{user_id: me, device_id: d.id, bridge_id: id}]);
      }
    } catch (e){ this.autoErr = (e && e.message) || String(e); }
    return false;
  },
  // heard: "Last heard today 14:05", so the person can tell which computer it is (next-fix-basics-1: computers are named
  // "Computer 2", never by their names: app/src/lib/pcLabels.js)
  async revoke(id, name, heard){
    const r = await askConfirm({title: "Remove " + name + "?", ok: "Remove it", danger: true, body: (heard ? "<p data-revoke-heard>" + esc(heard) + ".</p>" : "") + "<p>That computer will not be able to send anything to the cloud any more. What it sent stays. To send again, connect it again.</p><p>" + PC_MAP_LINK.replace('data-pc-label=""', 'data-pc-label="' + esc(id) + '"') + "</p>"});
    if (!r || !r.ok) return;
    try { await this.rpc("tally_device_revoke", {p_id: id}); toast(String(name).charAt(0).toUpperCase() + String(name).slice(1) + " removed."); } catch (e){ toast("Could not remove it: " + ((e && e.message) || e)); }
    await this.refreshPane();
  },
  // true when the cloud took it (round 39: the Link to Tally card sets the client's Tally name only then)
  async link(company, client){
    let ok = false; this.linkErr = "";
    try { await this.rpc("tally_company_link", {p_company: company, p_client: client || null}); ok = true; const nm = (CO(client) || {}).name || "the client", same = (x) => String(x || "").replace(/\s+/g, " ").trim().toLowerCase(); toast(client ? company + (same(nm) === same(company) ? " is linked" : " is linked to " + nm) + ". Its books go to the cloud within a few minutes." : company + " is no longer linked."); }
    catch (e){ this.linkErr = String((e && e.message) || e); toast("Could not link it: " + this.linkErr); }
    await this.refreshPane();
    return ok;
  }

};

// the latest resume a computer (and for all computers, key "all") out of tally_read_stops: a 'resume' row, or a stop
// cleared (cleared_by, cleared_at): {by, at}
function resumeRows(all){
  const out = {};
  [].concat(all || []).forEach(x => {
    const k = x.device_id || "all";
    const r = x.action === "resume" ? {by: x.stopped_by || "", at: x.stopped_at || ""} : x.cleared_at ? {by: x.cleared_by || "", at: x.cleared_at} : null;
    if (r && (!out[k] || String(r.at) > String(out[k].at))) out[k] = r;
  });
  return out;
}
// FinCom opened by FinCom Bridge's "Connect FinCom on this computer": the page's address carries the bridge's
// one-time connect code (#pair=123456; FinCom Bridge 2.4.7: #pair=123456-<the window's 32-hex secret>). It is taken off the
// address at once, and used to connect to the bridge.
(function(){
  const take = () => {
    const m = String(location.hash || "").match(/(?:^#|&)pair=(\d{6})(?:-([0-9a-f]{32}))?(?![0-9A-Za-z])/);
    if (!m) return;
    try { history.replaceState(null, "", location.pathname + location.search); } catch (e){ location.hash = ""; }
    const code = m[1] + (m[2] ? "-" + m[2] : "");
    const go = async () => {
      try {
        const j = await Bridge.pair(code, {auto: true}); // 2.4.7: the address's secret only, never a try used up by itself
        toast("Connected to FinCom Bridge on this computer.");
        try { await Bridge.refresh(); } catch (e){}
        // next-tally-firstlink: the firm's computer key at once (not at TCloud.auto's next minute), on the Tally page,
        // where Connect Tally shows the linking and then the companies open in Tally
        if (typeof startBridgePolling === "function") startBridgePolling();
        if (TCloud.on()){ TCloud.autoAt = 0; setTimeout(() => TCloud.auto(), 0); S.tallyGuide = {}; S.tallyTab = "computers"; if (typeof navHome === "function") navHome("tally"); }
        render();
      } catch (e){ toast(e && e.code === "bridge_blocked" ? e.message : e && e.closed ? "This link from FinCom Bridge has run out (a newer one was opened, the bridge started again, or its tries were used). Right-click the FinCom icon near the clock \u203a Connect FinCom on this computer\u2026 again." : "Could not connect to the bridge: " + ((e && e.message) || e) + " Right-click the FinCom Bridge icon near the clock and choose “Connect FinCom on this computer…” again."); }
    };
    // after the page has drawn itself
    setTimeout(go, 600);
  };
  if (domLoading()) document.addEventListener("DOMContentLoaded", take); else take();
})();

// ---- DayCut (begin) 17-Oct-2026 (staging: a 170,536,990-byte Day Book refused by Storage with 413; the project takes at most
// 50 MB a file). A Day Book larger than DayCut.PIECE (45 MB) is cut in this browser into several Day Book files, each at
// most 45 MB, each sent as its own upload (its own job, its own period). The cut rule:
//   - vouchers are found as FinCom's server finds them (/<VOUCHER\b[\s\S]*?<\/VOUCHER>/, the first <DATE>), by reading the
//     file in slices (File.slice, 8 MB at a time): the file's text is never held whole;
//   - a piece holds WHOLE DAYS only: the server empties (soft-marks) the entries of a day of a job's period that are not in
//     its file, so a day cut in two would lose its other half. Every voucher of a day (wherever it is in the file) goes in
//     that day's piece; a voucher with no date, or a date outside the period, goes with the voucher before it (the server
//     leaves it out anyway);
//   - pieces are cut between days, at the start of a month where that leaves the piece at least half full;
//   - each piece is the original file's envelope (every byte before the first <VOUCHER, the byte-order mark, header,
//     company, SVCURRENTCOMPANY), the vouchers' own bytes, and the original closing (every byte after the last
//     </VOUCHER>): the same encoding as the file (UTF-16LE with its BOM, or UTF-8), made of File.slice parts (a Blob);
//   - the periods of the pieces follow one another and together are the period asked: the first piece starts on its first
//     day, each next one the day after the one before ends, the last ends on its last day; each ends on its last voucher's day;
//   - a day larger than a piece by itself: said plainly, nothing is sent.
const DayCut = {
  PIECE: 45 * 1024 * 1024,
  READ: 8 * 1024 * 1024,
  add(d, n){ const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + n)); return t.toISOString().slice(0, 10).replace(/-/g, ""); },
  say(d){ const m = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"]; return d.slice(6, 8) + "-" + m[+d.slice(4, 6) - 1] + "-" + d.slice(0, 4); },
  mb(n){ return (n / 1048576).toFixed(1) + " MB"; },
  fail(why){ const e = new Error(why); e.final = true; return e; },
  // the file's vouchers: {enc, bom, s[], e[], d[] (yyyymmdd as a number, 0: none)}; byte offsets
  async scan(blob, onStep){
    const size = blob.size, h = new Uint8Array(await blob.slice(0, 4).arrayBuffer());
    if (h[0] === 0xFE && h[1] === 0xFF) throw this.fail("the file is UTF-16 big-endian, which Tally does not write: export the Day Book from Tally again");
    const u16 = (h[0] === 0xFF && h[1] === 0xFE) || (h.length > 1 && h[1] === 0 && h[0] !== 0), bom = u16 && h[0] === 0xFF && h[1] === 0xFE ? 2 : 0;
    // UTF-8 read as windows-1252: one character a byte, so a character's place is its byte's (the tags are ASCII)
    const dec = new TextDecoder(u16 ? "utf-16le" : "windows-1252", {ignoreBOM: true}), at = i => u16 ? bom + 2 * i : i;
    const s = [], e = [], d = [], reV = /<VOUCHER\b/g, reD = /<DATE>(\d{8})<\/DATE>/;
    let buf = "", base = 0, off = u16 ? bom : 0;
    for (;;){
      if (off < size){ const end = Math.min(size, off + this.READ); buf += dec.decode(new Uint8Array(await blob.slice(off, end).arrayBuffer()), {stream: end < size}); off = end; }
      let pos = 0, keep = -1;
      for (;;){
        reV.lastIndex = pos; const m = reV.exec(buf);
        if (!m){ keep = Math.max(pos, buf.length - 9); break; }
        if (!(off >= size) && m.index + 9 > buf.length){ keep = m.index; break; }
        const c = buf.indexOf("</VOUCHER>", m.index + 8);
        if (c < 0){ keep = m.index; break; }
        const v = buf.slice(m.index, c + 10), md = v.match(reD);
        s.push(at(base + m.index)); e.push(at(base + c + 10)); d.push(md ? +md[1] : 0);
        pos = c + 10;
      }
      if (off >= size) break;
      if (keep > 0){ buf = buf.slice(keep); base += keep; }
      if ((u16 ? 2 : 1) * buf.length > this.PIECE) throw this.fail("an entry near byte " + at(base) + " is larger than " + this.mb(this.PIECE) + " by itself: check that entry in Tally");
      if (onStep) onStep(Math.floor(off * 100 / (size || 1)));
    }
    return {enc: u16 ? "utf-16le" : "utf-8", bom, s, e, d, size};
  },
  // the pieces: [{from, to, days, blob, vouchers}]; one piece (the whole file) when it is not larger than a piece
  async plan(blob, range, onStep, piece){
    const P = piece || this.PIECE;
    const sc = await this.scan(blob, onStep), n = sc.s.length;
    if (!n) throw this.fail("FinCom found no entries in the file to send");
    const head = sc.s[0], foot = sc.size - sc.e[n - 1], room = P - head - foot;
    const f0 = +range.from, t0 = +range.to;
    // each voucher's day (its own, or the day of the voucher before it), and each day's bytes
    const own = new Array(n), bytes = new Map();
    let prev = 0;
    for (let j = 0; j < n; j++){ const dj = sc.d[j]; if (dj >= f0 && dj <= t0){ prev = dj; break; } }
    for (let j = 0; j < n; j++){
      const dj = sc.d[j]; if (dj >= f0 && dj <= t0) prev = dj;
      own[j] = prev;
      const unit = (j + 1 < n ? sc.s[j + 1] : sc.e[j]) - sc.s[j];
      bytes.set(prev, (bytes.get(prev) || 0) + unit);
    }
    const days = [...bytes.keys()].filter(Boolean).sort((a, b) => a - b);
    if (!days.length) throw this.fail("the file has no entries between " + this.say(range.from) + " and " + this.say(range.to));
    if (room <= 0) throw this.fail("the part of the file before its first entry (and after its last) is " + this.mb(head + foot) + ", more than FinCom’s cloud takes in one piece (" + this.mb(P) + ")");
    const big = days.find(x => bytes.get(x) > room);
    if (big) throw this.fail("the entries of " + this.say(String(big)) + " alone come to " + this.mb(bytes.get(big) + head + foot) + ", more than FinCom’s cloud takes in one piece (" + this.mb(P) + "), and a day is never cut in two: tell FinCom’s support");
    // whole days, cut at a month's start where the piece is then at least half full
    const groups = []; let cur = [], sz = 0;
    for (const x of days){
      const b = bytes.get(x);
      if (cur.length && sz + b > room){
        let cut = cur.length, before = 0;
        for (let i = 1; i < cur.length; i++){ if (Math.floor(cur[i] / 100) !== Math.floor(cur[i - 1] / 100)) before = i; }
        if (before > 0){ let a = 0; for (let i = 0; i < before; i++) a += bytes.get(cur[i]); if (a >= room / 2) cut = before; }
        groups.push(cur.slice(0, cut)); cur = cur.slice(cut); sz = cur.reduce((a, y) => a + bytes.get(y), 0);
        if (cur.length && sz + b > room){ groups.push(cur); cur = []; sz = 0; }
      }
      cur.push(x); sz += b;
    }
    if (cur.length) groups.push(cur);
    const which = new Map(); groups.forEach((g, i) => g.forEach(x => which.set(x, i)));
    const out = groups.map((g, i) => ({from: "", to: String(g[g.length - 1]), days: g.length, parts: [blob.slice(0, head)], vouchers: 0, i}));
    out.forEach((p, i) => { p.from = i ? this.add(out[i - 1].to, 1) : range.from; if (i === out.length - 1) p.to = range.to; });
    // each piece's vouchers in the file's order: runs of vouchers next to each other, the bytes between two runs kept
    let j = 0;
    while (j < n){
      const pi = which.get(own[j]) || 0, p = out[pi];
      let k = j; while (k + 1 < n && (which.get(own[k + 1]) || 0) === pi) k++;
      if (p.parts.length > 1) p.parts.push(blob.slice(p.gapA, p.gapB));
      p.parts.push(blob.slice(sc.s[j], sc.e[k])); p.vouchers += k - j + 1;
      if (k + 1 < n){ p.gapA = sc.e[k]; p.gapB = sc.s[k + 1]; }
      j = k + 1;
    }
    return out.map(p => {
      const b = new Blob(p.parts.concat([blob.slice(sc.size - foot)]), {type: blob.type || "text/xml"});
      if (b.size > P) throw this.fail("a piece came to " + this.mb(b.size) + ", more than " + this.mb(P));
      return {from: p.from, to: p.to, days: p.days, vouchers: p.vouchers, blob: b, enc: sc.enc};
    });
  }
};
// ---- DayCut (end)

// Files exported from Tally and chosen in FinCom (the day book part by part, the trial balance) go to FinCom's cloud
// too, into the same copy a connected computer fills: everyone in the firm then works on the same books, from any
// computer. Every day of the dates chosen is sent (an empty day as empty, so a deleted entry goes too)
const TCloudUp = {
  on(){ return typeof Cloud === "object" && Cloud.on() && !!(Cloud.st && Cloud.st.firm); },
  b64(u){ let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); },
  async gz(text){ const cs = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip")); return this.b64(new Uint8Array(await new Response(cs).arrayBuffer())); },
  // who: the client and Tally company, fixed when the upload starts (build 195: the upload for several clients moves on
  // to the next client while an earlier upload is still going; the earlier one must not follow it)
  async post(body, who){
    await Cloud.fresh().catch(() => {});
    const c = Cloud.cfg(), s = Cloud.sess();
    if (!s) throw new Error("Sign in to the firm account first.");
    const r = await fetch(TCloud.ingestUrl(), {method: "POST", headers: {apikey: c.key, Authorization: "Bearer " + s.access_token, "Content-Type": "application/json"}, body: JSON.stringify(Object.assign({}, who || {client: S.coId, company: BridgeSeed.company()}, body))});
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false){ const e = new Error(j.error || ("FinCom's cloud answered with error " + r.status)); e.status = r.status; throw e; }
    return j;
  },
  async days(text, range, onStep, who){
    if (!this.on()) return {skipped: "not signed in to the firm account"};
    who = who || {client: S.coId, company: BridgeSeed.company()};
    const re = /<VOUCHER\b[\s\S]*?<\/VOUCHER>/g, byDay = new Map();
    let m;
    while ((m = re.exec(text))){ const d = (m[0].match(/<DATE>(\d{8})<\/DATE>/) || [])[1]; if (!d || d < range.from || d > range.to) continue; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(m[0]); }
    const all = []; for (let d = range.from; d <= range.to; d = BridgeSeed.add(d, 1)) all.push(d);
    let batch = [], size = 0, sent = 0, done = 0;
    const flush = async () => { if (!batch.length) return; if (onStep) onStep("Putting the day book in FinCom’s cloud (" + Math.round(done * 100 / all.length) + "%), for everyone in the firm…"); const j = await this.post({kind: "upload_days", days: batch}, who); sent += (j.done || []).length; batch = []; size = 0; };
    for (const d of all){
      const xml = "<ENVELOPE><BODY><DATA>" + (byDay.get(d) || []).map(v => "<TALLYMESSAGE>" + v + "</TALLYMESSAGE>").join("") + "</DATA></BODY></ENVELOPE>";
      const gz = await this.gz(xml);
      if (batch.length && (size + gz.length > 12e6 || batch.length >= 31)) await flush();
      batch.push({day: d, gz}); size += gz.length; done++;
    }
    await flush();
    return {days: sent};
  },
  // server-books: a day book file waiting to go to the cloud ("tcup:<client>:<from>-<to>" in this browser's store)
  // 18-Oct-2026: keep (this page holds the file, not sent twice) apart from hold (this browser's whole copy, written to
  // IndexedDB): hold throws when the copy could not be written, and the caller says so; neither waits on the cloud send
  keep(cid, file, range){
    const k = "tcup:" + cid + ":" + range.from + "-" + range.to;
    this.live.add(k); this.files[k] = file;
    return k;
  },
  async hold(cid, file, range, who){
    const k = this.keep(cid, file, range);
    await IDBStore.write([[k, {blob: file, name: file.name, from: range.from, to: range.to, who: Object.assign({}, who), at: new Date().toISOString()}]]);
    return k;
  },
  live: new Set(),          // the files this page is sending now (not to be sent twice)
  files: {},               // 17-Oct-2026: the files chosen on this page (key -> File), for Send again without choosing it again
  // the line on Books > From Tally for a Day Book that did not go (p.cloud "not sent: <reason>")
  notSent(e){ return "not sent: " + String((e && e.message) || e).replace(/[.\s]+$/, ""); },
  async drop(k){ this.live.delete(k); delete this.files[k]; try { await IDBStore.write([[k, null]]); } catch (e){} },
  async waiting(cid){ try { return await IDBStore.prefix("tcup:" + cid + ":"); } catch (e){ return []; } },
  // sent again on opening the client; true when something went
  async retry(cid, onStep){
    if (!this.on() || this.retrying) return false;
    const list = (await this.waiting(cid)).filter(([k]) => !this.live.has(k));
    if (!list.length) return false;
    this.retrying = true; let sent = 0;
    try {
      for (const [k, x] of list){
        try { const r = await this.handOver(x.blob, {from: x.from, to: x.to}, onStep, x.who, x.name); if (r && r.days != null){ await this.drop(k); sent++; } }
        catch (e){
          toast("A day book (" + (x.name || "file") + ") is still waiting to go to FinCom’s cloud: " + ((e && e.message) || e));
          // the line on From Tally says why (with Send again)
          const b = S.books; if (b && b.cid === cid) ((b.meta || {}).parts || []).forEach(p => { if (p.from === x.from && p.to === x.to){ p.cloud = this.notSent(e); p.wait = k; p.again = !(e && e.final); } });
        }
      }
    } finally { this.retrying = false; }
    if (sent) toast(sent + " day book file" + (sent === 1 ? " that was waiting is" : "s that were waiting are") + " now in FinCom’s cloud.");
    return sent > 0;
  },
  // fast-sync (migration-13): the day book handed over to the server's queue, a part at a time; the server reads it into
  // the cloud copy even if this page is closed afterwards. A cloud without the queue: days() as before
  split(text, range){
    const re = /<VOUCHER\b[\s\S]*?<\/VOUCHER>/g, byDay = new Map(); let m;
    while ((m = re.exec(text))){ const d = (m[0].match(/<DATE>(\d{8})<\/DATE>/) || [])[1]; if (!d || d < range.from || d > range.to) continue; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(m[0]); }
    const all = []; for (let d = range.from; d <= range.to; d = BridgeSeed.add(d, 1)) all.push(d);
    return {all, byDay};
  },
  // round 20 (d.2): src is the file (a Blob) or its text. The file goes to Storage first (storageUp); a cloud without
  // upload_new gets the old hand-over below, a part at a time
  async handOver(src, range, onStep, who, name){
    if (!this.on()) return {skipped: "not signed in to the firm account"};
    who = who || {client: S.coId, company: BridgeSeed.company()};
    if (typeof Blob === "function" && typeof IDBStore === "object"){
      const blob = src instanceof Blob ? src : new Blob([String(src)], {type: "text/xml"});
      // 17-Oct-2026: a file larger than a piece (45 MB; Storage takes at most 50 MB a file) goes as several Day Books
      const up = blob.size > DayCut.PIECE ? await this.piecesUp(blob, range, onStep, who, name) : await this.storageUp(blob, range, onStep, who, name);
      if (up) return up;
    }
    // a Tally export is often UTF-16LE: decoded by its byte-order mark (Blob.text() is UTF-8 only)
    const text = typeof src === "string" ? src : (await Books.decoder(src)).decode(new Uint8Array(await src.arrayBuffer()));
    const {all, byDay} = this.split(text, range);
    let job;
    try { job = (await this.post({kind: "job_new", total: all.length, name: String(name || "").slice(0, 120)}, who)).job; }
    catch (e){ return this.days(text, range, onStep, who); }      // a cloud without the queue (or not ready): sent as before
    if (!job) return this.days(text, range, onStep, who);
    let batch = [], size = 0, done = 0;
    const flush = async last => { if (onStep) onStep("Handing the day book to FinCom’s server (" + Math.round(done * 100 / all.length) + "%)…"); await this.post({kind: "stage_days", job, days: batch, last: !!last}, who); batch = []; size = 0; };
    for (const d of all){
      const xml = "<ENVELOPE><BODY><DATA>" + (byDay.get(d) || []).map(v => "<TALLYMESSAGE>" + v + "</TALLYMESSAGE>").join("") + "</DATA></BODY></ENVELOPE>";
      const gz = await this.gz(xml);
      if (batch.length && (size + gz.length > 4e6 || batch.length >= 31)) await flush(false);
      batch.push({day: d, gz}); size += gz.length; done++;
    }
    await flush(true);
    try { TCloud.jobsLoad(who.client); } catch (e){}
    return {days: all.length, job};
  },
  // ---------- round 20 (d.2): a Day Book through Storage (migration 47: the bucket tally-uploads, the job kind upload).
  // tally-ingest upload_new {client, name, size} -> {job, path}; the file goes to Storage by the resumable (TUS 1.0.0)
  // protocol in 6 MB chunks (a cut connection: HEAD for the server's offset, then on from there; the upload's address is
  // kept in this browser's store under "tus:<client>:<from>-<to>:<size>", so a reload goes on where it stopped); then
  // upload_done {job, path}, and FinCom's server splits it into days even if this page is closed. Its progress is the
  // tally_jobs row (jobLine: "Day Book 2026-27: 143 of 365 days read"). null: the cloud has no upload_new (400 "unknown
  // kind", or 404), and the caller hands it over the old way
  CHUNK: 6 * 1024 * 1024,
  tusWait: [1000, 3000, 8000, 15000, 30000],
  prog: {},                // client -> {name, sent, size} while its Day Book goes to Storage (the progress bar)
  periods: {},             // job -> the period its line says
  unknownKind(e){ return /unknown kind/i.test(String((e && e.message) || e)) || (e && e.status === 404); },
  period(range){
    const f = String(range.from || ""), t = String(range.to || ""), y = num(f.slice(0, 4));
    if (f.slice(4) === "0401" && t === (y + 1) + "0331") return y + "-" + String(y + 1).slice(2);
    return fmtDate(tallyDate(f)) + " to " + fmtDate(tallyDate(t));
  },
  periodSave(job, range){
    this.periods[job] = this.period(range);
    try { const m = JSON.parse(localStorage.getItem("tcup-periods") || "{}"); m[job] = this.periods[job]; const ks = Object.keys(m); ks.slice(0, Math.max(0, ks.length - 50)).forEach(k => delete m[k]); localStorage.setItem("tcup-periods", JSON.stringify(m)); } catch (e){}
  },
  periodOf(j){
    if (this.periods[j.id]) return this.periods[j.id];
    try { const m = JSON.parse(localStorage.getItem("tcup-periods") || "{}"); if (m[j.id]) return (this.periods[j.id] = m[j.id]); } catch (e){}
    return "";
  },
  // 17-Oct-2026: a Day Book larger than DayCut.PIECE, cut into Day Books of whole days (DayCut.plan) and sent one after
  // another, each its own upload_new / upload, upload_done (its own job, its own period). The pieces sent are kept in this
  // browser's store ("tcpieces:<client>:<from>-<to>:<size>"), so a send again goes on with the pieces not sent yet
  async piecesUp(blob, range, onStep, who, name){
    if (onStep) onStep("Cutting the day book (" + DayCut.mb(blob.size) + ") into pieces of at most " + DayCut.mb(DayCut.PIECE) + " for FinCom’s cloud…");
    const ps = await DayCut.plan(blob, range, pct => { if (onStep) onStep("Cutting the day book into pieces for FinCom’s cloud (" + pct + "%)…"); });
    const key = "tcpieces:" + who.client + ":" + range.from + "-" + range.to + ":" + blob.size;
    let sent = [];
    try { sent = ((await IDBStore.get(key)) || {}).sent || []; } catch (e){}
    const jobs = [];
    for (let i = 0; i < ps.length; i++){
      const p = ps[i], tag = p.from + "-" + p.to + ":" + p.blob.size, label = "piece " + (i + 1) + " of " + ps.length;
      if (sent.indexOf(tag) >= 0) continue;
      const nm = String(name || "Day Book").slice(0, 100) + " (" + label + ")";
      const r = await this.storageUp(p.blob, {from: p.from, to: p.to}, onStep, who, nm, label);
      if (!r){ if (!i) return null; throw new Error("FinCom’s cloud stopped taking Day Book uploads after " + label + "."); }
      jobs.push(r.job); sent.push(tag);
      if (typeof tallyCrumb === "function") tallyCrumb("cloud_send", {state: "piece", piece: i + 1, of: ps.length});
      try { await IDBStore.write([[key, {sent, at: new Date().toISOString()}]]); } catch (e){}
    }
    try { await IDBStore.write([[key, null]]); } catch (e){}
    let days = 0; for (let d = range.from; d <= range.to; d = BridgeSeed.add(d, 1)) days++;
    return {days, job: jobs[jobs.length - 1] || "", jobs, pieces: ps.length, storage: true};
  },
  // 17-Oct-2026: an upload that could not go: its job (kind upload, not sealed) is marked failed with the reason by
  // tally-ingest upload_fail, never left 'queued'. A cloud without upload_fail: nothing more (the line here says it)
  async failJob(rec, e, who){
    if (!rec || !rec.job) return;
    try { await this.post({kind: "upload_fail", job: rec.job, path: rec.path, reason: String((e && e.message) || e).slice(0, 240)}, who); } catch (x){}
    try { TCloud.jobsLoad(who.client); } catch (x){}
  },
  async storageUp(blob, range, onStep, who, name, label){
    const key = "tus:" + who.client + ":" + range.from + "-" + range.to + ":" + blob.size;
    const keep = async rec => { try { await IDBStore.write([[key, rec]]); } catch (e){} };
    let rec = null;
    try { rec = await IDBStore.get(key); } catch (e){}
    if (!rec || !rec.job || !rec.path){
      let j;
      try { j = await this.post({kind: "upload_new", name: String(name || "").slice(0, 120), size: blob.size, from: range.from, to: range.to}, who); }
      catch (e){ if (this.unknownKind(e)) return null; throw e; }
      if (!j || !j.job || !j.path) return null;
      rec = {job: j.job, path: j.path, url: "", size: blob.size, name: String(name || ""), at: new Date().toISOString()};
      await keep(rec);
    }
    this.periodSave(rec.job, range);
    if (!rec.uploaded){
      try { await this.tus(blob, rec, keep, who.client, onStep, label); }
      catch (e){
        // the job is marked failed (with the reason); the upload's record stays, so a send again goes on from where
        // Storage stopped, unless Storage refused the file itself (413: a new upload, a new job)
        await this.failJob(rec, e, who);
        if (e && e.fresh){ try { await IDBStore.write([[key, null]]); } catch (x){} }
        throw e;
      }
      finally { delete this.prog[who.client]; if (typeof render === "function") render(); }
      rec.uploaded = true; await keep(rec);
    }
    if (onStep) onStep(label ? "The day book’s " + label + " is in FinCom’s cloud; FinCom’s server reads it now…" : "The day book is in FinCom’s cloud; FinCom’s server reads it now…");
    try { await this.post({kind: "upload_done", job: rec.job, path: rec.path}, who); }
    catch (e){
      // the file is in Storage but the job was not started: marked failed (the stored file removed); sent again from the start
      await this.failJob(rec, e, who);
      try { await IDBStore.write([[key, null]]); } catch (x){}
      throw e;
    }
    try { await IDBStore.write([[key, null]]); } catch (e){}
    let days = 0; for (let d = range.from; d <= range.to; d = BridgeSeed.add(d, 1)) days++;
    try { TCloud.jobsLoad(who.client); } catch (e){}
    return {days, job: rec.job, storage: true};
  },
  async tusHeaders(){
    await Cloud.fresh().catch(() => {});
    const c = Cloud.cfg(), s = Cloud.sess();
    if (!s) throw new Error("Sign in to the firm account first.");
    return {apikey: c.key, authorization: "Bearer " + s.access_token, "Tus-Resumable": "1.0.0"};
  },
  // the server's offset of an upload: a number, or null when the upload is gone (expired, or never made)
  async tusHead(url){
    const r = await fetch(url, {method: "HEAD", headers: await this.tusHeaders(), cache: "no-store"});
    if (r.status === 404 || r.status === 410 || r.status === 403) return null;
    if (!r.ok) throw new Error("Storage answered " + r.status);
    const o = Number(r.headers.get("Upload-Offset"));
    return Number.isFinite(o) ? o : 0;
  },
  async tusCreate(blob, rec, keep){
    const base = Cloud.cfg().url.replace(/\/+$/, "") + "/storage/v1/upload/resumable";
    const b64 = v => btoa(unescape(encodeURIComponent(String(v))));
    const meta = [["bucketName", "tally-uploads"], ["objectName", rec.path], ["contentType", blob.type || "text/xml"]].map(([k, v]) => k + " " + b64(v)).join(",");
    const r = await fetch(base, {method: "POST", headers: Object.assign(await this.tusHeaders(), {"Upload-Length": String(blob.size), "Upload-Metadata": meta, "x-upsert": "false"})});
    if (r.status === 413){ await r.text().catch(() => ""); const e = new Error("FinCom’s cloud refused the file as too large (" + DayCut.mb(blob.size) + "; it takes at most 50 MB a file)"); e.fresh = true; e.status = 413; throw e; }
    if (!r.ok){ const t = await r.text().catch(() => ""); throw new Error("Storage did not take the day book (" + r.status + (t ? ": " + t.slice(0, 160) : "") + ")"); }
    const loc = r.headers.get("Location");
    if (!loc) throw new Error("Storage gave no address for the upload.");
    rec.url = new URL(loc, base).href;
    await keep(rec);
  },
  async tus(blob, rec, keep, cid, onStep, label){
    const size = blob.size, name = rec.name || "the day book";
    let off = 0, fails = 0;
    if (rec.url){ const h = await this.tusHead(rec.url).catch(() => undefined); if (h === null) rec.url = ""; else if (typeof h === "number") off = h; }
    if (!rec.url) await this.tusCreate(blob, rec, keep);
    const say = () => { this.prog[cid] = {name, sent: off, size}; if (onStep) onStep("Sending the day book" + (label ? ", " + label + "," : "") + " to FinCom’s cloud (" + Math.floor(off * 100 / (size || 1)) + "%)…"); if (typeof render === "function") render(); };
    while (off < size){
      say();
      const end = Math.min(size, off + this.CHUNK);
      let why = "";
      try {
        const r = await fetch(rec.url, {method: "PATCH", headers: Object.assign(await this.tusHeaders(), {"Upload-Offset": String(off), "Content-Type": "application/offset+octet-stream"}), body: blob.slice(off, end)});
        if (r.ok){ const o = Number(r.headers.get("Upload-Offset")); off = Number.isFinite(o) && o > off && o <= size ? o : end; fails = 0; continue; }
        why = "Storage answered " + r.status;
      } catch (e){ why = (e && e.message) || String(e); }
      if (fails >= this.tusWait.length) throw new Error("The day book stopped at " + Math.floor(off * 100 / (size || 1)) + "% on its way to FinCom’s cloud (" + why + "). It goes on from there the next time this client is opened.");
      await new Promise(ok => setTimeout(ok, this.tusWait[fails++]));
      // where the server is: on from there (a cut chunk may have arrived in part); gone: made again from the start
      let h;
      try { h = await this.tusHead(rec.url); } catch (e){ h = undefined; }
      if (h === null){ off = 0; await this.tusCreate(blob, rec, keep); }
      else if (typeof h === "number") off = h;
    }
    this.prog[cid] = {name, sent: size, size};
  },
  // migration-34 (round 2): the ledgers here come from a trial balance file (TBFile.read, Books → From Tally), which may
  // leave out ledgers with a nil balance; so the list is never declared complete (complete:false, no count) and the cloud
  // marks nothing missing from it: it adds, brings up to date and un-marks only. Only a list parsed from a Master.xml
  // could say complete:true with the count parsed; FinCom has no such upload today
  async opening(from, asOn, led, who){
    if (!this.on()) return {skipped: "not signed in to the firm account"};
    return this.post({kind: "upload_ledgers", from, openAsOn: asOn, complete: false, ledgers: Object.entries(led).map(([n, x]) => [n, x.parent || "", String(x.open)])}, who);
  }
};


// The light on the clients list (build 189): for each client with Tally, whether its Tally computer is on, Tally open and
// the books up to date, from the bridge's heartbeat (every 5 minutes; the bridge asks Tally nothing for it)
// review of 01-Oct-2026: on TCloud (its pane, status, rpc and restAll); the call to FinCom's cloud goes through TCloudUp.post
Object.assign(TCloud, {
  // review of 01-Oct-2026: the day books kept in the cloud, read again by FinCom's cloud with today's reading (the party's
  // GSTIN, the place of supply, HSN and rate on lines were not kept before). One month a call; owners only. Nothing is
  // asked of the computer with Tally
  async reparse(cid){
    // review of 01-Oct-2026: what happened stays on the screen (p.rp), not only in a toast. "Read again" is said only
    // when FinCom's cloud answered for each month with the days it read; an answer of another shape, no months kept, or
    // no day read at all is an error on the screen. The line names the cloud asked, so a wrong address shows
    const co = S.companies[cid] || {name: "This client"};
    const p = this.pane; p.rp = p.rp || {};
    let host = ""; try { host = new URL(this.ingestUrl()).host.split(".")[0]; } catch (e){}
    if (p.rp[cid] && p.rp[cid].busy){ toast("Already reading " + co.name + "’s kept day books again."); return; }
    // fast-sync: handed to the server's queue (a month a piece); it carries on if this page is closed
    try {
      const j = await TCloudUp.post({kind: "reparse_queue"}, {client: cid});
      if (j && j.job){ p.rp[cid] = {job: j.job, months: j.months, host, at: new Date().toISOString()}; this.done[j.job] = "queued"; await this.jobsLoad(cid); toast(co.name + ": the server reads the " + j.months + " months of kept day books again; it carries on if this page is closed."); render(); return; }
    } catch (e){ if (/not allowed|owner/i.test(String(e && e.message))){ p.rp[cid] = {err: (e && e.message) || String(e), n: 0, host}; render(); return; } }   // no queue yet: read again as before
    let month = null, n = 0, bad = 0, total = 0, calls = 0;
    const seen = new Set();
    try {
      do {
        p.busy = "Reading " + co.name + "’s kept day books again" + (month ? " (" + FC.monthLabel(month) + ")" : "") + "…"; p.rp[cid] = {busy: true, n, months: calls, host}; render();
        const j = await TCloudUp.post({kind: "reparse", month}, {client: cid});
        calls++;
        if (!j || j.ok !== true || !Array.isArray(j.done) || !("next" in j)) throw new Error("FinCom's cloud (" + host + ") gave an answer that is not a re-read; nothing was read. Its function may be out of date.");
        if (!j.months) throw new Error("FinCom's cloud (" + host + ") keeps no day books for this client; nothing was read.");
        if (j.month){ if (seen.has(j.month)) throw new Error("FinCom's cloud answered " + j.month + " twice; stopped."); seen.add(j.month); }
        n += j.done.length; bad += (j.bad || []).length; total = j.months || total; month = j.next;
        if (calls > 240) throw new Error("More than 240 months; stopped.");
      } while (month);
      if (!n) throw new Error("No day was read (" + total + " months kept" + (bad ? ", " + bad + " days could not be read" : "") + ").");
      p.busy = ""; p.rp[cid] = {n, bad, months: total, at: new Date().toISOString(), host};
      toast(co.name + ": " + n + " days of " + total + " months read again" + (bad ? ", " + bad + " could not be read" : "") + ". Open the client again to see them.");
      const s = this.st[cid]; if (s) s.at = 0;
    } catch (e){ p.busy = ""; p.rp[cid] = {err: (e && e.message) || String(e), n, host}; toast("Could not read the kept day books again: " + ((e && e.message) || e)); }
    render();
  },
  // review of 01-Oct-2026: "Send ledgers and groups now": the Tally computer reads every ledger and group and sends
  // them (bridge 1.14.8), asked the way Update from Tally is: through the bridge here, or through the cloud's heartbeat
  async sendLedgers(cid){
    const here = typeof Bridge === "object" && Bridge.on() && Bridge.up();
    try {
      // review of 01-Oct-2026: asked through the cloud too, always: the bridge here may keep another company, or this
      // may not be the computer that keeps this client's books
      if (here){ try { await LK.keepSet({now: true}, "Asked the bridge here to read every ledger and group from Tally and send them."); } catch (e){} }
      const j = await this.rpc("tally_want_update", {p_client: cid});
      toast(j && j.ok ? "The Tally computer is asked to send every ledger and group; it starts within a minute (Tally must be open there). Press What is in the cloud? after two minutes." : here ? "Asked the bridge here. No other Tally computer is linked to this client." : "No Tally computer is linked to this client yet.");
    } catch (e){ toast("Could not ask the Tally computer: " + ((e && e.message) || e)); }
    setTimeout(() => this.groupStatus(cid), 1500);
  },
  // what of the client's ledgers is in the cloud: groups, and ledgers with a group
  async groupStatus(cid){
    const p = this.pane; p.gs = p.gs || {};
    try {
      const bk = (await this.status(cid, true) || []).find(b => b.from); if (!bk){ p.gs[cid] = {none: true}; render(); return; }
      // a twin kept from a trial balance file (merged_into, migration-9) is not a ledger of its own; Profit & Loss A/c has
      // no group in Tally either
      const [g, led] = await Promise.all([this.restAll("tally_groups?select=name&book_id=eq." + bk.book).catch(() => []), this.restAll("tally_ledgers?select=name,parent&merged_into=is.null&book_id=eq." + bk.book).catch(() => [])]);
      const own = led.filter(l => l.name !== "Profit & Loss A/c");
      p.gs[cid] = {groups: g.length, ledgers: own.length, grouped: own.filter(l => l.parent).length, pl: own.length < led.length, at: new Date().toISOString()};
    } catch (e){ p.gs[cid] = {err: (e && e.message) || String(e)}; }
    render();
  }
});

// go-bridge (review of 01-Oct-2026: the status went between connected and disconnected while the bridge was busy with
// Tally): a Tally computer's state from its heartbeats, in three parts.
//   bridge: online | reconnecting (a beat late) | offline (three beats missed: about 2 minutes at 30 s a beat; 1.15.0
//           beats every 60 s) | none. Timed on this computer's clock from when each new beat was seen, so a clock
//           that is not right here does not make a computer look offline
//   tally:  open | busy (open, slow to answer: never shown as disconnected) | closed
const BeatSeen = {};
// this computer's clock against FinCom's cloud (beat.at is the cloud's time): from beats seen to change between two reads
// close together (so at most one poll old), the smallest "now - beat.at" is the clock difference plus a few seconds.
// Used only when it is more than 15 s (a clock set wrong); else 0
const TallyClock = {
  samples: [], last: {},
  see(devs, at){
    (devs || []).forEach(d => {
      const b = ((d && d.info) || {}).beat, p = this.last[d && d.id];
      if (!b || !b.at) return;
      if (p && p.beat !== b.at && at - p.read < 90000){ this.samples.push(at - (Date.parse(b.at) || at)); if (this.samples.length > 20) this.samples.shift(); }
      this.last[d.id] = {beat: b.at, read: at};
    });
  },
  skew(){
    if (!this.samples.length) return 0;
    const m = Math.min.apply(null, this.samples);
    return Math.abs(m) > 15000 ? m : 0;
  }
};
function beatEvery(beat){ return Math.max(10, Math.min(600, num((beat || {}).every) || 60)); }
// reliability (11-Nov-2026; the audit: "when FinCom's cloud is slow, every company turns 'computer offline' (wrong,
// alarming) or keeps a stale tick, with no word that the page itself could not read"). A read of FinCom's cloud that
// failed is never told as the Tally computer's state. TStale keeps, per read (light: the firm's computers; sum, ask: the
// Tally page's summary and checks; prog:<book>: one book's masters progress), when it last worked and whether its last
// try failed. The review of 07041bcdd: a mark is its own read's: the computers' (light) mark the chips, the top bar and
// the computers' state; the summary's the Entries cells; a book's progress that book's row only; the page's one line
// says any of them. A mark goes with the next good read of its key, when its row is no longer shown (forget), when it
// was not tried again for 2 minutes (KEEP: a company closed, a row no longer read), and on sign-out / another client
//   TStale.ok(k) / TStale.fail(k, e, again)   the read's answer, or its failure and how to ask it again
//   TStale.now(keys)   null, or {at, words: "Could not check just now, trying again", as: "as of 14:02 IST"} for those
//                  keys (all when none given; at: the oldest last good read among the failing ones; 0 = never read)
//   TStale.forget(k) / TStale.reset(prefix)   a row gone / everything (or every key that starts with prefix)
//   TStale.clock() the moment the computers' state is judged at: the last good read while their read fails, so a beat
//                  FinCom could not fetch never ages into "offline"
//   tallyMark(p)   a status ({level, text, ...}) as last known: no green tick, the words and the time added
const TStale = {
  by: {}, WORDS: "Could not check just now, trying again", KEEP: 120000, t: 0,
  ok(k){ this.by[k] = {okAt: Date.now(), err: ""}; },
  live(x){ return !!(x && x.err && Date.now() - (x.errAt || 0) < this.KEEP); },
  // again: how that read is asked once more. "Trying again" is kept true by TStale itself: every 10 s while a read
  // stands failed and the tab is seen (the reads start from the page's drawings, and a quiet page draws nothing)
  fail(k, e, again){ const x = this.by[k] = this.by[k] || {okAt: 0}; x.err = String((e && e.message) || e || "failed"); x.errAt = Date.now(); x.again = again || null; this.soon(); },
  forget(k){ delete this.by[k]; },
  reset(prefix){
    Object.keys(this.by).forEach(k => { if (!prefix || k.startsWith(prefix)) delete this.by[k]; });
    if (!prefix && this.t){ clearTimeout(this.t); this.t = 0; }
  },
  // (an expired mark is dropped here, and not asked again)
  retry(){
    Object.keys(this.by).forEach(k => { const x = this.by[k]; if (x.err && !this.live(x)) { x.err = ""; x.again = null; } });
    const bad = Object.values(this.by).filter(x => this.live(x));
    if (bad.length && (typeof pollOk !== "function" || pollOk())) bad.forEach(x => { try { if (x.again) x.again(); } catch (e){} });
    return bad.length;
  },
  soon(){
    if (this.t) return;
    this.t = setTimeout(() => { this.t = 0; if (this.retry()) this.soon(); }, 10000);
  },
  clock(now){ const x = this.by.light; return this.live(x) && x.okAt ? Math.min(now, x.okAt) : now; },
  now(keys){
    const bad = (keys ? keys.map(k => this.by[k]) : Object.values(this.by)).filter(x => this.live(x));
    if (!bad.length) return null;
    const at = Math.min(...bad.map(x => x.okAt || 0));
    return {at, words: this.WORDS, as: at ? "as of " + tallyHm(at) : "nothing read yet"};
  }
};
// (the chips' and the top bar's: the firm's computers alone)
function tallyMark(p){
  const st = TStale.now(["light"]);
  if (!st || !p || p.state === "unlinked") return p;
  return Object.assign({}, p, {stale: st, level: p.level === "ok" ? "warn" : p.level, text: p.text + " \u2014 " + st.words.toLowerCase() + " (" + st.as + ")"});
}
function devState(d, now){
  now = TStale.clock(now || Date.now());
  const beat = ((d && d.info) || {}).beat || null;
  if (!beat || !beat.at) return {bridge: "none", tally: "closed", age: Infinity, every: 60};
  // the steady sign (11-Oct-2026, the owner: "shows connected but was not connected"): a beat's age is told from its own
  // time (beat.at, stamped by FinCom's cloud), corrected for this computer's clock (TallyClock). It used to be "when this
  // browser first saw it", so the LAST beat of a bridge that had stopped minutes before, seen late, counted as fresh
  const every = beatEvery(beat);
  const seen = Math.min(now, (Date.parse(beat.at) || now) + TallyClock.skew());
  BeatSeen[d.id] = {at: beat.at, seen};
  const age = Math.max(0, now - seen), poll = 60000;   // next-fix-load: a 30 s bridge's stored beat can be up to ~70 s old (cloud beatWrite) plus this page's 30 s read
  const bridge = age <= (every + 15) * 1000 + poll ? "online" : age <= (3 * every + 30) * 1000 ? "reconnecting" : "offline";
  const tally = ["open", "busy", "closed"].includes(beat.tallyState) ? beat.tallyState : (beat.tally ? "open" : "closed");
  return {bridge, tally, age, every, busySince: beat.busySince || "", at: seen};
}
const TLight = {
  st: {at: 0, busy: false, by: {}},
  refresh(){
    // every 30 s (a small database call; nothing is asked of Tally): a beat comes every 30 s, and "offline" is three missed
    // speed round (27-Oct-2026: one browser left on the Tally page overnight made 7,000 requests an hour, nothing changing):
    // nothing while the tab is hidden (it reads once when shown again); the computers every 30 s, the companies and the
    // stops from FinCom every 5 minutes (they change by a person's action, after which st.at = 0 reads them all again)
    // (25 s: with the 5-second tick, a beat is on the page within 30 s at most)
    if (!TCloud.on() || this.st.busy || Date.now() - this.st.at < 25000 || !pollOk()) return this.st.p || Promise.resolve();
    this.st.busy = true;
    const slow = !this.st.loaded || !this.st.at || Date.now() - (this.st.slowAt || 0) >= SLOW_MS;
    // round 4, item 25: the stops from FinCom still standing, with who and when (null when they cannot be read: before
    // migration-35; then the computer's info.readStop alone says it)
    return this.st.p = Promise.all([slow ? TCloud.restAll("tally_companies?select=company,client_id,device_id,gstin,last_seen,linked_at,linked_by&order=company.asc") : this.st.cos, Cloud.api("tally_devices?select=id,name,created_at,last_seen,info,revoked"),
        slow ? Cloud.api("tally_read_stops?select=id,device_id,action,reason,stopped_at,stopped_by&action=eq.stop&cleared_at=is.null&order=id.desc").then(r => [].concat(r || []), () => null) : this.st.stops])
      .then(([cos, devs, stops]) => {
        if (slow) this.st.slowAt = Date.now();
        TCloud.paneDevs(devs);
        // (next-fix-no-names: every key, removed ones too, for the one numbering and the names a page never shows; created_at
        // for the numbering on every page alike)
        this.st.all = TCloud.seeDevs(devs || []); this.st.devs = this.st.all.filter(d => !d.revoked); this.st.cos = cos || []; this.st.stops = stops; this.st.loaded = true;
        TallyClock.see(this.st.devs, Date.now());
        this.st.by = this.work((cos || []).filter(c => c.client_id), devs || [], Date.now());
        linkByGstin(this.st.cos);
        TStale.ok("light");
      })
      // (a read that failed, or was given up after Cloud.api's wait: said so, what was known kept as of its time, and
      // asked again in 10 s; busy is let go whatever happened)
      .catch(e => { TStale.fail("light", e, () => TLight.refresh()); })
      .then(() => {
        this.st.at = Date.now() - (TStale.by.light.err ? 15000 : 0); this.st.busy = false;
        // the top bar follows a change of state at once; nothing else is redrawn while someone types. The open client's
        // last read and "reading now" are part of it (review of 02-Oct-2026: the Post page said "last read 15:34" at
        // 17:43 because a new read time alone never drew the page again)
        // quiet refresh (14-Oct-2026): Home too is drawn only when what it shows changed (it was drawn at every look, every
        // 30 s); the Clients page's Tally column (st.by) is part of what is compared
        const sig = this.sigNow();
        const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
        if (sig !== this.sig && !typing){ this.sig = sig; quietRender(); }
      });
  },
  // what the page shows from the heartbeats, as one string: the top bar's sign, the open client's last read and "reading
  // now", the Tally sign here, the Clients page's Tally column, and on the Tally page or panel each computer's state (its
  // times to the minute, as shown). A heartbeat that changes none of it draws nothing
  sigNow(){
    try {
      const co = typeof CO === "function" && S.view === "company" ? CO() : null, l = co ? tallyLine(co) : null, h = tallyHere(co), t = tallyStatus(co);
      const tallyPage = !!S.tallyPanel || (S.view === "home" && S.homeTab === "tally") || (S.view === "company" && S.tab === "export");
      // on the Tally page or panel everything a computer sent is shown (its bridges, their words, the requests), so all of
      // it is compared; a time is compared to the minute (as shown), so a beat whose times alone moved draws nothing
      const minute = (k, v) => (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(v) ? v.slice(0, 16) : v);
      const devs = tallyPage ? JSON.stringify((this.st.devs || []).map(d => [d.id, d.name, d.last_seen, d.info]), minute) : null;
      return JSON.stringify([TStale.now(), t.parts || {}, t.state, t.label, l ? [l.state, l.read, l.reading, l.text] : null, h.code, h.label, typeof FCOwn == "object" ? FCOwn.icon() : 0, S.view === "home" ? this.st.by : null, devs]);
    } catch (e){ return String(Date.now()); }
  },
  // client id -> {level: ok | warn | bad, short, say}
  work(cos, devs, now){
    const by = {}, dev = {};
    devs.filter(d => !d.revoked).forEach(d => { dev[d.id] = d; });
    const when = t => fmtDateTime(t);
    const rank = {bad: 3, warn: 2, ok: 1};
    cos.forEach(c => {
      const d = dev[c.device_id]; if (!d) return;
      const nm = tallyPcLabel(d), beat = (d.info || {}).beat || null, seen = Date.parse((beat && beat.at) || d.last_seen || 0) || 0, ds = devState(d, now);
      let x;
      if (!beat || ds.bridge === "offline") x = {level: "bad", short: "computer off", say: "No word from " + nm + (seen ? " since " + when(seen) : "") + ": the computer or its bridge is off, or it has no internet."};
      else {
        const co = (beat.companies || []).find(k => k.name === c.company), at = co && Date.parse(co.at);
        // a late beat is not news (the steady sign, 11-Oct-2026): no "reconnecting…"; offline only after three missed beats
        if (ds.tally === "busy") x = {level: "warn", short: "Tally busy", say: "Tally on " + nm + " is open but answering slowly (a long report or a message box?); the bridge asks again by itself."};
        else if (ds.tally === "closed") x = {level: "warn", short: "Tally closed", say: "Tally is not open on " + nm + "."};
        else if (!co) x = {level: "warn", short: "not updated yet", say: c.company + " has no copy on " + nm + " yet: it comes with the next update (" + (beat.dailyAt || "20:00") + ")."};
        else if (co.waiting) x = {level: "warn", short: co.waiting + " day" + (co.waiting === 1 ? "" : "s") + " to send", say: co.waiting + " day(s) of " + c.company + " wait on " + nm + " to go to FinCom (the internet or FinCom's cloud was not reachable)."};
        else if (!at || now - at > 36 * 3600000) x = {level: "warn", short: at ? "updated " + when(at) : "not updated yet", say: c.company + " was last updated from Tally " + (at ? "on " + when(at) : "never") + ". From Tally \u2192 Update from Tally."};
        else x = {level: "ok", short: "updated " + when(at), say: c.company + " is up to date as of " + when(at) + " (" + nm + ")."};
        if (beat.updating && x.level !== "bad") x.short = "updating now";
      }
      const had = by[c.client_id];
      if (!had || rank[x.level] > rank[had.level]) by[c.client_id] = x;
    });
    return by;
  },
};


// FinCom Bridge 2.1.3 reads Tally only after an event (a client opened here, Update from Tally, a posting, the nightly catch-up):
// Tally cannot send changes by itself, so FinCom says in one line a client how its Tally stands, from the bridge's
// heartbeat, with one button, Update from Tally:
//   "Connected · Tally open on NWS144 · last read 15:34" | "Tally not open on NWS144" | "NWS144 is offline" |
//   "Tally is not answering on NWS144 since 12:28" | "Reading paused on NWS144" (FinCom 2.3.5: the cards' words)
// {state: open | closed | offline | notanswering | paused, level, text, computer, read}; null when no Tally computer
// keeps this client's company (and the bridge here does not have it open)
function tallyHm(t){
  const ms = typeof t === "number" ? t : Date.parse(String(t || ""));
  if (!ms) return "";
  return istDay(ms) === istDay(Date.now()) ? fmtTime(ms) : fmtDateTime(ms);
}
// d0: the computer key whose bridge has the company open now (src/js/98-link-record.js tallyServe; the owner, 06-Nov-2026:
// a link belongs to the company, not to one Windows login's bridge), else the link's
function tallyLine(co, d0){
  if (!co) return null;
  const st = (typeof TLight === "object" && TLight.st) || {}, now = Date.now();
  const link = tallyRowOf(co, st.cos);
  const dev = link && (d0 || (st.devs || []).find(d => d.id === link.device_id && !d.revoked));
  let comp = "", beat = null, bridge = "online", tally = "closed", since = "", paused = false, read = "", notOpen = false;
  if (dev){
    const info = dev.info || {}, ds = devState(dev, now);
    beat = info.beat || {}; comp = tallyPcLabel(dev);
    bridge = ds.bridge; tally = ds.tally; since = beat.notAnsweringSince || ""; paused = !!beat.paused;
    const cb = (beat.companies || []).find(k => k.name === link.company) || {};
    read = cb.lastRead || beat.lastRead || cb.at || "";
    // 23-Oct-2026 (next-fix-tally-link): Tally open on the computer, but with other companies open and not this one (the
    // heartbeat lists the open ones): said so, not "Connected" (Salesify's card said Linked · reading while only VMS
    // EVENTS was open on NWS144). Bridges that send no list: as before
    const lists = [beat.open].concat(Object.values(info.bridges || {}).map(b => b && b.open)).filter(Array.isArray);
    const k = n => ledNm(String(n || "")).toLowerCase();
    notOpen = lists.length > 0 && !lists.some(l => l.some(n => k(n) === k(link.company)));
  } else if (!(typeof TCloud === "object" && TCloud.on()) && typeof Bridge === "object" && Bridge.on() && Bridge.up() && Bridge.openFor(co) && Bridge.openFor(co).name){
    // (24-Oct-2026: only without FinCom's cloud: with it, the cloud's link alone says a client is linked; a Tally name left
    // on a client, matched by the bridge here, made "Testing AAD" look linked to GARG SHEKHAR & COMPANY)
    // no word from the cloud for it: the bridge on this computer
    const b = Bridge.st || {}, man = (typeof LK === "object" && LK.fr ? (LK.fr() || {}).man : null) || {};
    comp = "this computer"; tally = b.tallyState || (b.tallyUp ? "open" : "closed");
    since = (b.stuck && b.stuck.since) || ""; paused = !!b.paused; read = man.readAt || man.seen || "";
  } else return null;
  // "Reading now…": the bridge says a read is going on (beat.updating), or Update from Tally was asked here and no newer read
  // has come in yet (for three minutes at most)
  const ask = TallyAsk[co.id], updating = !!(beat && beat.updating);
  const reading = updating || !!(ask && now - ask.at < 180000 && !((Date.parse(read || 0) || 0) > ask.before));
  // next-tally-own-status (review of 1d3bce162, M1/M2/M4): the client's computer is not this person's own bridge's: the
  // state and text are kept for what asks them (posting's reasons, Update now); what is SHOWN of it is say and tone:
  // the data's line only, grey: never that computer's name, nor its Tally open, closed, paused or offline
  const far = !!dev && (typeof FCOwn != "object" || ((FCOwn.bridge() || {}).dev || {}).id !== dev.id);
  const o = (state, level, text) => ({state, level, text, computer: comp, read, reading, far, tone: far ? "no" : level, say: far ? (typeof FCOwn == "object" ? FCOwn.line(co, {company: link.company, line: {read}}) : "Read from Tally") : text});
  // FinCom 2.3.5: the same words as the Tally page's cards (Connected / Offline / Tally not open / Reading stopped / paused)
  if (bridge === "offline" || bridge === "none") return o("offline", "bad", pcCap(comp) + " is offline");
  // round 4, item 25: a stop from FinCom on the client's computer (or on all computers) comes before everything but
  // offline: "Reading stopped by <name> at <time>: <reason>"; the line's Resume (owners) and Update from Tally look at .stop
  const stop = dev ? tallyStopOn(dev) : null;
  if (stop) return Object.assign(o("stopped", "bad", "Reading stopped " + (stop.who ? "by " + stop.who : "from FinCom") + (stop.at ? " at " + tallyHm(stop.at) : "") + ": " + (stop.reason || "no reason given")), {stop});
  if (tally === "closed") return o("closed", "warn", "Tally not open on " + comp);
  if (since) return o("notanswering", "bad", "Tally is not answering on " + comp + " since " + tallyHm(since));
  if (paused) return o("paused", "warn", "Reading paused on " + comp);
  if (notOpen) return Object.assign(o("notopen", "warn", link.company + " is not open in Tally on " + comp), {company: link.company});
  // next-tally-own-status: "Connected · Tally open" only of this person's own bridge's computer; read in another's: the data's words
  return o("open", "ok", "Connected \u00b7 Tally open on " + comp + (read ? " \u00b7 last read " + tallyHm(read) : ""));
}
// the stop from FinCom standing on a computer, as the per-client line needs it: the one for all computers, else the
// computer's own (tally_read_stops read by TLight, or by the Tally page), else the computer's info.readStop from its
// heartbeat (no name then). {who, at, reason, all, deviceId, computer} or null
function tallyStopOn(dev){
  const st = (typeof TLight === "object" && TLight.st) || {}, lists = [st.stops, typeof TCloud === "object" && TCloud.pane && !TCloud.pane.noControl ? TCloud.pane.stops : null];
  const list = lists.find(l => Array.isArray(l));
  let row = null, all = false;
  if (list){ const a = list.find(x => !x.device_id && !x.cleared_at), own = list.find(x => x.device_id === dev.id && !x.cleared_at); row = a || own || null; all = !!a; }
  // with a list at hand it decides (a computer's readStop can lag a resume by one heartbeat); without one, the heartbeat
  const rs = !list && dev.info ? dev.info.readStop : null;
  if (!row && !(rs && (rs.by === "fincom" || (rs.reason && !rs.by)))) return null;
  const who = row && row.stopped_by && typeof memberName === "function" ? memberName(row.stopped_by) : "";
  return {who, at: (row && row.stopped_at) || (rs && rs.at) || "", reason: (row && row.reason) || (rs && rs.reason) || "", all, deviceId: dev.id, computer: tallyPcLabel(dev)};
}
// the stop standing on the computer that keeps a client's company (null when none)
function tallyStopFor(cid){
  const co = S.companies && S.companies[cid];
  const l = co ? tallyLine(co) : null;
  return l && l.state === "stopped" ? l.stop : null;
}
// Update from Tally asked here, per client: {at, before (the last read then)}, for "Reading now…" until a newer read comes in
const TallyAsk = {};
function tallyAskedRead(cid){
  const co = S.companies && S.companies[cid];
  let before = 0; try { const l = co ? tallyLine(co) : null; before = Date.parse((l && l.read) || 0) || 0; } catch (e){}
  TallyAsk[cid] = {at: Date.now(), before};
  try { if (typeof TLight === "object") TLight.st.at = 0; } catch (e){}
}
// a heartbeat passed on at once by FinCom's cloud (tally-ingest broadcasts "beat" on the firm's channel when the last
// read, a read going on, or Tally's state changed; Live in src/js/54): the computer's beat as FinCom keeps it, merged
Object.assign(TLight, {
  beatIn(m){
    if (!m || !m.device || !m.beat || typeof m.beat !== "object") return false;
    let hit = false;
    const was = this.sigNow();
    [].concat(this.st.devs || [], (TCloud.pane && TCloud.pane.devices) || []).forEach(d => {
      if (!d || d.id !== m.device) return;
      d.info = Object.assign({}, d.info || {}); d.info.beat = Object.assign({}, d.info.beat || {}, m.beat); hit = true;
      // 2.1.5 (migration-35): the bridge's own entry follows too (its requests, a stop by itself, paused, when heard
      // from), and the stop from FinCom standing for this computer
      const bid = m.beat.bridge;
      if (bid && d.info.bridges && d.info.bridges[bid]){
        const b = Object.assign({}, d.info.bridges[bid]);
        ["reqs", "readStopped", "paused", "at", "tallyState", "open", "tallyRetry"].forEach(k => { if (m.beat[k] !== undefined) b[k] = m.beat[k]; });
        d.info.bridges = Object.assign({}, d.info.bridges, {[bid]: b});
      }
      if (m.beat.readStop !== undefined) d.info.readStop = m.beat.readStop;
    });
    // quiet refresh (14-Oct-2026): a beat comes every 30 s from each bridge (every 10 s with three); the page is drawn
    // only when the beat changed something it shows (a new last read, a read going on, Tally's state), never for its time alone
    if (hit){ const now = this.sigNow(); if (now !== was){ this.sig = now; quietRender(); } }
    // a computer not in the list (new, or one revoked that still beats): read once, not at its every beat (speed round)
    else { const u = this.st.unknown = this.st.unknown || {}; if (Date.now() - (u[m.device] || 0) > SLOW_MS){ u[m.device] = Date.now(); this.st.at = 0; this.refresh(); } }
    return hit;
  },
  // the Post page and the Tally panel look again every 30 s while they are open (a read may have come in), and every
  // few seconds while a read asked for here is awaited
  tick(){
    // every view (the steady sign, 11-Oct-2026): the top bar's sign reads the heartbeats every 30 s wherever one is, not
    // only on a client's pages (on Home it kept the last answer it had until something else drew the page)
    if (typeof document !== "object" || document.visibilityState !== "visible" || !TCloud.on()) return;
    const cid = S.view === "company" ? S.coId : null, ask = cid ? TallyAsk[cid] : null;
    if (ask && Date.now() - ask.at < 180000 && Date.now() - this.st.at > 5000) this.st.at = 1;   // the computers only (st.at = 0 reads all)
    this.refresh();
  }
});
if (typeof setInterval === "function") setInterval(() => { try { TLight.tick(); } catch (e){} }, 5000);
// speed round (27-Oct-2026): a tab shown again reads once at once (the computers; the Tally page its own lines too)
if (typeof document === "object" && document.addEventListener) document.addEventListener("visibilitychange", () => {
  if (!pollOk()) return;
  try { if (TCloud.on()){ TLight.st.at = 0; TLight.refresh(); TCloud.paneShown(); } } catch (e){}
});
// when the client's books were last read from Tally ("Books as of 15:34"): the bridge's last read of its company, else
// when FinCom's copy was last brought in. Never shown as "now": entries made in Tally since then come at the next event
// the time "Books as of" gives, in plain words: FinCom Bridge's last read of the company from Tally (its readAt, the
// Tally computer's lastRead), its last check of FinCom's copy against Tally (state.seen), the last Day Book read into
// FinCom, or when the books on this page were brought in
const BOOKS_ASOF_WHY = {read: "the bridge's last read of this company in Tally", seen: "the bridge's last check of these books against Tally",
  daybook: "the last Day Book read into FinCom", books: "when these books were last brought into FinCom"};
function booksAsOf(cid){
  cid = cid || S.coId;
  const co = S.companies && S.companies[cid];
  const l = co ? tallyLine(co) : null, bk = typeof TCloud === "object" ? TCloud.book(cid) : null, st = (bk && bk.state) || {};
  const man = typeof LK === "object" && LK.fr && cid === S.coId ? ((LK.fr() || {}).man || {}) : {};
  // what the time is, said with it (the owner's finding of 05-Oct-2026: "books as of 13:59 IST" did not say what 13:59 was)
  const cands = [[l && l.read, "read"], [st.readAt, "read"], [man.readAt, "read"], [st.seen, "seen"], [man.seen, "seen"]].filter(x => x[0] && Date.parse(x[0]))
    .sort((a, b) => Date.parse(b[0]) - Date.parse(a[0]));
  let at = cands.length ? cands[0][0] : "", what = cands.length ? cands[0][1] : "";
  if (!at && S.books && S.books.cid === cid){
    const f = booksFresh(S.books, cid), m = S.books.meta || {};
    at = f.at; what = !at ? "" : at === String(st.seen || "") || at === String(man.seen || "") ? "seen" : /day book files/i.test(String(m.file || "")) ? "daybook" : "books";
  }
  if (!at) return null;
  return {at, what, why: BOOKS_ASOF_WHY[what] || "", text: "Books as of " + tallyHm(at) + (BOOKS_ASOF_WHY[what] ? " (" + BOOKS_ASOF_WHY[what] + ")" : ""),
    say: "Tally cannot send its changes by itself: entries made in Tally after " + tallyHm(at) + " come in at the next update (opening this client, Update from Tally, or the nightly catch-up)."};
}
// FinCom Bridge 2.1.4 asks Tally for no balance (its /balances, /tb and /ledgerbalance answer only from its own copy, and
// on most companies with an error). The owner's decision of 02-Oct-2026: every balance FinCom shows (Look up, the books'
// opening balances, the bank check after a posting) is worked out from FinCom's cloud copy, openings plus entries, and
// is shown with this line, never with an error: "Balance from FinCom's copy · books as of 15:34"
function copyLine(cid){ const a = booksAsOf(cid); return "Balance from FinCom's copy \u00b7 books as of " + (a ? tallyHm(a.at) + (a.why ? " (" + a.why + ")" : "") : "the last update"); }
Object.assign(TCloud, {
  // the view tally_balances (migration-32): each ledger's opening, its entries from the book's start, and the closing.
  // The source of every balance from FinCom's copy. null: not asked yet; false: not on this cloud (an older environment
  // without migration-32: then, and only then, tally_tb / tally_ledger / the ledger masters, as before). Any other error
  // reading the view is shown as an error, never answered from the older functions
  hasView: null,
  async viewRows(bk){
    if (this.hasView === false || !bk || !bk.book) return null;
    try {
      const rows = await this.restAll("tally_balances?select=ledger,parent,open,closing,last_day&book_id=eq." + encodeURIComponent(bk.book));
      this.hasView = true;
      // migration-32's view keeps the ledgers deleted in Tally (deleted_at); migration-33's leaves them out itself. Left
      // out here too, for a cloud with migration-32 only (one with a figure all the same is kept, so the total stays whole)
      const del = await this.deletedNames(bk);
      return del.size ? rows.filter(r => !(del.has(ledNm(r.ledger)) && !num(r.open) && !num(r.closing))) : rows;
    } catch (e){
      if (!/tally_balances|does not exist|PGRST2\d\d|schema cache|404/i.test(String((e && e.message) || e))) throw e;
      this.hasView = false;
      return null;
    }
  },
  // every ledger's opening, movement and closing on a date (Tally's signs: a debit is negative), from the view
  // tally_balances (migration-32, applied on staging 02-Oct-2026; migration-33 also leaves out deleted ledgers):
  //   - a date on or after the last day the copy holds: the view's closing;
  //   - a date inside the copy: the view's opening plus the entries from the book's first day to the date
  //     (tally_period over the same day totals the view sums, tally_ledger_day; amount = credit - debit).
  // Only where the view is missing (an older cloud without migration-32), or for a date before this book begins (an
  // earlier year, another book), the trial balance function tally_tb, as before
  // migration-37 (item 13): tally_balances_on(p_book, p_as_on) answers a date inside the copy in one request (opening,
  // movement and closing a ledger; deleted and merged ledgers left out). null when the function is not on this cloud
  // (then the view plus tally_period, as before); any other error is an error
  hasBalOn: null,
  async balOn(bk, asOn){
    if (this.hasBalOn === false || !bk || !bk.book) return null;
    try { const rows = await this.rpcAll("tally_balances_on", {p_book: bk.book, p_as_on: this.iso(asOn)}); this.hasBalOn = true; return [].concat(rows || []); }
    catch (e){
      if (!/tally_balances_on|PGRST202|Could not find the function|schema cache|does not exist|404/i.test(String((e && e.message) || e))) throw e;
      this.hasBalOn = false; return null;
    }
  },
  async balRows(cid, asOn){
    const bk = this.book(cid), from = bk ? this.d8(bk.from || "") : "", last = bk ? this.d8(bk.to || "") : "";
    asOn = String(asOn);
    if (bk && from && asOn >= from){
      if (!(last && asOn >= last)){
        const on = await this.balOn(bk, asOn);
        if (on) return on.map(r => ({ledger: r.ledger, parent: r.parent || "", open: num(r.open), movement: r2(num(r.movement)), closing: r2(num(r.closing))}));
      }
      const v = await this.viewRows(bk);
      if (v){
        if (last && asOn >= last) return v.map(r => ({ledger: r.ledger, parent: r.parent || "", open: r.open, movement: r2(num(r.closing) - num(r.open)), closing: r.closing}));
        return this.viewAt(v, await this.period(cid, from, asOn), bk);
      }
    }
    const rows = await this.rpcAll("tally_tb", {p_client: cid, p_as_on: this.iso(asOn)}) || [];
    const del = bk ? await this.deletedNames(bk) : new Set();
    // a ledger deleted in Tally has no entries left; one with a figure all the same is kept, so the total stays whole
    return del.size ? rows.filter(r => !(del.has(ledNm(r.ledger)) && !num(r.movement) && !num(r.closing))) : rows;
  },
  // the view's rows on a date inside the copy: each ledger's opening plus its entries to the date (per: tally_period from
  // the book's first day). Entries on a ledger with no row in the view (no master, or deleted in Tally with entries left)
  // are kept as rows of their own, so the trial balance stays whole
  viewAt(v, per, bk){
    const mv = new Map(), par = new Map();
    (per || []).forEach(r => { mv.set(r.ledger, r2((mv.get(r.ledger) || 0) + num(r.cr) - num(r.dr))); if (r.parent) par.set(r.ledger, r.parent); });
    const seen = new Set(), out = v.map(r => { const m = mv.get(r.ledger) || 0; seen.add(r.ledger); return {ledger: r.ledger, parent: r.parent || "", open: r.open, movement: m, closing: r2(num(r.open) + m)}; });
    mv.forEach((m, l) => { if (!seen.has(l) && Math.abs(m) >= 0.005) out.push({ledger: l, parent: par.get(l) || "", open: 0, movement: m, closing: m}); });
    return out;
  },
  // one ledger's balance at the end of a day, a debit positive: from the view (its closing, or its opening plus the
  // ledger's entries to the day, tally_ledger); only without the view, the opening of the next day (tally_ledger)
  async ledgerAt(cid, led, asOn){
    asOn = Audit.ymd(asOn);
    if (!this.on()) throw new Error("not signed in to the firm account");
    if (!this.has(cid)) await this.status(cid);
    const bk = this.book(cid);
    if (!bk) throw new Error("FinCom's copy of these books is not in the cloud yet");
    const from = this.d8(bk.from || ""), last = this.d8(bk.to || ""), k = ledNm(led);
    if (from && String(asOn) >= from){
      const v = await this.viewRows(bk);
      if (v){
        const hit = v.filter(r => ledNm(r.ledger) === k);
        if (last && String(asOn) >= last) return -r2(hit.reduce((t, r) => t + num(r.closing), 0));
        const j = await this.rpc("tally_ledger", {p_client: cid, p_ledger: led, p_from: this.iso(from), p_to: this.iso(asOn)});
        if (!j || j.none) throw new Error("FinCom's copy of these books does not reach " + FC.when(asOn) + " yet");
        const moved = [].concat(j.lines || []).reduce((t, x) => t + num(x[5]), 0);
        return -r2(hit.reduce((t, r) => t + num(r.open), 0) + moved);
      }
    }
    const next = Audit.ymd(addDays(Audit.iso(asOn), 1));
    const j = await this.rpc("tally_ledger", {p_client: cid, p_ledger: led, p_from: this.iso(next), p_to: this.iso(next)});
    if (!j || j.none) throw new Error("FinCom's copy of these books does not reach " + FC.when(asOn) + " yet");
    return -r2(num(j.open));
  },
  // the opening balances on a day, as TallyRead.balances takes them: from the view (its openings on the book's first day,
  // else its balances on the day before, TCloud.balRows); only without the view, the ledger masters' openings (on the
  // first day) or the cloud's trial balance on the day before (tally_tb)
  async openings(cid, from){
    if (!this.has(cid)) await this.status(cid);
    const bk = this.book(cid);
    if (!bk) return null;
    let rows = null;
    if (this.d8(bk.from) === String(from)){
      const v = await this.viewRows(bk);
      if (v) rows = v.map(r => ({name: r.ledger, parent: r.parent || "", open: String(r.open), close: ""}));
      if (!rows){ const led = await this.restAll("tally_ledgers?select=name,parent,open&merged_into=is.null&order=name&book_id=eq." + encodeURIComponent(bk.book)); rows = led.map(l => ({name: l.name, parent: l.parent, open: String(l.open), close: ""})); }
    } else {
      const t = await this.balRows(cid, Audit.dayBefore(from)) || [];
      rows = t.map(r => ({name: r.ledger, parent: r.parent || "", open: String(r.closing), close: ""}));
    }
    return {ledgers: rows, from, openOnly: true, company: bk.company, line: copyLine(cid)};
  }
});
// The bank check after a posting counts only once each entry FinCom posted to the statement is read back: confirmed in
// Tally (read back after posting) and in FinCom's copy (the copy read after it was posted). The lines still waiting
function bankNotReadBack(rows, cid){
  const a = booksAsOf(cid), at = a ? Date.parse(a.at) : 0;
  return (rows || []).filter(r => r.state === "sent" && !r.postedOptional &&
    (r.checking || (r.postedVia === "bridge" && r.postVerified !== true && r.postByReply !== true) || (r.sentAt && (!at || Date.parse(r.sentAt) > at))));
}
// Update from Tally for a client: the bridge here when it has the company open, else the client's Tally computer through
// FinCom's cloud (the bridge reads at once, also while its background reading is paused)
function tallyUpdateNow(cid){
  cid = cid || S.coId;
  // round 4, item 25: while FinCom has stopped reading on the client's computer, nothing is asked (the bridge would not
  // read anyway); the Tally page is where an owner resumes it
  const stop = tallyStopFor(cid);
  if (stop) return toast("Reading is stopped by " + (stop.who || "FinCom") + " (" + (stop.reason || "no reason given") + "); resume it on the Tally page");
  tallyAskedRead(cid); render();
  // next-fix-masters-bar: FinCom's cloud's progress (app/src/lib/tallyNow.js, when loaded) looked at often for a while
  try { if (typeof FCTallyNow === "object" && FCTallyNow.nowSoon) FCTallyNow.nowSoon(); } catch (e){}
  if (cid === S.coId) return doAct("keepNow");
  if (typeof TCloud !== "object" || !TCloud.on()) return toast("Sign in to the firm account to ask the Tally computer.");
  TCloud.rpc("tally_want_update", {p_client: cid, press: true}).then(j => toast(j && j.ok ? "The Tally computer is asked to update now; the books here follow in a few minutes." : "No Tally computer is linked to this client yet."),
    e => toast("Could not ask the Tally computer: " + ((e && e.message) || e)));
}
// a client opened in FinCom wakes the computer that keeps its Tally company for one light update (only what changed in
// Tally since the last read): through FinCom's cloud (tally-ingest, kind "wake"; the bridge's own channel), and the
// bridge here when the company is open on this computer. At most once every 5 minutes a client from this page; the
// bridge holds back a second one within its own few minutes too. "active": FinCom in use, so the nightly catch-up waits
const TWake = {
  at: {}, activeAt: 0, EVERY: 5 * 60000,
  open(cid){
    if (!cid || Date.now() - (this.at[cid] || 0) < this.EVERY) return false;
    this.at[cid] = Date.now();
    const co = S.companies && S.companies[cid];
    try {
      const here = typeof Bridge === "object" && Bridge.on() && Bridge.up() && co && Bridge.openFor(co);
      if (here && here.name) Bridge.call("/wake", {what: "open", company: here.name}, 10000).catch(() => {});
    } catch (e){}
    if (typeof TCloud === "object" && TCloud.on()) this.send({kind: "wake", what: "open", client: cid});
    return true;
  },
  active(){
    if (typeof TCloud !== "object" || !TCloud.on() || Date.now() - this.activeAt < 10 * 60000) return;
    this.activeAt = Date.now();
    this.send({kind: "wake", what: "active"});
  },
  // a cloud without the wake kind yet (tally-ingest before 2.1.3) answers an error: nothing else depends on it
  send(body){ try { return TCloudUp.post(body, {}).catch(() => null); } catch (e){ return Promise.resolve(null); } }
};
if (typeof document === "object") document.addEventListener("pointerdown", () => { try { TWake.active(); } catch (e){} }, true);

// A Tally company whose GSTIN is exactly one client's GSTIN is linked to that client by itself (review item 6).
// Not when a person unlinked it by hand (linked_at set, no client), and not when two clients share the GSTIN:
// those are offered in Books in the cloud with one click (gstinMatch). The server's link checks the PAN part again.
const gstinKey = g => String(g || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
// byG (linkByGstin's, made once a call): the live clients by GSTIN, in S.companies' order
function gstinMatch(company, byG){
  const g = gstinKey(company && company.gstin);
  if (!GSTIN_RE.test(g)) return null;
  const hits = byG ? byG.get(g) || [] : Object.values(S.companies || {}).filter(c => !c.deleted && gstinKey(c.gstin) === g);
  return hits.length === 1 ? hits[0] : null;
}
const linkTried = new Set();
// 23-Oct-2026: the one rule (server/_shared/tallyname.js autoLinkFor) with the clients linked to another company already
// left out: a company is never moved to them, or a second one added to them, by itself
// ctx (tallyLinkCtx, linkByGstin's): the same rows, clients and taken ids, worked out once for every company of a call
function tallyAutoClient(company, ctx){
  const x = ctx || tallyLinkCtx();
  // next-link-choose: and never when another of the firm's companies looks alike or has its GSTIN (a person chooses)
  return autoLinkFor(company, x.clients, x.taken(company.name), x.others);
}
// next-fix-hang (FINCOM-APP-STAGING-M, home/clients 23-Dec-2026: 3,981 ms in one turn after TLight's read): linkByGstin
// built the rows, the taken ids, the others and the clients by GSTIN again for every unlinked company (each earlier year of
// a client: same GSTIN, never linked by itself, so asked again at every read): companies x (companies + clients)
function tallyLinkCtx(){
  const rows = [].concat((typeof TLight === "object" && TLight.st.cos) || [], (typeof TCloud === "object" && TCloud.pane.companies) || []);
  // a client id is taken for a company unless every linked row of that id is the company itself
  const names = new Map();
  rows.forEach(r => { if (r && r.client_id){ const id = String(r.client_id); (names.get(id) || names.set(id, new Set()).get(id)).add(r.company); } });
  const all = new Set(names.keys()), only = new Map();
  names.forEach((ns, id) => { if (ns.size === 1){ const n = [...ns][0]; (only.get(n) || only.set(n, []).get(n)).push(id); } });
  const taken = (name) => { const drop = only.get(name); if (!drop) return all; const s = new Set(all); drop.forEach(id => s.delete(id)); return s; };
  return {clients: Object.values(S.companies || {}), taken, others: rows.map(r => ({company: r && r.company, gstin: r && r.gstin, client: r && r.client_id}))};
}
function linkByGstin(cos){
  if (!TCloud.on()) return;
  let ctx = null, byG = null;
  (cos || []).forEach(c => {
    if (c.client_id || c.linked_at || linkTried.has(c.company)) return;
    if (!byG){ byG = new Map(); Object.values(S.companies || {}).forEach(k => { if (k.deleted) return; const g = gstinKey(k.gstin); (byG.get(g) || byG.set(g, []).get(g)).push(k); }); }
    const k = gstinMatch(c, byG);
    if (!k) return;
    // (a GSTIN autoLinkFor takes as one: it looks no further than the clients of that GSTIN, here k alone)
    if (!ctx) ctx = tallyLinkCtx();
    const m = tallyAutoClient({name: c.company, gstin: c.gstin}, TN_GST.test(gstinKey(c.gstin)) ? Object.assign({}, ctx, {clients: [k]}) : ctx);
    if (!k || !m || m.client.id !== k.id) return;
    linkTried.add(c.company);
    TCloud.rpc("tally_company_link", {p_company: c.company, p_client: k.id})
      .then(() => { c.client_id = k.id; if (!k.tallyName){ k.tallyName = c.company; Store.saveCompany(k); } TLight.st.at = 0; toast(c.company + " linked to " + k.name + " (same GSTIN " + k.gstin + ")."); render(); },
        err => { TCloud.autoErr = "Could not link " + c.company + " to " + k.name + ": " + ((err && err.message) || err); render(); });
  });
}

// One Tally status for every screen (review item 5): the bridge on this computer, else this person's own bridge's
// heartbeat (next-tally-own-status, 13-Nov-2026: FCOwn, app/src/lib/ownBridge.js; never the best of the firm's computers:
// "Tally open" is only ever about the person's own Tally), for a client or for the firm. No bridge of their own: what
// waits (the data), then "Last entry from Tally received …" / "No Tally on this computer" (state "far", grey).
// state: none | offline | unlinked | waiting | ok;  level: ok | warn | bad (the pill's colour)
// how fresh the books are, in one sentence used on every page (review of 01-Oct-2026: "Books up to …", "checked with
// Tally to …" and "N days not read yet" were said differently in different places): the last entry, how far FinCom's copy
// has been checked against Tally and when, and the days the bridge has not been able to read yet
function booksFresh(b, cid){
  b = b || S.books || {}; cid = cid || S.coId;
  const meta = b.meta || {}, bk = typeof TCloud === "object" && cid ? TCloud.book(cid) : null, st = (bk && bk.state) || {};
  const man = typeof LK === "object" && LK.fr ? ((LK.fr() || {}).man || {}) : {};
  let last = "";
  (b.vouchers || []).forEach(v => { if (!v.cancel && String(v.date) > last) last = String(v.date); });
  const d8 = x => String(x || "").replace(/-/g, "").slice(0, 8);
  if (!last && bk) last = d8(bk.to);
  const checked = [d8(meta.to), d8(st.doneTo), d8(man.doneTo)].filter(Boolean).sort().pop() || "";
  const at = [String(st.seen || ""), String(man.seen || ""), String(meta.at || "")].filter(Boolean).sort().pop() || "";
  const skipped = Array.from(new Set([].concat(st.skipped || [], man.skipped || []).filter(Boolean))).sort();
  const day = x => fmtDate(tallyDate(x));
  const parts = [last ? "last entry " + day(last) : "no entries yet"];
  if (checked && checked > last) parts.push("checked with Tally to " + day(checked));
  const text = "Books: " + parts.join(", ") + (at ? " (as of " + fmtDateTime(at) + ")" : "") +
    (skipped.length ? "; " + skipped.length + (skipped.length === 1 ? " day" : " days") + " not read from Tally yet (" + skipped.slice(0, 3).map(day).join(", ") + (skipped.length > 3 ? " and " + (skipped.length - 3) + " more" : "") + ")" : "") + ".";
  return {last, checked, at, skipped, text};
}
// round 14c (C6, owner item 5): the cloud copy of a client may hold no entries for the current financial year. The one
// note for every screen that shows the books' figures (BooksAsOf, app/src/parts/TallyLine.jsx): the last entry known
// (the books here, else the cloud copy's end) is before 01-Apr of the current year. "" when there is nothing to say
// BOOKS-03: upTo (yyyymmdd), the last day the page shows: a page that ends before the current year (the statements of a
// complete past year, the copy reaching its last day) has nothing incomplete to say; none given (a page of today's figures), as before
function booksYearNote(cid, upTo){
  cid = cid || S.coId;
  const b = S.books && S.books.cid === cid ? S.books : null;
  let last = "";
  if (b) (b.vouchers || []).forEach(v => { if (v && !v.cancel && String(v.date) > last) last = String(v.date); });
  const bk = typeof TCloud === "object" && cid ? TCloud.book(cid) : null;
  const d8 = x => String(x || "").replace(/-/g, "").slice(0, 8);
  if (!last && bk) last = [d8(bk.to), d8((bk.state || {}).doneTo)].filter(Boolean).sort().pop() || "";
  if (!last) return "";
  const start = d8(fyStartEnd(fyOf(null)).from);
  // (review of 9384c61c2: only when the copy reaches the page's last day; a past year it stops short of keeps the note)
  if (upTo && d8(upTo) < start && last >= d8(upTo)) return "";
  return last < start ? "Current year not yet read from Tally; figures incomplete." : "";
}
function tallyStatus(co){
  if (typeof TLight === "object") TLight.refresh();
  const local = typeof Bridge === "object" && Bridge.on() && Bridge.up();
  const lst = typeof Bridge === "object" ? Bridge.st : {};
  const devs = (typeof TLight === "object" && TLight.st.devs) || [];
  const when = t => fmtDateTime(t);
  // the three parts: the bridge (this computer's, else this person's own), Tally, the company
  const F = typeof FCOwn == "object" ? FCOwn : null, own = F ? F.state() : {}, mine = local || own.state == "ok" || own.state == "away";
  const heard = Date.parse((own.own || {}).at || 0) || 0;
  // (reliability: while FinCom's own read of the computers fails, their own bridge's last known state, never "offline")
  const stale = TStale.now(["light"]);
  // their own bridge's computer, when its heartbeat is that bridge's own (the only bridge of its key, or its main one):
  // told as before (devState: a late beat is not offline, Tally busy); a bridge sharing a key: its own line of the beat
  const od = !local && mine && own.own.dev, ds = od && own.own.beat === (od.info || {}).beat ? devState(od) : null;
  let bridge = local || (ds ? ds.bridge == "online" || ds.bridge == "reconnecting" : own.state == "ok" || (mine && stale)) ? "online" : mine ? "offline" : "none";
  let tally = "closed", busySince = "";
  if (local) { tally = lst.tallyState || (lst.tallyUp ? "open" : "closed"); busySince = lst.busySince || ""; }
  else if (bridge == "online"){ const ob = own.own.beat || {}; busySince = ob.busySince || ""; tally = ds ? ds.tally : ob.tallyState == "busy" ? "busy" : (own.names ? own.names.size || own.noCo : ob.tallyState == "open") ? "open" : "closed"; }
  // the steady sign (11-Oct-2026): going offline, or Tally closing, shows once it has held for a minute (TallySteady);
  // coming back at once
  if (mine){
    const sd = TallySteady.step("status", {bridge, tally, busySince}, bridge + "|" + tally, bridge === "online" && tally !== "closed");
    bridge = sd.bridge; tally = sd.tally; busySince = sd.busySince;
  }
  let company = "";
  if (co){
    // (the client's rows only: tallyRowsBy, made once a drawing, next-fix-clients-fast)
    const cloudRow = (tallyRowsBy((typeof TLight === "object" && TLight.st.cos) || []).get(String(co.id)) || []).some(r => r.client_id === co.id);
    // linked means a Tally company is this client's (in the cloud, or open in Tally through the bridge here);
    // a "Tally name" typed in Client setup alone does not link anything (review recheck: Mastercad)
    company = cloudRow || (local && !!Bridge.openFor(co)) ? "linked" : "unlinked";
  }
  const parts = {bridge, tally, company, busySince};
  // the short words for the header chip (review of 01-Oct-2026: the long label pushed the tabs off the row); the full
  // label and sentence go in its tooltip
  const hhmm = t => istDay(t) === istDay(Date.now()) ? fmtTime(t) : fmtDateTime(t);
  const SHORT = {none: "Tally not set up", offline: "Tally offline" + (heard ? " \u00b7 " + hhmm(heard) : ""), reconnecting: "Tally reconnecting\u2026",
    unlinked: "Tally: not linked", busy: "Tally busy", ok: "Tally in sync"};
  // (reliability: while FinCom's own read fails, the last known state, without a tick, with the words and its time)
  const out = o => { Object.assign(o, {parts, short: o.state === "waiting" ? o.label.replace(/ waiting$/, "") + " for Tally" : SHORT[o.state] || o.label});
    return stale ? Object.assign(o, {stale, level: o.level === "ok" ? "warn" : o.level, label: o.label + " (" + stale.as + ")", say: stale.words + " (" + stale.as + "). " + o.say}) : o; };
  if (stale && !devs.length && !local) return out({state: "unknown", level: "warn", label: stale.words, say: "FinCom could not read the firm\u2019s Tally computers."});
  // (next-fix-local-allow, review of round 3, 4: this browser holds a bridge it may not reach: not "not set up ... Install")
  // (review of round 4, 5 and 6: also this browser's own bridge silent in FinCom's cloud: the leave, never "Offline since")
  if (!local && bridge !== "online" && (mine || !devs.length) && typeof Bridge === "object" && Bridge.leaveOff && Bridge.leaveOff()) return out({state: "far", level: "no", label: F ? F.icon().word : "Not connected on this computer", say: Bridge.say(null, "")});
  if (!local && !devs.length) return out({state: "none", level: "bad", label: "Not set up", say: "FinCom Bridge is not on this computer, and no computer of the firm sends from Tally. Install FinCom Bridge from the Tally page on the computer with TallyPrime."});
  if (bridge === "offline") return out({state: "offline", level: "bad", label: "Offline since " + (heard ? when(heard) : "\u2014"), say: "No word from your FinCom Bridge" + (heard ? " since " + when(heard) : "") + " (three heartbeats missed): the computer or its bridge is off, or it has no internet."});
  const cos = co ? [co] : Object.values(S.companies || {}).filter(c => !c.deleted);
  // the one count of what is for Tally (postCountFor, src/js/59): the same number as the tab, the page and the dashboard
  const waiting = cos.reduce((a, c) => a + (typeof postCountFor === "function" ? postCountFor(c.id) : num((c.stats || {}).waiting)), 0);
  if (co && company === "unlinked") return out({state: "unlinked", level: "warn", label: "Company not linked", say: "No Tally company is linked to " + co.name + ". Link it in Client setup \u2192 Tally, or in Settings \u2192 Books in the cloud."});
  if (waiting > 0) return out({state: "waiting", level: "warn", label: waiting + " entr" + (waiting === 1 ? "y" : "ies") + " waiting", say: waiting + " approved entr" + (waiting === 1 ? "y is" : "ies are") + " not yet in Tally" + (co ? "" : " (all clients)") + "."});
  // nothing ready to post, but bills or postings that need a decision (Post to Tally → Needs your attention): not "in sync"
  const attn = cos.reduce((a, c) => a + (typeof postAttentionFor === "function" ? postAttentionFor(c.id) : 0), 0);
  if (attn > 0) return out({state: "attention", level: "warn", label: attn + " to check in Tally", say: attn + (attn === 1 ? " bill or posting needs" : " bills or postings need") + " your attention under Post to Tally" + (co ? "" : " (all clients)") + "."});
  // the owner's finding of 05-Oct-2026: a line Tally sent that is HELD (tally_recorder_lines.state = 'held') is not in the
  // books, so a book with one is never "in sync": "N received, not yet entered in the books", with the reasons
  const held = typeof AlertHub === "object" && AlertHub.heldFor ? AlertHub.heldFor(co ? [co.id] : cos.map(c => c.id)) : [];
  if (held.length) return out({state: "held", level: "warn", label: AlertHub.heldSay(held.map(l => ({held_why: ""})), true),
    say: held.length === 1 ? "1 entry " + AlertHub.heldSay(held) + "." : held.length + " entries received from Tally are not yet entered in the books" + (co ? "" : " (all clients)") + ": " + [...new Set(held.map(l => pcScrub(l.held_why, "held") || "no reason given"))].slice(0, 3).join("; ") + ". See Tally \u2192 Sync activity."});
  if (tally === "busy") return out({state: "busy", level: "warn", label: "Connected \u2013 Tally busy", say: "The bridge is connected. Tally is open but answering slowly" + (busySince ? " since " + fmtDateTime(Date.parse(busySince)) : "") + " (a long report, or a message box in Tally); the bridge asks again by itself and nothing is lost."});
  // (the client's computer's own words, TLight.by, only when it is this person's own bridge's: M1)
  const tl = co && mine ? tallyLine(co) : null, light = tl && !tl.far && typeof TLight === "object" ? TLight.st.by[co.id] : null, end = "othing waits to be sent." + (light ? " " + light.say : "");
  if (!mine) return out({state: "far", level: "no", label: co ? (F ? F.line(co) : "Read from Tally") : F ? F.icon().word : "Not connected on this computer", say: "Nothing waits to be sent."});
  // (their own bridge answers, their own Tally is closed: never "Connected")
  if (tally === "closed") return out({state: "closed", level: "warn", label: "Tally not open", say: "Your Tally is not open. N" + end});
  return out({state: "ok", level: "ok", label: "Connected & in sync", say: "Tally is connected" + (local ? " on this computer" : "") + " and n" + end});
}
// The top bar's one Tally sign (owner's spec H, 04-Oct-2026): exactly two states. Connected = FinCom Bridge on a computer
// of this firm is online (its heartbeat recent: online, or one beat late) AND Tally is open there with THIS client's
// company (for the firm's own pages: with any company). Anything else is disconnected, with the reason and the fix:
//   bridge (not running / not heard from), internet (the bridge here runs but cannot reach FinCom), tally (TallyPrime
//   closed), nocompany (Tally open, no company), othercompany (a different company is open).
// From what the app already reads: the heartbeats (TLight.st.devs, info.beat: tallyState, open), the client's link
// (TLight.st.cos), and this computer's bridge (Bridge.st, and its beat.missedSince). A computer whose heartbeats stopped
// cannot say why from afar: unless this computer is the one (then its bridge says), the reason names both causes.
// {on, code, computer, company, at ("04-Oct-2026 14:05 IST"), reason, fix, words}
function tallyIst(t){
  // the one formatter for times (fmtDateTime, src/js/01: IST whatever this computer's clock)
  const ms = typeof t === "number" ? t : Date.parse(String(t || ""));
  return ms ? fmtDateTime(ms) : "";
}
// next-fix-no-names: the computers' labels and the scrub (PcName, pcRefused) come with the app's first file
// (app/src/lib/pcName.js); a stand-in here for a page without it (the one-file site): no names said, nothing rewritten
if (!globalThis.PcName) globalThis.PcName = {memo: {}, all: () => [], users: () => [], host: () => "", get: () => ({pc: new Map(), word: () => "a computer"}), label: () => "a computer", rep: (i) => i,
  ofHost: () => "a computer", login: () => "another login", scrub: (t) => t == null ? "" : String(t), deep: (x) => x, refusedHead: (x) => "A FinCom Bridge tried to use bridge " + x.bridge_id + " of another computer key; FinCom refused it."};
if (!globalThis.pcRefused) globalThis.pcRefused = (b) => "This computer key cannot use bridge " + b + ". Ask the firm\u2019s owner.";
// "Which computer is this?" beside a label, or a label itself (data-pc-label): a small box with what the person may know of
// that computer (the owner: its name and logins; staff: ask the owner, or Help & support), app/src/lib/pcLabels.js
const PC_MAP_LINK = '<button type="button" class="linkbtn" data-pc-label="">Which computer is this?</button>';
document.addEventListener("click", e => { const b = e.target && e.target.closest && e.target.closest("[data-pc-label]"); if (b && window.loadPcs){ e.preventDefault(); loadPcs().then(x => x.pcWho(b)); } });
// a computer as a page says it: "this computer", "your Tally computer", "Computer K7R"
function tallyPcLabel(d){ return d && d.id ? PcName.label(d.id) : "the Tally computer"; }
// the cloud's or the bridge's own words, as a page shows them (PcName.scrub)
function pcScrub(t, p){ return PcName.scrub(t, p); }
const pcCap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
function tallyWinUser(u){ return String(u || "").split("\\").pop().trim(); }
// old: the rule before next-tally-link-any-bridge (the poster's own bridge; posting asks it: 98's tallyPostSign)
function tallySignNow(co, old){
  if (typeof TLight === "object") TLight.refresh();
  const now = Date.now(), st = (typeof TLight === "object" && TLight.st) || {};
  // the heartbeats as TLight read them, else as the Tally page read them (the same table, tally_devices)
  const pane = (typeof TCloud === "object" && TCloud.pane) || {};
  const devs = ((st.devs && st.devs.length) ? st.devs : (pane.devices || [])).filter(d => d && !d.revoked);
  const link = co ? ((st.cos && st.cos.length ? st.cos : pane.companies) || []).find(c => c.client_id === co.id) : null;
  const want = co ? (link && link.company) || co.tallyName || co.name : "";
  const same = n => !!co && (norm(n) === norm(want) || norm(n) === norm(co.tallyName || "") || norm(n) === norm(co.name));
  const localOn = typeof Bridge === "object" && Bridge.on(), localUp = localOn && Bridge.up(), lst = (typeof Bridge === "object" && Bridge.st) || {};
  // each computer: its name, whether its heartbeat is recent, Tally's state, the companies open, the last contact
  const pcs = devs.map(d => {
    const info = d.info || {}, beat = info.beat || {}, ds = devState(d, now);
    const open = [].concat(beat.open || []).concat(...Object.values(info.bridges || {}).map(b => [].concat(b.open || []))).map(String).filter(Boolean);
    const at = Date.parse(beat.at || d.last_seen || 0) || 0;
    const win = info.computer || beat.computer || beat.pc || beat.hostname || "";
    return {id: d.id, computer: tallyPcLabel(d), win: win || d.name || "", user: beat.windowsUser || info.user || "", pc: tallyPcLabel(d),
      recent: ds.bridge === "online" || ds.bridge === "reconnecting", tally: ds.tally, open: Array.from(new Set(open)), at};
  });
  // this computer's bridge, answering here (on 127.0.0.1): only then is it "this computer" (round 3, 05-Oct-2026: never
  // guessed from the user or the firm)
  if (localUp){
    const o = (lst.open || []).map(x => x.name), name = lst.computer || "this computer";
    // the same computer AND the same Windows user (11-Oct-2026: NWS144 has a bridge for anshul and one for Ranjeet; the
    // name of the computer alone took one for the other)
    const sameUser = x => !lst.user || !x.user || norm(tallyWinUser(x.user)) === norm(tallyWinUser(lst.user));
    const mine = pcs.find(x => (norm(x.win) === norm(name) || norm(x.computer) === norm(name)) && sameUser(x));
    // its heartbeats not reaching FinCom (no internet there): only after two missed beats (one late beat is not news)
    const noNet = tallyNoNet(lst);
    const me = {id: mine ? mine.id : "local", computer: "this computer", win: name, user: lst.user || "", pc: "this computer", recent: !noNet, local: true, tally: lst.tallyState || (lst.tallyUp ? "open" : "closed"), open: o, at: (typeof Bridge === "object" && Bridge.okAt) || lst.at || now,
      noNet};
    // the last contact: with FinCom's cloud when the bridge here cannot reach it, else the latest of the two
    if (mine) pcs.splice(pcs.indexOf(mine), 1, Object.assign({}, mine, me, {at: noNet ? mine.at : Math.max(mine.at, me.at)})); else pcs.push(noNet ? Object.assign(me, {at: Date.parse(lst.beat.last || 0) || 0}) : me);
  }
  const isOpen = x => x.tally === "open" || x.tally === "busy";
  const has = x => co ? x.open.some(same) : x.open.length > 0;
  // next-tally-other-login (05-Nov-2026): on a Tally computer (this browser's bridge, or one answering here: FCTallySimple)
  // the firm's sign never names another bridge's companies (a shared server: another Windows login's Tally); a client's own
  // company open elsewhere still counts. next-tally-own-status: the firm's pages (no client) only ever the bridge here
  const FS = typeof FCTallySimple === "object" ? FCTallySimple : null, here = localOn || !!(FS && FS.onTallyPc()), ob = here && FS ? FS.ownBridge() || {} : {}, ownDev = (ob.dev || {}).id;
  // a client's company open in another Windows login's Tally of this very computer is not this login's: only another computer counts
  const myPc = here ? norm((localUp && lst.computer) || ob.pc || "") : "", myU = norm(tallyWinUser((localUp && lst.user) || ob.user));
  const away = x => x.id === ownDev || !myPc || norm(x.win || "") !== myPc || !myU || norm(tallyWinUser(x.user)) === myU;
  // next-tally-link-any-bridge (the owner, 06-Nov-2026): a LINKED client's company counts open in the bridge of any login
  // that serves it (src/js/98-link-record.js tallyServe: its GUID and data folder checked); 98 not loaded: as before
  const sv = !old && link && typeof tallyServe == "function" ? tallyServe(want, {device: link.device_id}) : void 0;
  const goods = pcs.filter(x => x.recent && isOpen(x) && has(x) && (x.local || (sv !== void 0 ? !!sv && sv.all.has(x.id) : co && (!here || away(x)))));
  const good = goods.find(x => x.local) || goods.find(x => !link || !link.device_id || x.id === link.device_id) || goods[0];
  const out = (o) => Object.assign({computer: "", company: co ? want : "", at: "", reason: "", fix: "", short: o.computer || ""}, o);
  if (good){
    const company = co ? good.open.find(same) : good.open.join(", ");
    // round 3 (05-Oct-2026): the sign says which computer: this one, the other one, or how many
    // 11-Oct-2026: "ready", and the computer with its Windows user: "Tally ready on NWS144 (anshul)" (the owner: never
    // "via" or "through")
    if (good.local) return out({on: true, code: "ok", local: true, computer: "this computer", pc: good.pc, company, at: tallyIst(good.at), words: "Tally ready on this computer", short: "This computer", through: [good.computer], ids: [good.id]});
    if (goods.length > 1) return out({on: true, code: "ok", computer: goods.map(x => x.computer).join(", "), pc: goods.map(x => x.pc).join(", "), company, at: goods.map(x => x.computer + ": " + tallyIst(x.at)).join(", "), words: "Tally ready on " + goods.length + " computers",
      short: goods.length + " computers", through: goods.map(x => x.computer), ids: goods.map(x => x.id), many: goods.map(x => ({computer: x.computer, company: co ? x.open.find(same) : x.open.join(", "), at: tallyIst(x.at)}))});
    return out({on: true, code: "ok", computer: good.computer, pc: good.pc, company, at: tallyIst(good.at), words: "Tally ready on " + good.pc, short: good.pc, through: [good.computer], ids: [good.id]});
  }
  // the computer that matters: the one linked to this client, else the one heard from last
  const pick = (link && link.device_id && pcs.find(x => x.id === link.device_id)) || (localOn ? pcs.find(x => x.local) : here ? ownDev && pcs.find(x => x.id === ownDev) : pcs.slice().sort((a, b) => (b.recent - a.recent) || (b.at - a.at))[0]);
  const off = (code, reason, fix, x) => out({on: false, code, ids: x && x.id ? [x.id] : [], computer: x ? x.computer : "", pc: x ? x.pc || x.computer : "", at: x && x.at ? tallyIst(x.at) : "", reason, fix,
    words: code === "othercompany" && x ? "Tally is open on " + x.computer + " with a different company" : "Tally not connected" + (x && x.at ? ". Last seen on " + x.computer + " at " + tallyIst(x.at) : ""),
    short: x ? x.computer : "No Tally"});
  const coName = co ? want : "the client's company";
  if (!pick){
    if (localOn && !localUp) return off("bridge", Bridge.say(null, "FinCom Bridge is not running on this computer."), Bridge.leaveOff() ? "" : "Start FinCom Bridge (its icon near the clock, or from the Start menu), then keep TallyPrime open.", {computer: "this computer"});
    // (review of round 4, 2: the browser may not reach this computer's bridge: that one cause, never "Connect" or "install")
    if (Bridge.leaveOff()) return off("bridge", Bridge.say(null, ""), "", {computer: "this computer"});
    if (here) return off("bridge", "This browser is not connected to FinCom Bridge on this computer.", "Press Connect this computer on the Tally page.", {computer: "this computer"});
    return off("bridge", "FinCom Bridge is not running on any computer of the firm.", "Start FinCom Bridge on the computer with TallyPrime, or install it from the Tally page.", null);
  }
  // linked, open in none, and the plain words are true (98's tallyPlain: the linked key heard, or another login of its
  // computer heard): never one login's; else the words below (offline, the bridge not running, no internet)
  if (!old && link && typeof tallyPlain == "function" && tallyPlain(link.device_id)) return off("nocompany", coName + " is not open in Tally now.", "Open " + coName + " in Tally.", null);
  if (!pick.recent){
    if (pick.local && pick.noNet) return off("internet", pcCap(pick.computer) + " has no internet: FinCom Bridge is running there but cannot reach FinCom since " + tallyIst(lst.beat.missedSince) + ".", "Check the internet connection on " + pick.computer + ". Nothing is lost: FinCom Bridge sends everything when it is back.", pick);
    if (localOn && !localUp && localIsPick(pick)) return off("bridge", Bridge.say(null, "FinCom Bridge is not running on this computer."), Bridge.leaveOff() ? "" : "Start FinCom Bridge on this computer (its icon near the clock, or from the Start menu).", pick);
    // (review of round 4, 4: the browser may not reach this computer's bridge: that one cause, with no computer's name)
    if (Bridge.leaveOff()) return off("bridge", Bridge.say(null, ""), "", {computer: "this computer"});
    return off("bridge", "FinCom Bridge on " + pick.computer + " is not running or cannot reach FinCom: no word from it since " + (pick.at ? tallyIst(pick.at) : "it was set up") + ".",
      "On " + pick.computer + ": start FinCom Bridge (its icon near the clock) and check that the computer is on and has internet.", pick);
  }
  if (!isOpen(pick)) return off("tally", "TallyPrime is closed on " + pick.computer + ".", "Open TallyPrime on " + pick.computer + (co ? " and open " + coName + " in it." : "."), pick);
  if (!pick.open.length) return off("nocompany", "TallyPrime is open on " + pick.computer + ", but no company is open in it.", "Open " + coName + " in TallyPrime on " + pick.computer + ".", pick);
  return off("othercompany", "A different company is open in Tally on " + pick.computer + (pick.local || !here ? ": " + pick.open.slice(0, 3).join(", ") : "") + ".", "Open " + coName + " in TallyPrime on " + pick.computer + " (the other company can stay open)." + (co && !link ? " If it is open under another name, link it in Client setup → Tally." : ""), pick);
}
// the bridge here cannot reach FinCom's cloud: for longer than two beats (a single late beat is not "no internet")
function tallyNoNet(lst){
  const b = lst && lst.beat;
  if (!b || b.on === false || !b.missedSince) return false;
  const since = Date.parse(b.missedSince) || 0, every = beatEvery(b) * 1000;
  return !since || Date.now() - since > 2 * every + 15000;
}
// the firm's sign, steady (11-Oct-2026): connected shows at once; not connected (or another reason) only once it has
// held for a minute (TallySteady). For the words; posting asks tallySignNow() and the real checks, never this
function tallySign(co){
  const raw = tallySignNow(co);
  return TallySteady.step("sign:" + (co ? co.id : ""), raw, (raw.on ? "on:" : "off:" + raw.code + ":") + (raw.ids || []).join(","), !!raw.on);
}
function localIsPick(x){ return !!(x && (x.local || (typeof Bridge === "object" && Bridge.st && Bridge.st.computer && (norm(Bridge.st.computer) === norm(x.win || "") || norm(Bridge.st.computer) === norm(x.computer))))); }
// the same, in words for the hover and the panel: "Tally connected · OFFICE-PC · TESTING AAD · last contact …"
function tallySignWords(s){
  return (s.words || "Tally: " + (s.on ? "connected" : "not connected")) + (s.computer ? " — computer: " + s.computer : "") + (s.company ? " — company: " + s.company : "") +
    (s.at ? " — last contact: " + s.at : "") + (s.on ? "" : " — why: " + s.reason + " — what to do: " + s.fix);
}
// ---------- the steady sign (11-Oct-2026, the owner: "it shows connected but was not, or 'connected through another
// computer'; it looks amateur, I need a stable system"). What flipped it, on staging (09/10-Oct, NWS144): 41 single
// missed heartbeats (a beat 64-102 s after the one before) and the bridge here saying "missed" at the first failed beat
// (red "no internet" for one beat); Tally starting up (closed -> open within 65 s, a company open -> closed within 33 s);
// the last beat of a stopped bridge counted as fresh when first seen; the heartbeats read only on a client's pages; and
// the bridge of one Windows user taken for another's on the same computer. The rule now, for every Tally sign:
//   - a state is shown once confirmed: "ready" at once (a fresh answer proves it); anything else only once it has held
//     for a minute (TallySteady.GRACE), so a late beat, a slow answer or Tally starting never flickers;
//   - "Check again", or a step just done here, shows the answer at once (TallySteady.now());
//   - the hover says when the shown state was last confirmed.
// Posting never reads the steady state: it asks the bridge, and the cloud, at the moment it posts.
const TallySteady = {
  GRACE: 60000, mem: {}, forceUntil: 0, timer: null,
  reset(){ this.mem = {}; this.forceUntil = 0; },
  // show the next answer at once (Check again, a step just done)
  now(){ this.forceUntil = Date.now() + 3000; },
  // raw: what the data says now; sig: its state in a word or two; up: a good state (shown at once)
  step(key, raw, sig, up){
    const now = Date.now(), m = this.mem[key];
    if (m && m.sig === sig){ m.shown = raw; m.at = now; m.off = 0; return Object.assign({}, raw, {confirmed: now}); }
    if (!m || up || now < this.forceUntil || (m.shown && m.shown.code === "checking")){ this.mem[key] = {sig, shown: raw, at: now, off: 0}; return Object.assign({}, raw, {confirmed: now}); }
    if (!m.off) m.off = now;
    if (now - m.off >= this.GRACE){ this.mem[key] = {sig, shown: raw, at: now, off: 0}; return Object.assign({}, raw, {confirmed: now}); }
    // not confirmed yet: the state shown before, as last confirmed; drawn again when the minute is up
    this.wake(m.off + this.GRACE - now + 300);
    return Object.assign({}, m.shown, {confirmed: m.at, settling: true});
  },
  wake(ms){
    if (this.timer || typeof setTimeout !== "function") return;
    this.timer = setTimeout(() => {
      this.timer = null;
      const typing = typeof document === "object" && document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
      if (!typing && typeof render === "function") render(); else this.wake(5000);
    }, Math.max(500, ms));
  }
};
// The top bar's sign: THIS computer only (the owner, 11-Oct-2026: like a status light in Microsoft 365 or Stripe, a
// dot and a short word, quiet when all is well; nothing of other computers: next-tally-own-status):
//   ok      "Tally ready"               the bridge here answers, Tally is open (with this client's company)
//   warn    "Tally closed" / "Tally busy" / "Company not open" / "Company not linked" / "No internet"
//   bad     "Bridge stopped" (set up here, not answering) / "Bridge not connected" (its key refused)
//   idle    "Tally not on this computer" (no bridge here: not an alarm) / "Checking Tally…" (before the first answer)
// Each, when not ready, with the next step: {act, label} buttons and a one-line hint. Steady (TallySteady).
// {code, level, label, short, computer, user, company, open, confirmed, hint, next: [{act, label}], other}
function tallyHereNow(co){
  const B = typeof Bridge === "object" ? Bridge : null, st = (B && B.st) || {};
  const on = !!(B && B.on() && !(B.blocked && B.blocked()));
  const want = co ? (((typeof TLight === "object" && TLight.st.cos) || []).find(c => c.client_id === co.id) || {}).company || co.tallyName || co.name : "";
  const user = tallyWinUser(st.user), computer = st.computer || "";
  const check = {act: "tallyCheck", label: "Check again"};
  const out = (code, level, label, o) => Object.assign({code, level, label, short: label, computer, user, company: "", open: (st.open || []).map(x => x.name),
    at: B && B.okAt ? B.okAt : 0, hint: "", next: []}, o || {});
  // next-fix-local-allow: this browser may not reach its own bridge on 127.0.0.1, FinCom's cloud heard it just now: its beat
  const hc = (!on || st.state !== "ok") && typeof FCOwn === "object" && FCOwn.hereCloud ? FCOwn.hereCloud(co, want) : null;
  if (hc) return out(hc.code, hc.level, hc.label, Object.assign({computer: "", user: "", next: hc.level === "ok" ? [{act: "tallyGuide", label: "Tally page"}] : [check]}, hc));
  // (next-fix-local-allow, review of round 3, 4: the browser may not reach this bridge: that is the cause, never "stopped";
  // review of round 4, 2 and 5: before "not set up in this browser" too, for a bridge found here before or kept: one decision)
  if (st.state !== "ok" && B && B.leaveOff && B.leaveOff()) return out("none", "idle", "Not connected on this computer", {short: "Not connected", computer: "", user: "", hint: B.say(null, ""), next: [{act: "tallyGuide", label: "Tally page"}]});
  if (!on) return out("none", "idle", "Tally not on this computer", {short: "Not on this PC", computer: "", user: "",
    hint: "FinCom Bridge is not set up in this browser.",
    next: [{act: "tallyConnect", label: "Tally page"}]});
  if (!st.state || st.state === "off") return out("checking", "idle", "Checking Tally…", {short: "Checking…"});
  if (st.state === "key") return out("key", "bad", "Bridge not connected", {hint: "FinCom Bridge on this computer did not accept this browser's key. Connect again with the 6-digit code (right-click the FinCom icon near the clock → Connect FinCom on this computer…).",
    next: [{act: "tallyConnect", label: "Tally page"}]});
  if (st.state !== "ok") return out("stopped", "bad", "Bridge stopped", {hint: "Start FinCom Bridge: its icon near the clock, or FinCom Bridge in the Start menu.", next: [check]});
  const tally = st.tallyState || (st.tallyUp ? "open" : "closed");
  if (tally === "closed") return out("closed", "warn", "Tally closed", {hint: "Open TallyPrime" + (want ? " and load " + want : "") + ".", next: [check]});
  // (24-Oct-2026: with FinCom's cloud, a client not linked there is not linked, whatever Tally name it carries)
  const linked = co && typeof tallyLinkOf === "function" ? (tallyLinkOf(co) || {}).state !== "unlinked" : true;
  const here = co && (linked || !(typeof TCloud === "object" && TCloud.on())) ? B.openFor(co) : null;
  if (co && !here){
    if (!linked && (st.open || []).length) return out("unlinked", "warn", "Company not linked", {hint: co.name + " is not linked to a Tally company yet.", next: [{act: "connectTally", label: "Tally page"}]});
    return out("nocompany", "warn", "Company not open", {hint: "Open " + want + " in TallyPrime" + (user ? " (" + user + ")" : "") + ".", next: [check]});
  }
  const company = here ? here.name : (st.open || []).map(x => x.name).join(", ");
  if (tally === "busy") return out("busy", "warn", "Tally busy", {company, hint: "Tally is open but answering slowly (a report, or a message box in Tally). FinCom asks again by itself; nothing is lost.", next: [check]});
  // (audit 22-Nov-2026, tally-pages 1: a key FinCom's cloud refuses is not "no internet": red, and the way to a new key)
  if (typeof FCOwn === "object" && FCOwn.refused && FCOwn.refused()) return out("refused", "bad", "Key not accepted", {company, hint: "FinCom\u2019s cloud does not accept the computer key of FinCom Bridge here any more, so nothing it reads reaches FinCom and postings from other computers do not come to it. Tally page \u2192 Connect this computer gives it a new key.", next: [{act: "tallyConnect", label: "Tally page"}]});
  if (tallyNoNet(st)) return out("nonet", "warn", "No internet", {company, hint: "FinCom Bridge here cannot reach FinCom since " + tallyIst(st.beat.missedSince) + ". Posting from this computer still works; the other computers see it again when the internet is back.", next: [check]});
  return out("ready", "ok", "Tally ready", {company, next: [{act: "tallyGuide", label: "Tally page"}]});
}
function tallyHere(co){
  const raw = tallyHereNow(co);
  return TallySteady.step("here:" + (co ? co.id : ""), raw, raw.code, raw.level === "ok" || raw.code === "none" || raw.code === "checking");
}
// the sign in words, for its hover title: "Tally ready — company: … — last confirmed: …" (never the computer's name or
// the Windows login: only Help & support shows them)
function tallyHereWords(h){
  return [h.label, h.company ? "company: " + h.company : "", h.code !== "none" && h.confirmed ? "last confirmed: " + tallyIst(h.confirmed) : "", h.hint].filter(Boolean).join(" \u2014 ");
}
// "Check again": ask the bridge here (and the cloud) now, and show the answer at once
function tallyCheckNow(){
  const ps = [];
  if (typeof Bridge === "object" && Bridge.on()) ps.push(Bridge.refresh(true).catch(() => {}));
  if (typeof TLight === "object" && typeof TCloud === "object" && TCloud.on()){ TLight.st.at = 0; ps.push(Promise.resolve(TLight.refresh()).catch(() => {})); }
  return Promise.all(ps).then(() => { TallySteady.now(); render(); });
}
// the computers' connection history for the last 24 hours (tally_devices.info.history, kept by tally-ingest from the
// heartbeats), newest first, with a gap going on now shown as "offline since"
function tallyHistory(){
  const devs = (typeof TLight === "object" && TLight.st.devs) || [], now = Date.now(), day = 24 * 3600000, rows = [];
  devs.forEach(d => {
    [].concat(((d.info || {}).history) || []).forEach(e => { if (e && Date.parse(e.to || e.at) > now - day) rows.push(Object.assign({device: d.name}, e)); });
    const ds = devState(d, now);
    if (ds.bridge === "offline" && d.info && d.info.beat) rows.push({device: d.name, kind: "bridge", state: "offline", at: d.info.beat.at, now: true});
  });
  return rows.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
// Round 39 (10-Oct-2026, the owner: "can't tell if a client is linked, when it will link, or whether he needs a port"):
// a person links a client to its Tally company in one action. The cloud link (tally_company_link, the same RPC as
// Settings → Books in the cloud) and the client's Tally name (co.tallyName, what the bridge on this computer matches by)
// are set together; the name only once the cloud took the link. cid null: unlinked (the name is kept).
// 24-Oct-2026 (next-tally-one-page; the owner unlinked Salesify and could not link it again): ONE source of truth, the
// cloud's link (tally_companies.client_id). opts.keep: a new year's company linked beside the one before (the client keeps
// both books); otherwise the client's other companies are unlinked once the new link is taken. A company linked to
// another client moves only when the person said so (opts.move: the list asks once). Unlinking clears the client's Tally
// name too (it is only a hint), and the books' copy kept here for the clients concerned is read again.
async function tallyLinkClient(company, cid, opts){
  if (typeof TCloud !== "object" || !TCloud.on() || !company) return false;
  opts = opts || {};
  const co = cid ? CO(cid) : null, all = [].concat((typeof TLight === "object" && TLight.st.cos) || [], TCloud.pane.companies || []);
  // a removed client holds nothing (next-fix-clientremove): its company is free to link, never "linked to another client"
  const was = Array.from(new Set(all.filter(r => r && r.company === company && r.client_id && !(typeof clientRemoved === "function" && clientRemoved(r.client_id))).map(r => String(r.client_id))));
  if (cid && !opts.move && was.some(x => x !== String(cid))){ toast(company + " is linked to " + ((CO(was.find(x => x !== String(cid))) || {}).name || "another client") + ": move it from its row on the Tally page."); return false; }
  if (co){ try { if (typeof cloudPushNow === "function") await cloudPushNow(); } catch (e){} }
  const before = cid && !opts.keep ? Array.from(new Set(all.filter(r => r && r.company && r.company !== company && String(r.client_id || "") === String(cid)).map(r => r.company))) : [];
  const ok = await TCloud.link(company, cid || null);
  if (!ok) return false;
  for (const old of before){ try { await TCloud.rpc("tally_company_link", {p_company: old, p_client: null}); } catch (e){ toast("Could not unlink " + old + ": " + ((e && e.message) || e)); } }
  // what this browser shows follows at once; the next read of the cloud confirms it
  const mark = rows => (rows || []).forEach(r => { if (r.company === company) r.client_id = cid || null; else if (before.includes(r.company)) r.client_id = null; });
  if (typeof TLight === "object"){ mark(TLight.st.cos); TLight.st.at = 0; }
  mark(TCloud.pane.companies);
  [cid].concat(was).filter(Boolean).forEach(x => { if (TCloud.st[x]) TCloud.st[x].at = 0; });
  if (co && co.tallyName !== company && !opts.keep){ co.tallyName = company; Store.saveCompany(co); }
  // owner, 26-Oct-2026: linking a client to its Tally company also allows posting to it (by the person who linked); a
  // different company a person confirmed before stays
  if (co && typeof postToOnLink === "function") postToOnLink(co, company);
  // unlinked (or moved away): the client it left keeps no Tally name that names it
  was.filter(x => x !== String(cid || "")).forEach(x => { const k = CO(x); if (k && k.tallyName && !all.some(r => r.company !== company && String(r.client_id || "") === x)){ k.tallyName = ""; Store.saveCompany(k); } });
  render();
  return true;
}
// next-fix-clientremove (28-Oct-2026): a client being removed releases its Tally companies (each unlinked through the
// link function; the cloud's own release on the removal, migration 128, keeps who / when / why); shown free here at once
async function tallyReleaseClient(cid){
  if (!cid || typeof TCloud !== "object") return 0;
  const rows = [].concat((typeof TLight === "object" && TLight.st.cos) || [], TCloud.pane.companies || []).filter(r => r && r.company && String(r.client_id || "") === String(cid));
  const names = Array.from(new Set(rows.map(r => r.company)));
  rows.forEach(r => { r.client_id = null; });
  TCloud.removed = TCloud.removed || new Set(); TCloud.removed.add(String(cid));
  if (TCloud.on()) for (const n of names){ try { await TCloud.rpc("tally_company_link", {p_company: n, p_client: null}); } catch (e){ /* the cloud releases it on the removal */ } }
  if (typeof LinkRec === "object" && LinkRec.st) LinkRec.st.at = 0;
  if (typeof TLight === "object") TLight.st.at = 0;
  return names.length;
}
// next-fix-clients-fast: the rows by client, made once a list within one drawing (perRender: outside a drawing afresh), in
// the list's order: tallyRowOf went through every company for each client (home/clients: 400 clients x 1,200 companies)
function tallyRowsBy(rows){
  const kept = perRender(tallyRowsBy, "by", () => new WeakMap()), list = rows || [];
  let by = kept.get(list);
  if (!by){ by = new Map(); list.forEach(c => { if (!c) return; const k = String(c.client_id || ""); (by.get(k) || by.set(k, []).get(k)).push(c); }); kept.set(list, by); }
  return by;
}
// the client's company in the cloud's link: of several (a client with a company a year), the latest seen
function tallyRowOf(co, rows){
  // next-split-years: the client's earlier-years company (a split Tally) is never its row while another is linked
  const e = co && typeof TCloud === "object" && TCloud.st && TCloud.st[co.id] && TCloud.st[co.id].split ? TCloud.st[co.id].split.book : "";
  const all = co ? (tallyRowsBy(rows).get(String(co.id)) || []).slice() : [], mine = e ? all.filter(c => c.book_id !== e) : all;
  return (mine.length ? mine : all).sort((a, b) => String(b.last_seen || "").localeCompare(String(a.last_seen || "")))[0] || null;
}
// The one link state of a client, in four words, for its Link to Tally card (app/src/parts/TallyLink.jsx), the Clients
// list and the top bar's sign:
//   unlinked "Not linked"          no Tally company is this client's in FinCom's cloud (a Tally name typed alone links
//                                  nothing; without the firm account: the bridge here does not have it open);
//   waiting  "Waiting for Tally"   linked, but no computer has it open now (offline, Tally closed, never heard from);
//   reading  "Linked and reading"  linked, and a computer has it open in Tally;
//   needs    "Needs you"           linked, and a person must act: reading stopped, Tally not answering or paused, held
//                                  entries (that day's Day Book, the starting point, others), days not received.
// {state, word, level, company, computer, line (tallyLine), needs: [{kind, n}]}
// ui-tidy (13-Oct-2026; the owner: "still it is very confusing where is the client and how to link tally"): the same short
// words on every chip and card; "Not linked → Link" says what to do
const TALLY_LINK_WORDS = {unlinked: "Not linked → Link", waiting: "Waiting for Tally", reading: "Linked · reading", needs: "Needs you"};
const TALLY_LINK_LEVEL = {unlinked: "warn", waiting: "warn", reading: "ok", needs: "bad"};
// next-fix-clients-fast (home/clients, 400 clients: 1.4-2.3 s a drawing at a 4x slower CPU): each row asked it 3-6 times
// (its chips, LinkWord, the link record), each time going through every Tally company; now once a client within one
// drawing (perRender: outside a drawing always afresh), a copy each time as tallyCoState's; tests/run_hang_clients_render.py
function tallyLinkOf(co){
  if (!co) return null;
  return co.id == null ? tallyLinkOfNow(co) : Object.assign({}, perRender(tallyLinkOf, String(co.id), () => tallyLinkOfNow(co)));
}
function tallyLinkOfNow(co){
  if (typeof TLight === "object") TLight.refresh();
  const st = (typeof TLight === "object" && TLight.st) || {}, pane = (typeof TCloud === "object" && TCloud.pane) || {};
  const cloud = typeof TCloud === "object" && TCloud.on();
  // the companies as TLight last read them (every 30 s), else as the Tally page read them
  const cos = (st.cos && st.cos.length ? st.cos : pane.companies) || [];
  const row = tallyRowOf(co, cos);
  const l = tallyLine(co), local = !cloud && l && typeof Bridge === "object" ? Bridge.openFor(co) : null;
  // 24-Oct-2026: the cloud's link alone (tally_companies). The books' copy kept here (TCloud.book) named the company for
  // minutes after an unlink, so the client still looked linked and its company was not offered again
  // (until the cloud's companies are first read, the books' copy says it, so a linked client does not flash "Not linked")
  const bk = cloud && !st.loaded && !Array.isArray(pane.companies) && TCloud.book ? TCloud.book(co.id) : null;
  const company = (row && row.company) || (bk && bk.company) || (local && local.name) || "";
  const dev = row && row.device_id && [].concat(st.devs || [], pane.devices || []).find(d => d.id === row.device_id);
  // 23-Oct-2026: when the company was last seen by a computer (any row of it: TLight's or the Tally page's), and whether
  // FinCom linked it by itself (linked_by empty), for the card's words and its "Not this company"
  // (the latest of each company worked out once a drawing, next-fix-clients-fast)
  const seenAt = company ? perRender(tallyLinkOfNow, "seen", () => { const m = new Map();
    [].concat(st.cos || [], pane.companies || []).forEach(c => { if (!c) return; const v = c.last_seen || ""; if (!m.has(c.company) || v > m.get(c.company)) m.set(c.company, v); }); return m; }).get(company) || "" : "";
  const auto = !!(row && row.linked_at && "linked_by" in row && !row.linked_by);
  const out = (state, needs) => ({state, word: TALLY_LINK_WORDS[state], level: TALLY_LINK_LEVEL[state], company, computer: (l && l.computer) || (dev ? tallyPcLabel(dev) : ""), line: l, needs: needs || [], seenAt, auto});
  if (!company) return out("unlinked");
  const needs = [];
  if (l && l.state === "stopped") needs.push({kind: "stopped"});
  const held = {daybook: 0, baseline: 0, other: 0};
  if (typeof AlertHub === "object" && AlertHub.heldFor && typeof Rec === "object" && Rec.needKind){
    let lines = []; try { lines = AlertHub.heldFor([co.id]) || []; } catch (e){ lines = []; }
    lines.forEach(x => { const k = Rec.needKind(x); if (!k || k === "readstop") return; if (k === "daybook" || k === "dupid") held.daybook++; else if (k === "baseline") held.baseline++; else held.other++; });
  }
  const gaps = typeof Rec === "object" && Rec.gapFor && cloud ? (Rec.gapFor(co.id) || []).length : 0;
  if (held.daybook || gaps) needs.push({kind: "daybook", n: held.daybook, gaps});
  if (held.baseline) needs.push({kind: "baseline", n: held.baseline});
  if (held.other) needs.push({kind: "held", n: held.other});
  if (l && (l.state === "notanswering" || l.state === "paused")) needs.push({kind: l.state});
  if (needs.length) return out("needs", needs);
  return out(l && l.state === "open" ? "reading" : "waiting");
}
