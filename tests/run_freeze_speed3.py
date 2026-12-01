"""python3 tests/run_freeze_speed3.py - the "Page blocked" freezes of 01-Dec-2026 (next-fix-freezes-3), build mx4an8yz-ee68c3.

A. Purchase (route client/invoices), where frame, 10,102 ms, script "legacy.js:Promise.resolve", at character 245,028 of
   legacy.js: the built-in OCR's recognize (src/js/01-documents-in-the-firm-account.js, loadBuiltInOcr), resumed after the
   page's picture was turned into a PNG, then Tesseract's Recognize run in the page itself: 2-10 s a pass, up to four
   passes a bill (extract: page layout, scattered text, table lines removed, the second reading). last_ui "input": the
   Upload button opens the file box with a click on #fileIn (pickFiles), an input with no data-* of its own; the 6.9 s
   "stall" 4 s before was the same reading, told by the worker while it ran. Now the engine runs in a worker of its own
   (the same engine, the same language data, the same calls; the PNG made there from an ImageBitmap of the picture, the
   same bytes as the page's toBlob): the page is never blocked by it. On the build before, A2's longest frame: 3.4-4.0 s
   ("legacy.js", Promise.resolve) at a 4x slower CPU; with the fix 0.2 s.
B. Tally (route home/tally), where frame, 2,208 ms, script "index-*.js:TimerHandler:setTimeout" at character 243,597 of
   the index chunk: FinComNav.go's timer (app/src/nav.js), the page drawn after a click on the sidebar's Tally (last_ui
   "bar": the sidebar items of the phone bar carry data-bar). The drawing asked TCloud.on() -> Cloud.on() tens of
   thousands of times (each client's row, its Tally icon and words, tallyLinkOf, the books of each company), and each
   asking read the session kept in this browser and parsed it twice (JSON.parse of the whole session, its access token
   among it): 30,000-60,000 parses in one click with 410 clients. Cloud.on() now parses it only when it changed (the
   rest of the click is the drawing of every client's row, its style and layout: 0.5-0.9 s here at a 4x slower CPU).

Made-up data only. Checks:
  A1. the engine in its worker reads made-up bills exactly as the engine in the page (text, confidence, the words with
      their places), every pass the app makes (page layout, scattered text, the bank statement's words);
  A2. two made-up photographed bills uploaded on Purchase: every frame within OCR_MS (default 400; 2-10 s before) while
      they are read, both read into drafts with the built-in OCR, the same fields as the page's own engine reads;
  B1. Cloud.on() as before for every kind of session kept (none, empty, broken, no token, a token, changed in another tab);
  B2. signed in to a stand-in of FinCom's cloud (tally_shapes.py) with 400 more made-up clients and a session of a real
      one's size: the sidebar's Tally from Today parses the session at most PARSE_MAX (default 1,500) times (30,000-60,000
      before), and 30,000 TCloud.on() take at most ON_MS (default 100 ms; 200-370 ms before), at a 4x slower CPU;
  B3. the click's longest frame (best of 3), within TALLY_MS (default 1,500: a loose limit on a shared
      machine; 0.5-1.2 s before, 0.5-0.9 s after).
ONLY=A or ONLY=B runs one part. Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_freeze_speed3.py"""
import os, sys, json, base64, shutil, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import tally_shapes as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("FREEZE_PORT") or 8423)
OCR_MS = int(os.environ.get("OCR_MS") or 400)
PARSE_MAX = int(os.environ.get("PARSE_MAX") or 1500)
ON_MS = int(os.environ.get("ON_MS") or 100)
TALLY_MS = int(os.environ.get("TALLY_MS") or 1500)
CPU = float(os.environ.get("TALLY_CPU") or 4)
ONLY = os.environ.get("ONLY") or "AB"   # A, B or both
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://localhost:%d/" % PORT
tmp = tempfile.mkdtemp(prefix="freeze3-")
LOAF = """() => { window.__lf = []; if (window.__lfo) return; window.__lfo = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push({d: Math.round(e.duration), r: e.renderStart ? Math.round(e.startTime + e.duration - e.renderStart) : 0, st: e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0, ss: Math.round((e.scripts || []).reduce((a, x) => a + x.duration, 0)), sn: (e.scripts || []).length, b: Math.round(e.blockingDuration || 0),
  s: (e.scripts || []).map((x) => [Math.round(x.duration), String(x.sourceURL || '').split('/').pop().split('?')[0], x.sourceFunctionName || x.invoker || '']).filter((x) => x[0] > 30).slice(0, 3), all: (e.scripts || []).map((x) => [Math.round(x.startTime - e.startTime), Math.round(x.duration), x.invoker || '', x.sourceFunctionName || '']).slice(0, 12)})));
  window.__lfo.observe({type: 'long-animation-frame'}); }"""
