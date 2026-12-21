// A client's health check (the owner's plan "A new CA firm sees value in 10 minutes", step 3; the approved design
// Health.dc.html, board 3; next-health). One screen per client: what needs the CA, most urgent first, the summary tiles and
// "All good", built ONLY from what FinCom already works out; nothing new is calculated here:
//   GST returns     DueList.forClient (src/js/68: GSTV.expected, the portal's return status, the returns' PDFs, the dates
//                   typed), the same list as Compliance; filed is known only once the GST portal is connected or a return
//                   is on record, else "not checked yet"
//   2B credit       ITCF.rows (lib/itcFinal.js, GST2B.run): the lines "In 2B, not in books" not decided yet; no 2B brought
//                   in: "not checked yet"
//   bank lines      the latest statement's lines (tabCounts, src/js/22: To review + Ready to post), as the Overview counts
//                   them; no statement: "not checked yet"
//   TDS             TDSWatch.missed (src/js/66): the parties past a TDS limit whose payments no TDS covers (the Audit's
//                   finding); no books: "not checked yet"
//   Suspense        Audit.balances (src/js/06: Tally's balances read, or the masters' openings) and the Audit's own Suspense
//                   rule (Audit.suspense); balances not read: "not checked yet"
// healthOf(facts) lays them out (pure: tests/health_test.mjs); healthNow works them out for the open client, once a version
// of its books, behind the page (healthRun: a task a source); bankFact is the latest statement's counts.
const INR0 = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const rupees = (v) => "₹" + INR0.format(Math.round(Math.abs(Number(v) || 0)));
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dm = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? Number(m[3]) + "-" + MON[Number(m[2]) - 1] : ""; };
const nOf = (n, one, many) => n + " " + (n === 1 ? one : many);

// what each source shows while it cannot be checked: plain words and the button to the screen that makes it checkable
export const NOT_CHECKED = {
  gst: { gstin: ["Add the client’s GSTIN to check its GST returns.", "Open GST", "gst-page"],
    portal: ["Connect the GST portal (or drop the returns’ PDFs on Returns filed) to see which returns are filed.", "Connect GST portal", "gst-page"] },
  itc: { gstin: ["Add the client’s GSTIN to compare GSTR-2B with the books.", "Open GST", "gst-page"],
    "2b": ["Bring in GSTR-2B to compare the input credit with the books.", "Bring in 2B", "2b-page"] },
  bank: { statement: ["Upload a bank statement to see which lines are not in Tally.", "Upload statement", "bank"] },
  tds: { books: ["The books are not in from Tally yet.", "Open Tally", "tally"], partial: ["The year is still being read from Tally: the TDS limits need the whole year.", "See the reading", "tally"] },
  suspense: { balances: ["The ledger balances are not read from Tally yet.", "Open From Tally", "from-tally"], partial: ["The year is still being read from Tally: the balances need the whole year.", "See the reading", "tally"] },
};
const TITLE = { gst: "GST returns", itc: "Input credit in 2B, not in books", bank: "Bank lines not posted", tds: "TDS to check", suspense: "Suspense" };
const ORDER = ["gst", "itc", "bank", "tds", "suspense"];

