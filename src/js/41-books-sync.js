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
  // of each), else null; next-fix-hang-books: so a pass can tell which parts changed (BookItems.pushNow)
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
  /* ---------- three-way merge ---------- */
  // base: what both started from; mine: this browser; theirs: the database. Returns the merged value;
  // every place both changed differently is added to `clash` (the database's value is kept there).
  merge(base, mine, theirs, path, clash){
    if (this.same(mine, theirs)) return mine;
    if (this.same(base, mine)) return theirs;
    if (this.same(base, theirs)) return mine;
    const obj = v => v && typeof v === "object" && !Array.isArray(v);
    const byId = v => Array.isArray(v) && v.every(x => x && typeof x === "object" && typeof x.id === "string" && x.id);
    if (obj(mine) && obj(theirs)){
      const b = obj(base) ? base : {}, out = {};
      new Set(Object.keys(theirs).concat(Object.keys(mine))).forEach(k => {
        const v = this.merge(b[k], mine[k], theirs[k], path.concat(k), clash);
        if (v !== undefined) out[k] = v;
      });
      return out;
    }
    if (byId(mine) && byId(theirs) && (base === undefined || byId(base))){
      const map = a => { const m = {}; (a || []).forEach(x => { m[x.id] = x; }); return m; };
      const B = map(base), M = map(mine), T = map(theirs), out = [];
      const ids = theirs.map(x => x.id).concat(mine.map(x => x.id).filter(id => !(id in T)));
      ids.forEach(id => { const v = this.merge(B[id], M[id], T[id], path.concat(id), clash); if (v !== undefined) out.push(v); });
      return out;
    }
    clash.push(path.join(" › ") || "(all)");
    return theirs;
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
  // the older path's merge with a record cut by distrust (revision 0): the copy's objects that differ from the server's laid
  // over the server's lists of entries as above (the merge keeps one side of a list)
  unite(merged, mine, theirs){
    const obj = this.isObj, rows = v => Array.isArray(v) && v.every(obj);
    if (!obj(merged) || !obj(mine) || !obj(theirs)) return merged;
    merged = Object.assign({}, merged);
    Object.keys(mine).forEach(k => {
      if (!obj(mine[k]) || !obj(theirs[k]) || !obj(merged[k])) return;
      Object.keys(mine[k]).forEach(x => {
        const m = mine[k][x], t = theirs[k][x], g = merged[k][x];
        if (!obj(m) || !obj(t) || !obj(g)) return;
        const l = this.layOver(t, m), o = Object.assign({}, g);
        Object.keys(m).forEach(f => { if (rows(m[f]) && rows(t[f])) o[f] = l[f]; });
        merged[k] = Object.assign({}, merged[k], {[x]: o});
      });
    });
    return merged;
  },
  // (round 6) a salary list is sent (an item of live sync, the blob) only when every month the server's list holds is in
  // this copy or was taken out here by the person (dropMonths, by the pages that remove or replace salary). A month missing
  // without that is the server's: put back into this copy first (the copy wiped by the old bug held one month, and its list
  // was sent in place of the server's when the server held its salary as one list, as a Payroll keep sends it)
  monthOf(r){ return r && typeof r === "object" ? String(r.month || String(r.date || "").slice(0, 7).replace("-", "")) : ""; },
  gone: {},
  // (fix round 9) g.rep: the ids of the rows the person replaced or took out here (Payroll's Replace them, a new salary sheet):
  // with the months taken out, the only rows the server holds and this copy lacks that are removed there
  // (next-fix-pay-stale) g.whole: the months the person kept anew whole here (Payroll's Keep with the books: the sheet replaces
  // the month): every row the server holds of such a month that this copy lacks is removed there, also one this copy never
  // had (typed by hand on another computer, or a removal held back before), so the server's month is the sheet kept. Without
  // it two rows typed by hand stayed on the server under a new sheet, and the night's entry counted them (14-Dec-2026)
  goneOf(cid){ const g = this.gone[cid] || (this.gone[cid] = new Set()); if (!g.rep) g.rep = new Set(); if (!g.whole) g.whole = new Set(); if (!g.at) g.at = IDBStore.get("salgone:" + cid).then(m => { ((m && m.months) || []).forEach(x => g.add(x)); ((m && m.rep) || []).forEach(x => g.rep.add(x)); ((m && m.whole) || []).forEach(x => g.whole.add(x)); }, () => {}); return g.at.then(() => g); },
  async keepGone(cid){ const g = await this.goneOf(cid); try { await IDBStore.write([["salgone:" + cid, {months: [...g], rep: [...g.rep], whole: [...g.whole]}]]); } catch (e){} },
  async keptWhole(cid, months){ const g = await this.goneOf(cid); (months || []).filter(Boolean).forEach(m => g.whole.add(String(m))); return this.keepGone(cid); },
  async wholeDone(cid, months){ if (!months.length) return; const g = await this.goneOf(cid); months.forEach(m => g.whole.delete(m)); await this.keepGone(cid); },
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
  async push(cid){
    if (!this.on()) return;
    if (this.opening(cid)){ setTimeout(() => this.schedule(cid), 2000); return; }
    if (!(await this.ready(cid))) return;
    const s = this.of(cid);
    if (s.busy){ s.again = true; return; }
    if (s.readonly) return;
    s.busy = true; s.error = "";
    try {
      await this.loadBase(cid);
      for (let round = 0; round < 4; round++){
        const mine = await this.localWork(cid);
        if (!mine || (s.rev === 0 && !Object.keys(mine).length)) break;   // nothing to send yet
        // (next-fix-books-opening, check 1) a part missing here (a copy wiped, storage cleared) is never sent as removed: as
        // live sync (BookItems.pushNow), the server's part stays
        Object.keys(s.base || {}).forEach(k => { if (mine[k] === undefined) mine[k] = s.base[k]; });
        if (s.rev > 0 && this.same(mine, s.base)) break;          // nothing new here
        // (round 6) the salary list sent only with every month agreed with the server, or taken out by the person
        const was = [...(await this.goneOf(cid))];
        if (s.base && Array.isArray(s.base.salary) && !this.same(mine.salary, s.base.salary) && (await this.salaryLost(cid, s.base.salary, mine.salary)).length){
          const row = await this.fetch(cid), list = await this.fillSalary(cid, mine.salary, row && row.data && row.data.salary);
          if (!list || this.opening(cid)){ s.again = true; break; }
          mine.salary = list;
        }
        const res = await this.rpc("save_client_books", {p_client: cid, p_part: this.PART, p_base: s.rev, p_data: mine});
        if (res && res.ok){ await this.keepBase(cid, res.rev, mine); s.at = Date.now(); await this.goneSent(cid, was); break; }
        // someone saved first: merge with theirs and try again on top of their revision
        const theirs = (res && res.data) || {}, clash = [];
        let merged = this.merge(s.base || {}, mine, theirs, [], clash);
        if (s.rev === 0 && Object.keys(s.base || {}).length) merged = this.unite(merged, mine, theirs);    // (fix round 9) a record cut by distrust
        // (next-fix-books-opening, check 1) the books began opening meanwhile (the placeholder): nothing kept nor put in; sent
        // again (and merged then) once they are open
        if (this.opening(cid)){ s.again = true; break; }
        if (clash.length){ try { await this.rpc("keep_books_conflict", {p_client: cid, p_part: this.PART, p_rev: res.rev, p_data: mine}); } catch (e){} }
        const r0 = s.rev, b0 = s.base;
        await this.keepBase(cid, res.rev, theirs);
        if (this.opening(cid)){ await this.keepBase(cid, r0, b0); s.again = true; break; }
        await this.apply(cid, merged);
        this.tell(cid, clash, res.updated_by);
      }
    } catch (e){
      if (this.missing(e)) this.off = true;
      else if (/not allowed|42501|permission/i.test(e.message)) s.readonly = true;
      else s.error = e.message;
    }
    s.busy = false;
    if (s.again){ s.again = false; this.schedule(cid); }
  },
  /* ---------- receiving ---------- */
  async pull(cid, o){
    if (!this.on() || !cid || !(await this.ready(cid))) return;
    if (typeof BookItems === "object" && BookItems.on()){ try { if (await BookItems.pull(cid, o) !== "off") return; } catch (e){ this.of(cid).error = e.message; return; } }
    const s = this.of(cid);
    if (s.busy) return;
    s.busy = true;
    let upload = false, later = false;
    try {
      await this.loadBase(cid);
      const row = await this.fetch(cid);
      if (!row){ upload = true; }                                    // first time: this browser's work goes up
      else if (row.rev !== s.rev){
        const mine = (await this.localWork(cid)) || {}, clash = [];
        let merged = s.rev === 0 && !Object.keys(s.base || {}).length && !Object.keys(mine).length ? row.data : this.merge(s.base || {}, mine, row.data || {}, [], clash);
        if (s.rev === 0 && Object.keys(s.base || {}).length) merged = this.unite(merged, mine, row.data || {});    // (fix round 9) a record cut by distrust
        // (fix round 8) this copy's own salary months (not in what was agreed) kept when the merge took the server's list
        const sb0 = (s.base || {}).salary, was = new Set((Array.isArray(sb0) ? sb0 : []).map(r => this.monthOf(r))), own = Array.isArray(mine.salary) ? mine.salary.filter(r => !was.has(this.monthOf(r))) : [];
        if (merged && own.length && (merged.salary === undefined || Array.isArray(merged.salary))) merged.salary = await this.withMonths(cid, merged.salary, own);
        // (next-fix-books-opening, check 1) the books are being opened (the placeholder): their revision is not kept nor put
        // into the placeholder (lost when the books read replace it, then sent over the server's): read again once open
        if (this.opening(cid)) throw (later = true, new Error("opening"));
        if (clash.length){ try { await this.rpc("keep_books_conflict", {p_client: cid, p_part: this.PART, p_rev: row.rev, p_data: mine}); } catch (e){} }
        const r0 = s.rev, b0 = s.base;
        await this.keepBase(cid, row.rev, row.data || {});
        if (this.opening(cid)){ await this.keepBase(cid, r0, b0); throw (later = true, new Error("opening")); }
        await this.apply(cid, merged);
        this.tell(cid, clash, row.updated_by);
        upload = !this.same(merged, row.data || {});               // this browser had changes of its own
      } else {
        const mine = await this.localWork(cid);
        upload = !!mine && !this.same(mine, s.base);
      }
      s.by = row ? row.updated_by : null; s.at = Date.now(); s.error = "";
    } catch (e){
      if (later) upload = false;
      else if (this.missing(e)) this.off = true; else s.error = e.message;
    }
    s.busy = false;
    if (later){ const again = () => { if (this.opening(cid)){ if (!S.books.openFailed) setTimeout(again, 300); return; } if (S.books && S.books.cid === cid) this.pull(cid).catch(() => {}); }; setTimeout(again, 300); return; }
    if (upload) await this.push(cid);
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
if (typeof window === "object") window.addEventListener("beforeunload", () => { try { if (typeof BookItems === "object") Object.keys(BookItems.st).forEach(cid => { if (BookItems.st[cid].timer){ clearTimeout(BookItems.st[cid].timer); BookItems.push(cid); } }); } catch (e){} try { Object.keys(BookSync.st).forEach(cid => { if (BookSync.st[cid].timer){ clearTimeout(BookSync.st[cid].timer); BookSync.push(cid); } }); } catch (e){} });
