"""python3 run_legacy_room.py - room in the program every page loads (legacy.js) and in the app's first file (next-size-room):
the parts of the program used on one screen only come with that screen's file (build.py @react-lazy), and work as before.

  1. sizes, gzip level 6 as run_stability.py measures them: legacy.js <= 600,000 bytes (15 KB under its 600 KB budget) and
     the app's first file (index-*.js) <= 264,192 bytes (2 KB under its 260 KB budget);
  2. none of the moved parts is defined in legacy.js, nor the GSTR-9C screen in the first file; each part is in a file the
     service worker keeps (sw.js), as the TDS screens' own program (src/js/86) is;
  3. in the page (no file fetched ahead: a line that saves data), none of them is there before its screen is opened, and the
     screen brings it: GST > GSTR-9 and 9C (GST9, GST9C and their PDF and Excel), MIS (its pack and Excel), TDS (24Q's text
     file), Sales (the printed invoice), Post to Tally (who holds a posting); an action asked for before its screen's file
     is in loads the file first, says "Loading…" meanwhile, and then does what was asked (the GSTR-9 Excel);
  4. offline, with the files the service worker kept: each of those screens opens and has its part.
next-room-2: the same for the working only the GST screens call (GSTX: Filed vs books; GSTV: taking in a filed return's PDF),
AI help's asking and buttons (AIH), the deductions-only Excel of a TDS return (TDSEdit, out of the first file) and the In
Tally page of documents other than bills (screens/Done.jsx, its own file: drawn on a slow line after the page's shape).
next-first-file-room: Purchase (the bills' list, the bill, the review table and its drawer and bar: screens/Purchase.jsx) is
its own file too, the first one fetched once the first page is drawn: none of it in the first file, which keeps at least
6,000 bytes gzip under 264,192 (the headroom is printed); on a line that saves data the file is not fetched before
Purchase is opened, and Purchase then draws from it; on an ordinary line it is in before Purchase is opened (drawn at
once, never the page's shape); offline it opens from the file the service worker kept. (Purchase puts nothing on
globalThis: no action of the program calls into it before it is drawn.)
next-size-room: the words of every guide (src/js/34-help-texts.js: Help.T, GUIDE.A), the seldom-used parts (src/js/22-rare-
parts.js: the built-in OCR's engine, a ledger list's file, the bills' zip and register, the 2B and 24Q Excel) and Motion's
drag and layout (app/src/arc/lib/calm-motion-max.js) are files of their own kept by the service worker: none in legacy.js;
not in the page before they are needed (a line that saves data), then brought by what needs them; offline, there too.
next-shrink-legacy: legacy.js keeps at least 30,000 bytes gzip of headroom under 600,000 (the headroom is printed): more of
the methods only the React screens call (TDSReg's register, Rec's Tally page, ASST's panel, Ledgers' renames, GSTAPI's card,
TaxLed's and LedPage's confirmations, ClosedP's notes, the TDS smart checks) are in src/js/99-screen-parts.js, as they were,
line for line; every file in app/src that calls a method of that file imports it (itself or through a file it imports);
none of them is in the page before a screen that uses it (a line that saves data), what the rest of the program calls stays
there from the start, a screen brings them, and offline they come from the file the service worker kept.
Run on the React build (app/dist-test, or TDSDESK_SITE)."""
import os, sys, re, json, gzip, glob, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("ROOM_PORT") or 8363)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# each moved part: its name, and the screen that brings it (what is set before render())
PARTS = {"GST9": "gst", "GST9C": "gst", "gst9PackHtml": "gst", "gst9Excel": "gst", "gst9Where": "gst", "gst9Typed": "gst", "gst9cSet": "gst",
         "misPackHtml": "mis", "misExcel": "mis", "TDS24Q_FILE": "tds", "payFvuDownload": "tds", "invoiceHtml": "sales", "rereadSales": "sales", "salesWhy": "sales", "salesSetKind": "sales", "salesPostOneByOne": "sales", "salesLinePick": "sales", "salesBulkLine": "sales", "PostOwner": "post",
         # next-room-2: Filed vs books' import, Returns filed's taking in of PDFs, AI help's buttons (with the GST screens)
         "gstxImport": "gst", "gstvTake": "gst", "aihAct": "gst"}
