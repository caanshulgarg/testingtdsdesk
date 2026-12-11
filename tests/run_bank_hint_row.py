"""python3 run_bank_hint_row.py - the bank page's "New ledger: ... Create" hint only on the line being worked on
(next-bank-hint-row; the owner, 01-Dec-2026: lines of about 40 px, 10 / 14 of them at 1440x900, where the hint under the
ledger box made every line with no ledger about 70 px). Offline, a made-up statement (no real client):
  1. idle (Comfortable, 1440x900): no hint shown, each line with a new ledger shows the quiet "New" tag on its one line,
     and the lines are about 40 px (45 at most);
  2. a line's ledger box focused: that line's hint shows, one line inside the line's own height over its Balance and
     Status, left of the box, with its Create; no other line's; no line changes height, the box keeps its width; Create
     opens the review for that line; focus elsewhere hides it; the pointer on Create keeps it while a click lands;
  3. Tab: box, then Create, then the voucher type; tabbing on reaches the next lines' Create; a name Tally has, typed
     in full, then Tab: on to the voucher type (not lost on the page);
  4. with a line's hint open (its ledger list closed with Esc: open, the list covers the line below, as before), real
     mouse presses and releases on the lines above and below (the ledger box's centre and
     lower half, the voucher type, Split, the tick box, the ✓) each land on that line first time, the review never
     opening; over a grid of points on every other line's controls the hint is never the thing under the pointer; a
     click on the hint's words opens no drawer and keeps focus; one hint at most (the keys' line, then a click in
     another line's box); focus on the line's date shows no hint; the pointer moving or typing changes no line's height;
     at 1440, 1366 and 1024 px wide;
  5. Compact: idle lines of 32 px at most, the hint on focus only;
  6. a phone (390 px): the card keeps the hint and its Create, no tag, no sideways scroll;
  7. the new look the same way (beside the box the hint was cut to "New ...", Create out of reach), with the checks of 4.;
  8. the table's sticky header, totals and frozen columns stay over the hint, and it hides while its line is partly under
     the header or totals (the third review): its line scrolled under the header, a real click on the header's Status filter and sort works and the review never opens; under the totals
     the same; at 768 px wide, scrolled sideways, the frozen tick box and date are not painted over; the keys' line
     left (the list blurred): one real click on its Status opens the line's details as before, a second never the review.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_hint_row.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BHR_PORT") or 8533)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# made-up parties, none of them a ledger in the made-up ledger list: their lines are offered a new ledger
SETUP = r"""() => {
  const c = newCompany({name: "DEMO HINT TRADERS"}); c.bankAccounts = [{id: "a1", bank: "DEMO BANK", acct: "0001", ledger: "Demo Bank A/c"}];
  choiceConfirm(c, "bank:a1", "Demo Bank A/c");
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const parties = ["RAMESH KUMAR", "BLUEFIN SUPPLIES PVT", "NOVA TEXTILES LLP", "KAVITA SHARMA", "DEEPAK HARDWARE", "ORBIT TOOLS", "SUNRISE PAPERS", "PRAKASH ELECTRICALS"];
  let bal = 500000;
  const rows = Array.from({length: 60}, (_, i) => { const out = i % 3 !== 1, amt = 1000 + (i * 137) % 9000; bal += out ? -amt : amt; const p = parties[i % parties.length];
    const narr = "UPI/" + (out ? "DR" : "CR") + "/4123456789" + String(10 + i) + "/" + p + "/HDFC/demo" + i + "@okhdfcbank/INVOICE " + (100 + i);
    return {id: "r" + i, fp: "fp" + i, date: "2026-10-" + String(1 + (i % 28)).padStart(2, "0"), debit: out ? amt : 0, credit: out ? 0 : amt, balance: r2(bal),
      narr, dec: decodeNarr(narr, "DEMO HINT TRADERS"), ledger: [3, 5, 9].includes(i % 10) ? "Office Rent" : "", state: i % 10 === 9 ? "ready" : [3, 5].includes(i % 10) ? "suggested" : "attention", balOk: true, why: [], srcLabel: "Learnt"}; });
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "DEMO BANK", acct: "0001", from: "2026-10-01", to: "2026-10-28", opening: 500000, closing: bal, totDr: 0, totCr: 0}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: "Demo Bank A/c", group: "Bank Accounts"}, {name: "Office Rent", group: "Indirect Expenses"}], groups: ["Bank Accounts", "Sundry Debtors", "Sundry Creditors", "Indirect Expenses"], importedAt: new Date().toISOString(), live: true},
    newLed: [], keys: {}, books: {}, filter: "all", grouped: false, showSettings: false, q: "", limit: 300, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(),
    undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  render(); }"""
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SHOWN = "(s) => { const e = document.querySelector(s); if (!e) return false; const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; }"
# every line drawn: its id, height, top, whether its hint / tag shows
LINES = """() => [...document.querySelectorAll('#app tbody tr[data-rid]')].map(tr => { const r = tr.getBoundingClientRect(), vis = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0;
  const tag = tr.querySelector('[data-nl-tag]'), box = tr.querySelector('[data-bled]');
  return {id: tr.dataset.rid, h: r.height, top: r.top, hint: vis(tr.querySelector('.nl-hint')), tag: vis(tag), hasTag: !!tag,
    tagInLine: !!(tag && box && vis(tag) && Math.abs((tag.getBoundingClientRect().top + tag.getBoundingClientRect().bottom) / 2 - (box.getBoundingClientRect().top + box.getBoundingClientRect().bottom) / 2) < 6)}; })"""
med = lambda xs: sorted(xs)[len(xs) // 2] if xs else 0

def start(br, w=1440, h=900, newlook=False):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(800)
    if newlook: pg.evaluate("() => window.FCNewLook.set(true)"); pg.wait_for_timeout(800)
    pg.evaluate(SETUP); pg.wait_for_timeout(1200)
    pg.evaluate("() => new Promise((r) => { const go = (k) => typeof NewLed === 'object' || k > 100 ? r() : setTimeout(() => go(k + 1), 50); go(0); })")
    pg.evaluate("() => render()"); pg.wait_for_timeout(500)
    return ctx, pg

def idle_checks(pg, tag, hmax):
    pg.evaluate("() => { const w = document.querySelector('#app .bk-tablewrap'); if (w) w.scrollTop = 0; }"); pg.wait_for_timeout(200)
    # the lines in the window (a line out of view is not laid out, src/css/app.css content-visibility)
    L = [x for x in pg.evaluate(LINES) if 0 <= x["top"] < 900]
    new = [x for x in L if x["hasTag"]]
    ok(len(new) >= 8, "%s: lines offered a new ledger (%d of %d)" % (tag, len(new), len(L)))
    ok(not any(x["hint"] for x in L), "%s: idle, no line shows the hint (%s)" % (tag, [x["id"] for x in L if x["hint"]][:5]))
    ok(all(x["tag"] and x["tagInLine"] for x in new), "%s: each of them shows the quiet tag on the box's line (%s)" % (tag, [(x["id"], x["tag"], x["tagInLine"], round(x["top"])) for x in new if not (x["tag"] and x["tagInLine"])][:4]))
    m = med([x["h"] for x in L]); mx = max(x["h"] for x in L)
    ok(mx <= hmax, "%s: lines of %d px (median), %d at most (wanted <= %d)" % (tag, m, mx, hmax))
    return L

def center(pg, sel):
    return pg.evaluate("(s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }", sel)
def ytop(pg, sel):
    return pg.evaluate("(s) => document.querySelector(s).getBoundingClientRect().top", sel)
def real_click(pg, sel):
    """a real press and release; the target's top at the press and at the release"""
    x, y = center(pg, sel); pg.mouse.move(x, y); pg.wait_for_timeout(60)
    pg.mouse.down(); y0 = ytop(pg, sel); pg.wait_for_timeout(60); y1 = ytop(pg, sel); pg.mouse.up(); pg.wait_for_timeout(250)
    return y0, y1
