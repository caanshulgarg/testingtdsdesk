/* ================================================================== */
/* Live sync: every change on every open computer at once            */
/* ================================================================== */
// Review of 01-Oct-2026 (branch server-books). Four TDS ledgers confirmed on one computer still showed the old state on
// another, even after a refresh, and changing them there said someone else had changed them first. The work of a
// client's books was one blob per client (client_books), sent 1.5 s after a change and fetched every 45 s; any two
// changes to the same client clashed. Now:
//   - BookItems: the work is kept item by item (client_book_items, migration-12): each ledger's mapping, each challan,
//     each 2B month... A change sends only its items, at once; the latest save of an item wins and nothing else is
//     touched, so confirming a TDS ledger never clashes with someone working on a bill or another ledger.
//   - On opening a client the server's items come first (only those changed since this computer last looked); this
//     browser's copy is a cache, never shown in place of a newer one.
//   - Live: one connection to Supabase Realtime per page; a change to the firm's items, bills, suppliers, settings or
//     clients by anyone reaches every open computer in a second or two and the screen is drawn again. Realtime checks
//     the same read policies as the database, so only the firm's own rows come.
//   - cloudSoon: every change on this computer (a bill, a setting, a bank line...) goes to the server at once, not on
//     the 45-second round; the top bar says Saving..., Saved 14:05, or that the computer is offline.
//   - A change by someone else is applied with a short note ("Updated by Rahul at 14:05"), never an error.
// Without migration-12 on the database the books are shared as before (BookSync, the blob).
// BookItems's part the GSTR-3B engine runs is in server/_shared/gst3b.js (shared with the gst-run function); the rest is put on it here
Object.assign(BookItems, {
  off: false,              // client_book_items not in the database: BookSync's blob as before
  st: {},                  // cid -> {seq, base: {itemKey: hash}, chain, timer, editAt, error}
  MAXI: 290,
  on(){ return !this.off && typeof BookSync === "object" && BookSync.on() && !BookSync.off; },
  ik(k, i){ return k + "\u0001" + i; },
  h(d, o){ return fpHash(stableStr(d === undefined ? null : d) + "|" + (o == null ? "" : o)); },
  // next-db-load-2: what an item is synced by. A ledger's count in the map (n), and a guess (not confirmed, not set by
  // hand) - its why and what it is (what, kind, rcm, tax, side, reg, gstRate, section, rate) - are worked out by each copy
  // from the entries IT holds (LedMaster.refresh): two copies holding different entries saved each other's back and forth
  // (staging: 4,450 saves in 4 hours). None is sent or taken alone; each copy shows its own
  GUESS: ["why", "what", "kind", "rcm", "tax", "side", "reg", "gstRate", "section", "rate"],
  hs(k, i, d, o){
    if (k !== "map" || i[0] !== "." || !d || typeof d !== "object" || Array.isArray(d)) return this.h(d, o);
    const x = Object.assign({}, d); delete x.n; if (!x.ok && !x.byHand) this.GUESS.forEach(f => { delete x[f]; });
    return this.h(x, o);
  },
  // the server's copy as last agreed (b): the item as it is, or (a record kept before hs) its whole hash
  same(b, k, i, d, o){ return b === this.hs(k, i, d, o) || b === this.h(d, o); },
  missing(e){ return /client_book_items|save_book_items|PGRST202|PGRST205|schema cache|does not exist|404/i.test(String(e && e.message || e)); },
  // ---------- the work as items, and back
  // an object: an item for each of its keys (".name"); a list of things with ids: an item for each ("#id", in order);
  // anything else is one item. The item "" says which (the shape), so an empty object or list comes back as it was.
  // Round 89 (19-Oct-2026): an EMPTY list is the list marker too (it was a plain [], which hid the rows the guard kept)
  split(work){
    const out = new Map(), M = this.MAXI;
    Object.keys(work || {}).forEach(k => {
      const v = work[k];
      if (v === undefined) return;
      const isObj = v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).every(s => s.length < M);
      const ids = Array.isArray(v) && v.every(x => x && typeof x === "object" && typeof x.id === "string" && x.id && x.id.length < M) && new Set(v.map(x => x.id)).size === v.length;
      if (isObj){
        out.set(this.ik(k, ""), {k, i: "", d: {$t: "obj"}});
        Object.keys(v).forEach(s => { if (v[s] !== undefined) out.set(this.ik(k, "." + s), {k, i: "." + s, d: v[s]}); });
      } else if (ids){
        out.set(this.ik(k, ""), {k, i: "", d: {$t: "arr"}});
        v.forEach((x, n) => out.set(this.ik(k, "#" + x.id), {k, i: "#" + x.id, o: n, d: x}));
      } else out.set(this.ik(k, ""), {k, i: "", d: v});
    });
    return out;
  },
  // the list marker (the item "" of a list of things with ids: its rows are items of their own)
  marker(d){ return !!(d && typeof d === "object" && !Array.isArray(d) && Object.keys(d).length === 1 && d.$t === "arr"); },
  // rows from the server into a books object: only the keys they touch are rebuilt
  put(b, rows){
    const by = {}, keys = BookSync.keys();
    rows.forEach(r => { if (keys.indexOf(r.k) >= 0) (by[r.k] = by[r.k] || []).push(r); });
    Object.keys(by).forEach(k => {
      const cur = this.split({[k]: b[k]});
      by[k].forEach(r => { const key = this.ik(k, r.i); if (r.del) cur.delete(key); else cur.set(key, {k, i: r.i, o: r.o, d: clone(r.d)}); });
      const v = this.join([...cur.values()]);
      if (v === undefined){ if (BookSync.MASTERS.indexOf(k) < 0) delete b[k]; } else b[k] = v;
    });
    return Object.keys(by);
  },
  // ---------- what this computer last agreed with the server, item by item
  async state(cid){
    let s = this.st[cid];
    if (s && s.ready) return s;
    s = this.st[cid] = s || {seq: 0, base: {}, chain: Promise.resolve()};
    try { const m = await IDBStore.get("bookitems:" + cid); if (m){ s.seq = m.seq || 0; s.base = m.base || {}; if (typeof m.healed === "string") s.healed = m.healed; if (Array.isArray(m.own)) s.own = new Set(m.own); if (Array.isArray(m.lay)) s.lay = new Set(m.lay); } } catch (e){}
    s.ready = true;
    return s;
  },
  async keep(cid){ const s = this.st[cid]; try { await IDBStore.write([["bookitems:" + cid, {seq: s.seq, base: s.base, healed: typeof s.healed === "string" ? s.healed : undefined, own: s.own && s.own.size ? Array.from(s.own) : undefined, lay: s.lay && s.lay.size ? Array.from(s.lay) : undefined, at: new Date().toISOString()}]]); } catch (e){} },
  // one thing at a time for a client: fetching, sending and live changes are not interleaved
  queue(cid, fn){ const s = this.st[cid] || (this.st[cid] = {seq: 0, base: {}, chain: Promise.resolve()}); const p = s.chain.then(fn, fn); s.chain = p.catch(() => {}); return p; },
  // ---------- from the server
  async fetch(cid, after, key){
    let out = [];
    for (;;){
      const rows = await Cloud.api("client_book_items?select=key,item,ord,data,deleted,seq,updated_at,updated_by&client_id=eq." + encodeURIComponent(cid) + (key ? "&key=eq." + key : "") + "&seq=gt." + after + "&order=seq.asc&limit=1000") || [];
      out = out.concat(rows);
      if (rows.length < 1000) return out;
      after = rows[rows.length - 1].seq;
    }
  },
  // speed (11-Nov-2026: a linked client opened again after a reload fetched 3.8 MB of items, all of them this computer's
  // own saves of its first opening, each then found known and left): the seqs this computer's saves were given (s.own,
  // kept with the cursor) are passed over. What came since the cursor is asked by seq only; when it is all this
  // computer's own, nothing more is fetched; else the items from the first one not its own (as before, from there)
  async since(cid, s){
    const own = s.own;
    if (!own || !own.size || !s.seq) return this.fetch(cid, s.seq);
    let after = s.seq, top = s.seq, first = 0;
    for (;;){
      const rows = await Cloud.api("client_book_items?select=seq&client_id=eq." + encodeURIComponent(cid) + "&seq=gt." + after + "&order=seq.asc&limit=1000") || [];
      for (const r of rows){ const q = num(r.seq); if (!own.has(q)){ first = q; break; } top = q; }
      if (first || rows.length < 1000) break;
      after = rows[rows.length - 1].seq;
    }
    s.seq = top; this.prune(s);
    return first ? this.fetch(cid, top) : [];
  },
  prune(s){ if (s.own) s.own.forEach(q => { if (q <= s.seq) s.own.delete(q); }); },
  // on opening a client (and after being offline): what changed on the server since this computer last looked
  // o.taken (next-fast-open): called once the server's changes are in the books here, before the challans are healed and
  // this computer's changes sent, so a client opened again is shown after one read
  pull(cid, o){ return this.queue(cid, () => this.pullNow(cid, o)); },
  async pullNow(cid, o){
    if (!(await BookSync.ready(cid))) return "ok";      // (next-fix-books-opening, round 4) the wiped-copy check first
    const s = await this.state(cid);
    let rows;
    try { rows = await this.since(cid, s); Live.ok(); }
    catch (e){ if (this.missing(e)){ this.off = true; return "off"; } Live.fail(e); s.error = e.message; throw e; }
    s.error = "";
    // (next-fix-asst-hang, review) the blob not brought over (src/js/96-books-blob.js not loaded, or it failed): no pass sends
    // these books as items over an empty record until it is (s.blobWait: pushNow pulls first)
    if (!s.seq && !rows.length && !Object.keys(s.base).length) try { await this.fromBlob(cid); s.blobWait = 0; } catch (e){ s.error = e.message; s.blobWait = 1; throw e; }
    else s.blobWait = 0;      // (re-review) items came, or a record is here: no blob to bring over
    const first = !s.seq;
    await this.take(cid, rows, {first, cursor: true});
    if (o && o.taken) try { o.taken(); } catch (e){}
    if (o && o.after) await o.after;
    try { await this.heal(cid, s); } catch (e){}
    await this.pushNow(cid);
    return "ok";
  },
  // round 89: deductions on challans not here (rows marked synced, hidden by a plain [] marker): the challans fetched
  // again in full and those missing here added; s.chMiss: how many are still missing.
  // next-fast-open (Leads, 20-Oct-2026): a deduction kept on a challan removed on the server is missing for good, and the
  // challans were fetched in full on every opening. Now once per set of missing challans: the set still missing after the
  // fetch is kept here (s.healed, with the sync marks), so it is not fetched again until another challan goes missing
  async heal(cid, s){
    // next-speed-pages: the challans and allocations alone (the whole work part was copied here every 45 s)
    const w = (await BookSync.localWork(cid, ["challans", "alloc"])) || {}, have = new Set((w.challans || []).map(c => c && c.id));
    const missing = () => [...new Set(Object.values(w.alloc || {}))].filter(id => id && typeof id === "string" && !have.has(id)).sort();
    const ids = missing();
    if (!ids.length || s.healed === ids.join(",")){ s.chMiss = ids.length; return; }
    const rows = (await this.fetch(cid, 0, "challans")).filter(r => r.item[0] === "#" && !r.deleted && r.data && !have.has(r.data.id));
    if (BookSync.opening(cid)) return;        // (next-fix-books-opening) as take: fetched again once the books are open
    rows.forEach(r => { have.add(r.data.id); s.base[this.ik(r.key, r.item)] = this.h(r.data, r.ord); s.bv = (s.bv || 0) + 1; if (s.tp) s.tp.add(r.key); });
    if (rows.length) await this.into(cid, rows.map(r => ({k: r.key, i: r.item, o: r.ord, d: r.data})));
    const left = missing();
    s.chMiss = left.length; s.healed = left.join(",");
    await this.keep(cid);
  },
  // rows from the server (fetched, or live): applied unless this computer changed the same item later
  async take(cid, rows, o){
    // (next-fix-books-opening, check 1) the open client's books still opening (the bare placeholder, src/js/18): nothing is
    // taken nor recorded as received (s.base, the cursor), so the opening's own pull fetches the rows again into the books
    // opened. Recorded and only held, they were sent back as removed (or as they were) when not yet in the books
    if (BookSync.opening(cid) || !(await BookSync.ready(cid))) return 0;
    const s = await this.state(cid), me = Live.me();
    // next-speed-pages (11-Nov-2026): nothing came (the 45-second round, most of the time): the work part is not copied
    // and cut into items for nothing (10 MB on a large client: a 0.5 s freeze, 2 s on an office PC, every 45 s).
    // Audit 22-Nov-2026 (tally-sync 6): the same for rows known already (this computer's own saves coming back live, up to
    // 400 a save), and only the parts the new rows touch are copied and cut (BookSync.localWork with their keys)
    const hs = rows.map(r => r.deleted ? "gone" : this.hs(r.key, r.item, r.data, r.ord)), bv0 = s.bv || 0, seq0 = s.seq;
    const known = (r, n) => { const b0 = s.base[this.ik(r.key, r.item)]; return b0 === hs[n] || (!r.deleted && this.same(b0, r.key, r.item, r.data, r.ord)); };
    const fresh = rows.filter((r, n) => !known(r, n)), keys = [...new Set(fresh.map(r => r.key))];
    const work = fresh.length ? ((await BookSync.localWork(cid, keys)) || {}) : {}, mine = fresh.length ? this.split(work) : new Map(), use = [], notes = [];
    if (BookSync.opening(cid)) return 0;      // (check 1) began opening meanwhile: as above
    rows.forEach((r, n) => {
      const key = this.ik(r.key, r.item), hNew = hs[n];
      if (o.cursor) s.seq = Math.max(s.seq, num(r.seq));
      if (known(r, n)) return;                                                // known already (this computer's own save, come back)
      const loc = mine.get(key), hLoc = loc ? this.hs(loc.k, loc.i, loc.d, loc.o) : "gone";
      const changedHere = loc ? !this.same(s.base[key], loc.k, loc.i, loc.d, loc.o) : (s.base[key] || "gone") !== "gone";
      s.base[key] = hNew; s.bv = (s.bv || 0) + 1; if (s.tp) s.tp.add(r.key);       // (next-fix-asst-hang: its part looked at again)
      if (hLoc === hNew) return;
      // (fix round 8) an object of a copy found wiped (BookSync.distrust): the server's, with this copy's fields laid over it
      // (fix round 9) one level further: the server's accepted notes and versions kept with the copy's (BookSync.layOver)
      if (s.lay && s.lay.has(key) && loc && !r.deleted && BookSync.isObj(r.data) && BookSync.isObj(loc.d)){ use.push({k: r.key, i: r.item, o: r.ord, d: BookSync.layOver(r.data, loc.d)}); return; }
      // changed here too and not sent yet: the later change stays (it is sent next)
      if (changedHere && s.editAt && s.editAt > Date.parse(r.updated_at || 0)) return;
      use.push({k: r.key, i: r.item, o: r.ord, d: r.data, del: !!r.deleted});
      if (!o.first && r.updated_by && r.updated_by !== me) notes.push(r);
    });
    this.prune(s);
    if (o.first && s.lay){ s.lay = undefined; s.bv = (s.bv || 0) + 1; }       // (fix round 8) the server's items all read
    // (check 3) not put in (this browser's copy could not be read): nothing recorded as received; what was kept is read again
    if (use.length) try { await this.into(cid, use); } catch (e){ Object.assign(s, {ready: false, seq: 0, base: {}, bv: (s.bv || 0) + 1}); throw e; }
    if (!rows.length || (s.bv || 0) !== bv0 || s.seq !== seq0) await this.keep(cid);
    if (notes.length) Live.noteItems(cid, notes);
    return use.length;
  },
  async into(cid, use){
    // (next-fix-payroll-clear, review 5; as next-fix-books-opening) the open client's books still opening (the bare
    // placeholder, src/js/18): an item put into it was refused by saveBooks and lost (take had already marked it received,
    // and the next push sent it as a delete). Held, and put into the books once they are open (into this browser's store if
    // another client was opened meanwhile); books that could not be opened keep it held until they open (pushes wait for
    // them too). Not waited on here: the opening itself may wait for this queue (Prefetch.rush)
    if (BookSync.opening(cid)){
      const h = this.heldIn || (this.heldIn = {}), first = !h[cid];
      h[cid] = (h[cid] || []).concat(use);
      if (first){
        const wait = () => {
          if (BookSync.opening(cid)) return void setTimeout(wait, S.books && S.books.openFailed ? 1000 : 100);
          const u = h[cid]; delete h[cid];
          this.queue(cid, () => this.into(cid, u)).catch(() => {});
        };
        setTimeout(wait, 100);
      }
      return;
    }
    if (S.books && S.books.cid === cid){
      const keys = this.put(S.books, use);
      if (keys.indexOf("map") >= 0 || keys.indexOf("ledInfo") >= 0){ S.books.mapV = (S.books.mapV || 0) + 1; S.books.reco = null; try { if ((S.books.vouchers || []).length) LedMaster.refresh(S.books); } catch (e){} }
      LK.cache = {};
      await saveBooks({fromCloud: true});
      render();
    } else {
      const saved = (await Books.load(cid, true)) || {cid};       // (next-fix-books-opening, check 3) a copy that cannot be read: not written over
      this.put(saved, use);
      await Books.save(cid, saved);
    }
  },
  // the first time a client's work comes to the items: what was kept in the blob (client_books), merged with this
  // browser's copy as BookSync did, then sent as items. client_books stays as it was
  async fromBlob(cid){
    let row = null;
    try { row = await BookSync.fetch(cid); } catch (e){ row = null; }
    if (!row || !row.data) return;
    if (!(await BookSync.blob())) throw new Error(PART_SAY);     // (next-fix-asst-hang: BookSync.merge, src/js/96-books-blob.js)
    const sb = await BookSync.loadBase(cid), mine = (await BookSync.localWork(cid)) || {}, clash = [];
    const merged = sb.rev === 0 && !Object.keys(sb.base || {}).length && !Object.keys(mine).length ? row.data : BookSync.merge(sb.base || {}, mine, row.data, [], clash);
    // (next-fix-books-opening, check round 7) the blob's salary months this copy lacks and the person did not take out are
    // kept (a copy wiped by the old bug merged as this browser's change, and its one month went up as the client's items)
    if (merged && Array.isArray(row.data.salary) && (await BookSync.salaryLost(cid, row.data.salary, merged.salary)).length) merged.salary = await BookSync.withMonths(cid, merged.salary, row.data.salary);
    if (BookSync.opening(cid)) return;        // (next-fix-books-opening) as take: read again once the books are open
    await BookSync.keepBase(cid, row.rev, row.data);
    await BookSync.apply(cid, merged);
  },
  // ---------- to the server: the items changed since this computer last agreed with it
  schedule(cid){
    if (S.books && S.books.cid === cid && S.books.openFailed && BookSync.opening(cid)) return;   // (next-fix-books-opening) never opened: not tried again
    const s = this.st[cid] || (this.st[cid] = {seq: 0, base: {}, chain: Promise.resolve()});
    s.editAt = Date.now();
    // (a look-only member: nothing is sent, so never "Saving…" for ever: the look-only state, at once)
    if (BookSync.of(cid).readonly){ Live.readonly(); return; }
    Live.saving();
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { s.timer = null; this.push(cid).catch(() => {}); }, 300);
  },
  push(cid){ return this.queue(cid, () => this.pushNow(cid)); },
  // (fix round 9) the salary rows the server holds after a pass (its rows read, then what was sent): the months of those this
  // copy lacks (a row of its own not in this copy, or a month of its one list, not sent from here, this copy has none of),
  // and the ids of its rows
  salaryHeld(last, send, mine, list){
    const after = new Map(), out = new Set(), live = new Set(), ids = new Set((list || []).map(r => r && r.id)), have = new Set((list || []).map(r => BookSync.monthOf(r)));
    last.forEach((r, i) => after.set(i, r.deleted ? null : r.data));
    send.forEach(x => { if (x[2].k === "salary") after.set(x[2].i, x[2].del ? null : (x[2].i === "" ? "sent" : x[2].d)); });
    after.forEach((d, i) => {
      if (!d) return;
      if (i === "" && Array.isArray(d)) d.forEach(r => { const m = BookSync.monthOf(r); if (!have.has(m)) out.add(m); });
      else if (i[0] === "#" && BookSync.isObj(d)){ live.add(d.id); if (!mine.has(this.ik("salary", i)) && !ids.has(d.id)) out.add(BookSync.monthOf(d)); }
    });
    return {months: out, ids: live};
  },
  // next-fix-asst-hang2: no longer a pass read without the browser's turn (Books.SLICE, s.redo, the pass sent again twice):
  // a save during the read is handled by the read itself (BookSync.openWorkParts: app/src/lib/jsonSlices.js), part by part
  async pushNow(cid, again){
    // (review 4) never from books still being opened (the bare placeholder): again once they are open
    if (BookSync.opening(cid)){ setTimeout(() => this.schedule(cid), 2000); return 0; }
    if (!(await BookSync.ready(cid))) return 0;
    const s = await this.state(cid);
    if (BookSync.of(cid).readonly) return 0;
    if (s.blobWait){ if (!s.seq && !Object.keys(s.base).length) return this.pullNow(cid); s.blobWait = 0; }
    // (next-fix-books-opening, check 1) never while items for these books are held (not in them yet: they would be sent as removed)
    if (this.heldIn && this.heldIn[cid]){ setTimeout(() => this.schedule(cid), 2000); return 0; }
    // next-speed-pages (11-Nov-2026): the open client's work part as text first; the same text as at the end of the last
    // pass that left nothing to send (everything sent, nothing held back), with the same record of what the server has
    // (s.base: the same object, not written since: s.bv) and the same permissions to remove many items: nothing to send
    // again, so it is not cut into items and every item hashed again (14,446 items, 0.4 s, every 45 s)
    // next-fix-hang-books (FINCOM-APP-STAGING-H, the owner's PC: ~10 s in this timer after the cloud copy brought new
    // entries): any part changed (the ledger map, an allocation, the audit) and every part was cut into its items and every
    // item hashed again (14,446 items, 0.4-0.6 s at full speed on 51,758 made-up entries). Now the text is kept part by part:
    // a part whose text is the one of the last pass that left nothing to send (and nothing the server holds changed since:
    // s.base the same, s.bv) has every item as the server holds it, so only the parts that changed are cut and hashed,
    // and only their items are looked at for removal: the same items sent, the same removals (tests/run_hang_books_cloud.py)
    // next-fix-asst-hang (FINCOM-APP-STAGING-1Y, staging 18-Dec-2026: 4.6 s "Page blocked", 1,475 ms of it this pass in one
    // task, after a change came live): any item of the server's record (s.base) written since the clean pass and EVERY part
    // was cut and hashed again (14,446 items, 3.9 s at 4x). Now s.tp holds the parts whose items were written in the record
    // since the clean pass (take, heal, a send: set to a new Set by clean(); the record read again or reset is a new s.base,
    // and s.lay, never there with a clean pass, held: so no other write), and a part is as the server holds it when its text
    // is the clean pass's and it is not in s.tp. The parts are read (BookSync.openWorkParts: app/src/lib/jsonSlices.js once
    // in), parsed, cut and hashed a slice at a time (Books.slicer), the browser given its turn between: the same items sent
    // (review) what came (s.bv, s.base) and was saved here in these books (saveBooks: b.saveN, theirs alone: not another
    // client's) before the parts are read: see below
    // next-fix-asst-hang2: a save here during the read is no reason to read again (BookSync.openWorkParts checks each part
    // against these books' saves): a part torn by one ($torn) is left out, and with the parts not all read at one save
    // ($cut) every removal is held back for the next pass; the record of what the server holds (s.clean) is kept part by part
    const B = S.books && S.books.cid === cid ? S.books : null, bv0 = s.bv || 0, base0 = s.base, redo = () => { if (!s.timer) s.timer = setTimeout(() => { s.timer = null; this.push(cid).catch(() => {}); }, 300); };
    const parts = await BookSync.openWorkParts(cid), c = s.clean, sl = Books.slicer(), cut = !parts || parts.$cut !== false, torn = (parts && parts.$torn) || [], hk = new Set(torn);
    let more = torn.length > 0;
    if (B && S.books !== B){ redo(); return 0; }
    const valid = parts !== null && c && c.parts && c.base === s.base && s.tp && c.mass === this.allowMass;
    const same = new Set(valid ? Object.keys(parts).filter(k => c.parts[k] === parts[k] && !s.tp.has(k)) : []);
    if (valid && cut && same.size === Object.keys(parts).length && Object.keys(c.parts).length === same.size){ Live.saved(); return 0; }
    let own = 0;
    let work;
    if (parts !== null){ work = {}; for (const k of Object.keys(parts)){ work[k] = same.has(k) ? undefined : JSON.parse(parts[k]); if (sl.due()) await sl.give(); } }
    else work = await BookSync.localWork(cid);
    if (!work) return 0;
    const mine = this.split(work), send = [], present = new Set(Object.keys(work));
    for (const [key, x] of mine){ if (sl.due()) await sl.give(); if (s.lay && s.lay.has(key)) continue; const hh = this.hs(x.k, x.i, x.d, x.o); if (!this.same(s.base[key], x.k, x.i, x.d, x.o)) send.push([key, hh, {k: x.k, i: x.i, o: x.o, d: x.d}]); }
    // an item is removed on the server only when its part of the books is here and the item was taken out of it; a part
    // missing here (storage cleared, not loaded yet) is never sent as removed, and neither is most of a part at once
    // (review of 02-Oct-2026: never infer a removal from absence)
    const out = {}, had = {};
    let end = null, endOk = cut;
    let held = !!(s.lay && s.lay.size);
    // (fix round 9) a salary row this copy holds in its one list (with its id) is not missing here: not looked at as removed
    const sw = mine.get(this.ik("salary", "")), inList = new Set(sw && Array.isArray(sw.d) ? sw.d.map(r => r && r.id).filter(Boolean).map(id => this.ik("salary", "#" + id)) : []);
    Object.keys(s.base).forEach(key => { if (s.base[key] === "gone") return; const k = key.split("\u0001")[0]; if (same.has(k)) return; had[k] = (had[k] || 0) + 1; if (!mine.has(key) && !inList.has(key)) (out[k] = out[k] || []).push(key); });
    Object.entries(out).forEach(([k, keys]) => {
      if (!present.has(k)) return;
      const left = had[k] - keys.length;
      // (check round 7) the salary's rows superseded by one list sent whole: not kept on the server (sending the list
      // marker again later brought them back, with months the person had removed)
      const whole = k === "salary" && mine.has(this.ik(k, "")) && !this.marker(mine.get(this.ik(k, "")).d);
      // (next-fix-asst-hang3) not read at one save: an item missing here and missing too once the read was done is
      // removed; one there then is held for the next pass (it moved to a part read before it came): removals go on under
      // saves at every turn
      // (review of 787c89663) parts.$end(): the items' keys now, every part read (taken once a pass, for the first removal
      // weighed); endOk: every one of them read here or already on the server, else no removal this pass (jsonSlices.js)
      if (!cut){
        if (!end){ end = parts.$end(); endOk = [...end].every(x => mine.has(x) || (s.base[x] && s.base[x] !== "gone")); }
        const n = keys.length; keys = endOk ? keys.filter(x => !end.has(x)) : []; if (keys.length < n) hk.add(k), more = true;
      }
      if (!whole && keys.length > 3 && keys.length > had[k] * 0.25 && !(this.allowMass && this.allowMass[cid + "|" + k])){
        s.held = Object.assign({}, s.held, {[k]: {n: keys.length, of: had[k], at: new Date().toISOString()}});
        hk.add(k);
        console.warn("FinCom: " + keys.length + " of " + had[k] + " items of " + k + " missing here; not removed on the server" + (left ? "" : " (none left)"));
        return;
      }
      keys.forEach(key => send.push([key, "gone", {k, i: key.split("\u0001")[1], del: true}]));
    });
    // next-fix-asst-hang (review): a change come (a take: s.bv, s.base) while the pass read: nothing is sent; the pass again
    // (re-review) by the timer itself, not schedule(): that would move s.editAt, and an older change here would win over one come
    if ((s.bv || 0) !== bv0 || s.base !== base0){ redo(); return 0; }
    if (more) redo();
    // (round 6) a salary list sent whole, or salary rows sent as removed: only with every month of the server's list here or
    // taken out by the person (BookSync.salaryLost); else the server's months are put into this copy first, then it is sent
    const g0 = await BookSync.goneOf(cid), was = [...g0], wasRep = [...g0.rep];
    let last = null;
    if (send.some(x => x[2].k === "salary" && (x[2].i === "" || x[2].del))){
      let lost;
      try {
        const rows = await this.fetch(cid, 0, "salary"), srv = {}; this.put(srv, rows.map(r => ({k: r.key, i: r.item, o: r.ord, d: r.data, del: r.deleted})));
        // (fix round 10) every copy takes the server's list as it is (a month taken out of it elsewhere stays out); the rows
        // its one list hides (an older build held their removal back) stay on the server, as on base
        last = new Map(); rows.forEach(r => last.set(r.item, r));
        const theirs = Array.isArray(srv.salary) ? srv.salary : [];
        lost = await BookSync.salaryLost(cid, theirs, work.salary);
        if (lost.length && !again){
          // (check round 7) not while the books open (nothing written then): again once they are open
          if (!(await BookSync.fillSalary(cid, work.salary, theirs))){ setTimeout(() => this.schedule(cid), 2000); return 0; }
          return this.pushNow(cid, true);
        }
        // (check round 7) the list marker sent while the server holds the salary as one list: the server's rows not in this
        // copy are old ones (one list replaced them, and the server's list reads none of them); removed, else the marker
        // brings them back (months the person removed, and the rest twice)
        const top = last.get(""), mk = send.find(x => x[2].k === "salary" && x[2].i === "" && !x[2].del);
        if (!lost.length && mk && this.marker(mk[2].d) && top && !top.deleted && !this.marker(top.data))
          last.forEach((r, i) => { const key = this.ik("salary", i); if (i[0] === "#" && !r.deleted && !mine.has(key) && !send.some(x => x[0] === key)) send.push([key, "gone", {k: "salary", i, del: true}]); });
        // (fix round 8) a salary row is removed on the server only when the person took its month out (a row this copy holds
        // in one list is not removed)
        // (fix round 9) or replaced or took out that row here (g.rep, its id); another row of the copy in that month is no reason
        // (another employee's row): else it stays there, held, as before
        const g = await BookSync.goneOf(cid), ids = new Set((work.salary || []).map(r => r && r.id));
        for (let n = send.length - 1; n >= 0; n--){
          const x = send[n][2], r = x.k === "salary" && x.del && last.get(x.i), m = r && !r.deleted && r.data ? BookSync.monthOf(r.data) : null;
          if (m === null) continue;
          if (ids.has(r.data.id) || (!g.has(m) && !g.rep.has(r.data.id))){ send.splice(n, 1); held = true; }
        }
      } catch (e){ s.error = e.message; Live.fail(e); await this.keep(cid); return 0; }
      if (lost.length){ held = true; for (let n = send.length - 1; n >= 0; n--) if (send[n][2].k === "salary") send.splice(n, 1); }
    }
    // (next-fix-asst-hang2) part by part: a part read and all of it sent, its text; one held back (hk) or torn, the clean
    // pass's text while nothing of it was written in the record since (s.tp), else none (read and looked at next pass)
    const clean = () => {
      if (parts === null || held || s.base !== base0 || (s.bv || 0) !== bv0 + own) return;
      Object.keys(this.st).forEach(k => { if (k !== cid && this.st[k]) this.st[k].clean = null; });
      // (next-fix-asst-hang3) the clean pass's text kept only for a part held back or torn now: a part no longer in the books
      // is dropped (its key left in s.clean, the pass with nothing changed never took the fast way again)
      const p = {}; if (valid) hk.forEach(k => { const t = c.parts[k]; if (t && !s.tp.has(k)) p[k] = t; });
      Object.keys(parts).forEach(k => { if (!hk.has(k)) p[k] = parts[k]; });
      s.clean = {parts: p, base: s.base, mass: this.allowMass}; s.tp = new Set();
    };
    if (!send.length){ clean(); Live.saved(); return 0; }
    Live.saving();
    const hadErr = !!s.error;
    try {
      for (let at = 0; at < send.length;){
        // up to 400 items or about 2 MB a call
        let size = 0, end = at;
        while (end < send.length && end - at < 400 && (end === at || size < 2e6)){ size += JSON.stringify(send[end][2]).length; end++; }
        const part = send.slice(at, end);
        const res = await Cloud.api("rpc/save_book_items", {method: "POST", body: {p_client: cid, p_items: part.map(x => x[2])}});
        if (!res || !res.ok) throw new Error("The server did not take the change.");
        part.forEach(x => { s.base[x[0]] = x[1]; if (s.tp) s.tp.add(x[2].k); }); s.bv = (s.bv || 0) + 1; own++;
        (res.items || []).forEach(x => { const q = num(x && x.seq); if (q > s.seq) (s.own = s.own || new Set()).add(q); });
        at = end;
      }
      // (fix round 9) the marks done with: those of months no row on the server holds now that this copy lacks (a removal held
      // back, or not sent, keeps its mark: the next pass sends it)
      if (last && (was.length || wasRep.length)) await BookSync.goneDone(cid, was, wasRep, this.salaryHeld(last, send, mine, work.salary));
      s.error = ""; clean(); await this.keep(cid); Live.saved();
      // (next-fix-bank-hang3, review) the "Not saved to the server yet" note by the work goes with the whole page
      if (hadErr) Live.top();
      // next-cloud-gst: an item of the keys the 3B reads saved (gst3bprint.js GST3B_KEYS): the client's 3B queued to be worked out in the cloud (best effort, not waited on)
      if (send.some(x => /^(advFix|amendFix|assets|filed|filed1a|filed3b|gone|groups|gst3b|gstAato|gstApi|gstCashLedger|gstContacts|gstFiled|gstOpen|gstPosFix|gstRegs|gstSet|gstVault|gstins|itcBasis|itcDec|itcTrack|ledCheck|ledInfo|ledInfoAt|map|outRej|pans|portalFiled|reco2b|rev|rule37On|states|twoBs|under)$/.test(x[2].k))) Cloud.api("rpc/gst_calc_poke", {method: "POST", body: {p_client: cid}}).catch(() => {});
    } catch (e){
      if (this.missing(e)){ this.off = true; BookSync.schedule(cid); return 0; }
      if (/not allowed|42501|permission/i.test(e.message)){ BookSync.of(cid).readonly = true; Live.readonly(); return 0; }
      s.error = e.message; Live.fail(e); await this.keep(cid);
    }
    return send.length;
  },
  // a change arriving live: for the client open here; others are brought in when they are opened
  // (audit 22-Nov-2026, tally-sync 6: the rows of one save come as one event each, up to 400: gathered for 200 ms and
  // taken together, so the work part is copied and cut once a burst, not once a row)
  remote(r){
    const cid = r.client_id;
    if (!cid || !S.books || S.books.cid !== cid || S.books.loading) return;
    const w = this.inbox || (this.inbox = {});
    if (w[cid]){ w[cid].push(r); return; }
    w[cid] = [r];
    // (an item saved twice in the burst: its last row alone, as two takes one after the other would leave it)
    setTimeout(() => { const by = new Map(); (w[cid] || []).forEach(x => { const k = this.ik(x.key, x.item); by.delete(k); by.set(k, x); }); const rows = [...by.values()]; delete w[cid]; this.queue(cid, () => this.take(cid, rows, {first: false, cursor: false})); }, 200);
  },
  // anything not sent yet (after being offline)
  async flush(){ for (const cid of Object.keys(this.st)) if (this.st[cid].error || this.st[cid].timer) await this.push(cid).catch(() => {}); },
  // what the screen says of this client's work
  note(cid){
    const s = this.st[cid] || {};
    if (Live.sv.state === "offline") return {t: "Offline: changes are kept on this computer and sent when it is back online.", cls: "warn"};
    if (s.error) return {t: "Not saved to the server yet (" + s.error + "). It is kept on this computer and sent again on its own.", cls: "warn"};
    if (s.timer || Live.sv.state === "saving") return {t: "Saving…"};
    return Live.sv.at ? {t: "Saved " + fmtTime(Live.sv.at) + (Live.st === "live" ? " · changes by others appear here at once" : "")} : null;
  }
});

