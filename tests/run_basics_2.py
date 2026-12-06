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
     it inline (the linked one now a labelled suggestion, not preselected) and posts.
The second review of 03-Dec-2026 (sections 15-21) and the rules they hold, in plain words:
  - FinCom puts a Tally ledger or company in front of a person as ALREADY CHOSEN only when it is a proven exact match.
    Anything weaker is a labelled suggestion at the top of the list ("Suggested: Zeta Bank — pick to use"); nothing is
    preselected, and Post in the question stays off, with "Choose one first." beside it, until the person picks. No guess
    is ever one Enter or click away from posting.
  - The bank ledger is proven (and confirmed by FinCom on the press) only when the statement's full account number (6
    digits or more, unmasked) equals the account's own stored full number (or the account has none), no other bank account
    of the client has that number, and exactly one ledger under Bank Accounts / Bank OD A/c / Bank OCC A/c (any group
    under them) carries it, not confirmed for another account. FinCom's own stored guess is only a hint, never in the way
    of that proof; a person's earlier value is never replaced quietly (the exact one is then a suggestion).
  - A suggestion is never a ledger whose own full number is a different number, one confirmed or guessed for another
    account of the client, one named as another bank ("Zeta Bank 4455" for a Kappa Bank account), or any one when more than
    one fits. The same checks decide the guess FinCom keeps when a ledger list comes in or a statement makes an account,
    and what the set-up line and Bank settings show: a stored guess is never one Confirm away.
  - A statement whose full number is not its account's: "This statement's account number (··9900) is not this bank
    account's (··4455). Which account is it?" (the account with that number if any / this account / a new account);
    nothing is confirmed or posted and the lines stay Ready until answered. A statement with no account is tied to the
    account with the same full number; otherwise asked, and a new account is made only on that answer.
  - The answer is checked again when it is given: a ledger confirmed for another account meanwhile is refused, in words.
  - A posting run is bound to the client it was started for: its bank data, bills, sales list, ledger list and storage,
    whatever is open when it waits; what Tally accepted is recorded to that client, and a second press sends nothing again.
  - One posting at a time, whatever starts it (the press, a row's Post, More › Post, Post again, a repost, the classic
    Post): a second start is refused in words.
  - Bills with no ledger list held: nothing goes, said with Update from Tally; a bill Tally refuses stays Approved.
  - A company picked from the companies open in Tally while the link data could not load is asked once more when the
    link data later names another ("FinCom's link now says <X>; you chose <Y>"). The one company linked, when it is not
    exact (a person's other value, the link record unreadable), is a labelled suggestion too, never preselected.
  - The callers around the press (a row's Post, More › Post, Post again, a repost, the classic Post) may hold instead of
    asking, always in words: a statement whose number is not its account's, a ledger not confirmed, a posting going on.
  - Never a read of Tally before posting; duplicate protection unchanged; Daily Check's auto-post untouched (off).
  - Section 15 is the table of the decision (bankLedgerDecide): auto (preselected = the exact ledger), suggest or plain
    ask (preselected = None), which (the statement is another account's), ready (a person's confirmed ledger).
The third review of 04-Dec-2026 (sections 22-27), in plain words:
  - Every post path (bank lines, an earlier posting's answer, the read-back, the heal from the bridge's job record, "posted
    before; post again?", Create Tally file, bills, the Post page, sales, an earlier posting's answer for sales, sales one
    by one) keeps its client to the end: another client opened at each place the run waits, the first client gets its
    results in its own stores, and the other client's bank, sales, bills and setup are byte-identical before and after.
  - The sales duplicate check judges by the client's own sales settings (its credit-note type), whatever is open.
  - A statement's number: masked, compared by the digits it shows; printing no number, asked which account it is and never
    confirmed by FinCom (once the person ties it and the ledger is confirmed, it flows); another bank's name, asked; the
    last 8 digits, an IFSC beside it or the branch's digits before it, that account when no other account also fits (since
    review 10 only the number itself, its zeros aside, is confirmed by FinCom; the others are one question). The
    number is kept on an account that had none once FinCom confirms from it (or the person says "this account"); a
    confirmed ledger whose own number is not the statement's is asked again, never posted into.
  - One posting at a time in a tab, the refusal naming what is posting; a cloud posting waits as it does on staging
    (sections 35, and tests/run_post_wait_same.py against the staging build).
  - The company picked in the press's question is the one used: never asked again by the old popup.
  - The Post page posts exact bills on the press, no popup; Preview all (and each bill's Preview) shows them first.
  - Bills with no ledger list: FinCom's cloud copy loaded once first (never Tally), only then refused.
The fourth and fifth reviews (sections 28, 30, 34) and the rule as it now stands, precisely:
  - FinCom confirms a bank ledger by itself ("auto") only when the statement prints its number in full and unmasked (6
    digits or more), that number is the account's own (equal with leading zeros dropped, or a part of it of 6 digits or
    more, or it with a prefix) and no other account of the client fits it, and exactly one ledger under the bank groups
    carries that number (leading zeros dropped). A masked, short or missing number is never confirmed by FinCom: at most a
    labelled suggestion (a statement a person tied to the account may use the account's own stored number).
  - A confirmed ledger is used ("ready") only when nothing contradicts it: its own full number against the account's
    number (always, whoever tied the statement) and against the statement's digits (full, or the start and end a masked or
    short one shows). A contradiction is asked; a person picking that ledger again for that statement is their say.
  - Section 28 checks this over every combination of made-up accounts, statement numbers, ledgers and choices: never ready
    or exact against a contradicting number, exact only with one account and one ledger fitting, the same answer twice,
    and the inputs never changed.
  - The statement's number is kept on an account only when it fits what the account shows (never its last 4 digits
    changed); "this account in spite of its number" stays on the statement; Bank settings shows the number kept, with
    Correct and Clear. A masked number is read with its spaces, dots and dashes taken out and compared place by place.
  - (review 6) The posting that ended as queued and was marked later (rounds 4-6) is not on this branch: a cloud posting
    waits as on staging. A second press while one waits in FinCom's cloud says so and offers Cancel that posting (section
    35); a part of the page that cannot load is said plainly and nothing is posted (section 36).
