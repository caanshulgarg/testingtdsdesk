"""python3 run_screens_browsers.py - every page opens in Chromium and in WebKit (Safari's engine), on a computer (1440x900)
and on a phone (iPhone 13), in the new look (what a person gets), with made-up books (the fixture) and no sign-in; the
owner, 28-Dec-2026: "Check everywhere if anything is broken... make sure it should not break at all".
Each page is opened by its address (src/js/52-routes.js), as a link or Refresh would, and checked for:
  - no error box (Guard's [data-guard]) and no screen whose file failed ([data-lazy-failed]);
  - no page error, no "could not be drawn" in the console;
  - no request to this site that failed (but itr-schema/, put there at publish time: docs/ITR-MODULE.md);
  - something drawn (not a blank page);
  - the page no wider than the screen (no sideways scroll; the widest thing past the edge is named): the TDS return's
    Validate & file list ran 500 px past a computer's screen, GSTR-3B's status line past a phone's (fixed 28-Dec-2026).
SCREENS_BROWSERS=chromium (or webkit) for one; a browser that cannot start here (WebKit's system libraries missing) is
said and skipped, not failed. SCREENS_ONLY=<part of an address> for some pages. The four runs go side by side.
Run on the React build (app/dist-test, or TDSDESK_SITE)."""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
ONLY = os.environ.get("SCREENS_ONLY", "")
BROWSERS = [b for b in os.environ.get("SCREENS_BROWSERS", "chromium,webkit").split(",") if b]
fails, lock = [], threading.Lock()
def ok(c, w):
    with lock:
        print(("  ok   " if c else "  FAIL ") + w, flush=True)
        if not c: fails.append(w)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", 0), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % srv.server_address[1]
books = json.load(open(CACHE))
# the client with its books, as run_every_screen.py seeds it
SEED = open(os.path.join(HERE, "run_every_screen.py")).read().split('SEED = """')[1].split('"""')[0]
WATCH = """() => { window.__drawn = []; const e = console.error; console.error = function (...a) {
  try { if (String(a[0]).includes('could not be drawn')) window.__drawn.push(String(a[0]) + ' ' + String(a[1] && (a[1].stack || a[1].message || a[1])).slice(0, 400)); } catch (x) {} return e.apply(this, a); }; }"""
# what is wrong on the page; past the screen's edge: the deepest thing there, with its class
STATE = """() => { const vw = document.documentElement.clientWidth, sw = document.documentElement.scrollWidth, m = document.getElementById('app'); let past = '';
  if (sw > vw + 1) for (const el of document.querySelectorAll('#app *')) { if (el.getBoundingClientRect().right <= vw + 1) continue;
    let q = el.parentElement, inBox = false; for (; q && q !== m; q = q.parentElement) if (getComputedStyle(q).overflowX !== 'visible') { inBox = true; break; }
    if (!inBox && !(el.checkVisibility && !el.checkVisibility()) && ![...el.children].some((k) => k.getBoundingClientRect().right > vw + 1)) { past = el.tagName.toLowerCase() + '.' + String(el.className).split(' ').join('.') + ' "' + (el.innerText || '').trim().slice(0, 50) + '"'; break; } }
  return {guard: [...document.querySelectorAll('[data-guard]')].map((e) => e.innerText.slice(0, 200)), lazy: document.querySelectorAll('[data-lazy-failed]').length,
    drawn: (window.__drawn || []).splice(0), text: m ? m.innerText.trim().length : 0, sw, vw, past}; }"""

FY, GST = "2025-26", "books/gst/07/202603/"
HOME = ["today", "compliance", "daily", "clients", "tally", "tally/activity", "tally/sent", "help", "inbox", "meetings", "tax-law",
        "settings", "settings/account", "settings/plan", "settings/closed"]
