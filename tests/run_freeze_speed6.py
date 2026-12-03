"""python3 tests/run_freeze_speed6.py - the "Page blocked" freezes of 03-Dec-2026 (next-fix-freezes-6).

A. Client setup › Company with many new suppliers (suppliers on drafts, not yet in the supplier list): 7.8-12 s on every
   drawing of the page (a profile on staging). Reproduced with run_freeze_speed4.py's made-up firm (the fixture's large books:
   51,758 entries, 4,191 ledgers; 412 clients; 2,500 bills on the large client: 750 new suppliers) at a 4x slower CPU:
   4.5-5.3 s each drawing here before. The page counts the new suppliers (pendingSuppliers, src/js/99), and each one's Tally
   ledger (supplierInTally, src/js/01) went through every ledger's GSTIN and PAN and made the set of every ledger name
   again. Now the books' ledgers are keyed once a call (supplierTallyIndex), each supplier a few lookups.
B. The Tally page (route home/tally): a live heartbeat (Realtime's broadcast "beat", TLight.beatIn) drawing the page again
   took 3.6 s on staging (soonGo). Reproduced with tally_shapes.py's made-up firm signed in to a stand-in of FinCom's cloud,
   with 400 more made-up clients each linked to its own made-up company (run_hang_link_names.py's firm, every company its
   made-up GUID), at a 4x slower CPU: 1.5-1.9 s before. Each row asked for the companies open anywhere (every company's row
   copied each time), each company's wait words (this login's bridge worked out again each time) and every computer's open
   names matched to each company through the link records; now once a drawing (perRender), and the link record's names of
   a list matched once (LinkRec.sameIndex / sameIn); the background working-out of the rows in one memo (memoJob).
C. (told, not checked) A client opened from the Clients page (its "Tally: ..." line, div[data-client-tally-co]): 2.07 s on
   staging; not reproduced here over 1 s on the client's Overview (the times are said).
Made-up data only. Checks:
  EA1. every new supplier's Tally ledger and the whole list (pendingSuppliers) the same with the keyed ledgers as with the
       scans of before (supplierInTally without the keys), for every draft's supplier and for made-up ones by a ledger's
       GSTIN, PAN and name in other spellings; and the check can fail: keys with names taken out differ;
  SA1/SA2. Client setup › Company opened, then drawn again, at a 4x slower CPU: the longest frame within SETUP_MS (400);
  EB1. the link record's answers (nameOf, ofName, isName, same) as its code before (run_hang_link_names.py's reference);
  EB2. LinkRec.sameIn of each computer's open names as names.some(same) for every company name and other spellings; and
       the check can fail (each list's first name taken out of its keys);
  EB3. the Tally page's table and its words the same with the drawing's memos as with every memo off (perRender working
       out each time: the code before for every memo of this change), after the rows are worked out again both ways;
  SB1. a live beat on the Tally page at a 4x slower CPU: the longest frame within BEAT_MS (400) in the 4 s after.
Each timing tried up to 3 times, the best kept (a shared machine), every try said.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_freeze_speed6.py"""
import os, sys, json, copy, shutil, datetime, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
import tally_shapes as TS
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("FREEZE_PORT") or 8426)
CPU = float(os.environ.get("FREEZE_CPU") or 4)
SETUP_MS = int(os.environ.get("SETUP_MS") or 400)
BEAT_MS = int(os.environ.get("BEAT_MS") or 400)
N = int(os.environ.get("N") or 400)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def part(f, name):
    return open(os.path.join(HERE, f)).read().split(name + ' = """', 1)[1].split('"""', 1)[0]