def heights(pg):
    return {x["id"]: round(x["h"], 1) for x in pg.evaluate(LINES)}
def hints(pg):
    return [x["id"] for x in pg.evaluate(LINES) if x["hint"]]
CREATE_HIT = "(i) => { const b = document.querySelector('#app [data-nl-create=\"' + i + '\"]').getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e && e.closest('[data-nl-create]') ? 'Create' : (e ? e.className || e.tagName : ''); }"
def clear(pg):
    pg.evaluate("() => acClose()")
    pg.evaluate("() => { const a = document.activeElement; a && a.blur && a.blur(); B().sel.clear(); render(); }"); pg.mouse.move(2, 2); pg.wait_for_timeout(250)

OTHER_HIT = """(act) => { const out = []; const rows = [...document.querySelectorAll('#app tbody tr[data-rid]')];
  for (const tr of rows) for (const c of tr.querySelectorAll('input, select, button, a, [data-bled]')) { if (tr.dataset.rid === act && c.closest('td.lg')) continue; const r = c.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight) continue;
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.15, 0.5, 0.85]) { const e = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy); if (e && e.closest('.nl-hint')) out.push(tr.dataset.rid + ':' + (c.dataset.bled !== undefined ? 'box' : c.tagName)); } }
  return [...new Set(out)]; }"""
