"""python3 run_no_names.py - no computer's name and no other person's Windows login anywhere but Help & support
(next-fix-no-names, 04-Dec-2026; the owner, approved as "remove all names"): no page, toast, popup, tooltip, title,
aria-label, placeholder, downloaded file or message names a computer ("NWS144") or a Windows login ("NWS144\\someone").
The computers are "This computer", "Your Tally computer", "Computer 2" (app/src/lib/pcLabels.js: one numbering, by when
each computer key was made), a login not this person's own is "another login". Only Help & support (the Tally page's
"Advanced (for support)", and the diagnostic report) shows the real names, with which label each is ("Computer 2 = ...").

A made-up firm (the stand-in cloud of run_tally_page_clean.py) with three made-up computer keys:
  ZQHOST1 / ZQHOST1\\zqalpha   this person's own bridge (its Tally open with ZQ GAMMA TILES)
  ZQHOST1 / ZQHOST1\\zqbeta    another Windows login on the same computer (its Tally open with ZQ BETA PAPER)
  ZQHOST2 / ZQHOST2\\zqgamma   another computer, offline (keeps TEST TRADERS, the client with the made-up books)
Watched the whole time (a MutationObserver from the page's first line, the toasts, every file the page hands over to
save): every text and title / aria-label / placeholder / value the page ever shows, in both looks (classic and new), on
every screen of tests/run_every_screen.py's list, and with the Tally popups opened: the top bar's Tally icon and its
popover, the classic Tally panel, the Tally page's tabs, the owner's boxes (Make main, Changes only, posting settings,
Stop reading), the post preview's "how", the link picker's line, the client's Tally line and the firm's sign
(tallySignNow, tallyLine, postLineFor, Rec.flow/stuck, the bell's lines), the pairing toast (the payroll post's "where":
tests/run_payroll_post.mjs).
None of the computers' names nor another login (zqbeta, zqgamma) may appear (in any case) outside Help & support; inside it they must, with the labels' map.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_no_names.py   (SHOTS=<dir>: screenshots)"""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("NO_NAMES_PORT", "9611"))
SHOTS = os.environ.get("SHOTS", "")
ONLY = os.environ.get("NO_NAMES_ONLY", "")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