SEED = part("run_hang_gst_year.py", "SEED").replace("\\\\", "\\")
BILLS_JS = part("run_freeze_speed.py", "BILLS_JS")
MORE, BANK_JS, LOAF = part("run_freeze_speed4.py", "MORE"), part("run_freeze_speed4.py", "BANK_JS"), part("run_freeze_speed4.py", "LOAF")
SAME_REF = open(os.path.join(HERE, "run_hang_link_names.py")).read().split('SAME = r"""', 1)[1].split('"""', 1)[0]
# run_hang_link_names.py's firm (its function, word for word), N more linked clients
_src = open(os.path.join(HERE, "run_hang_link_names.py")).read()
_g = {"TS": TS, "copy": copy, "hashlib": __import__("hashlib"), "N": N, "M": 60}
exec("GUID = " + _src.split("\nGUID = ", 1)[1].split("\n", 1)[0], _g)
exec("def firm(n):" + _src.split("def firm(n):", 1)[1].split("\nLT = ", 1)[0], _g)
firm = _g["firm"]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def best(pg, cdp, act, wait, limit, tries=3, before=None):
    got = []
    for k in range(tries):
        if before: before(k)
        pg.evaluate("() => { window.__lf = []; }")
        if CPU > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        act(k); pg.wait_for_timeout(wait)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        lf = sorted(pg.evaluate("window.__lf.splice(0)"), key=lambda x: -x["d"])
        got.append((lf[0]["d"] if lf else 0, lf[:1]))
        if got[-1][0] <= limit: break
    b = min(got, key=lambda x: x[0])
    return b[0], [g[0] for g in got], b[1]

# ---------- EA1: the new suppliers' Tally ledgers with the keys as with the scans of before
SUPPLIERS = """(cid) => { if (typeof supplierTallyIndex !== "function") return {err: "no supplierTallyIndex in this build"};
  const b = S.books, info = b.ledInfo || {}, names = Object.keys(info), xs = [];
  Object.values(D(cid).entries).forEach(e => { if (e.x) xs.push(e.x); });
  // made-up suppliers: by a ledger's GSTIN (in the GSTIN list or only in the ledger's info), its PAN, its name in other
  // spellings (case, "&", punctuation), and none of these
  names.forEach((n, i) => { const m = info[n] || {};
    if (m.gstin && i % 3 === 0) xs.push({vendorName: "Zz No Such " + i, vendorGstin: String(m.gstin).toLowerCase()});
    if (m.pan && i % 3 === 1) xs.push({vendorName: "Zz No Such " + i, vendorPan: m.pan});
    if (i % 5 === 0) xs.push({vendorName: " " + n.toUpperCase().replace(/ and /gi, " & ") + ". "});
    if (i % 7 === 0) xs.push({vendorName: n.replace(/[^A-Za-z0-9]+/g, "-")}); });
  Object.keys(b.gstins || {}).slice(0, 300).forEach(n => xs.push({vendorName: "Zz Other", vendorGstin: b.gstins[n]}));
  xs.push({vendorName: ""}, {vendorName: "Zz Nobody At All"}, {vendorName: "x", vendorGstin: "07ZZZZZ0000Z1Z5"});
  const ix = supplierTallyIndex(), t0 = performance.now(), was = xs.map(x => supplierInTally(x)), oldMs = performance.now() - t0;
  const t1 = performance.now(), now = xs.map(x => supplierInTally(x, ix)), newMs = performance.now() - t1;
  let same = 0; const diff = []; was.forEach((w, i) => { if (w === now[i]) same++; else if (diff.length < 3) diff.push([xs[i].vendorName, xs[i].vendorGstin || "", w, now[i]]); });
  const how = {gst: 0, pan: 0, name: 0, none: 0};
  xs.forEach((x, i) => { const w = was[i]; if (!w) how.none++; else if (x.vendorGstin && ((b.gstins || {})[w] || (info[w] || {}).gstin)) how.gst++; else if (x.vendorPan) how.pan++; else how.name++; });
  // the check can fail: keys with every tenth found name taken out give other answers
  const bad = supplierTallyIndex(), gone = new Set(was.filter(Boolean).filter((w, i) => i % 10 === 0));
  [bad.g, bad.gi, bad.p, bad.k].forEach(m => [...m.keys()].forEach(k => { if (gone.has(m.get(k))) m.delete(k); }));
  const broken = xs.filter((x, i) => supplierInTally(x, bad) !== was[i]).length;
  // the whole list: pendingSuppliers as it is, and with supplierInTally given no keys (the scans of before)
  const P = () => JSON.stringify(pendingSuppliers(cid)), orig = window.supplierInTally;
  const t2 = performance.now(), listNew = P(), listNewMs = performance.now() - t2; let listOld = "", listOldMs = 0;
  try { window.supplierInTally = (x) => orig(x); const t3 = performance.now(); listOld = P(); listOldMs = performance.now() - t3; } finally { window.supplierInTally = orig; }
  const list = JSON.parse(listNew);
  return {n: xs.length, same, diff, how, broken, gone: gone.size, oldMs: Math.round(oldMs), newMs: Math.round(newMs), listSame: listNew === listOld, listN: list.length, inTally: list.filter(k => k.tally).length,
    listOldMs: Math.round(listOldMs), listNewMs: Math.round(listNewMs), patched: window.supplierInTally === orig}; }"""