// facts: {gst, itc, bank, tds, suspense}, each {missing: why} | {wait: true} | its figures (healthRun below).
// -> {rows: what needs you, most urgent first (the not-checked ones last), tiles, good: "All good" lines, need: the count}
export function healthOf(facts) {
  const f = facts || {}, rows = [], good = [], tiles = [];
  const miss = (k) => { const x = f[k]; if (!x || !x.missing) return false; const w = (NOT_CHECKED[k] || {})[x.missing] || [x.why || "Could not be checked just now.", x.btn || "", (x.go || [""])[0]];
    rows.push({ id: k + "-unchecked", rank: 90 + ORDER.indexOf(k), pill: "Not checked yet", tone: "quiet", title: TITLE[k] + ": not checked yet", sub: x.why || w[0], btn: w[1], go: x.go || [w[2]], unchecked: true }); return true; };
  // GST: each return not filed, overdue (the longest overdue first) then due within the week
  const g = f.gst;
  if (!miss("gst") && g && !g.wait) {
    const items = (g.items || []).filter((x) => x.status === "overdue" || (x.status === "due" && Number(x.left) <= 7));
    items.sort((a, c) => (a.status === c.status ? 0 : a.status === "overdue" ? -1 : 1) || (a.status === "overdue" ? Number(c.late) - Number(a.late) : Number(a.left) - Number(c.left)));
    items.forEach((x, i) => rows.push({ id: "gst-" + i, rank: x.status === "overdue" ? 0 : 10, pill: (x.status === "overdue" ? "Was due " : "Due ") + dm(x.due), tone: x.status === "overdue" ? "bad" : "warn",
      title: x.what + " for " + x.per + " is not filed", sub: x.status === "overdue" ? nOf(Number(x.late) || 0, "day", "days") + " past its due date." : x.left > 0 ? "Due in " + nOf(Number(x.left), "day", "days") + "." : "Due today.",
      btn: "Review " + x.what, go: ["gst-return", x.ref], primary: true }));
    const over = items.filter((x) => x.status === "overdue");
    tiles.push({ k: "gst", label: TITLE.gst, n: over.length ? over.length + " not filed" : items.length ? items.length + " due this week" : "All filed",
      sub: over.length ? over[0].what + " " + over[0].per : items.length ? items[0].what + " " + items[0].per : "Every return due is filed" });
    if (!items.length) good.push("Every GST return due is filed");
  }
  const i2 = f.itc;
  if (!miss("itc") && i2 && !i2.wait) {
    if (i2.n > 0) rows.push({ id: "itc", rank: 20, pill: "Money", tone: "warn", title: rupees(i2.amount) + " of input credit is in 2B but not in the books",
      sub: nOf(i2.n, "supplier bill", "supplier bills") + (i2.span ? ", " + i2.span : "") + ". Check each one and book it, or decide it.", btn: "See the " + nOf(i2.n, "bill", "bills"), go: ["itc", i2.ref], primary: true });
    else if (!(i2.rest > 0)) good.push("All the input credit in 2B is in the books");
    // the 2B months the books do not hold yet: not checked, never counted or "all good"
    if (i2.rest > 0) rows.push({ id: "itc-rest", rank: 90 + ORDER.indexOf("itc"), pill: "Not checked yet", tone: "quiet", title: TITLE.itc + ": " + nOf(i2.rest, "bill", "bills") + " not checked yet",
      sub: "Their 2B months (" + i2.restSpan + ") are not in the books read so far. They are checked once the year is read from Tally.", btn: "See the reading", go: ["tally"], unchecked: true });
    tiles.push(i2.n > 0 ? { k: "itc", label: TITLE.itc, n: rupees(i2.amount), sub: nOf(i2.n, "bill", "bills") + (i2.span ? ", " + i2.span : "") }
      : i2.rest > 0 ? { k: "itc", label: TITLE.itc, n: "Not checked yet", sub: "", unchecked: true } : { k: "itc", label: TITLE.itc, n: "₹0", sub: "Nothing left over" });
  }
  const bk = f.bank;
  if (!miss("bank") && bk) {
    if (bk.wait) tiles.push({ k: "bank", label: TITLE.bank, n: null, sub: "Counting…", wait: true });
    else {
      if (bk.notPosted > 0) rows.push({ id: "bank", rank: 30, pill: "Books", tone: "info", title: nOf(bk.notPosted, "bank line is", "bank lines are") + " not in Tally",
        sub: "In the latest statement" + (bk.name ? " (" + bk.name + ")" : "") + "." + (bk.ready > 0 ? " " + bk.ready + " already have a ledger, ready to post." : ""), btn: "Review bank lines", go: ["bank"], primary: true });
      else good.push("Every line of the latest bank statement is in Tally");
      tiles.push({ k: "bank", label: TITLE.bank, n: String(bk.notPosted || 0), sub: bk.name || "Latest statement" });
    }
  }
  const t = f.tds;
  if (!miss("tds") && t && !t.wait) {
    // (a party whose TDS was booked in an entry of its own, short of the rate: "short", TDSWatch's e.short)
    const sh = Number(t.short) || 0, what = !sh ? "missing" : sh === t.parties ? "short" : "missing or short";
    if (t.parties > 0) rows.push({ id: "tds", rank: 40, pill: "TDS", tone: "warn", title: "TDS may be " + what + " for " + nOf(t.parties, "party", "parties"),
      sub: rupees(t.amount) + " paid past the TDS limit " + (!sh ? "with no TDS entry" : sh === t.parties ? "with TDS short of the rate" : "not covered by TDS (" + sh + " short deducted)")
        + (t.part ? " in the books read so far (" + t.part + ")" : t.fy ? " in " + t.fy : "") + ".", btn: "Check " + nOf(t.parties, "party", "parties"), go: ["tds"] });
    else if (!t.part) good.push("No payment past a TDS limit without TDS");
    tiles.push({ k: "tds", label: TITLE.tds, n: t.parties > 0 ? nOf(t.parties, "party", "parties") : "None", sub: t.parties > 0 ? rupees(t.amount) + " in all" : "Nothing past a limit" });
  }
  const su = f.suspense;
  if (!miss("suspense") && su && !su.wait) {
    if (su.amount >= 1) rows.push({ id: "suspense", rank: 50, pill: "Tidy", tone: "quiet", title: rupees(su.amount) + " is sitting in Suspense",
      sub: nOf(su.ledgers || 1, "Suspense ledger carries", "Suspense ledgers carry") + " a balance. Move each entry to its proper ledger.", btn: "Clear Suspense", go: ["ledgers"] });
    else good.push("Nothing in Suspense");
  }
  // the not-checked tiles and those still being worked out, in the tiles' own order
  ORDER.filter((k) => k !== "suspense" && f[k] && f[k].missing).forEach((k) => tiles.push({ k, label: TITLE[k], n: "Not checked yet", sub: "", unchecked: true }));
  ["gst", "itc", "tds"].filter((k) => f[k] && f[k].wait).forEach((k) => tiles.push({ k, label: TITLE[k], n: null, sub: "Counting…", wait: true }));
  tiles.sort((a, c) => ORDER.indexOf(a.k) - ORDER.indexOf(c.k));
  rows.sort((a, c) => a.rank - c.rank);
  return { rows, tiles, good, need: rows.filter((r) => !r.unchecked).length, counting: ORDER.some((k) => f[k] && f[k].wait) };
}

