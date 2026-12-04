"""python3 run_nl_suggest.py - the owner (04-Dec-2026, staging, Mac Safari, a window of about 1,500 px, the new look):
"in new look, I can not see the suggested ledger". The bank's Lines to review in the new look had its right-hand columns
cut at the box's edge (the owner's screenshot: "Split R..." the last thing shown, the rest out of reach): the new look's
menu (168 px up to 1,440 px wide, 200 px wider) leaves the table 96 to 128 px less room than the classic look's 72 px rail,
and a table whose column widths were kept from a drag in the classic look (ListTable.jsx keeps every column's width, so
the table is exactly as wide as the classic box was) ran past the new look's box: the actions, then the voucher type, the
ledger box with its suggestion, its ✓ and the "New" tag went out of view, reachable only by scrolling the box sideways
(no scroll bar on a Mac until you scroll). Offline, a made-up client and statement:
  1. lines with (a) a suggested Tally ledger not yet confirmed, (b) a suggested NEW ledger, (c) no suggestion, plus lines
     ready, posted and set aside;
  2. the new look at 1500x940, 1440x900 and 1366x768, with no widths kept, with the widths a drag in the classic look keeps
     (made at the same window, and at a wider one), and with a drag in the new look itself: the table never wider than its
     box (no sideways scroll); in the window and not cut by any box: (a)'s ledger box with its ledger and its ✓, (b)'s box,
     its "New" tag and, with focus in the box, "New ledger: ... Create" with Create under the pointer, (c)'s box, every
     line's voucher type and its Split, Rule and ✕ (each wholly inside its cell);
  3. the same on Ready to post, Posted and Set aside (their actions: Post / Split / Rule / Undo, Restore);
  4. the classic look is unchanged: with widths kept, its table is as wide as the widths added up (it scrolls sideways
     inside its box, as before), and with none it fits its box.
TDSDESK_SHOTS=<dir> keeps screenshots. NLS_PORT (8647)."""
import os, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("NLS_PORT") or 8647)
SHOTS = os.environ.get("TDSDESK_SHOTS", "")
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# made-up parties; "Office Rent" is the one ledger the made-up ledger list has besides the bank's own
SETUP = r"""() => {
  const c = newCompany({name: "DEMO SUGGEST TRADERS"}); c.bankAccounts = [{id: "a1", bank: "DEMO BANK", acct: "0001", ledger: "Demo Bank A/c"}];
  choiceConfirm(c, "bank:a1", "Demo Bank A/c");
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const parties = ["RAMESH KUMAR", "BLUEFIN SUPPLIES PVT", "NOVA TEXTILES LLP", "KAVITA SHARMA"];
  const st = ["suggested", "attention", "attention", "suggested", "attention", "attention", "ready", "sent", "ignored"];
  let bal = 500000;
  const rows = Array.from({length: 36}, (_, i) => { const out = i % 2 === 0, amt = 1000 + (i * 137) % 9000; bal += out ? -amt : amt; const s = st[i % st.length], k = i % 3;
    const narr = k === 2 ? "BY TRANSFER-INB NEFT UTR NO HDFCN52026" + (100 + i) + " PAYMENT AGAINST INVOICE NUMBER " + (500 + i) + " DATED 01-10-2026 CHARGES"
      : "UPI/" + (out ? "DR" : "CR") + "/41234567" + String(10 + i) + "/" + parties[i % 4] + "/HDFC/demo" + i + "@okhdfcbank/INVOICE " + (100 + i);
    const r = {id: "r" + i, fp: "fp" + i, date: "2026-10-" + String(1 + (i % 28)).padStart(2, "0"), debit: out ? amt : 0, credit: out ? 0 : amt, balance: r2(bal),
      narr, dec: decodeNarr(narr, "DEMO SUGGEST TRADERS"), ledger: s === "attention" ? "" : "Office Rent", state: s, balOk: true, why: [], srcLabel: "Learnt"};
    if (s === "sent") r.tally = {guid: "g" + i, at: new Date().toISOString()}; r.sentAt = new Date().toISOString();
    return r; });
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "DEMO BANK", acct: "0001", from: "2026-10-01", to: "2026-10-28", opening: 500000, closing: bal, totDr: 0, totCr: 0}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: "Demo Bank A/c", group: "Bank Accounts"}, {name: "Office Rent", group: "Indirect Expenses"}], groups: ["Bank Accounts", "Sundry Debtors", "Sundry Creditors", "Indirect Expenses"], importedAt: new Date().toISOString(), live: true},
    newLed: [], keys: {}, books: {}, filter: "review", grouped: false, showSettings: false, q: "", limit: 300, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(),
    undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  render(); }"""
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# where an element is: not drawn, wholly in view (inside the window and every box that cuts what overflows it), or cut
WHERE = r"""(e) => { if (!e) return 'none'; const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
  if (!r.width || !r.height || cs.display === 'none' || cs.visibility === 'hidden') return 'hidden';
  let L = 0, R = innerWidth, T = 0, Bt = innerHeight;
  for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p);
    if (/(hidden|auto|scroll|clip)/.test(s.overflowX)) { const q = p.getBoundingClientRect(); L = Math.max(L, q.left); R = Math.min(R, q.right); }
    if (/(hidden|auto|scroll|clip)/.test(s.overflowY)) { const q = p.getBoundingClientRect(); T = Math.max(T, q.top); Bt = Math.min(Bt, q.bottom); } }
  return r.left >= L - 1 && r.right <= R + 1 && r.top >= T - 1 && r.bottom <= Bt + 1 ? 'in' : 'cut ' + Math.round(r.left) + '..' + Math.round(r.right) + ' of ' + Math.round(L) + '..' + Math.round(R); }"""