# next-size-room: names put on globalThis by src/js/22-rare-parts.js (Object.assign(globalThis, ...)), and its files
RARE = ["rarePartsIn", "ocrInWorker", "ocrBuiltInLoad", "ocrFreeTest", "zipOne", "registerCsv", "ledgerListRead", "tallyBookRead"]
RARE_FILES = {"22-rare-parts": "TST-4821", "34-help-texts": "Your outward supplies for the month", "calm-motion-max": None}
# next-room-2: the parts of GSTX, GSTV, AIH (src/js/56, 38, 50) and TDSEdit (app/src/lib) only their own pages call, put on
# the same objects by those pages' files; and what the rest of the program calls, which stays in the page from the start
LATER = ["GSTX.cross", "GSTX.r1Match", "GSTX.corrections", "GSTV.detect", "GSTV.addRecord", "AIH.reviewLedgers", "AIH.readNotice", "TDSEdit.read", "TDSEdit.applyAll"]
STAYS = ["GSTX.fig", "GSTX.portal", "GSTX.takePortal", "GSTV.expected", "GSTV.filedOn", "GSTV.copies", "AIH.enabled", "AIH.ready", "AIH.tdsRule", "AIH.blocked", "TDSEdit.apply", "TDSEdit.problems"]
# next-shrink-legacy: a few of the methods moved to src/js/99-screen-parts.js (brought by a screen that uses them), and what
# the rest of the program calls on the same objects (in legacy.js from the start)
SHRINK = ["TDSReg.register", "TDSReg.trail", "TDSReg.unknownType", "Rec.flow", "Rec.openActivity", "ASST.report", "ASST.setScope", "Ledgers.renameLine", "Ledgers.status",
          "GSTAPI.otp", "GSTAPI.fetch", "TaxLed.forKind", "LedPage.confirmAgree", "ClosedP.note", "TDSTie.quarters", "TDSDrift.check", "TDSFiled.unmark"]
# (and the functions of legacy.js only the screens call, moved there the same way: globalThis.<name> once the file is in)
SHRINK_FNS = ["colChips", "challanFromBooks", "gsetIsd", "gstfUnsnap", "billFixLedger", "noneReadyWords", "r2SetTol", "gstfSnap", "gqIffFiled", "gqIffSkip",
              "revTds", "revPickAll", "custImsLetter", "bankLedUsedWhy", "tdsGoTab"]
SHRINK_STAYS = ["TDSReg.fresh", "TDSReg.placeNew", "Ledgers.ids", "Ledgers.gstinParty", "GSTAPI.accessLeft", "GSTAPI.on", "ClosedP.gate", "ClosedP.why", "TaxLed.go", "Rec.needKind"]
METH = "(ns) => Object.fromEntries(ns.map((n) => { const [o, m] = n.split('.'); return [n, typeof (0, eval)(o)[m]]; }))"
OPEN = {"gst": "S.tab = 'books'; S.booksTab = 'gst'; S.gstPart = 'g9'; S.gstYm = '202603'; S.gstReg = '07';",
        "mis": "S.tab = 'books'; S.booksTab = 'mis';",
        "tds": "S.tab = 'books'; S.booksTab = 'tds';",
        "sales": "S.tab = 'sales';",
        "post": "S.tab = 'export';"}