OFFLINE = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# a made-up client with a few made-up bills, on Purchase
SEED = """() => { S.firm.firmName = "ZZ Made Up Associates";
  const b = "09AAZCM1234K1Z", c = newCompany({name: "ZZ Made Up Buyer Pvt Ltd", gstin: b + gstinCheckChar(b + "0")}); S.companies[c.id] = c; c.stats = {};
  const d = S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const e = newEntry("zz-old.pdf"); e.id = "zzo1"; e.x = Object.assign(e.x || {}, {vendorName: "ZZ OLD SUPPLIER", invoiceNo: "OLD-1", invoiceDate: "2026-09-12", total: 1180, taxable: 1000}); e.status = "draft"; d.entries[e.id] = e;
  S.coId = c.id; S.view = "company"; S.tab = "dash"; S.loadingCo = false; refreshStats(c.id); render(); goClient('bills'); return c.id; }"""
# made-up pictures: a photographed bill (made-up supplier, GSTIN, number, date and figures), a statement's lines, a table
PICS = """(salt) => { const mkG = (b) => b + gstinCheckChar(b + '0');
  const bill = (k) => { const c = document.createElement('canvas'); c.width = 1240; c.height = 1500; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#111';
    const L = (t, x, y, f) => { g.font = f || '30px Arial, sans-serif'; g.fillText(t, x, y); };
    const tx = [42000, 18500][k], gst = tx * 0.18, no = ['ZZB/26-27/0' + (417 + k), 'MU-' + (8803 + k)][k];
    L('ZZ MADE UP STATIONERS ' + ['LLP', 'PRIVATE LIMITED'][k], 60, 90, 'bold 44px Arial, sans-serif'); L('12, Imaginary Market, Faketown 110099', 60, 140);
    L('GSTIN: ' + mkG(['07AAZFZ' + (4100 + k) + 'Q1Z', '07AAZCM' + (5200 + k) + 'R1Z'][k]), 60, 190); L('TAX INVOICE', 60, 280, 'bold 48px Arial, sans-serif');
    L('Invoice No: ' + no, 60, 350); L('Invoice Date: ' + ['14/09/2026', '21/09/2026'][k], 700, 350);
    L('Bill To: ZZ Made Up Buyer Pvt Ltd', 60, 420); L('Buyer GSTIN: ' + mkG('09AAZCM1234K1Z'), 60, 465);
    L('Description', 60, 560, 'bold 30px Arial'); L('Amount', 950, 560, 'bold 30px Arial'); L('Office stationery and printing paper', 60, 620); L(tx.toLocaleString('en-IN') + '.00', 950, 620);
    L('Taxable Value', 60, 760); L(tx.toLocaleString('en-IN') + '.00', 950, 760); L('CGST @ 9%', 60, 820); L((gst / 2).toLocaleString('en-IN') + '.00', 950, 820);
    L('SGST @ 9%', 60, 880); L((gst / 2).toLocaleString('en-IN') + '.00', 950, 880); L('Grand Total', 60, 980, 'bold 34px Arial'); L((tx + gst).toLocaleString('en-IN') + '.00', 950, 980, 'bold 34px Arial');
    g.font = '18px Arial'; g.fillText('Page ref ' + salt, 1050, 1460);
    // a photograph's grain (made up, the same every time)
    const im = g.getImageData(0, 0, c.width, c.height), px = im.data; let r = 7 + k + salt * 13;
    for (let i = 0; i < px.length; i += 4){ r = (r * 1103515245 + 12345) & 0x7fffffff; const v = (r % 41) - 20; px[i] = Math.max(0, Math.min(255, px[i] + v)); px[i + 1] = Math.max(0, Math.min(255, px[i + 1] + v)); px[i + 2] = Math.max(0, Math.min(255, px[i + 2] + v)); }
    g.putImageData(im, 0, 0);
    return c; };
  const stmt = () => { const c = document.createElement('canvas'); c.width = 1400; c.height = 700; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#111'; g.font = '26px Arial';
    ['Date        Narration                          Debit      Credit     Balance', '01-04-2026  UPI/ZZ MADE UP FOODS/41123      1,250.00              98,750.00', '02-04-2026  NEFT CR ZZ IMAGINARY CO                      15,000.00  1,13,750.00', '05-04-2026  CHQ 000123 ZZ FAKE RENTALS      22,000.00              91,750.00'].forEach((t, i) => g.fillText(t, 30, 80 + i * 90)); return c; };
  const small = () => { const c = document.createElement('canvas'); c.width = 700; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 700, 240); g.fillStyle = '#222'; g.font = 'italic 34px Georgia, serif'; g.fillText('Bill No. ZZ-4821', 30, 90); g.fillText('Total Rs 7,350/-', 30, 180); return c; };
  window.__pics = [bill(0), bill(1), stmt(), small()]; return window.__pics.map((c) => c.toDataURL('image/png').split(',')[1]); }"""
