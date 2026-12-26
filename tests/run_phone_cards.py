"""python3 run_phone_cards.py - the phone cards (next-design-phone, review of 93c26be54), made-up data, React test build:
  1. Purchase › To review: the row's Select tick is the one at the tick's place (Book TDS never on top of it: a tap meant
     to select the row dropped TDS from the bill); opened, the card shows Book TDS with its own label
  2. TDS deductions: a warning (a chip, a missing PAN, a shortfall) shows on the card without opening it
  3. Bank: the ledger shows on the card once, in its live box (a suggestion with its own border), and follows a change
  4. GSTR-3B 6.1 opened: the ITC columns say they are paid through ITC
TDSDESK_SITE, PHONE_CARDS_PORT; screenshots to tests/out/phone-cards/."""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test")); FIX = os.path.join(HERE, "fixtures", "books")
PORT = int(os.environ.get("PHONE_CARDS_PORT") or 8463)
OUT = os.path.join(HERE, "out", "phone-cards"); os.makedirs(OUT, exist_ok=True)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
BOOKS = """async () => {
  try { Live.stop(); } catch (e) {}
  const c = newCompany({name: "Larkspur Fixture Events Private Limited", gstin: "07AAGCL4827M1Z3"}); c.pan = "AAGCL4827M";
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; Store.saveCompany(c);
  const get = async u => new Blob([await (await fetch(u)).arrayBuffer()], {type: "text/xml"});
  const ms = await Books.importMasters(await get("/__fix/Master.xml")), db = await Books.importDayBook(await get("/__fix/DayBook.xml"));
  const b = Object.assign({loading: false, challans: [], alloc: {}}, {vouchers: db.vouchers, meta: db.meta}, {cid: c.id, misCfg: {freq: "off"}, auditCfg: {freq: "off"}, ledInfo: ms.info, under: ms.under, groups: ms.groups, groupInfo: ms.groupInfo, states: ms.states, gstins: ms.gstins, pans: ms.pans});
  b.map = Books.mapLedgers(b.vouchers, {}); S.books = b; LedMaster.refresh(b);
  S.coId = c.id; S.view = "company"; S.tab = "books"; S.booksTab = "import"; S.loadingCo = false; render(); }"""
DRAFTS = """() => { const made = new Date(Date.now() - 400 * 3600e3).toISOString(), entries = D().entries;
  const vend = Object.keys(S.books.ledInfo).filter(l => Audit.isCreditor(l)).slice(0, 8);
  for (let i = 0; i < 6; i++){ const id = 'zb' + i, t = 50000 + i * 7371;
    entries[id] = {id, status: 'draft', createdAt: made, fileName: id + '.pdf', natureId: 'contract', uncertain: [], postVerified: false,
      x: {vendorName: vend[i % vend.length], vendorGstin: '', invoiceNo: 'MU-' + i, invoiceDate: '2026-11-0' + (1 + i), taxable: t, cgst: r2(t*0.09), sgst: r2(t*0.09), igst: 0, total: r2(t*1.18)}}; }
  refreshStats(S.coId); goClient('bills'); }"""
CHALLANS = """() => { const by = {}; TDS.rows().concat(TDS.nrRows(), TDS.tcsRows()).forEach((r) => { const k = r.fy + r.q; if (!by[k]) by[k] = r; });
  S.books.challans = Object.values(by).map((r, i) => ({id: "ch" + i, bsr: "0240020", serial: String(10000 + i), date: r.date, tax: 900000, interest: 0}));
  TDS.autoAllocate(); render();
  const by2 = {}; TDS.rows().forEach(r => { const k = r.fy + '|' + r.q; by2[k] = (by2[k] || 0) + 1; }); const [fy, q] = Object.entries(by2).sort((a, b) => b[1] - a[1])[0][0].split('|'); tdsGo(fy, q, '26Q'); }"""
BANK = """() => { const c = S.companies[S.coId]; c.bankAccounts = [{id: "a1", bank: "Kestrel Bank", acct: "0214", ledger: "Kestrel Bank"}]; S.tab = "bank";
  const rows = [0, 1, 2].map(i => ({id: "r" + i, fp: "fp" + i, date: "2026-04-0" + (1 + i), debit: 0, credit: 1000 + i, balance: 5000 + i, narr: "NEFT CR BLUEFIN PACKAGING UTR" + i, dec: {name: "Bluefin Packaging", mode: "NEFT", utr: "U" + i, key: "k"},
    ledger: i === 0 ? "Sundry Creditors" : "Debtors", state: i === 0 ? "suggested" : "ready", source: "rule", level: "auto", userSet: false, srcLabel: "Saved rule", why: ["Saved rule"], balOk: true, vtype: "Receipt"}));
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Kestrel Bank", acct: "0214", from: "2026-04-01", to: "2026-04-03", opening: 4000, closing: 5002, totDr: 0, totCr: 0}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: "Debtors", group: "Sundry Debtors"}, {name: "Sundry Creditors", group: "Sundry Creditors"}, {name: "Kestrel Bank", group: "Bank Accounts"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false, showSettings: false, q: "", limit: 100, pendingRule: null, busy: "",
    createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  render(); }"""