// ---------- what the books in this browser cover
// cover: the days the entries read so far span, against the year they should span (from the FY's start, or the books'
// own first day when later). partial: the year is still being read from Tally (the cloud's count says under 100%), or the
// entries start over a month after they should: a week read first after a link (migration 265) is partial. A figure that
// needs the whole year (TDS limits, Suspense) or months the books do not hold (2B) is then "not checked yet", never "All good".
// x: {from, to: the first and last entry (yyyymmdd), fyStart (yyyymmdd), bookFrom (yyyymmdd or ""), pct (0-100 or null)}
export function coverOf(x) {
  const o = x || {}, from = String(o.from || ""), to = String(o.to || "");
  if (!from || !to) return { from: "", to: "", partial: true };
  const want = [String(o.fyStart || ""), String(o.bookFrom || "")].sort().pop(), t = (d) => Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8));
  const late = !!want && t(from) - t(want) > 31 * 864e5;
  return { from, to, partial: (o.pct != null && Number(o.pct) < 100) || late };
}
const fmt8 = (d) => { const s = String(d || ""); return s.length >= 8 ? Number(s.slice(6, 8)) + "-" + MON[Number(s.slice(4, 6)) - 1] + "-" + s.slice(0, 4) : ""; };
export const coverWords = (c) => (c && c.from ? fmt8(c.from) + " to " + fmt8(c.to) : "");

