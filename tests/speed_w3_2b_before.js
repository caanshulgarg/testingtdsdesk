// tests/run_speed_w3.py G1: GST2B.run (server/_shared/gst3b.js) as it was before ux wave 3 (origin/staging-next 2c7734c92), its
// memo left out: the matching worked out afresh, for the test to compare with the matching of now. Read by the test only.
({
  run(reg){
    const b = S.books, st = this.state(), tol = num(this.settings().tol) || 1;
    const portal = [], rejRows = [];
    this.all2b(reg).forEach(t => t.rows.forEach(r => (r.rej ? rejRows : portal).push(r)));
    const regs = (GSTR.gstins(b) || []).map(g => g.slice(0, 2));
    // next-gst-share (part B, gst-run's month step): the documents each entry keeps (S.books.shareSrc) in place of the book's
    const books = (b.shareSrc ? b.shareSrc.docs(regs) : this.bookDocs()).filter(d => !reg || d.reg === reg || (!d.reg && regs.length <= 1));
    const byId = new Map(books.map(d => [d.id, d]));
    const taken = new Set(), pairs = [], used2b = new Set();
    const taxOf = x => r2(num(x.igst) + num(x.cgst) + num(x.sgst) + num(x.cess));
    const sumOf = list => list.reduce((a, d) => ({taxable: r2(a.taxable + d.taxable), igst: r2(a.igst + d.igst), cgst: r2(a.cgst + d.cgst), sgst: r2(a.sgst + d.sgst), cess: r2(a.cess + d.cess)}),
      {taxable: 0, igst: 0, cgst: 0, sgst: 0, cess: 0});
    const near = (a, c) => Math.abs(num(a) - num(c)) <= tol;
    const pan = g => String(g || "").slice(2, 12);
    const days = (a, c) => { const f = s => new Date(String(s).slice(0, 4) + "-" + String(s).slice(4, 6) + "-" + String(s).slice(6, 8)).getTime(); return Math.abs(f(a) - f(c)) / 86400000; };
    const byG = new Map();
    books.forEach(d => { const k = d.gstin || "?"; (byG.get(k) || byG.set(k, []).get(k)).push(d); });
    const free = d => !taken.has(d.id);
    const pair = (p, list, tier, how) => {
      list.forEach(d => taken.add(d.id)); used2b.add(p.key);
      const s = sumOf(list);
      const diff = {taxable: r2(p.taxable - s.taxable), igst: r2(p.igst - s.igst), cgst: r2(p.cgst - s.cgst), sgst: r2(p.sgst - s.sgst), cess: r2(p.cess - s.cess)};
      const issues = [];
      const taxSame = near(taxOf(p), taxOf(s));
      // the same tax on a different value: the bill has a part without GST (a reimbursement, a ticket) that Tally counts in the value
      if (!near(p.taxable, s.taxable)) issues.push((taxSame ? "value differs by " : "taxable differs by ") + INR.format(diff.taxable) + (taxSame ? " (the tax is the same)" : ""));
      if (!taxSame) issues.push("tax differs by " + INR.format(r2(taxOf(p) - taxOf(s))));
      else if (!near(p.igst, s.igst)) issues.push(p.igst ? "IGST in 2B, CGST and SGST in the books" : "CGST and SGST in 2B, IGST in the books");
      const bd = list[0];
      if (p.date && bd.date && p.date !== bd.date && days(p.date, bd.date) > 0) issues.push("date " + GSTAmend.dmy(p.date) + " in 2B, " + GSTAmend.dmy(bd.date) + " in Tally");
      if (tier >= 3 && p.noN !== bd.noN) issues.push("number " + p.no + " in 2B, " + bd.no + " in Tally");
      if (p.gstin && bd.gstin && p.gstin !== bd.gstin) issues.push("GSTIN " + p.gstin + " in 2B, " + bd.gstin + " in Tally");
      if (!bd.gstin) issues.push("no GSTIN in Tally for " + (bd.party || "the supplier") + "; 2B says " + p.gstin);
      if (list.length > 1) issues.push("booked in " + list.length + " vouchers");
      // next-itc-simple: the books do not give the GST rate of a bill whose value is more than its GST base: 2B's rate settles
      // it; when 2B's is no GST rate either, it is to be looked at
      if (list.some(d => d.ru) && !this.rateOf(p)) issues.push("rate unknown: neither the books nor 2B give the GST rate");
      const timing = list.some(d => d.ym !== p.ym);
      const confirmed = st.confirm[p.key] === "yes";
      if (list.length > 1 && list.every(d => d.noN === list[0].noN && near(taxOf(d), taxOf(list[0])))) issues.push("the same bill booked " + list.length + " times");
      const status = (how === "probable" && !confirmed) ? "probable" : (issues.filter(x => !/^date |^booked in |^number |^value differs /.test(x)).length ? "diff" : "matched");
      pairs.push({p, books: list, sum: s, diff, issues, tier, how, status, timing, confirmed, manual: how === "manual"});
    };
    // a bill and its exact reversal (same supplier, number and tax, the other way) cancel out: set both aside,
    // so a bill booked, reversed and booked again at a revised value is matched on what is left
    const reversed = [];
    const rk = d => (d.gstin || d.party) + "|" + d.noN + "|" + Math.round(taxOf(d));
    const pos = new Map();
    books.filter(d => d.dir > 0 && d.noN).forEach(d => { const k = rk(d); (pos.get(k) || pos.set(k, []).get(k)).push(d); });
    // not when 2B has a credit note from the supplier for that tax: then it is the supplier's credit note, to be matched
    const cn2b = new Set(portal.filter(p => p.dir < 0).map(p => p.gstin + "|" + Math.round(taxOf(p))));
    books.filter(d => d.dir < 0 && d.noN && !cn2b.has(d.gstin + "|" + Math.round(taxOf(d)))).forEach(d => { const l = pos.get(rk(d)); const hit = l && l.find(z => !taken.has(z.id)); if (hit){ taken.add(hit.id); taken.add(d.id); reversed.push([hit, d]); } });
    // 0. what the user linked by hand, and what they said is not the same
    portal.forEach(p => {
      const ids = st.link[p.key];
      if (!ids || !ids.length) return;
      const list = ids.map(id => byId.get(id)).filter(d => d && free(d));
      if (list.length) pair(p, list, 0, "manual");
    });
    const rejected = (p, list) => list.some(d => st.confirm[p.key + ">" + d.id] === "no");
    // next-itc-simple: the automatic matching's AI pairs (M2B, src/js/85) as links: matched by AI is a match (its row says
    // "AI", with the reason), suggested only is a probable match to accept or reject on the reconciliation's row
    const by2 = new Map(portal.map(p => [p.key, p]));
    (typeof M2B === "object" && M2B.aiLinks ? M2B.aiLinks(reg) : []).forEach(a => {
      const p = by2.get(a.g); if (!p || used2b.has(p.key) || st.confirm[p.key] === "no") return;
      const list = a.b.map(id => byId.get(id)).filter(d => d && free(d) && d.dir === p.dir);
      if (!list.length || list.length !== a.b.length || rejected(p, list)) return;
      pair(p, list, a.st === "probable" ? 4 : 0, a.st === "probable" ? "probable" : "ai");
      Object.assign(pairs[pairs.length - 1], {ai: a.why || "matched by AI", aiId: a.id});
    });
    const tiers = [
      // 1. same GSTIN, same number, same amounts
      p => { const c = (byG.get(p.gstin) || []).filter(d => free(d) && d.dir === p.dir && d.noN === p.noN); const s = sumOf(c); return c.length && near(s.taxable, p.taxable) && near(taxOf(s), taxOf(p)) ? [c, 1, "exact"] : null; },
      // 2. same GSTIN, same number, amounts differ
      p => { const c = (byG.get(p.gstin) || []).filter(d => free(d) && d.dir === p.dir && d.noN === p.noN); return c.length ? [c, 2, "number"] : null; },
      // 3. same GSTIN, the number written differently
      p => { const core = this.coreNo(p.no); const c = (byG.get(p.gstin) || []).filter(d => free(d) && d.dir === p.dir && d.core === core && core !== "|"); return c.length ? [c, 3, "number"] : null; },
      // 3b. same GSTIN, one number the other with a prefix or suffix added ("39/2025-26" and "EXP/IN/39/2025-26")
      p => { const a = p.noN; if (a.length < 3) return null;
        const c = (byG.get(p.gstin) || []).filter(d => free(d) && d.dir === p.dir && d.noN.length >= 3 && d.noN !== a && (d.noN.endsWith(a) || a.endsWith(d.noN) || d.noN.startsWith(a) || a.startsWith(d.noN)) && this.lastDigits(d.no) === this.lastDigits(p.no));
        return c.length ? [c, 3, "number"] : null; },
      // 4. same GSTIN and amounts, near in date, number different: to confirm
      p => { const c = (byG.get(p.gstin) || []).filter(d => free(d) && d.dir === p.dir && near(d.taxable, p.taxable) && near(taxOf(d), taxOf(p)) && (!p.date || !d.date || days(p.date, d.date) <= 31));
        return c.length ? [[c.sort((a, x) => days(a.date, p.date) - days(x.date, p.date))[0]], 4, "probable"] : null; },
      // 5. another registration of the same supplier (same PAN)
      p => { const c = books.filter(d => free(d) && d.dir === p.dir && d.gstin && d.gstin !== p.gstin && pan(d.gstin) === pan(p.gstin) && (d.noN === p.noN || d.core === this.coreNo(p.no)));
        return c.length ? [[c[0]], 5, "probable"] : null; },
      // 6. no GSTIN in Tally: the same number and tax
      p => { const c = (byG.get("?") || []).filter(d => free(d) && d.dir === p.dir && (d.noN === p.noN || (d.core === this.coreNo(p.no) && this.lastDigits(d.no) === this.lastDigits(p.no))) && near(taxOf(d), taxOf(p)));
        return c.length ? [[c[0]], 6, "probable"] : null; },
      // 7. no GSTIN in Tally and no invoice number: a similar name, the same tax, near in date
      p => { const c = (byG.get("?") || []).filter(d => free(d) && d.dir === p.dir && near(taxOf(d), taxOf(p)) && near(d.taxable, p.taxable) && (!p.date || !d.date || days(p.date, d.date) <= 31) && nameSim(d.party, p.party) >= 0.6);
        return c.length ? [[c.sort((a, x) => nameSim(x.party, p.party) - nameSim(a.party, p.party))[0]], 7, "probable"] : null; }
    ];
    tiers.forEach(tier => portal.forEach(p => {
      if (used2b.has(p.key) || p.sec === "impg") return;
      const hit = tier(p);
      if (!hit) return;
      const [list, t, how] = hit;
      if (rejected(p, list)) return;
      if (how === "probable" && st.confirm[p.key] === "no") return;
      pair(p, list, t, how);
    }));
    // imports: by bill of entry number, else by IGST
    portal.filter(p => p.sec === "impg" && !used2b.has(p.key)).forEach(p => {
      const c = books.filter(d => free(d) && d.dir === 1 && (d.noN === p.noN || (!d.gstin && near(d.igst, p.igst) && d.igst > 0)));
      if (c.length && !rejected(p, [c[0]])) pair(p, [c[0]], c[0].noN === p.noN ? 2 : 4, c[0].noN === p.noN ? "number" : "probable");
    });
    // rejected in IMS: found in Tally by supplier and number (or number written differently), else on its own
    const rejList = [];
    rejRows.forEach(p => {
      const c = (byG.get(p.gstin) || []).filter(d => free(d) && d.dir === p.dir && (d.noN === p.noN || (d.core === this.coreNo(p.no) && this.coreNo(p.no) !== "|")));
      c.forEach(d => taken.add(d.id));
      rejList.push({p, books: c, sum: sumOf(c)});
    });
    const only2b = portal.filter(p => !used2b.has(p.key));
    // next-gst-isd (the owner, 12-Nov-2026; review of e9ebac1c7): the matching is as before, every document against every
    // 2B row. Only the report changes: a document booked in a financial year with no 2B here for the registration (its
    // month's year) that nothing matched is not "in the books, not in 2B": it is kept apart (noYear), as a month with no
    // 2B shows its bills ("2B not brought in")
    const fys = new Set(this.all2b(reg).map(t => this.fyOf(t.ym)));
    const unmatched = books.filter(d => !taken.has(d.id)), onlyBooks = unmatched.filter(d => fys.has(this.fyOf(d.ym))), noYear = unmatched.filter(d => !fys.has(this.fyOf(d.ym)));
    // the same supplier's bill, same number and tax, booked more than once
    const dupes = {}, dk = {};
    const revIds = new Set(reversed.flat().map(d => d.id));
    books.forEach(d => { if (!d.noN || revIds.has(d.id)) return; const k = (d.gstin || d.party) + "|" + d.noN + "|" + d.dir + "|" + Math.round(taxOf(d)); (dk[k] = dk[k] || []).push(d); });
    Object.values(dk).filter(l => l.length > 1 && taxOf(l[0]) > 0).forEach(l => l.forEach((d, i) => { dupes[d.id] = {n: l.length, first: i === 0, others: l.filter(z => z !== d).map(z => z.voucher + " of " + GSTAmend.dmy(z.bookDate))}; }));
    // a bill in 2B and in Tally, but booked with no input tax (the tax charged to the expense)
    const docIds = new Set(books.map(d => d.id)), gstMap = b.gstins || {};
    const noCredit = new Map();
    (b.vouchers || []).forEach(v => { if (docIds.has(v.id) || Books.isSale(v) || v.cancel || v.opt) return; const k = this.normNo(v.ref || v.no); if (k.length >= 3) (noCredit.get(k) || noCredit.set(k, []).get(k)).push(v); });
    portal.forEach(p => { delete p.bookedNoCredit; });
    only2b.forEach(p => {
      const c = (noCredit.get(p.noN) || []).filter(v => (!p.date || days(p.date, v.date) <= 62) && (!gstMap[v.party] || String(gstMap[v.party]).toUpperCase() === p.gstin || pan(gstMap[v.party]) === pan(p.gstin)));
      if (c.length){ const v = c[0]; p.bookedNoCredit = {id: v.id, type: v.type, no: v.no, date: v.date, party: v.party}; }
    });
    const res = {pairs, only2b, onlyBooks, portal, books, taxOf, dupes, reversed, rejected: rejList, loaded: this.all2b(reg).map(t => t.ym), noYear};
    return res;
  }
}).run