print("1. sizes")
gz = lambda f: len(gzip.compress(open(f, "rb").read(), 6))
leg_file = os.path.join(SITE, "legacy.js"); leg = open(leg_file, encoding="utf8").read()
main_js = glob.glob(os.path.join(SITE, "assets", "index-*.js"))
lg, mg = gz(leg_file), sum(gz(f) for f in main_js)
ok(lg <= 600000, "legacy.js: %d bytes gzip <= 600,000 (%d bytes under its budget of 615,423)" % (lg, 615423 - lg))
# next-shrink-legacy: room left for the next change to legacy.js (it was about 4,700 bytes)
print("  headroom of legacy.js: %d bytes gzip under 600,000" % (600000 - lg))
ok(600000 - lg >= 30000, "legacy.js has at least 30,000 bytes gzip of headroom (%d)" % (600000 - lg))
ok(mg <= 264192, "the first file: %d bytes gzip <= 264,192 (%d bytes under its budget of 266,240)" % (mg, 266240 - mg))
# next-first-file-room: room left for the next change to the first file (it was about 520 bytes)
print("  headroom of the first file: %d bytes gzip under 264,192" % (264192 - mg))
ok(264192 - mg >= 6000, "the first file has at least 6,000 bytes gzip of headroom (%d)" % (264192 - mg))

print("2. the moved parts are not in legacy.js; each is in a file the service worker keeps")
defined = lambda n, s: re.search(r"(?:^|[^\w$.])(?:function\s+" + re.escape(n) + r"\s*\(|" + re.escape(n) + r"\s*=\s*\{|" + re.escape(n) + r"\.\w+\s*=\s*function\b)", s)
inleg = [n for n in PARTS if defined(n, leg)]
ok(not inleg, "none defined in legacy.js (%s)" % ", ".join(inleg))
main_txt = "".join(open(f, encoding="utf8").read() for f in main_js)
ok("GSTR-9C for " not in main_txt, "the GSTR-9C screen is not in the first file (it comes with the GST screen)")
# next-room-2: a line of each part moved out (as the minified files keep them: words shown to the person)
for w, what in [("_GST-book-corrections_", "Filed vs books' corrections Excel"), ("AI could not draft the reply", "AI help's draft of a reply"), ("This PDF is not on this computer", "Returns filed's opening of a PDF")]:
    ok(w not in leg, "%s is not in legacy.js" % what)
for w, what in [("-to-correct.xlsx", "the deductions-only Excel of a TDS return"), ("Posted lately", "the In Tally page of other documents")]:
    ok(w not in main_txt, "%s is not in the first file" % what)
# next-first-file-room: Purchase's screens (Invoices.jsx, Bill.jsx, Review.jsx) are not in the first file
for w, what in [("Reconcile a vendor ledger", "Purchase's list of bills"), ("Select an invoice to see its TDS draft", "the bill beside it"), ("Review them in a table", "the review table's way in")]:
    ok(w not in main_txt, "%s is not in the first file" % what)
sw = open(os.path.join(SITE, "sw.js"), encoding="utf8").read()
kept = set(re.findall(r'"\./(assets/[^"]+\.js)"', sw))
files = {os.path.relpath(f, SITE).replace(os.sep, "/"): open(f, encoding="utf8").read() for f in glob.glob(os.path.join(SITE, "assets", "*.js"))}
for n in PARTS:
    at = [f for f, t in files.items() if "globalThis." + n + "=" in t.replace(" ", "")]
    ok(len(at) == 1 and at[0] in kept, "%s: in %s, kept by the service worker" % (n, at[0] if at else "no file"))

purchase = [f for f, t in files.items() if os.path.basename(f).startswith("Purchase-") and "Reconcile a vendor ledger" in t]
# next-size-room: the seldom-used parts, the guide's words and Motion's drag and layout: each a file the service worker keeps,
# none of it in legacy.js or the first file
inleg = [n for n in RARE if re.search(r"(?:^|[^\w$.])function\s+" + n + r"\s*\(", leg)]
ok(not inleg, "none of the seldom-used parts defined in legacy.js (%s)" % ", ".join(inleg))
rare = {}
for k, w in RARE_FILES.items():
    at = [f for f in files if os.path.basename(f).startswith(k + "-") and (w is None or w in files[f])]
    rare[k] = at[0] if len(at) == 1 else None
    ok(len(at) == 1 and at[0] in kept, "%s: in %s, kept by the service worker" % (k, at[0] if at else "no file"))
    if w: ok(w not in leg and w not in main_txt, "%s: its words (%s) are not in legacy.js nor the first file" % (k, w))
