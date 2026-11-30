"""python3 run_sales_reupload.py - a posted entry that is not in Tally any more (next-fix-reupload-posted, 24-Nov-2026).
A sales invoice FinCom posted as an Optional voucher was deleted in Tally and posted again: FinCom's cloud held its
FinCom id for the earlier posting (migration 184: not queued again), the page took that posting's old answer for a new
one and showed "Posted" with today's date, and nothing was sent. The owner's rules: an entry that is not really in the
books never counts as posted; FinCom decides from its own copy of Tally, never by reading Tally; it does what it needs
on the Post press itself. Made-up data only.
  1. the Post press, the cloud holding the invoice for an earlier, finished posting: FinCom's cloud decides by its copy
     (tally_post_copy_resend, migration 219): only an Optional voucher there: released and that posting handed back, the
     invoice queued on it (marked Posted when it answers); a regular voucher: Posted before (that posting's date), In
     Tally, nothing sent; nothing in the copy, the copy not up to date since the send ("unsure"), or the cloud not
     ready: Posted before, not sent again, said why
  2. "Not in Tally? Post again" on a posted invoice (row and panel): the posting that holds it found, the same decision
  3. the same on a purchase bill and a bank line FinCom posted
  4. nothing is ever asked of Tally or FinCom Bridge for it
  5. (the polish) bank lines by the bank's own Optional setting; (polish 2, 3) a line FinCom itself sent as an Optional
     voucher (sentOptional, never Tally's answer) counts as Optional whatever the setting is now: never asked, no button;
     one Tally only called Optional (a voucher type Optional by default in Tally), or the earlier bug's record without
     sentOptional, is decided by the setting now: the button shows and FinCom's copy decides (1i)
  6. (polish 2) the bank and bills Post press itself, the bridge's answer stubbed: a whole partial batch of an earlier
     posting is never split into posted lines (FinCom's copy decides each), and the toast and report say it the sales way
Screenshots (deviceScaleFactor 2) go to SHOTS when it is set.
Run on the React build: TDSDESK_SITE=../app/dist-test SYNC_PORT=8961 python3 run_sales_reupload.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("SYNC_PORT") or 8961)
SHOTS = os.environ.get("SHOTS", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
GST = """() => { const mk = (b) => { for (const c of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (gstinValid(b + c)) return b + c; };
  return {up: mk('09AAACZ1234Q1Z'), k: mk('27AAACK5678P1Z')}; }"""
LED = [["Kappa Retail", "Sundry Debtors", "k"], ["Sales Account", "Sales Accounts"], ["Round Off", "Indirect Expenses"], ["Output IGST", "Duties & Taxes"]]
SETL = """([leds, g]) => { const cid = SL() ? SL().cid : CO().id, list = leds.map(([name, group, gk]) => ({name, group, gstin: gk ? g[gk] : ""}));
  Ledgers.st[cid] = {list, parents: {}, at: new Date().toISOString(), srcAt: new Date().toISOString(), src: "cloud", file: "", book: "", cloudAt: ""};
  if (S.bank && S.bank.cid === cid) S.bank.ledgers = {list, importedAt: new Date().toISOString(), live: true}; Ledgers.ver++; }"""
ADD = """([n, d, cg]) => { const s = SL(); const v = newInvoice({number: n, date: d, customerName: "Kappa Retail", customerGstin: cg, pos: "27", taxable: 1000,
  cgst: 0, sgst: 0, igst: 180, cess: 0, total: 1180, items: []}, "upload"); s.list.push(v); mapInvoice(v); return v.id; }"""
NEWCO = """(g) => { const c = newCompany({name: "ZZ Test Reupload Traders", gstin: g.up}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  return openCompany(c.id).then(() => loadBank(c.id)).then(() => { S.tab = "sales"; S.step = null; return loadSales(c.id); }).then(() => c.id); }"""
# the outside calls stubbed: the Tally company found, the ledgers as set, nothing in Tally's day; FinCom's cloud and the
# bridge on this computer answer as each step sets (window.__enq, __rows, __copy, __ids), every call recorded
STUB = """() => { window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); };
  window.ensureTallyCompany = async () => "ZZ Test Reupload Traders"; window.syncLedgersFromTally = async () => true; window.salesVouchersIn = async () => [];
  window.tallyVia = () => "bridge"; window.tallyCoName = () => "ZZ Test Reupload Traders"; window.linkGuid = async () => ({guid: "co-guid-1"});
  window.__rpc = []; window.__calls = []; window.__sent = [];
  TCloud.on = () => true; TCloud.has = () => true; TCloud.postTargetFor = () => "";
  TCloud.rpc = async (fn, args) => { window.__rpc.push([fn, args]); if (fn === "tally_post_enqueue") return window.__enq(args); if (fn === "tally_post_copy_resend") { const c = window.__copy(args); if (c && c.throw) throw new Error(c.throw); return c; } return {ok: true}; };
  Cloud.api = async (path) => { window.__calls.push(path); return /^tally_post_ids/.test(path) ? (window.__ids || []) : []; };
  CloudPost.row = async (id) => JSON.parse(JSON.stringify((window.__rows || {})[id] || null));
  Bridge.on = () => true; Bridge.up = () => true; window.__bridgeCalls = [];
  Bridge.call = async (path) => { window.__bridgeCalls.push(path); throw {message: "not stubbed " + path}; };
  window.__copy = () => ({ok: false, state: "none", error: "FinCom's copy of Tally has no entry carrying this FinCom id, so it cannot tell whether it is in Tally. Nothing was sent."});
  Bridge.post = async (p) => { window.__sent.push(p.vouchers.map(v => v.id)); return window.__post ? window.__post(p) : CloudPost.run(SL() ? SL().cid : CO().id, p); }; }"""
STATE = "(id) => { const v = SL().list.find(v => v.id === id); return {st: v.status, at: v.postedAt || '', note: v.postNote || '', err: v.postError || '', opt: !!v.postedOptional, ovr: !!v.dupOverride}; }"
LAST = "() => window.__toasts.slice(-1)[0] || ''"
# (polish 2) a page of its own for the bank and bills Post press: FinCom Bridge's answer as window.__post says, FinCom's
# copy of Tally holding nothing for the days posted, every call recorded
STUB2 = """() => { window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); };
  window.ensureTallyCompany = async () => "ZZ Test Reupload Traders"; window.syncLedgersFromTally = async () => true; window.checkBankBalance = async () => null;
  window.tallyVia = () => "bridge"; window.__sent = []; window.__bcalls = []; window.__rpc = [];
  Object.assign(Bridge.st, {state: "up", version: "2.5.20", tallyUp: true, open: [{name: "ZZ Test Reupload Traders", port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: "ZZ Test Reupload Traders", port: 9000});
  Bridge.call = async (url) => { window.__bcalls.push(String(url)); return {ok: true, vouchers: []}; };
  TCloud.on = () => true; TCloud.has = () => true;
  TCloud.book = () => ({book: "bk-zr", from: "2026-04-01", to: "2026-11-30", company: "ZZ Test Reupload Traders", daysAt: new Date().toISOString(), state: {seen: new Date().toISOString()}});
  CloudTally.call = async () => ({ok: true, via: "cloud", vouchers: []});
  TCloud.rpc = async (fn, args) => { window.__rpc.push([fn, args]); return fn === "tally_post_copy_resend" ? window.__copy(args) : {ok: true}; };
  if (typeof PostReg === "object") Object.assign(PostReg, {readable: null, by: {}, busy: {}, missingAt: 0});
  Bridge.post = async (p) => { window.__sent.push(p.vouchers.map(v => v.id)); return window.__post(p); }; }"""
BANK2 = """async () => {
  const BK = "Zeta Bank", RCPT = "Sundry Receipts";
  const c = newCompany({name: "ZZ Test Reupload Bank", gstin: "09AAKFZ1234C1Z5"}); c.tallyName = "ZZ Test Reupload Traders"; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BK}];
  choiceConfirm(c, "bank:a1", BK); choiceConfirm(c, "postTo", "ZZ Test Reupload Traders");
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); S.tab = "bank";
  window.__bankRows = (n) => Array.from({length: n}, (_, i) => ({id: "s1-" + i, fp: "fp-reup-" + i, date: "2026-09-0" + (2 + i), debit: 0, credit: 2000 + 100 * i, narr: "NEFT CR CUSTOMER " + i,
    dec: {name: "CUSTOMER " + i, mode: "NEFT"}, ledger: i === 3 ? "Software" : RCPT, state: "ready", balOk: true, userSet: true}));
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: window.__bankRows(4), rules: [], wrules: [],
    ledgers: {list: [{name: BK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}, {name: "Software", group: "Indirect Expenses"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  try { localStorage.setItem(wideCheckKey(), String(Date.now())); } catch (e){}
  render(); return c.id; }"""
BILLS2 = """async () => {
  const c = newCompany({name: "ZZ Test Reupload Bills", gstin: "09AANFZ3202D1ZR"}); c.tallyName = "ZZ Test Reupload Traders";
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  choiceConfirm(c, "tds:professional", "TDS Payable - Professional"); choiceConfirm(c, "postTo", "ZZ Test Reupload Traders");
  await openCompany(c.id);
  const leds = ["Alpha Consultants", "Professional Charges", "TDS Payable - Professional"];
  const now = new Date().toISOString(); Ledgers.take(c.id, {list: leds.map(n => ({name: n, group: /Charges/.test(n) ? "Indirect Expenses" : /TDS/.test(n) ? "Duties & Taxes" : "Sundry Creditors"})), src: "file", at: now, srcAt: now});
  window.__bill = (id, n, no, amt) => { const e = newEntry("Manual entry"); e.id = id; Object.assign(e.x, {vendorName: n, vendorGstin: "", invoiceNo: no, invoiceDate: "2026-07-01", taxable: amt, total: amt});
    e.natureId = "professional"; e.partyLedger = n; e.expenseLedger = "Professional Charges"; S.data[S.coId].entries[e.id] = e; approve(e); return e; };
  window.postReconcile = () => 0; window.postJobStates = () => new Map(); window.remoteIdTrial = () => false; window.autoPostTo = async () => {};
  refreshStats(c.id); goStep("post", "bills"); render(); return c.id; }"""
OLD = {"id": "", "ok": True, "kind": "voucher", "byReply": True, "verified": False, "batchN": 10, "batchEnd": "45174", "company": "", "sentAt": "2026-11-18T11:23:12+05:30"}

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2); A = ctx.new_page(); A.on("pageerror", lambda e: errors.append(str(e)))
    A.goto("http://localhost:%d/" % PORT); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(800)
    G = A.evaluate(GST)
    cid = A.evaluate(NEWCO, G); A.wait_for_timeout(800)
    A.evaluate(SETL, [LED, G]); A.evaluate(STUB)
    HOLD = """([vid, old, job, hst]) => { window.__enq = (a) => ({ok: false, none: true, company: "ZZ Test Reupload Traders", dupes: [{id: vid, job, status: hst || "done"}],
        error: "These entries are held by an earlier posting (sent to Tally, or waiting to be settled there); they are not sent twice. Nothing was queued again."});
      window.__rows = {}; window.__rows[job] = {id: job, status: hst || "done", company: "", n: 10, done: 10, results: [old]}; window.__toasts = []; window.__rpc = []; }"""
    def press(n, d="2026-11-14", old=None, hst="done"):
        vid = A.evaluate(ADD, [n, d, G["k"]])
        A.evaluate(HOLD, [vid, dict(old or OLD, id=vid), "j-" + vid, hst])
        A.evaluate("() => postSalesToTally()"); A.wait_for_timeout(3000)
        return vid
    copyrpc = lambda: [a for f, a in A.evaluate("() => window.__rpc") if f == "tally_post_copy_resend"]

    print("1. the Post press, the cloud holding the invoice for an earlier posting")
    print(" a. FinCom's copy has it only as an Optional voucher: sent again by the cloud, nothing asked of Tally")
    A.evaluate("""() => { window.__copy = (a) => ({ok: true, state: "optional", job: a.p_job, id: a.p_id, released: true, resent: true, why: "FinCom's copy of Tally shows it only as an Optional voucher: posted again"}); }""")
    va = press("ZR/0457")
    st = A.evaluate(STATE, va); t = A.evaluate(LAST); c = copyrpc()
    ok(c == [{"p_job": "j-" + va, "p_id": va}], "the cloud asked to decide by its copy, for the posting that holds it (%s)" % c)
    ok(st["st"] == "ready" and "sent again" in st["err"] and A.evaluate("(id) => SL().list.find(v => v.id === id).postJob", va) == "j-" + va, "queued on that posting again, said so; not Posted (%s)" % st)
    ok(t.startswith("1 invoice was posted before by FinCom and is not in the books: sent again") and "0 posted" not in t, "the message says so, readably, no \"0 posted\" (%s)" % t)
    # (A3) an invoice whose posting is still going is left out of the next Post press
    A.evaluate("""(id) => { CloudJobs.list = [{id: 'j-' + id, client_id: SL().cid, status: 'waiting', results: []}]; window.__sent = []; window.__enq = () => ({ok: true}); }""", va)
    A.evaluate("() => postSalesToTally()"); A.wait_for_timeout(800)
    ok(A.evaluate("() => window.__sent").count([va]) == 0 and va not in sum(A.evaluate("() => window.__sent"), []), "(A3) its posting still waiting: not in the next Post press (%s)" % A.evaluate("() => window.__sent"))
    A.evaluate("() => { CloudJobs.list = []; }")
    A.evaluate("""(id) => { window.__rows['j-' + id] = {id: 'j-' + id, status: 'done', company: 'ZZ Test Reupload Traders', results: [{id, ok: true, byReply: true, verified: false, sentAt: new Date().toISOString()}]}; }""", va)
    A.evaluate("() => salesQueuedSync()"); A.wait_for_timeout(400)
    st = A.evaluate(STATE, va)
    ok(st["st"] == "posted" and not st["at"].startswith("2026-11-18") and st["err"] == "", "Posted once that posting answers (%s)" % st)
    print(" b. a regular voucher in FinCom's copy: posted before, In Tally, nothing sent")
    A.evaluate("""() => { window.__copy = (a) => ({ok: false, state: "there", job: a.p_job, id: a.p_id, vtype: "Sales", vno: "ZR/0458", day: "2026-11-14", error: "FinCom's copy of Tally has it as a regular entry; nothing was sent."}); }""")
    vb = press("ZR/0458"); st = A.evaluate(STATE, vb); t = A.evaluate(LAST)
    ok(st["st"] == "posted" and st["at"].startswith("2026-11-18") and st["note"] == "Posted before by FinCom; in Tally", "Posted before (its own date), In Tally (%s)" % st)
    ok("1 invoice was posted before by FinCom and is in Tally: not sent again" in t, "said (%s)" % t)
    print(" c. nothing in FinCom's copy, Tally's reply took the earlier posting: posted before, not sent again, said why")
    A.evaluate("""() => { window.__copy = (a) => ({ok: false, state: "none", job: a.p_job, id: a.p_id, error: "FinCom's copy of Tally has no entry carrying this FinCom id, so it cannot tell whether it is in Tally. Nothing was sent."}); }""")
    vc = press("ZR/0459"); st = A.evaluate(STATE, vc); t = A.evaluate(LAST)
    ok(st["st"] == "posted" and st["at"].startswith("2026-11-18") and st["note"] == "Posted before by FinCom, not sent again", "Posted before, not sent again (%s)" % st)
    # (polish 2) the reason never contradicts the note: when the copy cannot tell, it says when FinCom posted it, and that
    # the copy does not show it
    WHY_C = A.evaluate("() => 'Posted by FinCom on ' + fmtDate('2026-11-18') + \". FinCom's copy of Tally doesn't show it, so it can't tell if it is still there. Nothing was sent.\"")
    ok("1 invoice was posted before by FinCom and not sent again" in t and A.evaluate("(id) => SL().list.find(v => v.id === id).postWhy", vc) == WHY_C, "readable, the reason kept in plain words (%s)" % A.evaluate("(id) => SL().list.find(v => v.id === id).postWhy", vc))
    print(" d. the cloud cannot decide yet (migration 219 not run): the status kept, the red note says so")
    A.evaluate("""() => { window.__copy = () => ({throw: "Could not find the function public.tally_post_copy_resend(p_id, p_job) in the schema cache"}); }""")
    vd = press("ZR/0460"); st = A.evaluate(STATE, vd)
    ok(st["st"] == "ready" and st["err"] == "FinCom can't check this yet. Nothing was sent.", "(A2) Ready, the red note plain (%s)" % st)
    print(" e. FinCom's copy not up to date since the posting's send: the status kept, the red note says so")
    A.evaluate("""() => { window.__copy = (a) => ({ok: false, state: "unsure", copy: "optional", job: a.p_job, id: a.p_id, error: "FinCom's copy of Tally is not up to date for this company, so it cannot tell whether this entry is still in Tally. Nothing was sent."}); }""")
    ve = press("ZR/0461"); st = A.evaluate(STATE, ve); t = A.evaluate(LAST)
    ok(st["st"] == "ready" and "not up to date for this company" in st["err"] and "1 not sent: see the red note on it" in t, "(A2) Ready, the copy's age as the red note (%s; %s)" % (st, t))
    print(" f. (A1) the earlier posting FAILED (its answer not ok), nothing in the copy: never Posted; that posting's words")
    A.evaluate("""() => { window.__copy = (a) => ({ok: false, state: "none", job: a.p_job, id: a.p_id}); }""")
    vf = press("ZR/0462", old=dict(OLD, ok=False, byReply=False, message="Tally said: ledger Kappa Retail does not exist"), hst="failed"); st = A.evaluate(STATE, vf)
    ok(st["st"] == "ready" and st["err"] == "Tally said: ledger Kappa Retail does not exist" and A.evaluate("(id) => SL().list.find(v => v.id === id).postJob || ''", vf) == "j-" + vf, "(A1) Ready, that posting's words, its posting kept (%s)" % st)
    print(" g. (A3) the holding posting still going when queued: no earlier answer, no copy asked; its own answer marks it")
    A.evaluate("""() => { window.__rpc = []; window.__copy = () => ({ok: false, state: "none"}); window.__flip = setInterval(() => { for (const k in (window.__rows || {})) if (window.__rows[k].status === 'waiting') { window.__rows[k].status = 'done'; window.__rows[k].results[0].sentAt = new Date().toISOString(); } }, 2500); }""")
    vg = press("ZR/0463", hst="waiting"); A.wait_for_timeout(4000); A.evaluate("() => clearInterval(window.__flip)")
    st = A.evaluate(STATE, vg)
    ok(copyrpc() == [] and st["st"] == "posted" and not st["at"].startswith("2026-11-18") and st["note"] == "", "that posting's own answer posts it; the copy not asked (%s, %s)" % (copyrpc(), st))
    print(" h. (A4) a client posting Optional vouchers by its setting: the Optional voucher IS the posting; never sent again")
    A.evaluate("""() => { CO().createOptional = true; window.__rpc = []; window.__copy = (a) => ({ok: true, state: "optional", resent: true, released: true}); }""")
    vh = press("ZR/0464"); st = A.evaluate(STATE, vh)
    ok(copyrpc() == [] and st["st"] == "posted" and st["at"].startswith("2026-11-18") and st["note"] == "Posted before by FinCom, not sent again", "no ask of the cloud, Posted before (%s)" % st)
    A.evaluate("(id) => { SL().filter = 'done'; render(); }", vh); A.wait_for_timeout(400)
    ok(A.locator("[data-not-in-tally='%s']" % vh).count() == 0, "no \"Not in Tally? Post again\" for such a client")
    A.evaluate("() => { CO().createOptional = false; }")
    print(" i. (polish 3) the client's Optional setting off; Tally answered Optional (a voucher type Optional by default in Tally)")
    # (polish 4b) a client whose setting was never on and never stamped (the owner's case: Tally's voucher-type default
    # makes its entries Optional): with no stamp, the setting now decides
    A.evaluate("() => { CO().createOptional = false; delete CO().createOptionalAt; }")
    vi = A.evaluate(ADD, ["ZR/0465", "2026-11-14", G["k"]])
    A.evaluate("""(id) => { const v = SL().list.find(v => v.id === id); v.postJob = 'j-' + id; window.__rows = window.__rows || {};
      window.__rows['j-' + id] = {id: 'j-' + id, status: 'done', company: 'ZZ Test Reupload Traders', results: [{id, ok: true, byReply: true, verified: false, optional: true, sentAt: new Date().toISOString()}]}; }""", vi)
    A.evaluate("() => salesQueuedSync()"); A.wait_for_timeout(500)
    v = A.evaluate("(id) => { const v = SL().list.find(v => v.id === id); return {st: v.status, posted: !!v.postedOptional, sent: v.sentOptional}; }", vi)
    ok(v["st"] == "posted" and v["posted"] is True and v["sent"] is False, "Posted; Tally's answer kept as postedOptional, what FinCom sent as sentOptional false (%s)" % v)
    # the earlier bug's record: Posted, postedOptional from that posting's old answer, no sentOptional (before this field)
    vj = A.evaluate(ADD, ["ZR/0466", "2026-11-14", G["k"]])
    A.evaluate("""(id) => { const v = SL().list.find(v => v.id === id); Object.assign(v, {status: 'posted', postedAt: '2026-11-24T07:08:17.600Z', postedOptional: true, postNote: '', postError: '', postedInto: ''}); delete v.sentOptional;
      SL().filter = 'done'; SL().openId = null; render(); }""", vj)
    A.wait_for_timeout(500)
    ok(A.locator("[data-not-in-tally='%s']" % vi).count() == 1 and A.locator("[data-not-in-tally='%s']" % vj).count() == 1, "both show \"Not in Tally? Post again\" (%d, %d)" % (A.locator("[data-not-in-tally='%s']" % vi).count(), A.locator("[data-not-in-tally='%s']" % vj).count()))
    A.evaluate("""(id) => { window.__ids = [{job_id: 'j-old-' + id}]; window.__rpc = []; window.__toasts = []; window.__copy = (a) => ({ok: true, state: "deleted", job: a.p_job, id: a.p_id, released: true, resent: true}); }""", vj)
    A.locator("[data-not-in-tally='%s']" % vj).first.click(); A.wait_for_timeout(1200)
    st = A.evaluate(STATE, vj)
    ok(copyrpc() == [{"p_job": "j-old-" + vj, "p_id": vj}] and st["st"] == "ready" and "deleted in Tally: sent again" in A.evaluate(LAST), "the earlier bug's record: the copy decides (deleted: sent again) (%s; %s)" % (copyrpc(), st))
    A.evaluate("""(id) => { window.__ids = [{job_id: 'j-' + id}]; window.__rpc = []; window.__copy = (a) => ({ok: false, state: "there", vtype: "Sales", vno: "ZR/0465", day: "2026-11-14"}); }""", vi)
    A.evaluate("(id) => salesNotInTally(id)", vi); A.wait_for_timeout(500)
    ok(copyrpc() == [{"p_job": "j-" + vi, "p_id": vi}] and A.evaluate(STATE, vi)["st"] == "posted", "the one Tally called Optional: the copy asked too (%s)" % copyrpc())
    A.evaluate("() => { window.__ids = []; window.__copy = () => ({ok: false, state: 'none'}); }")
    print(" j. (polish 3, F1) a posting marked late: the Optional setting as it was when it was queued, cautiously")
    LATE = """([id, n, onAtQueue, changedAfter]) => { const co = CO(), q = '2026-11-20T10:00:00.000Z';
      co.createOptional = false; co.createOptionalAt = changedAfter ? '2026-11-20T10:05:00.000Z' : '2026-11-20T09:00:00.000Z';
      const v = SL().list.find(v => v.id === id); v.postJob = 'j-late-' + n;
      window.__rows['j-late-' + n] = {id: 'j-late-' + n, status: 'done', created_at: q, company: 'ZZ Test Reupload Traders', results: [{id: v.id, ok: true, byReply: true, verified: false, sentAt: '2026-11-20T10:00:02.000Z'}]};
      return v.id; }"""
    # on when queued, turned off while the posting waited (its stamp newer than the queued time): FinCom sent it Optional
    vk = A.evaluate(LATE, [A.evaluate(ADD, ["ZR/0467", "2026-11-14", G["k"]]), "ZR/0467", True, True]); A.evaluate("() => salesQueuedSync()"); A.wait_for_timeout(500)
    sk = A.evaluate("(id) => { const v = SL().list.find(v => v.id === id); return {st: v.status, sent: v.sentOptional}; }", vk)
    # turned off before it was queued (stamp older): sent regular
    vl = A.evaluate(LATE, [A.evaluate(ADD, ["ZR/0468", "2026-11-14", G["k"]]), "ZR/0468", False, False]); A.evaluate("() => salesQueuedSync()"); A.wait_for_timeout(500)
    sl = A.evaluate("(id) => { const v = SL().list.find(v => v.id === id); return {st: v.status, sent: v.sentOptional}; }", vl)
    ok(sk["st"] == "posted" and sk["sent"] is True, "on when queued, off while it waited: sent as Optional (%s)" % sk)
    ok(sl["st"] == "posted" and sl["sent"] is False, "off before it was queued: sent regular (%s)" % sl)
    A.evaluate("() => { CO().createOptional = false; SL().filter = 'done'; SL().openId = null; render(); }"); A.wait_for_timeout(400)
    ok(A.locator("[data-not-in-tally='%s']" % vk).count() == 0 and A.locator("[data-not-in-tally='%s']" % vl).count() == 1, "the button only on the one sent regular (%d, %d)" % (A.locator("[data-not-in-tally='%s']" % vk).count(), A.locator("[data-not-in-tally='%s']" % vl).count()))
    # bank lines and bills marked late (postReconcile, bankSentHeal): the posting's queued time handed in
    bb = A.evaluate("""() => { const co = CO(), cid = co.id, q = '2026-11-20T10:00:00.000Z', out = {};
      const mk = (id) => { const r = {id, fp: id, state: 'ready', date: '2026-11-10', narr: 'NEFT ZZ', debit: 340, credit: 0, ledger: 'Kappa Retail', dec: {name: 'Kappa Retail'}}; B().rows.push(r); return r; };
      const x = {ok: true, byReply: true, verified: false, sentAt: '2026-11-20T10:00:02.000Z'};
      co.bankOptional = false; co.bankOptionalAt = '2026-11-20T10:05:00.000Z'; const r1 = mk('stzr-l1'); bankPosted(cid, r1, x, 'ZZ Test Reupload Traders', '2026-11-20T10:00:02.000Z', {quiet: true, queuedAt: q}); out.bankAfter = r1.sentOptional;
      co.bankOptionalAt = '2026-11-20T09:00:00.000Z'; const r2 = mk('stzr-l2'); bankPosted(cid, r2, x, 'ZZ Test Reupload Traders', '2026-11-20T10:00:02.000Z', {quiet: true, queuedAt: q}); out.bankBefore = r2.sentOptional;
      const e1 = {id: 'bill-zr-l1', status: 'approved', x: {invoiceNo: 'ZB/L1', invoiceDate: '2026-11-12', total: 600, vendorName: 'Made-up Vendor'}, snapshot: {lines: []}}, e2 = Object.assign({}, e1, {id: 'bill-zr-l2', x: Object.assign({}, e1.x, {invoiceNo: 'ZB/L2'})});
      co.createOptional = false; co.createOptionalAt = '2026-11-20T10:05:00.000Z'; billPosted(cid, e1, x, 'ZZ Test Reupload Traders', '2026-11-20T10:00:02.000Z', {quiet: true, queuedAt: q}); out.billAfter = e1.sentOptional;
      co.createOptionalAt = '2026-11-20T09:00:00.000Z'; billPosted(cid, e2, x, 'ZZ Test Reupload Traders', '2026-11-20T10:00:02.000Z', {quiet: true, queuedAt: q}); out.billBefore = e2.sentOptional;
      co.bankOptional = true; const r3 = mk('stzr-l3'); bankPosted(cid, r3, x, 'ZZ Test Reupload Traders', '2026-11-20T10:00:02.000Z', {quiet: true, queuedAt: q}); out.bankOnNow = r3.sentOptional;
      co.bankOptional = false; delete co.bankOptionalAt; delete co.createOptionalAt; return out; }""")
    ok(bb == {"bankAfter": True, "bankBefore": False, "billAfter": True, "billBefore": False, "bankOnNow": True}, "bank lines and bills marked late: the same cautious rule (%s)" % bb)
    print(" k. (polish 4) the press time; a setting with no stamp; the merge that turns it off stamps it")
    vm = A.evaluate(ADD, ["ZR/0469", "2026-11-14", G["k"]])
    A.evaluate("""(id) => { CO().createOptional = false; CO().createOptionalAt = '2026-11-01T00:00:00.000Z'; window.__toasts = [];
      window.__enq = () => ({ok: true}); window.__holdOthers = SL().list.filter(v => v.status === 'ready' && v.id !== id).map(v => { v.status = 'review'; return v.id; });
      window.__post = (p) => { CO().createOptionalAt = new Date(Date.now() + 1000).toISOString();
        return {ok: true, company: 'ZZ Test Reupload Traders', results: p.vouchers.map(v => ({id: v.id, ok: true, byReply: true, verified: false, sentAt: new Date(Date.now() + 3000).toISOString()}))}; }; }""", vm)
    A.evaluate("() => postSalesToTally()"); A.wait_for_timeout(1500)
    sm = A.evaluate("(id) => { const v = SL().list.find(v => v.id === id); const o = {st: v.status, sent: v.sentOptional}; window.__post = null; (window.__holdOthers || []).forEach(k => { const w = SL().list.find(x => x.id === k); if (w) w.status = 'ready'; }); CO().createOptionalAt = '2026-11-01T00:00:00.000Z'; return o; }", vm)
    ok(sm == {"st": "posted", "sent": True}, "the Post press: the setting changed after the press, before Tally's answer: sent as Optional (%s)" % sm)
    u = A.evaluate("""() => { const q = '2026-11-20T10:00:00.000Z';
      const d = clientOptKeep({createOptional: true}, {createOptional: true}, {createOptional: false}, null);
      return {mergeOff: d.createOptional, mergeStamped: !!d.createOptionalAt,
        noStampPosted: sentOptionalAt({createOptional: false}, '', q, true), noStampRegular: sentOptionalAt({createOptional: false}, '', q, false),
        olderStampPosted: sentOptionalAt({createOptional: false, createOptionalAt: '2026-11-01T00:00:00.000Z'}, '', q, true)}; }""")
    ok(u == {"mergeOff": False, "mergeStamped": True, "noStampPosted": False, "noStampRegular": False, "olderStampPosted": False}, "a merge turning the setting off stamps it; with no stamp the setting now decides (never Tally's answer), with an older stamp too (%s)" % u)
    ok(A.evaluate("() => window.__bridgeCalls") == [], "nothing asked of FinCom Bridge or Tally (%s)" % A.evaluate("() => window.__bridgeCalls"))

    print("2. Not in Tally? Post again on a posted invoice")
    A.evaluate("() => { SL().filter = 'done'; SL().openId = null; render(); }"); A.wait_for_timeout(500)
    row = A.locator("[data-not-in-tally='%s']" % vc)
    ok(row.count() == 1 and row.first.inner_text() == "Not in Tally? Post again", "the button on the posted row (%d)" % row.count())
    # (the polish of 24-Nov-2026) the row's note is never cut short: it wraps
    cut = A.evaluate("(id) => { const b = document.querySelector(`[data-not-in-tally='${id}']`), tr = b && b.closest('tr'), s = tr && [...tr.querySelectorAll('.src.muted')].find(x => /Posted before/.test(x.textContent)); return s ? {cut: s.scrollWidth > s.clientWidth + 1, text: s.textContent} : null; }", vc)
    ok(cut and not cut["cut"] and "Posted before by FinCom, not sent again" in cut["text"], "the row's note shown whole (%s)" % cut)
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True); row.first.scroll_into_view_if_needed(); A.wait_for_timeout(200); A.screenshot(path=os.path.join(SHOTS, "1-sales-posted-row.png"))
    A.evaluate("(id) => { SL().openId = id; render(); }", vc); A.wait_for_timeout(500)
    ok(A.locator(".bk-panel [data-not-in-tally='%s']" % vc).count() == 1 and A.locator("[data-post-why='%s']" % vc).count() == 1, "the button and the reason in the invoice's panel")
    pw = A.locator("[data-post-why='%s']" % vc).first.inner_text() if A.locator("[data-post-why='%s']" % vc).count() else ""
    ok(pw.strip() == WHY_C and "not sent again:" not in pw, "(polish 2) the panel's reason says it once, without \"not sent again: … can't tell\" (%s)" % pw)
    if SHOTS:
        A.locator("[data-post-why='%s']" % vc).first.scroll_into_view_if_needed(); A.wait_for_timeout(200); A.screenshot(path=os.path.join(SHOTS, "2-sales-panel-reason.png"))
        A.locator(".bk-panel [data-not-in-tally='%s']" % vc).first.scroll_into_view_if_needed(); A.wait_for_timeout(200); A.screenshot(path=os.path.join(SHOTS, "3-sales-panel-button.png"))
    A.evaluate("() => { SL().openId = null; render(); }"); A.wait_for_timeout(300)
    A.evaluate("""(id) => { window.__ids = [{job_id: 'j-' + id}]; window.__rpc = []; window.__toasts = []; window.__calls = [];
      window.__copy = (a) => ({ok: true, state: "deleted", job: a.p_job, id: a.p_id, released: true, resent: true}); }""", vc)
    A.locator("[data-not-in-tally='%s']" % vc).first.click(); A.wait_for_timeout(1200)
    st = A.evaluate(STATE, vc); c = copyrpc(); calls = A.evaluate("() => window.__calls")
    ok(any(("fincom_id=eq." + vc) in x and "live=is.true" in x for x in calls) and c == [{"p_job": "j-" + vc, "p_id": vc}], "the posting holding it found, the cloud asked (%s)" % c)
    ok(st["st"] == "ready" and A.evaluate("(id) => SL().list.find(v => v.id === id).postJob", vc) == "j-" + vc, "queued on that posting again (%s)" % st)
    ok("deleted in Tally: sent again" in A.evaluate(LAST) and A.evaluate("(id) => SL().list.find(v => v.id === id).postWhy", vc) is None, "said; the old reason gone (%s)" % A.evaluate(LAST))
    A.evaluate("""(id) => { window.__ids = [{job_id: 'j-' + id}]; window.__copy = (a) => ({ok: false, state: "there", vtype: "Sales", vno: "ZR/0458", day: "2026-11-14"}); window.__toasts = []; }""", vb)
    A.evaluate("(id) => salesNotInTally(id)", vb); A.wait_for_timeout(500)
    ok(A.evaluate(STATE, vb)["st"] == "posted" and "posted before by FinCom; nothing was sent" in A.evaluate(LAST), "a regular voucher in the copy: stays Posted (%s)" % A.evaluate(LAST))
    A.evaluate("() => { window.__ids = []; window.__toasts = []; }")
    A.evaluate("(id) => salesNotInTally(id)", vb); A.wait_for_timeout(400)
    ok("No posting of FinCom holds" in A.evaluate(LAST), "nothing holds it: said so, nothing sent (%s)" % A.evaluate(LAST))

    print("3. a purchase bill and a bank line")
    bid = A.evaluate("""() => { const e = {id: "bill-zr-1", status: "approved", exportedAt: "2026-11-18T06:00:00.000Z", postByReply: true, postedVia: "bridge", x: {invoiceNo: "ZB/77", invoiceDate: "2026-11-12", total: 500}, snapshot: {lines: []}};
      D().entries[e.id] = e; window.__ids = [{job_id: "j-bill-1"}]; window.__rpc = [];
      window.__copy = (a) => ({ok: true, state: "deleted", job: a.p_job, id: a.p_id, released: true, resent: true}); return e.id; }""")
    A.evaluate("(id) => billNotInTally(id)", bid); A.wait_for_timeout(600)
    b = A.evaluate("(id) => { const e = D().entries[id]; return {exp: e.exportedAt, undo: e.postUndo && e.postUndo.why}; }", bid)
    ok(b["exp"] is None and "deleted in Tally" in (b["undo"] or "") and copyrpc() == [{"p_job": "j-bill-1", "p_id": bid}], "the bill: sent again on its posting, its posted mark undone with the copy's words (%s)" % b)
    rid = A.evaluate("""() => { const b = B(), r = {id: "stzr-1", fp: "stzr-1", state: "sent", date: "2026-11-10", narr: "NEFT ZZ", debit: 250, credit: 0, ledger: "Kappa Retail", sentAt: "2026-11-18T06:00:00.000Z", postedVia: "bridge", postByReply: true, tally: {company: "ZZ Test Reupload Traders"}, dec: {name: "Kappa Retail"}};
      b.rows.push(r); window.__ids = [{job_id: "j-bank-1"}]; window.__rpc = []; window.__calls = [];
      window.__copy = (a) => ({ok: true, state: "cancelled", job: a.p_job, id: a.p_id, released: true, resent: true}); return r.id; }""")
    A.evaluate("(id) => bankNotInTally(id)", rid); A.wait_for_timeout(600)
    r = A.evaluate("(id) => { const r = B().rows.find(x => x.id === id); return {st: r.state, job: r.postJob || ''}; }", rid)
    fp = A.evaluate("() => fpHash('stzr-1')")
    ok(r["st"] == "ready" and r["job"] == "j-bank-1" and any(("fincom_id=eq." + fp) in x for x in A.evaluate("() => window.__calls")), "the bank line: back to Ready on its posting, found by its FinCom id (%s)" % r)
    print("4. (A5) bills and bank lines: an earlier posting's answer from the Post press goes through the same decision")
    out = A.evaluate("""async () => { window.__rpc = []; const cid = S.coId;
      const e1 = {id: "bill-zr-2", status: "approved", x: {invoiceNo: "ZB/78", invoiceDate: "2026-11-12", total: 600, vendorName: "Made-up Vendor"}, snapshot: {lines: []}},
            e2 = {id: "bill-zr-3", status: "approved", x: {invoiceNo: "ZB/79", invoiceDate: "2026-11-12", total: 700, vendorName: "Made-up Vendor"}, snapshot: {lines: []}};
      D().entries[e1.id] = e1; D().entries[e2.id] = e2;
      window.__copy = (a) => a.p_id === "bill-zr-2" ? {ok: false, state: "unsure", error: "FinCom's copy of Tally is not up to date for this company, so it cannot tell whether this entry is still in Tally. Nothing was sent."} : {ok: false, state: "there", vtype: "Purchase", vno: "ZB/79", day: "2026-11-12"};
      const old = {ok: true, byReply: true, verified: false, sentAt: "2026-11-18T11:23:12+05:30", kind: "voucher"};
      await window.loadPart("notintally"); await postEarlier("bill", CO(), [[e1, Object.assign({id: e1.id, earlier: "j-b1"}, old)], [e2, Object.assign({id: e2.id, earlier: "j-b2"}, old)]], "ZZ Test Reupload Traders");
      const r = {id: "stzr-2", fp: "stzr-2", state: "ready", date: "2026-11-10", narr: "NEFT ZZ", debit: 250, credit: 0, ledger: "Kappa Retail", dec: {name: "Kappa Retail"}};
      B().rows.push(r); window.__copy = () => ({ok: true, state: "deleted", resent: true, released: true});
      await postEarlier("bank", CO(), [[r, Object.assign({id: r.id, earlier: "j-k1"}, old)]], "ZZ Test Reupload Traders");
      return {e1: {exp: e1.exportedAt || null, err: e1.postError || ""}, e2: {exp: e2.exportedAt || null}, r: {st: r.state, job: r.postJob || "", err: r.postError || ""}}; }""")
    ok(out["e1"]["exp"] is None and "not up to date" in out["e1"]["err"], "a bill, the copy not up to date: not posted, the red note says so (%s)" % out["e1"])
    ok(bool(out["e2"]["exp"]) and out["e2"]["exp"].startswith("2026-11-18"), "a bill in Tally by the copy: posted before, its earlier date (%s)" % out["e2"])
    ok(out["r"]["st"] == "ready" and out["r"]["job"] == "j-k1" and "sent again" in out["r"]["err"], "a bank line not in the books: queued on its posting again (%s)" % out["r"])
    print("5. (the polish) bank lines of a client posting bank entries as Optional (bankOptional): never asked, no button")
    out = A.evaluate("""async () => { window.__rpc = []; CO().bankOptional = true;
      const r = {id: "stzr-3", fp: "stzr-3", state: "ready", date: "2026-11-10", narr: "NEFT ZZ", debit: 300, credit: 0, ledger: "Kappa Retail", dec: {name: "Kappa Retail"}};
      B().rows.push(r); await postEarlier("bank", CO(), [[r, {id: r.id, earlier: "j-k2", ok: true, byReply: true, verified: false, sentAt: "2026-11-18T11:23:12+05:30"}]], "ZZ Test Reupload Traders");
      const s = {id: "stzr-4", fp: "stzr-4", state: "sent", date: "2026-11-10", narr: "NEFT ZZ", debit: 310, credit: 0, ledger: "Kappa Retail", dec: {name: "Kappa Retail"}, sentAt: "2026-11-18T06:00:00.000Z", postedVia: "bridge"};
      B().rows.push(s); window.__toasts = []; await bankNotInTally(s.id);
      const o = {rpc: window.__rpc.length, st: r.state, sent: r.sentAt || "", t: window.__toasts.slice(-1)[0] || "", optSales: NotInTally.optional(CO()), optBank: NotInTally.optional(CO(), "bank")};
      CO().bankOptional = false; return o; }""")
    ok(out["rpc"] == 0 and out["st"] == "sent" and out["sent"].startswith("2026-11-18"), "a bank line of such a client: not asked, posted before (%s)" % out)
    ok("Optional vouchers by its setting" in out["t"] and out["optBank"] is True and out["optSales"] is False, "its button says so and sends nothing; bankOptional is the bank's own setting (%s)" % out)
    print("5b. (polish 2, 3) a line FinCom sent as an Optional voucher (sentOptional) counts as Optional, whatever the setting is now")
    out = A.evaluate("""async () => { window.__rpc = []; window.__toasts = []; CO().bankOptional = false; CO().createOptional = false;
      const old = {ok: true, byReply: true, verified: false, sentAt: "2026-11-18T11:23:12+05:30"};
      const r = {id: "stzr-5", fp: "stzr-5", state: "ready", date: "2026-11-10", narr: "NEFT ZZ", debit: 320, credit: 0, ledger: "Kappa Retail", dec: {name: "Kappa Retail"}, sentOptional: true};
      B().rows.push(r); const lineK = await postEarlier("bank", CO(), [[r, Object.assign({id: r.id, earlier: "j-k5"}, old)]], "ZZ Test Reupload Traders");
      const e = {id: "bill-zr-5", status: "approved", sentOptional: true, x: {invoiceNo: "ZB/85", invoiceDate: "2026-11-12", total: 650, vendorName: "Made-up Vendor"}, snapshot: {lines: []}};
      D().entries[e.id] = e; const lineB = await postEarlier("bill", CO(), [[e, Object.assign({id: e.id, earlier: "j-b5"}, old)]], "ZZ Test Reupload Traders");
      const o = {rpc: window.__rpc.length, toasts: window.__toasts.length, rst: r.state, exp: e.exportedAt || null, lineK, lineB};
      const s = {id: "stzr-6", fp: "stzr-6", state: "sent", date: "2026-11-10", narr: "NEFT ZZ", debit: 330, credit: 0, ledger: "Kappa Retail", dec: {name: "Kappa Retail"}, sentAt: "2026-11-18T06:00:00.000Z", postedVia: "bridge", sentOptional: true};
      B().rows.push(s); window.__ids = [{job_id: "j-k6"}]; await bankNotInTally(s.id); o.tBank = window.__toasts.slice(-1)[0] || "";
      const e2 = {id: "bill-zr-6", status: "approved", exportedAt: "2026-11-18T06:00:00.000Z", postByReply: true, postedVia: "bridge", sentOptional: true, x: {invoiceNo: "ZB/86", invoiceDate: "2026-11-12", total: 660}, snapshot: {lines: []}};
      D().entries[e2.id] = e2; await billNotInTally(e2.id); o.tBill = window.__toasts.slice(-1)[0] || ""; o.rpc2 = window.__rpc.length;
      o.optLine = NotInTally.optional(CO(), "bank", s); o.optNone = NotInTally.optional(CO(), "bank", {});
      bankClearPosting(s); o.cleared = s.postedOptional === true || "sentOptional" in s;
      window.__ids = []; return o; }""")
    ok(out["rpc"] == 0 and out["rst"] == "sent" and bool(out["exp"]) and out["exp"].startswith("2026-11-18"), "a bank line and a bill posted as Optional: not asked, posted before (%s)" % out)
    ok(out["toasts"] == 0 and "bank line was posted before by FinCom and not sent again" in (out["lineK"] or "") and "bill was posted before by FinCom and not sent again" in (out["lineB"] or ""), "(polish 2) postEarlier gives its line back and shows no toast of its own (%s)" % out)
    ok(out["rpc2"] == 0 and "Optional" in out["tBank"] and "Optional" in out["tBill"] and out["optLine"] is True and out["optNone"] is False, "their buttons say so and send nothing (%s; %s)" % (out["tBank"], out["tBill"]))
    ok(out["cleared"] is False, "a bank line's posting cleared clears its Optional mark too")
    vo = A.evaluate("""() => { const v = SL().list.find(v => v.status === 'posted' && !v.sentOptional && v.postedVia !== 'file'); v.sentOptional = true; SL().filter = 'done'; SL().openId = null; render(); return v.id; }""")
    A.wait_for_timeout(400)
    ok(A.locator("[data-not-in-tally='%s']" % vo).count() == 0, "an invoice FinCom sent as an Optional voucher: no \"Not in Tally? Post again\"")
    A.evaluate("(id) => { delete SL().list.find(v => v.id === id).sentOptional; render(); }", vo)
    ok(A.evaluate("() => window.__bridgeCalls") == [], "nothing asked of FinCom Bridge or Tally at all")

    print("6. (polish 2) the bank and bills Post press itself, FinCom Bridge's answer stubbed")
    P = ctx.new_page(); P.on("pageerror", lambda e: errors.append(str(e)))
    P.goto("http://localhost:%d/" % PORT); P.wait_for_timeout(2500); P.evaluate(READY); P.wait_for_timeout(800)
    P.evaluate(STUB2); P.evaluate(BANK2); P.wait_for_timeout(500)
    print(" a. a whole partial batch of an earlier posting (Tally made 3 of 4, one ledger missing), each answer carrying earlier")
    P.evaluate("""() => { window.__rpc = []; window.__toasts = []; window.__copy = (a) => ({ok: false, state: "none", job: a.p_job, id: a.p_id});
      const at = "2026-11-18T11:23:12+05:30";
      window.__post = (p) => ({ok: true, company: "ZZ Test Reupload Traders", results: p.vouchers.map(v => ({id: v.id, kind: "voucher", ok: false, needsReview: true, accepted: true, earlier: "j-old-bank",
        created: 3, altered: 0, errors: 1, batchN: 4, batchEnd: "5004", sentAt: at, lineError: ["Ledger &apos;Software&apos; does not exist!"],
        message: "Tally's reply: created 3 of 4, errors 1, Ledger 'Software' does not exist!"}))}); }""")
    P.evaluate("() => postBankToTally()"); P.wait_for_timeout(1500)
    R = P.evaluate("() => B().rows.map(r => ({id: r.id, st: r.state, err: r.postError || '', job: r.postJob || ''}))")
    asked = [a for f, a in P.evaluate("() => window.__rpc") if f == "tally_post_copy_resend"]
    ok(P.evaluate("() => window.__sent.length") == 1 and len(R) == 4, "the four lines went to the (stubbed) bridge once (%s)" % P.evaluate("() => window.__sent"))
    ok(all(r["st"] == "ready" for r in R) and not any("Tally refused this line" in r["err"] for r in R), "no line is marked posted or refused from the split (%s)" % R)
    # (next-fix-gone-repost) a bank line is asked by its FinCom id (the posting holds the line under it; a statement uploaded
    # again gives the line a new id); this cloud of the test has no migration 223, so one by one
    ok(sorted(a["p_id"] for a in asked) == sorted(P.evaluate("() => B().rows.map(r => fpHash(r.fp || r.id))")) and all(a["p_job"] == "j-old-bank" for a in asked), "FinCom's copy is asked for each, by its FinCom id, for that earlier posting (%s)" % asked)
    ok(all("created 3 of 4" in r["err"] for r in R), "each keeps that posting's words as its red note (%s)" % R[0])
    t = P.evaluate(LAST); rp = P.evaluate("() => (B().postReport || {}).earlier || ''")
    ok(t.startswith("4 not sent: see the red note on each") and "0 posted" not in t, "the toast the sales way, no \"0 posted\" (%s)" % t)
    ok(rp == "4 not sent: see the red note on each", "and the line in the posting's report (%s)" % rp)
    P.evaluate("() => { B().filter = 'all'; render(); }"); P.wait_for_timeout(400)
    br_t = P.inner_text("[data-bank-report]") if P.locator("[data-bank-report]").count() else ""
    ok("4 not sent: see the red note on each" in br_t, "shown in the report on the page")
    ok("0 in Tally (verified)" not in br_t, "(F2) no \"0 in Tally (verified)\" when only earlier lines are reported (%s)" % br_t.replace("\n", " ")[:200])
    print(" b. an earlier posting Tally took, a regular voucher in the copy: posted before, said once")
    P.evaluate("""() => { const b = B(); b.rows = window.__bankRows(1); b.postReport = null; b.postedTags = {}; window.__rpc = []; window.__toasts = []; window.__sent = [];
      window.__copy = (a) => ({ok: false, state: "there", vtype: "Receipt", vno: "77", day: "2026-09-02"});
      window.__post = (p) => ({ok: true, company: "ZZ Test Reupload Traders", results: p.vouchers.map(v => ({id: v.id, kind: "voucher", ok: true, byReply: true, verified: false, earlier: "j-old-b2", sentAt: "2026-11-18T11:23:12+05:30"}))}); }""")
    P.evaluate("() => postBankToTally()"); P.wait_for_timeout(1500)
    t = P.evaluate(LAST); st = P.evaluate("() => B().rows[0].state")
    ok(st == "sent" and t == "1 bank line was posted before by FinCom and is in Tally: not sent again.", "In Tally, the toast one plain line (%s; %s)" % (st, t))
    ok(len(P.evaluate("() => window.__toasts")) == 1, "one toast, not two (%s)" % P.evaluate("() => window.__toasts"))
    print(" c. (polish 2) a bank line posted as an Optional voucher: its button not shown, whatever the setting")
    P.evaluate("""() => { const b = B(); b.rows = window.__bankRows(3); b.rows.forEach(r => { r.state = 'sent'; r.sentAt = new Date().toISOString(); r.postedVia = 'bridge'; r.postByReply = true; r.tally = {company: 'ZZ Test Reupload Traders'}; });
      b.rows[2].sentOptional = true; b.rows[1].postedOptional = true; b.filter = 'done'; b.drawer = null; render(); }""")
    P.wait_for_timeout(500)
    cnt = lambda q: P.locator(q).count()
    ok(cnt("[data-not-in-tally='s1-1']") >= 1 and cnt("[data-not-in-tally='s1-2']") == 0, "on the rows: the regular one (Tally called it Optional) has it, the one FinCom sent as Optional not (%d, %d)" % (cnt("[data-not-in-tally='s1-1']"), cnt("[data-not-in-tally='s1-2']")))
    P.evaluate("() => { B().drawer = 's1-1'; render(); }"); P.wait_for_timeout(300); d1 = cnt("[data-drawer-act='notintally']")
    P.evaluate("() => { B().drawer = 's1-2'; render(); }"); P.wait_for_timeout(300); d2 = cnt("[data-drawer-act='notintally']")
    P.evaluate("() => { B().drawer = null; render(); }")
    ok(d1 == 1 and d2 == 0, "and in the line's drawer (%d, %d)" % (d1, d2))
    print(" d. bills: an earlier posting Tally took, a regular voucher in the copy")
    P.evaluate(BILLS2); P.wait_for_timeout(500)
    P.evaluate("""() => { window.__bill("zb-1", "Alpha Consultants", "ZB/91", 1000); window.__rpc = []; window.__toasts = []; window.__sent = [];
      window.__copy = (a) => ({ok: false, state: "there", vtype: "Journal", vno: "J-91", day: "2026-07-01"});
      window.__post = (p) => ({ok: true, company: "ZZ Test Reupload Traders", results: p.vouchers.map(v => ({id: v.id, kind: "voucher", ok: true, byReply: true, verified: false, earlier: "j-old-bill", sentAt: "2026-11-18T11:23:12+05:30"}))}); }""")
    P.evaluate("() => postBillsToTally()"); P.wait_for_timeout(1500)
    t = P.evaluate(LAST); bp = P.evaluate("() => (S.billPost || {}).earlier || ''"); ex = P.evaluate("() => D().entries['zb-1'].exportedAt || ''")
    ok(ex.startswith("2026-11-18") and t == "1 bill was posted before by FinCom and is in Tally: not sent again.", "posted before, the toast the sales way (%s; %s)" % (ex, t))
    ok(bp == "1 bill was posted before by FinCom and is in Tally: not sent again" and len(P.evaluate("() => window.__toasts")) == 1, "the line in S.billPost, one toast (%s; %s)" % (bp, P.evaluate("() => window.__toasts")))
    P.wait_for_timeout(300)
    pr_t = P.inner_text("[data-post-result]") if P.locator("[data-post-result]").count() else ""
    ok(bp and bp in pr_t, "and on the Post screen's result line")
    ok(pr_t.strip().startswith(bp) and "0 in Tally (verified)" not in pr_t, "(F2) the line starts with it, no \"0 in Tally (verified)\" (%s)" % pr_t)
    if SHOTS:
        P.locator("[data-post-result]").first.scroll_into_view_if_needed(); P.wait_for_timeout(200); P.screenshot(path=os.path.join(SHOTS, "4-bills-post-result.png"))
    print("7. (polish 4) the press time and the late paths on the bank and bills Post press")
    # bills: the setting changed between the press and Tally's answer
    P.evaluate("""() => { window.__bill("zb-2", "Alpha Consultants", "ZB/92", 1100); const co = CO(); co.createOptional = false; co.createOptionalAt = '2026-11-01T00:00:00.000Z';
      window.__post = (p) => { co.createOptionalAt = new Date(Date.now() + 1000).toISOString();
        return {ok: true, company: 'ZZ Test Reupload Traders', results: p.vouchers.map(v => ({id: v.id, ok: true, byReply: true, verified: false, sentAt: new Date(Date.now() + 3000).toISOString()}))}; }; }""")
    P.evaluate("() => postBillsToTally()"); P.wait_for_timeout(1500)
    sb = P.evaluate("() => { const e = D().entries['zb-2']; return {exp: !!e.exportedAt, sent: e.sentOptional}; }")
    ok(sb == {"exp": True, "sent": True}, "a bill: the setting changed after the press: sent as Optional (%s)" % sb)
    P.evaluate(BANK2); P.wait_for_timeout(500)
    P.evaluate("""() => { const co = CO(); co.bankOptional = false; co.bankOptionalAt = '2026-11-01T00:00:00.000Z'; const b = B(); b.rows = window.__bankRows(1); b.postedTags = {}; b.postReport = null;
      window.__post = (p) => { co.bankOptionalAt = new Date(Date.now() + 1000).toISOString();
        return {ok: true, company: 'ZZ Test Reupload Traders', results: p.vouchers.map(v => ({id: v.id, kind: 'voucher', ok: true, byReply: true, verified: false, sentAt: new Date(Date.now() + 3000).toISOString()}))}; }; }""")
    P.evaluate("() => postBankToTally()"); P.wait_for_timeout(1500)
    sk = P.evaluate("() => ({st: B().rows[0].state, sent: B().rows[0].sentOptional})")
    ok(sk == {"st": "sent", "sent": True}, "a bank line: the setting changed after the press: sent as Optional (%s)" % sk)
    # bankSentHeal: the register's queued time (queued_at), and the bridge job's start (startedAt)
    hl = P.evaluate("""async () => { const co = CO(), cid = co.id, q = Date.parse('2026-11-20T10:00:00.000Z'), iso = (ms) => new Date(q + ms).toISOString();
      if (typeof bankSentHeal !== 'function') return {missing: true};
      co.bankOptional = false; co.bankOptionalAt = iso(1000);
      const b = B(); b.rows = window.__bankRows(2); b.rows.forEach((r, i) => { r.postJob = 'j-heal-' + i; }); b.postedTags = {};
      const reg0 = window.postRegOf, call0 = Bridge.call, load0 = PostReg.load;
      PostReg.load = async () => null;
      window.postRegOf = (c, id) => id === 's1-0' ? {state: 'in_tally', queued_at: iso(0), sent_at: iso(2000), changed_at: iso(2000), job_id: 'j-heal-0', entry_id: id, source: 'reply', company: 'ZZ Test Reupload Traders'} : undefined;
      Bridge.call = async (url) => /^\/jobs\?id=j-heal-1/.test(url) ? {id: 'j-heal-1', status: 'done', company: 'ZZ Test Reupload Traders', startedAt: iso(0), results: [{id: 's1-1', ok: true, byReply: true, verified: false, sentAt: iso(2000)}]} : call0(url);
      try { await bankSentHeal(cid, b.rows, 'ZZ Test Reupload Traders', null); }
      finally { window.postRegOf = reg0; Bridge.call = call0; PostReg.load = load0; }
      return {reg: {st: b.rows[0].state, sent: b.rows[0].sentOptional}, job: {st: b.rows[1].state, sent: b.rows[1].sentOptional}}; }""")
    ok(hl.get("reg") == {"st": "sent", "sent": True}, "bankSentHeal, the register's line: its queued_at, the stamp after it: sent as Optional (%s)" % hl)
    ok(hl.get("job") == {"st": "sent", "sent": True}, "bankSentHeal, the bridge's job record: its startedAt, the stamp after it: sent as Optional (%s)" % hl)
    ok(P.evaluate("() => window.__bcalls.filter(u => /^\\/(vouchers|ledgerlines|tags|daybook)/.test(u))") == [], "nothing read from Tally")
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
