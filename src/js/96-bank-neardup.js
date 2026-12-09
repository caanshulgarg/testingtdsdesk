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
//   or UTR number; never a date or a time). Each voucher is taken for one line only.
// The line keeps its state and is counted on Post as before; it says "Already in Tally on <day> (voucher <no>); the
// statement says <date>". Post asks once (bankNearAsk, from postBankToTally, src/js/24): Post all, or Leave these out
// (the others go); Esc posts nothing. Automatic posting asks nothing and leaves such lines for a person.
// Read once when a statement is open (and again when FinCom's copy is read again), at most every 5 minutes for a client
// unless forced; reads only, never while a posting runs, never while the table is drawn.
const BankNear = {
  at: {}, key: {}, busy: {},
  OPEN: ["ready", "suggested", "attention"],
  d8(x){ return String(x || "").replace(/-/g, "").slice(0, 8); },
  iso(d){ d = this.d8(d); return d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8); },
  gap(a, b){ return Math.round((Date.parse(this.iso(a) + "T00:00:00Z") - Date.parse(this.iso(b) + "T00:00:00Z")) / 864e5); },
  alnum(s){ return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); },
  // a date (DDMMYYYY, YYYYMMDD, with a time after it; 17JUN2026) or a time is never a reference
  dateish(t){
    const ok = (y, m, d) => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31 && +y >= 1990 && +y <= 2099;
    if (/^\d{1,2}(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\d{2,4}$/.test(t)) return true;
    if (!/^\d+$/.test(t) || ![8, 10, 12, 14].includes(t.length)) return false;
    const h = t.slice(8), tm = !h || (/^([01]\d|2[0-3])([0-5]\d){0,2}$/.test(h) && h.length % 2 === 0);
    return tm && (ok(t.slice(0, 4), t.slice(4, 6), t.slice(6, 8)) || ok(t.slice(4, 8), t.slice(2, 4), t.slice(0, 2)));
  },
  refs(r){
    const out = new Set();
    [r.narr, r.dec && r.dec.utr, r.dec && r.dec.chq, r.ref].forEach(s => String(s || "").toUpperCase().split(/[^A-Z0-9]+/).forEach(t => {
      if (t.length >= 8 && /\d/.test(t) && !this.dateish(t)) out.add(t);
    }));
    return Array.from(out);
  },
  amt(r){ return Math.round(Math.abs(num(r.debit) || num(r.credit)) * 100); },
  open(r){ return !!(r && r.nearDup && this.OPEN.includes(r.state)); },
  line(r){ const n = r.nearDup; return "Already in Tally on " + fmtDate(this.iso(n.day)) + (n.vno ? " (voucher " + n.vno + ")" : "") + "; the statement says " + fmtDate(this.iso(r.date)); },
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
  if (!b || b.cid !== cid || b.busy || b.loading || N.busy[cid] || N.posting() || typeof TCloud !== "object" || !TCloud.on() || !TCloud.has(cid)) return 0;
  const bk = TCloud.book(cid), st = (b.stmts || []).find(x => x.id === b.cur);
  if (!bk || !bk.book || !st) return 0;
  const key = [b.cur, bk.book, bk.daysAt || "", b.rows.length].join("|");
  if (!force && N.key[cid] === key && Date.now() - (N.at[cid] || 0) < 5 * 60000) return 0;
  const led = ledNm(accountFor(st).ledger || "").toLowerCase();
  if (!led) return 0;
  N.at[cid] = Date.now(); N.key[cid] = key; N.busy[cid] = true;
  try {
    const rows = b.rows.filter(r => N.OPEN.includes(r.state) && r.date && N.amt(r) > 0), want = new Map();
    rows.forEach(r => { const f = N.refs(r); if (f.length) want.set(r, f); });
    const days = new Set();
    want.forEach((f, r) => { for (let k = -3; k <= 3; k++) if (k) days.add(N.d8(addDays(N.iso(r.date), k))); });
    const dayList = Array.from(days).sort(), byDay = {};
    // the lines of the bank ledger on those days, 31 days to a read
    for (let i = 0; i < dayList.length; i += 31){
      const part = dayList.slice(i, i + 31), q = part.length === 1 ? "&day=eq." + N.iso(part[0]) : "&day=in.(" + part.map(d => N.iso(d)).join(",") + ")";
      const got = await TCloud.restPages("tally_lines?select=ledger,amount,guid,day&book_id=eq." + encodeURIComponent(bk.book) + q + "&order=day.asc,guid.asc,ledger.asc,amount.asc");
      [].concat(got || []).forEach(x => { if (ledNm(x.ledger).toLowerCase() !== led) return; const d = N.d8(x.day); (byDay[d] = byDay[d] || []).push(x); });
    }
    // the vouchers by those lines that could be one of these lines
    const cand = new Map();
    want.forEach((f, r) => {
      const a = N.amt(r), list = [];
      for (let k = -3; k <= 3; k++){ if (!k) continue; const d = N.d8(addDays(N.iso(r.date), k));
        (byDay[d] || []).forEach(x => { if (Math.round(Math.abs(num(x.amount)) * 100) === a) list.push({guid: String(x.guid), day: d}); }); }
      if (list.length) cand.set(r, list);
    });
    const guids = Array.from(new Set([].concat(...Array.from(cand.values()).map(l => l.map(x => x.guid)))));
    const vs = guids.length ? await bankNearVouchers(bk.book, guids) : [], byGuid = new Map(vs.map(v => [String(v.guid), v]));
    if (B() !== b || b.busy || N.posting()) return 0;      // a posting begun, or another client opened, while the copy was read
    // a voucher already this statement's own posting (a line sent or in Tally with its id) is not another line's
    const claimed = new Set(b.rows.filter(r => r.tally && r.tally.guid).map(r => String(r.tally.guid)));
    const found = new Map();
    Array.from(cand.keys()).sort((x, y) => String(x.date).localeCompare(String(y.date)) || String(x.id).localeCompare(String(y.id))).forEach(r => {
      const f = want.get(r);
      const hit = cand.get(r).map(c => Object.assign({}, c, {v: byGuid.get(c.guid)}))
        .filter(c => c.v && !claimed.has(c.guid) && f.some(t => N.alnum(c.v.narration).includes(t)))
        .sort((p, q) => Math.abs(N.gap(p.day, r.date)) - Math.abs(N.gap(q.day, r.date)) || p.day.localeCompare(q.day) || p.guid.localeCompare(q.guid))[0];
      if (hit){ claimed.add(hit.guid); found.set(r, {day: N.iso(hit.v.day || hit.day), vno: String(hit.v.vno || ""), vtype: String(hit.v.vtype || ""), guid: hit.guid}); }
    });
    let n = 0, ch = 0;
    b.rows.forEach(r => {
      const x = N.OPEN.includes(r.state) ? found.get(r) : null, was = r.nearDup;
      if (x){ n++; if (!was || was.guid !== x.guid || was.day !== x.day || was.vno !== x.vno){ r.nearDup = x; ch++; } }
      else if (was && N.OPEN.includes(r.state)){ delete r.nearDup; ch++; }
    });
    if (ch) render();
    return n;
  } catch (e){ return 0; }
  finally { N.busy[cid] = false; }
}
// asked by postBankToTally (src/js/24) before anything is sent: the ids to post (unchanged when none of them is warned),
// or false (Esc: nothing posted). Automatic posting is never asked: it leaves the warned lines for a person.
async function bankNearAsk(b, ids){
  const N = BankNear, want = r => r.state === "ready" && (!ids || ids.includes(r.id));
  const pick = b.rows.filter(r => want(r) && N.open(r));
  if (!pick.length) return ids;
  const rest = () => b.rows.filter(r => want(r) && !pick.includes(r)).map(r => r.id);
  if (typeof AutoPost === "object" && AutoPost.posting){ const l = rest(); return l.length ? l : false; }
  const rs = x => "₹" + INR.format(r2(Math.abs(num(x.debit) || num(x.credit))));
  const list = pick.slice(0, 10).map(r => "<li>" + esc(fmtDate(N.iso(r.date)) + " · " + rs(r) + " — in Tally on " + fmtDate(N.iso(r.nearDup.day)) + (r.nearDup.vno ? " (voucher " + r.nearDup.vno + ")" : "")) + "</li>").join("");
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