ok(not re.search(r"[\w$]+\.ocrFreeTest\b|function ocrFreeTest", main_txt), "nor the OCR test in the first file")
ok(len(purchase) == 1 and purchase[0] in kept, "Purchase: in %s, kept by the service worker" % (purchase[0] if purchase else "no file"))
# next-shrink-legacy: every file in app/src that calls a method src/js/99-screen-parts.js puts on an object imports that file,
# itself or through the files it imports (a static import: the file is in before the screen's code runs)
ROOT = os.path.join(HERE, "..")
parts_src = open(os.path.join(ROOT, "src", "js", "99-screen-parts.js"), encoding="utf8").read()
on_parts = {}
for m in re.finditer(r"(?m)^Object\.assign\(([A-Za-z_$][\w$]*), \{\n(.*?)^\}\);", parts_src, re.S):
    for mm in re.finditer(r"(?m)^  (?:async\s+)?(?:\*\s*)?([A-Za-z_$][\w$]*)\s*(?:\(|:)", m.group(2)): on_parts.setdefault(m.group(1), set()).add(mm.group(1))
app_files = {os.path.normpath(f): open(f, encoding="utf8").read() for f in glob.glob(os.path.join(ROOT, "app", "src", "**", "*.js*"), recursive=True)}
def imports(f):
    out = []
    for s in re.findall(r"""(?m)^import\s+(?:[^'";]*?\s+from\s+)?["']([^"']+)["']""", app_files[f]):
        q = os.path.normpath(os.path.join(os.path.dirname(f), s))
        out += [c for c in [q, q + ".js", q + ".jsx"] if os.path.isfile(c)][:1]
    return out
PARTS_FILE = os.path.normpath(os.path.join(ROOT, "src", "js", "99-screen-parts.js"))
def brings(f, seen=None):
    seen = seen if seen is not None else set()
    if f in seen: return False
    seen.add(f)
    return any(g == PARTS_FILE or (g in app_files and brings(g, seen)) for g in imports(f))
lacking = []
for f, s in app_files.items():
    code = re.sub(r"(?m)^\s*//.*$", "", s)
    calls = [o + "." + n for o, ns in on_parts.items() for n in ns if re.search(r"(?<![\w$.])" + re.escape(o) + r"\s*\??\.\s*" + re.escape(n) + r"(?![\w$])", code)]
    calls += [n for n in SHRINK_FNS if re.search(r"(?<![\w$.])" + n + r"(?![\w$])", code)]
    if calls and not brings(f): lacking.append("%s (%s)" % (os.path.relpath(f, ROOT), ", ".join(calls[:3])))
ok(not lacking, "every file in app/src that calls a method of src/js/99-screen-parts.js imports it (%s)" % "; ".join(lacking[:5]))

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
books = json.load(open(CACHE))
# a line that saves data: no screen's file fetched ahead (lineSlow, app/src/screens/lazy.js), each comes when its page opens
SAVE_DATA = "Object.defineProperty(navigator, 'connection', {get: () => ({saveData: true, effectiveType: '4g', downlink: 10})});"
SEED = """(books) => { S.firm.firmName = "Test Firm of Accountants";
  const c = newCompany({name: "Test Traders Private Limited", gstin: "07AAGCL4827M1Z3"}); c.tan = "DELT12345A"; S.companies[c.id] = c; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.coId = c.id; S.view = "company"; S.tab = "dash"; S.loadingCo = false;
  const b = Object.assign({loading: false, challans: [], alloc: {}}, books, {cid: c.id}); S.books = b; S.books.map = Books.mapLedgers(b.vouchers, {}); LedMaster.refresh(S.books);
  window.__bk = S.books; refreshStats(c.id); Store.saveFirm(); Store.saveCompany(c);
  if (typeof saveBooks === "function") saveBooks(); render(); return c.id; }"""
def start(pg):
    pg.goto(URL); pg.wait_for_timeout(2000)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })")
    pg.wait_for_timeout(800)
