"""python3 tests/run_freeze_speed.py - the "Page blocked" freezes of FINCOM-APP-STAGING-K, -V, -W (next-fix-freezes-2).

Sentry, 30 days to 30-Nov-2026: React's click handler blocked the page about 2 s when a client was opened from the switcher
(last_ui side-client, 21 events, 10 people: routes dash, books, bank, sales) and on Purchase (route invoices, "button");
Post on the Bank page blocked it 2.3-7 s (bank-post, cbx: legacy.js, after Tally's answer). Measured here with made-up
data of a busy client, the causes were work that grew as the square of the bills or lines:
  - opening a client: every draft's ledger match (billAutoAll -> tallyPartyFor) went through every bill, once a draft;
  - Purchase: every draft's duplicate check (compute -> findDuplicate) went through every bill, at every drawing, and the
    bank data read for the page drew the whole page once more inside its own drawing and three times more after;
  - Post on the Bank page: each line posted saved the whole firm record with its log of postings (logPosting).
Made-up data only: the fixture's large books (51,758 entries, 4,188 ledgers, run_hang_gst_year.py), BILLS (2,500) made-up
bills on that client (3 in 4 drafts, the others posted, approved, deleted or repeats), 400 more made-up clients, a made-up
statement of BANK (2,500) lines. Checks:
  1. the same answers: every bill's duplicate check as the check before it (a copy of it here), with made-up repeats of
     every kind; ruleOf as before; a draft's Tally ledger the same inside a run (memo) as outside one; the approved bills
     of a supplier found by GSTIN, PAN and name as when every approved bill is looked at;
  2. the large client opened from the switcher: its longest frame within OPEN_MS (default 450); every draft's Tally ledger
     matched as the opening does within LEDGER_MS (default 150; 340-600 ms before);
  3. Purchase from the sidebar: the page drawn at most twice (5-8 times before: once inside its own drawing, three times
     when the bank data came), and every draft's duplicate check in one drawing within DUP_MS (default 60) and a third of
     the copy of the check before (130-190 ms here; 14 ms now);
  4. Post to Tally of 2,188 lines (a stand-in for the bridge: Tally's answers made up): every frame within POST_MS
     (default 1,500; 4-6 s before), each line sent and in the firm's log, the firm saved a few times (once a line before).
Each timing is tried up to 3 times and the best kept (a shared machine); every try is said.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_freeze_speed.py
BIG_DIR=a folder with Master.xml and DayBook.xml from mis_big_books.py (made in a temporary folder when not given)."""
import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("FREEZE_PORT") or 8419)
BILLS = int(os.environ.get("BILLS") or 2500)
BANK = int(os.environ.get("BANK") or 2500)
OPEN_MS = int(os.environ.get("OPEN_MS") or 450)
DUP_MS = int(os.environ.get("DUP_MS") or 60)
POST_MS = int(os.environ.get("POST_MS") or 1500)
LEDGER_MS = int(os.environ.get("LEDGER_MS") or 150)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

root = tempfile.mkdtemp(prefix="freeze-")
os.symlink(os.path.abspath(SITE), os.path.join(root, "site"))
big = os.environ.get("BIG_DIR")
if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
    big = os.path.join(root, "bigxml")
    subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
books = json.load(open(CACHE))
SEED = open(os.path.join(HERE, "run_hang_gst_year.py")).read().split('SEED = """', 1)[1].split('"""', 1)[0].replace("\\\\", "\\")
MORE = """(n) => { for (let i = 0; i < n; i++){ const o = newCompany({name: "ZZ Made Up Client " + String(i).padStart(3, "0") + (i % 3 ? " Traders" : " Pvt Ltd"), gstin: ""}); S.companies[o.id] = o; D(o.id).loaded = true;
  o.stats = {drafts: i % 5, check: i % 7, records: 10}; } render(); return Object.keys(S.companies).length; }"""
