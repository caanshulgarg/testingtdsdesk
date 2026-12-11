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
  14. Bank lines: the actions (Split, Rule, Undo) have room, never cut, and Particulars (the main column) is not narrower
      for it (1280 and 1440 px); Purchase > review: "No TDS", not "Not covered by 1", and the column's filter says the same;
   B. the Tally icon's hover card: no computer name or Windows login; the Tally page's "Computers that send Tally's books"
      (and Tally > Settings' "Computers that send"): "This computer" only for a bridge found on this machine, "Your Tally
      computer" for this person's own known otherwise, the others "Computer K7R", a code from each computer key
      (the same in both tables, whatever was heard last, a newer computer added); another person's login as "another
      login"; the "Now" column and the classic page's computers' lines say the cloud's words without the computer's name;
      Remove says which computer and when it was last heard.
  Also (the review of 03-Dec-2026): + New entry's calendar is over the form, a day picked from it is the date, Esc closes
  only the calendar; + New's menu shows Alt+J/P/R/C (no F-keys), and the keys open the entry anywhere in a client.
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
# [id, computer, login, bridge, made (created_at), heard (minutes ago)]; by default the newer computer (ravi's) heard last
DEVS = """(spec) => {
  const mk = ([id, pc, user, bid, made, ago]) => { const now = new Date(Date.now() - (ago || 0) * 60000).toISOString();
    return {id, name: pc + " · " + user, version: "2.5.18", created_at: made, last_seen: now,
    info: {computer: pc, user: pc + "\\\\" + user, beat: {computer: pc, windowsUser: pc + "\\\\" + user, version: "2.5.18", tally: "open", open: [], at: now},
      bridges: {[bid]: {computer: pc, user: pc + "\\\\" + user, version: "2.5.18", at: now, tally: "open", open: []}}}}; };
  return (spec || [["dev-a", "PC7", "asha", "go-a", "2026-01-10T05:00:00Z", 3], ["dev-b", "NWS999", "ravi", "go-b", "2026-03-05T05:00:00Z", 0]]).map(mk); }"""
DEV_A, DEV_B = ["dev-a", "PC7", "asha", "go-a", "2026-01-10T05:00:00Z"], ["dev-b", "NWS999", "ravi", "go-b", "2026-03-05T05:00:00Z"]
DEV_C = ["dev-c", "ZZPC3", "meena", "go-c", "2026-06-01T05:00:00Z", 0]
NAMES = ("PC7", "NWS999", "ZZPC3", "asha", "ravi", "meena")
# the cloud's computers' lines (migration 221 writes the computer's name in them; a login made up too)
TELLV = {"ok": True, "at": "2026-12-03T20:00:00Z", "books": [], "computers": [
    {"device": "dev-a", "computer": "PC7", "code": "tally_closed", "words": "Open Tally on PC7 (PC7\\asha).", "fix": None, "mine": True},
    {"device": "dev-b", "computer": "NWS999", "code": "bridge_off", "words": "Start FinCom Bridge on NWS999.", "fix": None, "mine": False}]}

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
        # (ux wave 1: the header counts the getting-ready list; the sections' own ticks are counted for To finish)
        prog = E("() => { const xs = [...document.querySelectorAll('#app .setnav [data-done]')]; return xs.filter(x => x.dataset.done === 'true').length + '/' + xs.length; }")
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
        E("() => { S.rxView = 'tb'; location.hash = '#/c/zzbasics1/books/zzz'; }"); pg.wait_for_timeout(2500)
        ok(title() == "Reports" and E("booksTab()") == "reports", "4. title %r, tab %r" % (title(), E("booksTab()")))
        ok(E("location.hash") == "#/c/zzbasics1/books/reports" and not E("S.rxView"), "4. plain Reports (the report opened before not kept), the address replaced: %r (rxView %r)" % (E("location.hash"), E("S.rxView")))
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
                if tab != "ready": continue
                # Particulars (the main column) not narrower than with the actions' 104 px of before (1280 and 1440 px)
                for w in (1280, 1440):
                    pg.set_viewport_size({"width": w, "height": 950}); pg.wait_for_timeout(500)
                    PT = "() => { const th = [...document.querySelectorAll('table.bk-table th.pt')].find(e => e.offsetParent); return th ? Math.round(th.getBoundingClientRect().width * 10) / 10 : -1; }"
                    now = E(PT)
                    E("() => { const s = document.createElement('style'); s.id = 'zzac'; s.textContent = '#app .bk-smart table.bk-table:not(.cards) th.ac { width: 104px !important; }'; document.head.appendChild(s); }"); pg.wait_for_timeout(300)
                    was = E(PT); E("() => document.getElementById('zzac').remove()"); pg.wait_for_timeout(300)
                    ok(now > 0 and now >= was - 0.5, "6. bank, %s, %d px: Particulars %.1f px (with the actions' 104 px of before: %.1f px)" % (look, w, now, was))
                pg.set_viewport_size({"width": 1440, "height": 950}); pg.wait_for_timeout(400)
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
        E("() => { S.revF = {natures: ['none']}; render(); }"); pg.wait_for_timeout(600)
        chip = E("() => { const e = [...document.querySelectorAll('#app *')].find(x => x.children.length === 0 && /^Type: /.test(x.textContent.trim())); return e ? e.textContent.trim() : ''; }")
        ok(chip == "Type: No TDS", "7. the Payment type filter says what the cell says: %r" % chip)
        E("() => { S.revF = {}; render(); }"); pg.wait_for_timeout(400)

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
        books_on(); E("() => { S.tab = 'books'; S.booksTab = 'tds'; S.tdsView = 'return'; S.tdsFy = '2026-27'; S.tdsQ = 'Q1'; S.tdsForm = '26Q'; S.tdsTab = 'file'; S.tdsOpen = ''; S.chOpen = ''; render(); }")
        tried = wait("S.dedTried && S.dedTried[S.coId]", 15000)
        ok(tried, "13. Validate & file opened (TDS > 26Q Q1): an attempt to file, as the page itself marks it")
        E("() => { S.tab = 'cotds'; render(); }"); wait("document.querySelector('[data-deductor]')", 10000); pg.wait_for_timeout(400)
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
        ok(keys == ["Alt+J", "Alt+P", "Alt+R", "Alt+C"], "11. the types' keys: %s" % keys)
        print("== 1. + New entry: the calendar over the form; a day picked; Esc closes only the calendar")
        before = d["value"] if d else ""
        pg.click("[data-nl-entry] .datebox-cal"); wait("document.querySelector('.datebox-pop button')", 8000); pg.wait_for_timeout(400)
        top = E("""() => { const p = document.querySelector('.datebox-pop'); if (!p) return null; const r = p.getBoundingClientRect();
          const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return {inside: !!(e && p.contains(e)), z: getComputedStyle(p).zIndex, top: e ? String(e.className) : ''}; }""")
        ok(bool(top) and top["inside"], "1. the calendar is the top element at its centre (%s)" % top)
        shot("01b-entry-calendar", None)
        day = "16" if before.startswith("15") else "15"
        try:
            pg.locator(".datebox-pop button").filter(has_text=re.compile(r"^\s*%s\s*$" % day)).first.click(timeout=3000); picked = True
        except Exception:
            picked = False
        pg.wait_for_timeout(400)
        after = E("() => { const e = document.querySelector('[data-nle-date]'); return e ? e.value : null; }")
        ok(picked and bool(after) and after.startswith(day + "-") and after != before and n("[data-nl-entry]") == 1, "1. a day picked on the calendar: the date %r (was %r), the entry still open" % (after, before))
        if not n("[data-nl-entry]"):
            E("() => { S.nlEntry = {type: 'Payment', cid: S.coId, at: Date.now()}; render(); }"); wait("document.querySelector('[data-nl-entry]')", 10000); pg.wait_for_timeout(400)
        try:
            pg.click("[data-nl-entry] .datebox-cal", timeout=3000); wait("document.querySelector('.datebox-pop')", 5000); pg.wait_for_timeout(300)
        except Exception:
            pass
        opened = n(".datebox-pop")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        ok(opened == 1 and n(".datebox-pop") == 0 and n("[data-nl-entry]") == 1, "1. Esc closes only the calendar (calendar %d, entry %d)" % (n(".datebox-pop"), n("[data-nl-entry]")))
        if not n("[data-nl-entry]"):
            E("() => { S.nlEntry = {type: 'Payment', cid: S.coId, at: Date.now()}; render(); }"); wait("document.querySelector('[data-nl-entry]')", 10000); pg.wait_for_timeout(400)
        f5 = E("() => { const ev = new KeyboardEvent('keydown', {key: 'F5', code: 'F5', bubbles: true, cancelable: true}); document.activeElement.dispatchEvent(ev); return ev.defaultPrevented; }")
        ok(not f5, "11. F5 is left to the browser (reload)")
        pg.keyboard.press("Alt+r"); pg.wait_for_timeout(400)
        ok(E("(document.querySelector('[data-nl-entry]') || {}).getAttribute('data-nl-entry')") == "Receipt", "11. Alt+R: Receipt")
        shot("11-entry", "[data-nl-entry]")
        E("() => { S.nlEntry = null; S.tab = 'dash'; render(); }"); pg.wait_for_timeout(800)
        print("== 5. + New's menu: the Alt keys; the keys open the entry anywhere in a client")
        pg.click("[data-nl-new]"); pg.wait_for_timeout(300)
        rec = E("() => [...document.querySelectorAll('[data-nl-record]')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim())")
        ok(rec[:4] == ["Journal Alt+J", "Payment Alt+P", "Receipt Alt+R", "Contra Alt+C"] and not any(re.search(r"\bF\d\b", r) for r in rec), "5. Record: %s" % rec)
        shot("05-new-menu", "[data-nl-newmenu]")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(200)
        E("() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }")
        pg.keyboard.press("Alt+p"); pg.wait_for_timeout(600)
        ok(E("(document.querySelector('[data-nl-entry]') || {getAttribute: () => ''}).getAttribute('data-nl-entry')") == "Payment" and E("S.nlEntry && S.nlEntry.cid") == cid, "5. Alt+P on the client's page: a new payment for the client")
        E("() => { S.nlEntry = null; render(); }"); pg.wait_for_timeout(500)
        E("() => { const i = document.createElement('input'); i.id = 'zzin'; document.body.appendChild(i); i.focus(); }")
        pg.keyboard.press("Alt+j"); pg.wait_for_timeout(500)
        ok(n("[data-nl-entry]") == 0, "5. Alt+J while typing in a box: nothing opens")
        E("() => { const i = document.getElementById('zzin'); if (i) i.remove(); S.nlEntry = null; FCNewLook.set(false); }"); pg.wait_for_timeout(800)
        E("() => { S.tab = 'dash'; render(); }"); pg.wait_for_timeout(800)
        ok(title() == "Overview", "10. the classic look keeps its title (%r)" % title())

        print("== B. the Tally hover card and the Tally page's computers: no computer name, no other person's login")
        E("""(devs) => { Cloud.st.firm = 'f-zz'; Cloud.st.role = 'owner'; TCloud.on = () => true; TCloud.refreshPane = async () => {}; TCloud.paneTick = () => {};
          S.account = {me: {role: 'owner', email: 'zz@example.com'}, firm: {balance: 0}};
          TCloud.pane = Object.assign(TCloud.pane || {}, {devices: devs, err: ''}); window.__devs = devs; }""", E(DEVS))
        E("""() => { window.tallyHere = () => ({code: 'ok', level: 'ok', label: 'Tally ready', computer: 'PC7', user: 'PC7\\\\asha', company: 'ZZ MADE UP CO',
          confirmed: new Date().toISOString(), next: [], hint: ''}); S.view = 'company'; S.coId = 'zzbasics1'; S.tab = 'dash'; S.tallyPanel = true; render(); }""")
        wait("document.querySelector('[data-tally-here-card]')", 8000)
        hover = txt("[data-tally-here-card]")
        ok(hover and "PC7" not in hover and "asha" not in hover, "B(i). the Tally card: %s" % hover[:200])
        shot("B-tally-card", "[data-tally-here-card]")
        E("() => { S.tallyPanel = false; render(); }")
        # the cloud's computers' lines (Tally tell), with the computers' names in them
        ok(wait("typeof FCTell === 'object'", 15000), "B. the Tally tell file is in")
        E("""(v) => { window.__tellV = v; if (!window.__rpc0) { window.__rpc0 = TCloud.rpc; window.__api0 = Cloud.api; }
          TCloud.rpc = async (fn, a) => fn === 'tally_tell_view' ? JSON.parse(JSON.stringify(window.__tellV)) : fn === 'tally_fetch_summary' ? {ok: true, books: []} : window.__rpc0.call(TCloud, fn, a);
          Cloud.api = async (p, o) => /^tally_alerts\\?/.test(p) ? [] : window.__api0.call(Cloud, p, o);
          FCTell.forget(); FCTell.load(true); }""", TELLV)
        setd = lambda spec=None: (E("(d) => { TCloud.pane.devices = d; TCloud.pane.err = ''; render(); }", E(DEVS, spec)), pg.wait_for_timeout(900))
        LAB = r"(This computer|Your Tally computer|Computer [A-Z0-9]{3,})"
        # each row's computer: its data attribute, else (a page without it) the row showing that computer's last-heard minute
        ROWS = """([attr, table]) => { let rows = [...document.querySelectorAll('[' + attr + ']')].map(r => [r.getAttribute(attr), r.innerText.replace(/\\s+/g, ' ')]);
          if (rows.length) return rows;
          const hm = (at) => new Date(Date.parse(at) + 330 * 60000).toISOString().slice(11, 16), trs = [...document.querySelectorAll(table + ' tbody tr')];
          return (TCloud.pane.devices || []).map(d => { const tr = trs.find(t => t.innerText.includes(hm(d.last_seen))); return tr ? [d.id, tr.innerText.replace(/\\s+/g, ' ')] : null; }).filter(Boolean); }"""
        def nl_labels():
            return {k: (re.search(LAB, t) or [None, None])[1] for k, t in E(ROWS, ["data-nl-pc", "[data-nl-this]"])}
        def set_labels():
            return {k: (re.search(LAB, t) or [None, None])[1] for k, t in E(ROWS, ["data-cloud-pc", ".nl-tally-set"])}
        def both(spec=None):
            setd(spec); E("() => { S.tallyTab = 'computers'; render(); }"); wait("document.querySelectorAll('[data-nl-this] table tbody tr').length > 1", 8000); pg.wait_for_timeout(500)
            a = nl_labels()
            E("() => { S.tallyTab = 'settings'; render(); }"); wait("document.querySelectorAll('.nl-tally-set table tbody tr').length > 0", 8000); pg.wait_for_timeout(400)
            b = set_labels(); E("() => { S.tallyTab = 'computers'; render(); }"); pg.wait_for_timeout(500)
            return a, b
        E("() => { S.view = 'home'; S.tallyTab = 'computers'; FCNewLook.set(true); navHome('tally'); }")
        pg.wait_for_timeout(2500)
        # (ux wave 1: the ports and computers are under Advanced (for support), closed at first)
        if not E("() => !!document.querySelector('#app [data-support-body]')"): pg.click("#app [data-support-toggle]"); pg.wait_for_timeout(1200)
        wait("document.querySelectorAll('[data-nl-this] [data-tell-pc-words]').length >= 2", 10000)
        pcs = txt("[data-nl-this]")
        now_w = E("() => [...document.querySelectorAll('[data-nl-this] [data-tell-pc-words]')].map(e => e.innerText.trim())")
        ok(len(now_w) == 2 and not any(x in pcs for x in NAMES), "B(ii). the computers table, its Now column too: %s" % now_w)
        # (the seventh review: each key's label is a code from its id, the same in every browser)
        LA, LB = E("() => [PcName.label('dev-a'), PcName.label('dev-b')]")
        ok(re.match(r"^Computer [A-Z0-9]{3,}$", LA) and re.match(r"^Computer [A-Z0-9]{3,}$", LB) and LA != LB, "B(ii). each computer key its own code (%s, %s)" % (LA, LB))
        ok(any(LA in w for w in now_w) and any(LB in w for w in now_w), "B(ii). the Now column says the row's label: %s" % now_w)
        shot("B-tally-computers", "[data-nl-this]")
        E("() => { S.tallyTab = 'settings'; render(); }"); pg.wait_for_timeout(1500)
        sets = E("() => { const h = [...document.querySelectorAll('.pane h3')].find(x => /Computers that send/.test(x.innerText)); return h ? h.parentElement.innerText.replace(/\\s+/g, ' ') : ''; }")
        ok(sets and not any(x in sets for x in NAMES) and LB in sets, "B(iii). Tally > Settings, Computers that send: %s" % sets[:200])
        shot("B-tally-settings-computers", ".nl-tally-set")
        # Remove: which computer, and when it was last heard
        rm = "[data-pc-remove=dev-b]" if n("[data-pc-remove=dev-b]") else ".nl-tally-set button:has-text('Remove') >> nth=1"
        pg.click(rm); wait("document.getElementById('confirmBox') && document.getElementById('confirmBox').style.display === 'flex'", 5000)
        box = E("() => { const b = document.getElementById('confirmBox'); return b ? b.innerText.replace(/\\s+/g, ' ') : ''; }")
        ok(box.startswith("Remove " + LB + "?") and re.search(r"Last heard today \d{2}:\d{2}\.", box) and not any(x in box for x in NAMES), "B(iv). Remove: %s" % box[:120])
        shot("B-remove-box", "#confirmBox .cbx")
        pg.click("#confirmBox [data-cbx=no]"); pg.wait_for_timeout(300)
        print("== B. one label a key (its code), the same in both tables")
        a1, b1 = both()
        ok(a1 == {"dev-a": LA, "dev-b": LB} and b1 == a1, "3. the labels (new look %s; Settings %s)" % (a1, b1))
        a2, b2 = both([DEV_A + [0], DEV_B + [6]])
        ok(a2 == a1 and b2 == b1, "3. the other computer heard last: the same numbers (%s; %s)" % (a2, b2))
        a3, b3 = both([DEV_A + [2], DEV_B + [4], DEV_C])
        LC = E("() => PcName.label('dev-c')")
        ok(a3.get("dev-a") == LA and a3.get("dev-b") == LB and a3.get("dev-c") == LC and LC not in (LA, LB) and b3 == a3, "3. a newer computer added: its own code, the others as they were (%s; %s)" % (a3, b3))
        print("== B. This computer only for a bridge found on this machine")
        E("""() => { window.__cfg0 = Bridge.cfg; window.__prov0 = Bridge.proven; const u = 'http://127.0.0.1:9107';
          Bridge.cfg = () => ({url: u, key: 'zz-made-up-key', bridgeId: 'go-a', follow: false});
          // (proved a moment ago, whatever the page's own look on 127.0.0.1 then finds: there is no bridge in the test)
          Object.defineProperty(Bridge, 'proven', {configurable: true, get: () => ({[u]: Date.now()}), set: () => {}}); }""")
        a4, b4 = both()
        ok(a4.get("dev-a") == "This computer" and b4.get("dev-a") == "This computer" and a4.get("dev-b") == LB, "4. this browser's bridge, found here: This computer (%s; %s)" % (a4, b4))
        shot("B-tally-computers-found", "[data-nl-this]")
        E("() => { Bridge.cfg = window.__cfg0; delete Bridge.proven; Bridge.proven = window.__prov0 || {}; }")
        KEY = "(typeof LocalOwner === 'object' && LocalOwner && LocalOwner.P || 'tdsdesk:') + 'ownbridge'"
        E("() => localStorage.setItem(" + KEY + ", JSON.stringify({id: 'go-a', port: 0, user: 'PC7\\\\asha'}))")
        a5, b5 = both()
        ok(a5.get("dev-a") == "Your Tally computer" and b5.get("dev-a") == "Your Tally computer" and "This computer" not in list(a5.values()) + list(b5.values()), "4. their own bridge known but not found here: Your Tally computer (%s; %s)" % (a5, b5))
        shot("B-tally-computers-remembered", "[data-nl-this]")
        E("() => localStorage.removeItem(" + KEY + ")")
        setd()
        print("== B. the classic page's computers' lines")
        E("() => { FCNewLook.set(false); S.view = 'home'; S.tallyTab = 'computers'; navHome('tally'); }"); pg.wait_for_timeout(2000)
        wait("document.querySelector('[data-tell-pcs]')", 8000)
        cl = txt("[data-tell-pcs]")
        ok(cl and not any(x in cl for x in NAMES) and LA in cl and LB in cl, "2. the classic Tally page's computers: %s" % cl[:200])
        shot("B-tally-classic-pcs", "[data-tell-pcs]")
        E("() => { TCloud.rpc = window.__rpc0; Cloud.api = window.__api0; FCNewLook.set(false); }")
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
