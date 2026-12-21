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
// healthOf(facts) lays them out (pure: tests/health_test.mjs); healthFacts(co) reads them for the open client.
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
  tds: { books: ["The books are not in from Tally yet.", "Open Tally", "tally"] },
  suspense: { balances: ["The ledger balances are not read from Tally yet.", "Open From Tally", "from-tally"] },
};
const TITLE = { gst: "GST returns", itc: "Input credit in 2B, not in books", bank: "Bank lines not posted", tds: "TDS to check", suspense: "Suspense" };
const ORDER = ["gst", "itc", "bank", "tds", "suspense"];

// facts: {gst, itc, bank, tds, suspense}, each {missing: why} | {wait: true} | its figures (healthFacts below).
// -> {rows: what needs you, most urgent first (the not-checked ones last), tiles, good: "All good" lines, need: the count}
export function healthOf(facts) {
  const f = facts || {}, rows = [], good = [], tiles = [];
  const miss = (k) => { const x = f[k]; if (!x || !x.missing) return false; const w = (NOT_CHECKED[k] || {})[x.missing] || [x.why || "Could not be checked just now.", "", ""];
    rows.push({ id: k + "-unchecked", rank: 90 + ORDER.indexOf(k), pill: "Not checked yet", tone: "quiet", title: TITLE[k] + ": not checked yet", sub: x.why || w[0], btn: w[1], go: [w[2]], unchecked: true }); return true; };
  // GST: each return not filed, overdue (the longest overdue first) then due within the week
  const g = f.gst;
  if (!miss("gst") && g && !g.wait) {
    const items = (g.items || []).filter((x) => x.status === "overdue" || (x.status === "due" && Number(x.left) <= 7));
    items.sort((a, c) => (a.status === c.status ? 0 : a.status === "overdue" ? -1 : 1) || (a.status === "overdue" ? Number(c.late) - Number(a.late) : Number(a.left) - Number(c.left)));
    items.forEach((x, i) => rows.push({ id: "gst-" + i, rank: x.status === "overdue" ? 0 : 10, pill: (x.status === "overdue" ? "Was due " : "Due ") + dm(x.due), tone: x.status === "overdue" ? "bad" : "warn",
      title: x.what + " for " + x.per + " is not filed", sub: x.status === "overdue" ? nOf(Number(x.late) || 0, "day", "days") + " past its due date." : x.left > 0 ? "Due in " + nOf(Number(x.left), "day", "days") + "." : "Due today.",
      btn: "Review " + x.what, go: ["gst-return", x.ref], primary: true }));
    const over = items.filter((x) => x.status === "overdue");
    tiles.push({ k: "gst", label: TITLE.gst, n: over.length ? over.length + " not filed" : "All filed", sub: over.length ? over[0].what + " " + over[0].per : items.length ? nOf(items.length, "due this week", "due this week") : "Every return due is filed" });
    if (!items.length) good.push("Every GST return due is filed");
  }
  const i2 = f.itc;
  if (!miss("itc") && i2 && !i2.wait) {
    if (i2.n > 0) rows.push({ id: "itc", rank: 20, pill: "Money", tone: "warn", title: rupees(i2.amount) + " of input credit is in 2B but not in the books",
      sub: nOf(i2.n, "supplier bill", "supplier bills") + (i2.span ? ", " + i2.span : "") + ". Check each one and book it, or decide it.", btn: "See the " + nOf(i2.n, "bill", "bills"), go: ["itc", i2.ref], primary: true });
    else good.push("All the input credit in 2B is in the books");
    tiles.push({ k: "itc", label: TITLE.itc, n: i2.n > 0 ? rupees(i2.amount) : "₹0", sub: i2.n > 0 ? nOf(i2.n, "bill", "bills") + (i2.span ? ", " + i2.span : "") : "Nothing left over" });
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
    if (t.parties > 0) rows.push({ id: "tds", rank: 40, pill: "TDS", tone: "warn", title: "TDS may be missing for " + nOf(t.parties, "party", "parties"),
      sub: rupees(t.amount) + " paid past the TDS limit with no TDS entry" + (t.fy ? " in " + t.fy : "") + ".", btn: "Check " + nOf(t.parties, "party", "parties"), go: ["tds"] });
    else good.push("No payment past a TDS limit without TDS");
    tiles.push({ k: "tds", label: TITLE.tds, n: t.parties > 0 ? nOf(t.parties, "party", "parties") : "None", sub: t.parties > 0 ? rupees(t.amount) + " in all" : "Nothing past a limit" });
  }
  const su = f.suspense;
  if (!miss("suspense") && su && !su.wait) {
    if (su.amount >= 1) rows.push({ id: "suspense", rank: 50, pill: "Tidy", tone: "quiet", title: rupees(su.amount) + " is sitting in Suspense",
      sub: nOf(su.ledgers || 1, "Suspense ledger carries", "Suspense ledgers carry") + " a balance. Move each entry to its proper ledger.", btn: "Clear Suspense", go: ["ledgers"] });
    else good.push("Nothing in Suspense");
  }
  // the not-checked tiles, in the tiles' own order
  ORDER.filter((k) => k !== "suspense" && f[k] && f[k].missing).forEach((k) => tiles.push({ k, label: TITLE[k], n: "Not checked yet", sub: "", unchecked: true }));
  tiles.sort((a, c) => ORDER.indexOf(a.k) - ORDER.indexOf(c.k));
  rows.sort((a, c) => a.rank - c.rank);
  return { rows, tiles, good, need: rows.filter((r) => !r.unchecked).length };
}

