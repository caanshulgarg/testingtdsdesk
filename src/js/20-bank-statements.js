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
// the bank lines' checks (src/js/22-bank-guards.js) come with the app's first file, which can arrive after this file on a
// reload straight into a Bank page: waited for (never openStatement without them: its suggestions and its figures healed
// on opening need them; review 3), at most 20 s
function bankGuardsReady(){
  if (typeof bankClaims === "function" && typeof stmtRefigure === "function") return Promise.resolve();
  const t0 = Date.now();
  return new Promise(ok => { const go = () => (typeof bankClaims === "function" && typeof stmtRefigure === "function") || Date.now() - t0 > 20000 ? ok() : setTimeout(go, 40); go(); });
}
async function loadBank(cid, quiet){
  bankFlush();
  S.bank = {cid, loading: true, stmts: [], cur: null, rows: [], rules: [], ledgers: {list: [], importedAt: ""}, newLed: [], keys: {}, books: {},
    filter: "review", grouped: false, showSettings: false, q: "", limit: 100, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0};
  if (!quiet) render();
  const [stmts, rules, ledgers, newLed, keys, wrules, books, hist, salesRef, postedTags] = await Promise.all([
    BankDB.get("stmts:" + cid), BankDB.get("rules:" + cid), BankDB.get("ledgers:" + cid), BankDB.get("newled:" + cid), BankDB.get("keys:" + cid), BankDB.get("wrules:" + cid), BankDB.get("books:" + cid), BankDB.get("hist:" + cid), BankDB.get("sales:" + cid), BankDB.get("posted:" + cid)]);
  if (S.bank && S.bank.cid === cid) S.bank.salesRef = salesRef || [];
  if (!S.bank || S.bank.cid !== cid) return;
  if (typeof bankClaims !== "function") await bankGuardsReady();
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
  if (typeof bankClaims !== "function") await bankGuardsReady();
  const b = B(); if (!b) return;
  bankFlush();
  b.cur = sid; b.rows = (await BankDB.get("stmt:" + b.cid + ":" + sid)) || [];
  const st0 = b.stmts.find(s => s.id === sid);
  if (st0 && st0.n > b.rows.length && await bankHeal(b.cid, b.stmts, null, 1)) b.rows = (await BankDB.get("stmt:" + b.cid + ":" + sid)) || [];
  // its figures again from its lines when none is held (a repair before 04-Dec-2026 kept the totals from before it): once, saved
  if (st0 && b.rows.length && !b.rows.some(r => r.balOk === false) && typeof stmtRefigure === "function" && stmtRefigure(st0, b.rows)) saveBank({stmts: true});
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
  // a leading plus (a deposit, as some statements print it: "+12,000.00") on an amount of up to 9 digits, never on a phone
  // number or a reference ("+91 98...")
  let s = String(v).replace(/[₹,\s]/g, "").replace(/^(rs\.?|inr)/i, "").replace(/^[\u2212\u2013\u2014](?=\d)/, "-").replace(/^\+(?=\d{1,9}(\.\d{1,2})?$)/, "");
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
  ["CBIN","Central Bank of India"],["IDIB","Indian Bank"],["UCBA","UCO Bank"],["FDRL","Federal Bank"],["RATN","RBL Bank"],["AUBL","AU Small Finance Bank"],["IOBA","Indian Overseas Bank"],["MAHB","Bank of Maharashtra"],["PSIB","Punjab & Sind Bank"]];