# ---------- EB2: LinkRec.sameIn against names.some(same), and that the check can fail
SAMEIN = """() => { if (typeof LinkRec.sameIndex !== "function") return {err: "no LinkRec.sameIndex in this build"};
  const devs = [].concat(TLight.st.devs || [], (TCloud.pane && TCloud.pane.devices) || []);
  const lists = devs.map(d => { const i = (d && d.info) || {}; return [].concat((i.beat || {}).open || []).concat(...Object.values(i.bridges || {}).map(b => [].concat((b && b.open) || []))).map(String).filter(Boolean); }).filter(l => l.length);
  const cos = [...new Set([].concat(...devs.map(d => ((((d || {}).info || {}).beat || {}).companies || []).map(c => c && c.name)), (LinkRec.st.rows || []).map(r => r.company_name), (TLight.st.cos || []).map(r => r.company)).filter(Boolean))];
  const bs = cos.concat(cos.slice(0, 40).map(n => " " + n.toLowerCase() + "  "), cos.slice(0, 20).map(n => n + "\\r\\n"), ["", "MADE UP NOBODY"]);
  let n = 0, yes = 0, broken = 0; const bad = [];
  lists.forEach(l => { const ix = LinkRec.sameIndex(l), ix2 = LinkRec.sameIndex(l.filter(x => x !== l[0]));
    bs.forEach(b => { const a = l.some(x => LinkRec.same(x, b)), c = LinkRec.sameIn(ix, b); n++; if (a) yes++; if (a !== c && bad.length < 4) bad.push([l.length, b, a, c]);
      if (LinkRec.sameIn(ix2, b) !== a) broken++; }); });
  return {n, yes, bad, broken, lists: lists.length, names: lists.reduce((s, l) => s + l.length, 0)}; }"""
TABLE = "() => { const t = document.querySelector('#app [data-tsm-table]'); return t ? t.innerText : ''; }"

