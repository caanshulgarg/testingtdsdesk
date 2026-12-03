"""python3 run_basics_2.py - posting flows, no holds (the owner, 03-Dec-2026, "Yes to both", next-fix-basics-2). Made-up data.
  1. an exact match (the one bank ledger with the statement's account number; the one Tally company linked to the client)
     is confirmed by FinCom on the press of Post to Tally, recorded as a confirmation (by FinCom, who pressed, how it
     matched; Change still there), and the lines go in the same press, with progress; nothing is read from Tally before the
     post (FinCom Bridge saw no /ledgers, /vouchers, /ledgerlines … request);
  2. not exact (two companies linked; a masked account number and two bank ledgers of that bank): the press asks the one
     question inline (company, then ledger), and posting carries on after each answer, a person's confirmation recorded;
  3. a line whose ledger is not in Tally is skipped; the result says "N posted … 1 needs a ledger" with a way to it;
  4. the number on the button is what is sent (Post to Tally (N), Create Tally file (N)); Approve N counts approvable bills;
  5. safety: a person's confirmed company other than the one open in Tally: nothing sent, nothing confirmed over it;
     no "Posting waits" line, no disabled post button with a reason only on hover;
  6. + New: Payment / Receipt labels say the direction ("Paid from (bank or cash)" …), the lines in words
     ("Dr Office Rent ₹… · Cr Zeta Bank ₹…"), a reversed pair asks "Swap them?", and Post with no Tally company asks for
     it inline (the linked one preselected) and posts.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_basics_2.py   (BASICS2_SHOTS=<dir>: screenshots, x2)"""
import os, re, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("BASICS2_PORT") or 8972)
SHOTS = os.environ.get("BASICS2_SHOTS", "")
TAG = os.environ.get("BASICS2_TAG", "after")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def shot(pg, name, sel=None):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    path = os.path.join(SHOTS, TAG + "-" + name + ".png")
    try:
        if sel and pg.locator(sel).count(): pg.locator(sel).first.screenshot(path=path)
        else: pg.screenshot(path=path)
    except Exception as e: print("  (no screenshot %s: %s)" % (name, str(e)[:80]))

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
GST = "() => { for (const c of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (gstinValid('09AAKCZ4321B1Z' + c)) return '09AAKCZ4321B1Z' + c; }"
LEDS = [["Zeta Bank", "Bank Accounts", "001122334455"], ["Omega Bank", "Bank Accounts", "998877665544"], ["Sundry Receipts", "Sundry Debtors", ""],
        ["Office Rent", "Indirect Expenses", ""], ["Cash", "Cash-in-Hand", ""]]
# the outside world: FinCom Bridge here, live, every call recorded in order with the post (none may read Tally before it)
STUB = """([g, leds]) => { window.__toasts = []; const t0 = window.toast; window.toast = (m, o) => { window.__toasts.push(String(m)); return t0 && t0(m, o); };
  window.__log = []; window.__sent = []; window.__busy = [];
  window.checkBankBalance = async () => null; window.tallyVia = () => "bridge";
  Object.assign(Bridge.st, {state: "up", version: "2.5.19", tallyUp: true, open: [{name: "ZZ Basics Traders", port: 9000, gstin: g}], allowImport: true});
  Bridge.on = () => window.__bridgeOn !== false; Bridge.up = () => window.__bridgeOn !== false; Bridge.openFor = () => ({name: window.__openCo || "ZZ Basics Traders", port: 9000});
  Bridge.refresh = async () => { window.__log.push("refresh"); };
  Bridge.call = async (url) => { window.__log.push("call " + url); return {ok: true, vouchers: [], ledgers: []}; };
  window.tallyCall = async (co, url) => { window.__log.push("tally " + url); return {ok: true, vouchers: []}; };
  window.__realPost = window.__realPost || Bridge.post;
  window.__fakePost = async (p) => { window.__log.push("post"); window.__busy.push(B() ? B().busy || "" : "");
    const co = S.companies[p.client] || CO(), why = postToProblem(co, p.company);
    if (why) return {ok: true, company: p.company, notAllowed: true, results: p.vouchers.map(v => ({id: v.id, ok: false, notAllowed: true, message: why}))};
    window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)}); window.__xml = (window.__xml || []).concat(p.vouchers.map(v => v.xml));
    return {ok: true, company: p.company, results: p.vouchers.map(v => ({id: v.id, ok: true, byReply: true, verified: false, created: 1, vchId: "77"}))}; };
  Bridge.post = window.__fakePost;
  TCloud.on = () => false;
  window.saveFile = async (name, data) => { window.__file = {name, text: typeof data === "string" ? data : await data.text()}; return true; };
  window.__leds = leds.map(([name, group, acNo]) => ({name, group, acNo}));
}"""
SETL = """(cid) => { const list = window.__leds, now = new Date().toISOString();
  Ledgers.st[cid] = {list, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""};
  if (S.bank && S.bank.cid === cid) S.bank.ledgers = {list, importedAt: now, live: true}; Ledgers.ver++; }"""
NEWCO = """async (g) => { const c = newCompany({name: "ZZ Basics Traders", gstin: g}); c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "001122334455", last4: "4455", ledger: ""}];
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); S.tab = "bank"; return c.id; }"""
# the statement: 3 ready lines, 1 ready line whose ledger Tally does not have, 1 to review
ROWS = """(o) => { o = o || {}; const c = CO(); const mk = (i, led, st) => ({id: "s1-" + i, fp: "fp-b2-" + i + (o.k || ""), date: "2026-09-0" + (2 + i), debit: 0, credit: 1000 + 100 * i, narr: "NEFT CR CUSTOMER " + i,
    dec: {name: "CUSTOMER " + i, mode: "NEFT"}, ledger: led, state: st, balOk: true, userSet: true});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: o.acctId !== undefined ? o.acctId : "a1", bank: o.bank || "Zeta Bank", acct: o.acct || "001122334455", from: "2026-09-01", to: "2026-09-30"}], cur: "s1",
    rows: [mk(0, "Sundry Receipts", "ready"), mk(1, "Sundry Receipts", "ready"), mk(2, "Sundry Receipts", "ready"), mk(3, "Ghost Party Ledger", "ready"), mk(4, "", "attention")], rules: [], wrules: [],
    ledgers: {list: window.__leds, importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  try { localStorage.setItem(wideCheckKey(), String(Date.now())); } catch (e){}
  render(); return c.id; }"""
# the companies FinCom's cloud links to the client (TLight: the Tally page's light read)
LINK = """(names) => { const c = CO(); TLight.st = Object.assign(TLight.st || {}, {cos: names.map(n => ({company: n, client_id: c.id, gstin: c.gstin})), loaded: true}); if (typeof LinkRec === "object") LinkRec.ready = () => false; }"""
RESET = "() => { window.__log = []; window.__sent = []; window.__xml = []; window.__busy = []; window.__toasts = []; window.__file = null; }"
CLEAR = "() => { const c = CO(); delete (c.choices || {})['bank:a1']; delete (c.choices || {}).postTo; c.postTo = ''; c.postToBy = ''; c.bankAccounts[0].ledger = ''; Store.saveCompany(c); }"
READS = """() => { const i = window.__log.indexOf("post"), before = i < 0 ? window.__log : window.__log.slice(0, i);
  return before.filter(u => /^(tally |call \\/(ledgers|vouchers|ledgerlines|tags|ledgervouchers|daybook|ledgerbalance))/.test(u)); }"""
