/* @react-lazy: begin 96-bank-upload-say.js (loaded with BankOverlap: app/src/lib/bankOverlap.js, which uploadStatements loads first, src/js/22) */
/* ================================================================== */
/* Upload statement always answers (owner, 04-Dec-2026: "When I        */
/* uploaded the registry copy in bank statement, it did not reply      */
/* anything.. it remains blank. When I uploaded the different bank     */
/* statement, it did not answer. It should answer clearly.")           */
/* ================================================================== */
// Each file uploaded on the Bank page ends with one plain answer that stays until dismissed: a card at the top of the Bank
// page (app/src/parts/bank/UploadSay.jsx, in both looks and on every Bank tab), one per file, with the file's name, and
// the reading's progress in the same place until then. The cards are b.say (this client's bank state), kept for the
// session per client (UpSayKeep: Bank left, or another client opened, and come back to, shows them); the file being read
// is b.upNow. A card's button runs once at a time (UpSayRun). uploadStatements (src/js/22) calls:
//   bankSayStart(b, files)            the upload begins (the account open then, for "You were on ICICI ··4321"); the
//                                     answers of earlier uploads that worked fold into one line
//   bankSayPre(b, file)               before reading: an empty, too big or unsupported file, said without reading it
//   bankSayKind(b, file, parsed)      read, but it looks like a ledger, a cash book, an FD advice: asked once before adding
//   bankSayOk / bankSayHeld           added; already here
//   bankSayAccount(...)               a statement of an account this client does not have: asked, never made silently
//   bankSayOther(...)                 an account of another client of the firm: said, nothing added
//   bankSayErr(b, file, err)          every failure, in plain words (and a program error to Sentry)
//   bankSayFileEnd(b, file)           a file is done: its result for the caller (the assistant, the inbox: bankUploadWords),
//                                     and a card for a file that ended with a toast only (nothing ends in silence)
//   bankSayEnd(b)                     the upload is over
// bankLook(diag, pages): is this a bank statement? A cheap look at the words the free readers already have (PDF text,
// the free OCR's words, a sheet's cells): dated lines with amounts and a running balance, a bank's words in the heading,
// and what the file looks like instead (an invoice, a GST return, a registry copy). The kind of document is read from
// its title lines only: never a "Label : value" line ("Product : Basic Savings", "Linked Loan Account : None"), never a
// transaction's narration (review of 04-Dec-2026: real statements were refused for such words). A reading a free reader
// made with good confidence is never thrown away for the look (src/js/21); a statement-like reading of a file whose title
// says ledger, cash book or FD advice is asked about (bankSayKind). readStatement asks no paid reader (Google OCR,
// Claude) by itself about a file uploaded by hand, nor FinCom's AI about a sheet it says is not a statement; "Read it" does.
const UPSAY_MAX_MB = 100, UPSAY_SLOW_MB = 30;
const UPSAY_TYPES = "Excel (.xlsx, .xls), CSV, PDF, or a photo (JPG, PNG)";
const UpSayActs = new Map(), UpSayRun = new Set(), UpSayKeep = new Map();
let upSayN = 0, upSayPw = "", UpSayLast = {m: "", at: 0};
const upSayAcc = (bank, last4) => (bank || "Bank") + (last4 ? " ··" + last4 : "");
const upSayOf = acc => acc ? upSayAcc(bankNameOf0(acc.ledger) || acc.bank, acc.last4 || String(acc.acct || "").replace(/\D/g, "").slice(-4)) : "";
function bankNameOf0(t){ const s = String(t || ""), b = BANK_NAMES.find(x => new RegExp("\\b" + x[1].replace(/ /g, "\\s*"), "i").test(s)); return b ? b[1] : ""; }
function upSayDate(d){ return d ? fmtDate(String(d).slice(0, 10)) : ""; }
const upSaySheet = name => /\.(xlsx|xls|xlsm|csv|txt)$/i.test(String(name || ""));

