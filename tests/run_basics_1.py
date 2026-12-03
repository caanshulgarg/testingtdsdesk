"""python3 run_basics_1.py - a batch of small, certain fixes (next-fix-basics-1, 03-Dec-2026), each seen first in the
running app (made-up client, made-up books: tests/fixtures/books, and made-up bank lines and bills):
   1. GST > Input register: the chips say "₹10,800.00", never "₹₹10,800.00";
   2. a bank statement's label: "01-Apr-2026 to 28-Apr-2026", never "... 28-Apr-2026 2026" (the picker, the gap line);
   3. GST settings: "Settings of <GSTIN> · from Tally, Client setup", never "from from Tally";
   4. an unknown Books address (#/c/<client>/books/zzz) opens Reports, titled Reports (not "From Tally" over GST);
   5. FinCom Books signed out: plain words and the app's Sign in (no red box);
   6. Daily Check signed out: the same, with Sign in;
   7. Help: a search with no article: "No article matches", never the article opened before;
   8. TDS/GST ledgers with no ledger list from Tally but the books' entries naming ledgers: the line says what is shown;
   9. Client setup's "N of M set up" and "To finish (k)" count the same sections; ITR's "Show all" says what more it
      shows; MIS, Audit and the quick periods count "today" the same (India's day, whatever the computer's clock zone);
  10. the new look: the client's Home page is titled Home, Client settings is titled Client settings;
  11. + New entry: the date in FinCom's dd-Mon-yyyy box; the voucher types' keys are Alt+J/P/R/C and work; F5 is left
      to the browser;
  12. Bank > More: "Download as CSV (opens in Excel)";
  13. TDS deductor details: "Branch / division" fits its box; no red before an attempt (a field left, or Validate & file);
  14. Bank lines: the actions (Split, Rule, Undo) have room, never cut; Purchase > review: "No TDS", not "Not covered by 1";
   B. the Tally icon's hover card: no computer name or Windows login; the Tally page's "Computers that send Tally's
      books" (and Tally > Settings' "Computers that send"): "This computer" / "Computer 2", another person's login as
      "another login".
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_basics_1.py   (SHOTS=<dir> SHOT_TAG=<before|after>:
screenshots at deviceScaleFactor 2)."""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE, GSTIN
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
SHOTS, TAG = os.environ.get("SHOTS", ""), os.environ.get("SHOT_TAG", "after")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 0), functools.partial(Q, directory=SITE)); PORT = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
books = json.load(open(CACHE))
NAME, PAN = "ZZ Made Up Traders Private Limited", "AAGCL4827M"
OFFLINE = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the made-up client with the made-up books (as run_help_ui.py), and a made-up bank account
CLIENT = """([bk, name, gstin, pan]) => { const c = newCompany({name, gstin, pan}); c.id = "zzbasics1"; S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.loadingCo = false;
  c.bankAccounts = [{id: "bazz1", bank: "Demo Bank", acct: "50100123454321", ifsc: "DEMO0001234", last4: "4321", ledger: "Demo Bank A/c"}];
  S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c);
  S.books = Object.assign({loading: false, challans: [], alloc: {}}, bk, {cid: c.id, misCfg: {freq: "off"}, auditCfg: {freq: "off"}, twoBs: {}}); S.books.map = Books.mapLedgers(bk.vouchers, {}); LedMaster.refresh(S.books); window.__bk = S.books;
  S.tab = "books"; S.booksTab = "gst"; render(); return c.id; }"""
def csv(period, lines):
    head = ["Demo Bank,,,,,", "Account Number: 50100123454321,,,,,", "IFSC: DEMO0001234,,,,,", "Statement period: %s,,,,," % period, "Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance"]
    return "\n".join(head + lines) + "\n"
CSV_FEB = csv("01/02/2026 to 28/02/2026", ["02/02/2026,NEFT CR-GAMMA CO-AXISN26032000999,,,25000.00,25000.00", "10/02/2026,ATM CASH WDL PARK ST,,5000.00,,20000.00",
                                           "28/02/2026,INT CREDIT,,,150.00,20150.00"])
