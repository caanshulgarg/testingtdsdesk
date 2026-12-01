"""python3 run_bank_hint_row.py - the bank page's "New ledger: ... Create" hint only on the line being worked on
(next-bank-hint-row; the owner, 01-Dec-2026: lines of about 40 px, 10 / 14 of them at 1440x900, where the hint under the
ledger box made every line with no ledger about 70 px). Offline, a made-up statement (no real client):
  1. idle (Comfortable, 1440x900): no hint shown, each line with a new ledger shows the quiet "New" tag on its one line,
     and the lines are about 40 px (45 at most);
  2. a line's ledger box focused: that line's hint floats under the box with its Create, no other line's, and the ledger
     list opens under the hint, not over it; no line changes height, the box keeps its width; Create opens the review for
     that line; focus elsewhere hides it again; the pointer on the hint keeps it while a click lands (a browser where a
     click does not move focus);
  3. Tab from the ledger box reaches the line's Create, and tabbing on goes through the next lines' Create too;
  4. the pointer moving over the lines, or typing in a line, changes no line's height; with a ledger box focused a real
     mouse press and release on a line below (its ✓, its tick box) lands and the target does not move in between (the
     independent review); one hint at most (the keys' line, then a click in another line's box); the last line in view:
     its hint over the box, its Create in the window and clickable; focus on the line's date shows no hint;
  5. Compact: idle lines of 32 px at most, the hint on focus only;
  6. a phone (390 px): the card keeps the hint and its Create, no tag, no sideways scroll;
  7. the new look the same way: the tag on idle lines of 28 px, the focused line's hint in full with its Create (beside
     the box it was cut to "New ...", Create out of reach), and the checks of 4.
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
      narr, dec: decodeNarr(narr, "DEMO HINT TRADERS"), ledger: i % 10 === 9 || i % 10 === 5 ? "Office Rent" : "", state: i % 10 === 9 ? "ready" : i % 10 === 5 ? "suggested" : "attention", balOk: true, why: [], srcLabel: "Learnt"}; });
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
    pg.keyboard.press("Escape") if pg.evaluate("() => !!(document.activeElement && document.activeElement.dataset && document.activeElement.dataset.bled)") else None
    pg.evaluate("() => { const a = document.activeElement; a && a.blur && a.blur(); B().sel.clear(); render(); }"); pg.mouse.move(2, 2); pg.wait_for_timeout(250)

def work_checks(pg, tag, acc, tick):
    E, W = pg.evaluate, pg.wait_for_timeout
    clear(pg)
    h0 = heights(pg); w0 = E("document.querySelector('#app [data-bled=r1]').getBoundingClientRect().width")
    real_click(pg, '#app [data-bled="r1"]'); W(200)
    h1 = heights(pg); w1 = E("document.querySelector('#app [data-bled=r1]').getBoundingClientRect().width")
    ok(hints(pg) == ["r1"], "%s: a click in r1's box shows its hint, only its (%s)" % (tag, hints(pg)))
    ok(h0 == h1, "%s: no line changes height when the box takes focus (%s)" % (tag, [k for k in h0 if h0[k] != h1.get(k)][:5]))
    ok(abs(w0 - w1) < 0.5, "%s: the box keeps its width (%d / %d px)" % (tag, w0, w1))
    ok(E(CREATE_HIT, "r1") == "Create", "%s: r1's Create in reach, the list under the hint (%s)" % (tag, E(CREATE_HIT, "r1")))
    pg.keyboard.type("ra", delay=30); W(200)
    ok(heights(pg) == h0, "%s: typing in the box changes no line's height" % tag)
    y0, y1 = real_click(pg, '#app [data-accept="%s"]' % acc)
    ok(abs(y0 - y1) < 0.5 and E("(i) => B().rows.find(r => r.id === i).state", acc) == "ready", "%s: with r1's box focused, a real click on %s's ✓ lands (moved %.1f px; %s)" % (tag, acc, y1 - y0, E("(i) => B().rows.find(r => r.id === i).state", acc)))
    real_click(pg, '#app [data-bled="r1"]'); W(150)
    sel = '#app tr[data-rid="%s"] td.ck input[type=checkbox]' % tick
    y0, y1 = real_click(pg, sel)
    ok(abs(y0 - y1) < 0.5 and E("(i) => B().sel.has(i)", tick), "%s: and on %s's tick box (moved %.1f px)" % (tag, tick, y1 - y0))
    clear(pg)
    # the keys' line, then a click in another line's box: one hint
    pg.focus('#app [data-bank-grid]'); pg.keyboard.press("ArrowDown"); pg.keyboard.press("ArrowDown"); W(200)
    kbr = E("() => { const t = document.querySelector('#app tr.kb-on'); return t && t.dataset.rid; }")
    ok(hints(pg) == [kbr], "%s: the keys on %s: its hint (%s)" % (tag, kbr, hints(pg)))
    real_click(pg, '#app [data-bled="r8"]'); W(200)
    ok(hints(pg) == ["r8"], "%s: then a click in r8's box: one hint, r8's (%s)" % (tag, hints(pg)))
    clear(pg)
    # focus on the line's date (not its ledger box): no hint
    if E("!!document.querySelector('#app tr[data-rid=r2] .bs-dt')"):
        pg.focus('#app tr[data-rid="r2"] .bs-dt'); W(150)
        ok(hints(pg) == [], "%s: focus on a line's date shows no hint (%s)" % (tag, hints(pg)))
        clear(pg)
    # the last line in view with a new ledger
    last = E("""() => { const w = document.querySelector('#app .bk-tablewrap').getBoundingClientRect(), f = document.querySelector('#app .bk-tablewrap tfoot'), bar = document.querySelector('.bs-bankbar');
      let lim = Math.min(innerHeight, w.bottom, f ? f.getBoundingClientRect().top : 1e9, bar && bar.offsetHeight ? bar.getBoundingClientRect().top : 1e9);
      const ids = [...document.querySelectorAll('#app tbody tr[data-rid]')].filter(t => t.querySelector('[data-nl-tag]')).filter(t => { const r = t.querySelector('[data-bled]').getBoundingClientRect(); return r.top >= w.top && r.bottom <= lim; }).map(t => t.dataset.rid);
      return ids[ids.length - 1]; }""")
    real_click(pg, '#app [data-bled="%s"]' % last); W(250)
    g = E("""(i) => { const c = document.querySelector('#app [data-nl-create="' + i + '"]').getBoundingClientRect(), h = document.querySelector('#app [data-nl-new="' + i + '"]').getBoundingClientRect(), b = document.querySelector('#app [data-bled="' + i + '"]').getBoundingClientRect(),
      f = document.querySelector('#app .bk-tablewrap tfoot'), ac = document.querySelector('#acBox'), a = ac && getComputedStyle(ac).display !== 'none' ? ac.getBoundingClientRect() : null;
      return {inWin: c.top >= 0 && c.bottom <= innerHeight, aboveFoot: !f || h.bottom <= f.getBoundingClientRect().top + 1, up: h.bottom <= b.top + 1, acOver: !!a && !(a.bottom <= h.top || a.top >= h.bottom)}; }""", last)
    ok(g["inWin"] and g["aboveFoot"] and not g["acOver"], "%s: the last line in view (%s): its hint %s the box, Create in the window, nothing over it (%s)" % (tag, last, "over" if g["up"] else "under", g))
    ok(E(CREATE_HIT, last) == "Create", "%s: and Create there is the thing under the pointer (%s)" % (tag, E(CREATE_HIT, last)))
    real_click(pg, '#app [data-nl-create="%s"]' % last); W(400)
    ok(E("!!document.querySelector('#app [data-nl-review]')"), "%s: a real click on it opens the review" % tag)
    if E("!!document.querySelector('#app [data-nl-review]')"): pg.click("#app .nl-panel [aria-label=Close]"); W(300)
    clear(pg)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx, pg = start(br)
    E, W = pg.evaluate, pg.wait_for_timeout
    print("1. idle, Comfortable")
    idle_checks(pg, "Comfortable", 45)
    ok(E("document.querySelector('[data-nl-tag=r0]').innerText.trim()") == "New", "the tag says New")
    ok(E("document.querySelector('[data-nl-tag=r0]').getAttribute('aria-label')") == "New ledger: Ramesh Kumar · Sundry Creditors", "the tag carries the whole suggestion for a screen reader")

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
    pg.focus('#app [data-bled="r3"]'); W(150)
    pg.hover('#app [data-nl-create="r3"]'); E("() => document.activeElement.blur()"); W(150)
    ok(E(SHOWN, '#app [data-nl-create="r3"]'), "the pointer on the hint keeps it while the box loses focus")
    pg.mouse.move(5, 5); W(150)
    ok(not E(SHOWN, '#app [data-nl-create="r3"]'), "and the pointer leaving hides it")

    print("3. the keyboard")
    pg.focus('#app [data-bled="r0"]'); W(150)
    seen = []
    for _ in range(60):
        pg.keyboard.press("Tab"); W(50)
        a = E("() => { const a = document.activeElement; return a && a.dataset ? (a.dataset.nlCreate || '') : ''; }")
        if a and a not in seen: seen.append(a)
        if len(seen) >= 3: break
    ok(seen[:1] == ["r0"], "Tab from the ledger box reaches the line's Create (%s)" % seen[:1])
    ok(len(seen) >= 3, "tabbing on reaches the next lines' Create too (%s)" % seen)
    E("() => document.activeElement.blur()"); W(100)
    pg.focus('#app [data-bled="r0"]'); W(100)
    for _ in range(6):
        if E("() => document.activeElement && document.activeElement.dataset.nlCreate === 'r0'"): break
        pg.keyboard.press("Tab"); W(60)
    pg.keyboard.press("Enter"); W(400)
    ok(E("!!document.querySelector('#app [data-nl-review]')"), "Enter on Create opens the review")
    if E("!!document.querySelector('#app [data-nl-review]')"): pg.click("#app .nl-panel [aria-label=Close]"); W(300)
    clear(pg)

    print("4. nothing moves")
    hs0 = heights(pg); moved = []
    for i in range(2, 9):
        b = E("(i) => { const r = document.querySelector('#app tr[data-rid=r' + i + ']').getBoundingClientRect(); return [r.left + 300, r.top + r.height / 2]; }", i)
        pg.mouse.move(b[0], b[1], steps=3); W(80)
        hs = heights(pg); moved += [k for k in hs if hs[k] != hs0.get(k, hs[k])]
    ok(not moved, "the pointer moving over the lines changes no line's height (%s)" % sorted(set(moved))[:5])
    work_checks(pg, "Comfortable", "r5", "r7")

    print("5. Compact")
    pg.click("#app [data-bank-density]"); W(400)
    if E("document.querySelector('#app [data-bank-density]').dataset.bankDensity") != "compact": pg.click("#app [data-bank-density]"); W(400)
    idle_checks(pg, "Compact", 32)
    work_checks(pg, "Compact", "r15", "r9")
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
    work_checks(pg, "New look", "r15", "r9")
    ctx.close()
    br.close()

print("errors: %s" % errors[:3])
if errors: fails.append("page errors")
print("FAILED: %d" % len(fails) if fails else "ALL PASSED")
raise SystemExit(1 if fails else 0)
