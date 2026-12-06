/* ================================================================== */
/* Bank statements: upload, read, check, suggest, create, send to Tally */
/* ================================================================== */
const BANK_LEDGER_DEFAULTS = {charges:"Bank Charges", interest:"Interest Received", gstCash:"GST Electronic Cash Ledger", tds:"TDS Payable",
  advanceTax:"Advance Tax", pf:"PF Payable", esi:"ESI Payable", salary:"Salary Payable", cash:"Cash"};
const TALLY_GROUPS = ["Sundry Creditors","Sundry Debtors","Indirect Expenses","Direct Expenses","Indirect Incomes","Direct Incomes","Purchase Accounts","Sales Accounts",
  "Loans & Advances (Asset)","Loans (Liability)","Secured Loans","Unsecured Loans","Deposits (Asset)","Investments","Fixed Assets","Current Assets","Current Liabilities",
  "Duties & Taxes","Provisions","Capital Account","Reserves & Surplus","Bank Accounts","Bank OD A/c","Cash-in-Hand","Suspense A/c","Misc. Expenses (ASSET)"];
const BANK_STATES = {attention:"Needs a ledger", suggested:"Suggested", ready:"Ready", intally:"Already in Tally", ignored:"Ignored", sent:"Sent to Tally"};

/* ---------- storage: IndexedDB (large), kept per client ---------- */
const BankDB = {
  // (writes: how many times each key was written here, so a reading can tell it was written meanwhile: src/js/25 loadSales)
  mem: {}, dbp: null, mode: "starting", lost: false, writes: {},
  open(){
    if (this.dbp) return this.dbp;
    if (!idbOk(this)) return Promise.resolve(null);
    this.dbp = new Promise(ok => {
      let done = false;
      const finish = v => { if (!done){ done = true; this.db = v; this.mode = v ? "database" : (this.lsOk() ? "browser storage" : "memory only"); ok(v); } };
      // Safari can leave this request unanswered for files opened from disk: give up after 3 seconds
      setTimeout(() => { if (!done) this.late = true; finish(null); }, 3000);
      try {
        if (!window.indexedDB) return finish(null);
        const r = indexedDB.open(LocalOwner.db("tdsdesk-bank"), 1);
        r.onupgradeneeded = () => { try { r.result.createObjectStore("kv"); } catch (e){} };
        // (an answer after the 3 seconds: closed, the page goes on without it)
        r.onsuccess = () => { if (done) r.result.close(); else finish(idbWatch(this, r.result)); };
        r.onerror = () => finish(null);
        r.onblocked = () => finish(null);
      } catch (e){ finish(null); }
    });
    return this.dbp;
  },
  lsOk(){ try { localStorage.setItem("tdsdesk:bank:test", "1"); localStorage.removeItem("tdsdesk:bank:test"); return true; } catch (e){ return false; } },
  lsGet(k){ try { const v = localStorage.getItem("tdsdesk:bank:" + k); return v ? JSON.parse(v) : undefined; } catch (e){ return undefined; } },
  lsSet(k, v){ if (!idbOk(this)) return false; try { localStorage.setItem("tdsdesk:bank:" + k, JSON.stringify(v)); return true; } catch (e){ this.lost = true; return false; } },
  withTimeout(p, fallback){ return Promise.race([p, new Promise(ok => setTimeout(() => ok(fallback), 4000))]); },
  // late (next-noclients): what get answers when the database did not answer in time (late is set), not "nothing kept".
  // again (idb-closing, src/js/00-core.js idbGone): the connection was closed under the page: done once more on the
  // database opened again (a save kept only in memory was lost at the next reload; a read answered from memory, not the copy)
  async get(k, late, again){
    const db = await this.open();
    if (!db) return late !== undefined && this.late ? late : k in this.mem ? this.mem[k] : this.lsGet(k);
    let t = 0; const slow = new Promise(ok => { t = setTimeout(() => { if (late !== undefined) this.late = true; ok(late !== undefined ? late : this.mem[k]); }, 4000); });
    return Promise.race([new Promise(ok => { try { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result); q.onerror = () => ok(this.mem[k]); } catch (e){ ok(!again && idbGone(this, db, e) ? this.get(k, late, 1) : this.mem[k]); } }), slow]).finally(() => clearTimeout(t));
  },
  async set(k, v, again){
    if (!again) this.writes[k] = (this.writes[k] || 0) + 1;
    this.mem[k] = v;
    const db = await this.open();
    if (!db) return this.lsSet(k, v);
    return this.withTimeout(this.tx(db, again, st => st.put(v, k), () => this.set(k, v, 1)), false);
  },
  async del(k, again){
    delete this.mem[k];
    const db = await this.open();
    if (!db){ try { localStorage.removeItem("tdsdesk:bank:" + k); } catch (e){} return; }
    return this.withTimeout(this.tx(db, again, st => st.delete(k), () => this.del(k, 1)), false);
  },
  // a write: true when kept; redo() once when the connection was closed under it (before it began, or cut short)
  tx(db, again, f, redo){
    return new Promise(ok => {
      const re = e => ok(!again && idbGone(this, db, e) ? redo() : false);
      // (an error ends in the abort: answered there, with the second try's answer when the connection was closed under it)
      try { const tx = db.transaction("kv", "readwrite"); f(tx.objectStore("kv")); tx.oncomplete = () => ok(true); tx.onabort = () => setTimeout(re, 0); } catch (e){ re(e); }
    });
  }
};
function B(){ return S.bank; }
// file pickers live outside the redrawn screen, so a refresh while a file dialog is open cannot lose the choice
function ensureFileInputs(){
  [["bankIn", true, ".xlsx,.xls,.xlsm,.csv,.txt,.pdf,.jpg,.jpeg,.png,.webp,image/*"], ["ledIn", false, ".xlsx,.xls,.csv,.xml"], ["bookIn", false, ".xlsx,.xls,.csv"], ["salesIn", true, "application/pdf,image/*,.pdf,.jpg,.jpeg,.png,.webp,.xlsx,.xls,.csv,.json"]].forEach(([id, multi, accept]) => {
    if (document.getElementById(id)) return;
    const el = document.createElement("input");
    el.type = "file"; el.id = id; el.hidden = true; el.accept = accept; if (multi) el.multiple = true;
    document.body.appendChild(el);
  });
}
// quiet (next-fix-freezes-2, FINCOM-APP-STAGING-K on Purchase: 2 s in the click): the bank data read for another page
// (renderNow: Purchase shows the bank's ledgers), whose caller draws the page once it is read. Not drawn here as well: the
// page was drawn once more inside the drawing that asked (the whole of Purchase twice in the click), and three times more
// when the statement came (openStatement, loadBank, the caller), each a whole drawing of every bill
async function loadBank(cid, quiet){
  bankFlush();
  S.bank = {cid, loading: true, stmts: [], cur: null, rows: [], rules: [], ledgers: {list: [], importedAt: ""}, newLed: [], keys: {}, books: {},
    filter: "review", grouped: false, showSettings: false, q: "", limit: 100, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0};
  if (!quiet) render();
  const [stmts, rules, ledgers, newLed, keys, wrules, books, hist, salesRef, postedTags] = await Promise.all([
    BankDB.get("stmts:" + cid), BankDB.get("rules:" + cid), BankDB.get("ledgers:" + cid), BankDB.get("newled:" + cid), BankDB.get("keys:" + cid), BankDB.get("wrules:" + cid), BankDB.get("books:" + cid), BankDB.get("hist:" + cid), BankDB.get("sales:" + cid), BankDB.get("posted:" + cid)]);
  if (S.bank && S.bank.cid === cid) S.bank.salesRef = salesRef || [];
  if (!S.bank || S.bank.cid !== cid) return;
  if (await bankHeal(cid, stmts, keys)) return loadBank(cid, quiet);
  // the ledger list kept in this browser is only a copy: the client's one list (Ledgers) is what the bank uses, and a
  // shorter copy here never replaces it (review of 02-Oct-2026)
  Object.assign(S.bank, {postedTags: postedTags || {}, stmts: stmts || [], rules: rules || [], wrules: wrules || [], ledgers: Ledgers.fromBrowser(cid, ledgers), newLed: newLed || [], keys: keys || {}, books: books || {}, hist: hist && hist.rows ? hist : {rows: {}}, loading: false});
  S.bank.histVer++;
  // a statement whose bank account is missing from the client gets it back, with its confirmed ledger (src/js/60)
  if (typeof bankHealAccounts === "function") bankHealAccounts(CO(cid), S.bank.stmts);
  if (S.bank.stmts.length) await openStatement(S.bank.stmts[S.bank.stmts.length - 1].id, quiet);
  if (!quiet) render();
  if (bridgeLive(CO(cid))) bankAutoSync(false);
  else Ledgers.load(cid);
}
async function openStatement(sid, quiet){
  const b = B(); if (!b) return;
  bankFlush();
  b.cur = sid; b.rows = (await BankDB.get("stmt:" + b.cid + ":" + sid)) || [];
  const st0 = b.stmts.find(s => s.id === sid);
  if (st0 && st0.n > b.rows.length && await bankHeal(b.cid, b.stmts, null, 1)) b.rows = (await BankDB.get("stmt:" + b.cid + ":" + sid)) || [];
  // rows still undecided pick up whatever was learnt since this statement was last open
  if (b.rows.some(r => r.state === "attention" || (r.state === "suggested" && r.source !== "history"))) suggestAll(b.rows, true); b.limit = 100; b.pendingRule = null; b.sel.clear(); b.sticky.clear(); b.undo = null;
  const n = b.rows.filter(r => r.state === "attention").length;
  b.filter = n || b.rows.some(r => r.state === "suggested") ? "review" : "ready";
  if (!quiet) render();
  if (bridgeLive()) bankAutoSync(false);
  // 26-Oct-2026: its lines a posting of this computer already put in Tally show as posted (src/js/24 bankHealOpen)
  if (typeof bankHealOpen === "function") bankHealOpen().catch(() => {});
}
function curStmt(){ const b = B(); return b && b.stmts.find(s => s.id === b.cur); }
// Self-heal (owner, 26-Oct-2026): this browser lost a client's statements (Safari clearing its storage, a cleared site)
// while its sync marks still say it has them, so the sync never fetches them again. When a statement the cloud holds
// (a sync mark, or a row fingerprint pointing at it) is missing here, or its rows are (force), this client's bank records
// are read in one query, sync marks aside, and what is missing is written here. Nothing is deleted; a deleted statement
// stays deleted. Once per client per page load (a failed read is tried again).
async function bankHeal(cid, stmts, keys, force){
  const done = bankHeal.done = bankHeal.done || {};
  if (done[cid] || typeof Cloud !== "object" || !Cloud.on() || !Cloud.st.firm) return false;
  const have = new Set((stmts || []).map(s => s.id)), m = Cloud.marks();
  const lost = force || Object.values(keys || {}).some(s => !have.has(s)) ||
    Object.keys(m).some(k => { const p = k.split("|"); return p[0] === "bank_stmt" && p[1] === cid && m[k] !== "gone" && !have.has(String(p[2]).split(":")[1]); });
  if (!lost) return false;
  let recs;
  try { recs = await Cloud.api("records?select=kind,id,data,deleted&client_id=eq." + encodeURIComponent(cid) + "&kind=in.(bank_stmt,bank_rows,bank_meta)", {timeout: 60000}); } catch (e){ return false; }
  done[cid] = 1;
  const list = ((await BankDB.get("stmts:" + cid)) || []).slice(), n0 = list.length, parts = {};
  let meta = null, wrote = 0;
  for (const r of recs || []){
    if (r.deleted || !r.data) continue;
    const sid = String(r.id).split(":")[1];
    if (r.kind === "bank_meta") meta = r.data;
    else if (r.kind === "bank_stmt"){ if (!list.some(s => s.id === sid)) list.push(r.data); }
    else (parts[sid] = parts[sid] || [])[+String(r.id).split(":")[2] || 0] = r.data.rows || [];
  }
  if (list.length > n0){ await BankDB.set("stmts:" + cid, list); wrote++; }
  for (const sid of Object.keys(parts)){
    const k = "stmt:" + cid + ":" + sid;
    const st = list.find(s => s.id === sid), ps = parts[sid], all = [];
    for (let p = 0; ps[p]; p++) all.push(...ps[p]);         // the parts in order, up to the first one missing
    if (st && all.length > ((await BankDB.get(k)) || []).length){ await BankDB.set(k, all); wrote++; }
  }
  if (meta){
    const kk = (await BankDB.get("keys:" + cid)) || {};
    Object.entries(meta.keys || {}).forEach(([k, s]) => { if (!(k in kk) && list.some(x => x.id === s)) kk[k] = s; });
    await BankDB.set("keys:" + cid, kk);
    for (const [k, v] of [["rules", meta.rules], ["newled", meta.newLed], ["hist", meta.hist]]){ const x = await BankDB.get(k + ":" + cid); if (v && !(x && (x.length || (x.rows && Object.keys(x.rows).length)))) await BankDB.set(k + ":" + cid, v); }
  }
  return wrote > 0;
}
// a statement of this client already here, opened (on another client's page: that client is opened)
async function bankOpenHeld(cid, sid, name){
  if (!B() || B().cid !== cid){ await openCompany(cid); S.tab = "bank"; await loadBank(cid); }
  await openStatement(sid);
  toast("This statement is already in FinCom" + (name ? ", under " + name : "") + " — opened it.");
}
let bankSaveTimer = null;
// BANK_REV: moved by every save of the bank lines (a line's state changed in place, the number of lines the same), so the
// Post to Tally figures kept for a drawing are worked out again (postRev, src/js/59)
let BANK_REV = 0;
function saveBank(what){
  const b = B(); if (!b) return;
  BANK_REV++;
  if (typeof cloudSoon === "function") setTimeout(cloudSoon, 950);     // after the rows are kept here
  const cid = b.cid;
  if (!what || what.rows){
    const sid = b.cur, rows = b.rows;
    // the write waiting is another statement's (another statement or client opened since): written now, never dropped
    // (audit of 22-Nov-2026: one timer for all, so a save on statement B cancelled A's)
    if (saveBank.k !== cid + ":" + sid) bankFlush(); else clearTimeout(bankSaveTimer);
    saveBank.k = cid + ":" + sid;
    saveBank.run = () => {
      bankSaveTimer = null; saveBank.k = "";
      const st = b.stmts.find(s => s.id === sid);
      // its links to bills and invoices, for the other statements' suggestions (bankClaims, src/js/22-bank-guards.js)
      if (st){ st.counts = countStates(rows); st.links = bankLinks(rows); BankDB.set("stmts:" + cid, b.stmts); }
      return BankDB.set("stmt:" + cid + ":" + sid, rows);
    };
    bankSaveTimer = setTimeout(saveBank.run, 900);
  }
  if (what && what.stmts) BankDB.set("stmts:" + cid, b.stmts);
  if (what && what.rules) BankDB.set("rules:" + cid, b.rules);
  if (what && what.wrules) BankDB.set("wrules:" + cid, b.wrules || []);
  if (what && what.posted) BankDB.set("posted:" + cid, b.postedTags || {});
  if (what && what.ledgers) BankDB.set("ledgers:" + cid, b.ledgers);
  if (what && what.newLed) BankDB.set("newled:" + cid, b.newLed);
  if (what && what.keys) BankDB.set("keys:" + cid, b.keys);
  if (what && what.books) BankDB.set("books:" + cid, b.books);
  if (what && what.hist){ clearTimeout(saveBank.histTimer); saveBank.histTimer = setTimeout(() => BankDB.set("hist:" + cid, b.hist), 700); }
}
// the bank lines' write waiting, done now (the page closing, another statement or client opened, a cloud sync)
function bankFlush(){ if (bankSaveTimer){ clearTimeout(bankSaveTimer); return saveBank.run(); } }
window.addEventListener("pagehide", bankFlush);
function countStates(rows){ const c = {}; rows.forEach(r => { if (!(typeof bankAside === "function" && bankAside(r))) c[r.state] = (c[r.state] || 0) + 1; }); return c; }

