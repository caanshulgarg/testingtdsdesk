/* @react-lazy: begin 96-bank-neardup.js (the React app loads this file with the Bank screen) */
// next-fix-bank-neardup (the owner, 09-Dec-2026). A statement read by an older reader had some lines a day early, and
// FinCom posted them to Tally on those dates. The same statement uploaded again (the reader fixed) has them on their right
// dates, Ready to post: FinCom did not see the voucher on the day beside as the same entry, so posting would put them in
// Tally twice. The owner's rule: "every line item should reach... we should only warn of duplicate.. no stopping of posting
// at all"; the dates stay as the statement prints them; nothing is deleted; the person decides.
//
// So a line not yet posted (Ready, Suggested, Needs attention) that FinCom's copy of Tally already seems to have on a day
// near it is warned, and only warned:
//   a live voucher (not deleted, not cancelled) with a line on this account's bank ledger for the same amount to the paisa,
//   dated 1 to 3 days from the line's own date (never the same day: that is the usual In Tally match), whose narration
//   holds the line's bank reference (a run of 8+ letters and digits with a digit in it, from the line's narration: an IMPS
//   or UTR number; never a date or a time, an IFSC, the account's own number, or a token two lines of the statement share).
//   The voucher moves the bank ledger the same way as the line (a deposit against a voucher debiting the bank), so a
//   return quoting the original's reference is not warned against the original. A voucher another line of the statement
//   has on its own date for that amount is that line's entry, not this one's. Each voucher is taken for one line only.
// The marks are kept in memory only (BankNear.marks), never on the line: not saved, not synced; worked out again.
// The line keeps its state and is counted on Post as before; it says "Already in Tally on <day> (voucher <no>); the
// statement says <date>". Post asks once (bankNearAsk, from postBankToTally, src/js/24): Post all, or Leave these out
// (the others go); Esc posts nothing. Automatic posting asks nothing (BankNear.AUTO_POSTS_WARNED: it leaves them).
// Read once when a statement is open (and again when FinCom's copy is read again), at most every 5 minutes for a client
// unless forced; reads only, never while a posting runs, never while the table is drawn.
const BankNear = {
  at: {}, key: {}, busy: {},
  // the marks, kept here only (never on the line: not saved, not synced): {cid: Map(line id -> {day, vno, vtype, guid, date})}
  marks: {},
  OPEN: ["ready", "suggested", "attention"],
  // automatic posting (src/js/90) is never asked. false: it leaves the warned lines for a person (they stay Ready, warned);
  // true: it posts them too, as any other line. The owner decides; this switch is the only change needed.
  AUTO_POSTS_WARNED: false,
  d8(x){ return String(x || "").replace(/-/g, "").slice(0, 8); },
  iso(d){ d = this.d8(d); return d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8); },
  gap(a, b){ return Math.round((Date.parse(this.iso(a) + "T00:00:00Z") - Date.parse(this.iso(b) + "T00:00:00Z")) / 864e5); },
  alnum(s){ return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); },
  // a date (DDMMYYYY, YYYYMMDD; 17JUN2026) or a time is never a reference; digits with a time after a date only when that
  // date is within a month of the line's own (else a UTR that happens to look like one)
  dateish(t, near){
    const ok = (y, m, d) => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 && +y >= 1990 && +y <= 2099;
    if (/^\d{1,2}(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\d{2,4}$/.test(t)) return true;
    if (!/^\d+$/.test(t) || ![8, 10, 12, 14].includes(t.length)) return false;
    const h = t.slice(8);
    if (h && !/^([01]\d|2[0-3])([0-5]\d){0,2}$/.test(h)) return false;
    const ds = [ok(t.slice(0, 4), t.slice(4, 6), t.slice(6, 8)) && t.slice(0, 8), ok(t.slice(4, 8), t.slice(2, 4), t.slice(0, 2)) && t.slice(4, 8) + t.slice(2, 4) + t.slice(0, 2)].filter(Boolean);
    return !h ? ds.length > 0 : ds.some(d => !near || Math.abs(this.gap(d, near)) <= 31);
  },
  // the line's own reference tokens (8+ letters and digits with a digit), never a date, an IFSC or the account's number
  refs(r, own){
    const out = new Set();
    [r.narr, r.dec && r.dec.utr, r.dec && r.dec.chq, r.ref].forEach(s => String(s || "").toUpperCase().split(/[^A-Z0-9]+/).forEach(t => {
      if (t.length >= 8 && /\d/.test(t) && !this.dateish(t, r.date) && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(t) && !(own || []).some(n => n && t.includes(n))) out.add(t);
    }));
    return Array.from(out);
  },
  amt(r){ return Math.round(Math.abs(num(r.debit) || num(r.credit)) * 100); },
  // the bank ledger's side in Tally (a debit negative): a deposit debits the bank (-1), a withdrawal credits it (+1)
  side(r){ return num(r.credit) && !num(r.debit) ? -1 : 1; },
  map(cid){ return this.marks[cid] || (this.marks[cid] = new Map()); },
  // the line's mark while the line is not yet posted (one whose state moved on loses it)
  mark(r){
    const b = typeof B === "function" ? B() : null, m = b && r && this.marks[b.cid], x = m && m.get(r.id);
    if (!x) return null;
    if (!this.OPEN.includes(r.state) || x.date !== r.date){ m.delete(r.id); return null; }
    return x;
  },
  open(r){ return !!this.mark(r); },
  line(r){ const n = this.mark(r) || {}; return "Already in Tally on " + fmtDate(this.iso(n.day)) + (n.vno ? " (voucher " + n.vno + ")" : "") + "; the statement says " + fmtDate(this.iso(r.date)); },
  clear(cid){ const m = this.marks[cid]; if (m && m.size){ m.clear(); return true; } return false; },
  posting(){ return typeof PostRun === "object" && PostRun.busy && PostRun.busy(); }
};
// the vouchers of the copy, by Tally's ids (80 at a time); live ones only (deleted_at, cancelled)
async function bankNearVouchers(book, guids){
  const out = [];
  for (let i = 0; i < guids.length; i += 80){
    const g = guids.slice(i, i + 80).map(x => '"' + String(x).replace(/["(),]/g, "") + '"').join(",");
    const base = "tally_vouchers?book_id=eq." + encodeURIComponent(book) + "&guid=in.(" + encodeURIComponent(g) + ")";
    let got;
    try { got = await Cloud.api(base.replace("?", "?select=guid,day,vno,vtype,narration,cancelled,deleted_at&")); }
    catch (e){ if (!/deleted_at|42703/i.test(String((e && e.message) || e))) throw e; got = await Cloud.api(base.replace("?", "?select=guid,day,vno,vtype,narration,cancelled&")); }
    [].concat(got || []).forEach(v => { if (v && !v.deleted_at && !(v.cancelled === true || /^(yes|true|1)$/i.test(String(v.cancelled || "")))) out.push(v); });
  }
  return out;
}
// the open statement's lines looked for in FinCom's copy; returns how many are warned now
async function bankNearDup(cid, force){
  const b = B(), N = BankNear;
  if (!b || b.cid !== cid || b.busy || b.loading || N.busy[cid] || N.posting()) return 0;
  const drop = () => { if (N.clear(cid)) render(); return 0; };
  if (typeof TCloud !== "object" || !TCloud.on() || !TCloud.has(cid)) return drop();
  const bk = TCloud.book(cid), st = (b.stmts || []).find(x => x.id === b.cur);
  if (!bk || !bk.book || !st) return drop();
  const key = [b.cur, bk.book, bk.daysAt || "", b.rows.length].join("|");
  if (!force && N.key[cid] === key && Date.now() - (N.at[cid] || 0) < 5 * 60000) return 0;
  const acc = accountFor(st), ledName = String(acc.ledger || ""), led = ledNm(ledName).toLowerCase();
  if (!led) return drop();
  N.at[cid] = Date.now(); N.key[cid] = key; N.busy[cid] = true;
  const cur = b.cur, rows0 = b.rows;
  const moved = () => B() !== b || b.cur !== cur || b.rows !== rows0 || b.busy || N.posting();
  try {
    const own = [bankFullNo(acc.acct), bankFullNo(st.acct)].filter(Boolean);
    const rows = rows0.filter(r => N.OPEN.includes(r.state) && r.date && N.amt(r) > 0), want = new Map();
    // a token found in more than one line of the statement is not one line's reference
    const seen = new Map();
    rows0.forEach(r => N.refs(r, own).forEach(t => seen.set(t, (seen.get(t) || 0) + 1)));
    rows.forEach(r => { const f = N.refs(r, own).filter(t => seen.get(t) === 1); if (f.length) want.set(r, f); });
    const days = new Set();
    want.forEach((f, r) => { for (let k = -3; k <= 3; k++) if (k) days.add(N.d8(addDays(N.iso(r.date), k))); });
    const dayList = Array.from(days).sort(), byDay = {};
    // the bank ledger's lines on those days (only that ledger, asked of the cloud), 31 days to a read
    for (let i = 0; i < dayList.length; i += 31){
      const part = dayList.slice(i, i + 31), q = part.length === 1 ? "&day=eq." + N.iso(part[0]) : "&day=in.(" + part.map(d => N.iso(d)).join(",") + ")";
      const got = await TCloud.restPages("tally_lines?select=ledger,amount,guid,day&book_id=eq." + encodeURIComponent(bk.book) + "&ledger=eq." + encodeURIComponent(ledName) + q + "&order=day.asc,guid.asc,ledger.asc,amount.asc");
      if (moved()){ N.key[cid] = ""; return 0; }
      [].concat(got || []).forEach(x => { if (ledNm(x.ledger).toLowerCase() !== led) return; const d = N.d8(x.day); (byDay[d] = byDay[d] || []).push(x); });
    }
    // another line of the statement on that day for that amount, the same way: the voucher is that line's own entry
    const ownDay = new Set(rows0.map(r => N.d8(r.date) + "|" + N.amt(r) + "|" + N.side(r)));
    const cand = new Map();
    want.forEach((f, r) => {
      const a = N.amt(r), sd = N.side(r), list = [];
      for (let k = -3; k <= 3; k++){ if (!k) continue; const d = N.d8(addDays(N.iso(r.date), k));
        if (ownDay.has(d + "|" + a + "|" + sd)) continue;
        (byDay[d] || []).forEach(x => { const v = num(x.amount); if (Math.round(Math.abs(v) * 100) === a && Math.sign(v) === sd) list.push({guid: String(x.guid), day: d}); }); }
      if (list.length) cand.set(r, list);
    });
    const guids = Array.from(new Set([].concat(...Array.from(cand.values()).map(l => l.map(x => x.guid)))));
    const vs = guids.length ? await bankNearVouchers(bk.book, guids) : [], byGuid = new Map(vs.map(v => [String(v.guid), v]));
    if (moved()){ N.key[cid] = ""; return 0; }      // another statement or client opened, or a posting begun, while the copy was read
    // a voucher already this statement's own posting (a line sent or in Tally with its id) is not another line's
    const claimed = new Set(rows0.filter(r => r.tally && r.tally.guid).map(r => String(r.tally.guid)));
    const found = new Map();
    Array.from(cand.keys()).sort((x, y) => String(x.date).localeCompare(String(y.date)) || String(x.id).localeCompare(String(y.id))).forEach(r => {
      const f = want.get(r);
      const hit = cand.get(r).map(c => Object.assign({}, c, {v: byGuid.get(c.guid)}))
        .filter(c => c.v && !claimed.has(c.guid) && f.some(t => N.alnum(c.v.narration).includes(t)))
        .sort((p, q) => Math.abs(N.gap(p.day, r.date)) - Math.abs(N.gap(q.day, r.date)) || p.day.localeCompare(q.day) || p.guid.localeCompare(q.guid))[0];
      if (hit){ claimed.add(hit.guid); found.set(r.id, {day: N.iso(hit.v.day || hit.day), vno: String(hit.v.vno || ""), vtype: String(hit.v.vtype || ""), guid: hit.guid, date: r.date}); }
    });
    const m = N.map(cid), was = JSON.stringify(Array.from(m.entries()));
    m.clear(); found.forEach((x, id) => m.set(id, x));
    if (JSON.stringify(Array.from(m.entries())) !== was) render();
    return found.size;
  } catch (e){ N.key[cid] = ""; return drop(); }
  finally { N.busy[cid] = false; }
}
// asked by postBankToTally (src/js/24) before anything is sent: the ids to post (unchanged when none of them is warned),
// or false (Esc: nothing posted). Automatic posting is never asked (BankNear.AUTO_POSTS_WARNED).
async function bankNearAsk(b, ids){
  const N = BankNear, want = r => r.state === "ready" && (!ids || ids.includes(r.id));
  const pick = b.rows.filter(r => want(r) && N.open(r));
  if (!pick.length) return ids;
  const rest = () => b.rows.filter(r => want(r) && !pick.includes(r)).map(r => r.id);
  if (typeof AutoPost === "object" && AutoPost.posting){ if (N.AUTO_POSTS_WARNED) return ids; const l = rest(); return l.length ? l : false; }
  const rs = x => "₹" + INR.format(r2(Math.abs(num(x.debit) || num(x.credit))));
  const list = pick.slice(0, 10).map(r => { const x = N.mark(r); return "<li>" + esc(fmtDate(N.iso(r.date)) + " · " + rs(r) + " — in Tally on " + fmtDate(N.iso(x.day)) + (x.vno ? " (voucher " + x.vno + ")" : "")) + "</li>"; }).join("");
  const one = pick.length === 1;
  let leave = false;
  const ans = await askConfirm({title: "Some lines look already in Tally", ok: "Post all", wide: true,
    body: (one ? "1 line" : pick.length + " lines") + " of this posting " + (one ? "has" : "have") + " the same amount and bank reference as a voucher already in Tally on a day next to " + (one ? "its" : "their") + " statement date:" +
      '<ul data-neardup-list="" style="margin:8px 0 8px 18px;padding:0">' + list + "</ul>" + (pick.length > 10 ? "<p>and " + (pick.length - 10) + " more.</p>" : "") +
      "Posting " + (one ? "it" : "them") + " again makes a second voucher in Tally. FinCom does not delete anything: you decide.",
    onReady(box){
      const no = box.querySelector('[data-cbx="no"]');
      if (!no) return;
      const lv = no.cloneNode(false); lv.textContent = "Leave these out"; lv.setAttribute("data-neardup-leave", "");
      lv.addEventListener("click", () => { leave = true; });
      no.after(lv); no.className = "linkbtn"; no.style.marginRight = "auto";
    }});
  if (ans) return ids;
  if (!leave) return false;
  const l = rest();
  if (!l.length){ toast("Nothing posted."); return false; }
  return l;
}
if (typeof globalThis === "object") Object.assign(globalThis, {BankNear, bankNearDup, bankNearAsk});
/* @react-lazy: end */
