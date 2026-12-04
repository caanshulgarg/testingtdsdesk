"""python3 run_post_wait_same.py <site A> <site B> - a cloud posting that waits behaves the same on two builds (review 6 of
next-fix-basics-2: the branch must wait exactly as staging does; only the words of a second press differ). Made-up data.

The same made-up client, statement and FinCom cloud (stubbed: the posting is queued and waits for the Tally computer, then
the Tally computer posts two lines and refuses one) on each build; the bank lines' states and words are read while the
posting waits and after it ends, and must be identical on both. Run:
  cd tests && PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers python3 run_post_wait_same.py ../path/to/staging/dist-test ../app/dist-test"""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITES = sys.argv[1:3] if len(sys.argv) >= 3 else [os.environ.get("WAIT_SITE_A", ""), os.environ.get("WAIT_SITE_B", "../app/dist-test")]
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SETUP = r"""async () => {
  window.checkBankBalance = async () => null;
  const g = (() => { for (const c of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (gstinValid('09AAKCZ4321B1Z' + c)) return '09AAKCZ4321B1Z' + c; })();
  Object.assign(Bridge.st, {state: "up", version: "2.5.19", tallyUp: true, open: [{name: "ZZ Wait Traders", port: 9000, gstin: g}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: "ZZ Wait Traders", port: 9000}); Bridge.refresh = async () => {};
  Bridge.call = async () => ({ok: true, vouchers: [], ledgers: []});
  const c = newCompany({name: "ZZ Wait Traders", gstin: g}); c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "001122334455", last4: "4455", ledger: ""}];
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); S.tab = "bank";
  choiceConfirm(c, "postTo", "ZZ Wait Traders"); choiceConfirm(c, "bank:a1", "Zeta Bank"); Store.saveCompany(c);
  const list = [["Zeta Bank", "Bank Accounts", "001122334455"], ["Sundry Receipts", "Sundry Debtors", ""]].map(([name, group, acNo]) => ({name, group, acNo})), now = new Date().toISOString();
  Ledgers.st[c.id] = {list, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++;
  const mk = (i) => ({id: "s1-" + i, fp: "fp-wait-" + i, date: "2026-09-0" + (2 + i), debit: 0, credit: 1000 + 100 * i, narr: "NEFT CR CUSTOMER " + i, dec: {name: "CUSTOMER " + i, mode: "NEFT"}, ledger: "Sundry Receipts", state: "ready", balOk: true, userSet: true});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "001122334455", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: [mk(0), mk(1), mk(2)], rules: [], wrules: [],
    ledgers: {list, importedAt: now, live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false, showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null,
    sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  // FinCom's cloud: the posting queued, waiting for the Tally computer, until the test answers
  window.__rows = {};
  TCloud.on = () => true; TCloud.has = (id) => id === c.id; TCloud.status = async () => ({}); TCloud.postTargetFor = () => ''; TCloud.st[c.id] = {at: Date.now(), books: {}};
  window.postToFromLink = async () => '';
  if (typeof LinkRec === "object") LinkRec.on = () => false;
  TCloud.rpc = async (fn, a) => { if (fn === 'tally_post_enqueue'){ window.__rows[a.p_id] = {id: a.p_id, client_id: a.p_client, status: 'waiting', done: 0, n: a.p_payload.vouchers.length, company: 'ZZ Wait Traders', message: '', ids: a.p_payload.vouchers.map(v => v.id)}; window.__last = a.p_id; return {ok: true}; }
    if (fn === 'tally_vouchers_in') return []; return null; };
  Cloud.api = async (p) => { const m = /tally_post_jobs\?.*id=eq\.([^&]+)/.exec(p); return m && window.__rows[m[1]] ? [JSON.parse(JSON.stringify(window.__rows[m[1]]))] : []; };
  render(); return c.id; }"""
STATE = "() => B().rows.map(r => [r.id, r.state, String(r.postError || '').replace(/\\s+/g, ' ').slice(0, 160), !!(B().postedTags || {})[fpHash(r.fp || r.id)]])"
ANSWER = """() => { const r = window.__rows[window.__last]; r.status = 'done'; r.done = 2; r.results = [{id: 's1-0', ok: true, byReply: true, created: 1, vchId: '71'}, {id: 's1-1', ok: true, byReply: true, created: 1, vchId: '72'}, {id: 's1-2', ok: false, message: 'Voucher date is missing'}]; }"""

def run(site, port):
    srv = http.server.ThreadingHTTPServer(("localhost", port), functools.partial(Q, directory=site)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    out, errs = {}, []
    with sync_playwright() as p:
        br = p.chromium.launch(); pg = br.new_page(); pg.on("pageerror", lambda e: errs.append(str(e)[:200]))
        pg.goto("http://localhost:%d/" % port); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(800)
        pg.evaluate(SETUP); pg.wait_for_timeout(800)
        pg.evaluate("() => { window.__done = false; Promise.resolve(postBankToTally()).then(() => { window.__done = true; }, (e) => { window.__done = 'threw ' + String(e && e.message || e); }); }")
        pg.wait_for_timeout(5000)
        out["during"] = pg.evaluate(STATE); out["doneDuring"] = pg.evaluate("() => window.__done")
        pg.evaluate(ANSWER); pg.wait_for_timeout(5000)
        out["after"] = pg.evaluate(STATE); out["doneAfter"] = pg.evaluate("() => window.__done")
        br.close()
    srv.shutdown()
    out["errors"] = errs
    return out

fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
a = run(SITES[0], 8961); b = run(SITES[1], 8962)
print("A:", json.dumps(a)); print("B:", json.dumps(b))
ok(a["during"] == b["during"] and a["doneDuring"] == b["doneDuring"] == False, "while the cloud posting waits: the same line states and words, the run still waiting on both (%s | %s)" % (a["during"], b["during"]))
ok(a["after"] == b["after"] and a["doneAfter"] == b["doneAfter"] == True, "after the Tally computer answers: the same line states, words and posted tags on both (%s | %s)" % (a["after"], b["after"]))
ok(not a["errors"] and not b["errors"], "no page errors (%s | %s)" % (a["errors"], b["errors"]))
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
