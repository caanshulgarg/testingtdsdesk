/* ================================================================== */
/* One challan register per client TAN (tds-layout, 14-Oct-2026)       */
/* ================================================================== */
// The owner's rules (Anshul, approved 13/14-Oct-2026), every return drawing on one register of the client's challans:
//  1. one register: each challan with its tax, interest and fee paid, what each return and quarter uses of it, and what is
//     left (balance(): the one balance, by head; "Balance left" is tax + interest + fee everywhere). Challans come from
//     Tally (bridge 2.4.3), uploads, a Tally payment made a challan, or typed in by hand (addHand);
//  2. never overbooked: what all returns use of a challan never passes its amount; tax, interest and fee each kept apart,
//     each with its own limit. Anything over is refused with "₹X left on this challan" (TDSCH.tag, useBalance, setPortion);
//  3. cross-form use allowed (the owner's decision): a salary (92B) challan may pay 26Q deductions and the other way
//     round; a small neutral note says so ("challan nature 92B used in 26Q"), nothing is refused;
//  4. earlier periods' unused balances allowed (the owner's decision): a challan of an earlier quarter or year may pay a
//     later return's deductions; a note says so ("challan of FY 2025-26 used in FY 2026-27") and the audit trail keeps it;
//  5. a return marked filed (TDSFiled, src/js/66) has its allocations locked: they change only once a correction is
//     opened for that return (openCorrection), which the audit trail records;
//  6. auto-allocation (autoAllocate, the app's one allocator): Tally's own tags (2.4.3, allocFrom "tally") first and never
//     moved; then the return's open deductions to challans of the same form (by the challan's nature) and year, oldest
//     challan first; unused balances of other forms and earlier periods only suggested, one click each (useBalance);
//  7. a new challan goes in by itself (the owner, 14-Oct-2026): to the draft return of its own type and quarter, capped by
//     its balance; a filed return is never changed; one whose type cannot be told is asked in To fix (autoPlace);
//  8. TRACES: a consolidated file or a challan status file brought in (TRF, src/js/70) is compared, challan by challan,
//     with what FinCom uses of it; a difference, or a hand challan TRACES does not know, is flagged (traces).
// Where it is kept: which deduction a challan pays stays S.books.alloc (row id -> challan id), as before: the FVU file
// (src/js/16) and every figure read it, so nothing already worked out moves. New, with the books: chPortions (a
// challan's interest and fee given to returns by a person), tdsCorr (corrections opened), allocLog (the audit trail),
// tracesChStatus (TRACES' challan status file). The audit trail also goes, signed in, to the firm's cloud as rows of
// tds_challan_allocations (migration 80: add-only, rows never changed or removed, row security per firm).
// Two browsers: each use is checked against the books as just re-read from the firm's copy (fresh, before a person's use);
// two people using one challan in the same second can still pass it, which the FVU file then refuses (src/js/16) and To fix
// shows ("used beyond its amount"). A guarantee would need the check in the database; it is not made here.
const TDSReg = {
  FORMS: ["26Q", "27Q", "27EQ", "24Q"],
  books(){ return S.books || {}; },
  memo(k, f){ return typeof perRender === "function" ? perRender(this, k, f) : f(); },
  key(form, fy, q){ return form + "|" + fy + "|" + q; },
  // ---------------- one context per action: every deduction with its form, what each return uses of each challan ----------------
  // {byRow: {id: {r, form}}, uses: {chId: {"form|fy|q": {form, fy, q, tax, n, ids}}}, use: {chId: tax used}}; kept up to
  // date by tag/untag within the action (track), so a loop of tags reads it, never works it out again
  ctx(){
    // within a drawing, once per drawing (perRender); in an action, once per action: kept for the rest of this task (an
    // action runs at once; one that waits starts again with its books as they are then)
    if (typeof IN_RENDER === "undefined" || !IN_RENDER){
      // kept while the same books, entries, salary and payroll, and the same allocations (the object and how many: tag and
      // untag keep the context up to date themselves; a write to b.alloc made elsewhere adds or takes out a key, or calls forget)
      const b = S.books || {}, a = b.alloc, an = a ? Object.keys(a).length : 0;
      if (this._cx && this._cx.books === S.books && this._cx.v === b.vouchers && this._cx.s === b.salary && this._cx.p === b.payroll && this._cx.a === a && this._cx.an === an) return this._cx.cx;
      const cx = this.build();
      this._cx = {books: S.books, v: b.vouchers, s: b.salary, p: b.payroll, a, an, cx};
      Promise.resolve().then(() => { this._cx = null; });
      return cx;
    }
    return this.memo("ctx", () => this.build());
  },
  // the context worked out again at the next ctx() (after a write to b.alloc that is not a tag or an untag)
  forget(){ this._cx = null; },
  // tag and untag kept the context up to date (track): it stays the action's context with the allocations as they are now
  kept(cx){ const b = S.books || {}; if (this._cx && this._cx.cx === cx){ this._cx.a = b.alloc; this._cx.an = b.alloc ? Object.keys(b.alloc).length : 0; } },
  build(){
    {
      const byRow = {}, uses = {}, use = {};
      this.FORMS.forEach(form => TDS.formRows(form).forEach(r => { if (!byRow[r.id]) byRow[r.id] = {r, form}; }));
      Object.values(byRow).forEach(({r, form}) => { if (r.challan) this.track({uses, use}, r, form, r.challan, 1); });
      return {byRow, uses, use};
    }
  },
  track(x, r, form, chId, sign){
    const k = this.key(form, r.fy, r.q), m = x.uses[chId] = x.uses[chId] || {};
    const u = m[k] = m[k] || {form, fy: r.fy, q: r.q, tax: 0, n: 0, ids: []};
    u.tax = r2(u.tax + sign * r.tds); u.n += sign; x.use[chId] = r2((x.use[chId] || 0) + sign * r.tds);
    if (sign > 0) u.ids.push(r.id); else u.ids = u.ids.filter(id => id !== r.id);
    if (u.n <= 0) delete m[k];
  },
  byRow(cx){ return (cx || this.ctx()).byRow; },
  uses(cx){ return (cx || this.ctx()).uses; },
  formOfRow(id, cx){ const x = this.byRow(cx)[id]; return x ? x.form : ""; },
  // ---------------- the challan's nature: its own form ----------------
  // the form a challan is for by its nature of payment (its section); "" when it does not say, and for minor head 400
  homeForm(c){
    if (String((c && c.minorHead) || "200") === "400") return "";
    const s = TDSCH.secNorm(c && c.section);
    if (!s) return "";
    if (s === "192") return "24Q";
    if (/^206C/.test(s)) return "27EQ";
    if (TDS.NR.test(TDS.sec(s))) return "27Q";
    return "26Q";
  },
  // the nature as the challan writes it: 92B for salary (a code typed by hand kept: 92A government, 92B others), 94C, 6CE
  natureCode(c){ if (c && c.natureCode) return c.natureCode; const s = TDSCH.secNorm(c && c.section); return !s ? "" : s === "192" ? "92B" : s.replace(/^1(9\d)/, "$1").replace(/^206C/, "6C"); },
  feeOf(c){ return r2(num(c.fee) + num(c.others)); },
  // ---------------- the balance: the one ----------------
  // a challan's interest and fee by return: what a person allocated (chPortions), and nothing else. next-challan-match (the
  // owner, 17-Oct-2026; FVU 1.2's "interest allocated" / "others allocated"): interest and fee are ALLOCATED to a return
  // explicitly, the Challans tab offering the amount (TDSMatch.defaultPortion); none allocated, the return's file carries
  // 0.00. (Before, none set gave the whole to the challan's home return by itself.) next-tds-interest2 (the owner, 20-Oct-2026):
  // the 234E fee and the others each allocated apart ({interest, fee, others}); one kept before as fee alone is the fee and
  // others together, the fee first (pp). fee: the two together, as the files and lists before read it; fee234, others: each
  portions(c){ return ((this.books().chPortions || {})[c && c.id]) || null; },
  explicit(c){ return !!this.portions(c); },
  pp(c, x){ const t = num(x.fee), f = "others" in x ? t : Math.min(t, num(c.fee)), o = "others" in x ? num(x.others) : r2(t - f); return {interest: num(x.interest), fee: r2(f + o), fee234: f, others: o}; },
  portionsUsed(c, cx){ const v = Object.values(this.portions(c, cx) || {}).map(x => this.pp(c, x)), s = (f) => r2(v.reduce((a, x) => a + x[f], 0)); return {interest: s("interest"), fee: s("fee"), fee234: s("fee234"), others: s("others")}; },
  // what is left of a challan, by head: {tax, interest, fee, total}. Tax: less what its deductions use and what was moved
  // to interest or fee (next-tds-interest, the owner, 20-Oct-2026: interest or fee allocated past the challan's own, from
  // its free tax, one way only); interest and fee: less what was given to returns
  balance(c, cx){
    const pu = this.portionsUsed(c, cx), M = (v) => Math.max(0, v), oi = r2(pu.interest - num(c.interest)), of = r2(pu.fee234 - num(c.fee)), oo = r2(pu.others - num(c.others));
    const interest = M(-oi), fee234 = M(-of), others = M(-oo), fee = r2(fee234 + others), tax = r2(num(c.tax) - this.usedTax(c, cx) - M(oi) - M(of) - M(oo));
    return {tax, interest, fee, fee234, others, total: r2(tax + interest + fee)};
  },
  usedTax(c, cx){ return r2((cx || this.ctx()).use[c.id] || 0); },
  // the interest and fee a return's file carries for a challan: its portion (portions: a person's, else all to the home return)
  portionFor(c, form, fy, q, cx){
    // the TDS check of 22-Oct-2026, M6: a challan nobody has allocated yet gives the return using it its interest due (and,
    // its only return, its fee) by default (TDSMatch.defaultPortion, the TDS screens' file), not 0 in the file
    if (!this.explicit(c) && typeof TDSMatch === "object") return Object.assign(this.pp(c, TDSMatch.defaultPortion(c, form, fy, q, 1)), {set: false});
    return this.portionSet(c, form, fy, q, cx);
  },
  portionSet(c, form, fy, q, cx){ return Object.assign(this.pp(c, (this.portions(c, cx) || {})[this.key(form, fy, q)] || {}), {set: this.explicit(c)}); },
  // setPortion, useBalance, undoUse, removeUse, undoRemove: in src/js/86 (the TDS screens' own file; legacy.js's size)
  // ---------------- notes: other form, earlier period (allowed, said) ----------------
  notes(c, form, fy, q){
    const out = [], nf = this.homeForm(c), cfy = TDS.fyOf(c.date), cq = TDS.qOf(c.date);
    if (nf && nf !== form) out.push("challan nature " + this.natureCode(c) + " used in " + form);
    if (cfy < fy) out.push("challan of FY " + cfy + " used in FY " + fy);
    else if (cfy === fy && cq < q) out.push("challan of " + cq + " " + cfy + " used in " + q);
    return out;
  },
  // ---------------- filed returns: locked ----------------
  corrKey(fy, q, form){ return fy + "|" + q + "|" + (form || "26Q"); },
  corrOpen(fy, q, form){ return !!((this.books().tdsCorr || {})[this.corrKey(fy, q, form)]); },
  filed(fy, q, form){ try { return TDSFiled.get(fy, q, form || "26Q"); } catch (e){ return null; } },
  locked(fy, q, form){ return !!this.filed(fy, q, form) && !this.corrOpen(fy, q, form); },
  lockWords(fy, q, form){ return (form || "26Q") + " " + q + " " + fy + " is marked filed: its challan allocations are locked. Open a correction for it to change them."; },
  rowLocked(id, cx){ const x = this.byRow(cx)[id]; return !!x && this.locked(x.r.fy, x.r.q, x.form); },
  // the first locked deduction among these, in words; "" when none is locked
  lockedOf(ids, cx){
    const by = this.byRow(cx);
    for (const id of ids || []){ const x = by[id]; if (x && this.locked(x.r.fy, x.r.q, x.form)) return this.lockWords(x.r.fy, x.r.q, x.form); }
    return "";
  },
  // ---------------- the audit trail ----------------
  who(){ try { return (Cloud.st && Cloud.st.email) || ((Cloud.sess && Cloud.sess()) || {}).email || ""; } catch (e){ return ""; } },
  // one line: {act: tag | untag | auto | tally | suggestion | balance | portion | lock | correction | challan-add |
  // challan-edit | challan-link | challan-delete, ch, form, fy, q, row, tax, interest, fee, locked, note}; pushed now,
  // the list trimmed and sent once the action is done (done())
  log(e){
    const b = S.books; if (!b) return null;
    const c = e.ch || null;
    const x = {id: uid("al"), at: new Date().toISOString(), by: this.who(), act: e.act, ch: c ? c.id : "", chKey: TDSCH.chKey(c), form: e.form || "", fy: e.fy || "", q: e.q || "",
      row: e.row || "", tax: r2(num(e.tax)), interest: r2(num(e.interest)), fee: r2(num(e.fee)), locked: !!e.locked, note: String(e.note || "").slice(0, 500)};
    (b.allocLog = b.allocLog || []).push(x);
    return x;
  },
  done(){ const b = S.books; if (b && b.allocLog && b.allocLog.length > 5000) b.allocLog = b.allocLog.slice(-5000); this.flushSoon(); },
  logTag(rows, c, via, cx, why){
    rows.forEach(r => { const form = this.formOfRow(r.id, cx) || "26Q"; this.log({act: via || "tag", ch: c, form, fy: r.fy, q: r.q, row: r.id, tax: r.tds, note: [why || ""].concat(this.notes(c, form, r.fy, r.q)).filter(Boolean).join("; ")}); });
  },
  logUntag(list, cx){
    list.forEach(({r, ch}) => { const form = this.formOfRow(r.id, cx) || "26Q"; this.log({act: "untag", ch, form, fy: r.fy, q: r.q, row: r.id, tax: r.tds}); });
  },
  // the cloud's copy (migration 80): the lines after this browser's sent-up-to marker (kept in this browser only, so marking
  // them sent changes nothing in the books and starts no sync), in calls of 500; a line sent twice is kept once (client_ref)
  cloud: {none: false, busy: false},
  cloudOn(){ try { return typeof Cloud === "object" && Cloud.on() && !!(Cloud.st && Cloud.st.firm); } catch (e){ return false; } },
  sentKey(cid){ return "fincom:alloclog-sent:" + cid; },
  flushSoon(){ if (!this.cloudOn() || this.cloud.none) return; clearTimeout(this.ft); this.ft = setTimeout(() => this.flush(), 1500); },
  async flush(){
    const b = S.books;
    if (!b || !b.cid || !this.cloudOn() || this.cloud.none || this.cloud.busy) return 0;
    const log = b.allocLog || [], mark = lsGet(this.sentKey(b.cid)) || "", at = mark ? log.findIndex(x => x.id === mark) : -1;
    const todo = log.slice(at + 1).slice(0, 500);
    if (!todo.length) return 0;
    this.cloud.busy = true;
    let tan = ""; try { tan = String((CO() || {}).tan || ""); } catch (e){}
    try {
      await Cloud.api("tds_challan_allocations?on_conflict=firm_id,client_ref", {method: "POST", headers: {Prefer: "resolution=ignore-duplicates,return=minimal"},
        body: todo.map(x => ({client_id: b.cid, tan, challan_id: x.ch || "", challan_key: x.chKey || "", form: x.form || "", fy: x.fy || "", quarter: x.q || "", deduction_id: x.row || "",
          action: x.act, tax: x.tax, interest: x.interest, fee: x.fee, locked: !!x.locked, note: x.note || "", client_ref: x.id}))});
      lsSet(this.sentKey(b.cid), todo[todo.length - 1].id);
    } catch (e){
      if (/tds_challan_allocations/.test(String(e && e.message)) && /PGRST20|does not exist|schema cache|Could not find/i.test(String(e && e.message))) this.cloud.none = true;
    }
    this.cloud.busy = false;
    if (todo.length === 500) this.flushSoon();
    return todo.length;
  },
  // ---------------- two browsers: the books re-read from the firm's copy before a person's use ----------------
  async fresh(){
    const b = S.books;
    if (!b || !b.cid || typeof BookItems !== "object" || !BookItems.on()) return false;
    // (next-fix-asst-hang, review: through the client's queue, BookItems.pull: never in the middle of a pass sending items)
    try { await Promise.race([BookItems.pull(b.cid), new Promise(res => setTimeout(res, 4000))]); return true; } catch (e){ return false; }
  },
  // what Tally links (its bill references): the deductions, Tally's to tag (TDSTally.sync) or the person's where Tally's link
  // is unclear ("tag it by hand"), never placed by autoPlace; and the payments, whose challan waits for the sync's tags
  // before it is placed (the owner's order: Tally's tags first). {rows: Set, vids: Set}
  tallyLinked(){
    try { const l = typeof TDSTally === "object" && S.books ? TDSTally.links(S.books) : []; return {rows: new Set(l.map(x => x.row)), vids: new Set(l.map(x => x.vid))}; }
    catch (e){ return {rows: new Set(), vids: new Set()}; }
  },
  // tl: tallyLinked(), once for several; synced: called by the sync, after Tally's tags. next-challan-match (the owner,
  // 17-Oct-2026: shown first, confirmed with one click, never applied by itself): a new challan is no longer allocated here;
  // its draft return (its own type and quarter, else the quarter before) is named, where the one matcher (TDSMatch) shows
  // what it can pay as suggestions. A challan whose type cannot be told is still asked in To fix ("unknown").
  autoPlace(c, tl, synced){
    if (!c || c.autoPlace !== "pending") return {placed: false};
    tl = tl || this.tallyLinked();
    if (c.fromVoucher && tl.vids.has(c.fromVoucher) && !synced) return {placed: false, waiting: true};   // still "pending": the sync looks at it
    const cx = this.ctx();
    if (this.usedTax(c, cx) > 0.005){ c.autoPlace = "used"; return {placed: false}; }
    const form = this.homeForm(c);
    if (!form){ c.autoPlace = "unknown"; return {placed: false, unknown: true}; }
    const d = TDS.ymd(c.date), fy0 = TDS.fyOf(d), q0 = TDS.qOf(d);
    const prev = q0 === "Q1" ? {fy: (num(fy0.slice(0, 4)) - 1) + "-" + fy0.slice(2, 4), q: "Q4"} : {fy: fy0, q: "Q" + (num(q0.slice(1)) - 1)};
    c.autoPlace = "suggested";
    for (const t of [{fy: fy0, q: q0}, prev]){
      if (this.locked(t.fy, t.q, form)) continue;
      const n = typeof TDSMatch === "object" ? TDSMatch.suggestNow(form, t.fy, t.q).filter(s => s.chId === c.id || (s.parts || []).some(p => p.chId === c.id)).length : 0;
      if (n) return {placed: false, suggested: true, form, fy: t.fy, q: t.q, n, chId: c.id};
    }
    return {placed: false};
  },
  // every pending challan, once the challans are made (addHand, TDSCH.add, TDSTally.sync, challanFromBooks)
  placeNew(synced){ const p = TDS.challans().filter(c => c.autoPlace === "pending"), tl = p.length ? this.tallyLinked() : null; return p.map(c => Object.assign({c}, this.autoPlace(c, tl, synced))); },
  srcOf(c){
    if (!c) return "";
    if (typeof TDSTally === "object" && TDSTally.made(c)) return "tally";
    return c.from === "upload" ? "upload" : c.from === "books" || c.fromVoucher ? "books" : "hand";
  },
  // anything filed (and not under correction) that uses the challan; its allocations, if any
  filedUsing(c){ return Object.values(this.uses()[c.id] || {}).filter(u => this.locked(u.fy, u.q, u.form)); },
  // ---------------- TRACES ----------------
  // TRACES' consumed amount per challan against FinCom's use: from a consolidated file (the statement's challans) and a
  // challan status file (each challan's consumed amount across statements); a challan entered by hand that TRACES does not
  // know. Each: {src: conso | status | unknown, form, fy, q, key, label, challan, fincom, traces, diff, unknown, hint}
  traces(filter){
    // TRF (src/js/70) comes with the TDS screens (@react-lazy): none read yet, no consolidated file to compare
    const byKey = {}, out = [], cx = this.ctx(), uses = cx.uses;
    TDS.challans().forEach(c => { byKey[TDSCH.chKey(c)] = c; });
    const k = (bsr, date, serial) => TDSCH.chKey({bsr, date, serial});
    (typeof TRF === "object" ? TRF.consos() : []).forEach(cs => (cs.cd || []).forEach(cd => {
      const key = k(cd.bsr, cd.date, cd.serial), c = byKey[key], form = cs.form || "26Q";
      const fin = c ? num(((uses[c.id] || {})[this.key(form, cs.fy, cs.q)] || {}).tax) : 0;
      out.push({src: "conso", file: cs.file, form, fy: cs.fy, q: cs.q, key, label: cd.bsr + "/" + cd.serial + " · " + fmtDate(tallyDate(TDS.ymd(cd.date))), challan: c || null,
        fincom: r2(fin), traces: r2(num(cd.consumed)), diff: r2(fin - num(cd.consumed))});
    }));
    ((this.books().tracesChStatus || [])).forEach(f => (f.rows || []).forEach(x => {
      const key = k(x.bsr, x.date, x.serial), c = byKey[key], fin = c ? this.usedTax(c, cx) : 0;
      out.push({src: "status", file: f.file, form: "", fy: "", q: "", key, label: x.bsr + "/" + x.serial + " · " + fmtDate(tallyDate(TDS.ymd(x.date))), challan: c || null,
        fincom: r2(fin), traces: r2(num(x.consumed)), diff: r2(fin - num(x.consumed))});
    }));
    // a challan entered by hand that TRACES does not know: in no challan record of a consolidated file for a return that
    // uses it, or (a challan status file read) not in that file though deposited within its dates. A near one TRACES has
    // (two of the BSR code, date and serial the same) is named: one of the three was likely typed wrong
    const near = (c, list) => { const m = list.find(t => [t.bsr === c.bsr, TDS.ymd(t.date) === TDS.ymd(c.date), String(t.serial).padStart(5, "0") === String(c.serial).padStart(5, "0")].filter(Boolean).length === 2);
      return m ? "TRACES has " + m.bsr + "/" + fmtDate(tallyDate(TDS.ymd(m.date))) + "/" + String(m.serial).padStart(5, "0") + ": check the " + (m.bsr !== c.bsr ? "BSR code" : TDS.ymd(m.date) !== TDS.ymd(c.date) ? "date of deposit" : "serial number") : ""; };
    const hand = TDS.challans().filter(c => this.srcOf(c) === "hand");
    (typeof TRF === "object" ? TRF.consos() : []).forEach(cs => {
      const form = cs.form || "26Q", known = new Set((cs.cd || []).map(cd => k(cd.bsr, cd.date, cd.serial)));
      hand.filter(c => (uses[c.id] || {})[this.key(form, cs.fy, cs.q)] && !known.has(TDSCH.chKey(c))).forEach(c => out.push({src: "unknown", file: cs.file, form, fy: cs.fy, q: cs.q, key: TDSCH.chKey(c), label: TDSCH.label(c), challan: c,
        fincom: r2(num(((uses[c.id] || {})[this.key(form, cs.fy, cs.q)] || {}).tax)), traces: 0, diff: 0, unknown: true, hint: near(c, cs.cd || [])}));
    });
    ((this.books().tracesChStatus || [])).forEach(f => {
      const rows = f.rows || [], known = new Set(rows.map(x => k(x.bsr, x.date, x.serial))), ds = rows.map(x => TDS.ymd(x.date)).sort();
      if (!ds.length) return;
      hand.filter(c => TDS.ymd(c.date) >= ds[0] && TDS.ymd(c.date) <= ds[ds.length - 1] && !known.has(TDSCH.chKey(c))).forEach(c => out.push({src: "unknown", file: f.file, form: "", fy: "", q: "", key: TDSCH.chKey(c), label: TDSCH.label(c), challan: c,
        fincom: this.usedTax(c, cx), traces: 0, diff: 0, unknown: true, hint: near(c, rows)}));
    });
    return out.filter(x => !filter || ((!filter.form || !x.form || x.form === filter.form) && (!filter.fy || !x.fy || x.fy === filter.fy) && (!filter.q || !x.q || x.q === filter.q)
      && (x.src !== "status" || !filter.chIds || filter.chIds.includes(x.challan && x.challan.id))));
  },
  // TRACES' challan status file (CSV or text from TRACES' challan status / OLTAS; the layout is ASSUMED, as TRF's are):
  // a header row naming BSR, the date of deposit, the challan serial, and the amount consumed (or utilised / claimed)
  parseStatus(text){
    const rows = TDSCH.csv(String(text || "").replace(/\t/g, ","));
    const at = rows.findIndex(r => r.some(x => /bsr/i.test(x)) && r.some(x => /consum|utili[sz]|claimed/i.test(x)));
    if (at < 0) return [];
    const h = rows[at].map(x => String(x || "").trim()), col = (re) => h.findIndex(x => re.test(x));
    const ci = {bsr: col(/bsr/i), date: col(/date/i), serial: col(/serial|challan\s*no/i), amount: col(/deposit(ed)?\s*amount|^amount|total/i), consumed: col(/consum|utili[sz]|claimed/i)};
    return rows.slice(at + 1).map(r => ({bsr: String(r[ci.bsr] || "").replace(/\D/g, ""), date: TDSCH.date8(r[ci.date]), serial: String(r[ci.serial] || "").replace(/\D/g, ""),
      amount: TDSCH.money2(r[ci.amount]), consumed: TDSCH.money2(r[ci.consumed])})).filter(x => x.bsr.length === 7 && x.date && x.serial);
  }
};