LOOK = "(sel) => { const W = " + WHERE + "; return [...document.querySelectorAll(sel)].map((e) => [(e.closest('tr[data-rid]') || {dataset: {}}).dataset.rid + ' ' + (e.dataset.bled !== undefined ? 'box' : e.dataset.accept !== undefined ? '✓' : e.dataset.nlTag !== undefined ? 'New' : e.dataset.vt !== undefined ? 'type' : (e.textContent || '').trim().slice(0, 12)), W(e)]); }"
WRAP = "() => { const w = document.querySelector('#app .bk-tablewrap'), t = w && w.querySelector('table.bk-table'); return w && {cw: w.clientWidth, sw: w.scrollWidth, tw: Math.round(t.getBoundingClientRect().width), sized: t.classList.contains('lt-sized')}; }"

def start(br, w, h, newlook, colw=None):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    if colw is not None: ctx.add_init_script("localStorage.setItem('tdsdesk:colw:bank', %s)" % json.dumps(json.dumps(colw)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); pg.evaluate(OPEN); pg.wait_for_timeout(600)
    pg.evaluate("(on) => window.FCNewLook.set(on)", newlook); pg.wait_for_timeout(600)
    pg.evaluate(SETUP); pg.wait_for_timeout(900)
    pg.evaluate("() => new Promise((r) => { const go = (k) => typeof NewLed === 'object' || k > 100 ? r() : setTimeout(() => go(k + 1), 50); go(0); })")
    pg.evaluate("() => render()"); pg.wait_for_timeout(500)
    return ctx, pg

def tab(pg, k):
    pg.evaluate("(k) => { bankTabGo(k); const w = document.querySelector('#app .bk-tablewrap'); if (w) { w.scrollTop = 0; w.scrollLeft = 0; } }", k); pg.wait_for_timeout(500)

def drag(pg, k, dx):
    """a real drag of a column's right edge (ListTable.jsx resize): the widths it keeps"""
    g = pg.locator('#app table.bk-table thead th[data-k="%s"] .lt-rz' % k).bounding_box()
    x, y = g["x"] + g["width"] / 2, g["y"] + g["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + dx / 2, y, steps=4); pg.mouse.move(x + dx, y, steps=4); pg.mouse.up(); pg.wait_for_timeout(500)
    return pg.evaluate("() => JSON.parse(localStorage.getItem('tdsdesk:colw:bank') || 'null')")

def bad(xs):
    return [x for x in xs if x[1] != "in"]

def check_review(pg, tag):
    E = pg.evaluate
    tab(pg, "review")
    wr = E(WRAP)
    ok(wr and wr["sw"] <= wr["cw"] + 1, "%s: the table fits its box, no sideways scroll (%s)" % (tag, wr))
    a = E(LOOK, '#app tr[data-rid="r0"] [data-bled], #app tr[data-rid="r0"] [data-accept]')
    ok(len(a) == 2 and not bad(a) and E("() => document.querySelector('#app [data-bled=\"r0\"]').value") == "Office Rent",
       "%s: (a) the suggested ledger in its box and its ✓, wholly in view (%s)" % (tag, a))
    b = E(LOOK, '#app tr[data-rid="r1"] [data-bled], #app tr[data-rid="r1"] [data-nl-tag]')
    ok(len(b) == 2 and not bad(b), "%s: (b) the box and its New tag, wholly in view (%s)" % (tag, b))
    c = E(LOOK, '#app tr[data-rid="r2"] [data-bled]')
    ok(len(c) == 1 and not bad(c), "%s: (c) the box with no suggestion, wholly in view (%s)" % (tag, c))
    rows = "#app tbody tr[data-rid]:is([data-rid=r0],[data-rid=r1],[data-rid=r2],[data-rid=r3],[data-rid=r4],[data-rid=r5])"
    acts = E(LOOK, rows + " [data-vt], " + rows + " td.ac button")
    ok(len(acts) >= 6 * 4 and not bad(acts), "%s: every line's voucher type, Split, Rule and ✕ wholly in view (%d; %s)" % (tag, len(acts), bad(acts)[:4]))
    # (b) with focus in its box: "New ledger: ... Create", Create the thing under the pointer
    box = pg.locator('#app [data-bled="r1"]').bounding_box(); pg.mouse.click(box["x"] + 20, box["y"] + box["height"] / 2); pg.wait_for_timeout(300)
    pg.evaluate("() => acClose()"); pg.wait_for_timeout(150)
    h = E(LOOK, '#app tr[data-rid="r1"] .nl-hint, #app tr[data-rid="r1"] [data-nl-create]')
    hit = E("() => { const b = document.querySelector('#app [data-nl-create=\"r1\"]').getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!(e && e.closest('[data-nl-create]')); }")
    words = E("() => (document.querySelector('#app tr[data-rid=\"r1\"] .nl-hint') || {}).textContent || ''")
    ok(len(h) == 2 and not bad(h) and hit and "New ledger" in words, "%s: (b) focused: '%s' and its Create in view, Create under the pointer (%s, %s)" % (tag, words.strip()[:50], h, hit))
    pg.evaluate("() => { const a = document.activeElement; a && a.blur && a.blur(); }"); pg.mouse.move(2, 2); pg.wait_for_timeout(200)

def check_tabs(pg, tag):
    E = pg.evaluate
    for k, want in (("ready", ("Split", "Rule", "Undo")), ("done", ()), ("ignored", ("Restore",))):
        tab(pg, k)
        wr = E(WRAP)
        n = E("() => document.querySelectorAll('#app tbody tr[data-rid]').length")
        ok(n > 0 and wr and wr["sw"] <= wr["cw"] + 1, "%s, %s: %d lines, the table fits its box (%s)" % (tag, k, n, wr))
        led = E(LOOK, "#app tbody tr[data-rid] td.lg :is([data-bled], .lgtext)")
        ok(led and not bad(led[:8]), "%s, %s: each line's ledger in view (%s)" % (tag, k, bad(led[:8])[:3]))
        acts = E(LOOK, "#app tbody tr[data-rid] td.ac button")
        got = set(x[0].split(" ", 1)[1] for x in acts)
        ok(all(w in got for w in want) and not bad(acts[:24]), "%s, %s: the actions %s wholly in view (%s)" % (tag, k, sorted(got), bad(acts[:24])[:3]))

def shot(pg, name):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + ".png"))

