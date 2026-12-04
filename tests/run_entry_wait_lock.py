"""+ New entry's posting is a posting run (next-fix-basics-2, review 10, finding 4). Made-up data only.
While a + New entry's posting waits in FinCom's cloud for its company to be opened in Tally, another client's Post is
refused with the waiting words and [Cancel that posting]; the cancel ends the + New posting (nothing of it sent to Tally),
the lock is freed and the other client's press goes on and posts once. Before: the lock was held for up to 30 minutes and
every other Post said "wait for it to finish", with no Cancel.
(review 11, finding 6) a + New press refused while another posting waits, then the form closed and Discarded: Cancel that
posting never posts the discarded entry, and says so in words (sections 4); the form still open but changed: nothing
posted, said as a changed entry (section 5).
(review 12, finding 3) a row's own Post and a sales invoice's Try again refused while A's posting waits, then client A
opened (and B again, the line moved back to review / the invoice put right): Cancel that posting never posts what was
captured at the press; it goes on only with what is open now for the same client, else says so (sections 6-9).
(review 13) ... and on the same statement: another statement of the same client opened meanwhile is never posted (section
10); Create Tally file is never held by another client's waiting posting, as on staging (section 11); a step that breaks
off is said once in plain words (section 12).
Run: cd tests && PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers TDSDESK_SITE=../app/dist-test python3 run_entry_wait_lock.py
(ENTRYLOCK_PORT=<port> when the default is taken)"""
import os, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("ENTRYLOCK_PORT") or 8987)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
STUBS = r"""() => {
  window.checkBankBalance = async () => null;
  window.__toasts = []; const t0 = window.toast; window.toast = (m, o) => { window.__toasts.push(String(m) + (o && o.actions ? ' [' + o.actions.map(a => a.label).join('|') + ']' : '')); if (o && o.actions) window.__acts = o.actions; try { return t0(m, o); } catch (e) {} };
  Bridge.on = () => true; Bridge.up = () => true; Bridge.refresh = async () => {};
  Bridge.call = async () => ({ok: true, vouchers: [], ledgers: []});
  window.__rows = window.__rows || {}; window.__enq = [];
  TCloud.on = () => true; TCloud.has = (id) => !!S.companies[id]; TCloud.status = async () => ({}); TCloud.postTargetFor = () => '';
  window.postToFromLink = async () => '';
  if (typeof LinkRec === "object") LinkRec.on = () => false;
  window.dupCopy = async () => { throw {code: 'cloud', message: 'not checked'}; };
  Ledgers.load = async () => ({ok: true, n: 3});
  TCloud.rpc = async (fn, a) => { if (fn === 'tally_post_enqueue'){ const ids = a.p_payload.vouchers.map(v => v.id); window.__rows[a.p_id] = {id: a.p_id, client_id: a.p_client, status: 'waiting', done: 0, n: ids.length, company: S.companies[a.p_client].name, message: '', ids}; window.__last = a.p_id; window.__enq.push({client: a.p_client, ids}); if (window.__onEnq) window.__onEnq(window.__rows[a.p_id]); return {ok: true}; }
    if (fn === 'tally_post_cancel'){ const r = window.__rows[a.p_id]; if (r && r.status === 'waiting'){ r.status = 'cancelled'; r.message = 'Cancelled before the Tally computer took it'; return {ok: true}; } return {ok: false}; }
    if (fn === 'tally_vouchers_in') return []; return null; };
  Cloud.api = async (p) => { const m = /tally_post_jobs\?.*id=eq\.([^&]+)/.exec(p); return m && window.__rows[m[1]] ? [JSON.parse(JSON.stringify(window.__rows[m[1]]))] : []; };
}"""
SETUP = r"""async ([kind, name, k]) => {
  const c = newCompany({name, gstin: ""}); c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "001122334455", last4: "4455", ledger: ""}];
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); S.tab = "bank";
  choiceConfirm(c, "postTo", name); choiceConfirm(c, "bank:a1", "Zeta Bank"); c.tallyName = name; Store.saveCompany(c);
  Object.assign(Bridge.st, {state: "up", version: "2.5.19", tallyUp: true, open: [{name, port: 9000}], allowImport: true});
  Bridge.openFor = (co) => ({name: (co && co.name) || name, port: 9000});
  const list = [["Zeta Bank", "Bank Accounts", "001122334455"], ["Sundry Receipts", "Sundry Debtors", ""], ["Office Rent", "Indirect Expenses", ""]].map(([name, group, acNo]) => ({name, group, acNo})), now = new Date().toISOString();
  Ledgers.st[c.id] = {list, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++;
  TCloud.st[c.id] = {at: Date.now(), books: {}};
  const mk = (i) => ({id: "s1-" + i, fp: "fp-" + k + "-" + i, date: "2026-09-0" + (2 + i), debit: 0, credit: 1000 + 100 * i, narr: "NEFT CR CUSTOMER " + i, dec: {name: "CUSTOMER " + i, mode: "NEFT"}, ledger: "Sundry Receipts", state: "ready", balOk: true, userSet: true});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "001122334455", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: [mk(0), mk(1), mk(2)], rules: [], wrules: [],
    ledgers: {list, importedAt: now, live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false, showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null,
    sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.__bA = S.bank; saveBank({rows: true, stmts: true});
  if (kind === "bill"){
    [0, 1, 2].forEach(i => { const e = newEntry('Manual entry'); e.id = "s1-" + i; Object.assign(e.x, {vendorName: 'Alpha Consultants ' + i, invoiceNo: 'AC/' + k + '/' + i, invoiceDate: '2026-07-0' + (1 + i), taxable: 1000 + i, total: 1000 + i});
      e.natureId = 'none'; e.partyLedger = 'Sundry Receipts'; e.expenseLedger = 'Office Rent'; e.expenseUserSet = true; S.data[c.id].entries[e.id] = e; approve(e); Store.saveEntry(c.id, e); });
    refreshStats(c.id);
  }
  if (kind === "sales"){
    S.sales = {cid: c.id, list: [0, 1, 2].map(i => ({id: "s1-" + i, status: 'ready', x: {date: '2026-09-1' + i, number: 'INV-' + k + '-' + i, customerName: 'Alpha Buyers', customerGstin: '', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}})),
      cfg: {}, sel: new Set(), sticky: new Set(), undo: null, filter: 'all', q: '', hist: {}};
    window.__sv = S.sales;
    window.salesCheckSafe = async () => {}; window.mapInvoice = (v) => v; window.salesVoucherXml = (v) => '<VOUCHER VCHTYPE="Sales"><DATE>2026091' + v.id.slice(-1) + '</DATE>' + v.x.number + '</VOUCHER>';
    window.syncLedgersFromTally = async () => true;
  }
  window.__cid = c.id; render(); return c.id; }"""
