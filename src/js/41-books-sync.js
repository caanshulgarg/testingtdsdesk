/* ================================================================== */
/* Books sync: each client's TDS and GST work in the firm's database  */
/* ================================================================== */
// Before this, challans, allocations, certificates, 2B, returns filed and every other piece of TDS and GST work lived
// only in the browser that did it. Now that work (the "work" part of the books) is kept in Supabase, in the table
// client_books, one row per client, with a revision number:
//   - every save says which revision it was built on; the database refuses a save built on an old one;
//   - a refused save is merged, three ways, against what the other person saved: changes to different things are both
//     kept; where both changed the same thing, the database's copy stays and this browser's copy is kept in
//     client_books_history (note "conflict"), so nothing is lost;
//   - every earlier revision is kept in client_books_history.
// The day book and the balances read from Tally are shared through FinCom's cloud copy of the books (49-tally-cloud.js);
// the ledger masters are shared here with the work.
// If the database does not have client_books yet (migration not applied), the books work as before, in this browser.
const BookSync = {
  PART: "work",
  // read from Tally and worked out from it again at any time: not sent
  // (the ledger masters are shared: a colleague sees the same groups, PANs and ledger details; the day book and the
  // balances are shared through the cloud copy of the books)
  FROM_TALLY: ["vouchers", "meta", "tb", "mis", "payroll"],
  st: {},            // cid -> {rev, base, timer, busy, again, error, at, by, readonly}
  off: false,        // the database has no client_books: work only in this browser
  wait: 1500,
  keys(){ return BOOKS_KEYS.filter(k => this.FROM_TALLY.indexOf(k) < 0); },
  of(cid){ return this.st[cid] || (this.st[cid] = {rev: null, base: null}); },
  on(){ return !this.off && typeof Cloud === "object" && Cloud.on() && !!Cloud.st.firm; },
  // the work part of a client's books, as plain data (no undefined, so it compares the same after a round trip)
  // keys: only those parts (BookItems.heal reads the challans and allocations alone; the whole work part of a large client
  // is 10 MB, its audit run 8.5 MB of it)
  work(b, keys){ return JSON.parse(this.workStr(b, keys)); },
  workStr(b, keys){ const w = {}; (keys || this.keys()).forEach(k => { if (b && b[k] !== undefined) w[k] = b[k]; }); return JSON.stringify(w); },
  // the open client's work part as text, part by part ({key: its JSON}; the plain data localWork hands out is JSON.parse
  // of each), else null; next-fix-hang-books: so a pass can tell which parts changed (BookItems.pushNow). next-fix-asst-hang:
  // app/src/lib/jsonSlices.js, fetched once the page is up, puts its own in place: the same text, a slice at a time
  workParts(b, keys){ const o = {}; (keys || this.keys()).forEach(k => { if (b && b[k] !== undefined){ const t = JSON.stringify(b[k]); if (t !== undefined) o[k] = t; } }); return o; },
  openWorkParts(cid){ return S.books && S.books.cid === cid && (!S.books.loading || S.books.cached) ? this.workParts(S.books) : null; },
  same(a, b){ return stableStr(a === undefined ? null : a) === stableStr(b === undefined ? null : b); },
  /* ---------- what this browser last agreed with the database ---------- */
  async loadBase(cid){
    const s = this.of(cid);
    if (s.rev !== null) return s;
    try { const m = await IDBStore.get("booksync:" + cid); if (m){ s.rev = m.rev; s.base = m.base; } } catch (e){}
    if (s.rev === null){ s.rev = 0; s.base = {}; }
    return s;
  },
  async keepBase(cid, rev, base){
    const s = this.of(cid); s.rev = rev; s.base = base;
    try { await IDBStore.write([["booksync:" + cid, {rev, base, at: new Date().toISOString()}]]); } catch (e){}
  },
  /* ---------- the database ---------- */
  async rpc(fn, args){ return Cloud.api("rpc/" + fn, {method: "POST", body: args}); },
  missing(e){ return /save_client_books|client_books|keep_books_conflict|PGRST202|PGRST205|schema cache|does not exist|404/i.test(String(e && e.message || e)); },
  async fetch(cid){
    const rows = await Cloud.api("client_books?select=rev,data,updated_at,updated_by&client_id=eq." + encodeURIComponent(cid) + "&part=eq." + this.PART);
    return rows && rows[0] ? rows[0] : null;
  },
  // put what came back into the open books (and this browser's copy)
  // server-books: what Tally's masters give (the ledgers' groups, GSTINs, states...) is filled by the cloud copy too; a work
  // part without them must not wipe what the cloud copy just brought in (another computer then showed MIS with no groups)
  MASTERS: ["under", "groups", "gstins", "states", "groupInfo", "ledInfo", "ledInfoAt", "tallyCo"],
  async apply(cid, data){
    const keys = this.keys(), drop = k => data[k] === undefined && this.MASTERS.indexOf(k) < 0;
    if (S.books && S.books.cid === cid){
      keys.forEach(k => { if (drop(k)) delete S.books[k]; else if (data[k] !== undefined) S.books[k] = clone(data[k]); });
      if (S.books.vouchers && S.books.vouchers.length) try { LedMaster.refresh(S.books); } catch (e){}
      await saveBooks({fromCloud: true});
      render();
    } else {
      const saved = (await Books.load(cid)) || {cid};
      keys.forEach(k => { if (drop(k)) delete saved[k]; else if (data[k] !== undefined) saved[k] = data[k]; });
      await Books.save(cid, saved);
    }
  },
  async localWork(cid, keys){
    // next-fast-open: books being opened from this browser's copy (cached) are that copy; not read from the store again
    if (S.books && S.books.cid === cid && (!S.books.loading || S.books.cached)) return this.work(S.books, keys);
    const saved = await Books.load(cid);
    return saved ? this.work(saved, keys) : null;
  },
  who(uid){ const m = ((Cloud.st && Cloud.st.members) || []).find(x => x.user_id === uid); return m ? (m.name || m.email) : "someone else"; },
  tell(cid, clash, by){
    if (!clash.length) return;
    const co = S.companies[cid], name = co ? co.name : cid;
    toast(name + ": " + this.who(by) + " changed the same TDS/GST items you did (" + clash.slice(0, 3).join("; ") + (clash.length > 3 ? " and " + (clash.length - 3) + " more" : "") +
      "). Their version is kept; yours is saved in the history.");
  },
  /* ---------- sending ---------- */
  schedule(cid){
    if (!this.on() || !cid) return;
    if (S.books && S.books.cid === cid && S.books.openFailed && this.opening(cid)) return;   // (next-fix-books-opening) never opened: not tried again
    if (typeof BookItems === "object" && BookItems.on()){ BookItems.schedule(cid); return; }     // live sync: item by item, at once (54-live-sync.js)
    const s = this.of(cid);
    clearTimeout(s.timer);
    s.timer = setTimeout(() => this.push(cid), this.wait);
  },
  // (review 4) the open client's books still being opened (the bare placeholder): nothing is sent until they are open
  opening(cid){ return !!(S.books && S.books.cid === cid && typeof booksPlaceholder === "function" && booksPlaceholder(S.books)); },
  // (next-fix-books-opening, check 2) this browser's copy looks wiped (src/js/18): what was recorded as agreed with the
  // server (both paths) is forgotten, so the next pull takes every server item missing here and nothing is removed there
  // (check round 5) only for what the copy does not hold: an item it holds stays recorded as agreed, so a change or a
  // removal made to it here before sync starts is sent, not undone by the server's older one (nor called someone else's)
  async distrust(cid, saved){
    const w = saved ? this.work(saved) : {}, sb = await this.loadBase(cid);
    await this.keepBase(cid, 0, this.within(sb.base || {}, w));
    if (typeof BookItems !== "object") return;
    const s = await BookItems.state(cid), have = BookItems.split(w), base = {}, lay = new Set();
    // (fix round 8) an object the copy holds (the ITR state a save built from nothing): not agreed either; the server's is laid
    // under it when it comes (BookItems.take), and it is not sent before
    Object.keys(s.base || {}).forEach(x => { if (s.base[x] === "gone" || !have.has(x)) return; const it = have.get(x); if (it.i[0] === "." && this.isObj(it.d)) lay.add(x); else base[x] = s.base[x]; });
    Object.assign(s, {seq: 0, base, lay: lay.size ? lay : undefined, clean: null, own: undefined, healed: undefined, held: undefined, bv: (s.bv || 0) + 1});
    await BookItems.keep(cid);
  },
  // the older path's record cut to what the copy holds: its parts, their keys and listed ids (one level, as items are)
  isObj(v){ return !!v && typeof v === "object" && !Array.isArray(v); },
  // (fix round 8) and an object in a part cut to the fields the copy holds, so the merge keeps the server's other fields
  within(base, mine){
    const out = {}, obj = this.isObj, ids = v => Array.isArray(v) && v.every(x => x && typeof x.id === "string");
    // (fix round 9) a field that is an object in both cut to the copy's keys too (the ITR's accepted notes), so the merge keeps the server's others
    const cut = (b, m) => { const o = {}; Object.keys(b).forEach(f => { if (m[f] !== undefined) o[f] = obj(b[f]) && obj(m[f]) ? cut(b[f], m[f]) : b[f]; }); return o; };
    Object.keys(base).forEach(k => {
      const b = base[k], m = mine[k];
      if (m === undefined) return;
      if (obj(b) && obj(m)){ out[k] = {}; Object.keys(b).forEach(x => { if (m[x] !== undefined) out[k][x] = obj(b[x]) && obj(m[x]) ? cut(b[x], m[x]) : b[x]; }); }
      else if (ids(b) && ids(m)){ const has = new Set(m.map(x => x.id)); out[k] = b.filter(x => has.has(x.id)); }
      else out[k] = b;
    });
    return out;
  },
  // (fix round 9) an object of a copy found wiped laid over the server's: the copy's fields win, a field that is an object in
  // both keeps the server's keys too (the ITR's accepted notes), a list of entries in both keeps the server's the copy lacks
  // (the ITR's versions, matched by number and time)
  layOver(srv, mine){
    const out = Object.assign({}, srv, mine), obj = this.isObj, rows = v => Array.isArray(v) && v.every(obj), key = x => x.n !== undefined || x.at !== undefined ? x.n + "|" + x.at : JSON.stringify(x);
    Object.keys(mine).forEach(f => {
      if (obj(srv[f]) && obj(mine[f])) out[f] = Object.assign({}, srv[f], mine[f]);
      else if (rows(srv[f]) && rows(mine[f])){ const has = new Set(mine[f].map(key)); out[f] = srv[f].filter(x => !has.has(key(x))).concat(mine[f]); }
    });
    return out;
  },
  // (round 6) a salary list is sent (an item of live sync, the blob) only when every month the server's list holds is in
  // this copy or was taken out here by the person (dropMonths, by the pages that remove or replace salary). A month missing
  // without that is the server's: put back into this copy first (the copy wiped by the old bug held one month, and its list
  // was sent in place of the server's when the server held its salary as one list, as a Payroll keep sends it)
  monthOf(r){ return r && typeof r === "object" ? String(r.month || String(r.date || "").slice(0, 7).replace("-", "")) : ""; },
  gone: {},
  // (fix round 9) g.rep: the ids of the rows the person replaced or took out here (Payroll's Replace them, a new salary sheet):
  // with the months taken out, the only rows the server holds and this copy lacks that are removed there
  goneOf(cid){ const g = this.gone[cid] || (this.gone[cid] = new Set()); if (!g.rep) g.rep = new Set(); if (!g.at) g.at = IDBStore.get("salgone:" + cid).then(m => { ((m && m.months) || []).forEach(x => g.add(x)); ((m && m.rep) || []).forEach(x => g.rep.add(x)); }, () => {}); return g.at.then(() => g); },
  async keepGone(cid){ const g = await this.goneOf(cid); try { await IDBStore.write([["salgone:" + cid, {months: [...g], rep: [...g.rep]}]]); } catch (e){} },
  dropMonths(b, before){
    if (!b || !b.cid) return;
    const now = new Set((b.salary || []).map(r => this.monthOf(r))), out = [...new Set((before || []).map(r => this.monthOf(r)))].filter(m => !now.has(m)), g = this.gone[b.cid] || (this.gone[b.cid] = new Set());
    const ids = new Set((b.salary || []).map(r => r && r.id).filter(Boolean)), rep = (before || []).filter(r => r && r.id && !ids.has(r.id)).map(r => r.id);
    if (!out.length && !rep.length) return;
    if (!g.rep) g.rep = new Set();
    out.forEach(m => g.add(m)); rep.forEach(id => g.rep.add(id));
    return this.keepGone(b.cid);
  },
  // the months of the server's list (or what was agreed with it) missing here that the person did not take out
  async salaryLost(cid, theirs, mine){
    const have = new Set((Array.isArray(mine) ? mine : []).map(r => this.monthOf(r))), g = await this.goneOf(cid);
    return [...new Set((Array.isArray(theirs) ? theirs : []).map(r => this.monthOf(r)))].filter(m => !have.has(m) && !g.has(m));
  },
  // a list with the server's months it lacks (not taken out by the person) put in front; its own months win
  async withMonths(cid, mine, theirs){
    const have = new Set((mine || []).map(r => this.monthOf(r))), g = await this.goneOf(cid);
    return (Array.isArray(theirs) ? theirs : []).filter(r => !have.has(this.monthOf(r)) && !g.has(this.monthOf(r))).map(r => clone(r)).concat(mine || []);
  },
  // those months of the server's list put into this copy and kept here; the list sent then, or null when not done
  // (check round 7) put into the salary as it is when the server's answer came (a month kept meanwhile stays), never into
  // books still opening (nothing is written then: the caller sends again once they are open)
  async fillSalary(cid, mine, theirs){
    await this.goneOf(cid);
    if (this.opening(cid)) return null;
    if (S.books && S.books.cid === cid){
      const list = await this.withMonths(cid, S.books.salary, theirs);
      if (this.opening(cid) || !S.books || S.books.cid !== cid) return null;
      S.books.salary = list; await saveBooks({fromCloud: true}); try { render(); } catch (e){}
      return clone(list);
    }
    const saved = await Books.load(cid, true);
    if (!saved || saved.cid !== cid) return this.withMonths(cid, mine, theirs);
    const list = await this.withMonths(cid, saved.salary, theirs);
    if (S.books && S.books.cid === cid) return null;     // opened meanwhile: the open books are filled on the next pass
    saved.salary = list; await Books.save(cid, saved);
    return clone(list);
  },
  // the removals sent: their marks done with (those set since stay)
  // (fix round 9) live items: only the marks of months the server no longer holds rows of that this copy lacks, and of rows
  // the server no longer holds
  async goneDone(cid, was, wasRep, held){
    const g = await this.goneOf(cid), done = was.filter(m => !held.months.has(m)), gone = wasRep.filter(id => !held.ids.has(id));
    if (!done.length && !gone.length) return;
    done.forEach(m => g.delete(m)); gone.forEach(id => g.rep.delete(id));
    await this.keepGone(cid);
  },
  async goneSent(cid, was){ if (!was.length) return; const g = await this.goneOf(cid); was.forEach(m => g.delete(m)); g.rep.clear(); await this.keepGone(cid); },
  // (check 3) the work parts this copy lacks entirely that this browser's sync record (either path) holds items for
  async lacking(cid, saved){
    const keys = this.keys().filter(k => saved[k] === undefined), out = new Set(), sb = await this.loadBase(cid);
    Object.keys(sb.base || {}).forEach(k => { if (keys.indexOf(k) >= 0) out.add(k); });
    if (typeof BookItems === "object"){ const s = await BookItems.state(cid); Object.keys(s.base || {}).forEach(x => { const k = x.split("\u0001")[0]; if (s.base[x] !== "gone" && keys.indexOf(k) >= 0) out.add(k); }); }
    return [...out];
  },
  // (round 4) that check made once, before anything of the client is fetched, taken, sent or written into its copy here
  // (both paths, and the prefetch: Prefetch.books, saveBooks of a client not open). The books opened here are checked as
  // they open (src/js/18, checked); a client not opened here, from its copy here
  // (check round 5) whatever the sync state: the reset is this browser's own record, kept in its store, so it lasts over a
  // reload and later changes to the copy (an entries list read from Tally), and is made before the prefetch fills the copy
  checked: {},
  ready(cid){
    const c = this.checked[cid];
    if (c === true) return Promise.resolve(true);
    if (c) return c;
    const p = this.checked[cid] = (async () => {
      await null;
      const sb = await this.loadBase(cid), s = typeof BookItems === "object" ? await BookItems.state(cid) : {};
      if (Object.keys(sb.base || {}).length || Object.keys(s.base || {}).length){
        const saved = Books.mem.has(cid) ? Books.mem.get(cid) : await Books.read(cid), held = !!(saved && saved.cid === cid);
        if (!held) await this.distrust(cid, null);
        else if (!Array.isArray(saved.vouchers) && (await this.lacking(cid, saved)).length) await this.distrust(cid, saved);
      }
      if (this.checked[cid] === p) this.checked[cid] = true;
      return true;
    })().catch(() => {
      if (this.checked[cid] === p) delete this.checked[cid];
      // (round 5) said, and tried again (BookItems.flush, the next round)
      const why = "this browser’s copy of the books could not be read";
      this.of(cid).error = why;
      if (typeof BookItems === "object") (BookItems.st[cid] || (BookItems.st[cid] = {seq: 0, base: {}, chain: Promise.resolve()})).error = why;
      try { Live.fail(new Error(why)); } catch (e){}
      return false;
    });
    return p;
  },
  // next-fix-asst-hang (legacy.js's size budget): the older path (one blob a client, client_books) and its merge are in
  // src/js/96-books-blob.js, loaded soon after the page opens (app/src/main.jsx loadPart("blob")); waited for here
  // (review) not loaded (offline, its file not kept): said on the client (s.error) and, for a push, tried again on its timer
  // (next-fix-asst-hang2) the push tried again with a growing wait (1.5 s doubled, at most a minute), 8 times at most; a save
  // asks again. Said on the client in plain words; for good (BookSync.part): the page says FinCom was updated
  async blob(cid, again){
    if (!this.pushOld) try { await this.part("blob"); } catch (e){ if (cid){ const s = this.of(cid); s.error = PART_SAY; if (again){ clearTimeout(s.timer); s.tries = (s.tries || 0) + 1; s.timer = s.tries < 9 ? setTimeout(() => this.push(cid), Math.min(this.wait << s.tries - 1, 6e4)) : null; } } return false; }
    return true;
  },
  // next-fix-asst-hang2: a lazy file of the program (loadPart k: "blob" src/js/96-books-blob.js, "slices" app/src/lib/jsonSlices.js),
  // each failure counted; failed again with the line up, it is taken as gone for good (a 404: FinCom updated since this tab
  // opened, its files renamed; lazy tries each again 3 s on): said once on the page, with a reload, and to Sentry (partGone)
  // next-fix-asst-hang3 (review of 4b95372c4: failures counted for the page's life, gated only by navigator.onLine, said
  // "FinCom was updated" after two blips hours apart): pf[k] is when the file's run of failures began, with the line up;
  // the file loaded, or a failure with the line down, ends the run. Gone for good only when it has failed on for 30 s
  // (review of 787c89663) and 3 times at least ([began, failures]): a laptop woken from sleep has one failure from before
  // and one after, hours apart, and is not taken as gone; it takes the retries, 16 s apart (lazy), or the push's own
  async part(k){
    const f = this.pf || (this.pf = {}), t = Date.now();
    try { await loadPart(k, true); f[k] = 0; }
    catch (e){
      const r = f[k] = navigator.onLine !== false && (f[k] || [t, 0]);
      if (r && ++r[1] > 2 && t - r[0] >= 3e4) partGone(e, k);
      throw e;
    }
  },
  // once the page is up (app/src/main.jsx): both files fetched, each tried again twice, 16 s apart (a run of 32 s)
  lazy(){ ["blob", "slices"].forEach(k => { const t = n => this.part(k).catch(() => n && setTimeout(t, 16e3, n - 1)); t(2); }); },
  async push(cid){ if (this.on() && await this.blob(cid, 1)) return this.pushOld(cid); },
  /* ---------- receiving ---------- */
  async pull(cid, o){
    if (!this.on() || !cid || !(await this.ready(cid))) return;
    if (typeof BookItems === "object" && BookItems.on()){ try { if (await BookItems.pull(cid, o) !== "off") return; } catch (e){ this.of(cid).error = e.message; return; } }
    if (await this.blob(cid)) return this.pullOld(cid, o);
  },
  // called with every firm sync: send what is waiting, bring in what others saved for the client that is open
  async tick(){
    if (!this.on()) return;
    if (typeof BookItems === "object" && BookItems.on()){ await BookItems.flush(); const o = S.books && S.books.cid && !S.books.loading ? S.books.cid : null; if (o) await BookItems.pull(o).catch(() => {}); return; }
    const open = S.books && S.books.cid && !S.books.loading ? S.books.cid : null;
    for (const cid of Object.keys(this.st)){ if (cid !== open && this.st[cid].timer && !this.st[cid].busy) await this.push(cid); }
    if (open) await this.pull(open);
  },
  // one line under the books' tabs
  // information on the From Tally tab only; warnings (look-only, not saved) on every tab

};
const PART_SAY = "FinCom could not load a part of the program; it tries again by itself.";
// next-fix-asst-hang2: a part of the program that cannot come for good: "FinCom was updated — reload to continue", once,
// with Reload (loadPart without q: its failure goes the stale-file way, src/staleChunk.js: FinCom's kept files cleared and
// one reload; done already for this build: a plain reload); the error to Sentry (app/src/sentry.js, or kept until it starts)
function partGone(e, k){
  if (partGone.said) return;
  partGone.said = 1;
  try { const x = new Error("FinCom part not loaded (" + k + "): " + ((e && e.message) || e)), r = window.__fincomReport; if (r) r(x, "part"); else (window.__fincomEarly || []).push(x); } catch (x){}
  // (review of 787c89663) "updated" only when FinCom's build.json (not kept: no-store) names another build than this
  // page's (window.__fincomBuild, main.jsx); not read, or the same build: "couldn't load part of itself — check the
  // connection", with Try again (loadPart quietly: never the stale-file way, the service worker and kept files stay)
  const show = (up) => { try {
    const d = document.createElement("div"), gone = () => { d.remove(); partGone.said = 0; };
    d.innerHTML = '<div class="stale-reload" role="alert" data-part-gone="' + k + '"' + (up ? "" : ' data-part-net=""') + ">" + (up ? "FinCom was updated — reload to continue. " : "FinCom couldn’t load part of itself — check the connection. ") + '<button class="linkbtn">' + (up ? "Reload FinCom" : "Try again") + "</button></div>";
    // (next-fix-asst-hang3) Reload with the line down: said, nothing else (the stale-file way clears FinCom's service
    // worker and kept files, and a reload offline would leave no page at all)
    d.querySelector("button").onclick = () => !up ? loadPart(k, true).then(gone, () => {}) : navigator.onLine === false ? d.firstChild.firstChild.data = "You’re offline — reload when you’re back online. " : loadPart(k).then(gone, () => { if (!window.__fincomStaleReload) location.reload(); });
    document.body.appendChild(d);
  } catch (x){} };
  try { fetch("build.json?t=" + Date.now(), {cache: "no-store"}).then(r => r.json()).then(j => !!(j && j.build && j.build !== window.__fincomBuild), () => false).then(show); } catch (x){ show(false); }
}
if (typeof window === "object") window.addEventListener("beforeunload", () => {
  // (next-fix-asst-hang, review) the last pass not given the browser's turn between its slices (as before slicing): back after
  // a second if the page stays
  try { const z = Books.SLICE; if (z < 1e9){ Books.SLICE = 1e9; setTimeout(() => { Books.SLICE = z; }, 1000); } } catch (e){}
  try { if (typeof BookItems === "object") Object.keys(BookItems.st).forEach(cid => { if (BookItems.st[cid].timer){ clearTimeout(BookItems.st[cid].timer); BookItems.push(cid); } }); } catch (e){} try { Object.keys(BookSync.st).forEach(cid => { if (BookSync.st[cid].timer){ clearTimeout(BookSync.st[cid].timer); BookSync.push(cid); } }); } catch (e){} });
