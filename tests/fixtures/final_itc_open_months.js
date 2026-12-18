async () => { const reg = '09', b = S.books, out = {};
  const tt = (o) => Math.round(['igst','cgst','sgst','cess'].reduce((a,k)=>a+(+((o||{})[k])||0),0)*100)/100;
  const dirty = () => { b.mapV = (b.mapV||0)+1; b.reco = null; GSTR._carry = null; GST2B._memo = null; };
  const snap = () => ['202604','202605'].map(m => { const t = GSTR.threeB(m, reg), j = GSTR.threeBJson(m, reg); return m + ' ' + ITCF.table4(reg, m).lines.map(([k, v]) => k + ':' + tt(v)).join(' ') + ' | net ' + tt(t.netItc) + ' cash ' + tt(t.pay.cash) + ' held ' + tt(t.held) + ' rel ' + tt(t.released) + ' blk ' + tt(t.blocked) + ' | J ' + JSON.stringify(j.itc_elg); });
  const line = (no, m) => ITCF.month(reg, m || '202604').rows.find(r => (r.no || r.bookNo) === no);
  out.s0 = snap();
  const acts = [['E/1','booksnow',''],['B/7','reverse',''],['D/9','later','202605'],['O/5','booksnow',''],['A/101','booksnow','']];
  for (const [no, d, ym] of acts) { const r = line(no); if (!r) { out[no] = 'no line'; continue; } try { const x = ITCF.decide(reg, [r], d, ym, '202604'); out[no + ':' + d] = [x && x.ok, snap()]; } catch (e) { out[no + ':' + d] = String(e); } }
  b.itcDec = {}; dirty(); out.s1 = snap();
  // delete a bill, add one, decisions kept
  const e1 = line('E/1'); ITCF.decide(reg, [e1], 'booksnow', '', '202604'); const v = b.vouchers.find(x => x.id === 'e1'); v.date = '20260419'; dirty(); out.dateFix = snap(); v.date = '20260418'; b.itcDec = {}; dirty();
  out.rows = ITCF.month(reg, '202604').rows.map(r => [r.no || r.bookNo, r.e && r.e.C, r.s && r.s.d]).sort().join(';');
  return out; }