OPENB = r"""async () => { const c = newCompany({name: "ZZ Bee Traders", gstin: ""}); c.bankAccounts = [{id: "b1", bank: "Omega Bank", acct: "998877665544", last4: "5544", ledger: ""}];
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; Store.saveCompany(c);
  await openCompany(c.id); S.tab = 'bank'; choiceConfirm(c, 'postTo', 'ZZ Bee Traders'); choiceConfirm(c, 'bank:b1', 'Omega Bank'); c.tallyName = 'ZZ Bee Traders'; Store.saveCompany(c);
  const list = [{name: "Omega Bank", group: "Bank Accounts", acNo: "998877665544"}, {name: "B Receipts", group: "Sundry Debtors", acNo: ""}], now = new Date().toISOString();
  Ledgers.st[c.id] = {list, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++; TCloud.st[c.id] = {at: Date.now(), books: {}};
  const mk = (i) => ({id: "s1-" + i, fp: "fp-bee-" + i, date: "2026-09-0" + (2 + i), debit: 0, credit: 500 + i, narr: "NEFT CR B " + i, dec: {name: "B " + i, mode: "NEFT"}, ledger: "B Receipts", state: "ready", balOk: true, userSet: true});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "b1", bank: "Omega Bank", acct: "998877665544", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: [mk(0), mk(1)], rules: [], wrules: [],
    ledgers: {list, importedAt: now, live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false, showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null,
    sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.__bB = S.bank; window.__cB = c.id; render(); return c.id; }"""
