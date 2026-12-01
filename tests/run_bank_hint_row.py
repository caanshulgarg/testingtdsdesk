"""python3 run_bank_hint_row.py - the bank page's "New ledger: ... Create" hint only on the line being worked on
(next-bank-hint-row; the owner, 01-Dec-2026: lines of about 40 px, 10 / 14 of them at 1440x900, where the hint under the
ledger box made every line with no ledger about 70 px). Offline, a made-up statement (no real client):
  1. idle (Comfortable, 1440x900): no hint shown, each line with a new ledger shows the quiet "New" tag on its one line,
     and the lines are about 40 px (45 at most);
  2. a line's ledger box focused: that line's hint shows with its Create, no other line's, and the ledger list opens under
     the hint, not over it; Create opens the review for
     that line; focus elsewhere hides it again; the pointer on the hint keeps it while a click lands (a browser where a
     click does not move focus);
  3. Tab from the ledger box reaches the line's Create, and tabbing on goes through the next lines' Create too;
  4. the pointer moving over the lines changes no line's height; typing in one line moves the line under the pointer by
     no more than that one line's growth, and no other line changes height;
  5. Compact: idle lines of 32 px at most, the hint on focus only;
  6. a phone (390 px): the card keeps the hint and its Create, no tag, no sideways scroll;
  7. the new look the same way: the tag on idle lines of 28 px, the focused line's hint in full with its Create (beside
     the box it was cut to "New ...", Create out of reach).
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
      narr, dec: decodeNarr(narr, "DEMO HINT TRADERS"), ledger: i % 10 === 9 ? "Office Rent" : "", state: i % 10 === 9 ? "ready" : "attention", balOk: true, why: []}; });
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
    L = pg.evaluate(LINES)
    new = [x for x in L if x["hasTag"]]
    ok(len(new) >= 30, "%s: lines offered a new ledger (%d of %d)" % (tag, len(new), len(L)))
    ok(not any(x["hint"] for x in L), "%s: idle, no line shows the hint (%s)" % (tag, [x["id"] for x in L if x["hint"]][:5]))
    ok(all(x["tag"] and x["tagInLine"] for x in new), "%s: each of them shows the quiet tag on the box's line (%s)" % (tag, [x["id"] for x in new if not (x["tag"] and x["tagInLine"])][:5]))
    m = med([x["h"] for x in L]); mx = max(x["h"] for x in L)
    ok(mx <= hmax, "%s: lines of %d px (median), %d at most (wanted <= %d)" % (tag, m, mx, hmax))
    return L

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx, pg = start(br)
    E, W = pg.evaluate, pg.wait_for_timeout
    print("1. idle, Comfortable")
    L0 = idle_checks(pg, "Comfortable", 45)
    ok(E("document.querySelector('[data-nl-tag=r0]').innerText.trim()") == "New", "the tag says New")

    print("2. the ledger box focused")
    pg.focus('#app [data-bled="r0"]'); W(250)
    L = E(LINES)
    ok([x["id"] for x in L if x["hint"]] == ["r0"], "only the focused line shows the hint (%s)" % [x["id"] for x in L if x["hint"]])
    ok(not next(x for x in L if x["id"] == "r0")["tag"], "and its tag gives way to it")
    hint = E("document.querySelector('[data-nl-new=r0]').innerText.replace(/\\s+/g, ' ').trim()")
    ok(hint.startswith("New ledger: Ramesh Kumar") and hint.endswith("Create"), "the hint's words as before (%s)" % hint)
    ok(E(SHOWN, '#app [data-nl-create="r0"]'), "its Create shows")
    top = E("() => { const b = document.querySelector('#app [data-nl-create=r0]').getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e && e.closest('[data-nl-create]') ? 'Create' : (e ? e.className || e.tagName : ''); }")
    ok(top == "Create" and E("!!document.querySelector('#acBox') && getComputedStyle(document.querySelector('#acBox')).display !== 'none'"), "the ledger list is open, under the hint: nothing covers Create (%s)" % top)
    pg.click('#app [data-nl-create="r0"]'); W(400)
    names = E("() => [...document.querySelectorAll('#app [data-nl-line] [data-nl-name]')].map(x => x.value)")
    ok(E("!!document.querySelector('#app [data-nl-review]')") and names == ["Ramesh Kumar"], "Create opens the review for that line (%s)" % names)
    pg.click("#app .nl-panel [aria-label=Close]"); W(300)
    ok(not E("!!document.querySelector('#app [data-nl-review]')"), "the review closes")
    pg.focus('#app [data-bled="r1"]'); W(150)
    E("() => document.activeElement.blur()"); pg.mouse.move(5, 5); W(200)
    L = E(LINES)
    ok(not any(x["hint"] for x in L) and max(x["h"] for x in L) <= 45, "focus moved away: no hint, the lines short again (%d px)" % max(x["h"] for x in L))
    # a click that does not move focus (Safari's buttons): the pointer on the hint keeps it until the click lands
    pg.focus('#app [data-bled="r3"]'); W(150)
    pg.hover('#app [data-nl-create="r3"]'); E("() => document.activeElement.blur()"); W(150)
    ok(E(SHOWN, '#app [data-nl-create="r3"]'), "the pointer on the hint keeps it while the box loses focus")
    pg.mouse.move(5, 5); W(150)
    ok(not E(SHOWN, '#app [data-nl-create="r3"]'), "and the pointer leaving hides it")

    print("3. the keyboard")
    pg.focus('#app [data-bled="r0"]'); W(150)
    seen = []
    for _ in range(40):
        pg.keyboard.press("Tab"); W(60)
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
    E("() => document.activeElement && document.activeElement.blur()"); pg.mouse.move(5, 5); W(200)

    print("4. no jumping")
    hs0 = {x["id"]: x["h"] for x in E(LINES)}
    moved = []
    for i in range(2, 9):
        b = E("(i) => { const r = document.querySelector('#app tr[data-rid=r' + i + ']').getBoundingClientRect(); return [r.left + 300, r.top + r.height / 2]; }", i)
        pg.mouse.move(b[0], b[1], steps=3); W(80)
        hs = {x["id"]: x["h"] for x in E(LINES)}
        moved += [k for k in hs if abs(hs[k] - hs0.get(k, hs[k])) > 0.5]
    ok(not moved, "the pointer moving over the lines changes no line's height (%s)" % sorted(set(moved))[:5])
    pt = E("() => { const r = document.querySelector('#app tr[data-rid=r6]').getBoundingClientRect(); return [r.left + 300, r.top + r.height / 2]; }")
    pg.mouse.move(pt[0], pt[1]); W(100)
    before = {x["id"]: x for x in E(LINES)}
    pg.focus('#app [data-bled="r2"]'); pg.keyboard.type("ra", delay=40); W(300)
    after = {x["id"]: x for x in E(LINES)}
    grow = after["r2"]["h"] - before["r2"]["h"]
    shift = after["r6"]["top"] - before["r6"]["top"]
    under = E("(pt) => { const e = document.elementFromPoint(pt[0], pt[1]); const tr = e && e.closest('tr[data-rid]'); return tr && tr.dataset.rid; }", pt)
    ok(abs(shift - grow) <= 1 and shift <= grow + 1, "typing in one line moves the lines under it by that line's growth only (%d px, the line grew %d)" % (shift, grow))
    others = [k for k in before if k != "r2" and k in after and abs(after[k]["h"] - before[k]["h"]) > 0.5]
    ok(not others, "no other line changes height (%s)" % others[:5])
    ok(grow <= before["r2"]["h"], "the line grows by at most one line (%d px); under the pointer: %s" % (grow, under))
    pg.keyboard.press("Escape"); E("() => { const a = document.activeElement; if (a && a.dataset && a.dataset.bled) { a.value = ''; } a && a.blur && a.blur(); }"); W(200)

    print("5. Compact")
    pg.mouse.move(5, 5)
    pg.click("#app [data-bank-density]"); W(400)
    if E("document.querySelector('#app [data-bank-density]').dataset.bankDensity") != "compact": pg.click("#app [data-bank-density]"); W(400)
    idle_checks(pg, "Compact", 32)
    pg.focus('#app [data-bled="r4"]'); W(200)
    L = E(LINES)
    ok([x["id"] for x in L if x["hint"]] == ["r4"] and E(SHOWN, '#app [data-nl-create="r4"]'), "Compact: the focused line's hint and Create show (%s)" % [x["id"] for x in L if x["hint"]])
    E("() => document.activeElement.blur()"); W(100)
    pg.click("#app [data-bank-density]"); W(300)
    ctx.close()

    print("6. a phone")
    ctx, pg = start(br, 390, 844)
    E, W = pg.evaluate, pg.wait_for_timeout
    ok(E("document.scrollingElement.scrollWidth <= innerWidth + 1"), "no sideways scroll (%d)" % E("document.scrollingElement.scrollWidth"))
    ok(E(SHOWN, '#app [data-nl-create="r0"]') and not E(SHOWN, '#app [data-nl-tag="r0"]'), "the card keeps the hint and its Create; no tag")
    ctx.close()

    print("7. the new look")
    ctx, pg = start(br, newlook=True)
    E, W = pg.evaluate, pg.wait_for_timeout
    ok(E("document.documentElement.classList.contains('nl')"), "the new look is on")
    idle_checks(pg, "New look", 32)
    pg.focus('#app [data-bled="r0"]'); W(250)
    L = E(LINES)
    hint = E("document.querySelector('[data-nl-new=r0]').innerText.replace(/\\s+/g, ' ').trim()")
    ok([x["id"] for x in L if x["hint"]] == ["r0"] and hint.startswith("New ledger: Ramesh Kumar") and hint.endswith("Create"), "New look: the focused line shows the hint in full (%s)" % hint)
    top = E("() => { const b = document.querySelector('#app [data-nl-create=r0]').getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return e && e.closest('[data-nl-create]') ? 'Create' : (e ? e.className || e.tagName : ''); }")
    ok(top == "Create", "New look: its Create in view and in reach (%s)" % top)
    pg.click('#app [data-nl-create="r0"]'); W(400)
    ok(E("!!document.querySelector('#app [data-nl-review]')"), "New look: Create opens the review")
    ctx.close()
    br.close()

print("errors: %s" % errors[:3])
if errors: fails.append("page errors")
print("FAILED: %d" % len(fails) if fails else "ALL PASSED")
raise SystemExit(1 if fails else 0)