// ---------- the facts of the open client (S.books is its books; S.bank its bank, once read)
const tryOr = (fn) => { try { return fn(); } catch (e) { return { missing: "error", why: "Could not be worked out just now." }; } };
// a filing FinCom knows of for the GSTIN: the portal connected, or any return on record (the portal's status, a PDF, a date typed)
export function filedKnown(b, gstin) {
  const reg = gstin.slice(0, 2);
  if (typeof GSTAPI === "object" && GSTAPI.live && GSTAPI.live(gstin)) return true;
  return Object.keys(b.portalFiled || {}).some((k) => k.split("|")[0] === reg) || (b.gstVault || []).some((x) => x && !x.removed && x.reg === reg)
    || Object.keys((b.gstFiled || {})[reg] || {}).length > 0;
}
export function healthFacts(co) {
  const b = typeof S === "object" && S.books && S.books.cid === co.id ? S.books : null;
  if (!b) return null;
  const gstins = tryOr(() => GSTR.gstins(b)), list = Array.isArray(gstins) ? gstins : [];
  const gst = tryOr(() => {
    if (!list.length) return { missing: "gstin" };
    if (!list.some((x) => filedKnown(b, x))) return { missing: "portal" };
    const items = DueList.forClient(co, b).filter((x) => x.kind === "gst" && !x.optional && x.status !== "filed" && list.some((y) => filedKnown(b, y) && y === x.gstin));
    return { items: items.map((x) => ({ what: x.what, per: x.per, due: x.due, status: x.status, late: x.late, left: x.left, ref: x })) };
  });
  const itc = tryOr(() => {
    if (!list.length) return { missing: "gstin" };
    const regs = Array.from(new Set(list.map((x) => x.slice(0, 2)))).filter((r) => GST2B.all2b(r).length);
    if (!regs.length) return { missing: "2b" };
    if (typeof ITCF !== "object") return { wait: true };
    let n = 0, amount = 0, ms = [], ref = null;
    regs.forEach((reg) => ITCF.rows(reg).forEach((r) => {
      if (r.kind !== "2b" || r.fixed || r.cn || r.open === false) return;
      n++; amount += ["igst", "cgst", "sgst", "cess"].reduce((a, k) => a + (Number((r.pTax || {})[k]) || 0), 0); ms.push(r.tm);
      if (!ref || r.tm > ref.ym) ref = { reg, ym: r.tm };
    }));
    ms = ms.filter(Boolean).sort();
    const lab = (ym) => GSTR.label(ym);
    return { n, amount, ref, span: ms.length ? (ms[0] === ms[ms.length - 1] ? lab(ms[0]) : lab(ms[0]) + " to " + lab(ms[ms.length - 1])) : "" };
  });
  const bank = tryOr(() => {
    const k = S.bank && S.bank.cid === co.id ? S.bank : null;
    if (!k || k.loading || (k.stmts.length && k.rowsOf !== k.cur)) return { wait: true };
    if (!k.stmts.length) return { missing: "statement" };
    const c = tabCounts(k.rows), st = curStmt();
    return { notPosted: c.review + c.ready, ready: c.ready, name: st && st.bank ? String(st.bank) : "" };
  });
  const tds = tryOr(() => {
    if (!(b.vouchers || []).length) return { missing: "books" };
    const fy = fyOf(null), m = TDSWatch.missed(fy);
    return { parties: m.length, amount: m.reduce((a, x) => a + (Number(x.uncovered) || 0), 0), fy };
  });
  const suspense = tryOr(() => {
    const to = Audit.today(), bal = Audit.balances(Audit.fyStart(to), to);
    if (!bal.ok) return { missing: "balances" };
    const sus = Audit.suspense(bal.at(to));
    return { amount: sus.reduce((a, [, v]) => a + Math.abs(v), 0), ledgers: sus.length };
  });
  return { gst, itc, bank, tds, suspense };
}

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
}

// open a client's health check (from the link page, the client's Overview, Getting started, a message)
export function goHealth(cid) {
  if (!cid || typeof S !== "object" || !S.companies || !S.companies[cid]) return Promise.resolve();
  return Promise.resolve(openCompany(cid)).then(() => { if (S.coId !== cid) return; S.tab = "health"; S.step = null; render(); window.scrollTo(0, 0); });
}
if (typeof window === "object") window.goHealth = goHealth;