// the bank a text names ("ICICI 14921.pdf", a ledger "SBI CC A/c", a statement's heading): the name written earliest,
// the longest at one place ("Central Bank of India", never "Bank of India"); "" when none
const BANK_SHORT = {SBIN: "SBI", PUNB: "PNB", BARB: "BOB|Baroda", ICIC: "ICICI", HDFC: "HDFC", UTIB: "Axis", KKBK: "Kotak", IDFB: "IDFC", INDB: "IndusInd", CNRB: "Canara", FDRL: "Federal", RATN: "RBL", AUBL: "AU\\s*Small", IOBA: "IOB", UCBA: "UCO"};
// only: "" when the text names more than one bank (a file name "sbi_to_icici_transfer")
function bankNameOf(t, only){
  const s = String(t || ""), hits = [];
  BANK_NAMES.forEach(b => { const m = s.match(new RegExp("(?:^|[^A-Za-z])(" + b[1].replace(/ /g, "\\s*") + (BANK_SHORT[b[0]] ? "|" + BANK_SHORT[b[0]] : "") + ")(?![A-Za-z])", "i"));
    if (m){ const at = m.index + m[0].length - m[1].length; hits.push({at, end: at + m[1].length, len: m[1].length, name: b[1]}); } });
  // a name inside a longer one ("Bank of India" in "State Bank of India") is not another bank
  const own = hits.filter(h => !hits.some(o => o !== h && o.at <= h.at && o.end >= h.end && o.len > h.len)).sort((a, b) => a.at - b.at || b.len - a.len);
  return own.length && !(only && own.length > 1) ? own[0].name : "";
}
function statementMeta(lines){
  const txt = lines.join("\n");
  // the bank and its IFSC from the statement's own heading and account block, never from a line that reads as a
  // transaction's narration (a party's bank and IFSC: 04-Dec-2026, an ICICI statement named State Bank of India)
  // (a line with an IFSC or account-number label is the statement's own, whatever else it says: "RTGS/NEFT IFSC : …")
  const head = lines.filter(l => /\bIFS(C|\s*code)\b|\bMICR\b|\ba\/?c\.?\s*(no|number)|\baccount\s*(no|number|num)/i.test(l) || !/\b(UPI|NEFT|RTGS|IMPS|NACH|ECS|MMT|CHQ|CLG|TRF|INFT|BIL|ACH)\b|[\/\-][A-Z]{4}0[A-Z0-9]{6}\b|\b[A-Z]{4}0[A-Z0-9]{6}[\/\-]/i.test(l)).join("\n");
  const meta = {};
  const ac = txt.match(/(?:a\/?c|account)\s*(?:no|number|num)?\.?\s*[:\-]?\s*([0-9Xx*]{6,20})/i);
  if (ac) meta.acct = ac[1].toUpperCase();
  // ICICI's "DETAILED STATEMENT" heading: "Transactions List - -<COMPANY> (INR) - <account>"; it wins over an IFSC in a narration
  const icici = txt.match(/transactions?\s+list\s*-.*\([A-Z]{3}\)\s*-\s*(\d{9,18})/i);
  if (icici) meta.acct = icici[1];
  // the IFSC: labelled ("IFSC", "IFS Code"), or one of the bank the statement names: never just any IFSC-shaped word, which
  // may be a party's in a narration (audit of 22-Nov-2026: SBI read as Axis Bank, a new account each statement)
  const byName0 = bankNameOf(head), byName = byName0 && BANK_NAMES.find(b => b[1] === byName0), U = head.toUpperCase();
  const ifsc = U.match(/IFS(?:C)?(?:\s*CODE)?(?:\s*\/\s*MICR)?(?:\s*(?:CODE|NO\.?))?\s*[:\-]?\s*([A-Z]{4}0[A-Z0-9]{6})\b/) || (byName && U.match(new RegExp("\\b(" + byName[0] + "0[A-Z0-9]{6})\\b")));
  if (ifsc && !(icici && ifsc[1].slice(0, 4) !== "ICIC")) meta.ifsc = ifsc[1];
  const byIfsc = meta.ifsc && BANK_NAMES.find(b => b[0] === meta.ifsc.slice(0, 4));
  meta.bank = icici ? "ICICI Bank" : byIfsc ? byIfsc[1] : byName ? byName[1] : "";
  const D = "(\\d{1,2}[\\s\\/.\\-][A-Za-z0-9]{2,9}[\\s\\/.\\-]\\d{2,4}|\\S+)", per = txt.match(new RegExp("(?:from|period)(?:\\s*date)?\\s*[:\\-]?\\s*" + D + "\\s*(?:to|-)(?:\\s*date)?\\s*[:\\-]?\\s*" + D, "i"));
  if (per){ meta.from = bankDate(per[1]); meta.to = bankDate(per[2]); }
  const ob = txt.match(/(?:opening\s*bal(?:ance)?|bal(?:ance)?\s*(?:brought|b\/)\s*f(?:or)?w?(?:ar)?d?|b\/f\s*bal(?:ance)?)[^0-9\-]{0,20}(-?[\d,]+\.\d{2})\s*(dr|cr)?/i);
  if (ob) meta.opening = bankAmount(ob[1] + (ob[2] || ""));
  // the closing: "Closing Balance", never a "Previous Closing Balance"; every closing-like figure printed is kept too
  // (ledger, clear, available, effective balance: a bank may print its available balance as the closing; review 2)
  let cb = null; txt.replace(/(previous\s*)?closing\s*balance[^0-9\-]{0,20}(-?[\d,]+\.\d{2})\s*(dr|cr)?/gi, (m0, prev, v, dc) => { if (!prev && !cb) cb = [m0, v, dc]; return m0; });
  if (cb) meta.closing = bankAmount(cb[1] + (cb[2] || ""));
  const cl = []; txt.replace(/(previous\s*)?(closing|ledger|clear(?:ed)?|available|effective)\s*bal(?:ance)?[^0-9\-\n]{0,20}(-?[\d,]+\.\d{2})\s*(dr|cr)?/gi, (m0, prev, k, v, dc) => { if (!prev){ const n = bankAmount(v + (dc || "")); if (n !== null) cl.push({label: k.toLowerCase().replace(/^cleared$/, "clear") + " balance", v: n}); } return m0; });
  if (cl.length) meta.closings = cl;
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
  // a statement that prints several deposits with a "+" (three or more, or a third of its amounts) prints its withdrawals
  // plain: an amount without a sign is a withdrawal, its side stated (as parseByLines reads such a page; review 3)
  const amtCells = cols.amount !== undefined ? list.map(r => cellText(getCell(r, cols.amount))).filter(x => bankAmount(x) !== null) : [];
  const nPlus = amtCells.filter(x => /^\+/.test(x)).length, plusPage = nPlus >= 3 || (nPlus > 0 && nPlus * 3 >= amtCells.length);
  // (and its mirror, several withdrawals printed with a minus: a plain amount is a deposit, as read below; neither page's
  // plain amount is a guess: sideAsk)
  const nMin = amtCells.filter(x => bankAmount(x) < 0).length, signPage = plusPage || nMin >= 3 || (nMin > 0 && nMin * 3 >= amtCells.length);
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
        // a printed sign states the direction: a minus a withdrawal, a plus a deposit
        dirSure = plusPage || a < 0 || /^\+/.test(cellText(g("amount"))) || /^[DC]|DR|CR|DEBIT|CREDIT|WITHDRAW|DEPOSIT/.test(t);
        if (/^D|DR|DEBIT|WITHDRAW/.test(t) || (a < 0 && !/CR/.test(t)) || (plusPage && !/^\+/.test(cellText(g("amount"))) && !/^C|CR|CREDIT|DEPOSIT/.test(t))){ debit = Math.abs(a); credit = null; }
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
    // balPlain: a balance printed without its sign (checkBalances may follow it as an overdraft); sideAsk: a plain amount
    // in one column, its side a guess (held when nothing before it can check it)
    const bt = cellText(balRaw), guessed = cols.amount !== undefined && !dirSure && !signPage && bankAmount(g("amount")) !== null && !/(cr|dr)\.?\s*$/i.test(cellText(g("amount")));
    out.push(Object.assign({date, valueDate: bankDate(g("valueDate")), narr, ref, page: raw.page || null, debit: debit ? Math.abs(debit) : 0, credit: credit ? Math.abs(credit) : 0, balance, dirSure},
      balance > 0 && typeof balRaw !== "number" && !/(cr|dr)\.?\s*$|^\s*[-\u2212(]|-\s*$/i.test(bt) ? {balPlain: true} : {}, guessed ? {sideAsk: true} : {}));
    if (opts && opts.mark) opts.mark(out[out.length - 1], raw, cut);
    cut = false;
  }
  if (nPlus) out.plus = nPlus;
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
    const meta = statementMeta(top.concat(tail));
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
const MONEY_TOKEN = /^[-+]?[\d,]+\.\d{2}(cr|dr|-)?$/i;        // "500.00-": a trailing minus; "+500.00": a deposit (bankAmount)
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
function fixOcrNumber(s){ return /^[+]?[\dOoIlS,.]+$/.test(s) && /\d/.test(s) && /[.,]/.test(s) ? s.replace(/[Oo]/g, "0").replace(/[Il]/g, "1").replace(/S/g, "5") : s; }
// Heading-free reader: a transaction line has a date on the left and amounts on the right; the balance is the right-most amount.
function parseByLines(pages){
  const rows = [], meta = [];
  let last = null, pageW = 600, curPage = 0, hdr = null, bfNext = null;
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
    const scan = toks => {
      let date = "", dateEnd = -1;
      for (let i = 0; i < toks.length && toks[i].x < leftLimit; i++){
        const one = bankDate(toks[i].s);
        const three = i + 2 < toks.length ? bankDate(toks[i].s + " " + toks[i + 1].s + " " + toks[i + 2].s) : "";
        if (one && (dTok(toks[i].s) || /^\d{1,2}\s+[a-z]{3,9}\.?,?\s+\d{2,4}$/i.test(toks[i].s))){ date = one; dateEnd = i; break; }
        if (three && /^\d{1,2}$/.test(toks[i].s) && /^\d{2,4}$/.test(toks[i + 2].s)){ date = three; dateEnd = i + 2; break; }
      }
      const money0 = toks.map((t, i) => ({t, i, v: isMoney(t) ? bankAmount(fixOcrNumber(t.s)) : null})).filter(m => m.v !== null), lastI = money0.length ? money0[money0.length - 1].i : -1;
      // a "+500.00" with words after it before the line's figures is the narration's ("+500.00 CASHBACK"), never an amount
      const money = money0.filter(m => !(/^\+/.test(m.t.s) && toks.some((t, j) => j > m.i && j < lastI && /[a-z]{2,}/i.test(t.s) && !/^(cr|dr)\.?$/i.test(t.s))));
      return {date, dateEnd, money, far: money.length && money[money.length - 1].t.x > minX + (pageW - minX) * 0.6};
    };
    // where the page's amounts sit (a line's figures before its balance): a dated line whose one figure sits there, left of
    // where a balance would be, is a line printed without its balance (an amount column printed left-aligned), never
    // dropped (review 4)
    const amtAt = [];
    lines.forEach(l => { const q = l.items.length && scan(l.items); if (q && q.date && q.far && q.money.length >= 2) q.money.slice(0, -1).forEach(m => amtAt.push([m.t.x, m.t.x + m.t.w])); });
    lines.forEach(l => {
      if (!l.items.length) return;
      const toks = l.items, {date, dateEnd, money, far} = scan(toks), m1 = money.length === 1 && money[0].t;
      if (date && money.length && (far || (m1 && amtAt.some(([x, e]) => Math.abs(x - m1.x) <= 3 || Math.abs(e - m1.x - m1.w) <= 3)))){
        const firstMoney = money[0].i;
        const narr = toks.filter((t, i) => i > dateEnd && i < firstMoney && !dTok(t.s) && !TIME_TOKEN.test(t.s) && !/^([-+]|cr|dr)$/i.test(t.s)).map(t => t.s).join(" ");
        const bal = money[money.length - 1], cd = toks.find((t, i) => i > dateEnd && i < bal.i && /^(cr|dr)$/i.test(t.s));
        const after = toks[bal.i + 1];
        let balance = bal.v;
        if (after && /^dr\.?$/i.test(after.s)) balance = -Math.abs(balance);
        // a balance printed with its Dr/Cr or minus states its sign: never read the other way round (review of 04-Dec-2026)
        const balSigned = /(cr|dr)\.?$/i.test(bal.t.s) || /^-/.test(bal.t.s) || !!(after && /^(cr|dr)\.?$/i.test(after.s));
        const amts = money.slice(0, -1).filter(m => Math.abs(m.v) > 0);
        // the amount's printed sign: its own, attached to it ("+12,000.00", "-500.00", "500.00-"), or a lone "+" touching it
        // (a gap under a character). A dash on its own is no sign, wherever it sits: an empty cell's "-" printed tight
        // against a long amount, or run into it ("- 1,23,45,678.00": review 3)
        const am = amts[amts.length - 1], pv = am && toks[am.i - 1], cw = am ? am.t.w / Math.max(1, am.t.s.length) : 0;
        const touch = c => pv && pv.s === c && am.t.x - (pv.x + pv.w) < cw * 1.2, own = am && (/^[-\u2212\u2013\u2014]\d/.test(am.t.s) || /\d-$/.test(am.t.s));
        // a Cr or Dr joined to the amount ("35,765.73Cr"), or printed after it before the balance, states its side (review 2)
        const cdA = am && toks.find((t, i) => i > am.i && i < bal.i && /^(cr|dr)\.?$/i.test(t.s));
        const sg = am ? (/cr\.?$/i.test(am.t.s) ? "cr" : /dr\.?$/i.test(am.t.s) ? "dr" : cdA ? cdA.s.slice(0, 2).toLowerCase() : /^\+/.test(am.t.s) || touch("+") ? "cr" : own ? "dr" : "") : "";
        const minus = !!own && !/(cr|dr)\.?$/i.test(am.t.s) && !cdA;
        const fsg = /cr\.?$/i.test(bal.t.s) || (after && /^cr\.?$/i.test(after.s)) || /^\+/.test(bal.t.s) ? "cr" : /dr\.?$/i.test(bal.t.s) || (after && /^dr\.?$/i.test(after.s)) || /^[-\u2212\u2013\u2014]\d|\d-$/.test(bal.t.s) ? "dr" : "";
        const row = {y: l.y, date, narr, amts, money, balance, balSigned, fsg, fminus: /^[-\u2212\u2013\u2014]\d|\d-$/.test(bal.t.s), cd: cd ? cd.s.toLowerCase() : "", sg, minus, plusSign: sg === "cr" && !/cr\.?$/i.test(am.t.s) && !cdA, pi, cont: []};
        if (bfNext){ row.bfBefore = bfNext; bfNext = null; }
        row.page = curPage; txLines.push(row); rows.push(row); last = row;
      } else if (!date && !money.length){
        // the Withdrawal and Deposit (Debit and Credit) column headings, both on one line: which amount column is which
        const hw = re => toks.find(t => t.x > rightStart && re.test(t.s.replace(/\s*(amt|amount)\.?$|\s*\(?(rs|inr|\u20b9)\.?\)?$/gi, "")));
        const W = !hdr && hw(/^(withdrawals?|debits?)$/i), C = W && hw(/^(deposits?|credits?)$/i);
        if (W && C) hdr = {w: W.x + W.w / 2, d: C.x + C.w / 2};
        const text = toks.filter(t => !TIME_TOKEN.test(t.s)).map(t => t.s).join(" ");
        if (!rows.length && !txLines.length) meta.push(text);
        l.contText = text;
      } else {
        if (!rows.length) meta.push(toks.map(t => t.s).join(" "));
        // a "Brought Forward" line without a date: its figure is the balance before the next line (as a dated one, below)
        if (!date && money.length && /brought\s*f(orwa)?r?d|\bb\s*\/\s*f\b/i.test(toks.map(t => t.s).join(" "))){
          const bm = money[money.length - 1], af = toks[bm.i + 1], sg = /(cr|dr)\.?$/i.test(bm.t.s) || /^-/.test(bm.t.s) || !!(af && /^(cr|dr)\.?$/i.test(af.s));
          bfNext = {v: af && /^dr\.?$/i.test(af.s) ? -Math.abs(bm.v) : bm.v, signed: sg};
        }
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
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const edge = m => m.t.x + m.t.w;
  // a line with one figure: the balance, unless it sits under the amounts and not under the balances (a line printed
  // without its balance, or a balance printed once a day): then it is the line's amount, never taken for a balance
  const two = rows.filter(r => r.money.length >= 2), balE = med(two.map(r => edge(r.money[r.money.length - 1]))), amtE = two.flatMap(r => r.money.slice(0, -1).map(edge));
  // (never a line that says it is a balance, "BALANCE B/F": its figure is the balance, wherever another column's figures
  // end, a charges column printed near the balances: review 3)
  const BFW = /opening|brought|carried|forward|\bb\s*\/\s*[fd]\b|\bc\s*\/\s*[fd]\b|\bbal(ance)?\b/i;
  // (the line's own words: a page's "BALANCE C/F" below the last line is joined to it as its narration, and that line
  // was taken for a balance and dropped: review 4)
  const saysBal = r => BFW.test(r.narr || r.cont.map(c => c.text).join(" "));
  if (two.length >= 3 && amtE.length) rows.forEach(r => {
    if (r.money.length !== 1 || !(Math.abs(r.money[0].v) > 0) || saysBal(r)) return;
    const e = edge(r.money[0]), da = Math.min(...amtE.map(x => Math.abs(x - e)));
    // (the side printed with the figure, its Cr or Dr joined or after it, a "+" or an attached minus, is the amount's: review 4)
    if (da < Math.abs(e - balE)){ r.amts = r.money.slice(); r.balance = null; r.balSigned = false; r.noBal = true; if (!r.sg && r.fsg){ r.sg = r.fsg; r.minus = r.fsg === "dr" && r.fminus; } }
  });
  // a dated line with no amount that says it is a balance (opening, brought or carried forward, B/F, C/F, "balance"):
  // never a line, wherever it is printed (a page's "BALANCE B/F" read as a line: review of 04-Dec-2026)
  // Its figure is kept: the balance before the line after it (or, printed newest first, before the line above it), where
  // the running balance starts, as the base read it (review 4: a dated "BALANCE B/F" before the first line was dropped
  // with its figure, and the first line's side guessed)
  for (let i = rows.length - 1; i >= 0; i--){
    const r = rows[i];
    if (r.amts.length || !saysBal(r)) continue;
    if (r.balance !== null && r.balance !== undefined){ const A = {v: r.balance, signed: r.balSigned, dated: true}; if (rows[i + 1]) rows[i + 1].bfBefore = A; if (rows[i - 1]) rows[i - 1].bfAfter = A; }
    rows.splice(i, 1);
  }
  // pages printed last page first, each page in date order (the pages' first dates going down, each page's going up):
  // the pages put back in order
  {
    const pg = []; rows.forEach(r => { const g = pg[pg.length - 1]; if (g && g.p === r.page) g.rows.push(r); else pg.push({p: r.page, rows: [r]}); });
    const f = g => g.rows[0].date, l = g => g.rows[g.rows.length - 1].date;
    if (pg.length > 1 && pg.every(g => g.rows.length >= 2) && pg.every(g => f(g) <= l(g)) && pg.every((g, k) => !k || l(g) <= f(pg[k - 1])) && pg.some(g => f(g) < l(g)) && f(pg[0]) > f(pg[pg.length - 1])){
      rows.length = 0; pg.reverse().forEach(g => rows.push(...g.rows));
    }
  }
  // printed newest first: put in date order before the balance steps, so each line's balance change is measured against
  // the line truly before it (04-Dec-2026: a Kotak statement's deposits were given the amount of the line above, or left
  // out). Known by the running balance: the lines follow it read upwards and not downwards (a statement of one day too);
  // the dates only when the balance says nothing. Turned round, never sorted: one day's lines keep their printed order
  let turned = false;
  {
    const amtOf = r => r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0, has = v => v !== null && v !== undefined;
    let fwd = 0, rev = 0;
    for (let i = 1; i < rows.length; i++){
      const a = rows[i - 1], b = rows[i];
      if (!has(a.balance) || !has(b.balance)) continue;
      const d = Math.abs(r2(Math.abs(b.balance) - Math.abs(a.balance))), d2 = Math.abs(r2(b.balance - a.balance));
      if (amtOf(b) && (Math.abs(d - amtOf(b)) <= 0.011 || Math.abs(d2 - amtOf(b)) <= 0.011)) fwd++;
      if (amtOf(a) && (Math.abs(d - amtOf(a)) <= 0.011 || Math.abs(d2 - amtOf(a)) <= 0.011)) rev++;
    }
    if (rows.length > 1 && (rev > fwd || (rev === fwd && rows[0].date > rows[rows.length - 1].date))){ rows.reverse(); turned = true; }
  }
  const M = statementMeta(meta);
  const has = v => v !== null && v !== undefined, amOf = r => r.amts[r.amts.length - 1], bs = [], rb = [];
  const withAmt = rows.filter(r => r.amts.length).length, nPlus = rows.filter(r => r.sg === "cr").length;
  const plus = nPlus >= 3 || (nPlus > 0 && nPlus * 3 >= withAmt);
  // its mirror: a statement that prints several withdrawals with a minus ("-500.00", "500.00-") prints its deposits plain
  const nMinus = rows.filter(r => r.minus).length, minusPage = !plus && (nMinus >= 3 || (nMinus > 0 && nMinus * 3 >= withAmt));
  // the amounts' right edges in two groups (withdrawals and deposits printed in columns of their own); with the columns'
  // headings printed, which is which is stated (hdDir: evidence for the reading kept, below)
  const ed = r => { const a = amOf(r); return a ? a.t.x + a.t.w : null; };
  let thr = null;
  {
    const E = rows.map(ed).filter(x => x !== null).sort((a, b) => a - b);
    let g = -1, gap = 0;
    for (let i = 1; i < E.length; i++) if (E[i] - E[i - 1] > gap){ gap = E[i] - E[i - 1]; g = i; }
    if (gap > 12 && g > 0) thr = (E[g - 1] + E[g]) / 2;
    // (each amount by the heading it sits under: the nearer of the two, by clearly more than a few points)
    if (hdr && Math.abs(hdr.w - hdr.d) > 24) rows.forEach(r => { const a = amOf(r); if (!a) return; const c = a.t.x + a.t.w / 2, dw = Math.abs(c - hdr.w), dd = Math.abs(c - hdr.d); if (Math.abs(dw - dd) > 12) r.hdDir = dw < dd ? "dr" : "cr"; });
  }
  const pageSide = r => r.sg || r.hdDir || (amOf(r) ? (plus ? "dr" : minusPage ? "cr" : "") : "");
  // The running balance followed line by line. A balance printed without its sign may be an overdraft: then a run of lines
  // reads two ways that both follow it, from its first balance as printed or as minus (every side and balance the other
  // way round). Which way: the one the evidence follows (a printed side, Dr/Cr, "+" or a minus, is never read the other
  // way, and the run ends there; a "+" or minus page's plain amounts and the columns' headings count against the other
  // way): the run that goes further; alike, as printed, as the base read it (and, after lines printed without a balance,
  // as the balance before them). Each run is decided apart: a statement that crosses zero at a misread line (review 4)
  // both: a balance without its sign may be either; else only as printed. fin: lines printed without a balance carried by
  // their side (segDir, below). ev: a run decided by evidence; neg: a balance printed without a sign taken as minus
  // (printed newest first, a page's "B/F" repeats the balance of the line above it, after it by date: only one below the
  // oldest line is a balance before a line)
  const anchorOf = r => turned ? (r === rows[0] ? r.bfAfter : null) : r.bfBefore, amtOf = r => amOf(r) ? Math.abs(amOf(r).v) : 0;
  // the opening the statement prints: the balance before its first line, as a "BALANCE B/F" (printed without a sign, it
  // may be an overdraft as well: the run decides, and the opening is then taken as followed: M.opening, below)
  if (rows.length && has(M.opening) && !anchorOf(rows[0])) rows[0][turned ? "bfAfter" : "bfBefore"] = {v: M.opening, signed: M.opening < 0 || !!M.crPrinted, open: true};
  const stepOf = (p, r, both) => {
    const amt = amtOf(r);
    for (const c of r.balSigned || !both ? [r.balance] : [r.balance, -r.balance]){
      if (r.sg !== "cr" && Math.abs(r2(p - amt) - c) <= 0.011) return {d: "dr", v: c};
      if (r.sg !== "dr" && Math.abs(r2(p + amt) - c) <= 0.011) return {d: "cr", v: c};
    }
    return null;
  };
  // how far a run goes from row i taken with sign s (its anchor, or its own balance, as the start), less twice the lines
  // whose side evidence states otherwise
  const runOf = (i, s, both, fromA) => {
    const r0 = rows[i], A = anchorOf(r0);
    let p = fromA ? (A.signed ? A.v : s * Math.abs(A.v)) : r0.balSigned ? r0.balance : s * Math.abs(r0.balance), n = 0;
    for (let k = fromA ? i : i + 1; k < rows.length; k++){
      const r = rows[k]; if (!has(r.balance) || !amtOf(r)) break;
      const st = stepOf(p, r, both); if (!st) break;
      n += pageSide(r) && st.d !== pageSide(r) ? -2 : 1; p = st.v;
    }
    return n;
  };
  const follow = (both, fin) => {
    let p = null, last = null, neg = false, ev = 0, open = null; const D = [], V = [];
    const pick = (i, dflt, fromA) => { if (!both) return 1; const a = runOf(i, 1, both, fromA), b = runOf(i, -1, both, fromA); if (a !== b) ev++; return a > b ? 1 : b > a ? -1 : dflt; };
    rows.forEach((r, i) => {
      const A = anchorOf(r);
      if (A && has(A.v)){
        // (alike: a dated "BALANCE B/F" as printed, as the base took it; one without a date, which the base did not read,
        // so that the line after it keeps its balance as printed)
        if (!has(p)){ const up = A.dated || !has(r.balance) || !amtOf(r) || (stepOf(Math.abs(A.v), r, both) || {v: 1}).v > 0; p = A.signed ? A.v : pick(i, up ? 1 : -1, true) * Math.abs(A.v); if (!i) open = p; }
        else if (A.signed) p = A.v;
        else if (Math.abs(Math.abs(A.v) - Math.abs(p)) > 0.011) p = (p < 0 ? -1 : 1) * Math.abs(A.v);
      }
      const amt = amtOf(r);
      let d = "", v = has(r.balance) ? r.balance : null;
      if (has(v) && has(p) && amt){ const st = stepOf(p, r, both); if (st){ d = st.d; v = st.v; } }
      // (from a balance of nothing, "BALANCE B/F 0.00": either sign follows it; the run decides, as at a run's start)
      if (d && has(p) && Math.abs(p) < 0.005 && !r.balSigned && both){ v = pick(i, 1) * Math.abs(r.balance); d = v < 0 ? "dr" : "cr"; }
      if (has(v) && !d && !r.balSigned && both){
        // a run starts here (the first balance, a line with no amount, after lines without a balance, or where the balance
        // before it does not reach); alike, as printed, as the base read it (after lines without a balance: as the one before)
        v = pick(i, has(p) || !has(last) ? 1 : last < 0 ? -1 : 1) * Math.abs(r.balance);
      }
      if (has(v) && v < 0 && !r.balSigned) neg = true;
      D[i] = d; V[i] = v;
      if (has(v)) p = last = v;
      else if (fin && has(p) && amt){ const k = r.segDir || r.sg || r.colDir || pageSide(r) || r.cd; p = k ? r2(p + (k === "cr" ? amt : -amt)) : null; }
      else p = null;
    });
    return {D, V, neg, ev, both, open};
  };
  // the reading kept. A statement with no sign anywhere and nothing to tell the two ways apart (amb), that crosses zero
  // (a balance below zero as followed, or the opening): every line held with that question; shown as the base read it:
  // printed newest first, the balances as printed only (review 4: an unsigned overdraft read the other way round in
  // every line, and lines the base read right turned)
  let how, amb = false;
  {
    const P = follow(true), signedAny = rows.some(r => has(r.balance) && r.balSigned);
    const A0 = rows.length && anchorOf(rows[0]);
    amb = !signedAny && !P.ev && (P.neg || (A0 && !A0.signed && P.open < 0));
    how = turned && amb ? [1, false] : [1, true];
    const F = how[1] ? P : follow(false);
    rows.forEach((r, i) => { bs[i] = F.D[i]; rb[i] = F.V[i]; });
    rb[-1] = F.open;          // (the balance before the first line: the opening or "BALANCE B/F" as followed, for a first run without balances)
    // (every line: the two ways read each side the other way round, and nothing tells which is right: held with that
    // question, never either way in silence)
    if (amb) rows.forEach(r => { if (amOf(r)){ r.unsure = true; r.sideAsk = true; } });
  }
  // a figure's column states its side (withdrawals and deposits printed in columns of their own): the amounts' right
  // edges fall in two groups; which group is which is learnt from the sides the balance changes show (and the runs of
  // lines up to a printed balance), and taken only when one way fits clearly better: more than twice as many lines as
  // the other way, and at least 2; else the columns say nothing (colDir; review 3: an overdraft printed without its sign taught
  // the columns the wrong way round)
  if (rows.some(r => r.hdDir)) rows.forEach(r => { if (r.hdDir) r.colDir = r.hdDir; });
  else {
    if (thr !== null){
      const left = r => ed(r) < thr, val = r => Math.abs(amOf(r).v);
      const fitsOf = leftDr => {
        const side = r => left(r) === leftDr ? "dr" : "cr", sd = r => (side(r) === "dr" ? -1 : 1) * val(r);
        let n = rows.filter((r, i) => bs[i] && amOf(r) && bs[i] === side(r)).length;
        for (let i = 0; i < rows.length; i++){
          if (!rows[i].noBal) continue;
          let j = i; while (j < rows.length && rows[j].noBal) j++;
          const P = rb[i - 1], end = rows[j];
          if (has(P) && end && has(end.balance) && rows.slice(i, j + 1).every(amOf)){
            const b = r2(rows.slice(i, j + 1).reduce((x, r) => x + sd(r), P));
            if (Math.abs(b - end.balance) <= 0.011 || (!end.balSigned && Math.abs(b + end.balance) <= 0.011)) n++;
          }
          i = j;
        }
        return n;
      };
      const a = fitsOf(true), b = fitsOf(false), hi = Math.max(a, b), lo = Math.min(a, b);
      if (hi >= 2 * lo + 2) rows.forEach(r => { if (amOf(r)) r.colDir = left(r) === (a > b) ? "dr" : "cr"; });
    }
  }
  // lines printed without their balance (noBal): a side its column or sign states is taken; the sides still unknown, with
  // the next printed balance's line, are worked out together from the balance before them to that one, used only when
  // exactly one way fits; only those lines are held otherwise (unsure)
  for (let i = 0; i < rows.length; i++){
    if (!rows[i].noBal) continue;
    let j = i; while (j < rows.length && rows[j].noBal) j++;
    const P = rb[i - 1], end = rows[j], seg = rows.slice(i, end ? j + 1 : j), a = seg.map(r => r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0);
    const fix = seg.map(r => r.sg || r.colDir || ""), unk = seg.map((r, k) => k).filter(k => !fix[k]);
    let n = 0, sol = 0;
    const can = has(P) && end && has(end.balance) && unk.length <= 12;
    if (can){
      for (let m = 0; m < (1 << unk.length) && n < 2; m++){
        let b = P;
        seg.forEach((r, k) => { const u = unk.indexOf(k), cr = u >= 0 ? (m >> u) & 1 : fix[k] === "cr"; b += cr ? a[k] : -a[k]; });
        if (Math.abs(r2(b) - end.balance) <= 0.011 || (!end.balSigned && Math.abs(r2(b) + end.balance) <= 0.011)){ n++; sol = m; }
      }
    }
    // no way of reading them reaches the balance: every line of the run is held, its sides as read (review 3)
    seg.forEach((r, k) => { const u = unk.indexOf(k); if (can && !n){ r.unsure = true; if (u < 0) r.segDir = fix[k]; } else if (u < 0) r.segDir = fix[k]; else if (n === 1) r.segDir = (sol >> u) & 1 ? "cr" : "dr"; else r.unsure = true; });
    i = j;
  }
  // direction from the balance movement as followed (follow, the reading kept); then the amount's printed sign (a statement
  // that prints several deposits with a "+" prints its withdrawals plain); unknown rows by the column their amount sits in
  const out = [];
  rows.forEach(r => { r.cont.sort((a, b) => a.page - b.page || b.y - a.y); });
  const drEdges = [], crEdges = [], FF = follow(how[1], true);
  // a "BALANCE B/F" before the first line, no opening printed: the statement's opening (checkBalances checks the first line by it)
  { const r = rows[0], A = r && anchorOf(r); if (A && has(FF.open) && (!has(M.opening) || (!A.signed && M.opening > 0 && !M.crPrinted && Math.abs(M.opening - Math.abs(FF.open)) <= 0.011))) M.opening = A.signed ? A.v : FF.open; }
  rows.forEach((r, i) => {
    const amt = r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0;
    let dir = FF.D[i];
    if (has(r.balance)) r.balance = FF.V[i];
    // a line whose column heading states one side and whose balance change the other: held for a person, never either
    if (dir && r.hdDir && dir !== r.hdDir && !r.sg) r.unsure = true;
    if (dir) r.how = "bal";
    else if ((dir = r.segDir || r.sg || r.hdDir || (r.colDir ? "" : (plus && amt ? "dr" : minusPage && amt ? "cr" : "") || r.cd))) r.how = "ev";
    else if ((dir = r.colDir || (plus && amt ? "dr" : minusPage && amt ? "cr" : "") || r.cd)) r.how = r.colDir ? "col" : "ev";
    r.dir = dir; r.amt = amt;
    if (dir && r.amts.length){ const e = r.amts[r.amts.length - 1].t; (dir === "dr" ? drEdges : crEdges).push(e.x + e.w); }
  });
  // (a statement printed newest first, turned round above, whose withdrawals and deposits end at one place: one column,
  // where an amount sits says nothing of its side; such a line is read as the base read it, a withdrawal, never by the
  // noise of a few points: review 3)
  const drE = med(drEdges), crE = med(crEdges), apart = drE !== null && crE !== null && (!turned || Math.abs(drE - crE) > 8);
  // The first line, with no balance before it (no opening printed, no "BALANCE B/F"), whose side nothing states (no sign,
  // no column of its own): read as the base read it, and held for a person with that question (sideAsk, checkBalances),
  // never a guess left silent (review 4)
  const first = rows.find(r => r.amts.length);
  rows.forEach(r => {
    if (!r.dir && r.amts.length && apart){
      const e = r.amts[r.amts.length - 1].t, x = e.x + e.w;
      r.dir = Math.abs(x - drE) <= Math.abs(x - crE) ? "dr" : "cr"; r.how = Math.abs(drE - crE) > 8 ? "edge" : "";
    }
    if (!r.dir && r.amts.length){ const t = r.amts[r.amts.length - 1].t.s; r.dir = /cr/i.test(t) ? "cr" : "dr"; }
    // (nor by the columns as learnt from a reading whose every side may be the other way round: a statement printed newest
    // first, no sign anywhere, that crosses zero: how[1] false)
    if (r === first && (!r.how || (r.how !== "ev" && r.how !== "bal" && amb)) && !has(M.opening) && !anchorOf(r)) r.sideAsk = true;
    const up = c => c.page === r.pi && c.y > r.y + 2, narr = r.cont.filter(up).map(c => c.text).concat(r.narr, r.cont.filter(c => !up(c)).map(c => c.text)).filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    out.push(Object.assign({date: r.date, valueDate: "", narr, ref: "", page: r.page || curPage, debit: r.dir === "dr" ? r.amt : 0, credit: r.dir === "cr" ? r.amt : 0, balance: r.balance, noAmt: !r.amt}, r.noBal ? {noBal: true} : {}, r.unsure ? {unsure: true} : {}, r.sideAsk ? {sideAsk: true} : {},
      // a side printed on the line (its Dr/Cr, "+" or minus) is never turned round to fit: held instead (review 3)
      r.sg && r.sg === r.dir && r.amt ? {dirSure: true} : {},
      // (a side the page states another way: the "+" or minus page's rule, the columns' headings: Read again, bankReconcile)
      !r.sg && r.amt && pageSide(r) === r.dir ? {sideSaid: true} : {}));
  });
  // a missing amount is worked out from the balance change only when the balances on both sides confirm it: the line
  // before printed its balance, this line its own, and the next line follows on from it with its own amount. Else the
  // line is kept and held for a person (noAmt, checkBalances); never the first line. A printed amount is never replaced
  const fit = (p, r) => Math.abs(r2(p - r.debit + r.credit) - r.balance) <= 0.011;
  for (let i = 0; i < out.length; i++){
    const r = out[i], prev = i ? out[i - 1].balance : null, amt = r.debit || r.credit;
    if (amt){ if (has(prev) && has(r.balance) && !fit(prev, r)) r.balWarn = true; continue; }
    if (!has(prev) || !has(r.balance)) continue;
    const diff = r2(r.balance - prev), next = out[i + 1];
    if (!diff){ r.drop = true; continue; }        // moves nothing: a balance printed between lines
    if (next && (next.debit || next.credit) && has(next.balance) && fit(r.balance, next)){ r.debit = diff < 0 ? -diff : 0; r.credit = diff > 0 ? diff : 0; r.repaired = true; }
  }
  const kept = out.filter(r => !r.drop), nSign = rows.filter(r => r.plusSign).length; if (nSign) kept.plus = nSign;
  // (sides stated by the columns' headings: as a "+" page, a reading of its own; readsBetter)
  const nHd = rows.filter(r => r.hdDir).length; if (nHd) kept.hd = nHd;
  if (amb) kept.amb = rows.filter(r => r.unsure && r.sideAsk).length;
  return {rows: kept, meta: M};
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
  return rows.length - (chk.bad - (chk.asked || 0)) * 3;      // (a first line held only to ask its side: no misreading)
}
// two readings of a statement that prints amounts with a "+" (rows.plus), or whose sides the line reader took from the
// Withdrawal and Deposit headings (rows.hd), or whose unsigned balance reads two ways (rows.amb: held), that score alike: the one that turned fewer lines round to fit their balance
// read more sides right (the headings reader took a "+" statement's plain amounts for deposits: review 3; turned an
// overdraft's every line round: review 4); else, or alike again, the one kept first, as before
function turnedOf(p){ return p && p.rows ? checkBalances(p.rows.map(r => Object.assign({}, r)), Object.assign({}, p.meta)).fixed : 0; }
function readsBetter(p, q){ return !!(p.rows.plus || q.rows.plus || p.rows.hd || q.rows.hd || p.rows.amb || q.rows.amb) && turnedOf(p) < turnedOf(q); }
// Try every reader and keep the one whose rows agree best with the running balance