INSIDE = """(i) => { const h = document.querySelector('#app tr[data-rid="' + i + '"] .nl-hint').getBoundingClientRect(), t = document.querySelector('#app tr[data-rid="' + i + '"]').getBoundingClientRect(), b = document.querySelector('#app [data-bled="' + i + '"]').getBoundingClientRect(), c = document.querySelector('#app tr[data-rid="' + i + '"] .nl-hint button').getBoundingClientRect(), hh = document.querySelector('#app tr[data-rid="' + i + '"] .nl-hint');
  return {inside: h.top >= t.top - 0.5 && h.bottom <= t.bottom + 0.5, leftOfBox: h.right <= b.left + 0.5, createWhole: c.right <= h.right - 1 && c.width > 20, oneLine: h.height <= 24, ell: hh.querySelector('b').scrollWidth > hh.querySelector('b').clientWidth}; }"""
def review_open(pg):
    return pg.evaluate("!!document.querySelector('#app [data-nl-review]')")
def open_hint(pg, i, keep_list=False):
    real_click(pg, '#app [data-bled="%s"]' % i); pg.wait_for_timeout(150)
    # the ledger list drops down under the box over the line below while it is open (as before this branch): closed (as Esc
    # does), the box keeping focus and the hint
    if not keep_list:
        pg.evaluate("() => acClose()"); pg.wait_for_timeout(100)

def place_checks(pg, tag, act):
    """the hint inside its line, over no other line's control"""
    E = pg.evaluate
    clear(pg); open_hint(pg, act, keep_list=True)
    ok(hints(pg) == [act], "%s: %s's hint (%s)" % (tag, act, hints(pg)))
    ok(E(CREATE_HIT, act) == "Create", "%s: the ledger list open under the box leaves Create in reach (%s)" % (tag, E(CREATE_HIT, act)))
    pg.evaluate("() => acClose()"); pg.wait_for_timeout(100)
    g = E(INSIDE, act)
    ok(g["inside"] and g["leftOfBox"] and g["createWhole"] and g["oneLine"], "%s: one line inside the line's height, left of the box, Create whole (%s)" % (tag, g))
    hit = E(OTHER_HIT, act)
    ok(not hit, "%s: the hint is never under the pointer over another line's controls, nor its own line's (tick box, More, ...) (%s)" % (tag, hit[:6]))
    ok(E(CREATE_HIT, act) == "Create", "%s: Create is the thing under the pointer on it (%s)" % (tag, E(CREATE_HIT, act)))
    clear(pg)