CSV = csv("01/04/2026 to 28/04/2026", ["01/04/2026,NEFT CR-ALPHA TRADERS-AXISN26092000111,,,25000.00,45150.00", "05/04/2026,UPI/609512345678/BETA STORES/beta@ok,,1200.00,,43950.00",
                                       "09/04/2026,ATM CASH WDL MG ROAD,,5000.00,,38950.00", "28/04/2026,INT CREDIT,,,350.00,39300.00"])
# made-up Tally computers: this browser's (asha on PC7) and another person's on another computer (ravi on NWS999)
DEVS = """() => {
  const now = new Date().toISOString(), mk = (id, pc, user, bid) => ({id, name: pc + " · " + user, version: "2.5.18", last_seen: now,
    info: {computer: pc, user: pc + "\\\\" + user, beat: {computer: pc, windowsUser: pc + "\\\\" + user, version: "2.5.18", tally: "open", open: []},
      bridges: {[bid]: {computer: pc, user: pc + "\\\\" + user, version: "2.5.18", at: now, tally: "open", open: []}}}});
  return [mk("dev-a", "PC7", "asha", "go-a"), mk("dev-b", "NWS999", "ravi", "go-b")]; }"""

def main():
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 950}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OFFLINE); pg.wait_for_timeout(800)
        pg.set_default_timeout(8000)
        E = pg.evaluate
        txt = lambda sel: re.sub(r"\s+", " ", E("(s) => { const e = document.querySelector(s); return e ? e.innerText : ''; }", sel)).strip()
        n = lambda sel: pg.locator(sel).count()
        def wait(js, t=10000):
            try: pg.wait_for_function("() => { try { return !!(" + js + "); } catch (e) { return false; } }", timeout=t); return True
            except Exception: return False
        def shot(name, sel=None):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True); path = os.path.join(SHOTS, "%s-%s.png" % (name, TAG))
            if sel and n(sel): pg.locator(sel).first.screenshot(path=path)
            else: pg.screenshot(path=path)
            print("  shot " + path)
        def books_on(): E("() => { S.books = window.__bk; S.view = 'company'; S.coId = 'zzbasics1'; }")
        title = lambda: txt(".tbar-title h2")
        cid = E(CLIENT, [books, NAME, GSTIN, PAN]); pg.wait_for_timeout(1500); E("() => { S.books = window.__bk; render(); }"); pg.wait_for_timeout(2000)

        print("== 1. GST > Input register: one rupee sign")
        ym = E("() => { const v = (S.books.vouchers || []).find(v => /RCM/i.test(JSON.stringify(v.ent || []))); return v ? v.date.slice(0, 6) : '202601'; }")
        E("(ym) => { S.tab = 'books'; S.booksTab = 'gst'; S.gstReg = '07'; S.gstYm = ym; S.gstView = 'return'; gstPartGo('inreg'); }", ym)
        wait("document.querySelectorAll('.gf-chip').length > 0", 15000)
        chips = E("() => [...document.querySelectorAll('.gf-chip')].map(e => e.innerText.replace(/\\s+/g, ' '))")
        ok(len(chips) > 0 and all("₹₹" not in c for c in chips) and any(re.search(r"· ₹\d", c) for c in chips), "1. the chips have one ₹ (%s)" % chips[:4])
        shot("01-input-register", ".gf-chip")

        print("== 3. GST settings: 'from Tally', once")
        E("() => { S.tab = 'gstset'; S.gsetReg = '07'; render(); }"); wait("document.querySelector('[data-gset-shown]')", 10000)
        sh = txt("[data-gset-shown]")
        ok(sh.startswith("Settings of ") and "from from" not in sh and "from Tally" in sh, "3. %s" % sh)
        shot("03-gst-settings", "[data-gset-shown]")

        print("== 8. TDS ledgers: the line agrees with the ledgers shown")
        E("() => { S.tab = 'books'; S.booksTab = 'tds'; S.tdsView = 'ledgers'; S.ledKind = 'all'; render(); }")
        wait("document.querySelector('[data-led-status]') && document.querySelectorAll('[data-led-table=main] tbody tr').length > 1", 20000)
        rows = n("[data-led-table=main] tbody tr"); st = txt("[data-led-status-line]")
        ok(rows > 1 and "No ledgers from Tally yet" not in st and re.search(r"\d", st), "8. %d ledgers shown; the line: %s" % (rows, st))
        shot("08-ledgers", "[data-led-status]")

        print("== 9a. Client setup: N of M set up and To finish count the same sections")
        E("() => { S.tab = 'settings'; render(); }"); wait("document.querySelector('[data-set-progress]')", 10000)
        prog = E("() => (document.querySelector('[data-set-progress]') || {}).getAttribute ? document.querySelector('[data-set-progress]').getAttribute('data-set-progress') : ''")
        fin = txt("[data-set-needs] > b")
        m1, m2 = re.match(r"(\d+)/(\d+)", prog or ""), re.search(r"\((\d+)\)", fin)
        ok(bool(m1 and m2) and int(m1.group(2)) - int(m1.group(1)) == int(m2.group(1)), "9a. %s set up, %s" % (prog, fin))
        shot("09a-client-setup", "[data-set-client]")

        print("== 9b. ITR: 'Show all' says what more it shows")
        E("() => { S.tab = 'books'; S.booksTab = 'itr-checks'; render(); }"); wait("document.querySelector('[data-itr-show]')", 20000)
        head = E("() => +(document.querySelector('[data-itr-open]') || {getAttribute: () => -1}).getAttribute('data-itr-open')")
        show = txt("[data-itr-show]"); allN = E("() => document.querySelectorAll('[data-itr-count]').length ? [...document.querySelectorAll('[data-itr-count]')].reduce((a, e) => a + parseInt(e.innerText, 10), 0) : -1")
        ms = re.search(r"(\d+)", show)
        ok(bool(ms) and head >= 0 and int(ms.group(1)) == allN - head and "Show all" not in show, "9b. %d to look at; the link: %s (of %d)" % (head, show, allN))

        print("== 7. Help: a search with no article")
        E("() => { S.view = 'home'; navHome('help'); }"); wait("document.querySelector('.sp-art')", 10000)
        pg.locator(".sp-art").first.click(); pg.wait_for_timeout(300)
        art = txt(".sp-gright h3")
        pg.fill('input[aria-label="Search the guide"]', "zzqqxx"); pg.wait_for_timeout(500)
        right = txt(".sp-gright")
        ok(art and art not in right and "No article matches" in right, "7. the article '%s' is not shown; the pane: %s" % (art, right[:120]))
        shot("07-help-none", ".sp-guide")
        pg.fill('input[aria-label="Search the guide"]', "")

        print("== 6. Daily Check signed out: Sign in")
        E("() => navHome('daily')"); wait("document.querySelector('[data-daily]')", 10000)
        ok(n("[data-daily] button:has-text('Sign in')") == 1, "6. Daily Check has Sign in (%s)" % txt("[data-daily]"))
        shot("06-daily-signedout", "#app")
        if n("[data-daily] button:has-text('Sign in')"):
            pg.click("[data-daily] button:has-text('Sign in')"); pg.wait_for_timeout(500)
            ok(E("S.homeTab === 'rules' && S.settingsTab === 'account'"), "6. it opens Settings > sign in")

        print("== 5. FinCom Books signed out: Sign in, no red")
        books_on(); E("() => { S.tab = 'books'; S.booksTab = 'fb'; render(); }"); wait("document.querySelector('[data-fbooks]')", 15000); pg.wait_for_timeout(800)
        fb = txt("[data-fbooks]")
        ok(n("[data-fbooks] [data-tone=bad]") == 0 and n("[data-fbooks] button:has-text('Sign in')") == 1 and "Signed out" not in fb, "5. FinCom Books: %s" % fb[:160])
        shot("05-fbooks-signedout", "#app")

        print("== 4. an unknown Books address: Reports, titled Reports")
        E("() => { location.hash = '#/c/zzbasics1/books/zzz'; }"); pg.wait_for_timeout(2500)
        ok(title() == "Reports" and E("booksTab()") == "reports", "4. title %r, tab %r" % (title(), E("booksTab()")))
        shot("04-books-unknown", "#app")
        books_on()

        print("== 2, 12, 14. Bank: the statement's label, More's CSV, the lines' actions")
        E("() => { S.tab = 'bank'; S.bank = null; render(); }"); wait("B() && B().cid === 'zzbasics1' && !B().loading", 15000)
        E("(t) => uploadStatements([new File([t], 'feb.csv', {type: 'text/csv'})])", CSV_FEB); wait("!B().busy && B().stmts.length > 0", 20000); pg.wait_for_timeout(500)
        E("(t) => uploadStatements([new File([t], 'apr.csv', {type: 'text/csv'})])", CSV); wait("!B().busy && B().stmts.length > 1", 20000); pg.wait_for_timeout(800)
        labels = E("() => [...document.querySelectorAll('select option')].map(o => o.textContent).filter(t => / to \\d{2}-/.test(t))")
        gap = txt("[data-join-days]")
        ok(labels and all(not re.search(r"\d{4} \d{4}", l) for l in labels) and any("01-Apr-2026 to 28-Apr-2026" in l for l in labels), "2. the statements: %s" % labels)
        ok(not re.search(r"\d{4} \d{4}", gap), "2. the gap line: %s" % gap)
        shot("02-bank-label", ".bk-stmtsel")
        # 14: a ready line (Split, Rule, Undo) and lines to review: nothing cut
        E("() => { const b = B(); const r = b.rows.find(x => x.date >= '2026-04-01'); r.ledger = 'Demo Party'; r.state = 'ready'; render(); }"); pg.wait_for_timeout(800)
        for look in ("classic", "new look"):
            E("(on) => FCNewLook.set(on)", look == "new look"); pg.wait_for_timeout(1500)
            for tab in ("ready", "review"):
                E("(t) => { const s = B().stmts.find(x => x.from >= '2026-04-01'); if (s && B().cur !== s.id) openStatement(s.id); bankTabGo(t); }", tab); pg.wait_for_timeout(700)
                cut = E("""() => [...document.querySelectorAll('td.ac')].filter(td => td.offsetParent).map(td => { const r = td.getBoundingClientRect();
                  const kids = [...td.querySelectorAll('button')].filter(b => b.offsetParent); return kids.some(b => { const x = b.getBoundingClientRect(); return x.right > r.right + 0.5 || b.scrollWidth > b.clientWidth + 1; }) ? td.innerText : null; }).filter(Boolean)""")
                seen = E("() => [...document.querySelectorAll('td.ac')].filter(td => td.offsetParent).map(td => td.innerText.replace(/\\s+/g, ' ')).slice(0, 3)")
                ok(seen and not cut, "14. bank, %s, %s: the actions fit (%s; cut: %s)" % (look, tab, seen, cut[:3]))
                if tab == "ready": shot("14-bank-actions-" + look.replace(" ", ""), "table.bk-table")
        E("() => { FCNewLook.set(false); bankTabGo('review'); }"); pg.wait_for_timeout(800)
        if n("details.bk-menu summary"):
            pg.click("details.bk-menu summary"); pg.wait_for_timeout(400)
        csv = E("() => [...document.querySelectorAll('button, [role=menuitem]')].map(b => b.innerText.trim()).filter(t => /CSV/.test(t))")
        ok(csv and all("Excel (CSV)" not in c for c in csv) and any("Download as CSV" in c for c in csv), "12. %s" % csv)
        shot("12-bank-more", "#app")
        if n("details.bk-menu summary"): pg.click("details.bk-menu summary")

        print("== 14b. Purchase > review: the payment type 'No TDS' in full")
        E("""() => { const c = CO(); const e = newEntry('made-up-bill.pdf'); e.id = 'zzbill1'; e.status = 'draft'; e.natureId = 'none';
          e.x = Object.assign(e.x || {}, {vendorName: 'ZZ MADE UP SUPPLIES', vendorGstin: '', invoiceNo: 'INV-1', invoiceDate: '2026-04-10', total: 1180, taxable: 1000});
          S.data[c.id].entries[e.id] = e; S.tab = 'invoices'; S.filter = 'draft'; S.reviewTable = true; render(); }""")
        wait("document.querySelector('select[aria-label=\"Payment type\"]')", 10000); pg.wait_for_timeout(500)
        fit = E("""() => { const s = document.querySelector('select[aria-label="Payment type"]'); if (!s) return null; const o = s.options[s.selectedIndex];
          const c = document.createElement('canvas').getContext('2d'); const cs = getComputedStyle(s); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
          return {text: o.textContent, need: c.measureText(o.textContent).width, room: s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)}; }""")
        ok(bool(fit) and fit["need"] <= fit["room"], "14. the payment type shown in full: %s" % fit)
        shot("14-purchase-type", "table")

        print("== 13. TDS deductor details: no red before an attempt; Branch fits")
        E("() => { S.tab = 'cotds'; render(); }"); wait("document.querySelector('[data-deductor]')", 10000); pg.wait_for_timeout(500)
        red0 = n("[data-deductor] [data-ded-required]") + n("[data-deductor] [aria-invalid=true]")
        lab = E("""() => { const l = document.querySelector('[data-ded=branch] > span'); const f = document.querySelector('[data-ded=flat] > span'); if (!l || !f) return null;
          const a = l.getBoundingClientRect(), b = f.getBoundingClientRect(); return {text: l.innerText, over: l.scrollWidth > l.parentElement.clientWidth + 1 || (Math.abs(a.top - b.top) < 4 && a.right > b.left)}; }""")
        ok(red0 == 0 and n("[data-deductor] b.req") > 3, "13. first open: required marked (*), nothing red (%d red)" % red0)
        ok(bool(lab) and not lab["over"], "13. Branch / division fits its box (%s)" % lab)
        shot("13-deductor", "[data-deductor]")
        pg.locator("[data-ded=flat] input").click(); pg.locator("[data-ded=postOffice] input").click(); pg.wait_for_timeout(400)
        ok(n("[data-ded=flat] [data-ded-required]") == 1 and n("[data-ded=pin] [data-ded-required]") == 0, "13. a required field left empty: Required under it, only that one")
        E("() => { S.dedTried = Object.assign({}, S.dedTried, {[S.coId]: 1}); render(); }"); pg.wait_for_timeout(300)
        ok(n("[data-deductor] [data-ded-required]") > 3, "13. after an attempt (Validate & file): every required field still empty is red")

        print("== 10, 11. The new look: titles; + New entry's date and keys")
        E("() => { S.tab = 'dash'; S.view = 'company'; FCNewLook.set(true); }"); pg.wait_for_timeout(2000)
        t_home = title()
        E("() => { S.tab = 'settings'; render(); }"); pg.wait_for_timeout(1200)
        t_set = title(); back = txt("[data-set-back]") if n("[data-set-back]") else ""
        ok(t_home == "Home" and t_set == "Client settings", "10. the new look: Home > %r, Client settings > %r" % (t_home, t_set))
        shot("10-newlook-settings", ".tbar")
        E("() => { S.tab = 'dash'; S.nlEntry = {type: 'Payment', cid: S.coId, at: Date.now()}; render(); }"); wait("document.querySelector('[data-nl-entry]')", 10000); pg.wait_for_timeout(500)
        d = E("() => { const e = document.querySelector('[data-nle-date]'); return e ? {type: e.type, value: e.value} : null; }")
        ok(bool(d) and d["type"] != "date" and re.match(r"^\d{2}-[A-Z][a-z]{2}-\d{4}$", d["value"] or ""), "11. the date in FinCom's format: %s" % d)
        keys = E("() => [...document.querySelectorAll('[data-nle-type] kbd')].map(k => k.innerText)")
        ok(keys and not any(re.match(r"^F\d", k) for k in keys), "11. the types' keys: %s" % keys)
        f5 = E("() => { const ev = new KeyboardEvent('keydown', {key: 'F5', code: 'F5', bubbles: true, cancelable: true}); document.activeElement.dispatchEvent(ev); return ev.defaultPrevented; }")
        ok(not f5, "11. F5 is left to the browser (reload)")
        pg.keyboard.press("Alt+r"); pg.wait_for_timeout(400)
        ok(E("(document.querySelector('[data-nl-entry]') || {}).getAttribute('data-nl-entry')") == "Receipt", "11. Alt+R: Receipt")
        shot("11-entry", "[data-nl-entry]")
        E("() => { S.nlEntry = null; FCNewLook.set(false); }"); pg.wait_for_timeout(800)
        E("() => { S.tab = 'dash'; render(); }"); pg.wait_for_timeout(800)
        ok(title() == "Overview", "10. the classic look keeps its title (%r)" % title())

        print("== B. the Tally hover card and the Tally page's computers: no computer name, no other person's login")
        E("""(devs) => { Cloud.st.firm = 'f-zz'; Cloud.st.role = 'owner'; TCloud.on = () => true; S.account = {me: {role: 'owner', email: 'zz@example.com'}, firm: {balance: 0}};
          TCloud.pane = Object.assign(TCloud.pane || {}, {devices: devs}); window.__devs = devs; }""", E(DEVS))
        E("""() => { window.tallyHere = () => ({code: 'ok', level: 'ok', label: 'Tally ready', computer: 'PC7', user: 'PC7\\\\asha', company: 'ZZ MADE UP CO',
          confirmed: new Date().toISOString(), next: [], hint: ''}); S.view = 'company'; S.coId = 'zzbasics1'; S.tab = 'dash'; S.tallyPanel = true; render(); }""")
        wait("document.querySelector('[data-tally-here-card]')", 8000)
        hover = txt("[data-tally-here-card]")
        ok(hover and "PC7" not in hover and "asha" not in hover, "B(i). the Tally card: %s" % hover[:200])
        shot("B-tally-card", "[data-tally-here-card]")
        E("() => { S.tallyPanel = false; render(); }")
        E("() => { S.view = 'home'; S.tallyTab = 'computers'; FCNewLook.set(true); navHome('tally'); }")
        pg.wait_for_timeout(2500)
        pcs = txt("[data-nl-this]")
        ok("NWS999" not in pcs and "PC7" not in pcs and "ravi" not in pcs, "B(ii). the computers table: %s" % pcs[-300:])
        shot("B-tally-computers", "[data-nl-this]")
        E("() => { S.tallyTab = 'settings'; TCloud.pane.devices = window.__devs || TCloud.pane.devices; render(); }"); pg.wait_for_timeout(1500)
        E("(d) => { TCloud.pane.devices = d; TCloud.pane.err = ''; render(); }", E(DEVS)); pg.wait_for_timeout(800)
        sets = E("() => { const h = [...document.querySelectorAll('.pane h3')].find(x => /Computers that send/.test(x.innerText)); return h ? h.parentElement.innerText.replace(/\\s+/g, ' ') : ''; }")
        ok(sets and "NWS999" not in sets and "PC7" not in sets and "ravi" not in sets and "asha" not in sets and "Computer 2" in sets, "B(iii). Tally > Settings, Computers that send: %s" % sets[:200])
        shot("B-tally-settings-computers", ".nl-tally-set")
        E("() => FCNewLook.set(false)")
        br.close()

    # 9c. "today": India's day, whatever the computer's clock zone (a run at 01:06 in India, the computer's clock on UTC)
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1280, "height": 900}, timezone_id="UTC")
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.clock.set_fixed_time("2026-12-03T19:36:00Z")
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OFFLINE); pg.wait_for_timeout(800)
        E = pg.evaluate
        E(CLIENT, [books, NAME, GSTIN, PAN]); pg.wait_for_timeout(800)
        t = E("""() => { const b = Object.assign({}, S.books, {meta: Object.assign({}, S.books.meta, {to: '20270331'})}), c = Object.assign({}, MIS.cfg(b), {freq: 'daily'});
          const mis = MIS.autoRange(Object.assign(b, {misCfg: c})); S.auditFy = null;
          return {india: istToday(), audit: Audit.today(), misAuto: mis.to, misQuick: misRangeQuick('ytd', b).to}; }""")
        ok(t["india"] == "20261204" and t["audit"] == t["india"] and t["misAuto"] == t["misQuick"] == t["india"], "9c. today is 04-Dec-2026 for all (%s)" % t)
        br.close()
    print("\npage errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    raise SystemExit(1 if fails else 0)

if __name__ == "__main__":
    main()