# made-up bills on the large client: 3 in 4 drafts; repeats of every kind the duplicate check knows: the same number from
# the same supplier (by PAN, by name), the same number another year, the same supplier, date and total under another
# number, a repeat deleted or marked not a duplicate, one approved before (the client's keys)
BILLS_JS = """(nd) => { const cid = S.books.cid, d = S.data[cid] = S.data[cid] || {parties: {}, entries: {}}; d.loaded = true; d.entries = d.entries || {}; d.parties = d.parties || {};
  const bk = S.books, withG = Object.keys(bk.gstins || {}).filter(n => gstinValid(bk.gstins[n])).sort(), all = Object.keys(bk.ledInfo).sort();
  const mkG = (i) => { const b = '07AAZPQ' + String(1000 + i % 9000) + 'K1Z'; return b + gstinCheckChar(b + '0'); };
  const words = ['printer repair and courier charges', 'office rent for the month', 'electricity bill', 'internet broadband', 'legal consultancy fees', 'freight and cartage'];
  const st = ['draft', 'draft', 'draft', 'posted', 'approved', 'deleted', 'duplicate'];
  for (let i = 0; i < nd; i++){ const e = newEntry('zz-bill-' + i + '.pdf'); e.id = 'zzd' + i; const total = 1000 + (i * 37) % 90000, k = i % 3, nm = k === 0 && withG.length ? withG[i % withG.length] : all[(i * 13) % all.length];
    const rep = i % 11 === 5 ? i - 5 : -1;   // every eleventh bill repeats one five before it, in one of the ways below
    e.x = Object.assign(e.x || {}, {vendorName: k === 2 ? 'Made Up Vendor ' + (i % 97) : nm, vendorGstin: k === 0 && withG.length ? bk.gstins[nm] : k === 1 ? mkG(i) : '', vendorPan: i % 13 === 0 ? 'AAZPQ' + String(1000 + i % 9000) + 'K' : '', invoiceNo: 'ZZ-' + (i % 1700),
      invoiceDate: '2026-0' + (1 + i % 9) + '-1' + (i % 9), total, taxable: Math.round(total / 1.18), description: words[i % words.length]});
    if (rep >= 0){ const o = d.entries['zzd' + rep], how = (i / 11 | 0) % 4; e.x.vendorName = o.x.vendorName; e.x.vendorGstin = o.x.vendorGstin; e.x.vendorPan = o.x.vendorPan;
      if (how === 0) e.x.invoiceNo = o.x.invoiceNo;
      if (how === 1){ e.x.invoiceNo = o.x.invoiceNo; e.x.invoiceDate = '2025-0' + (1 + i % 9) + '-1' + (i % 9); }
      if (how === 2){ e.x.invoiceDate = o.x.invoiceDate; e.x.total = o.x.total + 0.4; }
      if (how === 3){ e.x.invoiceNo = ' zz/' + o.x.invoiceNo.slice(3) + ' '; } }
    e.status = i % 4 === 3 ? st[3 + (i / 4 | 0) % 4] : 'draft'; if (i % 29 === 0) e.notDuplicate = true;
    if (e.status === 'approved'){ e.partyLedger = all[(i * 7) % all.length]; e.approvedAt = '2026-10-' + String(10 + i % 19) + 'T10:00:00Z';
      if (i % 17 === 0){ e.x.vendorName = 'M/s Pvt Ltd'; e.x.vendorGstin = ''; e.x.vendorPan = ''; } }
    if (i % 23 === 0 && e.status === 'draft'){ e.x.vendorName = ''; }
    d.entries[e.id] = e; }
  const co = CO(cid); co.keys = co.keys || {}; const one = d.entries.zzd4; co.keys[invKey(one.x)] = {e: 'zz-gone', d: '2026-10-01'};
  return Object.keys(d.entries).length; }"""
