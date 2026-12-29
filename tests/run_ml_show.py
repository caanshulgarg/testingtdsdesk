"""python3 run_ml_show.py - the ML plan's phase 1 (next-ml-show; app/src/lib/mlShow.js, app/src/screens/Bank.jsx MlHint,
app/src/parts/BankSettings.jsx, app/src/lib/learnLoop.js): the nightly model's suggestions shown on the Bank page.
Made-up firms, clients, ledgers and lines only; the cloud is a stub in the page, RLS a throwaway PostgreSQL (pg_stand).
  1. A client whose model is right 85% of the time: a line with no suggestion shows "Suggested (learned from your books):
     <ledger> · 92%" with its other two choices; "Use it" sets the ledger as the person's; the example sent says
     confirm, suggested_by model, suggested_p 0.92, features.ml shown. Another choice sent as correct, suggested_by model.
  2. A rule's suggestion keeps priority (no model hint on its line, features.ml "rule"); a line with no prediction shows
     none ("none"); a line a person set is "decided".
  3. A client below the bar (60%, no 98% zone) shows none, and its suggestions are not even read.
  3b. next-fix-load: ml_client_metrics and ml_predictions have no task column (migration 256 keeps other tasks in
     their own tables): no read names a task.
  4. A client at 60% whose lines at >= 98% are right: a 99% line is shown, a 90% one is not; with the owner's setting
     on, the 99% line is filled in amber ("Filled by FinCom, check"), never Ready; off by default.
  4b. next-fix-sureok: threshold98 1.00 whose bucket was 100% right on 225 lines is proven (its 1.0 line filled with the
     switch on, a 0.99 line not); a bucket 97% right is not.
  5. Another firm's suggestions are never read: every read names this firm and client (the stub hands back the other
     firm's rows to any read that does not), and on PostgreSQL with migrations 246 and 249 a member of firm A reading
     the same client id sees only firm A's rows (RLS).
  6. Migration 257's shared model: a new client (no metrics) shows "Common pattern: <its own ledger> · NN%" (no other
     choices), never over a rule, never a ledger it does not have, capped at 97.9%, never filled in even with the owner's
     switch on; "Use it" sends suggested_by shared. A client whose own model shows its suggestion keeps its own (the
     shared row of the same line is not shown). Every shared read names this firm and client; before 257 (no table)
     nothing breaks.
  7. No page errors.
TDSDESK_SITE=<dir> (default ../app/dist-test); STAB_PORT (default 8381) the page's port; PGMS_PORT the database's.
Screenshots to ML_SHOTS (default /tmp/mlshow) at deviceScaleFactor 2."""
import os, sys, threading, functools, http.server, json, shutil
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("STAB_PORT") or 8381)
SHOTS = os.environ.get("ML_SHOTS") or "/tmp/mlshow"
os.makedirs(SHOTS, exist_ok=True)
FA, FB = "11111111-1111-1111-1111-111111111111", "55555555-5555-5555-5555-555555555555"
UA = "22222222-2222-2222-2222-222222222222"
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# the cloud as the page sees it: metrics and suggestions of two firms; a read gets firm B's too unless it names its firm
CLOUD = r"""([FA, FB]) => {
  const P = (firm, cid, ref, ledger, p, alts) => ({firm_id: firm, client_id: cid, item_ref: ref, ledger, certainty: p, open_line: true,
    top3: [{ledger, p}].concat(alts || [])});
  window.__db = {
    ml_client_metrics: [{firm_id: FA, client_id: "cGood", status: "ok", run_id: 3, all_top1: 0.85, threshold98: 0.97, coverage98: 0.4, holdout: 200, model: {at98: {n: 60, coverage: 0.4, accuracy: 0.99}}},
      {firm_id: FA, client_id: "cLow", status: "ok", run_id: 3, all_top1: 0.6, threshold98: null, coverage98: 0, holdout: 50},
      {firm_id: FA, client_id: "cSure", status: "ok", run_id: 3, all_top1: 0.6, threshold98: 0.95, coverage98: 0.2, holdout: 80, model: {at98: {n: 60, coverage: 0.4, accuracy: 0.99}}},
      // next-fix-sureok: every line of the >= 98% bucket scored exactly 1.0 (threshold98 1.00), 100% right on 225 lines; and one 97% right
      {firm_id: FA, client_id: "c7R", status: "ok", run_id: 3, all_top1: 0.6, threshold98: 1, coverage98: 0.3, holdout: 750, model: {at98: {n: 225, coverage: 0.3, accuracy: 1}}},
      {firm_id: FA, client_id: "c97", status: "ok", run_id: 3, all_top1: 0.6, threshold98: 1, coverage98: 0.3, holdout: 750, model: {at98: {n: 225, coverage: 0.3, accuracy: 0.97}}},
      {firm_id: FB, client_id: "cGood", status: "ok", run_id: 3, all_top1: 0.99, threshold98: 0.5, coverage98: 1, holdout: 900, model: {at98: {n: 60, coverage: 0.4, accuracy: 0.99}}}],
    ml_predictions: [P(FA, "cGood", "fp-0", "Office Rent", 0.92, [{ledger: "Repairs and Maintenance", p: 0.05}, {ledger: "Freight Outward", p: 0.02}]),
      P(FA, "cGood", "fp-1", "Printing and Stationery", 0.7, [{ledger: "Courier Charges", p: 0.2}]),
      P(FA, "cGood", "fp-2", "Staff Welfare", 0.9),
      P(FA, "cGood", "fp-4", "Staff Welfare", 0.95),
      P(FA, "cLow", "fp-0", "Office Rent", 0.99),
      P(FA, "cSure", "fp-0", "Software Expenses", 0.99), P(FA, "cSure", "fp-1", "Office Rent", 0.9), P(FA, "cSure", "fp-3", "Office Rent", 0.99),
      P(FA, "c7R", "fp-0", "Software Expenses", 1), P(FA, "c7R", "fp-1", "Office Rent", 0.99), P(FA, "c97", "fp-0", "Software Expenses", 1),
      P(FB, "cGood", "fp-3", "Other Firm Secret Ledger", 0.99)],
    // (migration 257) the shared model's, already mapped by the job to each client's own ledger
    ml_shared_predictions: [P(FA, "cGood", "fp-0", "Bank Charges", 0.97), P(FA, "cNew", "fp-0", "Bank Charges", 0.97), P(FA, "cNew", "fp-1", "ESIC Payable", 0.97),
      P(FA, "cNew", "fp-2", "Software Expenses", 0.97), P(FA, "cNew", "fp-3", "Office Rent", 0.995), P(FB, "cNew", "fp-1", "Other Firm Secret Ledger", 0.97)]};
  window.__sreads = [];
  window.__reads = []; window.__ml = [];
  Cloud.on = () => true; Cloud.sess = () => ({access_token: "t", at: Date.now(), expires_in: 3600, user_id: "u-demo"});
  Cloud.st.firm = FA; Cloud.afterFirstPaint = async () => {};
  Cloud.api = async (path, o) => {
    if (path === "rpc/ml_examples_add"){ window.__ml.push(...JSON.parse(JSON.stringify(o.body.p_rows))); return o.body.p_rows.length; }
    const m = /^(ml_client_metrics|ml_predictions|ml_shared_predictions)\?(.*)$/.exec(path);
    if (!m) throw new Error("Signed out");
    if (m[1] === "ml_shared_predictions") { if (window.__no257) throw new Error('relation "public.ml_shared_predictions" does not exist'); window.__sreads.push(path); }
    else window.__reads.push(path);
    const q = new URLSearchParams(m[2]), eq = (k) => { const v = q.get(k); return v && v.startsWith("eq.") ? v.slice(3) : null; };
    // no task column on these tables (PostgREST's answer, as staging gave it 22-Dec-2026)
    if (q.get("task")) throw new Error("column " + m[1] + ".task does not exist");
    let rows = window.__db[m[1]].filter((r) => (!eq("firm_id") || r.firm_id === eq("firm_id")) && (!eq("client_id") || r.client_id === eq("client_id")) && (!eq("status") || r.status === eq("status")) && (!eq("task") || r.task === eq("task")));
    if (m[1] === "ml_client_metrics") rows.sort((a, b) => b.run_id - a.run_id);
    const off = Number(q.get("offset") || 0), lim = Number(q.get("limit") || 1e9);
    return rows.slice(off, off + lim).map((r) => { const s = (q.get("select") || "").split(","); const o = {}; s.forEach((k) => { const j = /^(\w+):(\w+)->(\w+)$/.exec(k); if (j) o[j[1]] = (r[j[2]] || {})[j[3]]; else o[k] = r[k]; }); return o; });
  };
}"""