# the same pictures read by the engine the app uses (getOcr) and by the engine run in the page (the build before; on it,
# loadBuiltInOcr(true) is the same engine as getOcr's), every pass the app makes
SAME_OCR = """async () => { const a = await getOcr(); if (!a) return {err: S.ocrError || 'none', b: S.ocrBuiltInError};
  const b = await loadBuiltInOcr(true); const out = {n: 0, same: 0, diff: [], words: 0, chars: 0, where: typeof ocrWhere === 'function' ? ocrWhere() : 'page'};
  for (const [i, c] of window.__pics.entries()){
    for (const psm of ['3', '11']){ const x = JSON.stringify(await a.recognize(c, psm)), y = JSON.stringify(await b.recognize(c, psm)); out.n++; if (x === y) out.same++; else if (out.diff.length < 2) out.diff.push([i, psm, x.slice(0, 120), y.slice(0, 120)]); out.chars += x.length; }
    const x = JSON.stringify(await a.tsv(c)), y = JSON.stringify(await b.tsv(c)); out.n++; if (x === y) out.same++; else if (out.diff.length < 2) out.diff.push([i, 'tsv', x.slice(0, 120), y.slice(0, 120)]); out.words += JSON.parse(x).length; }
  // the PNG the engine is given: made in the worker as the page makes it (canvasPng, the canvas's own toBlob)
  out.png = 0; out.pngSame = 0;
  if (a.png) for (const c of window.__pics){ const x = new Uint8Array(await a.png(c)), y = new Uint8Array(await (await canvasPng(c)).arrayBuffer()); out.png++; if (x.length === y.length && x.every((v, i) => v === y[i])) out.pngSame++; else if (out.diff.length < 3) out.diff.push(['png', x.length, y.length]); }
  return out; }"""
# what an uploaded bill was read as
READ = """() => Object.values(D().entries).filter((e) => /^zz-photo-/.test(e.fileName || '')).sort((a, b) => a.fileName.localeCompare(b.fileName)).map((e) => ({f: e.fileName, st: e.status,
  m: e.readMode || '', x: e.x && {g: e.x.vendorGstin, no: e.x.invoiceNo, d: e.x.invoiceDate, t: e.x.total, tx: e.x.taxable}, tr: (e.readTrace || []).map((t) => t.step + ':' + (t.ok ? 1 : 0)).join(' | ')}))"""

