"""python3 run_bank_neardup.py - a bank line FinCom's copy of Tally already has on a day beside the statement's date is
warned, never held (next-fix-bank-neardup, the owner 09-Dec-2026: "we should only warn of duplicate.. no stopping of
posting at all"). A statement read by an older reader had lines a day early and FinCom posted them on those dates; read
again on the right dates they showed Ready to post, and posting them would put them in Tally twice.
src/js/96-bank-neardup.js: a line not yet posted (Ready, Suggested, Needs attention) is warned when a live voucher of the
copy has a line on this account's bank ledger for the same amount to the paisa, 1 to 3 days from the line's date (never
the same day), and its narration holds the line's bank reference (8+ letters and digits with a digit; never a date);
each voucher is taken for one line only. Post asks once: Post all (default), Leave these out, Esc = nothing posted.
Made-up data only; FinCom's cloud and the Bridge stubbed in the page. Checked:
  1. the copy read when the Bank screen opens: 1 day earlier with its reference and amount -> warned, with the words on
     the line; the same amount without the reference, the reference with another amount, the same day, a deleted voucher,
     a reference that is only a date -> not; two lines and one voucher -> one warned; a Suggested line 3 days away ->
     warned; the warned line stays Ready and counted; the copy is only read (days 31 to a read, vouchers by their ids)
     (the bank ledger's lines only); the same way as the line only (a return quoting the reference is not warned);
     never a token two lines share, an IFSC, the account's number; never a voucher another line has on its own date;
     a 12-digit UTR shaped like a date-time far from the line is a reference; the marks are never on the lines
  1b. the statement's rows changed during the read: the answer thrown away, marks untouched, tried again; a read error
     or the cloud off: marks cleared, throttle reset; a line whose state moves on loses its mark
  2. Post with a warned line: asked once (the list, Post all / Leave these out); Post all sends all; Leave these out
     sends the others; Esc sends nothing; no warned line: nothing asked
  3. automatic posting is never asked: the warned lines left out; BankNear.AUTO_POSTS_WARNED = true posts them too
Run on the React build: TDSDESK_SITE=../app/dist-test NEAR_PORT=8971 python3 run_bank_neardup.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("NEAR_PORT") or 8971)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CONAME = "ZZ Test Near Traders"
# FinCom's cloud copy: window.__vch [{guid, day, vno, narration, deleted_at, lines: [[ledger, amount]]}]
STUB = """(co) => { window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); };
  window.syncLedgersFromTally = async () => true; window.checkBankBalance = async () => null;
  window.tallyVia = () => "bridge"; window.__sent = []; window.__bcalls = []; window.__api = []; window.__pages = []; window.__vch = [];
  Object.assign(Bridge.st, {state: "up", version: "2.5.20", tallyUp: true, open: [{name: co, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: co, port: 9000});
  Bridge.call = async (url) => { window.__bcalls.push(String(url)); return {ok: true, vouchers: []}; };
  Bridge.post = async (p) => { window.__sent.push(p); return {ok: true, results: []}; };
  TCloud.on = () => true; TCloud.has = () => true; TCloud.postTargetFor = () => "";
  window.__book = {book: "bk-near", from: "2026-04-01", to: "2026-11-30", company: co, daysAt: "2026-12-01T09:00:00.000Z", state: {doneTo: "20261130", skipped: []}};
  TCloud.book = () => window.__book;
  CloudTally.call = async () => ({ok: true, via: "cloud", vouchers: []});
  TCloud.rpc = async () => ({ok: true});
  TallyProof.checkBank = async () => 0; window.bankCopyGone = async () => 0;
  const inList = (p, k) => { const m = new RegExp("[&?]" + k + "=in\\\\.\\\\(([^)]*)\\\\)").exec(p); if (m) return m[1].split(",").map(s => s.replace(/"/g, ""));
    const e = new RegExp("[&?]" + k + "=eq\\\\.([^&]*)").exec(p); return e ? [e[1]] : null; };
  TCloud.restPages = async (path) => { const p = decodeURIComponent(path); window.__pages.push(p);
    if (window.__delay) await new Promise(r => setTimeout(r, window.__delay));
    if (window.__throw) throw new Error("made-up read error");
    if (!/^tally_lines\\?/.test(p)) return []; const days = inList(p, "day") || [], led = (inList(p, "ledger") || [])[0];
    const out = []; window.__vch.forEach(v => { if (days.includes(v.day)) v.lines.forEach(([ledger, amount]) => { if (!led || ledger === led) out.push({ledger, amount, guid: v.guid, day: v.day}); }); }); return out; };
  Cloud.api = async (path, o) => { const p = decodeURIComponent(path); window.__api.push([p, (o && o.method) || "GET"]);
    if (!/^tally_vouchers\\?/.test(p)) return []; const g = inList(p, "guid") || [];
    return window.__vch.filter(v => g.includes(v.guid)).map(v => ({guid: v.guid, day: v.day, vno: v.vno, vtype: "Receipt", narration: v.narration, cancelled: false, deleted_at: v.deleted_at || null})); };
  if (typeof PostReg === "object") Object.assign(PostReg, {readable: null, by: {}, busy: {}, missingAt: 0}); }"""
BANK = """async (co) => {
  const BK = "Zeta Bank", RCPT = "Sundry Receipts";
  const c = newCompany({name: "ZZ Test Near Bank", gstin: "09AAKFZ1234C1Z5"}); c.tallyName = co; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "50100123456789", ledger: BK}];
  choiceConfirm(c, "bank:a1", BK); choiceConfirm(c, "postTo", co);
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); S.tab = "bank";
  window.__line = (id, date, amt, narr, more) => Object.assign({id, fp: "fp-" + id, date, debit: 0, credit: amt, narr,
    dec: {name: "MADE-UP PARTY " + id, mode: "IMPS"}, ledger: RCPT, state: "ready", balOk: true, userSet: true}, more || {});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "50100123456789", from: "2026-06-01", to: "2026-06-30"}], cur: "s1", rows: [], rules: [], wrules: [],
    ledgers: {list: [{name: BK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  try { localStorage.setItem(wideCheckKey(), String(Date.now())); } catch (e){}
  return c.id; }"""
SETUP = """() => { const b = B(), L = window.__line;
  b.rows = [
    L("s1-1", "2026-06-17", 1234.5, "IMPS/260617NJQK3B/MADE UP PARTY ONE"),        // 1 day earlier, reference and amount: warned
    L("s1-2", "2026-06-18", 2222, "NEFT/N1806AB12345678/MADE UP PARTY TWO"),       // same amount, no reference in Tally: not
    L("s1-3", "2026-06-19", 3333, "UPI/912345678901/MADE UP PARTY THREE"),         // reference, another amount: not
    L("s1-4", "2026-06-20", 4444, "IMPS/261620ABCD9999/MADE UP PARTY FOUR"),       // same day: not (the usual In Tally match)
    L("s1-5", "2026-06-22", 5555, "UTR77001122AB MADE UP PARTY FIVE"),             // two lines, one voucher: the nearer one
    L("s1-6", "2026-06-23", 5555, "UTR77001122ABX MADE UP PARTY FIVE"),
    L("s1-7", "2026-06-25", 7777, "IMPS/262506XYZW7777A/MADE UP PARTY SEVEN"),     // a deleted voucher: not
    L("s1-8", "2026-06-27", 8888, "REF8888ABCD12 MADE UP PARTY EIGHT", {state: "suggested", userSet: false}),   // suggested, 3 days: warned
    L("s1-9", "2026-06-12", 9999, "NEFT 17062026 MADE UP PARTY NINE"),             // only a date in common: not
    L("s1-10", "2026-06-17", 6666, "RETURN NEFTR66660001AB MADE UP PARTY TEN"),    // a deposit; the voucher credits the bank: not
    L("s1-11", "2026-06-08", 1111, "NEFT COMMONREF12345 MADE UP ELEVEN"),          // a token two lines share: not
    L("s1-12", "2026-06-09", 1212, "NEFT COMMONREF12345 MADE UP TWELVE"),
    L("s1-13", "2026-06-03", 1313, "NEFT HDFC0001234 MADE UP THIRTEEN"),           // an IFSC: not
    L("s1-14", "2026-06-04", 1414, "TRF 50100123456789 MADE UP FOURTEEN"),         // the account's own number: not
    L("s1-15", "2026-06-05", 1616, "NEFT MADE UP SIXTEEN A"),                      // the voucher is this line's own entry...
    L("s1-16", "2026-06-06", 1616, "IMPS/OWNDAY0016AB/MADE UP SIXTEEN B"),         // ...so not this one's
    L("s1-17", "2026-06-10", 0, "IMPS/261006PAYQ77/MADE UP VENDOR", {debit: 3030, credit: 0}),   // a withdrawal; the voucher credits the bank: warned
    L("s1-18", "2026-06-14", 1818, "UPI/202512310930/MADE UP EIGHTEEN"),           // a UTR shaped like a date-time far from the line: warned
    L("s1-19", "2026-06-25", 1919, "UPI 202606241030 MADE UP NINETEEN")];          // a date-time near the line: not a reference
  const v = (guid, day, vno, amt, narration, more) => Object.assign({guid, day, vno, narration, lines: [["Zeta Bank", -amt], ["Sundry Receipts", amt]]}, more || {});
  window.__vch = [
    v("g-1", "2026-06-16", "417", 1234.5, "TDSDesk:aa11 | IMPS/260617NJQK3B/MADE UP PARTY ONE"),
    v("g-2", "2026-06-17", "418", 2222, "TDSDesk:aa12 | NEFT MADE UP PARTY TWO"),
    v("g-3", "2026-06-18", "419", 3333.01, "TDSDesk:aa13 | UPI/912345678901/MADE UP PARTY THREE"),
    v("g-4", "2026-06-20", "420", 4444, "TDSDesk:aa14 | IMPS/261620ABCD9999/MADE UP PARTY FOUR"),
    v("g-5", "2026-06-21", "421", 5555, "TDSDesk:aa15 | UTR77001122AB MADE UP PARTY FIVE"),
    v("g-7", "2026-06-24", "423", 7777, "TDSDesk:aa17 | IMPS/262506XYZW7777A/MADE UP PARTY SEVEN", {deleted_at: "2026-11-30T10:00:00.000Z"}),
    v("g-8", "2026-06-30", "424", 8888, "TDSDesk:aa18 | REF8888ABCD12 MADE UP PARTY EIGHT"),
    v("g-9", "2026-06-11", "425", 9999, "TDSDesk:aa19 | NEFT 17062026 MADE UP PARTY NINE"),
    v("g-10", "2026-06-16", "426", -6666, "TDSDesk:aa20 | NEFTR66660001AB MADE UP PARTY TEN"),
    v("g-11", "2026-06-07", "427", 1111, "NEFT COMMONREF12345 MADE UP ELEVEN"),
    v("g-12", "2026-06-10", "428", 1212, "NEFT COMMONREF12345 MADE UP TWELVE"),
    v("g-13", "2026-06-02", "429", 1313, "NEFT HDFC0001234 MADE UP THIRTEEN"),
    v("g-14", "2026-06-03", "431", 1414, "TRF 50100123456789 MADE UP FOURTEEN"),
    v("g-16", "2026-06-05", "432", 1616, "IMPS/OWNDAY0016AB/MADE UP SIXTEEN"),
    v("g-17", "2026-06-09", "433", -3030, "TDSDesk:aa21 | IMPS/261006PAYQ77/MADE UP VENDOR"),
    v("g-18", "2026-06-13", "434", 1818, "UPI/202512310930/MADE UP EIGHTEEN"),
    v("g-19", "2026-06-24", "435", 1919, "UPI 202606241030 MADE UP NINETEEN"),
    {guid: "g-x", day: "2026-06-16", vno: "430", narration: "IMPS/260617NJQK3B", lines: [["Other Bank", -1234.5], ["Sundry Receipts", 1234.5]]}];   // another bank ledger: not
  BankNear.at = {}; BankNear.key = {}; window.__api = []; window.__pages = []; S.tab = "bank"; b.filter = "all"; render(); }"""
ROWS = "() => Object.fromEntries(B().rows.map(r => [r.id, {st: r.state, near: BankNear.mark(r) ? BankNear.mark(r).guid : ''}]))"
MARKS = "() => JSON.stringify(Array.from((BankNear.marks[B().cid] || new Map()).entries()))"
ASKT = "() => { const b = document.querySelector('#confirmBox'); return b && b.style.display !== 'none' ? ((b.querySelector('h2') || {}).innerText || '') : ''; }"
# the run's ids after the question (window.__ids), and whether it went on to post (window.__reached); stopped there
PRESS = """() => { window.__ids = 'none'; window.__reached = 0; window.ensureTallyCompany = async () => { window.__reached++; return null; };
  if (!window.__wrapped){ const o = window.bankNearAsk; window.bankNearAsk = async (b, ids) => { const r = await o(b, ids); window.__ids = r; return r; }; window.__wrapped = 1; }
  postBankToTally(); }"""

with sync_playwright() as p:
    br = p.chromium.launch()
    P = br.new_page(viewport={"width": 1440, "height": 900}); P.on("pageerror", lambda e: errors.append(str(e)))
    P.goto("http://localhost:%d/" % PORT); P.wait_for_timeout(2500); P.evaluate(READY); P.wait_for_timeout(800)
    P.evaluate(STUB, CONAME); cid = P.evaluate(BANK, CONAME); P.wait_for_timeout(400)

    print("1. the copy read when the Bank screen opens")
    P.evaluate(SETUP); P.wait_for_timeout(1500)
    R = P.evaluate(ROWS)
    ok(R["s1-1"] == {"st": "ready", "near": "g-1"}, "1 day earlier with its reference and amount: warned, still Ready (%s)" % R["s1-1"])
    ok(R["s1-2"]["near"] == "", "the same amount without the reference: not warned (%s)" % R["s1-2"])
    ok(R["s1-3"]["near"] == "", "the reference with another amount: not warned (%s)" % R["s1-3"])
    ok(R["s1-4"]["near"] == "", "the same day: not warned (%s)" % R["s1-4"])
    ok(R["s1-5"]["near"] == "g-5" and R["s1-6"]["near"] == "", "two lines, one voucher: only one warned (%s, %s)" % (R["s1-5"], R["s1-6"]))
    ok(R["s1-7"]["near"] == "", "a deleted voucher: not warned (%s)" % R["s1-7"])
    ok(R["s1-8"] == {"st": "suggested", "near": "g-8"}, "a Suggested line, its voucher 3 days away: warned (%s)" % R["s1-8"])
    ok(R["s1-9"]["near"] == "", "only a date in common: not warned (%s)" % R["s1-9"])
    ok(R["s1-10"]["near"] == "", "a deposit against a voucher crediting the bank (a return quoting the reference): not warned (%s)" % R["s1-10"])
    ok(R["s1-17"]["near"] == "g-17", "a withdrawal against a voucher crediting the bank: warned (%s)" % R["s1-17"])
    ok(R["s1-11"]["near"] == "" and R["s1-12"]["near"] == "", "a token two lines of the statement share: not a reference (%s, %s)" % (R["s1-11"], R["s1-12"]))
    ok(R["s1-13"]["near"] == "", "an IFSC: not a reference (%s)" % R["s1-13"])
    ok(R["s1-14"]["near"] == "", "the account's own number: not a reference (%s)" % R["s1-14"])
    ok(R["s1-16"]["near"] == "", "a voucher another line has on its own date for that amount: that line's, not warned (%s)" % R["s1-16"])
    ok(R["s1-18"]["near"] == "g-18", "a 12-digit UTR shaped like a date-time far from the line: a reference, warned (%s)" % R["s1-18"])
    ok(R["s1-19"]["near"] == "", "a date-time near the line: not a reference (%s)" % R["s1-19"])
    ok(not P.evaluate("() => B().rows.some(r => 'nearDup' in r) || JSON.stringify(B().rows).includes('g-17')"), "the marks are not on the lines (never saved or synced)")
    w = P.evaluate("() => { const el = document.querySelector('#app [data-neardup=\"s1-1\"]'); return el ? el.innerText : ''; }")
    ok("Already in Tally on 16-Jun-2026 (voucher 417); the statement says 17-Jun-2026" in w, "the words on the line: %r" % w)
    tc = P.evaluate("() => tabCounts(B().rows)")
    pn = P.evaluate("() => { const el = document.querySelector('#app [data-bank-post]'); return el ? Number(el.getAttribute('data-post-n')) : -1; }")
    nready = sum(1 for k in R if R[k]["st"] == "ready")
    ok(tc["ready"] == nready and (pn == nready or pn == -1), "the warned line is counted on Post as before (ready %s, button %s, lines %s)" % (tc["ready"], pn, nready))
    api, pages = P.evaluate("() => window.__api"), P.evaluate("() => window.__pages")
    ok(all(m == "GET" for _, m in api) and all(a.startswith("tally_vouchers?select=guid,day,vno") for a, _ in api) and len(api) == 1, "the vouchers read once, by their ids, a read only (%s)" % [a[:80] for a, _ in api])
    tl = [x for x in pages if x.startswith("tally_lines?")]
    ok(len(tl) == 1 and "day=in.(" in tl[0] and "&ledger=eq.Zeta Bank&" in tl[0], "the bank ledger's lines only, read once, the days at once (%s)" % [x[:110] for x in tl])
    P.evaluate("() => { window.__api = []; window.__pages = []; render(); }"); P.wait_for_timeout(600)
    ok(P.evaluate("() => window.__pages.length") == 0, "drawn again: not read again (at most every 5 minutes)")

    print("1b. a statement switched during the read, a read error, the cloud off, a line's state")
    before = P.evaluate(MARKS)
    P.evaluate("() => { window.__delay = 700; window.__res = 'none'; bankNearDup(B().cid, true).then(n => { window.__res = n; }); }"); P.wait_for_timeout(200)
    P.evaluate("() => { window.__vchKeep = window.__vch; window.__vch = []; B().rows = B().rows.slice(); }"); P.wait_for_timeout(1200)
    ok(P.evaluate("() => window.__res") == 0 and P.evaluate(MARKS) == before and P.evaluate("() => BankNear.key[B().cid]") == "", "the rows changed during the read: the answer thrown away, the marks untouched, tried again next time")
    P.evaluate("() => { window.__delay = 0; window.__vch = window.__vchKeep; window.__throw = true; }")
    P.evaluate("() => bankNearDup(B().cid, true)"); P.wait_for_timeout(200)
    ok(P.evaluate("() => BankNear.key[B().cid]") == "" and P.evaluate(MARKS) == "[]", "a read error: marks cleared, the throttle reset")
    P.evaluate("() => { window.__throw = false; window.__pages = []; }")
    P.evaluate("() => bankNearDup(B().cid)"); P.wait_for_timeout(200)
    ok(len(P.evaluate("() => window.__pages")) > 0 and P.evaluate(MARKS) == before, "then read again at once, without waiting 5 minutes, the marks back")
    P.evaluate("() => { window.__on = TCloud.on; TCloud.on = () => false; return bankNearDup(B().cid, true); }"); P.wait_for_timeout(400)
    ok(P.evaluate(MARKS) == "[]" and not P.evaluate("() => !!document.querySelector('#app [data-neardup]')"), "FinCom's cloud off: the marks cleared and no warning shown")
    P.evaluate("() => { TCloud.on = window.__on; return bankNearDup(B().cid, true); }"); P.wait_for_timeout(300)
    P.evaluate("() => { const r = B().rows.find(x => x.id === 's1-17'); r.state = 'sent'; window.__o1 = BankNear.open(r); r.state = 'ready'; window.__o2 = BankNear.open(r); }")
    ok(P.evaluate("() => window.__o1") is False and P.evaluate("() => window.__o2") is False, "a line whose state moves on loses its mark (not back by itself when taken back)")
    P.evaluate("() => bankNearDup(B().cid, true)"); P.wait_for_timeout(300)
    ok(P.evaluate(MARKS) == before, "the next read marks it again")

    print("2. Post with a warned line")
    P.evaluate("() => { B().rows.forEach(r => { if (r.id !== 's1-8') r.state = 'ready'; }); render(); }")
    P.evaluate(PRESS); P.wait_for_timeout(600)
    t = P.evaluate(ASKT); body = P.evaluate("() => (document.querySelector('#confirmBox [data-neardup-list]') || {}).innerText || ''")
    btns = P.evaluate("() => Array.from(document.querySelectorAll('#confirmBox button')).map(b => b.innerText)")
    ok(t == "Some lines look already in Tally" and "17-Jun-2026" in body and "voucher 417" in body and "22-Jun-2026" in body and "s1-8" not in body, "asked once, the warned Ready lines listed (%r, %r)" % (t, body[:160]))
    ok("Post all" in btns and "Leave these out" in btns, "its buttons: %s" % btns)
    ok(P.evaluate("() => document.activeElement && document.activeElement.innerText") == "Post all", "Post all is the default")
    P.click("#confirmBox [data-cbx=yes]"); P.wait_for_timeout(500)
    ok(P.evaluate("() => window.__ids") is None and P.evaluate("() => window.__reached") == 1, "Post all: every line goes on to be posted (%s)" % P.evaluate("() => window.__ids"))

    P.evaluate(PRESS); P.wait_for_timeout(600)
    ok(P.evaluate(ASKT) == "Some lines look already in Tally", "asked again on the next press")
    P.click("#confirmBox [data-neardup-leave]"); P.wait_for_timeout(500)
    ids = P.evaluate("() => window.__ids") or []
    want = sorted(k for k in R if k not in ("s1-1", "s1-5", "s1-8", "s1-17", "s1-18"))
    ok(sorted(ids) == want and P.evaluate("() => window.__reached") == 1, "Leave these out: the others only go on (%s)" % ids)

    P.evaluate(PRESS); P.wait_for_timeout(600)
    P.keyboard.press("Escape"); P.wait_for_timeout(500)
    ok(P.evaluate("() => window.__ids") is False and P.evaluate("() => window.__reached") == 0 and not P.evaluate(ASKT), "Esc: nothing posted")

    print("3. automatic posting: never asked; one switch")
    P.evaluate("() => { if (typeof globalThis.AutoPost !== 'object') globalThis.AutoPost = {posting: null}; window.__ap = AutoPost.posting; AutoPost.posting = {run: 'made-up', by: 'auto (rule)'}; bankNearAsk(B(), null).then(x => { window.__a1 = x; }); }"); P.wait_for_timeout(300)
    a1 = P.evaluate("() => window.__a1")
    ok(not P.evaluate(ASKT) and sorted(a1 or []) == want, "automatic posting: nothing asked, the warned lines left for a person (%s)" % a1)
    P.evaluate("() => { BankNear.AUTO_POSTS_WARNED = true; bankNearAsk(B(), null).then(x => { window.__a2 = x; }); }"); P.wait_for_timeout(300)
    ok(not P.evaluate(ASKT) and P.evaluate("() => window.__a2") is None, "BankNear.AUTO_POSTS_WARNED = true: they go too")
    P.evaluate("() => { BankNear.AUTO_POSTS_WARNED = false; AutoPost.posting = window.__ap; }")

    P.evaluate("() => { BankNear.clear(B().cid); render(); }")
    P.evaluate(PRESS); P.wait_for_timeout(600)
    ok(not P.evaluate(ASKT) and P.evaluate("() => window.__ids") is None and P.evaluate("() => window.__reached") == 1, "no warned line: nothing asked, posted as before")
    ok(P.evaluate("() => window.__sent.length") == 0, "nothing sent to Tally by the checks themselves")
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
