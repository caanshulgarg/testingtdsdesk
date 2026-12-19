"""python3 run_bank_press_handover.py - a press of Post on the Bank page sends its lines (the live case of 19-Dec-2026: every
press said "A posting is going on (<client>): wait for it to finish" and nothing was sent, after a reload too).
Cause: pressPost handed its run over (PostRun.handed) only while the run's first call ran synchronously, but the credit
cards' wrapper of postBankToTally (src/js/96-bank-card.js) waits first (cardPairHeal), so the real run reached
PostRun.run a microtask later, saw the press as busy and refused itself. Checked through the real buttons, with that
wrapper in place: Post of the selected lines sends them, and a second press (Post to Tally) sends the rest.
Then a posting that stopped answering (a step that never comes back) is let go: after 2 minutes with no progress the
refusal offers Post anyway, which goes on only when FinCom's cloud has no posting for the client; after 10 minutes the
press goes on by itself (the same check); a press whose company step never answers ends after a minute, said, nothing
left busy.
Made-up lines only. Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_press_handover.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BPH_PORT") or 8384)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

SETUP = r"""async () => {
  const G = "Zeta Test Traders", BANK = "Zeta Bank", PAY = "Sundry Payments";
  const c = newCompany({name: G}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: BANK, acct: "0001", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const rows = Array.from({length: 6}, (_, i) => ({id: "s1-" + i, fp: "fp-s1-" + i, date: "2026-08-" + String(4 + i).padStart(2, "0"), debit: 1000 + 11 * i, credit: 0,
    narr: "NEFT PARTY " + i, dec: {name: "PARTY " + i, mode: "NEFT"}, ledger: PAY, state: "ready", balOk: true, userSet: true}));
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: BANK, acct: "0001", from: "2026-08-01", to: "2026-08-31"}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: PAY, group: "Sundry Creditors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.ensureTallyCompany = async () => G; window.dupCopy = async () => null; window.postReconcile = () => 0; window.bankSentHeal = async () => ({n: 0, rows: []});
  Object.assign(Bridge.st, {state: "up", version: "2.5.36", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true;
  window.__sent = []; window.__toasts = [];
  const t0 = window.toast; window.toast = function (m){ window.__toasts.push(String(m)); return t0.apply(this, arguments); };
  Bridge.post = async (p) => { const ids = p.vouchers.map(v => v.id); window.__sent.push(ids);
    return {ok: true, company: G, results: ids.map(id => ({id, ok: true, verified: true, guid: "g-" + id, vchNumber: "V" + id}))}; };
  render(); return true; }"""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })")
    E = pg.evaluate
    def wait(f, ms=20000):
        try: pg.wait_for_function(f, timeout=ms)
        except Exception: pass
    E(SETUP)
    pg.wait_for_selector("#app [data-bank-post]", timeout=30000)
    pg.wait_for_function("() => typeof postBankToTally === 'function' && typeof cardPairHeal === 'function' && typeof cardInstall === 'function'", timeout=30000)
    ok(True, "the credit cards' wrapper of postBankToTally (it waits first) is in place")
    # the first press: two lines selected, Post of the selected
    E("() => { const b = B(); b.sel.add('s1-0'); b.sel.add('s1-1'); render(); }")
    pg.click("#app [data-bank-bulk-post]")
    wait("() => window.__sent.length >= 1 && !B().busy && !PostRun.busy()")
    sent = E("window.__sent"); toasts = E("window.__toasts")
    ok(sent == [["s1-0", "s1-1"]], "Post of the 2 selected sends them, in one request (%s)" % sent)
    ok(not any("A posting is going on" in t for t in toasts), "never refused as 'a posting is going on' (%s)" % toasts)
    # the second press: Post to Tally, the rest
    pg.wait_for_timeout(300)
    pg.click("#app [data-bank-post]")
    wait("() => window.__sent.length >= 2 && !B().busy && !PostRun.busy()")
    sent = E("window.__sent"); st = E("Object.fromEntries(B().rows.map(r => [r.id, r.state]))")
    ok(len(sent) == 2 and sent[1] == ["s1-2", "s1-3", "s1-4", "s1-5"], "a second press sends the other 4 (%s)" % sent[1:])
    ok(all(v == "sent" for v in st.values()), "all 6 lines posted (%s)" % st)
    ok(E("() => !PostRun.busy() && !PostRun.handed && !PostRun.press && PostRun.active === 0"), "nothing left busy or handed over after the presses")
    # a posting that stopped answering: a run whose step never comes back, no progress for 3 minutes
    MORE = """(ids) => { const b = B(); ids.forEach((i) => b.rows.push({id: 's1-' + i, fp: 'fp-s1-' + i, date: '2026-08-2' + (i % 10), debit: 2000 + i, credit: 0, narr: 'NEFT PARTY ' + i,
      dec: {name: 'PARTY ' + i, mode: 'NEFT'}, ledger: 'Sundry Payments', state: 'ready', balOk: true, userSet: true})); render(); }"""
    STUCK = """(ago) => { PostRun.run({cid: CO().id, b: B(), sid: B().cur, what: 'bank lines'}, (function* (){ yield new Promise(() => {}); })()); PostRun.seen = Date.now() - ago * 60000; window.__toasts = []; }"""
    CLOUD = """(job) => { window.__api = []; const on0 = TCloud.on; TCloud.on = () => true;
      Cloud.api = async (path) => { window.__api.push(path); TCloud.on = on0; return job ? [{id: 'j-made-up'}] : []; }; }"""
    E(MORE, [6, 7]); E(STUCK, 3); pg.wait_for_timeout(300)
    pg.click("#app [data-bank-post]"); pg.wait_for_timeout(800)
    t = E("window.__toasts"); anyway = pg.locator("#toast button", has_text="Post anyway")
    ok(len(E("window.__sent")) == 2 and any("no progress for 3 minutes" in x for x in t) and anyway.count() == 1, "a run with no progress for 3 minutes: the press refused, saying so, with Post anyway (%s)" % t)
    # Post anyway while FinCom's cloud has a posting for the client: nothing let go
    E(CLOUD, True); anyway.first.click(); pg.wait_for_timeout(800)
    ok(E("() => PostRun.busy()") and len(E("window.__sent")) == 2 and any("cloud has a posting going on" in x for x in E("window.__toasts")) and "client_id=eq." in (E("window.__api") or [""])[0],
       "Post anyway, the cloud has a posting for the client: nothing let go, said (%s)" % E("window.__api"))
    # none in the cloud: let go, and the press goes on
    pg.click("#app [data-bank-post]"); pg.wait_for_timeout(500)
    E(CLOUD, False); pg.locator("#toast button", has_text="Post anyway").first.click()
    wait("() => window.__sent.length >= 3 && !B().busy && !PostRun.busy()")
    sent = E("window.__sent")
    ok(len(sent) == 3 and sent[2] == ["s1-6", "s1-7"], "Post anyway, no posting in the cloud: the stopped one let go, the press posts its 2 lines (%s)" % sent[2:])
    ok(E("() => !PostRun.busy() && PostRun.active === 0 && !PostRun.press"), "nothing left busy after it")
    # no progress for 11 minutes: the press goes on by itself, once the cloud has none
    E(MORE, [8]); E(STUCK, 11); E(CLOUD, False)
    pg.click("#app [data-bank-post]")
    wait("() => window.__sent.length >= 4 && !B().busy && !PostRun.busy()")
    sent = E("window.__sent")
    ok(len(sent) == 4 and sent[3] == ["s1-8"] and len(E("window.__api")) == 1, "no progress for 11 minutes: the cloud asked, the press posts by itself (%s)" % sent[3:])
    # a press whose company step never answers: said after a minute, nothing posted, nothing left busy, the next press posts
    E(MORE, [9]); E("() => { window.__ptl = postToFromLink; window.postToFromLink = () => new Promise(() => {}); window.__toasts = []; }")
    pg.click("#app [data-bank-post]")
    wait("() => window.__toasts.some((t) => /could not settle/.test(t))", 75000)
    ok(any("could not settle the Tally company" in x for x in E("window.__toasts")) and len(E("window.__sent")) == 4 and E("() => !PostRun.busy() && !B().busy"),
       "the company step not answering: after a minute said, nothing posted, nothing left busy (%s)" % E("window.__toasts")[-1:])
    E("() => { window.postToFromLink = window.__ptl; }"); pg.click("#app [data-bank-post]")
    wait("() => window.__sent.length >= 5 && !B().busy && !PostRun.busy()")
    ok(E("window.__sent")[4:] == [["s1-9"]], "and the next press posts (%s)" % E("window.__sent")[4:])
    br.close()
if errors: print("  page errors:", errors[:3])
print("\n%s" % ("ALL OK" if not fails and not errors else "%d FAILED" % (len(fails) + (1 if errors else 0))))
raise SystemExit(1 if fails or errors else 0)