# the duplicate check as it was before (a copy): every bill looked at, for each draft
OLD_DUP = """(cid) => { const old = (e) => {
  const k = invKey(e.x), inv = normInv(e.x.invoiceNo), fy = fyOf(e.x.invoiceDate), pan = effectivePan(e.x), nm = norm(e.x.vendorName);
  if (k || inv){
    for (const r of dupKeys(cid)){ const o = r.o;
      if (o.id === e.id || o.status === "duplicate" || o.status === "deleted" || o.notDuplicate) continue;
      if ((k && r.k === k) || (inv === r.inv && fy === r.fy && (pan && r.pan ? pan === r.pan : !!nm && nm === r.nm))) return {entryId:o.id, strong:true, msg:dupMsg(o)}; }
    const sent = k && (CO(cid).keys || {})[k];
    if (sent){ const id = typeof sent === "object" ? sent.e : null, o = id && D(cid).entries[id];
      if (o) return {entryId:o.id, strong:true, msg:dupMsg(o)};
      return {entryId:id || null, strong:true, msg:"Same supplier and bill number as a bill approved on " + fmtDate(typeof sent === "object" ? sent.d : sent) + "."}; } }
  const who = pan || nm, tot = num(e.x.total);
  if (who && tot && e.x.invoiceDate){
    for (const r of dupKeys(cid)){ const o = r.o;
      if (o.id === e.id || o.status === "duplicate") continue;
      if ((r.pan || r.nm) === who && o.x.invoiceDate === e.x.invoiceDate && Math.abs(num(o.x.total) - tot) < 1)
        return {entryId:o.id, strong:false, msg:"Same supplier, date and total as " + (o.x.vendorName || o.fileName) + (o.x.invoiceNo ? " bill " + o.x.invoiceNo : "") + " (" + statusLabel(o.status) + ")."}; } }
  return null; };
  const es = Object.values(D(cid).entries), drafts = es.filter(e => e.status === 'draft');
  let same = 0, kinds = {strong: 0, weak: 0, none: 0, sent: 0}; const diff = [];
  const t0 = performance.now(); const now = memoScope(() => es.map(e => findDuplicate(e, cid))); const ms = performance.now() - t0;
  const t1 = performance.now(); const was = memoScope(() => es.map(e => old(e))); const oldMs = performance.now() - t1;
  es.forEach((e, i) => { const a = JSON.stringify(now[i]), b = JSON.stringify(was[i]); if (a === b) same++; else if (diff.length < 3) diff.push([e.id, a, b]);
    const x = was[i]; if (e.status === 'draft') kinds[!x ? 'none' : x.entryId === 'zz-gone' ? 'sent' : x.strong ? 'strong' : 'weak']++; });
  // outside a drawing (no memo), as refreshStats and the posting run it
  const out = drafts.slice(0, 300).every(e => JSON.stringify(findDuplicate(e, cid)) === JSON.stringify(old(e)));
  return {n: es.length, same, diff, kinds, ms: Math.round(ms), oldMs: Math.round(oldMs), out}; }"""
RULES = """() => { const ids = RULE_DEFAULTS.map(r => r.id).concat(['zz-none-such', '', undefined]); const was = S.firm.rules;
  const eq = () => ids.every(id => JSON.stringify(ruleOf(id)) === JSON.stringify(rules().find(r => r.id === id) || rules().find(r => r.id === 'none')));
  const a = eq(); S.firm.rules = Object.assign({}, was || {}, {[ids[1]]: {rate: 7, threshold: 1234}}); const b = eq();
  S.firm.rules = Object.assign({}, was || {}, {[ids[2]]: {id: ids[0], rate: 3}}); const c = eq(); S.firm.rules = was;
  return [a, b, c, ids.length]; }"""
TPARTY = """(cid) => { const drafts = Object.values(D(cid).entries).filter(e => e.status === 'draft').slice(0, 400);
  const pick = (e) => JSON.stringify(tallyPartyFor(e.x, cid, findParty(e.x, cid)));
  const out = drafts.map(pick), inRun = Ledgers.run(() => drafts.map(pick));
  // the approved bills a draft can match, by GSTIN, PAN and name, as every approved bill gone through (sameSupplier)
  if (typeof approvedBySupplier !== 'function') return {n: drafts.length, same: out.every((x, i) => x === inRun[i]), named: 0, prev: 0, like: false, xs: 0, found: 0, ap: 0};
  const ap = approvedBySupplier(cid), ids = (a) => a.map(o => o.id).join(',');
  const xs = drafts.map(e => e.x).concat(ap.list.slice(0, 60).map(o => ({vendorName: o.x.vendorName})), ap.list.slice(0, 60).map(o => ({vendorGstin: o.x.vendorGstin, vendorName: 'zz other'})),
    ap.list.slice(0, 60).map(o => ({vendorPan: effectivePan(o.x), vendorName: o.x.vendorName})), [{vendorName: 'Pvt Ltd'}, {vendorName: ''}, {}]);
  const like = xs.every(x => ids(ap.like(x).filter(o => sameSupplier(o.x, x))) === ids(ap.list.filter(o => sameSupplier(o.x, x))));
  const found = xs.filter(x => ap.list.some(o => sameSupplier(o.x, x))).length;
  return {n: drafts.length, same: out.every((x, i) => x === inRun[i]), named: out.filter(x => x !== 'null').length, prev: out.filter(x => /earlier bills/.test(x)).length, like, xs: xs.length, found, ap: ap.list.length}; }"""