// ---------- the facts of the open client, worked out once for each version of its books (healthNow)
const tick = () => new Promise((ok) => setTimeout(ok, 0));
const failed = () => ({ missing: "error", why: "Could not be worked out just now." });
const tryOr = (fn) => { try { return fn(); } catch (e) { return failed(); } };
// a filing FinCom knows of for the GSTIN: the portal connected, or any return on record (the portal's status, a PDF, a date typed)
export function filedKnown(b, gstin) {
  const reg = gstin.slice(0, 2);
  if (typeof GSTAPI === "object" && GSTAPI.live && GSTAPI.live(gstin)) return true;
  return Object.keys(b.portalFiled || {}).some((k) => k.split("|")[0] === reg) || (b.gstVault || []).some((x) => x && !x.removed && x.reg === reg)
    || Object.keys((b.gstFiled || {})[reg] || {}).length > 0;
}
// the bank: the latest statement's counts, as the sidebar's Bank badge counts them on every drawing (cheap: not kept)
export function bankFact(co) {
  return tryOr(() => {
    const k = typeof S === "object" && S.bank && S.bank.cid === co.id ? S.bank : null;
    if (k && k.failed) return { missing: "error", why: "The bank statement could not be read: " + k.failed + ".", btn: "Try again", go: ["retry-bank"] };
    if (!k || k.loading || (k.stmts.length && k.rowsOf !== k.cur)) return { wait: true };
    if (!k.stmts.length) return { missing: "statement" };
    const c = tabCounts(k.rows), st = curStmt();
    return { notPosted: c.review + c.ready, ready: c.ready, name: st && st.bank ? String(st.bank) : "" };
  });
}
// the books' version: what the due list keys on (entries, filings, settings), the 2B months, the credit decisions
export function healthKey(co, b) {
  const sig = typeof ITCDec === "object" && ITCDec.sig ? ITCDec.sig(b) : "";
  return [co.id, typeof DueList === "object" && DueList.keyOf ? DueList.keyOf(b) : (b.vouchers || []).length, Object.keys(b.twoBs || {}).join(","),
    typeof fpHash === "function" ? fpHash(sig) : sig.length, typeof ITCF === "object" ? 1 : 0].join("|");
}
// each source a task of its own (TDS's year in steps of 2,500 entries, as the Audit works it): the page is never held
export async function healthRun(co, b, cover, live = () => true) {
  const gstins = tryOr(() => GSTR.gstins(b)), list = Array.isArray(gstins) ? gstins : [], f = {};
  try { if (DueList.warm) await DueList.warm(b); } catch (e) { /* the list works it out itself */ }
  if (!live()) return null;
  f.gst = tryOr(() => {
    if (!list.length) return { missing: "gstin" };
    if (!list.some((x) => filedKnown(b, x))) return { missing: "portal" };
    const items = DueList.forClient(co, b).filter((x) => x.kind === "gst" && !x.optional && x.status !== "filed" && list.some((y) => filedKnown(b, y) && y === x.gstin));
    return { items: items.map((x) => ({ what: x.what, per: x.per, due: x.due, status: x.status, late: x.late, left: x.left, ref: x })) };
  });
  await tick(); if (!live()) return null;
  f.itc = tryOr(() => {
    if (!list.length) return { missing: "gstin" };
    const regs = Array.from(new Set(list.map((x) => x.slice(0, 2)))).filter((r) => GST2B.all2b(r).length);
    if (!regs.length) return { missing: "2b" };
    if (typeof ITCF !== "object") return failed();
    // only the 2B months the books hold: a month before the entries read so far is not "not in the books" yet
    const m0 = cover.from.slice(0, 6), m1 = cover.to.slice(0, 6), inside = (ym) => !!ym && ym >= m0 && ym <= m1;
    let n = 0, amount = 0, ms = [], rest = [], ref = null;
    regs.forEach((reg) => ITCF.rows(reg).forEach((r) => {
      if (r.kind !== "2b" || r.fixed || r.cn || r.open === false) return;
      if (!inside(r.tm)) { rest.push(r.tm); return; }
      n++; amount += ["igst", "cgst", "sgst", "cess"].reduce((a, k) => a + (Number((r.pTax || {})[k]) || 0), 0); ms.push(r.tm);
      if (!ref || r.tm > ref.ym) ref = { reg, ym: r.tm };
    }));
    const span = (l) => { l = l.filter(Boolean).sort(); return l.length ? (l[0] === l[l.length - 1] ? GSTR.label(l[0]) : GSTR.label(l[0]) + " to " + GSTR.label(l[l.length - 1])) : ""; };
    return { n, amount, ref, span: span(ms), rest: rest.length, restSpan: span(rest) };
  });
  await tick(); if (!live()) return null;
  if (!(b.vouchers || []).length) f.tds = { missing: "books" };
  else {
    try {
      const fy = fyOf(null), it = TDSWatch.yearSteps(fy);
      let r; for (;;) { r = it.next(); if (r.done) break; await tick(); if (!live()) return null; }
      const m = (r.value || []).filter((x) => x.over && x.due >= 1);      // TDSWatch.missed's own rule, on the year worked out in steps
      f.tds = cover.partial && !m.length ? { missing: "partial", why: "Only " + coverWords(cover) + " is read from Tally so far: the TDS limits need the whole year." }
        : { parties: m.length, short: m.filter((x) => x.short).length, amount: m.reduce((a, x) => a + (Number(x.uncovered) || 0), 0), fy, part: cover.partial ? coverWords(cover) : "" };
    } catch (e) { f.tds = failed(); }
  }
  await tick(); if (!live()) return null;
  f.suspense = tryOr(() => {
    // a balance worked out from part of the year's entries is no balance: not checked until the year is read
    if (cover.partial) return { missing: "partial", why: "Only " + coverWords(cover) + " is read from Tally so far: the balances need the whole year." };
    const to = Audit.today(), bal = Audit.balances(Audit.fyStart(to), to);
    if (!bal.ok) return { missing: "balances" };
    const sus = Audit.suspense(bal.at(to));
    return { amount: sus.reduce((a, [, v]) => a + Math.abs(v), 0), ledgers: sus.length };
  });
  return f;
}
// the facts for the page: worked out once a version (behind the page; null meanwhile), never again on a drawing
const RUN = { key: "", b: null, facts: null, busy: "" };
export function healthNow(co, b, cover, draw = () => {}) {
  const key = healthKey(co, b) + "|" + [cover.from, cover.to, cover.partial].join(",");
  if (RUN.b === b && RUN.key === key) return RUN.facts;
  if (RUN.busy !== key) {
    RUN.busy = key;
    const live = () => RUN.busy === key && typeof S === "object" && S.books === b;
    healthRun(co, b, cover, live).then((f) => { if (f && live()) { Object.assign(RUN, { key, b, facts: f, busy: "" }); draw(); } }, () => { if (RUN.busy === key) RUN.busy = ""; });
  }
  return RUN.b === b && RUN.facts && RUN.key.split("|")[0] === co.id ? RUN.facts : null;   // (the last version's while the new one is worked out)
}
export const healthForget = () => Object.assign(RUN, { key: "", b: null, facts: null, busy: "" });

