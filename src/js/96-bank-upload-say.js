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
//   bankSayOk / bankSayHeld           added (with "If this is not a bank statement (it looks like a ledger ...), remove
//                                     it." and Remove this upload, when it may not be one); already here
//   bankSayAccount(...)               a statement of an account this client does not have: asked, never made silently
//   bankSayOther(...)                 an account of another client of the firm: said, nothing added (already filed there:
//                                     said, and the page stays on this client)
//   bankSayErr(b, file, err)          every failure, in plain words (and a program error to Sentry)
//   bankSayFileEnd(b, file)           a file is done: its result for the caller (the assistant, the inbox: bankUploadWords),
//                                     and a card for a file that ended with a toast only (nothing ends in silence)
//   bankSayEnd(b)                     the upload is over
// bankLook(diag, pages): is this a bank statement? A cheap look at the words the free readers already have (PDF text,
// the free OCR's words, a sheet's cells): dated lines with amounts and a running balance, a bank's words in the heading,
// and what the file looks like instead (an invoice, a GST return, a registry copy). The kind of document is read from
// its title lines only: never a "Label : value" line ("Product : Basic Savings", "Linked Loan Account : None"), never a
// transaction's narration. What kind of document it is never decides whether the dated lines the readers read are added
// (the lead's design, sixth review of 04-Dec-2026: six rounds of asking "is this a Tally ledger / an FD advice?" and of
// "It looks like a loan / credit card statement" each failed on some real statement): they are added, as before the
// branch, and the card only adds one line and a Remove button when it may not be a statement. The look decides only what
// a file with no such lines is called (bankSayErr), and that no paid reader is asked about it by itself (src/js/21).
// readStatement asks no paid reader (Google OCR, Claude) by itself about a file uploaded by hand; "Read it" does.
const UPSAY_MAX_MB = 100, UPSAY_SLOW_MB = 30;
const UPSAY_TYPES = "Excel (.xlsx, .xls), CSV, PDF, or a photo (JPG, PNG)";
const UpSayActs = new Map(), UpSayRun = new Set(), UpSayKeep = new Map();
let upSayN = 0, UpSayLast = {m: "", at: 0};
const upSayAcc = (bank, last4) => (bank || "Bank") + (last4 ? " ··" + last4 : "");
const upSayOf = acc => acc ? upSayAcc(bankNameOf0(acc.ledger) || acc.bank, acc.last4 || String(acc.acct || "").replace(/\D/g, "").slice(-4)) : "";
// (the longest bank name in it: "Central Bank of India", never the "Bank of India" inside it)
function bankNameOf0(t){ const s = String(t || ""), b = BANK_NAMES.filter(x => new RegExp("\\b" + x[1].replace(/ /g, "\\s*"), "i").test(s)).sort((x, y) => y[1].length - x[1].length)[0]; return b ? b[1] : ""; }
function upSayDate(d){ return d ? fmtDate(String(d).slice(0, 10)) : ""; }
const upSaySheet = name => /\.(xlsx|xls|xlsm|csv|txt)$/i.test(String(name || ""));
// a file's own key: the same file read again (Try again, its password, Read it, picked again) keeps it; two different
// files with the same name never share it (review 3: banks call their downloads Statement.pdf, and a later
// Statement.pdf took away an open "Add it to <client>" card)
const UpSayFid = new WeakMap();
const upSayFid0 = f => [f.name, f.size, f.lastModified].join("|");
function upSayFid(file){
  if (!file || typeof file !== "object") return String(file || "");
  let k = UpSayFid.get(file);
  if (!k){ k = upSayFid0(file); UpSayFid.set(file, k); }
  return k;
}
// a card that waits for the person: another client's account to add, a password, a scanned file to read, columns to choose
const upSayWaits = c => /^(other|password|scanned)$/.test(c.kind) || (c.kind === "unread" && (c.acts || []).some(a => a.primary));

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
// o.swap: the id of the card this answer replaces (a card's own button: it keeps that card's upload, review 2 of
// 04-Dec-2026: "Add it to <client>" pressed after a later upload left the old button and was counted in the later upload)
function upSayAdd(b, file, o){
  if (!b) return false;
  const id = "us" + (++upSayN), name = (file && file.name) || String(file || ""), all = bankSayCards(b), was = o.swap && all.find(c => c.id === o.swap);
  UpSayActs.set(id, (o.acts || []).map(a => a.run));
  const card = Object.assign({id, batch: was ? was.batch : upSayBatch(b, upSayFid(file)), file: name, fid: was ? was.fid : upSayFid(file), at: Date.now()}, o, {swap: undefined, acts: (o.acts || []).map(a => ({label: a.label, primary: !!a.primary, link: !!a.link, cols: !!a.cols}))});
  card.wait = upSayWaits(card);
  if (was) UpSayActs.delete(was.id);
  // one answer per file: a later answer for the same file in this upload replaces the earlier one
  let list = [card].concat(all.filter(c => c !== was && !(c.fid === card.fid && c.batch === card.batch)));
  // never a card that was not seen or that waits for the person: only folded answers of earlier uploads go, oldest first
  // (review 2: with 24 files the first answers, and an open "Add it to <client>", were dropped)
  // (nor a folded card whose upload can still be removed: a maybe-file's Remove this upload, check round 2 of fix round 3)
  for (let i = list.length - 1; list.length > 40 && i >= 0; i--) if (list[i].old && !(list[i].acts || []).some(a => a.label === "Remove this upload")) list.splice(i, 1);
  upSaySet(b, list);
  // what each file of this upload ended with, for the summary (bankSaySummary)
  if (card.batch && card.batch === b.upBatch) (b.upKinds = b.upKinds || {})[card.fid] = card.kind;
  if (typeof render === "function") render();
  return id;
}
// the upload a file's answer belongs to: a file read from the queue keeps the upload of the card it was pressed on
// (bankSayBusy: review 6, an earlier upload's password card pressed meanwhile was counted in the later upload)
const upSayBatch = (b, fid) => (b.upOwn && b.upOwn[fid]) || b.upBatch || "";
// a card's button, once at a time: a double click, or a second press while a slow charge is answered, does nothing
function bankSayAct(b, id, i, arg){
  const f = (UpSayActs.get(id) || [])[i];
  const c = bankSayCards(b).find(x => x.id === id);
  if (typeof f !== "function" || UpSayRun.has(id)) return;
  UpSayRun.add(id); if (c){ c.busy = i + 1; render(); }
  return Promise.resolve().then(() => f(arg)).catch(e => { upSayReport(e); if (c) upSayAdd(b, c.file, {swap: id, kind: "broke", tone: "bad", title: c.file + ": that did not work: something went wrong in FinCom.", text: "Nothing more was added. FinCom’s team has been told.", acts: []}); })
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
// cont: files dropped while another upload was read, read now as part of it (bankSayBusy): one summary, nothing folded
// pw: the password typed on a locked file's card, for this reading only (kept in memory with a file that waits its turn,
// never stored: bankSayEnd puts the reader back)
function bankSayStart(b, files, force, cont, pw){
  b.upForce = force || "";
  const fresh = !cont || !b.upBatch;
  if (fresh){ b.upBatch = "ub" + Date.now().toString(36) + (++upSayN); b.upKinds = {}; b.sayOld = false; b.sayGroup = {}; }
  b.upOwn = cont ? b.upOwnNext || {} : {}; b.upOwnNext = null;
  // "don't add" holds for the files of the drop it was answered in (review 5: a file dropped afterwards was refused unasked)
  b.upNo = {};
  if (pw){
    const was = globalThis.openPdfDoc;
    b.upPw = {was}; b.upPwFile = files[0] ? files[0].name : "";
    globalThis.openPdfDoc = bytes => window.pdfjsLib.getDocument({data: bytes, isEvalSupported: false, enableXfa: false, password: pw}).promise;
  }
  const st = curStmt(), acc = st ? upSayAccOf(b, st) : null;
  b.upFrom = acc && (acc.last4 || acc.acct) ? {id: st.acctId, words: upSayOf(acc) || upSayAcc(st.bank, acc.last4)} : null;
  b.upNow = {n: files.length, i: 0, file: files[0] ? files[0].name : "", at: Date.now()};
  b.upWho = (CO() || {}).name || "";
  b.upAlias = null; b.upHolder = null;
  // the cards of an earlier upload stay, folded into one line, except those waiting for the person (another client's
  // account, a password, a scanned file to read, a file's columns to choose: review 2, ten answers took the screen); the
  // same file uploaded again replaces its own, and only its own (review 3: another file of the same name)
  const keys = new Set();
  files.forEach(f => { if (!f || typeof f !== "object") return; let k = UpSayFid.get(f) || upSayFid0(f); if (keys.has(k)) k += "#" + (++upSayN); UpSayFid.set(f, k); keys.add(k); });
  upSaySet(b, bankSayCards(b).filter(c => !keys.has(c.fid)).map(c => cont || upSayWaits(c) ? c : Object.assign(c, {old: true})));
  // every file of this upload, its later drops too (a file added in it and dropped again is not read twice: review 5)
  b.upFids = fresh || !b.upFids ? keys : new Set([...b.upFids, ...keys]);
  b.upDone = fresh || !b.upDone ? new Set() : b.upDone;
  // the File of each key (a different file with the same name, size and time is told apart by its contents: bankSayBusy)
  const byKey = fresh || !b.upByKey ? new Map() : b.upByKey; files.forEach(f => { if (f && typeof f === "object") byKey.set(UpSayFid.get(f), f); }); b.upByKey = byKey;
  UpSayNow.set(b.cid, {fids: b.upFids, done: b.upDone, files: byKey, cur: "", file: b.upNow.file});
  upSayWatchToasts();
}
// Files dropped or chosen while another file of this client is read (review 4: they got no answer, and a different file
// with the same name as the one read was ignored): each gets its own card at once and is read in turn when the upload
// is over (bankSayNext). A card's own button pressed meanwhile (Open with this password, Read it, Try again: review 5,
// they did nothing) is read in turn the same way, its card now waiting, with its own reader and password, and its answer
// stays in the upload of that card. Not read twice, and said: the file being read now, one waiting its turn, one of this
// upload not reached yet (answered when it is read), one already answered on the page. A file with the same name, size
// and time as one of these but other contents is another file (review 6: two months, both Statement.pdf): read in turn.
// A caller that is not the Bank page (the assistant, the inbox) gets a card each and "busy". These cards are in no
// upload's summary.
// -> "queued" / "busy", or "" (no upload of this client is being read: the caller says it)
const UpSayQ = new Map(), UpSayNow = new Map(), UpSayHash = new WeakMap();
const upSayHash = f => { let h = UpSayHash.get(f); if (!h){ h = Promise.resolve(typeof fileHash === "function" ? fileHash(f) : "").catch(() => ""); UpSayHash.set(f, h); } return h; };
async function bankSayBusy(b, files, force, opts){
  if (!UpSayNow.get(b.cid)) return "";
  const known = () => { const now = UpSayNow.get(b.cid), m = new Map(now ? now.files : []); (UpSayQ.get(b.cid) || []).forEach(e => e.files.forEach(f => m.set(upSayFid(f), f))); return m; };
  // a File not seen before whose key another file has: the same contents is the same file, other contents another file
  const keys = new Map();
  for (const f of files || []){
    if (!f || typeof f !== "object") continue;
    let k = UpSayFid.get(f);
    if (!k){
      k = upSayFid0(f);
      // (and another file of this same drop: review 6, two months dropped together)
      const o = known().get(k) || [...keys].filter(([g, j]) => j === k).map(([g]) => g)[0];
      if (o && o !== f && (await upSayHash(o)) !== (await upSayHash(f))) k += "#" + (++upSayN);
    }
    keys.set(f, k);
  }
  const now = UpSayNow.get(b.cid);
  if (!now) return "";
  const q = UpSayQ.get(b.cid) || [], seen = new Set(), cards = bankSayCards(b), add = [], skip = [];
  q.forEach(e => e.files.forEach(f => seen.add(upSayFid(f))));
  keys.forEach((k, f) => {
    const mine = cards.find(c => c.fid === k && c.batch === b.upBatch), done = now.done && now.done.has(k);
    const why = k === now.cur ? f.name + " is being read now."
      : seen.has(k) ? f.name + " waits its turn already."
      : now.fids.has(k) && !done ? f.name + " is read in this upload: its answer comes when it is read."
      : now.fids.has(k) && mine && /^(ok|moved|held|other|removed)$/.test(mine.kind) ? f.name + " is in this upload already: its answer is on the page." : "";
    if (why){ skip.push(why); return; }
    seen.add(k); UpSayFid.set(f, k); add.push([f, cards.find(c => c.fid === k)]);
  });
  const byHand = !!(opts && opts.byHand);
  if (byHand && add.length){
    // (a card pressed from an earlier upload: its answer stays in that upload)
    const own = {}; add.forEach(([f, was]) => { if (was && was.batch && was.batch !== b.upBatch && was.batch !== "q") own[upSayFid(f)] = was.batch; });
    q.push({files: add.map(x => x[0]), force, opts, own}); UpSayQ.set(b.cid, q);
  }
  // (said as it is: after the files of this upload still to read and those waiting before it)
  let ahead = (b.upNow ? Math.max(1, b.upNow.n - b.upNow.i + 1) : 1) + q.slice(0, -1).reduce((n, e) => n + e.files.length, 0);
  add.forEach(([f, was]) => {
    if (was && b.upKinds) delete b.upKinds[was.fid];
    upSayAdd(b, f, {swap: byHand && was ? was.id : undefined, batch: "q", kind: "wait", tone: "info", title: byHand ? f.name + " waits its turn." : f.name + " was not read yet.",
      text: byHand ? "FinCom reads it after " + (ahead === 1 ? "the file being read now" : "the " + ahead + " files before it") + ". Nothing was added yet." : "Another file of " + (b.upWho || "this client") + " is being read now. When it is done, upload " + f.name + " again.", acts: []});
    if (byHand) ahead++;
  });
  if (skip.length) toast(skip.length > 1 ? skip.length + " of these files are being read or waiting in this upload already." : skip[0]);
  return byHand ? "queued" : "busy";
}
// the upload is over: the files that waited, to read now on this client's page; on another client's page they are said
// (never read into the client open now)
function bankSayNext(b){
  const q = UpSayQ.get(b.cid);
  if (!q || !q.length) return null;
  const c = typeof B === "function" ? B() : null;
  if (c && c.cid === b.cid){ const e = q.shift(); b.upOwnNext = e.own || null; return e; }
  UpSayQ.delete(b.cid);
  q.forEach(e => e.files.forEach(f => upSayAdd(b, f, {batch: "q", kind: "notadded", tone: "info", title: f.name + " was not read.", text: "Another client was opened before its turn. Upload it again on " + (b.upWho || "the client") + "’s Bank page.", acts: []})));
  return null;
}
function bankSayPre(b, file){
  if (b.upNow){ b.upNow.i++; b.upNow.file = file.name; b.upNow.at = Date.now(); b.upNow.slow = file.size > UPSAY_SLOW_MB * 1048576; }
  const now = UpSayNow.get(b.cid); if (now) now.cur = upSayFid(file);
  const name = String(file.name || "");
  if (/\.(docx?|zip|rar|7z|pptx?|odt|rtf|txt\.zip|eml|msg|html?|xml|json)$/i.test(name) || (!isBankFile(file) && !/\.(pdf|xlsx?|xlsm|csv)$/i.test(name))) return {code: "up_type"};
  if (/\.hei[cf]$/i.test(name)) return {code: "up_heic"};
  if (!file.size) return {code: "up_empty"};
  if (file.size > UPSAY_MAX_MB * 1024 * 1024) return {code: "up_big"};
  return null;
}
// a file is done: a card for it if it has none (a path that ended with a toast only), and its result for the caller
function bankSayFileEnd(b, file){
  const name = file.name, fid = upSayFid(file), bt = upSayBatch(b, fid), mine = () => bankSayCards(b).find(c => c.fid === fid && c.batch === bt);
  if (b.upDone) b.upDone.add(fid);
  if (!mine()){
    // (the toast's own "<file> was not added:" said once, in the title)
    const m = (UpSayLast.at >= ((b.upNow && b.upNow.at) || 0) ? UpSayLast.m.trim() : "").replace(name, "\u0000").replace(/^\u0000\s*(was not added)?\s*[:.]?\s*/i, "").replace(/\u0000/g, name).replace(/^./, x => x.toUpperCase());
    upSayAdd(b, file, {kind: "notadded", tone: "info", title: name + " was not added.", text: (m ? m.replace(/[.\s]*$/, ".") + " " : "") + "Nothing was added.", acts: []});
  }
  const c = mine() || {};
  // the person opened another client meanwhile: the answer is on this client's page, and said where they are (as before)
  if (!upSayHere(b) && c.title) toast((c.title.indexOf(name) < 0 ? name + ": " : "") + c.title + " (" + (b.upWho || "the client") + "’s Bank page)");
  // an "It is <account>" or a holder's name answered for a file that was not added is not remembered (review 4)
  if (c.kind !== "ok"){ if (b.upAlias && b.upAlias.fid === fid) b.upAlias = null; if (b.upHolder && b.upHolder.fid === fid) b.upHolder = null; }
  return {file: name, status: c.kind === "ok" || c.kind === "moved" ? "added" : c.kind === "held" ? "held" : c.kind === "other" ? "other" : "notadded", owner: c.owner || "", words: [c.title, c.text].filter(Boolean).join(" ")};
}
// the words for a file's result, for a caller that is not the Bank page (the assistant, the inbox)
function bankUploadWords(r){
  if (!r) return "The statement was not added.";
  if (r.status === "added") return "Added to Bank for review.";
  if (r.status === "held") return r.owner ? "It was uploaded before, under " + r.owner + "." : "It was uploaded before: it is on the Bank page.";
  if (r.status === "other") return "This is " + r.owner + "’s account: open Bank to add it there.";
  if (r.status === "busy") return "Another statement of this client is being read: add it again in a moment.";
  if (r.status === "queued") return "Another statement of this client is being read: this one is read in its turn, on the Bank page.";
  return r.words || "The statement was not added.";
}
function bankSayEnd(b){
  if (!b) return;
  b.upNow = null; UpSayNow.delete(b.cid);
  if (b.upPw){ globalThis.openPdfDoc = b.upPw.was; b.upPw = null; b.upPwFile = ""; }
}
// what the page shows while a file is read (UploadSay.jsx): the file, which of how many, the reader's own words
function bankSayProgress(b){
  bankSayCards(b);
  if (!b || !b.upNow || !b.busy) return null;
  const u = b.upNow, f = u.file || "", raw = String(b.busy || ""), detail = raw.indexOf(f + ": ") === 0 ? raw.slice(f.length + 2) : /^Reading/.test(raw) ? "" : raw;
  return {title: "Reading " + f + "…", detail: detail || (u.slow ? "A big file: this may take a while." : ""), of: u.n > 1 ? "File " + Math.max(1, u.i) + " of " + u.n : ""};
}

/* ---------- is this a bank statement? ---------- */
// What a file may be instead, by its structure, never by a heading's words alone (keyword lists failed four rounds, both
// ways: co-operative banks title their statements "Ledger Account", OD and cash-credit statements print "Sanctioned
// Limit", "Rate of Interest" and loan promotions, a Tally ledger of a bank account names the bank, its A/c No and IFSC).
// It is only ever said as "If this is not a bank statement (it looks like ...), remove it." on the card of a file that was
// added (bankSayOk), or as the guess on the card of a file with no dated lines with amounts (bankSayErr):
//  - a ledger exported from Tally or Busy on Tally's own columns: Vch Type / Voucher Type (also on the line under a dated
//    opening balance printed above the columns), or a voucher number (Vch No., Voucher No., Vch/Bill No) when the column
//    heading has no Withdrawals / Deposits (a co-operative bank's "Vch No" sits beside them);
//  - an FD advice or a repayment schedule only when that is the document's own title (the whole line) and its heading
//    has none of a statement's marks (Account Statement, Statement of Account, a "... Ledger Account", Withdrawals);
//  - the other kinds (a salary sheet, an invoice, Form 26AS, a GST return, a cash book) from the title lines (lines with
//    no "Label :", a sheet's own title rows), only when the dated lines do not carry a consistent running balance and the
//    heading has no bank's words.
// A loan account or a credit card is never said (review 6: the linked loan or card box of a savings statement).
const UPSAY_KINDS = [
  // (the document's own title: the whole line, never a sentence that starts with these words: review 5, "Term Deposit
  // Certificate is sent by e-mail" in a statement's heading)
  ["schedule", /^\s*(loan\s*)?(repayment|amorti[sz]ation|emi)\s*schedule\s*[.:]?\s*$/im, "a loan repayment schedule"],
  // (with a trailing " - Renewal" or "No. 123": fix round 2)
  ["fd", /^\s*((fixed|term)\s*deposit\s*(advice|receipt|confirmation|certificate)|deposit\s*(advice|confirmation)|FD\s*(advice|receipt))(\s*[-–]\s*[a-z]+|\s*no\.?\s*[:\-]?\s*\d+)?\s*[.:]?\s*$/im, "a fixed deposit advice"],
  ["gst", /^\s*(form\s*)?GSTR[-\s]?(1|2A|2B|3B|4|9C?)\b|^\s*form\s*gst/im, "a GST return"],
  ["26as", /^\s*(form\s*)?26\s*AS\b|^\s*annual\s*(tax|information)\s*statement/im, "Form 26AS (a tax statement)"],
  ["book", /\b(petty\s*)?cash\s*(book|account)\b|\b(day|bank)\s*book\b|\b(sales|purchase|journal)\s*(register|book)\b/i, "a cash book or a register from the books of accounts"],
  ["invoice", /^\s*(tax\s*invoice|bill\s*of\s*supply)\b|^\s*invoice\s*$/im, "an invoice"],
  ["deed", /sale\s*deed|sub[-\s]?registrar|conveyance\s*deed|deed\s*of\s*(sale|gift|lease)|^\s*registration\s*of\s*(sale|gift|lease|deed|property|document)/im, "a property registry copy or deed"],
  ["salary", /^(?=[\s\S]*\b(salary\s*(sheet|register|slip|for)|pay\s*slip|payslip|pay\s*sheet)\b)(?=[\s\S]*\b(hra|basic|gross|net\s*pay)\b)/i, "a salary sheet"],
  // (by its columns only, never by a title: bankLook)
  ["ledger", /(?!)/, "a ledger exported from Tally"]];
// not a statement when nothing else says it is one (no bank's words, no running balance)
const UPSAY_HARD = {invoice: 1, gst: 1, "26as": 1, deed: 1, salary: 1, book: 1, schedule: 1, ledger: 1};
// Tally's (and Busy's) own columns (a bank never prints them); a voucher number alone only when the column heading (col:
// the voucher number's line and the lines under it with no amount, bankLook) has no Withdrawals / Deposits (a co-operative bank's "Vch No" column sits
// beside them; review 6: a ledger named "Fixed Deposits" or "Security Deposits" in its title is still a ledger)
const UPSAY_VNO = /\bvch\.?\s*no\b|\bvoucher\s*no\b|\bvch\s*\/\s*bill\b/i;
const upSayTally = (h, col) => /\bvch\.?\s*type\b|\bvoucher\s*type\b/i.test(h) || (UPSAY_VNO.test(h) && !/\bwithdrawals?\b|\bdeposits?\b/i.test(col || h));
// a bank statement's own marks in the heading: an FD advice or a repayment schedule never has them
// (a co-operative bank's "Overdraft Ledger Account" too: review 6, its heading named the deposit receipt it is drawn on)
const UPSAY_STMT = /statement\s*of\s*(account|transactions)|account\s*statement|statement\s*of\s*[a-z\s-]{0,30}account|\bpass\s*book\b|\bwithdrawals?\b|\b(savings?|current|overdraft|od|cash\s*credit|cc)\s*ledger\s*account\b/i;
const UPSAY_BANKISH = /\bIFS(C|\s*code)\b|\b(a\/?c|account)\s*(no|number|num)\b|statement\s*of\s*(account|transactions)|account\s*statement|\bpass\s*book\b|\bwithdrawals?\b|\bdeposits?\b|\b(savings?|current|salary|overdraft|od|cash\s*credit)\s*(account|a\/c)\b|\btransactions\b|\bnarration\b/i;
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
    let prevBal = null, prevAmts = [], words = 0, first = -1, firstDate = -1;
    lines.forEach((s, i) => {
      words += s.split(/\s+/).length;
      const d = dated(s), m = d ? money(s).filter(v => v !== null) : [];
      if (d && firstDate < 0) firstDate = i;
      if (d && m.length){ L.dl1++; if (first < 0) first = i; }
      if (d && m.length >= 2){
        L.dl2++;
        const bal = m[m.length - 1];
        // a running balance: this line's balance is the one before it with one of this line's amounts added or taken
        // (oldest first), or with one of the line before's (newest first: review 2)
        const near = a => a && (Math.abs(r2(prevBal + a) - bal) <= 0.011 || Math.abs(r2(prevBal - a) - bal) <= 0.011);
        if (prevBal !== null && (m.slice(0, -1).some(near) || prevAmts.some(near))) L.runs++;
        prevBal = bal; prevAmts = m.slice(0, -1);
      }
    });
    L.words += words;
    // the heading: the lines above the first dated line (never a transaction's narration), at most 30
    const cut = first >= 0 ? first : firstDate >= 0 ? firstDate : 30, headLines = lines.slice(0, Math.min(30, cut)), head = headLines.join("\n");
    if (!L.head){ L.head = head.slice(0, 3000); L.titles = headLines.filter(x => !/:/.test(x) || /^\s*ledger\s*:/i.test(x)).join("\n").slice(0, 2000); }
    if (UPSAY_BANKISH.test(head) || BANK_NAMES.some(b => new RegExp("\\b" + b[1].replace(/ /g, "\\s*") + "\\b", "i").test(head))) L.bankish = true;
    if (!L.kind){
      // (a title that says deposit advice or repayment schedule before a card's or a loan's columns: review 5, an FD
      // advice with Principal and Interest columns was said to be a loan account statement)
      const t = UPSAY_KINDS.find(x => (x[0] === "fd" || x[0] === "schedule") && x[1].test(L.titles || ""));
      // the column heading: the line just above the first dated line; under a dated opening balance printed above the
      // columns (Busy, Marg: review 6) the line below it, when it is not a dated line itself
      // (fix round 2: when a voucher number is in the heading, the column heading is its line and the lines under it down
      // to the first dated line that hold no amount, "(Rs.)" under the amount titles; never an "Opening Balance" or "B/F"
      // row printed under the columns, which hid a co-operative bank's Withdrawals / Deposits)
      let vi = -1;
      for (let i = 0; i < cut && i < lines.length; i++) if (UPSAY_VNO.test(lines[i])) vi = i;
      const col = vi >= 0 ? [lines[vi]].concat(lines.slice(vi + 1, cut).filter(x => !money(x).some(v => v !== null))).join(" ") : (first >= 0 || firstDate >= 0) && cut > 0 ? lines[cut - 1] : "", below = first >= 0 && lines[first + 1] && !dated(lines[first + 1]) ? lines[first + 1] : "";
      const k = upSayTally(L.head, col) || /\bvch\.?\s*type\b|\bvoucher\s*type\b/i.test(below) ? "ledger" : t ? t[0] : (UPSAY_KINDS.find(x => x[1].test(L.titles || "")) || [])[0];
      if (k) L.kind = k;
      L.stmt = UPSAY_STMT.test(L.head);
    }
    L.scanned = diag.textChars != null ? diag.textChars < 50 : diag.ocrWords != null;
    // dated lines whose balance runs from line to line (oldest or newest first), most of them: a statement's own mark
    const good = L.runs >= 2 && L.runs >= 0.6 * (L.dl2 - 1);
    // hard: with no dated lines read, called not a statement (bankSayErr), and no paid reader asked by itself (src/js/21)
    // (a cash or day book titled so on a line of its own carries a running balance too: fix round 2)
    L.hard = L.kind === "ledger" || (!!UPSAY_HARD[L.kind] && !L.bankish && (!good || (L.kind === "book" && /^\s*((petty\s*)?cash|day)\s*book\s*[.:]?\s*$/im.test(L.titles || ""))));
    // maybe: read and added, it may not be a statement: its card says so once and offers to remove it (bankSayOk). An FD
    // advice and a repayment schedule have a bank's words: only on their own title line, with none of a statement's marks
    // (an FD advice has no run of balances: a savings statement with a lone "Term Deposit Receipt" line is not one, fix round 3)
    L.maybe = L.hard || (((L.kind === "fd" && !(good && L.dl2 >= 4)) || L.kind === "schedule") && !L.stmt);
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
// the statement's own account, of the statement's own client (never accountFor: it reads the client open now and makes
// the account there when it has none: review 5, a client opened while a file was read got a copy of the account)
const upSayAccOf = (b, st) => ((CO(b.cid) || {}).bankAccounts || []).find(a => st && a.id === st.acctId) || {};
function upSayOpen(b, sid){
  return () => { const c = upSayHere(b); if (!c) return; S.nlBankTab = "lines"; return Promise.resolve(c.cur === sid ? null : openStatement(sid)).then(() => { if (typeof bankTab === "function" && bankTab() === "rules") bankTabGo("review"); render(); }); };
}
function bankSayOk(b, file, st, x, newAcc, parsed){
  const fid = upSayFid(file), al = b.upAlias, co = al && al.fid === fid && S.companies[al.cid], to = co && (co.bankAccounts || []).find(a => a.id === al.acc);
  // (made: the alias this upload taught, taken back by Remove this upload: fix round 2)
  let made = null;
  if (to){ if (!(to.aliases || []).some(y => y.acct === al.x.acct && y.bank === al.x.bank)) made = {cid: co.id, acc: to.id, x: al.x};
    to.aliases = (to.aliases || []).filter(y => !(y.acct === al.x.acct && y.bank === al.x.bank)).concat(al.x).slice(-10); Store.saveCompany(co); }
  if (al && al.fid === fid) b.upAlias = null;
  // a holder's name answered "add it anyway": remembered once the statement is added (review 3, as the alias)
  const hd = b.upHolder, hco = hd && hd.fid === fid && S.companies[hd.cid];
  if (hco && !(hco.holders || []).includes(hd.name)){ hco.holders = (hco.holders || []).concat(hd.name).slice(-10); Store.saveCompany(hco); }
  if (hd && hd.fid === fid) b.upHolder = null;
  const acc = upSayAccOf(b, st), n = (x && x.rows ? x.rows.length - (x.held || 0) : st.n) || 0, L = parsed && parsed.diag && parsed.diag.look;
  const head = upSayOf(acc) || upSayAcc(st.bank, acc.last4);
  // it may not be a bank statement (a Tally ledger's columns, an FD advice's title): added all the same, as before the
  // branch, and said once with the one way back (the lead's design, sixth review: never asked, never refused)
  const maybe = L && L.maybe && upSayKindWords(L.kind) && !b.upForce ? upSayKindWords(L.kind) : "";
  const more = [x && x.say && !/^\d+ transactions\.$/.test(x.say) ? x.say : "",
    parsed && parsed.claudeLast ? "No other reader could read it, so Claude read it." : b.upForce === "claude" ? "Claude read it (charged per page from the firm’s credit)." : b.upForce === "google" ? "Google OCR read it." : "",
    newAcc ? (acc.ledger ? "A new account of " + (b.upWho || "this client") + ": confirm its Tally ledger." : "A new account of " + (b.upWho || "this client") + ": choose its Tally ledger.") : "",
    maybe ? "If this is not a bank statement (it looks like " + maybe + "), remove it." : ""].filter(Boolean).join(" ");
  let me = "";
  me = upSayAdd(b, file, {kind: "ok", tone: "ok", title: head + " · " + upSayDate(st.from) + " to " + upSayDate(st.to) + " · " + n + (n === 1 ? " line" : " lines") + " read.", text: more,
    acts: [{label: "Open", primary: true, run: upSayOpen(b, st.id)}].concat(maybe ? [{label: "Remove this upload", run: () => upSayRemove(b, file, st.id, me, made)}] : []), sid: st.id});
  return me;
}
// Remove this upload: exactly that statement's lines and fingerprints leave (deleteStatement, src/js/23: More › Restore a
// deleted statement puts it back), nothing asked unless some of its lines were sent to Tally, nothing charged
async function upSayRemove(b, file, sid, id, made){
  const c = upSayHere(b);
  if (!c){ toast("Open " + (b.upWho || "the client") + "’s Bank page to remove it."); return; }
  const gone = !(c.stmts || []).some(s => s.id === sid) || await deleteStatement(sid, "Removed after upload: not a bank statement");
  if (!gone) return;
  // the "It is <account>" answer this upload taught is forgotten with it (an account it made stays: Restore needs it)
  const mco = made && S.companies[made.cid], macc = mco && (mco.bankAccounts || []).find(a => a.id === made.acc);
  if (macc && (macc.aliases || []).length){ macc.aliases = macc.aliases.filter(y => !(y.acct === made.x.acct && y.bank === made.x.bank)); Store.saveCompany(mco); }
  upSayAdd(b, file, {swap: id, kind: "removed", tone: "info", title: file.name + " was removed.", text: "Its lines are no longer in " + (b.upWho || "the client") + "’s bank lines. More › Restore a deleted statement puts it back.", acts: []});
}
function bankSayHeld(b, file, sid){
  const st = (b.stmts || []).find(s => s.id === sid);
  if (!st) return false;
  // opened behind the answer, as before (a page emptied by a lost browser copy is never left empty)
  // (only on this client's page: never another client's page open now)
  if (b.cur !== sid && upSayHere(b)) openStatement(sid, true).then(() => render()).catch(() => {});
  const n = st.n || (st.counts ? Object.values(st.counts).reduce((a, v) => a + v, 0) : 0);
  return upSayAdd(b, file, {kind: "held", tone: "info", title: "Already uploaded" + (st.uploadedAt ? " on " + upSayDate(st.uploadedAt) : "") + " (" + n + (n === 1 ? " line" : " lines") + ").",
    text: upSayOf(upSayAccOf(b, st)) + " · " + upSayDate(st.from) + " to " + upSayDate(st.to) + ". Nothing was added again.", acts: [{label: "Open it", primary: true, run: upSayOpen(b, sid)}], sid});
}
// (already uploaded under that client: said, nothing charged, and the page stays on this client: review 6, opening that
// client in the middle of an upload left the other files' answers on a page the person was not on)
async function bankSayOther(b, file, owner, meta, last4, hash, fileThere){
  const what = upSayAcc(meta.bank, last4), get = () => BankDB.get("stmts:" + owner.id);
  let there = await get();
  if (await bankHeal(owner.id, there, await BankDB.get("keys:" + owner.id)).catch(() => false)) there = await get();
  const openThere = () => { b.moved = {cid: owner.id, name: owner.name, file: file.name, last4}; bankAct("bankOpenMoved"); };
  if ((there || []).some(s => s.hash === hash)) return upSayAdd(b, file, {kind: "held", tone: "info", owner: owner.name, title: "Already uploaded under " + owner.name + " (" + what + ").", text: "Nothing was added again.", acts: [{label: "Open " + owner.name, run: openThere}]});
  // one button: it is added there only at this press (its "Open" comes once it is added: opening the other client first
  // left the statement nowhere); one press at a time, and one reading of that client's statements at a time
  let me = "";
  const card = note => me = upSayAdd(b, file, {swap: me || undefined, kind: "other", tone: "warn", owner: owner.name, title: "This is a statement of " + what + ", an account of " + owner.name + ".",
    text: note || "Nothing was added to " + (b.upWho || "this client") + ".",
    acts: [{label: "Add it to " + owner.name, primary: true, run: async () => {
      const on = uploadStatements.on || (uploadStatements.on = new Set());
      if (on.has(owner.id)){ toast("A statement of " + owner.name + " is being read now: press Add again in a moment."); return; }
      on.add(owner.id);
      let r; try { r = await fileThere(); } finally { on.delete(owner.id); }
      if (r === true) upSayAdd(b, file, {swap: me, kind: "moved", tone: "ok", title: "Added to " + owner.name + " (" + what + ").", text: "", acts: [{label: "Open " + owner.name, run: openThere}]});
      else if (r === false) upSayAdd(b, file, {swap: me, kind: "moved", tone: "info", title: "Already uploaded under " + owner.name + " (" + what + ").", text: "Nothing was added again.", acts: [{label: "Open " + owner.name, run: openThere}]});
      // the charge refused (review 3: the card stayed as it was, with no word)
      else if (r === null) { const why = upSayNoCharge(); card("It was not added to " + owner.name + ": " + why.w + ". " + why.next + "Nothing was added."); }
    }}]});
  return card();
}
// A statement of an account this client does not have in FinCom (its number read): asked, never made silently and never
// put on another account unasked. Returns the account to use, false to add it as a new account, or null: not added (said).
// "It is <account>" is remembered on that account (acc.aliases, matched by bankAccIs, src/js/22-bank-guards.js: its own
// number and bank stay); "don't add" holds for the other files of this upload of the same bank and number (b.upNo)
async function bankSayAccount(b, co, file, meta, last4, parsed){
  const accs = co.bankAccounts || [], holder = upSayHolder(parsed && parsed.diag);
  const other = upSayOtherName(holder, co);
  // the client's first account, in the client's name: nothing to ask
  if (!accs.length && !other) return false;
  const what = upSayAcc(meta.bank, last4), was = b.upFrom && b.upFrom.words, full = String(meta.acct || "").replace(/^0+/, ""), key = /^\d{9,}$/.test(full) ? full : [meta.bank || "", last4, meta.ifsc || ""].join("|");
  const lead = "This is a statement of " + what + (other ? " (" + holder + ")" : "") + ". ";
  // (the account said once: review 2)
  const no = (said, first) => upSayAdd(b, file, {kind: "notadded", tone: "info", title: file.name + " was not added.", text: (said ? "You said " + what + " is not " + co.name + "’s" + (first ? " (for " + first + ")" : "") + "." : lead + "No account was chosen.") + " Nothing was added; upload it on the right client’s Bank page.", acts: []});
  if (b.upNo && b.upNo[key]){ no(true, b.upNo[key]); return null; }
  // an account of the client ending in the same four digits: named, and offered first (fix round 3: "has no such account"
  // while it had one of the same number); "of another bank" only when both banks are sure and differ (bankAccIs why: check
  // round 1, the same bank with another account number or IFSC was called another bank)
  const near = last4 ? accs.find(x => x.last4 === last4) : null, picks = near ? [near].concat(accs.filter(x => x !== near)) : accs, why = {};
  if (near) bankAccIs(near, meta, last4, 1, why);
  const nearIs = why.otherBank ? ", of another bank." : why.otherNumber ? " (another account number)." : why.otherIfsc ? " (another branch)." : " (another account).";
  const body = '<p class="up-q">' + esc(lead + (near ? co.name + " has " + upSayOf(near) + nearIs : accs.length ? co.name + " has no such account in FinCom." : "It is the first bank account of " + co.name + " in FinCom.")) + "</p>" +
    (was && was !== what ? "<p>" + esc("You were on " + was + "; this file is " + what + ".") + "</p>" : "") +
    (other ? "<p>" + esc("It is in the name of " + holder + ", not " + co.name + ". If you add it, FinCom will not ask again about statements in this name for " + co.name + ".") + "</p>" : "") +
    '<div class="up-picks" role="group" aria-label="Whose account is it?">' + picks.map(a => '<button type="button" class="btn small" data-up-pick="' + esc(a.id) + '">' + esc("It is " + upSayOf(a)) + "</button>").join("") +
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
  if (other) b.upHolder = {fid: upSayFid(file), cid: co.id, name: holder};
  if (pick === "new") return false;
  const acc = accs.find(x => x.id === pick);
  if (!acc) return false;
  // remembered once the statement is added (bankSayOk: review 2, a charge refused still left it remembered)
  if (meta.acct || last4) b.upAlias = {fid: upSayFid(file), cid: co.id, acc: acc.id, x: {bank: meta.bank || "", acct: meta.acct || "", last4, ifsc: meta.ifsc || ""}};
  return acc;
}
// a known account's statement in the name of someone else than the client: asked once (a yes is kept with the client)
async function bankSayHolder(b, co, file, acc, parsed){
  const holder = upSayHolder(parsed && parsed.diag);
  if (!upSayOtherName(holder, co)) return true;
  const a = await askConfirm({title: "Add a statement in the name of " + holder + "?", ok: "Yes, add it to " + co.name,
    body: "<p>" + esc(file.name + " is a statement of " + upSayOf(acc) + " in the name of " + holder + ", not " + co.name + ".") + "</p><p>" + esc("Add it to " + co.name + " anyway? FinCom will not ask again for this name.") + "</p>"});
  if (!a){ upSayAdd(b, file, {kind: "notadded", tone: "info", title: file.name + " was not added.", text: "It is in the name of " + holder + ", and you chose not to add it to " + co.name + ". Nothing was added.", acts: []}); return false; }
  b.upHolder = {fid: upSayFid(file), cid: co.id, name: holder};
  return true;
}
// why the last charge was refused (charge.why, src/js/27-firm-account.js), in plain words; again: a Try again can help
function upSayNoCharge(){
  const r = typeof charge === "function" ? charge.why || "" : "";
  return r === "low_balance" ? {w: "the firm’s credit is finished", next: "Ask the administrator to add credit. "}
    : r === "module_off" ? {w: "reading bank statements is switched off for your firm", next: "Ask the administrator. "}
    : r === "firm_off" ? {w: "the firm’s FinCom account is switched off", next: "Contact the administrator. "}
    : r === "read_only" ? {w: "the firm’s FinCom account is read-only until the monthly fee is paid", next: "Ask the administrator. "}
    : {w: "FinCom could not charge the firm’s credit for its lines", next: "", again: true};
}
// "Try again" with the reader of this upload: a paid reader's cost said before the press
const upSayAgain = b => b.upForce === "claude" ? "Try again with Claude (charged per page)" : b.upForce === "google" ? "Try again with Google OCR" : "Try again";
// read again on this client's page (the page may be a new one: the client opened again)
function upSayRetry(b, file, how){ return () => { if (!upSayHere(b)){ toast("Open " + (b.upWho || "the client") + "’s Bank page to try again."); return; } return uploadStatements([file], how || null, {byHand: true}); }; }
// the one reader that reads scanned pages, the best available: Claude, else Google OCR; null when neither is here
function upSayReader(){ return typeof claudeReady === "function" && claudeReady() ? "claude" : typeof googleReady === "function" && googleReady() ? "google" : null; }
const upSayReaderWords = rd => rd === "claude" ? "Claude reads each page (charged per page from the firm’s credit)" : "Google OCR reads each page";
const upSayNoReader = () => "No reader for scanned pages is available here: " + (typeof Cloud === "object" && Cloud.on && Cloud.on() ? "reading with Claude is not set up for this firm." : "sign in to your FinCom firm account to read scanned pages with Claude.");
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
    if (code === "up_heic") return say({kind: "heic", title: name + " is an iPhone photo (HEIC), which this browser cannot open.", text: "Save it as JPG (on the iPhone: Settings › Camera › Formats › Most Compatible), or download the statement from net banking as PDF or Excel." + nothing});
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
    // read, but the charge for its lines refused: why, from the charge's own answer (review 3: "see the message about
    // credit" pointed at a toast already gone; no Try again while the credit is finished)
    if (code === "charge_refused"){
      const why = upSayNoCharge();
      return say({kind: "nocharge", tone: "warn", title: name + " was read but not added: " + why.w + ".", text: why.next + "Nothing was added.",
        acts: why.again ? [{label: upSayAgain(b), primary: true, run: upSayRetry(b, file, b.upForce || null)}] : []});
    }
    if (/^(no_credit|charge_off)$/.test(code) || d.claudeNo === "error" || readerFail || /^(ocr_not_working|network|timeout)$/.test(code) || (typeof navigator === "object" && navigator.onLine === false))
      return say({kind: "reader", title: name + (" was not read: " + (code === "no_credit" || code === "charge_off" ? bankErr(e).replace(/\.$/, "") : navigator.onLine === false ? "this computer is not connected to the internet" : code === "ocr_not_working" ? "FinCom’s own reader does not work in this browser" : (readerFail ? readerFail.method : "the reader") + " stopped before it finished")) + ".",
        text: "Nothing was added.", acts: [{label: upSayAgain(b), primary: true, run: upSayRetry(b, file, b.upForce || null)}]});
    // a scanned file the free reader could not read, or whose table it could not follow: Read it, the best reader, at the
    // person's press only (review of 04-Dec-2026: Google OCR and Claude were asked by themselves)
    if (L && L.scanned && !forced && (L.unread || !L.not) && unreadCode){
      const rd = upSayReader();
      return say({kind: "scanned", tone: "warn", title: name + " is a scanned " + (isImage(file) ? "photo" : "document") + ", and FinCom’s own reader could not " + (L.unread ? "read its words." : "follow its table."),
        text: rd ? "Read it: " + upSayReaderWords(rd) + " and shows each page as it goes. Nothing was added yet."
          : upSayNoReader() + " Or download the statement from net banking as PDF or Excel, which FinCom reads at once. Nothing was added.",
        acts: rd ? [{label: "Read it", primary: true, run: upSayRetry(b, file, rd)}] : []});
    }
    if (L && L.not && !forced && unreadCode){
      const k = L.kind, where = k === "invoice" ? {w: " Bills go to Purchase.", a: {label: "Go to Purchase", run: () => goClient("bills")}} : k === "salary" ? {w: " Salary sheets go to Payroll.", a: {label: "Go to Payroll", run: () => goClient("books:payroll")}} : {w: "", a: null};
      const looks = UPSAY_HARD[k] ? "It looks like " + upSayKindWords(k) + "." : L.scanned ? "It looks like a scanned document with no table." : "";
      // always a way through, at the person's press: a text PDF or a sheet read as found (and, with nothing found, the
      // plain card's columns or reader); a scanned file read with the best reader
      // (a paid reader's cost said before the press; with none here, what would help: review 2)
      const rd = L.scanned ? upSayReader() : null, through = L.scanned ? (rd ? {label: "It is a bank statement: read it with " + (rd === "claude" ? "Claude" : "Google OCR"), link: true, run: upSayRetry(b, file, rd)} : null)
        : {label: "It is a bank statement: read it", link: true, run: upSayRetry(b, file, "free")};
      // worded as what FinCom could not find, never as a fact about the file (review 2: a newest-first statement)
      return say({kind: "not", tone: "warn", title: name + " does not look like a bank statement: FinCom could not find a bank statement’s lines in it. Nothing was added.",
        text: [looks + where.w, L.scanned ? (rd ? "If it is one: " + upSayReaderWords(rd) + "." : upSayNoReader()) : ""].filter(Boolean).join(" "), acts: [where.a, through].filter(Boolean)});
    }
    // read, and looks like a statement (or the person said it is one), but no reader could follow it: one plain sentence,
    // one next step (the columns of a sheet, or the best reader), and the details for support behind a small link
    const sheet = upSaySheet(name), head = sheet && Array.isArray(d.head) && d.head.length ? d.head : null, rd = !sheet ? upSayReader() : null;
    const why = unreadCode ? "FinCom’s own readers could not follow its lines (dated lines with amounts)." : bankErr(e).replace(/\s*See “Why this file was not read”.*$/, "").replace(/^./, c => c.toUpperCase()).replace(/[.\s]*$/, ".");
    const report = b.lastFail && b.lastFail.file === name ? b.lastFail.report : "";
    const read = !head && rd && d.claudeNo !== "not_statement";
    const acts = [head ? {label: "Choose the columns", primary: true, cols: true, run: upSayRetry(b, file)} : read ? {label: "Read it with " + (rd === "claude" ? "Claude" : "Google OCR"), primary: true, run: upSayRetry(b, file, rd)} : null,
      report ? {label: "Copy details for support", link: true, run: upSayCopy(report)} : null].filter(Boolean);
    return say({kind: "unread", title: name + " was not read.", head, text: why + nothing + (head ? "" : read ? " " + upSayReaderWords(rd) + "." : sheet ? " Download it again from net banking as Excel or CSV with its headings." : " Download the statement again from net banking, as PDF or Excel, and upload that copy."), acts});
  } catch (x){
    upSayReport(x);
    return upSayAdd(b, file, {kind: "unread", tone: "bad", title: file.name + " could not be read.", text: "Nothing was added.", acts: [{label: "Try again", primary: true, run: upSayRetry(b, file)}]});
  }
}
// a locked PDF read with the password typed (never kept: only for this reading)
async function upSayWithPw(b, file, pw){
  if (!pw){ toast("Type the password first."); return; }
  if (!upSayHere(b)){ toast("Open " + (b.upWho || "the client") + "’s Bank page to read it."); return; }
  // (with another file of the client being read, it waits its turn with its password: bankSayBusy, bankSayStart)
  return uploadStatements([file], null, {byHand: true, pw: String(pw)});
}
// the line over the cards of one upload of several files: "3 added, 1 not a bank statement"
function bankSaySummary(b){
  const kinds = Object.values(b.upKinds || {});
  if (kinds.length < 2 || (b.upNow && b.upNow.i < b.upNow.n)) return "";
  const n = k => kinds.filter(c => k.includes(c)).length, parts = [];
  const add = (k, w) => { const v = n(k); if (v) parts.push(v + " " + w); };
  add(["ok", "moved"], "added"); add(["removed"], "removed"); add(["held"], "already uploaded"); add(["not"], "not a bank statement"); add(["scanned"], "scanned, not read yet");
  add(["other"], "to add to another client"); add(["password"], "locked with a password"); add(["nocharge"], "read but not added"); add(["notadded"], "not added");
  add(["type", "heic", "empty", "big", "broken", "reader", "unread"], "not read");
  return parts.join(", ");
}
// Several answers of one kind with the same next step and nothing to press fold into one line that keeps that next step
// (UploadSay.jsx, when the answers would not fit: review 3, 20 such cards came before the ones that wait for the person;
// review 4, iPhone photos lost "save it as JPG" in a fold with Word files). A card whose next step differs is never folded
// with the others.
const UPSAY_GROUP = {type: "are not a kind of file FinCom reads as a bank statement", heic: "are iPhone photos (HEIC), which this browser cannot open",
  empty: "are empty (0 bytes)", big: "are too big to read", broken: "could not be opened", notadded: "were not added", nocharge: "", wait: "wait their turn"};