VIS = "(e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden'"
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        for look in ("off", "on"):
            ctx = br.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
            ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % look)
            ctx.route("**/__fix/*", lambda r: r.fulfill(path=os.path.join(FIX, r.request.url.rsplit("/", 1)[1]), content_type="text/xml"))
            pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
            pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(READY); pg.wait_for_timeout(800)
            pg.evaluate(BOOKS); pg.wait_for_timeout(2000)
            L = "(%s look) " % ("new" if look == "on" else "classic")
            print("== 1. Purchase › To review " + L)
            pg.evaluate(DRAFTS); pg.wait_for_timeout(1500); pg.evaluate("doAct('revTable')"); pg.wait_for_timeout(1500)
            r = pg.evaluate("""() => { const rows = [...document.querySelectorAll('#app table.revtbl tbody tr[data-card]')]; return rows.slice(0, 4).map((tr) => {
              const sel = tr.querySelector('input[aria-label^="Select"]'); sel.scrollIntoView({block: 'center'}); const b = sel.getBoundingClientRect();
              const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
              return [top === sel || (top && top.contains(sel) && !top.querySelector('input[aria-label="Book TDS"]')), tr.querySelectorAll('td[data-k=chk]').length]; }); }""")
            ok(len(r) >= 3 and all(x[0] for x in r), L + "the row's Select tick is the one at its place (%s)" % r)
            ok(all(x[1] == 1 for x in r), L + "one tick box cell per card in the tick's place (%s)" % [x[1] for x in r])
            pg.screenshot(path=os.path.join(OUT, "purchase-%s.png" % look))
            tds0 = pg.evaluate("() => S.revSel ? S.revSel.size : 0")
            try: pg.locator('#app table.revtbl tbody tr[data-card] input[aria-label^="Select"]').first.click(timeout=3000); pg.wait_for_timeout(400)
            except Exception as ex: ok(False, L + "the Select tick takes a tap (%s)" % str(ex).splitlines()[0][:120])
            e0 = pg.evaluate("() => { const e = D().entries.zb0 || {}; return [S.revSel ? S.revSel.size : 0, e.tdsSkip || ''] }")
            ok(e0[0] == tds0 + 1 or e0[0] >= 1, L + "a tap on the tick selects the row (%s)" % e0)
            ok(all(not v for v in [pg.evaluate("() => Object.values(D().entries).filter(e => e.tdsSkip).length")]), L + "and drops TDS from no bill")
            o = pg.evaluate("""() => { const tr = document.querySelector('#app table.revtbl tbody tr[data-card=more]'); tr.querySelector('td[data-k=label]').click(); return true; }"""); pg.wait_for_timeout(400)
            bt = pg.evaluate("""() => { const tr = document.querySelector('#app table.revtbl tbody tr[data-open]'); if (!tr) return null; const i = tr.querySelector('input[aria-label="Book TDS"]'), td = i && i.closest('td');
              return td ? [!!(td.getClientRects().length), getComputedStyle(td, '::before').content] : null; }""")
            ok(bt and bt[0] and "Book TDS" in bt[1], L + "opened, the card shows Book TDS with its own label (%s)" % bt)
            pg.screenshot(path=os.path.join(OUT, "purchase-open-%s.png" % look))
            print("== 2. TDS deductions " + L)
            pg.evaluate("() => { S.books.challans = []; S.booksTab = 'tds'; S.tab = 'books'; render(); }"); pg.wait_for_timeout(1200)
            pg.evaluate(CHALLANS); pg.wait_for_timeout(1000)
            pg.evaluate("() => { const b = [...document.querySelectorAll('#app nav[aria-label=\"Return\"] button')].find(x => /Entries|Deductions/.test(x.textContent)); if (b) b.click(); }"); pg.wait_for_timeout(1000)
            sel = pg.locator('#app select[aria-label="Step"]')
            if sel.count() and sel.is_visible():
                lab = pg.evaluate("[...document.querySelector('#app select[aria-label=\"Step\"]').options].map(o => o.text)")
                sel.select_option(index=[i for i, t in enumerate(lab) if 'Deductions' in t][0]); pg.wait_for_timeout(800)
            opts = pg.evaluate("[...document.querySelector('#app select[aria-label=\"Select challan\"]').options].map(o => o.value + '|' + o.text)")
            v = [o.split('|')[0] for o in opts if '-2026' in o and 'used in' not in o]
            if v: pg.select_option('#app select[aria-label="Select challan"]', v[0]); pg.wait_for_timeout(600)
            pl = pg.locator('#app button:has-text("Place automatically")')
            if pl.count(): pl.first.click(); pg.wait_for_timeout(1000)
            # a deductee with no PAN (made up): its PAN taken off, as a person who never had one
            pg.evaluate("""() => { const tr = document.querySelector('#app table.wd-table tbody tr[data-wd-row]'); const id = tr && tr.getAttribute('data-wd-row');
              const r = TDS.rows().find(x => x.id === id); if (r && S.books.pans) { const n = r.party || r.employee; delete S.books.pans[n]; r.pan = ''; } render(); }"""); pg.wait_for_timeout(800)
            w = pg.evaluate("""(vis) => { vis = eval(vis); const rows = [...document.querySelectorAll('#app table.wd-table tbody tr[data-card]')];
              const out = {chip: [0, 0], pan: [0, 0], bad: [0, 0], open: rows.filter(r => r.hasAttribute('data-open')).length};
              rows.forEach(r => { r.querySelectorAll('.wd-chip').forEach(e => { out.chip[0]++; if (vis(e)) out.chip[1]++; });
                r.querySelectorAll('[data-pan-box]').forEach(e => { out.pan[0]++; if (vis(e)) out.pan[1]++; });
                r.querySelectorAll('td.bad').forEach(e => { out.bad[0]++; if (vis(e)) out.bad[1]++; }); });
              return out; }""", VIS)
            ok(w["open"] == 0 and w["chip"][0] >= 1 and w["chip"][0] == w["chip"][1], L + "each chip (Advance challan…) shows on the closed card (%s)" % w)
            ok(w["pan"][0] >= 1 and w["pan"][0] == w["pan"][1], L + "a missing PAN shows on the closed card (%s)" % w["pan"])
            ok(w["bad"][0] == w["bad"][1], L + "a red shortfall shows on the closed card (%s)" % w["bad"])
            pg.screenshot(path=os.path.join(OUT, "tds-%s.png" % look))
            print("== 3. Bank " + L)
            pg.evaluate(BANK); pg.wait_for_timeout(1500)
            # the ledger once a card, in its live box (a copy of its words beside the box doubled it and went stale)
            LED = """(vis) => { vis = eval(vis); return [...document.querySelectorAll('#app .bs-grid table.cards tbody tr[data-card]')].map(r => {
              const c = r.querySelector('td[data-k=led]'), boxes = c ? [...c.querySelectorAll('input')].filter(vis) : [], row = B().rows.find(x => x.id === (boxes[0] && boxes[0].getAttribute('data-bled')));
              const live = row ? row.ledger : '', txt = r.innerText + ' ' + (c ? getComputedStyle(c, '::after').content : '');
              return {id: row && row.id, live, box: boxes.map(i => i.value), sugg: boxes.length === 1 && boxes[0].classList.contains('sugg'), words: live ? txt.split(live).length - 1 : -1, h: Math.round(r.getBoundingClientRect().height)}; }); }"""
            once = lambda b: all(x["live"] and x["box"] == [x["live"]] and x["words"] == 0 for x in b)
            b = pg.evaluate(LED, VIS)
            ok(len(b) == 3 and once(b) and [x["sugg"] for x in b] == [True, False, False], L + "each card shows its ledger once, in its live box; a suggestion marked as one (%s)" % b)
            # the line's ledger changed (no re-render of the menu): the card follows it
            pg.evaluate("() => { const r = B().rows.find(x => x.id === 'r1'); r.ledger = 'Sundry Creditors'; r.state = 'suggested'; render(); }"); pg.wait_for_timeout(800)
            b = pg.evaluate(LED, VIS); r1 = [x for x in b if x["id"] == "r1"]
            ok(once(b) and r1 and r1[0]["box"] == ["Sundry Creditors"] and r1[0]["sugg"], L + "a changed ledger: the card shows the new one, once (%s)" % r1)
            pg.screenshot(path=os.path.join(OUT, "bank-%s.png" % look))
            print("== 4. GSTR-3B 6.1 " + L)
            pg.evaluate("() => { S.tab = 'books'; S.gstYm = GSTR.months().slice(-1)[0]; S.booksTab = 'gst'; render(); }"); pg.wait_for_timeout(800)
            pg.evaluate("gstPartGo('r3b')"); pg.wait_for_timeout(1500)
            g = pg.evaluate("() => [...document.querySelectorAll('[data-r3b-table=\"6.1\"] tbody tr[data-card] td')].map(c => c.getAttribute('data-label'))")
            ok(any(x and x.startswith("Tax paid through ITC") and "Integrated" in x for x in g) and "Tax paid in cash" in g, L + "6.1: the ITC columns under their group's name (%s)" % sorted(set(g))[:6])
            ctx.close()
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors %s" % errors[:2])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); sys.exit(1 if fails else 0)