BANK_JS = """async (N) => { const cid = S.books.cid, c = CO(cid); c.bankAccounts = [{id: "a1", bank: "ICICI", acct: "0214", ledger: "ICICI Bank"}];
  const pl = Object.keys(S.books.ledInfo).filter(n => Ledgers.cls(cid, n) === "party").slice(0, 60);
  const states = ["attention", "suggested", "attention", "ready", "suggested", "ready", "sent", "ready"];
  let bal = 2500000;
  const rows = Array.from({length: N}, (_, i) => { const out = i % 3 !== 1, amt = [2000, 28788, 2970, 1000, 100000, 5.9, 16200, 1482][i % 8] * (1 + (i % 5) / 10), p = pl[i % pl.length];
    bal += out ? -amt : amt;
    const d = new Date(Date.UTC(2026, 3, 1) + Math.floor(i / 8) * 86400000).toISOString().slice(0, 10);
    return {id: "r" + i, fp: "fp" + i, date: d, debit: out ? r2(amt) : 0, credit: out ? 0 : r2(amt), bal: r2(bal),
      narr: (out ? "UPI/DR/" : "NEFT CR ") + p + "/UTR" + (100000 + i) + "/PAYMENT FOR INVOICE " + i, dec: {name: p, mode: out ? "UPI" : "NEFT", utr: "UTR" + (100000 + i)},
      ledger: states[i % 8] === "attention" ? "" : p, state: states[i % 8], tally: states[i % 8] === "sent" ? {guid: "g" + i} : undefined, balOk: true,
      why: states[i % 8] === "attention" ? ["No ledger found for this party."] : []}; });
  await BankDB.set("stmts:" + cid, [{id: "s1", acctId: "a1", bank: "ICICI", acct: "0214", from: rows[0].date, to: rows[N - 1].date, opening: 2500000, closing: bal, totDr: 0, totCr: 0, n: N}]);
  await BankDB.set("stmt:" + cid + ":s1", rows);
  await BankDB.set("ledgers:" + cid, {list: pl.map((n) => ({name: n, group: "Sundry Creditors"})).concat([{name: "ICICI Bank", group: "Bank Accounts"}]), importedAt: new Date().toISOString(), live: true});
  return rows.length; }"""
LOAF = """() => { window.__lf = []; if (window.__lfo) return; window.__lfo = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push([Math.round(e.startTime), Math.round(e.duration)])));
  window.__lfo.observe({type: 'long-animation-frame'}); }"""
# the page's drawings counted: window.render (store.js) and React's own redraws
COUNT = """() => { if (window.__rc) return; window.__rc = {n: 0}; const r = window.render; window.render = function(){ window.__rc.n++; return r.apply(this, arguments); }; }"""

def frames(pg, act, wait, limit, tries=3):
    got = []
    for k in range(tries):
        undo = act(k)
        pg.wait_for_timeout(wait)
        lf = pg.evaluate("window.__lf.slice()"); got.append(max([d for (_, d) in lf] or [0]))
        if got[-1] <= limit: break
        if undo: undo()
    return min(got), got