CLICK = "() => { const a = window.__acts; window.__acts = null; if (!a) return 'no action'; a[0].run(); return a[0].label; }"
ANSB = "() => { Object.keys(window.__rows).filter(k => window.__rows[k].client_id === window.__cB).forEach(k => { const r = window.__rows[k]; if (r.status === 'waiting') { r.status = 'done'; r.done = r.n; r.results = r.ids.map((id, i) => ({id, ok: true, byReply: true, created: 1, vchId: '8' + i})); } }); }"
PRESSB = "() => { window.__acts = null; Promise.resolve(postBankToTally()).then(() => { window.__doneB = (window.__doneB || 0) + 1; }, (e) => { window.__doneB = 'threw ' + (e && e.message || e); }); }"
ENTRY_OPEN = r"""() => { window.tallyPostSign = () => ({on: true}); TLight.st = Object.assign(TLight.st || {}, {cos: [{company: 'ZZ Ay Traders', client_id: S.coId, gstin: ''}], loaded: true}); if (typeof LinkRec === 'object') LinkRec.ready = () => false; S.nlEntry = {type: 'Payment', cid: S.coId}; render(); }"""
STK = r"""() => { const n = (s) => String(s || '').replace(/\s+/g, ' ').slice(0, 200), mine = Object.values(window.__rows).filter(r => r.client_id === window.__cid);
  return {B: window.__bB ? window.__bB.rows.map(r => r.state) : null, enqA: window.__enq.filter(e => e.client === window.__cid).length, enqB: window.__enq.filter(e => e.client === window.__cB).length,
    jobsA: mine.map(r => r.status), busy: PostRun.busy(), active: PostRun.active, cpNow: CloudPost.now ? [CloudPost.now.cid === window.__cid ? 'A' : 'other', CloudPost.now.status, CloudPost.now.own] : null,
    acts: window.__acts ? window.__acts.map(a => a.label) : null, toasts: window.__toasts.slice(-6).map(n)}; }"""
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1366, "height": 768})
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(600)
    pg.evaluate("() => Promise.all(['bankdecide', 'invoice', 'notintally'].map(k => window.loadPart(k).catch(() => null)))")
    pg.evaluate(STUBS)
    pg.evaluate(SETUP, ["bank", "ZZ Ay Traders", "elk"]); pg.wait_for_timeout(400)
    pg.evaluate(ENTRY_OPEN); pg.wait_for_timeout(1800)
    print("1. a + New payment for client A, posted: its posting waits in FinCom's cloud for the company")
    ok(pg.locator("[data-nl-entry]").count() == 1, "the + New form is open")
    pg.fill('[data-nle-in="a"]', "Zeta Bank"); pg.fill('[data-nle-in="b"]', "Office Rent"); pg.fill('[data-nle-amt]', "5000"); pg.fill('[data-nle-narr]', "Made-up rent"); pg.wait_for_timeout(400)
    if pg.locator("[data-nle-swap-yes]").count(): pg.locator("[data-nle-swap-yes]").click(); pg.wait_for_timeout(300)
    pg.locator("[data-nle-post]").click(); pg.wait_for_timeout(1500)
    if pg.locator("[data-nl-entry] [data-post-ask-go]").count(): pg.locator("[data-nl-entry] [data-post-ask-go]").click(); pg.wait_for_timeout(1500)
    pg.wait_for_timeout(2500)
    w = pg.evaluate(STK)
    ok(w["enqA"] == 1 and w["jobsA"] == ["waiting"] and w["busy"], "the entry is queued once and waits; one posting at a time (%s)" % w)
    ok(w["active"] == 1 and w["cpNow"] and w["cpNow"][0] == "A" and w["cpNow"][1] == "waiting" and w["cpNow"][2], "it is a posting run, and the tab knows the posting it waits on (%s)" % w)
    print("2. client B's Post meanwhile: refused with the waiting words and Cancel that posting")
    pg.evaluate(OPENB); pg.wait_for_timeout(600); pg.evaluate(PRESSB); pg.wait_for_timeout(1000)
    r = pg.evaluate(STK)
    said = [t for t in r["toasts"] if "is waiting for ZZ Ay Traders to be opened in Tally" in t]
    ok(said and "[Cancel that posting]" in said[-1] and "A posting for ZZ Ay Traders" in said[-1], "B's press is refused: 'A posting for ZZ Ay Traders is waiting for ZZ Ay Traders to be opened in Tally…' with Cancel that posting (%s)" % r["toasts"])
    ok(r["enqB"] == 0 and not any("wait for it to finish" in t for t in r["toasts"]), "nothing of B sent; never 'wait for it to finish' without a way out (%s)" % r)
    print("3. Cancel that posting: the + New posting ends, nothing of it sent; B's press goes on and posts once")
    ok(pg.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed")
    pg.wait_for_timeout(9000)
    c = pg.evaluate(STK)
    ok(c["jobsA"] == ["cancelled"] and any("Cancelled; nothing of it was sent to Tally." in t for t in c["toasts"]), "the + New posting cancelled, said in words (%s)" % c)
    ok(c["enqB"] == 1 and c["enqA"] == 1, "B's press went on by itself: B queued once, the entry not sent again (%s)" % c)
    pg.evaluate(ANSB); pg.wait_for_timeout(6000)
    e = pg.evaluate(STK)
    ok(e["B"] == ["sent", "sent"] and e["enqB"] == 1 and not e["busy"] and e["active"] == 0 and e["cpNow"] is None, "B posted once; the lock is free (%s)" % e)
    ok(not any("[object Object]" in t for t in e["toasts"]), "no raw object in any message (%s)" % e["toasts"])
    br.close()

    # (review 11, finding 6) the real + New form in the new look: B's press refused while A's bank posting waits
    ENTRY_OPEN_B = r"""async () => { const c = S.companies[window.__cB]; c.tallyName = 'ZZ Bee Traders'; const list = [{name: "Omega Bank", group: "Bank Accounts", acNo: "998877665544"}, {name: "B Receipts", group: "Sundry Debtors", acNo: ""}, {name: "B Rent", group: "Indirect Expenses", acNo: ""}], now = new Date().toISOString();
      Ledgers.st[c.id] = {list, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++;
      window.tallyPostSign = () => ({on: true}); TLight.st = Object.assign(TLight.st || {}, {cos: [{company: 'ZZ Ay Traders', client_id: window.__cid, gstin: ''}, {company: 'ZZ Bee Traders', client_id: c.id, gstin: ''}], loaded: true}); if (typeof LinkRec === 'object') LinkRec.ready = () => false; S.nlEntry = {type: 'Payment', cid: c.id}; render(); }"""
    JB = "() => ({jobsB: Object.values(window.__rows).filter(r => r.client_id === window.__cB).map(r => r.status), enqB: window.__enq.filter(e => e.client === window.__cB).length, busy: PostRun.busy(), toasts: window.__toasts.slice(-5), form: document.querySelectorAll('[data-nl-entry]').length, ask: !!(typeof Ask === 'object' && Ask && Ask.now)})"
    def refused_entry(case):
        b2 = p.chromium.launch(); c2 = b2.new_context(viewport={"width": 1366, "height": 768})
        c2.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
        g = c2.new_page(); g.on("pageerror", lambda e: errors.append(str(e)[:200]))
        g.goto("http://localhost:%d/" % PORT); g.wait_for_timeout(2500); g.evaluate(READY); g.wait_for_timeout(600)
        g.evaluate("() => Promise.all(['bankdecide', 'invoice', 'notintally'].map(k => window.loadPart(k).catch(() => null)))")
        g.evaluate(STUBS); g.evaluate(SETUP, ["bank", "ZZ Ay Traders", "elk" + case]); g.wait_for_timeout(400)
        g.evaluate("() => { Promise.resolve(postBankToTally()).catch(() => {}); }"); g.wait_for_timeout(3500)
        g.evaluate(OPENB); g.wait_for_timeout(600); g.evaluate(ENTRY_OPEN_B); g.wait_for_timeout(1800)
        g.fill('[data-nle-in="a"]', "Omega Bank"); g.fill('[data-nle-in="b"]', "B Rent"); g.fill('[data-nle-amt]', "5000"); g.fill('[data-nle-narr]', "Made-up rent"); g.wait_for_timeout(400)
        if g.locator("[data-nle-swap-yes]").count(): g.locator("[data-nle-swap-yes]").click(); g.wait_for_timeout(300)
        g.locator("[data-nle-post]").click(); g.wait_for_timeout(1500)
        if g.locator("[data-nl-entry] [data-post-ask-go]").count(): g.locator("[data-nl-entry] [data-post-ask-go]").click(); g.wait_for_timeout(1500)
        return b2, g, g.evaluate(JB)
    print("4. review 11, finding 6: a + New entry refused, then closed and Discarded: Cancel that posting never posts it")
    b2, g, r0 = refused_entry("closed")
    ok(r0["enqB"] == 0 and any("Cancel that posting" in t for t in r0["toasts"]), "B's + New press refused with Cancel that posting, nothing of B sent (%s)" % r0)
    g.locator("[data-nl-entry] button[aria-label=Close]").click(); g.wait_for_timeout(800)
    cf = g.evaluate("() => { const b = document.getElementById('confirmBox'); return b && getComputedStyle(b).display !== 'none' ? b.innerText : null; }")
    if cf: g.locator("#confirmBox button", has_text="Discard").click(); g.wait_for_timeout(800)
    ok(bool(cf) and "Discard this entry?" in cf and g.locator("[data-nl-entry]").count() == 0, "the real 'Discard this entry?' box, Discard pressed, the form gone (%r)" % cf)
    ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed after the discard")
    g.wait_for_timeout(9000); r1 = g.evaluate(JB)
    ok(r1["enqB"] == 0 and r1["jobsB"] == [], "the discarded entry is never queued or posted (%s)" % r1)
    ok(any("Cancelled; nothing of it was sent to Tally." in t for t in r1["toasts"]) and any("was closed" in t and "nothing of it was posted" in t and "ZZ Bee Traders" in t for t in r1["toasts"]), "said in words: the waiting posting cancelled, and the closed entry of ZZ Bee Traders not posted (%s)" % r1["toasts"])
    ok(not r1["busy"] and not r1["ask"], "the lock is free and no question is left over (%s)" % r1)
    b2.close()
    print("5. review 11, low 8: the same form still open but changed: nothing posted, said as a changed entry")
    b2, g, r0 = refused_entry("edited")
    g.fill('[data-nle-amt]', "7000"); g.wait_for_timeout(500)
    ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed after the change")
    g.wait_for_timeout(9000); r1 = g.evaluate(JB)
    ok(r1["enqB"] == 0 and any("The entry was changed after Post was pressed, so nothing was posted. Press Post again." in t for t in r1["toasts"]), "nothing posted; 'The entry was changed after Post was pressed…' (%s)" % r1)
    b2.close()

    print("5b. review 12, low 5: a + New entry refused, closed and Discarded, then + New opened again (a new form): said as closed")
    b2, g, r0 = refused_entry("reopen")
    g.locator("[data-nl-entry] button[aria-label=Close]").click(); g.wait_for_timeout(800)
    if g.evaluate("() => { const b = document.getElementById('confirmBox'); return !!(b && getComputedStyle(b).display !== 'none'); }"): g.locator("#confirmBox button", has_text="Discard").click(); g.wait_for_timeout(800)
    g.evaluate("() => { S.nlEntry = {type: 'Payment', cid: window.__cB, at: Date.now()}; render(); }"); g.wait_for_timeout(1500)
    ok(g.locator("[data-nl-entry]").count() == 1, "a new + New form is open")
    ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed")
    g.wait_for_timeout(9000); r1 = g.evaluate(JB)
    ok(r1["enqB"] == 0 and any("was closed" in t and "ZZ Bee Traders" in t for t in r1["toasts"]) and not any("was changed" in t for t in r1["toasts"]), "nothing posted; said as the closed entry, never as changed (%s)" % r1)
    b2.close()
    # (review 12, finding 3) a row's own Post / a sales Try again refused while A's posting waits: the press never goes on
    # with what was captured at the press; it goes on only with what is open now, for the same client and statement
    ST3 = "() => ({enqB: window.__enq.filter(e => e.client === window.__cB).map(e => e.ids), bpost: (window.__bpost || []).length, jobsA: Object.values(window.__rows).filter(r => r.client_id === window.__cid).map(r => r.status), rows: (S.bank && S.bank.cid === window.__cB) ? S.bank.rows.map(r => r.id + ':' + r.state) : null, sales: (S.sales && S.sales.cid === window.__cB) ? S.sales.list.map(v => v.id + ':' + v.status + (v.refused ? ':refused' : '')) : null, busy: PostRun.busy(), toasts: window.__toasts.slice(-6)})"
    SALESB = r"""async () => { const c = S.companies[window.__cB];
      const list = [0, 1].map(i => ({id: "v" + i, status: i ? 'ready' : 'review', refused: i ? undefined : {at: new Date().toISOString(), single: false}, postError: i ? '' : 'Tally refused the batch', x: {date: '2026-09-1' + i, number: 'INV-B-' + i, customerName: 'Alpha Buyers', customerGstin: '', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}}));
      await BankDB.set('sales:' + c.id, list); S.tab = 'sales'; await loadSales(c.id);
      window.__sv = S.sales; window.salesCheckSafe = async () => {}; window.mapInvoice = (v) => v; window.mastersFor = () => [];
      window.salesVoucherXml = (v) => '<VOUCHER VCHTYPE="Sales">' + v.x.number + '</VOUCHER>';
      window.__bpost = []; Bridge.post = async (j) => { window.__bpost.push(j); return {results: j.vouchers.map(v => ({id: v.id, ok: true, created: 1, verified: true, company: 'ZZ Bee Traders', vchId: '9'}))}; };
      render(); return S.sales.list.length; }"""
    def a_waits(tag):
        b3 = p.chromium.launch(); c3 = b3.new_context(viewport={"width": 1366, "height": 768})
        c3.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
        g = c3.new_page(); g.on("pageerror", lambda e: errors.append(str(e)[:200]))
        g.goto("http://localhost:%d/" % PORT); g.wait_for_timeout(2500); g.evaluate(READY); g.wait_for_timeout(600)
        g.evaluate("() => Promise.all(['bankdecide', 'invoice', 'notintally'].map(k => window.loadPart(k).catch(() => null)))")
        g.evaluate(STUBS); g.evaluate(SETUP, ["bank", "ZZ Ay Traders", "rw" + tag]); g.wait_for_timeout(400)
        g.evaluate("() => { Promise.resolve(postBankToTally()).catch(() => {}); }"); g.wait_for_timeout(3500)
        g.evaluate(OPENB); g.wait_for_timeout(300); g.evaluate("() => { saveBank({rows: true, stmts: true}); }"); g.wait_for_timeout(800)
        return b3, g
    def visit(g, back, tab):
        g.evaluate("async () => { await openCompany(window.__cid); S.tab = 'bank'; render(); }"); g.wait_for_timeout(1500)
        if back:
            g.evaluate("async ([t]) => { await openCompany(window.__cB); S.tab = t; if (t === 'sales') await loadSales(window.__cB); render(); }", [tab]); g.wait_for_timeout(2500)
    print("6. review 12, finding 3: a row's own Post refused; client A opened and B again; the line moved back to review; Cancel that posting")
    b3, g = a_waits("switch")
    g.evaluate("() => { window.__acts = null; bankRowAct('post', 's1-0'); }"); g.wait_for_timeout(1200)
    r0 = g.evaluate(ST3)
    ok(r0["enqB"] == [] and any("Cancel that posting" in t for t in r0["toasts"]), "the row's Post is refused with Cancel that posting, nothing of B sent (%s)" % r0)
    g.evaluate("() => { window.__keep = window.__acts; }")
    visit(g, True, "bank")
    g.evaluate("() => { bankRowAct('unready', 's1-0'); saveBank({rows: true}); render(); }"); g.wait_for_timeout(800)
    r1 = g.evaluate(ST3)
    ok(r1["rows"] and r1["rows"][0] == "s1-0:suggested", "the line is back under review on screen (%s)" % r1["rows"])
    g.evaluate("() => { window.__acts = window.__keep; }"); ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed")
    g.wait_for_timeout(10000); r2 = g.evaluate(ST3)
    ok(r2["jobsA"] == ["cancelled"] and r2["enqB"] == [], "A cancelled; the line moved back to review is never sent (%s)" % r2)
    ok(any("Nothing to post" in t or "nothing was posted" in t or "Nothing ready" in t for t in r2["toasts"]) and r2["rows"][0] == "s1-0:suggested" and not r2["busy"], "said in plain words, the line stays under review, the lock is free (%s)" % r2)
    b3.close()
    print("7. review 12, finding 3 / low 3: the same, but the person stays on client A: nothing of B posted, said for B")
    b3, g = a_waits("stay")
    g.evaluate("() => { window.__acts = null; bankRowAct('post', 's1-0'); }"); g.wait_for_timeout(1200)
    g.evaluate("() => { window.__keep = window.__acts; }"); visit(g, False, "bank")
    g.evaluate("() => { window.__acts = window.__keep; }"); ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed on client A")
    g.wait_for_timeout(10000); r2 = g.evaluate(ST3)
    ok(r2["enqB"] == [] and any("Post was pressed for ZZ Bee Traders, but ZZ Ay Traders is open now, so nothing was posted. Press Post again." in t for t in r2["toasts"]), "nothing of B sent; 'Post was pressed for ZZ Bee Traders, but ZZ Ay Traders is open now…' (%s)" % r2)
    b3.close()
    print("8. review 12, finding 3: a sales invoice's Try again refused; client A opened and B again; the invoice put right meanwhile; Cancel that posting")
    b3, g = a_waits("sales")
    ok(g.evaluate(SALESB) == 2, "client B's sales list is open")
    g.evaluate("() => { window.__acts = null; salesPostOneByOne(['v0']); }"); g.wait_for_timeout(1200)
    r0 = g.evaluate(ST3)
    ok(r0["bpost"] == 0 and any("Cancel that posting" in t for t in r0["toasts"]), "Try again is refused with Cancel that posting, nothing sent (%s)" % r0)
    g.evaluate("() => { window.__keep = window.__acts; }"); visit(g, True, "sales")
    g.evaluate("() => { const v = S.sales.list.find(x => x.id === 'v0'); delete v.refused; v.postError = ''; saveSales(); render(); }"); g.wait_for_timeout(600)
    g.evaluate("() => { window.__acts = window.__keep; }"); ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed")
    g.wait_for_timeout(10000); r2 = g.evaluate(ST3)
    ok(r2["bpost"] == 0 and r2["jobsA"] == ["cancelled"] and any("not waiting to be tried again" in t for t in r2["toasts"]) and not r2["busy"], "nothing sent for the invoice put right, said in words (%s)" % r2)
    b3.close()
    print("9. review 12, finding 3: the sales Try again refused, the person stays on client A")
    b3, g = a_waits("salesstay")
    g.evaluate(SALESB); g.evaluate("() => { window.__acts = null; salesPostOneByOne(['v0']); }"); g.wait_for_timeout(1200)
    g.evaluate("() => { window.__keep = window.__acts; }"); visit(g, False, "sales")
    g.evaluate("() => { window.__acts = window.__keep; }"); ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed on client A")
    g.wait_for_timeout(10000); r2 = g.evaluate(ST3)
    ok(r2["bpost"] == 0 and any("Post was pressed for ZZ Bee Traders, but ZZ Ay Traders is open now, so nothing was posted. Press Post again." in t for t in r2["toasts"]), "nothing of B sent, said for B (%s)" % r2)
    b3.close()
    # (review 13, finding 7) the statement is kept as a plain value at the press: a refused press of B's statement s1 never
    # goes on on another statement of B opened meanwhile (openStatement changes the open bank's cur in place)
    S2 = r"""async (same) => { const b = S.bank, mk = (i) => ({id: (same ? "s1-" : "s2-") + i, fp: "fp-oct-" + i, date: "2026-10-0" + (2 + i), debit: 0, credit: 700 + i, narr: "NEFT CR OCT " + i, dec: {name: "OCT " + i, mode: "NEFT"}, ledger: "B Receipts", state: "ready", balOk: true, userSet: true});
      b.stmts.push({id: "s2", acctId: "b1", bank: "Omega Bank", acct: "998877665544", from: "2026-10-01", to: "2026-10-31", n: 2});
      await BankDB.set("stmt:" + b.cid + ":s2", [mk(0), mk(1)]); saveBank({rows: true, stmts: true}); render(); }"""
    OTHER = "Post was pressed for ZZ Bee Traders, but something else is open now, so nothing was posted. Press Post again."
    for nm, start, same in [("the row's own Post", "() => { window.__acts = null; bankRowAct('post', 's1-0'); }", False), ("the row's own Post, the other statement holding a line of the same id", "() => { window.__acts = null; bankRowAct('post', 's1-0'); }", True), ("Post with no lines named (the bankPost act)", PRESSB, False)]:
        print("10. review 13, finding 7: %s refused; B's other statement opened; Cancel that posting" % nm)
        b3, g = a_waits("st" + str(len(nm)) + str(same))
        g.evaluate(S2, same); g.wait_for_timeout(600)
        g.evaluate(start); g.wait_for_timeout(1200)
        g.evaluate("() => { window.__keep = window.__acts; }")
        g.evaluate("async () => { await openStatement('s2'); render(); }"); g.wait_for_timeout(1200)
        g.evaluate("() => { window.__acts = window.__keep; }"); ok(g.evaluate(CLICK) == "Cancel that posting", "Cancel that posting pressed")
        g.wait_for_timeout(10000); r2 = g.evaluate(ST3)
        ok(r2["enqB"] == [] and r2["jobsA"] == ["cancelled"] and any(OTHER in t for t in r2["toasts"]) and all(x.endswith(":ready") for x in r2["rows"]) and not r2["busy"], "nothing of either statement sent; 'Post was pressed for ZZ Bee Traders, but something else is open now…' (%s)" % r2)
        b3.close()
    print("11. review 13, finding 8: Create Tally file on client B while A's posting waits: made at once, as on staging (a file sends nothing to Tally)")
    b3, g = a_waits("file")
    g.evaluate("() => { window.__file = null; window.__toasts = []; window.saveFile = async (n, blob) => { window.__file = {n, text: await blob.text()}; return true; }; window.__xr = 'pending'; Promise.resolve(exportBankXml(['s1-0', 's1-1'])).then(x => { window.__xr = JSON.stringify(x === undefined ? null : x); }, e => { window.__xr = 'threw ' + (e && e.message || e); }); }")
    g.wait_for_timeout(2500)
    r = g.evaluate("() => ({xr: window.__xr, file: window.__file ? (window.__file.text.match(/<VOUCHER /g) || []).length : null, rows: window.__bB.rows.map(r => r.id + ':' + r.state), toasts: window.__toasts.slice(-3), jobsA: Object.values(window.__rows).filter(r => r.client_id === window.__cid).map(r => r.status), busy: PostRun.busy(), enqB: window.__enq.filter(e => e.client === window.__cB).length})")
    ok(r["xr"] == "null" and r["file"] == 2 and r["rows"] == ["s1-0:sent", "s1-1:sent"] and not any("Cancel that posting" in t for t in r["toasts"]) and r["enqB"] == 0, "B's 2 lines in the file and marked so, no hold, nothing sent to Tally (%s)" % r)
    ok(r["jobsA"] == ["waiting"] and r["busy"], "A's posting still waits, untouched (%s)" % r)
    b3.close()
    print("12. review 13, low 6: a step of a posting that breaks off says so in plain words and leaves nothing busy")
    b3 = p.chromium.launch(); c3 = b3.new_context(viewport={"width": 1366, "height": 768}); g = c3.new_page(); g.on("pageerror", lambda e: errors.append(str(e)[:200]))
    g.goto("http://localhost:%d/" % PORT); g.wait_for_timeout(2500); g.evaluate(READY); g.wait_for_timeout(600)
    g.evaluate("() => Promise.all(['bankdecide', 'invoice', 'notintally'].map(k => window.loadPart(k).catch(() => null)))")
    g.evaluate(STUBS); g.evaluate(SETUP, ["bank", "ZZ Ay Traders", "exc"]); g.wait_for_timeout(400)
    g.evaluate("() => { window.bankGoneAsk = () => { throw new Error('boom in a step'); }; window.__toasts = []; window.__done = false; Promise.resolve(postBankToTally()).then(() => { window.__done = 'ended'; }, (e) => { window.__done = 'threw'; }); }")
    g.wait_for_timeout(4000)
    r = g.evaluate("() => ({done: window.__done, busy: PostRun.busy(), bbusy: window.__bA.busy || '', enq: window.__enq.length, toasts: window.__toasts.slice(-3), rows: window.__bA.rows.map(r => r.state)})")
    ok(r["done"] and not r["busy"] and not r["bbusy"] and r["enq"] == 0 and sum("Posting stopped" in t and "Press Post again" in t for t in r["toasts"]) == 1 and r["rows"] == ["ready"] * 3, "said once ('Posting stopped… Press Post again'), nothing sent, the lines Ready, nothing busy (%s)" % r)
    b3.close()
srv.shutdown()
if errors: print("page errors:", errors[:5])
ok(not errors, "no page errors")
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
