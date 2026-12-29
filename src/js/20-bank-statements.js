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
  // several records read in one transaction (sign-out's count of documents not uploaded, src/js/43): undefined for one absent
  async gets(ks){
    const db = await this.open();
    if (!db) return ks.map(k => (k in this.mem ? this.mem[k] : this.lsGet(k)));
    return this.withTimeout(new Promise(ok => { try { const st = db.transaction("kv").objectStore("kv"), out = []; let n = ks.length; if (!n) return ok(out);
      ks.forEach((k, i) => { const q = st.get(k); q.onsuccess = () => { out[i] = q.result; --n || ok(out); }; q.onerror = () => { out[i] = this.mem[k]; --n || ok(out); }; }); } catch (e){ ok(ks.map(k => this.mem[k])); } }), ks.map(k => this.mem[k]));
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
function B(){ return PostRun.cur && PostRun.cur.b !== undefined ? PostRun.cur.b : S.bank; }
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
  // (next-fix-bank-open) the page drawn first while its statement is read (the first drawing of the Bank page is its
  // heaviest: a task of its own; its lines are not written meanwhile, saveBank), then the statement, drawn once here
  if (S.bank.stmts.length){
    const sid = S.bank.stmts[S.bank.stmts.length - 1].id;
    if (!quiet){ Object.assign(S.bank, {cur: sid, busy: BANK_OPENING}); render(); }
    await openStatement(sid, quiet, 1);
  }
  if (!quiet) render();
  if (bridgeLive(CO(cid))) bankAutoSync(false);
  else Ledgers.load(cid);
}
const BANK_OPENING = "Opening the statement\u2026";
async function openStatement(sid, quiet, held){
  const b = B(); if (!b) return;
  bankFlush();
  b.cur = sid; b.rowsOf = null; b.rows = (await BankDB.get("stmt:" + b.cid + ":" + sid)) || [];
  if (b.cur === sid) b.rowsOf = sid;
  if (b.busy === BANK_OPENING) b.busy = "";
  const st0 = b.stmts.find(s => s.id === sid);
  if (st0 && st0.n > b.rows.length && await bankHeal(b.cid, b.stmts, null, 1)){ b.rowsOf = null; b.rows = (await BankDB.get("stmt:" + b.cid + ":" + sid)) || []; if (b.cur === sid) b.rowsOf = sid; }
  // rows still undecided pick up whatever was learnt since this statement was last open: once it is drawn, in parts
  // (next-fix-bank-open: 1,500 lines of a client of 4,188 ledgers held the page 6-10 s here, src/js/22 bankSuggestSoft)
  const redo = b.rows.some(r => r.state === "attention" || (r.state === "suggested" && r.source !== "history")); b.limit = 100; b.pendingRule = null; b.sel.clear(); b.sticky.clear(); b.undo = null; b.sugRun = null;
  // (next-fix-posted-marks) its lines FinCom's posting register already has in Tally, marked before it is drawn (src/js/98)
  if (typeof postRegStep === "function") postRegStep(b.cid, {noDraw: 1}).catch(() => {});
  b.filter = b.rows.some(r => r.state === "attention" || r.state === "suggested") ? "review" : "ready";
  // (its first lines drawn at once, the rest a few at a time, as a statement just read: src/js/22 bankDrawSoft)
  if (redo) bankSuggestSoft(b, sid);
  if (!quiet){ bankDrawSoft(b); if (b.soft) b.soft.step = 15; }
  if (!quiet && !held) render();
  if (!quiet) bankDrawSoft(b, "go");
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
// the records a query asks for, page by page until an empty one (the server answers a capped number of rows at a time)
async function bankRecs(q, timeout){
  let recs = [];
  for (;;){
    const page = (await Cloud.api(q + "&limit=1000&offset=" + recs.length, {timeout})) || [];
    if (!page.length || (recs.length && page[0].kind === recs[0].kind && page[0].id === recs[0].id)) return recs;   // (the same answer again: no paging there)
    recs = recs.concat(page);
  }
}
// only: the statements to bring (bankCloudFresh), none of the others' lines written over
async function bankHeal(cid, stmts, keys, force, only){
  const done = bankHeal.done = bankHeal.done || {};
  if (done[cid] || typeof Cloud !== "object" || !Cloud.on() || !Cloud.st.firm) return false;
  const have = new Set((stmts || []).map(s => s.id)), m = Cloud.marks();
  const lost = force || Object.values(keys || {}).some(s => !have.has(s)) ||
    Object.keys(m).some(k => { const p = k.split("|"); return p[0] === "bank_stmt" && p[1] === cid && m[k] !== "gone" && !have.has(String(p[2]).split(":")[1]); });
  if (!lost) return false;
  // (next-fix-dup-stmt-1229 review) with only, just those statements' records and the row keys, read page by page
  // (bankRecs), each page given 20 s then (60 s otherwise)
  const q = "records?select=kind,id,data,deleted&client_id=eq." + encodeURIComponent(cid) + "&kind=in.(bank_stmt,bank_rows,bank_meta)" +
    (only ? "&or=(" + ["kind.eq.bank_meta"].concat(...[...only].map(sid => ["id.eq." + cid + ":" + sid, "id.like." + cid + ":" + sid + ":*"])).map(encodeURIComponent).join(",") + ")" : "") + "&order=kind,id";
  let recs;
  try { recs = await bankRecs(q, only ? 20000 : 60000); } catch (e){ return false; }
  done[cid] = 1;
  const list = ((await BankDB.get("stmts:" + cid)) || []).slice(), n0 = list.length, parts = {};
  let meta = null, wrote = 0;
  const dels = Cloud.dels();
  for (const r of recs || []){
    if (r.deleted || !r.data) continue;
    // (next-fix-dup-stmt-1229) a statement deleted here, the delete not sent yet, stays deleted
    if (r.kind === "bank_stmt" && ("bank_stmt|" + cid + "|" + r.id) in dels) continue;
    const sid = String(r.id).split(":")[1];
    if (only && r.kind !== "bank_meta" && !only.has(sid)) continue;
    if (r.kind === "bank_meta") meta = r.data;
    else if (r.kind === "bank_stmt"){ if (!list.some(s => s.id === sid)) list.push(r.data); }
    else (parts[sid] = parts[sid] || [])[+String(r.id).split(":")[2] || 0] = r.data.rows || [];
  }
  // (review) a statement brought for the upload check (only) is written here only with all its lines: never from part of them
  const whole = sid => { const ps = parts[sid] || [], st = list.find(s => s.id === sid); let n = 0, p = 0; for (; ps[p]; p++) n += ps[p].length; return p === ps.length && n >= ((st && st.n) || 0); };
  if (only) for (let i = list.length - 1; i >= n0; i--) if (!whole(list[i].id)){ delete parts[list[i].id]; list.splice(i, 1); }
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
// next-fix-dup-stmt-1229 (staging 03-Nov-2026: one file saved twice for a client, 616 lines in both): a page that has not
// got another computer's (or tab's) upload yet checked a file against its own copy only. The firm account is asked at
// upload time which statements it holds (headers only, a small query); one not here is brought here (bankHeal) first.
// -> true when something was brought. The firm account not answering: false, the upload goes on as before
async function bankCloudFresh(cid, stmts){
  if (typeof Cloud !== "object" || !Cloud.on() || !Cloud.st.firm) return false;
  let recs;
  const away = (bankCloudFresh.away = bankCloudFresh.away || {})[cid] = [];
  try { recs = await bankRecs("records?select=id,deleted,hash:data->>hash,at:data->>uploadedAt&client_id=eq." + encodeURIComponent(cid) + "&kind=eq.bank_stmt&order=id", 20000); } catch (e){ return false; }
  const have = new Set((stmts || []).map(s => s.id)), dels = Cloud.dels();
  const ms = (recs || []).filter(r => !r.deleted && !have.has(String(r.id).split(":")[1]) && !(("bank_stmt|" + cid + "|" + r.id) in dels)), miss = new Set(ms.map(r => String(r.id).split(":")[1]));
  if (!miss.size) return false;
  // (bankHeal's once a page load is for its own look: kept as it was)
  const d = bankHeal.done = bankHeal.done || {}, was = d[cid]; delete d[cid];
  let got = false;
  try { got = await bankHeal(cid, stmts, null, 1, miss); } finally { if (was) d[cid] = was; else delete d[cid]; }
  // the ones not brought (their lines still coming, the server not answering): their file is still known as uploaded
  const here = new Set(((await BankDB.get("stmts:" + cid)) || []).map(s => s.id));
  ms.forEach(r => { const sid = String(r.id).split(":")[1]; if (!here.has(sid) && r.hash) away.push({sid, hash: r.hash, at: r.at || ""}); });
  return got;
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
// bk: the bank data to save (a posting run's own, after it waited); else the one open
function saveBank(what, bk){
  const b = bk || B(); if (!b) return;
  BANK_REV++;
  // counted at sign-out until known sent (src/js/27): the statement's lines by statement, the rest by client
  if (!what || Object.keys(what).some(k => k !== "rows")) unsentMark("bank", b.cid);
  if (typeof cloudSoon === "function") setTimeout(cloudSoon, 950);     // after the rows are kept here
  const cid = b.cid;
  // (next-fix-bank-open) the lines are written only for the statement they were read for (b.rowsOf): never while a
  // statement is being read or another is being opened (an empty or another's list under its name)
  if ((!what || what.rows) && b.rowsOf === b.cur){
    const sid = b.cur, rows = b.rows;
    unsentMark("bank", cid + ":" + sid);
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
  ["CBIN","Central Bank of India"],["IDIB","Indian Bank"],["UCBA","UCO Bank"],["FDRL","Federal Bank"],["RATN","RBL Bank"],["AUBL","AU Small Finance Bank"],["IOBA","Indian Overseas Bank"],["MAHB","Bank of Maharashtra"],["PSIB","Punjab & Sind Bank"]];
function statementMeta(lines){
  const txt = lines.join("\n");
  const meta = {};
  const ac = txt.match(/(?:a\/?c|account)\s*(?:no|number|num)?\.?\s*[:\-]?\s*([0-9Xx*]{6,20})/i);
  if (ac) meta.acct = ac[1].toUpperCase();
  // ICICI's "DETAILED STATEMENT" heading: "Transactions List - -<COMPANY> (INR) - <account>"; it wins over an IFSC in a narration
  const icici = txt.match(/transactions?\s+list\s*-.*\([A-Z]{3}\)\s*-\s*(\d{9,18})/i);
  if (icici) meta.acct = icici[1];
  // the IFSC: labelled ("IFSC", "IFS Code"), or one of the bank the statement names: never just any IFSC-shaped word, which
  // may be a party's in a narration (audit of 22-Nov-2026: SBI read as Axis Bank, a new account each statement)
  const byName = BANK_NAMES.find(b => new RegExp("\\b" + b[1].replace(/ /g, "\\s*"), "i").test(txt)), U = txt.toUpperCase();
  const ifsc = U.match(/IFS(?:C)?(?:\s*CODE)?\s*[:\-]?\s*([A-Z]{4}0[A-Z0-9]{6})\b/) || (byName && U.match(new RegExp("\\b(" + byName[0] + "0[A-Z0-9]{6})\\b")));
  if (ifsc && !(icici && ifsc[1].slice(0, 4) !== "ICIC")) meta.ifsc = ifsc[1];
  const byIfsc = meta.ifsc && BANK_NAMES.find(b => b[0] === meta.ifsc.slice(0, 4));
  meta.bank = icici ? "ICICI Bank" : byIfsc ? byIfsc[1] : byName ? byName[1] : "";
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
    // (next-fix-nobal-1229, review) with no balance column, a dated line whose whole narration is "Opening Balance", "B/F",
    // "Balance C/F", "Closing Balance" ... is no transaction (with one, its balance tells it): the statement's opening when
    // it comes before every line, its closing when it comes after every line (bal, below); anywhere else it is a line
    const ob = date && cols.balance === undefined && (debit || credit) && rowsFromCells.CF.test(narr) ? (credit ? Math.abs(credit) : -Math.abs(debit)) : null;
    if (ob !== null && !out.length && out.opening === undefined && !/clos|c\/?f|carried/i.test(narr)){ out.opening = ob; lastWasTxn = false; continue; }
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
    if (ob !== null && /clos|c\/?f|carried/i.test(narr)) out[out.length - 1].cl = ob;
    if (opts && opts.mark) opts.mark(out[out.length - 1], raw, cut);
    cut = false;
  }
  // a closing line after every line is the statement's closing; one with lines after it stays a line
  out.forEach(r => { if (r.cl !== undefined && r !== out[out.length - 1]) delete r.cl; });
  if (out.length && out[out.length - 1].cl !== undefined) out.closing = out.pop().cl;
  return out;
}
// a narration that is wholly an opening, closing or carried / brought forward balance ("Balance C/F", "B/F", "TO CLOSING
// BALANCE"): rowsFromCells above, and BankOverlap.take, which holds such a line in the middle of a statement for review
rowsFromCells.CF = /^(by |to )?((opening|closing) bal(ance)?|bal(ance)? ([bc]\/?f|(brought|carried) f(or)?w(ar)?d)|[bc]\/f|(brought|carried) f(or)?w(ar)?d( bal(ance)?)?)[\s.:-]*$/i;
// the opening and closing a no-balance reading kept from its dated lines (rowsFromCells), where none is printed elsewhere
rowsFromCells.bal = function(rows, meta){ ["opening", "closing"].forEach(k => { if (meta[k] === undefined && rows[k] !== undefined) meta[k] = rows[k]; }); return meta; };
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
    return {meta: rowsFromCells.bal(rows, meta), rows, source: "sheet"};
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
  // pass 1 (next-fix-nobal-1229): a statement printed with no running balance (Date | Narration | Debit | Credit, or
  // Amount | Dr/Cr): its heading line holds a date heading and no figure; taken only when no figure is printed right of its
  // last amount column (a balance column with no heading is never left out)
  for (const pass of [0, 1]) for (let li = 0; li < lines.length; li++){
    if (!lines[li].items.some(it => pass ? classifyHeader(it.s) === "date" : /balance/i.test(it.s) && it.s.length < 30) || pass && dataLike(lines[li])) continue;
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
      if (pass){ const r = Math.max(...cols.filter(c => NUMERIC_COLS.includes(c.k)).map(c => c.r)); if (items.some(it => it.y < bottom && it.x + it.w > r + 40 && MONEY_TOKEN.test(it.s.replace(/\s/g, "")))) continue; }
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
  const allRows = [], metaLines = [], balLines = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 400); p++){
    if (typeof upStep == "function") await upStep("page", p, Math.min(pdf.numPages, 400), allRows.length);     // (said on the page: app/src/lib/upProgress.js)
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    let raw = (tc.items || []).filter(it => it.str && it.str.trim()).map(it => ({s: it.str.replace(/\s+/g, " ").trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8}));
    textChars += raw.reduce((a, it) => a + it.s.length, 0);
    // page numbers, "End of Statement" and similar footers
    const footY = raw.filter(it => /^page\s*\d+(\s*of(\s*\d+)?)?$/i.test(it.s) || /end\s*of\s*(the\s*)?statement/i.test(it.s)).map(it => it.y);
    raw = raw.filter(it => !footY.some(y => Math.abs(y - it.y) <= 2) && !/^-{4,}.*-{4,}$/.test(it.s));
    const hb = headerBand(raw);
    let body = raw;
    // a printed opening or closing balance anywhere on the page (above or below the table), its line's words in order
    const balY = raw.filter(it => /(opening|closing)\s*bal/i.test(it.s)).map(t => { const l = raw.filter(it => Math.abs(it.y - t.y) <= 2); balLines.push(l.sort((a, c) => a.x - c.x).map(it => it.s).join(" ")); return l.some(it => bankDate(it.s)) ? null : t.y; }).filter(y => y !== null);
    if (hb){
      if (!cols) raw.filter(it => it.y > hb.top).sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => metaLines.push(it.s));
      cols = hb.cols;
      body = raw.filter(it => it.y < hb.bottom - 1);
    } else if (!cols){ raw.forEach(it => metaLines.push(it.s)); continue; }
    if (typeof bankFootCut == "function") body = bankFootCut(body);          // (a page's footer: src/js/96-bank-foot.js)
    // with no balance column, a printed opening or closing line is no line's narration (as read before for the others)
    if (!cols.some(c => c.k === "balance")) body = body.filter(it => !balY.some(y => Math.abs(it.y - y) <= 2));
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
  // no running balance on any line: the opening and closing printed above or below the table check the lines (the
  // first opening, the last closing)
  if (!rows.some(r => r.balance !== null)){ const o = statementMeta(balLines).opening, c = statementMeta(balLines.filter(l => /closing/i.test(l)).slice(-1)).closing;
    if (meta.opening === undefined && o !== undefined) meta.opening = o; if (meta.closing === undefined && c !== undefined) meta.closing = c; }
  return {meta: rowsFromCells.bal(rows, meta), rows, source: "pdf"};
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
// Amounts printed with a leading plus ("+1,250.00") on lines that show no other amount (row.plus, parseByLines). Such an
// amount is read as its line's deposit only where the balance BEFORE the line bears it out: the balance printed on the
// line before it in time (the statement may run newest first), or the opening balance printed for the oldest line, plus
// the amount is the line's own balance, as printed. A line not borne out (the oldest line of a statement that prints no
// opening, a "+500.00" in a narration, a brought-forward row) is left as it was read before. The reading with these
// amounts is then kept only under the rules in parseByLines; every statement with no such amount is read exactly as
// before. A "+" amount is a deposit: never read as a withdrawal, never turned round to fit a balance (dirSure).
// Returns the lines with those amounts taken (copies: the lines as read stay as they are), or nothing.
const PLUS_TOKEN = /^\+[\d,]+\.\d{2}$/;
function plusAmounts(rows, opening){
  if (!rows.some(r => r.plus)) return;
  const has = v => v !== null && v !== undefined, T = rows.length > 1 && rows[0].date > rows[rows.length - 1].date ? rows.slice().reverse() : rows, ok = new Set();
  T.forEach((r, i) => { const p = i ? T[i - 1].balance : opening; if (r.plus && has(p) && has(r.balance) && Math.abs(r2(p + r.plus.v) - r.balance) <= 0.011) ok.add(r); });
  // a signed column (Kotak's DEBIT/CREDIT: "+1.00", "-4,335.00"): every line's one amount printed with its sign, minus too,
  // and each line after the oldest taken by it from the balance before to its own: the signs are the sides, the oldest's too
  // (not an oldest line whose amount is its balance: a brought-forward line repeating the opening)
  const sg = r => r.plus ? r.plus.v : r.amts.length === 1 && /^-/.test(r.amts[0].t.s) ? r.amts[0].v : null;
  const signedCol = T.length > 2 && T.some(r => !r.plus) && T.every((r, i) => has(sg(r)) && has(r.balance) && (i ? Math.abs(r2(T[i - 1].balance + sg(r)) - r.balance) <= 0.011 : Math.abs(Math.abs(sg(r)) - Math.abs(r.balance)) > 0.011));
  if (!ok.size && !signedCol) return;
  const out = rows.map(r => ok.has(r) || signedCol && r.plus ? Object.assign({}, r, {amts: [{t: r.plus.t, i: r.plus.i, v: r.plus.v}], narr: r.plus.narr, plusRead: true}) : Object.assign({}, r, signedCol ? {plusRead: "dr"} : {}));
  out.signedCol = signedCol;
  return out;
}
// Heading-free reading, the text grouped into lines a few ways (tighter and looser; from the top, or from the amounts and
// dates first: an amount or balance set a little above or below its row line, ICICI's DETAILED STATEMENT). Kept: the
// grouping whose running balance ties on the most rows, then with the fewest amounts worked out, the first on a tie (the
// balance is the judge: a wrong grouping never wins over one that ties)
function parseByLines(pages, tol){
  const g = parseByLines.steps(pages, tol);
  let r; while (!(r = g.next()).done);
  return r.value;
}
// FINCOM-APP-STAGING-1J (12-Dec-2026: a card's "Try again" on a 45-page statement held the page for 4 s): the same reading,
// in steps, a page at a time, so that readStatement gives the page its turn between them (parseByLines.async); what is
// read is the same. The other groupings are tried only when the one before leaves something to be found: a grouping
// whose every line ties and whose text left nothing over, before its first row too (no dated line without its amounts,
// no amounts without a date, no line joined from two, no dated line dropped) is kept as it is, as the loop below would keep it (a looser grouping
// only puts more on a line: it finds no line more).
parseByLines.clean = new WeakSet();
parseByLines.steps = function*(pages, tol){
  if (!tol){
    let b;
    for (const t of [.5, 1.2, -1.2]){
      const p = yield* parseByLines.steps(pages.map(g => Object.assign({}, g, {items: g.items.map(i => Object.assign({}, i))})), t), s = p.rows.filter(r => !r.repaired && !r.balWarn).length - p.rows.filter(r => r.repaired).length / 1e5;
      if (!b || s > b.s) b = {p, s};
      if (p.rows.length > 1 && s === p.rows.length && parseByLines.clean.has(p)) break;
      yield 0;
    }
    return b.p;
  }
  const rows = [], meta = [];
  let odd = 0, last = null, pageW = 600, curPage = 0;
  for (let pi = 0; pi < pages.length; pi++){
    if (pi) yield pi;
    const pg = pages[pi];
    curPage = pg.page || pi + 1;
    const markPage = r => { if (r && !r.page) r.page = curPage; };
    const items = mergeWrapped(joinWrappedDateItems(pg.items)).flatMap(it => splitPiece(it));
    if (!items.length) continue;
    pageW = Math.max(...items.map(it => it.x + it.w), 200);
    const minX = Math.min(...items.map(it => it.x));
    const lines = [], num = t => +(MONEY_TOKEN.test(t.s) || DATE_TOKEN.test(t.s));
    (tol < 0 ? items.slice().sort((a, b) => num(b) - num(a)) : items).forEach(it => {      // (tol < 0: amounts and dates first)
      let ln = lines.find(l => Math.abs(l.y - it.y) <= Math.max(l.h, it.h) * Math.abs(tol));
      if (!ln){ ln = {y: it.y, h: it.h, items: []}; lines.push(ln); }
      ln.items.push(it);
    });
    lines.forEach(l => l.items.sort((a, b) => a.x - b.x || b.y - a.y));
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
      if (best >= 0){ odd++; l.items = l.items.concat(lines[best].items.map(t => Object.assign({}, t, {y: l.y}))).sort((a, b) => a.x - b.x); lines[best].items = []; }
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
        // an amount printed with a leading plus ("+1,250.00": a deposit, as some statements print it) on a line with no
        // other amount: kept aside, and read only where the balances bear it out (plusAmounts, below)
        if (!amts.length){ const pt = toks.map((t, i) => ({t, i})).filter(m => m.i > dateEnd && m.i < bal.i && m.t.x > rightStart && PLUS_TOKEN.test(m.t.s.replace(/\s/g, ""))).pop(), pv = pt ? bankAmount(pt.t.s.replace(/[+\s]/g, "")) : 0;
          if (pv > 0) row.plus = {t: pt.t, i: pt.i, v: pv, narr: toks.filter((t, i) => i > dateEnd && i < pt.i && !dTok(t.s) && !TIME_TOKEN.test(t.s) && !/^(-|cr|dr)$/i.test(t.s)).map(t => t.s).join(" ")}; }
        row.page = curPage; txLines.push(row); rows.push(row); last = row;
      } else if (!date && !money.length){
        const text = toks.filter(t => !TIME_TOKEN.test(t.s)).map(t => t.s).join(" ");
        if (!rows.length && !txLines.length) meta.push(text);
        l.contText = text;
      } else {
        odd++;            // (before the first row too: a stray dated or amounts-only line, review of bf9ca77e7)
        if (!rows.length) meta.push(toks.map(t => t.s).join(" "));
        if (date && !money.length){ l.dated = 1; l.contText = toks.filter((t, i) => i > dateEnd && !dTok(t.s) && !TIME_TOKEN.test(t.s)).map(t => t.s).join(" "); }
      }
    });
    // attach narration lines: to the transaction at or above (top-aligned), or the nearest one (centred); never a page's
    // head or footer (bankFoot, src/js/96-bank-foot.js)
    if (typeof bankFoot == "function") bankFoot(lines, txLines, rows);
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
      }
      if (target) target.cont.push({y: l.y, text: l.contText, page: pi});
    });
  }
  rows.forEach(r => { r.cont.sort((a, b) => a.page - b.page || b.y - a.y); });
  // A statement with "+" amounts that the balances before them bear out (plusAmounts) is read both ways. The reading
  // with them is kept only where: no balance or opening changes its sign from what is printed and the statement is not
  // taken for an overdraft printed without its sign; no amount is worked out from the balances; every line follows the
  // running balance, none held; it agrees better with the balances than the reading without (the measure readStatement
  // chooses a reader on; a signed column, plusAmounts: as well); and, where the reading without would be refused, an
  // opening balance is printed, so that every line of it, the oldest too, is checked by a balance before it. Otherwise the
  // statement is read as before.
  const done = x => { if (!odd && x.rows.length === rows.length) parseByLines.clean.add(x); return x; };
  const opening = statementMeta(meta).opening, plus = plusAmounts(rows, opening), printed = plus && plus.map(r => r.balance), asRead = linesOut(rows, meta, curPage);
  if (!plus) return done(asRead);
  const withPlus = linesOut(plus, meta, curPage), has = v => v !== null && v !== undefined;
  if (plus.some((r, i) => r.balance !== printed[i]) || withPlus.rows.some(r => r.repaired)) return done(asRead);
  const m = Object.assign({}, withPlus.meta), chk = checkBalances(withPlus.rows.map(r => Object.assign({}, r)), m);
  if (chk.bad || chk.od || (has(opening) && m.opening !== opening)) return done(asRead);
  const was = scoreParse(asRead);
  if (was <= 0 && !has(opening)) return done(asRead);
  const sc = scoreParse(withPlus);
  return done(sc > was || plus.signedCol && sc === was ? withPlus : asRead);
};
// the reading with the page given its turn every 30 ms or so (readStatement): the same lines as parseByLines(pages)
parseByLines.async = async function(pages){
  const g = parseByLines.steps(pages), now = () => typeof performance === "object" ? performance.now() : Date.now();
  let r, t = now();
  while (!(r = g.next()).done){
    if (now() - t < 30) continue;
    if (!(typeof document === "object" && document.visibilityState === "hidden")) await new Promise(ok => setTimeout(ok, 0));
    t = now();
  }
  return r.value;
};
// direction from the balance movement; unknown rows by the column their amount sits in
function linesOut(rows, meta, curPage){
  const out = [];
  let prevBal = null;
  const drEdges = [], crEdges = [];
  rows.forEach(r => {
    const amt = r.amts.length ? Math.abs(r.amts[r.amts.length - 1].v) : 0;
    let dir = "";
    if (prevBal !== null && amt && r.balance !== null && r.balance !== undefined){
      // banks often print an overdrawn balance without its minus sign
      for (const bal of [r.balance, -r.balance]){
        if (!r.plusRead && Math.abs(r2(prevBal - amt) - bal) <= 0.011){ dir = "dr"; r.balance = bal; break; }
        if (Math.abs(r2(prevBal + amt) - bal) <= 0.011){ dir = "cr"; r.balance = bal; break; }
      }
    }
    if (!dir) dir = r.cd;
    if (r.plusRead) dir = r.plusRead === "dr" ? "dr" : "cr";          // the printed plus (or a signed column's minus) states it: never turned round to fit (dirSure, below)
    r.dir = dir; r.amt = amt;
    if (dir && r.amts.length && !r.plusRead){ const e = r.amts[r.amts.length - 1].t; (dir === "dr" ? drEdges : crEdges).push(e.x + e.w); }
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
    out.push({date: r.date, valueDate: "", narr, ref: r.ref || "", page: r.page || curPage, debit: r.dir === "dr" ? r.amt : 0, credit: r.dir === "cr" ? r.amt : 0, balance: r.balance, noAmt: !r.amt});
    if (r.plusRead) out[out.length - 1].dirSure = true;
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
  const rows = rowsFromCells(allRows, colIdx, (r, k) => r.cells[k] || "", r => r.text, {guess: true});
  return {rows, meta: rowsFromCells.bal(rows, statementMeta(metaLines))};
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
