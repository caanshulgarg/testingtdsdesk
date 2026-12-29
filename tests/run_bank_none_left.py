"""python3 run_bank_none_left.py - after a Post press on the Bank screen every selected line is accounted for (the owner,
30-Nov-2026: "it should post every time..no entry should left behind"). Made-up lines only.
Eight ready lines, each ending a different way: 2 posted, 1 already in Tally (FinCom's own record), 1 marked Possible
repeat - check, 1 that does not fit the running balance, 1 whose ledger is not in Tally, 1 already in an earlier posting
still waiting in FinCom's cloud, 1 Tally refused. Checked: the report counts each (2 + 1 + 1 + 1 + 2 + 1 = 8), the toast
says every count in one line, nothing is sent twice (the line of the earlier posting is not in the request), and the next
press sends only what can go (the refused line again, never the posted ones).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_none_left.py"""
import os, threading, functools, http.server, json
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BNL_PORT") or 8379)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

SETUP = r"""async () => {
  const G = "Zeta Test Traders", BANK = "Zeta Bank", RCPT = "Sundry Receipts", PAY = "Sundry Payments";
  const c = newCompany({name: G}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  S.data[c.id] = S.data[c.id] || {entries: {}}; S.data[c.id].entries = S.data[c.id].entries || {}; S.data[c.id].loaded = true;
  const mk = i => { const cr = i % 2 === 0, amt = 1000 + 11 * i;
    return {id: "s1-" + i, fp: "fp-s1-" + i, date: "2026-08-" + String(4 + i).padStart(2, "0"), debit: cr ? 0 : amt, credit: cr ? amt : 0, narr: "NEFT PARTY " + i,
      dec: {name: "PARTY " + i, mode: "NEFT"}, ledger: cr ? RCPT : PAY, state: "ready", balOk: true, userSet: true}; };
  const rows = Array.from({length: 8}, (_, i) => mk(i));
  rows[2].rep = {kind: "weak", of: "2026-08-01", ofId: "x", why: "same amount and day"};      // Possible repeat - check
  rows[3].balOk = false;                                                                    // does not fit the running balance
  rows[4].ledger = "Ghost Ledger";                                                          // not in Tally
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-08-01", to: "2026-08-31"}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}, {name: PAY, group: "Sundry Creditors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  S.bank.postedTags[fpHash("fp-s1-6")] = "2026-08-20T10:00:00Z";                            // posted before by FinCom (its own record)
  window.ensureTallyCompany = async () => G; window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true;
  window.checkBankBalance = async () => null; window.dupCopy = async () => null; window.postReconcile = () => 0; window.bankSentHeal = async () => ({n: 0, rows: []});
  Object.assign(Bridge.st, {state: "up", version: "2.5.1", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true;
  window.__sent = []; window.__toasts = [];
  const t0 = window.toast; window.toast = function (m){ window.__toasts.push(String(m)); return t0.apply(this, arguments); };
  Bridge.post = async (p) => { const ids = p.vouchers.map(v => v.id); window.__sent.push(ids);
    return {ok: true, company: G, results: ids.map(id =>
      id === "s1-5" ? {id, ok: false, held: true, job: "j-old", status: "waiting", message: "Waiting for " + G + " to be opened in Tally on the Tally computer: it stays queued and posts by itself."}
      : id === "s1-7" ? {id, ok: false, message: "Voucher date is outside the period of the company"}
      : {id, ok: true, verified: true, guid: "g-" + id, vchNumber: "V" + id})}; };
  render(); return true; }"""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    E(SETUP); pg.wait_for_timeout(500)
    E("postBankToTally()"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(600)
    rep = E("B().postReport") or {}
    st = E("Object.fromEntries(B().rows.map(r => [r.id, r.state]))")
    sent = E("window.__sent")
    print("  report:", json.dumps({k: rep.get(k) for k in ("posted", "skipped", "repeat", "misread", "movedBack", "queued", "notTally")}), "failed", len(rep.get("failed") or []))
    ok(sent == [["s1-0", "s1-1", "s1-5", "s1-7"]], "one request, only the lines that can go; none posted before (%s)" % sent)
    ok(rep.get("posted") == 2 and st["s1-0"] == "sent" and st["s1-1"] == "sent", "2 posted")
    ok(rep.get("skipped") == 1 and st["s1-6"] == "intally", "1 already in Tally (FinCom's own record), not sent")
    ok(rep.get("repeat") == 1, "1 marked Possible repeat - check, counted in the report (%s)" % rep.get("repeat"))
    ok(rep.get("misread") == 1 and not rep.get("movedBack") and st["s1-3"] == "attention", "1 that does not fit the running balance, counted as that, not as a ledger missing (%s/%s)" % (rep.get("misread"), rep.get("movedBack")))
    ok(rep.get("queued") == 1 and st["s1-5"] == "ready", "1 already in an earlier posting in FinCom's cloud, counted, left as it is (%s)" % rep.get("queued"))
    fl = rep.get("failed") or []
    ok(len(fl) == 2 and any("Ghost Ledger" in f["msg"] for f in fl) and any("outside the period" in f["msg"] for f in fl), "2 not posted, each with its reason (%s)" % [f["msg"] for f in fl])
    tot = (rep.get("posted") or 0) + (rep.get("skipped") or 0) + (rep.get("repeat") or 0) + (rep.get("misread") or 0) + (rep.get("queued") or 0) + len(fl) + (rep.get("movedBack") or 0)
    ok(tot == 8, "every one of the 8 lines is accounted for (%d)" % tot)
    last = (E("window.__toasts") or [""])[-1]
    # (321d9bdff, 03-Dec-2026) the line whose ledger is not in Tally (Ghost Ledger) is said as "1 needs a ledger", apart from
    # the "not posted" one Tally refused
    ok(all(w in last for w in ("2 posted", "1 already in Tally", "1 marked Possible repeat", "1 does not fit the running balance", "1 already in an earlier posting", "1 needs a ledger", "1 not posted")), "one toast says every count: %s" % last)
    txt = E("(document.querySelector('[data-bank-report]') || {}).innerText || ''")
    ok(all(w in txt for w in ("Possible repeat", "running balance", "earlier posting", "1 needs a ledger", "1 not posted")), "the report on the page says them too: %s" % txt[:300].replace("\n", " "))
    # the next press: only what can go (the refused line and the one in the earlier posting, which the cloud holds again)
    E("() => { window.__sent = []; window.__toasts = []; }")
    E("postBankToTally()"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(400)
    sent2 = E("window.__sent")
    ok(sent2 and "s1-0" not in sent2[0] and "s1-1" not in sent2[0] and "s1-7" in sent2[0], "the next press sends the refused line again, never a posted one (%s)" % sent2)
    # every way out of a press: the counts add up to the lines pressed (P5, P6)
    SUM = "(rep) => ['posted','skipped','already','queued','repeat','misread','movedBack','notTally','earlierN','notSent'].reduce((a, k) => a + (rep[k] || 0), 0) + (rep.failed || []).filter(f => f.id).length"
    RESET = r"""(o) => { const b = B(); b.postReport = null; b.postedTags = {}; window.__toasts = [];
      b.rows.forEach((r, i) => { Object.assign(r, {state: i < o.n ? "ready" : "ignored", balOk: true, postError: "", ledger: i % 2 ? "Sundry Payments" : "Sundry Receipts"}); delete r.rep; delete r.tally; delete r.sentAt; delete r.postJob; });
      (o.misread || []).forEach(i => { b.rows[i].balOk = false; }); (o.repeat || []).forEach(i => { b.rows[i].rep = {kind: "weak", of: "2026-08-01", ofId: "x", why: "same"}; });
      window.bankSentHeal = async (cid, rows, t, ids) => { const hit = rows.filter(r => (o.heal || []).includes(r.id) && r.state === "ready"); hit.forEach(r => { r.state = "sent"; r.sentAt = new Date().toISOString(); }); return {n: hit.length, rows: hit}; };
      window.postReconcile = () => { (o.reconcile || []).forEach(i => { b.rows[i].state = "sent"; }); return 0; };
      if (!window.__learn0) window.__learn0 = window.learnRows; window.learnRows = o.throwAfter ? () => { throw new Error("the browser's storage is full"); } : window.__learn0;
      Bridge.post = async (p) => { if (o.offline) throw new Error("FinCom Bridge did not answer"); const ids = p.vouchers.map(v => v.id);
        if (o.notAllowed) return {notAllowed: true, results: [{notAllowed: true, message: "Choose the Tally company first."}]};
        return {ok: true, results: ids.map(id => o.signIn ? {id, ok: false, message: "Nothing was sent to Tally: sign in to FinCom's cloud, then try again."} : {id, ok: true, verified: true, guid: "g-" + id})}; };
      render(); return true; }"""
    for name, o, n in (("offline (1 good, 1 misread, 1 repeat)", {"n": 3, "misread": [1], "repeat": [2], "offline": True}, 3),
                       ("one already put in Tally by this computer's earlier posting (3 pressed)", {"n": 3, "heal": ["s1-1"]}, 3),
                       ("one marked by a finished posting of FinCom's cloud", {"n": 3, "reconcile": [0]}, 3),
                       ("no company the client may post to", {"n": 3, "misread": [0], "notAllowed": True}, 3),
                       ("not signed in to FinCom's cloud", {"n": 4, "signIn": True, "misread": [3]}, 4),
                       ("only lines already in Tally and one moved back", {"n": 2, "heal": ["s1-0"], "misread": [1]}, 2),
                       ("an error after Tally answered (2 posted)", {"n": 2, "throwAfter": True}, 2)):
        E(RESET, o)
        E("postBankToTally()"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(400)
        rep = E("B().postReport") or {}
        tot = E(SUM, rep); last = (E("window.__toasts") or [""])[-1]
        ok(tot == n, "%s: every line counted (%d of %d) - %s" % (name, tot, n, last))
        if o.get("offline"):
            ok(rep.get("misread") == 1 and rep.get("repeat") == 1 and len([f for f in rep.get("failed") or [] if f.get("id")]) == 1, "offline: the misread and the repeat counted, the good line listed as not sent (%s)" % json.dumps({k: rep.get(k) for k in ("misread", "repeat", "movedBack")}))
        if o.get("heal") and n == 3:
            ok("2 posted" in last and "1 already in Tally" in last, "the healed line is said with the posted ones: %s" % last)
        if o.get("throwAfter"):
            ok(rep.get("posted") == 2 and not [f for f in rep.get("failed") or [] if f.get("id")] and "Not sent" not in last, "(M6) an error after Tally answered: the 2 Tally took are posted, never \"Not sent\" (%s / %s)" % (rep.get("posted"), last))
        if o.get("heal") and n == 2:
            ok("1 already in Tally" in last and "running balance" in last, "already-only toast says the misread one too: %s" % last)
    # (M6 follow-up) Tally made the lines, then FinCom's own work failed: the lines are posted here, and a second press
    # never sends them again
    for name, brk in (("saveBank fails after Tally answered", "saveBank"), ("the marking of the first line fails", "logPosting")):
        E(RESET, {"n": 2})
        E("""(brk) => { window.__sent = []; const o0 = window[brk]; window.__restore = () => { window[brk] = o0; };
          let armed = false; const p0 = Bridge.post; Bridge.post = async (p) => { const j = await p0(p); armed = true; return j; };
          window[brk] = function (){ if (armed){ armed = false; throw new Error("the browser's storage is full"); } return o0.apply(this, arguments); }; }""", brk)
        E("postBankToTally()"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(300)
        st1 = E("B().rows.slice(0, 2).map(r => r.state)"); rep = E("B().postReport") or {}
        E("() => { window.__restore(); window.__sent = []; }")
        E("postBankToTally()"); pg.wait_for_function("() => !B().busy", timeout=20000); pg.wait_for_timeout(300)
        sent2 = E("window.__sent")
        ok(st1 == ["sent", "sent"] and rep.get("posted") == 2 and not sent2, "%s: both marked posted (%s, report %s), the second press sends nothing (%s)" % (name, st1, rep.get("posted"), sent2))
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails)))
raise SystemExit(1 if fails else 0)
