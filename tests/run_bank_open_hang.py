"""python3 tests/run_bank_open_hang.py - next-fix-bank-open: opening a statement on the Bank page of a large client held
the page for 6-10 s in ONE task at a 4x slower CPU (found with run_bank_idb_hang.py's books: 15,000 made-up entries,
4,188 ledgers; a statement of 1,500 lines, a quarter needing a ledger), under IDBRequest.onsuccess (BankDB.get in
openStatement): suggestAll(b.rows, true) matched every open line's party name against every ledger of the list
(suggestRow: nameSim for each ledger, lines x ledgers; 9.6 s of the 20 s task at 4x under the profiler), and its drawing
asked NewLed.guess of every open line (NewLed.similar: nameSim with every ledger again, 8.3 s; NewLed.groupFor, 2.1 s).
Now (src/js/21 nearLedgers, src/js/22 bankSuggestSoft) the ledgers like a name are found by an index, the statement is
drawn first (its first lines, bankDrawSoft) and its lines suggested after in parts, each a task, then the new ledgers
offered worked out in parts too before they are drawn. The drawing after needs NewLed's groups kept (next-fix-bank-idb).

In the built app (TDSDESK_SITE, default app/dist-test), made-up data only: a client with books of NV (15,000) made-up
entries (tests/mis_big_books.py's Day Book and masters: 4,188 ledgers) and three statements of NR (1,500) lines, every
fourth needing a ledger (its party a ledger's own name, the name with a letter changed, cut short, as a UPI handle, or
made up). With the computer SPEED_CPU (4) times slower:
 - the Bank page opened (loadBank: the newest statement read from this browser's store and suggested), then another
   statement chosen (openStatement): no task over TASK_MS (400) in either, and the statement's lines on the page within
   SHOW_MS (2,500) of each;
 - every line's suggestion once all are made exactly as before the fix: REF (default tests/fixtures/bank_open_ref.json,
   made by the app before the fix with BANKOPEN_SAVE_REF=1: a digest of each line's ledger, level and everything else a
   suggestion sets), and the same as suggestAll gives in one go for a copy of the lines.
Made-up data only. BANKOPEN_PORT (8617), SPEED_CPU, TASK_MS, SHOW_MS, NV, NR, BIG_DIR (a folder with mis_big_books.py's
Master.xml and DayBook.xml), BANKOPEN_PROFILE=1 (where the time of the long tasks went). Run on the React build:
TDSDESK_SITE=../app/dist-test python3 run_bank_open_hang.py"""
import os, sys, json, shutil, hashlib, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BANKOPEN_PORT") or 8617)
CPU = float(os.environ.get("SPEED_CPU") or 4)
TASK_MS = int(os.environ.get("TASK_MS") or 400)
SHOW_MS = int(os.environ.get("SHOW_MS") or 2500)
NV = int(os.environ.get("NV") or 15000)
NR = int(os.environ.get("NR") or 1500)
REF = os.environ.get("REF") or os.path.join(HERE, "fixtures", "bank_open_ref.json")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
# a line's suggestion as the reference keeps it: [id, ledger, level, digest of the rest] in 10 hex digits
dig = lambda x: hashlib.sha1(json.dumps(x, separators=(",", ":")).encode()).hexdigest()[:10]
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the client, its books (kept in this browser's store as a save keeps them) and three statements (in the bank store)
SEED = r"""async ([nv, nr]) => {
  const c = newCompany({name: "ZZ Bank Open Traders", gstin: "07AAGCL4827M1Z3"}); c.id = "cOpen";
  c.bankAccounts = [0, 1, 2].map(i => ({id: "a" + i, bank: "Zeta Bank", acct: "00998877665" + i, last4: "665" + i, ledger: "Zeta Bank " + i}));
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c);
  const get = async u => new Blob([await (await fetch(u)).arrayBuffer()], {type: "text/xml"});
  const ms = await Books.importMasters(await get("/__big/Master.xml")), db = await Books.importDayBook(await get("/__big/DayBook.xml"));
  const out = [];
  for (let j = 0; out.length < nv; j++) for (const v of db.vouchers){ if (out.length >= nv) break; const w = j ? JSON.parse(JSON.stringify(v)) : v; if (j){ w.id = v.id + "-" + j; if (w.guid) w.guid = v.guid + "-" + j; } out.push(w); }
  const b = {cid: c.id, vouchers: out, challans: [], alloc: {}, meta: Object.assign({}, db.meta), ledInfo: ms.info, under: ms.under, groups: ms.groups, groupInfo: ms.groupInfo, states: ms.states, gstins: ms.gstins, pans: ms.pans};
  b.map = Books.mapLedgers(b.vouchers, {});
  await Books.saveHere(c.id, b);
  // the parties' names as the bank writes them: the ledger's own, a letter changed, cut short, a UPI handle, made up
  const parties = Object.keys(ms.info).filter(n => /Traders \d|Supplies \d/.test(n)).sort();
  const SY = ["ka", "ri", "mo", "ta", "ve", "lu", "si", "no", "pa", "de", "zo", "ha", "mi", "ru", "be", "fi", "go"];
  const word = n => { let s = ""; do { s += SY[n % SY.length]; n = Math.floor(n / SY.length); } while (n); return s.toUpperCase(); };
  const stmts = [], keys = {};
  for (let s = 0; s < 3; s++){
    const sid = "st" + s, rows = [];
    for (let i = 0; i < nr; i++){
      const d = "2026-" + String(4 + (i % 6)).padStart(2, "0") + "-" + String(1 + i % 28).padStart(2, "0"), amt = 500 + ((i * 7919 + s * 13) % 90000) + (i % 4) * 0.25;
      const open = i % 4 === 0, k = (i / 4 + s) % 6, led = parties[(i * 37 + s * 101) % parties.length].toUpperCase();
      const party = k === 0 ? led : k === 1 ? led.slice(0, 3) + (led[3] === "A" ? "E" : "A") + led.slice(4) : k === 2 ? led.replace(/\s+/g, "").slice(0, 11) : word(i % 700 + 40) + " " + word((i * 7) % 300 + 20) + " TRADERS";
      const narr = k === 4 ? "UPI/" + (700000000 + i * 31 + s) + "/" + led.toLowerCase().replace(/[^a-z]/g, "").slice(0, 14) + "@okzeta/PAYMENT" : "NEFT/N" + (900000 + i * 31 + s) + "/" + party + "/MADE UP";
      rows.push({id: sid + "-" + i, fp: "fp-open-" + sid + "-" + i, date: d, debit: i % 3 ? amt : 0, credit: i % 3 ? 0 : amt, balance: 0,
        narr, dec: decodeNarr(narr, c.name), ledger: open ? "" : "Zeta Bank Charges", state: open ? "attention" : "ready", balOk: true, userSet: !open});
      keys["open|" + sid + "|" + i] = sid;
    }
    stmts.push({id: sid, acctId: "a" + s, bank: "Zeta Bank", acct: "00998877665" + s, from: "2026-04-01", to: "2026-09-30", n: rows.length, fileName: "made-up-statement-" + s + ".csv", counts: countStates(rows)});
    await BankDB.set("stmt:" + c.id + ":" + sid, rows);
  }
  await BankDB.set("stmts:" + c.id, stmts); await BankDB.set("keys:" + c.id, keys);
  return out.length; }"""
# every frame over 50 ms and its scripts (as the hang watch reads them, app/src/hangWatch.js), and every task over 50 ms
WATCH = """() => { window.__lf = []; window.__lt = []; if (window.__o) return; window.__o = 1;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration < 50) return; window.__lf.push({d: Math.round(e.duration),
    sc: e.scripts.map((x) => [Math.round(x.duration), x.invoker || '', x.sourceFunctionName || '', (x.sourceURL || '').split('/').pop().split('?')[0]])}); })).observe({type: 'long-animation-frame'});
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lt.push(Math.round(e.duration)))).observe({type: 'longtask'}); }"""
# the statement's lines on the page: polled from the press, the time they first show
SHOWN = """(sid) => new Promise((r) => { const t0 = window.__t0; const go = () => { const b = B();
  if (b && b.cur === sid && !b.loading && document.querySelectorAll('#app tbody tr[data-rid^="' + sid + '-"]').length >= 5) return r(Math.round(performance.now() - t0));
  if (performance.now() - t0 > 60000) return r(-1); setTimeout(go, 20); }; go(); })"""
# every suggestion made: no line left to suggest (the page's own mark while it suggests in parts, if it has one)
DONE = """() => new Promise((r) => { const t0 = performance.now(); const go = () => { const b = B();
  if (b && !b.loading && !b.sugRun) return r(Math.round(performance.now() - t0)); if (performance.now() - t0 > 120000) return r(-1); setTimeout(go, 50); }; go(); })"""
# each line's suggestion: [id, ledger, level, a digest of every other field a suggestion sets]
SUGS = """() => { const h = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x.toString(16); };
  return B().rows.map((r) => [r.id, r.ledger || '', r.level || '', h(JSON.stringify([r.state, r.why, r.source, r.srcLabel, r.vtype, r.billId || null, r.billRef || '', r.tdsAtPay || 0, r.salesIds || null, r.splits || [], r.userSet || false, r.ruleId || null]))]); }"""
# the same lines, read again from the store and suggested in one go (suggestAll on a copy, the page's lines untouched)
ONEGO = """async (sid) => { const b = B(), was = b.rows, rows = (await BankDB.get('stmt:' + b.cid + ':' + sid)) || [];
  b.rows = rows; try { suggestAll(rows, true); } finally { b.rows = was; }
  const h = (s) => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0; return x.toString(16); };
  return rows.map((r) => [r.id, r.ledger || '', r.level || '', h(JSON.stringify([r.state, r.why, r.source, r.srcLabel, r.vtype, r.billId || null, r.billRef || '', r.tdsAtPay || 0, r.salesIds || null, r.splits || [], r.userSet || false, r.ruleId || null]))]); }"""

FN, UNDER = os.environ.get("BANKOPEN_FN"), os.environ.get("BANKOPEN_UNDER")
def profile_top(prof, n=int(os.environ.get("BANKOPEN_TOP") or 14)):
    # (as run_bank_idb_hang.py) the samples split into tasks at the idle ones; for each long task, its functions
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
        # (BANKOPEN_UNDER: the frames' own time under that function, by frame)
        if UNDER:
            chain, y = [], sid
            while y is not None: chain.append(nodes[y]["callFrame"]); y = parent.get(y)
            if any(f["functionName"] == UNDER for f in chain): k = "  [%s] %s" % (UNDER, name(chain[0])); cur["incl"][k] = cur["incl"].get(k, 0) + d / 1000
        while x is not None:
            k = name(nodes[x]["callFrame"])
            if k not in seen and not k.startswith("("): seen.add(k); cur["incl"][k] = cur["incl"].get(k, 0) + d / 1000
            # (BANKOPEN_FN: the callers of that function, two frames up)
            if FN and nodes[x]["callFrame"]["functionName"] == FN and parent.get(x) is not None:
                p1 = parent[x]; p2 = parent.get(p1); c = "  <- " + name(nodes[p1]["callFrame"]) + (" <- " + name(nodes[p2]["callFrame"]) if p2 is not None else "")
                if c not in seen: seen.add(c); cur["incl"][c] = cur["incl"].get(c, 0) + d / 1000
            x = parent.get(x)
    if cur: tasks.append(cur)
    return [(t["ms"], sorted(t["incl"].items(), key=lambda kv: -kv[1])[:n]) for t in sorted(tasks, key=lambda t: -t["ms"])[:3] if t["ms"] > 100]

def slow(pg, cdp, what, js, arg, sid):
    """js run with the computer CPU times slower: the longest task and frame, and when the lines showed"""
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
    pg.evaluate(WATCH); pg.wait_for_timeout(500); pg.evaluate("() => { window.__lf.splice(0); window.__lt.splice(0); }")
    prof = os.environ.get("BANKOPEN_PROFILE")
    if prof: cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 500}); cdp.send("Profiler.start")
    pg.evaluate("([js, a]) => { window.__t0 = performance.now(); (0, eval)(js)(a); }", [js, arg])
    shown = pg.evaluate(SHOWN, sid)
    done = pg.evaluate(DONE)
    pg.wait_for_timeout(1500)
    lf, lt = pg.evaluate("() => [window.__lf.splice(0), window.__lt.splice(0)]")
    if prof:
        for ms, top in profile_top(cdp.send("Profiler.stop")["profile"]):
            print("    a task of %d ms (profiled):" % ms); [print("      %7.0f ms  %s" % (v, k)) for k, v in top]
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    top_t = max(lt + [0]); top_f = max([f["d"] for f in lf] + [0])
    for f in sorted(lf, key=lambda x: -x["d"])[:2]: print("    frame %d ms: %s" % (f["d"], f["sc"][:3]))
    print("  %s: longest task %d ms, longest frame %d ms, lines shown after %d ms, every suggestion made %d ms later" % (what, top_t, top_f, shown, done))
    ok(top_t <= TASK_MS, "%s, the computer %gx slower: no task over %d ms (%d ms)" % (what, CPU, TASK_MS, top_t))
    ok(0 <= shown <= SHOW_MS, "%s: the statement's lines on the page within %d ms (%d ms)" % (what, SHOW_MS, shown))
    ok(done >= 0, "%s: every suggestion made (%d ms after the lines showed)" % (what, done))

