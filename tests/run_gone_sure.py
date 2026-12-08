"""python3 run_gone_sure.py - a posted bank line goes back to Ready only when FinCom is sure it was deleted in Tally
(next-fix-gone-sure, the owner 08-Dec-2026: "flip only when sure"). On staging 144 lines of one client went back to ready
by FinCom's tag alone (src/js/96-not-in-tally.js bankCopyGone), 19 of them still in Tally: a Post press would have put
them in twice. Now a line goes back to ready ONLY when (a) FinCom's copy has read the voucher's day for that book after
the line was posted, (b) the voucher is missing by FinCom's tag AND by Tally's own id recorded at posting, (c) the copy is
of the Tally company the line was posted into; otherwise it says "Checking with Tally — not posted again yet" (not Ready,
not counted by Post) and is asked again by itself on the next read. Made-up data only; FinCom's cloud and the Bridge
stubbed in the page. Checked:
  1. the copy read when the Bank screen opens: deleted (day read again, gone by tag and id, same company) -> ready;
     the day not read again since posting, a copy of another company, a line the posting register marked In Tally
     after the copy last read -> Checking (one state only: never the register's In Tally as well); the tag edited away
     in Tally but its id live -> as it was; a line a person released ("Not in Tally? Post again") -> unchanged; the
     Post count and the Ready tab agree; the read is the one read as before; nothing sent to Tally
  2. the next read (the day read again): the waiting line goes back to ready by itself; the others still wait; one
     taken back by a person is no longer Checking
  3. the "no longer in Tally" banner (TallyProof.checkBank) counts only the sure lines
Run on the React build: TDSDESK_SITE=../app/dist-test SYNC_PORT=8964 python3 run_gone_sure.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("SYNC_PORT") or 8964)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CONAME = "ZZ Test Sure Traders"
CHECK = "Checking with Tally — not posted again yet"
SENT = "2026-11-23T10:11:59.000Z"
DEL = "2026-11-27T10:20:00.000Z"
READ = "2026-12-01T09:00:00.000Z"
# FinCom's cloud copy (window.__copy: {fincom_id, guid, deleted_at}) answers a read by FinCom's tags, by Tally's ids, or both
STUB = """([co, READ]) => { window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); };
  window.ensureTallyCompany = async () => co; window.syncLedgersFromTally = async () => true; window.checkBankBalance = async () => null;
  window.tallyVia = () => "bridge"; window.__sent = []; window.__bcalls = []; window.__api = []; window.__copy = [];
  Object.assign(Bridge.st, {state: "up", version: "2.5.20", tallyUp: true, open: [{name: co, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: co, port: 9000});
  Bridge.call = async (url) => { window.__bcalls.push(String(url)); return {ok: true, vouchers: []}; };
  Bridge.post = async (p) => { window.__sent.push(p); return {ok: true, results: []}; };
  TCloud.on = () => true; TCloud.has = () => true; TCloud.postTargetFor = () => "";
  window.__book = {book: "bk-sure", from: "2026-04-01", to: "2026-11-30", company: co, daysAt: READ, state: {doneTo: "20261130", skipped: []}};
  TCloud.book = () => window.__book;
  CloudTally.call = async () => ({ok: true, via: "cloud", vouchers: []});
  TCloud.rpc = async () => ({ok: true});
  Cloud.api = async (path) => { const p = decodeURIComponent(path); window.__api.push(p);
    if (!/^tally_vouchers\\?/.test(p)) return [];
    const list = (k) => { const m = new RegExp(k + "[.=]in\\\\.\\\\(([^)]*)\\\\)").exec(p); return m ? m[1].split(",").map(s => s.replace(/"/g, "")) : []; };
    const f = list("fincom_id"), g = list("guid"), liveOnly = /deleted_at=is\\.null/.test(p);
    return window.__copy.filter(v => (f.includes(v.fincom_id) || g.includes(v.guid)) && !(liveOnly && v.deleted_at)).map(v => Object.assign({cancelled: false}, v)); };
  if (typeof PostReg === "object") Object.assign(PostReg, {readable: null, by: {}, busy: {}, missingAt: 0}); }"""
BANK = """async (co) => {
  const BK = "Zeta Bank", RCPT = "Sundry Receipts";
  const c = newCompany({name: "ZZ Test Sure Bank", gstin: "09AAKFZ1234C1Z5"}); c.tallyName = co; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BK}];
  choiceConfirm(c, "bank:a1", BK); choiceConfirm(c, "postTo", co);
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); S.tab = "bank";
  window.__line = (id, fp, i, more) => Object.assign({id, fp, date: "2026-09-" + String(2 + i).padStart(2, "0"), debit: 0, credit: 2000 + 100 * i, narr: "NEFT CR MADE-UP CUSTOMER " + i,
    dec: {name: "MADE-UP CUSTOMER " + i, mode: "NEFT"}, ledger: RCPT, state: "ready", balOk: true, userSet: true}, more || {});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: [], rules: [], wrules: [],
    ledgers: {list: [{name: BK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  try { localStorage.setItem(wideCheckKey(), String(Date.now())); } catch (e){}
  return c.id; }"""
SETUP = """([co, SENT, DEL, READ]) => { const b = B(), day = (i) => "202609" + String(2 + i).padStart(2, "0"), now = new Date().toISOString();
  // (tally.at: shown under Posted, not the older ones; when it was posted is its sentAt)
  const sent = (i, more) => Object.assign({state: "sent", sentAt: SENT, postedVia: "bridge", postVerified: true, tally: {guid: "g-" + i, company: co, vchDate: day(i), at: now}}, more || {});
  b.rows = [
    window.__line("s1-1", "fp-1", 1, sent(1)),                                                       // deleted: sure
    window.__line("s1-2", "fp-2", 2, sent(2)),                                                       // its day still to be read again
    window.__line("s1-3", "fp-3", 3, sent(3)),                                                       // tag edited away, id live
    window.__line("s1-4", "fp-4", 4, sent(4, {tally: {guid: "g-4", company: "ZZ Another Company", vchDate: day(4), at: now}})),   // posted into another company
    window.__line("s1-5", "fp-5", 5, {postJob: "j-rel", postError: "Not in Tally: sent again (released by a person)."}),          // released by a person
    window.__line("s1-6", "fp-6", 6, {state: "intally", matchedAt: now, tallyHow: "posted by FinCom on 23-Nov-2026", tallyRef: "Receipt · 77", byReg: now}),  // the register's In Tally after the copy's read
    window.__line("s1-7", "fp-7", 7, sent(7)),                                                       // live by its tag: in Tally
    window.__line("s1-8", "fp-8", 8)];                                                               // a plain ready line
  b.postedTags[fpHash("fp-6")] = now;
  window.__book.state.skipped = [day(2)];
  const row = (i, more) => Object.assign({fincom_id: fpHash("fp-" + i), guid: "g-" + i, deleted_at: DEL}, more || {});
  window.__copy = [row(1), row(2), row(3), {fincom_id: null, guid: "g-3", deleted_at: null}, row(4), row(5), row(6, {guid: "g-6x"}), row(7, {deleted_at: null})].map(v => v.fincom_id === fpHash("fp-3") ? Object.assign(v, {guid: "g-3old"}) : v);
  // the posting register: In Tally for the line it marked (its stamp is never laid over Checking)
  const reg = {fincom_id: fpHash("fp-6"), entry_id: "s1-6", kind: "bank", company: co, state: "in_tally", master_id: "9006", vch_type: "Receipt", vch_no: "77", vch_date: "2026-09-08", source: "reply", changed_at: now, sent_at: SENT, job_id: "j-6"};
  TCloud.st = TCloud.st || {}; TCloud.st[b.cid] = {books: [window.__book]};
  PostReg.load = async () => {}; PostReg.readable = true; PostReg.by[b.cid] = {at: Date.now(), got: Date.now(), key: PostReg.key(b.cid), m: new Map([["s1-6", reg], [reg.fincom_id, reg]]), rows: [reg], sg: "x"};
  if (typeof BankCopyGone === "object") BankCopyGone.at = {}; window.__toasts = []; window.__api = []; window.__sent = []; S.tab = "bank"; b.filter = "all"; render(); }"""
ROWS = "() => Object.fromEntries(B().rows.map(r => [r.id, {st: r.state, err: r.postError || '', chk: !!r.goneCheck, gone: !!r.goneFromTally, copy: !!r.copyGone}]))"
ROWTEXT = """(id) => { const el = document.querySelector('#app [data-row-open="' + CSS.escape(id) + '"]'); const tr = el && (el.closest('tr') || el.closest('[role=row]') || el.parentElement.parentElement); return tr ? tr.innerText : ''; }"""

with sync_playwright() as p:
    br = p.chromium.launch()
    P = br.new_page(viewport={"width": 1440, "height": 900}); P.on("pageerror", lambda e: errors.append(str(e)))
    P.goto("http://localhost:%d/" % PORT); P.wait_for_timeout(2500); P.evaluate(READY); P.wait_for_timeout(800)
    P.evaluate(STUB, [CONAME, READ]); cid = P.evaluate(BANK, CONAME); P.wait_for_timeout(400)

    print("1. the copy read when the Bank screen opens")
    P.evaluate(SETUP, [CONAME, SENT, DEL, READ]); P.wait_for_timeout(1500)
    R = P.evaluate(ROWS)
    ok(R["s1-1"]["st"] == "ready" and "Deleted in Tally" in R["s1-1"]["err"] and not R["s1-1"]["chk"], "deleted in Tally, its day read again, gone by tag and id, same company: ready to post again (%s)" % R["s1-1"])
    ok(R["s1-2"]["st"] == "sent" and R["s1-2"]["chk"], "its day not read again since it was posted: not ready, Checking (%s)" % R["s1-2"])
    ok(R["s1-3"]["st"] == "sent" and not R["s1-3"]["chk"] and not R["s1-3"]["err"], "its tag edited away in Tally, Tally's id still live: as it was (%s)" % R["s1-3"])
    ok(R["s1-4"]["st"] == "sent" and R["s1-4"]["chk"], "posted into another Tally company than the copy's: not ready, Checking (%s)" % R["s1-4"])
    ok(R["s1-5"]["st"] == "ready" and R["s1-5"]["err"].startswith("Not in Tally: sent again") and not R["s1-5"]["copy"] and not R["s1-5"]["chk"], "released by a person: unchanged (%s)" % R["s1-5"])
    ok(R["s1-6"]["st"] == "intally" and R["s1-6"]["chk"], "In Tally by the posting register, the copy not read since: not ready, Checking (%s)" % R["s1-6"])
    ok(R["s1-7"]["st"] == "sent" and not R["s1-7"]["chk"], "live by its tag: as it was (%s)" % R["s1-7"])
    P.evaluate("() => { PostStep.memo = null; if (typeof postRegStep === 'function') return postRegStep(B().cid, {noDraw: true}); }"); P.wait_for_timeout(500)
    R2 = P.evaluate(ROWS)
    ok(R2["s1-6"] == R["s1-6"] and R2["s1-2"] == R["s1-2"], "the posting register's marking leaves the Checking lines as they are (%s)" % R2["s1-6"])
    P.evaluate("() => { bankTabGo('done'); }"); P.wait_for_timeout(800)
    t2, t4, t6, t3 = [P.evaluate(ROWTEXT, k) for k in ("s1-2", "s1-4", "s1-6", "s1-3")]
    ok(CHECK in t2 and CHECK in t4 and CHECK in t6 and CHECK not in t3, "the waiting lines say '%s' (%r)" % (CHECK, t6[:160]))
    ok(t6 and "In Tally by FinCom" not in t6 and "Posted to Tally" not in t6 and "Already in Tally" not in t6 and "Ready to post" not in t6, "one state only: no register stamp, no In Tally, no Ready beside Checking (%r)" % t6[:200])
    tc = P.evaluate("() => tabCounts(B().rows)")
    pn = P.evaluate("() => { const el = document.querySelector('#app [data-bank-post]'); return el ? Number(el.getAttribute('data-post-n')) : -1; }")
    ok(tc["ready"] == 3 and tc["post"] == 3 and pn == 3, "Post count and the Ready tab agree: the sure line, the released one and the plain ready one (ready %s, post %s, button %s)" % (tc["ready"], tc["post"], pn))
    tv = [a for a in P.evaluate("() => window.__api") if a.startswith("tally_vouchers?select=fincom_id,guid,deleted_at")]
    ok(len(tv) == 1 and "fincom_id.in.(" in tv[0] and "guid.in.(" in tv[0], "one read of the copy, by tags and ids at once (%s)" % [a[:90] for a in tv])
    t = [x for x in P.evaluate("() => window.__toasts") if "deleted in Tally" in x]
    ok(t == ["1 bank line was deleted in Tally: it is ready to post again."], "the toast counts the sure line only (%s)" % t)
    ok(P.evaluate("() => window.__sent.length") == 0 and P.evaluate("() => window.__bcalls.filter(u => u !== '/wake')") == [], "nothing sent to Tally by itself")

    print("2. the next read: the day read again")
    P.evaluate("""() => { const b = B(); window.__book.state.skipped = []; window.__book.daysAt = new Date(Date.now() + 60000).toISOString();
      BankCopyGone.at = {}; window.__toasts = []; render(); }"""); P.wait_for_timeout(1500)
    R = P.evaluate(ROWS)
    ok(R["s1-2"]["st"] == "ready" and "Deleted in Tally" in R["s1-2"]["err"] and not R["s1-2"]["chk"], "the line whose day is read again goes back to ready by itself (%s)" % R["s1-2"])
    ok(R["s1-4"]["st"] == "sent" and R["s1-4"]["chk"], "the other company's line still waits (%s)" % R["s1-4"])
    ok(R["s1-6"]["st"] == "ready" and R["s1-6"]["copy"] and not R["s1-6"]["chk"], "the register's line, its day read after the register marked it: ready, and the register leaves it so (%s)" % R["s1-6"])
    P.evaluate("() => { const r = B().rows.find(x => x.id === 's1-4'); bankClearPosting(r, 'ready'); }")
    ok(not P.evaluate("() => !!B().rows.find(x => x.id === 's1-4').goneCheck"), "a line taken back by a person is no longer Checking")

    print("3. the 'no longer in Tally' banner counts only the sure lines")
    P.evaluate("""([co, SENT, DEL]) => { const b = B(), day = (i) => "202609" + String(2 + i).padStart(2, "0");
      const sent = (i, more) => Object.assign({state: "sent", sentAt: SENT, postedVia: "bridge", postVerified: true, tally: {guid: "g-" + i, company: co, vchDate: day(i), at: SENT}}, more || {});
      b.rows = [window.__line("s3-1", "fp-31", 1, sent(1)), window.__line("s3-2", "fp-32", 2, sent(2)), window.__line("s3-3", "fp-33", 3, sent(3, {tally: {guid: "g-3", company: "ZZ Another Company", vchDate: day(3), at: SENT}})),
        window.__line("s3-4", "fp-34", 4, sent(4))];
      window.__book.state.skipped = [day(4)];
      window.__copy = [{fincom_id: fpHash("fp-31"), guid: "g-1", deleted_at: DEL}, {fincom_id: fpHash("fp-32"), guid: "g-2new", deleted_at: null}, {fincom_id: fpHash("fp-33"), guid: "g-3", deleted_at: DEL}, {fincom_id: fpHash("fp-34"), guid: "g-4", deleted_at: DEL}];
      TallyProof.hasDel = null; TallyProof.bankAt = {}; BankCopyGone.at = {}; BankCopyGone.at[b.cid] = Date.now(); window.__api = []; }""", [CONAME, SENT, DEL])
    n = P.evaluate("() => TallyProof.checkBank(B().cid, true)"); P.wait_for_timeout(300)
    R = P.evaluate(ROWS); tc = P.evaluate("() => tabCounts(B().rows)")
    ok(R["s3-1"]["gone"] and not R["s3-2"]["gone"] and not R["s3-3"]["gone"] and not R["s3-4"]["gone"] and tc["gone"] == 1,
       "gone by id and tag, day read, same company: counted; live by its tag, another company, day not read: not (%s)" % {k: R[k]["gone"] for k in R})
    tv = [a for a in P.evaluate("() => window.__api") if a.startswith("tally_vouchers?select=guid,cancelled")]
    ok(len(tv) == 1, "one read for the banner, as before (%d)" % len(tv))
    P.evaluate("() => { S.tab = 'bank'; render(); }"); P.wait_for_timeout(600)
    g = P.evaluate("() => { const el = document.querySelector('#app [data-bank-gone]'); return el ? el.innerText : ''; }")
    ok(g.startswith("1") and "no longer in Tally" in g, "the banner: '%s'" % g)
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