def seed(pg): cid = pg.evaluate(SEED, books); pg.wait_for_timeout(1200); return cid
def reopen(pg):
    # after a reload: the client's books again (they are kept in this browser; put back as the seed made them)
    start(pg); pg.evaluate(SEED, books); pg.wait_for_timeout(1200)
def kinds(pg): return pg.evaluate("(ns) => Object.fromEntries(ns.map((n) => [n, typeof globalThis[n]]))", list(PARTS))
# next-first-file-room: two made-up bills to review, Purchase opened, its list and the first bill drawn
BILLS = """() => { for (const [n, no, amt] of [["Made Up Supplier", "MU/1", 1180], ["Made Up Vendor Two", "MU/2", 2360]]) { const e = newEntry("Manual entry");
  Object.assign(e.x, {vendorName: n, invoiceNo: no, invoiceDate: "2026-07-01", taxable: amt / 1.18, total: amt}); S.data[S.coId].entries[e.id] = e; } }"""
GOT_PURCHASE = "() => performance.getEntriesByType('resource').filter((r) => /\\/assets\\/Purchase-[\\w-]+\\.js/.test(r.name)).length"
PURCHASE_DRAWN = "#app .desk .queue button[aria-current=true]"
def open_purchase(pg):
    # (the bills one by one, not the review table: the list and the bill beside it)
    pg.evaluate(BILLS); pg.evaluate("() => { S.view = 'company'; S.filter = 'draft'; S.selected = null; goClient('bills'); S.reviewTable = false; render(); }")
    try: pg.wait_for_selector(PURCHASE_DRAWN, timeout=15000)
    except Exception: pass
    pg.wait_for_timeout(400)
def open_screen(pg, k):
    pg.evaluate("() => { S.view = 'company'; " + OPEN[k] + " render(); }")
    try: pg.wait_for_function("(ns) => ns.every((n) => typeof globalThis[n] !== 'undefined')", arg=[n for n in PARTS if PARTS[n] == k], timeout=15000)
    except Exception: pass
    pg.wait_for_timeout(600)