/* ---------- the cards ---------- */
// the client's page open now, when it is this client's (a client opened again gets a new bank state: b is the old one)
const upSayHere = b => { const c = typeof B === "function" ? B() : null; return b && c && c.cid === b.cid ? c : null; };
function upSaySet(b, list){
  b.say = list; UpSayKeep.set(b.cid, list);
  const c = upSayHere(b); if (c && c !== b) c.say = list;
}
// the cards to draw (UploadSay.jsx): this client's, kept for the session
function bankSayCards(b){
  if (!b) return [];
  if (UpSayKeep.has(b.cid) && b.say !== UpSayKeep.get(b.cid)) b.say = UpSayKeep.get(b.cid);
  return b.say || [];
}
function upSayAdd(b, file, o){
  if (!b) return false;
  const id = "us" + (++upSayN), name = (file && file.name) || String(file || "");
  UpSayActs.set(id, (o.acts || []).map(a => a.run));
  const card = Object.assign({id, batch: b.upBatch || "", file: name, at: Date.now()}, o, {acts: (o.acts || []).map(a => ({label: a.label, primary: !!a.primary, link: !!a.link, cols: !!a.cols}))});
  // one answer per file: a later answer for the same file in this upload replaces the earlier one
  upSaySet(b, [card].concat(bankSayCards(b).filter(c => !(c.file === name && c.batch === card.batch))).slice(0, 20));
  if (typeof render === "function") render();
  return true;
}
// a card's button, once at a time: a double click, or a second press while a slow charge is answered, does nothing
function bankSayAct(b, id, i, arg){
  const f = (UpSayActs.get(id) || [])[i];
  const c = bankSayCards(b).find(x => x.id === id);
  if (typeof f !== "function" || UpSayRun.has(id)) return;
  UpSayRun.add(id); if (c){ c.busy = i + 1; render(); }
  return Promise.resolve().then(() => f(arg)).catch(e => { upSayReport(e); if (c) upSayAdd(b, c.file, {kind: "broke", tone: "bad", title: c.file + ": that did not work: something went wrong in FinCom.", text: "Nothing more was added. FinCom’s team has been told.", acts: []}); })
    .finally(() => { UpSayRun.delete(id); if (c){ c.busy = 0; render(); } });
}
function bankSayDismiss(b, id){
  if (!b) return;
  const all = bankSayCards(b), c = all.find(x => x.id === id);
  upSaySet(b, id ? all.filter(x => x.id !== id) : []);
  if (c && b.lastFail && b.lastFail.file === c.file) b.lastFail = null;
  if (!id){ b.lastFail = null; b.sayOld = false; }
  UpSayActs.delete(id); render();
}
// a program error on this path: the plain answer to the person, the error itself to Sentry (app/src/sentry.js)
function upSayReport(e){ try { console.error("[FinCom] bank upload:", e); if (typeof window === "object" && typeof window.__fincomReport === "function") window.__fincomReport(e, "bank-upload"); } catch (x){} }
// what the last toast said (a file that ends with a toast only gets it as its card: bankSayFileEnd)
function upSayWatchToasts(){
  const t = globalThis.toast;
  if (typeof t !== "function" || t.upSay) return;
  globalThis.toast = Object.assign(function(m){ try { UpSayLast = {m: String(m || ""), at: Date.now()}; } catch (e){} return t.apply(this, arguments); }, {upSay: true});
}
// "Copy details for support": the report of the reading (what each reader found), to paste in the chat
function upSayCopy(text){
  return () => {
    const fb = () => { try { const t = document.createElement("textarea"); t.value = text; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); toast("Copied. Paste it into the chat."); } catch (e){ toast("The details could not be copied here."); } };
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => toast("Copied. Paste it into the chat."), fb);
    fb();
  };
}

/* ---------- the upload's start, each file, its end ---------- */
function bankSayStart(b, files, force){
  b.upForce = force || "";
  b.upBatch = "ub" + Date.now().toString(36) + (++upSayN);
  const st = curStmt(), acc = st ? accountFor(st) : null;
  b.upFrom = acc && (acc.last4 || acc.acct) ? {id: st.acctId, words: upSayOf(acc) || upSayAcc(st.bank, acc.last4)} : null;
  b.upNow = {n: files.length, i: 0, file: files[0] ? files[0].name : "", at: Date.now()};
  b.upWho = (CO() || {}).name || "";
  b.upNo = {}; b.sayOld = false;
  // the cards of an earlier upload stay, those that worked folded into one line; a file uploaded again replaces its own
  const names = new Set(files.map(f => f.name));
  upSaySet(b, bankSayCards(b).filter(c => !names.has(c.file)).map(c => /^(ok|held|moved)$/.test(c.kind) ? Object.assign(c, {old: true}) : c));
  upSayWatchToasts();
}
function bankSayPre(b, file){
  if (b.upNow){ b.upNow.i++; b.upNow.file = file.name; b.upNow.at = Date.now(); b.upNow.slow = file.size > UPSAY_SLOW_MB * 1048576; }
  const name = String(file.name || "");
  if (/\.(docx?|zip|rar|7z|pptx?|odt|rtf|txt\.zip|eml|msg|html?|xml|json)$/i.test(name) || (!isBankFile(file) && !/\.(pdf|xlsx?|xlsm|csv)$/i.test(name))) return {code: "up_type"};
  if (/\.hei[cf]$/i.test(name)) return {code: "up_heic"};
  if (!file.size) return {code: "up_empty"};
  if (file.size > UPSAY_MAX_MB * 1024 * 1024) return {code: "up_big"};
  return null;
}
// a file is done: a card for it if it has none (a path that ended with a toast only), and its result for the caller
function bankSayFileEnd(b, file){
  const name = file.name, mine = () => bankSayCards(b).find(c => c.file === name && c.batch === b.upBatch);
  if (!mine()){
    // (the toast's own "<file> was not added:" said once, in the title)
    const m = (UpSayLast.at >= ((b.upNow && b.upNow.at) || 0) ? UpSayLast.m.trim() : "").replace(name, "\u0000").replace(/^\u0000\s*(was not added)?\s*[:.]?\s*/i, "").replace(/\u0000/g, name).replace(/^./, x => x.toUpperCase());
    upSayAdd(b, file, {kind: "notadded", tone: "info", title: name + " was not added.", text: (m ? m.replace(/[.\s]*$/, ".") + " " : "") + "Nothing was added.", acts: []});
  }
  const c = mine() || {};
  return {file: name, status: c.kind === "ok" || c.kind === "moved" ? "added" : c.kind === "held" ? "held" : c.kind === "other" ? "other" : "notadded", owner: c.owner || "", words: [c.title, c.text].filter(Boolean).join(" ")};
}
// the words for a file's result, for a caller that is not the Bank page (the assistant, the inbox)
function bankUploadWords(r){
  if (!r) return "The statement was not added.";
  if (r.status === "added") return "Added to Bank for review.";
  if (r.status === "held") return "It was uploaded before: it is on the Bank page.";
  if (r.status === "other") return "This is " + r.owner + "’s account: open Bank to add it there.";
  if (r.status === "busy") return "Another statement of this client is being read: add it again in a moment.";
  return r.words || "The statement was not added.";
}
function bankSayEnd(b){ if (b) b.upNow = null; }
// what the page shows while a file is read (UploadSay.jsx): the file, which of how many, the reader's own words
function bankSayProgress(b){
  bankSayCards(b);
  if (!b || !b.upNow || !b.busy) return null;
  const u = b.upNow, f = u.file || "", raw = String(b.busy || ""), detail = raw.indexOf(f + ": ") === 0 ? raw.slice(f.length + 2) : /^Reading/.test(raw) ? "" : raw;
  return {title: "Reading " + f + "…", detail: detail || (u.slow ? "A big file: this may take a while." : ""), of: u.n > 1 ? "File " + Math.max(1, u.i) + " of " + u.n : ""};
}

