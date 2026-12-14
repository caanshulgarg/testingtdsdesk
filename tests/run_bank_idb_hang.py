"""python3 tests/run_bank_idb_hang.py - next-fix-bank-idb: Sentry FINCOM-APP-STAGING-1F (staging 14-Dec-2026, release
fincom-app-21558d631, route client/bank): "Page blocked", one frame of 2,381 ms, all of it FinCom's script, the longest
script legacy.js:IDBTransaction.oncomplete at pos 176664 (IDBStore.tx's oncomplete, src/js/00-core.js: the code run in
the microtasks after a write to this browser's work store ended).

The write was Trash.put's (src/js/23 deleteStatement: a statement removed from the Bank page is kept to put back), and
the code after it drew the page (render) with the open statement. In that drawing every line needing a ledger asked
NewLed.guess (src/js/96-bank-newled.js: the "Create new ledgers (n)" button and each line's tag), and each guess
asked NewLed.groups, which went through every ledger of the client's list: lines x ledgers, 1.3 s of a 4x slower CPU
with 1,500 lines and 4,188 ledgers (3.8 s under the profiler; groupFor > groups 3.5 s of it).

In the built app (TDSDESK_SITE, default app/dist-test), made-up data only: a client with books of NV (15,000) made-up
entries (tests/mis_big_books.py's Day Book and masters, copied: 4,188 ledgers) and four statements of NR (1,500) lines
each (a quarter needing a ledger, the party names made up), its Bank page open on one of them. With the computer 4x
slower (SPEED_CPU), a statement that is not the open one is deleted (deleteStatement, as "Remove this upload" does):
 - the script run when the store's transaction ends (invoker IDBTransaction.oncomplete) within ONCOMPLETE_MS (400), and
   no frame from the press until the page is drawn over FRAME_MS (600);
 - the statement leaves the list and is kept to put back (Trash), the open statement and its lines as before;
 - the page is the same: "Create new ledgers (n)" the same n as worked out afresh, each line's group the same as the
   groups worked out afresh (Sundry Debtors / Sundry Creditors as the list spells them), and after the list changes
   (a ledger with a new group, the list's own "SUNDRY CREDITORS" spelling) the groups follow it.
Made-up data only. IDBHANG_PORT (8613), SPEED_CPU (4), ONCOMPLETE_MS (400), FRAME_MS (600), NV (15000), NR (1500),
BIG_DIR (a folder with mis_big_books.py's Master.xml and DayBook.xml), IDBHANG_PROFILE=1 (where the time went). Run on the React build:
TDSDESK_SITE=../app/dist-test python3 run_bank_idb_hang.py"""
import os, sys, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("IDBHANG_PORT") or 8613)
CPU = float(os.environ.get("SPEED_CPU") or 4)
ONCOMPLETE_MS = int(os.environ.get("ONCOMPLETE_MS") or 400)
FRAME_MS = int(os.environ.get("FRAME_MS") or 600)
NV = int(os.environ.get("NV") or 15000)
NR = int(os.environ.get("NR") or 1500)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the client, its books (kept in this browser's store as a save keeps them) and its four statements (in the bank store)
SEED = r"""async ([nv, nr]) => {
  const c = newCompany({name: "ZZ Bank Store Traders", gstin: "07AAGCL4827M1Z3"}); c.id = "cIdb";
  c.bankAccounts = [0, 1, 2, 3].map(i => ({id: "a" + i, bank: "Zeta Bank", acct: "00998877665" + i, last4: "665" + i, ledger: "Zeta Bank " + i}));
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c);
  const get = async u => new Blob([await (await fetch(u)).arrayBuffer()], {type: "text/xml"});
  const ms = await Books.importMasters(await get("/__big/Master.xml")), db = await Books.importDayBook(await get("/__big/DayBook.xml"));
  const out = [];
  for (let j = 0; out.length < nv; j++) for (const v of db.vouchers){ if (out.length >= nv) break; const w = j ? JSON.parse(JSON.stringify(v)) : v; if (j){ w.id = v.id + "-" + j; if (w.guid) w.guid = v.guid + "-" + j; } out.push(w); }
  const b = {cid: c.id, vouchers: out, challans: [], alloc: {}, meta: Object.assign({}, db.meta), ledInfo: ms.info, under: ms.under, groups: ms.groups, groupInfo: ms.groupInfo, states: ms.states, gstins: ms.gstins, pans: ms.pans};
  b.map = Books.mapLedgers(b.vouchers, {});
  await Books.saveHere(c.id, b);
  const SY = ["ka", "ri", "mo", "ta", "ve", "lu", "si", "no", "pa", "de", "zo", "ha", "mi", "ru", "be", "fi", "go"];
  const word = n => { let s = ""; do { s += SY[n % SY.length]; n = Math.floor(n / SY.length); } while (n); return s.toUpperCase(); };
  const stmts = [], keys = {};
  for (let s = 0; s < 4; s++){
    const sid = "st" + s, rows = [];
    for (let i = 0; i < nr; i++){
      const d = "2026-" + String(4 + (i % 6)).padStart(2, "0") + "-" + String(1 + i % 28).padStart(2, "0"), amt = 500 + ((i * 7919 + s * 13) % 90000) + (i % 4) * 0.25;
      const party = word(i % 700 + 40) + " " + word((i * 7) % 300 + 20) + " TRADERS", open = i % 4 === 0;
      rows.push({id: sid + "-" + i, fp: "fp-idb-" + sid + "-" + i, date: d, debit: i % 3 ? amt : 0, credit: i % 3 ? 0 : amt, balance: 0,
        narr: "NEFT/N" + (900000 + i * 31 + s) + "/" + party + "/MADE UP", dec: {name: party, mode: "NEFT", utr: "N" + (900000 + i * 31 + s)},
        ledger: open ? "" : "Zeta Bank Charges", state: open ? "attention" : "ready", balOk: true, userSet: !open});
      keys["idb|" + sid + "|" + i] = sid;
    }
    stmts.push({id: sid, acctId: "a" + s, bank: "Zeta Bank", acct: "00998877665" + s, from: "2026-04-01", to: "2026-09-30", n: rows.length, fileName: "made-up-statement-" + s + ".csv", counts: countStates(rows)});
    await BankDB.set("stmt:" + c.id + ":" + sid, rows);
  }
  await BankDB.set("stmts:" + c.id, stmts); await BankDB.set("keys:" + c.id, keys);
  return out.length; }"""
OPEN = """async (cid) => { await openCompany(cid); S.tab = 'bank'; await loadBank(cid); if (B().cur !== 'st3') await openStatement('st3'); render();
  return [S.books && S.books.cid === cid && (S.books.vouchers || []).length, B().stmts.length, B().rows.length, (Ledgers.list(cid) || []).length]; }"""
# every frame over 50 ms and its scripts (as the hang watch reads them, app/src/hangWatch.js)
WATCH = """() => { window.__lf = []; if (window.__o) return; window.__o = 1;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration < 50) return; window.__lf.push({d: Math.round(e.duration),
    sc: e.scripts.map((x) => [Math.round(x.duration), x.invoker || '', x.sourceFunctionName || '', (x.sourceURL || '').split('/').pop().split('?')[0]])}); })).observe({type: 'long-animation-frame'}); }"""
# the page as drawn, and the groups and guesses worked out afresh (no list kept): the same?
FRESH = """() => { const b = B(), list = Ledgers.list(b.cid) || [], seen = new Set();
  const groups = [].concat((b.ledgers && b.ledgers.groups) || [], list.map(l => l.group), TALLY_GROUPS).filter(g => g && !seen.has(String(g).toLowerCase()) && seen.add(String(g).toLowerCase()));
  const gf = (dir) => { const g = dir === 'in' ? 'Sundry Debtors' : 'Sundry Creditors'; return groups.find(x => x.toLowerCase() === g.toLowerCase()) || g; };
  const want = b.rows.filter(r => NewLed.open(r) && hasLedgerList() && NewLed.nameOf(r)).map(r => [r.id, NewLed.nameOf(r), gf(NewLed.dir(r))]);
  const got = b.rows.map(r => [r.id, NewLed.guess(r)]).filter(x => x[1]).map(x => [x[0], x[1].name, x[1].group]);
  const btn = document.querySelector('#app [data-nl-all]');
  return {same: JSON.stringify(want) === JSON.stringify(got) && JSON.stringify(NewLed.groups()) === JSON.stringify(groups), n: want.length, btn: btn ? +btn.dataset.n : -1,
    shown: b.rows.filter(r => r.state === 'attention' && NewLed.guess(r)).length, groups: [gf('in'), gf('out'), NewLed.groupFor('in'), NewLed.groupFor('out')]}; }"""

# (IDBHANG_PROFILE=1: the functions that took the most time in each long task of the delete; as run_bank_upload_hang.py)
def profile_top(prof, n=int(os.environ.get("IDBHANG_TOP") or 12)):
    # the samples split into tasks at the idle ones; for each long task, the functions it spent its time in
    nodes = {x["id"]: x for x in prof["nodes"]}; parent = {}
    for x in prof["nodes"]:
        for c in x.get("children") or []: parent[c] = x["id"]
    name = lambda f: "%s %s:%d:%d" % (f["functionName"] or "(anon)", f["url"].rsplit("/", 1)[-1].split("?")[0], f["lineNumber"], f["columnNumber"])
    dt = prof.get("timeDeltas") or []; smp = prof.get("samples") or []
    tasks, cur = [], None
    for i, sid in enumerate(smp):
        d = dt[i + 1] if i + 1 < len(dt) else 0
        if nodes[sid]["callFrame"]["functionName"] == "(idle)":
            if cur: tasks.append(cur); cur = None
            continue
        cur = cur or {"ms": 0, "incl": {}}; cur["ms"] += d / 1000
        seen, x = set(), sid
        while x is not None:
            k = name(nodes[x]["callFrame"])
            if k not in seen and not k.startswith("("): seen.add(k); cur["incl"][k] = cur["incl"].get(k, 0) + d / 1000
            x = parent.get(x)
    if cur: tasks.append(cur)
    return [(t["ms"], sorted(t["incl"].items(), key=lambda kv: -kv[1])[:n]) for t in sorted(tasks, key=lambda t: -t["ms"])[:4] if t["ms"] > 100]

def run(br, base):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
    ctx.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
    pg.goto(base); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(800)
    n = pg.evaluate(SEED, [NV, NR])
    # opened afresh, as after a reload: the books and the statements read from this browser's stores
    pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(1500)
    got = pg.evaluate(OPEN, "cIdb"); pg.wait_for_timeout(6000)
    ok(got[0] == NV and got[1] == 4 and got[2] == NR and got[3] > 4000, "the client's books (%d made-up entries), 4 statements of %d lines, %d ledgers; statement st3 open (%s)" % (n, NR, got[3], got))
    f0 = pg.evaluate(FRESH)
    ok(f0["same"] and f0["n"] > 0 and f0["btn"] == f0["n"], "before: every line's new-ledger guess and group as worked out afresh; Create new ledgers (%d) of %d (%s)" % (f0["btn"], f0["n"], f0["groups"]))
    cdp = ctx.new_cdp_session(pg); cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
    pg.evaluate(WATCH); pg.wait_for_timeout(1000); pg.evaluate("() => window.__lf.splice(0)")
    print("A statement that is not the open one deleted (Trash.put, then the page drawn), the computer %gx slower" % CPU)
    prof = os.environ.get("IDBHANG_PROFILE")
    if prof: cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 500}); cdp.send("Profiler.start")
    done = pg.evaluate("() => deleteStatement('st1', 'made-up: removed in a test')")
    pg.wait_for_timeout(3000)
    lf = pg.evaluate("() => window.__lf.splice(0)")
    if prof:
        for ms, top in profile_top(cdp.send("Profiler.stop")["profile"]):
            print("    a task of %d ms (profiled):" % ms); [print("      %7.0f ms  %s" % (v, k)) for k, v in top]
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    oc = [s for f in lf for s in f["sc"] if s[1] == "IDBTransaction.oncomplete"]
    top_oc = max([s[0] for s in oc] + [0]); top_f = max([f["d"] for f in lf] + [0])
    for f in sorted(lf, key=lambda x: -x["d"])[:3]: print("    frame %d ms: %s" % (f["d"], f["sc"][:3]))
    ok(done is True, "the statement is deleted (%s)" % done)
    ok(top_oc <= ONCOMPLETE_MS, "the script after the store's transaction ended (IDBTransaction.oncomplete) within %d ms: %d ms" % (ONCOMPLETE_MS, top_oc))
    ok(top_f <= FRAME_MS, "no frame over %d ms from the delete until the page is drawn: %d ms" % (FRAME_MS, top_f))
    st = pg.evaluate("""async () => { const b = B(), t = await Trash.list(b.cid, 'statement');
      return {ids: b.stmts.map(s => s.id), cur: b.cur, rows: b.rows.length, trash: t.length && t[0].data && t[0].data.st ? t[0].data.st.id : (t[0] && t[0].label) || '', drawn: !!document.querySelector('#app [data-nl-all]')}; }""")
    ok(st["ids"] == ["st0", "st2", "st3"] and st["cur"] == "st3" and st["rows"] == NR and st["trash"] and st["drawn"], "it leaves the list and is kept to put back; st3 still open with its %d lines, drawn (%s)" % (NR, st))
    f1 = pg.evaluate(FRESH)
    ok(f1["same"] and f1["btn"] == f0["btn"] and f1["groups"] == f0["groups"], "after: the same guesses and groups as worked out afresh; Create new ledgers (%d) (%s)" % (f1["btn"], f1["groups"]))
    # the list changes: a ledger of a new group, and the creditors' group as this list spells it; the groups follow
    pg.evaluate("""() => { const b = B(), l = Ledgers.list(b.cid); l.unshift({name: 'Made Up Vendor Zq', group: 'SUNDRY CREDITORS'}, {name: 'Made Up Group Ledger', group: 'Made Up Group Zq'}); Ledgers.ver++; render(); }""")
    f2 = pg.evaluate(FRESH)
    ok(f2["same"] and f2["groups"][1] == f2["groups"][3] and "Made Up Group Zq" in pg.evaluate("() => NewLed.groups()"), "a ledger added to the list in place: the groups follow it (%s)" % f2["groups"])
    pg.evaluate("""() => { const b = B(); b.ledgers = Object.assign({}, b.ledgers, {groups: ['sundry debtors'].concat((b.ledgers && b.ledgers.groups) || [])}); render(); }""")
    f3 = pg.evaluate(FRESH)
    ok(f3["same"] and f3["groups"][2] == "sundry debtors", "the bank's own groups changed: followed too (%s)" % f3["groups"])
    ctx.close()

root = tempfile.mkdtemp(prefix="bankidb-")
try:
    os.symlink(os.path.abspath(SITE), os.path.join(root, "review"))
    big = os.environ.get("BIG_DIR")
    if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
        big = os.path.join(root, "bigxml")
        subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
    os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"])
        run(br, "http://localhost:%d/review/" % PORT)
        br.close()
    srv.shutdown()
finally:
    shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
