/* @react-lazy: begin 96-books-blob.js (the React app loads this file soon after the page opens, and every caller waits for it: app/src/main.jsx loadPart("blob"); BookSync.blob, src/js/41) */
// next-fix-asst-hang (legacy.js's size budget, tests/run_stability.py): the older way a client's books went to the server,
// one blob a client (client_books: BookSync.push and the rest of BookSync.pull, used when live sync item by item is off,
// before migration-12), and its three-way merge (BookSync.merge, unite; BookItems.fromBlob uses the merge once, moving a
// client's blob to the items), moved out of legacy.js as they were, line for line. BookSync.blob() waits for this file.
Object.assign(BookSync, {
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
  async pushOld(cid){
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
  // (the rest of BookSync.pull: the older path, when live sync is off)
  async pullOld(cid, o){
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
});
/* @react-lazy: end */