// -> the fold's key (the kind and the words after the file's name), or "" for a card that is never folded. narrow (a
// phone's width): the "not a bank statement" answers fold too, each keeping its own button once shown (review 6: six of
// them were more than two screens at 390 px)
function bankSayGroup(c, narrow){
  if (c && narrow && c.kind === "not") return "not|";
  if (!c || c.wait || (c.acts || []).length || !(c.kind in UPSAY_GROUP)) return "";
  return c.kind + "|" + String(c.title || "").split(c.file).join("").replace(/\d+/g, "#") + "|" + (c.text || "");
}
// the fold's line: "10 files are empty (0 bytes). Download the statement again ... Nothing was added." (said once)
function bankSayGroupLine(c, n){
  if (c.kind === "not") return n + " files do not look like bank statements: FinCom could not find a bank statement’s lines in them. Nothing was added.";
  const k = c.kind, w = k === "nocharge" ? "were " + String(c.title || "").split(c.file).join("").replace(/^\s*was\s*/, "").replace(/[.\s]*$/, "") : UPSAY_GROUP[k] || "were not read";
  // (many files: "them", never "it")
  let t = String(c.text || "").replace(/\bSave it as\b/, "Save them as").replace(/\breads it\b/g, "reads them").replace(/\b([Uu])pload it again\b/g, "$1pload them again").replace(/\bits turn\b/g, "their turn").replace(/\bbefore it\b/g, "before them");
  if (/not added|their turn/.test(w)) t = t.replace(/\s*Nothing was added( yet)?\.\s*$/, "");
  return (n + " files " + w + ". " + t).trim();
}
if (typeof globalThis === "object") Object.assign(globalThis, {bankNameOf0, bankSayGroup, bankSayGroupLine, bankSayBusy, bankSayNext, bankSayStart, bankSayPre, bankSayEnd, bankSayProgress, bankLook, bankSayOk, bankSayHeld, bankSayOther, bankSayAccount, bankSayHolder,
  bankSayErr, bankSayAct, bankSayDismiss, bankSaySummary, bankSayCards, bankSayFileEnd, bankUploadWords, upSayHolder});
/* @react-lazy: end */
