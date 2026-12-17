// node tests/run_card_read.js — credit card statements (src/js/96-bank-card.js), with made-up statements only
// (tests/card_fixtures.js: HDFC, ICICI and SBI Card style layouts, a savings statement with a linked card box, a sheet).
// The app's own functions, read by name from the built one-file site (site-test/index.html), run in a Node context with
// the card file put on them as the React app puts it; the PDF is a list of placed words handed over through a stub of pdf.js.
//   1. recognition: the three card statements are recognised from their own title marks; the savings statement with a
//      linked credit card box is not, nor are bank statements; nothing without the card's number
//   2. reading: each card line with its date, description, amount and side (Dr unmarked, "Cr", "CR", "C"/"D"); no running
//      balance; the foreign amount kept in words and the rupee amount taken; reward points, serial numbers ignored; the
//      statement's period, total due, minimum due, due date, credit limit read as its figures, not as lines
//   3. a bank statement reads exactly as before through readStatement (same lines, dates, amounts, balances, method)
//   4. direction and vouchers: a charge is the expense Dr and the card (a liability) Cr, a Journal; a refund the card Dr
//      and the party Cr; the payment from the bank the card Dr and the bank Cr, a Payment, with the bank's allocation on
//      the bank; a cash withdrawal on the card a Receipt; every voucher adds up; a card kept under Bank OD A/c is posted
//      as a bank (the bank code's own voucher)
//   5. fees, GST on fees, finance charges, late fees, EMI, cashback and the payment of the card: each its kind and a
//      sensible ledger of the client's; a bank line paying the card suggested to the card's ledger
//   6. fingerprints without a balance: account + date + amount + side + description + occurrence; an overlapping second
//      statement adds only its new lines; two same lines of one day both kept
//   7. the payment of the card posted from one side is never posted from the other
const fs = require("fs"), vm = require("vm"), path = require("path");
const F = require("./card_fixtures.js");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const CARD = fs.readFileSync(path.join(__dirname, "..", "src", "js", "96-bank-card.js"), "utf8");
const NAMES = ["namesDecode", "namesBreaks", "namesClean", "ledNm", "NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "PLUS_TOKEN", "plusAmounts", "linesOut", "parseByLines", "checkBalances", "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader",
  "assignColumn", "overlapOf", "NUMERIC_COLS", "joinCell", "joinDateYear", "joinWrappedDates", "scoreParse", "bankAmtOkValid", "sheetAsPages", "joinOcrWords", "findHeader",
  "xesc", "toTallyDate", "fpHash", "bankNewRows", "decodeNarr", "NARR_STRIP", "IFSC_RE", "bankVoucherXml", "OWN_BANK", "BANK_GROUPS", "bankSalaryCc", "bankAccIs"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
// the client: a bank account, cards, the Tally ledgers (made up)
const LEDGERS = [["Demo Bank A/c", "Bank Accounts"], ["HDFC Credit Card 1234", "Current Liabilities"], ["ICICI Card 5678", "Current Liabilities"], ["SBI Card OD 9012", "Bank OD A/c"], ["Cash", "Cash-in-Hand"],
  ["Bank Charges", "Indirect Expenses"], ["Credit Card Charges", "Indirect Expenses"], ["Input IGST", "Duties & Taxes"], ["Finance Charges", "Indirect Expenses"], ["Late Payment Fees", "Indirect Expenses"],
  ["Cashback Received", "Indirect Incomes"], ["Card EMI Loan", "Loans (Liability)"], ["Computer Expenses", "Indirect Expenses"], ["Amazon Pay India", "Sundry Creditors"], ["Staff Welfare", "Indirect Expenses"]].map(([name, group]) => ({name, group}));
function load(withCard){
  const box = {pdf: null}, missing = [];
  const known = new Map(LEDGERS.map(l => [l.name.toLowerCase(), l]));
  known.norm = new Map(LEDGERS.map(l => [l.name.toLowerCase().replace(/[^a-z0-9]/g, ""), l]));
  const choices = {};
  const co = {id: "c1", name: "Sample Traders Pvt Ltd", billwise: false, bankAccounts: [{id: "ba1", bank: "Demo Bank", last4: "4321", acct: "50100123454321", ifsc: "DEMO0001234"}]};
  const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, parseInt, setTimeout, clearTimeout, Uint8Array, ArrayBuffer,
    window: {addEventListener(){}, pdfjsLib: {}}, toast(){ ctx.__toasts.push(arguments[0]); }, __toasts: [], render(){}, ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false, bankErr: e => String(e && e.code || e),
    bankOv: async () => {}, parseScannedStatement: async () => { throw {code: "ocr_off"}; }, upStep: undefined,
    openPdfDoc: async () => ({numPages: box.pdf.length, getPage: async n => ({getTextContent: async () => ({items: box.pdf[n - 1].items.map(it => ({str: it.s, transform: [it.h || 8, 0, 0, it.h || 8, it.x, it.y], width: it.w}))})})}),
    gridsFromSheet: async f => [String(await f.text()).trim().split("\n").map(l => { const out = []; let cur = "", q = false; for (const ch of l){ if (ch === '"') q = !q; else if (ch === "," && !q){ out.push(cur); cur = ""; } else cur += ch; } out.push(cur); return out; })],
    S: {coId: "c1", cardTab: false, bank: null}, CO: () => co, Store: {saveCompany(){}}, saveBank(){}, bankFlush(){},
    knownLedgers: () => known, exactLedger: n => { if (!n) return null; const l = known.get(String(n).trim().toLowerCase()) || known.norm.get(String(n).toLowerCase().replace(/[^a-z0-9]/g, "")); return l ? l.name : null; },
    ledgerInfo: n => known.get(String(n || "").trim().toLowerCase()) || null, tallyLedgerName: n => n, remoteIdFor: () => "",
    choiceGet: (c, k) => choices[k] || null, choiceGuess: (c, k, v) => { if (v) choices[k] = {value: v, state: "guessed"}; else delete choices[k]; return true; }, choiceWho: () => "tester",
    createLedger: (name, group) => { const lc = name.toLowerCase(); if (known.has(lc)) return false; const l = {name, group, pending: true}; known.set(lc, l); known.norm.set(lc.replace(/[^a-z0-9]/g, ""), l); ctx.__made.push(l); return true; }, __made: [],
    stdLedger: (c, k) => ({charges: "Bank Charges"}[k] || null), bankSalesOf: () => [], bankSalesAlloc: () => [], fmtDateTime: d => String(d)};
  ctx.globalThis = ctx; vm.createContext(ctx);
  const parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  // the bank engine's statement state for the card code (B(): the client's statements and the one open)
  ctx.B = () => ctx.__b; ctx.curStmt = () => (ctx.__b.stmts || []).find(x => x.id === ctx.__b.cur) || null; ctx.accountFor = st => co.bankAccounts.find(a => a.id === st.acctId) || {};
  ctx.__b = {cid: "c1", stmts: [], rows: [], cur: null};
  // the bank code's own answers the card code wraps
  // (as src/js/21 vtypeFor: any account's ledger is a bank's, a Contra)
  ctx.vtypeFor = (row, ledger) => { const k = ctx.ledgerInfo(ledger); return (k && /cash-in-hand|bank accounts|bank od/i.test(k.group)) || co.bankAccounts.some(a => a.ledger && a.ledger === ledger) ? "Contra" : row.debit ? "Payment" : "Receipt"; };
  ctx.patternFor = () => null; ctx.learnRows = () => ({}); ctx.postBankToTally = (ids) => { ctx.__pbIds = ids; return Promise.resolve("orig"); }; ctx.bankSendWhy = () => "";
  ctx.exportBankXml = (ids) => { ctx.__xml = "file"; ctx.__xmlIds = ids || null; return Promise.resolve(); };
  // (the Bank page's question, answered Cancel: the asked lines left out)
  ctx.bankGoneAsk = async (b, ids) => { ctx.__asked = (ctx.__asked || 0) + 1; const pick = b.rows.filter(r => r.state === "ready" && r.goneSent && !r.goneSent.ok); return b.rows.filter(r => r.state === "ready" && !pick.includes(r)).map(r => r.id); };
  ctx.fpHash = s => ctx.__x.fpHash(s);
  ctx.__db = {}; ctx.BankDB = {get: async k => ctx.__db[k]};
  ctx.bankUntag = (b, r) => { const t = b.postedTags; if (t) delete t[ctx.__x.fpHash(r.fp || r.id)]; };
  const orig = ctx.readStatement;
  if (withCard) vm.runInContext(CARD, ctx);
  const read = async (pages, name) => {
    box.pdf = JSON.parse(JSON.stringify(pages));
    try {
      const p = await ctx.readStatement({name: name || "made-up.pdf", size: 1000, type: "application/pdf", arrayBuffer: async () => new ArrayBuffer(8)});
      const rows = p.rows.map(r => Object.assign({}, r)), meta = JSON.parse(JSON.stringify(p.meta)), chk = ctx.__x.checkBalances(rows, meta);
      return {rows, meta, method: p.method, chk};
    } catch (e){ return {error: String(e && (e.code || e.message) || e)}; }
  };
  const readCsv = async (text, name) => { const p = await ctx.readStatement({name, size: text.length, type: "text/csv", text: async () => text}); return p; };
  return {ctx, X: ctx.__x, read, readCsv, co, choices, orig, missing};
}
(async () => {
  const C = load(true), B0 = load(false), X = C.ctx;
  ok(!C.missing.length, "the app's functions are all there (" + C.missing.join(", ") + ")");
  const lines = name => X.cardLinesOf(F.items(name)).map(l => l.t);

  console.log("1. recognition");
  for (const n of ["hdfc", "icici", "sbi"]){ const d = X.cardDecide(lines(n), [], false); ok(d && d.how === "title" && d.last4, n + ": recognised from its title, number and figures (" + (d && d.marks.join(",")) + ", card ··" + (d && d.last4) + ")"); }
  ok(!X.cardDecide(lines("savings"), [], false), "the savings statement with a linked credit card box (its number, total due, due date, a sentence about the card statement) is not a card statement");
  ok(!X.cardDecide(lines("savings"), [{last4: "4321", kind: "card"}], true), "not even when its card number is a card of the client, nor uploaded in Purchase › Credit cards: its table has withdrawals, deposits and a balance");
  const noNum = lines("hdfc").map(t => t.replace(/4567 XXXX XXXX 1234/, ""));
  ok(!X.cardDecide(noNum, [], true), "a card statement without its card number is not read as one (which card it is cannot be told)");
  const sentence = lines("hdfc").map(t => /Credit Card Statement/.test(t) ? "Thank you for using your Credit Card Statement facility" : t);
  ok(!X.cardDecide(sentence, [], false), "a sentence that mentions a credit card statement is not its title");
  ok(X.cardDecide(sentence, [{last4: "1234", kind: "card"}], false).how === "known", "a statement of a card the client has confirmed is read as the card's, with or without its title");
  ok(!X.cardDecide(lines("hdfc"), [{last4: "1234", kind: "bank"}], false), "an account a person said is a bank account is never read as a card");

  // (H1) a savings statement naming a card it pays, its heading "Date Particulars Chq No Amount Dr/Cr Balance"
  const billpay = ["Demo Bank", "Statement of Account", "Account No 60200987657788", "Date  Particulars  Chq No  Amount  Dr/Cr  Balance",
    "02/10/2026  CC BILLPAY 4375XXXXXXXX1234  12,000.00  Dr  88,000.00", "05/10/2026  NEFT CR SAMPLE CO  5,000.00  Cr  93,000.00", "09/10/2026  UPI CAFE  120.00  Dr  92,880.00", "Total Amount Due on your card 12,000.00", "Payment Due Date 05/11/2026"];
  ok(!X.cardDecide(billpay, [{last4: "1234", kind: "card"}], true), "(H1) a savings statement paying a card (CC BILLPAY 4375XXXXXXXX1234, a due date and total due mentioned) with a Dr/Cr + Balance heading: not a card, not even in Credit cards nor for the confirmed card");
  const split = billpay.map(l => l === "Date  Particulars  Chq No  Amount  Dr/Cr  Balance" ? "Date  Particulars  Chq No  Amount  Dr/Cr" : l).flatMap(l => l === "Date  Particulars  Chq No  Amount  Dr/Cr" ? [l, "Balance"] : [l]);
  ok(!X.cardDecide(split, [{last4: "1234", kind: "card"}], true), "(H1) the same with its heading split over two lines: not a card");
  const nohead = billpay.filter(l => !/Particulars/.test(l)).concat(["Credit Limit 10,000.00"]);
  const dn = X.cardDecide(nohead, [{last4: "1234", kind: "card"}], true);
  ok(dn && X.cardParse(nohead.map(t => ({t})), null, dn).rows.length === 0, "(H1) with no heading at all: its lines carry an amount and a running balance, so no card reading is made (the bank readers read it)");
  ok(!X.cardDecide(["Statement", "Card No : XXXX XXXX XXXX 1234", "16/09/2026  AMAZON  1,234.56"], [], true), "in Credit cards, a file with only a card number is not read as a card (title or two figures needed)");
  console.log("2. reading");
  const h = await C.read(F.items("hdfc"), "hdfc.pdf");
  ok(h.method === "Card statement reader" && h.rows.length === 10, "HDFC style: 10 lines read by the card reader (" + h.method + ", " + (h.rows || []).length + ")");
  const by = (r, d) => r.rows.find(x => x.narr.startsWith(d));
  ok(by(h, "AMAZON PAY INDIA") && by(h, "AMAZON PAY INDIA").debit === 1234.56 && by(h, "AMAZON PAY INDIA").credit === 0 && by(h, "AMAZON PAY INDIA").date === "2026-09-16", "a charge, unmarked, is a debit of the card: 1,234.56 on 16-Sep (reward points left out of the description: " + JSON.stringify(by(h, "AMAZON PAY INDIA").narr) + ")");
  ok(by(h, "NEFT PAYMENT RECEIVED").credit === 5000 && by(h, "REFUND AMAZON").credit === 300, "Cr lines are credits: the payment 5,000 and the refund 300");
  const aws = by(h, "AWS SERVICES");
  ok(aws.debit === 10212.4 && aws.fx === "USD 120.00" && aws.narr === "AWS SERVICES SEATTLE", "a foreign charge: the rupee amount 10,212.40 taken, USD 120.00 kept in words (" + JSON.stringify([aws.narr, aws.fx]) + ")");
  ok(h.rows.every(r => r.balance === null) && h.chk.bad === 0, "no running balance, and no line held for one");
  const hc = h.meta.card;
  ok(hc.due === 14570.4 && hc.min === 730 && hc.dueDate === "2026-11-04" && hc.stDate === "2026-10-15" && hc.limit === 200000 && hc.prev === 5000, "the figures read, not as lines: due 14,570.40, minimum 730, due 04-Nov, statement 15-Oct, limit 2,00,000, previous 5,000 (" + JSON.stringify(hc) + ")");
  ok(h.meta.from === "2026-09-16" && h.meta.to === "2026-10-15" && hc.sumOk === true && hc.issuer === "HDFC Bank" && h.meta.acct.endsWith("1234"), "the period 16-Sep to 15-Oct; previous + charges − credits = total due; HDFC Bank card ··1234");
  ok(!h.rows.some(r => /reward|total|minimum|limit|statement/i.test(r.narr)), "no summary or reward points line read as a line");
  const ic = await C.read(F.items("icici"), "icici.pdf");
  ok(ic.rows.length === 10 && ic.meta.card.issuer === "ICICI Bank" && ic.meta.acct.endsWith("5678"), "ICICI style: 10 lines, ICICI Bank card ··5678 (" + ic.rows.length + ")");
  const zoom = by(ic, "ZOOM.US");
  ok(zoom && zoom.debit === 1365.22 && zoom.fx === "USD 15.99" && zoom.narr === "ZOOM.US SAN JOSE US", "the serial number and reward points left out, the foreign amount column kept apart (" + JSON.stringify(zoom) + ")");
  ok(by(ic, "BBPS PAYMENT").credit === 10000 && by(ic, "EMI CONVERSION").credit === 24000 && by(ic, "EMI PRINCIPAL").debit === 8000, "CR lines are credits; EMI principal a charge");
  ok(ic.meta.from === "2026-09-20" && ic.meta.to === "2026-10-19" && ic.meta.card.due === 24013.82 && ic.meta.card.min === 1210 && ic.meta.card.dueDate === "2026-11-08" && ic.meta.card.limit === 300000, "the period written month first, the figures on their labels' lines (" + JSON.stringify([ic.meta.from, ic.meta.to, ic.meta.card]) + ")");
  ok(ic.rows.filter(r => r.narr === "SAME CAFE PUNE").length === 2, "two same lines of one day are both read");
  const sb = await C.read(F.items("sbi"), "sbi.pdf");
  ok(sb.rows.length === 7 && sb.meta.card.issuer === "SBI Card" && sb.meta.acct.endsWith("9012"), "SBI Card style: 7 lines, SBI Card ··9012 (" + sb.rows.length + ")");
  ok(by(sb, "FLIPKART").debit === 2499 && by(sb, "PAYMENT RECEIVED").credit === 4000 && by(sb, "FUEL SURCHARGE WAIVER").credit === 30 && by(sb, "CASHBACK").credit === 150 && by(sb, "FLIPKART").date === "2026-09-13", "D and C: charges and credits; '13 Sep 26' read as 13-Sep-2026");
  ok(sb.meta.card.due === 4319 && sb.meta.card.min === 220 && sb.meta.card.dueDate === "2026-11-01" && sb.meta.card.limit === 150000 && sb.meta.to === "2026-10-12", "its figures (" + JSON.stringify(sb.meta.card) + ")");
  // (the sheet without its due date: only the title-free number and total due)
  const weak = F.CSV.hdfccsv.replace(/HDFC Bank Credit Card Statement,,,\n/, "").replace(/Payment Due Date,[^\n]*\n/, "");
  const csv = await C.readCsv(weak, "card.csv").catch(e => ({method: "the bank readers (" + (e && e.code || e) + ")"}));
  ok(csv.method !== "Card statement reader", "a card sheet with only its number and total due is not taken as a card on its own (" + csv.method + ")");
  C.co.bankAccounts.push({id: "bc1", bank: "HDFC Bank", last4: "1234", acct: "XXXXXXXXXXXX1234", kind: "card"});
  const csvK = await C.readCsv(weak, "card.csv").catch(e => ({method: "the bank readers (" + (e && e.code || e) + ")"}));
  ok(csvK.method !== "Card statement reader", "(M1) nor as the confirmed card's: its number and one figure are not enough (" + csvK.method + ")");
  const csv2 = await C.readCsv(F.CSV.hdfccsv, "card.csv");
  ok(csv2.method === "Card statement reader" && csv2.rows.length === 5 && csv2.rows[2].credit === 14570.4 && csv2.rows[3].debit === 2350, "once the client's card ··1234 is confirmed, its sheet is read by its columns (Dr/Cr): 5 lines (" + csv2.rows.length + ")");
  ok(csv2.meta.from === "2026-10-16" && csv2.meta.to === "2026-11-15", "its period read");

  console.log("3. bank statements read exactly as before");
  const sv = await C.read(F.items("savings"), "savings.pdf"), sv0 = await B0.read(F.items("savings"), "savings.pdf");
  ok(!sv.error && sv.method !== "Card statement reader" && sv.rows.length === 5, "the savings statement is read by the bank readers: " + sv.method + ", " + (sv.rows || []).length + " lines");
  ok(JSON.stringify(sv) === JSON.stringify(sv0), "exactly as without the card code (lines, dates, amounts, balances, method, checks)");
  for (const tab of [false, true]){ C.ctx.S.cardTab = tab; const bp = await C.read(F.items("billpay"), "cur.pdf"), bp0 = await B0.read(F.items("billpay"), "cur.pdf");
    ok(JSON.stringify(bp) === JSON.stringify(bp0) && bp.method !== "Card statement reader", "(H1) the current account statement paying a card reads exactly as before" + (tab ? ", in Credit cards too" : "") + " (" + bp.method + ", " + (bp.rows || []).length + " lines)"); }
  C.ctx.S.cardTab = false;
  // (re-review #2) page 1 a summary with the linked card (the client's confirmed card ··1234), page 2 the bank's table:
  // judged on all its pages; with no heading, its 0.00 columns and balances tell
  for (const n of ["savings2", "savings2nohead"]) for (const tab of [false, true]){ C.ctx.S.cardTab = tab;
    const g = await C.read(F.items(n), n + ".pdf"), g0 = await B0.read(F.items(n), n + ".pdf");
    ok(g.method !== "Card statement reader" && JSON.stringify(g) === JSON.stringify(g0), "(#2) " + n + (tab ? " in Credit cards" : " on the Bank page") + ": a two-page savings statement whose first page names the card is read as before, never as a card (" + (g.method || g.error) + ")"); }
  C.ctx.S.cardTab = false;
  // (third review, the reviewer's probe2.js) real card statements read as cards, a bank's page 2 never
  {
    const mk = rows => ({w: 595, items: [].concat(...rows.map(([y, cells]) => cells.map(([x, t]) => ({s: t, x, y: 842 - y, w: t.length * 4.6, h: 8}))))});
    const p1 = mk([[40, [[40, "Demo Bank Consolidated Account Statement"]]], [60, [[40, "Account No 50100123454321"]]], [80, [[40, "Your linked credit card 4375 XXXX XXXX 1234"]]], [100, [[40, "Total Amount Due"], [200, "12,000.00"]]], [120, [[40, "Payment Due Date"], [200, "05/11/2026"]]]]);
    const p2z = mk([[40, [[40, "Date"], [100, "Narration"], [300, "Withdrawal"], [380, "Deposit"], [460, "Balance"]]], [60, [[40, "01/10/2026"], [100, "UPI CAFE COFFEE"], [300, "120.00"], [380, "0.00"], [460, "99,880.00"]]],
      [80, [[40, "02/10/2026"], [100, "NEFT FROM SAMPLE CO"], [300, "0.00"], [380, "5,000.00"], [460, "1,04,880.00"]]], [100, [[40, "03/10/2026"], [100, "CC BILLPAY CARD"], [300, "12,000.00"], [380, "0.00"], [460, "92,880.00"]]]]);
    const p2one = mk([[60, [[40, "01/10/2026"], [100, "UPI CAFE COFFEE"], [300, "120.00"], [380, "0.00"], [460, "99,880.00"]]]]);
    for (const tab of [false, true]){ C.ctx.S.cardTab = tab;
      for (const [n, pages] of [["zero columns", [p1, p2z]], ["one line with a 0.00", [p1, p2one]]]){ const r = await C.read(pages, "sav.pdf");
        ok(r.method !== "Card statement reader", "(#2) a savings statement (page 1 the linked card ··1234, page 2 " + n + ")" + (tab ? " in Credit cards" : "") + ": not a card (" + (r.method || r.error) + ")"); } }
    C.ctx.S.cardTab = false;
    const head = [[40, [[40, "HDFC Bank Credit Card Statement"]]], [60, [[40, "Card No : 4567 XXXX XXXX 1234"]]], [80, [[40, "Total Dues 25,000.00"], [300, "Minimum Amount Due 1,250.00"]]], [100, [[40, "Payment Due Date 04/11/2026"], [300, "Credit Limit 2,00,000.00"]]], [120, [[40, "Date"], [110, "Transaction Description"], [480, "Amount (in Rs.)"]]]];
    const card = async (n, pages, want) => { const r = await C.read(pages, n + ".pdf"), got = (r.rows || []).map(x => [x.narr, x.debit, x.credit]);
      ok(r.method === "Card statement reader" && JSON.stringify(got) === JSON.stringify(want), "(#1/#2) " + n + ": read as the card statement it is (" + (r.method || r.error) + " " + JSON.stringify(got) + ")"); return r; };
    const r1 = await card("a foreign amount with its code after it", [mk(head.concat([[140, [[40, "16/09/2026"], [110, "AWS SERVICES SEATTLE"], [330, "120.00 USD"], [480, "10,212.40"]]], [154, [[40, "17/09/2026"], [110, "GOOGLE ADS"], [330, "300.00 USD"], [480, "25,500.00"]]], [168, [[40, "18/09/2026"], [110, "SWIGGY"], [480, "450.00"]]], [182, [[40, "19/09/2026"], [110, "META ADS"], [330, "50.00 USD"], [480, "4,250.00"]]]]))],
      [["AWS SERVICES SEATTLE", 10212.4, 0], ["GOOGLE ADS", 25500, 0], ["SWIGGY", 450, 0], ["META ADS", 4250, 0]]);
    ok(r1.rows && r1.rows[0].fx === "USD 120.00", "(#2) the foreign amount kept in words (" + (r1.rows && r1.rows[0].fx) + ")");
    await card("an Intl amount column with no code", [mk(head.concat([[140, [[40, "16/09/2026"], [110, "AWS SERVICES SEATTLE"], [330, "120.00"], [480, "10,212.40"]]], [154, [[40, "17/09/2026"], [110, "GOOGLE ADS"], [330, "300.00"], [480, "25,500.00"]]], [168, [[40, "18/09/2026"], [110, "SWIGGY"], [480, "450.00"]]], [182, [[40, "19/09/2026"], [110, "ZOOM"], [330, "15.00"], [480, "1,275.00"]]]]))],
      [["AWS SERVICES SEATTLE", 10212.4, 0], ["GOOGLE ADS", 25500, 0], ["SWIGGY", 450, 0], ["ZOOM", 1275, 0]]);
    await card("EMI lines with the loan amount beside", [mk(head.concat([[140, [[40, "16/09/2026"], [110, "EMI 3/12 APPLE IPHONE PRINCIPAL"], [330, "60,000.00"], [480, "5,000.00"]]], [154, [[40, "16/09/2026"], [110, "EMI 3/12 INTEREST"], [480, "450.00"]]], [168, [[40, "18/09/2026"], [110, "SWIGGY"], [480, "450.00"]]], [182, [[40, "20/09/2026"], [110, "AMAZON"], [480, "999.00"]]]]))],
      [["EMI 3/12 APPLE IPHONE PRINCIPAL", 5000, 0], ["EMI 3/12 INTEREST", 450, 0], ["SWIGGY", 450, 0], ["AMAZON", 999, 0]]);
    await card("reward points printed with decimals", [mk(head.concat([[140, [[40, "16/09/2026"], [110, "AMAZON PAY INDIA"], [400, "12.00"], [480, "1,234.56"]]], [154, [[40, "18/09/2026"], [110, "FLIPKART"], [400, "20.00"], [480, "2,000.00"]]], [168, [[40, "19/09/2026"], [110, "SWIGGY"], [400, "4.00"], [480, "450.00"]]]]))],
      [["AMAZON PAY INDIA", 1234.56, 0], ["FLIPKART", 2000, 0], ["SWIGGY", 450, 0]]);
    const ok1 = mk(head.concat([[140, [[40, "16/09/2026"], [110, "AMAZON PAY INDIA"], [480, "1,234.56"]]], [154, [[40, "18/09/2026"], [110, "NEFT PAYMENT RECEIVED"], [480, "5,000.00 Cr"]]]]));
    const want = [["AMAZON PAY INDIA", 1234.56, 0], ["NEFT PAYMENT RECEIVED", 0, 5000]];
    await card("a page of terms after it (\"…from the date of each transaction on the unpaid balance…\")", [ok1, mk([[40, [[40, "Important Information"]]], [60, [[40, "Interest is charged from the date of each transaction on the unpaid balance if the amount is not paid in full."]]]])], want);
    await card("a reward points table after it (\"Date Opening Earned Redeemed Closing Balance\")", [ok1, mk([[40, [[40, "Reward points summary"]]], [60, [[40, "Date  Opening  Earned  Redeemed  Closing Balance"]]], [80, [[40, "Debit card and credit card transactions are listed"]]]])], want);
    await card("an EMI table after it (\"Booking Date Description Loan Amount Principal Balance\"), and (#7) no description runs onto the next page", [ok1, mk([[40, [[40, "EMI summary"]]], [60, [[40, "Booking Date  Description  Loan Amount  Principal Balance"]]]])], want);
    await card("a fee with an amount in its words", [mk(head.concat([[140, [[40, "02/10/2026"], [110, "ANNUAL FEE 1,000.00 + GST"], [480, "1,180.00"]]], [154, [[40, "03/10/2026"], [110, "SWIGGY"], [480, "450.00"]]], [168, [[40, "04/10/2026"], [110, "FLIPKART"], [480, "300.00"]]], [182, [[40, "05/10/2026"], [110, "ZOMATO"], [480, "200.00"]]]]))],
      [["ANNUAL FEE", 1180, 0], ["SWIGGY", 450, 0], ["FLIPKART", 300, 0], ["ZOMATO", 200, 0]]);
  }
  // (fourth review #1, the reviewer's probe3.js) a 0.00 on one card line never makes it a bank statement; the bank's
  // page 2 still does; a reading the statement's own sum disowns is refused
  {
    const mk = rows => ({w: 595, items: [].concat(...rows.map(([y, cells]) => cells.map(([x, t]) => ({s: t, x, y: 842 - y, w: t.length * 4.6, h: 8}))))});
    const head = [[40, [[40, "HDFC Bank Credit Card Statement"]]], [60, [[40, "Card No : 4567 XXXX XXXX 1234"]]], [80, [[40, "Total Dues 25,000.00"], [300, "Minimum Amount Due 1,250.00"]]], [100, [[40, "Payment Due Date 04/11/2026"], [300, "Credit Limit 2,00,000.00"]]], [120, [[40, "Date"], [110, "Transaction Description"], [480, "Amount (in Rs.)"]]]];
    const body = [[160, [[40, "18/09/2026"], [110, "SWIGGY"], [480, "450.00"]]], [174, [[40, "19/09/2026"], [110, "AMAZON"], [480, "999.00"]]], [188, [[40, "20/09/2026"], [110, "FLIPKART"], [480, "1,500.00"]]]];
    const tail = [["SWIGGY", 450, 0], ["AMAZON", 999, 0], ["FLIPKART", 1500, 0]];
    for (const [n, cells, first] of [["a no-cost EMI (5,000.00 · 0.00 · 5,000.00)", [[110, "EMI 3/12 APPLE IPHONE"], [300, "5,000.00"], [380, "0.00"], [480, "5,000.00"]], ["EMI 3/12 APPLE IPHONE", 5000, 0]],
      ["a foreign column showing 0.00", [[110, "AWS SEATTLE"], [300, "120.00"], [380, "0.00"], [480, "10,212.40"]], ["AWS SEATTLE", 10212.4, 0]],
      ["a GST split 0.00 0.00 180.00", [[110, "ANNUAL FEE GST"], [300, "0.00"], [380, "0.00"], [480, "180.00"]], ["ANNUAL FEE GST", 180, 0]],
      ["a points column showing 0.00", [[110, "AMAZON PAY"], [300, "0.00"], [380, "12.00"], [480, "1,234.56"]], ["AMAZON PAY", 1234.56, 0]]]){
      const r = await C.read([mk(head.concat([[140, [[40, "16/09/2026"]].concat(cells)]]).concat(body))], "z.pdf"), got = (r.rows || []).map(x => [x.narr, x.debit, x.credit]);
      ok(r.method === "Card statement reader" && JSON.stringify(got) === JSON.stringify([first].concat(tail)), "(fourth #1) a card line with " + n + ": still the card statement, every line right (" + (r.method || r.error) + " " + JSON.stringify(got) + ")");
    }
    const p1 = mk([[40, [[40, "Demo Bank Account Summary"]]], [80, [[40, "Your linked credit card 4375 XXXX XXXX 1234"]]], [100, [[40, "Total Amount Due"], [200, "12,000.00"]]], [120, [[40, "Payment Due Date"], [200, "05/11/2026"]]]]);
    const th = [40, [[40, "Date"], [100, "Narration"], [300, "Withdrawal"], [380, "Deposit"], [460, "Balance"]]];
    for (const [n, rows] of [["one line, no 0.00 (the known limit)", [th, [60, [[40, "01/10/2026"], [100, "UPI CAFE COFFEE"], [300, "120.00"], [460, "99,880.00"]]]]],
      ["two lines, no 0.00", [th, [60, [[40, "01/10/2026"], [100, "UPI CAFE COFFEE"], [300, "120.00"], [460, "99,880.00"]]], [80, [[40, "03/10/2026"], [100, "SALARY CREDIT"], [380, "50,000.00"], [460, "1,49,880.00"]]]]],
      ["three lines, no heading, a line skipped", [[60, [[40, "01/10/2026"], [100, "UPI CAFE COFFEE"], [300, "120.00"], [460, "99,880.00"]]], [80, [[40, "03/10/2026"], [100, "SALARY CREDIT"], [380, "50,000.00"], [460, "1,49,880.00"]]], [100, [[40, "04/10/2026"], [100, "RENT"], [300, "20,000.00"], [460, "1,29,880.00"]]]]]]){
      const r = await C.read([p1, mk(rows)], "s.pdf");
      ok(r.method !== "Card statement reader" && !(r.rows || []).some(x => x.debit === 99880), "(fourth #1) page 1 the linked card ··1234, page 2 a bank table with " + n + ": never a card, never a 99,880 charge (" + (r.method || r.error) + ")");
    }
    // a card statement whose own sum disowns the card reading, and no bank reading that adds up: refused, said plainly
    const bad = mk([[40, [[40, "HDFC Bank Credit Card Statement"]]], [60, [[40, "Card No : 4567 XXXX XXXX 1234"]]], [80, [[40, "Total Dues 9,000.00"], [300, "Minimum Amount Due 450.00"]]], [100, [[40, "Previous Balance 1,000.00"], [300, "Payment Due Date 04/11/2026"]]],
      [140, [[40, "16/09/2026"], [110, "SWIGGY"], [480, "450.00"]]], [154, [[40, "17/09/2026"], [110, "AMAZON"], [480, "999.00"]]]]);
    const rb = await C.read([bad], "bad.pdf");
    ok(rb.error === "card_unsure", "(fourth #1) the previous balance + charges do not make the total due, and no bank reading adds up: refused, not wrong lines (" + (rb.error || rb.method) + ")");
    // (fifth #4) the statement's own sum: a real statement is kept, with the sum's warning; refused only when far off
    {
      const L = (arr) => arr.map(t => ({t})), look = {how: "title", last4: "1234", number: "4567 XXXX XXXX 1234"};
      const base = ["HDFC Bank Credit Card Statement", "Card No : 4567 XXXX XXXX 1234", "Minimum Amount Due 500.00", "Payment Due Date 04/11/2026"];
      const lines = ["16/09/2026  AMAZON PAY INDIA  1,234.56", "18/09/2026  NEFT PAYMENT RECEIVED  5,000.00 Cr", "20/09/2026  SWIGGY  450.35"];
      for (const [n, extra, want] of [["the exact sum", ["Previous Balance 5,000.00", "Total Amount Due 1,684.91"], true], ["a total due rounded to the rupee", ["Previous Balance 5,000.00", "Total Amount Due 1,685.00"], true],
        ["finance charges only in the summary", ["Previous Balance 5,000.00", "Finance Charges 120.00", "Total Amount Due 1,804.91"], false], ["the card in credit, total due 0.00", ["Previous Balance 2,000.00 Cr", "Total Amount Due 0.00"], true],
        ["in credit, total due printed Cr", ["Previous Balance 2,000.00 Cr", "Total Amount Due 5,315.09 Cr"], true], ["a credit brought forward (Balance B/F), due 0.00", ["Balance B/F 2,000.00 Cr", "Total Amount Due 0.00"], true],
        ["no previous balance, a credit carried", ["Total Amount Due 100.00"], undefined], ["no total due", ["Previous Balance 5,000.00"], undefined],
        ["a reward points Opening Balance before the previous balance", ["Reward Points Opening Balance 1,200.00", "Previous Balance 5,000.00", "Total Amount Due 1,684.91"], true]]){
        const p = X.cardParse(L(base.concat(extra, lines)), null, look);
        ok(p.rows.length === 3 && p.meta.card.sumOk === want, "(fifth #4) " + n + ": read, sum " + want + (want === false ? " (warned, kept)" : "") + " (" + (p.rows.length ? "sumOk=" + p.meta.card.sumOk : "refused") + ")"); }
    }
    // (fifth #5) a bank statement printing its balance once a day: accepted when the lines that carry one agree
    {
      const p1b = mk([[40, [[40, "Demo Bank Account Summary"]]], [80, [[40, "Your linked credit card 4375 XXXX XXXX 1234"]]], [100, [[40, "Total Amount Due"], [200, "12,000.00"]]], [120, [[40, "Payment Due Date"], [200, "05/11/2026"]]]]);
      const p2b = mk([[40, [[40, "Date"], [100, "Narration"], [300, "Withdrawal"], [380, "Deposit"], [460, "Balance"]]],
        [60, [[40, "01/10/2026"], [100, "UPI CAFE COFFEE"], [300, "120.00"], [380, "0.00"]]], [74, [[40, "01/10/2026"], [100, "UPI TEA STALL"], [300, "80.00"], [380, "0.00"], [460, "99,800.00"]]],
        [88, [[40, "02/10/2026"], [100, "NEFT FROM SAMPLE CO"], [300, "0.00"], [380, "5,000.00"], [460, "1,04,800.00"]]], [102, [[40, "03/10/2026"], [100, "CC BILLPAY CARD"], [300, "12,000.00"], [380, "0.00"], [460, "92,800.00"]]]]);
      const r5 = await C.read([p1b, p2b], "daily.pdf");
      ok(!r5.error && r5.method !== "Card statement reader" && (r5.rows || []).length === 4, "(fifth #5) the balance printed once a day: read as the bank statement it is, not refused (" + (r5.error || r5.method + ", " + (r5.rows || []).length + " lines") + ")");
    }
  }
  // (third review #6) one line marked Dr (a reversal) does not turn the unmarked charges round
  const oneD = X.cardRows(["16/09/2026  AMAZON PAY INDIA  1,234.56", "17/09/2026  SWIGGY  450.00", "18/09/2026  FLIPKART  999.00", "19/09/2026  REVERSAL OF CASHBACK  50.00 Dr"]);
  ok(oneD[0].debit === 1234.56 && oneD[1].debit === 450 && oneD[2].debit === 999 && oneD[3].debit === 50, "(#6) one Dr line among unmarked charges: the charges stay charges");
  // (#7) a statement marking only its charges (Dr): an unmarked line is a credit; an unmarked payment received anywhere
  const dOnly = X.cardRows(["16/09/2026  AMAZON PAY INDIA  1,234.56 Dr", "18/09/2026  NEFT PAYMENT RECEIVED THANK YOU  5,000.00", "20/09/2026  REFUND SWIGGY  120.00", "25/09/2026  SWIGGY BANGALORE  450.00 Dr"]);
  ok(dOnly[1].credit === 5000 && dOnly[2].credit === 120 && dOnly[0].debit === 1234.56 && dOnly[3].debit === 450, "(#7) charges marked Dr, the rest unmarked: the payment and the refund are credits");
  const mixed = X.cardRows(["16/09/2026  AMAZON PAY INDIA  1,234.56", "18/09/2026  PAYMENT RECEIVED THANK YOU  5,000.00", "20/09/2026  REVERSAL OF FEE  100.00", "21/09/2026  CASHBACK  50.00 Cr"]);
  ok(mixed[0].debit === 1234.56 && mixed[1].credit === 5000 && mixed[2].credit === 100 && mixed[3].credit === 50, "(#7) credits marked Cr: an unmarked payment received or reversal is still a credit by its words; an unmarked purchase a charge");
  // a made-up corpus of bank statements of another test (the plus-amounts test's style): the same
  const ids = (st) => JSON.stringify(st);
  const bankPdf = (rows) => [{w: 595, items: [].concat(...[[40, [[40, "Demo Bank"], [330, "Statement of Account"]]], [58, [[40, "Account No 60200987657788"]]], [90, [[40, "Txn Date"], [110, "Description"], [360, "Debit"], [430, "Credit"], [500, "Balance"]]]].concat(rows.map((r, i) => [110 + i * 14, r])).map(([y, cells]) => cells.map(([x, s]) => ({s, x, y: 842 - y, w: s.length * 4.6, h: 8}))))}];
  const corpus = [
    [[[40, "01/04/2026"], [110, "OPENING"], [500, "10,000.00"]], [[40, "02/04/2026"], [110, "UPI/1234/CAFE"], [360, "120.00"], [500, "9,880.00"]], [[40, "03/04/2026"], [110, "NEFT CR SAMPLE CO"], [430, "5,000.00"], [500, "14,880.00"]]],
    [[[40, "05/05/2026"], [110, "CREDIT CARD PAYMENT 1234"], [360, "2,000.00"], [500, "8,000.00"]], [[40, "06/05/2026"], [110, "TOTAL AMOUNT DUE PAID"], [360, "100.00"], [500, "7,900.00"]]]];
  for (const c of corpus){ const a = await C.read(bankPdf(c)), b = await B0.read(bankPdf(c)); ok(ids(a) === ids(b), "a bank statement (" + (a.rows || []).length + " lines, " + a.method + ") reads the same with and without the card code"); }

  console.log("4. direction and vouchers");
  const acc = C.co.bankAccounts.find(a => a.id === "bc1"); acc.ledger = "HDFC Credit Card 1234"; C.choices["bank:bc1"] = {value: acc.ledger, state: "confirmed"};
  const bank = C.co.bankAccounts[0]; bank.ledger = "Demo Bank A/c"; C.choices["bank:ba1"] = {value: "Demo Bank A/c", state: "confirmed"};
  X.__b = {cid: "c1", cur: "stc", stmts: [{id: "stc", acctId: "bc1", kind: "card"}, {id: "stb", acctId: "ba1"}], rows: []};
  const row = (o) => Object.assign({id: "stc-" + Math.random().toString(36).slice(2, 6), date: "2026-09-16", narr: "AMAZON PAY INDIA BANGALORE", debit: 0, credit: 0, dec: {}, fp: "fp" + Math.random(), splits: []}, o);
  const amt = (x, led) => { const m = x.match(new RegExp("<LEDGERNAME>" + led.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "</LEDGERNAME>\\n<ISDEEMEDPOSITIVE>(Yes|No)</ISDEEMEDPOSITIVE>\\n<AMOUNT>(-?[\\d.]+)</AMOUNT>")); return m ? [m[1], +m[2]] : null; };
  const vt = x => (x.match(/<VOUCHERTYPENAME>([^<]+)</) || [])[1];
  const r1 = row({debit: 1234.56, ledger: "Computer Expenses"}); r1.vtype = X.vtypeFor(r1, r1.ledger);
  let x = X.bankVoucherXml(r1, acc, C.co);
  ok(vt(x) === "Journal" && r1.vtype === "Journal" && JSON.stringify(amt(x, "Computer Expenses")) === '["Yes",-1234.56]' && JSON.stringify(amt(x, "HDFC Credit Card 1234")) === '["No",1234.56]' && !/BANKALLOCATIONS/.test(x), "a charge: Computer Expenses Dr, the card (Current Liabilities) Cr, a Journal, no bank allocation");
  const r2_ = row({credit: 300, narr: "REFUND AMAZON PAY INDIA", ledger: "Amazon Pay India"});
  x = X.bankVoucherXml(r2_, acc, C.co);
  ok(vt(x) === "Journal" && amt(x, "HDFC Credit Card 1234")[0] === "Yes" && amt(x, "Amazon Pay India")[0] === "No", "a refund: the card Dr, the party Cr, a Journal");
  const r3 = row({credit: 5000, narr: "NEFT PAYMENT RECEIVED THANK YOU", ledger: "Demo Bank A/c"}); r3.vtype = X.vtypeFor(r3, r3.ledger);
  x = X.bankVoucherXml(r3, acc, C.co);
  ok(vt(x) === "Payment" && r3.vtype === "Payment" && amt(x, "HDFC Credit Card 1234")[0] === "Yes" && amt(x, "Demo Bank A/c")[0] === "No" && /<LEDGERNAME>Demo Bank A\/c<\/LEDGERNAME>[\s\S]*<BANKALLOCATIONS.LIST>/.test(x), "the payment from the bank: the card Dr, Demo Bank A/c Cr, a Payment, the bank's allocation on the bank");
  const r4 = row({debit: 2000, narr: "CASH ADVANCE ATM", ledger: "Cash"});
  ok(vt(X.bankVoucherXml(r4, acc, C.co)) === "Receipt" && !/BANKALLOCATIONS/.test(X.bankVoucherXml(r4, acc, C.co)), "cash drawn on the card: a Receipt (Cash Dr, the card Cr), no bank allocation on cash (L4)");
  const r5 = row({debit: 100, ledger: "Staff Welfare", vtype: "Journal"});
  ok(vt(X.bankVoucherXml(r5, acc, C.co)) === "Journal", "a person's Journal is kept");
  let threw = ""; try { X.bankVoucherXml(row({debit: 5, ledger: "HDFC Credit Card 1234"}), acc, C.co); } catch (e){ threw = e.message; }
  ok(/credit card itself/.test(threw), "a line to the card's own ledger is never posted (" + threw + ")");
  const sp = row({debit: 1180, ledger: "Credit Card Charges", splits: [{ledger: "Credit Card Charges", amt: 1000}, {ledger: "Input IGST", amt: 180}]});
  x = X.bankVoucherXml(sp, acc, C.co);
  ok(amt(x, "Credit Card Charges")[1] === -1000 && amt(x, "Input IGST")[1] === -180 && amt(x, "HDFC Credit Card 1234")[1] === 1180, "a fee split with its GST: both Dr, the card Cr 1,180");
  // a card kept under Bank OD A/c: the bank code's own voucher
  const od = {id: "bc3", bank: "SBI Card", last4: "9012", kind: "card", ledger: "SBI Card OD 9012"}; C.co.bankAccounts.push(od); C.choices["bank:bc3"] = {value: od.ledger, state: "confirmed"};
  X.__b.stmts.push({id: "sto", acctId: "bc3", kind: "card"});
  const r6 = row({id: "sto-1", debit: 2499, ledger: "Computer Expenses"});
  x = X.bankVoucherXml(r6, od, C.co);
  ok(vt(x) === "Payment" && /BANKALLOCATIONS/.test(x) && X.vtypeFor(r6, r6.ledger) === "Payment", "a card kept under Bank OD A/c is posted as a bank is (Payment, bank allocation)");
  // a bank account's line: the bank code's own voucher, as before
  const rb = {id: "stb-1", date: "2026-10-09", narr: "CC PAYMENT XXXX1234", debit: 10000, credit: 0, dec: {}, fp: "fb1", ledger: "HDFC Credit Card 1234", splits: []};
  ok(X.bankVoucherXml(rb, bank, C.co) === B0.X.bankVoucherXml(rb, bank, C.co), "a bank statement's line is the bank code's voucher, unchanged (the card's ledger Dr, the bank Cr)");
  X.__b.cur = "stb";
  ok(X.vtypeFor(rb, rb.ledger) === "Payment" && B0.ctx.vtypeFor(rb, rb.ledger) === "Payment" && X.vtypeFor(Object.assign({}, rb, {ledger: "Cash"}), "Cash") === "Contra", "a bank's line paying the card (a liability): a Payment, never a Contra; to cash still a Contra");
  ok(X.vtypeFor(Object.assign({}, rb, {id: "stb-5"}), "SBI Card OD 9012") === "Contra", "to a card kept under Bank OD A/c: a Contra, as between two banks");
  {
    // (owner B) a card ledger under Loans (Liability): the bank's line to it is a Payment; under Current Liabilities a
    // Payment; under Bank OD A/c a Contra. Its voucher builds and adds up in each, the bank allocation only on a bank's
    const kn = C.ctx.knownLedgers(); kn.set("axis card 5555", {name: "Axis Card 5555", group: "Loans (Liability)"});
    C.co.bankAccounts.push({id: "bc5", bank: "Axis Bank", last4: "5555", kind: "card", ledger: "Axis Card 5555"}); C.choices["bank:bc5"] = {value: "Axis Card 5555", state: "confirmed"};
    const rl = Object.assign({}, rb, {id: "stb-6", ledger: "Axis Card 5555"});
    ok(X.vtypeFor(rl, rl.ledger) === "Payment", "(owner B) a card under Loans (Liability): the bank's payment of it is a Payment");
    for (const [led, want] of [["Axis Card 5555", "Payment"], ["HDFC Credit Card 1234", "Payment"], ["SBI Card OD 9012", "Contra"]]){
      const r = Object.assign({}, rb, {id: "stb-7", ledger: led}); r.vtype = X.vtypeFor(r, led);
      let x = "", e = ""; try { x = X.bankVoucherXml(r, bank, C.co); } catch (er){ e = er.message; }
      ok(!e && vt(x) === want && amt(x, led)[0] === "Yes" && amt(x, "Demo Bank A/c")[0] === "No" && (x.match(/<BANKALLOCATIONS.LIST>/g) || []).length === 1, "(owner B) the bank's payment to " + led + ": a " + want + ", the card Dr, the bank Cr with its bank allocation, adds up (" + (e || vt(x)) + ")");
    }
    // the cards' own statements: under Loans a Journal for a charge, no bank allocation; under Bank OD the bank code's
    // voucher with its allocation, a payment received from the bank a Contra: built, adding up
    X.__b.stmts.push({id: "stl", acctId: "bc5", kind: "card"});
    const cl = {id: "stl-1", date: "2026-10-01", narr: "AMAZON", debit: 500, credit: 0, dec: {}, fp: "fl1", ledger: "Computer Expenses", splits: []};
    const xl = X.bankVoucherXml(cl, C.co.bankAccounts.find(a => a.id === "bc5"), C.co);
    ok(vt(xl) === "Journal" && !/BANKALLOCATIONS/.test(xl) && amt(xl, "Axis Card 5555")[0] === "No", "(owner B) a card under Loans (Liability): a charge is a Journal, the card Cr, no bank allocation");
    const op = {id: "sto-2", date: "2026-10-01", narr: "PAYMENT RECEIVED", debit: 0, credit: 4000, dec: {}, fp: "fo2", ledger: "Demo Bank A/c", splits: []}; op.vtype = X.vtypeFor(op, op.ledger);
    let xo = "", eo = ""; try { xo = X.bankVoucherXml(op, od, C.co); } catch (er){ eo = er.message; }
    ok(!eo && vt(xo) === "Contra" && /BANKALLOCATIONS/.test(xo) && amt(xo, "SBI Card OD 9012")[0] === "Yes" && amt(xo, "Demo Bank A/c")[0] === "No", "(owner B, L4) a card under Bank OD A/c: the payment from the bank is a Contra with the bank allocation, and builds (" + (eo || vt(xo)) + ")");
  }
  X.__b.cur = "stc";

  console.log("5. fees, GST, interest, late fees, EMI, cashback, the payment");
  const kinds = h.rows.concat(ic.rows, sb.rows).map(r => Object.assign(r, {id: "stc-k" + Math.random()})).map(r => [r.narr, (X.cardKindOf(r) || [""])[0], (X.cardPattern(r, C.co) || {}).ledger || ""]);
  const k = n => kinds.find(z => z[0].startsWith(n)) || [];
  ok(k("ANNUAL FEE")[1] === "cardFee" && k("ANNUAL FEE")[2] === "Credit Card Charges", "an annual fee: card fee, to Credit Card Charges");
  ok(k("IGST @18% ON ANNUAL FEE")[1] === "cardGst" && k("IGST @18% ON ANNUAL FEE")[2] === "Input IGST" && k("IGST DB @ 18.00%")[2] === "Input IGST", "IGST 18% on the fee: to Input IGST");
  ok(k("FINANCE CHARGES")[2] === "Finance Charges" && k("EMI INTEREST")[2] === "Finance Charges" && k("IGST ON EMI INTEREST")[2] === "Input IGST", "finance charges and EMI interest: Finance Charges; GST on them: Input IGST");
  ok(k("LATE PAYMENT FEE")[2] === "Late Payment Fees" && k("IGST ON LATE PAYMENT FEE")[2] === "Input IGST", "a late payment fee: Late Payment Fees, its GST: Input IGST");
  ok(k("EMI PRINCIPAL")[1] === "cardEmi" && k("EMI PRINCIPAL")[2] === "HDFC Card 1234 EMI Loan" && k("EMI CONVERSION")[2] === "HDFC Card 1234 EMI Loan", "(owner A) EMI conversion and principal: the card's own EMI loan ledger, one a card (" + k("EMI CONVERSION")[2] + ")");
  {
    ok(!X.__made.length, "(fifth #3) suggesting makes no ledger (only its name is proposed)");
    const er = Object.assign({id: "stc-emi1", date: "2026-10-05", narr: "EMI CONVERSION OFFICE CHAIRS", debit: 0, credit: 24000, dec: {}, fp: "fpemi1"});
    const pe = X.cardPattern(er, C.co);
    ok(pe && pe.level === "auto" && pe.ledger === "HDFC Card 1234 EMI Loan", "(owner A) the card's own EMI loan name: set as the default (auto) (" + JSON.stringify(pe && [pe.level, pe.ledger]) + ")");
    er.ledger = pe.ledger; er.state = "ready";
    ok(X.bankSendWhy(er, X.__b) === "", "(fifth #3) the line counts on the Post button: its ledger is made at the press");
    const b5 = X.__b, rows5 = b5.rows; b5.rows = [er]; await X.postBankToTally([er.id]);
    const made = X.__made.filter(l => l.name === "HDFC Card 1234 EMI Loan");
    ok(made.length === 1 && made[0].group === "Current Liabilities", "(owner A, fifth #3) made at the press, once, with the Bank page's new ledger, in the card ledger's own group (" + JSON.stringify(made) + ")");
    b5.rows = rows5; X.__made = []; await X.postBankToTally([er.id]);
    ok(!X.__made.length, "(fifth #3) a second press makes nothing more");
    const xc = X.bankVoucherXml(er, acc, C.co);
    ok(amt(xc, "HDFC Credit Card 1234")[0] === "Yes" && amt(xc, "HDFC Card 1234 EMI Loan")[0] === "No" && vt(xc) === "Journal", "(owner A) the conversion credit: the card Dr, the EMI loan Cr (a Journal)");
    const ip = Object.assign({id: "stc-emi2", date: "2026-10-05", narr: "EMI PRINCIPAL 1 OF 3", debit: 8000, credit: 0, dec: {}, fp: "fpemi2", ledger: "HDFC Card 1234 EMI Loan"}), xi = X.bankVoucherXml(ip, acc, C.co);
    ok(amt(xi, "HDFC Card 1234 EMI Loan")[0] === "Yes" && amt(xi, "HDFC Credit Card 1234")[0] === "No", "(owner A) a monthly instalment billed on the card: the EMI loan Dr (paid down), the card Cr (billed)");
    // (fifth #2) which existing ledger is the card's EMI ledger: only "card" + its last 4 + EMI/loan, unique
    const kn = C.ctx.knownLedgers(), nk = n => n.toLowerCase().replace(/[^a-z0-9]/g, "");
    const add = (n, g) => { const l = {name: n, group: g}; kn.set(n.toLowerCase(), l); kn.norm.set(nk(n), l); }, del = n => { kn.delete(n.toLowerCase()); kn.norm.delete(nk(n)); };
    del("HDFC Card 1234 EMI Loan");
    add("HDFC Card 1234 EMI A/c", "Loans (Liability)");
    const e1 = X.cardEmiLedger(C.co, acc);
    ok(e1.name === "HDFC Card 1234 EMI A/c" && e1.sure && !e1.made, "(fifth #2b) a ledger named for the card (card, 1234, EMI): used, certain");
    del("HDFC Card 1234 EMI A/c");
    for (const [n, g] of [["HDFC Car Loan EMI", "Secured Loans"], ["HDFC Card EMI Loan", "Loans (Liability)"], ["Card EMI Loan", "Loans (Liability)"]]){ add(n, g);
      const e = X.cardEmiLedger(C.co, acc);
      ok(e.name === "HDFC Card 1234 EMI Loan" && e.made, "(fifth #2) \"" + n + "\" (issuer only, shared, the only EMI ledger) is never taken: the card's own name proposed (" + e.name + ")"); del(n); }
    add("HDFC Card 1234 EMI Loan A", "Loans (Liability)"); add("Card 1234 Loan B", "Loans (Liability)");
    const e2 = X.cardEmiLedger(C.co, acc), p2 = X.cardPattern(Object.assign({}, er, {ledger: ""}), C.co);
    ok(!e2.sure && p2.level === "suggest", "(fifth #1) two ledgers named for the card: not certain, only suggested (" + JSON.stringify([e2.name, p2.level]) + ")");
    del("HDFC Card 1234 EMI Loan A"); del("Card 1234 Loan B");
    // a card kept under Bank OD A/c: its EMI loan proposed under Loans (Liability)
    X.__b.cur = "sto";
    const eo = X.cardEmiLedger(C.co, od);
    ok(eo && eo.name === "SBI Card 9012 EMI Loan" && eo.group === "Loans (Liability)", "(owner A) a card kept under Bank OD A/c: its EMI loan under Loans (Liability) (" + JSON.stringify(eo) + ")");
    // (fifth #1) the kinds: an EMI's fees are fees, its GST GST, an instalment of principal and interest the EMI
    for (const [n, cr, want] of [["EMI PROCESSING FEE", 0, "cardFee"], ["EMI PRE-CLOSURE CHARGES", 0, "cardFee"], ["EMI FORECLOSURE FEE", 0, "cardFee"], ["EMI 3/12 AMAZON (PRINCIPAL+INTEREST)", 0, "cardEmi"],
      ["EMI INTEREST 3/12", 0, "cardInt"], ["INTEREST ON EMI", 0, "cardInt"], ["GST ON EMI PROCESSING FEE", 0, "cardGst"], ["AMOUNT CONVERTED TO EMI", 1, "cardEmi"], ["EMI CANCELLATION REVERSAL", 1, "cardEmi"]]){
      const kk = (X.cardKindOf({narr: n, debit: cr ? 0 : 100, credit: cr ? 100 : 0}) || [])[0];
      ok(kk === want, "(fifth #1) \"" + n + "\": " + want + " (" + kk + ")"); }
    X.__b.cur = "stc";
  }
  ok(k("CASHBACK")[2] === "Cashback Received" && k("FUEL SURCHARGE WAIVER")[1] === "cardFee", "cashback: Cashback Received; a surcharge waived: a card fee (reversed)");
  ok(k("NEFT PAYMENT RECEIVED")[1] === "cardPay" && k("NEFT PAYMENT RECEIVED")[2] === "Demo Bank A/c" && k("BBPS PAYMENT")[2] === "Demo Bank A/c", "the payment of the card: from the client's one bank account with a ledger, Demo Bank A/c");
  ok(k("AMAZON PAY INDIA")[1] === "" && k("FLIPKART")[2] === "", "an ordinary purchase is left to the bank code's own suggestions (rules, history, names)");
  const pb = X.cardPattern({id: "stb-2", narr: "NEFT DR-HDFC CARD 1234 BILLDESK", debit: 5000, credit: 0}, C.co);
  ok(pb && pb.ledger === "HDFC Credit Card 1234", "a bank line paying the card (its last 4 digits and 'card'): suggested to the card's ledger (" + JSON.stringify(pb) + ")");
  ok(!X.cardPattern({id: "stb-3", narr: "UPI/1234/CAFE", debit: 50, credit: 0}, C.co), "a bank line with the same 4 digits but no word of a card: nothing");

  console.log("6. fingerprints without a balance, overlap");
  const keys = {}, stmts = [{id: "s1"}];
  const a1 = X.bankNewRows(h.rows.map(r => Object.assign({}, r)), acc, keys, stmts, "s1", "Sample Traders");
  Object.assign(keys, a1.nk);
  ok(a1.rows.length === 10 && a1.rows.every(r => r.fp.split("|")[4] === ""), "the first statement: 10 lines, fingerprints without a balance (" + a1.rows[0].fp + ")");
  stmts.push({id: "s2"});
  const a2 = X.bankNewRows(csv2.rows.map(r => Object.assign({}, r)), acc, keys, stmts, "s2", "Sample Traders");
  ok(a2.dupRows === 2 && a2.rows.length === 3 && a2.rows.every(r => r.date >= "2026-10-18"), "the next statement printed the last two lines again: only its 3 new lines are added (" + a2.dupRows + " already here)");
  const two = ic.rows.filter(r => r.narr === "SAME CAFE PUNE").map(r => Object.assign({}, r)), k2 = {}, n2 = X.bankNewRows(two, acc, k2, [{id: "s3"}], "s3", "x");
  ok(n2.rows.length === 2 && n2.rows[0].fp !== n2.rows[1].fp && /\|2$/.test(n2.rows[1].fp), "two same lines of one day: both kept, the second with its count");
  Object.assign(k2, n2.nk); const n3 = X.bankNewRows(two.slice(0, 1).map(r => Object.assign({}, r)), acc, k2, [{id: "s3"}, {id: "s4"}], "s4", "x");
  ok(n3.rows.length === 0 && n3.dupRows === 1, "matched occurrence by occurrence against a later file");
  // the account: a card statement is never a bank account's, nor the other way
  ok(!X.bankAccIs(bank, {acct: "XXXXXXXXXXXX4321", card: {}}, "4321") && X.bankAccIs(acc, {acct: "XXXXXXXXXXXX1234", card: {}}, "1234") && !X.bankAccIs(acc, {acct: "XXXX1234"}, "1234") && X.bankAccIs(bank, {acct: "50100123454321", ifsc: "DEMO0001234"}, "4321"), "a card statement finds only the card; a bank statement only the bank account (the same last 4 digits)");

  console.log("7. the payment of the card, posted once");
  const tagsq = {};
  const pbx = (rows, cur) => { X.__b = {cid: "c1", cur, stmts: [{id: "stb", acctId: "ba1"}, {id: "stc", acctId: "bc1", kind: "card"}], rows, postedTags: tagsq}; return X.__b; };
  const postq = r => { tagsq[X.fpHash(r.fp)] = "2026-10-02T10:00:00Z"; r.state = "sent"; X.learnRows([r], "sent"); };
  C.co.cardPaid = []; C.co.cardPaidUsed = {};
  const blq = {id: "stb-9", date: "2026-10-01", narr: "NEFT DR-HDFC CARD 1234 BILLDESK", debit: 10000, credit: 0, fp: "fpb9", ledger: "HDFC Credit Card 1234", state: "ready"};
  const mkq = (id, o) => Object.assign({id: "stc-" + id, date: "2026-10-02", narr: "BBPS PAYMENT RECEIVED", debit: 0, credit: 10000, fp: "fpc" + id, ledger: "Demo Bank A/c", state: "ready"}, o);
  pbx([blq], "stb"); X.learnRows([Object.assign({}, blq, {fp: "fpb-xml"})], "sent");
  ok(C.co.cardPaid.length === 1 && C.co.cardPaid[0].w === "file", "(M2/#3) a line only put in a Tally file is recorded as a weak record");
  tagsq[X.fpHash("fpb-opt")] = "optional:2026-10-02"; X.learnRows([Object.assign({}, blq, {fp: "fpb-opt"})], "sent");
  ok(C.co.cardPaid.length === 2 && C.co.cardPaid[1].w === "optional", "(M2/#3) an Optional voucher too");
  const wk = mkq(5); pbx([wk], "stc");
  ok(X.bankSendWhy(wk, X.__b) === "", "(#3) a weak record never takes the line off the button");
  await X.postBankToTally();
  ok(wk.state === "ready" && wk.goneSent && wk.goneSent.card === "pair" && wk.goneSent.w, "(#3) the other side only in a Tally file or Optional: the card's payment line is ASKED at the press, never hard-marked nor let through silently (" + JSON.stringify(wk.goneSent) + ")");
  C.co.cardPaid = []; C.co.cardPaidUsed = {}; pbx([blq], "stb");
  postq(blq);
  ok(C.co.cardPaid.length === 1 && C.co.cardPaid[0].a === "ba1" && C.co.cardPaid[0].d === "out", "the bank side posted: recorded (" + JSON.stringify(C.co.cardPaid) + ")");
  const clq = mkq(9), otherq = mkq(10, {narr: "OFFICE CHAIRS", debit: 10000, credit: 0, ledger: "Computer Expenses"});
  pbx([clq, otherq], "stc");
  ok(X.bankSendWhy(clq, X.__b) === "posted" && X.bankSendWhy(otherq, X.__b) === "", "(M3) the button's count leaves the sure pair out, as the press does");
  X.__toasts = [];
  let gotq = await X.postBankToTally();
  ok(clq.state === "intally" && /posted by FinCom from the statement of Demo Bank ··4321/.test(clq.tallyHow) && otherq.state === "ready" && gotq === "orig", "posting the card statement: its payment line (one record, one line) is In Tally, not posted again; the other lines go (" + clq.tallyHow + ")");
  ok(X.__toasts.some(t => /1 card payment is already in Tally/.test(t)), "and it is said");
  const clq2 = mkq(11); pbx([clq2], "stc"); await X.postBankToTally();
  ok(clq2.state === "ready" && !clq2.goneSent, "the record taken by one line pairs with no second line");
  // two lines that could be the one payment: asked, never left out silently
  C.co.cardPaidUsed = {};
  const q1 = mkq(21), q2 = mkq(22, {date: "2026-10-03"}); pbx([q1, q2], "stc"); await X.postBankToTally();
  ok(q1.state === "ready" && q2.state === "ready" && q1.goneSent && q1.goneSent.card === "pair" && q2.goneSent && q2.goneSent.card === "pair", "(M2) two lines for one payment: both asked at the press (Post again?), neither marked In Tally");
  // a record whose posting was taken back (Undo, Not in Tally, gone): no longer counts
  // (third review #3) a tag this browser does not hold (another computer, site data cleared) is no sign: still paired
  delete tagsq[X.fpHash("fpb9")]; const vq = mkq(30); C.co.cardPaidUsed = {}; pbx([vq], "stc");
  ok(X.bankSendWhy(vq, X.__b) === "posted", "(#3) the record is the client's (synced): with no tag in this browser the pair still holds");
  // the bank line's posting taken back (an untag: Undo, Not in Tally, gone): its record goes, the card's line goes
  blq.state = "ready"; X.bankUntag(X.__b, blq); const uq = mkq(31); C.co.cardPaidUsed = {}; pbx([uq], "stc"); await X.postBankToTally();
  ok(uq.state === "ready" && !uq.goneSent && X.bankSendWhy(uq, X.__b) === "" && !C.co.cardPaid.some(x => x.h === X.fpHash("fpb9")), "(M2) the bank line's posting taken back (untagged): its record goes, the card's line goes");
  // the card side first
  C.co.cardPaid = []; C.co.cardPaidUsed = {};
  pbx([], "stc"); postq(mkq(40, {state: "ready"}));
  const blq2 = Object.assign({}, blq, {id: "stb-40", fp: "fpb40", state: "ready", date: "2026-09-30"});
  pbx([blq2], "stb"); await X.postBankToTally();
  ok(blq2.state === "intally" && /HDFC Bank ··1234/.test(blq2.tallyHow), "posting the bank statement after the card's: the bank's line to the card is In Tally already (" + blq2.tallyHow + ")");
  const farq = Object.assign({}, blq, {id: "stb-12", fp: "fpb12", state: "ready", date: "2026-11-20"}); pbx([farq], "stb"); await X.postBankToTally();
  ok(farq.state === "ready" && !farq.goneSent, "a payment of the same amount weeks apart is not the same payment");
  // (M3) a Tally file: the same pairing first
  const xq = mkq(50, {fp: "fpc50"}); C.co.cardPaid = []; C.co.cardPaidUsed = {}; pbx([], "stb"); postq(Object.assign({}, blq, {id: "stb-50", fp: "fpb50", state: "ready"}));
  pbx([xq], "stc"); X.__xml = null; await X.exportBankXml();
  ok(xq.state === "intally" && X.__xml === "file", "(M3) Create Tally file pairs as posting does: the paid line is In Tally, not in the file");
  const w1 = mkq(51), w2 = mkq(52); C.co.cardPaidUsed = {}; pbx([w1, w2], "stc"); X.__asked = 0; X.__xml = null; await X.exportBankXml();
  ok(X.__asked === 1 && X.__xmlIds && !X.__xmlIds.includes(w1.id) && !X.__xmlIds.includes(w2.id), "(M3) doubtful lines are asked before a Tally file too; Cancel leaves them out (" + JSON.stringify(X.__xmlIds) + ")");
  // (L3) a card line posted, read again with a new fingerprint (its description read better): asked, not posted silently
  const tq = {id: "stc-60", date: "2026-10-07", narr: "SWIGGY BLR", debit: 450, credit: 0, fp: "fpc60", ledger: "Staff Welfare", state: "ready"};
  pbx([], "stc"); postq(tq);
  const tw2 = Object.assign({}, tq, {id: "stc2-1", narr: "SWIGGY BANGALORE", fp: "fpc60b", state: "ready"});
  X.__b = {cid: "c1", cur: "stc2", stmts: [{id: "stc2", acctId: "bc1", kind: "card"}], rows: [tw2], postedTags: tagsq}; await X.postBankToTally();
  ok(tw2.goneSent && tw2.goneSent.card === "twin" && tw2.state === "ready", "(L3) the same card, date, amount and side as a line posted before, under another reading: asked (" + JSON.stringify(tw2.goneSent) + ")");
  const tw3 = Object.assign({}, tw2, {id: "stc2-2", fp: "fpc60c", goneSent: null}), tw4 = Object.assign({}, tw2, {id: "stc2-3", fp: "fpc60d", goneSent: null});
  X.__b.rows = [tw3, tw4]; await X.postBankToTally();
  ok(!tw3.goneSent && !tw4.goneSent, "(L3) two such lines in the statement (two coffees of one day): not asked about by that key");
  // (re-review #1, #5) the reviewer's probe: two lines fit one payment, asked; "Post anyway" is honoured on the button,
  // on the next press and in the Tally file; a press of one of the two is never sure
  C.co.cardPaid = []; C.co.cardPaidUsed = {}; pbx([], "stb"); postq(Object.assign({}, blq, {id: "stb-80", fp: "fpb80", state: "ready"}));
  const p1 = mkq(81), p2 = mkq(82, {date: "2026-10-03"}); pbx([p1, p2], "stc"); X.__pbIds = "none";
  await X.postBankToTally();
  ok(p1.goneSent && p2.goneSent && p1.state === "ready" && p2.state === "ready", "(#1) two lines for one payment: both asked");
  p1.goneSent.ok = true; p2.goneSent.ok = true;
  ok(X.bankSendWhy(p1, X.__b) === "" && X.bankSendWhy(p2, X.__b) === "", "(#1) after Post anyway, the button counts them (never 'posted')");
  X.__pbIds = "none"; await X.postBankToTally([p1.id, p2.id]);
  ok(p1.state === "ready" && p2.state === "ready" && p1.goneSent.ok && p2.goneSent.ok && JSON.stringify(X.__pbIds) === JSON.stringify([p1.id, p2.id]), "(#1) the next press sends both, as the person said (" + JSON.stringify(X.__pbIds) + ")");
  const s1 = mkq(91), s2 = mkq(92, {date: "2026-10-03"}); C.co.cardPaidUsed = {}; pbx([s1, s2], "stc");
  await X.postBankToTally([s2.id]);
  ok(s2.state === "ready" && s2.goneSent && s2.goneSent.card === "pair" && s1.state === "ready", "(#1/#5) a select-and-post of one of two lines that fit: asked, never hard-marked (" + s2.state + ")");
  ok(X.bankSendWhy(Object.assign(s1, {goneSent: null}), X.__b) === "" && X.bankSendWhy(s2, X.__b) === "", "(#5) neither is 'sure' on the button either");
  // (#6) the button's answer without the page given (postPress used to call bankSendWhy(r)): the page's own
  C.co.cardPaidUsed = {}; const o1 = mkq(95); pbx([o1], "stc");
  ok(X.bankSendWhy(o1) === "posted", "(#6) bankSendWhy(r) without the page: still the press's answer for a sure pair");
  // (#4) an automatic run never asks: the doubtful lines are left out of it, said
  const z1 = mkq(96, {auto: {run: "r1"}}), z2 = mkq(97, {date: "2026-10-03", auto: {run: "r1"}}), z3 = mkq(98, {narr: "OFFICE CHAIRS", credit: 0, debit: 700, ledger: "Computer Expenses", auto: {run: "r1"}}); pbx([z1, z2, z3], "stc");
  X.AutoPost = {posting: {run: "r1"}}; X.__toasts = []; X.__pbIds = "none"; X.__asked = 0;
  await X.postBankToTally([z1.id, z2.id, z3.id]);
  ok(JSON.stringify(X.__pbIds) === JSON.stringify([z3.id]) && z1.goneSent && z2.goneSent && X.__toasts.some(t => /not posted automatically/.test(t)), "(#4) during an automatic run the card lines to ask about are left out, marked, and said; the others go (" + JSON.stringify(X.__pbIds) + ")");
  await (async () => { X.__pbIds = "none"; await X.postBankToTally([z1.id, z2.id]); })();
  ok(X.__pbIds === "none", "(#4) a run with only such lines sends nothing (and asks nothing)");
  // (third review #5) a person's own press while another client's automatic run goes on: not held back
  const y1 = mkq(193), y2 = mkq(194, {date: "2026-10-03"}); C.co.cardPaidUsed = {}; pbx([y1, y2], "stc"); X.__pbIds = "none"; X.__asked = 0;
  X.bankGoneAsk = async (b, ids) => { X.__asked++; return ids; };
  await X.postBankToTally([y1.id, y2.id]);
  ok(JSON.stringify(X.__pbIds) === JSON.stringify([y1.id, y2.id]) && y1.goneSent, "(#5) a person's press during another run is not taken for the run: its lines go to the question as usual (" + JSON.stringify(X.__pbIds) + ")");
  delete X.AutoPost;
  // (#8) a sure pair's line goes back to ready once the other side's posting is taken back
  C.co.cardPaid = []; C.co.cardPaidUsed = {}; pbx([], "stb"); const src = Object.assign({}, blq, {id: "stb-99", fp: "fpb99", state: "ready"}); postq(src);
  const h1 = mkq(99); pbx([h1], "stc"); await X.postBankToTally();
  ok(h1.state === "intally" && h1.cardPair, "(#8) paired: In Tally");
  // (third review #3) the tag missing in this browser: never a reason to put it back
  delete tagsq[X.fpHash("fpb99")]; X.__toasts = [];
  await X.cardPairHeal(X.__b);
  ok(h1.state === "intally" && h1.cardPair, "(#3) no tag in this browser: the pair is kept (no revert, no double posting)");
  // a positive sign: the bank's line itself, as its statement is kept (synced), is no longer sent
  X.__db["stmt:c1:stb"] = [Object.assign({}, src, {state: "ready"})];
  await X.cardPairHeal(X.__b);
  ok(h1.state === "intally" && h1.cardPair, "(#8, fourth #2) this computer's copy of the bank statement saying ready is no sign (it may be behind): kept");
  // the bank line's posting cleared (its state ready, then untagged, as bankClearPosting does): back under Ready
  tagsq[X.fpHash("fpb99")] = "2026-10-02";
  src.state = "ready"; X.bankUntag(X.__b, src); X.__toasts = []; await X.cardPairHeal(X.__b);
  ok(h1.state === "ready" && X.__toasts.some(t => /back under Ready/.test(t)), "(#8) the bank's line untagged (Undo / Not in Tally / gone): the card's line back under Ready to post");
  pbx([], "stb"); tagsq[X.fpHash("fpb99")] = "optional:2026-10-05"; X.learnRows([Object.assign({}, src, {state: "sent"})], "sent"); pbx([h1], "stc"); await X.postBankToTally();
  ok(h1.state === "ready" && h1.goneSent && h1.goneSent.card === "pair", "(#8) posted again only as an Optional voucher: asked, not In Tally");

  // (fourth review #2-#4, the reviewer's probe4.js)
  {
    C.co.cardPaid = []; C.co.cardPaidUsed = {}; X.__db = {};
    const b0 = Object.assign({}, blq, {id: "stb-400", fp: "fpb400", state: "ready"}); pbx([b0], "stb"); postq(b0);
    const c4 = mkq(400); pbx([c4], "stc"); await X.postBankToTally();
    ok(c4.state === "intally", "(fourth) paired");
    X.__db["stmt:c1:stb"] = [Object.assign({}, b0, {state: "ready"})]; await X.cardPairHeal(X.__b);
    ok(c4.state === "intally", "(fourth #2) this computer's copy of the bank statement says ready (it may be behind): the pair is kept");
    // (#3) Check in Tally again on the bank line: its record kept, marked; the card's line asked meanwhile, never let through
    pbx([b0], "stb"); X.bankUntag(X.__b, b0);
    ok(C.co.cardPaid.some(x => x.h === X.fpHash("fpb400") && x.chk), "(fourth #3) Check in Tally again: the record kept, marked to be checked");
    pbx([c4], "stc"); await X.cardPairHeal(X.__b);
    ok(c4.state === "intally", "(fourth #3) the card's paired line stays In Tally while the bank line is checked again");
    const c5 = mkq(401); C.co.cardPaidUsed = {}; pbx([c5], "stc"); await X.postBankToTally();
    ok(c5.state === "ready" && c5.goneSent && c5.goneSent.w === "recheck", "(fourth #3) a new card line for that payment meanwhile: asked (" + JSON.stringify(c5.goneSent) + ")");
    tagsq[X.fpHash("fpb400")] = "tally:2026-10-03"; c5.goneSent = null; C.co.cardPaidUsed = {}; pbx([c5], "stc");
    ok(X.bankSendWhy(c5, X.__b) === "posted", "(fourth #3) guard 2 found the bank line in Tally again (its tag back): the pair is sure again");
    // a posting cleared for good (bankClearPosting: the line ready, then untagged): the record goes, the pair goes back
    pbx([Object.assign(b0, {state: "ready"})], "stb"); X.bankUntag(X.__b, b0);
    ok(!C.co.cardPaid.some(x => x.h === X.fpHash("fpb400")), "(fourth #2) a posting cleared (the line no longer sent): its record taken off");
    pbx([c4], "stc"); await X.cardPairHeal(X.__b);
    ok(c4.state === "ready", "(fourth #2) and only then the card's line back under Ready to post");
    // (#4) a person's own "Not this Tally entry" on a paired card line: never paired with that record again
    C.co.cardPaid = []; C.co.cardPaidUsed = {}; const b6 = Object.assign({}, blq, {id: "stb-410", fp: "fpb410", state: "ready"}); pbx([b6], "stb"); postq(b6);
    const c6 = mkq(410); pbx([c6], "stc"); await X.postBankToTally();
    ok(c6.state === "intally" && c6.cardPair, "(fourth #4) paired");
    c6.state = "ready"; c6.notTally = ["x"];
    await X.postBankToTally();
    ok(c6.state === "ready" && X.bankSendWhy(c6, X.__b) === "", "(fourth #4) the person said it is not that entry: not paired again, it goes");
    // cardPairOne (the button) and cardPairs (the press) always agree (300 made-up sets)
    let diff = 0;
    for (let k = 0; k < 300; k++){
      C.co.cardPaid = []; C.co.cardPaidUsed = {};
      for (let j = 0; j < 1 + (k % 3); j++){ const bl = Object.assign({}, blq, {id: "stb-" + k + "x" + j, fp: "fb" + k + "_" + j, date: "2026-10-0" + (1 + j), state: "ready"}); pbx([bl], "stb"); if ((k + j) % 4 === 0) X.learnRows([bl], "sent"); else postq(bl); }
      const rows = []; for (let j = 0; j < 1 + (k % 4); j++) rows.push(mkq(k + "_" + j, {date: "2026-10-0" + (2 + j), state: (k + j) % 5 ? "ready" : "attention", goneSent: (k + j) % 7 === 0 ? {ok: true} : undefined}));
      pbx(rows, "stc");
      const all = X.cardPairs(X.__b);
      rows.forEach(r => { const a = all.get(r.id), o = X.cardPairOne(X.__b, r); if (!!(a && a.sure) !== !!(o && o.sure) || !!a !== !!o) diff++; });
    }
    ok(diff === 0, "(fourth) the button's answer and the press's always agree (300 sets, " + diff + " differences)");
  }

  // a card statement not yet said to be a card: nothing posted
  C.co.bankAccounts.push({id: "bc9", bank: "Axis Bank", last4: "7777", kind: "card?"});
  X.__b = {cid: "c1", cur: "stq", stmts: [{id: "stq", acctId: "bc9", kind: "card"}], rows: [{id: "stq-1", state: "ready", ledger: "Computer Expenses", debit: 5, credit: 0, date: "2026-10-01"}], postedTags: {}};
  X.__toasts = []; const gq2 = await X.postBankToTally();
  ok(gq2 === undefined && X.__toasts.some(t => /first say whether Axis Bank ··7777 is a credit card/.test(t)) && X.bankSendWhy(X.__b.rows[0], X.__b) === "card?", "a statement whose account is asked about is not posted until answered");
  // (L1) a bank's line to an account only asked about ("card?") keeps the bank code's voucher type
  C.choices["bank:bc9"] = {value: "Axis Card", state: "confirmed"}; C.co.bankAccounts.find(a => a.id === "bc9").ledger = "Axis Card";
  X.__b = {cid: "c1", cur: "stb", stmts: [{id: "stb", acctId: "ba1"}], rows: []};
  ok(X.vtypeFor({id: "stb-70", debit: 5, credit: 0}, "Axis Card") === "Contra", "(L1) to the ledger of an account only asked about, or of a group not known: the bank code's Contra kept");

  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