def run(br, base):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
    ctx.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
    pg.goto(base); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(800)
    n = pg.evaluate(SEED, [NV, NR])
    # opened afresh, as after a reload: the books and the statements read from this browser's stores
    pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(1500)
    got = pg.evaluate("""async (cid) => { await openCompany(cid); Ledgers.list(cid); return [S.books && S.books.cid === cid && (S.books.vouchers || []).length, (Ledgers.list(cid) || []).length]; }""", "cOpen")
    pg.wait_for_timeout(5000)
    got = pg.evaluate("(cid) => [S.books && S.books.cid === cid && (S.books.vouchers || []).length, (Ledgers.list(cid) || []).length]", "cOpen")
    ok(got[0] == NV and got[1] > 4000, "the client's books: %d made-up entries, %d ledgers (%s)" % (n, got[1], got))
    cdp = ctx.new_cdp_session(pg)
    print("The Bank page opened (the newest statement, st2), then statement st0 chosen; the computer %gx slower" % CPU)
    slow(pg, cdp, "the Bank page opened", "(cid) => { S.tab = 'bank'; loadBank(cid); }", "cOpen", "st2")
    s2 = pg.evaluate(SUGS)
    slow(pg, cdp, "another statement chosen", "(sid) => openStatement(sid)", "st0", "st0")
    s0 = pg.evaluate(SUGS)
    one2, one0 = pg.evaluate(ONEGO, "st2"), pg.evaluate(ONEGO, "st0")
    have = {"st2": s2, "st0": s0}
    sug = lambda rows: sum(1 for r in rows if r[1])
    print("  lines given a ledger: st2 %d of %d, st0 %d of %d" % (sug(s2), len(s2), sug(s0), len(s0)))
    ok(len(s2) == NR and len(s0) == NR and sug(s2) > 50 and sug(s0) > 50, "both statements' %d lines, many of the open ones suggested a ledger (%d, %d)" % (NR, sug(s2), sug(s0)))
    ok(s2 == one2 and s0 == one0, "every line's suggestion as suggestAll gives in one go for the same lines (%d, %d differ)" % (sum(1 for a, b in zip(s2, one2) if a != b), sum(1 for a, b in zip(s0, one0) if a != b)))
    if os.environ.get("BANKOPEN_SAVE_REF"):
        os.makedirs(os.path.dirname(REF), exist_ok=True)
        with open(REF, "w") as f: json.dump({"nv": NV, "nr": NR, "lines": {k: [dig(x) for x in v] for k, v in have.items()}}, f, separators=(",", ":"))
        print("  (the suggestions saved as the reference: %s)" % REF)
    ref = json.load(open(REF)) if os.path.exists(REF) else None
    if ref and ref.get("nv") == NV and ref.get("nr") == NR:
        for sid in ("st2", "st0"):
            diff = [a for a, b in zip(have[sid], ref["lines"][sid]) if dig(a) != b]
            for a in diff[:3]: print("    %s now %s, not as before" % (sid, a))
            ok(len(have[sid]) == len(ref["lines"][sid]) and not diff, "%s: every line's suggestion exactly as before the fix (%d of %d differ)" % (sid, len(diff), len(have[sid])))
    else: ok(False, "the suggestions before the fix (%s) for NV %d, NR %d" % (REF, NV, NR))
    ctx.close()

root = tempfile.mkdtemp(prefix="bankopen-")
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