try:
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"]); pg = br.new_page(viewport={"width": 1440, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/site/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
        pg.evaluate(LOAD, books); pg.wait_for_timeout(1000); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(500)
        seed = pg.evaluate(SEED); pg.wait_for_timeout(1500); cid = seed["cid"]
        n = pg.evaluate(MORE, 400); pg.wait_for_timeout(800)
        nb = pg.evaluate(BILLS_JS, BILLS); pg.evaluate("() => { refreshStats(S.books.cid); render(); }"); pg.wait_for_timeout(1000)
        nk = pg.evaluate(BANK_JS, BANK)
        pg.evaluate("() => saveBooks()"); pg.wait_for_timeout(1500)   # the large client's books kept in this browser, as they are once read
        ok(seed["n"] > 50000 and n > 400 and nb == BILLS and nk == BANK, "made-up data: %d entries in the books, %d clients, %d bills, %d bank lines" % (seed["n"], n, nb, nk))
        # 1. the same answers
        d = pg.evaluate(OLD_DUP, cid)
        ok(d["same"] == d["n"] and d["out"] and min(d["kinds"].values()) > 0,
           "1. every bill's duplicate check as before (%d of %d the same, outside a drawing too: %s; drafts by answer %s)%s" % (d["same"], d["n"], d["out"], d["kinds"], "" if not d["diff"] else " differ: %s" % d["diff"]))
        r = pg.evaluate(RULES)
        ok(all(r[:3]), "   ruleOf as before for each of %d ids, with the firm's own rates, and with an override naming another id: %s" % (r[3], r[:3]))
        t = pg.evaluate(TPARTY, cid)
        ok(t["same"] and t["named"] > 0, "   a draft's Tally ledger the same inside a run as outside one (%d drafts, %d named, %d from earlier bills)" % (t["n"], t["named"], t["prev"]))
        ok(t["like"] and t["found"] > 100, "   the approved bills of the same supplier, found by GSTIN, PAN and name, as when every one of the %d is looked at (%d suppliers asked, %d with one)" % (t["ap"], t["xs"], t["found"]))
        pg.evaluate(LOAF); pg.evaluate(COUNT)
        # 2. a client opened from the switcher (its books, bills and drafts' ledgers read when it opens)
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/dash')", cid); pg.wait_for_timeout(2500)
        def open_big(k):
            pg.click('#side [data-side-client="change"]'); pg.wait_for_timeout(800)
            pg.click('#modal .swlist li:has-text("ZZ Made Up Client 00%d")' % (k + 1)); pg.wait_for_timeout(2500)
            pg.click('#side [data-side-client="change"]'); pg.wait_for_timeout(800)
            pg.evaluate("() => { window.__lf = []; }")
            pg.click('#modal .swlist li:has-text("ZZ BIG GST")')
        best, tries = frames(pg, open_big, 4000, OPEN_MS)
        now = pg.evaluate("() => [S.coId, S.view + '/' + S.tab, Object.values(D().entries).filter(e => e.status === 'draft').length]")
        ok(best <= OPEN_MS and now[0] == cid and now[1] == "company/dash", "2. the large client opened from the switcher: its longest frame %d ms (at most %d), tries %s; open on %s with %d drafts" % (best, OPEN_MS, tries, now[1], now[2]))
        lm = []
        for _ in range(3):
            lm.append(pg.evaluate("(cid) => { const es = Object.values(D(cid).entries).filter(e => e.status === 'draft'); const t = performance.now(); Ledgers.run(() => es.forEach(e => tallyPartyFor(e.x, cid, findParty(e.x, cid)))); return Math.round(performance.now() - t); }", cid))
            if lm[-1] <= LEDGER_MS: break
        ok(min(lm) <= LEDGER_MS, "   every draft's Tally ledger matched, as the opening does (billAutoAll): %d ms (at most %d; 340-600 ms before), tries %s" % (min(lm), LEDGER_MS, lm))
        # 3. Purchase from the sidebar: how many drawings, and the drafts' duplicate checks
        def purchase(k):
            if k: pg.evaluate("(cid) => { S.bank = null; Route.apply('#/c/' + cid + '/dash'); }", cid); pg.wait_for_timeout(2000)
            pg.evaluate("() => { window.__lf = []; window.__rc.n = 0; }")
            pg.click('#side button[data-side="Purchase"]')
        # (4a153c21a) the posting pages' "Didn't go through" tab is a part loaded the first time one is drawn, which draws
        # the page once more when it comes: loaded first here, as after any earlier visit, so only Purchase's own drawings count
        pg.evaluate("() => new Promise((r) => { const t0 = Date.now(), go = () => document.querySelector('#side button[data-side=\"Purchase\"]') ? r() : Date.now() - t0 > 5000 ? r() : setTimeout(go, 50); go(); })")
        pg.click('#side button[data-side="Purchase"]'); pg.wait_for_timeout(4000)
        pg.evaluate("(cid) => { Route.apply('#/c/' + cid + '/dash'); }", cid); pg.wait_for_timeout(2000)
        pg.evaluate("() => { S.bank = null; }")
        for _ in range(10):   # the page quiet first (the client's books and ledgers read after it opened draw it too)
            pg.evaluate("() => { window.__rc.n = 0; }"); pg.wait_for_timeout(1500)
            if not pg.evaluate("window.__rc.n"): break
        purchase(0); pg.wait_for_timeout(5000)
        drawn = pg.evaluate("window.__rc.n"); rows = pg.locator("#app table.revtbl tbody tr").count()
        # (rows: the review table draws its first 100 bills, and more as it is scrolled: next-fix-purchase-click)
        ok(drawn <= 2 and rows >= 100 and pg.evaluate("() => !!B() && B().cid === S.coId && !B().loading"), "3. Purchase from the sidebar: the page drawn %d times (at most 2; 5-8 before), %d rows shown, the bank's data read" % (drawn, rows))
        dm = []
        for _ in range(3):
            dm.append(pg.evaluate("(cid) => { const es = Object.values(D(cid).entries).filter(e => e.status === 'draft'); const t = performance.now(); memoScope(() => es.forEach(e => findDuplicate(e, cid))); return Math.round(performance.now() - t); }", cid))
            if dm[-1] <= DUP_MS and dm[-1] * 3 <= d["oldMs"]: break
        ok(min(dm) <= max(DUP_MS, 1) and min(dm) * 3 <= d["oldMs"], "   every draft's duplicate check, in one drawing: %d ms (at most %d, and a third of the check before, %d ms here), tries %s" % (min(dm), DUP_MS, d["oldMs"], dm))
        # 4. Post to Tally of every ready line, with a stand-in for the bridge
        pg.click('#side button[data-side="Bank"]'); pg.wait_for_timeout(5000)
        pg.click('#app [role=tab]:has-text("Ready to post")'); pg.wait_for_timeout(1500)
        STUB = """() => { window.ensureTallyCompany = async () => 'ZZ MADE UP CO'; window.bankSentHeal = async () => ({n: 0, rows: []});
          window.bankGoneAsk = async (b, ids) => ids; window.bankLedgerReady = () => 'ICICI Bank'; window.dupCopy = async () => null;
          Bridge.st.allowImport = true; const b = B(); b.ledgers.live = true;
          // (since 5528af5e1 the press itself settles the Tally company and the bank account's ledger first, a person's
          // confirmation each: given here as the owner would, once)
          const co = CO(b.cid); choiceConfirm(co, 'postTo', 'ZZ MADE UP CO'); choiceConfirm(co, 'bank:' + curStmt().acctId, 'ICICI Bank'); b.ledgers.importedAt = new Date().toISOString(); window.__sent = 0; window.__saves = 0;
          if (!window.__sf){ window.__sf = Store.saveFirm; Store.saveFirm = function(){ window.__saves++; return window.__sf.apply(this, arguments); }; }
          Bridge.post = (req, prog) => new Promise(res => { let i = 0; const n = req.vouchers.length; const t = setInterval(() => { i += 100; prog({total: n, done: Math.min(i, n)});
            if (i >= n){ clearInterval(t); window.__sent = n; res({results: req.vouchers.map((v, k) => ({id: v.id, ok: true, verified: true, guid: 'g-' + v.id, vchNumber: String(k + 1)}))}); } }, 40); });
          Bridge.on = () => true; Bridge.up = () => true; render(); }"""
        pg.evaluate(STUB); pg.wait_for_timeout(1500)
        ready = pg.evaluate("() => B().rows.filter(r => r.state === 'ready').length")
        log0 = pg.evaluate("() => (S.firm.postLog || []).length")
        def post(k):
            pg.evaluate("() => { window.__lf = []; window.__saves = 0; }")
            pg.click('#app [data-bank-post]')
            def undo():
                pg.evaluate("() => { const b = B(); b.rows.forEach(r => { if (r.state === 'sent' && /^g-/.test((r.tally || {}).guid || '')){ r.state = 'ready'; delete r.tally; } }); b.postedTags = {}; b.postReport = null; S.firm.postLog = []; render(); }")
                pg.wait_for_timeout(1500)
            return undo if k < 2 else None
        best, tries = frames(pg, post, 9000, POST_MS)
        sent = pg.evaluate("() => B().rows.filter(r => r.state === 'sent' && /^g-/.test((r.tally || {}).guid || '')).length")
        logn = pg.evaluate("() => (S.firm.postLog || []).filter(x => x.what === 'bank' && x.action === 'posted').length"); saves = pg.evaluate("window.__saves")
        ok(best <= POST_MS, "4. Post to Tally of %d ready lines: the longest frame %d ms (at most %d; 4-6 s before), tries %s" % (ready, best, POST_MS, tries))
        ok(sent == ready and logn == ready and 1 <= saves <= 20, "   each line sent (%d), each in the firm's log of postings (%d), the firm saved %d times (once a line before)" % (sent, logn, saves))
        br.close()
finally:
    srv.shutdown(); shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