def work_checks(pg, tag, act, up, down):
    E, W = pg.evaluate, pg.wait_for_timeout
    clear(pg)
    h0 = heights(pg); w0 = E("(i) => document.querySelector('#app [data-bled=\"' + i + '\"]').getBoundingClientRect().width", act)
    open_hint(pg, act)
    h1 = heights(pg); w1 = E("(i) => document.querySelector('#app [data-bled=\"' + i + '\"]').getBoundingClientRect().width", act)
    ok(hints(pg) == [act], "%s: a click in %s's box shows its hint, only its (%s)" % (tag, act, hints(pg)))
    ok(h0 == h1, "%s: no line changes height when the box takes focus (%s)" % (tag, [k for k in h0 if h0[k] != h1.get(k)][:5]))
    ok(abs(w0 - w1) < 0.5, "%s: the box keeps its width (%d / %d px)" % (tag, w0, w1))
    pg.keyboard.type("ra", delay=30); W(200)
    ok(heights(pg) == h0, "%s: typing in the box changes no line's height" % tag)
    clear(pg)
    place_checks(pg, tag, act)
    # the lines above and below: each control, a real press and release, with the hint open
    for r in (up, down):
        for part, sel, check in (
            ("its ledger box (centre)", '#app [data-bled="%s"]' % r, "(i) => document.activeElement && document.activeElement.dataset.bled === i"),
            ("its voucher type", '#app [data-vt="%s"]' % r, "(i) => document.activeElement && document.activeElement.dataset.vt === i"),
            ("Split", '#app [data-split="%s"]' % r, "(i) => B().splitOpen === i"),
            ("its tick box", '#app tr[data-rid="%s"] td.ck input[type=checkbox]' % r, "(i) => B().sel.has(i)")):
            open_hint(pg, act)
            y0, y1 = real_click(pg, sel)
            okk = E(check, r)
            ok(okk and not review_open(pg) and abs(y0 - y1) < 0.5, "%s: %s's hint open, a click on %s's %s lands first time (%s, review %s, moved %.1f)" % (tag, act, r, part, okk, review_open(pg), y1 - y0))
            if review_open(pg): pg.click("#app .nl-panel [aria-label=Close]"); W(200)
            E("() => { B().splitOpen = null; B().sel.clear(); render(); }"); clear(pg)
        # the lower half of the box
        open_hint(pg, act)
        x, y = E("(i) => { const r = document.querySelector('#app [data-bled=\"' + i + '\"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.8]; }", r)
        pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.up(); W(200)
        ok(E("(i) => document.activeElement && document.activeElement.dataset.bled === i", r) and not review_open(pg), "%s: and on the lower half of %s's box" % (tag, r))
        clear(pg)
        open_hint(pg, act)
        real_click(pg, '#app [data-accept="%s"]' % r)
        ok(E("(i) => B().rows.find(x => x.id === i).state", r) == "ready" and not review_open(pg), "%s: and on %s's ✓: accepted (%s)" % (tag, r, E("(i) => B().rows.find(x => x.id === i).state", r)))
        E("(i) => { const x = B().rows.find(y => y.id === i); x.state = 'suggested'; render(); }", r); clear(pg)
    # a click on the hint's words: no drawer, the box keeps focus
    open_hint(pg, act)
    x, y = E("(i) => { const r = document.querySelector('#app tr[data-rid=\"' + i + '\"] .nl-hint .nl-txt').getBoundingClientRect(); return [r.left + 8, r.top + r.height / 2]; }", act)
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.up(); W(250)
    ok(not E("!!document.querySelector('[data-bank-drawer]')") and not E("B().drawer") and E("(i) => document.activeElement && document.activeElement.dataset.bled === i", act), "%s: a click on the hint's words opens no drawer, the box keeps focus" % tag)
    real_click(pg, '#app [data-nl-create="%s"]' % act); W(300)
    names = E("() => [...document.querySelectorAll('#app [data-nl-line] [data-nl-name]')].map(x => x.value)")
    want = E("(i) => NewLed.guess(B().rows.find(r => r.id === i)).name", act)
    ok(review_open(pg) and names == [want], "%s: a real click on Create opens the review for %s (%s)" % (tag, act, names))
    if review_open(pg): pg.click("#app .nl-panel [aria-label=Close]"); W(300)
    clear(pg)
    # the keys' line, then a click in another line's box: one hint
    pg.focus('#app [data-bank-grid]'); pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowDown"); W(200)
    kbr = E("() => { const t = document.querySelector('#app tr.kb-on'); return t && t.dataset.rid; }")
    want = [kbr] if E("(i) => !!document.querySelector('#app tr[data-rid=\"' + i + '\"] [data-nl-tag]')", kbr) else []
    ok(hints(pg) == want, "%s: the keys on %s: its hint, if it has one (%s)" % (tag, kbr, hints(pg)))
    real_click(pg, '#app [data-bled="r8"]'); W(200)
    ok(hints(pg) == ["r8"], "%s: then a click in r8's box: one hint, r8's (%s)" % (tag, hints(pg)))
    clear(pg)
    if E("!!document.querySelector('#app tr[data-rid=r2] .bs-dt')"):
        pg.focus('#app tr[data-rid="r2"] .bs-dt'); W(150)
        ok(hints(pg) == [], "%s: focus on a line's date shows no hint (%s)" % (tag, hints(pg)))
        clear(pg)

COVERED = """([act, sel]) => { const h = document.querySelector('#app tr[data-rid="' + act + '"] .nl-hint'); if (!h || !h.offsetWidth || getComputedStyle(h).visibility === 'hidden') return {shown: false, n: 0, bad: 0};
  const a = h.getBoundingClientRect(); let n = 0, bad = 0;
  for (const s of document.querySelectorAll(sel)) { const b = s.getBoundingClientRect(); const l = Math.max(a.left, b.left), r = Math.min(a.right, b.right), t = Math.max(a.top, b.top), btm = Math.min(a.bottom, b.bottom);
    if (r - l < 2 || btm - t < 2) continue;
    for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.2, 0.5, 0.8]) { const e = document.elementFromPoint(l + (r - l) * fx, t + (btm - t) * fy); n++; if (e && e.closest('.nl-hint')) { bad++; (window.__bad = window.__bad || []).push([Math.round(l + (r - l) * fx), Math.round(t + (btm - t) * fy), s.tagName + '.' + s.className]); } } }
  return {shown: true, n, bad}; }"""
def scroll_row(pg, act, where):
    """the line scrolled half under the sticky header ('head'), or three quarters under the totals ('foot')"""
    pg.evaluate("""([i, where]) => { const w = document.querySelector('#app .bk-tablewrap'), t = document.querySelector('#app tr[data-rid="' + i + '"]').getBoundingClientRect();
      if (where === 'head') { const hb = w.querySelector('thead th').getBoundingClientRect().bottom; w.scrollTop += t.top - hb + t.height * 0.5; }
      else { const ft = w.querySelector('tfoot td').getBoundingClientRect().top; w.scrollTop -= ft - t.top - t.height * 0.25; } }""", [act, where])
    pg.wait_for_timeout(250)