/* ---------- Supabase Realtime: one connection a page (the Phoenix protocol, version 1) ---------- */
const Live = {
  ws: null, st: "off", ref: 0, joinRef: "", topic: "", token: "", wait: 1000, hb: null, rt: null, err: "", stopped: false,
  sv: {state: "", at: 0, pending: 0},     // Saving..., Saved, offline
  notes: [],
  me(){ const s = (typeof Cloud === "object" && Cloud.sess()) || {}; return s.user_id || Cloud.st.me || ""; },
  on(){ return typeof Cloud === "object" && Cloud.on() && !!Cloud.st.firm && !Cloud.st.mfa; },
  url(){ const c = Cloud.cfg(); return c.url.replace(/^http/, "ws").replace(/\/+$/, "") + "/realtime/v1/websocket?apikey=" + encodeURIComponent(c.key) + "&vsn=1.0.0"; },
  start(){
    this.stopped = false;
    if (!this.on() || this.ws || typeof WebSocket !== "function") return;
    let ws;
    try { ws = new WebSocket(this.url()); } catch (e){ this.later(); return; }
    this.ws = ws; this.st = "connecting";
    ws.onopen = () => { this.join(); clearInterval(this.hb); this.hb = setInterval(() => { this.send("phoenix", "heartbeat", {}); this.tokenTick(); this.unwant(); }, 25000); };
    ws.onmessage = ev => { let m = null; try { m = JSON.parse(ev.data); } catch (e){} if (m) this.got(m); };
    ws.onclose = () => { clearInterval(this.hb); if (this.ws === ws) this.ws = null; this.st = "off"; this.jobsTopic = ""; this.jobsLive = false; this.booksTopic = ""; this.booksLive = false; this.postsTopic = ""; this.postsLive = false; this.tallyTopic = ""; this.recorderTopic = ""; this.recorderLive = false; this.copyTopic = ""; this.copyLive = false; this.syncTopic = ""; this.syncLive = false; this.recJoin = false; this.gone = new Set(); this.sigTopic = ""; this.top(); if (!this.stopped) this.later(); };
    ws.onerror = () => { try { ws.close(); } catch (e){} };
  },
  stop(){ this.stopped = true; clearTimeout(this.rt); clearInterval(this.hb); const w = this.ws; this.ws = null; this.st = "off"; try { if (w) w.close(); } catch (e){} },
  later(){ clearTimeout(this.rt); if (!this.on() || this.stopped) return; this.rt = setTimeout(() => this.start(), this.wait); this.wait = Math.min(30000, this.wait * 2); },
  send(topic, event, payload){ if (!this.ws || this.ws.readyState !== 1) return ""; const ref = String(++this.ref); this.ws.send(JSON.stringify({topic, event, payload, ref, join_ref: this.joinRef || null})); return ref; },
  async join(){
    await Cloud.fresh().catch(() => {});
    const f = Cloud.st.firm, s = Cloud.sess() || {};
    this.topic = "realtime:fincom-" + f; this.token = s.access_token || "";
    const pc = ["client_book_items", "records", "clients"].map(t => ({event: "*", schema: "public", table: t, filter: "firm_id=eq." + f}));
    this.joinRef = String(this.ref + 1);
    this.send(this.topic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, postgres_changes: pc, private: false}, access_token: this.token});
  },
  // a new access token (refreshed every hour) is given to the open connection
  tokenTick(){ const t = (Cloud.sess() || {}).access_token; if (this.st === "live" && t && t !== this.token){ this.token = t; this.send(this.topic, "access_token", {access_token: t}); if (this.jobsTopic) this.send(this.jobsTopic, "access_token", {access_token: t}); if (this.booksTopic) this.send(this.booksTopic, "access_token", {access_token: t}); if (this.postsTopic) this.send(this.postsTopic, "access_token", {access_token: t}); if (this.recorderTopic) this.send(this.recorderTopic, "access_token", {access_token: t}); if (this.copyTopic) this.send(this.copyTopic, "access_token", {access_token: t}); if (this.syncTopic) this.send(this.syncTopic, "access_token", {access_token: t}); if (this.sigTopic) this.send(this.sigTopic, "access_token", {access_token: t}); } },
  // fast-sync: the server's jobs (a day book being read, the kept day books read again) on a channel of their own, joined
  // only when the database has tally_jobs (migration-13): the live sync above never depends on it
  async joinJobs(){
    if (typeof TCloud !== "object" || !TCloud.on() || this.jobsTopic) return;
    try { await Cloud.api("tally_jobs?select=id&limit=1"); } catch (e){ return; }
    const f = Cloud.st.firm; this.jobsTopic = "realtime:fincom-jobs-" + f; this.jobsRef = String(this.ref + 1);
    this.send(this.jobsTopic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, postgres_changes: [{event: "*", schema: "public", table: "tally_jobs", filter: "firm_id=eq." + f}], private: false}, access_token: this.token});
  },
  // fast-sync (migration-15): the cloud copy of a client's books changed (the Tally computer sent new days): a page open
  // on that client brings them in at once, instead of looking once a minute. A channel of its own, so nothing else
  // depends on it
  joinBooks(){
    if (typeof TCloud !== "object" || !TCloud.on() || this.booksTopic) return;
    const f = Cloud.st.firm; this.booksTopic = "realtime:fincom-books-" + f; this.booksRef = String(this.ref + 1); this.daysAt = this.daysAt || {};
    this.send(this.booksTopic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, postgres_changes: [{event: "UPDATE", schema: "public", table: "tally_books", filter: "firm_id=eq." + f}], private: false}, access_token: this.token});
  },
  // the postings in FinCom's cloud (migration-26: tally_post_jobs in Realtime): the list on Post to Tally is read again when
  // one changes, so it needs no Refresh. A channel of its own; without it the list is read again while a posting goes on
  joinPosts(){
    if (typeof TCloud !== "object" || !TCloud.on() || this.postsTopic) return;
    const f = Cloud.st.firm; this.postsTopic = "realtime:fincom-posts-" + f; this.postsRef = String(this.ref + 1);
    this.send(this.postsTopic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, postgres_changes: [{event: "*", schema: "public", table: "tally_post_jobs", filter: "firm_id=eq." + f}], private: false}, access_token: this.token});
  },
  // phase 2 (migration 44): every change saved in Tally, as FinCom's cloud received it (tally_recorder_lines), for the Tally
  // page's Sync activity. A channel of its own, joined only when the database has the table (else the page says it is
  // not available until migration 44 runs and reads nothing live)
  async joinRecorder(){
    if (typeof TCloud !== "object" || !TCloud.on() || this.recorderTopic || this.recJoin) return;
    this.recJoin = true;
    try { await Cloud.api("tally_recorder_lines?select=id&limit=1"); } catch (e){ return; } finally { this.recJoin = false; }
    if (this.recorderTopic || !this.ws || !this.wanted("rec")) return;
    const f = Cloud.st.firm; this.gone.delete("realtime:fincom-recorder-" + f); this.recorderTopic = "realtime:fincom-recorder-" + f; this.recorderRef = String(this.ref + 1);
    this.send(this.recorderTopic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, postgres_changes: [{event: "*", schema: "public", table: "tally_recorder_lines", filter: "firm_id=eq." + f}], private: false}, access_token: this.token});
  },
  // next-realtime (migration 64): FinCom's copy of a client's books changed (tally_book_changes: one row per book, written
  // by the database once per transaction that changed the copy, never the copy's own rows), or what Sync activity reads
  // beside the recorder lines changed (tally_sync_cursor: the gap; tally_month_locks, tally_tieouts: the tie-out; tally_alerts).
  // A channel of its own, joined only when the database has tally_book_changes; each change goes to CopyLive, which
  // refreshes only the page on screen, once for a burst
  async joinCopy(){
    if (typeof TCloud !== "object" || !TCloud.on() || this.copyTopic) return;
    try { await Cloud.api("tally_book_changes?select=book_id&limit=1"); } catch (e){ return; }
    if (this.copyTopic || !this.ws) return;
    const f = Cloud.st.firm; this.copyTopic = "realtime:fincom-copy-" + f; this.copyRef = String(this.ref + 1);
    // (next-db-load-2: the gap, the month locks and the tie-outs on a channel of their own, joinSync)
    const pc = ["tally_book_changes", "tally_alerts"].map(t => ({event: "*", schema: "public", table: t, filter: "firm_id=eq." + f}));
    this.send(this.copyTopic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, postgres_changes: pc, private: false}, access_token: this.token});
  },
  // next-db-load-2 (staging, 23-Nov-2026: tally_sync_cursor written 4,091 times in under 4 hours, each change sent to
  // every open page, nearly all passed over): the gap, the month locks and the tie-outs (joinSync, to CopyLive) and the
  // recorder's lines (joinRecorder) come live only while a screen showing them is drawn: Sync activity (Rec.actOf), the
  // tie-out (Rec.tieOf). Each drawing says so (want); a channel not wanted for a minute is left (unwant, at the
  // heartbeat). Elsewhere what they show is read on its own timer, as when Realtime is not there
  wantAt: {}, gone: new Set(),
  wanted(k){ return (this.wantAt[k] || 0) > Date.now() - 60000; },
  want(k){
    this.wantAt[k] = Date.now();
    if (this.st !== "live") return;
    if (k === "rec") this.joinRecorder(); else if (k === "sync") this.joinSync();
  },
  unwant(){
    if (this.recorderTopic && !this.wanted("rec")){
      this.leave(this.recorderTopic); this.recorderTopic = ""; this.recorderLive = false;
      // (review of 370f28773) Sync activity's lines no longer come live: let go, never shown frozen (the bell's held lines,
      // "received, not yet entered", the Tally page's entries received today); read again when it is drawn again
      if (typeof Rec === "object" && Rec.act){ Rec.act.rows = null; Rec.act.at = 0; }
    }
    if (this.syncTopic && !this.wanted("sync")){ this.leave(this.syncTopic); this.syncTopic = ""; this.syncLive = false; }
  },
  // a channel left: what still comes on it (its reply, its close) is passed over, never taken for the page's own
  leave(topic){ this.gone.add(topic); this.send(topic, "phx_leave", {}); },
  joinSync(){
    if (typeof TCloud !== "object" || !TCloud.on() || this.syncTopic || !this.ws || !this.wanted("sync")) return;
    const f = Cloud.st.firm; this.syncTopic = "realtime:fincom-sync-" + f; this.syncRef = String(this.ref + 1); this.gone.delete(this.syncTopic);
    const pc = ["tally_sync_cursor", "tally_month_locks", "tally_tieouts"].map(t => ({event: "*", schema: "public", table: t, filter: "firm_id=eq." + f}));
    this.send(this.syncTopic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, postgres_changes: pc, private: false}, access_token: this.token});
  },
  // review of 02-Oct-2026 (item 7): a Tally computer's heartbeat with a new last read, a read going on, or Tally's state
  // changed, passed on at once by tally-ingest on the firm's broadcast channel (no table, no SQL): the Post page's
  // "read 17:43" / "Reading now…" changes without waiting for FinCom to look again
  joinTally(){
    if (typeof TCloud !== "object" || !TCloud.on() || this.tallyTopic) return;
    const f = Cloud.st.firm; this.tallyTopic = "realtime:fincom-tally-" + f;
    this.send(this.tallyTopic, "phx_join", {config: {broadcast: {self: false, ack: false}, presence: {key: ""}, private: false}, access_token: this.token});
  },
  bookChanged(r){
    // the Tally computer sent the ledgers again: the client's one ledger list is read again (Ledgers)
    try { if (typeof Ledgers === "object") Ledgers.bookRow(r); } catch (e){}
    if (!r || !r.client_id || !r.days_at || this.daysAt[r.book_id] === r.days_at) return;
    const first = !(r.book_id in this.daysAt); this.daysAt[r.book_id] = r.days_at;
    if (first && !S.books) return;
    const cid = r.client_id;
    if (!(S.books && S.books.cid === cid && !S.books.loading && S.coId === cid)) return;
    clearTimeout(this.bookT);
    this.bookT = setTimeout(() => { try { if (TCloud.st[cid]) TCloud.st[cid].at = 0; const f = LK.fr(); f.cat = 0; LK.cloudFresh(true, true); } catch (e){} }, 1500);   // the day's last pieces settle first
  },
  got(m){
    if (m.topic && this.gone.has(m.topic)) return;
    // the console's signal (src/js/99): something about the firm changed; read it again
    if (this.sigTopic && m.topic === this.sigTopic){ if (m.event === "postgres_changes") this.signal(); return; }
    if (this.tallyTopic && m.topic === this.tallyTopic){
      if (m.event === "broadcast" && m.payload && m.payload.event === "beat" && typeof TLight === "object") TLight.beatIn(m.payload.payload);
      return;
    }
    if (this.syncTopic && m.topic === this.syncTopic){
      if (m.event === "phx_reply" && m.ref === this.syncRef) this.syncLive = !!(m.payload && m.payload.status === "ok");
      else if (m.event === "system" && m.payload && m.payload.status === "error") this.syncLive = false;
      else if (m.event === "postgres_changes"){ const d = m.payload && m.payload.data; if (d && typeof CopyLive === "object") CopyLive.in(d.table, d.record); }
      return;
    }
    if (this.copyTopic && m.topic === this.copyTopic){
      if (m.event === "phx_reply" && m.ref === this.copyRef) this.copyLive = !!(m.payload && m.payload.status === "ok");
      else if (m.event === "system" && m.payload && m.payload.status === "error") this.copyLive = false;
      else if (m.event === "postgres_changes"){ const d = m.payload && m.payload.data; if (d && typeof CopyLive === "object") CopyLive.in(d.table, d.record); }
      return;
    }
    if (this.recorderTopic && m.topic === this.recorderTopic){
      if (m.event === "phx_reply" && m.ref === this.recorderRef) this.recorderLive = !!(m.payload && m.payload.status === "ok");
      else if (m.event === "system" && m.payload && m.payload.status === "error") this.recorderLive = false;
      else if (m.event === "postgres_changes"){ const d = m.payload && m.payload.data; if (d && d.record && typeof Rec === "object") Rec.lineIn(d.record); }
      return;
    }
    if (this.postsTopic && m.topic === this.postsTopic){
      if (m.event === "phx_reply" && m.ref === this.postsRef) this.postsLive = !!(m.payload && m.payload.status === "ok");
      else if (m.event === "system" && m.payload && m.payload.status === "error") this.postsLive = false;
      else if (m.event === "postgres_changes" && typeof CloudJobs === "object") CloudJobs.changed(m.payload && m.payload.data);
      return;
    }
    if (this.booksTopic && m.topic === this.booksTopic){
      if (m.event === "phx_reply" && m.ref === this.booksRef) this.booksLive = !!(m.payload && m.payload.status === "ok");
      else if (m.event === "postgres_changes"){ const d = m.payload && m.payload.data; if (d && d.record) this.bookChanged(d.record); }
      return;
    }
    if (this.jobsTopic && m.topic === this.jobsTopic){
      if (m.event === "phx_reply" && m.ref === this.jobsRef) this.jobsLive = !!(m.payload && m.payload.status === "ok");
      else if (m.event === "postgres_changes"){ const d = m.payload && m.payload.data; if (d && d.record) TCloud.jobRow(d.record); }
      return;
    }
    if (m.event === "phx_reply" && m.ref === this.joinRef){
      if (m.payload && m.payload.status === "ok"){ this.st = "live"; this.err = ""; this.wait = 1000; this.catchUp(); this.joinJobs(); this.joinBooks(); this.joinPosts(); this.joinTally(); if (this.wanted("rec")) this.joinRecorder(); if (this.wanted("sync")) this.joinSync(); this.joinCopy(); if (this.joinSignals) this.joinSignals(); }
      else { this.st = "error"; this.err = JSON.stringify((m.payload || {}).response || {}).slice(0, 200); }
      this.top(); return;
    }
    if (m.event === "system" && m.payload && m.payload.status === "error" && (!m.topic || m.topic === this.topic)){ this.st = "error"; this.err = String(m.payload.message || "").slice(0, 200); this.top(); return; }
    if (m.event === "postgres_changes"){ const d = m.payload && m.payload.data; if (d) this.change(d); return; }
    if (m.event === "phx_error" || m.event === "phx_close"){ try { this.ws.close(); } catch (e){} }
  },
  // (re)connected: what changed while the connection was down
  catchUp(){
    try { if (typeof cloudSync === "function" && !cloudBusy) cloudSync(false); } catch (e){}
    const cid = S.books && S.books.cid && !S.books.loading ? S.books.cid : null;
    if (cid && BookItems.on()) BookItems.pull(cid).catch(() => {});
    if (cid && typeof TCloud === "object" && TCloud.on()) TCloud.jobsLoad(cid);
  },
  change(d){
    const r = d.record;
    if (!r || (d.errors && d.errors.length)){ this.catchUp(); return; }      // too big to come live: fetched instead
    if (d.table === "client_book_items") BookItems.remote(r);
    else if (d.table === "records" || d.table === "clients") this.rec(d.table, r).catch(() => {});
    if (d.table === "clients" && typeof FirmGate === "object") FirmGate.row(r);   // a company switched off or on by FinCom
  },
  async rec(table, r){
    const row = table === "clients" ? {kind: "client", id: r.id, client_id: r.id, data: r.data, deleted: r.deleted, updated_at: r.updated_at}
      : {kind: r.kind, id: r.id, client_id: r.client_id || "", data: r.data, deleted: r.deleted, updated_at: r.updated_at};
    if (!row.deleted && (row.data === undefined || row.data === null)){ this.catchUp(); return; }
    const before = row.kind === "entry" && S.data[row.client_id] && S.data[row.client_id].entries[row.id] ? stableStr(S.data[row.client_id].entries[row.id]) : null;
    this.applying = true;
    let took = 1;
    try { took = await cloudApply([row]); } finally { this.applying = false; }
    const changed = row.kind !== "entry" || before !== stableStr(row.data);
    if (changed && took && r.updated_by && r.updated_by !== this.me()) this.noteRec(row, r.updated_by, r.updated_at);
    // quiet refresh (14-Oct-2026): this computer's own save coming back (Realtime sends each row to every computer, the
    // saver's too) changes nothing here and draws nothing; a colleague's change is drawn quietly
    // books-speed (24-Oct-2026: one client's setup saved 3,774 times in a day by two computers, each change coming in
    // live on the other): another client's setup changes only the client list, so the open client's page is drawn with
    // its figures as they are (renderTop: memoKeep), not worked out again from its books
    if (took && table === "clients" && S.view === "company" && row.id !== S.coId && typeof renderTop === "function") renderTop();
    else if (took) quietRender();
  },
  // ---------- notes: who changed what
  who(uid){ const m = ((Cloud.st && Cloud.st.members) || []).find(x => x.user_id === uid); return m ? (m.name || m.email) : "a colleague"; },
  when(at){ try { return fmtTime(at ? Date.parse(at) : Date.now()); } catch (e){ return ""; } },
  // a colleague's change, synced in by itself: the quiet line at the foot of the sidebar, not a toast (stability batch 3)
  say(text){ this.notes = [{text, at: Date.now()}].concat(this.notes).slice(0, 8); toast(text, {background: true}); },
  noteItems(cid, rows){
    const by = {};
    rows.forEach(r => { (by[r.updated_by] = by[r.updated_by] || []).push(r); });
    Object.entries(by).forEach(([uid, rs]) => {
      const leds = rs.filter(r => r.key === "map" && r.item[0] === ".").map(r => r.item.slice(1));
      const what = leds.length ? (leds.length === 1 ? "ledger “" + leds[0] + "”" : leds.length + " ledgers") : "the TDS and GST work";
      this.say("Updated by " + this.who(uid) + " at " + this.when(rs[rs.length - 1].updated_at) + ": " + what + ".");
    });
  },
  noteRec(row, uid, at){
    const who = this.who(uid), t = this.when(at);
    if (row.kind === "entry"){ const e = row.data || {}; this.say("Updated by " + who + " at " + t + ": bill " + (e.billNo || e.invNo || e.party || e.vendor || "") + (e.status ? " (" + e.status + ")" : "") + "."); }
    else if (row.kind === "client"){ const c = row.data || {}; this.say("Updated by " + who + " at " + t + ": client setup of " + (c.name || "a client") + "."); }
    else if (row.kind === "firm") this.say("Updated by " + who + " at " + t + ": the firm’s settings.");
  },
  // ---------- Saving..., Saved, offline (the top bar and the books)
  // (next-fix-bank-hang3, FINCOM-APP-STAGING-M: Saving… and Saved are the top bar's chip alone, drawn by itself, never the
  // whole page with it: a large Bank page took 4.7 s for the two after a cloud answer. Leaving offline or an error, the
  // whole page as before: those warnings are by the work and in the sidebar too)
  saving(){ if (this.sv.state !== "saving"){ const was = this.sv.state; this.sv.state = "saving"; this.chip(was); } },
  // next-fast-open: already saved, nothing new to say (the chip shows the minute): the page is not drawn again (each pull
  // with nothing to send drew the whole page, the TDS rows worked out again, while a client opened)
  saved(){ const was = this.sv || {}, at = Date.now(); this.sv = {state: "saved", at}; if (was.state !== "saved" || Math.floor((was.at || 0) / 60000) !== Math.floor(at / 60000)) this.chip(was.state); },
  // a look-only member's change refused (BookItems): the whole page, its "Look-only access" note by the work with it
  readonly(){ if (this.sv.state !== "readonly"){ this.sv = {state: "readonly", at: this.sv.at}; this.top(); } },
  ok(){ if (this.sv.state === "offline"){ this.sv.state = "saved"; this.top(); } },
  fail(e){
    const off = (typeof navigator === "object" && navigator.onLine === false) || /Failed to fetch|NetworkError|network|Load failed/i.test(String(e && e.message || e));
    this.sv = {state: off ? "offline" : "error", at: this.sv.at, err: String(e && e.message || e).slice(0, 160)}; this.top();
  },
  top(){ try { if (typeof renderTop === "function") renderTop(); else render(); } catch (e){} },
  chip(was){ try { if ((!was || was === "saving" || was === "saved") && window.FinComReact && FinComReact.chip && FinComReact.chip()) return; } catch (e){} this.top(); }
};

