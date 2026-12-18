"""python3 run_ml_phase0.py - what FinCom learns, and from whom (the ML plan's phase 0, next-ml-phase0; app/src/lib/learnLoop.js,
app/src/parts/BankSettings.jsx). Made-up client, ledgers, lines and Tally entries only; the cloud is a stub in the page.
  1. Suspense is never learned: a line set to "Suspense A/c" (by name) or to "Parking" (a ledger under Suspense A/c) leaves
     no party rule, no remembered decision and nothing in the firm's cross-client book; the party's earlier rule stays. A
     line set to a real ledger is learned as before.
  2. An old Suspense rule (learned before this build, auto) is offered but never makes a line ready; an old history of
     Suspense (twice, the same) neither; a rule to a real ledger still does.
  3. Rules › Learned from your choices: the Suspense rules are marked, "Delete all Suspense rules (n)" asks first, Cancel
     keeps them, Delete removes exactly those (the others stay) and saves.
  4. A line FinCom made ready by itself and posted untouched ("sent") is not learned (history, cross-client book); a line a
     person set, and a line found in Tally as entered there, are; FinCom's own posting found in Tally is not; the guesses
     remembered before this build (guess-posted) no longer count.
  5. Tally's own Payment and Receipt entries (S.books, entered by hand) give suggestions where there were none, recent
     months over old ones, FinCom's own postings and Suspense left out, and never make a line ready by themselves.
  6. Labelled examples: confirm, correct, ignore in quick succession go in ONE write with three examples, each with its own
     id; an undo in the next; nothing is sent without a press. How they are sent (review of e87a1d8e3, item 1): a cloud
     without the function (PGRST202) waits with the examples kept and is asked again (10 minutes, or the next load); any
     other failure (a 404 without a body, "does not exist") is kept and retried with a growing wait, told to Sentry once
     after 3; over 1,000 waiting the oldest go and Sentry is told; a page hidden or closed sends what waits with keepalive
     and keeps a copy for the same person; a refusal (42501) stops sending for that person, keeps nothing, tells Sentry once.
  Review items: (2) Suspense examples are sent marked features.suspense, by the ledger's group; (3) a ledger nested at any
  depth under Suspense A/c is Suspense; (4) a line found in Tally as entered there is learned as "tally" and suggests the
  party's next line; (5) the firm's shared book offers only this client's own ledger (same name or generic kind), never
  another client's name or that others use it, never Suspense; the owner alone cleans Suspense out of it, asked first;
  (6) sales: learned only from a person or a GSTIN match, never Suspense, an unconfirmed past invoice never makes it sure;
  (7) a line brought back from "set aside" is not learned until confirmed; a follower only while its line is the person's;
  (8) a Day Book entry with FinCom's tag after 120 characters keeps the tag and is not taken as Tally's own.
  9. No page errors.
TDSDESK_SITE=<dir> (default ../app/dist-test)."""
import os, threading, functools, http.server, json
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("MLP_PORT") or 8546)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