CH = "(k) => { const c = choiceGet(CO(), k); return c ? {value: c.value || '', state: c.state, by: c.by || '', auto: c.auto || null, why: c.why || ''} : null; }"
ST = "() => B().rows.map(r => r.state)"
HOLDS = "() => { const t = document.body.innerText; return {waits: /Posting waits/.test(t), dead: [...document.querySelectorAll('#app button[disabled][title], .actionbar button[disabled][title]')].filter(b => /post|tally file/i.test(b.innerText)).map(b => b.innerText + ' | ' + b.title)}; }"
def press(pg, sel="#app [data-bank-post]", ms=1800):
    pg.locator(sel).first.click(); pg.wait_for_timeout(ms)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2); A = ctx.new_page(); A.on("pageerror", lambda e: errors.append(str(e)[:300]))
    A.goto("http://localhost:%d/" % PORT); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(800)
    G = A.evaluate(GST)
    A.evaluate(STUB, [G, LEDS])
    cid = A.evaluate(NEWCO, G); A.wait_for_timeout(600)
    A.evaluate(ROWS); A.wait_for_timeout(1500)
    A.evaluate(SETL, cid); A.evaluate(STUB, [G, LEDS])
    A.evaluate(LINK, ["ZZ Basics Traders"]); A.evaluate("() => render()"); A.wait_for_timeout(800)

    print("1. exact match: confirmed by FinCom on the press, posted in the same press, nothing read from Tally first")
    btn = A.inner_text("#app [data-bank-post]") if A.locator("#app [data-bank-post]").count() else ""
    ok(btn == "Post to Tally (3)", "the button counts what it sends: 3 Ready lines with a Tally ledger (%r)" % btn)
    h = A.evaluate(HOLDS)
    ok(not h["waits"] and not h["dead"] and not A.locator("#app [data-bank-post]").is_disabled(), "no “Posting waits”, the button pressable, no hover-only reason (%s)" % h)
    shot(A, "bank-post-area", "#app [data-bank-head]")
    shot(A, "bank-page")
    A.evaluate(RESET)
    press(A)
    sent = A.evaluate("() => window.__sent")
    ok(sent == [{"company": "ZZ Basics Traders", "ids": ["s1-0", "s1-1", "s1-2"]}], "one press: the 3 lines sent, into the client's company (%s)" % sent)
    ok(A.evaluate(READS) == [] and "post" in A.evaluate("() => window.__log"), "FinCom Bridge saw no read of Tally before the post (%s)" % A.evaluate("() => window.__log"))
    bl, pt = A.evaluate(CH, "bank:a1"), A.evaluate(CH, "postTo")
    ok(bl and bl["value"] == "Zeta Bank" and bl["state"] == "confirmed" and bl["by"] == "FinCom" and bl["auto"] and "account number 001122334455" in bl["auto"]["how"],
       "the bank ledger: confirmed by FinCom, how it matched recorded (%s)" % bl)
    ok(pt and pt["value"] == "ZZ Basics Traders" and pt["state"] == "confirmed" and pt["by"] == "FinCom" and pt["auto"] and "linked" in pt["auto"]["how"] and pt["auto"]["pressedBy"],
       "the Tally company: confirmed by FinCom, who pressed and how recorded (%s)" % pt)
    busy = A.evaluate("() => window.__busy")
    ok(busy and busy[0].startswith("Posting 3 entries to ZZ Basics Traders"), "progress shown while it posts (%s)" % busy)
    st = A.evaluate(ST)
    ok(st[:3] == ["sent", "sent", "sent"] and st[3] == "ready", "3 posted; the line with no Tally ledger stays Ready (%s)" % st)
    rep = A.inner_text("#app [data-bank-report]") if A.locator("#app [data-bank-report]").count() else ""
    last = A.evaluate("() => window.__toasts.slice(-1)[0] || ''")
    ok("1 needs a ledger" in rep and "3 in Tally" in rep and A.locator("#app [data-bank-report] button:has-text('Show the 1 that needs a ledger')").count() == 1,
       "the result in plain words, with a way to the line (%s)" % rep.replace("\n", " ")[:200])
    ok(last.startswith("3 posted to Tally") and "1 needs a ledger" in last, "the message: %r" % last)
    ok(A.locator("#app [data-bank-ledger][data-state=confirmed]").count() >= 1 and A.locator("#app [data-bank-ledger-change]").count() >= 1, "the ledger shows confirmed, with Change (undo as a person's)")
    shot(A, "bank-post-result", "#app [data-bank-report]")
    shot(A, "bank-after-post")

    print("2. not exact: asked inline, then posting carries on")
    A.evaluate(CLEAR)
    A.evaluate("() => { window.__leds = window.__leds.concat([{name: 'Zeta Bank OD', group: 'Bank OD A/c', acNo: ''}]); }")
    A.evaluate("() => { CO().bankAccounts[0].acct = 'XXXXXXXX4455'; }")
    A.evaluate(ROWS, {"acct": "XXXXXXXX4455", "k": "b"}); A.evaluate(SETL, cid)
    A.evaluate(LINK, ["ZZ Basics Traders", "ZZ Basics Traders 2025-26"]); A.evaluate("() => render()"); A.wait_for_timeout(800)
    A.evaluate(RESET)
    press(A, ms=1200)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=company]").count() == 1, "two companies linked: asked which, inline; nothing sent yet")
    opts = A.evaluate("() => [...document.querySelectorAll('#app [data-post-ask] option')].map(o => o.value)")
    ok("ZZ Basics Traders" in opts and "ZZ Basics Traders 2025-26" in opts, "the companies offered (%s)" % opts)
    shot(A, "bank-ask-company", "#app [data-post-ask]")
    A.select_option("#app [data-post-ask-pick]", "ZZ Basics Traders"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1200)
    ok(A.locator("#app [data-post-ask=ledger]").count() == 1 and A.evaluate("() => window.__sent") == [], "then the bank ledger (a masked number, two Zeta ledgers): asked, inline (%s)" % A.evaluate("() => [window.__sent, window.__toasts, JSON.stringify(choiceGet(CO(), 'bank:a1')), JSON.stringify(choiceGet(CO(), 'postTo')), B().busy, document.querySelectorAll('[data-post-ask]').length]"))
    shot(A, "bank-ask-ledger", "#app [data-post-ask]")
    A.select_option("#app [data-post-ask-pick]", "Zeta Bank"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1800)
    sent = A.evaluate("() => window.__sent")
    ok(sent == [{"company": "ZZ Basics Traders", "ids": ["s1-0", "s1-1", "s1-2"]}], "and the press carried on: the 3 lines posted (%s)" % sent)
    bl, pt = A.evaluate(CH, "bank:a1"), A.evaluate(CH, "postTo")
    ok(bl["state"] == "confirmed" and bl["by"] != "FinCom" and not bl["auto"] and pt["state"] == "confirmed" and pt["by"] != "FinCom" and not pt["auto"], "a person's confirmations recorded (%s | %s)" % (bl, pt))
    ok(A.evaluate(READS) == [], "still nothing read from Tally first")
    A.evaluate("() => { window.__leds = window.__leds.filter(l => l.name !== 'Zeta Bank OD'); CO().bankAccounts[0].acct = '001122334455'; }")

    print("3. safety: a person's company other than the one open in Tally")
    A.evaluate(CLEAR); A.evaluate(ROWS, {"k": "c"}); A.evaluate(SETL, cid)
    A.evaluate("() => { choiceConfirm(CO(), 'postTo', 'ZZ Other Company Pvt Ltd'); choiceConfirm(CO(), 'bank:a1', 'Zeta Bank'); Bridge.post = async (p, a, b) => { window.__log.push('post'); const r = await window.__realPost.call(Bridge, p, a, b); if (!r.notAllowed) window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)}); window.__xml = (window.__xml || []).concat(p.vouchers.map(v => v.xml)); return r; }; render(); }")
    A.wait_for_timeout(500); A.evaluate(RESET)
    press(A)
    pt = A.evaluate(CH, "postTo")
    ok(A.evaluate("() => window.__sent") == [] and A.evaluate(ST)[:3] == ["ready"] * 3, "nothing posted into ZZ Basics Traders (%s)" % A.evaluate(ST))
    ok(pt["value"] == "ZZ Other Company Pvt Ltd" and pt["by"] != "FinCom", "the person's company is not replaced (%s)" % pt)
    A.evaluate("() => { Bridge.post = window.__fakePost; }")

    print("4. Create Tally file (no Tally here): the count is what goes in the file, the exact ledger confirmed on the press")
    A.evaluate(CLEAR); A.evaluate(ROWS, {"k": "d"}); A.evaluate(SETL, cid)
    A.evaluate("() => { window.__bridgeOn = false; render(); }"); A.wait_for_timeout(600); A.evaluate(RESET)
    btn = A.inner_text("#app [data-bank-post]") if A.locator("#app [data-bank-post]").count() else ""
    ok(btn == "Create Tally file (3)", "Create Tally file (3) (%r)" % btn)
    press(A)
    f = A.evaluate("() => window.__file")
    n = len(re.findall(r"<VOUCHER\b", (f or {}).get("text", "")))
    last = A.evaluate("() => window.__toasts.slice(-1)[0] || ''")
    ok(n == 3 and "1 needs a ledger" in last, "3 in the file; the one with no Tally ledger left out and said (%d | %r)" % (n, last))
    ok(A.evaluate(CH, "bank:a1")["by"] == "FinCom", "the exact ledger confirmed by FinCom on the press")
    A.evaluate("() => { window.__bridgeOn = true; render(); }")

    print("5. Approve N counts the bills it approves")
    A.evaluate("""() => { const mk = (id, no, date) => { const e = newEntry('Manual entry'); e.id = id; Object.assign(e.x, {vendorName: 'Alpha Consultants', invoiceNo: no, invoiceDate: date, taxable: 1000, total: 1000});
        e.natureId = 'none'; e.partyLedger = 'Sundry Receipts'; e.expenseLedger = 'Office Rent'; e.expenseUserSet = true; S.data[S.coId].entries[id] = e; return e; };
      mk('bz1', 'B/1', '2026-07-01'); mk('bz2', 'B/2', ''); S.tab = 'invoices'; S.step = null; S.filter = 'draft'; S.reviewTable = true; S.revSel = new Set(['bz1', 'bz2']); refreshStats(S.coId); render(); }""")
    A.wait_for_timeout(1500)
    an = A.evaluate("() => { const b = [...document.querySelectorAll('.actionbar button')].find(b => /^Approve \\d+$/.test(b.innerText.trim())); return b ? b.innerText.trim() : ''; }")
    ok(an == "Approve 1", "two ticked, one missing its date: Approve 1 (%r)" % an)
    A.evaluate("() => { S.revSel = new Set(); Object.keys(S.data[S.coId].entries).forEach(k => delete S.data[S.coId].entries[k]); S.tab = 'bank'; render(); }")

    # ------------------------------------------------------------------ the review's findings (F2-F7), the bank page
    ASKV = "() => { const s = document.querySelector('#app [data-post-ask-pick]'); return s ? {value: s.value, opts: [...s.options].map(o => [o.value, o.textContent])} : null; }"
    NASK = "() => document.querySelectorAll('#app [data-post-ask]').length"
    SETUP = """([leds, accts, choices, parents]) => { const c = CO(); window.__leds = leds.map(([name, group, acNo]) => ({name, group, acNo}));
      c.choices = {}; c.postTo = ''; c.postToBy = ''; c.bankAccounts = accts.map(a => Object.assign({ledger: ''}, a)); Object.entries(choices).forEach(([k, v]) => choiceConfirm(c, k, v)); Store.saveCompany(c);
      window.__parents = parents || {}; }"""
    SETP = "(cid) => { if (Ledgers.st[cid]) { Ledgers.st[cid].parents = window.__parents || {}; Ledgers.ver++; } if (S.bank && S.bank.ledgers) S.bank.ledgers.parents = window.__parents || {}; render(); }"
    A1 = {"id": "a1", "bank": "Zeta Bank", "acct": "001122334455", "last4": "4455"}
    A2 = {"id": "a2", "bank": "Zeta Bank", "acct": "556677889900", "last4": "9900"}
    BASE = [["Sundry Receipts", "Sundry Debtors", ""], ["Office Rent", "Indirect Expenses", ""], ["Cash", "Cash-in-Hand", ""]]
    def case(leds, accts, choices, rows, parents=None, link=("ZZ Basics Traders",)):
        A.evaluate(SETUP, [leds + BASE, accts, choices, parents or {}])
        A.evaluate(ROWS, rows); A.evaluate(SETL, cid); A.evaluate(SETP, cid)
        A.evaluate(LINK, list(link)); A.evaluate("() => render()"); A.wait_for_timeout(600); A.evaluate(RESET)

    print("7. F2: the bank ledger, exact by the full account number only")
    # (a) a second account at the same bank: the ledger confirmed for the first is not this one, and Bank OCC A/c counts
    case([["Zeta Bank", "Bank Accounts", ""], ["Zeta Bank Current", "Bank OCC A/c", ""]], [A1, A2], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acctId": "a2", "acct": "556677889900", "k": "f2a"})
    press(A, ms=1200)
    av = A.evaluate(ASKV)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=ledger]").count() == 1, "two accounts at one bank: asked which ledger, nothing posted (%s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate(CH, "bank:a2")))
    ok(av and av["value"] != "Zeta Bank" and any(v == "Zeta Bank Current" for v, t in av["opts"]) and any(v == "Zeta Bank" and "used for" in t and "4455" in t for v, t in av["opts"]),
       "the ledger of the other account is said as used for it, not preselected; the OCC ledger offered (%s)" % av)
    ok(not (A.evaluate(CH, "bank:a2") or {}).get("state") == "confirmed", "nothing confirmed for the second account by FinCom")
    if A.locator("#app [data-post-ask=ledger]").count():
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank Current"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1500)
        ok(A.evaluate("() => window.__sent") == [{"company": "ZZ Basics Traders", "ids": ["s1-0", "s1-1", "s1-2"]}] and (A.evaluate(CH, "bank:a2") or {}).get("value") == "Zeta Bank Current", "answered: posted with the ledger chosen")
    # (b) Bank OCC A/c with the statement's full number: exact
    case([["Zeta Bank", "Bank Accounts", ""], ["Kappa CC", "Bank OCC A/c", "556677889900"]], [A1, A2], {"postTo": "ZZ Basics Traders"}, {"acctId": "a2", "acct": "556677889900", "k": "f2b"})
    press(A)
    x = A.evaluate(CH, "bank:a2") or {}
    ok(x.get("value") == "Kappa CC" and x.get("by") == "FinCom" and len(A.evaluate("() => window.__sent")) == 1, "a ledger under Bank OCC A/c with the full account number: confirmed by FinCom, posted (%s)" % x)
    # (c) a group under Bank Accounts
    case([["Zeta Bank", "Bank Accounts", ""], ["Kappa Savings", "ZZ Banks Group", "556677889900"]], [A1, A2], {"postTo": "ZZ Basics Traders"}, {"acctId": "a2", "acct": "556677889900", "k": "f2c"}, parents={"ZZ Banks Group": "Bank Accounts"})
    press(A)
    x = A.evaluate(CH, "bank:a2") or {}
    ok(x.get("value") == "Kappa Savings" and x.get("by") == "FinCom", "a ledger in a group under Bank Accounts, full number: confirmed by FinCom (%s)" % x)
    # (d) the number without its leading zeros: not exact, asked, the name match preselected
    case([["Zeta Bank", "Bank Accounts", "1122334455"]], [A1], {"postTo": "ZZ Basics Traders"}, {"k": "f2d"})
    press(A, ms=1200)
    av = A.evaluate(ASKV)
    ok(A.evaluate("() => window.__sent") == [] and av and av["value"] == "Zeta Bank" and not (A.evaluate(CH, "bank:a1") or {}).get("by") == "FinCom",
       "leading zeros differ: asked, the bank's name match preselected as a suggestion (%s)" % av)
    shot(A, "ledger-ask-suggestion", "#app .bsp-pre")
    A.locator("#app [data-post-ask-go]").click() if A.locator("#app [data-post-ask-go]").count() else None; A.wait_for_timeout(1500)
    ok(len(A.evaluate("() => window.__sent")) == 1, "one click accepts the suggestion and posts")
    # (e) the number matches a ledger confirmed for the other account: not exact
    case([["Zeta Bank", "Bank Accounts", "556677889900"]], [A1, A2], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acctId": "a2", "acct": "556677889900", "k": "f2e"})
    press(A, ms=1200)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=ledger]").count() == 1 and (A.evaluate(CH, "bank:a2") or {}).get("by") != "FinCom",
       "the number matches a ledger already confirmed for another account: asked, not confirmed (%s)" % A.evaluate(CH, "bank:a2"))

    print("8. F3: the company, exact only from FinCom's loaded link data")
    TL0 = "(x) => { TLight.st = x === null ? {} : {cos: x.map(n => ({company: n, client_id: CO().id})), loaded: true}; if (TCloud.pane) TCloud.pane.companies = undefined; }"
    OPEN = "(n) => { Bridge.st.open = [{name: n, port: 9000, gstin: CO().gstin}]; window.__openCo = n; }"
    # (a) the link data not loaded; last year's split book open in Tally with the client's GSTIN
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank"}, {"k": "f3a"})
    A.evaluate(TL0, None); A.evaluate(OPEN, "ZZ Basics Traders - (from 1-Apr-2021)"); A.evaluate(RESET)
    press(A, ms=1200)
    pt = A.evaluate(CH, "postTo") or {}
    ok(A.evaluate("() => window.__sent") == [] and pt.get("state") != "confirmed", "link data not loaded: the split-year book open in Tally is not confirmed, nothing posted (%s)" % pt)
    # (b) the link data loaded: none linked; a company with the GSTIN open in Tally (another login's) is never chosen
    A.evaluate(CLEAR); A.evaluate("() => choiceConfirm(CO(), 'bank:a1', 'Zeta Bank')"); A.evaluate(TL0, []); A.evaluate(OPEN, "ZZ Basics Traders"); A.evaluate(RESET)
    press(A, ms=1200)
    pt = A.evaluate(CH, "postTo") or {}
    ok(A.evaluate("() => window.__sent") == [] and pt.get("state") != "confirmed", "none linked: a company open in Tally with the GSTIN is not confirmed (%s)" % pt)
    # (c) the link record could not be read: no confirmation from the older link rows
    A.evaluate(CLEAR); A.evaluate("() => choiceConfirm(CO(), 'bank:a1', 'Zeta Bank')"); A.evaluate(TL0, ["ZZ Basics Traders"])
    A.evaluate("""() => { window.__tcOn = TCloud.on; TCloud.on = () => true; TCloud.status = async () => null; TCloud.has = () => false; window.__capi = Cloud.api; Cloud.api = async () => [];
      LinkRec.st.rows = null; LinkRec.st.err = "not answering"; LinkRec.st.missing = false; LinkRec.load = async () => null; LinkRec.ready = () => false; }""")
    A.evaluate(RESET); press(A, ms=1500)
    pt = A.evaluate(CH, "postTo") or {}
    ok(A.evaluate("() => window.__sent") == [] and pt.get("state") != "confirmed", "the link record not readable: nothing confirmed, nothing posted (%s)" % pt)
    A.evaluate("() => { TCloud.on = () => false; Cloud.api = window.__capi; LinkRec.st.err = ''; }")
    # (d) split-year books both linked: asked
    A.evaluate(CLEAR); A.evaluate("() => choiceConfirm(CO(), 'bank:a1', 'Zeta Bank')"); A.evaluate(TL0, ["ZZ Basics Traders", "ZZ Basics Traders - (from 1-Apr-2021)"]); A.evaluate(OPEN, "ZZ Basics Traders"); A.evaluate(RESET)
    press(A, ms=1200)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=company]").count() == 1, "both years' books linked: asked which")
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")

    print("9. F7: may not write, a stop stays a stop, two presses, an account with no id")
    # (a) a member who may not change the company: no confirmation by FinCom, plain words, nothing posted
    A.evaluate(CLEAR); A.evaluate("() => choiceConfirm(CO(), 'bank:a1', 'Zeta Bank')"); A.evaluate(TL0, ["ZZ Basics Traders"])
    A.evaluate("() => { window.__acct = S.account; S.account = {me: {role: 'member'}}; }"); A.evaluate(RESET)
    press(A, ms=1200)
    pt = A.evaluate(CH, "postTo") or {}
    words = A.inner_text("#app [data-post-ask]") if A.locator("#app [data-post-ask]").count() else ""
    ok(pt.get("state") != "confirmed" and A.evaluate("() => window.__sent") == [] and "owner" in words and A.locator("#app [data-post-ask-go]").count() == 0,
       "a member: not confirmed by FinCom; plain words, no Post in the question (%r | %s)" % (words, pt))
    A.evaluate("() => { S.account = window.__acct; const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")
    # (b) the link record says posting is stopped and its copy here could not be written: a stop, no question
    A.evaluate(CLEAR); A.evaluate("() => choiceConfirm(CO(), 'bank:a1', 'Zeta Bank')")
    A.evaluate("""() => { const c = CO(); window.__rpc = []; TCloud.rpc = async (fn, a) => { window.__rpc.push(fn); return null; };
      LinkRec.st.rows = [{book_id: "bk-1", client_id: c.id, company_guid: "guid-zz-1", company_name: "ZZ Basics Traders", posting_allowed: false, state: "linked", version: 1}];
      LinkRec.st.err = ""; LinkRec.on = () => true; LinkRec.ready = () => true; LinkRec.load = async () => LinkRec.st.rows; S.account = {me: {role: 'member'}}; render(); }""")
    A.evaluate(RESET); press(A, ms=1200)
    ok(A.locator("#app [data-post-ask=company]").count() == 0 and A.evaluate("() => window.__sent") == [] and "tally_link_posting" not in A.evaluate("() => window.__rpc"),
       "posting stopped in the link record: no question that could allow it again, nothing posted (%s)" % A.evaluate("() => window.__toasts"))
    ok(any("stopped" in t for t in A.evaluate("() => window.__toasts")), "said as stopped (%s)" % A.evaluate("() => window.__toasts"))
    A.evaluate("() => { S.account = window.__acct; LinkRec.ready = () => false; LinkRec.st.rows = []; }")
    # (c) two presses at once: one posting
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "f7c"})
    A.evaluate("() => { const b = document.querySelector('#app [data-bank-post]'); b.click(); b.click(); }"); A.wait_for_timeout(1800)
    ok(A.evaluate("() => window.__log.filter(x => x === 'post').length") == 1 and len(A.evaluate("() => window.__sent")) == 1, "two quick presses: one posting (%s)" % A.evaluate("() => window.__log"))
    # (d) a statement with no bank account id: no question asked over and over
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"postTo": "ZZ Basics Traders"}, {"acctId": "", "acct": "XXXXXXXX9911", "k": "f7d"})
    press(A, ms=1200)
    for i in range(3):
        if A.locator("#app [data-post-ask-go]").count() and not A.evaluate("() => window.__sent").__len__():
            if A.locator("#app [data-post-ask-pick]").count() and A.evaluate(ASKV)["value"] != "Zeta Bank": A.select_option("#app [data-post-ask-pick]", "Zeta Bank")
            A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1200)
    ok(len(A.evaluate("() => window.__sent")) == 1 and A.locator("#app [data-post-ask]").count() == 0 and A.evaluate("() => !!B().stmts[0].acctId"),
       "no account id: FinCom gives the statement its account, asks once, posts (%s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate("() => B().stmts[0].acctId")))

    print("10. F5: the number on the button is what is sent, in every state")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "f5"})
    A.evaluate("""() => { const b = B(), mk = (id, o) => Object.assign({id: "s1-" + id, fp: "fp-f5-" + id, date: "2026-09-10", debit: 0, credit: 1000, narr: "NEFT " + id, dec: {name: "P " + id, mode: "NEFT"}, ledger: "Sundry Receipts", state: "ready", balOk: true, userSet: true}, o);
      b.rows = [mk("g1"), mk("g2"), mk("m", {balOk: false}), mk("o", {ledger: "Zeta Bank"}), mk("t", {debit: 1000, credit: 0, ledger: "Office Rent", tdsAtPay: 100, tdsLedger: "Ghost TDS Payable"}),
        mk("sp", {debit: 1000, credit: 0, ledger: "Office Rent", splits: [{ledger: "Office Rent", amt: 500}]}), mk("pt"),
        mk("rv", {postReview: {created: 1, n: 2, words: []}, postError: "Tally made 1 of the 2 lines sent together"}),
        mk("rh", {postReview: {created: 0, n: 2, words: ["x"]}, postError: "Tally made 0 of the 2 lines sent together and does not say which."})];
      b.postedTags = {}; b.postedTags[fpHash("fp-f5-pt")] = "2026-09-11T00:00:00Z"; render(); }""")
    A.wait_for_timeout(800); A.evaluate(RESET)
    btn = A.inner_text("#app [data-bank-post]")
    press(A)
    sent = A.evaluate("() => window.__sent")
    ok(btn == "Post to Tally (3)" and sent == [{"company": "ZZ Basics Traders", "ids": ["s1-g1", "s1-g2", "s1-rh"]}], "the count and what is sent agree: %r, %s" % (btn, sent))
    # Post to Tally (0): plain words beside it, and a press does nothing at all (nothing confirmed)
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {}, {"k": "f5z"})
    A.evaluate("() => { B().rows.forEach(r => { if (r.state === 'ready') r.balOk = false; }); render(); }"); A.wait_for_timeout(600); A.evaluate(RESET)
    btn = A.inner_text("#app [data-bank-post]")
    none = A.inner_text("#app [data-post-none]") if A.locator("#app [data-post-none]").count() else ""
    ok(btn == "Post to Tally (0)" and A.locator("#app [data-bank-post]").is_disabled() and none.startswith("Nothing ready to post"), "Post to Tally (0): off, with the words beside it (%r | %r)" % (btn, none))
    shot(A, "post-zero", "#app [data-bank-head]")
    A.evaluate("() => { const b = document.querySelector('#app [data-bank-post]'); b.disabled = false; b.click(); }"); A.wait_for_timeout(1200)
    ok(A.evaluate(CH, "bank:a1") is None and A.evaluate(CH, "postTo") is None and A.evaluate("() => window.__sent") == [] and A.evaluate(NASK) == 0, "pressing it does nothing: nothing confirmed, nothing asked, nothing sent (%s | %s)" % (A.evaluate(CH, "bank:a1"), A.evaluate(CH, "postTo")))

    print("11. F6: nothing read from Tally before posting, with the ledger list old and the real link check")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank"}, {"k": "f6"})
    A.evaluate("""() => { const c = CO(), old = "2026-01-01T00:00:00Z"; B().ledgers.live = false; B().ledgers.importedAt = old; Object.assign(Ledgers.st[c.id], {src: "browser", at: old, srcAt: old});
      window.__rb = Ledgers.readBridge; Ledgers.readBridge = async (...a) => { window.__log.push("readBridge"); return window.__rb.apply(Ledgers, a); };
      LinkRec.st.rows = [{book_id: "bk-1", client_id: c.id, company_guid: "guid-zz-1", company_name: "ZZ Basics Traders", posting_allowed: true, state: "linked", version: 1}];
      LinkRec.st.err = ""; LinkRec.on = () => true; LinkRec.ready = () => true; LinkRec.load = async () => LinkRec.st.rows;
      Bridge.call = async (url) => { window.__log.push("call " + url); return {ok: true, linkGuid: true, vouchers: [], ledgers: []}; };
      Bridge.post = window.__realPost; window.__pc = Bridge.postChecked;
      Bridge.postChecked = async (p) => { window.__log.push("post"); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id), guid: p.guid}); return {ok: true, company: p.company, results: p.vouchers.map(v => ({id: v.id, ok: true, byReply: true, verified: false, created: 1, vchId: "78"}))}; };
      render(); }""")
    A.wait_for_timeout(500); A.evaluate(RESET)
    press(A, ms=2500)
    sent = A.evaluate("() => window.__sent")
    ok(sent and sent[0]["guid"] == "guid-zz-1" and sent[0]["ids"] == ["s1-0", "s1-1", "s1-2"], "posted through the real link check, with the linked company's id (%s | %s)" % (sent, A.evaluate("() => window.__toasts")))
    ok(A.evaluate(READS) == [] and "readBridge" not in A.evaluate("() => window.__log"), "the ledger list old: still nothing read from Tally before the post (%s)" % A.evaluate("() => window.__log"))
    A.evaluate("() => { Bridge.post = window.__fakePost; Bridge.postChecked = window.__pc; Ledgers.readBridge = window.__rb; LinkRec.ready = () => false; LinkRec.st.rows = []; Bridge.call = async (url) => { window.__log.push('call ' + url); return {ok: true, vouchers: [], ledgers: []}; }; }")

    print("12. F7e / F5: bills: a ledger FinCom has not read yet keeps the bill Approved; the count is what is sent")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "f7e"})
    A.evaluate("""() => { const c = CO(), mk = (id, no, exp) => { const e = newEntry('Manual entry'); e.id = id; Object.assign(e.x, {vendorName: 'Alpha Consultants', invoiceNo: no, invoiceDate: '2026-07-01', taxable: 1000, total: 1000});
        e.natureId = 'none'; e.partyLedger = 'Sundry Receipts'; e.expenseLedger = 'Office Rent'; e.expenseUserSet = true; S.data[c.id].entries[id] = e; approve(e);
        if (exp !== 'Office Rent') { e.expenseLedger = exp; e.snapshot.lines.forEach(l => { if (l.ledger === 'Office Rent') l.ledger = exp; }); } Store.saveEntry(c.id, e); return e; };
      mk('bk1', 'B/11', 'Office Rent'); mk('bk2', 'B/12', 'Ghost Expense Ledger'); refreshStats(c.id); goStep('post', 'bills'); render(); }""")
    A.wait_for_timeout(1500); A.evaluate(RESET)
    TOPOST = "() => { S.postStop = null; render(); }"
    A.evaluate(TOPOST); A.wait_for_timeout(300)
    if A.locator('#app [data-post-tab="topost"]').count(): A.locator('#app [data-post-tab="topost"]').click(); A.wait_for_timeout(500)
    pn = A.inner_text("#app [data-post-main]") if A.locator("#app [data-post-main]").count() else ""
    A.evaluate("async () => { await postBillsToTally({ids: ['bk1', 'bk2']}); }"); A.wait_for_timeout(800)
    sent = A.evaluate("() => window.__sent")
    st2 = A.evaluate("() => { const e = S.data[S.coId].entries.bk2; return {status: e.status, err: e.postError || ''}; }")
    ok(pn == "Post 1 to Tally" and len(sent) == 1 and sent[0]["ids"] == ["bk1"], "Post 1 to Tally, and 1 sent (%r | %s | %s)" % (pn, sent, "" if pn else A.evaluate("() => [S.tab, S.step, S.view, (document.querySelector('#app [data-post-ready]') || {innerText: 'no ready section'}).innerText.slice(0, 300), JSON.stringify(postBills(S.coId) && postBills(S.coId).ready.map(e => [e.id, billSendWhy(e, CO())]))]")))
    ok(st2["status"] == "approved", "the bill whose ledger FinCom has not read yet stays Approved (%s)" % st2)
    if A.locator('#app [data-post-tab="topost"]').count(): A.locator('#app [data-post-tab="topost"]').click(); A.wait_for_timeout(500)
    said = " ".join(A.evaluate("() => window.__toasts")) + " " + (A.inner_text("#app") if A.locator("#app").count() else "")
    ok("needs a ledger FinCom has not read yet" in said and A.locator("#app button:has-text('Update from Tally')").count() >= 1, "said as needing a ledger FinCom has not read yet, with Update from Tally")

    print("13. F4: the question and the run belong to the client they were pressed for")
    A.evaluate("""() => { const c = CO(), e = newEntry('Manual entry'); e.id = 'bk3'; Object.assign(e.x, {vendorName: 'Alpha Consultants', invoiceNo: 'B/13', invoiceDate: '2026-07-02', taxable: 1000, total: 1000});
      e.natureId = 'none'; e.partyLedger = 'Sundry Receipts'; e.expenseLedger = 'Office Rent'; e.expenseUserSet = true; S.data[c.id].entries.bk3 = e; approve(e); Store.saveEntry(c.id, e); refreshStats(c.id); goStep('post', 'bills'); render(); }""")
    A.wait_for_timeout(800)
    A.evaluate(TL0, ["ZZ Basics Traders", "ZZ Basics Traders 2025-26"]); A.evaluate("() => { const c = CO(); delete c.choices.postTo; c.postTo = ''; Store.saveCompany(c); render(); }"); A.wait_for_timeout(500)
    A.evaluate("() => { window.__acts = []; window.__da = window.__da || doAct; window.doAct = (a, ...r) => { window.__acts.push([a, S.coId]); if (a === 'postAll') return; return window.__da(a, ...r); }; }")
    A.evaluate(TOPOST)
    if A.locator('#app [data-post-tab="topost"]').count(): A.locator('#app [data-post-tab="topost"]').click(); A.wait_for_timeout(500)
    if A.locator("#app [data-post-main]").count(): A.locator("#app [data-post-main]").click(); A.wait_for_timeout(1200)
    asked = A.evaluate(NASK)
    cidB = A.evaluate("""async (g) => { const c = newCompany({name: "ZZ Second Traders", gstin: ""}); c.bankAccounts = [{id: "b1", bank: "Omega Bank", acct: "998877665544", last4: "5544", ledger: ""}];
      S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; await openCompany(c.id); goStep('post', 'bills'); render(); return c.id; }""", G)
    A.wait_for_timeout(1000)
    vis = A.evaluate(NASK)
    if vis: A.locator("#app [data-post-ask-go]").first.click(); A.wait_for_timeout(800)
    ok(asked == 1 and vis == 0, "Post page: the question asked for one client is not shown for the next (%d then %d)" % (asked, vis))
    ok(not any(a == "postAll" and c == cidB for a, c in A.evaluate("() => window.__acts")) and (A.evaluate("(id) => (S.companies[id].choices || {}).postTo || null", cidB) is None), "nothing run or stored for the other client")
    A.evaluate("() => { window.doAct = window.__da; }")
    A.evaluate(RESET)
    A.evaluate("async (id) => { await postAllToTally(null, id); }", cid); A.wait_for_timeout(500)
    ok(any("pressed for" in t for t in A.evaluate("() => window.__toasts")) and A.evaluate("() => window.__sent") == [], "the Post page's run, pressed for one client, refuses while another is open (%s)" % A.evaluate("() => window.__toasts"))
    A.evaluate("() => { S.sales = {cid: S.coId, list: [], cfg: {}, sel: new Set(), sticky: new Set(), undo: null}; }")
    A.evaluate(RESET); A.evaluate("async (id) => { await postSalesToTally(id); }", cid); A.wait_for_timeout(500)
    ok(any("pressed for" in t for t in A.evaluate("() => window.__toasts")), "the Sales run, pressed for one client, refuses while another is open (%s)" % A.evaluate("() => window.__toasts"))
    # Bank: asked on one client, then another opened
    A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(800)
    case([["Zeta Bank", "Bank Accounts", "XXXX"]], [A1], {"bank:a1": "Zeta Bank"}, {"k": "f4b"}, link=("ZZ Basics Traders", "ZZ Basics Traders 2025-26"))
    press(A, ms=1200)
    asked = A.evaluate(NASK)
    A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cidB); A.wait_for_timeout(800)
    A.evaluate(ROWS, {"acctId": "b1", "bank": "Omega Bank", "acct": "998877665544", "k": "f4b2"}); A.wait_for_timeout(800)
    vis = A.evaluate(NASK)
    if vis: A.locator("#app [data-post-ask-go]").first.click(); A.wait_for_timeout(1200)
    ok(asked == 1 and vis == 0 and A.evaluate("() => window.__sent") == [], "Bank: the question asked for one client is not shown for the next, nothing posted (%d then %d, %s)" % (asked, vis, A.evaluate("() => window.__sent")))
    # Sales: asked on one client, then another opened
    A.evaluate("async (id) => { await openCompany(id); }", cid); A.wait_for_timeout(600)
    SALES = """() => { S.sales = {cid: S.coId, list: [{id: 'sv1', status: 'ready', x: {date: '2026-09-10', number: 'INV-1', customerName: 'Alpha Buyers', customerGstin: '', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}}],
      cfg: {}, sel: new Set(), sticky: new Set(), undo: null, filter: 'all', q: ''}; S.tab = 'sales'; render(); }"""
    A.evaluate(SALES); A.evaluate(TL0, ["ZZ Basics Traders", "ZZ Basics Traders 2025-26"]); A.evaluate("() => { const c = CO(); delete c.choices.postTo; c.postTo = ''; render(); }"); A.wait_for_timeout(1000)
    A.evaluate("() => { window.__sa = []; window.__sa0 = window.__sa0 || salesAct; window.salesAct = (a, ...r) => { window.__sa.push([a, SL() && SL().cid]); if (a === 'salesPost') return; return window.__sa0(a, ...r); }; }")
    sb = A.locator(".actionbar button:has-text('Post to Tally')")
    if sb.count(): sb.first.click(); A.wait_for_timeout(1200)
    asked = A.evaluate(NASK)
    A.evaluate("async (id) => { await openCompany(id); }", cidB); A.evaluate(SALES); A.wait_for_timeout(1000)
    vis = A.evaluate(NASK)
    if vis: A.locator("#app [data-post-ask-go]").first.click(); A.wait_for_timeout(800)
    ok(asked == 1 and vis == 0 and not any(a == "salesPost" for a, c in A.evaluate("() => window.__sa")), "Sales: the question asked for one client is not shown for the next, nothing run (%d then %d, %s)" % (asked, vis, A.evaluate("() => window.__sa")))
    A.evaluate("() => { window.salesAct = window.__sa0; S.sales = null; }")
    ctx.close()

    print("6. + New: Payment / Receipt direction, words, Swap them?, the company asked on Post")
    ctx = br.new_context(viewport={"width": 1366, "height": 768}, device_scale_factor=2)
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    E = ctx.new_page(); E.on("pageerror", lambda e: errors.append(str(e)[:300]))
    E.goto("http://localhost:%d/" % PORT); E.wait_for_timeout(2500); E.evaluate(READY); E.wait_for_timeout(800)
    E.evaluate(STUB, [G, LEDS]); cid2 = E.evaluate(NEWCO, G); E.wait_for_timeout(600); E.evaluate(ROWS); E.evaluate(SETL, cid2); E.evaluate(STUB, [G, LEDS])
    E.evaluate("() => { window.tallyPostSign = () => ({on: true}); render(); }")
    E.evaluate(LINK, ["ZZ Basics Traders", "ZZ Basics Traders 2025-26"])
    E.evaluate("() => { S.nlEntry = {type: 'Payment', cid: S.coId}; render(); }"); E.wait_for_timeout(1500)
    labels = E.evaluate("() => [...document.querySelectorAll('[data-nl-entry] .nle-simple label > span')].map(s => s.innerText)")
    ok(labels[:2] == ["Paid from (bank or cash)", "Paid to (party or expense)"], "Payment: Paid from (bank or cash), then Paid to (party or expense) (%s)" % labels)
    E.fill('[data-nle-in="a"]', "Office Rent"); E.fill('[data-nle-in="b"]', "Zeta Bank"); E.fill('[data-nle-amt]', "5000"); E.fill('[data-nle-narr]', "Made-up rent"); E.wait_for_timeout(400)
    w = E.inner_text("[data-nle-words]") if E.locator("[data-nle-words]").count() else ""
    ok(E.locator("[data-nle-swap]").count() == 1 and w.startswith("Dr Zeta Bank ₹"), "the pair reversed: the lines in words show it, and Swap them? is asked (%r)" % w)
    shot(E, "entry-payment-reversed", "[data-nl-entry]")
    E.locator("[data-nle-swap-yes]").click(); E.wait_for_timeout(300)
    w = E.inner_text("[data-nle-words]")
    ok(re.match(r"Dr Office Rent ₹5,000(\.00)? · Cr Zeta Bank ₹5,000(\.00)?$", w) and E.locator("[data-nle-swap]").count() == 0, "swapped: %r" % w)
    ok(not E.locator("[data-nle-post]").is_disabled() and E.locator("[data-nle-gate]").count() == 0, "no Tally company chosen: Post still pressable, no dead end")
    E.locator("[data-nle-post]").click(); E.wait_for_timeout(1200)
    ok(E.locator("[data-nl-entry] [data-post-ask=company]").count() == 1 and E.evaluate("() => window.__sent") == [], "Post asks which Tally company, inline in the form")
    shot(E, "entry-payment-ask-company", "[data-nl-entry]")
    E.select_option("[data-nl-entry] [data-post-ask-pick]", "ZZ Basics Traders"); E.locator("[data-nl-entry] [data-post-ask-go]").click(); E.wait_for_timeout(1800)
    sent = E.evaluate("() => window.__sent")
    ok(len(sent) == 1 and sent[0]["company"] == "ZZ Basics Traders" and E.locator('[data-nle-result="posted"]').count() == 1, "and it posts into it (%s)" % sent)
    shot(E, "entry-payment-posted", "[data-nl-entry]")
    E.locator("[data-nle-another]").click(); E.wait_for_timeout(300)
    E.evaluate("() => { S.nlEntry = null; render(); }"); E.wait_for_timeout(300)
    E.evaluate("() => { S.nlEntry = {type: 'Receipt', cid: S.coId}; render(); }"); E.wait_for_timeout(1200)
    labels = E.evaluate("() => [...document.querySelectorAll('[data-nl-entry] .nle-simple label > span')].map(s => s.innerText)")
    ok(labels[:2] == ["Received in (bank or cash)", "Received from"], "Receipt: Received in (bank or cash), then Received from (%s)" % labels)
    E.fill('[data-nle-in="a"]', "Zeta Bank"); E.fill('[data-nle-in="b"]', "Sundry Receipts"); E.fill('[data-nle-amt]', "1200"); E.wait_for_timeout(300)
    w = E.inner_text("[data-nle-words]") if E.locator("[data-nle-words]").count() else ""
    ok(w.startswith("Dr Zeta Bank ₹1,200") and "Cr Sundry Receipts" in w and E.locator("[data-nle-swap]").count() == 0, "Receipt in words, nothing asked (%r)" % w)
    shot(E, "entry-receipt", "[data-nl-entry]")

    print("14. F1: + New posts what the form shows at the moment of posting")
    E.evaluate("() => { S.nlEntry = null; const c = CO(); delete (c.choices || {}).postTo; c.postTo = ''; Store.saveCompany(c); render(); }"); E.wait_for_timeout(300)
    E.evaluate(RESET)
    E.evaluate("() => { S.nlEntry = {type: 'Payment', cid: S.coId}; render(); }"); E.wait_for_timeout(1200)
    E.fill('[data-nle-in="a"]', "Office Rent"); E.fill('[data-nle-in="b"]', "Zeta Bank"); E.fill('[data-nle-amt]', "5000"); E.fill('[data-nle-narr]', "Made-up rent"); E.wait_for_timeout(300)
    E.locator("[data-nle-post]").click(); E.wait_for_timeout(1200)
    asked = E.locator("[data-nl-entry] [data-post-ask=company]").count()
    E.locator("[data-nle-swap-yes]").click(); E.fill('[data-nle-amt]', "7000"); E.wait_for_timeout(400)
    still = E.locator("[data-nl-entry] [data-post-ask]").count()
    ok(asked == 1 and still == 0, "the form changed while the question was open: the question closed (%d then %d)" % (asked, still))
    shot(E, "entry-after-swap", "[data-nl-entry]")
    if not still: E.locator("[data-nle-post]").click(); E.wait_for_timeout(1200)
    E.select_option("[data-nl-entry] [data-post-ask-pick]", "ZZ Basics Traders"); E.locator("[data-nl-entry] [data-post-ask-go]").click(); E.wait_for_timeout(1800)
    xml = (E.evaluate("() => window.__xml") or [""])[-1] if E.evaluate("() => window.__xml") else ""
    got = []
    for blk in re.findall(r"<(?:ALL)?LEDGERENTRIES\.LIST>([\s\S]*?)</(?:ALL)?LEDGERENTRIES\.LIST>", xml):
        nm = re.search(r"<LEDGERNAME>(.*?)</LEDGERNAME>", blk); pos = re.search(r"<ISDEEMEDPOSITIVE>(\w+)</ISDEEMEDPOSITIVE>", blk); am = re.search(r"<AMOUNT>(-?[\d.]+)</AMOUNT>", blk)
        if nm and pos and am: got.append(("Dr" if pos.group(1) == "Yes" else "Cr", nm.group(1).replace("&amp;", "&"), abs(float(am.group(1)))))
    w = E.inner_text("[data-nle-words]") if E.locator("[data-nle-words]").count() else ""
    shown = [(d, n, float(a.replace(",", ""))) for d, n, a in re.findall(r"(Dr|Cr) (.+?) ₹([\d,]+(?:\.\d+)?)", w)]
    ok(got == [("Dr", "Office Rent", 7000.0), ("Cr", "Zeta Bank", 7000.0)], "what Tally received: Dr Office Rent 7,000 / Cr Zeta Bank 7,000 (%s)" % got)
    ok(shown == got, "the words on the screen are what was sent (%r | %s)" % (w, got))
    # F4 on + New: asked for one client, then the form's client changed
    E.evaluate("() => { S.nlEntry = null; const c = CO(); delete (c.choices || {}).postTo; c.postTo = ''; Store.saveCompany(c); const b = newCompany({name: 'ZZ Second Traders', gstin: ''}); S.companies[b.id] = b; S.data[b.id] = {parties: {}, entries: {}, loaded: true}; window.__cidB = b.id; render(); }")
    E.evaluate(RESET); E.evaluate("() => { S.nlEntry = {type: 'Payment', cid: S.coId}; render(); }"); E.wait_for_timeout(1200)
    E.fill('[data-nle-in="a"]', "Zeta Bank"); E.fill('[data-nle-in="b"]', "Office Rent"); E.fill('[data-nle-amt]', "900"); E.wait_for_timeout(300)
    E.locator("[data-nle-post]").click(); E.wait_for_timeout(1200)
    asked = E.locator("[data-nl-entry] [data-post-ask]").count()
    E.select_option("[data-nle-client]", E.evaluate("() => window.__cidB")); E.wait_for_timeout(800)
    vis = E.locator("[data-nl-entry] [data-post-ask]").count()
    if vis: E.locator("[data-nl-entry] [data-post-ask-go]").click(); E.wait_for_timeout(1200)
    ok(asked == 1 and vis == 0 and E.evaluate("() => window.__sent") == [] and E.evaluate("() => (S.companies[window.__cidB].choices || {}).postTo || null") is None,
       "+ New: the question asked for one client is not shown once the form's client changes, nothing stored or posted (%d then %d)" % (asked, vis))
    ctx.close()
    br.close()

if errors: print("page errors:", errors[:5])
ok(not errors, "no page errors")
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