/* ---------- is this a bank statement? ---------- */
// what a file's title says it is (its title lines only: lines with no "Label :", a sheet's own title rows)
const UPSAY_KINDS = [
  ["card", /credit\s*card|card\s*statement/i, "a credit card statement"],
  ["loan", /\bloan\s*(account|statement|a\/c)\b|statement\s*of\s*loan/i, "a loan account statement"],
  ["fd", /fixed\s*deposit\s*(advice|receipt|confirmation)|deposit\s*advice|\bFD\s*(advice|receipt)/i, "a fixed deposit advice"],
  ["book", /cash\s*book|day\s*book|(sales|purchase|journal)\s*register/i, "a cash book or a register from the books of accounts"],
  ["invoice", /tax\s*invoice|bill\s*of\s*supply|\binvoice\s*(no|number|date)\b/i, "an invoice"],
  ["gst", /\bGSTR[-\s]?(1|2A|2B|3B|4|9C?)\b|form\s*gst/i, "a GST return"],
  ["26as", /\b26\s*AS\b|annual\s*tax\s*statement|annual\s*information\s*statement/i, "Form 26AS (a tax statement)"],
  ["deed", /sale\s*deed|sub[-\s]?registrar|registration\s*of\b|conveyance\s*deed|deed\s*of\s*(sale|gift|lease)/i, "a property registry copy or deed"],
  ["salary", /^(?=[\s\S]*\b(salary|pay\s*slip|payslip)\b)(?=[\s\S]*\b(hra|gross|net\s*pay)\b)/i, "a salary sheet"],
  ["ledger", /vch\.?\s*type|voucher\s*type|^ledger\s*:|^ledger\s*account\b/im, "a ledger exported from Tally"]];