H1, H2 = "ZQHOST1", "ZQHOST2"
UA, UB, UC = H1 + "\\zqalpha", H1 + "\\zqbeta", H2 + "\\zqgamma"
# (this person's OWN Windows login, zqalpha, may be said: the rule is about computers and other people's logins; its full
# form "ZQHOST1\zqalpha" names the computer, so it may not)
NAMES = [H1, H2, "zqbeta", "zqgamma"]
NAME_RE = "zqhost[12]|zqbeta|zqgamma"
TT, BETA, GAMMA = "Test Traders Private Limited", "ZQ Beta Paper", "ZQ Gamma Tiles"
TTC, BETAC, GAMMAC = "TEST TRADERS", "ZQ BETA PAPER", "ZQ GAMMA TILES"
LATEST = {"setup": {"version": "2.5.22", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.22.exe", "sha256": "ef" * 32}}

# the page's watcher, from its first line: every text, attribute and toast that names one of the computers or logins,
# with where it was (inside Help & support or not) and the page's address then; and every file handed over to save
WATCH = r"""(() => {
  const RE = new RegExp('""" + NAME_RE + r"""', 'i'), ATTRS = ['title', 'aria-label', 'placeholder', 'value', 'alt', 'data-tip'];
  const OK = '[data-for-support], #diagBox, [data-pc-map]';
  window.__names = []; window.__namesOn = true;
  const where = () => { try { return location.hash + ' | ' + (typeof S === 'object' && S ? [S.view, S.tab, S.booksTab, S.homeTab, S.tallyTab].join('/') : ''); } catch (e) { return location.hash; } };
  const put = (el, text, how) => { if (!window.__namesOn || !text || !RE.test(text)) return; const e = el && el.nodeType === 1 ? el : el && el.parentElement;
    const allowed = !!(e && e.closest && e.closest(OK));
    window.__names.push({text: String(text).replace(/\s+/g, ' ').slice(0, 300), how, allowed, at: where(), tag: e ? e.tagName + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '') : ''}); };
  const scan = (n) => {
    if (!n) return;
    if (n.nodeType === 3) { put(n, n.nodeValue, 'text'); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    ATTRS.forEach((a) => { if (n.hasAttribute && n.hasAttribute(a)) put(n, n.getAttribute(a), a); });
    if ((n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') && n.value) put(n, n.value, 'value');
    if (n.tagName === 'OPTION') put(n, n.textContent, 'option');
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let x; while ((x = w.nextNode())) { if (x.nodeType === 3) put(x, x.nodeValue, 'text'); else { ATTRS.forEach((a) => { if (x.hasAttribute(a)) put(x, x.getAttribute(a), a); }); if ((x.tagName === 'INPUT' || x.tagName === 'TEXTAREA') && x.value) put(x, x.value, 'value'); } }
  };
  const mo = new MutationObserver((ms) => ms.forEach((m) => {
    if (m.type === 'childList') m.addedNodes.forEach(scan);
    else if (m.type === 'characterData') put(m.target, m.target.nodeValue, 'text');
    else if (m.type === 'attributes') put(m.target, m.target.getAttribute(m.attributeName), m.attributeName);
  }));
  const go = () => { if (!document.documentElement) return setTimeout(go, 5); mo.observe(document.documentElement, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS}); };
  go();
  // a value typed into a box by the page itself (a textarea's value is not an attribute)
  const vset = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  Object.defineProperty(HTMLTextAreaElement.prototype, 'value', {configurable: true, get() { return vset.get.call(this); }, set(v) { put(this, v, 'value'); return vset.set.call(this, v); }});
  // every file the page hands over to save (CSV, text, JSON...)
  const cou = URL.createObjectURL;
  URL.createObjectURL = function (b) { try { if (b && b.text && b.size < 5e6 && !/^(image|video|audio)\//.test(b.type || '')) b.text().then((t) => { if (RE.test(t)) window.__names.push({text: (t.match(new RegExp('.{0,60}(' + RE.source + ').{0,60}', 'i')) || [''])[0], how: 'file ' + (b.type || ''), allowed: false, at: where(), tag: 'download'}); }); } catch (e) {} return cou.apply(this, arguments); };
})()"""
LEAKS = "() => { const l = window.__names.filter((x) => !x.allowed); window.__names = window.__names.filter((x) => x.allowed); return l; }"

SEED = """([books]) => { S.firm.firmName = "Test Firm of Accountants";
  const c = newCompany({name: "Test Traders Private Limited", gstin: "07AAGCL4827M1Z3"}); c.tan = "DELT12345A"; S.companies[c.id] = c; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.coId = c.id; S.view = "company"; S.tab = "dash"; S.loadingCo = false;
  const b = Object.assign({loading: false, challans: [], alloc: {}}, books, {cid: c.id}); S.books = b; S.books.map = Books.mapLedgers(b.vouchers, {}); LedMaster.refresh(S.books);
  window.__bk = S.books; refreshStats(c.id); Store.saveFirm(); Store.saveCompany(c); render(); return c.id; }"""

CLIENT = [["Overview", "goClient('dash')"], ["Inbox", "goClient('inbox')"], ["Transactions", "goClient('txn')"],
  ["Purchase", "goClient('bills')"], ["Bank", "goClient('bank')"], ["Sales", "goClient('sales')"],
  ["Post to Tally", "goClient('post')"]] + [["Books " + t, "goClient('books:%s')" % t] for t in
  ["import", "tds", "gst", "recon", "reports", "mis", "mymis", "fs", "audit", "tieout", "lookup", "letters", "ledgers", "corp", "corp-forms", "corp-docs", "corp-aoc4", "itr", "itr-sch", "itr-comp", "itr-checks", "itr-json"]] + \
  [["Client setup " + t, "S.step = null; S.tab = '%s'; render()" % t] for t in
  ["settings", "cotally", "cotds", "deductees", "gstset", "bankset", "bankrules", "coclosed", "cosheets", "coremove"]]
SHORT = ["Overview", "Post to Tally", "Bank", "Purchase", "Client setup cotally"]
HOME = [["Today", "navHome('today')"], ["Compliance", "navHome('compliance')"], ["Daily Check", "navHome('daily')"], ["Clients", "navHome('clients')"], ["Tally", "navHome('tally')"],
  ["Integrations", "navHome('integrations')"], ["Help", "navHome('help')"], ["Inbox (all clients)", "navHome('inbox')"], ["Settings", "goSettings(null)"],
  ["Settings account", "goSettings('account')"], ["Settings plan", "goSettings('plan')"], ["Settings closed", "goSettings('closed')"]]
TALLY_TABS = ["computers", "sent", "activity", "settings"]

def main():
    books = json.load(open(CACHE))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if SHOTS else 1, accept_downloads=True)
        ctx.add_init_script(WATCH)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.set_default_timeout(8000)
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", E("(s) => { const e = document.querySelector(s); return e ? e.innerText : ''; }", sel)).strip()
        def settle(ms=900):
            pg.wait_for_timeout(ms)
            try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=6000)
            except Exception: pass
            pg.wait_for_timeout(200)
        def until(js, t=10000):
            try: pg.wait_for_function("() => { try { return !!(" + js + "); } catch (e) { return false; } }", timeout=t); return True
            except Exception: return False
        def shot(name, sel=None):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True); pg.wait_for_timeout(300); path = os.path.join(SHOTS, name + ".png")
            try:
                if sel and n(sel): pg.locator(sel).first.screenshot(path=path)
                else: pg.screenshot(path=path)
                print("  shot " + path)
            except Exception as e: print("  (no shot %s: %s)" % (name, str(e)[:80]))
        found = []   # every leak, for the summary
        def leaks(where):
            pg.wait_for_timeout(150)
            l = E(LEAKS)
            seen = []
            for x in l:
                k = (x["how"], x["text"][:120])
                if k not in seen: seen.append(k)
            ok(not l, "%s: no computer's name or login shown%s" % (where, "" if not l else " -- " + " || ".join("[%s %s] %s" % (x["how"], x["tag"], x["text"][:140]) for x in l[:4]) + (" (+%d)" % (len(l) - 4) if len(l) > 4 else "")))
            found.extend((where, x) for x in l)
        def words(where, js, *a):
            # strings the page shows, from the functions that make them
            try: v = E(js, *a)
            except Exception as e: v = {"(error)": str(e)[:200]}
            bad = {k: s for k, s in (v or {}).items() if isinstance(s, str) and re.search(NAME_RE, s, re.I)}
            ok(not bad, "%s: no name in its words%s" % (where, "" if not bad else " -- " + json.dumps(bad)[:600]))
            return v

        print("== the made-up firm: three computer keys, three clients")
        tt = E(SEED, [books]); settle(1500)
        up = {"port": 9000, "ok": True, "skipped": False, "n": 1, "error": "", "reason": "open"}
        dA = T.dev(1, H1, UA, tally="open", opened=(GAMMAC,), version="2.5.22", rec=(GAMMAC,), beat={"bridgePort": 9101, "windowsUser": UA, "computer": H1}, ports=[up])
        dB = T.dev(2, H1, UB, tally="open", opened=(BETAC,), version="2.5.22", rec=(BETAC,), beat={"bridgePort": 9150, "windowsUser": UB, "computer": H1}, ports=[dict(up, port=9010)])
        dC = T.dev(3, H2, UC, at="ago:300", tally="closed", opened=(), version="2.5.20", rec=(TTC,), beat={"bridgePort": 9101, "windowsUser": UC, "computer": H2,
                   "recorderStuck": [{"company": TTC, "n": 2, "since": "ago:200", "day": "2026-11-30"}]}, ports=[])
        for d, nm, made in ((dA, UA, "2026-02-01T05:00:00Z"), (dB, UB, "2026-03-01T05:00:00Z"), (dC, UC, "2026-04-01T05:00:00Z")):
            d["name"] = d["info"]["computer"] + " · " + nm; d["created_at"] = made
        cos = [{"company": TTC, "client_id": "NAME:" + TT, "device_id": dC["id"], "gstin": "", "last_seen": "ago:300"},
               {"company": BETAC, "client_id": "NAME:" + BETA, "device_id": dB["id"], "gstin": "", "last_seen": "ago:0.5"},
               {"company": GAMMAC, "client_id": "NAME:" + GAMMA, "device_id": dA["id"], "gstin": "", "last_seen": "ago:0.5"}]
        # the recorder's lines from each computer, two held for minutes (the cloud's pc is the computer's name)
        lines = [{"id": 1, "client_id": "NAME:" + TT, "company": TTC, "device_id": dC["id"], "pc": H2, "state": "held", "received_at": "ago:30", "vch_date": "2026-11-30", "held_why": "Tally is not open on " + H2, "object_guid": "g-1", "kind": "voucher"},
                 {"id": 2, "client_id": "NAME:" + BETA, "company": BETAC, "device_id": dB["id"], "pc": H1, "state": "received", "received_at": "ago:20", "vch_date": "2026-12-01", "object_guid": "g-2", "kind": "voucher"}]
        bks = {k: T.book(k) for k in (TT, BETA, GAMMA)}
        ids = E(T.SETUP, [[dA, dB, dC], cos, lines, "owner", [TT, BETA, GAMMA], True, bks])
        E("() => { const r0 = Cloud.rpc; Cloud.rpc = async (fn, a) => /_list$/.test(fn) ? [] : r0(fn, a); }")
        E("() => { window.__linksApi = false; S.account = Object.assign(S.account || {}, {me: Object.assign((S.account || {}).me || {}, {role: 'owner', email: 'zz-owner@example.com', name: 'ZZ Owner'})}); }")
        E(TS.EXTRA, [[], [], [], {}, []])
        # this person's own bridge: ZQHOST1\\zqalpha, answering here (the page's look on 127.0.0.1 finds it)
        E(TS.PINGS, {"9101": TS.ping(9101, True, UA, version="2.5.22", bridgeId="go-1"), "9150": TS.ping(9150, False, UB, version="2.5.22", bridgeId="go-2")})
        E(TS.FORGET); E(TS.MINE, ["linked", "go-1", dA["id"]])
        E(TS.LOCAL, [[GAMMAC], UA, "go-1"])
        E("([pc]) => { Bridge.st.computer = pc; Bridge.st.beat = {computer: pc, windowsUser: Bridge.st.user}; Bridge.st.sessions = [{port: 9000, ok: true, skipped: false, mine: true, companies: [{name: 'ZQ GAMMA TILES'}]}]; render(); }", [H1])
        # the cloud's computers' lines (migration 221 writes the computer's name and its login in them)
        TELL = {"ok": True, "at": "2026-12-04T05:00:00Z", "books": [], "computers": [
            {"device": dA["id"], "computer": H1, "code": "ok", "words": "Reading on %s (%s)." % (H1, UA), "fix": None, "mine": True},
            {"device": dB["id"], "computer": H1, "code": "other_login", "words": "Open Tally on %s for %s." % (H1, UB), "fix": None, "mine": False},
            {"device": dC["id"], "computer": H2, "code": "bridge_off", "words": "Start FinCom Bridge on %s." % H2, "fix": None, "mine": False}]}
        E("""(v) => { window.__tellV = v; const rpc = TCloud.rpc;
          TCloud.rpc = async (fn, a) => fn === 'tally_tell_view' ? JSON.parse(JSON.stringify(window.__tellV)) : rpc(fn, a);
          if (typeof FCTell === 'object') { FCTell.forget(); FCTell.load(true); } }""", TELL)
        settle(2500)
        cids = {TT: tt, BETA: ids[BETA], GAMMA: ids[GAMMA]}
        E(LEAKS)   # (what the seeding itself drew, before anything was opened: the next screen draws it again)

        for look in ("classic", "new look"):
            print("\n==== %s" % look)
            E("(on) => { FCNewLook.set(on); S.tallyMore = {}; render(); }", look == "new look"); settle(1500)
            E("(cid) => { S.coId = cid; S.view = 'company'; S.books = window.__bk; goClient('dash'); }", tt); settle(1200)
            leaks("%s: %s's Overview" % (look, TT))
            print("== every screen of the client with books")
            for label, js in CLIENT:
                if ONLY and ONLY not in label: continue
                E("(cid) => { S.coId = cid; S.books = window.__bk; }", tt)
                E("() => { " + js + "; }"); settle(700)
                leaks("%s: %s" % (look, label))
            for nm in (BETA, GAMMA):
                print("== %s" % nm)
                for label, js in CLIENT:
                    if label not in SHORT: continue
                    E("(cid) => { S.coId = cid; S.view = 'company'; }", cids[nm]); E("() => { " + js + "; }"); settle(700)
                    leaks("%s: %s > %s" % (look, nm, label))
            print("== the firm's screens")
            for label, js in HOME:
                if ONLY and ONLY not in label: continue
                E("() => { S.view = 'home'; " + js + "; }"); settle(800)
                leaks("%s: %s" % (look, label))
            print("== the Tally page's tabs (the support fold closed)")
            for tab in TALLY_TABS:
                E("(t) => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyTab = t; navHome('tally'); }", tab); settle(1500)
                leaks("%s: Tally page > %s" % (look, tab))
                if tab == "computers": shot("%s-tally-page" % look.replace(" ", ""), "#app main")
            print("== the Tally icon's popover and the classic panel, on each client and the firm's pages")
            for nm in (TT, BETA, GAMMA, None):
                if nm: E("(cid) => { S.coId = cid; S.view = 'company'; S.books = cid === window.__bk.cid ? window.__bk : S.books; goClient('dash'); }", cids[nm])
                else: E("() => { S.view = 'home'; navHome('today'); }")
                settle(900)
                if n("[data-tally-icon]"):
                    try: pg.locator("[data-tally-icon]").first.click(timeout=3000)
                    except Exception: pass
                    until("document.querySelector('.tally-pop:not([data-tally-pop-wait])')", 5000); settle(500)
                    if nm == BETA: shot("%s-tally-popover-beta" % look.replace(" ", ""), ".tally-pop")
                    leaks("%s: the Tally popover (%s)" % (look, nm or "firm"))
                    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
                E("() => { S.tallyPanel = true; render(); }"); settle(700)
                leaks("%s: the Tally panel (%s)" % (look, nm or "firm"))
                E("() => { S.tallyPanel = false; render(); }"); pg.wait_for_timeout(200)
            print("== the bell, every line's details open")
            E("() => { S.view = 'home'; navHome('today'); }"); settle(900)
            if n("button[data-bell]"):
                try: pg.locator("button[data-bell]").first.click(timeout=3000)
                except Exception: pass
                settle(700)
                for b in pg.locator("button.al-more").all()[:20]:
                    try: b.click(timeout=1000)
                    except Exception: pass
                settle(300); leaks("%s: the bell" % look)
                if look == "new look": shot("newlook-bell", "#app")
                pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

        print("\n==== the words the Tally parts make")
        E("() => { FCNewLook.set(false); }")
        for nm in (TT, BETA, GAMMA):
            words("tallySignNow / tallySign / tallyLine / postLineFor / tallyStatus (%s)" % nm, """(cid) => { const co = S.companies[cid], o = {};
              const put = (k, v) => { if (v == null) return; if (typeof v === 'string') o[k] = v; else if (Array.isArray(v)) v.forEach((x, i) => put(k + '.' + i, x)); else if (typeof v === 'object') Object.keys(v).forEach((j) => { if (!/^(win|user|through|device|stop|line|raw|p|dev|devs|deviceId|id|sig)$/.test(j)) put(k + '.' + j, v[j]); }); };
              const s = tallySignNow(co); put('sign', s); put('signWords', tallySignWords(s)); put('steady', tallySign(co));
              const l = tallyLine(co); if (l) { put('line.text', l.text); put('line.say', l.say); put('line.computer', l.computer); }
              if (typeof postLineFor === 'function') put('postLine', postLineFor(co));
              if (typeof postToProblem === 'function') put('postProblem', postToProblem(co));
              if (typeof tallyStatus === 'function') { const t = tallyStatus(co); put('status.word', t.word); put('status.computer', t.computer); put('status.text', t.line && t.line.text); }
              if (typeof tallyHere === 'function') { const h = tallyHere(co); put('here', tallyHereWords(h)); put('here.label', h.label); put('here.hint', h.hint); }
              return o; }""", cids[nm])
        words("the recorder's waiting lines and stuck saves (Rec.flow, Rec.stuck)", """() => { const o = {}; try { (Rec.flow().needs || Rec.flow() || []).forEach((g, i) => { o['need' + i] = g.text || ''; o['needpc' + i] = g.pc || ''; }); } catch (e) { o.flowErr = String(e); }
            try { Rec.waiting().forEach((w, i) => { o['why' + i] = w.why; }); } catch (e) {} try { Rec.stuck().forEach((x, i) => { o['stuck' + i] = x.pc; }); } catch (e) {} return o; }""")
        words("the bell's lines (AlertHub.all: text, fix, details)", """() => { const o = {}; try { AlertHub.all().forEach((x, i) => { o['a' + i] = String(x.text || ''); o['f' + i] = String(x.fix || ''); o['d' + i] = typeof x.details === 'string' ? x.details : ''; }); o.n = String(AlertHub.all().length); } catch (e) { o.err = String(e); }
            try { if (typeof postThroughWords === 'function') o.through = postThroughWords(S.companies[Object.keys(S.companies)[0]]); } catch (e) {} return o; }""")
        words("the bridges' words (TCloud.bridgeWords: Post's target, the owner's boxes)", "() => { const o = {}; TCloud.bridgesHeard().forEach((r, i) => { o['b' + i] = TCloud.bridgeWords(r, 'ZQ CO'); }); return o; }")

        sc = E("() => [pcScrub('Saved by zqbeta@example.com; Start FinCom Bridge on ZQHOST2.'), pcScrub('Open Tally on ZQHOST1 for ZQHOST1\\\\zqbeta.'), pcScrub('C:\\\\Users\\\\zqgamma\\\\TallyPrime')]")
        ok(sc[0] == "Saved by zqbeta@example.com; Start FinCom Bridge on Computer 3." and sc[1] in ("Open Tally on this computer for another login.", "Open Tally on your Tally computer for another login.")
           and "zqgamma" not in sc[2], "pcScrub: names said as labels, a login as another login, an email left as it is: %s" % sc)
        print("\n==== the owner's boxes and toasts (Tally page)")
        E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyTab = 'computers'; navHome('tally'); }"); settle(2500)
        until("typeof TCloud.makeMain === 'function'", 8000)
        def box(where, js):
            E("() => { const b = document.getElementById('confirmBox'); if (b) b.style.display = 'none'; }")
            try: E("() => { " + js + " }")
            except Exception as e: print("  (%s: %s)" % (where, str(e)[:100]))
            pg.wait_for_timeout(500)
            if n("#confirmBox [data-cbx=no]") and E("() => document.getElementById('confirmBox').style.display === 'flex'"):
                if where.startswith("Make main"): shot("owner-box-make-main", "#confirmBox .cbx")
                pg.click("#confirmBox [data-cbx=no]"); pg.wait_for_timeout(300)
            leaks("the owner's box: " + where)
        R = "TCloud.bridgesHeard().find(x => x.device.id === '%s')"
        box("Make main (another login's bridge)", "const r = %s; if (r) TCloud.makeMain(r);" % (R % dB["id"]))
        box("Changes only", "const r = %s; if (r && TCloud.changesOnly) TCloud.changesOnly(r, true);" % (R % dB["id"]))
        box("Release the identity", "const r = %s; if (r && TCloud.releaseIdentity) TCloud.releaseIdentity(r);" % (R % dC["id"]))
        box("Posting settings emptied", "const d = TCloud.pane.devices.find(x => x.id === '%s'); if (d && TCloud.postSettings) TCloud.postSettings(d, {only: '', only0: 'ZQ CO', bills: 10, bank: 50});" % dB["id"])
        box("Stop reading", "const r = %s; if (r) TCloud.readStop(r);" % (R % dB["id"]))
        E("() => { window.__ctl0 = TCloud.control; TCloud.control = async (fn, a, said) => { toast(said); }; }")
        box("trial tools' toast", "const d = TCloud.pane.devices.find(x => x.id === '%s'); if (d && TCloud.trialTools) TCloud.trialTools(d, true);" % dB["id"])
        box("changes' source toast", "const d = TCloud.pane.devices.find(x => x.id === '%s'); if (d && TCloud.recorderSource) TCloud.recorderSource(d, 'both');" % dB["id"])
        box("link a member toast", "const r = %s; if (r && TCloud.linkMember) TCloud.linkMember('zz-member', r);" % (R % dB["id"]))
        box("resume reading toast", "const r = %s; if (r) TCloud.readResume({device: r.device, computer: r.computer});" % (R % dB["id"]))
        E("() => { TCloud.control = window.__ctl0; }")
        box("the pairing's toast", "toast('Connected to FinCom Bridge on ' + (Bridge.st.computer || 'this computer') + '.');")

        print("\n==== Help & support: the names are there, with each one's label")
        E("() => { S.view = 'home'; S.coId = null; S.tallyTab = 'computers'; S.tallyMore = {support: true, page: true, pcmap: true}; navHome('tally'); }"); settle(2500)
        until("document.querySelector('[data-for-support] [data-staged-wait]') === null", 15000); settle(1000)
        sup = txt("[data-for-support]")
        ok(H1 in sup and H2 in sup, "Help & support shows the computers' names (%s)" % ("both" if H1 in sup and H2 in sup else sup[:200]))
        mp = txt("[data-pc-map]")
        ok(bool(re.search(r"Computer \d+ = %s" % H2, mp)) and bool(re.search(r"(This computer|Your Tally computer|Computer \d+) = %s" % H1, mp)) and "zqbeta" in mp,
           "Help & support maps each label to its computer and logins: %s" % mp[:300])
        shot("help-support-map", "[data-pc-map]")
        leaks("Help & support (outside its fold)")

        br.close()
    srv.shutdown()
    print("\nleaks: %d" % len(found))
    for w, x in found[:60]: print("  - %s | %s | %s | %s" % (w[:60], x["how"], x["at"][:50], x["text"][:200]))
    print("page errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