try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        print("3. each part comes with its screen, and not before")
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True); ctx.add_init_script(SAVE_DATA)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        start(pg); seed(pg); pg.wait_for_timeout(2500)
        k0 = kinds(pg)
        m0, s0 = pg.evaluate(METH, LATER), pg.evaluate(METH, STAYS)
        ok(all(v == "undefined" for v in m0.values()), "nor the pages' own parts of GSTX, GSTV, AIH and TDSEdit (%s)" % ", ".join(n for n, v in m0.items() if v != "undefined"))
        ok(all(v == "function" for v in s0.values()), "what the rest of the program calls is there from the start (%s)" % ", ".join(n for n, v in s0.items() if v != "function"))
        sh0, ss0 = pg.evaluate(METH, SHRINK), pg.evaluate(METH, SHRINK_STAYS)
        sh0.update(pg.evaluate("(ns) => Object.fromEntries(ns.map((n) => [n, typeof globalThis[n]]))", SHRINK_FNS))
        ok(all(v == "undefined" for v in sh0.values()), "next-shrink-legacy: on the Overview none of the moved methods is in the page (%s)" % ", ".join(n for n, v in sh0.items() if v != "undefined"))
        ok(all(v == "function" for v in ss0.values()), "next-shrink-legacy: what the rest of the program calls on those objects is there from the start (%s)" % ", ".join(n for n, v in ss0.items() if v != "function"))
        ok(all(v == "undefined" for v in k0.values()), "on the Overview none of them is in the page yet (%s)" % ", ".join(n for n, v in k0.items() if v != "undefined"))
        # next-first-file-room: Purchase's file not fetched until Purchase is opened (a line that saves data), then drawn from it
        ok(pg.evaluate(GOT_PURCHASE) == 0 and pg.locator("#app .desk").count() == 0, "Purchase's file is not fetched before Purchase is opened (a line that saves data)")
        # next-size-room: neither the seldom-used parts nor the guide's words before they are needed; then brought by it
        r0 = pg.evaluate("(ns) => [ns.map((n) => typeof globalThis[n]), Object.keys(Help.T).length, Object.keys(GUIDE.A).length]", RARE)
        ok(all(v == "undefined" for v in r0[0]) and r0[1] == 0 and r0[2] == 0, "on the Overview neither the seldom-used parts nor the guide's words are in the page (%r)" % r0)
        ok(pg.evaluate("() => needRare().then(() => typeof rarePartsIn + typeof ledgerListRead)") == "functionfunction", "the first use (needRare) brings the seldom-used parts")
        pg.evaluate("() => navHome('help')")
        try: pg.wait_for_function("() => Object.keys(Help.T).length > 0 && /Getting started/.test(document.getElementById('app').innerText)", timeout=15000)
        except Exception: pass
        ok(pg.evaluate("[Object.keys(Help.T).length, Object.keys(GUIDE.A).length]") == [31, 18] and "Getting started" in pg.inner_text("#app"), "the Help screen brings the guide's words (31 tabs, 18 articles)")
        open_purchase(pg)
        ok(pg.evaluate(GOT_PURCHASE) == 1, "opening Purchase fetches its file")
        ok(pg.locator(PURCHASE_DRAWN).count() == 1 and "Made Up Supplier" in pg.inner_text("#app .desk .queue") and pg.locator("#app .desk .detail").count() > 0 and pg.locator("#app [data-lazy-failed]").count() == 0, "Purchase is drawn from it: the list and the bill chosen")
        pg.evaluate("() => { S.reviewTable = true; render(); }"); pg.wait_for_timeout(600)
        ok(pg.locator("#app [data-review-list]").count() == 1, "the review table")
        pg.evaluate("(id) => revOpen(id)", pg.evaluate("() => Object.keys(D().entries)[0]")); pg.wait_for_timeout(600)
        ok(pg.locator("#app aside.drawer").count() == 1, "and a bill opened from it, in the drawer")
        pg.evaluate("() => { S.reviewTable = false; S.drawerOpen = false; render(); }")
        for k in ["gst", "mis", "tds", "sales", "post"]:
            open_screen(pg, k)
            kk = kinds(pg); want = [n for n in PARTS if PARTS[n] == k]
            ok(all(kk[n] != "undefined" for n in want), "%s: the screen brings %s" % (k, ", ".join("%s (%s)" % (n, kk[n]) for n in want)))
        m1 = pg.evaluate(METH, LATER)
        ok(all(v == "function" for v in m1.values()), "the screens bring their own parts of GSTX, GSTV, AIH and TDSEdit (%s)" % ", ".join(n for n, v in m1.items() if v != "function"))
        sh1 = pg.evaluate(METH, SHRINK); sh1.update(pg.evaluate("(ns) => Object.fromEntries(ns.map((n) => [n, typeof globalThis[n]]))", SHRINK_FNS))
        ok(all(v == "function" for v in sh1.values()), "next-shrink-legacy: the screens bring the moved methods (%s)" % ", ".join(n for n, v in sh1.items() if v != "function"))
        reg = pg.evaluate("() => { const r = TDSReg.register('2025-26', '24Q'); return [Array.isArray(r) || (r && typeof r === 'object'), TDSReg.MODES.length]; }")
        ok(reg[0] and reg[1] == 2, "next-shrink-legacy: and they work there (TDSReg.register, TDSReg.MODES: %s)" % reg)
        # the In Tally page of documents other than bills (screens/Done.jsx): its own file now, drawn when it comes
        pg.evaluate("() => { S.view = 'company'; S.step = null; S.tab = 'done'; S.postFocus = 'bank'; render(); }")
        try: pg.wait_for_selector("#app [data-in-tally]", timeout=15000)
        except Exception: pass
        ok(pg.locator("#app [data-in-tally]").count() == 1 and "Posted lately" in pg.inner_text("#app"), "the In Tally page of other documents is drawn from its own file")
        open_screen(pg, "gst")
        t = pg.inner_text("#app")
        ok("GSTR-9 for 2025-26" in t, "GSTR-9 is drawn for the year")
        pk = pg.evaluate("() => { const d = document.createElement('div'); d.innerHTML = gst9PackHtml('9C'); return d.innerText; }")
        ok("GSTR-9C" in pk and "5Q" in pk, "the 9C PDF's page is made from its screen (FinComReact.markup)")
        ctx.close()

        # an action asked for before its screen's file is in: the file first, "Loading…" meanwhile, then the action
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True); ctx.add_init_script(SAVE_DATA)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        start(pg); seed(pg); pg.wait_for_timeout(1500)
        pg.evaluate("() => { S.gstYm = '202603'; S.gstReg = '07'; window.__saved = []; window.saveFile = (n) => window.__saved.push(n); window.__toasts = []; const t = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t(m); }; }")
        ok(pg.evaluate("typeof GST9") == "undefined", "the GSTR-9 Excel asked for from the Overview: its file is not in yet")
        pg.evaluate("doAct('gst9Excel')")
        try: pg.wait_for_function("() => window.__saved.length > 0", timeout=20000)
        except Exception: pass
        sv, ts = pg.evaluate("window.__saved"), pg.evaluate("window.__toasts")
        ok(any("GSTR-9" in n for n in sv), "the file is loaded, then the Excel made (%s)" % sv)
        ok(ts and ts[0].startswith("Loading"), "“Loading…” is said meanwhile (%s)" % ts[:3])
        ctx.close()

        # a slow line: the file of the In Tally page held back 2 s; the page's shape meanwhile, then the page, nothing lost
        ctx = br.new_context(viewport={"width": 1440, "height": 900}); ctx.add_init_script(SAVE_DATA)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        held = []
        pg.route("**/assets/Done-*.js", lambda route: held.append(route))
        start(pg); seed(pg); pg.wait_for_timeout(1500)
        pg.evaluate("() => { S.view = 'company'; S.step = null; S.tab = 'done'; S.postFocus = 'bank'; render(); }")
        pg.wait_for_timeout(2000)
        ok(len(held) == 1 and pg.locator("#app [data-in-tally]").count() == 0 and pg.locator("#app [data-page-skeleton]").count() == 1, "on a slow line the In Tally page shows the page's shape while its file comes (held 2 s)")
        for r in held: r.continue_()
        try: pg.wait_for_selector("#app [data-in-tally]", timeout=15000)
        except Exception: pass
        ok(pg.locator("#app [data-in-tally]").count() == 1 and pg.locator("#app [data-lazy-failed]").count() == 0, "and is drawn when it has come")
        ctx.close()

        # next-first-file-room: on an ordinary line Purchase's file is fetched once the first page is drawn (the first of the
        # screens' files), so Purchase opened then is drawn at once: never the page's shape in its place
        ctx = br.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        start(pg); seed(pg)
        try: pg.wait_for_function(GOT_PURCHASE + " > 0", timeout=15000)
        except Exception: pass
        ok(pg.evaluate(GOT_PURCHASE) == 1 and pg.locator("#app .desk").count() == 0, "Purchase's file is fetched ahead once the first page is drawn (before Purchase is opened)")
        pg.wait_for_timeout(800)
        pg.evaluate("""() => { window.__skel = 0; new MutationObserver(() => { if (document.querySelector('#app [data-page-skeleton]')) window.__skel++; }).observe(document.getElementById('app'), {childList: true, subtree: true}); }""")
        open_purchase(pg)
        ok(pg.evaluate("window.__skel") == 0 and pg.locator(PURCHASE_DRAWN).count() == 1, "Purchase opened then is drawn at once (the page's shape never shown: %d)" % pg.evaluate("window.__skel"))
        ctx.close()

        print("4. offline, with the files the service worker kept")
        ctx = br.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL); pg.wait_for_timeout(800); pg.evaluate("() => localStorage.setItem('fincom.sw', 'on')")
        start(pg); seed(pg)
        ok(pg.evaluate("() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 15000))])"), "the worker is ready")
        pg.reload(); pg.wait_for_timeout(2500)
        # the rest of the build's files, kept once the first page is up and the computer idle (or asked for here)
        pg.evaluate("() => navigator.serviceWorker.ready.then((r) => r.active.postMessage('fincom:keep-rest'))")
        need = sorted(set(f for n in PARTS for f, t in files.items() if "globalThis." + n + "=" in t.replace(" ", "")) | set(purchase) | set(f for f in rare.values() if f))
        try: pg.wait_for_function("(need) => caches.keys().then((ks) => Promise.all(ks.map((k) => caches.open(k).then((c) => c.keys())))).then((a) => { const u = a.flat().map((r) => r.url); return need.every((f) => u.some((x) => x.split('?')[0].endsWith('/' + f))); })", arg=need, timeout=30000)
        except Exception: pass
        got = pg.evaluate("() => caches.keys().then((ks) => Promise.all(ks.map((k) => caches.open(k).then((c) => c.keys())))).then((a) => a.flat().map((r) => r.url.split('?')[0]))")
        ok(need and all(any(u.endswith("/" + f) for u in got) for f in need), "the moved parts' files are kept (%d files)" % len(need))
        ctx.set_offline(True)
        reopen(pg)
        ok(pg.locator("#app .react-host").count() == 1, "with no line, FinCom opens from this computer")
        for k in ["gst", "mis", "tds", "sales", "post"]:
            open_screen(pg, k)
            kk = kinds(pg); want = [n for n in PARTS if PARTS[n] == k]
            ok(all(kk[n] != "undefined" for n in want) and pg.locator("#app [data-lazy-failed]").count() == 0, "offline, %s: the screen opens with %s" % (k, ", ".join(want)))
        ok("GSTR-9" in (open_screen(pg, "gst") or pg.inner_text("#app")), "offline, GSTR-9 is drawn")
        open_purchase(pg)
        ok(pg.locator(PURCHASE_DRAWN).count() == 1 and pg.locator("#app [data-lazy-failed]").count() == 0, "offline, Purchase opens with its bills")
        mo = pg.evaluate(METH, LATER)
        ok(all(v == "function" for v in mo.values()), "offline, the pages' own parts of GSTX, GSTV, AIH and TDSEdit are there (%s)" % ", ".join(n for n, v in mo.items() if v != "function"))
        sho = pg.evaluate(METH, SHRINK); sho.update(pg.evaluate("(ns) => Object.fromEntries(ns.map((n) => [n, typeof globalThis[n]]))", SHRINK_FNS))
        ok(all(v == "function" for v in sho.values()), "offline, the moved methods are there (next-shrink-legacy: %s)" % ", ".join(n for n, v in sho.items() if v != "function"))
        pg.evaluate("() => { S.view = 'company'; S.step = null; S.tab = 'done'; S.postFocus = 'bank'; render(); }")
        try: pg.wait_for_selector("#app [data-in-tally]", timeout=15000)
        except Exception: pass
        ok(pg.locator("#app [data-in-tally]").count() == 1 and pg.locator("#app [data-lazy-failed]").count() == 0, "offline, the In Tally page of other documents opens")
        ok(pg.evaluate("() => needRare().then(() => typeof ocrBuiltInLoad, (e) => 'refused: ' + e.message)") == "function", "offline, the seldom-used parts come (needRare)")
        pg.evaluate("() => { S.view = 'company'; S.tab = 'books'; S.booksTab = 'gst'; S.gstPart = 'r1'; S.helpOpen = true; render(); Help.after(); }")
        try: pg.wait_for_function("() => /What it is for/i.test((document.getElementById('helpPanel') || {}).innerText || '')", timeout=15000)
        except Exception: pass
        ok("GSTR-1" in (pg.evaluate("(document.getElementById('helpPanel') || {}).innerText || ''")), "offline, How this tab works shows its guide")
        ctx.set_offline(False); ctx.close()
        br.close()
finally:
    srv.shutdown()
errs = [e for e in errors if "supabase" not in e.lower() and "Failed to fetch" not in e]
ok(not errs, "no page errors" + ("" if not errs else ": " + " | ".join(errs[:4])))
print("\n" + ("%d FAILED" % len(fails) if fails else "all passed")); sys.exit(1 if fails else 0)