SETUP = r"""(cid) => {
  const G = "Demo Client " + cid, BANK = "Demo Bank ··0042";
  const c = newCompany({name: G, gstin: "09AAKCZ1234C1Z5"}); c.id = cid; c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "0042", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const N = ["ZYLO TRADING", "QUIRK MEDIA", "HAZEL WORKS", "MORAN DEPOT", "KESTREL LABS"];
  const rows = N.map((n, i) => ({id: "r" + i, fp: "fp-" + i, date: "2026-11-" + String(3 + i).padStart(2, "0"), debit: 1000 * (i + 1), credit: 0, balance: 0,
    narr: "NEFT DR-HDFC0001234-" + n + "-NETBANK, MUM-N3" + (100000 + i), ledger: "", state: "attention", balOk: true, userSet: false, page: 1}));
  rows.forEach(r => { r.dec = decodeNarr(r.narr, G); });
  // line 2: a saved rule suggests (not Ready by itself); line 4: a person set it
  Object.assign(rows[2], {ledger: "Courier Charges", state: "suggested", source: "rule", level: "suggest", srcLabel: "Saved rule", why: "Saved rule"});
  Object.assign(rows[4], {ledger: "Bank Charges", state: "ready", source: "you", userSet: true});
  const st = {id: "s1", acctId: "a1", bank: "Demo Bank", acct: "0042", from: "2026-11-03", to: "2026-11-07", n: rows.length, opening: 500000, closing: 485000, summaryOk: true, fileName: "Demo 0042.pdf", uploadedAt: "2026-11-30T09:09:10.242Z", counts: {attention: 3}};
  S.bank = {cid: c.id, loading: false, stmts: [st], cur: "s1", rowsOf: "s1", rows, rules: [{key: rows[2].dec.key, dir: "any", ledger: "Courier Charges", auto: false, label: N[2], at: "2026-10-01T00:00:00Z"}], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: "Office Rent", group: "Indirect Expenses"}, {name: "Repairs and Maintenance", group: "Indirect Expenses"},
      {name: "Freight Outward", group: "Indirect Expenses"}, {name: "Printing and Stationery", group: "Indirect Expenses"}, {name: "Staff Welfare", group: "Indirect Expenses"},
      {name: "Courier Charges", group: "Indirect Expenses"}, {name: "Software Expenses", group: "Indirect Expenses"}, {name: "Bank Charges", group: "Indirect Expenses"}],
      importedAt: new Date().toISOString(), live: true},
    newLed: [], keys: {}, books: {}, filter: "review", grouped: false, showSettings: false, q: "", limit: 2000, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null,
    hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  rows.forEach(r => { S.bank.keys[r.fp] = "s1"; });
  S.nlBankTab = "lines"; render();
  return c.id;
}"""

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1500, "height": 1000}, device_scale_factor=2)
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
    pg.evaluate(CLOUD, [FA, FB])
    pg.evaluate(SETUP, "cGood")
    pg.wait_for_function("() => !!window.__learnLoop && !!window.__mlShow", timeout=15000)
    pg.evaluate("() => { S.account = S.account || {}; S.account.me = {role: 'owner'}; render(); }")
    try: pg.wait_for_selector("[data-ml-hint='r0']", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(800)
    # (the owner is asked for the firm's details once: Later)
    later = pg.query_selector("button:has-text('Later')")
    if later and later.is_visible(): later.click(); pg.wait_for_timeout(300)
    # 1. shown, with the other two choices
    h0 = pg.evaluate("() => { const e = document.querySelector(\"[data-ml-hint='r0']\"); return e ? e.textContent : null; }")
    ok(h0 is not None and "Suggested (learned from your books): Office Rent · 92%" in h0 and "Repairs and Maintenance · 5%" in h0 and "Freight Outward · 2%" in h0,
       "a line with no suggestion shows the model's: %r" % h0)
    st = pg.evaluate("() => window.__mlShow.mlStats()")
    ok(st == {"shown": 2, "shared": 0, "filled": 0, "bar": 0, "rule": 1, "none": 1, "decided": 1}, "why each line shows one or not: %s" % st)
    ok(pg.evaluate("() => !document.querySelector(\"[data-ml-hint='r2']\") && !document.querySelector(\"[data-ml-hint='r3']\") && !document.querySelector(\"[data-ml-hint='r4']\")"),
       "no hint on the rule's line, the line with no prediction, nor the person's line")
    ok(pg.evaluate("() => S.bank.rows[2].ledger === 'Courier Charges' && S.bank.rows[2].source === 'rule'"), "the rule's suggestion keeps priority (its ledger, not the model's Staff Welfare)")
    ok(pg.evaluate("() => { const tr = document.querySelector(\"[data-ml-hint='r0']\").closest('tr'); return !tr.textContent.includes('No match found'); }"), "a line showing the model's hint does not also say 'No match found'")
    row = pg.query_selector("[data-ml-hint='r0']")
    if row: row.evaluate("e => e.closest('tr').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(SHOTS, "1-hint-shown.png"))
    pg.click("[data-ml-accept='r0']"); pg.wait_for_timeout(300)
    r0 = pg.evaluate("() => { const r = S.bank.rows[0]; return {l: r.ledger, s: r.state, u: r.userSet}; }")
    ok(r0 == {"l": "Office Rent", "s": "ready", "u": True}, "Use it: the ledger is the person's choice, Ready (%s)" % r0)
    pg.click("[data-ml-alt='Courier Charges']"); pg.wait_for_timeout(300)
    pg.evaluate("() => window.__learnLoop.mlRetry()"); pg.wait_for_timeout(500)
    ex = pg.evaluate("() => window.__ml")
    e0 = next((x for x in ex if x["item_ref"] == "fp-0"), None); e1 = next((x for x in ex if x["item_ref"] == "fp-1"), None)
    ok(e0 is not None and e0["event"] == "confirm" and e0["suggested_by"] == "model" and e0["suggested"] == "Office Rent" and e0["suggested_p"] == 0.92 and e0["label"] == "Office Rent" and e0["features"].get("ml") == "shown",
       "the example sent: confirm, suggested_by model, suggested_p 0.92, features.ml shown (%s)" % (e0 and {k: e0[k] for k in ("event", "suggested", "suggested_by", "suggested_p", "label")}))
    ok(e1 is not None and e1["event"] == "correct" and e1["suggested_by"] == "model" and e1["suggested"] == "Printing and Stationery" and e1["label"] == "Courier Charges",
       "another of the top three: correct, suggested_by model (%s)" % (e1 and {k: e1[k] for k in ("event", "suggested", "suggested_by", "label")}))
    # the rule's line confirmed: suggested_by rule, features.ml says why no model hint
    pg.click("[data-accept='r2']"); pg.wait_for_timeout(300); pg.evaluate("() => window.__learnLoop.mlRetry()"); pg.wait_for_timeout(400)
    e2 = next((x for x in pg.evaluate("() => window.__ml") if x["item_ref"] == "fp-2"), None)
    ok(e2 is not None and e2["suggested_by"] == "rule" and e2["features"].get("ml") == "rule", "a rule's line confirmed: suggested_by rule, features.ml 'rule' (%r)" % ((e2 and (e2["suggested_by"], e2["features"].get("ml"))),))
    # 5a. every read names this firm and client; firm B's rows never reached the page
    reads = pg.evaluate("() => window.__reads")
    ok(reads and all(("firm_id=eq." + FA) in r and "client_id=eq.cGood" in r and "task=" not in r for r in reads), "every read names this firm and client, and no task column (%d reads)" % len(reads))
    ok(pg.evaluate("() => !document.body.textContent.includes('Other Firm Secret Ledger') && !window.__mlShow.mlFor(S.bank.rows[3]).show"), "another firm's suggestion is never shown")
    # settings: the owner's switch is off by default, with the counts
    pg.evaluate("() => { bankSettingsShow(true); }"); pg.wait_for_timeout(400)
    sset = pg.evaluate("() => { const c = document.querySelector('[data-ml-autofill]'); const n = document.querySelector('[data-ml-stats]'); return c ? {on: c.checked, dis: c.disabled, note: n && n.textContent} : null; }")
    ok(sset is not None and sset["on"] is False and sset["dis"] is False and "right first time 85%" in (sset["note"] or ""), "Bank settings: the switch is off by default; the owner may turn it on (%s)" % sset)
    el = pg.query_selector("[data-ml-settings]")
    if el: el.scroll_into_view_if_needed(); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(SHOTS, "2-settings.png"))
    # beside it, the GST bulk fix's own switch (co.gstAutofix; next-bulkfix-1229): off by default, the owner's, not the bank's
    g0 = pg.evaluate("() => { const c = document.querySelector('[data-gst-autofix]'); return c ? {on: c.checked, dis: c.disabled, text: c.closest('label').textContent} : null; }")
    ok(g0 is not None and g0["on"] is False and g0["dis"] is False and "Let FinCom fix GST mistakes it is 98% sure of" in g0["text"] and "you can undo" in g0["text"], "Bank settings: the GST switch beside it, off by default, worded plainly (%s)" % g0)
    pg.click("[data-gst-autofix]"); pg.wait_for_timeout(300)
    g1 = pg.evaluate("() => { const co = CO(S.bank.cid); return [!!co.gstAutofix, !!co.mlAutofill]; }")
    ok(g1 == [True, False], "the owner turns the GST switch on: co.gstAutofix only, the bank's switch untouched (%s)" % g1)
    # (put back as it was, so the section has nothing unsaved: Bank settings keeps a draft until Save)
    g2 = pg.evaluate("() => { delete CO(S.bank.cid).gstAutofix; S.account.me.role = 'staff'; bankOptSet('gstAutofix', true); const v = !!CO(S.bank.cid).gstAutofix; S.account.me.role = 'owner'; render(); return v; }")
    ok(g2 is False, "a staff member cannot turn the GST switch on (bankOptSet refuses)")
    pg.evaluate("() => { bankSettingsShow(false); }"); pg.wait_for_timeout(200)

    # 3. below the bar: none shown, its suggestions not read
    n0 = len(pg.evaluate("() => window.__reads"))
    pg.evaluate(SETUP, "cLow"); pg.wait_for_timeout(1200)
    low = pg.evaluate("() => ({st: window.__mlShow.mlStats(), hint: !!document.querySelector('[data-ml-hint]'), reads: window.__reads.slice(%d)})" % n0)
    ok(not low["hint"] and low["st"]["bar"] == 3 and low["st"]["shown"] == 0, "a client below the bar shows none, counted 'below the bar' (%s)" % low["st"])
    ok(all("ml_client_metrics" in r for r in low["reads"]) and len(low["reads"]) == 1, "   and its suggestions are not read (%s)" % low["reads"])

    # 4. the 98% zone; the owner's fill-in
    pg.evaluate(SETUP, "cSure"); pg.wait_for_timeout(1200)
    sure = pg.evaluate("() => ({h0: !!document.querySelector(\"[data-ml-hint='r0']\"), h1: !!document.querySelector(\"[data-ml-hint='r1']\"), st: window.__mlShow.mlStats(), r0: S.bank.rows[0].ledger})")
    ok(sure["h0"] and not sure["h1"] and sure["st"]["bar"] == 1 and sure["r0"] == "", "60%% client: a 99%%-sure line is shown, a 90%% one held back; nothing filled while the switch is off (%s)" % sure)
    pg.evaluate("() => { bankSettingsShow(true); }"); pg.wait_for_timeout(400)
    pg.click("[data-ml-autofill]"); pg.wait_for_timeout(300)
    pg.evaluate("() => { bankSettingsShow(false); }"); pg.wait_for_timeout(300)
    f0 = pg.evaluate("() => { const r = S.bank.rows[0], r1 = S.bank.rows[1]; return {on: !!CO(S.bank.cid).mlAutofill, l: r.ledger, s: r.state, src: r.source, lab: r.srcLabel, u: r.userSet, l1: r1.ledger, s1: r1.state}; }")
    ok(f0 == {"on": True, "l": "Software Expenses", "s": "suggested", "src": "model", "lab": "Filled by FinCom, check", "u": False, "l1": "", "s1": "attention"},
       "switch on: the 99%% line is filled in to check (amber, not Ready); the 90%% one is not (%s)" % f0)
    ok(pg.evaluate("() => { const e = document.querySelector(\"[data-bled='r0']\"); const x = e && (e.classList.contains('lgbox') ? e : e.closest('.lgbox')); return !!(x && x.classList.contains('sugg')); }"), "   shown as a suggestion to check (amber box)")
    el = pg.query_selector("[data-accept='r0']")
    if el: el.evaluate("e => e.closest('tr').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(SHOTS, "3-filled-amber.png"))
    # (review of 37bbe713b) never confirmed in bulk: Confirm all, a selected bulk accept; nothing learned before a person's ✓
    need = pg.evaluate("() => { const e = document.querySelector('[data-ml-need]'); return e ? [e.getAttribute('data-ml-need'), e.textContent] : null; }")
    ok(need == ["2", "2 filled by FinCom need a look"], "the count beside Confirm all: %s" % need)
    ok(pg.evaluate("() => !bankConfirmable().some((r) => r.source === 'model')"), "Confirm all does not count the filled lines")
    pg.evaluate("() => { bankAct('bankAcceptAll'); }"); pg.wait_for_timeout(300)
    pg.evaluate("() => { S.bank.sel = new Set(['r0', 'r3']); bulkAction('accept'); }"); pg.wait_for_timeout(300)
    bulk = pg.evaluate("() => ({r0: [S.bank.rows[0].state, S.bank.rows[0].userSet], r3: [S.bank.rows[3].state, S.bank.rows[3].userSet], r2: S.bank.rows[2].state, h0: !!S.bank.hist.rows['fp-0'], h3: !!S.bank.hist.rows['fp-3'], need: (document.querySelector('[data-ml-need]') || {}).textContent})")
    ok(bulk == {"r0": ["suggested", False], "r3": ["suggested", False], "r2": "ready", "h0": False, "h3": False, "need": "2 filled by FinCom need a look"},
       "Confirm all and a selected bulk accept leave the filled lines amber (the rule's line is confirmed), nothing remembered (%s)" % bulk)
    pg.evaluate("() => window.__learnLoop.mlRetry()"); pg.wait_for_timeout(400)
    ok(not [x for x in pg.evaluate("() => window.__ml") if x["item_ref"] in ("fp-0", "fp-3") and x["client_id"] == "cSure"], "   and no example sent for them")
    pg.click("[data-accept='r0']"); pg.wait_for_timeout(300); pg.evaluate("() => window.__learnLoop.mlRetry()"); pg.wait_for_timeout(400)
    e3 = [x for x in pg.evaluate("() => window.__ml") if x["client_id"] == "cSure" and x["item_ref"] == "fp-0"]
    ok(pg.evaluate("() => S.bank.rows[0].state === 'ready' && S.bank.rows[0].userSet === true && !!S.bank.hist.rows['fp-0'] && !S.bank.hist.rows['fp-3']"), "its own ✓: Ready, and only then remembered")
    ok(len(e3) == 1 and e3[0]["is_human"] is True and e3[0]["event"] == "confirm" and e3[0]["suggested_by"] == "model" and e3[0]["suggested_p"] == 0.99 and e3[0]["features"].get("ml") == "filled",
       "a filled line confirmed: confirm, suggested_by model, 0.99, features.ml filled (%s)" % (e3 and {k: e3[0][k] for k in ("event", "suggested_by", "suggested_p")}))
    # the switch off: lines it filled that nobody confirmed go back to no ledger; the confirmed one stays
    f3 = pg.evaluate("() => ({l: S.bank.rows[3].ledger, s: S.bank.rows[3].state, src: S.bank.rows[3].source})")
    ok(f3 == {"l": "Office Rent", "s": "suggested", "src": "model"}, "   a second 99%% line filled too (%s)" % f3)
    pg.evaluate("() => { bankSettingsShow(true); }"); pg.wait_for_timeout(400)
    pg.click("[data-ml-autofill]"); pg.wait_for_timeout(300)
    pg.evaluate("() => { bankSettingsShow(false); }"); pg.wait_for_timeout(300)
    off = pg.evaluate("() => ({on: !!CO(S.bank.cid).mlAutofill, r3: [S.bank.rows[3].ledger, S.bank.rows[3].state, S.bank.rows[3].source], r0: [S.bank.rows[0].ledger, S.bank.rows[0].state]})")
    ok(off == {"on": False, "r3": ["", "attention", ""], "r0": ["Software Expenses", "ready"]}, "switch off: the unconfirmed filled line is cleared, the confirmed one kept (%s)" % off)
    # the switch is the owner's: staff cannot set it, even by the setter
    st_ = pg.evaluate("() => { S.account.me.role = 'staff'; bankOptSet('mlAutofill', true); const v = !!CO(S.bank.cid).mlAutofill; S.account.me.role = 'owner'; return v; }")
    ok(st_ is False, "a staff member cannot turn the fill-in on (bankOptSet refuses)")
    pg.evaluate("() => { window.__mlShow.mlForget(); }")
    pg.evaluate(SETUP, "cGood"); pg.wait_for_timeout(1500)
    ok(pg.evaluate("() => window.__mlShow.mlFor(S.bank.rows[0]).why === 'shown' && !document.querySelector('[data-ml-shared]')"),
       "the client's own model comes first: its line's shared suggestion (Bank Charges) is not shown over its own (Office Rent)")

    # 4b. next-fix-sureok: threshold98 1.00 with its bucket 100% right on 225 lines is proven: the 1.0 line is filled once the
    #     owner's switch is on (the 0.99 one is under max(98%, threshold98) and is only shown); a bucket 97% right is not
    pg.evaluate(SETUP, "c7R"); pg.wait_for_timeout(1200)
    r7 = pg.evaluate("() => ({st: window.__mlShow.mlStats(), r0: S.bank.rows[0].ledger, on: !!CO(S.bank.cid).mlAutofill})")
    ok(r7["st"]["shown"] == 2 and r7["st"]["bar"] == 0 and r7["r0"] == "" and not r7["on"], "threshold98 1.00, 100%% right on 225: both lines shown, nothing filled while the switch is off (%s)" % r7)
    f7 = pg.evaluate("() => { bankOptSet('mlAutofill', true); const n = window.__mlShow.fillAll(B()), r = S.bank.rows; return {n, r0: [r[0].ledger, r[0].state, r[0].source], r1: [r[1].ledger, r[1].state]}; }")
    ok(f7 == {"n": 1, "r0": ["Software Expenses", "suggested", "model"], "r1": ["", "attention"]}, "   switch on: the 1.0 line is filled in to check, the 0.99 one is not (%s)" % f7)
    pg.evaluate(SETUP, "c97"); pg.wait_for_timeout(1200)
    f97 = pg.evaluate("() => { bankOptSet('mlAutofill', true); const n = window.__mlShow.fillAll(B()); return {n, st: window.__mlShow.mlStats(), r0: S.bank.rows[0].ledger}; }")
    ok(f97["n"] == 0 and f97["r0"] == "" and f97["st"]["bar"] == 3, "a bucket 97%% right is not proven: nothing shown or filled, even with the switch on (%s)" % f97)

    # 6. the shared model (migration 257): a new client, no metrics, no own model
    pg.evaluate(SETUP, "cNew"); pg.wait_for_timeout(1500)
    # (the settings closed earlier ask once whether to keep the switch's change: not saved)
    dz = pg.query_selector("#confirmBox button:has-text('Don’t save')")
    if dz and dz.is_visible(): dz.click(); pg.wait_for_timeout(300)
    nw = pg.evaluate("""() => { const q = (i) => { const e = document.querySelector("[data-ml-hint='r" + i + "']"); return e ? {t: e.textContent, sh: e.hasAttribute('data-ml-shared')} : null; };
      return {h: [0, 1, 2, 3].map(q), st: window.__mlShow.mlStats(), p3: window.__mlShow.mlFor(S.bank.rows[3]).show.p, r2: S.bank.rows[2].ledger}; }""")
    ok(nw["h"][0] and nw["h"][0]["sh"] and nw["h"][0]["t"].startswith("Common pattern: Bank Charges · 97%") and " or " not in nw["h"][0]["t"],
       "a new client: \"Common pattern: <its own ledger> · 97%%\", no other choices (%s)" % nw["h"][0])
    ok(nw["h"][1] is None and nw["h"][2] is None and nw["r2"] == "Courier Charges", "   none where it has no such ledger (ESIC Payable); a rule's line keeps the rule (%s)" % nw["h"])
    ok(nw["h"][3] and "Office Rent · 97%" in nw["h"][3]["t"] and nw["p3"] <= 0.979 and nw["st"]["shared"] == 2 and nw["st"]["rule"] == 1, "   capped at 97.9%% (a 99.5%% row reads %s, shown 97%%, never '98%%'); counted 'shared' (%s)" % (nw["p3"], nw["st"]))
    el = pg.query_selector("[data-ml-hint='r0']")
    if el: el.evaluate("e => e.closest('tr').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(SHOTS, "4-common-pattern.png"))
    fl = pg.evaluate("() => { const co = CO(S.bank.cid); co.mlAutofill = true; const n = window.__mlShow.fillAll(B()); const v = [S.bank.rows[0].ledger, S.bank.rows[3].ledger]; co.mlAutofill = false; return [n, v]; }")
    ok(fl == [0, ["", ""]], "   never filled in, even with the owner's switch on (%s)" % fl)
    sr = pg.evaluate("() => window.__sreads")
    ok(sr and all(("firm_id=eq." + FA) in r and "client_id=eq." in r for r in sr) and "Other Firm Secret Ledger" not in pg.evaluate("() => document.body.textContent"),
       "every shared read names this firm and client; another firm's never shows (%d reads)" % len(sr))
    pg.click("[data-ml-accept='r0']"); pg.wait_for_timeout(300); pg.evaluate("() => window.__learnLoop.mlRetry()"); pg.wait_for_timeout(500)
    e4 = next((x for x in pg.evaluate("() => window.__ml") if x["client_id"] == "cNew" and x["item_ref"] == "fp-0"), None)
    ok(e4 is not None and e4["event"] == "confirm" and e4["suggested_by"] == "shared" and e4["suggested"] == "Bank Charges" and e4["suggested_p"] == 0.97 and e4["features"].get("ml") == "shared",
       "Use it: the example says suggested_by shared, 0.97, features.ml shared (%s)" % (e4 and {k: e4[k] for k in ("event", "suggested", "suggested_by", "suggested_p")}))
    pg.evaluate("() => { window.__no257 = true; window.__mlShow.mlForget(); }")
    pg.evaluate(SETUP, "cNew"); pg.wait_for_timeout(1200)
    ok(pg.evaluate("() => !document.querySelector('[data-ml-hint]') && window.__mlShow.mlStats().shared === 0"), "before migration 257 (no table): nothing shown, nothing breaks")
    ok(not [e for e in errors if "Signed out" not in e], "no page errors (%s)" % errors[:3])
    br.close()

# 5b. RLS on PostgreSQL: a member of firm A reads only firm A's rows of the same client id
import pg_stand
db = pg_stand.start(int(os.environ.get("PGMS_PORT") or 55761))
try:
    db.sql("""insert into firms values ('%s', 'Demo A'), ('%s', 'Demo B'); insert into members values ('%s', '%s', 'Staff A', 'staff', true);
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      create role service_role bypassrls;""" % (FA, FB, UA, FA))
    for m in ("migration-246-ml-examples.sql", "migration-249-ml-nightly.sql"): db.sql(open(os.path.join(HERE, "..", "server", "tally-cloud", m)).read())
    db.sql("""insert into ml_runs (status) values ('ok');
      insert into ml_client_metrics (run_id, firm_id, client_id, status, all_top1) values (1, '%s', 'cGood', 'ok', 0.85), (1, '%s', 'cGood', 'ok', 0.99);
      insert into ml_predictions (firm_id, client_id, item_ref, ledger, certainty, model_version) values ('%s', 'cGood', 'fp-0', 'Office Rent', 0.92, 'v'), ('%s', 'cGood', 'fp-3', 'Other Firm Secret Ledger', 0.99, 'v');
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; grant select on members to authenticated""" % (FA, FB, FA, FB))
    # the page's two reads, as PostgREST runs them for the signed-in member, without the firm filter (RLS alone)
    seen = db.rows("set role authenticated; select item_ref, ledger from ml_predictions where client_id = 'cGood' and open_line order by item_ref limit 1000", UA)
    met = db.rows("set role authenticated; select all_top1 from ml_client_metrics where client_id = 'cGood' and status = 'ok' order by run_id desc", UA)
    ok(seen == [{"item_ref": "fp-0", "ledger": "Office Rent"}] and met == [{"all_top1": "0.85"}], "RLS: firm A's member reads only firm A's suggestions and metrics (%s, %s)" % (seen, met))
finally:
    db.stop(); shutil.rmtree(db.data, ignore_errors=True)

print("\n%s: %d failed" % ("PASS" if not fails else "FAIL", len(fails)))
sys.exit(1 if fails else 0)