def focus_box(pg, i):
    pg.evaluate("(i) => { const w = document.querySelector('#app .bk-tablewrap'), y = w.scrollTop; document.querySelector('#app [data-bled=\"' + i + '\"]').focus({preventScroll: true}); w.scrollTop = y; acClose(); }", i); pg.wait_for_timeout(150)

def sticky_checks(br, tag, newlook=False):
    E = None
    for where in ("head", "foot"):
        ctx, pg = start(br, newlook=newlook); E, W = pg.evaluate, pg.wait_for_timeout
        act = "r4"
        if where == "foot":
            # the first line with a new ledger at or under the totals, then scrolled up to be half under them
            E("() => { document.querySelector('#app .bk-tablewrap').scrollTop = 0; }"); W(250)
            act = E("""() => { const f = document.querySelector('#app .bk-tablewrap tfoot td').getBoundingClientRect().top;
              const c = [...document.querySelectorAll('#app tbody tr[data-rid]')].filter(t => t.querySelector('[data-nl-tag]') && t.getBoundingClientRect().bottom > f + 2);
              return c[0].dataset.rid; }""")
        focus_box(pg, act); scroll_row(pg, act, where)
        if where == "head":
            focus_box(pg, act)
            c = E(COVERED, [act, "#app .bk-tablewrap thead th"])
            under = E("(i) => document.querySelector('#app tr[data-rid=\"' + i + '\"]').getBoundingClientRect().top < document.querySelector('#app .bk-tablewrap thead th').getBoundingClientRect().bottom - 4", act)
            ok(under and (not c["shown"] or (c["n"] > 0 and c["bad"] == 0)), "%s: %s scrolled half under the sticky header: its hint hidden, or the header over it (%s)" % (tag, act, c))
            real_click(pg, '#app thead th[data-role="status"] [data-hf]')
            ok(E("!!document.querySelector('[data-hf-pop=st]')") and not review_open(pg), "%s: a real click on the header's Status filter opens the filter, not the review" % tag)
            if E("!!document.querySelector('[data-hf-pop=st]')"): pg.click("[data-hf-pop=st] .icon"); W(200)
            focus_box(pg, act)
            real_click(pg, '#app thead th[data-role="status"] .lt-sort')
            ok(E("document.querySelector('#app thead th[data-role=status]').hasAttribute('data-sorted')") and not review_open(pg), "%s: and on its sort: sorted, no review" % tag)
        else:
            focus_box(pg, act)
            c = E(COVERED, [act, "#app .bk-tablewrap tfoot td"])
            under = E("(i) => document.querySelector('#app tr[data-rid=\"' + i + '\"]').getBoundingClientRect().bottom > document.querySelector('#app .bk-tablewrap tfoot td').getBoundingClientRect().top + 4", act)
            ok(under and (not c["shown"] or (c["n"] > 0 and c["bad"] == 0)), "%s: %s scrolled under the totals: its hint hidden, or the totals over it (%s)" % (tag, act, c))
            x, y = E("""(i) => { const a = document.querySelector('#app tr[data-rid="' + i + '"] .nl-hint button').getBoundingClientRect(), f = document.querySelector('#app .bk-tablewrap tfoot td').getBoundingClientRect();
              return [a.left + a.width / 2, Math.max(a.top, f.top) + 3]; }""", act)
            pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.up(); W(300)
            ok(not review_open(pg), "%s: a real click on the totals where the hint's Create lies under them opens no review" % tag)
            focus_box(pg, act); E("(i) => { const w = document.querySelector('#app .bk-tablewrap'); w.scrollTop += 200; }", act); W(300)
            ok(E("(i) => getComputedStyle(document.querySelector('#app tr[data-rid=\"' + i + '\"] .nl-hint')).visibility", act) == "visible" and E(INSIDE, act)["inside"], "%s: scrolled wholly into view again: its hint shows" % tag)
        ctx.close()
    # sideways, at 768 px: the frozen tick box and date over the hint
    ctx, pg = start(br, 768, 900, newlook=newlook); E, W = pg.evaluate, pg.wait_for_timeout
    focus_box(pg, "r4")
    E("""() => { const w = document.querySelector('#app .bk-tablewrap'), h = document.querySelector('#app tr[data-rid=r4] .nl-hint').getBoundingClientRect(), f = [...document.querySelectorAll('#app tr[data-rid=r4] td[data-frz]')].pop().getBoundingClientRect();
      w.scrollLeft += h.left - f.right + 40; }"""); W(250)
    focus_box(pg, "r4")
    sw = E("() => { const w = document.querySelector('#app .bk-tablewrap'); return [w.scrollLeft, w.scrollWidth > w.clientWidth]; }")
    c = E(COVERED, ["r4", "#app tr[data-rid=r4] td[data-frz], #app thead th[data-frz]"])
    # (next-fix-nl-suggest: the new look keeps the Ledger at the box's right while it scrolls, its hint with it, so the hint
    # need not reach the frozen tick box and date at all; it must never be over them)
    pinned = E("() => getComputedStyle(document.querySelector('#app tr[data-rid=r4] td.lg')).position === 'sticky'")
    ok(c["shown"] and (c["n"] > 0 or pinned) and c["bad"] == 0, "%s: 768 px, scrolled sideways (%s): the frozen tick box and date stay over the hint (%s, Ledger kept at the right: %s)" % (tag, sw, c, pinned))
    ctx.close()
    # the keys' line, the list left: one click on its Status opens its details as before; a second never the review
    ctx, pg = start(br, newlook=newlook); E, W = pg.evaluate, pg.wait_for_timeout
    pg.focus('#app [data-bank-grid]')
    for _ in range(5): pg.keyboard.press("ArrowDown"); W(60)
    ok(E("document.querySelector('#app tr.kb-on').dataset.rid") == "r4" and hints(pg) == ["r4"], "%s: the keys on r4: its hint (%s)" % (tag, hints(pg)))
    ok(E(INSIDE, "r4")["inside"] and E(INSIDE, "r4")["leftOfBox"], "%s: sized and placed as for focus" % tag)
    E("() => document.activeElement.blur()"); W(150)
    x, y = E("() => { const r = document.querySelector('#app tr[data-rid=r4] td.bs-st').getBoundingClientRect(); return [r.right - 5, r.top + r.height / 2]; }")
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.up(); W(300)
    ok(E("B().drawer") == "r4" and not review_open(pg), "%s: the list left, one real click on r4's Status opens its details (drawer %s, review %s)" % (tag, E("B().drawer"), review_open(pg)))
    pg.mouse.down(); pg.mouse.up(); W(300)
    ok(not review_open(pg), "%s: a second click there never opens the review" % tag)
    ctx.close()

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx, pg = start(br)
    E, W = pg.evaluate, pg.wait_for_timeout
    print("1. idle, Comfortable")
    idle_checks(pg, "Comfortable", 45)
    ok(E("document.querySelector('[data-nl-tag=r0]').innerText.trim()") == "New", "the tag says New")
    ok(E("document.querySelector('[data-nl-tag=r0]').getAttribute('aria-label')").startswith("New ledger: Ramesh Kumar · Sundry Creditors"), "the tag carries the whole suggestion for a screen reader")
    # the owner, 11-Dec-2026 ("I cannot see the add a master in a bank statement page"): with nothing ticked, the bar has
    # Create new ledgers (N); the New tag is a button that opens that line's review
    nall = E("(() => { const x = document.querySelector('#app [data-nl-all]'); return x && x.offsetParent ? +x.dataset.n : 0; })()")
    ok(nall > 0, "nothing ticked: the bar shows Create new ledgers (%s)" % nall)
    pg.click('#app [data-nl-tag="r0"]'); W(300)
    ok(E("!!document.querySelector('[data-nl-review]')"), "pressing the New tag opens the review")
    pg.keyboard.press("Escape"); W(200)
    pg.click('#app [data-nl-all]'); W(300)
    ok(E("!!document.querySelector('[data-nl-review]')"), "Create new ledgers opens the review")
    pg.keyboard.press("Escape"); W(200)

    print("2. the ledger box focused")
    h0 = heights(pg)
    pg.focus('#app [data-bled="r0"]'); W(250)
    ok(hints(pg) == ["r0"], "only the focused line shows the hint (%s)" % hints(pg))
    ok(heights(pg) == h0, "no line changes height")
    ok(not next(x for x in E(LINES) if x["id"] == "r0")["tag"], "and its tag gives way to it")
    hint = E("document.querySelector('[data-nl-new=r0]').innerText.replace(/\\s+/g, ' ').trim()")
    ok(hint.startswith("New ledger: Ramesh Kumar") and hint.endswith("Create"), "the hint's words as before (%s)" % hint)
    ok(E(CREATE_HIT, "r0") == "Create" and E("!!document.querySelector('#acBox') && getComputedStyle(document.querySelector('#acBox')).display !== 'none'"), "the ledger list is open, under the hint: nothing covers Create (%s)" % E(CREATE_HIT, "r0"))
    pg.click('#app [data-nl-create="r0"]'); W(400)
    names = E("() => [...document.querySelectorAll('#app [data-nl-line] [data-nl-name]')].map(x => x.value)")
    ok(E("!!document.querySelector('#app [data-nl-review]')") and names == ["Ramesh Kumar"], "Create opens the review for that line (%s)" % names)
    pg.click("#app .nl-panel [aria-label=Close]"); W(300)
    ok(not E("!!document.querySelector('#app [data-nl-review]')"), "the review closes")
    pg.focus('#app [data-bled="r1"]'); W(150)
    E("() => document.activeElement.blur()"); pg.mouse.move(5, 5); W(200)
    ok(hints(pg) == [] and heights(pg) == h0, "focus moved away: no hint, the lines as they were")
    # a click that does not move focus (Safari's buttons): the pointer on the hint keeps it until the click lands
    pg.focus('#app [data-bled="r6"]'); W(150)
    pg.hover('#app [data-nl-create="r6"]'); E("() => document.activeElement.blur()"); W(150)
    ok(E(SHOWN, '#app [data-nl-create="r6"]'), "the pointer on the hint keeps it while the box loses focus")
    pg.mouse.move(5, 5); W(150)
    ok(not E(SHOWN, '#app [data-nl-create="r6"]'), "and the pointer leaving hides it")

    print("3. the keyboard")
    pg.focus('#app [data-bled="r0"]'); W(150)
    seen = []
    for _ in range(60):
        pg.keyboard.press("Tab"); W(50)
        a = E("() => { const a = document.activeElement; return a && a.dataset ? (a.dataset.nlCreate || '') : ''; }")
        if a and a not in seen: seen.append(a)
        if len(seen) >= 3: break
    ok(seen[:1] == ["r0"], "Tab from the ledger box reaches the line's Create (%s)" % seen[:1])
    E("() => document.activeElement.blur()"); W(100)
    pg.focus('#app [data-bled="r0"]'); pg.keyboard.press("Tab"); W(80)
    a1 = E("() => document.activeElement.dataset.nlCreate || document.activeElement.tagName"); pg.keyboard.press("Tab"); W(80)
    a2 = E("() => document.activeElement.dataset.vt || document.activeElement.tagName")
    ok(a1 == "r0" and a2 == "r0", "Tab: the box, Create, then the voucher type (%s, %s)" % (a1, a2))
    pg.keyboard.press("Shift+Tab"); W(80)
    b1 = E("() => document.activeElement.dataset.nlCreate || document.activeElement.tagName"); pg.keyboard.press("Shift+Tab"); W(80)
    b2 = E("() => document.activeElement.dataset.bled || document.activeElement.tagName")
    ok(b1 == "r0" and b2 == "r0", "Shift+Tab back: Create, then the box (%s, %s)" % (b1, b2))
    ok(len(seen) >= 3, "tabbing on reaches the next lines' Create too (%s)" % seen)
    # (review 4) Tab and Shift+Tab never stick on a line partly under the totals or the header
    SIG = "() => { const a = document.activeElement, tr = a && a.closest && a.closest('tr[data-rid]'); return (tr ? tr.dataset.rid : '-') + ':' + (a ? a.tagName + (a.dataset && a.dataset.nlCreate ? 'C' : '') + (a.className || '').toString().slice(0, 12) + '#' + (a.__n || (a.__n = (window.__nn = (window.__nn || 0) + 1))) : ''); }"
    E("() => document.activeElement.blur()"); W(100); pg.focus('#app [data-bled="r0"]'); W(100)
    sigs, stuck = [], 0
    for _ in range(260):
        pg.keyboard.press("Tab"); W(25); sigs.append(E(SIG))
        if len(sigs) >= 3 and sigs[-1] == sigs[-2] == sigs[-3]: stuck += 1
    rows = {x.split(":")[0] for x in sigs}
    ok(stuck == 0 and len(rows) >= 25, "260 Tabs down the table: never stuck, %d lines reached (stuck %d, last %s)" % (len(rows), stuck, sigs[-1]))
    clear(pg); E("() => { document.querySelector('#app .bk-tablewrap').scrollTop = 0; }"); W(150)
    scroll_row(pg, "r8", "head"); E("() => document.querySelector('#app tr[data-rid=\"r8\"] [data-vt]').focus({preventScroll: true})"); W(100)
    back = []
    for _ in range(3): pg.keyboard.press("Shift+Tab"); W(60); back.append(E(SIG))
    ok(len(set(back)) == 3 and "SELECT" not in back[-1], "Shift+Tab from a line half under the header moves on each time (%s)" % back)
    E("() => { document.activeElement.blur(); document.querySelector('#app .bk-tablewrap').scrollTop = 0; }"); W(150)
    E("() => document.activeElement.blur()"); W(100)
    pg.focus('#app [data-bled="r0"]'); W(100)
    for _ in range(6):
        if E("() => document.activeElement && document.activeElement.dataset.nlCreate === 'r0'"): break
        pg.keyboard.press("Tab"); W(60)
    pg.keyboard.press("Enter"); W(400)
    ok(E("!!document.querySelector('#app [data-nl-review]')"), "Enter on Create opens the review")
    if E("!!document.querySelector('#app [data-nl-review]')"): pg.click("#app .nl-panel [aria-label=Close]"); W(300)
    clear(pg)

    pg.focus('#app [data-bled="r7"]'); pg.keyboard.type("Office Rent", delay=10); W(150); pg.keyboard.press("Tab"); W(300)
    a = E("() => document.activeElement.dataset.vt || document.activeElement.tagName")
    ok(a == "r7" and E("B().rows.find(r => r.id === 'r7').ledger") == "Office Rent", "a name Tally has typed in full, then Tab: the ledger set, focus on the voucher type (%s)" % a)
    E("() => { const x = B().rows.find(y => y.id === 'r7'); x.ledger = ''; x.state = 'attention'; x.userSet = false; render(); }"); clear(pg)

    print("4. nothing moves")
    hs0 = heights(pg); moved = []
    for i in range(2, 9):
        b = E("(i) => { const r = document.querySelector('#app tr[data-rid=r' + i + ']').getBoundingClientRect(); return [r.left + 300, r.top + r.height / 2]; }", i)
        pg.mouse.move(b[0], b[1], steps=3); W(80)
        hs = heights(pg); moved += [k for k in hs if hs[k] != hs0.get(k, hs[k])]
    ok(not moved, "the pointer moving over the lines changes no line's height (%s)" % sorted(set(moved))[:5])
    work_checks(pg, "Comfortable", "r4", "r3", "r5")

    print("5. Compact")
    pg.click("#app [data-bank-density]"); W(400)
    if E("document.querySelector('#app [data-bank-density]').dataset.bankDensity") != "compact": pg.click("#app [data-bank-density]"); W(400)
    idle_checks(pg, "Compact", 32)
    work_checks(pg, "Compact", "r4", "r3", "r5")
    pg.click("#app [data-bank-density]"); W(300)
    ctx.close()

    print("6. a phone")
    ctx, pg = start(br, 390, 844)
    E, W = pg.evaluate, pg.wait_for_timeout
    ok(E("document.scrollingElement.scrollWidth <= innerWidth + 1"), "no sideways scroll (%d)" % E("document.scrollingElement.scrollWidth"))
    ok(E(SHOWN, '#app [data-nl-create="r0"]') and not E(SHOWN, '#app [data-nl-tag="r0"]'), "the card keeps the hint and its Create; no tag")
    ok(E("getComputedStyle(document.querySelector('[data-nl-new=r0]')).position") == "static", "the hint in the card's flow, as before")
    ctx.close()

    print("7. the new look")
    ctx, pg = start(br, newlook=True)
    E, W = pg.evaluate, pg.wait_for_timeout
    ok(E("document.documentElement.classList.contains('nl')"), "the new look is on")
    idle_checks(pg, "New look", 32)
    pg.focus('#app [data-bled="r0"]'); W(250)
    hint = E("document.querySelector('[data-nl-new=r0]').innerText.replace(/\\s+/g, ' ').trim()")
    ok(hints(pg) == ["r0"] and hint.startswith("New ledger: Ramesh Kumar") and hint.endswith("Create"), "New look: the focused line shows the hint in full (%s)" % hint)
    ok(E(CREATE_HIT, "r0") == "Create", "New look: its Create in view and in reach (%s)" % E(CREATE_HIT, "r0"))
    pg.click('#app [data-nl-create="r0"]'); W(400)
    ok(E("!!document.querySelector('#app [data-nl-review]')"), "New look: Create opens the review")
    if E("!!document.querySelector('#app [data-nl-review]')"): pg.click("#app .nl-panel [aria-label=Close]"); W(300)
    work_checks(pg, "New look", "r4", "r3", "r5")
    ctx.close()
    print("8. sticky header, totals and frozen columns")
    sticky_checks(br, "Classic")
    sticky_checks(br, "New look", newlook=True)
    for w, h in ((1366, 768), (1024, 768)):
        for nl in (False, True):
            ctx, pg = start(br, w, h, newlook=nl)
            for dense in ((False, True) if not nl else (False,)):
                if dense:
                    pg.evaluate("() => { B().dense = true; render(); }"); pg.wait_for_timeout(400)
                place_checks(pg, "%dx%d %s" % (w, h, "new look" if nl else ("Compact" if dense else "Comfortable")), "r4")
                if dense: pg.evaluate("() => { B().dense = false; render(); }"); pg.wait_for_timeout(300)
            ctx.close()
    br.close()

print("errors: %s" % errors[:3])
if errors: fails.append("page errors")
print("FAILED: %d" % len(fails) if fails else "ALL PASSED")
raise SystemExit(1 if fails else 0)