SETUP = r"""async () => {
  const G = "Zeta Demo Advisory Pvt Ltd", BANK = "Demo Bank ··0042";
  const c = newCompany({name: G, gstin: "09AAKCZ1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "0042", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const N = ["MEHTA HARDWARE", "KAPOOR LOGISTICS", "SHREE BALAJI ENTERPRISES", "RAVI KUMAR SHARMA", "ORION SOFTLABS", "NOVA PRINTERS", "GREENLEAF CATERERS", "DELTA COURIERS",
    "VARUN STEEL TRADERS", "VARUN STEEL TRADERS", "ZENITH MOTORS", "ORBIT SERVICES", "QUASAR STUDIO", "PRISM DECOR", "PRISM DECOR"];
  const rows = N.map((n, i) => ({id: "s1-" + i, fp: "a1|2026-11-" + String(3 + i).padStart(2, "0") + "|" + i, date: "2026-11-" + String(3 + i).padStart(2, "0"), debit: 1000 * (i + 1), credit: 0, balance: 0,
    narr: "NEFT DR-HDFC0001234-" + n + "-NETBANK, MUM-N3" + (100000 + i), ledger: "", state: "attention", balOk: true, userSet: false, page: 1}));
  rows.forEach(r => { r.dec = decodeNarr(r.narr, G); });
  const st = {id: "s1", acctId: "a1", bank: "Demo Bank", acct: "0042", from: "2026-11-03", to: "2026-11-17", n: rows.length, opening: 500000, closing: 464000, summaryOk: true, fileName: "Demo 0042.pdf", uploadedAt: "2026-11-30T09:09:10.242Z", counts: {attention: rows.length}};
  S.bank = {cid: c.id, loading: false, stmts: [st], cur: "s1", rowsOf: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: "Suspense A/c", group: "Suspense A/c"}, {name: "Parking", group: "Suspense A/c"}, {name: "Office Rent", group: "Indirect Expenses"},
      {name: "Repairs and Maintenance", group: "Indirect Expenses"}, {name: "Freight Outward", group: "Indirect Expenses"}, {name: "Freight Inward", group: "Direct Expenses"}, {name: "Printing and Stationery", group: "Indirect Expenses"},
      {name: "Staff Welfare", group: "Indirect Expenses"}, {name: "Courier Charges", group: "Indirect Expenses"}, {name: "Software Expenses", group: "Indirect Expenses"},
      {name: "Deep Park", group: "Holding"}, {name: "Bank Charges", group: "Indirect Expenses"}], parents: {"Holding": "Suspense A/c"}, importedAt: new Date().toISOString(), live: true},
    newLed: [], keys: {}, books: {}, filter: "review", grouped: false, showSettings: false, q: "", limit: 2000, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null,
    hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  rows.forEach(r => { S.bank.keys[r.fp] = "s1"; });
  window.__saved = []; const sb = window.saveBank; window.saveBank = function (w) { window.__saved.push(JSON.stringify(w || {})); return sb.apply(this, arguments); };
  S.nlBankTab = "lines"; render();
  return c.id;
}"""

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1500, "height": 1000})
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
    cid = pg.evaluate(SETUP)
    pg.wait_for_function("() => !!window.__learnLoop", timeout=15000)
    R = lambda i: "S.bank.rows[%d]" % i
    # 1. Suspense is never learned
    r1 = pg.evaluate("""() => { const b = S.bank, r = b.rows[0], k = partyKey(r.dec);
      b.rules.push({key: r.dec.key, dir: "any", ledger: "Office Rent", auto: true, label: "MEHTA HARDWARE", at: "2026-10-01T00:00:00Z"});
      S.firm.crossBook = {};
      setLedgerFor([r], "Suspense A/c");
      const r2 = b.rows[1]; setLedgerFor([r2], "Parking");
      return {rules: b.rules.map(x => x.key + ">" + x.ledger), hist: Object.keys(b.hist.rows).length, cross: Object.keys(S.firm.crossBook).length, state: r.state + "/" + r.ledger + "/" + r2.ledger}; }""")
    ok(r1["state"] == "ready/Suspense A/c/Parking", "1. the lines are set as asked (%s)" % r1["state"])
    ok(not any("Suspense" in x or "Parking" in x for x in r1["rules"]) and any(x.endswith(">Office Rent") for x in r1["rules"]),
       "   no party rule to Suspense A/c or to Parking (a ledger under Suspense A/c); the party's earlier rule stays (%s)" % r1["rules"])
    ok(r1["hist"] == 0 and r1["cross"] == 0, "   nothing remembered (%d), nothing in the firm's cross-client book (%d)" % (r1["hist"], r1["cross"]))
    r1b = pg.evaluate("""() => { const b = S.bank, r = b.rows[2]; setLedgerFor([r], "Repairs and Maintenance");
      return {rules: b.rules.filter(x => x.ledger === "Repairs and Maintenance").length, hist: (b.hist.rows[r.fp] || {}).l || "", cross: Object.keys(S.firm.crossBook).length}; }""")
    ok(r1b["rules"] >= 1 and r1b["hist"] == "Repairs and Maintenance" and r1b["cross"] >= 1, "   a real ledger is learned as before (rule, history, cross-client book: %s)" % r1b)
    pg.evaluate("() => undoBank()")
    # 2. an old Suspense rule never makes a line ready
    r2 = pg.evaluate("""() => { const b = S.bank; b.rules = []; b.hist.rows = {}; b.histVer++;
      b.rows.forEach(r => Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""}));
      const at = "2026-10-01T00:00:00Z", k = i => b.rows[i].dec.key;
      b.rules.push({key: k(3), dir: "any", ledger: "Suspense A/c", auto: true, label: "RAVI", at}, {key: k(4), dir: "any", ledger: "Parking", auto: true, label: "ORION", at}, {key: k(5), dir: "any", ledger: "Printing and Stationery", auto: true, label: "NOVA", at});
      // a history of Suspense for DELTA (twice, the same): before this build, "booked the same way twice": ready
      const d = b.rows[7]; ["x1", "x2"].forEach((fp, i) => { b.hist.rows[fp] = {k: d.dec.key, p: partyKey(d.dec), t: narrTokens(d).join(" "), l: "Suspense A/c", d: "out", dt: "2026-10-0" + (i + 1), s: "you"}; }); b.histVer++;
      suggestAll(b.rows);
      return [3, 4, 5, 7].map(i => { const r = b.rows[i]; return r.dec.name + ":" + r.state + ":" + r.ledger + ":" + r.level; }); }""")
    ok(r2[0].split(":")[1:] == ["suggested", "Suspense A/c", "suggest"] and r2[1].split(":")[1:] == ["suggested", "Parking", "suggest"],
       "2. old Suspense rules (by name, and by group) are offered, never ready: %s" % r2[:2])
    ok(r2[2].split(":")[1:3] == ["ready", "Printing and Stationery"], "   a rule to a real ledger still makes the line ready (%s)" % r2[2])
    ok(r2[3].split(":")[1] != "ready", "   an old history of Suspense (twice, the same) does not make a line ready (%s)" % r2[3])
    # 3. Delete all Suspense rules
    pg.evaluate("() => { S.nlBankTab = 'rules'; render(); }"); pg.wait_for_timeout(300)
    pg.locator("[data-nl-banktab=rules]").click(); pg.wait_for_timeout(1200)
    pg.locator("[data-bank-learned] summary").click(); pg.wait_for_timeout(400)
    btn = pg.locator("[data-learned-del-susp]")
    ok(btn.count() == 1 and btn.inner_text() == "Delete all Suspense rules (2)" and pg.locator("[data-learned-susp]").count() == 2,
       "3. the panel marks the 2 Suspense rules and offers: %s" % (btn.inner_text() if btn.count() else "no button"))
    btn.click(); pg.wait_for_timeout(500)
    ok("Delete all 2 Suspense rules?" in pg.inner_text("body"), "   it asks first")
    pg.locator(".modal button, [role=dialog] button", has_text="Cancel").first.click(); pg.wait_for_timeout(400)
    ok(pg.evaluate("() => S.bank.rules.length") == 3, "   Cancel keeps them")
    pg.locator("[data-learned-del-susp]").click(); pg.wait_for_timeout(500)
    pg.locator(".modal button, [role=dialog] button", has_text="Delete Suspense rules").first.click(); pg.wait_for_timeout(700)
    left = pg.evaluate("() => S.bank.rules.map(r => r.ledger)")
    ok(left == ["Printing and Stationery"] and any("rules" in x for x in pg.evaluate("() => window.__saved.slice(-3)")) and pg.locator("[data-learned-del-susp]").count() == 0,
       "   Delete removes exactly the Suspense rules, saved; the other stays (%s)" % left)
    pg.evaluate("() => { S.nlBankTab = 'lines'; render(); }"); pg.wait_for_timeout(500)
    # 4. auto-readied lines are not learned
    r4 = pg.evaluate("""() => { const b = S.bank; b.rules = []; b.hist.rows = {}; b.histVer++; S.firm.crossBook = {};
      b.rows.forEach(r => Object.assign(r, {ledger: "Courier Charges", state: "sent", userSet: false, source: "rule", level: "auto"}));
      learnRows(b.rows.slice(0, 2), "sent");
      const auto = Object.keys(b.hist.rows).length + Object.keys(S.firm.crossBook).length;
      Object.assign(b.rows[2], {userSet: true, source: "you"}); learnRows([b.rows[2]], "sent");
      Object.assign(b.rows[3], {state: "intally", tallyHow: "found in Tally when reconciling"}); learnRows([b.rows[3]], "sent");
      Object.assign(b.rows[4], {state: "intally", tallyHow: "posted by FinCom earlier"}); learnRows([b.rows[4]], "sent");
      return {auto, kept: [2, 3, 4].map(i => !!b.hist.rows[b.rows[i].fp]), cross: Object.keys(S.firm.crossBook).length}; }""")
    ok(r4["auto"] == 0, "4. lines FinCom made ready itself and posted untouched: nothing learned (history, cross-client book)")
    ok(r4["kept"] == [True, True, False], "   a person's line and a line found in Tally are learned; FinCom's own posting found in Tally is not (%s)" % r4["kept"])
    r4b = pg.evaluate("""() => { const b = S.bank, r = b.rows[6]; b.hist.rows = {}; b.histVer++;
      ["g1", "g2", "g3"].forEach((fp, i) => { b.hist.rows[fp] = {k: r.dec.key, p: partyKey(r.dec), t: narrTokens(r).join(" "), l: "Staff Welfare", d: "out", dt: "2026-10-0" + (i + 1), s: "sent", h: "guess-posted"}; }); b.histVer++;
      Object.assign(r, {ledger: "", state: "attention", userSet: false}); suggestAll([r]); return r.state + ":" + r.ledger; }""")
    ok(r4b != "ready:Staff Welfare" and "Staff Welfare" not in r4b, "   guesses remembered before this build (guess-posted) no longer count (%s)" % r4b)
    # 5. Tally's own entries as history
    r5 = pg.evaluate("""() => { const b = S.bank; b.rules = []; b.hist.rows = {}; b.histVer++; S.firm.crossBook = {};
      b.rows.forEach(r => Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""}));
      const before = (() => { suggestAll(b.rows); return b.rows.map(r => r.ledger || "-"); })();
      const v = (id, date, type, narr, led, amt, extra) => Object.assign({id, date, type, no: id, party: led, narr, ent: [{l: led, a: -amt}, {l: "Demo Bank ··0042", a: amt}], cancel: false, opt: false, src: "daybook"}, extra || {});
      const nar = (n, i) => "NEFT DR-HDFC0001234-" + n + "-NETBANK, MUM-N" + (500000 + i);
      const vs = [];
      // SHREE BALAJI: 4 entries to Repairs and Maintenance this year
      for (let i = 0; i < 4; i++) vs.push(v("t1" + i, "2026" + String(5 + i).padStart(2, "0") + "12", "Payment", nar("SHREE BALAJI ENTERPRISES", i), "Repairs and Maintenance", 2000));
      // KAPOOR LOGISTICS: 5 to Freight Inward two years back, 2 to Freight Outward this autumn: the recent ones win
      for (let i = 0; i < 5; i++) vs.push(v("t2" + i, "2024" + String(3 + i).padStart(2, "0") + "10", "Payment", nar("KAPOOR LOGISTICS", 10 + i), "Freight Inward", 1500));
      for (let i = 0; i < 2; i++) vs.push(v("t3" + i, "2026" + String(9 + i).padStart(2, "0") + "10", "Payment", nar("KAPOOR LOGISTICS", 20 + i), "Freight Outward", 1500));
      // GREENLEAF: only FinCom's own postings (fid) and a Suspense one: left out
      vs.push(v("t40", "20261001", "Payment", nar("GREENLEAF CATERERS", 30), "Staff Welfare", 900, {fid: "TDSDESK:ABC"}));
      vs.push(v("t41", "20261002", "Payment", nar("GREENLEAF CATERERS", 31), "Suspense A/c", 900));
      // DELTA COURIERS: hand-entered, recent, to Courier Charges (the name match would offer nothing)
      for (let i = 0; i < 3; i++) vs.push(v("t5" + i, "2026" + String(8 + i).padStart(2, "0") + "05", "Payment", nar("DELTA COURIERS", 40 + i), "Courier Charges", 700));
      S.books = {cid: b.cid, vouchers: vs.sort((a, c) => a.date.localeCompare(c.date)), map: {}};
      b.rows.forEach(r => Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""}));
      suggestAll(b.rows);
      const after = b.rows.map(r => r.ledger || "-");
      const pick = i => { const r = b.rows[i]; return {n: r.dec.name, l: r.ledger, st: r.state, lab: r.srcLabel, why: r.why}; };
      return {before, after, balaji: pick(2), kapoor: pick(1), green: pick(6), delta: pick(7)}; }""")
    ok(r5["before"][2] == "-" and r5["balaji"]["l"] == "Repairs and Maintenance" and r5["balaji"]["st"] == "suggested" and r5["balaji"]["lab"].startswith("Tally entries (4)"),
       "5. Tally's own entries suggest where there was nothing: %s -> %s (%s; %s)" % (r5["before"][2], r5["balaji"]["l"], r5["balaji"]["lab"], r5["balaji"]["why"]))
    ok(r5["kapoor"]["l"] == "Freight Outward", "   recent months over old ones: KAPOOR -> %s (2 this autumn over 5 two years back)" % r5["kapoor"]["l"])
    ok(r5["green"]["l"] not in ("Staff Welfare", "Suspense A/c"), "   FinCom's own postings and Suspense left out (GREENLEAF -> %s)" % (r5["green"]["l"] or "none"))
    ok(r5["delta"]["l"] == "Courier Charges" and all(r5[k]["st"] != "ready" for k in ("balaji", "kapoor", "delta")), "   Tally's word alone never makes a line ready (DELTA -> %s, %s)" % (r5["delta"]["l"], r5["delta"]["st"]))
    better = sum(1 for a, b2 in zip(r5["before"], r5["after"]) if a == "-" and b2 != "-")
    ok(better >= 3, "   lines given a suggestion by Tally's entries: %d of %d (before: %d with one)" % (better, len(r5["after"]), sum(1 for a in r5["before"] if a != "-")))
    # 6. labelled examples, and how they are sent (review item 1)
    pg.evaluate("""() => { window.__ml = []; window.__mlFail = ""; window.__rep = []; const C = Cloud; window.__cloudWas = {api: C.api, on: C.on, sess: C.sess, cfg: C.cfg, rep: window.__fincomReport};
      window.__fincomReport = (e, where) => window.__rep.push(String(where) + ": " + String(e && e.message || e).slice(0, 80));
      C.on = () => true; C.sess = () => ({access_token: "t", refresh_token: "r", at: Date.now(), expires_in: 3600, email: "a@example.test", user_id: "u-demo"}); C.cfg = () => ({url: location.origin + "/sb", key: "k"});
      C.api = async (path, o) => { if (path === "rpc/ml_examples_add"){ window.__ml.push(JSON.parse(JSON.stringify(o.body.p_rows))); if (window.__mlFail) throw new Error(window.__mlFail); return o.body.p_rows.length; } throw new Error("Signed out"); };
      S.firm.crossBook = {};
      const b = S.bank; b.rows.forEach(r => Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""})); suggestAll(b.rows); window.__learnLoop.mlRetry(); }""")
    pg.wait_for_timeout(1200); pg.evaluate("() => { window.__ml = []; }"); pg.wait_for_timeout(1300)
    ok(pg.evaluate("() => window.__ml.length") == 0, "6. nothing is sent without a press")
    pg.evaluate("""() => { const b = S.bank; bankRowAct("accept", b.rows[2].id); setLedgerFor([b.rows[1]], "Freight Inward"); b.sel = new Set([b.rows[0].id]); bulkAction("ignore"); }""")
    pg.wait_for_timeout(400)
    ok(pg.evaluate("() => window.__ml.length") == 0, "   not one write per press (nothing yet, 0.4 s after three presses)")
    pg.wait_for_timeout(2200)
    w = pg.evaluate("() => window.__ml")
    evs = sorted(x["event"] + ":" + (x["label"] or "") for x in (w[0] if w else []))
    ok(len(w) == 1 and "confirm:Repairs and Maintenance" in evs and "correct:Freight Inward" in evs and any(e.startswith("ignore") for e in evs),
       "   confirm, correct and ignore in ONE write of %d examples: %s" % (len(w[0]) if w else 0, evs))
    one = (w[0] if w else [{}])[0]
    ok(one.get("client_id") == cid and one.get("task") == "bank_ledger" and one.get("item_ref", "").startswith("a1|") and one.get("is_human") is True and "narr" in one.get("features", {}) and one.get("eid"),
       "   each with client, task, the line's fingerprint, its own id (eid), what was shown and the line's inputs")
    pg.evaluate("() => undoBank()"); pg.wait_for_timeout(2400)
    w = pg.evaluate("() => window.__ml")
    ok(len(w) == 2 and all(x["event"] == "undo" for x in w[1]) and len(w[1]) >= 1, "   the undo: one more write, of undo examples (%s)" % [x["event"] for x in (w[1] if len(w) > 1 else [])])
    # (item 2) Suspense examples are sent marked, by the ledger's group (Parking, Deep Park under Holding under Suspense A/c)
    pg.evaluate("""() => { const b = S.bank; setLedgerFor([b.rows[3]], "Parking"); setLedgerFor([b.rows[4]], "Deep Park"); }"""); pg.wait_for_timeout(2400)
    w = pg.evaluate("() => window.__ml"); last = w[-1] if w else []
    ok(len(last) == 2 and all(x["features"].get("suspense") is True for x in last), "2. Suspense examples are sent with features.suspense (by group, not name): %s" % [(x["label"], x["features"].get("suspense")) for x in last])
    # a function the cloud says it does not have (PGRST202): waits, keeps the queue, asks again later
    pg.evaluate("""() => { window.__mlFail = "Could not find the function public.ml_examples_add(p_rows) in the schema cache"; setLedgerFor([S.bank.rows[5]], "Software Expenses"); }""")
    pg.wait_for_timeout(2400)
    pg.evaluate("""() => { const b = S.bank; setLedgerFor([b.rows[6]], "Staff Welfare"); }"""); pg.wait_for_timeout(2400)
    st = pg.evaluate("() => Object.assign({writes: window.__ml.length}, window.__learnLoop.mlState())")
    ok(st["state"] == "missing" and st["queued"] >= 2 and st["writes"] == len(w) + 1 and st["until"] > 0,
       "1. the function not there (yet): asked once, the examples KEPT (%d), asked again in 10 minutes (writes %d)" % (st["queued"], st["writes"] - len(w)))
    pg.evaluate("() => { window.__mlFail = ''; return window.__learnLoop.mlRetry(); }"); pg.wait_for_timeout(300)
    st = pg.evaluate("() => Object.assign({writes: window.__ml.length, n: window.__ml[window.__ml.length - 1].length}, window.__learnLoop.mlState())")
    ok(st["state"] == "ok" and st["queued"] == 0 and st["n"] >= 2, "   asked again (the migration run): all kept examples sent (%d)" % st["n"])
    # any other failure (a 404 without a body, "does not exist"): retried with a growing wait; told to Sentry after 3
    pg.evaluate("""() => { window.__mlFail = "Cloud error 404"; setLedgerFor([S.bank.rows[7]], "Courier Charges"); }"""); pg.wait_for_timeout(2300)
    a1 = pg.evaluate("() => window.__learnLoop.mlState()")
    pg.evaluate("() => window.__learnLoop.mlRetry()"); pg.wait_for_timeout(200); pg.evaluate("() => { window.__mlFail = 'relation \"x\" does not exist'; return window.__learnLoop.mlRetry(); }"); pg.wait_for_timeout(200)
    a3 = pg.evaluate("() => Object.assign({rep: window.__rep.slice()}, window.__learnLoop.mlState())")
    ok(a1["state"] == "retry" and a1["queued"] >= 1 and a1["until"] - pg.evaluate("Date.now()") > 20000 and a3["fails"] == 3 and a3["queued"] >= 1 and a3["until"] - pg.evaluate("Date.now()") > 100000,
       "   a 404 with no body, 'does not exist': kept, retried after 30 s, then longer (3rd: %d s)" % ((a3["until"] - pg.evaluate("Date.now()")) / 1000))
    ok(sum(1 for r in a3["rep"] if r.startswith("ml-examples: 3 failures")) == 1, "   told to Sentry once, after 3 failures (%s)" % a3["rep"])
    # past 1,000 waiting: the oldest dropped, told to Sentry
    d = pg.evaluate("""() => { const L = window.__learnLoop, b = S.bank, r = b.rows[8]; const ex = {client_id: b.cid, task: "bank_ledger", item_ref: "x", event: "confirm", label: "Office Rent", features: {}, is_human: true};
      L.record(Array.from({length: 1005}, (_, i) => Object.assign({eid: "d" + i}, ex))); return Object.assign({rep: window.__rep.slice()}, L.mlState()); }""")
    ok(d["queued"] == 1000 and d["dropped"] >= 5 and any(r.startswith("ml-examples: ") and "dropped" in r for r in d["rep"]), "   over 1,000 waiting: %d dropped, told to Sentry" % d["dropped"])
    # the page hidden or closed: what waits goes with keepalive, a copy kept for the same person
    hits = []
    pg.route("**/sb/rest/v1/rpc/ml_examples_add", lambda route: (hits.append(route.request.post_data or ""), route.fulfill(status=200, body="1", headers={"content-type": "application/json"})))
    pg.evaluate("async () => { window.__mlFail = ''; for (let i = 0; i < 5 && window.__learnLoop.mlState().queued; i++) await window.__learnLoop.mlRetry(); }"); pg.wait_for_timeout(300)
    pg.evaluate("""() => { const L = window.__learnLoop, b = S.bank; L.record([{eid: "pg1", client_id: b.cid, task: "bank_ledger", item_ref: "y", event: "confirm", label: "Office Rent", features: {}, is_human: true}]); window.dispatchEvent(new Event("pagehide")); }""")
    pg.wait_for_timeout(800)
    ok(len(hits) == 1 and "pg1" in hits[0] and pg.evaluate("() => window.__learnLoop.mlState().queued") == 0, "   the page closed: what waited sent with keepalive (%d request)" % len(hits))
    pg.evaluate("""() => { window.__mlFail = "Cloud error 503"; const L = window.__learnLoop, b = S.bank; L.record([{eid: "pg2", client_id: b.cid, task: "bank_ledger", item_ref: "z", event: "confirm", label: "Office Rent", features: {}, is_human: true}]); return L.flush(); }""")
    pg.wait_for_timeout(300)
    kept = pg.evaluate("() => { window.dispatchEvent(new Event('pagehide')); return {k: LocalOwner.P + 'mlq', firm: LocalOwner.firmKey(LocalOwner.P + 'mlq'), v: JSON.parse(lsGet(LocalOwner.P + 'mlq') || 'null')}; }")
    ok(kept["v"] and kept["v"]["u"] == "u-demo" and any(x.get("eid") == "pg2" for x in kept["v"]["q"]) and kept["firm"],
       "   one that could not go is kept (session as Cloud keeps it: user_id) under the firm's own key %s, set aside with the copy on a switch" % kept["k"])
    # (M1) the keepalive send as Cloud.api would: not for another person's copy (LocalOwner.guard), not with an expired
    # sign-in, and on a hidden tab only with something new since the last such send
    m1 = pg.evaluate("""async () => { window.__mlFail = ""; const L = window.__learnLoop, b = S.bank, C = Cloud, w = (ms) => new Promise(r => setTimeout(r, ms));
      const ex = (id) => ({eid: id, client_id: b.cid, task: "bank_ledger", item_ref: id, event: "confirm", label: "Office Rent", features: {}, is_human: true});
      for (let i = 0; i < 4 && L.mlState().queued; i++) await L.mlRetry();
      window.__hitN = 0; const f0 = window.fetch; window.fetch = function (u, o) { if (/ml_examples_add/.test(String(u)) && o && o.keepalive) window.__hitN++; return f0.apply(this, arguments); };
      Object.defineProperty(document, "visibilityState", {configurable: true, get: () => "hidden"});
      const vis = () => document.dispatchEvent(new Event("visibilitychange")), t = {};
      L.record([ex("m1a")]); vis(); await w(300); t.hidden1 = window.__hitN;
      L.record([]); vis(); await w(300); t.hidden2 = window.__hitN;
      const sess = C.sess; C.sess = () => Object.assign(sess(), {at: Date.now() - 7200000});
      L.record([ex("m1b")]); window.dispatchEvent(new Event("pagehide")); await w(300); t.expired = window.__hitN; C.sess = sess;
      LocalOwner.stale = true; window.dispatchEvent(new Event("pagehide")); await w(300); t.stale = window.__hitN; LocalOwner.stale = false;
      window.dispatchEvent(new Event("pagehide")); await w(300); t.ok = window.__hitN;
      delete document.visibilityState; window.fetch = f0; return t; }""")
    ok(m1 == {"hidden1": 1, "hidden2": 1, "expired": 1, "stale": 1, "ok": 2},
       "M1. hidden with something new: one send; hidden again, nothing new: none; an expired sign-in: none; another person's copy (LocalOwner): none; then a pagehide: sent (%s)" % m1)
    # (H3) the copy: another person's never read, written over or sent; sign-out clears one's own
    h3 = pg.evaluate("""async () => { const L = window.__learnLoop, b = S.bank, k = LocalOwner.P + "mlq", w = (ms) => new Promise(r => setTimeout(r, ms));
      lsSet(k, JSON.stringify({u: "u-other", q: [{eid: "other1"}]}));
      window.__mlFail = "Cloud error 503"; L.record([{eid: "own1", client_id: b.cid, task: "bank_ledger", item_ref: "o", event: "confirm", label: "Office Rent", features: {}, is_human: true}]);
      await L.mlRetry(); window.dispatchEvent(new Event("pagehide")); await w(200);
      const t = {otherKept: (JSON.parse(lsGet(k) || "null") || {}).u === "u-other" && (JSON.parse(lsGet(k)).q || []).length === 1};
      lsDel(k); return t; }""")
    ok(h3["otherKept"], "H3. another person's copy (set aside) is left as it is: never written over or sent")
    # a refusal (42501): stops for this person, told once, nothing kept
    r = pg.evaluate("""async () => { window.__mlFail = "only the firm's owner or staff can record examples"; await window.__learnLoop.mlRetry(); setLedgerFor([S.bank.rows[9]], "Office Rent"); await new Promise(r => setTimeout(r, 2000));
      return Object.assign({rep: window.__rep.filter(x => x.startsWith("ml-examples") && /owner or staff/.test(x)).length, kept: localStorage.getItem('fincom:mlq')}, window.__learnLoop.mlState()); }""")
    ok(r["state"] == "refused" and r["queued"] == 0 and r["rep"] == 1 and not r["kept"], "   a refusal (42501): stopped for this person, nothing kept, told to Sentry once")
    pg.evaluate("() => { Object.assign(Cloud, {api: window.__cloudWas.api, on: window.__cloudWas.on, sess: window.__cloudWas.sess, cfg: window.__cloudWas.cfg}); window.__fincomReport = window.__cloudWas.rep; }")
    # 3. a ledger nested at any depth under Suspense A/c
    r3 = pg.evaluate("() => [window.__learnLoop.isSuspense('Deep Park'), window.__learnLoop.isSuspense('Parking'), window.__learnLoop.isSuspense('Office Rent')]")
    ok(r3 == [True, True, False], "3. Deep Park (under Holding, under Suspense A/c) is Suspense; Parking too; Office Rent not (%s)" % r3)
    # 4. a line found in Tally as entered there: its entry counts (h "tally") and suggests the party's next line
    r4c = pg.evaluate("""() => { const b = S.bank, a = b.rows[8], n = b.rows[9]; b.hist.rows = {}; b.histVer++; b.rules = [];
      Object.assign(a, {ledger: "Freight Inward", state: "intally", userSet: false, tallyHow: "same reference number"}); b.hist.rows[a.fp] = histEntry(a, "Freight Inward", "tally"); b.histVer++;
      Object.assign(n, {ledger: "", state: "attention", userSet: false, source: "", level: ""}); suggestAll([n]);
      return {h: b.hist.rows[a.fp].h, x: !!b.hist.rows[a.fp].x, inIndex: window.__learnLoop.humanIndex(b).tal.size === 1 && !window.__learnLoop.humanIndex(b).byFp.has(a.fp), next: n.ledger, src: n.source, st: n.state}; }""")
    ok(r4c["h"] == "tally" and not r4c["x"] and r4c["inIndex"] and r4c["next"] == "Freight Inward" and r4c["src"] == "history" and r4c["st"] != "ready",
       "4. found in Tally: tagged %s, counted as Tally's weight (not people's), the party's next line suggested from it, not made ready (%s, %s, %s)" % (r4c["h"], r4c["next"], r4c["src"], r4c["st"]))
    # 5. the firm's shared book: this client's own ledgers only, never another client's name, never Suspense
    r5c = pg.evaluate("""() => { const b = S.bank, k = r => (steadyPart(r.narr) || normName(r.dec.name || "").toUpperCase()).toUpperCase() + "|out";
      b.hist.rows = {}; b.histVer++; b.rules = [];
      S.books = null; S.firm.crossBook = {[k(b.rows[10])]: {text: "x", dir: "out", leds: {"Zenith Trading Co (Mumbai)": 4}, clients: {other1: true}, n: 4},
        [k(b.rows[11])]: {text: "x", dir: "out", leds: {"Bank Charges HDFC": 3}, clients: {other1: true}, n: 3},
        [k(b.rows[12])]: {text: "x", dir: "out", leds: {"Suspense A/c": 6, "Office Rent": 1}, clients: {other1: true, other2: true}, n: 7}};
      [10, 11, 12].forEach(i => Object.assign(b.rows[i], {ledger: "", state: "attention", userSet: false, source: "", level: ""})); suggestAll([b.rows[10], b.rows[11], b.rows[12]]);
      if (new Set([10, 11, 12].map(i => k(b.rows[i]))).size !== 3) return "keys collide";
      return [10, 11, 12].map(i => ({l: b.rows[i].ledger, why: b.rows[i].why, lab: b.rows[i].srcLabel, st: b.rows[i].state})); }""")
    txt = json.dumps(r5c)
    ok(r5c[0]["l"] == "" and r5c[1]["l"] == "Bank Charges" and r5c[2]["l"] == "Office Rent" and all(x["st"] != "ready" for x in r5c),
       "5. shared book: another client's party ledger not offered; a generic kind (bank charges) -> this client's Bank Charges; Suspense skipped -> Office Rent (%s)" % [x["l"] for x in r5c])
    ok("other client" not in txt.lower() and "Zenith Trading" not in txt and "HDFC" not in txt, "   never another client's ledger name, nor that other clients book it there: %s" % r5c[1]["why"])
    pg.evaluate("() => { S.account = Object.assign({}, S.account || {}, {me: Object.assign({}, (S.account || {}).me || {}, {role: 'staff'})}); S.nlBankTab = 'rules'; render(); }"); pg.wait_for_timeout(600)
    staff = pg.locator("[data-cross-clean]").count()
    pg.evaluate("() => { S.account.me.role = 'owner'; render(); }"); pg.wait_for_timeout(600)
    ok(staff == 0 and pg.locator("[data-cross-clean]").count() == 1 and pg.locator("[data-cross-clean]").get_attribute("data-cross-clean") == "1", "   the clean-up of Suspense in the shared book: offered to the owner only")
    pg.locator("[data-cross-clean] button").click(); pg.wait_for_timeout(500)
    ok("Take Suspense out of the firm's shared patterns?" in pg.inner_text("body"), "   it asks first")
    pg.locator(".modal button, [role=dialog] button", has_text="Take it out").first.click(); pg.wait_for_timeout(600)
    cb = pg.evaluate("() => ({leds: Object.values(S.firm.crossBook).map(e => Object.keys(e.leds).join('+')), at: !!S.firm.crossBookCleanAt})")
    ok(not any("Suspense" in x for x in cb["leds"]) and "Office Rent" in cb["leds"] and cb["at"] and pg.locator("[data-cross-clean]").count() == 0, "   done once: Suspense gone from the shared book, the rest kept (%s)" % cb["leds"])
    pg.evaluate("() => { S.nlBankTab = 'lines'; render(); }"); pg.wait_for_timeout(400)
    # 6. sales: learned only from a person or a GSTIN; never Suspense; an unconfirmed past invoice never makes it sure
    r6 = pg.evaluate("""() => { if (!S.sales) S.sales = {hist: {}, cfg: {ledgers: {}, items: {}}, list: [], sticky: new Set()}; const H = SL().hist; Object.keys(H).forEach(k => delete H[k]);
      const v = (name, led, o) => Object.assign({x: {customerName: name}, customerLedger: led, custSource: "Past invoices (1)"}, o || {});
      const t = {};
      learnCustomer(v("Guess Retail", "Office Rent")); t.guess = !!H[salesHistKey(v("Guess Retail"))];
      learnCustomer(v("Person Retail", "Office Rent", {userLedger: true})); t.person = (H[salesHistKey(v("Person Retail"))] || {}).p === 1;
      learnCustomer(v("Gst Retail", "Office Rent", {custSource: "GSTIN match"})); t.gst = !!H[salesHistKey(v("Gst Retail"))];
      learnCustomer(v("Conf Retail", "Office Rent", {mlPerson: 1})); t.confirmed = !!H[salesHistKey(v("Conf Retail"))];
      learnCustomer(v("Park Retail", "Suspense A/c", {userLedger: true})); t.susp = !!H[salesHistKey(v("Park Retail"))];
      H[salesHistKey(v("Old Retail"))] = {l: "Office Rent", n: 3, at: "2026-10-01"}; t.oldSure = customerLedgerFor(v("Old Retail")).sure;
      H[salesHistKey(v("Kept Retail"))] = {l: "Office Rent", n: 3, at: "2026-10-01", p: 1}; t.keptSure = customerLedgerFor(v("Kept Retail")).sure;
      return t; }""")
    ok(r6 == {"guess": False, "person": True, "gst": False, "confirmed": True, "susp": False, "oldSure": False, "keptSure": True},
       "6/L1. sales: a posting's reply learns only a line a person chose or confirmed (not FinCom's guess, not a GSTIN match alone), Suspense never; past invoices make it sure only when a person chose them (%s)" % r6)
    l1 = pg.evaluate("""async () => { const H = SL().hist; Object.keys(H).forEach(k => delete H[k]);
      const v = {x: {customerName: "Later Retail"}, customerLedger: "Office Rent", custSource: "Past invoices (1)"};
      // a press whose work goes on after it (a reply later): the press counter holds only for its own synchronous run
      const was = window.salesRowAct; let later = null;
      window.salesRowAct = was; await Promise.resolve();
      setTimeout(() => learnCustomer(v), 0); await new Promise(r => setTimeout(r, 50)); return !!H[salesHistKey(v)]; }""")
    ok(l1 is False, "   L1. a reply that comes after the press (not the person's press any more): not learned")
    # 7. a restored line is not a person's choice until confirmed; a follower only while its line is the person's
    r7 = pg.evaluate("""() => { const b = S.bank, r = b.rows[13], L = window.__learnLoop; b.hist.rows = {}; b.histVer++;
      Object.assign(r, {ledger: "Software Expenses", state: "suggested", userSet: false, source: "history", level: "suggest"});
      bankRowAct("ignore", r.id); bankRowAct("restore", r.id);
      const t = {restored: !!r.restored, ok1: L.learnOk(r, r.ledger)};
      r.state = "sent"; learnRows([r], "sent"); t.learnt1 = !!b.hist.rows[r.fp]; r.state = "ready";
      bankRowAct("accept", r.id); t.ok2 = L.learnOk(r, r.ledger); t.learnt2 = !!(b.hist.rows[r.fp] && !b.hist.rows[r.fp].x);
      const a = b.rows[8], f = b.rows[9]; Object.assign(f, {ledger: "", state: "attention", userSet: false}); Object.assign(a, {state: "attention", userSet: false, ledger: ""});
      setLedgerFor([a], "Office Rent"); t.follow = f.follow === a.id && f.ledger === "Office Rent"; t.fOk1 = L.learnOk(f, f.ledger);
      bankRowAct("unready", a.id); t.fOk2 = L.learnOk(f, f.ledger);
      return t; }""")
    ok(r7 == {"restored": True, "ok1": False, "learnt1": False, "ok2": True, "learnt2": True, "follow": True, "fOk1": True, "fOk2": False},
       "7. restored: not learned until confirmed; a follower learned only while its line is the person's (%s)" % r7)
    # 8. a Day Book entry FinCom posted, its tag after 120 characters: kept, so never taken as Tally's own
    r8 = pg.evaluate("""() => { const narr = "NEFT DR-HDFC0001234-PRISM DECOR-" + "X".repeat(130) + " | TDSDesk:ab12cd34";
      const xml = '<VOUCHER VCHTYPE="Payment" ACTION="Create"><DATE>20261020</DATE><GUID>g-own-1</GUID><VOUCHERTYPENAME>Payment</VOUCHERTYPENAME><NARRATION>' + narr + '</NARRATION>'
        + '<ALLLEDGERENTRIES.LIST><LEDGERNAME>Printing and Stationery</LEDGERNAME><AMOUNT>-500.00</AMOUNT></ALLLEDGERENTRIES.LIST><ALLLEDGERENTRIES.LIST><LEDGERNAME>Demo Bank ··0042</LEDGERNAME><AMOUNT>500.00</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>';
      const out = [], meta = {company: "", from: "", to: "", gstins: new Set(), bills: 1, cc: 1}; Books.takeVoucher(xml, out, meta);
      const v = out[0] || {}; const b = S.bank; S.books = {cid: b.cid, vouchers: out, map: {}};
      const idx = window.__learnLoop.tallyIndex(b); S.books = null;
      return {tag: /TDSDesk:ab12cd34/.test(v.narr || ""), len: (v.narr || "").length, size: idx.size}; }""")
    ok(r8["tag"] and r8["size"] == 0, "8. a Day Book entry with FinCom's tag after 120 characters: the tag kept (%d characters), not taken as Tally's own (%d)" % (r8["len"], r8["size"]))
    # H1. old entries found in Tally (s "tally") count as Tally's weight, never as people's: they suggest, never make a line
    # ready; FinCom's own postings among them (postedTags not "tally:", or the books' FinCom id / TDSDesk tag) teach nothing
    h1 = pg.evaluate("""() => { const b = S.bank, r = b.rows[0]; b.rules = []; S.books = null; S.firm.crossBook = {};
      const mk = (ledger, h) => ({k: r.dec.key, p: partyKey(r.dec), t: narrTokens(r).join(" "), l: ledger, d: "out", dt: r.date, n: r.dec.name, s: "tally", h});
      b.hist.rows = {"old1": mk("Office Rent", "guess-posted"), "old2": mk("Office Rent", "guess-posted")}; b.histVer++;
      Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""}); suggestAll([r]); const t = {two: r.ledger + "/" + r.state};
      b.postedTags = Object.assign({}, b.postedTags, {[fpHash("old1")]: "2026-11-01T10:00:00Z", [fpHash("old2")]: "2026-11-01T10:00:00Z"}); b.histVer++;
      Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""}); suggestAll([r]); t.own = r.ledger + "/" + r.state;
      b.postedTags = {}; S.books = {cid: b.cid, vouchers: [{id: "v1", date: "20261001", type: "Payment", narr: "x", fid: fpHash("old1"), ent: []}, {id: "v2", date: "20261001", type: "Payment", narr: "y | TDSDesk:" + fpHash("old2"), ent: []}], map: {}}; b.histVer++;
      Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""}); suggestAll([r]); t.books = r.ledger + "/" + r.state; S.books = null;
      return t; }""")
    ok(h1["two"] == "Office Rent/suggested", "H1. two old found-in-Tally entries (guess-posted) suggest, never make the line ready (%s)" % h1["two"])
    ok(h1["own"] == "/attention" and h1["books"] == "/attention", "   FinCom's own postings among them (postedTags; the books' fid / TDSDesk tag) teach nothing (%s, %s)" % (h1["own"], h1["books"]))
    # M2. "Make rules from what you have done": never Suspense, x, old guesses or FinCom's own postings
    m2 = pg.evaluate("""() => { const b = S.bank, mk = (i, ledger, o) => { const r = b.rows[i]; return Object.assign({k: r.dec.key, p: partyKey(r.dec), t: narrTokens(r).join(" "), l: ledger, d: "out", dt: r.date, n: r.dec.name, s: "you", h: "hand"}, o || {}); };
      b.hist.rows = {}; b.rules = []; b.wrules = [];
      [1, 2, 3].forEach(k => { b.hist.rows["sp" + k] = mk(6, "Suspense A/c"); b.hist.rows["px" + k] = mk(7, "Deep Park"); b.hist.rows["gx" + k] = mk(1, "Freight Inward", {h: "guess-posted", s: "sent"}); b.hist.rows["xx" + k] = mk(3, "Office Rent", {x: 1}); b.hist.rows["ok" + k] = mk(5, "Printing and Stationery"); });
      b.histVer++; const out = suggestRules().map(x => x.ledger); return {out, kept: Object.keys(b.hist.rows).length}; }""")
    ok(m2["out"] == ["Printing and Stationery"] and m2["kept"] == 15, "M2. rules proposed only from what may teach: %s (Suspense, nested Suspense, old guesses and x left out; the history itself untouched)" % m2["out"])
    # M3 (the page). An Undo names the example it reverses (undoes); a press that sent none: what the line returns to, never a blanket undo
    m3 = pg.evaluate("""async () => { const b = S.bank, w = (ms) => new Promise(r => setTimeout(r, ms)); window.__ml = []; window.__mlFail = "";
      Cloud.on = () => true; Cloud.sess = () => ({access_token: "t", at: Date.now(), expires_in: 3600, user_id: "u-demo"});
      Cloud.api = async (path, o) => { if (path === "rpc/ml_examples_add"){ window.__ml.push(JSON.parse(JSON.stringify(o.body.p_rows))); return o.body.p_rows.length; } throw new Error("Signed out"); };
      await window.__learnLoop.mlRetry(true); window.__ml = [];
      const r = b.rows[13]; b.undo = null; Object.assign(r, {ledger: "", state: "attention", userSet: false, restored: 0});
      setLedgerFor([r], "Office Rent"); await w(1800); const set = window.__ml.flat().find(x => x.item_ref === String(r.fp));
      undoBank(); await w(1800); const und = window.__ml.flat().filter(x => x.item_ref === String(r.fp) && x.event === "undo");
      Object.assign(r, {ledger: "Software Expenses", state: "suggested", userSet: false}); bankRowAct("ignore", r.id); await w(1800);
      bankRowAct("restore", r.id); await w(1800); window.__ml = [];
      undoBank(); await w(1800); const after = window.__ml.flat().filter(x => x.item_ref === String(r.fp));
      return {setEid: set && set.eid, undoes: und.map(x => x.undoes), afterRestoreUndo: after.map(x => x.event + ":" + (x.undoes || ""))}; }""")
    ok(m3["setEid"] and m3["undoes"] == [m3["setEid"]], "M3. the undo names the example it reverses (undoes %s)" % m3["undoes"])
    ok(m3["afterRestoreUndo"] == ["ignore:"], "   undoing a press that sent no example (a restore): what the line returns to (%s), never a blanket undo" % m3["afterRestoreUndo"])
    # L2. a TDSDesk tag that straddles character 120 is kept whole
    l2 = pg.evaluate("""() => { const narr = "NEFT DR-HDFC0001234-PRISM DECOR-" + "X".repeat(78) + " | TDSDesk:ef56ab78 tail";
      const xml = '<VOUCHER VCHTYPE="Payment" ACTION="Create"><DATE>20261020</DATE><GUID>g-own-2</GUID><NARRATION>' + narr + '</NARRATION><ALLLEDGERENTRIES.LIST><LEDGERNAME>Office Rent</LEDGERNAME><AMOUNT>-5.00</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>';
      const out = []; Books.takeVoucher(xml, out, {company: "", from: "", to: "", gstins: new Set(), bills: 1, cc: 1}); const at = narr.indexOf("TDSDesk"); return {at, kept: /TDSDesk:ef56ab78/.test((out[0] || {}).narr || "")}; }""")
    ok(l2["at"] < 120 < l2["at"] + 16 and l2["kept"], "L2. a tag across character 120 (starting at %d) is kept whole" % l2["at"])
    # (H3) signing out clears this person's copy and what waits (Cloud.signOut, last: it signs the page out)
    pg.evaluate("""() => { Cloud.sess = () => ({access_token: "t", at: Date.now(), expires_in: 3600, user_id: "u-demo"}); lsSet(LocalOwner.P + "mlq", JSON.stringify({u: "u-demo", q: [{eid: "own2"}]})); }""")
    so = pg.evaluate("""() => { const k = LocalOwner.P + "mlq"; try { Cloud.signOut(); } catch (e) {} return {kept: lsGet(k), queued: window.__learnLoop.mlState().queued}; }""")
    ok(not so["kept"] and so["queued"] == 0, "   signing out clears this person's copy and what waits (%s)" % so)
    pg.evaluate("() => Object.assign(Cloud, {sess: window.__cloudWas.sess})")
    ok(not errors, "9. no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