/* ---------- reading cells ---------- */
function cellText(v){
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).replace(/\s+/g, " ").trim();
}
function bankAmount(v){
  if (v == null || v === "") return null;
  if (typeof v === "number") return isFinite(v) ? v : null;
  // (a minus as U+2212 or a dash, as PDF-to-Excel copies write it; 1.234,50 is no Indian figure, never read as 1.2345:
  // next-fix-audit-imports)
  if (/\.\d{3},\d{1,2}$/.test(String(v).trim())) return null;
  let s = String(v).replace(/[₹,\s]/g, "").replace(/^(rs\.?|inr)/i, "").replace(/^[\u2212\u2013\u2014](?=\d)/, "-");
  if (!s || /^[-–—]+$/.test(s)) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)){ neg = true; s = s.slice(1, -1); }
  if (/\d-$/.test(s)){ neg = true; s = s.slice(0, -1); }          // "500.00-": a trailing minus
  if (/dr\.?$/i.test(s)){ neg = true; s = s.replace(/dr\.?$/i, ""); }
  s = s.replace(/cr\.?$/i, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  return isFinite(n) ? (neg ? -Math.abs(n) : n) : null;
}
function bankDate(v){
  if (v == null || v === "") return "";
  if (v instanceof Date && !isNaN(v)) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000 && v < 80000 && window.XLSX){
    const d = XLSX.SSF.parse_date_code(v);
    return d ? toIsoDate(d.d, d.m, d.y, 2000) : "";
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return toIsoDate(m[3], m[2], m[1], 2000);
  m = s.match(/^(\d{1,2})[\/\-.\s](\d{1,2})[\/\-.\s](\d{2,4})\b/);
  if (m) return toIsoDate(m[1], m[2], m[3], 2000);
  m = s.match(/^(\d{1,2})[\/\-.\s]?(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[\/\-.\s,]*(\d{2,4})\b/i);
  if (m) return toIsoDate(m[1], MONTHS[m[2].toLowerCase()], m[3], 2000);
  return "";
}
const BANK_HDR = [
  ["valueDate", /^value\s*d(ate|t)\.?$|value\s*date/i],
  ["date", /^(s\.?\s*no\.?\s*)?(txn|tran|transaction|post(ing)?|trans)?\.?\s*date$|^date$|^dt\.?$|transaction\s*date|^tran\s*date|^txn\s*date/i],
  ["balance", /^bal(ance)?\b|balance/i],
  ["drcr", /^(dr\s*\/\s*cr|cr\s*\/\s*dr|debit\s*\/\s*credit|txn\s*type|type)$/i],
  ["debit", /withdrawal|^debit|debit\s*amount|^dr\.?$|dr\.?\s*amount|paid\s*out|withdrawn/i],
  ["credit", /deposit|^credit|credit\s*amount|^cr\.?$|cr\.?\s*amount|paid\s*in|received/i],
  ["amount", /^(transaction\s*)?amount|amount\s*\(/i],
  ["ref", /chq|cheque|ref(erence)?(\s*no)?|instrument|utr/i],
  ["narr", /narration|particulars|description|remarks|details|transaction\s*info/i]
];
function classifyHeader(text){
  const t = cellText(text);
  if (!t || t.length > 60) return "";
  for (const [k, re] of BANK_HDR) if (re.test(t)) return k;
  const joined = t.replace(/\s+/g, "");                 // "Withdra wal (Dr)" -> "Withdrawal(Dr)"
  if (joined !== t) for (const [k, re] of BANK_HDR) if (re.test(joined)) return k;
  return "";
}
// Find the heading row and which column holds what
function findHeader(grid){
  for (let i = 0; i < Math.min(grid.length, 80); i++){
    const row = grid[i] || [];
    const next = grid[i + 1] || [];
    const cols = {};
    const width = Math.max(row.length, next.length);
    for (let c = 0; c < width; c++){
      let k = classifyHeader(row[c]);
      // two-line headings: "Withdrawal" / "Amt."
      if (!k && cellText(row[c]) && cellText(next[c]) && !bankDate(next[c]) && bankAmount(next[c]) === null) k = classifyHeader(cellText(row[c]) + " " + cellText(next[c]));
      if (!k) continue;
      if (k === "drcr" && cols.drcr !== undefined) continue;          // Kotak: a second Dr/Cr belongs to the balance
      if (cols[k] === undefined) cols[k] = c;
    }
    if (cols.date === undefined && cols.valueDate !== undefined){ cols.date = cols.valueDate; }
    const hasAmounts = (cols.debit !== undefined && cols.credit !== undefined) || cols.amount !== undefined;
    if (cols.date !== undefined && cols.narr !== undefined && hasAmounts) return {at: i, cols};
  }
  return null;
}
const BANK_NAMES = [["HDFC","HDFC Bank"],["ICIC","ICICI Bank"],["SBIN","State Bank of India"],["UTIB","Axis Bank"],["KKBK","Kotak Mahindra Bank"],["PUNB","Punjab National Bank"],
  ["BARB","Bank of Baroda"],["YESB","Yes Bank"],["IDFB","IDFC First Bank"],["INDB","IndusInd Bank"],["CNRB","Canara Bank"],["UBIN","Union Bank of India"],["BKID","Bank of India"],
  ["CBIN","Central Bank of India"],["IDIB","Indian Bank"],["UCBA","UCO Bank"],["FDRL","Federal Bank"],["RATN","RBL Bank"],["AUBL","AU Small Finance Bank"],["IOBA","Indian Overseas Bank"],["MAHB","Bank of Maharashtra"],["PSIB","Punjab & Sind Bank"],
  ["SIBL","South Indian Bank"],["IBKL","IDBI Bank"]];
// lines: the heading (above the column headings; a PDF's text outside the table). tail: a sheet's undated rows under the
// headings (wrapped narrations, footers): read for the number and the balances, never for the bank's name while the
// heading names one (fix round 2 of 04-Dec-2026: "NEFT TO HDFC BANK LTD" in a wrapped narration made an ICICI sheet HDFC's)
// (bankNameIn inside: the source-loading tests take statementMeta alone)
function statementMeta(lines, tail){
  // The bank by name (next-fix-upload-say, check round 2 of fix round 3: an address the skips missed still decided the
  // bank and refused the client's own masked statement as "of another bank"). Every mention of a bank, by its full name
  // or a common short one (SBI, PNB, Kotak Bank ...), counts, except a mention inside a longer one ("Bank of India" in
  // "Central Bank of India", "Indian Bank" in "South Indian Bank") and the DICGC line's "Reserve Bank of India". The
  // heading's bank is sure (.sure, statementMeta bankBy "head") only when it is the one bank mentioned at all and its full
  // name stands on a title line (the name with only "Ltd", "Statement of Account", "<place> Branch" and the like beside
  // it); anything else is a guess, matched by its last four digits as before the branch (src/js/22-bank-guards.js
  // bankAccIs). The name: a title line's bank first; else a mention that is not an address ("Near / Opp. / In front of
  // <bank>", "<bank> Colony / Layout / Apartments ..." on the same line, never across a line break); else none
  const SHORT_RE = {SBIN: "SBI", PUNB: "PNB", BARB: "BOB", BKID: "BOI", KKBK: "Kotak(?:\\s*Bank)?", HDFC: "HDFC", ICIC: "ICICI", UTIB: "Axis",
    CNRB: "Canara", UBIN: "Union\\s*Bank", IBKL: "IDBI", IDFB: "IDFC", INDB: "IndusInd", CBIN: "Central\\s*Bank", UCBA: "UCO", RATN: "RBL",
    IOBA: "IOB", PSIB: "Punjab\\s*(?:and|&)\\s*Sind", MAHB: "Maharashtra\\s*Bank"};
  const bankNameIn = (t, shorts) => {
    const all = [];
    for (const b of BANK_NAMES) for (const [re, full] of [[b[1].replace(/ /g, "\\s*"), 1]].concat(shorts && SHORT_RE[b[0]] ? [[SHORT_RE[b[0]], 0]] : [])){
      const g = new RegExp("\\b" + re + "\\b", "gi");
      let m;
      while ((m = g.exec(t))) all.push({at: m.index, end: m.index + m[0].length, b, full});
    }
    const line = x => t.slice(t.lastIndexOf("\n", x.at) + 1, (t.indexOf("\n", x.end) + 1 || t.length + 1) - 1);
    const ment = all.filter(x => !all.some(y => y !== x && y.at <= x.at && y.end >= x.end && y.end - y.at > x.end - x.at) &&
      !/\breserve\s*$/i.test(t.slice(Math.max(0, x.at - 12), x.at)));
    if (!ment.length) return null;
    // (check round 1 of fix round 4: a line is a title only above the customer's details, never below a Name / Address /
    // Customer label or a line that ends with a comma, where it is the customer's address wrapped: "Flat 4, Building 2," / "Bank of Baroda")
    const above = x => t.slice(0, t.lastIndexOf("\n", x.at) + 1), wrapped = x => /,[ \t]*\n[ \t]*$/.test(above(x));
    // (check round 1 of fix round 1 of 06-Dec: a landmark word anywhere before the name on its line is an address, never a
    // title, even inside a "Branch : ..." line: "Branch : FC Road Opp. Bank of Baroda", "Behind <bank> Main Branch")
    const LAND = /(?:\bnear|\bnr|\bopp|\bopposite|\bb\s*\/\s*h|\bbehind|\bbesides?|\bnext\s*to|\badj|\badjacent|\badjoining|\babove|\bbelow|\bin\s*front|\bfacing|\bclose\s*to)\b/i;
    const title = x => { const ls = t.lastIndexOf("\n", x.at) + 1, l = line(x); const rest = l.slice(0, x.at - ls) + " " + l.slice(x.end - ls);
      if (wrapped(x) || LAND.test(l.slice(0, x.at - ls)) || /^[ \t]*(?:customer|name|address|addr)\b/im.test(above(x))) return false; return !rest
      .replace(/(?:[a-z.&'\-]+\s+){0,4}branch\b(?:\s*[:\-]\s*[a-z .&'\-]{0,30}$)?/gi, " ")
      .replace(/\b(?:the|ltd|limited|statements?|of|accounts?|a\/c|ac|acct|details|detailed|savings|current|overdraft|od|cc|cash|credit|e-?statement|customer|copy|transactions?|history|passbook|bank)\b/gi, " ")
      .replace(/[\s.,:;\-–|()]+/g, ""); };
    // (the place word before the name only on the name's own line, never on a title line: "... given below" / "STATE BANK OF INDIA")
    const addr = x => wrapped(x) || place(x), place = x => !title(x) && /(?:\bnear|\bnr|\bopp|\bopposite|\bb\s*\/\s*h|\bbehind|\bbesides?|\bnext\s*to|\badj|\badjacent|\badjoining|\babove|\bbelow|\bin\s*front|\bfacing|\bclose\s*to)(?:[ \t]*(?:to|of|by)\b)?[ \t.:,\-]*$/i.test(t.slice(Math.max(t.lastIndexOf("\n", x.at) + 1, x.at - 24), x.at)) ||
      (!title(x) && /^[ \t]+(?:colony|layout|nagar|chowk|building|bldg|compound|lane|atm|circle|square|complex|marg|road|street|cross|quarters|apartments?|apts?|bhavan|bhawan|towers?|society|chs|staff|officers|employees|flats|enclave|residency|plaza|house)\b/i.test(t.slice(x.end, x.end + 16)));
    // (a short name names the bank only on a title line: "Axis Mall" in an address is no bank's name)
    const kept = ment.filter(x => !addr(x)), tl = kept.filter(title), from = tl.length ? tl : kept.filter(x => x.full);
    const codes = new Set(ment.map(x => x.b[0]));
    // (every mention dropped only for a line above ending with a comma: the bank as base named it, its first full name in
    // the list, never sure; fix round 1 of 06-Dec: "Dear Customer," / "STATE BANK OF INDIA" was named "Bank". A place
    // word or a locality word still names no bank: "Indian Bank Staff Colony")
    if (!from.length){ const f = BANK_NAMES.find(b => ment.some(x => x.full && x.b === b && !place(x))); return f ? Object.assign(f.slice(), {sure: false, fb: true}) : null; }
    const b = from.reduce((a, x) => BANK_NAMES.indexOf(x.b) < BANK_NAMES.indexOf(a.b) ? x : a).b;
    // (sure only on the heading's first line, above every customer line: fix round 1 of 06-Dec, an unlabelled customer
    // address that names another bank in any form ("Behind <bank> Main Branch", "Opp." / "<bank>", "C/o" / "<bank>") is
    // never the statement's sure bank; anything below the first line is a guess, base's last-4 match)
    const first = x => !/\S/.test(t.slice(0, t.lastIndexOf("\n", x.at) + 1));
    return Object.assign(b.slice(), {sure: codes.size === 1 && tl.some(x => x.full && first(x))});
  };
  const head = lines.join("\n"), txt = tail && tail.length ? head + "\n" + tail.join("\n") : head;
  const meta = {};
  const ac = txt.match(/(?:a\/?c|account)\s*(?:no|number|num)?\.?\s*[:\-]?\s*([0-9Xx*]{6,20})/i);
  if (ac) meta.acct = ac[1].toUpperCase();
  // ICICI's "DETAILED STATEMENT" heading: "Transactions List - -<COMPANY> (INR) - <account>"; it wins over an IFSC in a narration
  const icici = txt.match(/transactions?\s+list\s*-.*\([A-Z]{3}\)\s*-\s*(\d{9,18})/i);
  if (icici) meta.acct = icici[1];
  // the IFSC: labelled ("IFSC", "IFS Code"), or one of the bank the statement names: never just any IFSC-shaped word, which
  // may be a party's in a narration (audit of 22-Nov-2026: SBI read as Axis Bank, a new account each statement)
  // the bank by name: the heading's, else (a guess, meta.bankBy "guess": never enough to refuse an account, bankAccIs) the tail's
  // (check round 1 of fix round 1 of 06-Dec: a heading named only by the fallback keeps that name, as base named it from
  // the heading; a narration's other bank in the tail never names the statement nor lends it an IFSC-shaped word)
  const inHead = bankNameIn(head, 1), byName = inHead || bankNameIn(txt), U = txt.toUpperCase(), HU = head.toUpperCase();
  const IFSC_RE = /IFS(?:C)?(?:\s*CODE)?\s*[:\-]?\s*([A-Z]{4}0[A-Z0-9]{6})\b/;
  // (a labelled IFSC under the headings only of the bank the heading names: a narration's "IFSC HDFC0..." is the party's.
  // Only when the heading's bank is sure. Not sure (fix round 2 of 06-Dec: a landmark, a wrapped address line, a name the
  // fallback found, or no bank in the heading at all): the IFSC exactly as before the branch, a labelled one anywhere, else
  // one of the first bank in the list that the whole text names; never a code picked by a narration's or an address's bank)
  const keyed = b => b && U.match(new RegExp("\\b(" + b[0] + "0[A-Z0-9]{6})\\b")), tIfsc = U.match(IFSC_RE);
  const ifsc = inHead && inHead.sure ? HU.match(IFSC_RE) || (tIfsc && tIfsc[1].slice(0, 4) === inHead[0] ? tIfsc : null) || keyed(inHead)
    : tIfsc || keyed(BANK_NAMES.find(b => new RegExp("\\b" + b[1].replace(/ /g, "\\s*"), "i").test(txt)));
  if (ifsc && !(icici && ifsc[1].slice(0, 4) !== "ICIC")) meta.ifsc = ifsc[1];
  const byIfsc = meta.ifsc && BANK_NAMES.find(b => b[0] === meta.ifsc.slice(0, 4));
  meta.bank = icici ? "ICICI Bank" : byIfsc ? byIfsc[1] : byName ? byName[1] : "";
  // (an IBKL IFSC is also a co-operative bank's that clears through IDBI: named IDBI Bank only when the heading says IDBI,
  // else by the heading's own bank title, "<name> Co-operative Bank Ltd", when it has one; check round 2 of fix round 3;
  // only a line that reads as a bank's own name, never "Account Type : Savings Bank" or "Bank Account": check round 1 of fix round 4)
  const coop = byIfsc && byIfsc[0] === "IBKL" && !/\bIDBI\b/i.test(head) && lines.map(l => String(l).split(/\s+[-–|]\s+|\s+statement\b/i)[0].trim()).find(l => /\bbank\b/i.test(l) && l.length <= 60 && !bankNameIn(l) &&
    /co-?op|sahakari|urban|nagrik|gramin|bank\s*(?:ltd|limited)\b/i.test(l) && !/:|\b(?:savings|current|account|branch)\b/i.test(l));
  if (coop) meta.bank = coop;
  // (check round 1 of fix round 2 of 06-Dec: an IFSC read while the heading's bank is not sure names the statement as before
  // the branch, but is sure only when it stands labelled in the heading itself; one from a row under the headings may be a
  // party's in a narration: a guess, so the own account is matched by its last four as before the branch, never refused
  // as "of another bank")
  const hIfsc = HU.match(IFSC_RE), ifscSure = icici || (inHead && inHead.sure) || (hIfsc && hIfsc[1] === meta.ifsc);
  if (meta.bank) meta.bankBy = icici || (byIfsc && ifscSure) ? "ifsc" : inHead && inHead.sure ? "head" : "guess";
  const D = "(\\d{1,2}[\\s\\/.\\-][A-Za-z0-9]{2,9}[\\s\\/.\\-]\\d{2,4}|\\S+)", per = txt.match(new RegExp("(?:from|period)(?:\\s*date)?\\s*[:\\-]?\\s*" + D + "\\s*(?:to|-)(?:\\s*date)?\\s*[:\\-]?\\s*" + D, "i"));
  if (per){ meta.from = bankDate(per[1]); meta.to = bankDate(per[2]); }
  const ob = txt.match(/(?:opening\s*bal(?:ance)?|bal(?:ance)?\s*(?:brought|b\/)\s*f(?:or)?w?(?:ar)?d?|b\/f\s*bal(?:ance)?)[^0-9\-]{0,20}(-?[\d,]+\.\d{2})\s*(dr|cr)?/i);
  if (ob) meta.opening = bankAmount(ob[1] + (ob[2] || ""));
  const cb = txt.match(/closing\s*balance[^0-9\-]{0,20}(-?[\d,]+\.\d{2})\s*(dr|cr)?/i);
  if (cb) meta.closing = bankAmount(cb[1] + (cb[2] || ""));
  // a balance printed with Cr is in credit: never read as an overdraft (checkBalances)
  if ((ob && /cr/i.test(ob[2] || "")) || (cb && /cr/i.test(cb[2] || ""))) meta.crPrinted = true;
  return meta;
}
// Turn cells into transactions; join narration lines that wrap onto the next row
// opts.guess: the columns were placed by the words' x position (PDF text, OCR), so a Withdrawal or Deposit column does not
// state a line's direction: such a line may still be turned round to fit its balance (re-review of the bank audit); a
// printed Dr/Cr or a minus still states it
function rowsFromCells(list, cols, getCell, rowText, opts){
  const out = [];
  let lastWasTxn = false, totals = false, cut = false;          // cut: a dated row above was not taken as a line
  for (const raw of list){
    const g = k => cols[k] === undefined ? "" : getCell(raw, cols[k]);
    // the statement's summary (HDFC: "Opening Balance | Debits | Credits | Closing Bal", its figures on the next row) is
    // not a transaction: an opening balance of 38,737.70 read as a date, the year's debits and credits as its amounts
    if (totals){ totals = false; const dc = g("date"); if (!/[a-z]{3}/i.test(rowText ? rowText(raw) : "") && !(typeof dc === "string" && bankDate(dc))){ lastWasTxn = false; continue; } }
    if (/opening\s*bal.*\b(debits?|withdrawals?|dr)\b.*\b(credits?|deposits?|cr)\b.*closing\s*bal/i.test(rowText ? rowText(raw) : "")){ totals = true; lastWasTxn = false; continue; }
    const date = bankDate(g("date"));
    let debit = bankAmount(g("debit")), credit = bankAmount(g("credit")), dirSure = !(opts && opts.guess) && cols.debit !== undefined && cols.credit !== undefined;
    if (cols.amount !== undefined){
      const a = bankAmount(g("amount")), t = cellText(g("drcr")).toUpperCase();
      if (a !== null){
        dirSure = a < 0 || /^[DC]|DR|CR|DEBIT|CREDIT|WITHDRAW|DEPOSIT/.test(t);
        if (/^D|DR|DEBIT|WITHDRAW/.test(t) || (a < 0 && !/CR/.test(t))){ debit = Math.abs(a); credit = null; }
        else { credit = Math.abs(a); debit = null; }
      }
    }
    const balRaw = g("balance");
    let balance = bankAmount(balRaw);
    const narr = cellText(g("narr")), ref = cellText(g("ref"));
    if (!date){
      const hasMoney = (debit || credit || balance !== null);
      const whole = rowText ? rowText(raw) : narr;
      const isFooter = /(opening|closing)\s*bal|total|page\s*\d|statement\s*summary|summary|generated\s*on|dr\s*count|cr\s*count|end\s*of\s*statement|\*{3,}/i.test(whole);
      if (!hasMoney && narr && lastWasTxn && !isFooter && !cellText(g("ref"))) out[out.length - 1].narr += " " + narr;
      else lastWasTxn = false;
      continue;
    }
    if (!debit && !credit){ if (["debit", "credit", "amount"].some(k => /\d/.test(cellText(g(k))) && bankAmount(g(k)) === null)) out.unread = (out.unread || 0) + 1; lastWasTxn = false; cut = true; continue; }
    // a line with money in both its Withdrawal and its Deposit column is no transaction (a totals row): said, never made
    if (debit && credit && cols.debit !== undefined && cols.credit !== undefined){ out.unread = (out.unread || 0) + 1; lastWasTxn = false; cut = true; continue; }
    lastWasTxn = true;
    // dirSure: the file states the direction (checkBalances never turns such a line round)
    out.push({date, valueDate: bankDate(g("valueDate")), narr, ref, page: raw.page || null, debit: debit ? Math.abs(debit) : 0, credit: credit ? Math.abs(credit) : 0, balance, dirSure});
    if (opts && opts.mark) opts.mark(out[out.length - 1], raw, cut);
    cut = false;
  }
  return out;
}
/* ---------- Excel / CSV ---------- */
// A workbook from its bytes. A real Excel file (zip, or the old binary) is read with opt (its date cells as dates);
// anything else (CSV, text, or an HTML or XML table called .xls, as many banks and portals export) keeps every cell as
// written, so 05/09/26 stays 5 September and invoice 00123 stays 00123 (SheetJS reads such text US-style: next-fix-audit-imports)
function xlsxBook(buf, opt){
  const b = ArrayBuffer.isView(buf) ? buf : new Uint8Array(buf);
  return XLSX.read(b, (b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf) ? Object.assign({type: "array"}, opt) : {type: "array", raw: true});
}
// A sheet's rows, up to its last cell with a value (a cell formatted far down stretches the range to a million empty
// rows). keep: a number Excel shows with leading zeros (00123) as that text
function xlsxRows(ws, o, keep){
  let r = -1, c = -1;
  for (const k in ws){ const x = ws[k]; if (k[0] === "!" || !x || x.v == null || x.v === "") continue;
    const a = XLSX.utils.decode_cell(k); if (a.r > r) r = a.r; if (a.c > c) c = a.c;
    if (keep && x.t === "n" && /^0\d+$/.test(x.w || "")){ x.t = "s"; x.v = x.w; } }
  if (ws["!ref"] && r >= 0){ const g = XLSX.utils.decode_range(ws["!ref"]); g.e.r = Math.min(g.e.r, r); g.e.c = Math.min(g.e.c, c); ws["!ref"] = XLSX.utils.encode_range(g); }
  return XLSX.utils.sheet_to_json(ws, Object.assign({header: 1, raw: true, defval: ""}, o));
}
async function gridsFromSheet(file){
  await ensureXlsx();
  if (!window.XLSX) throw {code: "xlsx_missing"};
  const wb = xlsxBook(await file.arrayBuffer(), {cellDates: true, raw: false, dateNF: "dd/mm/yyyy"});
  return wb.SheetNames.map(n => xlsxRows(wb.Sheets[n], {blankrows: false}));
}
async function parseSheetStatement(file){
  const grids = await gridsFromSheet(file);
  for (const grid of grids){
    const h = findHeader(grid);
    if (!h) continue;
    const top = grid.slice(0, h.at).map(r => r.map(cellText).filter(Boolean).join(" "));
    const tail = grid.slice(h.at + 1).filter(r => !bankDate(r[h.cols.date])).map(r => r.map(cellText).filter(Boolean).join(" "));
    const meta = statementMeta(top, tail);
    // each amount is a cell's own value under its own Withdrawal or Deposit heading (r.cell; checkBalances: gaps). Not so:
    // one Amount column with a Dr/Cr or Type column beside it (that column may be the balance's, or name the instrument);
    // a sheet with a second heading row further down (another account's lines pasted under); a row with cells beyond the
    // headings or whose Value Date is no date (its cells shifted: a comma in a CSV's narration)
    const c = h.cols, own = c.debit !== undefined && c.credit !== undefined && c.amount === undefined && !grid.slice(h.at + 1).some(r => classifyHeader((r || [])[c.date]) === "date");
    const wide = Math.max(...[grid[h.at] || [], grid[h.at + 1] || []].map((r, k) => k && r.some(x => bankDate(x)) ? 0 : r.reduce((a, x, i) => cellText(x) ? i + 1 : a, 0)));
    // nor a row with more or fewer cells than the file's dated rows mostly have (shifted inside the headings' width), nor
    // the line after a dated row that was not taken as a line (review 3)
    const last = r => (r || []).reduce((a, x, i) => cellText(x) ? i : a, -1), n = {};
    grid.slice(h.at + 1).forEach(r => { if (bankDate((r || [])[c.date])) n[last(r)] = (n[last(r)] || 0) + 1; });
    const usual = +Object.keys(n).sort((x, y) => n[y] - n[x])[0];
    const mark = (r, raw, cut) => { if (own && !cut && last(raw) === usual && !raw.slice(wide).some(x => cellText(x)) && (c.valueDate === undefined || c.valueDate === c.date || !cellText(raw[c.valueDate]) || bankDate(raw[c.valueDate]))) r.cell = true; };
    const rows = rowsFromCells(grid.slice(h.at + 1), h.cols, (r, c2) => r[c2], r => r.map(cellText).filter(Boolean).join(" "), {mark});
    return {meta, rows, source: "sheet"};
  }
  throw {code: "bank_no_header"};
}
/* ---------- PDF with text inside: rebuild the table from word positions ---------- */
const MONEY_TOKEN = /^-?[\d,]+\.\d{2}(cr|dr|-)?$/i;        // "500.00-": a trailing minus (bankAmount)
const DATE_TOKEN = /^(\d{1,2}[\/\-.](\d{1,2}|[a-z]{3,9})[\/\-.]\d{2,4}|\d{4}-\d{2}-\d{2})$/i;
// Split a text piece that holds several dates/amounts ("0.00 59,400.00 159,400.00") into positioned tokens
function splitPiece(it){
  const words = it.s.split(/\s+/).filter(Boolean);
  const numeric = words.filter(w => MONEY_TOKEN.test(w) || DATE_TOKEN.test(w) || /^(cr|dr)\.?$/i.test(w)).length;
  if (words.length < 2 || numeric < 2 || numeric < words.length - 1) return [it];
  const total = it.s.length, out = [];
  let pos = 0;
  words.forEach(w => {
    const at = it.s.indexOf(w, pos); pos = at + w.length;
    out.push({s: w, x: it.x + it.w * at / total, w: it.w * w.length / total, y: it.y, h: it.h});
  });
  return out;
}
function headerBand(items){
  // group into lines
  const lines = [];
  items.slice().sort((a, b) => b.y - a.y).forEach(it => {
    let ln = lines.find(l => Math.abs(l.y - it.y) <= 1.5);
    if (!ln){ ln = {y: it.y, items: []}; lines.push(ln); }
    ln.items.push(it);
  });
  lines.sort((a, b) => b.y - a.y);
  const dataLike = ln => ln.items.some(it => DATE_TOKEN.test(it.s) || MONEY_TOKEN.test(it.s.replace(/\s/g, "")) || /^[\d,]+\.\d{0,2}$/.test(it.s) || /\d{1,2}[\/\-][a-z]{3}[\/\-]\d{2}/i.test(it.s));
  for (let li = 0; li < lines.length; li++){
    if (!lines[li].items.some(it => /balance/i.test(it.s) && it.s.length < 30)) continue;
    // the heading may span a few lines above and below the "Balance" line
    let lo = li, hi = li;
    while (lo > 0 && lines[lo - 1].y - lines[lo].y <= 14 && !dataLike(lines[lo - 1])) lo--;
    while (hi < lines.length - 1 && lines[hi].y - lines[hi + 1].y <= 14 && !dataLike(lines[hi + 1])) hi++;
    const band = [];
    for (let i = lo; i <= hi; i++) lines[i].items.forEach(it => { if (it.s.length < 40) band.push(it); });
    const clusters = [];
    band.slice().sort((a, b) => a.x - b.x).forEach(it => {
      const c = clusters.find(c => it.x < c.r + 3 && it.x + it.w > c.x - 3);
      if (c){ c.items.push(it); c.x = Math.min(c.x, it.x); c.r = Math.max(c.r, it.x + it.w); }
      else clusters.push({x: it.x, r: it.x + it.w, items: [it]});
    });
    clusters.sort((a, b) => a.x - b.x);
    const cols = clusters.map(c => {
      const text = c.items.sort((a, b) => b.y - a.y || a.x - b.x).map(i => i.s).join(" ");
      return {k: classifyHeader(text), x: c.x, r: c.r, text};
    });
    const has = k => cols.some(c => c.k === k);
    if ((has("date") || has("valueDate")) && has("narr") && ((has("debit") && has("credit")) || has("amount"))){
      const seen = new Set();
      cols.forEach(c => { if (c.k && seen.has(c.k)) c.k = ""; else if (c.k) seen.add(c.k); });
      if (!has("date")) cols.forEach(c => { if (c.k === "valueDate") c.k = "date"; });
      const top = Math.max(...band.map(i => i.y + i.h)), bottom = Math.min(...band.map(i => i.y));
      return {cols, top, bottom};
    }
  }
  return null;
}
const NUMERIC_COLS = ["debit", "credit", "balance", "amount"];
function overlapOf(it, c){ return Math.min(it.x + it.w, c.r + 3) - Math.max(it.x, c.x - 3); }
// Which column a piece of text belongs to ("" = a column we do not use, such as Tran Id or Posted Date)
function assignColumn(it, cols){
  const s0 = it.s.replace(/\s/g, "");
  const moneyish = MONEY_TOKEN.test(s0);
  let best = null, bo = 0;
  cols.forEach(c => { const ov = overlapOf(it, c); if (ov > bo){ bo = ov; best = c; } });
  if (moneyish && (!best || !NUMERIC_COLS.includes(best.k))){
    // amounts are right-aligned and may stick out of the heading: nearest right edge among amount columns
    let nb = null, bd = 1e9;
    cols.filter(c => NUMERIC_COLS.includes(c.k)).forEach(c => { const d = Math.abs((it.x + it.w) - c.r); if (d < bd){ bd = d; nb = c; } });
    if (nb && (!best || bd < 40)) return nb.k;
  }
  if (/^(cr|dr)\.?$/i.test(it.s)){ const c = cols.find(c => c.k === "drcr"); if (c) return "drcr"; }
  if (best) return best.k;
  // outside every heading: nearest centre, but only for text columns
  let nb = null, bd = 1e9;
  cols.forEach(c => { const d = Math.abs((it.x + it.w / 2) - (c.x + c.r) / 2); if (d < bd){ bd = d; nb = c; } });
  return nb && bd < 60 ? nb.k : "";
}
// Join the pieces of one cell. Amounts and dates broken over lines are joined without spaces;
// narration broken in the middle of a word (a full-width line with no spaces) is joined without a space too.
function joinCell(k, ps, maxW){
  if (NUMERIC_COLS.includes(k) || k === "valueDate") return ps.map(t => t.s.replace(/\s/g, "")).join("");
  let out = "";
  ps.forEach((t, i) => {
    if (!i){ out = t.s; return; }
    const prev = ps[i - 1];
    const hard = /[-\/]$/.test(prev.s) || (!/\s/.test(prev.s) && prev.w >= maxW * 0.85 && /[A-Za-z0-9]$/.test(prev.s) && /^[A-Za-z0-9]/.test(t.s));
    out += (hard ? "" : " ") + t.s;
  });
  return out;
}
// keep the statement's own separator: "01-Sep-" + "2026" -> "01-Sep-2026"; "02 Sep" + "2026" -> "02 Sep 2026"; "01/08/" + "2026" -> "01/08/2026"
function joinDateYear(d, y){
  d = String(d || "").trim(); y = String(y || "").trim();
  if (/[-\/.]$/.test(d)) return d + y;
  const sep = (d.match(/[-\/.]/) || [" "])[0];
  return d + sep + y;
}
// The same on raw words, before columns are known: "01-Sep-" with "2026" just below it becomes "01-Sep-2026".
function joinWrappedDateItems(items){
  const partial = /^\d{1,2}[-\/. ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[-\/. ]?$|^\d{1,2}[-\/.]\d{1,2}[-\/.]$/i;
  const out = items.slice(), used = new Set();
  out.forEach(t => {
    if (!partial.test(String(t.s || "").trim()) || bankDate(t.s)) return;
    const lh = Math.max(8, t.h || 10) * 2.6;
    const yr = out.filter(u => u !== t && !used.has(u) && /^(19|20)\d{2}$/.test(String(u.s).trim()) && t.y - u.y > 0.5 && t.y - u.y < lh && Math.abs(u.x - t.x) < Math.max(45, (t.w || 40)))
      .sort((a, b) => (t.y - a.y) - (t.y - b.y))[0];
    if (yr){ t.s = joinDateYear(t.s, yr.s); if (!bankDate(t.s)) return; used.add(yr); }
  });
  return out.filter(u => !used.has(u));
}
// A date wrapped over two lines in the date column is joined back together: "01-Sep-" above "2026".
function joinWrappedDates(tokens){
  const partial = /^\d{1,2}[-\/. ]?(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[-\/. ]?$|^\d{1,2}[-\/.]\d{1,2}[-\/.]?$/i;
  tokens.filter(t => t.k === "date" && partial.test(t.s) && !bankDate(t.s)).forEach(t => {
    const lh = Math.max(8, t.h || 10) * 2.6;
    const yr = tokens.filter(u => u !== t && !u.used && /^(19|20)?\d{2}$/.test(u.s) && t.y - u.y > 0.5 && t.y - u.y < lh && Math.abs(u.x - t.x) < 45)
      .sort((a, b) => (t.y - a.y) - (t.y - b.y))[0];
    if (yr){ const j = joinDateYear(t.s, yr.s); if (bankDate(j)){ t.s = j; yr.used = true; } }
  });
  for (let i = tokens.length - 1; i >= 0; i--) if (tokens[i].used) tokens.splice(i, 1);
}
async function parsePdfStatement(file){
  await ensurePdfJs();
  if (!window.pdfjsLib) throw {code: "pdf_unavailable"};
  let pdf;
  try { pdf = await openPdfDoc(new Uint8Array(await file.arrayBuffer())); }
  catch (e){ throw {code: /password/i.test(String(e && (e.name || e.message))) ? "pdf_password" : "pdf_broken"}; }
  let cols = null, textChars = 0, lastRow = null;
  const allRows = [], metaLines = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 400); p++){
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    let raw = (tc.items || []).filter(it => it.str && it.str.trim()).map(it => ({s: it.str.replace(/\s+/g, " ").trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8}));
    textChars += raw.reduce((a, it) => a + it.s.length, 0);
    // page numbers, "End of Statement" and similar footers
    const footY = raw.filter(it => /^page\s*\d+(\s*of(\s*\d+)?)?$/i.test(it.s) || /end\s*of\s*(the\s*)?statement/i.test(it.s)).map(it => it.y);
    raw = raw.filter(it => !footY.some(y => Math.abs(y - it.y) <= 2) && !/^-{4,}.*-{4,}$/.test(it.s));
    const hb = headerBand(raw);
    let body = raw;
    if (hb){
      if (!cols) raw.filter(it => it.y > hb.top).sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => metaLines.push(it.s));
      cols = hb.cols;
      body = raw.filter(it => it.y < hb.bottom - 1);
    } else if (!cols){ raw.forEach(it => metaLines.push(it.s)); continue; }
    const tokens = [];
    body.forEach(it => splitPiece(it).forEach(t => { t.k = assignColumn(t, cols); if (t.k) tokens.push(t); }));
    joinWrappedDates(tokens);          // "01-Sep-" above "2026" (some ICICI statements) is one date
    const anchors = tokens.filter(t => t.k === "date" && bankDate(t.s)).sort((a, b) => b.y - a.y);
    const maxW = Math.max(1, ...tokens.filter(t => t.k === "narr").map(t => t.w));
    // centred cells (text above the date) or top-aligned cells (text runs down from the date)
    const centred = anchors.length && tokens.some(t => (t.k === "narr" || t.k === "ref") && t.y > anchors[0].y + 2 && anchors.length > 1 && t.y < anchors[0].y + (anchors[0].y - anchors[1].y) / 2);
    const rows = anchors.map(a => ({y: a.y, page: p, parts: {}}));
    tokens.forEach(t => {
      let r = null;
      if (!rows.length){ if (lastRow && !centred) r = lastRow; }
      else if (centred){
        let bi = -1, bd = 1e9;
        rows.forEach((x, i) => { const d = Math.abs(x.y - t.y); if (d < bd){ bd = d; bi = i; } });
        const x = rows[bi];
        const prevGap = bi > 0 ? rows[bi - 1].y - x.y : 40, nextGap = bi < rows.length - 1 ? x.y - rows[bi + 1].y : 40;
        if (bd <= Math.max((t.y > x.y ? prevGap : nextGap) * 0.75 + 2, 6)) r = x;
      } else {
        // the nearest date at or above this line; lines above the first date continue the previous page's last row
        for (const x of rows){ if (x.y >= t.y - 2){ r = x; } else break; }
        if (!r && lastRow && t.k !== "date") r = lastRow;
      }
      if (r) (r.parts[t.k] = r.parts[t.k] || []).push(t);
    });
    rows.forEach(r => { r.maxW = maxW; allRows.push(r); });
    if (rows.length) lastRow = rows[rows.length - 1];
  }
  if (textChars < 50) throw {code: "bank_scanned"};
  if (!cols) throw {code: "bank_no_header"};
  allRows.forEach(r => {
    r.cells = {};
    Object.keys(r.parts).forEach(k => {
      const ps = r.parts[k].sort((a, b) => b.y - a.y || a.x - b.x);
      if (k === "date" && ps.length > 1 && ps.every(t => bankDate(t.s))) r.cells.date = ps[0].s;
      else if (k === "date") r.cells.date = ps.find(t => bankDate(t.s)).s;
      else r.cells[k] = joinCell(k, ps, r.maxW);
    });
    r.text = Object.values(r.cells).join(" ");
  });
  const colIdx = {};
  cols.forEach(c => { if (c.k) colIdx[c.k] = c.k; });
  const meta = statementMeta(metaLines);
  const rows = rowsFromCells(allRows, colIdx, (r, k) => r.cells[k] || "", r => r.text, {guess: true});
  return {meta, rows, source: "pdf"};
}
/* ---------- reading any statement: headings first, then a heading-free reader, then OCR ---------- */
// Join pieces that a narrow column broke over two lines: "4,69,858." + "76", "16/Sep/20" + "25"
function mergeWrapped(items){
  const out = items.slice().sort((a, b) => b.y - a.y || a.x - b.x);
  const used = new Set();
  out.forEach((it, i) => {
    if (used.has(i)) return;
    const brokenAmt = /^[\d,]+\.\d?$/.test(it.s), brokenDate = /^\d{1,2}[\/\-][A-Za-z]{3}[\/\-]\d{2}$/.test(it.s) || /^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2}$/.test(it.s);
    if (!brokenAmt && !brokenDate) return;
    for (let j = i + 1; j < out.length; j++){
      const n = out[j];
      if (it.y - n.y > it.h * 1.8) break;
      if (used.has(j) || n.y >= it.y) continue;
      const ok = brokenAmt ? /^\d{1,2}$/.test(n.s) && Math.abs((n.x + n.w) - (it.x + it.w)) < 12 : /^\d{2}$/.test(n.s) && Math.abs(n.x - it.x) < 6;
      if (ok){ it.s += n.s; it.w = Math.max(it.w, n.x + n.w - it.x); used.add(j); break; }
    }
  });
  return out.filter((_, i) => !used.has(i));
}
const TIME_TOKEN = /^\d{1,2}:\d{2}(:\d{2})?$|^(am|pm)$/i;
function fixOcrNumber(s){ return /^[\dOoIlS,.]+$/.test(s) && /\d/.test(s) && /[.,]/.test(s) ? s.replace(/[Oo]/g, "0").replace(/[Il]/g, "1").replace(/S/g, "5") : s; }
// Heading-free reader: a transaction line has a date on the left and amounts on the right; the balance is the right-most amount.
function parseByLines(pages){
  const rows = [], meta = [];
  let last = null, pageW = 600, curPage = 0;
  pages.forEach((pg, pi) => {
    curPage = pg.page || pi + 1;
    const markPage = r => { if (r && !r.page) r.page = curPage; };
    const items = mergeWrapped(joinWrappedDateItems(pg.items)).flatMap(it => splitPiece(it));
    if (!items.length) return;
    pageW = Math.max(...items.map(it => it.x + it.w), 200);
    const minX = Math.min(...items.map(it => it.x));
    const lines = [];
    items.forEach(it => {
      let ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * 0.5);
      if (!ln){ ln = {y: it.y, h: it.h, items: []}; lines.push(ln); }
      ln.items.push(it);
    });
    lines.forEach(l => l.items.sort((a, b) => a.x - b.x));
    lines.sort((a, b) => b.y - a.y);
    const leftLimit = minX + (pageW - minX) * 0.45, rightStart = minX + (pageW - minX) * 0.4;
    const isMoney = t => t.x > rightStart && MONEY_TOKEN.test(fixOcrNumber(t.s).replace(/\s/g, ""));
    const dTok = s => DATE_TOKEN.test(s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[ap]m)?$/i, ""));
    const dayMon = (toks, i) => /^\d{1,2}$/.test(toks[i].s) && toks[i + 1] && /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?$/i.test(toks[i + 1].s) && !(toks[i + 2] && /^\d{2,4}$/.test(toks[i + 2].s));
    // a date wrapped in its cell: "02 Sep" with "2026" on the line below
    lines.forEach((l, li) => {
      for (let i = 0; i < l.items.length && l.items[i].x < leftLimit; i++){
        const joined = /^\d{1,2}[\s\/\-.]*(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?[\/\-]?$/i.test(l.items[i].s) || /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]?$/.test(l.items[i].s);
        const splitMon = dayMon(l.items, i) || joined;
        if (!splitMon) continue;
        for (let k = li + 1; k < Math.min(lines.length, li + 3); k++){
          if (l.y - lines[k].y > l.h * 2.2) break;
          const yi = lines[k].items.findIndex(t => /^(19|20)\d{2}$/.test(t.s) && Math.abs(t.x - l.items[i].x) < Math.max(20, l.h * 2));
          if (yi >= 0){
            const y = lines[k].items.splice(yi, 1)[0];
            if (joined){ const t = l.items[i]; t.s = t.s.replace(/[\/\-.]$/, "") + (/[\/\-.]/.test(t.s) && !/[a-z]/i.test(t.s) ? "/" : " ") + y.s; t.w = Math.max(t.w, y.x + y.w - t.x); }
            else l.items.splice(i + 2, 0, Object.assign({}, y, {y: l.y}));
            break;
          }
        }
      }
    });
    // centred cells: a line with the date but no amounts, and a nearby line with amounts but no date, are one transaction
    const hasDate = l => l.items.some(t => t.x < leftLimit && (DATE_TOKEN.test(t.s) || bankDate(t.s)));
    const hasDate3 = l => hasDate(l) || l.items.some((t, i) => t.x < leftLimit && i + 2 < l.items.length && /^\d{1,2}$/.test(t.s) && bankDate(t.s + " " + l.items[i + 1].s + " " + l.items[i + 2].s));
    lines.forEach((l, li) => {
      if (!l.items.length || !hasDate3(l) || l.items.some(isMoney)) return;
      let best = -1, bd = 1e9;
      for (let k = Math.max(0, li - 2); k < Math.min(lines.length, li + 3); k++){
        if (k === li || !lines[k].items.some(isMoney) || hasDate3(lines[k])) continue;
        const d = Math.abs(lines[k].y - l.y);
        if (d < bd && d <= Math.max(l.h, lines[k].h) * 1.8){ bd = d; best = k; }
      }
      if (best >= 0){ l.items = l.items.concat(lines[best].items.map(t => Object.assign({}, t, {y: l.y}))).sort((a, b) => a.x - b.x); lines[best].items = []; }
    });
    const txLines = [];
    lines.forEach(l => {
      if (!l.items.length) return;
      const toks = l.items;
      let date = "", dateEnd = -1;
      for (let i = 0; i < toks.length && toks[i].x < leftLimit; i++){
        const one = bankDate(toks[i].s);
        const three = i + 2 < toks.length ? bankDate(toks[i].s + " " + toks[i + 1].s + " " + toks[i + 2].s) : "";
        if (one && (dTok(toks[i].s) || /^\d{1,2}\s+[a-z]{3,9}\.?,?\s+\d{2,4}$/i.test(toks[i].s))){ date = one; dateEnd = i; break; }
        if (three && /^\d{1,2}$/.test(toks[i].s) && /^\d{2,4}$/.test(toks[i + 2].s)){ date = three; dateEnd = i + 2; break; }
      }
      const money = toks.map((t, i) => ({t, i, v: isMoney(t) ? bankAmount(fixOcrNumber(t.s)) : null})).filter(m => m.v !== null);
      if (date && money.length && money[money.length - 1].t.x > minX + (pageW - minX) * 0.6){
        const firstMoney = money[0].i;
        const narr = toks.filter((t, i) => i > dateEnd && i < firstMoney && !dTok(t.s) && !TIME_TOKEN.test(t.s) && !/^(-|cr|dr)$/i.test(t.s)).map(t => t.s).join(" ");
        const bal = money[money.length - 1], cd = toks.find((t, i) => i > dateEnd && i < bal.i && /^(cr|dr)$/i.test(t.s));
        const after = toks[bal.i + 1];
        let balance = bal.v;
        if (after && /^dr\.?$/i.test(after.s)) balance = -Math.abs(balance);
        const amts = money.slice(0, -1).filter(m => Math.abs(m.v) > 0);
        const row = {y: l.y, date, narr, amts, balance, cd: cd ? cd.s.toLowerCase() : "", pi, cont: []};
        row.page = curPage; txLines.push(row); rows.push(row); last = row;
      } else if (!date && !money.length){
        const text = toks.filter(t => !TIME_TOKEN.test(t.s)).map(t => t.s).join(" ");
        if (!rows.length && !txLines.length) meta.push(text);
        l.contText = text;
      } else {
        if (!rows.length) meta.push(toks.map(t => t.s).join(" "));
        if (date && !money.length){ l.dated = 1; l.contText = toks.filter((t, i) => i > dateEnd && !dTok(t.s) && !TIME_TOKEN.test(t.s)).map(t => t.s).join(" "); }
      }
    });
    // attach narration lines: to the transaction at or above (top-aligned), or the nearest one (centred)
    const conts = lines.filter(l => l.contText && txLines.length);
    const centred = conts.some(l => l.y > txLines[0].y + 2 && txLines.length > 1 && l.y < txLines[0].y + (txLines[0].y - txLines[1].y) / 2);
    lines.forEach(l => {
      if (!l.contText || (l.dated && !centred) || /^page\s*\d+|statement\s*summary|end\s*of|opening\s*balance|closing\s*balance|^total|generated|this\s*is\s*a\s*(computer|system)/i.test(l.contText)) return;
      let target = null;
      if (centred){
        let bd = 1e9; txLines.forEach(t => { const d = Math.abs(t.y - l.y); if (d < bd){ bd = d; target = t; } });
        if (bd > Math.max(30, l.h * 2.2)) target = null;
      } else {
        for (const t of txLines){ if (t.y >= l.y - 2) target = t; else break; }
        if (!target && pi > 0 && rows.length && rows[rows.length - 1 - txLines.length]) target = rows[rows.length - 1 - txLines.length];
        if (target && target.y - l.y > 90 && target.page === pi) target = null;
      }
      if (target) target.cont.push({y: l.y, text: l.contText, page: pi});
    });
  });
  // direction from the balance movement; unknown rows by the column their amount sits in
  const out = [];
  rows.forEach(r => { r.cont.sort((a, b) => a.page - b.page || b.y - a.y); });
  let prevBal = null;
  const drEdges = [], crEdges = [];
  rows.forEach(r => {
    const amt = r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0;
    let dir = "";
    if (prevBal !== null && amt && r.balance !== null && r.balance !== undefined){
      // banks often print an overdrawn balance without its minus sign
      for (const bal of [r.balance, -r.balance]){
        if (Math.abs(r2(prevBal - amt) - bal) <= 0.011){ dir = "dr"; r.balance = bal; break; }
        if (Math.abs(r2(prevBal + amt) - bal) <= 0.011){ dir = "cr"; r.balance = bal; break; }
      }
    }
    if (!dir) dir = r.cd;
    r.dir = dir; r.amt = amt;
    if (dir && r.amts.length){ const e = r.amts[r.amts.length - 1].t; (dir === "dr" ? drEdges : crEdges).push(e.x + e.w); }
    prevBal = r.balance;
  });
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const drE = med(drEdges), crE = med(crEdges);
  rows.forEach(r => {
    if (!r.dir && r.amts.length && drE !== null && crE !== null){
      const e = r.amts[r.amts.length - 1].t, x = e.x + e.w;
      r.dir = Math.abs(x - drE) <= Math.abs(x - crE) ? "dr" : "cr";
    }
    if (!r.dir && r.amts.length){ const t = r.amts[r.amts.length - 1].t.s; r.dir = /cr/i.test(t) ? "cr" : "dr"; }
    const up = c => c.page === r.pi && c.y > r.y + 2, narr = r.cont.filter(up).map(c => c.text).concat(r.narr, r.cont.filter(c => !up(c)).map(c => c.text)).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    out.push({date: r.date, valueDate: "", narr, ref: "", page: r.page || curPage, debit: r.dir === "dr" ? r.amt : 0, credit: r.dir === "cr" ? r.amt : 0, balance: r.balance, noAmt: !r.amt});
  });
  // a missing amount may be filled from the balance change; a printed amount is never replaced
  for (let i = 1; i < out.length; i++){
    const r = out[i], prev = out[i - 1].balance, amt = r.debit || r.credit;
    const fits = amt && (Math.abs(r2(prev - r.debit + r.credit) - r.balance) <= 0.011);
    if (fits) continue;
    const next = out[i + 1];
    const nextOk = !next || (next.debit || next.credit) && Math.abs(r2(r.balance - next.debit + next.credit) - next.balance) <= 0.011 || (!next.debit && !next.credit);
    const diff = r2(r.balance - prev);
    if (!amt && diff && nextOk){ r.debit = diff < 0 ? -diff : 0; r.credit = diff > 0 ? diff : 0; r.repaired = true; continue; }
    // the printed amount disagrees with the balances: keep it, and make someone look
    if (amt) r.balWarn = true;
  }
  const kept = out.filter(r => r.debit || r.credit);
  return {rows: kept, meta: statementMeta(meta)};
}
// Excel/CSV without recognisable headings: each cell becomes a positioned piece
function sheetAsPages(grid){
  const items = [];
  grid.forEach((row, ri) => row.forEach((v, ci) => {
    let s = v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "number" ? (Number.isInteger(v) && Math.abs(v) > 20000 && Math.abs(v) < 80000 && window.XLSX ? bankDate(v) || v.toFixed(2) : v.toFixed(2)) : cellText(v);
    if (!s) return;
    items.push({s, x: ci * 100, y: 100000 - ri * 10, w: 90, h: 8});
  }));
  return [{items}];
}
/* ---------- OCR for scanned statements and photos: words with positions ---------- */
async function ocrWords(canvas){
  const eng = await getOcr();
  if (!eng) throw {code: "ocr_not_working"};
  if (!eng.tsv) throw {code: "ocr_no_positions"};
  return eng.tsv(canvas);
}
async function statementImages(file, onPage){
  await ensurePdfJs();
  const canvases = [];
  if (isPdf(file)){
    const pdf = await openPdfDoc(new Uint8Array(await file.arrayBuffer()));
    // more pages than are read: said on the statement (readStatement: parsed.cut; BankOverlap.take: st.cut)
    if (pdf.numPages > 60) (file.cut = file.cut || {}).img = [60, pdf.numPages];
    for (let p = 1; p <= Math.min(pdf.numPages, 60); p++){
      const page = await pdf.getPage(p);
      const vp0 = page.getViewport({scale: 1});
      const vp = page.getViewport({scale: Math.min(4, 2400 / Math.max(vp0.width, vp0.height))});
      const c = document.createElement("canvas"); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      await page.render({canvasContext: g, viewport: vp}).promise;
      canvases.push(c);
      if (onPage) onPage(p, pdf.numPages);
    }
  } else canvases.push(await imageToCanvas(file));
  return canvases;
}
async function parseScannedStatement(file, progress, engine){
  const canvases = await statementImages(file);
  const pages = [];
  for (let i = 0; i < canvases.length; i++){
    if (progress) progress((engine === "google" ? "Google OCR: page " : "Reading page ") + (i + 1) + " of " + canvases.length + "…");
    const c = canvases[i];
    const src = cropCanvas(c, 0, 0, c.width, c.height);
    if (engine !== "google") enhanceCanvas(src);
    const words = engine === "google" ? await googleWords(src) : await ocrWords(src);
    pages.push({items: words.filter(w => w.conf > 20 && w.s.trim()).map(w => ({s: fixOcrNumber(w.s.trim()), x: w.x, y: src.height - w.y - w.h, w: w.w, h: w.h})), ocr: true});
  }
  return pages;
}
// headings reader on already-positioned pages (used for OCR words)
function parseByHeadings(pages){
  let cols = null, lastRow = null;
  const allRows = [], metaLines = [];
  pages.forEach((pg, pgi) => {
    const pageNo = pg.page || pgi + 1;
    const raw = joinWrappedDateItems(pg.ocr ? joinOcrWords(pg.items) : pg.items);
    const hb = headerBand(raw);
    let body = raw;
    if (hb){ if (!cols) raw.filter(it => it.y > hb.top).forEach(it => metaLines.push(it.s)); cols = hb.cols; body = raw.filter(it => it.y < hb.bottom - 1); }
    else if (!cols){ raw.forEach(it => metaLines.push(it.s)); return; }
    const tokens = [];
    mergeWrapped(body).forEach(it => splitPiece(it).forEach(t => { t.k = assignColumn(t, cols); if (t.k) tokens.push(t); }));
    joinWrappedDates(tokens);          // "01-Sep-" above "2026" (some ICICI statements) is one date
    const anchors = tokens.filter(t => t.k === "date" && bankDate(t.s)).sort((a, b) => b.y - a.y);
    const rows = anchors.map(a => ({y: a.y, page: pageNo, parts: {}}));
    tokens.forEach(t => {
      let r = null;
      for (const x of rows){ if (x.y >= t.y - t.h * 0.6) r = x; else break; }
      if (!r && !rows.length) r = lastRow;
      if (r) (r.parts[t.k] = r.parts[t.k] || []).push(t);
    });
    rows.forEach(r => { r.page = pageNo; allRows.push(r); });
    if (rows.length) lastRow = rows[rows.length - 1];
  });
  if (!cols) return null;
  allRows.forEach(r => {
    r.cells = {};
    Object.keys(r.parts).forEach(k => {
      const ps = r.parts[k].sort((a, b) => b.y - a.y || a.x - b.x);
      r.cells[k] = k === "date" ? (ps.find(t => bankDate(t.s)) || ps[0]).s : joinCell(k, ps, 1e9);
    });
    r.text = Object.values(r.cells).join(" ");
  });
  const colIdx = {}; cols.forEach(c => { if (c.k) colIdx[c.k] = c.k; });
  return {rows: rowsFromCells(allRows, colIdx, (r, k) => r.cells[k] || "", r => r.text, {guess: true}), meta: statementMeta(metaLines)};
}
// OCR gives single words: join words on one line that sit close together into phrases
function joinOcrWords(items){
  const lines = [];
  items.slice().sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => {
    let ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * 0.5);
    if (!ln){ ln = {y: it.y, h: it.h, items: []}; lines.push(ln); }
    ln.items.push(it);
  });
  const out = [];
  lines.forEach(l => {
    l.items.sort((a, b) => a.x - b.x);
    let cur = null;
    l.items = l.items.filter(it => !/^[|¦!\[\]_]+$/.test(it.s)).map(it => Object.assign({}, it, {s: it.s.replace(/^[|¦]+\s*|\s*[|¦]+$/g, "")})).filter(it => it.s);
    l.items.forEach(it => {
      const numeric = MONEY_TOKEN.test(it.s) || DATE_TOKEN.test(it.s) || /^\d{1,2}$/.test(it.s) || /^(19|20)\d{2}$/.test(it.s) || /^(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?,?$/i.test(it.s);
      if (cur && !numeric && !cur.numeric && it.x - (cur.x + cur.w) < Math.max(it.h, cur.h) * 0.9){ cur.s += " " + it.s; cur.w = it.x + it.w - cur.x; }
      else { cur = Object.assign({}, it, {numeric}); out.push(cur); }
    });
  });
  return out;
}
function scoreParse(p){
  if (!p || !p.rows || !p.rows.length) return -1;
  const rows = p.rows.map(r => Object.assign({}, r));
  const meta = Object.assign({}, p.meta);
  const chk = checkBalances(rows, meta);
  return rows.length - chk.bad * 3;
}
// Try every reader and keep the one whose rows agree best with the running balance