// not a statement when nothing else says it is one (no bank's words); read with good confidence: asked (bankSayKind)
const UPSAY_HARD = {invoice: 1, gst: 1, "26as": 1, deed: 1, salary: 1, ledger: 1, book: 1};
// a bank's words in the heading (a running balance alone is not one: a ledger has it too)
const UPSAY_BANKISH = /\bIFS(C|\s*code)\b|\b(a\/?c|account)\s*(no|number|num)\b|statement\s*of\s*(account|transactions)|account\s*statement|\bpass\s*book\b|\bwithdrawals?\b|\bdeposits?\b/i;
function upSayLines(pages){
  const out = [];
  (pages || []).forEach(pg => {
    const ls = [];
    (pg.items || []).slice().sort((a, b) => b.y - a.y || a.x - b.x).forEach(it => {
      const s = String(it.s || "").trim(); if (!s) return;
      let l = ls.find(x => Math.abs(x.y - it.y) <= Math.max(3, (it.h || 8) * 0.5));
      if (!l){ l = {y: it.y, t: []}; ls.push(l); }
      l.t.push(s);
    });
    ls.forEach(l => out.push(l.t.join(" ")));
  });
  return out;
}
// diag: readStatement's (src/js/21); pages: positioned words; sheet: the cells of a sheet (a whole number is an amount
// there: its columns are split already). The look is kept on diag.look, joined with an earlier one
function bankLook(diag, pages, sheet){
  try {
    // the PDF's own text read already: the free OCR's reading of the same pages adds nothing
    if (diag.look && diag.look.fromText && pages && pages[0] && pages[0].ocr) return diag.look;
    const lines = upSayLines(pages), L = diag.look = diag.look || {words: 0, dl1: 0, dl2: 0, runs: 0, bankish: false, kind: "", head: ""};
    if (pages && pages[0] && !pages[0].ocr && diag.textChars >= 50) L.fromText = true;
    const re = sheet ? /(?:^|\s)[-+]?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?(?:\s*(?:cr|dr))?(?=\s|$)/gi : /(?:^|\s)[-+]?(?:\d{1,3}(?:,\d{2,3})+|\d+)\.\d{2}(?:\s*(?:cr|dr))?(?=\s|$)/gi;
    const money = s => (String(s).match(re) || []).map(m => bankAmount(m.trim().replace(/\s*(cr|dr)$/i, "")));
    const dated = s => String(s).split(/\s+/).some(t => DATE_TOKEN.test(t) && bankDate(t)) || /\b\d{1,2}[\s\-\/.](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-\/.,]+\d{2,4}\b/i.test(s);
    let prevBal = null, words = 0, first = -1, firstDate = -1;
    lines.forEach((s, i) => {
      words += s.split(/\s+/).length;
      const d = dated(s), m = d ? money(s).filter(v => v !== null) : [];
      if (d && firstDate < 0) firstDate = i;
      if (d && m.length){ L.dl1++; if (first < 0) first = i; }
      if (d && m.length >= 2){
        L.dl2++;
        const bal = m[m.length - 1];
        // a running balance: this line's balance is the one before it with one of this line's amounts added or taken
        if (prevBal !== null && m.slice(0, -1).some(a => a && (Math.abs(r2(prevBal + a) - bal) <= 0.011 || Math.abs(r2(prevBal - a) - bal) <= 0.011))) L.runs++;
        prevBal = bal;
      }
    });
    L.words += words;
    // the heading: the lines above the first dated line (never a transaction's narration), at most 30
    const cut = first >= 0 ? first : firstDate >= 0 ? firstDate : 30, headLines = lines.slice(0, Math.min(30, cut)), head = headLines.join("\n");
    if (!L.head){ L.head = head.slice(0, 3000); L.titles = headLines.filter(x => !/:/.test(x) || /^ledger\s*:/i.test(x)).join("\n").slice(0, 2000); }
    if (UPSAY_BANKISH.test(head) || BANK_NAMES.some(b => new RegExp("\\b" + b[1].replace(/ /g, "\\s*") + "\\b", "i").test(head))) L.bankish = true;
    if (!L.kind){ const k = UPSAY_KINDS.find(x => x[1].test(L.titles || "")); if (k) L.kind = k[0]; }
    L.scanned = diag.textChars != null ? diag.textChars < 50 : diag.ocrWords != null;
    L.hard = !!UPSAY_HARD[L.kind] && !L.bankish;
    // read: asked before it is added (an FD advice has a bank's words and is still not a statement)
    L.ask = L.hard || L.kind === "fd";
    L.not = L.hard || (!L.bankish && L.runs < 2) || !L.words;
    // a scanned file whose words the free reader could not read: not read yet (never called "not a statement")
    L.unread = L.scanned && L.words < 25;
    return L;
  } catch (e){ upSayReport(e); return null; }
}
const upSayKindWords = k => (UPSAY_KINDS.find(x => x[0] === k) || [])[2] || "";
// the account holder's name as printed in the statement's heading ("Name : …", "Account holder …"), or ""
function upSayHolder(diag){
  const L = (diag && diag.look && diag.look.head ? diag.look.head.split("\n") : []).concat((diag && diag.sample) || []).map(s => String(s).trim());
  for (let i = 0; i < L.length; i++){
    const m = L[i].match(/^(?:account\s*holder(?:'s)?\s*name|account\s*holder|customer\s*name|a\/c\s*name|account\s*name|name)\s*[:\-]?\s*(.*)$/i);
    if (!m) continue;
    const v = (m[1] || L[i + 1] || "").replace(/\s{2,}.*$/, "").trim();
    if (/[a-z]{2}/i.test(v) && v.length < 80 && !/\b(branch|bank|address|ifsc|account)\b/i.test(v)) return v;
  }
  return "";
}
function upSayOtherName(holder, co){
  if (!holder || !co || !co.name) return false;
  const a = normName(holder), c = normName(co.name);
  if (!a || !c || a.includes(c) || c.includes(a)) return false;
  return nameSim(holder, co.name) < 0.6 && !(co.holders || []).some(h => normName(h) === a);
}

/* ---------- the answers ---------- */
function upSayOpen(b, sid){
  return () => { const c = upSayHere(b); if (!c) return; S.nlBankTab = "lines"; return Promise.resolve(c.cur === sid ? null : openStatement(sid)).then(() => { if (typeof bankTab === "function" && bankTab() === "rules") bankTabGo("review"); render(); }); };
}
function bankSayOk(b, file, st, x, newAcc, parsed){
  const acc = accountFor(st), n = (x && x.rows ? x.rows.length - (x.held || 0) : st.n) || 0, kind = parsed && parsed.diag && parsed.diag.look && parsed.diag.look.kind;
  const head = upSayOf(acc) || upSayAcc(st.bank, acc.last4);
  const more = [x && x.say && !/^\d+ transactions\.$/.test(x.say) ? x.say : "",
    kind === "card" || kind === "loan" ? "It looks like " + upSayKindWords(kind) + ": FinCom read its lines as it reads a bank account’s." : "",
    parsed && parsed.claudeLast ? "No other reader could read it, so Claude read it." : "",
    newAcc ? (acc.ledger ? "A new account of " + (b.upWho || "this client") + ": confirm its Tally ledger." : "A new account of " + (b.upWho || "this client") + ": choose its Tally ledger.") : ""].filter(Boolean).join(" ");
  return upSayAdd(b, file, {kind: "ok", tone: "ok", title: head + " · " + upSayDate(st.from) + " to " + upSayDate(st.to) + " · " + n + (n === 1 ? " line" : " lines") + " read.", text: more,
    acts: [{label: "Open", primary: true, run: upSayOpen(b, st.id)}], sid: st.id});
}
function bankSayHeld(b, file, sid){
  const st = (b.stmts || []).find(s => s.id === sid);
  if (!st) return false;
  // opened behind the answer, as before (a page emptied by a lost browser copy is never left empty)
  if (b.cur !== sid) openStatement(sid, true).then(() => render()).catch(() => {});
  const n = st.n || (st.counts ? Object.values(st.counts).reduce((a, v) => a + v, 0) : 0);
  return upSayAdd(b, file, {kind: "held", tone: "info", title: "Already uploaded" + (st.uploadedAt ? " on " + upSayDate(st.uploadedAt) : "") + " (" + n + (n === 1 ? " line" : " lines") + ").",
    text: upSayOf(accountFor(st)) + " · " + upSayDate(st.from) + " to " + upSayDate(st.to) + ". Nothing was added again.", acts: [{label: "Open it", primary: true, run: upSayOpen(b, sid)}], sid});
}
// Read, but its title says a ledger, a cash book, an FD advice (and no bank's words): asked once before it is added
// (review of 04-Dec-2026: these were added as bank statements with no question). true: add it
async function bankSayKind(b, file, parsed){
  const L = parsed && parsed.diag && parsed.diag.look;
  if (!L || !L.ask || b.upForce) return true;
  const what = upSayKindWords(L.kind), n = parsed.rows.length;
  const a = await askConfirm({title: "Add " + file.name + " as a bank statement?", ok: "Add it as a bank statement",
    body: "<p>" + esc("This looks like " + what + ", not a bank statement.") + "</p><p>" + esc("Add it as a bank statement anyway? Its " + n + (n === 1 ? " line" : " lines") + " would go in the client’s bank lines.") + "</p>"});
  if (a) return true;
  upSayAdd(b, file, {kind: "notadded", tone: "info", title: file.name + " was not added.", text: "It looks like " + what + ", and you chose not to add it as a bank statement. Nothing was added.", acts: []});
  return false;
}
// (already uploaded under that client: false, and the caller opens it there, nothing charged, as before)
async function bankSayOther(b, file, owner, meta, last4, hash, fileThere){
  const what = upSayAcc(meta.bank, last4), get = () => BankDB.get("stmts:" + owner.id);
  let there = await get();
  if (await bankHeal(owner.id, there, await BankDB.get("keys:" + owner.id)).catch(() => false)) there = await get();
  if ((there || []).some(s => s.hash === hash)) return false;
  const openThere = () => { b.moved = {cid: owner.id, name: owner.name, file: file.name, last4}; bankAct("bankOpenMoved"); };
  // one button: it is added there only at this press (its "Open" comes once it is added: opening the other client first
  // left the statement nowhere); one press at a time, and one reading of that client's statements at a time
  return upSayAdd(b, file, {kind: "other", tone: "warn", owner: owner.name, title: "This is a statement of " + what + ", an account of " + owner.name + ".",
    text: "Nothing was added to " + (b.upWho || "this client") + ".",
    acts: [{label: "Add it to " + owner.name, primary: true, run: async () => {
      const on = uploadStatements.on || (uploadStatements.on = new Set());
      if (on.has(owner.id)){ toast("A statement of " + owner.name + " is being read now: press Add again in a moment."); return; }
      on.add(owner.id);
      let r; try { r = await fileThere(); } finally { on.delete(owner.id); }
      if (r === true) upSayAdd(b, file, {kind: "moved", tone: "ok", title: "Added to " + owner.name + " (" + what + ").", text: "", acts: [{label: "Open " + owner.name, run: openThere}]});
      else if (r === false) upSayAdd(b, file, {kind: "moved", tone: "info", title: "Already uploaded under " + owner.name + " (" + what + ").", text: "Nothing was added again.", acts: [{label: "Open " + owner.name, run: openThere}]});
    }}]});
}
// A statement of an account this client does not have in FinCom (its number read): asked, never made silently and never
// put on another account unasked. Returns the account to use, false to add it as a new account, or null: not added (said).
// "It is <account>" is remembered on that account (acc.aliases, matched by bankAccIs, src/js/22-bank-guards.js: its own
// number and bank stay); "don't add" holds for the other files of this upload of the same bank and number (b.upNo)
async function bankSayAccount(b, co, file, meta, last4, parsed){
  const accs = co.bankAccounts || [], holder = upSayHolder(parsed && parsed.diag), kind = parsed && parsed.diag && parsed.diag.look && parsed.diag.look.kind;
  const other = upSayOtherName(holder, co);
  // the client's first account, in the client's name: nothing to ask
  if (!accs.length && !other) return false;
  const what = upSayAcc(meta.bank, last4), was = b.upFrom && b.upFrom.words, key = (meta.bank || "") + "|" + last4;
  const lead = "This is a statement of " + what + (holder ? " (" + holder + ")" : "") + ". " + (kind === "card" || kind === "loan" ? "It looks like " + upSayKindWords(kind) + ". " : "");
  const no = (said, first) => upSayAdd(b, file, {kind: "notadded", tone: "info", title: file.name + " was not added.", text: lead + (said ? "You said " + what + " is not " + co.name + "’s" + (first ? " (for " + first + ")" : "") + "." : "No account was chosen.") + " Nothing was added; upload it on the right client’s Bank page.", acts: []});
  if (b.upNo && b.upNo[key]){ no(true, b.upNo[key]); return null; }
  const body = '<p class="up-q">' + esc(lead + (accs.length ? co.name + " has no such account in FinCom." : "It is the first bank account of " + co.name + " in FinCom.")) + "</p>" +
    (was ? "<p>" + esc("You were on " + was + "; this file is " + what + ".") + "</p>" : "") +
    (other ? "<p>" + esc("It is in the name of " + holder + ", not " + co.name + ".") + "</p>" : "") +
    '<div class="up-picks" role="group" aria-label="Whose account is it?">' + accs.map(a => '<button type="button" class="btn small" data-up-pick="' + esc(a.id) + '">' + esc("It is " + upSayOf(a)) + "</button>").join("") +
    '<button type="button" class="btn small" data-up-pick="no">' + esc("Not " + co.name + "’s — don’t add") + "</button></div>";
  let pick = "new", onKey = null;
  const a = await askConfirm({title: "Add " + what + " to " + co.name + "?", ok: "Add this account", body,
    onReady: box => {
      const go = bt => { pick = bt.dataset.upPick; const y = box.querySelector('[data-cbx="yes"]'); if (y) y.click(); };
      box.querySelectorAll("[data-up-pick]").forEach(bt => bt.addEventListener("click", () => go(bt)));
      // Enter on a focused choice is that choice (the box's own Enter, heard on the document, is "Add this account": the
      // window hears the key first)
      onKey = ev => { const t = ev.target; if (ev.key === "Enter" && t && t.dataset && t.dataset.upPick !== undefined && box.contains(t)){ ev.preventDefault(); ev.stopPropagation(); go(t); } };
      window.addEventListener("keydown", onKey, true);
    }});
  if (onKey) window.removeEventListener("keydown", onKey, true);
  if (!a || pick === "no"){
    if (pick === "no" && b.upNo) b.upNo[key] = file.name;
    no(pick === "no");
    return null;
  }
  if (other){ co.holders = (co.holders || []).concat(holder).slice(-10); Store.saveCompany(co); }
  if (pick === "new") return false;
  const acc = accs.find(x => x.id === pick);
  if (!acc) return false;
  if (meta.acct || last4){ acc.aliases = (acc.aliases || []).filter(x => x.acct !== (meta.acct || "")).concat({bank: meta.bank || "", acct: meta.acct || "", last4, ifsc: meta.ifsc || ""}).slice(-10); Store.saveCompany(co); }
  return acc;
}
// a known account's statement in the name of someone else than the client: asked once (a yes is kept with the client)
async function bankSayHolder(b, co, file, acc, parsed){
  const holder = upSayHolder(parsed && parsed.diag);
  if (!upSayOtherName(holder, co)) return true;
  const a = await askConfirm({title: "Add a statement in the name of " + holder + "?", ok: "Yes, add it to " + co.name,
    body: "<p>" + esc(file.name + " is a statement of " + upSayOf(acc) + " in the name of " + holder + ", not " + co.name + ".") + "</p><p>" + esc("Add it to " + co.name + " anyway? FinCom will not ask again for this name.") + "</p>"});
  if (!a){ upSayAdd(b, file, {kind: "notadded", tone: "info", title: file.name + " was not added.", text: "It is in the name of " + holder + ", and you chose not to add it to " + co.name + ". Nothing was added.", acts: []}); return false; }
  co.holders = (co.holders || []).concat(holder).slice(-10); Store.saveCompany(co);
  return true;
}
// read again on this client's page (the page may be a new one: the client opened again)
function upSayRetry(b, file, how){ return () => { if (!upSayHere(b)){ toast("Open " + (b.upWho || "the client") + "’s Bank page to try again."); return; } return uploadStatements([file], how || null, {byHand: true}); }; }
// the one reader that reads scanned pages, the best available: Claude, else Google OCR; null when neither is here
function upSayReader(){ return typeof claudeReady === "function" && claudeReady() ? "claude" : typeof googleReady === "function" && googleReady() ? "google" : null; }
const upSayReaderWords = rd => rd === "claude" ? "Claude reads each page (charged per page from the firm’s credit)" : "Google OCR reads each page";
function bankSayErr(b, file, err){
  try {
    const e = err || {}, code = e.code || "", d = e.diag || {}, L = d.look || null, name = file.name, nothing = " Nothing was added.", forced = !!b.upForce;
    const say = o => upSayAdd(b, file, Object.assign({tone: "bad", acts: []}, o));
    const unreadCode = /^(bank_unreadable|bank_no_rows|bank_no_header|bank_scanned)$/.test(code);
    // a program error (not a reader's answer): said plainly, and sent to Sentry
    if (e instanceof Error){ upSayReport(e); return say({kind: "broke", title: name + " could not be read: something went wrong in FinCom while reading it.", text: "Nothing was added. FinCom’s team has been told.", acts: [{label: "Try again", primary: true, run: upSayRetry(b, file)}]}); }
    const readerFail = d.claudeNo === "not_statement" ? null : (d.tried || []).find(t => /^(Claude|Google OCR)$/.test(t.method) && t.error);
    if (code === "up_busy") return say({kind: "wait", tone: "info", title: name + " was not read yet.", text: "Another file of " + (b.upWho || "this client") + " is being read now. When it is done, upload " + name + " again."});
    if (code === "up_type" || code === "bank_type") return say({kind: "type", title: name + " is not a kind of file FinCom reads as a bank statement.", text: "Upload " + UPSAY_TYPES + "." + nothing});
    if (code === "up_heic") return say({kind: "type", title: name + " is an iPhone photo (HEIC), which this browser cannot open.", text: "Save it as JPG (on the iPhone: Settings › Camera › Formats › Most Compatible), or download the statement from net banking as PDF or Excel." + nothing});
    if (code === "up_empty") return say({kind: "empty", title: name + " is empty (0 bytes).", text: "Download the statement again from net banking and upload that copy." + nothing});
    if (code === "up_big") return say({kind: "big", title: name + " is too big: " + Math.round(file.size / 1048576) + " MB.", text: "FinCom reads files of up to " + UPSAY_MAX_MB + " MB. Download the statement for a shorter period, or as Excel or CSV, which is much smaller." + nothing});
    if (code === "pdf_password"){
      const wrong = b.upPwFile === name;
      return say({kind: "password", tone: "warn", pw: true, title: wrong ? "That password did not open " + name + "." : name + " is locked with a password.",
        text: wrong ? "Type the password again (banks often use a part of the account holder’s name and date of birth, or the customer ID)." : "Type its password to read it (the bank’s email or SMS usually says what it is). FinCom does not keep the password.",
        acts: [{label: "Open with this password", primary: true, run: pw => upSayWithPw(b, file, pw)}]});
    }
    if (code === "pdf_broken" || code === "pdf_unavailable" || code === "xlsx_missing")
      return say({kind: "broken", title: code === "pdf_broken" ? name + " could not be opened: the file is damaged or is not really a PDF." : "FinCom’s reader for this kind of file did not load.", text: (code === "pdf_broken" ? "Download the statement again from net banking and upload that copy." : "Reload the page and upload it again.") + nothing, acts: code === "pdf_broken" ? [] : [{label: "Try again", primary: true, run: upSayRetry(b, file)}]});
    if (/^(no_credit|charge_off|charge_refused)$/.test(code) || d.claudeNo === "error" || readerFail || /^(ocr_not_working|network|timeout)$/.test(code) || (typeof navigator === "object" && navigator.onLine === false))
      return say({kind: "reader", title: name + " was not read: " + (code === "charge_refused" ? "FinCom could not charge for reading its lines (see the message about credit)" : code === "no_credit" || code === "charge_off" ? bankErr(e).replace(/\.$/, "") : navigator.onLine === false ? "this computer is not connected to the internet" : code === "ocr_not_working" ? "FinCom’s own reader does not work in this browser" : (readerFail ? readerFail.method : "the reader") + " stopped before it finished") + ".",
        text: "Nothing was added.", acts: [{label: "Try again", primary: true, run: upSayRetry(b, file, b.upForce || null)}]});
    // a scanned file the free reader could not read, or whose table it could not follow: Read it, the best reader, at the
    // person's press only (review of 04-Dec-2026: Google OCR and Claude were asked by themselves)
    if (L && L.scanned && !forced && (L.unread || !L.not) && unreadCode){
      const rd = upSayReader();
      return say({kind: "scanned", tone: "warn", title: name + " is a scanned " + (isImage(file) ? "photo" : "document") + ", and FinCom’s own reader could not " + (L.unread ? "read its words." : "follow its table."),
        text: rd ? "Read it: " + upSayReaderWords(rd) + " and shows each page as it goes. Nothing was added yet."
          : "No reader for scanned pages is available here: " + (typeof Cloud === "object" && Cloud.on && Cloud.on() ? "reading with Claude is not set up for this firm." : "sign in to your FinCom firm account to read scanned pages with Claude.") + " Or download the statement from net banking as PDF or Excel, which FinCom reads at once. Nothing was added.",
        acts: rd ? [{label: "Read it", primary: true, run: upSayRetry(b, file, rd)}] : []});
    }
    if (L && L.not && !forced && unreadCode){
      const k = L.kind, where = k === "invoice" ? {w: " Bills go to Purchase.", a: {label: "Go to Purchase", run: () => goClient("bills")}} : k === "salary" ? {w: " Salary sheets go to Payroll.", a: {label: "Go to Payroll", run: () => goClient("books:payroll")}} : {w: "", a: null};
      const looks = UPSAY_HARD[k] ? "It looks like " + upSayKindWords(k) + "." : L.scanned ? "It looks like a scanned document with no table." : "";
      // always a way through, at the person's press: a text PDF or a sheet read as found (and, with nothing found, the
      // plain card's columns or reader); a scanned file read with the best reader
      const rd = L.scanned ? upSayReader() : null, through = L.scanned ? (rd ? {label: "It is a bank statement: read it with " + (rd === "claude" ? "Claude" : "Google OCR"), link: true, run: upSayRetry(b, file, rd)} : null)
        : {label: "It is a bank statement: read it", link: true, run: upSayRetry(b, file, "free")};
      return say({kind: "not", tone: "warn", title: name + " does not look like a bank statement: FinCom found no dated lines with amounts and a running balance in it. Nothing was added.",
        text: [looks + where.w].filter(Boolean).join(" "), acts: [where.a, through].filter(Boolean)});
    }
    // read, and looks like a statement (or the person said it is one), but no reader could follow it: one plain sentence,
    // one next step (the columns of a sheet, or the best reader), and the details for support behind a small link
    const sheet = upSaySheet(name), head = sheet && Array.isArray(d.head) && d.head.length ? d.head : null, rd = !sheet ? upSayReader() : null;
    const why = unreadCode ? "FinCom could not find its lines (dated lines with amounts) in it." : bankErr(e).replace(/\s*See “Why this file was not read”.*$/, "").replace(/^./, c => c.toUpperCase()).replace(/[.\s]*$/, ".");
    const report = b.lastFail && b.lastFail.file === name ? b.lastFail.report : "";
    const read = !head && rd && d.claudeNo !== "not_statement";
    const acts = [head ? {label: "Choose the columns", primary: true, cols: true, run: upSayRetry(b, file)} : read ? {label: "Read it with " + (rd === "claude" ? "Claude" : "Google OCR"), primary: true, run: upSayRetry(b, file, rd)} : null,
      report ? {label: "Copy details for support", link: true, run: upSayCopy(report)} : null].filter(Boolean);
    return say({kind: "unread", title: name + " was not read.", head, text: why + nothing + (head ? " Say which column is which, and FinCom reads it with them." : read ? " " + upSayReaderWords(rd) + "." : sheet ? " Download it again from net banking as Excel or CSV with its headings." : " Download the statement again from net banking, as PDF or Excel, and upload that copy."), acts});
  } catch (x){
    upSayReport(x);
    return upSayAdd(b, file, {kind: "unread", tone: "bad", title: file.name + " could not be read.", text: "Nothing was added.", acts: [{label: "Try again", primary: true, run: upSayRetry(b, file)}]});
  }
}
// a locked PDF read with the password typed (never kept: only for this reading)
async function upSayWithPw(b, file, pw){
  if (!pw){ toast("Type the password first."); return; }
  const cb = upSayHere(b);
  if (!cb){ toast("Open " + (b.upWho || "the client") + "’s Bank page to read it."); return; }
  const was = globalThis.openPdfDoc;
  upSayPw = String(pw); cb.upPwFile = file.name;
  globalThis.openPdfDoc = bytes => window.pdfjsLib.getDocument({data: bytes, isEvalSupported: false, enableXfa: false, password: upSayPw}).promise;
  try { await uploadStatements([file], null, {byHand: true}); }
  finally { globalThis.openPdfDoc = was; upSayPw = ""; setTimeout(() => { if (cb.upPwFile === file.name) cb.upPwFile = ""; }, 0); }
}
// the line over the cards of one upload of several files: "3 added, 1 not a bank statement"
function bankSaySummary(b){
  const cards = bankSayCards(b).filter(c => c.batch === b.upBatch);
  if (cards.length < 2 || (b.upNow && b.upNow.i < b.upNow.n)) return "";
  const n = k => cards.filter(c => k.includes(c.kind)).length, parts = [];
  const add = (k, w) => { const v = n(k); if (v) parts.push(v + " " + w); };
  add(["ok", "moved"], "added"); add(["held"], "already uploaded"); add(["not"], "not a bank statement"); add(["scanned"], "scanned, not read yet");
  add(["other", "notadded"], "not added"); add(["password"], "locked with a password");
  add(["type", "empty", "big", "broken", "reader", "unread", "wait"], "not read");
  return parts.join(", ");
}
if (typeof globalThis === "object") Object.assign(globalThis, {bankSayStart, bankSayPre, bankSayEnd, bankSayProgress, bankLook, bankSayOk, bankSayHeld, bankSayOther, bankSayAccount, bankSayHolder,
  bankSayKind, bankSayErr, bankSayAct, bankSayDismiss, bankSaySummary, bankSayCards, bankSayFileEnd, bankUploadWords, upSayHolder});
/* @react-lazy: end */
