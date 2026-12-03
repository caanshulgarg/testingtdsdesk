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
    window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)});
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
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: o.acct || "001122334455", from: "2026-09-01", to: "2026-09-30"}], cur: "s1",
    rows: [mk(0, "Sundry Receipts", "ready"), mk(1, "Sundry Receipts", "ready"), mk(2, "Sundry Receipts", "ready"), mk(3, "Ghost Party Ledger", "ready"), mk(4, "", "attention")], rules: [], wrules: [],
    ledgers: {list: window.__leds, importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  try { localStorage.setItem(wideCheckKey(), String(Date.now())); } catch (e){}
  render(); return c.id; }"""
# the companies FinCom's cloud links to the client (TLight: the Tally page's light read)
LINK = """(names) => { const c = CO(); TLight.st = Object.assign(TLight.st || {}, {cos: names.map(n => ({company: n, client_id: c.id, gstin: c.gstin})), loaded: true}); if (typeof LinkRec === "object") LinkRec.ready = () => false; }"""
RESET = "() => { window.__log = []; window.__sent = []; window.__busy = []; window.__toasts = []; window.__file = null; }"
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
    A.evaluate("() => { choiceConfirm(CO(), 'postTo', 'ZZ Other Company Pvt Ltd'); choiceConfirm(CO(), 'bank:a1', 'Zeta Bank'); Bridge.post = async (p, a, b) => { window.__log.push('post'); const r = await window.__realPost.call(Bridge, p, a, b); if (!r.notAllowed) window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)}); return r; }; render(); }")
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
    ctx.close()
    br.close()

if errors: print("page errors:", errors[:5])
ok(not errors, "no page errors")
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