with sync_playwright() as p:
    br = p.chromium.launch()
    for (w, h) in ((1500, 940), (1440, 900), (1366, 768)):
        # no widths kept
        ctx, pg = start(br, w, h, True)
        check_review(pg, "new look %d, no widths kept" % w); shot(pg, "new-%d" % w)
        check_tabs(pg, "new look %d" % w)
        # a drag in the new look itself: the Ledger column 60 px wider; Particulars gives the room
        tab(pg, "review")
        kept = drag(pg, "led", 60)
        ok(bool(kept) and kept.get("led", 0) >= 250, "new look %d: the drag kept the Ledger column wider (%s)" % (w, kept and kept.get("led")))
        check_review(pg, "new look %d, after a drag in the new look" % w)
        ctx.close()
        # widths kept by a drag in the classic look, at this window and at a wider one
        for cw in (w, 1680):
            c2, p2 = start(br, cw, h, False)
            tab(p2, "review")
            kept = drag(p2, "led", 20)
            wr = p2.evaluate(WRAP)
            ok(bool(kept) and wr["sized"] and abs(wr["tw"] - sum(kept.values())) <= 2,
               "classic %d: a drag keeps every column's width and the table is as wide as they add up (%d of %s px)" % (cw, wr["tw"], sum(kept.values()) if kept else None))
            c2.close()
            ctx, pg = start(br, w, h, True, colw=kept)
            check_review(pg, "new look %d, widths kept from the classic look at %d" % (w, cw)); shot(pg, "new-%d-kept%d" % (w, cw))
            check_tabs(pg, "new look %d, widths from %d" % (w, cw))
            ctx.close()
    # the classic look as before: with widths kept the table is as wide as they add up (sideways scroll in its box)
    c2, p2 = start(br, 1366, 768, False, colw={"pick": 30, "date": 114, "narr": 600, "wd": 100, "dep": 100, "bal": 104, "st": 102, "led": 200, "vt": 92, "ac": 104})
    wr = p2.evaluate(WRAP)
    ok(wr["sized"] and abs(wr["tw"] - 1546) <= 2 and wr["sw"] > wr["cw"], "classic 1366, widths kept: the table as wide as they add up, scrolls sideways in its box as before (%s)" % wr)
    shot(p2, "classic-1366-kept"); c2.close()
    c2, p2 = start(br, 1366, 768, False)
    wr = p2.evaluate(WRAP)
    ok(not wr["sized"] and wr["sw"] <= wr["cw"] + 1, "classic 1366, no widths kept: the table fits its box (%s)" % wr)
    shot(p2, "classic-1366"); c2.close()
    br.close()
srv.shutdown()
ok(not errors, "no page errors (%s)" % errors[:3])
print("\n%s: %d failure(s)" % ("FAIL" if fails else "PASS", len(fails)))
raise SystemExit(1 if fails else 0)
