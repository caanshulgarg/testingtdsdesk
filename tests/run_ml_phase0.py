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
  6. Labelled examples: confirm, correct, ignore in quick succession go in ONE write with three examples; an undo in the next;
     nothing is sent without a press; a cloud without the table (migration 246 not run) is skipped quietly from then on.
  7. No page errors.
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
  const N = ["MEHTA HARDWARE", "KAPOOR LOGISTICS", "SHREE BALAJI ENTERPRISES", "RAVI KUMAR SHARMA", "ORION SOFTLABS", "NOVA PRINTERS", "GREENLEAF CATERERS", "DELTA COURIERS"];
  const rows = N.map((n, i) => ({id: "s1-" + i, fp: "a1|2026-11-" + String(3 + i).padStart(2, "0") + "|" + i, date: "2026-11-" + String(3 + i).padStart(2, "0"), debit: 1000 * (i + 1), credit: 0, balance: 0,
    narr: "NEFT DR-HDFC0001234-" + n + "-NETBANK, MUM-N3" + (100000 + i), ledger: "", state: "attention", balOk: true, userSet: false, page: 1}));
  rows.forEach(r => { r.dec = decodeNarr(r.narr, G); });
  const st = {id: "s1", acctId: "a1", bank: "Demo Bank", acct: "0042", from: "2026-11-03", to: "2026-11-10", n: rows.length, opening: 500000, closing: 464000, summaryOk: true, fileName: "Demo 0042.pdf", uploadedAt: "2026-11-30T09:09:10.242Z", counts: {attention: rows.length}};
  S.bank = {cid: c.id, loading: false, stmts: [st], cur: "s1", rowsOf: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: "Suspense A/c", group: "Suspense A/c"}, {name: "Parking", group: "Suspense A/c"}, {name: "Office Rent", group: "Indirect Expenses"},
      {name: "Repairs and Maintenance", group: "Indirect Expenses"}, {name: "Freight Outward", group: "Indirect Expenses"}, {name: "Freight Inward", group: "Direct Expenses"}, {name: "Printing and Stationery", group: "Indirect Expenses"},
      {name: "Staff Welfare", group: "Indirect Expenses"}, {name: "Courier Charges", group: "Indirect Expenses"}, {name: "Software Expenses", group: "Indirect Expenses"}], importedAt: new Date().toISOString(), live: true},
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
    # 6. labelled examples
    pg.evaluate("""() => { window.__ml = []; window.__mlFail = ""; const C = Cloud; window.__cloudWas = {api: C.api, on: C.on, sess: C.sess};
      C.on = () => true; C.sess = () => ({access_token: "t"});
      C.api = async (path, o) => { if (path === "rpc/ml_examples_add"){ window.__ml.push(JSON.parse(JSON.stringify(o.body.p_rows))); if (window.__mlFail) throw new Error(window.__mlFail); return o.body.p_rows.length; } throw new Error("Signed out"); };
      const b = S.bank; b.rows.forEach(r => Object.assign(r, {ledger: "", state: "attention", userSet: false, source: "", level: ""})); suggestAll(b.rows); }""")
    pg.wait_for_timeout(2500)
    ok(pg.evaluate("() => window.__ml.length") == 0, "6. nothing is sent without a press")
    pg.evaluate("""() => { const b = S.bank; bankRowAct("accept", b.rows[2].id); setLedgerFor([b.rows[1]], "Freight Inward"); b.sel = new Set([b.rows[0].id]); bulkAction("ignore"); }""")
    pg.wait_for_timeout(400)
    ok(pg.evaluate("() => window.__ml.length") == 0, "   not one write per press (nothing yet, 0.4 s after three presses)")
    pg.wait_for_timeout(2200)
    w = pg.evaluate("() => window.__ml")
    evs = sorted(x["event"] + ":" + (x["label"] or "") for x in (w[0] if w else []))
    ok(len(w) == 1 and evs == ["confirm:Repairs and Maintenance", "correct:Freight Inward", "ignore:"] or (len(w) == 1 and "confirm:Repairs and Maintenance" in evs and "correct:Freight Inward" in evs and any(e.startswith("ignore") for e in evs)),
       "   confirm, correct and ignore in ONE write of %d examples: %s" % (len(w[0]) if w else 0, evs))
    one = (w[0] if w else [{}])[0]
    ok(one.get("client_id") == cid and one.get("task") == "bank_ledger" and one.get("item_ref", "").startswith("a1|") and one.get("is_human") is True and "narr" in one.get("features", {}),
       "   each with client, task, the line's fingerprint, what was shown and the line's inputs")
    pg.evaluate("() => undoBank()"); pg.wait_for_timeout(2400)
    w = pg.evaluate("() => window.__ml")
    ok(len(w) == 2 and all(x["event"] == "undo" for x in w[1]) and len(w[1]) >= 1, "   the undo: one more write, of undo examples (%s)" % [x["event"] for x in (w[1] if len(w) > 1 else [])])
    pg.evaluate("""() => { window.__mlFail = "Could not find the function public.ml_examples_add(p_rows) in the schema cache"; bankRowAct("accept", S.bank.rows[4].id); }""")
    pg.wait_for_timeout(2400)
    pg.evaluate("""() => { const b = S.bank; bankRowAct("accept", b.rows[5].id); setLedgerFor([b.rows[6]], "Staff Welfare"); }""")
    pg.wait_for_timeout(2600)
    st = pg.evaluate("() => Object.assign({writes: window.__ml.length, toast: document.getElementById('toast').classList.contains('hidden') ? '' : document.getElementById('toast').innerText}, window.__learnLoop.mlState())")
    ok(st["writes"] == 3 and st["gone"] is True and st["queued"] == 0 and "ml_examples" not in st["toast"],
       "   a cloud without the table: tried once, then skipped quietly (writes %d, nothing kept, nothing said)" % st["writes"])
    pg.evaluate("() => Object.assign(Cloud, window.__cloudWas)")
    ok(not errors, "7. no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
