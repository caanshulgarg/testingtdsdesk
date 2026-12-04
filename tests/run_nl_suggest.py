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
     inside its box, as before), and with none it fits its box;
  5. the owner's second screenshot (04-Dec-2026, "why it is showing in rules.. I can not understand.. it is all confusing..
     too bulky also"): (a) the Rules tab shows the rules only (not the statement's row, its banners, the lines' tabs or
     the lines), and the tab underlined always matches what is shown: the rules closed elsewhere (another statement or
     client loaded, the lines' tab set again) puts the tab back on Lines to review; (b) Lines to review slimmer in the new
     look, every function kept: at 1440x900 at least 15 lines in view, no bar at the foot with nothing ticked, Confirm
     … suggestions in the statement's row beside Post (and it works; first beside the filters, which ran them off the page), no Rules button beside the Rules tab, Save
     and Settings under More, the client's name not repeated, the held-lines banner one line, the foot notes on one line;
     (c) amounts never cut ("28,00,000.…"); the classic look keeps its buttons and its bar.
TDSDESK_SHOTS=<dir> keeps screenshots. NLS_PORT (8647)."""
import os, re, json, threading, functools, http.server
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

def drag(pg, k, dx, key="bank"):
    """a real drag of a column's right edge (ListTable.jsx resize): the widths it keeps (the new look's under bank:nl)"""
    g = pg.locator('#app table.bk-table thead th[data-k="%s"] .lt-rz' % k).bounding_box()
    x, y = g["x"] + g["width"] / 2, g["y"] + g["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + dx / 2, y, steps=4); pg.mouse.move(x + dx, y, steps=4); pg.mouse.up(); pg.wait_for_timeout(500)
    return pg.evaluate("(k) => JSON.parse(localStorage.getItem('tdsdesk:colw:' + k) || 'null')", key)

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

# 5. the owner's second screenshot: held lines, an amount read from the balance, crores, 60 lines, two statements, rules
SETUP2 = SETUP.replace("Array.from({length: 36}", "Array.from({length: 60}").replace("render(); }", """S.bank.rows[4].balOk = false; S.bank.rows[9].balOk = false; S.bank.rows[2].repaired = true;
  S.bank.rows[3].debit = 2800000; S.bank.rows[5].credit = 50000000; S.bank.rows[5].debit = 0;
  S.bank.stmts.push({id: "s0", acctId: "a1", bank: "DEMO BANK", acct: "0001", from: "2026-09-01", to: "2026-09-30", opening: 1, closing: 500000});
  S.bank.rules = Array.from({length: 5}, (_, i) => ({id: "ru" + i, name: "Made-up rule " + i, text: "DEMO" + i, ledger: "Office Rent"}));
  render(); }""")
SLIM = r"""() => { const W = """ + WHERE + """; const w = document.querySelector('#app .bk-tablewrap'), head = document.querySelector('#app .bs-head');
  const vis = (e) => !!e && W(e) !== 'hidden' && W(e) !== 'none';
  let rows = 0, cut = [];
  if (w) { const th = w.querySelector('thead th'), tf = w.querySelector('tfoot td'), wr = w.getBoundingClientRect();
    const top = th ? th.getBoundingClientRect().bottom : wr.top, bot = Math.min(innerHeight, wr.bottom, tf ? tf.getBoundingClientRect().top : innerHeight);
    rows = [...w.querySelectorAll('tbody tr[data-rid]')].filter((tr) => { const r = tr.getBoundingClientRect(); return r.top >= top - 1 && r.bottom <= bot + 1; }).length;
    cut = [...w.querySelectorAll('tbody tr[data-rid] td.n, tfoot td.n')].filter((td) => td.scrollWidth > td.clientWidth + 1).map((td) => td.textContent).slice(0, 4); }
  const ca = document.querySelector('[data-nl-confirm-all]'), held = document.querySelector('#app [data-bank-held]'), go = document.querySelector('#app [data-old-posted-go]'), cnt = document.querySelector('#app [data-bank-totals] > b');
  const top = (e) => { if (!e) return false; const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!(a && (a === e || e.contains(a))); };
  return {rows, cut, sw: w && w.scrollWidth, cw: w && w.clientWidth, table: vis(w), bar: vis(document.querySelector('.bs-bankbar')),
    confirm: ca ? [W(ca), !!ca.closest(".bk-actions"), ca.textContent] : null, footConfirm: [...document.querySelectorAll('.bs-bankbar button')].some((x) => /Confirm all/.test(x.textContent)),
    rulesBtn: vis(head && head.querySelector('[data-bank-rules]')), saveBtn: vis(head && head.querySelector('.bk-actions > [data-bank-save]')),
    settingsBtn: !!head && [...head.querySelectorAll('.bk-actions > button')].some((x) => x.textContent === 'Settings' && vis(x)),
    menu: !!head && !!head.querySelector('.bk-menu-list [data-bank-save]') && !!head.querySelector('.bk-menu-list [data-bank-settings]'),
    client: vis(head && head.querySelector('[data-bank-client]')), held: held ? Math.round(held.getBoundingClientRect().height) : null, heldBtns: held ? [...held.querySelectorAll('button')].map((x) => W(x)) : [],
    heldWords: !!held && held.innerText.trim().length > 20 && W(held) === 'in' && [held, ...held.querySelectorAll('*')].every((e) => getComputedStyle(e).fontSize !== '0px'),  // any banner markup (bank-plus rewrites it)
    foot: go && cnt ? [top(go), Math.abs((go.getBoundingClientRect().top + go.getBoundingClientRect().bottom) / 2 - (cnt.getBoundingClientRect().top + cnt.getBoundingClientRect().bottom) / 2) < 5] : null,
    tab: [...document.querySelectorAll('[data-nl-banktab][aria-current=page]')].map((e) => e.dataset.nlBanktab), filter: B().filter,
    rules: vis([...document.querySelectorAll('#app section.pane h2')].find((h) => h.textContent === 'Rules')), stHead: vis(head), stTabs: vis(document.querySelector('#app .sbar-band')), back: vis(document.querySelector('[data-bank-rules-back]'))}; }"""

def check_slim(br):
    E = None
    for (w, h) in ((1440, 900), (1500, 940), (1366, 768)):
        ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); pg.evaluate(OPEN); pg.wait_for_timeout(600)
        pg.evaluate("() => window.FCNewLook.set(true)"); pg.wait_for_timeout(500)
        pg.evaluate(SETUP2); pg.wait_for_timeout(1200)
        E = pg.evaluate; t = "new look %dx%d, Lines to review" % (w, h)
        d = E(SLIM)
        if w == 1440: ok(d["rows"] >= 15, "%s: at least 15 lines in view (%d)" % (t, d["rows"]))
        else: print("  info %s: %d lines in view" % (t, d["rows"]))
        ok(d["sw"] <= d["cw"] + 1, "%s: no sideways scroll (%s of %s)" % (t, d["sw"], d["cw"]))
        ok(not d["cut"], "%s: no amount cut (%s)" % (t, d["cut"]))
        ok(not d["bar"] and not d["footConfirm"], "%s: no bar at the foot with nothing ticked (%s)" % (t, d["bar"]))
        ok(d["confirm"] and d["confirm"][0] == "in" and d["confirm"][1] and re.match(r"Confirm all \d+ suggestions$", d["confirm"][2]), "%s: Confirm all suggestions in the statement's row beside Post, in view (%s)" % (t, d["confirm"]))
        ok(not d["rulesBtn"] and not d["saveBtn"] and not d["settingsBtn"] and d["menu"], "%s: no Rules button (the tab is above), Save and Settings under More (%s)" % (t, [d["rulesBtn"], d["saveBtn"], d["settingsBtn"], d["menu"]]))
        ok(not d["client"], "%s: the client's name not repeated in the statement's row" % t)
        ok(d["heldWords"] and d["heldBtns"] and all(x == "in" for x in d["heldBtns"]), "%s: the held-lines banner: all its words and buttons shown, none hidden (%s)" % (t, d["heldBtns"]))
        ok(d["foot"] and all(d["foot"]), "%s: the foot notes on one line, Transactions in reach (%s)" % (t, d["foot"]))
        if w == 1500: shot(pg, "slim-lines-1500")
        if w == 1440:
            # a press of More shows Save now and Bank settings; Bank settings opens them
            pg.click("#app .bs-head .bk-menu > summary"); pg.wait_for_timeout(200)
            there = pg.locator("#app .bk-menu-list [data-bank-settings]").is_visible()
            ok(there, "%s: More: Bank settings" % t)
            if there:
                pg.click("#app .bk-menu-list [data-bank-settings]"); pg.wait_for_timeout(400)
                ok(E("() => !!B().showSettings"), "%s: Bank settings opens the settings" % t)
            E("() => { B().showSettings = false; document.querySelectorAll('#app details[open]').forEach((d) => { d.open = false; }); render(); }"); pg.wait_for_timeout(300)
            n0 = E("() => B().rows.filter((r) => r.state === 'suggested').length")
            if pg.locator("[data-nl-confirm-all]").count(): pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
            ok(n0 > 0 and E("() => B().rows.filter((r) => r.state === 'suggested').length") == 0, "%s: Confirm all suggestions confirms them (%d)" % (t, n0))
        if w == 1500:
            pg.click('[data-nl-banktab="rules"]'); pg.wait_for_timeout(600)
            d = E(SLIM)
            ok(d["tab"] == ["rules"] and d["rules"] and not d["table"] and not d["stHead"] and not d["stTabs"] and not d["back"] and not d["bar"],
               "Rules tab: the rules only, no statement row, lines' tabs, lines or Back (%s)" % {k: d[k] for k in ("tab", "rules", "table", "stHead", "stTabs", "back", "bar")})
            shot(pg, "slim-rules-1500")
            # the rules closed elsewhere (the lines' tab set again, as another statement or "Back" does)
            E("() => { bankTabGo('review'); }"); pg.wait_for_timeout(500)
            d = E(SLIM)
            ok(d["tab"] == ["lines"] and d["table"] and not d["rules"], "the rules closed elsewhere: the tab is Lines to review over the lines (%s, table %s)" % (d["tab"], d["table"]))
            # Rules, then another client's statement loaded (a fresh bank state): Lines to review over its lines
            pg.click('[data-nl-banktab="rules"]'); pg.wait_for_timeout(500)
            E(SETUP2); pg.wait_for_timeout(900)
            d = E(SLIM)
            ok(d["tab"] == ["lines"] and d["table"] and not d["rules"], "Rules, then another client's statement: Lines to review over the lines (%s, filter %s)" % (d["tab"], d["filter"]))
            # Rules, then back through the tabs: Lines to review, and Rules again
            pg.click('[data-nl-banktab="rules"]'); pg.wait_for_timeout(400); pg.click('[data-nl-banktab="lines"]'); pg.wait_for_timeout(400)
            d = E(SLIM); ok(d["tab"] == ["lines"] and d["table"] and d["filter"] == "review", "the tabs: Rules then Lines to review (%s, %s)" % (d["tab"], d["filter"]))
        ctx.close()
    # the classic look keeps its buttons and its bar
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1); pg = ctx.new_page()
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); pg.evaluate(OPEN); pg.wait_for_timeout(600)
    pg.evaluate("() => window.FCNewLook.set(false)"); pg.wait_for_timeout(500); pg.evaluate(SETUP2); pg.wait_for_timeout(1200)
    d = pg.evaluate(SLIM)
    ok(d["rulesBtn"] and d["saveBtn"] and d["settingsBtn"] and d["client"] and d["bar"] and d["footConfirm"] and not d["confirm"],
       "classic look: Rules, Save, Settings, the client's name and the bar with Confirm all suggestions as before (%s)" % [d[k] for k in ("rulesBtn", "saveBtn", "settingsBtn", "client", "bar", "footConfirm", "confirm")])
    shot(pg, "slim-classic-1440"); ctx.close()

# 6. the independent review of 14f783396 (H1, H2, M1, M2, M3 and the low ones)
SETUP3 = SETUP2.replace("S.bank.rows[3].debit = 2800000;", "S.bank.rows[3].debit = 990000000; S.bank.rows[3].balance = 999999999.99;")
PAGE = "() => document.scrollingElement.scrollWidth - innerWidth"
COLS = """() => { const r = (s) => { const e = document.querySelector('#app table.bk-table thead th' + s); return e ? Math.round(e.getBoundingClientRect().width) : 0; }; const w = document.querySelector('#app .bk-tablewrap');
  return {pt: r('.pt'), led: r('.lg'), bal: r('.bal'), wd: r('[data-k="wd"]'), cw: w.clientWidth, sw: w.scrollWidth}; }"""
CONF = "() => { const b = document.querySelector('[data-nl-confirm-all]'); return b ? [b.textContent, +b.dataset.n || 0] : null; }"
SUG = "() => B().rows.filter((r) => r.state === 'suggested').length"
def nl_page(br, w, h, colw=None, nlw=None, setup=None):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    if colw is not None: ctx.add_init_script("localStorage.setItem('tdsdesk:colw:bank', %s)" % json.dumps(json.dumps(colw)))
    if nlw is not None: ctx.add_init_script("localStorage.setItem('tdsdesk:colw:bank:nl', %s)" % json.dumps(json.dumps(nlw)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); pg.evaluate(OPEN); pg.wait_for_timeout(600)
    pg.evaluate("() => window.FCNewLook.set(true)"); pg.wait_for_timeout(500)
    pg.evaluate(setup or SETUP3); pg.wait_for_timeout(1200)
    return ctx, pg

def check_review2(br):
    # H1: the row of tabs and filters never makes the page scroll sideways, with filters on or not
    for w in (1024, 1280, 1366, 1400, 1440, 1500):
        ctx, pg = nl_page(br, w, 860); E = pg.evaluate
        if w >= 1366:
            c = E(COLS); ok(c["sw"] <= c["cw"] + 1 and c["pt"] >= 200, "H1/H2 %d: the table fits its box, Particulars %d px (%s)" % (w, c["pt"], c))
        for filt in (False, True):
            if filt:
                pg.fill("#app input.bs-search", "UPI"); pg.wait_for_timeout(600)
                E("() => { const c = document.querySelector('#app [data-chip]'); c && c.click(); }"); pg.wait_for_timeout(500)
            t = "H1 %d %s" % (w, "a search and a chip on" if filt else "no filter")
            ca = E("() => { const W = " + WHERE + "; const b = document.querySelector('[data-nl-confirm-all]'); return b ? W(b) : 'none'; }")
            chips = E("() => { const c = document.querySelector('#app .bs-chips'); return c ? Math.round(c.getBoundingClientRect().width) : 0; }")
            ok(E(PAGE) <= 1 and ca == "in" and chips >= 100, "%s: no sideways scroll of the page (%d px), Confirm in the window (%s), the quick chips %d px wide" % (t, E(PAGE), ca, chips))
            if w in (1366, 1500) and filt: shot(pg, "review-filtered-%d" % w)
        ctx.close()
    # H2: Particulars never collapses: real drags, wide kept widths (the classic look's or the new look's), 1280; the
    # classic look's widths never written; Reset column widths; at 1024 the table scrolls in its own box
    ctx, pg = nl_page(br, 1366, 768); E = pg.evaluate
    for i in range(2): drag(pg, "led", 150, "bank:nl")
    c = E(COLS); ok(c["pt"] >= 200 and c["sw"] <= c["cw"] + 1, "H2 1366, Ledger dragged +150 twice: Particulars %d px (>= 200), no sideways scroll (%s)" % (c["pt"], c))
    ok(E("() => localStorage.getItem('tdsdesk:colw:bank')") is None, "H2: the classic look's kept widths untouched by the new look's drags")
    shot(pg, "review-dragged-1366")
    pg.click("#app .bs-head .bk-menu > summary"); pg.wait_for_timeout(200)
    if pg.locator("#app .bk-menu-list [data-bank-colreset]").count(): pg.click("#app .bk-menu-list [data-bank-colreset]"); pg.wait_for_timeout(500)
    c = E(COLS); ok(195 <= c["led"] <= 205 and c["pt"] >= 200, "H2: More › Reset column widths: the Ledger column back to 200 px (%s)" % c)
    ctx.close()
    for (w, h, colw, nlw, floor, t) in ((1366, 768, {"pick": 30, "date": 110, "narr": 96, "wd": 124, "dep": 124, "bal": 120, "st": 102, "led": 420, "vt": 92, "ac": 104}, None, 200, "classic look's widths, Ledger 420"),
                                        (1366, 768, None, {"led": 420, "vt": 200, "_": 1}, 200, "the new look's widths, Ledger 420"),
                                        (1500, 940, None, {"led": 600, "_": 1}, 200, "the new look's widths, Ledger 600"),
                                        (1280, 800, None, {"led": 420, "_": 1}, 160, "the new look's widths, Ledger 420")):
        ctx, pg = nl_page(br, w, h, colw=colw, nlw=nlw); E = pg.evaluate
        c = E(COLS)
        acts = E(LOOK, "#app tbody tr[data-rid]:is([data-rid=r0],[data-rid=r1]) :is([data-bled], [data-vt], td.ac button)")
        ok(c["pt"] >= floor and c["sw"] <= c["cw"] + 1 and not bad(acts), "H2 %d, %s: Particulars %d px (>= %d), the ledger, type and actions in view (%s, %s)" % (w, t, c["pt"], floor, c, bad(acts)[:3]))
        ctx.close()
    ctx, pg = nl_page(br, 1024, 768); E = pg.evaluate
    c = E(COLS)
    E("() => { const w = document.querySelector('#app .bk-tablewrap'); w.scrollLeft = w.scrollWidth; }"); pg.wait_for_timeout(300)
    acts = E(LOOK, "#app tbody tr[data-rid]:is([data-rid=r0],[data-rid=r1]) :is([data-bled], td.ac button)")
    ok(E(PAGE) <= 1 and c["pt"] >= 120 and not bad(acts), "H2 1024: the page does not scroll sideways, the table scrolls in its own box (%s), the ledger and actions reachable (%s)" % (c, bad(acts)[:3]))
    ctx.close()
    # M2: amounts never cut, even under kept widths narrower than they need
    for nlw in (None, {"wd": 70, "dep": 70, "bal": 70, "_": 1}):
        ctx, pg = nl_page(br, 1366, 768, nlw=nlw); E = pg.evaluate
        d = E(SLIM); c = E(COLS)
        ok(not d["cut"], "M2 1366%s: 9,99,99,99,999.99-sized amounts and the totals not cut (%s), Balance %d px (as wide as the amounts need)" % (" (kept widths of 70 px)" if nlw else "", d["cut"], c["bal"]))
        # M3: the foot's note in its own cell, wholly in view
        f = E("() => { const W = " + WHERE + "; const g = document.querySelector('#app tfoot td.lt-end [data-old-posted-go]'); return g ? W(g) : 'none'; }")
        ok(f == "in", "M3 1366%s: 'Posted entries older than 24 hours are in Transactions' in its own cell of the totals line, in view (%s)" % (" (kept widths)" if nlw else "", f))
        ctx.close()
    # M1: Confirm counts exactly what it confirms; the lines shown when limited; only on To review; Undo stays
    for case in ("plain", "search", "range", "column", "done"):
        ctx, pg = nl_page(br, 1440, 900); E = pg.evaluate
        if case == "search": pg.fill("#app input.bs-search", "RAMESH"); pg.wait_for_timeout(800)
        if case == "range": E("() => { B().from = '2026-10-01'; B().to = '2026-10-05'; render(); }"); pg.wait_for_timeout(500)
        if case == "column": E("() => { B().sugOnly = false; B().chips = ['UPI']; render(); }"); pg.wait_for_timeout(500)
        if case == "done": E("() => bankTabGo('done')"); pg.wait_for_timeout(500)
        cf = E(CONF)
        if case == "done":
            ok(cf is None, "M1 Posted tab: no Confirm button (%s)" % cf); ctx.close(); continue
        shown = E("() => [...document.querySelectorAll('#app tbody tr[data-rid]')].map((tr) => tr.dataset.rid)")
        want = E("(ids) => B().rows.filter((r) => ids.includes(r.id) && r.state === 'suggested' && exactLedger(r.ledger)).length", shown)
        n0 = E(SUG)
        if cf: pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
        done = n0 - E(SUG)
        label_ok = bool(cf) and (cf[0] == "Confirm all %d suggestions" % cf[1]) if case == "plain" else bool(cf) and (cf[0] == "Confirm %d matching" % cf[1])
        ok(cf and label_ok and cf[1] == done == want, "M1 %s: the label (%s) counts what the press confirms (%d), the suggested lines shown with a ledger Tally has (%d)" % (case, cf and cf[0], done, want))
        if case == "plain" and cf:
            pg.wait_for_timeout(10500); pg.click("#app input.bs-search"); pg.wait_for_timeout(300)
            u = E("() => { const s = document.querySelector('.bs-bankbar .bk-snack'); return s ? s.textContent : null; }")
            ok(bool(u) and "confirmed" in u, "M1: after 10 s and a click elsewhere the Undo is still there (%s)" % u)
            pg.click(".bs-bankbar .bk-snack button:has-text('Undo')"); pg.wait_for_timeout(400)
            ok(E(SUG) == n0, "M1: Undo brings the suggestions back (%d)" % E(SUG))
        ctx.close()
    # classic: the bar's Confirm counts what it confirms (it took every line's, the dates shown not counted alike)
    ctx = br.new_context(viewport={"width": 1440, "height": 900}); pg = ctx.new_page(); E = pg.evaluate
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); E(OPEN); pg.wait_for_timeout(600); E("() => window.FCNewLook.set(false)"); pg.wait_for_timeout(400); E(SETUP3); pg.wait_for_timeout(1200)
    E("() => { B().from = '2026-10-01'; B().to = '2026-10-05'; render(); }"); pg.wait_for_timeout(500)
    b = pg.locator(".bs-bankbar button", has_text="Confirm all suggestions"); lbl = b.first.text_content(); n0 = E(SUG); b.first.click(); pg.wait_for_timeout(500)
    m = re.search(r"\((\d+)\)", lbl or "")
    ok(m and int(m.group(1)) == n0 - E(SUG), "classic, dates set: Confirm all suggestions (%s) confirms that many (%d)" % (lbl, n0 - E(SUG)))
    ctx.close()
    # low: Rules with no statement open shows the rules; a phone's Rules shows the rules only; the ledger's Change whole
    ctx, pg = nl_page(br, 1500, 940); E = pg.evaluate
    E("() => { B().cur = null; S.nlBankTab = 'stmts'; render(); }"); pg.wait_for_timeout(500)
    if pg.locator('[data-nl-banktab="rules"]:not([disabled])').count(): pg.click('[data-nl-banktab="rules"]'); pg.wait_for_timeout(500)
    d = E(SLIM); ok(d["tab"] == ["rules"] and d["rules"], "Rules with no statement open: the rules list, Rules underlined (%s, %s)" % (d["tab"], d["rules"]))
    ctx.close()
    ctx, pg = nl_page(br, 1366, 768); E = pg.evaluate
    ch = E("() => { const W = " + WHERE + "; const l = [...document.querySelectorAll('#app .bs-head .bk-ledline button, #app .bs-head .bk-ledline .linkbtn')].find((x) => /Change/.test(x.textContent)); return l ? [W(l), l.scrollWidth <= l.clientWidth + 1] : null; }")
    ok(ch is None or (ch[0] == "in" and ch[1]), "1366: the ledger's Change link whole (%s)" % ch)
    ctx.close()
    ctx, pg = nl_page(br, 390, 844); E = pg.evaluate
    pg.click('[data-nl-banktab="rules"]'); pg.wait_for_timeout(600)
    d = E(SLIM); ok(d["tab"] == ["rules"] and d["rules"] and not d["stHead"] and not d["stTabs"], "phone: Rules shows the rules only (%s)" % {k: d[k] for k in ("tab", "rules", "stHead", "stTabs")})
    pg.click('[data-nl-banktab="lines"]'); pg.wait_for_timeout(600)
    E("() => window.scrollTo(0, document.scrollingElement.scrollHeight)"); pg.wait_for_timeout(400)
    ca = E("() => { const W = " + WHERE + "; const b = document.querySelector('[data-nl-confirm-all]'); if (!b) return 'none'; const r = b.getBoundingClientRect(), a = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return W(b) + (a && b.contains(a) ? ' top' : ' covered'); }")
    ok(ca == "in top", "phone: scrolled down, Confirm … suggestions still in reach (%s)" % ca)
    shot(pg, "review-phone"); ctx.close()

# 7. the second review of 104d7af73 (H1 phones, H2 ticked lines, M1-M5, low)
CARD = r"""() => { const t = document.querySelector('#app table.bk-table'); const cs = [...t.querySelectorAll('tbody tr[data-rid]')].slice(0, 4);
  const out = cs.flatMap((tr) => [...tr.querySelectorAll('[data-bled], [data-accept], [data-vt], td.ac button')].map((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1) ? tr.dataset.rid + ':' + Math.round(r.left) + '..' + Math.round(r.right) : null; })).filter(Boolean);
  return {page: document.scrollingElement.scrollWidth - innerWidth, inline: t.style.width || '', cards: t.classList.contains('cards'), out}; }"""
def check_review3(br):
    # H1: phones: cards, no widths, nothing past the window
    for w in (390, 600):
        ctx = br.new_context(viewport={"width": w, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); pg.evaluate(OPEN); pg.wait_for_timeout(600)
        pg.evaluate("() => window.FCNewLook.set(true)"); pg.wait_for_timeout(500); pg.evaluate(SETUP); pg.wait_for_timeout(1500)
        d = pg.evaluate(CARD)
        ok(d["cards"] and d["page"] <= 1 and not d["inline"] and not d["out"], "H1 phone %d: cards, no width set, no sideways scroll, every control of a card in the window (%s)" % (w, d))
        if w == 390: shot(pg, "r3-phone-390")
        ctx.close()
    # H2: lines ticked: no header Confirm; the bar's Confirm clears the ticks and shows Undo; the header's too
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    for rid in ("r0", "r3"): pg.click('#app tr[data-rid="%s"] td.ck input' % rid); pg.wait_for_timeout(200)
    ok(E(CONF) is None, "H2: lines ticked: no 'Confirm all' in the header (%s)" % E(CONF))
    shot(pg, "r3-ticked-1500")
    pg.locator(".bs-bankbar button", has_text="Confirm").first.click(); pg.wait_for_timeout(500)
    u = E("() => { const s = document.querySelector('.bs-bankbar .bk-snack'); return s ? s.textContent : null; }")
    ok(E("() => B().sel.size") == 0 and u and "Undo" in u, "H2: the bar's Confirm: the ticks cleared, Undo shown (%s)" % u)
    E("() => bankAct('bankUndoOk')"); pg.wait_for_timeout(300)
    pg.click('#app tr[data-rid="r9"] td.ck input'); pg.wait_for_timeout(200); E("() => { B().sel.clear(); render(); }"); pg.wait_for_timeout(300)
    pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
    u = E("() => { const s = document.querySelector('.bs-bankbar .bk-snack'); return s ? s.textContent : null; }")
    ok(u and "Undo" in u, "H2: the header's Confirm shows Undo (%s)" % u)
    ctx.close()
    # M5: money columns as wide as the statement's amounts: Particulars gets the room back; the ledger's line has a title
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    c = E(COLS); ok(c["pt"] >= 280 and c["wd"] <= 120 and not E(SLIM)["cut"], "M5 1500, ordinary amounts: Particulars %d px, Withdrawal %d px, no amount cut (%s)" % (c["pt"], c["wd"], c))
    shot(pg, "r3-plain-1500")
    t = E("() => { const e = document.querySelector('#app .bs-head .bk-ledline span[title]'); return e ? e.title : null; }")
    ok(t and t.startswith("Tally ledger: "), "M5: the header's ledger line has its words as a title (%s)" % t)
    # M1: a drag keeps what was seen at its end
    g = pg.locator('#app table.bk-table thead th[data-k="led"] .lt-rz').bounding_box(); x, y = g["x"] + g["width"] / 2, g["y"] + g["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 100, y, steps=4); pg.mouse.move(x + 200, y, steps=4); pg.wait_for_timeout(100)
    during = E("() => Math.round(document.querySelector('#app thead th[data-k=\"led\"]').getBoundingClientRect().width)")
    pg.mouse.up(); pg.wait_for_timeout(600)
    after = E(COLS)
    ok(abs(after["led"] - during) <= 2 and after["pt"] >= 200 and after["sw"] <= after["cw"] + 1, "M1: Ledger dragged: %d px at the end of the drag, %d px drawn after it (Particulars %d)" % (during, after["led"], after["pt"]))
    shot(pg, "r3-dragged-1500")
    # M3: the line's details open: the hidden columns count for nothing, the table fits its box
    E("() => { const b = B(); b.drawer = 'r1'; render(); }"); pg.wait_for_timeout(800)
    c = E(COLS); ok(c["sw"] <= c["cw"] + 1 and c["pt"] >= 120, "M3 1500, the line's details open: the table fits its box (%s)" % c)
    ctx.close()
    # M2: a live resize 1500 -> 1280: the floor for the narrower box at once
    ctx, pg = nl_page(br, 1500, 940); E = pg.evaluate
    pg.set_viewport_size({"width": 1280, "height": 800}); pg.wait_for_timeout(800)
    c = E(COLS); acts = E(LOOK, "#app tbody tr[data-rid]:is([data-rid=r0],[data-rid=r1]) :is([data-bled], [data-vt], td.ac button)")
    ok(c["sw"] <= c["cw"] + 1 and c["pt"] >= 160 and not bad(acts), "M2 live resize 1500 -> 1280: fits its box, Particulars %d, controls in view (%s, %s)" % (c["pt"], c, bad(acts)[:2]))
    ctx.close()
    # M4: small windows (and browser zoom): ordinary amounts fit with no sideways scroll at 1,100 px and more; narrower, the
    # box scrolls with the ledger, type and actions kept in view
    for w in (1100, 1200, 1240, 1000):
        ctx, pg = nl_page(br, w, 760, setup=SETUP); E = pg.evaluate
        c = E(COLS); acts = E(LOOK, "#app tbody tr[data-rid]:is([data-rid=r0],[data-rid=r1]) :is([data-bled], [data-accept], [data-vt], td.ac button)")
        fits = c["sw"] <= c["cw"] + 1
        ok((fits or w < 1100) and not bad(acts) and E(PAGE) <= 1, "M4 %d: %s, the ledger, its ✓, type and actions in view (%s, %s)" % (w, "no sideways scroll in the box" if fits else "the box scrolls", c, bad(acts)[:2]))
        if w == 1100:
            tight = E("() => { const t = document.querySelector('#app table.bk-table'); const d = document.querySelector('#app td.dt .dt-s'); return [t.classList.contains('lt-tight'), d ? getComputedStyle(d).display : null]; }")
            print("  info M4 1100: tight %s" % tight)
            shot(pg, "r3-1100")
        ctx.close()
    # low: Lines to review with no statement open offers the statements
    ctx, pg = nl_page(br, 1500, 940); E = pg.evaluate
    E("() => { B().cur = null; S.nlBankTab = 'lines'; render(); }"); pg.wait_for_timeout(500)
    t = E("() => { const c = document.querySelector('[data-nl-choose-stmt]'); return c ? [c.innerText.slice(0, 40), c.querySelectorAll('option').length] : null; }")
    ok(t and t[0].startswith("Choose a statement") and t[1] == 3, "no statement open, Lines to review: 'Choose a statement' with the statements (%s)" % t)
    ctx.close()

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
        kept = drag(pg, "led", 60, "bank:nl")
        ok(bool(kept) and kept.get("led", 0) >= 250 and "narr" not in kept, "new look %d: the drag kept the Ledger column wider, apart from the classic look's widths, never Particulars' (%s)" % (w, kept))
        ok(pg.evaluate("() => localStorage.getItem('tdsdesk:colw:bank')") is None, "new look %d: the classic look's widths are not written" % w)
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
    check_slim(br)
    check_review2(br)
    check_review3(br)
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