# B: the session's own Cloud.on() before (a copy), against the one now, for each kind of session kept
SAME_ON = """() => { const key = (() => { const ks = []; for (let i = 0; i < localStorage.length; i++) ks.push(localStorage.key(i)); return ks.find((k) => /cloudsess$/.test(k)) || 'tdsdesk:cloudsess'; })();
  const was = localStorage.getItem(key), was2 = sessionStorage.getItem(key), old = () => !!(Cloud.sess() && Cloud.sess().access_token);
  const vals = [null, '', 'null', '{', '[]', '0', '"x"', '{}', '{"access_token":""}', '{"access_token":"zz-made-up"}', was, '{"refresh_token":"zz"}', '{"access_token":0}', '{"access_token":"zz-2","x":1}', was, null, was];
  const put = (st, v) => { if (v === null) st.removeItem(key); else st.setItem(key, v); };
  let same = 0, n = 0; const diff = [];
  // kept in this browser (localStorage), and in this tab only (sessionStorage, "not my computer"), either over the other
  vals.forEach((v, i) => [[v, null], [null, v], [vals[(i + 3) % vals.length], v]].forEach(([l, t]) => { put(localStorage, l); put(sessionStorage, t);
    for (let k = 0; k < 2; k++){ n++; const a = Cloud.on(), b = old(); if (a === b) same++; else diff.push([i, l && l.slice(0, 20), t && t.slice(0, 20), a, b]); } }));
  put(localStorage, was); put(sessionStorage, was2);
  // a Cloud.sess put in its place (as tests do): followed
  const own = Cloud.sess; Cloud.sess = () => ({access_token: 'zz-stand-in'}); const s1 = Cloud.on(); Cloud.sess = () => null; const s2 = Cloud.on(); Cloud.sess = own;
  return {n: n + 2, same: same + (s1 === true) + (s2 === false), diff: diff.slice(0, 3), on: Cloud.on(), key}; }"""
BIG_SESS = """() => { const key = localStorage.getItem('tdsdesk-test:cloudsess') !== null ? 'tdsdesk-test:cloudsess' : 'tdsdesk:cloudsess'; const s = JSON.parse(localStorage.getItem(key));
  let t = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.zz'; while (t.length < 1100) t += 'MaDeUp' + t.length; s.access_token = t; s.refresh_token = 'zzmadeuprefresh01';
  localStorage.setItem(key, JSON.stringify(s)); window.__sessRaw = localStorage.getItem(key); return window.__sessRaw.length; }"""
MORE = """(n) => { for (let i = 0; i < n; i++){ const o = newCompany({name: "ZZ Made Up Client " + String(i).padStart(3, "0") + (i % 3 ? " Traders" : " Pvt Ltd"), gstin: ""}); S.companies[o.id] = o; D(o.id).loaded = true;
  o.stats = {drafts: i % 5, check: i % 7, records: 10}; } render(); return Object.values(S.companies).filter((c) => !c.deleted).length; }"""
# the session's parses counted (JSON.parse of the very text kept)
PARSES = """() => { if (window.__jp) return; window.__jp = {n: 0}; const p = JSON.parse; JSON.parse = function(t){ if (typeof t === 'string' && t.length > 900 && t === window.__sessRaw) window.__jp.n++; return p.apply(this, arguments); }; }"""
READY = "() => typeof S === 'object' && S && S.firm && typeof Cloud === 'object' && Cloud.st && !!Cloud.st.lastSync && typeof render === 'function'"
LATEST = {"setup": {"version": "2.5.3", "url": "https://x.example/assets/bridge-go/FinComBridge-Setup-2.5.3.exe", "sha256": "ab" * 32}}