/* ---------- next-realtime: the pages that read FinCom's copy and Sync activity, refreshed by themselves ---------- */
// A change (Live.joinCopy) is noted, and after a quiet WAIT (1.5 s) - at most MAX (6 s) after the first of a burst - the
// pages on screen read again what they show, one refresh at a time (a change during one: one more after it). Never a page
// reload, never a read for a page not on screen (its data is only marked old, read when it is opened):
//   - Look up on that client: the answer from FinCom's copy asked again (and the copy's time);
//   - the ledgers on that client: the list read again from the copy when the ledgers or groups changed;
//   - Sync activity and the tie-out: the gap, the month locks and tie-outs, the alerts (the lines come in live already).
const CopyLive = {
  WAIT: 1500, MAX: 6000,
  books: new Map(),        // client id -> the copy's tables changed
  sync: new Set(),         // Sync activity's tables changed
  t: null, first: 0, busy: false, again: false, runs: 0, events: 0,
  in(table, r){
    if (!r || typeof r !== "object") return;
    this.events++;
    if (table === "tally_book_changes"){
      if (!r.client_id) return;
      const k = String(r.client_id), had = this.books.get(k) || new Set();
      [].concat(r.tables || []).forEach(t => had.add(String(t)));
      this.books.set(k, had);
    } else if (table === "tally_sync_cursor" && typeof Rec === "object" && Rec.gapSame(r)) return;   // speed round: the gap as it was
    else this.sync.add(String(table));
    this.soon();
  },
  soon(){
    const now = Date.now();
    if (!this.first) this.first = now;
    clearTimeout(this.t);
    this.t = setTimeout(() => this.flush(), Math.max(0, Math.min(this.WAIT, this.first + this.MAX - now)));
  },
  async flush(){
    this.t = null; this.first = 0;
    if (this.busy){ this.again = true; return; }
    const books = new Map(this.books), sync = new Set(this.sync);
    this.books.clear(); this.sync.clear();
    if (!books.size && !sync.size) return;
    this.busy = true; this.runs++;
    try { await this.apply(books, sync); } catch (e){}
    this.busy = false;
    if (this.again){ this.again = false; if (this.books.size || this.sync.size) this.soon(); }
  },
  onClient(cid){ return S.view === "company" && S.coId === cid; },
  async apply(books, sync){
    let draw = false;
    for (const [cid, tables] of books){
      try { if (typeof TCloud === "object" && TCloud.st[cid]) TCloud.st[cid].at = 0; } catch (e){}
      if (!this.onClient(cid) || S.tab !== "books") continue;
      const leds = !tables.size || tables.has("tally_ledgers") || tables.has("tally_groups");
      if (S.booksTab === "lookup" && typeof LK === "object"){
        const x = LK.st();
        try { await TCloud.status(cid, true); } catch (e){}
        if (x.res && x.res.src === "cloud" && !x.busy) await LK.run("tally");     // it draws the page itself
        else draw = true;
      // the ledgers page: the TDS or GST page's Ledgers since ledger-confirm (14-Oct-2026), the old Tally ledgers tab before
      } else if ((S.booksTab === "ledgers" || (S.booksTab === "tds" && S.tdsView === "ledgers") || (S.booksTab === "gst" && S.gstView === "ledgers")) && typeof Ledgers === "object"){
        if (typeof TaxLed === "object" && leds) delete TaxLed.ext[cid];
        if (leds) await Ledgers.load(cid, {fresh: true});
        try { delete Ledgers.hist[cid]; } catch (e){}
        draw = true;
      }
    }
    if (typeof Rec === "object"){
      if (sync.has("tally_sync_cursor") && Rec.gaps && Rec.gaps.at){ await Rec.gapsLoad(); }
      if ((sync.has("tally_month_locks") || sync.has("tally_tieouts")) && Rec.tie){ for (const cid of Object.keys(Rec.tie)) await Rec.tieLoad(cid); }
      if (sync.has("tally_alerts") && Rec.alerts && Rec.alerts.at && !Rec.alerts.none){ await Rec.alertsLoad(); }
    }
    if (draw) render();
  }
};