CLIENT = ["dash", "health", "inbox", "upload", "txn/bills", "txn/bank", "txn/sales", "purchase/draft", "purchase/review", "bank", "sales", "post/bills", "done/bills", "done/bank"] + \
  ["setup/" + t for t in ["settings", "cotally", "cotds", "deductees", "gstset", "bankset", "bankrules", "coclosed", "cosheets", "coremove", "copeople"]] + \
  ["books/" + t for t in ["import", "ledgers", "tieout", "reports", "reports/mis", "reports/3cd", "reports/dcf", "lookup", "letters", "mis", "mymis", "fs", "audit", "recon", "fb", "payroll",
    "corp", "corp-forms", "corp-docs", "corp-aoc4", "itr", "itr-sch", "itr-comp", "itr-checks", "itr-json", "purch-register", "purch-2b", "purch-recon", "purch-itc"]] + \
  ["books/tds/" + t for t in ["all", "notices", "ledgers", FY, FY + "/Q4", FY + "/challan-register", FY + "/all-challans", FY + "/checks/rates", FY + "/checks/limits",
    FY + "/checks/tieout", FY + "/checks/corr", FY + "/traces", FY + "/salary"] + [FY + "/Q1/26Q/" + t for t in ["deductor", "deductees", "challans", "deductions", "file"]] +
    [FY + "/Q4/" + f for f in ["26Q", "24Q", "27Q", "27EQ"]]] + \
  ["books/gst", "books/gst/ledgers", GST + "year", GST + "r1", GST + "r1/summary", GST + "r3b", GST + "r3b/summary", GST + "r2b"]
# (Integrations shows only to a firm signed in to FinCom's cloud: its sidebar link too; not opened here)

def run(p, bname, phone):
    name = "%s, %s" % (bname, "iPhone 13" if phone else "computer")
    try: br = getattr(p, bname).launch()
    except Exception as e:
        print("  SKIP %s: the browser does not start here (%s)" % (name, str(e).splitlines()[0][:160]), flush=True); return
    opts = {k: v for k, v in p.devices["iPhone 13"].items() if k != "default_browser_type"} if phone else {"viewport": {"width": 1440, "height": 900}}
    ctx = br.new_context(**opts)
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); perr, net = [], []
    pg.on("pageerror", lambda e: perr.append(str(e)[:300]))
    pg.on("requestfailed", lambda r: net.append("failed " + r.url[len(URL):][:120]) if r.url.startswith(URL) else None)
    pg.on("response", lambda r: net.append("%d %s" % (r.status, r.url[len(URL):][:120])) if r.status >= 400 and r.url.startswith(URL) and "/itr-schema/" not in r.url else None)
    pg.goto(URL); pg.wait_for_timeout(1500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })")
    pg.wait_for_timeout(600); pg.evaluate(WATCH)
    cid = pg.evaluate("(" + SEED + ")", [books, True]); pg.wait_for_timeout(1500)
    for h in ["#/" + x for x in HOME] + ["#/c/%s/%s" % (cid, x) for x in CLIENT]:
        shown = h.replace(cid, "<client>")
        if ONLY and ONLY not in shown: continue
        pg.evaluate("(h) => { location.hash = h; }", h); pg.wait_for_timeout(700)
        # (drawn, or 8 s: just after the start WebKit can take a second or two to fetch a screen's file)
        try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading') && (document.getElementById('app') || {innerText: ''}).innerText.trim().length >= 40", timeout=8000)
        except Exception: pass
        pg.wait_for_timeout(250)
        st = pg.evaluate(STATE); bad = []
        if st["guard"] or st["lazy"] or st["drawn"]: bad.append("error box: " + " | ".join(st["drawn"] + st["guard"] + (["a screen's file failed"] if st["lazy"] else [])))
        if perr: bad.append("page error: " + " | ".join(perr))
        if net: bad.append("requests: " + ", ".join(net))
        if st["text"] < 40: bad.append("a blank page")
        if st["sw"] > st["vw"] + 1: bad.append("%d px wider than the screen (%d): %s" % (st["sw"] - st["vw"], st["vw"], st["past"]))
        perr.clear(); net.clear()
        ok(not bad, "%s: %s%s" % (name, shown, ": " + "; ".join(bad)[:700] if bad else ""))
    ctx.close(); br.close()

def one(bname, phone):
    try:
        with sync_playwright() as p: run(p, bname, phone)
    except Exception as e: ok(False, "%s %s: %s" % (bname, phone, str(e)[:300]))

try:
    ts = [threading.Thread(target=one, args=(b, ph)) for b in BROWSERS for ph in (False, True)]
    for t in ts: t.start()
    for t in ts: t.join()
finally:
    srv.shutdown()
print("\n" + ("%d FAILED:\n  %s" % (len(fails), "\n  ".join(fails)) if fails else "all passed")); sys.exit(1 if fails else 0)