try:
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"])
        if "A" in ONLY:
            # ---------- A. the built-in OCR
            print("A. Purchase: made-up bills read with the built-in OCR")
            ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append("A: " + str(e)[:300]))
            pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused")); cdp = ctx.new_cdp_session(pg)
            pg.goto(BASE); pg.wait_for_timeout(2500); pg.evaluate(OFFLINE); pg.wait_for_timeout(1000)
            pg.evaluate(SEED); pg.wait_for_timeout(1500)
            pg.evaluate(PICS, 0)
            s = pg.evaluate(SAME_OCR)
            ok(not s.get("err") and s["n"] == 12 and s["same"] == s["n"] and s["words"] > 40 and s.get("pngSame") == s.get("png"),
               "A1. the engine the app uses reads every made-up picture as the engine in the page: %s of %s passes the same (page layout, scattered text, the statement's words: %s words; the PNG given to it the same as the page makes: %s of %s)%s"
               % (s.get("same"), s.get("n"), s.get("words"), s.get("pngSame"), s.get("png"), "" if not s.get("diff") else " differ: %s" % s["diff"]) + ("" if not s.get("err") else " (OCR not working: %s)" % s))
            print("      the engine runs in: %s" % s.get("where"))
            # the page's own engine (the in-page one) gives the reference reading of each bill; then the upload, with the app's engine
            ref = pg.evaluate("""async () => { await readerLoad(); const b = await loadBuiltInOcr(true), out = [];
              for (const c of window.__pics.slice(0, 2)){ const o = await b.recognize(c, '3'); const r = freeParse(o.text, S.coId, 'x.png', {ocr: true}); out.push({ok: r.ok, g: r.j.vendorGstin, no: r.j.invoiceNo, d: r.j.invoiceDate, t: r.j.totalAmount}); } return out; }""")
            pg.evaluate(LOAF)
            best = None; tries = []
            for k in range(2):
                n0 = pg.evaluate("() => Object.keys(D().entries).length")
                pics = pg.evaluate(PICS, k + 1); pg.wait_for_timeout(500)
                pg.evaluate("() => { window.__lf = []; }")
                # (from files on disk: given as bytes, Playwright makes the files inside the page, seconds of the page's own time)
                files = []
                for i in range(2):
                    files.append(os.path.join(tmp, "zz-photo-%d-%d.png" % (k, i)))
                    with open(files[-1], "wb") as f: f.write(base64.b64decode(pics[i]))
                if CPU > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
                pg.set_input_files("#fileIn", files)
                pg.wait_for_timeout(1500)
                for _ in range(480):
                    if pg.evaluate("() => (S.jobs || []).filter((j) => /^zz-photo-%d-/.test(j.name || '')).length === 2 && (S.jobs || []).filter((j) => /^zz-photo-%d-/.test(j.name || '')).every((j) => ['done', 'partial', 'held', 'duplicate', 'failed', 'unsorted', 'notread'].includes(j.status))" % (k, k)): break
                    pg.wait_for_timeout(500)
                pg.wait_for_timeout(1500); cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
                lf = pg.evaluate("window.__lf.splice(0)"); top = max([x["d"] for x in lf] or [0]); tries.append(top)
                worst = sorted(lf, key=lambda x: -x["d"])[:1]
                if best is None or top < best[0]: best = (top, worst)
                if top <= OCR_MS: break
            got = pg.evaluate(READ); print("      jobs: %s" % pg.evaluate("() => (S.jobs || []).map((j) => [j.name, j.status, j.method || '', (j.msg || '').slice(0, 80)])"))
            print("      read: %s" % json.dumps(got)[:900])
            print("      the page's engine read: %s" % json.dumps(ref))
            mine = [x for x in got if x["f"].startswith("zz-photo-%d-" % (len(tries) - 1))]
            ok(best[0] <= OCR_MS, "A2. two made-up photographed bills uploaded and read at a %gx slower CPU:" % CPU + " the longest frame %d ms (at most %d; 2-10 s before), tries %s %s" % (best[0], OCR_MS, tries, best[1]))
            ok(len(mine) == 2 and all("Built-in OCR" in x["tr"] for x in mine), "    both read with the built-in OCR (%s)" % [x["tr"][:120] for x in mine])
            ok(len(mine) == 2 and all(r["ok"] for r in ref) and all(x["x"]["g"] == r["g"] and x["x"]["no"] == r["no"] and x["x"]["d"] == r["d"] and abs(float(x["x"]["t"] or 0) - float(r["t"] or 0)) < 0.01 for x, r in zip(mine, ref)),
               "    the drafts' supplier GSTIN, number, date and total as the page's own engine reads them (%s)" % [(x["x"] or {}).get("no") for x in mine])
            ctx.close()

        if "B" in ONLY:
            # ---------- B. the Tally page
            print("B. the Tally page from the sidebar, signed in, 400 more made-up clients, at a %gx slower CPU" % CPU)
            fx = TS.make(); cloud = TS.FakeCloud(fx); loop = []
            ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append("B: " + str(e)[:300]))
            pg.add_init_script(TS.signin_script(fx))
            ctx.route("https://*.supabase.co/**", cloud.route)
            ctx.route("https://*.sentry.io/**", lambda r: r.fulfill(status=200, body="{}"))
            ctx.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
            ctx.route("http://127.0.0.1:*/**", TS.bridges("own253", loop))
            cdp = ctx.new_cdp_session(pg)
            pg.goto(BASE + "#/today", wait_until="domcontentloaded", timeout=120000)
            pg.wait_for_function(READY, timeout=90000); pg.wait_for_timeout(5000)
            o = pg.evaluate(SAME_ON)
            ok(o["same"] == o["n"] and o["on"], "B1. Cloud.on() as before for every kind of session kept, a change in another tab too: %d of %d the same%s" % (o["same"], o["n"], "" if not o["diff"] else " differ: %s" % o["diff"]))
            sl = pg.evaluate(BIG_SESS); n = pg.evaluate(MORE, 400); pg.wait_for_timeout(6000)
            if CPU > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
            pg.evaluate(PARSES); pg.evaluate(LOAF); pg.wait_for_timeout(3000)
            res = []
            for k in range(3):
                pg.evaluate("() => { window.__lf = []; window.__jp.n = 0; }")
                pg.click('#side button[data-side="Tally"]'); pg.wait_for_timeout(5000)
                lf = pg.evaluate("window.__lf.splice(0)"); jp = pg.evaluate("window.__jp.n")
                rows = pg.evaluate("document.querySelectorAll('#app [data-tsm-table] tbody tr[data-tsm-kind=client]').length")
                res.append((max([x["d"] for x in lf] or [0]), jp, rows, sorted(lf, key=lambda x: -x["d"])[:1]))
                pg.click('#side button[data-side="Today"]'); pg.wait_for_timeout(4000)
            on_ms = []
            for _ in range(3):
                on_ms.append(pg.evaluate("() => { const t = performance.now(); let n = 0; for (let i = 0; i < 30000; i++) if (TCloud.on()) n++; return n === 30000 ? Math.round(performance.now() - t) : -1; }"))
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
            print("      %d clients, a session of %d characters; each click: longest frame, parses, rows: %s" % (n, sl, [(r[0], r[1], r[2]) for r in res]))
            ok(max(r[1] for r in res) <= PARSE_MAX and min(r[2] for r in res) >= 400, "B2. the sidebar's Tally: the session parsed at most %d times a click (%s; 30,000-60,000 before), %s client rows"
               % (PARSE_MAX, [r[1] for r in res], [r[2] for r in res]))
            ok(0 <= min(on_ms) <= ON_MS, "    30,000 TCloud.on(): %d ms (at most %d; 200-370 ms before), tries %s" % (min(on_ms), ON_MS, on_ms))
            bt = min(r[0] for r in res)
            ok(bt <= TALLY_MS, "B3. the click's longest frame, best of 3: %d ms (at most %d), %s" % (bt, TALLY_MS, [r[3] for r in res][0]))
        if "B" not in ONLY: ctx = None
        if ctx: ctx.close()
        br.close()
finally:
    srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