The seventh review (sections 28 extended, 37-40), in plain words:
  - A masked number is compared by EVERY digit it shows, wherever it sits ("XXXX XXXX 99XX" too), place by place against
    the account's full number of the same length; "nothing to compare" only when it shows no digit at all. A mask showing
    only middle digits, of another length than the account's number, cannot be placed: asked, never posted. The same for
    the confirmed ledger's own number and for another account fitting too. A full number is a part of the account's with
    its zeros kept ("036189" is a part of 54189036189); another account fitting with its zeros dropped is asked too.
    Section 28 adds middle-digit masks in every separator style, a seeded random part, and the reviewer's three
    invariants: never used when a digit shown contradicts the account, or the confirmed ledger's number, or when another
    account fits too.
  - A bill whose answer never came, or whose reply needs a look (Tally accepted it), is never Ready and never sent again by
    a second press: it waits under "Not confirmed in Tally" (as the Post page has such answers); only a plain refusal with
    Tally's words keeps it Approved and Ready to post again.
  - Cancel that posting says what happened in words (already started or finished; the server's own refusal); a posting
    whose entries are all held by an earlier posting (maybe another person's) is not cancelled from here: said where it
    is; the refused press goes on after a cancel only if no posting started since; a posting outside a posting run
    (payroll) is not the one a refusal names.
The eighth review (sections 28 extended, 41), in plain words:
  - Every digit a mask shows is compared, whatever FinCom knows of the account: an account known only by its last 4 (or by
    a stored mask such as XXXXXXXX4455) is compared in the mask's last 4 places, which are the number's last 4 places
    whatever its length ("XXXX XXXX 99XX" is not ··4455); a mask none of whose digits can be placed against it is asked.
  - A mask of another length than the account's number: the digits before its first mask are the number's first digits,
    its last 4 places (and digits joined to them) the number's last places, every other digit must be in the number, in
    order, between them ("XXXX 99XX XXXX 4455" is not 001122334455). The same for the confirmed ledger's own number (a
    ledger number that is only a last 4 or a mask too); another account, known by its full number or its last 4, fitting
    as well is asked.
  - '#' (and '●') are mask marks ("##99##334455" is a mask, never the number 334455); '/' splits a number as a space does
    ("9911/22/334455" is read whole, and is not 001122334455); a lone '#' before the number is a label; a branch code
    ("Br 0263") is not the number. A number printed with a prefix fits only when it is longer than the account's number.
  - The confirmed ledger's number that is the account's own without its leading zeros does not make a fitting statement a
    question. The question and the line's words quote a mask as printed, never as "··99"; a new account made from such a
    statement is not labelled with its middle digits.
  - A press refused while another posting waits goes on after [Cancel that posting] only where it was pressed: anything
    else open by then is said ("…something else is open now, so nothing was posted. Press Post again."), and a press that
    finds nothing to send says so. A payroll posting for the same client while a run waits is not the run's posting. A
    bill whose answer did not come is said as "not confirmed by Tally yet", not "not posted", and counted once.
The ninth review (section 41 adjusted; the table in tests/run_bank_no_table.js), in plain words:
  - ONE reading and ONE rule for every number (the statement's, the account's, the ledger's): digits are known, mask marks
    (X x * # • ●, and dots that are more than one separator, "1234....4455") are unknown places, spaces, dashes, slashes
    and single dots only separate. The digits are laid on the account's number place by place when the lengths agree;
    when they differ, the digits before the first mask from the start and every other digit from the end. Any digit that
    is not the account's at its place (or has no place in it) means it is not this account: asked, never posted; a number
    none of whose digits can be placed for sure is asked too. "XXXX 22XX XXXX 4455" is not 001122334455 (its 22 would sit
    where the account has 00); "XXXX0011XXXX4455" is. Another account that may be the one printed is asked about.
The tenth review (sections 38 extended, 42; the table extended), in plain words:
  - An account known only by its last 4 (or a stored mask): a first digit that sits in the last 4 places is laid on them
    too ("9988776633X5" is not ··4455). Runs of dots at the start or end of a number are unknown places ("......334455" is
    a mask, never the full number 334455). A plain number that is only the end of the account's is asked once, never
    confirmed by FinCom. A statement's extra first digits that are not the ledger's own are asked. A mask whose middle
    digits rule another account (of the same length) out is not asked about it. Other dashes and commas separate; ? _ ∗,
    look-alike X letters and … are unknown places.
  - A bill whose cloud posting ended with no answer for it, was cancelled or failed goes back to review as on staging (not
    sent again); only Tally's plain refusal stays Approved. + New's posting is a posting run: while it waits in FinCom's
    cloud another press offers Cancel that posting (tests/run_entry_wait_lock.py).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_basics_2.py   (BASICS2_SHOTS=<dir>: screenshots, x2)"""
import os, re, time, threading, functools, http.server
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
STUB = """([g, leds]) => { if (!window.__openForReal && !/__openCo/.test(String(Bridge.openFor))) window.__openForReal = Bridge.openFor; window.__toasts = []; const t0 = window.toast; window.toast = (m, o) => { window.__toasts.push(String(m)); return t0 && t0(m, o); };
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
    A.evaluate("async () => { if (window.loadPart) await window.loadPart('bankdecide'); }")   # (review 5: FinCom's posting decisions, a lazy part)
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
    # (review 4: the ledger's number with its leading zeros dropped is the same number, section 23; here a ledger with no
    # number, matched by the bank's name only)
    case([["Zeta Bank", "Bank Accounts", ""]], [A1], {"postTo": "ZZ Basics Traders"}, {"k": "f2d"})
    press(A, ms=1200)
    av = A.evaluate(ASKV)
    # (round 2 of the review: a name match is a labelled suggestion, never preselected; it was preselected and one click
    # posted it)
    ok(A.evaluate("() => window.__sent") == [] and av and av["value"] == "" and any(v == "Zeta Bank" and t.startswith("Suggested:") for v, t in av["opts"]) and not (A.evaluate(CH, "bank:a1") or {}).get("by") == "FinCom",
       "no number on the ledger: asked, the bank's name match offered as a labelled suggestion, nothing preselected (%s)" % av)
    shot(A, "ledger-ask-suggestion", "#app .bsp-pre")
    ok(A.evaluate("() => { const b = document.querySelector('#app [data-post-ask-go]'); return !!b && b.disabled; }"), "Post in the question is off until the suggestion is picked")
    if A.locator("#app [data-post-ask-pick]").count(): A.select_option("#app [data-post-ask-pick]", "Zeta Bank")
    A.locator("#app [data-post-ask-go]").click() if A.locator("#app [data-post-ask-go]").count() else None; A.wait_for_timeout(1500)
    ok(len(A.evaluate("() => window.__sent")) == 1, "picked, then Post: posts")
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
    # (review 4: a ledger whose own number is not the new account's ··9911 would rightly be asked again; here one with no number)
    case([["Zeta Bank", "Bank Accounts", ""]], [A1], {"postTo": "ZZ Basics Traders"}, {"acctId": "", "acct": "XXXXXXXX9911", "k": "f7d"})
    press(A, ms=1200)
    # (round 2 of the review: no account is made before the person says so: asked which account, then its ledger)
    seen = []
    for i in range(4):
        if A.locator("#app [data-post-ask-go]").count() and not A.evaluate("() => window.__sent").__len__():
            kind = A.evaluate("() => document.querySelector('#app [data-post-ask]').dataset.postAsk"); seen.append(kind)
            A.select_option("#app [data-post-ask-pick]", "new" if kind == "which" else "Zeta Bank")
            A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1200)
    ok(len(A.evaluate("() => window.__sent")) == 1 and A.locator("#app [data-post-ask]").count() == 0 and A.evaluate("() => !!B().stmts[0].acctId") and seen == ["which", "ledger"],
       "no account id: asked which account (a new one), then its ledger, once each; posts (%s | %s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate("() => B().stmts[0].acctId"), seen))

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
    # (the spy is on postAllToTally itself, which the Post page's press runs: it can fail; a control below shows it records)
    A.evaluate("() => { window.__acts = []; window.__pa0 = window.__pa0 || window.postAllToTally; window.postAllToTally = (...r) => { window.__acts.push(['postAll', S.coId]); }; }")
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
    ok(not any(a == "postAll" for a, c in A.evaluate("() => window.__acts")) and (A.evaluate("(id) => (S.companies[id].choices || {}).postTo || null", cidB) is None), "nothing run or stored for the other client (%s)" % A.evaluate("() => window.__acts"))
    # control: the same press answered on its own client does run postAllToTally (the spy records)
    A.evaluate("async (id) => { await openCompany(id); goStep('post', 'bills'); S.postStop = null; render(); }", cid); A.wait_for_timeout(800)
    if A.locator('#app [data-post-tab="topost"]').count(): A.locator('#app [data-post-tab="topost"]').click(); A.wait_for_timeout(500)
    if A.locator("#app [data-post-main]").count(): A.locator("#app [data-post-main]").click(); A.wait_for_timeout(1000)
    if A.locator("#app [data-post-ask-pick]").count(): A.select_option("#app [data-post-ask-pick]", "ZZ Basics Traders"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(800)
    ok(any(a == "postAll" and c == cid for a, c in A.evaluate("() => window.__acts")), "control: answered on its own client, the press runs postAllToTally (%s)" % A.evaluate("() => window.__acts"))
    A.evaluate("() => { window.postAllToTally = window.__pa0; const c = CO(); delete c.choices.postTo; c.postTo = ''; Store.saveCompany(c); }")
    A.evaluate("async (id) => { await openCompany(id); goStep('post', 'bills'); render(); }", cidB); A.wait_for_timeout(600)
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
    A.evaluate("() => { window.__sa = []; window.__ps0 = window.__ps0 || window.postSalesToTally; window.postSalesToTally = (...r) => { window.__sa.push(['salesPost', SL() && SL().cid]); }; }")
    sb = A.locator(".actionbar button:has-text('Post to Tally')")
    if sb.count(): sb.first.click(); A.wait_for_timeout(1200)
    asked = A.evaluate(NASK)
    A.evaluate("async (id) => { await openCompany(id); }", cidB); A.evaluate(SALES); A.wait_for_timeout(1000)
    vis = A.evaluate(NASK)
    if vis: A.locator("#app [data-post-ask-go]").first.click(); A.wait_for_timeout(800)
    ok(asked == 1 and vis == 0 and not any(a == "salesPost" for a, c in A.evaluate("() => window.__sa")), "Sales: the question asked for one client is not shown for the next, nothing run (%d then %d, %s)" % (asked, vis, A.evaluate("() => window.__sa")))
    # control: on its own client, answered, the press runs postSalesToTally (the spy records)
    A.evaluate("async (id) => { await openCompany(id); }", cid); A.evaluate(SALES); A.evaluate("() => { const c = CO(); delete c.choices.postTo; c.postTo = ''; render(); }"); A.wait_for_timeout(800)
    if sb.count(): sb.first.click(); A.wait_for_timeout(1000)
    if A.locator("#app [data-post-ask-pick]").count(): A.select_option("#app [data-post-ask-pick]", "ZZ Basics Traders"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(800)
    ok(any(a == "salesPost" and c == cid for a, c in A.evaluate("() => window.__sa")), "control: answered on its own client, the press runs postSalesToTally (%s)" % A.evaluate("() => window.__sa"))
    A.evaluate("() => { window.postSalesToTally = window.__ps0; S.sales = null; }")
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
    # + New: the run is bound to its client: another client opened while Tally works, the result is the form's client's
    E.evaluate("() => { S.nlEntry = null; const c = CO(); choiceConfirm(c, 'postTo', 'ZZ Basics Traders'); render(); }"); E.wait_for_timeout(300)
    E.evaluate(RESET); E.evaluate("() => { S.nlEntry = {type: 'Payment', cid: S.coId}; render(); }"); E.wait_for_timeout(1200)
    E.fill('[data-nle-in="a"]', "Office Rent"); E.fill('[data-nle-in="b"]', "Zeta Bank"); E.fill('[data-nle-amt]', "800"); E.wait_for_timeout(300)
    E.evaluate("() => { window.__slow = Bridge.post; Bridge.post = async (p, a, b) => { await new Promise(r => setTimeout(r, 1500)); return window.__slow(p, a, b); }; }")
    E.locator("[data-nle-post]").click(); E.wait_for_timeout(400)
    E.evaluate("async () => { await openCompany(window.__cidB); }"); E.wait_for_timeout(2200)
    sent = E.evaluate("() => window.__sent")
    ok(len(sent) == 1 and sent[0]["company"] == "ZZ Basics Traders" and E.evaluate("() => S.coId === window.__cidB"), "+ New: another client opened while Tally worked: the form's client's company got it (%s)" % sent)
    E.evaluate("() => { Bridge.post = window.__slow; }")
    ctx.close()

    # ================================================================== the second review (03-Dec-2026, round 2)
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2); A = ctx.new_page(); A.on("pageerror", lambda e: errors.append(str(e)[:300]))
    A.goto("http://localhost:%d/" % PORT); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(800)
    A.evaluate(STUB, [G, LEDS]); cid = A.evaluate(NEWCO, G); A.wait_for_timeout(600)
    A.evaluate(ROWS); A.wait_for_timeout(800); A.evaluate(SETL, cid); A.evaluate(STUB, [G, LEDS]); A.evaluate(LINK, ["ZZ Basics Traders"]); A.evaluate("() => render()"); A.wait_for_timeout(600)
    K1 = {"id": "k1", "bank": "Kappa Bank", "acct": "990000004455", "last4": "4455"}
    GUESS = "([k, v]) => { const c = CO(); choiceGuess(c, k, v, 'an older guess'); Store.saveCompany(c); }"
    SUG = "() => [...document.querySelectorAll('#app [data-post-ask-suggest]')].map(e => e.textContent)"
    GODIS = "() => { const b = document.querySelector('#app [data-post-ask-go]'), w = document.querySelector('#app [data-post-ask-choose]'); return {off: !!b && b.disabled, words: w ? w.textContent : ''}; }"

    print("15. table: the bank ledger decision over made-up cases (auto / suggest / plain ask; preselected only when exact)")
    Z1 = {"id": "z1", "bank": "Zeta Bank", "acct": "001122334455", "last4": "4455"}
    Z2 = {"id": "z2", "bank": "Zeta Bank", "acct": "556677889900", "last4": "9900"}
    ZM = {"id": "zm", "bank": "Zeta Bank", "acct": "XXXXXXXX4455", "last4": "4455"}
    ZN = {"id": "zn", "bank": "Zeta Bank", "acct": "", "last4": ""}
    KA = {"id": "k1", "bank": "Kappa Bank", "acct": "990000004455", "last4": "4455"}
    ZD = {"id": "zd", "bank": "Zeta Bank", "acct": "001122334455", "last4": "4455"}
    BA, OD, OCC = "Bank Accounts", "Bank OD A/c", "Bank OCC A/c"
    T = [  # name, accounts, account, statement number, ledgers, choices {key: [value, confirmed|guessed|old]}, kind, preselected, suggested
        ("full number on statement and ledger", [Z1], "z1", "001122334455", [["Zeta Bank", BA, "001122334455"]], {}, "auto", "Zeta Bank", None),
        ("no statement: the account's own number", [Z1], "z1", None, [["Zeta Bank", BA, "001122334455"]], {}, "auto", "Zeta Bank", None),
        ("a statement printing no number (review 3, M1): asked which account, never confirmed", [Z1], "z1", "", [["Zeta Bank", BA, "001122334455"]], {}, "which", None, None),
        ("statement without leading zeros: that account (review 3: a part of its stored number)", [Z1], "z1", "1122334455", [["Zeta Bank", BA, "001122334455"]], {}, "auto", "Zeta Bank", None),
        ("statement number not this account's", [Z1], "z1", "556677889900", [["Zeta Bank", BA, "001122334455"], ["Omega Bank", BA, "556677889900"]], {}, "which", None, None),
        ("statement number is another account's", [Z1, Z2], "z1", "556677889900", [["Zeta Bank", BA, "001122334455"]], {}, "which", None, None),
        ("masked account, statement is another account's", [ZM, Z2], "zm", "556677889900", [["Zeta Bank", BA, ""]], {}, "which", None, None),
        ("masked: the one ledger named as the bank", [ZM], "zm", "XXXX4455", [["Zeta Bank", BA, ""]], {}, "suggest", None, "Zeta Bank"),
        ("masked: two ledgers of the bank", [ZM], "zm", None, [["Zeta Bank", BA, ""], ["Zeta Bank OD", OD, ""]], {}, "ask", None, None),
        ("the number on a ledger outside the bank groups", [Z1], "z1", None, [["Zeta Bank", "Sundry Debtors", "001122334455"]], {}, "ask", None, None),
        ("Bank OCC A/c with the full number", [Z1], "z1", None, [["Zeta Current", OCC, "001122334455"]], {}, "auto", "Zeta Current", None),
        ("two ledgers with the same number", [Z1], "z1", None, [["Zeta Bank", BA, "001122334455"], ["Zeta Bank 2", BA, "001122334455"]], {}, "ask", None, None),
        ("the number's ledger confirmed for the other account", [Z1, Z2], "z2", None, [["Zeta Bank", BA, "556677889900"]], {"bank:z1": ["Zeta Bank", "confirmed"]}, "ask", None, None),
        ("second account: the free OCC ledger suggested", [Z1, Z2], "z2", None, [["Zeta Bank", BA, ""], ["Zeta Bank Current", OCC, ""]], {"bank:z1": ["Zeta Bank", "confirmed"]}, "suggest", None, "Zeta Bank Current"),
        ("probe 1: an older guess with two Zeta ledgers", [Z1, Z2], "z2", None, [["Zeta Bank", BA, ""], ["Zeta Bank Current", OCC, ""]], {"bank:z2": ["Zeta Bank", "guessed"]}, "ask", None, None),
        ("probe 2: another bank's ledger guessed", [Z1, KA], "k1", None, [["Zeta Bank 4455", BA, ""], ["Kappa Bank", BA, ""]], {"bank:k1": ["Zeta Bank 4455", "guessed"]}, "suggest", None, "Kappa Bank"),
        ("another bank's ledger, the only one", [Z1, KA], "k1", None, [["Zeta Bank 4455", BA, ""]], {"bank:k1": ["Zeta Bank 4455", "guessed"]}, "ask", None, None),
        ("a person's confirmation", [Z1], "z1", None, [["Zeta Bank", BA, ""]], {"bank:z1": ["Zeta Bank", "confirmed"]}, "ready", None, None),
        ("the ledger guessed for the other account", [Z1, Z2], "z2", None, [["Zeta Bank", BA, ""]], {"bank:z1": ["Zeta Bank", "guessed"]}, "ask", None, None),
        ("a guess whose own number differs", [Z1], "z1", None, [["Omega Bank", BA, "998877665544"], ["Zeta Bank", BA, ""]], {"bank:z1": ["Omega Bank", "guessed"]}, "suggest", None, "Zeta Bank"),
        ("the only ledger's own number differs", [Z1], "z1", None, [["Zeta Bank", BA, "998877665544"]], {"bank:z1": ["Zeta Bank", "guessed"]}, "ask", None, None),
        ("FinCom's guess differs from the exact one", [Z1], "z1", None, [["Zeta Bank", BA, "001122334455"], ["Zeta Savings", BA, ""]], {"bank:z1": ["Zeta Savings", "guessed"]}, "auto", "Zeta Bank", None),
        ("a person's saved value differs from the exact one", [Z1], "z1", None, [["Zeta Bank", BA, "001122334455"], ["Zeta Savings", BA, ""]], {"bank:z1": ["Zeta Savings", "old"]}, "suggest", None, "Zeta Bank"),
        ("no bank ledger at all", [Z1], "z1", None, [], {}, "ask", None, None),
        ("a masked number on the ledger", [Z1], "z1", "001122334455", [["Zeta Bank", BA, "XXXX4455"]], {}, "suggest", None, "Zeta Bank"),
        ("an account with no number", [ZN], "zn", None, [["Zeta Bank", BA, "001122334455"]], {}, "suggest", None, "Zeta Bank"),
        ("two accounts with the same number", [Z1, ZD], "z1", None, [["Zeta Bank", BA, "001122334455"]], {}, "suggest", None, "Zeta Bank"),
        ("Kappa OD with the full number", [Z1, KA], "k1", None, [["Kappa OD", OD, "990000004455"], ["Zeta Bank", BA, ""]], {}, "auto", "Kappa OD", None),
        ("FinCom's guess is the exact one", [Z1], "z1", None, [["Zeta Bank", BA, "001122334455"]], {"bank:z1": ["Zeta Bank", "guessed"]}, "auto", "Zeta Bank", None),
        ("last four digits in a ledger's name", [Z1], "z1", None, [["Current 4455", BA, ""]], {}, "suggest", None, "Current 4455"),
        ("a statement number equal to the account's and a guess elsewhere", [Z1, Z2], "z1", "001122334455", [["Zeta Bank", BA, "001122334455"]], {"bank:z2": ["Zeta Bank", "guessed"]}, "auto", "Zeta Bank", None),
    ]
    DEC = """([accs, accId, stNo, leds, choices]) => { if (typeof bankLedgerDecide !== "function") return {kind: "missing"};
      const co = {id: "tbl-co", name: "ZZ Table Co", bankAccounts: accs.map(a => Object.assign({ledger: ""}, a)), choices: {}};
      Object.entries(choices).forEach(([k, [v, st]]) => { const a = co.bankAccounts.find(x => "bank:" + x.id === k); if (a) a.ledger = v; if (st !== "old") co.choices[k] = {value: v, state: st, by: st === "confirmed" ? "a person" : "FinCom", at: "2026-12-01T00:00:00Z"}; });
      const acc = co.bankAccounts.find(a => a.id === accId), d = bankLedgerDecide(co, acc, stNo, leds.map(([name, group, acNo]) => ({name, group, acNo})));
      return {kind: d.kind, pre: d.pre || null, suggest: d.suggest || null}; }"""
    for (nm, accs, aid, stno, leds, chs, kind, pre, sug) in T:
        d = A.evaluate(DEC, [accs, aid, stno, leds, chs])
        ok(d == {"kind": kind, "pre": pre, "suggest": sug} and (kind == "auto" or d["pre"] is None), "%s: %s, preselected %s, suggested %s (%s)" % (nm, kind, pre, sug, d))
    print("  (%d cases)" % len(T))

    print("16. item 1: the ledger question: nothing preselected unless exact; a guess only as a labelled suggestion")
    # probe 1: a second Zeta account whose ledger is in Bank OCC A/c, an older guess "Zeta Bank" stored for it
    case([["Zeta Bank", "Bank Accounts", ""], ["Zeta Bank Current", "Bank OCC A/c", ""]], [A1, A2], {"postTo": "ZZ Basics Traders"}, {"acctId": "a2", "acct": "556677889900", "k": "r2p1"})
    A.evaluate(GUESS, ["bank:a2", "Zeta Bank"]); A.evaluate("() => render()"); A.wait_for_timeout(400)
    press(A, ms=1200)
    av, gd = A.evaluate(ASKV), A.evaluate(GODIS)
    ok(av and av["value"] == "" and A.evaluate("() => window.__sent") == [], "probe 1: the older guess “Zeta Bank” is not preselected, nothing posted (%s)" % av)
    ok(gd["off"] and "Choose" in gd["words"], "Post in the question is off, with the words why beside it (%s)" % gd)
    A.evaluate("() => { const b = document.querySelector('#app [data-post-ask-go]'); if (b) { b.disabled = false; b.click(); } }"); A.wait_for_timeout(1000)
    ok(A.evaluate("() => window.__sent") == [] and (A.evaluate(CH, "bank:a2") or {}).get("state") != "confirmed", "Post forced with nothing chosen: nothing confirmed, nothing sent")
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")
    # probe 2: a Kappa Bank account with another bank's ledger guessed ("Zeta Bank 4455", by the last 4 digits)
    case([["Zeta Bank 4455", "Bank Accounts", ""], ["Kappa Bank", "Bank Accounts", ""]], [A1, K1], {"postTo": "ZZ Basics Traders"}, {"acctId": "k1", "bank": "Kappa Bank", "acct": "990000004455", "k": "r2p2"})
    A.evaluate(GUESS, ["bank:k1", "Zeta Bank 4455"]); A.evaluate("() => render()"); A.wait_for_timeout(400)
    press(A, ms=1200)
    av, sg, gd = A.evaluate(ASKV), A.evaluate(SUG), A.evaluate(GODIS)
    ok(av and av["value"] == "" and not any(v == "Zeta Bank 4455" and "Suggested" in t for v, t in av["opts"]), "probe 2: another bank's ledger is neither preselected nor suggested (%s)" % av)
    ok(any(t.startswith("Suggested: Kappa Bank") and "pick to use" in t for t in sg) and gd["off"], "the one ledger named as the bank: a labelled suggestion, Post off until picked (%s | %s)" % (sg, gd))
    shot(A, "ledger-ask-suggested-nothing-selected", "#app [data-post-ask]")
    if A.locator("#app [data-post-ask-pick]").count():
        A.select_option("#app [data-post-ask-pick]", "Kappa Bank"); A.wait_for_timeout(200)
        ok(not A.evaluate(GODIS)["off"], "picked: Post on")
        A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1500)
    ok(len(A.evaluate("() => window.__sent")) == 1 and (A.evaluate(CH, "bank:k1") or {}).get("value") == "Kappa Bank", "two actions (pick, then Post): posted with the ledger picked (%s)" % A.evaluate(CH, "bank:k1"))
    # the guess FinCom writes when a ledger list comes in: never another bank's ledger, never one of two that fit
    A.evaluate(SETUP, [[["Zeta Bank 4455", "Bank Accounts", ""], ["Zeta Bank", "Bank Accounts", ""], ["Zeta Bank Current", "Bank OCC A/c", ""]] + BASE, [A1, A2, K1], {}, {}])
    A.evaluate(ROWS, {"k": "r2g"}); A.evaluate(SETL, cid); A.evaluate("(cid) => ledgersChanged(cid)", cid); A.wait_for_timeout(300)
    g = A.evaluate("() => ['a1', 'a2', 'k1'].map(id => (choiceGet(CO(), 'bank:' + id) || {}).value || '')")
    ok(g[2] != "Zeta Bank 4455" and g[1] == "" and g[0] == "", "no guess written that fails the checks (another bank's ledger, three Zeta ledgers fit): %s" % g)
    # the set-up line and Bank settings: an older guess is never one Confirm away
    case([["Zeta Bank 4455", "Bank Accounts", ""], ["Kappa Bank", "Bank Accounts", ""]], [A1, K1], {"postTo": "ZZ Basics Traders"}, {"acctId": "k1", "bank": "Kappa Bank", "acct": "990000004455", "k": "r2s"})
    A.evaluate(GUESS, ["bank:k1", "Zeta Bank 4455"]); A.evaluate("() => render()"); A.wait_for_timeout(600)
    # (the words of the line, not its list of ledgers: the guess may be a choice in the list, never chosen or named as FinCom's)
    cf = A.evaluate("() => { const w = document.querySelector('#app [data-bank-ledger=\"k1\"]'), b = w && w.querySelector('[data-bank-ledger-confirm]'); return b ? {off: b.disabled, txt: [...w.querySelectorAll('.note, b')].map(e => e.textContent).join(' | ')} : null; }")
    ok(cf and cf["off"] and "Zeta Bank 4455" not in cf["txt"], "the set-up line: the older guess is not offered for one Confirm (%s)" % cf)
    ok(cf and "Suggested: Kappa Bank" in cf["txt"], "the set-up line shows the checked suggestion, labelled (%s)" % cf)
    A.evaluate("() => { B().showSettings = true; render(); }"); A.wait_for_timeout(600)
    cs = A.evaluate("() => [...document.querySelectorAll('#app [data-bank-ledger=\"k1\"] [data-bank-ledger-confirm]')].map(b => b.disabled)")
    ok(cs and all(cs), "Bank settings: Confirm off until a ledger is picked (%s)" % cs)
    A.evaluate("() => { B().showSettings = false; render(); }")

    print("17. item 2: the statement's number is not this bank account's: asked which account, nothing confirmed or posted")
    case([["Zeta Bank", "Bank Accounts", "001122334455"], ["Omega Bank", "Bank Accounts", "556677889900"]], [A1], {"postTo": "ZZ Basics Traders"}, {"acctId": "a1", "acct": "556677889900", "k": "r2w"})
    press(A, ms=1200)
    wq = A.inner_text("#app [data-post-ask]") if A.locator("#app [data-post-ask]").count() else ""
    ok(A.evaluate("() => window.__sent") == [] and (A.evaluate(CH, "bank:a1") or {}).get("state") != "confirmed" and A.evaluate(ST)[:3] == ["ready"] * 3,
       "statement ··9900 under account ··4455: nothing confirmed, nothing posted, the lines stay Ready (%s | %s)" % (A.evaluate("() => window.__sent"), A.evaluate(CH, "bank:a1")))
    ok(re.search(r"This statement.s account number \(··9900\) is not this bank account.s \(··4455\)\. Which account is it\?", wq) is not None, "said plainly (%r)" % wq)
    wv = A.evaluate(ASKV)
    ok(wv and wv["value"] == "" and any(v == "this" for v, t in wv["opts"]) and any(v == "new" for v, t in wv["opts"]), "the choices: this account / a new account, none preselected (%s)" % wv)
    shot(A, "statement-number-not-this-account", "#app [data-post-ask]")
    if A.locator("#app [data-post-ask-pick]").count():
        A.select_option("#app [data-post-ask-pick]", "new"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1800)
    nb = A.evaluate("() => { const st = B().stmts[0], a = (CO().bankAccounts || []).find(x => x.id === st.acctId) || {}; return {acc: st.acctId, acct: a.acct || '', led: (choiceGet(CO(), 'bank:' + st.acctId) || {}).value || '', a1: (choiceGet(CO(), 'bank:a1') || {}).value || ''}; }")
    ok(nb["acc"] != "a1" and nb["acct"] == "556677889900" and nb["led"] == "Omega Bank" and nb["a1"] == "", "answered “a new account”: the statement is that account's, its own ledger by its number; a1 untouched (%s)" % nb)
    # with an account that has the number: offered, and choosing it moves the statement there
    case([["Zeta Bank", "Bank Accounts", "001122334455"], ["Omega Bank", "Bank Accounts", "556677889900"]], [A1, A2], {"postTo": "ZZ Basics Traders"}, {"acctId": "a1", "acct": "556677889900", "k": "r2w2"})
    press(A, ms=1200)
    wv = A.evaluate(ASKV)
    ok(wv and wv["value"] == "" and any(v == "acc:a2" for v, t in wv["opts"]) and A.evaluate("() => window.__sent") == [], "the account with that number is offered, not chosen (%s)" % wv)
    if A.locator("#app [data-post-ask-pick]").count():
        A.select_option("#app [data-post-ask-pick]", "acc:a2"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1800)
    ok(A.evaluate("() => B().stmts[0].acctId") == "a2" and (A.evaluate(CH, "bank:a1") or {}).get("state") != "confirmed", "answered: the statement is a2's; a1 not confirmed to a2's ledger (%s)" % A.evaluate("() => B().stmts[0].acctId"))

    print("18. item 3: a run is bound to its client (another client opened while it runs)")
    cidB = A.evaluate("""async () => { const c = newCompany({name: "ZZ Second Traders", gstin: ""}); c.bankAccounts = [{id: "b1", bank: "Omega Bank", acct: "998877665544", last4: "5544", ledger: ""}];
      S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; Store.saveCompany(c); return c.id; }""")
    OPENB = """async ([id, k]) => { await openCompany(id); S.tab = 'bank'; const c = CO(); choiceConfirm(c, 'postTo', 'ZZ Second Traders'); choiceConfirm(c, 'bank:b1', 'Omega Bank');
      const mk = (i) => ({id: "s1-" + i, fp: "fp-B-" + i + k, date: "2026-09-0" + (2 + i), debit: 0, credit: 500 + i, narr: "NEFT CR B " + i, dec: {name: "B " + i, mode: "NEFT"}, ledger: "Sundry Receipts", state: "ready", balOk: true, userSet: true});
      const list = [{name: "Omega Bank", group: "Bank Accounts", acNo: "998877665544"}, {name: "B Receipts", group: "Sundry Debtors", acNo: ""}], now = new Date().toISOString();
      Ledgers.st[c.id] = {list, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++;
      S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "b1", bank: "Omega Bank", acct: "998877665544", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: [mk(0), mk(1)].map(r => Object.assign(r, {ledger: "B Receipts"})), rules: [], wrules: [],
        ledgers: {list, importedAt: now, live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false, showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null,
        sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
      render(); }"""
    BACK = "async (id) => { bankFlush && bankFlush(); await openCompany(id); S.tab = 'bank'; S.bank = null; await loadBank(id); render(); return {st: B().rows.map(r => r.state), fp: (B().rows[0] || {}).fp || '', tags: B().rows.filter(r => (B().postedTags || {})[fpHash(r.fp || r.id)]).map(r => r.id)}; }"
    def bankrun(slow, k):
        case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": k})
        A.evaluate(slow); press(A, ms=300)
        A.evaluate(OPENB, [cidB, k]); A.wait_for_timeout(2600)
        sB = A.evaluate("() => ({cid: B().cid, st: B().rows.map(r => r.state), tags: Object.keys(B().postedTags || {}).length})")
        back = A.evaluate(BACK, cid)
        return sB, back
    # (a) a delay before sending (FinCom's copy of Tally looked at, as the review did)
    sB, back = bankrun("() => { window.__dc = window.__dc || window.dupCopy; window.dupCopy = async (...a) => { await new Promise(r => setTimeout(r, 1500)); throw {code: 'cloud', message: 'not checked'}; }; }", "r3a")
    sent = A.evaluate("() => window.__sent")
    ok(sent == [{"company": "ZZ Basics Traders", "ids": ["s1-0", "s1-1", "s1-2"]}], "bank, delay before sending: the first client's 3 lines went to its company (%s | %s)" % (sent, A.evaluate("() => window.__toasts")))
    ok(sB["cid"] == cidB and sB["st"] == ["ready", "ready"] and sB["tags"] == 0, "the client open meanwhile is not touched (%s)" % sB)
    ok(back["fp"].endswith("r3a") and back["st"][:3] == ["sent"] * 3 and set(back["tags"]) >= {"s1-0", "s1-1", "s1-2"}, "the first client reopened: its lines are posted, with their posted tags (%s)" % back)
    A.evaluate(RESET); A.evaluate("() => { const b = document.querySelector('#app [data-bank-post]'); if (b) { b.disabled = false; b.click(); } }"); A.wait_for_timeout(1500)
    ok(A.evaluate("() => window.__sent") == [], "a second press sends nothing again (%s)" % A.evaluate("() => window.__sent"))
    A.evaluate("() => { window.dupCopy = window.__dc; }")
    # (b) a delay while Tally works, the cloud queue answering (two taken, one held by a posting going on)
    sB, back = bankrun("""() => { Bridge.post = async (p) => { window.__log.push('post'); await new Promise(r => setTimeout(r, 1500)); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)});
      return {ok: true, viaCloud: true, company: p.company, job: {id: 'job-r3b'}, results: p.vouchers.map((v, i) => i < 2 ? {id: v.id, ok: true, byReply: true, verified: false, created: 1, vchId: '9' + i} : {id: v.id, ok: false, held: true, message: 'Waiting for Tally in FinCom’s cloud', job: 'job-r3b'})}; }; }""", "r3b")
    ok(sB["cid"] == cidB and sB["st"] == ["ready", "ready"] and sB["tags"] == 0, "cloud queue: the client open meanwhile is not touched (%s)" % sB)
    ok(back["fp"].endswith("r3b") and back["st"][:3] == ["sent", "sent", "ready"] and set(back["tags"]) >= {"s1-0", "s1-1"}, "cloud queue: the first client reopened: the 2 taken posted with tags, the held one waiting (%s)" % back)
    A.evaluate("() => { Bridge.post = window.__fakePost; }")
    # (c) bills: a delay before sending, another client opened; and the classic Post (doAct billPost, no ids)
    BILLS = """([cid, pre]) => { const c = S.companies[cid], mk = (id, no) => { const e = newEntry('Manual entry'); e.id = id; Object.assign(e.x, {vendorName: 'Alpha Consultants', invoiceNo: no, invoiceDate: '2026-07-01', taxable: 1000, total: 1000});
        e.natureId = 'none'; e.partyLedger = 'Sundry Receipts'; e.expenseLedger = 'Office Rent'; e.expenseUserSet = true; S.data[cid].entries[id] = e; const was = S.coId; approve(e); Store.saveEntry(cid, e); return e; };
      mk(pre + '1', pre + '/1'); mk(pre + '2', pre + '/2'); refreshStats(cid); }"""
    def billrun(call, pre):
        A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(300)
        case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "r3" + pre})
        A.evaluate("([a, b]) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); Object.keys(S.data[b].entries).forEach(k => delete S.data[b].entries[k]); }", [cid, cidB])
        A.evaluate(BILLS, [cid, pre + "A"]); A.evaluate(BILLS, [cidB, pre + "B"]); A.evaluate("(id) => { const c = S.companies[id]; choiceConfirm(c, 'postTo', 'ZZ Second Traders'); }", cidB)
        # (the delay where the run first waits: the Tally company looked up, before the bills are read)
        A.evaluate("() => { window.__etc = window.__etc || window.ensureTallyCompany; window.ensureTallyCompany = async (co) => { await new Promise(r => setTimeout(r, 1500)); return window.__etc(co); }; }")
        A.evaluate(RESET); A.evaluate(call, cid); A.wait_for_timeout(300)
        A.evaluate("async (id) => { await openCompany(id); }", cidB); A.wait_for_timeout(2600)
        A.evaluate("() => { window.ensureTallyCompany = window.__etc; }")
        return A.evaluate("([a, b]) => ({sent: window.__sent, a: Object.values(S.data[a].entries).map(e => [e.id, !!e.exportedAt]), b: Object.values(S.data[b].entries).map(e => [e.id, !!e.exportedAt, e.postError || ''])})", [cid, cidB])
    r = billrun("(id) => { postBillsToTally({ids: ['r3cA1', 'r3cA2'], cid: id}); }", "r3c")
    ok(r["sent"] == [{"company": "ZZ Basics Traders", "ids": ["r3cA1", "r3cA2"]}] and all(x[1] for x in r["a"]), "bills, delay inside the run: the first client's 2 bills went to its company and are posted (%s)" % r)
    ok(not any(x[1] for x in r["b"]), "the client open meanwhile: none of its bills touched (%s)" % r["b"])
    A.evaluate("async (id) => { await openCompany(id); }", cid); A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['r3cA1', 'r3cA2'], cid: id}); }", cid); A.wait_for_timeout(500)
    ok(A.evaluate("() => window.__sent") == [], "a second press sends nothing again")
    r = billrun("(id) => { doAct('billPost'); }", "r3d")
    ok(r["sent"] == [{"company": "ZZ Basics Traders", "ids": ["r3dA1", "r3dA2"]}] and not any(x[1] for x in r["b"]), "classic Post (doAct billPost): only the first client's bills, into its company (%s)" % r)
    # (d) sales: a delay before sending, another client opened
    A.evaluate("async (id) => { await openCompany(id); }", cid); A.wait_for_timeout(300)
    A.evaluate("""() => { S.sales = {cid: S.coId, list: [{id: 'sv-r3', status: 'ready', x: {date: '2026-09-10', number: 'INV-R3', customerName: 'Alpha Buyers', customerGstin: '', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}}],
      cfg: {}, sel: new Set(), sticky: new Set(), undo: null, filter: 'all', q: '', hist: {}}; window.__sv = S.sales;
      window.__scs = window.__scs || window.salesCheckSafe; window.salesCheckSafe = async (l) => { await new Promise(r => setTimeout(r, 1500)); };
      window.__sync0 = window.__sync0 || window.syncLedgersFromTally; window.syncLedgersFromTally = async () => true;
      window.__mi0 = window.__mi0 || window.mapInvoice; window.mapInvoice = (v) => v; window.__sx0 = window.__sx0 || window.salesVoucherXml; window.salesVoucherXml = (v) => '<VOUCHER VCHTYPE="Sales">' + v.x.number + '</VOUCHER>'; }""")
    A.evaluate(RESET); A.evaluate("(id) => { postSalesToTally(id); }", cid); A.wait_for_timeout(300)
    A.evaluate("async (id) => { await openCompany(id); S.sales = {cid: id, list: [{id: 'svB', status: 'ready', x: {date: '2026-09-11', number: 'INV-B', customerName: 'Beta Buyers', total: 100}}], cfg: {}, sel: new Set(), sticky: new Set(), undo: null, filter: 'all', q: '', hist: {}}; window.__svB = S.sales; }", cidB)
    A.wait_for_timeout(2600)
    A.wait_for_timeout(900)
    sr = A.evaluate("""async ([a, b]) => ({sent: window.__sent, a: window.__sv.list.map(v => v.status), b: window.__svB.list.map(v => v.status), open: S.sales === window.__svB,
      keptA: ((await BankDB.get("sales:" + a)) || []).map(v => v.id + ":" + v.status), keptB: ((await BankDB.get("sales:" + b)) || []).map(v => v.id + ":" + v.status)})""", [cid, cidB])
    ok(sr["sent"] and sr["sent"][0]["ids"] == ["sv-r3"] and sr["a"] == ["posted"] and sr["keptA"] == ["sv-r3:posted"], "sales: the first client's invoice posted and kept in its own store (%s)" % sr)
    ok(sr["b"] == ["ready"] and sr["open"] and "sv-r3:posted" not in sr["keptB"], "the other client's list untouched (%s)" % sr)
    A.evaluate("() => { window.salesCheckSafe = window.__scs; window.syncLedgersFromTally = window.__sync0; window.mapInvoice = window.__mi0; window.salesVoucherXml = window.__sx0; S.sales = null; }")

    print("19. item 4: bills with no ledger list held: nothing goes, plain words, Update from Tally; a bill Tally refuses stays Approved")
    A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(300)
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "r4"})
    A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); }", cid); A.evaluate(BILLS, [cid, "r4A"])
    A.evaluate("(cid) => { Ledgers.st[cid] = {list: [], parents: {}, at: '', srcAt: '', src: '', file: '', book: ''}; B().ledgers = {list: [], importedAt: ''}; Ledgers.ver++; goStep('post', 'bills'); render(); }", cid); A.wait_for_timeout(800)
    if A.locator('#app [data-post-tab="topost"]').count(): A.locator('#app [data-post-tab="topost"]').click(); A.wait_for_timeout(500)
    A.evaluate(RESET)
    pg = A.inner_text("#app") if A.locator("#app").count() else ""
    A.evaluate("async (id) => { await postBillsToTally({ids: ['r4A1', 'r4A2'], cid: id}); }", cid); A.wait_for_timeout(600)
    st4 = A.evaluate("() => ['r4A1', 'r4A2'].map(id => S.data[S.coId].entries[id].status)")
    said = " ".join(A.evaluate("() => window.__toasts")) + " " + pg
    ok(A.evaluate("() => window.__sent") == [] and st4 == ["approved", "approved"], "no ledger list held: no bill sent, both stay Approved (%s | %s)" % (A.evaluate("() => window.__sent"), st4))
    ok("no ledger list" in said.lower() and A.locator("#app button:has-text('Update from Tally')").count() >= 1, "said in plain words, with Update from Tally (%r)" % said[:300])
    A.evaluate(SETL, cid); A.evaluate("() => { Bridge.post = async (p) => { window.__log.push('post'); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)}); return {ok: true, company: p.company, results: p.vouchers.map(v => ({id: v.id, ok: false, message: 'Voucher totals do not match!'}))}; }; render(); }")
    A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['r4A1'], cid: id}); }", cid); A.wait_for_timeout(600)
    e4 = A.evaluate("() => { const e = S.data[S.coId].entries.r4A1; return {status: e.status, err: e.postError || ''}; }")
    ok(len(A.evaluate("() => window.__sent")) == 1 and e4["status"] == "approved" and "totals do not match" in e4["err"], "a bill Tally refuses stays Approved, with Tally's words (%s)" % e4)
    A.evaluate("() => { Bridge.post = window.__fakePost; }")

    print("20. item 5: a company picked from the Tally open here, which the link data later contradicts: asked once")
    A.evaluate("() => { S.tab = 'bank'; render(); }")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank"}, {"k": "r5"})
    A.evaluate(TL0, None); A.evaluate(OPEN, "ZZ Basics Traders Old Books"); A.evaluate(RESET)
    press(A, ms=1200)
    if A.locator("#app [data-post-ask-pick]").count():
        A.select_option("#app [data-post-ask-pick]", "ZZ Basics Traders Old Books"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1500)
    A.evaluate(TL0, ["ZZ Basics Traders"]); A.evaluate(OPEN, "ZZ Basics Traders"); A.evaluate(RESET); A.evaluate(ROWS, {"k": "r5b"}); A.evaluate(SETL, cid); A.evaluate("() => render()"); A.wait_for_timeout(500)
    press(A, ms=1200)
    q5 = A.inner_text("#app [data-post-ask]") if A.locator("#app [data-post-ask]").count() else ""
    ok(A.evaluate("() => window.__sent") == [] and "FinCom’s link now says ZZ Basics Traders; you chose ZZ Basics Traders Old Books" in q5, "the link data now names another company: asked, nothing sent (%r | %s)" % (q5, A.evaluate("() => window.__toasts")))
    if A.locator("#app [data-post-ask-pick]").count():
        A.select_option("#app [data-post-ask-pick]", "ZZ Basics Traders"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1500)
    ok(len(A.evaluate("() => window.__sent")) == 1 and A.evaluate("() => window.__sent")[0]["company"] == "ZZ Basics Traders", "answered: posted into the linked company")
    A.evaluate(RESET); A.evaluate(ROWS, {"k": "r5c"}); A.evaluate(SETL, cid); A.evaluate("() => render()"); A.wait_for_timeout(400); press(A, ms=1200)
    ok(A.evaluate(NASK) == 0 and len(A.evaluate("() => window.__sent")) == 1, "asked once: the next press posts without asking")

    print("21. item 6: no account id, answers checked again, one press at a time for every caller")
    # (a) a statement with no account id whose full number is an account's: that account, nothing new made
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"postTo": "ZZ Basics Traders", "bank:a1": "Zeta Bank"}, {"acctId": "", "acct": "001122334455", "k": "r6a"})
    press(A, ms=1500)
    ok(A.evaluate("() => B().stmts[0].acctId") == "a1" and A.evaluate("() => CO().bankAccounts.length") == 1 and len(A.evaluate("() => window.__sent")) == 1, "matched to the account with the same full number, posted, no new account (%s)" % A.evaluate("() => [B().stmts[0].acctId, CO().bankAccounts.length]"))
    #     no match: Create Tally file and a member's press make no account before the person says so
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"postTo": "ZZ Basics Traders"}, {"acctId": "", "acct": "XXXXXXXX9911", "k": "r6b"})
    A.evaluate("() => { window.__bridgeOn = false; render(); }"); A.wait_for_timeout(500)
    press(A, ms=1200)
    ok(A.evaluate("() => [B().stmts[0].acctId || '', CO().bankAccounts.length]") == ["", 1] and A.locator("#app [data-post-ask=which]").count() == 1, "Create Tally file, no matching account: asked which, no account made yet (%s)" % A.evaluate("() => [B().stmts[0].acctId, CO().bankAccounts.length]"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); window.__bridgeOn = true; window.__acct = S.account; S.account = {me: {role: 'member'}}; render(); }"); A.wait_for_timeout(400)
    press(A, ms=1200)
    ok(A.evaluate("() => [B().stmts[0].acctId || '', CO().bankAccounts.length]") == ["", 1], "a member's press: no account made either")
    A.evaluate("() => { S.account = window.__acct; const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")
    # (b) the answer checked again when given: the ledger meanwhile confirmed for another account (another tab)
    case([["Zeta Bank", "Bank Accounts", ""], ["Zeta Bank Current", "Bank OCC A/c", ""]], [A1, A2], {"postTo": "ZZ Basics Traders"}, {"acctId": "a2", "acct": "556677889900", "k": "r6c"})
    press(A, ms=1200)
    A.evaluate("() => choiceConfirm(CO(), 'bank:a1', 'Zeta Bank Current')")
    if A.locator("#app [data-post-ask-pick]").count():
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank Current"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1200)
    ok(A.evaluate("() => window.__sent") == [] and (A.evaluate(CH, "bank:a2") or {}).get("value", "") != "Zeta Bank Current" and any("used for" in t for t in A.evaluate("() => window.__toasts")),
       "the ledger confirmed meanwhile for the other account: refused when answered, with words (%s)" % A.evaluate("() => window.__toasts"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")
    # (d) the callers around the press: one posting at a time, said in words
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "r6d"})
    A.evaluate("() => { Bridge.post = async (p, a, b) => { await new Promise(r => setTimeout(r, 1200)); return window.__fakePost(p, a, b); }; }")
    press(A, ms=200)
    A.evaluate("() => { bankAct ? bankAct('bankPost') : doAct('bankPost'); }"); A.evaluate("() => doAct('postAll')"); A.evaluate("() => doAct('billPost')"); A.wait_for_timeout(1800)
    ok(A.evaluate("() => window.__log.filter(x => x === 'post').length") == 1 and any("A posting is going on" in t for t in A.evaluate("() => window.__toasts")),
       "More › Post, classic Post and Post bills while a posting runs: refused in words, one posting (%s | %s)" % (A.evaluate("() => window.__log"), A.evaluate("() => window.__toasts")))
    A.evaluate("() => { Bridge.post = window.__fakePost; }")
    # ------------------------------------------------------------------------------------------------------------------
    # The third review (review 3) of 04-Dec-2026, sections 22-28. Made-up data.
    print("22. every post path, another client opened at each place the run waits: the first client gets its results, the other's stores byte-identical")
    A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(300)
    A.evaluate("async () => { await window.loadPart('notintally'); await window.loadPart('invoice'); }")
    # (+ New's module, as the + New form loads it)
    import glob as _glob
    _ae = [os.path.basename(x) for x in _glob.glob(os.path.join(SITE, "assets", "asstEntries-*.js"))]
    if _ae: A.evaluate("async (n) => { await import('/assets/' + n); }", _ae[0])
    ok(A.evaluate("() => typeof asstPostDraft === 'function'"), "+ New's posting is loaded for the switch test")
    # the real functions, kept once: each case puts them back, sets its own answers, and holds at one of them
    A.evaluate("""() => { const rt = (k) => (k in window ? window[k] : (new Function('try { return ' + k + '; } catch (e) { return undefined; }'))()); const g = (p) => { const ks = p.split('.'); return ks.slice(1).reduce((o, k) => o && o[k], rt(ks[0])); };
      window.__real = window.__real || {}; ['dupCopy', 'ensureTallyCompany', 'postToFromLink', 'saveFile', 'askConfirm', 'Bridge.call', 'Ledgers.load', 'NotInTally.resend', 'NotInTally.resendMany', 'mapInvoice', 'salesVoucherXml'].forEach(n => { if (!(n in window.__real)) window.__real[n] = g(n); });
      window.__real['Bridge.post'] = window.__fakePost; }""")
    PUT = """([holdOn, extra]) => { const rt = (k) => (k in window ? window[k] : (new Function('try { return ' + k + '; } catch (e) { return undefined; }'))()); const set = (p, v) => { const ks = p.split('.'), last = ks.pop(); if (!ks.length) { window[last] = v; return; } const o = ks.slice(1).reduce((o, k) => o[k], rt(ks[0])); o[last] = v; }, g = (p) => { const ks = p.split('.'); return ks.slice(1).reduce((o, k) => o && o[k], rt(ks[0])); };
      Object.entries(window.__real).forEach(([n, f]) => set(n, f));
      window.mapInvoice = (v) => v; window.salesVoucherXml = (v) => '<VOUCHER VCHTYPE="Sales"><DATE>20260910</DATE>' + v.x.number + '</VOUCHER>';
      if (extra) (new Function(extra))();
      window.__heldAt = ''; window.__rel = null; window.__done = false; window.__runErr = '';
      if (holdOn){ const f = g(holdOn); set(holdOn, async function(...a){ if (!window.__heldAt){ window.__heldAt = holdOn; await new Promise(r => { window.__rel = r; }); } return f.apply(this, a); }); } }"""
    OPENB2 = """async ([id, k]) => { await openCompany(id); S.tab = 'bank'; const c = CO();
      const mk = (i) => ({id: "s1-" + i, fp: "fp-B2-" + i + k, date: "2026-09-0" + (2 + i), debit: 0, credit: 500 + i, narr: "NEFT CR B " + i, dec: {name: "B " + i, mode: "NEFT"}, ledger: "B Receipts", state: "ready", balOk: true, userSet: true});
      const list = [{name: "Omega Bank", group: "Bank Accounts", acNo: "998877665544"}, {name: "B Receipts", group: "Sundry Debtors", acNo: ""}], now = "2026-12-04T00:00:00.000Z";
      Ledgers.st[c.id] = {list, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++;
      S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "b1", bank: "Omega Bank", acct: "998877665544", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: [mk(0), mk(1)], rules: [], wrules: [],
        ledgers: {list, importedAt: now, live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false, showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null,
        sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
      S.sales = {cid: id, list: [{id: 'svB2', status: 'ready', customerLedger: 'B Receipts', x: {date: '2026-09-11', number: 'INV-B2', customerName: 'Beta Buyers', total: 100}}], cfg: {}, sel: new Set(), sticky: new Set(), undo: null, filter: 'all', q: '', hist: {}};
      render(); }"""
    SNAPB = """async (id) => { try { bankFlush(); } catch (e){} await new Promise(r => setTimeout(r, 1300));
      const keys = ['stmts:', 'posted:', 'hist:', 'newled:', 'sales:', 'saleshist:', 'keys:', 'rules:'].map(k => k + id).concat(['stmt:' + id + ':s1']);
      const o = {}; for (const k of keys) o[k] = await BankDB.get(k);
      const b = S.bank && S.bank.cid === id ? S.bank : null, s = S.sales && S.sales.cid === id ? S.sales : null, co = Object.assign({}, S.companies[id]); delete co.stats;
      o.mem = JSON.stringify({bank: b && {rows: b.rows, tags: b.postedTags, stmts: b.stmts, hist: b.hist, newLed: b.newLed}, sales: s && {list: s.list, hist: s.hist, cfg: s.cfg}, data: S.data[id].entries, co});
      return JSON.stringify(o); }"""
    WAIT = """async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms){ if (window.__done) return true; await new Promise(r => setTimeout(r, 100)); } return !!window.__done; }"""
    HELD = """async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms){ if (window.__heldAt) return window.__heldAt; if (window.__done) return ''; await new Promise(r => setTimeout(r, 50)); } return window.__heldAt || ''; }"""
    BACK2 = "async (id) => { bankFlush && bankFlush(); await openCompany(id); S.tab = 'bank'; S.bank = null; await loadBank(id); render(); return {st: B().rows.map(r => r.state), fp: (B().rows[0] || {}).fp || '', tags: B().rows.filter(r => (B().postedTags || {})[fpHash(r.fp || r.id)]).map(r => r.id), chk: B().rows.map(r => !!r.checking)}; }"
    A.evaluate("(id) => { const c = S.companies[id]; choiceConfirm(c, 'postTo', 'ZZ Second Traders'); choiceConfirm(c, 'bank:b1', 'Omega Bank'); }", cidB)
    A.evaluate("(b) => { Object.keys(S.data[b].entries).forEach(k => delete S.data[b].entries[k]); }", cidB); A.evaluate(BILLS, [cidB, "gB"])
    SALESA = """([k, note]) => { const v = {id: 'svA-' + k, status: 'ready', customerLedger: 'Alpha Buyers', userLedger: true, custSource: 'Set by you', x: {date: '2026-09-10', number: 'INV-' + k, customerName: 'Alpha Buyers', customerGstin: '', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}};
      if (note) Object.assign(v.x, {noteKind: 'credit'}); if (k.indexOf('obo') === 0) Object.assign(v, {status: 'review', refused: {at: '2026-09-10', n: 2, exceptions: 1, single: false, said: '', hint: ''}});
      S.sales = {cid: S.coId, list: [v], cfg: note ? {creditNoteType: 'ZZ Return Note'} : {}, sel: new Set(), sticky: new Set(), undo: null, filter: 'all', q: '', hist: {}}; saveSales(); }"""
    EARLY_BANK = "Bridge.post = async (p) => { window.__log.push('post'); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)}); return {ok: true, company: p.company, results: p.vouchers.map(v => ({id: v.id, ok: false, earlier: 'job-old-1', message: 'posted before'}))}; }; NotInTally.resendMany = async (job, list) => list.map(() => NotInTally.say({state: 'there', vno: '55', day: '20260903', vtype: 'Receipt'}, 'bank line', '')); NotInTally.resend = async () => NotInTally.say({state: 'there', vno: '55', day: '20260903', vtype: 'Receipt'}, 'entry', '');"
    READBACK = "Bridge.post = async (p, prog, chk) => { window.__chk = chk; window.__log.push('post'); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)}); return {ok: true, company: p.company, checking: true, results: p.vouchers.map(v => ({id: v.id, ok: true, pendingCheck: true}))}; };"
    HEAL = "Bridge.call = async (url) => { window.__log.push('call ' + url); if (/^\\/jobs\\?id=/.test(url)) return {status: 'done', company: 'ZZ Basics Traders', results: ['s1-0', 's1-1', 's1-2'].map((id, i) => ({id, ok: true, byReply: true, created: 1, vchId: '7' + i}))}; return {ok: true, vouchers: [], ledgers: []}; };"
    DUP_NOTE = "window.dupCopy = async (co, url) => ({ok: true, via: 'cloud', vouchers: [{number: 'INV-' + window.__k, type: 'ZZ Return Note', date: '20260910', amount: 1180, party: 'Alpha Buyers', guid: 'g-dn-1'}]});"
    # (path, hold, extra answers, setup kind, start, check)
    GEN = [
      ("bank", "ensureTallyCompany", "", "bank", "postBankToTally()", "bank"),
      ("bank", "dupCopy", "", "bank", "postBankToTally()", "bank"),
      ("bank", "Bridge.post", "", "bank", "postBankToTally()", "bank"),
      ("bank: an earlier posting's answer (H1)", "NotInTally.resendMany", EARLY_BANK, "bank", "postBankToTally()", "bank"),
      ("bank: read back after posting", "", READBACK, "bank", "postBankToTally()", "readback"),
      ("bank: heal from the bridge's job record", "Bridge.call", HEAL, "heal", "postBankToTally()", "heal"),
      ("bank: posted before; post again? (bankGoneAsk)", "askConfirm", "window.askConfirm = async () => true;", "gone", "postBankToTally()", "bank"),
      ("Create Tally file", "saveFile", "", "bank", "exportBankXml()", "file"),
      ("bills", "ensureTallyCompany", "", "bills", "postBillsToTally({ids: [window.__k + 'A1', window.__k + 'A2'], cid: window.__cidA})", "bills"),
      ("bills", "Bridge.post", "", "bills", "postBillsToTally({ids: [window.__k + 'A1', window.__k + 'A2'], cid: window.__cidA})", "bills"),
      ("bills: an earlier posting's answer", "NotInTally.resendMany", EARLY_BANK.replace("'bank line'", "'bill'"), "bills", "postBillsToTally({ids: [window.__k + 'A1', window.__k + 'A2'], cid: window.__cidA})", "bills"),
      ("Post page", "postToFromLink", "window.askConfirm = async () => ({ok: true, data: {}});", "bills", "postAllToTally(null, window.__cidA)", "bills"),
      ("Post page", "Bridge.post", "window.askConfirm = async () => ({ok: true, data: {}});", "bills", "postAllToTally(null, window.__cidA)", "bills"),
      ("sales", "ensureTallyCompany", "", "sales", "postSalesToTally(window.__cidA)", "sales"),
      ("sales", "Ledgers.load", "", "sales", "postSalesToTally(window.__cidA)", "sales"),
      ("sales", "dupCopy", "", "sales", "postSalesToTally(window.__cidA)", "sales"),
      ("sales", "Bridge.post", "", "sales", "postSalesToTally(window.__cidA)", "sales"),
      ("sales: an earlier posting's answer", "NotInTally.resend", EARLY_BANK.replace("'bank line'", "'invoice'"), "sales", "postSalesToTally(window.__cidA)", "sales"),
      ("sales: the duplicate check by the client's own note type (M6)", "dupCopy", DUP_NOTE, "salesnote", "postSalesToTally(window.__cidA)", "salesdup"),
      ("sales one by one (H2)", "ensureTallyCompany", "", "obo", "salesPostOneByOne([window.__sid])", "sales"),
      ("sales one by one (H2)", "dupCopy", "", "obo", "salesPostOneByOne([window.__sid])", "sales"),
      ("sales one by one (H2)", "Bridge.post", "", "obo", "salesPostOneByOne([window.__sid])", "sales"),
      ("+ New (review 4)", "Bridge.post", "", "draft", "asstPostDraft(S.companies[window.__cidA], window.__draft, window.__leds)", "draft"),
    ]
    for n, (path, hold, extra, kind, start, check) in enumerate(GEN):
        k = "g%02d" % n; t_case = time.time()
        A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(200)
        case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": k})
        A.evaluate("([id, k]) => { window.__cidA = id; window.__k = k; window.__sid = 'svA-' + k; }", [cid, k])
        if kind == "heal": A.evaluate("() => { B().rows.slice(0, 3).forEach(r => { r.postJob = 'job-heal-0001'; }); }")
        if kind == "gone": A.evaluate("() => { B().rows.slice(0, 3).forEach(r => { r.goneSent = {at: '2026-08-01'}; }); }")
        if kind == "bills": A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(x => delete S.data[a].entries[x]); }", cid); A.evaluate(BILLS, [cid, k + "A"])
        if kind == "draft": A.evaluate("""(k) => { window.__draft = {id: 'dr-' + k, cid: S.coId, state: 'draft', vouchers: [{id: 'v-' + k, type: 'Journal', date: '2026-09-05', narration: 'Made-up rent', lines: [{ledger: 'Office Rent', dr: 100}, {ledger: 'Cash', cr: 100}]}], log: []}; }""", k)
        if kind in ("sales", "salesnote", "obo"): A.evaluate(SALESA, [k if kind != "obo" else "obo" + k, kind == "salesnote"]); A.evaluate("(k) => { window.__sid = S.sales.list[0].id; }", k)
        A.evaluate(PUT, [hold, extra]); A.evaluate(RESET)
        A.evaluate("(s) => { Promise.resolve().then(() => (new Function('return ' + s))()).then(() => { window.__done = true; }, (e) => { window.__runErr = String(e && (e.message || e)); window.__done = true; }); }", start)
        at = A.evaluate(HELD, 4000) if hold else ""
        if not hold: A.evaluate(WAIT, 6000)
        A.evaluate(OPENB2, [cidB, k]); A.wait_for_timeout(200)
        before = A.evaluate(SNAPB, cidB)
        # the run released once the other client is open, and waited for to the end
        if hold: A.evaluate("() => { if (window.__rel) window.__rel(); }")
        done = A.evaluate(WAIT, 9000)
        if check == "readback":
            A.wait_for_timeout(1200); A.evaluate("() => { if (window.__chk) window.__chk({results: ['s1-0', 's1-1', 's1-2'].map(id => ({id, ok: true, verified: true}))}); }"); A.wait_for_timeout(600)
        after = A.evaluate(SNAPB, cidB)
        same = before == after
        what = "%s, held at %s" % (path, hold or "(after the run, the read-back)")
        print("  (%s: %.1f s)" % (k, time.time() - t_case))
        ok((not hold or at == hold) and done and not A.evaluate("() => window.__runErr"), "%s: the run reached that place and ended (%r, %s, %r)" % (what, at, done, A.evaluate("() => window.__runErr")))
        ok(same, "%s: the client opened meanwhile, its bank, sales, bills and setup byte-identical before and after%s" % (what, "" if same else " (DIFFERENT)"))
        sent = A.evaluate("() => window.__sent")
        if check in ("bank", "file", "heal", "readback"):
            back = A.evaluate(BACK2, cid)
            okst = back["fp"].endswith(k) and back["st"][:3] == ["sent"] * 3
            if check == "file": ok(okst and A.evaluate("() => (window.__file || {}).text || ''").count("<VOUCHER ") == 3, "%s: the first client's 3 lines in the file and marked so (%s)" % (what, back))
            elif check == "heal": ok(okst and set(back["tags"]) >= {"s1-0", "s1-1", "s1-2"} and "post" not in A.evaluate("() => window.__log"), "%s: the first client's 3 lines posted from the job's record, with tags, nothing sent again (%s | %s)" % (what, back, A.evaluate("() => window.__log")))
            elif check == "readback": ok(okst and back["chk"][:3] == [False] * 3 and set(back["tags"]) >= {"s1-0", "s1-1", "s1-2"}, "%s: the first client's 3 lines posted and read back, on its own statement (%s)" % (what, back))
            else: ok(okst and set(back["tags"]) >= {"s1-0", "s1-1", "s1-2"} and len(sent) == 1 and sent[0]["company"] == "ZZ Basics Traders", "%s: the first client's 3 lines posted into its company, with their posted tags (%s | %s)" % (what, back, sent))
        elif check == "bills":
            r = A.evaluate("([a, k]) => Object.values(S.data[a].entries).filter(e => e.id.indexOf(k) === 0).map(e => [e.id, !!e.exportedAt])", [cid, k])
            ok(len(r) == 2 and all(x[1] for x in r) and all(s["company"] == "ZZ Basics Traders" for s in sent), "%s: the first client's 2 bills posted into its company (%s | %s)" % (what, r, sent))
        elif check == "draft":
            r = A.evaluate("() => { const D = typeof asstDrafts === 'object' ? asstDrafts : {by: {}}; return {state: window.__draft.state, res: Object.values(window.__draft.results || {}).map(x => x.state), mine: !!(D.by[window.__cidA] || {})[window.__draft.id], theirs: Object.keys(D.by).filter(c => c !== window.__cidA && (D.by[c] || {})[window.__draft.id]).length}; }")
            ok(r["state"] == "posted" and r["res"] == ["posted"] and r["mine"] and not r["theirs"] and len(sent) == 1 and sent[0]["company"] == "ZZ Basics Traders", "%s: the first client's entry posted into its company, kept with its own drafts (%s | %s)" % (what, r, sent))
        elif check in ("sales", "salesdup"):
            r = A.evaluate("""async ([a, sid]) => ({kept: ((await BankDB.get("sales:" + a)) || []).filter(v => v.id === sid).map(v => v.status), hist: (await BankDB.get("saleshist:" + a)) || {}})""", [cid, A.evaluate("() => window.__sid")])
            if check == "salesdup": ok(r["kept"] == ["intally"] and sent == [], "%s: found in FinCom's copy as the client's own credit-note type, In Tally, not posted again (%s | %s)" % (what, r["kept"], sent))
            else: ok(r["kept"] == ["posted"] and len(sent) == 1 and sent[0]["company"] == "ZZ Basics Traders", "%s: the first client's invoice posted into its company and kept in its own store (%s | %s)" % (what, r["kept"], sent))
            if "one by one" in path: ok(bool(r["hist"]), "%s: the customer's ledger learnt in the first client's own sales history (%s)" % (what, r["hist"]))
    A.evaluate("() => { const rt = (k) => (k in window ? window[k] : (new Function('try { return ' + k + '; } catch (e) { return undefined; }'))()); Object.entries(window.__real).forEach(([n, f]) => { const ks = n.split('.'), last = ks.pop(); if (!ks.length) { window[last] = f; return; } const o = ks.slice(1).reduce((o, k) => o[k], rt(ks[0])); o[last] = f; }); Bridge.post = window.__fakePost; S.sales = null; }")
    A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(300)

    print("23. the statement's number and bank against its account (review 3, M1, M2, the needless question)")
    DEC2 = """([accs, accId, st, leds, choices]) => { const co = {id: "tbl-co2", name: "ZZ Table Co", bankAccounts: accs.map(a => Object.assign({ledger: ""}, a)), choices: {}};
      Object.entries(choices).forEach(([k, [v, s]]) => { co.choices[k] = {value: v, state: s, by: s === "confirmed" ? "a person" : "FinCom", at: "2026-12-01T00:00:00Z"}; });
      const acc = co.bankAccounts.find(a => a.id === accId), L = leds.map(([name, group, acNo]) => ({name, group, acNo})); Ledgers.st[co.id] = {list: L, parents: {}, at: "", srcAt: "", src: "cloud", file: "", book: ""}; const d = bankLedgerDecide(co, acc, null, L, st);
      return {kind: d.kind, pre: d.pre || null, suggest: d.suggest || null, why: d.why || (d.mismatch ? "ledger" : ""), words: (() => { const w = bankStmtWhy(co, acc, st); return w ? w.slice(0, 60) : ""; })()}; }"""
    ZL = [["Zeta Bank", BA, "001122334455"], ["Sundry", "Sundry Debtors", ""]]
    S_ = lambda acct, bank="Zeta Bank", **o: dict({"id": "s9", "acct": acct, "bank": bank}, **o)
    T2 = [  # name, accounts, account, statement, ledgers, choices, kind, preselected, suggested, why
        ("masked statement, other last 4 (··9900 for ··4455)", [Z1], "z1", S_("XXXXXXXX9900"), ZL, {}, "which", None, None, "number"),
        ("masked statement, the same last 4: a suggestion (FinCom confirms only from a full number)", [Z1], "z1", S_("XXXXXXXX4455"), ZL, {}, "suggest", None, "Zeta Bank", ""),
        # (review 4, H-B) the confirmed ledger's own number is another: asked whatever the statement shows
        ("H-B: confirmed Omega (··5544) for account ··4455, masked XXXXXXXX4455", [Z1], "z1", S_("XXXXXXXX4455"), [["Zeta Bank", BA, ""], ["Omega Bank", BA, "998877665544"]], {"bank:z1": ["Omega Bank", "confirmed"]}, "suggest", None, "Zeta Bank", "ledger"),
        ("H-B: the same, XXXX4455", [Z1], "z1", S_("XXXX4455"), [["Zeta Bank", BA, ""], ["Omega Bank", BA, "998877665544"]], {"bank:z1": ["Omega Bank", "confirmed"]}, "suggest", None, "Zeta Bank", "ledger"),
        ("H-B: the same, 0011XXXXXX55", [Z1], "z1", S_("0011XXXXXX55"), [["Zeta Bank", BA, ""], ["Omega Bank", BA, "998877665544"]], {"bank:z1": ["Omega Bank", "confirmed"]}, "suggest", None, "Zeta Bank", "ledger"),
        ("H-B: the same, plain 4455", [Z1], "z1", S_("4455"), [["Zeta Bank", BA, ""], ["Omega Bank", BA, "998877665544"]], {"bank:z1": ["Omega Bank", "confirmed"]}, "suggest", None, "Zeta Bank", "ledger"),
        ("H-B: the same, tied by the person (their say on the statement, never on the account's own number)", [Z1], "z1", S_("XXXX4455", acctOk="4455"), [["Zeta Bank", BA, ""], ["Omega Bank", BA, "998877665544"]], {"bank:z1": ["Omega Bank", "confirmed"]}, "suggest", None, "Zeta Bank", "ledger"),
        ("H-B: account with last 4 only, confirmed ledger ··5544, masked statement ··4455", [dict(ZN, last4="4455")], "zn", S_("XXXX4455"), [["Zeta Bank", BA, ""], ["Omega Bank", BA, "998877665544"]], {"bank:zn": ["Omega Bank", "confirmed"]}, "suggest", None, "Zeta Bank", "ledger"),
        ("H-B: the person picked that ledger again for this statement (ledOk): their say", [Z1], "z1", S_("XXXX4455", ledOk={"name": "Omega Bank", "no": "998877665544"}), [["Zeta Bank", BA, ""], ["Omega Bank", BA, "998877665544"]], {"bank:z1": ["Omega Bank", "confirmed"]}, "ready", None, None, ""),
        # (review 4, low b) short or worded numbers are compared by their digits
        ("an unmasked 4-digit number 9900 for account ··4455: asked", [Z1], "z1", S_("9900"), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "which", None, None, "number"),
        ("“XXXX9900 (SB)” for account ··4455: asked", [Z1], "z1", S_("XXXX9900 (SB)"), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "which", None, None, "number"),
        ("“001122339900 Main Br” for account ··4455: asked", [Z1], "z1", S_("001122339900 Main Br"), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "which", None, None, "number"),
        ("“XXXX4455 (SB)” for account ··4455, ledger confirmed: flows", [Z1], "z1", S_("XXXX4455 (SB)"), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "ready", None, None, ""),
        # (review 4, low c) the ledger's number and the account's differ only by leading zeros: the same number
        ("ledger 001122334455, account kept as 1122334455, statement 1122334455: exact", [dict(Z1, acct="1122334455")], "z1", S_("1122334455"), ZL, {}, "auto", "Zeta Bank", None, ""),
        ("masked statement, visible first digits differ", [Z1], "z1", S_("9911XXXX4455"), ZL, {}, "which", None, None, "number"),
        ("statement with no number at all: asked which account, never confirmed", [Z1], "z1", S_(""), ZL, {}, "which", None, None, "none"),
        ("statement with no number, tied by the person, ledger not confirmed: a suggestion only", [Z1], "z1", S_("", acctOk="none"), ZL, {}, "suggest", None, "Zeta Bank", ""),
        ("statement with no number, tied by the person, ledger confirmed: flows", [Z1], "z1", S_("", acctOk="none"), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "ready", None, None, ""),
        ("statement with no number, ledger confirmed, tied by FinCom only: asked", [Z1], "z1", S_(""), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "which", None, None, "none"),
        ("another bank's name on the statement: asked", [Z1], "z1", S_("001122334455", "Kappa Bank"), ZL, {}, "which", None, None, "bank"),
        ("the same bank in other words (ZETA BANK LTD)", [Z1], "z1", S_("001122334455", "ZETA BANK LTD"), ZL, {}, "auto", "Zeta Bank", None, ""),
        ("account with no number, statement's number: exact (kept on the account on the press)", [ZN], "zn", S_("001122334455"), ZL, {}, "auto", "Zeta Bank", None, ""),
        ("account with no number, FinCom confirmed Zeta Bank (··4455), next statement ··9900: asked", [ZN], "zn", S_("556677889900"), ZL + [["Zeta Current", BA, "556677889900"]], {"bank:zn": ["Zeta Bank", "confirmed"]}, "suggest", None, "Zeta Current", "ledger"),
        ("a person's ledger whose own number is another: asked, the exact one suggested", [Z1], "z1", S_("001122334455"), ZL + [["Omega Bank", BA, "998877665544"]], {"bank:z1": ["Omega Bank", "confirmed"]}, "suggest", None, "Zeta Bank", "ledger"),
        ("the statement prints the last 8 digits: that account, one question (review 10, 3: auto only for the number itself)", [Z1], "z1", S_("22334455"), ZL, {}, "suggest", None, "Zeta Bank", ""),
        ("the statement prints an IFSC beside the number: that account", [Z1], "z1", S_("ZETA0001234 001122334455"), ZL, {}, "auto", "Zeta Bank", None, ""),
        # (review 11) THE RULE: a digit printed before a full number's first place (other than a zero) contradicts it: asked which account
        ("the stored number with the branch's digits before it: asked which account (review 11)", [Z1], "z1", S_("1234001122334455"), ZL, {}, "which", None, None, "number"),
        ("the last 8 digits fit two accounts: asked", [Z1, dict(Z1, id="z3", acct="991122334455")], "z1", S_("22334455"), ZL, {}, "which", None, None, "number"),
        ("the statement's number with spaces", [Z1], "z1", S_("0011 2233 4455"), ZL, {}, "auto", "Zeta Bank", None, ""),
        # (basics-2 fix round 1, high 1) their say settles which account, never the ledger: the confirmed ledger's Tally number
        # (001122334455) against the printed 556677889900 is asked; their pick of that ledger for this statement (ledOk) posts
        # (fix round 2) never with that same ledger as the suggestion: the question names it as not carrying this number
        ("this account said by the person (acctOk), another number: the ledger's number is still checked, asked", [Z1], "z1", S_("556677889900", acctOk="556677889900"), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "ask", None, None, "ledger"),
        ("... and the person's pick of that ledger for this statement (ledOk): their say", [Z1], "z1", S_("556677889900", acctOk="556677889900", ledOk={"name": "Zeta Bank", "no": "001122334455"}), ZL, {"bank:z1": ["Zeta Bank", "confirmed"]}, "ready", None, None, ""),
    ]
    for (nm, accs, aid, st, leds, chs, kind, pre, sug, why) in T2:
        d = A.evaluate(DEC2, [accs, aid, st, leds, chs])
        good = d["kind"] == kind and d["pre"] == pre and d["suggest"] == sug and d["why"] == why and (kind == "auto" or d["pre"] is None)
        refuse = kind == "which" or why == "ledger"
        ok(good and bool(d["words"]) == refuse, "%s: %s, preselected %s, suggested %s%s (%s)" % (nm, kind, pre, sug, ", posting refused in words" if refuse else "", d))
    # on the press: the number kept on an account that had none (M2), then a statement with another number is asked
    case([["Zeta Bank", "Bank Accounts", "001122334455"], ["Zeta Current", "Bank Accounts", "556677889900"]], [ZN], {"postTo": "ZZ Basics Traders"}, {"acctId": "zn", "acct": "001122334455", "k": "m2a"})
    press(A, ms=1500)
    ok(A.evaluate("() => CO().bankAccounts[0].acct") == "001122334455" and len(A.evaluate("() => window.__sent")) == 1 and (A.evaluate(CH, "bank:zn") or {}).get("value") == "Zeta Bank",
       "M2: confirmed from the statement's number, posted, and that number kept on the account (%s)" % A.evaluate("() => CO().bankAccounts[0]"))
    A.evaluate(ROWS, {"acctId": "zn", "acct": "556677889900", "k": "m2b"}); A.evaluate(SETL, cid); A.evaluate("() => render()"); A.wait_for_timeout(500); A.evaluate(RESET)
    press(A, ms=1500)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=which]").count() == 1, "M2: the next statement with another number is asked which account, nothing posted (%s)" % A.evaluate("() => window.__toasts"))
    A.evaluate("() => { postBankToTally(); }"); A.wait_for_timeout(800)
    ok(A.evaluate("() => window.__sent") == [] and any("not this bank account" in t for t in A.evaluate("() => window.__toasts")), "M2: More › Post for it is refused in words, nothing sent (%s)" % A.evaluate("() => window.__toasts"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")
    # a statement that prints no number, on the press: asked which account it is, nothing posted
    case([["Zeta Bank", "Bank Accounts", ""]], [ZN], {"postTo": "ZZ Basics Traders"}, {"acctId": "zn", "acct": "N/A", "k": "m1n"})
    press(A, ms=1200)
    ok(A.locator("#app [data-post-ask=which]").count() == 1 and "no account number" in (A.inner_text("#app [data-post-ask]") if A.locator("#app [data-post-ask]").count() else ""), "M1: a statement with no number: asked which account it is, in words (%s)" % (A.inner_text("#app [data-post-ask]") if A.locator("#app [data-post-ask]").count() else ""))
    ok(A.evaluate("() => window.__sent") == [], "M1: nothing posted before the person picks")
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")
    # the upload: a statement with no readable number is not tied to the client's only account at another bank
    up = A.evaluate("""() => { const co = {bankAccounts: [{id: 'q1', bank: 'Kappa Bank', acct: '990000004455', last4: '4455'}]}, meta = {bank: 'Zeta Bank', acct: ''};
      const short = String(meta.bank || '').split(' ')[0].toLowerCase(), same = co.bankAccounts.filter(a => short && String(a.bank || '').toLowerCase().startsWith(short));
      return {other: bankSameBank(meta.bank, co.bankAccounts[0].bank), same: same.length}; }""")
    ok(up == {"other": False, "same": 0}, "M1: an unreadable-number statement of Zeta Bank is not Kappa Bank's account (%s)" % up)

    print("25. M4: the company picked in the press's question is not asked again by the old popup")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {}, {"k": "m4"})
    A.evaluate("() => { window.__ofStub = Bridge.openFor; }")
    A.evaluate("() => { TLight.st = {}; if (TCloud.pane) TCloud.pane.companies = undefined; Bridge.st.open = [{name: 'ZZ BT Books', port: 9000, gstin: ''}]; Bridge.openFor = window.__openForReal; render(); }"); A.wait_for_timeout(500); A.evaluate(RESET)
    press(A, ms=1200)
    q1 = A.evaluate("() => { const s = document.querySelector('#app [data-post-ask-pick]'); return s ? [...s.options].map(o => o.value) : null; }")
    if q1 and "ZZ BT Books" in q1:
        A.select_option("#app [data-post-ask-pick]", "ZZ BT Books"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1500)
    modal = A.evaluate("() => { const b = document.querySelector('#confirmBox'); return b && getComputedStyle(b).display !== 'none' ? b.innerText.slice(0, 120) : ''; }")
    ok(q1 and "ZZ BT Books" in q1 and not modal and A.evaluate("() => window.__sent.map(s => s.company)") == ["ZZ BT Books"], "asked once inline, then posted into the company picked, no second question (%r | %s)" % (modal, A.evaluate("() => window.__sent")))
    A.evaluate("() => { const b = document.querySelector('#confirmBox [data-cbx=no]'); if (b) b.click(); Bridge.openFor = window.__ofStub; Bridge.st.open = [{name: 'ZZ Basics Traders', port: 9000, gstin: CO().gstin}]; }")

    print("26. M5: the Post page posts exact bills on the press, no popup; the preview is under Preview all")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "m5"})
    A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); }", cid); A.evaluate(BILLS, [cid, "m5A"])
    A.evaluate("() => { goStep('post', 'bills'); render(); }"); A.wait_for_timeout(800)
    if A.locator('#app [data-post-tab="topost"]').count(): A.locator('#app [data-post-tab="topost"]').click(); A.wait_for_timeout(500)
    A.evaluate(RESET)
    ok(A.locator("#app [data-preview-all]").count() == 1, "Preview all is there beside Post")
    A.locator("#app [data-preview-all]").click(); A.wait_for_timeout(600)
    pv = A.evaluate("() => { const b = document.querySelector('#confirmBox'); return b && getComputedStyle(b).display !== 'none' ? b.innerText.slice(0, 200) : ''; }")
    ok("Preview" in pv and A.evaluate("() => document.querySelectorAll('#confirmBox [data-pv]').length") == 2, "Preview all shows each bill as it goes to Tally (%r)" % pv[:80])
    A.evaluate("() => { const b = document.querySelector('#confirmBox [data-cbx=yes]'); if (b) b.click(); }"); A.wait_for_timeout(300)
    A.locator("#app [data-post-main]").click(); A.wait_for_timeout(700)
    pop = A.evaluate("() => { const b = document.querySelector('#confirmBox'); return b && getComputedStyle(b).display !== 'none' ? b.innerText.slice(0, 120) : ''; }")
    A.wait_for_timeout(1200)
    ok(not pop and A.evaluate("() => window.__sent.map(s => s.ids.length)") == [2] and A.evaluate("(a) => ['m5A1', 'm5A2'].every(id => !!S.data[a].entries[id].exportedAt)", cid), "Post: the 2 exact bills posted on the press, no “Post N entries” popup (%r | %s)" % (pop, A.evaluate("() => window.__sent")))
    A.evaluate("() => { S.tab = 'bank'; render(); }")

    print("27. M7: bills with no ledger list held: FinCom's cloud copy loaded first, then posted (never Tally)")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "m7"})
    A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); }", cid); A.evaluate(BILLS, [cid, "m7A"])
    A.evaluate("""(cid) => { Ledgers.st[cid] = {list: [], parents: {}, at: '', srcAt: '', src: '', file: '', book: ''}; B().ledgers = {list: [], importedAt: ''}; Ledgers.ver++;
      window.__tcOn7 = TCloud.on; TCloud.on = () => true; window.__ll7 = Ledgers.load; window.__lcall = [];
      Ledgers.load = async (id, o) => { window.__lcall.push([id, JSON.stringify(o || {})]); const now = new Date().toISOString(); Ledgers.st[id] = {list: window.__leds, parents: {}, at: now, srcAt: now, src: 'cloud', file: '', book: 'bk', cloudAt: ''}; Ledgers.ver++; return {ok: true, n: window.__leds.length}; }; }""", cid)
    A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['m7A1', 'm7A2'], cid: id}); }", cid); A.wait_for_timeout(600)
    m7 = A.evaluate("(a) => ({calls: window.__lcall, sent: window.__sent, posted: ['m7A1', 'm7A2'].map(id => !!S.data[a].entries[id].exportedAt), reads: window.__log.filter(x => /^(tally |call \\/(ledgers|vouchers))/.test(x))})", cid)
    ok(m7["calls"] and '"cloudOnly":true' in m7["calls"][0][1] and m7["posted"] == [True, True] and not m7["reads"], "the cloud copy loaded once (cloud only), then the 2 bills posted, nothing read from Tally (%s)" % m7)
    A.evaluate("() => { TCloud.on = window.__tcOn7; Ledgers.load = window.__ll7; }")
    # ------------------------------------------------------------------------------------------------------------------
    # The fourth review (review 4) of 04-Dec-2026, sections 28-31. Made-up data.
    print("28. the bank ledger decision over every combination (review 4, H-B): never ready or exact against a contradicting number; one account and one ledger for exact; the same answer twice; nothing changed")
    BRUTE = r"""() => {
      const out = {viol: [], n: 0, kinds: {}};
      const L = (name, group, acNo) => ({name, group, acNo}), D = s => String(s || '').replace(/\D/g, ''), N0 = s => String(s).replace(/^0+/, '');
      // (review 7) an oracle of its own for what a printed number shows: its longest run of digits and masks, spaces, dots
      // and dashes taken out; it contradicts a full number when a digit it shows is not in that place (same length), or its
      // first or last digits are not the number's, or (another length) it shows only middle digits, which cannot be placed
      // (review 8) '#' is a mask mark too, and '/' splits a number as a space does
      const RN = P => { const s = String(P).replace(/\b([A-Z]{4})0[A-Z0-9]{6}\b/gi, (m, b) => /^x{4}$/i.test(b) ? m : ' '),   /* (review 12, low 2) 'XXXX0XX4455' is a mask, not an IFSC */ runs = s.match(/[0-9x*\u2022#](?:[0-9x*\u2022#\s.\/-]*[0-9x*\u2022#])?/gi) || [];
        let b = ''; runs.forEach(r => { if (D(r).length > D(b).length) b = r; }); const p = b.replace(/[\s.\/-]/g, ''); return {p, m: /[x*\u2022#]/i.test(p), d: D(p)}; };
      const CONTRA = (P, F) => { const n = RN(P); if (!n.d || !F) return false;
        if (!n.m){ if (n.d.length >= 6){ const x = N0(F), y = N0(n.d); return !(x === y || x.endsWith(y) || y.endsWith(x)); } return !F.endsWith(n.d); }
        if (n.p.length === F.length) return [...n.p].some((c, i) => /\d/.test(c) && c !== F[i]);
        // (review 8) another length: the digits before its first mask are the number's first digits, its last 4 places (or the
        // digits it ends in) the number's last places, every other digit in the number in order between them; a mask none of
        // whose digits can be placed so contradicts (it cannot be told: asked)
        // (digits joined to the last 4 places sit with them: "XX29XXX" with its 9 in the last 4 has its 2 just before)
        const p = n.p, L = p.length, h = (p.match(/^\d+/) || [''])[0], t = (p.match(/\d+$/) || [''])[0]; let e = Math.min(L, Math.max(4, t.length));
        while (e < L && /\d/.test(p[L - e - 1]) && /\d/.test(p[L - e])) e++;
        if ((h && !F.startsWith(h)) || (t && !F.endsWith(t))) return true;
        for (let i = L - e; i < L; i++) if (/\d/.test(p[i]) && p[i] !== F[F.length - (L - i)]) return true;
        if (!h && !/\d/.test(p.slice(L - e))) return true;
        let from = h.length; const end = F.length - e;
        for (const g of p.slice(h.length, L - e).split(/\D+/).filter(Boolean)){ const j = F.indexOf(g, from); if (j < 0 || j + g.length > end) return true; from = j + g.length; }
        return false; };
      // (review 8, M5) a ledger's number contradicts only when every form it may be printed in does: as it is, without its
      // leading zeros, or with zeros up to the mask's length
      const CONTRAF = (P, F) => { const n = RN(P), forms = [F]; for (let k = F; /^0/.test(k);){ k = k.slice(1); forms.push(k); } for (let k = F; k.length < n.p.length;){ k = '0' + k; forms.push(k); } return forms.every(f => CONTRA(P, f)); };
      // (review 8, H1/H7) an account known only by its last 4: the last 4 places of a mask are its last 4 places
      const CONTRA4 = (P, l4) => { const n = RN(P); if (!n.d || !l4 || l4.length !== 4) return false; if (!n.m) return n.d.length >= 4 ? !n.d.endsWith(l4) : !l4.endsWith(n.d);
        const e = n.p.slice(-4); return [...e].some((c, i) => /\d/.test(c) && c !== l4[4 - e.length + i]); };
      const FITS = (P, F) => { const n = RN(P); return !!n.d && !CONTRA(P, F); };
      // (review 11) THE RULE, one for every account however it is known, written again from its words (the oracle the
      // checks below now use): an account fits when one alignment of the printed number on it has no contradicting known
      // digit and at least two compared; from the end always; from the start (its first digits on the account's first
      // places, the rest from the end) only for a full number and a mask showing a first digit; a full number's leading
      // zeros dropped or kept; 'no' when every alignment contradicts
      const ORC = (acct, last4, P) => { const n = bankStNo(P), S = n.full || n.pat || n.tail || '', Ln = S.length, H = n.pat ? n.head.length : 0, an = bankStNo(acct), F = an.full; const forms = [];
        if (F){ let x = F; forms.push([x, 1]); while (x[0] === '0' && x.length > 1){ x = x.slice(1); forms.push([x, 1]); } for (let z = 1; F.length + z <= Ln; z++) forms.push(['0'.repeat(z) + F, 1]); }
        else { let q = an.pat || an.tail; const l4 = String(last4 || ''); if (l4.length === 4){ if (!q) q = l4; else if (q.length >= 4) q = q.slice(0, -4) + [...q.slice(-4)].map((c, i) => c === 'X' ? l4[i] : c).join(''); } if (/\d/.test(q)) forms.push([q, 0]); }
        if (!/\d/.test(S) || !forms.length) return null; let res = 'no';
        for (const [q, closed] of forms) for (const st of closed && H ? [0, 1] : [0]){ let bad = 0, hit = 0;
          [...S].forEach((c, i) => { if (!/\d/.test(c) || bad) return; const at = st && i < H ? i : q.length - Ln + i; if (at < 0 || at >= q.length){ if (closed) bad = 1; return; } if (/\d/.test(q[at])){ if (q[at] === c) hit++; else bad = 1; } });
          if (!bad && hit >= 2) return 'yes'; if (!bad) res = 'place'; }
        return res; };
      const mkco = (accts, conf, guess) => { const c = {id: 'zzbf', name: 'ZZ BF', bankAccounts: JSON.parse(JSON.stringify(accts)), choices: {}};
        Object.entries(conf || {}).forEach(([k, v]) => choiceConfirm(c, k, v, {nosave: true})); Object.entries(guess || {}).forEach(([k, v]) => choiceGuess(c, k, v, 'made-up')); return c; };
      const accSets = [
        [{id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '', last4: '4455'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '', last4: ''}],
        [{id: 'a1', bank: 'Zeta Bank', acct: 'XXXXXXXX4455', last4: '4455'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '1122334455', last4: '4455'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}, {id: 'a2', bank: 'Zeta Bank', acct: '009988334455', last4: '4455'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}, {id: 'a2', bank: 'Kappa Bank', acct: '001122334455', last4: '4455'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '', last4: '4455'}, {id: 'a2', bank: 'Zeta Bank', acct: '', last4: '4455'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '0012345678', last4: '5678'}, {id: 'a2', bank: 'Zeta Bank', acct: '12345678', last4: '5678'}],
        [{id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}, {id: 'a2', bank: 'Zeta Bank', acct: '009988334455', last4: '4455'}],
      ];
      const stNos = ['001122334455', '1122334455', '0011 2233 4455', 'ZETA0001234 001122334455', 'XXXXXXXX4455', 'XXXX4455', '0011XXXXXX55', 'XXXXXXXX9900',
        '22334455', '334455', '4455', '9900', 'XXXX9900 (SB)', '1122XXXX4455', '0000XXXX4455', '0011XXXX4455', '0012345678', '12345678', 'XXXX5678', 'XXXX-XXXX-4455', 'XX XX 44 55', '****4455', '0011 **** 4455', 'XXXX XXXX XX44 55', 'XXXX XXXX XX12 34', 'XXXX 1111 0', 'XX.XX.44.55', 'XXXX4455 (SB)', '001122339900 Main Br', '', '9001122334455', '001122334456', '556677889900', 'XXXXXX334455', '00112233XXXX', 'XXXXXXXXXX99',
        // (review 7, H1) masks showing digits only in the middle, or in the middle and at an end, in every separator style
        'XXXX XXXX 99XX', 'XXXXX9XXXXXX', 'XXXX XXXX 44XX', 'XXXX 99XX XXXX 4455', 'XXXX 22XX XXXX 4455', 'XXXXXXXX9X55', 'XXXXXXXXX9X55', '##99##334455', '####-99##-4455', '########4455', '9911/22/334455', '99/11/22/33/4455', '0011/2233/4455', 'XXXX/XXXX/4455', '0011XXXXXXXX', '\u2022\u2022\u2022\u2022-\u2022\u2022\u2022\u2022-44\u2022\u2022', '**.**.**.**.99.**', 'XXXX33XXXX55', 'XXXX22XXXX55', 'XX11 XXXX XXXX', 'XXX44XXX', '0011XXXX99XX', 'XXXXXX33XXXX', 'XX-XX-XX-XX-44-XX', '****2233****', 'X0XXXXXXXXX5', '036189'];
      const ledSets = [
        [L('Zeta Bank', 'Bank Accounts', '001122334455')], [L('Zeta Bank', 'Bank Accounts', '1122334455')],
        [L('Zeta Bank', 'Bank Accounts', '001122334455'), L('Zeta Bank Two', 'Bank Accounts', '001122334455')],
        [L('Zeta Bank', 'Bank Accounts', '001122334455'), L('Zeta Loan', 'Secured Loans', '001122334455')],
        [L('Zeta Bank', 'Bank Accounts', ''), L('Omega Bank', 'Bank Accounts', '998877665544')],
        [L('Zeta Bank 4455', 'Bank Accounts', ''), L('Zeta Bank 9900', 'Bank Accounts', '')],
        [L('Zeta Bank', 'Bank Accounts', '001122334456')], [L('Kappa Bank', 'Bank Accounts', '001122334455'), L('Zeta Bank', 'Bank Accounts', '009988334455')],
      ];
      const confs = [{}, {'bank:a1': 'Zeta Bank'}, {'bank:a1': 'Omega Bank'}, {'bank:a1': 'Zeta Bank Two'}, {'bank:a2': 'Zeta Bank'}], guesses = [{}, {'bank:a1': 'Zeta Bank'}];
      const sig = r => JSON.stringify([r.kind, r.pre, r.suggest, r.why || '', r.other ? r.other.id : null, r.mismatch || '']);
      for (const accs of accSets) for (const sn of stNos) for (const leds of ledSets) for (const cf of confs) for (const gu of guesses) for (const ao of [false, true]) {
        if (cf['bank:a2'] && accs.length < 2) continue;
        const co = mkco(accs, cf, gu), acc = co.bankAccounts[0], st = {acct: sn, bank: 'Zeta Bank', acctId: 'a1'}; if (ao) st.acctOk = D(sn) || 'none';
        const before = JSON.stringify([co.bankAccounts, co.choices, st, leds]);
        let r1, r2; try { r1 = bankLedgerDecide(co, acc, null, leds, st); r2 = bankLedgerDecide(co, acc, null, leds, st); } catch (e){ out.viol.push(['throws', String(e)]); continue; }
        out.n++; out.kinds[r1.kind] = (out.kinds[r1.kind] || 0) + 1;
        const ctx = [accs.map(a => a.acct + '/' + a.last4 + '/' + a.bank).join(' + '), sn, leds.map(l => l.name + ':' + l.acNo).join(' + '), JSON.stringify(cf), JSON.stringify(gu), ao];
        if (sig(r1) !== sig(r2)) out.viol.push(['not the same answer twice', ctx]);
        if (JSON.stringify([co.bankAccounts, co.choices, st, leds]) !== before) out.viol.push(['changed its inputs', ctx]);
        const n = bankStNo(sn), aFull = bankFullNo(acc.acct), a4 = D(acc.last4 || acc.acct).slice(-4);
        const confLed = cf['bank:a1'] && leds.find(l => l.name === cf['bank:a1'] && /Bank Accounts/.test(l.group));
        const use = r1.kind === 'ready' ? confLed : r1.kind === 'auto' ? leds.find(l => l.name === r1.pre) : null, ln = use ? bankFullNo(use.acNo) : '';
        // the account's own number is never contradicted by the ledger used (whoever tied the statement)
        if (ln && aFull && N0(ln) !== N0(aFull)) out.viol.push(['ledger used vs the account’s number', ctx, sig(r1)]);
        if (ln && !aFull && a4.length === 4 && !ln.endsWith(a4)) out.viol.push(['ledger used vs the account’s last 4', ctx, sig(r1)]);
        if (ao) continue;     // the person tied the statement: their say on the statement's own digits
        // (review 11) the ledger used against the statement by THE RULE: never one every alignment contradicts
        if (use && ln && ORC(ln, '', sn) === 'no') out.viol.push(['ledger used although the statement contradicts its number (review 11)', ctx, sig(r1)]);
        if (use && ln && !n.full && n.tail && !ln.endsWith(n.tail)) out.viol.push(['ledger used vs the statement’s last digits', ctx, sig(r1)]);
        if (use && n.none) out.viol.push(['a statement with no number used', ctx, sig(r1)]);
        if (use && bankNoFits(acc, n) === false) out.viol.push(['the statement’s digits are not the account’s', ctx, sig(r1)]);
        if (use && co.bankAccounts.filter(a => bankNoFits(a, n) === true).length > 1) out.viol.push(['used with two accounts fitting', ctx, sig(r1)]);
        // (review 11) THE RULE's invariants, by the oracle above: used only for an account the statement fits (or one that
        // shows no number), never while another account fits too, never against a confirmed ledger it contradicts
        if (use && ORC(acc.acct, acc.last4, sn) !== null && ORC(acc.acct, acc.last4, sn) !== 'yes') out.viol.push(['used although the statement does not fit the account (review 11)', ctx, sig(r1)]);
        if (r1.kind === 'ready' && confLed && ORC(confLed.acNo, '', sn) === 'no') out.viol.push(['ready although the statement contradicts the confirmed ledger\u2019s number (review 11)', ctx, sig(r1)]);
        if (use && co.bankAccounts.slice(1).some(a => ORC(a.acct, a.last4, sn) === 'yes')) out.viol.push(['used although another account fits too (review 11)', ctx, sig(r1)]);
        if (r1.kind === 'auto' && (RN(sn).m || RN(sn).d.length < 6)) out.viol.push(['exact from a mask or a short number (review 8)', ctx, sig(r1)]);
        // (review 6) the digits a mask shows, read from the text with its spaces, dots and dashes taken out (an oracle of its own)
        { const pn = String(sn).replace(/[\s.-]/g, ''), mk = /[x*\u2022]/i.test(pn), et = mk ? (pn.match(/\d+$/) || [''])[0] : '', eh = mk ? (pn.match(/^\d+/) || [''])[0] : '';
          if (use && mk && aFull && et && !aFull.endsWith(et)) out.viol.push(['the masked number\u2019s last digits are not the account\u2019s', ctx, sig(r1)]);
          if (use && mk && !aFull && et && a4.length === 4 && !(et.length >= 4 ? et.endsWith(a4) : a4.endsWith(et))) out.viol.push(['the masked number\u2019s last digits are not the account\u2019s last 4', ctx, sig(r1)]); }
        if (r1.kind === 'auto'){
          if (!n.full) out.viol.push(['exact from a number not printed in full', ctx, sig(r1)]);
          if (co.bankAccounts.filter(a => bankNoFits(a, n) === true).length > 1) out.viol.push(['exact with two accounts fitting', ctx, sig(r1)]);
          if (leds.filter(l => /Bank Accounts/.test(l.group) && bankFullNo(l.acNo) && N0(bankFullNo(l.acNo)) === N0(bankFullNo(use.acNo))).length !== 1) out.viol.push(['exact with not exactly one bank ledger', ctx, sig(r1)]);
        }
      }
      // (review 7) and a seeded random part: masks with digits in the middle (and in the middle and at an end), in every
      // separator style, against one or two accounts, ledgers with that number or another, a confirmed ledger or a guess
      let seed = 4711; const rnd = k => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed % k; }, dg = k => Array.from({length: k}, () => String(rnd(10))).join(''), pick = a => a[rnd(a.length)];
      const sepd = (s) => { const k = rnd(5); if (!k) return s; const c = [' ', '-', '.', '/'][k - 1], g = 2 + rnd(3); let o = ''; for (let i = 0; i < s.length; i++){ if (i && i % g === 0) o += c; o += s[i]; } return o; };
      const mask = (F) => { const m = pick(['X', 'x', '*', '\u2022', '#']), k = rnd(6), arr = [...F].map(() => m), lo = 1 + rnd(Math.max(1, F.length - 4)), w = 1 + rnd(3);
        for (let i = lo; i < Math.min(F.length - 1, lo + w); i++) arr[i] = F[i];
        if (k === 1) arr[F.length - 1] = F[F.length - 1]; if (k === 2) arr[0] = F[0];
        if (k === 3){ const i = lo; arr[i] = String((+F[i] + 1 + rnd(9)) % 10); }                       // a digit that is not the account's
        let p = arr.join(''); if (k === 4) p = p.slice(0, -1 - rnd(3)); if (k === 5) p = m + p;          // another length
        return sepd(p); };
      let rn = 0;
      for (let it = 0; it < 20000; it++){
        const F = (rnd(3) ? '' : '00') + dg(9 + rnd(7)), G = rnd(2) ? F.slice(0, 4) + dg(F.length - 8) + F.slice(-4) : dg(F.length);
        const two = rnd(2) === 0, accs = [{id: 'a1', bank: 'Zeta Bank', acct: pick([F, F, F, F, '', 'XXXXXXXX' + F.slice(-4)]), last4: F.slice(-4)}].concat(two ? [{id: 'a2', bank: 'Zeta Bank', acct: rnd(4) ? G : '', last4: G.slice(-4)}] : []);
        const sn = mask(rnd(5) || !two ? F : G), leds = [L('Zeta Bank', 'Bank Accounts', pick([F, F, '0' + F, '', G])), L('Zeta Bank 2', 'Bank Accounts', pick([G, '', F]))];
        const cf = pick([{}, {'bank:a1': 'Zeta Bank'}, {'bank:a1': 'Zeta Bank'}, {'bank:a1': 'Zeta Bank 2'}]), co = mkco(accs, cf, rnd(3) ? {} : {'bank:a1': 'Zeta Bank'}), acc = co.bankAccounts[0], st = {acct: sn, bank: 'Zeta Bank', acctId: 'a1'};
        let r1; try { r1 = bankLedgerDecide(co, acc, null, leds, st); } catch (e){ out.viol.push(['throws (random)', String(e)]); continue; }
        rn++; out.kinds['random ' + r1.kind] = (out.kinds['random ' + r1.kind] || 0) + 1;
        const ctx = [accs.map(a => a.acct).join(' + '), sn, leds.map(l => l.acNo).join(' + '), JSON.stringify(cf)], aF = bankFullNo(acc.acct);
        const use = r1.kind === 'ready' ? leds.find(l => l.name === cf['bank:a1']) : r1.kind === 'auto' ? leds.find(l => l.name === r1.pre) : null, ln = use ? bankFullNo(use.acNo) : '';
        // (review 11) by THE RULE's oracle
        if (use && ORC(acc.acct, acc.last4, sn) !== 'yes') out.viol.push(['random: used although the statement does not fit the account', ctx, sig(r1)]);
        if (r1.kind === 'ready' && ln && ORC(ln, '', sn) === 'no') out.viol.push(['random: ready although the statement contradicts the confirmed ledger\u2019s number', ctx, sig(r1)]);
        if (use && two && ORC(accs[1].acct, accs[1].last4, sn) === 'yes') out.viol.push(['random: used although another account fits too', ctx, sig(r1)]);
        if (use && !RN(sn).d) out.viol.push(['random: used with no digit shown', ctx, sig(r1)]);
      }
      out.random = rn;
      return out; }"""
    bf = A.evaluate(BRUTE)
    from collections import Counter
    vc = Counter(v[0] for v in bf["viol"])
    ok(bf["n"] > 20000 and not [v for v in bf["viol"] if not str(v[0]).startswith("random")], "%d combinations (%s): no violation (%s; first: %s)" % (bf["n"], {k: v for k, v in bf["kinds"].items() if not k.startswith("random")}, dict(vc), [v for v in bf["viol"][:3]]))
    ok(bf.get("random", 0) >= 20000 and not [v for v in bf["viol"] if str(v[0]).startswith("random")], "review 7: %d seeded random masks with middle digits (every separator style): no violation (%s)" % (bf.get("random", 0), {k: v for k, v in bf["kinds"].items() if k.startswith("random")}))

    print("30. M-B: the statement's number kept on an account only when it fits; “this account in spite of its number” stays on the statement; Bank settings shows and clears it")
    MA = {"id": "ma", "bank": "Zeta Bank", "acct": "XXXXXXXX4455", "last4": "4455"}
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [MA], {"postTo": "ZZ Basics Traders"}, {"acctId": "ma", "acct": "556677889900", "k": "mb1"})
    press(A, ms=1200)
    asked = A.locator("#app [data-post-ask=which]").count() == 1
    if asked: A.select_option("#app [data-post-ask-pick]", "this"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1200)
    acc = A.evaluate("() => CO().bankAccounts[0]")
    ok(asked and acc["acct"] == "XXXXXXXX4455" and acc["last4"] == "4455" and A.evaluate("() => B().stmts[0].acctOk") == "556677889900", "a ··9900 statement said to be the ··4455 account: kept on the statement only, the account unchanged (%s)" % acc)
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [MA], {"postTo": "ZZ Basics Traders"}, {"acctId": "ma", "acct": "001122334455", "k": "mb2"})
    press(A, ms=1200)
    if A.locator("#app [data-post-ask-pick]").count(): A.select_option("#app [data-post-ask-pick]", "Zeta Bank"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(1500)
    acc = A.evaluate("() => CO().bankAccounts[0]")
    ok(len(A.evaluate("() => window.__sent")) == 1 and acc["last4"] == "4455", "a ··4455 statement printing its full number: posted, the last 4 digits as they were (%s)" % acc)
    A.evaluate("() => { const c = CO(); c.bankAccounts[0].acct = '001122334455'; Store.saveCompany(c); B().showSettings = true; render(); }"); A.wait_for_timeout(800)
    shown = A.inner_text("#app [data-accno]") if A.locator("#app [data-accno]").count() else ""
    ok("001122334455" in shown, "Bank settings shows the account number kept (%r)" % shown)
    if A.locator("#app [data-accno-clear]").count(): A.locator("#app [data-accno-clear]").first.click(); A.wait_for_timeout(500)
    ok(A.evaluate("() => CO().bankAccounts[0].acct") == "" and A.evaluate("() => CO().bankAccounts[0].last4") == "4455", "Clear: the number gone, the last 4 digits kept")
    A.evaluate("() => { B().showSettings = false; render(); }")
    kn = A.evaluate("""() => { const run = (acc, no) => { const co = {id: 'zzkn', name: 'ZZ KN', bankAccounts: [Object.assign({}, acc)], choices: {}}; const a = co.bankAccounts[0], n = bankStNo(no), fits = bankNoFits(a, n), shows = String(a.acct || '').replace(/\\D/g, '') || a.last4;
        return {fits, keep: !!n.full && !bankFullNo(a.acct) && (fits === true || (fits === null && !shows))}; };
      return [run({acct: 'XXXXXXXX4455', last4: '4455'}, '556677889900'), run({acct: '', last4: ''}, '556677889900'), run({acct: '', last4: '4455'}, '001122334455')]; }""")
    ok([x["keep"] for x in kn] == [False, True, True], "kept only when it fits (masked ··4455 + ··9900: no; no digits at all: yes; ··4455 + ··4455: yes) (%s)" % kn)

    print("34. M1, L2, L3, L4: a masked number compared place by place; the person's say tied to the ledger's number; plain words when the last digits agree; the toast without the full number")
    HZ = r"""() => { const L = (name, group, acNo) => ({name, group, acNo}), out = {};
      const mk = (accts, conf) => { const c = {id: 'zzhz', name: 'ZZ HZ', bankAccounts: accts, choices: {}}; Object.entries(conf || {}).forEach(([k, v]) => choiceConfirm(c, k, v, {nosave: true})); return c; };
      const A = () => ({id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}), ZL = [L('Zeta Bank', 'Bank Accounts', '001122334455')];
      const d = (k, c, st, leds) => { const r = bankLedgerDecide(c, c.bankAccounts[0], null, leds, st); out[k] = r.kind + (r.why ? ':' + r.why : '') + (r.mismatch ? ':ledger' : ''); out[k + ' words'] = bankStmtWhy(c, c.bankAccounts[0], st); };
      d('1122XXXX4455', mk([A()], {'bank:a1': 'Zeta Bank'}), {acct: '1122XXXX4455', bank: 'Zeta Bank'}, ZL);
      d('9922XXXX4455', mk([A()], {'bank:a1': 'Zeta Bank'}), {acct: '9922XXXX4455', bank: 'Zeta Bank'}, ZL);
      d('0000XXXX4455', mk([A()], {'bank:a1': 'Zeta Bank'}), {acct: '0000XXXX4455', bank: 'Zeta Bank'}, ZL);
      d('0011XXXX4455', mk([A()], {'bank:a1': 'Zeta Bank'}), {acct: '0011XXXX4455', bank: 'Zeta Bank'}, ZL);
      d('twins', mk([{id: 'a1', bank: 'Zeta Bank', acct: '0012345678', last4: '5678'}, {id: 'a2', bank: 'Zeta Bank', acct: '12345678', last4: '5678'}], {}), {acct: '0012345678', bank: 'Zeta Bank'}, [L('Zeta Bank', 'Bank Accounts', '12345678')]);
      d('two share the last 4', mk([{id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}, {id: 'a2', bank: 'Zeta Bank', acct: '009988334455', last4: '4455'}], {'bank:a1': 'Zeta Bank'}), {acct: 'XXXXXXXX4455', bank: 'Zeta Bank'}, ZL);
      const said = (no) => { const c = mk([A()], {'bank:a1': 'Omega Bank'}), st = {acct: 'XXXX4455', bank: 'Zeta Bank', ledOk: {name: 'Omega Bank', no: '998877665544'}};
        return bankLedgerDecide(c, c.bankAccounts[0], null, [L('Zeta Bank', 'Bank Accounts', ''), L('Omega Bank', 'Bank Accounts', no)], st).kind; };
      out.sayKept = said('998877665544'); out.sayChanged = said('998877660000');
      return out; }"""
    hz = A.evaluate(HZ)
    # (review 11) THE RULE: a full number's leading zeros dropped or kept, so 1122XXXX4455 is 001122334455 printed without its zeros
    ok(hz["9922XXXX4455"] == "which:number" and hz["0000XXXX4455"] == "which:number" and hz["0011XXXX4455"] == "ready" and hz["1122XXXX4455"] == "ready", "masked heads compared, zeros dropped or kept: 9922XXXX4455 and 0000XXXX4455 asked, 0011XXXX4455 and 1122XXXX4455 ready (%s)" % {k: v for k, v in hz.items() if "words" not in k})
    ok(hz["twins"] == "which:number" and hz["two share the last 4"] == "which:number", "two accounts both fitting (only leading zeros apart; sharing the last 4 under a mask): asked (%s, %s)" % (hz["twins"], hz["two share the last 4"]))
    ok("(9922XXXX4455) are not this bank account’s (··4455)" in hz["9922XXXX4455 words"] and "(··4455) is not this bank account’s (··4455)" not in hz["9922XXXX4455 words"], "L3: the same last digits said plainly, the number as printed (%r)" % hz["9922XXXX4455 words"])
    ok(hz["sayKept"] == "ready" and hz["sayChanged"] != "ready", "L2: the person's say holds while that ledger's number is the one it had; asked again once it changes (%s, %s)" % (hz["sayKept"], hz["sayChanged"]))
    A.evaluate("() => { B().showSettings = true; render(); }"); A.wait_for_timeout(600)
    if A.locator("#app [data-accno-change]").count():
        A.locator("#app [data-accno-change]").first.click(); A.wait_for_timeout(200)
        A.fill("#app [data-accno-edit] input", "001122334455"); A.evaluate("() => { window.__toasts = []; }"); A.locator("#app [data-accno-save]").click(); A.wait_for_timeout(300)
    ts = A.evaluate("() => window.__toasts")
    ok(any("ending 4455" in t for t in ts) and not any("001122334455" in t for t in ts), "L4: the Save toast names only the last 4 digits (%s)" % ts)
    A.evaluate("() => { B().showSettings = false; render(); }")
    # ------------------------------------------------------------------------------------------------------------------
    # The sixth review (review 6) of 04-Dec-2026: the queued-later path removed (a cloud posting waits as on staging);
    # sections 35-36. Made-up data.
    print("35. one posting at a time while a cloud posting waits: the refusal says what waits and why, Cancel that posting, then the new press goes on")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "lk6"})
    A.evaluate("""(cidA) => { window.__cp = {rows: {}}; window.__tcOn = TCloud.on; window.__tcHas = TCloud.has; window.__tcSt = TCloud.status; window.__tcRpc = TCloud.rpc; window.__capi = Cloud.api; window.__ptfl = window.postToFromLink;
      TCloud.on = () => true; TCloud.has = (id) => id === cidA; TCloud.status = async () => ({}); TCloud.postTargetFor = () => ''; TCloud.st[cidA] = {at: Date.now(), books: {}}; window.postToFromLink = async () => '';
      window.__rpc6 = [];
      TCloud.rpc = async (fn, a) => { window.__rpc6.push(fn); if (fn === 'tally_post_enqueue'){ window.__cp.rows[a.p_id] = {id: a.p_id, client_id: a.p_client, status: 'waiting', done: 0, n: a.p_payload.vouchers.length, company: 'ZZ Basics Traders', message: '', ids: a.p_payload.vouchers.map(v => v.id)}; window.__cp.last = a.p_id; return {ok: true}; }
        if (fn === 'tally_post_cancel'){ const r = window.__cp.rows[a.p_id]; if (r && r.status === 'waiting'){ r.status = 'cancelled'; r.message = 'Cancelled'; return {ok: true}; } return {ok: false, error: 'taken'}; }
        if (fn === 'tally_vouchers_in') return []; return null; };
      Cloud.api = async (p) => { const m = /tally_post_jobs\\?.*id=eq\\.([^&]+)/.exec(p); return m && window.__cp.rows[m[1]] ? [JSON.parse(JSON.stringify(window.__cp.rows[m[1]]))] : []; };
      Bridge.post = window.__realPost; }""", cid)
    A.evaluate(RESET); press(A, ms=4000)
    w1 = A.evaluate("() => ({busy: PostRun.busy(), now: CloudPost.now && CloudPost.now.status, st: B().rows.slice(0, 3).map(r => r.state)})")
    ok(w1["busy"] and w1["now"] == "waiting" and w1["st"] == ["ready"] * 3, "a cloud posting waits as on staging: the run goes on waiting, the lines as they were (%s)" % w1)
    A.evaluate("() => { window.__toasts = []; }"); press(A, ms=800)
    ts = A.evaluate("() => window.__toasts")
    ok(any("A posting for ZZ Basics Traders is waiting for ZZ Basics Traders to be opened in Tally. Open it there, or cancel that posting." in t for t in ts), "a second press: what waits and why, in words (%s)" % ts)
    btn = A.locator("button:has-text('Cancel that posting')")
    ok(btn.count() >= 1, "with Cancel that posting beside the words")
    if btn.count(): btn.first.click()
    A.wait_for_timeout(9000)
    r6 = A.evaluate("() => ({rpc: window.__rpc6, rows: Object.values(window.__cp.rows).map(r => r.status), busy: PostRun.busy()})")
    ok("tally_post_cancel" in r6["rpc"] and r6["rows"][0] == "cancelled" and r6["rpc"].count("tally_post_enqueue") == 2, "Cancel that posting: the waiting posting cancelled (the Post page's own cancel), then the new press posted (%s)" % r6)
    # (review 13, low 5) the press for the same client goes on with words of its own, never only the cancelled one's "not posted"
    ts5 = A.evaluate("() => window.__toasts")
    # (review 14) said by the press itself once it is known something goes, never "again" before that is known
    # (basics-2 fix round 1, M5) never "Now posting…" ahead of the run (its own checks may still ask); the run speaks, as on staging
    ok(not any("Now posting" in t for t in ts5), "fix r1, M5: the same client's press going on says nothing ahead of its run (%s)" % ts5[-4:])
    # the Tally computer has taken it and waits for the company: it cannot be cancelled from here; said so
    A.evaluate("() => { const r = window.__cp.rows[window.__cp.last]; r.status = 'taken'; r.message = 'Waiting for Tally: Open ZZ Basics Traders in Tally to post'; window.__toasts = []; }"); A.wait_for_timeout(3000)
    press(A, ms=800); ts = A.evaluate("() => window.__toasts")
    ok(any("is with the Tally computer" in t and "Open ZZ Basics Traders in Tally there and it finishes" in t for t in ts), "taken by the Tally computer: said that it cannot be cancelled here and that opening the company there lets it finish (%s)" % ts)
    A.evaluate("() => { const r = window.__cp.rows[window.__cp.last]; r.status = 'done'; r.done = r.n; r.results = r.ids.map((id, i) => ({id, ok: true, byReply: true, created: 1, vchId: '5' + i})); }"); A.wait_for_timeout(4000)
    ok(not A.evaluate("() => PostRun.busy()"), "when the Tally computer answers, the run ends as on staging")
    A.evaluate("() => { TCloud.on = window.__tcOn; TCloud.has = window.__tcHas; TCloud.status = window.__tcSt; TCloud.rpc = window.__tcRpc; Cloud.api = window.__capi; window.postToFromLink = window.__ptfl; Bridge.post = window.__fakePost; }")

    print("36. review 6: a part of the page that cannot load is said plainly, nothing posted; a reloaded statement keeps “Check with Tally”; spaced masks read whole")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "lz6"})
    A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); }", cid); A.evaluate(BILLS, [cid, "lz6A"])
    NAMES = ['bankStNo', 'bankNoFits', 'bankSameBank', 'bankStmtOk', 'bankStmtCheck', 'bankStmtDiffers', 'bankLedgerDecide', 'bankStmtWhy', 'bankAnswer', 'billAnswer', 'bankLedIs', 'bankLedsOf']
    A.evaluate("""(names) => { window.__keep6 = {}; names.forEach(n => { window.__keep6[n] = globalThis[n]; try { delete globalThis[n]; } catch (e){} });
      window.__lp6 = window.loadPart; window.loadPart = (k, q) => k === 'bankdecide' ? Promise.reject(new TypeError('Failed to fetch')) : window.__lp6(k, q); }""", NAMES)
    for nm, call in [("row/More Post (postBankToTally)", "() => postBankToTally()"), ("Create Tally file (exportBankXml)", "() => exportBankXml()"), ("bills (postBillsToTally)", "(cid) => postBillsToTally({ids: ['lz6A1', 'lz6A2'], cid})")]:
        A.evaluate(RESET)
        res = A.evaluate("async ([f, cid]) => { try { await (eval(f))(cid); return 'ok'; } catch (e){ return 'threw ' + String(e && e.message || e); } }", [call, cid]); A.wait_for_timeout(500)
        o = A.evaluate("() => ({sent: window.__sent, file: !!window.__file, toasts: window.__toasts, busy: (B() && B().busy) || '', bp: S.billPost && S.billPost.busy || ''})")
        ok(res == "ok" and not o["sent"] and not o["file"] and any("could not load a part of the page" in t for t in o["toasts"]) and not o["busy"] and not o["bp"], "%s: said plainly, nothing posted, nothing left busy (%s | %s)" % (nm, res, o))
    A.evaluate("() => { window.loadPart = window.__lp6; Object.assign(globalThis, window.__keep6); }")
    car = A.evaluate("() => { const into = [{id: 'x1', state: 'ready'}]; bankPostCarry([{id: 'x1', state: 'ready', postReview: {job: 'job-cr-1', created: 1, n: 3}, postError: 'Tally made 1 of the 3 lines'}], into); return into[0]; }")
    ok((car.get("postReview") or {}).get("job") == "job-cr-1", "a statement reloaded while a posting runs keeps “Check with Tally” on its lines (%s)" % car)
    SP = r"""() => { const out = {}, mk = (a, conf) => { const c = {id: 'zzsp', name: 'ZZ SP', bankAccounts: [a], choices: {}}; Object.entries(conf || {}).forEach(([k, v]) => choiceConfirm(c, k, v, {nosave: true})); return c; };
      const t = (k, a, s, leds) => { const c = mk(a, {'bank:a1': leds[0].name}); out[k] = bankLedgerDecide(c, c.bankAccounts[0], null, leds, {acct: s, bank: 'Zeta Bank'}).kind; };
      t('XXXX XXXX XX12 34 vs ··9934', {id: 'a1', bank: 'Zeta Bank', acct: 'XXXXXXXXXX9934', last4: '9934'}, 'XXXX XXXX XX12 34', [{name: 'Zeta Bank 1', group: 'Bank Accounts', acNo: ''}]);
      t('XXXX 1111 0 vs 1234567890', {id: 'a1', bank: 'Zeta Bank', acct: '1234567890', last4: '7890'}, 'XXXX 1111 0', [{name: 'Zeta Bank 1', group: 'Bank Accounts', acNo: '1234567890'}]);
      t('XXXX-XXXX-4455 vs 001122334455', {id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}, 'XXXX-XXXX-4455', [{name: 'Zeta Bank', group: 'Bank Accounts', acNo: '001122334455'}]);
      t('0011 **** 4455 vs 001122334455', {id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}, '0011 **** 4455', [{name: 'Zeta Bank', group: 'Bank Accounts', acNo: '001122334455'}]);
      t('XX.XX.44.55 vs ··4455 (last 4 only)', {id: 'a1', bank: 'Zeta Bank', acct: '', last4: '4455'}, 'XX.XX.44.55', [{name: 'Zeta Bank', group: 'Bank Accounts', acNo: ''}]);
      return out; }"""
    sp = A.evaluate(SP)
    ok(sp == {"XXXX XXXX XX12 34 vs ··9934": "which", "XXXX 1111 0 vs 1234567890": "which", "XXXX-XXXX-4455 vs 001122334455": "ready", "0011 **** 4455 vs 001122334455": "ready", "XX.XX.44.55 vs ··4455 (last 4 only)": "ready"},
       "masks split by spaces, dashes or dots read whole: the wrong ones asked, the right ones ready (%s)" % sp)
    # ------------------------------------------------------------------------------------------------------------------
    # The seventh review (review 7) of 04-Dec-2026: sections 37-40. Made-up data.
    print("37. review 7, H1 and L3: a mask showing only middle digits compared place by place (never “nothing to compare”); a short number keeps its zeros")
    IN = r"""() => { const L = (name, group, acNo) => ({name, group, acNo}), out = {};
      const mk = (accts, conf) => { const c = {id: 'zzin', name: 'ZZ IN', bankAccounts: accts, choices: {}}; Object.entries(conf || {}).forEach(([k, v]) => choiceConfirm(c, k, v, {nosave: true})); return c; };
      const A = () => ({id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}), ZL = [L('Zeta Bank', 'Bank Accounts', '001122334455')];
      const d = (k, accts, s, leds) => { const c = mk(accts, {'bank:a1': leds[0].name}), st = {acct: s, bank: 'Zeta Bank'}; const r = bankLedgerDecide(c, c.bankAccounts[0], null, leds, st); out[k] = r.kind + (r.why ? ':' + r.why : ''); out[k + ' words'] = bankStmtWhy(c, c.bankAccounts[0], st); };
      ['XXXX XXXX 99XX', 'XXXXX9XXXXXX', '••••-••••-99••', '**.**.**.**.99.**', 'XXXXXXXX9955', 'XXXX XXXX 44XX', 'XX11 XXXX XXXX', '••••••••44••', 'XXXX33XXXX55', 'XXXX22XXXX55', 'XXX44XXX', 'XXXX 2233 XXXX XX'].forEach(s => d(s, [A()], s, ZL));
      d('two fit: XXXXXX33XXXX', [A(), {id: 'a2', bank: 'Zeta Bank', acct: '009988334499', last4: '4499'}], 'XXXXXX33XXXX', ZL);
      d('one fits: XXXXXXXX44XX', [A(), {id: 'a2', bank: 'Zeta Bank', acct: '009988339999', last4: '9999'}], 'XXXXXXXX44XX', ZL);
      out.fitsNone = bankNoFits(A(), bankStNo('XXXX XXXX XXXX')); out.fitsMid = bankNoFits(A(), bankStNo('XXXX XXXX 99XX')); out.fitsMidOk = bankNoFits(A(), bankStNo('XXXX XXXX 44XX'));
      // (L3) a1 knows only its last 4 (6189), a2 is 54189036189: a statement printing 036189 fits a2 too, so it is asked
      const c3 = mk([{id: 'a1', bank: 'Zeta Bank', acct: '', last4: '6189'}, {id: 'a2', bank: 'Zeta Bank', acct: '54189036189', last4: '6189'}], {'bank:a1': 'Zeta Bank'});
      out.l3fits = bankNoFits(c3.bankAccounts[1], bankStNo('036189'));
      const r3 = bankLedgerDecide(c3, c3.bankAccounts[0], null, [L('Zeta Bank', 'Bank Accounts', '')], {acct: '036189', bank: 'Zeta Bank'}); out.l3 = r3.kind + (r3.why ? ':' + r3.why : '');
      return out; }"""
    inn = A.evaluate(IN)
    kinds = {k: v for k, v in inn.items() if not k.endswith("words")}
    want = {"XXXX XXXX 99XX": "which:number", "XXXXX9XXXXXX": "which:number", "••••-••••-99••": "which:number", "**.**.**.**.99.**": "which:number", "XXXXXXXX9955": "which:number",
            "XXXX XXXX 44XX": "ready", "XX11 XXXX XXXX": "ready", "••••••••44••": "ready", "XXXX33XXXX55": "which:number", "XXXX22XXXX55": "ready", "XXX44XXX": "which:number", "XXXX 2233 XXXX XX": "which:number",
            "two fit: XXXXXX33XXXX": "which:number", "one fits: XXXXXXXX44XX": "ready"}
    ok(all(kinds.get(k) == v for k, v in want.items()), "every digit a mask shows is compared, wherever it sits: middle digits not the account's asked, the right ones ready, two accounts fitting asked (%s)" % {k: (kinds.get(k), v) for k, v in want.items() if kinds.get(k) != v})
    ok(inn["fitsNone"] is None and inn["fitsMid"] is False and inn["fitsMidOk"] is True, "nothing to compare only when no digit is shown (%s, %s, %s)" % (inn["fitsNone"], inn["fitsMid"], inn["fitsMidOk"]))
    # (review 11) laid from the end, as every mask is: its 44 is not the account's there, said as printed
    ok("(XXX44XXX) are not this bank account’s (··4455)" in inn["XXX44XXX words"] and "Nothing was posted" in inn["XXX44XXX words"], "middle digits of another length, laid from the end: said plainly (%r)" % inn["XXX44XXX words"])
    ok("(XXXX XXXX 99XX) are not this bank account\u2019s (\u00b7\u00b74455)" in inn["XXXX XXXX 99XX words"], "the digits a mask shows said as printed, not as its last digits (%r)" % inn["XXXX XXXX 99XX words"])
    ok(inn["l3fits"] is True and inn["l3"] == "which:number", "L3: 036189 is a part of 54189036189 (zeros kept): asked which account, never posted into the other (%s, %s)" % (inn["l3fits"], inn["l3"]))
    # the press itself (review 7's interior.py): XXXX XXXX 99XX against the ··4455 account with Zeta Bank confirmed
    for acct, posts in [("XXXX XXXX 99XX", False), ("XXXXX9XXXXXX", False), ("XXXX XXXX 44XX", True)]:
        case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": acct, "k": "in7" + acct[-3:]})
        press(A, ms=1500)
        sent = A.evaluate("() => window.__sent"); asked = A.locator("#app [data-post-ask=which]").count() == 1
        ok((len(sent) == 1 and not asked) if posts else (sent == [] and asked), "Post with a statement printed %r: %s (%s, asked %s)" % (acct, "posted" if posts else "asked which account, nothing sent", sent, asked))
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)

    print("38. review 7, M1: a bill whose answer never came, or needs a look, is not Ready and not sent again; a plain refusal stays Approved with Tally's words")
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "m17"})
    A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); }", cid); A.evaluate(BILLS.replace("vendorName: 'Alpha Consultants'", "vendorName: 'Kappa Works ' + id").replace("invoiceDate: '2026-07-01'", "invoiceDate: '2026-08-1' + id.slice(-1)"), [cid, "m7A"]); A.evaluate(BILLS.replace("vendorName: 'Alpha Consultants'", "vendorName: 'Kappa Works ' + id"), [cid, "m7B"]); A.evaluate(BILLS.replace("vendorName: 'Alpha Consultants'", "vendorName: 'Kappa Works ' + id"), [cid, "m7C"])
    A.wait_for_timeout(300)
    pre7 = A.evaluate("(c) => [S.coId === c, Object.values(S.data[S.coId].entries).map(e => e.id + ':' + e.status + ':' + JSON.stringify(compute(e, S.coId).missing)), window.__toasts.slice(-6)]", cid)
    A.evaluate("""() => { Bridge.post = async (p) => { window.__log.push('post'); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)});
        const say = {m7A1: {ok: false, outcomeUnknown: true, message: 'No answer came from Tally for this entry'}, m7A2: {ok: false, needsReview: true, accepted: true, created: 2, batchN: 3, message: 'Tally made 2 of the 3 lines sent together'},
          m7B1: {ok: false, message: 'Voucher totals do not match!'}, m7B2: {ok: true, byReply: true, verified: false, created: 1, vchId: '81'}, m7C1: {ok: false, needsReview: true, created: 0, altered: 0, lineError: ['Ledger missing'], message: 'Tally made none of it: Ledger missing'}, m7C2: {ok: false, accepted: true, message: 'Accepted by Tally, the reply did not say more'}};
        return {ok: true, company: p.company, results: p.vouchers.map(v => Object.assign({id: v.id}, say[v.id]))}; }; render(); }""")
    A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['m7A1', 'm7A2', 'm7B1', 'm7B2', 'm7C1', 'm7C2'], cid: id}); }", cid); A.wait_for_timeout(800)
    bs = A.evaluate("() => { const E = S.data[S.coId].entries, ready = (postBills(S.coId) || {ready: []}).ready.map(e => e.id); return Object.fromEntries(['m7A1', 'm7A2', 'm7B1', 'm7B2', 'm7C1', 'm7C2'].map(id => { const e = E[id]; return [id, {status: e.status, posted: !!e.exportedAt, unconf: !!e.postUnconfirmed, failedAt: !!e.postFailedAt, ready: ready.includes(id), err: (e.postError || '').slice(0, 60)}]; })); }")
    look = all(bs[i]["status"] == "approved" and bs[i]["unconf"] and not bs[i]["ready"] and not bs[i]["failedAt"] and not bs[i]["posted"] for i in ["m7A1", "m7A2", "m7C2"])
    ok(look, "no answer came / Tally's reply needs a look / accepted: Approved, under “Not confirmed in Tally”, not Ready (%s | before: %s | sent: %s)" % ({i: bs[i] for i in ["m7A1", "m7A2", "m7C2"]}, pre7, A.evaluate("() => window.__sent")))
    ok(bs["m7B1"]["status"] == "approved" and bs["m7B1"]["ready"] and "totals do not match" in bs["m7B1"]["err"] and not bs["m7B1"]["unconf"] and bs["m7B2"]["posted"], "a plain refusal stays Approved with Tally's words (Ready to post again); the posted one posted (%s, %s)" % (bs["m7B1"], bs["m7B2"]))
    ok(bs["m7C1"]["status"] == "approved" and not bs["m7C1"]["unconf"] and "none of it" in bs["m7C1"]["err"], "Tally's reply that it made none of it is its refusal (%s)" % bs["m7C1"])
    A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['m7A1', 'm7A2', 'm7C2'], cid: id}); }", cid); A.wait_for_timeout(600)
    s2, t2 = A.evaluate("() => window.__sent"), A.evaluate("() => window.__toasts")
    ok(s2 == [] and any("not confirmed by Tally yet" in t and "not sent twice" in t for t in t2), "a second press sends none of them again, and says why (%s | %s)" % (s2, t2))
    # (review 10, 5) a bill whose cloud posting ended with no answer for it ("Not posted."), was cancelled, or failed:
    # nothing of it reached Tally; back to review with the words, as on staging; a second press sends none of them
    A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); }", cid)
    for pre in ["r10A", "r10B"]: A.evaluate(BILLS.replace("vendorName: 'Alpha Consultants'", "vendorName: 'Rho Works ' + id"), [cid, pre])
    A.evaluate("""() => { Bridge.post = async (p) => { window.__log.push('post'); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)});
        const say = {r10A1: {ok: false, job: 'job-r10', status: 'done', message: 'Not posted.'}, r10A2: {ok: false, job: 'job-r10', status: 'cancelled', message: 'Cancelled before the Tally computer took it'},
          r10B1: {ok: false, job: 'job-r10', status: 'failed', message: 'Tally is not running on the Tally computer'}, r10B2: {ok: false, message: 'Voucher totals do not match!'}};
        return {ok: true, company: p.company, viaCloud: true, results: p.vouchers.map(v => Object.assign({id: v.id}, say[v.id]))}; }; render(); }""")
    A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['r10A1', 'r10A2', 'r10B1', 'r10B2'], cid: id}); }", cid); A.wait_for_timeout(800)
    R10 = "() => { const E = S.data[S.coId].entries, ready = (postBills(S.coId) || {ready: []}).ready.map(e => e.id); return Object.fromEntries(['r10A1', 'r10A2', 'r10B1', 'r10B2'].map(id => { const e = E[id]; return [id, {status: e.status, ready: ready.includes(id), err: (e.postError || '').slice(0, 60)}]; })); }"
    b10 = A.evaluate(R10)
    ok(all(b10[i]["status"] == "draft" and not b10[i]["ready"] for i in ["r10A1", "r10A2", "r10B1"]) and "Not posted" in b10["r10A1"]["err"] and "Cancelled" in b10["r10A2"]["err"] and "not running" in b10["r10B1"]["err"],
       "review 10: no answer for it / cancelled / failed in FinCom's cloud: back to review with the words, as on staging, not Ready (%s)" % b10)
    ok(b10["r10B2"]["status"] == "approved" and b10["r10B2"]["ready"], "Tally's plain refusal beside them stays Approved and Ready (%s)" % b10["r10B2"])
    A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['r10A1', 'r10A2', 'r10B1'], cid: id}); }", cid); A.wait_for_timeout(600)
    s10 = A.evaluate("() => window.__sent")
    ok(s10 == [], "review 10: a second press sends none of the three again (%s | %s)" % (s10, A.evaluate("() => window.__toasts")))
    A.evaluate("() => { Bridge.post = window.__fakePost; }")

    print("39. review 7, L1, L2, L4: Cancel that posting says its outcome in words; an earlier posting's wait is not cancelled from here; the press goes on only if no posting started since")
    A.evaluate("""() => { window.__acts = []; window.__toast7 = window.toast; window.toast = (m, o) => { window.__toasts.push(String(m)); window.__acts.push((o && o.actions || []).map(a => a.label)); if (o && o.actions) window.__lastActs = o.actions; return window.__toast7(m, o); };
      window.__tcRpc7 = TCloud.rpc; window.__capi7 = Cloud.api; window.__tcOn7 = TCloud.on; window.__ptf7 = TCloud.postTargetFor; }""")
    # L1: the cancel answers {ok: false} (taken, finished, a double click); a refusal of the right to cancel
    A.evaluate(RESET); A.evaluate("async () => { TCloud.rpc = async () => ({ok: false}); await postWaitCancel({id: 'job-l1', cid: S.coId, company: 'ZZ Basics Traders'}, null); }"); t1 = A.evaluate("() => window.__toasts")
    A.evaluate(RESET); A.evaluate("async () => { TCloud.rpc = async () => { throw Object.assign(new Error('Only the firm\\u2019s owner or staff can cancel a posting to Tally.'), {code: '42501'}); }; await postWaitCancel({id: 'job-l1', cid: S.coId, company: 'ZZ Basics Traders'}, null); }"); t1b = A.evaluate("() => window.__toasts")
    ok(set(t1) == {"It has already started or finished."} and not any("[object Object]" in t for t in t1 + t1b), "ok: false said as “It has already started or finished.”, never an object (%s)" % t1)
    ok(set(t1b) == {"Only the firm’s owner or staff can cancel a posting to Tally."}, "a refusal to cancel: the server's own words alone (%s)" % t1b)
    # L2: every entry held by an earlier posting (maybe another person's): no Cancel offered, said where it is
    A.evaluate("""(cidA) => { window.__cp7 = {rows: {'job-earlier-7': {id: 'job-earlier-7', client_id: cidA, status: 'waiting', done: 0, n: 1, company: 'ZZ Basics Traders', message: ''}}};
      TCloud.on = () => true; TCloud.postTargetFor = () => '';
      TCloud.rpc = async (fn, a) => { if (fn === 'tally_post_enqueue') return {ok: true, none: true, dupes: a.p_payload.vouchers.map(v => ({id: v.id, job: 'job-earlier-7', status: 'waiting'}))}; if (fn === 'tally_post_cancel') return {ok: true}; return null; };
      Cloud.api = async (p) => { const m = /tally_post_jobs\\?.*id=eq\\.([^&]+)/.exec(p); return m && window.__cp7.rows[m[1]] ? [JSON.parse(JSON.stringify(window.__cp7.rows[m[1]]))] : []; };
      window.__l2 = PostRun.run({cid: cidA, what: 'bank lines'}, (function* (){ yield CloudPost.run(cidA, {company: 'ZZ Basics Traders', vouchers: [{id: 'v-l2', xml: ''}]}); })()); }""", cid)
    A.wait_for_timeout(2500); A.evaluate(RESET); A.evaluate("() => { window.__acts = []; PostRun.refuse(() => {}); }")
    l2 = A.evaluate("() => ({now: CloudPost.now, toasts: window.__toasts, acts: window.__acts})")
    ok(l2["now"] and l2["now"]["id"] == "job-earlier-7" and not any("Cancel that posting" in a for a in sum(l2["acts"], [])) and any("earlier posting" in t and "Post page" in t for t in l2["toasts"]), "an earlier posting holds every entry: no Cancel offered, said where it is (%s)" % l2)
    A.evaluate("() => { window.__cp7.rows['job-earlier-7'].status = 'cancelled'; }"); A.wait_for_timeout(3500)
    # L4: refused while a posting runs; Cancel; meanwhile the person pressed and finished a posting themselves: not run again
    A.evaluate("""(cidA) => { window.__again7 = 0; window.__rel7 = null; CloudPost.now = null;
      window.__l4 = PostRun.run({cid: cidA, what: 'bank lines'}, (function* (){ yield new Promise(r => { window.__rel7 = r; }); })());
      CloudPost.now = {id: 'job-l4', cid: cidA, company: 'ZZ Basics Traders', status: 'waiting', message: '', own: true};
      TCloud.rpc = async (fn) => { if (fn === 'tally_post_cancel'){ await new Promise(r => setTimeout(r, 1500)); return {ok: true}; } return null; };
      window.__lastActs = null; PostRun.refuse(() => { window.__again7++; }); }""", cid)
    A.evaluate("() => { const a = (window.__lastActs || []).find(x => x.label === 'Cancel that posting'); if (a) a.run(); }"); A.wait_for_timeout(200)
    A.evaluate("(cidA) => { CloudPost.now = null; window.__rel7(); return window.__l4.then(() => PostRun.run({cid: cidA, what: 'bank lines'}, (function* (){ yield 1; })())); }", cid)
    A.wait_for_timeout(3000)
    l4 = A.evaluate("() => ({again: window.__again7, busy: PostRun.busy()})")
    ok(l4["again"] == 0 and not l4["busy"], "a press made meanwhile ran by itself; the cancelled press is not run a second time (%s)" % l4)
    A.evaluate("(cidA) => { window.__again7 = 0; window.__l4 = PostRun.run({cid: cidA, what: 'bank lines'}, (function* (){ yield new Promise(r => { window.__rel7 = r; }); })()); CloudPost.now = {id: 'job-l4b', cid: cidA, company: 'ZZ Basics Traders', status: 'waiting', message: '', own: true}; window.__lastActs = null; PostRun.refuse(() => { window.__again7++; }); }", cid)
    A.evaluate("() => { const a = (window.__lastActs || []).find(x => x.label === 'Cancel that posting'); if (a) a.run(); }"); A.wait_for_timeout(200)
    A.evaluate("() => { CloudPost.now = null; window.__rel7(); }"); A.wait_for_timeout(3000)
    ok(A.evaluate("() => window.__again7") == 1, "with no posting started meanwhile, the cancelled press goes on once (%s)" % A.evaluate("() => window.__again7"))

    print("40. review 7, L5: a posting outside a posting run (payroll) is not the one a refusal names")
    A.evaluate("""(cidA) => { window.__cp7.rows = {}; CloudPost.now = null;
      TCloud.rpc = async (fn, a) => { if (fn === 'tally_post_enqueue'){ window.__cp7.rows[a.p_id] = {id: a.p_id, client_id: a.p_client, status: 'waiting', done: 0, n: 1, company: 'ZZ Basics Traders', message: ''}; return {ok: true}; } return null; };
      window.__pay = CloudPost.run(cidA, {company: 'ZZ Basics Traders', vouchers: [{id: 'pay-v1', xml: ''}]}); }""", cid)
    A.wait_for_timeout(2500)
    l5 = A.evaluate("() => ({now: CloudPost.now, busy: PostRun.busy()})")
    ok(l5["now"] is None and not l5["busy"], "payroll's posting waiting in FinCom's cloud: not taken for a posting run's (%s)" % l5)
    A.evaluate("() => { Object.values(window.__cp7.rows).forEach(r => { r.status = 'cancelled'; }); }"); A.wait_for_timeout(3000)
    A.evaluate("() => { TCloud.rpc = window.__tcRpc7; Cloud.api = window.__capi7; TCloud.on = window.__tcOn7; TCloud.postTargetFor = window.__ptf7; window.toast = window.__toast7; }")

    # ------------------------------------------------------------------------------------------------------------------
    # The eighth review (review 8) of 04-Dec-2026: section 41. Made-up data.
    print("41. review 8: every digit a mask shows (an account known by its last 4, a masked stored number, another length with middle digits, '#' masks, numbers split by '/'); the ledger's own number the same; a refused press resumed only where it was pressed; payroll not a run's posting; a bill not confirmed said so")
    DEC8 = r"""() => { const L = (name, group, acNo) => ({name, group, acNo}), out = {};
      const mk = (accts, conf) => { const c = {id: 'zz8', name: 'ZZ Eight', bankAccounts: JSON.parse(JSON.stringify(accts)), choices: {}}; Object.entries(conf || {}).forEach(([k, v]) => choiceConfirm(c, k, v, {nosave: true})); return c; };
      const F = {id: 'a1', bank: 'Zeta Bank', acct: '001122334455', last4: '4455'}, F4 = {id: 'a1', bank: 'Zeta Bank', acct: '', last4: '4455'}, FM = {id: 'a1', bank: 'Zeta Bank', acct: 'XXXXXXXX4455', last4: '4455'};
      const ZL = [L('Zeta Bank', 'Bank Accounts', '001122334455')], ZN = [L('Zeta Bank', 'Bank Accounts', '')];
      const d = (k, accts, s, leds, conf) => { const c = mk(accts, conf === undefined ? {'bank:a1': leds[0].name} : conf), st = {acct: s, bank: 'Zeta Bank'}; const r = bankLedgerDecide(c, c.bankAccounts[0], null, leds, st);
        out[k] = r.kind + (r.why ? ':' + r.why : '') + (r.mismatch ? ':ledger' : ''); out[k + ' words'] = bankStmtWhy(c, c.bankAccounts[0], st); };
      // H1 / H7: an account known only by its last 4 (or a masked stored number): the last 4 places of the mask compared
      d('l4 XXXX XXXX 99XX', [F4], 'XXXX XXXX 99XX', ZN); d('l4 XXXXXXXX9X55', [F4], 'XXXXXXXX9X55', ZN); d('masked XXXX XXXX 99XX', [FM], 'XXXX XXXX 99XX', ZN);
      d('l4 XXXX XXXX 9955', [F4], 'XXXX XXXX 9955', ZN); d('l4 XXXX XXXX 44XX (fits)', [F4], 'XXXX XXXX 44XX', ZN); d('l4 XX.XX.44.55 (fits)', [F4], 'XX.XX.44.55', ZN); d('masked XXXXXXXX4455 (fits)', [FM], 'XXXXXXXX4455', ZN);
      d('l4 0011XXXXXXXX (nothing placeable)', [F4], '0011XXXXXXXX', ZN); d('full XXXXXXXXX9X55 (13 places)', [F], 'XXXXXXXXX9X55', ZL);
      d('two: a2 known by 4499, XXXX XXXX 44XX', [F, {id: 'a2', bank: 'Zeta Bank', acct: '', last4: '4499'}], 'XXXX XXXX 44XX', ZL);
      d('ledger only a last 4 (XXXX4499) vs XXXXXXXX4455', [F4], 'XXXXXXXX4455', [L('Zeta Bank', 'Bank Accounts', 'XXXX4499')]); d('ledger XXXX4455 (fits)', [F4], 'XXXXXXXX4455', [L('Zeta Bank', 'Bank Accounts', 'XXXX4455')]);
      // H2: another length, middle digits besides an end
      d('XXXX 99XX XXXX 4455', [F], 'XXXX 99XX XXXX 4455', ZL); d('XXXX 22XX XXXX 4455 (laid from the end, 22 where it has 00)', [F], 'XXXX 22XX XXXX 4455', ZL); d('XXXX0011XXXX4455 (laid from the end)', [F], 'XXXX0011XXXX4455', ZL); d('ledger: l4 account, XXXX 99XX XXXX 4455', [F4], 'XXXX 99XX XXXX 4455', ZL);
      // H3: '#' masks
      d('##99##334455 no choice', [F], '##99##334455', ZL, {}); d('####-99##-4455', [F], '####-99##-4455', ZL); d('A/c # 001122334455 no choice', [F], 'A/c # 001122334455', ZL, {});
      // H4: a number split by slashes
      d('9911/22/334455 no choice', [F], '9911/22/334455', ZL, {}); d('99/11/22/33/4455', [F], '99/11/22/33/4455', ZL); d('0011/2233/4455 no choice (own)', [F], '0011/2233/4455', ZL, {});
      // M5: the ledger's number without the account's leading zeros
      d('XXXX XXXX 44XX, ledger 1122334455', [F], 'XXXX XXXX 44XX', [L('Zeta Bank', 'Bank Accounts', '1122334455')]);
      out.fits = {l4mid: bankNoFits(F4, bankStNo('XXXX XXXX 99XX')), l4ok: bankNoFits(F4, bankStNo('XXXX XXXX 44XX')), l4none: bankNoFits(F4, bankStNo('XXXX XXXX XXXX')), hash: bankStNo('##99##334455'), slash: bankStNo('9911/22/334455').full, label: bankStNo('A/c # 001122334455').full};
      return out; }"""
    d8 = A.evaluate(DEC8)
    k8 = {k: v for k, v in d8.items() if not k.endswith("words") and k != "fits"}
    want8 = {"l4 XXXX XXXX 99XX": "which:number", "l4 XXXXXXXX9X55": "which:number", "masked XXXX XXXX 99XX": "which:number", "l4 XXXX XXXX 9955": "which:number", "l4 XXXX XXXX 44XX (fits)": "ready",
             "l4 XX.XX.44.55 (fits)": "ready", "masked XXXXXXXX4455 (fits)": "ready", "l4 0011XXXXXXXX (nothing placeable)": "which:number", "full XXXXXXXXX9X55 (13 places)": "which:number",
             "two: a2 known by 4499, XXXX XXXX 44XX": "which:number", "ledger only a last 4 (XXXX4499) vs XXXXXXXX4455": ("ask:ledger", "suggest:ledger"), "ledger XXXX4455 (fits)": "ready",
             "XXXX 99XX XXXX 4455": "which:number", "XXXX 22XX XXXX 4455 (laid from the end, 22 where it has 00)": "which:number", "XXXX0011XXXX4455 (laid from the end)": "ready", "ledger: l4 account, XXXX 99XX XXXX 4455": ("ask:ledger", "suggest:ledger"),
             "##99##334455 no choice": "which:number", "####-99##-4455": "which:number", "A/c # 001122334455 no choice": "auto",
             "9911/22/334455 no choice": "which:number", "99/11/22/33/4455": "which:number", "0011/2233/4455 no choice (own)": "auto", "XXXX XXXX 44XX, ledger 1122334455": "ready"}
    good8 = lambda k, v: k8.get(k) in (v if isinstance(v, tuple) else (v,))
    ok(all(good8(k, v) for k, v in want8.items()), "review 8: every digit shown is compared (last-4 and masked accounts, another length with middle digits, '#' masks, '/' splits, the ledger's own number): %s" % ({k: (k8.get(k), v) for k, v in want8.items() if not good8(k, v)} or "all as wanted"))
    f8 = d8["fits"]
    ok(f8["l4mid"] is False and f8["l4ok"] is True and f8["l4none"] is None and f8["hash"]["masked"] and not f8["hash"]["full"] and f8["slash"] == "991122334455" and f8["label"] == "001122334455",
       "bankNoFits / bankStNo: ··4455 vs XXXX XXXX 99XX false, 44XX true, no digit null; '##99##334455' a mask; '9911/22/334455' read whole; 'A/c # …' the number (%s)" % f8)
    ok("only a few digits" in d8["l4 0011XXXXXXXX (nothing placeable) words"], "a mask FinCom cannot place against the last 4: said plainly (%r)" % d8["l4 0011XXXXXXXX (nothing placeable) words"])
    # the press itself (the reviewer's press.py / r1_last4_press.py): nothing sent, asked which account
    A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(500)
    for accd, acct, led in [({"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": "4455"}, "XXXX XXXX 99XX", ""), ({"id": "a1", "bank": "Zeta Bank", "acct": "XXXXXXXX4455", "last4": "4455"}, "XXXX XXXX 99XX", ""),
                            ({"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": "4455"}, "XXXXXXXX9X55", ""), (A1, "XXXXXXXXX9X55", "001122334455"), (A1, "XXXX 99XX XXXX 4455", "001122334455"),
                            (A1, "####-99##-4455", "001122334455"), (A1, "99/11/22/33/4455", "001122334455")]:
        case([["Zeta Bank", "Bank Accounts", led]], [accd], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": acct, "k": "p8" + acct[-4:] + accd["acct"][-2:]})
        press(A, ms=1500)
        sent = A.evaluate("() => window.__sent"); asked = A.locator("#app [data-post-ask=which]").count() == 1
        ok(sent == [] and asked, "Post, account %r, statement %r: asked which account, nothing sent (%s, asked %s)" % (accd["acct"] or "last 4 only", acct, sent, asked))
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    for acct in ["##99##334455", "9911/22/334455"]:
        case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"postTo": "ZZ Basics Traders"}, {"acct": acct, "k": "q8" + acct[-4:]})
        press(A, ms=1500)
        sent = A.evaluate("() => window.__sent"); ch = A.evaluate(CH, "bank:a1")
        ok(sent == [] and not (ch and ch["state"] == "confirmed"), "Post with %r (no choice yet): nothing confirmed by FinCom, nothing sent (%s, %s)" % (acct, sent, ch))
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    case([["Zeta Bank", "Bank Accounts", "001122334455"], ["Omega Bank", "Bank Accounts", "998877665544"]], [A1, {"id": "a2", "bank": "Zeta Bank", "acct": "", "last4": "4499"}], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "XXXX XXXX 44XX", "k": "t8"})
    press(A, ms=1500)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=which]").count() == 1, "XXXX XXXX 44XX fits a1 and a2 (known by 4499): asked, nothing sent (%s)" % A.evaluate("() => window.__sent"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    case([["Zeta Bank", "Bank Accounts", "1122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "XXXX XXXX 44XX", "k": "m8"})
    press(A, ms=1500)
    ok(len(A.evaluate("() => window.__sent")) == 1 and A.locator("#app [data-post-ask]").count() == 0, "M5: the ledger's number without the leading zeros is the account's: posted, not asked (%s)" % A.evaluate("() => window.__sent"))
    # L1 / L5: the question quotes a middle-digit mask as printed; a new account is not labelled with its middle digits
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "XXXX XXXX 99XX", "k": "w8"})
    press(A, ms=1500)
    qw = A.evaluate("() => { const q = document.querySelector('#app [data-post-ask=which]'); return q ? {label: q.getAttribute('aria-label'), opts: [...q.querySelectorAll('option')].map(o => o.textContent)} : null; }")
    ok(qw and "XXXX XXXX 99XX" in qw["label"] and "··99" not in qw["label"] and not any("··99" in o or "··9)" in o for o in qw["opts"]) and any(o.startswith("A new bank account (Zeta Bank)") for o in qw["opts"]), "the question says the mask as printed, and the new account without ··99 (%s)" % qw)
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # M6: a refused press is resumed only where it was pressed; one that finds nothing to send says so
    A.evaluate("""() => { window.__toast8 = window.toast; window.toast = (m, o) => { window.__toasts.push(String(m)); if (o && o.actions) window.__lastActs = o.actions; return window.__toast8(m, o); };
      window.__tcRpc8 = TCloud.rpc; TCloud.rpc = async (fn) => fn === 'tally_post_cancel' ? {ok: true} : null; }""")
    def refused_then(mutate, k):
        case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": k})
        A.evaluate("""(cidA) => { window.__rel8 = null; window.__lastActs = null; CloudPost.now = null;
          window.__run8 = PostRun.run({cid: cidA, what: 'bank lines'}, (function* (){ yield new Promise(r => { window.__rel8 = r; }); })());
          CloudPost.now = {id: 'job-mv8', cid: cidA, company: 'ZZ Basics Traders', status: 'waiting', message: '', own: true}; }""", cid)
        A.evaluate(RESET); press(A, ms=600)
        refusedw = any("Open it there, or cancel that posting" in t for t in A.evaluate("() => window.__toasts"))
        A.evaluate(mutate); A.wait_for_timeout(300); A.evaluate(RESET)
        A.evaluate("() => { const a = (window.__lastActs || []).find(x => x.label === 'Cancel that posting'); if (a) a.run(); }"); A.wait_for_timeout(300)
        A.evaluate("() => { CloudPost.now = null; window.__rel8(); }"); A.wait_for_timeout(2500)
        return refusedw, A.evaluate("() => window.__sent"), A.evaluate("() => window.__toasts")
    rw, s8, t8 = refused_then("() => { const b = B(); b.stmts[0].id = 's9'; b.cur = 's9'; render(); }", "mv8a")
    ok(rw and s8 == [] and any("but something else is open now, so nothing was posted. Press Post again." in t for t in t8), "refused, then another statement opened (its lines with the same ids) and Cancel pressed: nothing posted, said so (%s | %s)" % (s8, t8))
    rw, s8, t8 = refused_then("() => { const b = B(); b.stmts[0].id = 's9'; b.cur = 's9'; b.rows.forEach(r => { r.id = 'u9' + r.id; }); render(); }", "mv8b")
    ok(rw and s8 == [] and any("but something else is open now" in t for t in t8), "refused, then another statement opened (its own line ids) and Cancel pressed: said, never silence (%s | %s)" % (s8, t8))
    rw, s8, t8 = refused_then("() => { B().rows.forEach(r => { r.state = 'attention'; }); render(); }", "mv8c")
    ok(rw and s8 == [] and any("Nothing ready to post" in t for t in t8), "refused, then nothing left to send when it goes on: said so (%s | %s)" % (s8, t8))
    rw, s8, t8 = refused_then("() => {}", "mv8d")
    ok(rw and len(s8) == 1, "control: refused, Cancel pressed on the same place: the press goes on and posts (%s | %s)" % (s8, t8))
    # L3: a payroll posting for the same client while a posting run waits is not the run's posting
    A.evaluate("""(cidA) => { window.__cp8 = {}; window.__capi8 = Cloud.api; window.__tcOn8 = TCloud.on; window.__ptf8 = TCloud.postTargetFor; TCloud.on = () => true; TCloud.postTargetFor = () => ''; CloudPost.now = null;
      TCloud.rpc = async (fn, a) => { if (fn === 'tally_post_enqueue'){ window.__cp8[a.p_id] = {id: a.p_id, client_id: a.p_client, status: 'waiting', done: 0, n: 1, company: 'ZZ Basics Traders', message: ''}; return {ok: true}; } return null; };
      Cloud.api = async (p) => { const m = /tally_post_jobs\\?.*id=eq\\.([^&]+)/.exec(p); return m && window.__cp8[m[1]] ? [JSON.parse(JSON.stringify(window.__cp8[m[1]]))] : []; };
      window.__run8 = PostRun.run({cid: cidA, what: 'bank lines'}, (function* (){ yield new Promise(r => { window.__rel8 = r; }); })());
      window.__pay8 = CloudPost.run(cidA, {company: 'ZZ Basics Traders', vouchers: [{id: 'pay8-v1', xml: ''}]}); }""", cid)
    A.wait_for_timeout(2500)
    l38 = A.evaluate("() => ({now: CloudPost.now, active: PostRun.active})")
    ok(l38["now"] is None and l38["active"] == 1, "payroll's posting for the same client while a posting run waits: not taken for the run's posting (%s)" % l38)
    A.evaluate("() => { Object.values(window.__cp8).forEach(r => { r.status = 'cancelled'; }); window.__rel8(); }"); A.wait_for_timeout(3000)
    A.evaluate("() => { TCloud.rpc = window.__tcRpc8; Cloud.api = window.__capi8; TCloud.on = window.__tcOn8; TCloud.postTargetFor = window.__ptf8; window.toast = window.__toast8; CloudPost.now = null; }")
    # L4: a bill whose answer never came is said as not confirmed by Tally yet, never "not posted"
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"k": "b8"})
    A.evaluate("(a) => { Object.keys(S.data[a].entries).forEach(k => delete S.data[a].entries[k]); }", cid); A.evaluate(BILLS.replace("vendorName: 'Alpha Consultants'", "vendorName: 'Lambda Works ' + id"), [cid, "u8A"])
    A.evaluate("""() => { Bridge.post = async (p) => { window.__log.push('post'); window.__sent.push({company: p.company, ids: p.vouchers.map(v => v.id)});
        return {ok: true, company: p.company, results: p.vouchers.map(v => ({id: v.id, ok: false, outcomeUnknown: true, message: 'No answer came from Tally for this entry'}))}; }; }""")
    A.evaluate(RESET); A.evaluate("async (id) => { await postBillsToTally({ids: ['u8A1', 'u8A2'], cid: id}); }", cid); A.wait_for_timeout(600)
    tb, bb = A.evaluate("() => window.__toasts"), A.evaluate("() => ({bad: S.billPost && S.billPost.bad, unverified: S.billPost && S.billPost.unverified})")
    ok(any("2 not confirmed by Tally yet" in t for t in tb) and not any("not posted" in t for t in tb) and bb["bad"] == 0 and bb["unverified"] == 2, "a bill with no answer: '2 not confirmed by Tally yet', not 'not posted', counted once (%s | %s)" % (tb, bb))
    A.evaluate("() => { Bridge.post = window.__fakePost; }")

    # ------------------------------------------------------------------------------------------------------------------
    # The tenth review (review 10) of 04-Dec-2026: section 42. Made-up data.
    print("42. review 10: first digits in the last 4 places of an account known by its last 4; dots at the start or end are unknown places; a plain number that is only the end is asked once; extra first digits not the ledger's; middle digits ruling another account out; the words")
    A.evaluate("async (id) => { await openCompany(id); S.tab = 'bank'; }", cid); A.wait_for_timeout(500)
    L4 = {"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": "4455"}
    # (1, 2) the reviewer's press.py cases: asked which account, nothing sent
    for accd, acct, leds, extra in [(L4, "9988776633X5", [["Zeta Bank", "Bank Accounts", ""]], []), (L4, "9X55", [["Zeta Bank", "Bank Accounts", ""]], []), (L4, "99999999X5", [["Zeta Bank", "Bank Accounts", ""]], []),
                                    (A1, "334455......", [["Zeta Bank", "Bank Accounts", "001122334455"]], []), (A1, "4455........", [["Zeta Bank", "Bank Accounts", "001122334455"]], []),
                                    (L4, "....7X224455", [["Zeta Bank", "Bank Accounts", ""], ["Zeta Two", "Bank Accounts", "998877224455"]], [{"id": "a2", "bank": "Zeta Bank", "acct": "998877224455", "last4": "4455"}])]:
        case(leds, [accd] + extra, dict({"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, **({"bank:a2": "Zeta Two"} if extra else {})), {"acct": acct, "k": "x10" + acct[-5:]})
        press(A, ms=1500)
        sent = A.evaluate("() => window.__sent"); asked = A.locator("#app [data-post-ask=which]").count() == 1
        ok(sent == [] and asked, "review 10: account %r, statement %r: asked which account, nothing sent (%s, asked %s)" % (accd["acct"] or "last 4 only", acct, sent, asked))
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (2, 3, 6) no choice yet: never confirmed by FinCom, nothing sent
    for accd, acct, led in [(A1, "......334455", "001122334455"), (A1, "334455", "001122334455"), ({"id": "a1", "bank": "Zeta Bank", "acct": "1122334455", "last4": "4455"}, "991122334455", "001122334455")]:
        case([["Zeta Bank", "Bank Accounts", led]], [accd], {"postTo": "ZZ Basics Traders"}, {"acct": acct, "k": "y10" + acct[-5:]})
        press(A, ms=1500)
        sent = A.evaluate("() => window.__sent"); ch = A.evaluate(CH, "bank:a1"); asked = A.locator("#app [data-post-ask]").count() == 1
        ok(sent == [] and asked and not (ch and ch["state"] == "confirmed"), "review 10: account %r, statement %r, no choice yet: asked, nothing confirmed by FinCom, nothing sent (%s, %s)" % (accd["acct"], acct, sent, ch))
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (6) confirmed ledger 001122334455, account kept as 1122334455, statement 991122334455: asked, nothing sent
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "1122334455", "last4": "4455"}], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "991122334455", "k": "z10"})
    press(A, ms=1500)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask]").count() == 1, "review 10: 991122334455 against the ledger's 001122334455: asked, nothing sent (%s)" % A.evaluate("() => window.__sent"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (7) middle digits rule the other account (same last 4) out: posted, no question
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1, {"id": "a2", "bank": "Zeta Bank", "acct": "009988774455", "last4": "4455"}], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "XXXX22XX4455", "k": "m10"})
    press(A, ms=1500)
    ok(len(A.evaluate("() => window.__sent")) == 1 and A.locator("#app [data-post-ask]").count() == 0, "review 10: XXXX22XX4455 with a2 009988774455 ruled out by its middle digits: posted, not asked (%s)" % A.evaluate("() => window.__sent"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (review 11, findings 1 and 2) one rule for every account: a short mask starting with a digit fits a1 (known by its last 4
    # or a stored mask) and a2 (a full number): asked, and the question offers BOTH by name and last 4; nothing sent
    for a1acct in ["", "XXXXXXXX4455"]:
        for acct in ["4X55", "44XX", "34X55", "XX55"]:
            case([["Zeta Bank", "Bank Accounts", ""], ["Omega Two", "Bank Accounts", "001122334455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": a1acct, "last4": "4455"}, {"id": "a2", "bank": "Omega Bank", "acct": "001122334455", "last4": "4455"}],
                 {"bank:a1": "Zeta Bank", "bank:a2": "Omega Two", "postTo": "ZZ Basics Traders"}, {"acct": acct, "k": "s11" + a1acct[-2:] + acct})
            press(A, ms=1500)
            sent = A.evaluate("() => window.__sent"); wv = A.evaluate(ASKV) or {}; opts = " | ".join(t for v, t in wv.get("opts", []))
            qw = A.evaluate("() => { const q = document.querySelector('#app [data-post-ask=which]'); return q ? q.getAttribute('aria-label') || '' : ''; }")
            ok(sent == [] and "Omega Bank ··4455" in opts and "Zeta Bank ··4455" in opts and "Zeta Bank ··4455" in qw and "Omega Bank ··4455" in qw,
               "review 11: a1 %r, a2 001122334455, statement %r: asked, both accounts offered and named, nothing sent (%s | %s | %r)" % (a1acct or "last 4 only", acct, sent, opts, qw))
            A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (review 11, finding 10) the confirmed ledger's number is the account's own without (or with) its leading zeros: posted
    for accd, led, acct in [(A1, "1122334455", "0011XXXX4455"), (A1, "1122334455", "00XXXXXXXX55"), ({"id": "a1", "bank": "Zeta Bank", "acct": "1122334455", "last4": "4455"}, "001122334455", "11XXXXXX55")]:
        case([["Zeta Bank", "Bank Accounts", led]], [accd], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": acct, "k": "f11" + acct[:4]})
        press(A, ms=1500)
        ok(len(A.evaluate("() => window.__sent")) == 1 and A.locator("#app [data-post-ask]").count() == 0, "review 11: account %s, ledger %s, statement %r: posted, not asked (%s)" % (accd["acct"], led, acct, A.evaluate("() => window.__sent")))
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (low 1) the question says a middle-digit mask as the line does
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "XXXX XXXX 99XX", "k": "w10"})
    press(A, ms=1500)
    qw10 = A.evaluate("() => { const q = document.querySelector('#app [data-post-ask=which]'); return q ? q.getAttribute('aria-label') || q.innerText : ''; }")
    lw10 = A.evaluate("() => bankStmtWhy(CO(), CO().bankAccounts[0], B().stmts[0])")
    ok("The digits this statement shows of its account number (XXXX XXXX 99XX) are not this bank account" in qw10 and "Which account is it?" in qw10 and lw10.startswith("The digits this statement shows of its account number (XXXX XXXX 99XX)"),
       "review 10, low 1: the question and the line say a middle-digit mask the same way (%r | %r)" % (qw10, lw10))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (low 3) Cancel that posting answered {ok: false} for a refused press: said that this Post was not sent
    A.evaluate("() => { window.__tcRpc10 = TCloud.rpc; }")
    A.evaluate(RESET); A.evaluate("async () => { TCloud.rpc = async () => ({ok: false}); await postWaitCancel({id: 'job-l10', cid: S.coId, company: 'ZZ Basics Traders'}, () => { window.__again10 = 1; }); }")
    t10 = A.evaluate("() => window.__toasts")
    # (review 13, low 6) ... and nothing posts in this tab any more (it had finished): this press goes on, said so, never
    # "press Post again when it has ended"
    # (review 14) the posting's state not known here (its row not read): never said to have finished, only what is known
    ok(any("That posting had already started or finished, so it could not be cancelled." in t for t in t10) and not any("when it has ended" in t or "had already finished" in t for t in t10) and A.evaluate("() => window.__again10") == 1, "review 13, low 6 / review 14: the cancel came too late: the press goes on, said so, never a cause not known (%s)" % t10)
    A.evaluate(RESET); A.evaluate("async () => { window.__again10 = 0; PostRun.active++; try { await postWaitCancel({id: 'job-l10b', cid: S.coId, company: 'ZZ Basics Traders'}, () => { window.__again10 = 1; }); } finally { PostRun.active--; } }")
    t10 = A.evaluate("() => window.__toasts")
    ok(any("It has already started or finished" in t and "this Post was not sent" in t and "press Post again" in t for t in t10) and not A.evaluate("() => window.__again10"), "review 10, low 3: the cancel came too late while it still runs: said that this Post was not sent (%s)" % t10)
    A.evaluate("() => { TCloud.rpc = window.__tcRpc10; }")
    # (low 5) the Post page's words: a bill not confirmed by Tally is said so, not as failed
    w5 = A.evaluate("() => { const was = Smart.go; let w = ''; Smart.go = (f, words) => { w = words; return true; }; try { S.postTabs = {}; postRunShow('zz-low5', {ok: 2, failed: [{id: 'u1', msg: 'Not confirmed by Tally yet', unread: true}], checkFailed: 0}, 'post'); } finally { Smart.go = was; } return w; }")
    ok("1 not confirmed by Tally yet" in w5 and "not posted" not in w5 and "failed" not in w5, "review 10, low 5: the Post page says an unconfirmed bill as not confirmed by Tally yet (%r)" % w5)

    print("43. review 13: one label for an account in the question's words and its options; two that would read the same told apart")
    for title, leds, accts, printed, want in [
        ("a1 full, a2 a stored head mask with no last 4", [["Zeta Bank", "Bank Accounts", "1122334455"], ["Omega Two", "Bank Accounts", ""]], [{"id": "a1", "bank": "Zeta Bank", "acct": "1122334455", "last4": "4455"}, {"id": "a2", "bank": "Omega Bank", "acct": "1122XXXXXX", "last4": ""}], "1122XXXX", ["Zeta Bank ··4455", "Omega Bank 1122XXXXXX"]),
        ("a1 last 4 only, a2 full, the same bank and last 4", [["Zeta Bank", "Bank Accounts", ""], ["Omega Two", "Bank Accounts", "001122334455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": "4455"}, {"id": "a2", "bank": "Zeta Bank", "acct": "001122334455", "last4": "4455"}], "4X55", ["Zeta Bank ··4455", "Zeta Bank 001122334455"])]:
        case(leds, accts, {"bank:a1": leds[0][0], "bank:a2": leds[1][0], "postTo": "ZZ Basics Traders"}, {"acct": printed, "k": "r13" + printed[:2]})
        press(A, ms=1800)
        av = A.evaluate(ASKV) or {"opts": []}
        words = A.evaluate("() => { const a = document.querySelector('#app [data-post-ask]'); return a ? a.innerText.replace(/\\s+/g, ' ') : ''; }")
        labels = [t for v, t in av["opts"] if v.startswith("acc:") or v == "this"]
        ok(A.evaluate("() => window.__sent") == [] and all(w in words for w in want) and all(any(w in t for t in labels) for w in want) and "··?" not in words + " ".join(labels) and "··1122" not in words + " ".join(labels) and len(set(labels)) == len(labels),
           "%s, '%s': asked; the words and the options say %s alike, never '··?' (%s | %s)" % (title, printed, want, words[:300], labels))
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    print("44. fix round 1, high 1 and 2: 'This account' never turns off the ledger number check; a short printed number another bank ledger's full number ends with is never confirmed by FinCom")
    ZC = [["Zeta Bank Cur", "Bank Accounts", "009988776655"], ["Zeta Bank Main", "Bank Accounts", "001122334455"]]
    case(ZC, [{"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": ""}, {"id": "a2", "bank": "Zeta Bank", "acct": "001122334455", "last4": "4455"}],
         {"bank:a1": "Zeta Bank Cur", "bank:a2": "Zeta Bank Main", "postTo": "ZZ Basics Traders"}, {"acct": "XXXXXXXX4455", "acctId": "a1", "k": "h1a"})
    press(A, ms=1800)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=which]").count() == 1, "high 1: first asked which account it is, nothing sent")
    if A.locator("#app [data-post-ask=which]").count():
        A.select_option("#app [data-post-ask-pick]", "this"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    w = A.evaluate("() => { const a = document.querySelector('#app [data-post-ask]'); return a ? a.getAttribute('data-post-ask') + ': ' + a.innerText.replace(/\\s+/g, ' ') : ''; }")
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "is not the number of Zeta Bank Cur" in w, "high 1: 'This account' answered: asked which ledger (the statement's number is not Zeta Bank Cur's), nothing sent (%s | %s)" % (A.evaluate("() => window.__sent"), w[:240]))
    # (fix round 2) the question that names Zeta Bank Cur as not carrying the statement's number never offers it as 'Suggested'
    sg = [t for v, t in (A.evaluate(ASKV) or {"opts": []})["opts"] if "Suggested" in t]
    ok(w.startswith("ledger:") and not any("Zeta Bank Cur" in t for t in sg), "fix round 2: that question never suggests Zeta Bank Cur, the ledger it names (%s)" % sg)
    if w.startswith("ledger:"):
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank Cur"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
        ok(A.evaluate("() => window.__sent") == [{"company": "ZZ Basics Traders", "ids": ["s1-0", "s1-1", "s1-2"]}], "high 1: the person picks that ledger for this statement: posted once (%s)" % A.evaluate("() => window.__sent"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    # (fix round 2) the same with no ledger confirmed yet: ONE ledger question, never suggesting the ledger whose number the
    # statement contradicts
    case(ZC, [{"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": ""}, {"id": "a2", "bank": "Zeta Bank", "acct": "001122334455", "last4": "4455"}],
         {"bank:a2": "Zeta Bank Main", "postTo": "ZZ Basics Traders"}, {"acct": "XXXXXXXX4455", "acctId": "a1", "k": "h1n"})
    press(A, ms=1800)
    if A.locator("#app [data-post-ask=which]").count():
        A.select_option("#app [data-post-ask-pick]", "this"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    w = A.evaluate("() => { const a = document.querySelector('#app [data-post-ask]'); return a ? a.getAttribute('data-post-ask') + ': ' + a.innerText.replace(/\\s+/g, ' ') : ''; }")
    av = A.evaluate(ASKV) or {"value": "", "opts": []}
    sg = [t for v, t in av["opts"] if "Suggested" in t]
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and not any("Zeta Bank Cur" in t for t in sg) and av["value"] != "Zeta Bank Cur", "fix round 2: no ledger confirmed yet, 'This account' answered: the ledger is asked, never with Zeta Bank Cur (009988776655) suggested for a ··4455 statement (%s | %s)" % (w[:160], sg))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    case([["Omega Bank Cur", "Bank Accounts", "22334455"], ["Zeta Bank 4455", "Bank Accounts", "001122334455"]], [{"id": "a1", "bank": "Zeta Bank", "acct": "", "last4": "4455"}],
         {"postTo": "ZZ Basics Traders"}, {"acct": "22334455", "acctId": "a1", "k": "h2a"})
    press(A, ms=1800)
    x = A.evaluate(CH, "bank:a1") or {}
    ok(A.evaluate("() => window.__sent") == [] and x.get("state") != "confirmed" and A.locator("#app [data-post-ask]").count() == 1, "high 2: printed 22334455, 'Zeta Bank 4455' is 001122334455: asked, nothing confirmed by FinCom, nothing sent (%s | %s)" % (A.evaluate("() => window.__sent"), x))
    sg = [t for v, t in (A.evaluate(ASKV) or {"opts": []})["opts"] if "Suggested" in t]
    ok(not any("Omega" in t for t in sg), "fix round 2: a Zeta account is never offered 'Suggested: Omega Bank Cur' (%s)" % sg)
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    case([["Zeta Bank", "Bank Accounts", "001122334455"], ["Zeta Two", "Bank Accounts", "009988776655"]], [A1], {"postTo": "ZZ Basics Traders"}, {"acct": "0011 2233 4455", "acctId": "a1", "k": "h2c"})
    press(A, ms=1800)
    x = A.evaluate(CH, "bank:a1") or {}
    ok(len(A.evaluate("() => window.__sent")) == 1 and x.get("value") == "Zeta Bank" and x.get("by") == "FinCom", "high 2 control: the full number, one ledger fits: FinCom confirms it and posts at once (%s)" % x)
    # (fix round 1, high 1, strict) 'This account' for a statement whose number is not the account's: the confirmed ledger's
    # Tally number (the account's own) is still laid on the printed one, so the ledger is asked; the person's pick posts once
    case([["Zeta Bank", "Bank Accounts", "001122334455"]], [A1], {"bank:a1": "Zeta Bank", "postTo": "ZZ Basics Traders"}, {"acct": "556677889900", "acctId": "a1", "k": "h1z"})
    press(A, ms=1800)
    ok(A.evaluate("() => window.__sent") == [] and A.locator("#app [data-post-ask=which]").count() == 1, "high 1 (account's own ledger): first asked which account it is, nothing sent")
    if A.locator("#app [data-post-ask=which]").count():
        A.select_option("#app [data-post-ask-pick]", "this"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
    w = A.evaluate("() => { const a = document.querySelector('#app [data-post-ask]'); return a ? a.getAttribute('data-post-ask') + ': ' + a.innerText.replace(/\\s+/g, ' ') : ''; }")
    ok(A.evaluate("() => window.__sent") == [] and w.startswith("ledger:") and "is not the number of Zeta Bank" in w, "high 1 (account's own ledger): 'This account' answered: the ledger is asked, nothing sent (%s | %s)" % (A.evaluate("() => window.__sent"), w[:240]))
    if w.startswith("ledger:"):
        # (fix round 2) a line's own Post button here: its words never say the ledger's number is not this account's (it is)
        A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
        A.evaluate("() => { window.__toasts = []; const r = B().rows.find(x => x.state === 'ready'); bankRowAct('post', r.id); }"); A.wait_for_timeout(1500)
        tz = A.evaluate("() => window.__toasts")
        ok(A.evaluate("() => window.__sent") == [] and any("is not the number of Zeta Bank" in t and "choose the ledger" in t for t in tz) and not any("not this account" in t for t in tz), "fix round 2: a line's own Post: nothing sent, the words say only that the statement's number is not the ledger's (%s)" % tz)
        press(A, ms=1800)
        ok(A.locator("#app [data-post-ask=ledger]").count() == 1, "fix round 2: Post to Tally then asks the ledger again")
    if w.startswith("ledger:"):
        A.select_option("#app [data-post-ask-pick]", "Zeta Bank"); A.locator("#app [data-post-ask-go]").click(); A.wait_for_timeout(2200)
        ok(A.evaluate("() => window.__sent") == [{"company": "ZZ Basics Traders", "ids": ["s1-0", "s1-1", "s1-2"]}], "high 1 (account's own ledger): the person picks it for this statement: posted once (%s)" % A.evaluate("() => window.__sent"))
    A.evaluate("() => { const c = document.querySelector('#app [data-post-ask-cancel]'); if (c) c.click(); }"); A.wait_for_timeout(300)
    ctx.close()
    br.close()

if errors: print("page errors:", errors[:5])
ok(not errors, "no page errors")
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