/* ---------- every change on this computer goes to the server at once ---------- */
let cloudSoonT = null;
function cloudSoon(){
  if (Live.applying || typeof Cloud !== "object" || !Cloud.on() || !Cloud.st.firm || Cloud.st.mfa || Cloud.cfg().auto === false) return;
  Live.saving();
  clearTimeout(cloudSoonT);
  cloudSoonT = setTimeout(cloudPushNow, 400);
}
async function cloudPushNow(){
  if (cloudBusy){ clearTimeout(cloudSoonT); cloudSoonT = setTimeout(cloudPushNow, 300); return; }
  cloudBusy = true;
  try { await cloudPush(); Cloud.st.pending = 0; Cloud.st.error = ""; Live.saved(); if (unsentList().length) unsentSettle(cloudChanges().changes); }
  catch (e){ Live.fail(e); Cloud.st.pending = (cloudChanges().changes || []).length; }
  cloudBusy = false;
}
if (typeof window === "object"){
  window.addEventListener("online", () => { try { Live.ok(); cloudSoon(); BookItems.flush(); if (!Live.ws) Live.start(); } catch (e){} });
  window.addEventListener("offline", () => { try { Live.fail(new Error("offline")); } catch (e){} });
  // a safety net: anything not sent (offline, an error) is tried again every 20 seconds
  setInterval(() => { try { if (Live.sv.state === "offline" || Live.sv.state === "error"){ cloudSoon(); BookItems.flush(); } } catch (e){} }, 20000);
}