def part_a(p):
    root = tempfile.mkdtemp(prefix="freeze6-")
    os.symlink(os.path.abspath(SITE), os.path.join(root, "site"))
    big = os.environ.get("BIG_DIR")
    if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
        big = os.path.join(root, "bigxml")
        subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
    os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    books = json.load(open(CACHE))
    try:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"]); ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused")); cdp = ctx.new_cdp_session(pg)
        pg.goto("http://localhost:%d/site/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
        pg.evaluate(LOAD, books); pg.wait_for_timeout(1000); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(500)
        seed = pg.evaluate(SEED); pg.wait_for_timeout(1500); cid = seed["cid"]
        n = pg.evaluate(MORE, 410); pg.wait_for_timeout(800)
        nb = pg.evaluate(BILLS_JS, 2500); pg.evaluate("() => { refreshStats(S.books.cid); render(); }"); pg.wait_for_timeout(1000)
        nk = pg.evaluate(BANK_JS, 3000)
        pg.evaluate("() => saveBooks()"); pg.wait_for_timeout(1500)
        ok(seed["n"] > 50000 and n > 410 and nb == 2500 and nk == 3000, "made-up data: %d entries in the books, %d clients, %d bills, %d bank lines" % (seed["n"], n, nb, nk))
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/dash')", cid); pg.wait_for_timeout(5000)
        # (pendingSuppliers lives in a part of the app loaded with Client setup: opened once before)
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/setup/settings')", cid); pg.wait_for_timeout(5000)
        e = pg.evaluate(SUPPLIERS, cid)
        if e.get("err"): print("  (%s: EA1 not run)" % e["err"])
        else:
            ok(e["n"] > 3000 and e["same"] == e["n"] and e["how"]["gst"] > 100 and e["how"]["pan"] > 20 and e["how"]["name"] > 500 and e["how"]["none"] > 100,
               "EA1. each supplier's Tally ledger with the keyed ledgers as with the scans of before: %d of %d the same (by GSTIN %d, PAN %d, name %d, none %d; scans %d ms, keys %d ms)%s"
               % (e["same"], e["n"], e["how"]["gst"], e["how"]["pan"], e["how"]["name"], e["how"]["none"], e["oldMs"], e["newMs"], "" if not e["diff"] else " differ: %s" % e["diff"]))
            ok(e["listSame"] and e["listN"] >= 700 and e["inTally"] > 100 and e["patched"],
               "     the new suppliers' list (pendingSuppliers) the same as with the scans: %s (%d suppliers, %d with a Tally ledger; %d ms, with the scans %d ms)" % (e["listSame"], e["listN"], e["inTally"], e["listNewMs"], e["listOldMs"]))
            ok(e["broken"] > 0, "     the check can fail: keys with %d found names taken out give %d other answers" % (e["gone"], e["broken"]))
        pg.evaluate(LOAF)
        def leave(k):
            pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/dash')", cid); pg.wait_for_timeout(4000)
        ms, tries, worst = best(pg, cdp, lambda k: pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/setup/settings')", cid), 6000, SETUP_MS, before=leave)
        where = pg.evaluate("S.view + '/' + S.tab"); words = pg.evaluate("document.querySelector('#app').innerText")
        ok(ms <= SETUP_MS and where == "company/settings" and "supplier" in words.lower(), "SA1. Client setup › Company opened at a %gx slower CPU: the longest frame %d ms (at most %d; 4.5-5.3 s before), tries %s %s; on %s"
           % (CPU, ms, SETUP_MS, tries, worst, where))
        ms, tries, worst = best(pg, cdp, lambda k: pg.evaluate("() => render()"), 4000, SETUP_MS)
        ok(ms <= SETUP_MS, "SA2. Client setup › Company drawn again at a %gx slower CPU: the longest frame %d ms (at most %d; 4.5-4.9 s before), tries %s %s" % (CPU, ms, SETUP_MS, tries, worst))
        # C (told): the large client opened from the Clients page, from another client's Overview
        small = pg.evaluate("() => Object.values(S.companies).find(c => /Client 007/.test(c.name)).id")
        def from_clients(k):
            pg.evaluate("(c) => Route.apply('#/c/' + c + '/dash')", small); pg.wait_for_timeout(4000)
            pg.evaluate("() => FinComNav.go(() => navHome('clients'))"); pg.wait_for_timeout(4000)
        name = pg.evaluate("(c) => CO(c).name", cid)
        c, tries, worst = best(pg, cdp, lambda k: pg.locator('#app tr:has-text("%s") td' % name).first.click(), 6000, 0, tries=2, before=from_clients)
        print("  (told) C. the large client opened from the Clients page (from another client's Overview) at a %gx slower CPU: the longest frame %d ms, tries %s %s; on %s"
              % (CPU, c, tries, worst, pg.evaluate("S.view + '/' + S.tab")), flush=True)
        br.close()
    finally:
        srv.shutdown(); shutil.rmtree(root, ignore_errors=True)

def part_b(p):
    fx = firm(N)
    # (each client its own time, so the cloud's pages of 200 bring them all)
    for i, c in enumerate(fx["clients"]): c["updated_at"] = (datetime.datetime(2026, 11, 1) + datetime.timedelta(seconds=i)).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    cloud = TS.FakeCloud(fx)
    srv = http.server.ThreadingHTTPServer(("localhost", PORT + 1), functools.partial(Quiet, directory=SITE)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        br = p.chromium.launch(args=["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"])
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block")
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        pg.add_init_script(TS.signin_script(fx))
        ctx.route("https://*.supabase.co/**", cloud.route)
        ctx.route("https://*.sentry.io/**", lambda r: r.fulfill(status=200, body="{}"))
        ctx.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"version": "2.5.3", "url": "https://x.example/assets/bridge-go/FinComBridge-Setup-2.5.3.exe", "sha256": "ab" * 32}})))
        ctx.route("http://127.0.0.1:*/**", TS.bridges("own253"))
        cdp = ctx.new_cdp_session(pg)
        pg.goto("http://localhost:%d/#/tally" % (PORT + 1), wait_until="domcontentloaded", timeout=120000)
        pg.wait_for_function("() => typeof S === 'object' && S && S.firm && typeof Cloud === 'object' && Cloud.st && !!Cloud.st.lastSync && typeof render === 'function'", timeout=90000)
        pg.wait_for_function("() => typeof LinkRec === 'object' && LinkRec.ready() && typeof TLight === 'object' && (TLight.st.devs || []).length > 0", timeout=60000)
        pg.wait_for_timeout(8000)
        rows = pg.evaluate("document.querySelectorAll('#app [data-tsm-table] tr').length"); ncl = pg.evaluate("Object.values(S.companies).filter(c => c && !c.deleted).length")
        ok(pg.evaluate("S.view + '/' + S.homeTab") == "home/tally" and ncl >= N + 10 and rows > N, "the Tally page: %d clients, %d rows" % (ncl, rows))
        r = pg.evaluate(SAME_REF)
        ok(r["n"] > 5000 and not r["bad"], "EB1. the link record's answers as its code before: %d compared over %d names, different: %s" % (r["n"], r["names"], r["bad"]))
        r = pg.evaluate(SAMEIN)
        if r.get("err"): print("  (%s: EB2 not run)" % r["err"])
        else:
            ok(r["n"] > 2000 and not r["bad"] and r["yes"] > 50, "EB2. LinkRec.sameIn of each computer's open names as names.some(same): %d asked (%d lists, %d names; %d yes), different: %s" % (r["n"], r["lists"], r["names"], r["yes"], r["bad"]))
            ok(r["broken"] > 0, "     the check can fail: with each list's first name taken out of its keys, %d answers differ" % r["broken"])
        # EB3: the table with every memo off (perRender working out each time) against with them; the rows worked out again both ways
        def table(off):
            pg.evaluate("(off) => { if (off){ window.__pr = window.perRender; window.perRender = (o, k, fn) => fn(); } else if (window.__pr){ window.perRender = window.__pr; } render(); }", off)
            pg.wait_for_timeout(12000); pg.evaluate("() => render()"); pg.wait_for_timeout(1500)
            return pg.evaluate(TABLE)
        # (the page settled first: its table the same twice, 4 s apart)
        last = None
        for k in range(10):
            pg.evaluate("() => render()"); pg.wait_for_timeout(4000); now = pg.evaluate(TABLE)
            if now == last: break
            last = now
        firsts = []
        for k in range(2):
            a = table(True); b = table(False); firsts.append(a == b)
            if os.environ.get("FREEZE6_SAY"): print("  (EB3 try %d: off %r / on %r)" % (k, a[:330].replace("\n", " ")[-150:], b[:330].replace("\n", " ")[-150:]))
            if a == b: break
        at = next((i for i in range(min(len(a), len(b))) if a[i] != b[i]), min(len(a), len(b)))
        ok(len(a) > 5000 and a == b and a.count("\n") > N, "EB3. the Tally page's table with the drawing's memos as with every memo off: the same %s (%d characters, %d lines; tries %s)%s"
           % (a == b, len(b), b.count("\n"), firsts, "" if a == b else " first difference at %d: %r / %r" % (at, a[max(0, at - 40):at + 80], b[max(0, at - 40):at + 80])))
        pg.wait_for_timeout(3000)
        pg.evaluate(LOAF)
        BEAT = """(k) => { const d = (TLight.st.devs || []).find(x => x.info && x.info.beat && (x.info.beat.companies || []).length > 20), was = TLight.sig;
          const at = new Date().toISOString(), co = d.info.beat.companies[3 + k].name;
          TLight.beatIn({device: d.id, beat: {at, reading: {company: co, at}, last: new Date(Date.now() - (k + 1) * 60000).toISOString()}});
          return TLight.sig !== was; }"""
        changed = []
        ms, tries, worst = best(pg, cdp, lambda k: changed.append(pg.evaluate(BEAT, k)), 4000, BEAT_MS, before=lambda k: pg.wait_for_timeout(3000))
        ok(ms <= BEAT_MS and all(changed), "SB1. a live beat on the Tally page at a %gx slower CPU: the longest frame %d ms in the 4 s after (at most %d; 1.5-1.9 s before), tries %s %s; the beat changed what the page shows %s"
           % (CPU, ms, BEAT_MS, tries, worst, changed))
        br.close()
    finally:
        srv.shutdown()

try:
    with sync_playwright() as p:
        PARTS = os.environ.get("FREEZE6_PARTS") or "ab"   # (one part alone, for a look)
        if "a" in PARTS: part_a(p)
        if "b" in PARTS: part_b(p)
except Exception as e:
    ok(False, "the test ran to its end: %s" % str(e)[:300])
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