// one press to the screen that fixes a row
export function healthGo(go) {
  const [k, ref] = go || [];
  const purch = (tab, r) => (typeof window.purchGo === "function" ? window.purchGo(tab, null, r && r.ym, r && r.reg) : goClient("books:gst"));
  if (k === "gst-return" && ref) return DueList.open(ref);
  if (k === "gst-page") return goClient("books:gst");
  if (k === "itc") return purch("reco", ref);
  if (k === "2b-page") return purch("2b", null);
  if (k === "bank") return goClient("bank");
  if (k === "tds") return goClient("books:audit");
  if (k === "ledgers") return goClient("books:ledgers");
  if (k === "from-tally") return goClient("books:import");
  if (k === "tally") { S.tallyFocus = ""; return navHome("tally"); }
  if (k === "retry-bank") return healthBank(S.coId, true);
}

// the client's latest bank statement read as Bank reads it (loadBank, quiet); never while a posting runs (it would read
// another client's statement in the middle of it: asked again on the next drawing). A failure is said, with Try again
export function healthBank(cid, again) {
  if (!cid || typeof loadBank !== "function" || (typeof PostRun === "object" && PostRun.busy())) return;
  if (!again && S.bank && S.bank.cid === cid) return;
  Promise.resolve(loadBank(cid, true)).then(() => render(), (e) => { if (S.bank && S.bank.cid === cid) S.bank.failed = String((e && e.message) || e).replace(/[.\s]+$/, ""); render(); });
  render();
}

// open a client's health check (from the link page, the client's Overview, Getting started, a message)
export function goHealth(cid) {
  if (!cid || typeof S !== "object" || !S.companies || !S.companies[cid]) return Promise.resolve();
  return Promise.resolve(openCompany(cid)).then(() => { if (S.coId !== cid) return; S.tab = "health"; S.step = null; render(); window.scrollTo(0, 0); });
}
if (typeof window === "object") window.goHealth = goHealth;
