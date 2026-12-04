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
  8. the third review (5958d9b81): the date drawn once and whole in the classic look and on phones; compact mode asserted;
     a Ledger dragged wide in a wide window never covers the frozen columns in a small one; Group by party fits its box;
     the header's Confirm marks lines as the person's (a rule run leaves them); a focus view confirms only its lines; a
     question drawn in the new look's quiet bar shows; one suggestion's words; the Undo bar only on the lines' tab; Undo
     ticks again; Bank settings by keyboard; no statements: Statements underlined.
  9. the fourth review (c6b249d27): the compact table's New-ledger hint shows the name; its headings whole (Status a dot,
     named); a drag stays inside the box while it goes on; the status dot announced; the header Confirm acts on the lines
     as they are at the press (a colleague's change in) and says the true count; Undo reaches a ledger typed in the same
     press; Confirm 16 px or more from Post; Undo puts back who decided; the classic bar says 'in these dates'.
 10. the fifth review (fb6803ec1): at least 60 px of the New-ledger name can really be seen (cut by every box) at 768 and
     820 px, with the menu open, with a Ledger kept wide; never over the frozen columns, over Particulars only when short of
     room (the line's details open too); the compact sort arrows seen; a drag on a compact column drawn as a fresh page;
     a press that never became a click chains no Undo; the classic bar says 'matching' with a column filter; Undo of
     Confirm puts splits and the TDS ledger back exactly.
 11. the sixth review (a98eb0c76): the header Confirm in a filtered view acts only on the lines that match it at the press
     with the ledger shown (a line's ledger changed in place, the redraw not yet made); the classic look's New-ledger hint
     as on the base (scrolled sideways, the line's details open).
TDSDESK_SHOTS=<dir> keeps screenshots. NLS_PORT (8647). NLS_ONLY=4 runs section 8 alone, NLS_ONLY=5 section 9, NLS_ONLY=6 section 10,
NLS_ONLY=7 section 11, NLS_ONLY=main all but sections 9, 10 and 11 (in three parts: NLS_ONLY=a sections 1 to 4, NLS_ONLY=b
sections 5 to 7, NLS_ONLY=4; tests/ci/tests.txt runs a, b, 4, 5, 6 and 7 apart, each inside its time limit)."""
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
    # (fourth review L12: worded 'Confirm N in these dates' since)
    b = pg.locator(".bs-bankbar button", has_text="in these dates"); lbl = b.first.text_content(); n0 = E(SUG); b.first.click(); pg.wait_for_timeout(500)
    m = re.search(r"Confirm (\d+) in these dates", lbl or "")
    ok(m and int(m.group(1)) == n0 - E(SUG), "classic, dates set: the bar's Confirm (%s) confirms that many (%d)" % (lbl, n0 - E(SUG)))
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
    c = E(COLS); ok(c["pt"] >= 280 and c["wd"] <= 124 and not E(SLIM)["cut"], "M5 1500, ordinary amounts: Particulars %d px, Withdrawal %d px, no amount cut (%s)" % (c["pt"], c["wd"], c))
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

# 8. the third review of 5958d9b81 (layout 1-3, actions 4-6, the low ones)
DATE = r"""() => { const bs = [...document.querySelectorAll('#app table.bk-table tbody tr[data-rid] .bs-dt')].slice(0, 6);
  return bs.map((b) => { const td = b.closest('td'), r = B().rows.find((x) => x.id === b.closest('tr').dataset.rid);
    return {text: b.innerText.trim(), want: shortDate(r.date), cut: b.scrollWidth > b.clientWidth + 1 || (td.scrollWidth > td.clientWidth + 1 && !td.closest('.cards')),
      vt: ((b.closest('tr').querySelector('td.vt') || {}).innerText || '').trim()}; }).filter((x) => x.text); }"""   # (a card not drawn yet, content-visibility, has no innerText)
HCUT = r"""(sel) => [...document.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); let L = 0, R = innerWidth;
  for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const s = getComputedStyle(p); if (/(hidden|auto|scroll|clip)/.test(s.overflowX)) { const q = p.getBoundingClientRect(); L = Math.max(L, q.left); R = Math.min(R, q.right); } }
  return r.width && (r.left < L - 1 || r.right > R + 1) ? (e.getAttribute('aria-label') || e.textContent).slice(0, 24) + ' ' + Math.round(r.left) + '..' + Math.round(r.right) + ' of ' + Math.round(L) + '..' + Math.round(R) : null; }).filter(Boolean)"""
HIT = r"""(rid) => { const tr = document.querySelector('#app tr[data-rid="' + rid + '"]'); window.scrollBy(0, tr.getBoundingClientRect().top - 200); const at = (e) => { if (!e) return 'none'; const r = e.getBoundingClientRect(), a = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return a && (a === e || e.contains(a)) ? 'ok' : (a ? a.tagName + '.' + a.className : 'nothing'); };
  const lg = tr.querySelector('td.lg').getBoundingClientRect(), fz = [...tr.querySelectorAll('td[data-frz]')].map((t) => t.getBoundingClientRect().right);
  return {tick: at(tr.querySelector('td.ck input')), date: at(tr.querySelector('.bs-dt')), over: Math.max(...fz) > lg.left + 1, fz: Math.round(Math.max(...fz)), lg: Math.round(lg.left),
    cls: document.querySelector('#app table.bk-table').className}; }"""
def classic_page(br, w, h, setup=None, mobile=False):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if mobile else 1, is_mobile=mobile, has_touch=mobile)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); pg.evaluate(OPEN); pg.wait_for_timeout(600)
    pg.evaluate("() => window.FCNewLook.set(false)"); pg.wait_for_timeout(500); pg.evaluate(setup or SETUP); pg.wait_for_timeout(1200)
    return ctx, pg

def check_review4(br):
    # 1/7: the date drawn once, whole: the classic look at 1366, 1440 and 1500 (with classic widths kept too) and a phone in
    # both looks; the new look's card shows no letters beside its Type box
    for (w, h, look, colw) in ((1366, 768, "classic", None), (1440, 900, "classic", None), (1500, 940, "classic", None), (1366, 768, "classic", {"pick": 30, "date": 110, "narr": 420, "wd": 100, "dep": 100, "bal": 104, "st": 102, "led": 200, "vt": 92, "ac": 104}),
                               (1500, 940, "new", None), (1150, 800, "new", None), (1200, 800, "new", None), (390, 844, "classic", None), (390, 844, "new", None)):
        mob = w < 600
        if look == "classic":
            if colw: ctx, pg = start(br, w, h, False, colw=colw)
            else: ctx, pg = classic_page(br, w, h, mobile=mob)
        else:
            if mob:
                ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, is_mobile=True, has_touch=True); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
                pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2200); pg.evaluate(OPEN); pg.wait_for_timeout(600)
                pg.evaluate("() => window.FCNewLook.set(true)"); pg.wait_for_timeout(500); pg.evaluate(SETUP); pg.wait_for_timeout(1500)
            else: ctx, pg = nl_page(br, w, h, setup=SETUP)
        d = pg.evaluate(DATE)
        t = "R4-1 %s %d%s" % (look, w, " (classic widths kept)" if colw else "")
        ok(len(d) >= 2 and all(x["text"] == x["want"] and not x["cut"] for x in d), "%s: each line's date drawn once and whole (%s)" % (t, [x["text"] for x in d[:2]] if d else d))
        if mob and look == "new":
            ok(d and not any(re.match(r"(Pmt|Rct|Ctr|Jnl)", x["vt"]) for x in d), "%s: the card's Type without stray letters (%s)" % (t, [x["vt"] for x in d[:2]]))
        if w == 1366 and look == "classic" and not colw: shot(pg, "r4-classic-1366")
        if mob: shot(pg, "r4-phone-390-%s" % look)
        ctx.close()
    # L12: compact at 1,000 and 1,100 px asserted: lt-tight, the short date, the status as a dot (words for a screen reader),
    # the voucher type's letters
    for w in (1000, 1100):
        ctx, pg = nl_page(br, w, 760, setup=SETUP); E = pg.evaluate
        c = E("""() => { const t = document.querySelector('#app table.bk-table'), tr = t.querySelector('tbody tr[data-rid="r0"]'), tag = tr.querySelector('td.bs-st .tag'), code = tr.querySelector('td.vt .vt-code');
          return {tight: t.classList.contains('lt-tight'), date: tr.querySelector('.bs-dt').innerText.trim(), dot: getComputedStyle(tag).fontSize === '0px' && Math.round(tag.getBoundingClientRect().width) <= 12,
            label: tag.getAttribute('aria-label'), code: code && getComputedStyle(code).display !== 'none' ? code.innerText.trim() : null}; }""")
        ok(c["tight"] and c["date"] == "01-Oct-26" and c["dot"] and c["label"] and c["code"] == "Pmt", "R4-L12 %d: compact: short date, status dot with its words for a screen reader, 'Pmt' (%s)" % (w, c))
        ctx.close()
    # 2: a Ledger (and Type) dragged wide in a wide window, then a small window: nothing kept at the right covers the tick
    # box, the date or Particulars; the New-ledger hint stays inside the box
    nlw = {"led": 518, "vt": 392, "_": 1, "_last": "vt"}
    for w in (1000, 820):
        ctx, pg = nl_page(br, w, 760, nlw=nlw, setup=SETUP); E = pg.evaluate
        for sl in (0, 99999):
            E("(x) => { const w = document.querySelector('#app .bk-tablewrap'); w.scrollLeft = x; }", sl); pg.wait_for_timeout(250)
            hh = E(HIT, "r0")
            ok(hh["tick"] == "ok" and hh["date"] == "ok" and not hh["over"], "R4-2 %d, Ledger 518 / Type 392 kept from 1920, scrolled %s: the tick box and date can be pressed, no column kept at the right over the frozen ones (%s)"
               % (w, "right" if sl else "left", hh))
        E("() => { const w = document.querySelector('#app .bk-tablewrap'); w.scrollLeft = 0; }")
        pt = E("() => { window.scrollBy(0, document.querySelector('#app tr[data-rid=\"r0\"]').getBoundingClientRect().top - 200); const w = document.querySelector('#app .bk-tablewrap'), r = w.getBoundingClientRect(); const seen = []; for (let x = 0; x <= w.scrollWidth; x += 80) { w.scrollLeft = x; const p = document.querySelector('#app tr[data-rid=\"r0\"] td.pt').getBoundingClientRect(); const a = document.elementFromPoint(Math.min(p.right - 4, r.right - 4), p.top + p.height / 2); seen.push(!!(a && a.closest('td.pt'))); } w.scrollLeft = 0; return seen.some(Boolean); }")
        ok(pt, "R4-2 %d: Particulars can be reached at some scroll position" % w)
        if pg.locator('#app [data-bled="r1"]').count():
            box = pg.locator('#app [data-bled="r1"]'); box.scroll_into_view_if_needed(); b = box.bounding_box()
            if b: pg.mouse.click(b["x"] + 10, b["y"] + b["height"] / 2); pg.wait_for_timeout(300); E("() => acClose()"); pg.wait_for_timeout(150)
            hint = E("() => { const h = document.querySelector('#app tr[data-rid=\"r1\"] .nl-hint'), w = document.querySelector('#app .bk-tablewrap').getBoundingClientRect(); if (!h) return 'none'; const r = h.getBoundingClientRect(); return r.left >= w.left - 1 && r.right <= w.right + 1 ? 'in' : Math.round(r.left) + '..' + Math.round(r.right) + ' of ' + Math.round(w.left) + '..' + Math.round(w.right); }")
            ok(hint in ("in", "none"), "R4-2 %d: the New-ledger hint inside the box (%s)" % (w, hint))
        if w == 1000: shot(pg, "r4-wide-ledger-1000")
        ctx.close()
    # 3: Group by party at 1,000 and 1,100 px: its ledger boxes and Apply inside the box
    for w in (1000, 1100):
        ctx, pg = nl_page(br, w, 760, setup=SETUP); E = pg.evaluate
        E("() => { bankSetGrouped(true); }"); pg.wait_for_timeout(600)
        cut = E(HCUT, "#app table.bk-table tbody tr :is(input[aria-label^='Ledger for'], td.ac button)")
        n = E("() => document.querySelectorAll('#app table.bk-table tbody tr input[aria-label^=\"Ledger for\"]').length")
        ok(n > 0 and not cut, "R4-3 %d: Group by party: %d parties, every ledger box and Apply inside the box (%s)" % (w, n, cut[:3]))
        if w == 1100: shot(pg, "r4-grouped-1100")
        ctx.close()
    # 4: the header's Confirm marks the lines as the person's choice, as one line's ✓ does: a rule run afterwards leaves them
    SETR = SETUP.replace("render(); }", "S.bank.ledgers.list.push({name: 'Staff Welfare', group: 'Indirect Expenses'}); render(); }")
    after = {}
    for how in ("header", "one-by-one"):
        ctx, pg = nl_page(br, 1500, 940, setup=SETR); E = pg.evaluate
        ids = E("() => B().rows.filter((r) => r.state === 'suggested' && exactLedger(r.ledger)).map((r) => r.id)")
        if how == "header": pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
        else:
            for i in ids: pg.locator('#app tr[data-rid="%s"] [data-accept]' % i).click(); pg.wait_for_timeout(150)
        st = E("(ids) => ids.map((i) => { const r = B().rows.find((x) => x.id === i); return [i, r.state, r.ledger, !!r.userSet]; })", ids)
        E("""() => { const r = newRule({name: 'Made-up welfare'}); r.when.text = [{op: 'has', v: 'RAMESH'}]; r.then.ledger = 'Staff Welfare';
             B().wrules = (B().wrules || []).concat([r]); bankAct('ruleRunNow'); }"""); pg.wait_for_timeout(500)
        after[how] = (st, E("(ids) => ids.map((i) => { const r = B().rows.find((x) => x.id === i); return [i, r.state, r.ledger]; })", ids))
        ctx.close()
    ok(after["header"][0] == after["one-by-one"][0] and after["header"][1] == after["one-by-one"][1] and all(x[2] == "Office Rent" for x in after["header"][1]),
       "R4-4: header Confirm and one-by-one ✓ leave the same lines (marked the person's), and a rule run changes neither (%s / %s)" % (after["header"][1][:3], after["one-by-one"][1][:3]))
    # 5: a focus view ("Show these N lines"): the header counts and confirms only the lines shown
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    ids = E("() => B().rows.filter((r) => r.state === 'suggested' && exactLedger(r.ledger)).slice(0, 2).map((r) => r.id)")
    E("(ids) => bankFocusGo('made-up check', ids)", ids); pg.wait_for_timeout(500)
    cf = E(CONF); n0 = E(SUG)
    if cf: pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
    ok(cf and cf[0] == "Confirm 2 shown" and n0 - E(SUG) == 2, "R4-5: a focus view of 2 lines: '%s', the press confirms %d" % (cf and cf[0], n0 - E(SUG)))
    ctx.close()
    # 6: the bar with nothing to say (new look) is drawn unseen, so a question drawn in it (merged: the bar's Post asking for
    # the Tally company, PostAsk where="bankbar") shows
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    q = E("""() => { const vis = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().height > 0; const bar = document.querySelector('.nl-bankbar-quiet');
      const before = [vis(document.querySelector('.bs-bankbar')), !!bar, vis(bar)]; if (!bar) return {before};
      const a = document.createElement('div'); a.setAttribute('data-post-ask', 'company'); a.textContent = 'Which Tally company does DEMO SUGGEST TRADERS post to?'; (bar.querySelector('.ab-right') || bar).appendChild(a);
      const r = a.getBoundingClientRect(), hit = document.elementFromPoint(r.left + 5, r.top + r.height / 2); const out = {before, ask: vis(a) && !!hit && a.contains(hit)}; a.remove(); return out; }""")
    ok(q["before"] == [False, True, False] and q.get("ask"), "R4-6: nothing ticked, nothing to say: no bar seen, but one drawn for a question; a question in it is seen (%s)" % q)
    # L9: after a Confirm, its Undo bar only on the lines' tab (it waits there on return)
    pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
    pg.click('[data-nl-banktab="rules"]'); pg.wait_for_timeout(500)
    onRules = E("() => { const b = document.querySelector('.bs-bankbar'); return !!b && b.getBoundingClientRect().height > 0; }")
    pg.click('[data-nl-banktab="recon"]'); pg.wait_for_timeout(500)
    onRecon = E("() => { const b = document.querySelector('.bs-bankbar'); return !!b && b.getBoundingClientRect().height > 0; }")
    pg.click('[data-nl-banktab="lines"]'); pg.wait_for_timeout(500)
    back = E("() => { const s = document.querySelector('.bs-bankbar .bk-snack'); return s ? s.textContent : null; }")
    ok(not onRules and not onRecon and back and "Undo" in back, "R4-L9: the Undo bar not on Rules (%s) or Reconciliation (%s), waiting on the lines (%s)" % (onRules, onRecon, back))
    ctx.close()
    # L8: one suggestion
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    E("() => { B().rows.forEach((r) => { if (r.state === 'suggested' && r.id !== 'r0') { r.state = 'attention'; r.ledger = ''; } }); render(); }"); pg.wait_for_timeout(400)
    cf = E(CONF); ok(cf and cf[0] == "Confirm 1 suggestion", "R4-L8: one suggestion: '%s'" % (cf and cf[0]))
    # L13: Undo of the bar's Confirm ticks the lines again
    for rid in ("r0", "r3"): pg.click('#app tr[data-rid="%s"] td.ck input' % rid); pg.wait_for_timeout(150)
    sel0 = sorted(E("() => [...B().sel]"))
    pg.locator(".bs-bankbar button", has_text="Confirm").first.click(); pg.wait_for_timeout(400)
    pg.click(".bs-bankbar .bk-snack button:has-text('Undo')"); pg.wait_for_timeout(400)
    ok(sel0 and sorted(E("() => [...B().sel]")) == sel0, "R4-L13: Undo of a Confirm ticks the lines again (%s)" % sel0)
    # L10: More › Bank settings by keyboard: the focus goes into the panel, and back to More when it closes
    pg.focus("#app .bs-head .bk-menu > summary"); pg.keyboard.press("Enter"); pg.wait_for_timeout(200)
    pg.focus("#app .bk-menu-list [data-bank-settings]"); pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    inside = E("() => { const a = document.activeElement; return !!a && a !== document.body && !!a.closest('.bk-overlay'); }")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    backTo = E("() => { const a = document.activeElement; return !!a && !!a.closest('.bk-menu'); }")
    ok(inside and backTo, "R4-L10: Bank settings by keyboard: focus in the panel (%s), back on More after Esc (%s)" % (inside, backTo))
    ctx.close()
    # L11: a client with no statements: Lines to review never underlined over the upload
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    E("() => { const b = B(); b.stmts = []; b.cur = null; b.rows = []; S.nlBankTab = 'lines'; render(); }"); pg.wait_for_timeout(500)
    t = E("() => [...document.querySelectorAll('[data-nl-banktab][aria-current=page]')].map((e) => e.dataset.nlBanktab)")
    ok(t == ["stmts"], "R4-L11: no statements: Statements underlined (%s)" % t)
    ctx.close()

# 9. the fourth review of c6b249d27 (layout 1, 2, 6, 7; actions 8-12)
HINT = r"""() => { const h = document.querySelector('#app tr[data-rid=r1] .nl-hint'); if (!h) return null; const cs = getComputedStyle(h); if (cs.display === 'none' || cs.visibility === 'hidden') return 'hidden';
  const b = h.querySelector('b'), k = [...h.querySelectorAll('.nl-k')].map((e) => Math.round(e.clientWidth)), btn = h.querySelector('button'), r = b.getBoundingClientRect(); let L = r.left, R = r.right;
  // (fifth review M1/M2) what can really be seen of the name: its box cut by every box that cuts what overflows it (the
  // hint's own included), and stopped at the Create button
  for (let p = b.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/(hidden|clip|auto|scroll)/.test(s.overflowX)) { const q = p.getBoundingClientRect(); L = Math.max(L, q.left + parseFloat(s.paddingLeft)); R = Math.min(R, q.right - parseFloat(s.paddingRight)); } }
  if (btn) { const q = btn.getBoundingClientRect(); if (q.left < R && q.right > L) R = Math.min(R, q.left); }
  const H = h.getBoundingClientRect(), frz = Math.max(0, ...[...h.closest('tr').querySelectorAll('td[data-frz]')].map((f) => f.getBoundingClientRect().right));
  return {shown: Math.max(0, Math.round(Math.min(R - L, b.scrollWidth))), needs: b.scrollWidth, name: b.textContent, keys: k, hint: Math.round(H.width), left: Math.round(H.left), frz: Math.round(frz), clientW: b.clientWidth}; }"""
HEADS = r"""() => [...document.querySelectorAll('#app table.bk-table > thead th[data-k]')].map((th) => { const l = th.querySelector('.gfl'); if (!l) return null;
  const t = th.getBoundingClientRect(), r = l.getBoundingClientRect(), f = th.querySelector('.colf'), fr = f && f.getBoundingClientRect();
  const hidden = r.width <= 1 || getComputedStyle(l).visibility === 'hidden';
  const sb = l.closest('button, .colh') || l, cut = l.scrollWidth > l.clientWidth + 1 || (sb !== l && sb.tagName === 'BUTTON' && sb.scrollWidth > sb.clientWidth + 1);
  return {k: th.dataset.k, label: l.textContent, hidden, named: (th.getAttribute('title') || '') + '|' + (f ? f.getAttribute('aria-label') : ''),
    ok: hidden || (!cut && r.right <= t.right + 1 && r.left >= t.left - 1 && (!fr || !fr.width || r.right <= fr.left + 1)),
    at: Math.round(r.left) + '..' + Math.round(r.right) + ' th ..' + Math.round(t.right) + ' funnel ' + (fr ? Math.round(fr.left) : '-')}; }).filter(Boolean)"""
def check_review5(br):
    # 1: the compact table (1,000 and 1,100 px, nothing kept): the New-ledger hint shows the suggested ledger's name (at least
    # about 60 px of it, or the whole name), not only "New ledger: · group"
    for w in (1000, 1100):
        ctx, pg = nl_page(br, w, 800, setup=SETUP); E = pg.evaluate
        E("() => { const e = document.querySelector('#app tr[data-rid=r1] [data-bled]'); e.scrollIntoView({block: 'center', inline: 'nearest'}); e.focus(); }"); pg.wait_for_timeout(300)
        E("() => acClose()"); pg.wait_for_timeout(200)
        h = E(HINT)
        tight = E("() => document.querySelector('#app table.bk-table').classList.contains('lt-tight')")
        ok(isinstance(h, dict) and h["needs"] > 0 and h["shown"] >= min(60, h["needs"] - 1), "R5-1 %d (compact %s): the New-ledger hint shows the suggested name (%s)" % (w, tight, h))
        # 2: the headings in the compact table: none cut or under its funnel; one shown as a dot only keeps its name
        hd = E(HEADS)
        badh = [x for x in hd if not x["ok"]]
        st = [x for x in hd if x["k"] == "st"]; vt = [x for x in hd if x["k"] == "vt"]
        ok(tight and not badh and st and vt and not vt[0]["hidden"] and (not st[0]["hidden"] or "Status" in st[0]["named"]),
           "R5-2 %d: compact headings whole, not under their funnels; Type reads whole; Status named (%s; st %s; vt %s)" % (w, [(x["k"], x["label"], x["at"]) for x in badh], st, vt))
        # 7: the status dot is announced: its words on an element with a role that takes a name
        rl = E("() => { const t = document.querySelector('#app tr[data-rid=r0] td.bs-st .tag'); return t && [t.getAttribute('role'), t.getAttribute('aria-label')]; }")
        ok(rl and rl[0] == "img" and rl[1], "R5-7 %d: the status dot has role=img and its words (%s)" % (w, rl))
        if w == 1100: shot(pg, "r5-compact-1100")
        ctx.close()
    # 6: a drag in a wide window: the table never runs past its box while the drag goes on
    # (first the date dragged wide and let go: Particulars at its floor, the room is in the other columns)
    ctx, pg = nl_page(br, 1920, 1000, setup=SETUP); E = pg.evaluate
    drag(pg, "date", 300, "bank:nl")
    g = pg.locator('#app table.bk-table thead th[data-k="led"] .lt-rz').bounding_box(); x, y = g["x"] + g["width"] / 2, g["y"] + g["height"] / 2
    pg.mouse.move(x, y); pg.mouse.down(); worst = 0
    for dx in (100, 200, 300, 400, 500):
        pg.mouse.move(x + dx, y, steps=3); pg.wait_for_timeout(60)
        c = E(COLS); worst = max(worst, c["sw"] - c["cw"])
    during = E("() => Math.round(document.querySelector('#app thead th[data-k=\"led\"]').getBoundingClientRect().width)")
    pg.mouse.up(); pg.wait_for_timeout(600)
    after = E(COLS)
    ok(worst <= 1 and abs(after["led"] - during) <= 2 and after["sw"] <= after["cw"] + 1, "R5-6 1920: dragging Ledger wide, the table stays inside its box during the drag (worst %d px over), %d px at its end, %d after" % (worst, during, after["led"]))
    ctx.close()
    # 8: a colleague's change comes in and the redraw is held (a scroll): the header Confirm acts on the lines as they are at the
    # press (a line a colleague posted stays posted) and says the true count
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    lab = E(CONF)
    E("""() => { const old = S.bank; window.__oldRows = old.rows;
      S.bank = Object.assign({}, old, {rows: old.rows.map((r) => Object.assign({}, r)), sel: new Set(), sticky: new Set(), hist: {rows: {}}, undo: null});
      const r0 = S.bank.rows.find((x) => x.id === 'r0'); r0.state = 'sent'; r0.tally = {guid: 'colleague-guid', at: new Date().toISOString()}; }""")
    want = E("() => B().rows.filter((r) => r.state === 'suggested' && exactLedger(r.ledger)).length")
    ready0 = E("() => B().rows.filter((r) => r.state === 'ready').length")
    E("() => document.querySelector('[data-nl-confirm-all]').click()"); pg.wait_for_timeout(600)
    res = E("""() => { const b = B(), r0 = b.rows.find((x) => x.id === 'r0'); return {r0: [r0.state, !!(r0.tally && r0.tally.guid)], ready: b.rows.filter((r) => r.state === 'ready').length,
      sug: b.rows.filter((r) => r.state === 'suggested' && exactLedger(r.ledger)).length, n: b.undo && b.undo.n, hist: Object.keys(b.hist.rows || {}).length,
      snack: (document.querySelector('.bs-bankbar .bk-snack') || {}).textContent || null, oldReady: window.__oldRows.filter((r) => r.state === 'ready').length}; }""")
    ok(res["r0"] == ["sent", True] and res["ready"] - ready0 == want and res["sug"] == 0 and res["n"] == want and bool(res["snack"]) and res["snack"].startswith("%d entr" % want),
       "R5-8: label '%s' at the press, a colleague's change in: %d confirmed in the lines as they are, the posted line stays posted, the snack says so (%s)" % (lab and lab[0], want, res))
    ctx.close()
    # 9: words typed in a line's ledger box, then the header Confirm pressed: the snack's Undo undoes both, the ledger typed too
    SETR = SETUP.replace("render(); }", "S.bank.ledgers.list.push({name: 'Staff Welfare', group: 'Indirect Expenses'}); render(); }")
    ctx, pg = nl_page(br, 1500, 940, setup=SETR); E = pg.evaluate
    before = E("() => JSON.stringify(B().rows.map((r) => [r.id, r.state, r.ledger, !!r.userSet]))"); rules0 = E("() => B().rules.length")
    box = pg.locator('#app [data-bled="r0"]'); box.click(); pg.wait_for_timeout(150); box.fill("Staff Welfare"); pg.wait_for_timeout(150); E("() => acClose()"); pg.wait_for_timeout(100)
    pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(600)
    mid = E("() => B().rows.find((x) => x.id === 'r0').ledger")
    pg.click(".bs-bankbar .bk-snack button:has-text('Undo')"); pg.wait_for_timeout(500)
    now = E("() => JSON.stringify(B().rows.map((r) => [r.id, r.state, r.ledger, !!r.userSet]))"); rules1 = E("() => B().rules.length")
    ok(mid == "Staff Welfare" and now == before and rules1 == rules0, "R5-9: ledger typed then the header Confirm: Undo puts every line back, the typed ledger and its rule too (mid %s; same %s; rules %d -> %d)" % (mid, now == before, rules0, rules1))
    ctx.close()
    # 10: Confirm and Post apart (a press aimed at Post does not land on Confirm)
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    gap = E("() => { const c = document.querySelector('[data-nl-confirm-all]').getBoundingClientRect(), p = document.querySelector('[data-bank-post]').getBoundingClientRect(); return Math.round(p.left - c.right); }")
    ok(gap >= 16, "R5-10: %d px between Confirm and Post (16 or more)" % gap)
    # 11: Undo of the header Confirm puts back who decided and when, as they were
    d0 = E("() => JSON.stringify(B().rows.filter((r) => r.state === 'suggested').map((r) => [r.id, r.decidedAt === undefined ? null : r.decidedAt, r.decidedBy === undefined ? null : r.decidedBy]))")
    pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
    dm = E("() => B().rows.filter((r) => r.decidedAt).length")
    pg.click(".bs-bankbar .bk-snack button:has-text('Undo')"); pg.wait_for_timeout(500)
    d1 = E("(ids) => JSON.stringify(JSON.parse(ids).map(([id]) => { const r = B().rows.find((x) => x.id === id); return [id, r.decidedAt === undefined ? null : r.decidedAt, r.decidedBy === undefined ? null : r.decidedBy]; }))", d0)
    ok(dm > 0 and d1 == d0, "R5-11: Undo of Confirm puts decidedAt / decidedBy back (%d set by the Confirm; after Undo %s)" % (dm, d1[:120]))
    ctx.close()
    # 12: the classic look with dates chosen: the bar's Confirm says it is for these dates, and confirms that many
    ctx, pg = classic_page(br, 1500, 940); E = pg.evaluate
    E("() => { const b = B(); b.from = '2026-10-01'; b.to = '2026-10-05'; render(); }"); pg.wait_for_timeout(500)
    t = E("() => { const e = [...document.querySelectorAll('.bs-bankbar button')].find((x) => /^Confirm/.test(x.textContent)); return e ? e.textContent : null; }")
    n0 = E(SUG)
    m = re.search(r"(\d+)", t or "")
    if t: pg.locator(".bs-bankbar button", has_text="Confirm").first.click(); pg.wait_for_timeout(500)
    ok(bool(t) and "these dates" in t and bool(m) and n0 - E(SUG) == int(m.group(1)), "R5-12 classic, dates chosen: '%s' confirms %d" % (t, n0 - E(SUG)))
    ctx.close()

# 10. the fifth review of fb6803ec1 (layout M1, regression M2; the low ones)
FOCUS1 = "() => { const e = document.querySelector('#app tr[data-rid=r1] [data-bled]'); e.scrollIntoView({block: 'center', inline: 'nearest'}); e.focus(); }"
SORTH = r"""(k) => { const th = document.querySelector('#app table.bk-table > thead th[data-k=' + k + ']'); if (!th) return null; const a = th.querySelector('.lt-ar'), b = th.querySelector('.lt-sort'), f = th.querySelector('.colf');
  const ar = a.getBoundingClientRect(), t = th.getBoundingClientRect(), fr = f ? f.getBoundingClientRect() : null, br = b.getBoundingClientRect(), cs = getComputedStyle(a);
  const seen = !!a.textContent && ar.width >= 4 && cs.visibility !== 'hidden' && cs.display !== 'none' && ar.left >= t.left - 1 && ar.right <= t.right + 1 && (!fr || ar.right <= fr.left + 1 || ar.left >= fr.right - 1);
  return {arrow: a.textContent, seen, at: Math.round(ar.left) + '..' + Math.round(ar.right), th: Math.round(t.left) + '..' + Math.round(t.right), funnel: fr ? Math.round(fr.left) + '..' + Math.round(fr.right) : '-',
    btn: Math.round(br.width), fw: fr ? Math.round(fr.width) : 0, tw: Math.round(t.width), sort: th.getAttribute('aria-sort')}; }"""
def check_review6(br):
    # M1 / M2: the New-ledger hint shows at least about 60 px of the suggested name (what can really be seen of it), in every
    # compact or sideways-scrolling table: small windows, the menu open, a Ledger kept wide from a wider window; and never
    # over the frozen columns
    wide = {"led": 518, "vt": 392, "_last": "led", "_": 1}
    for w, nlw, menu, tag in ((768, None, 0, "nothing kept"), (820, None, 0, "nothing kept"), (1000, None, 1, "menu open"), (1000, {"led": 300, "_": 1, "_last": "led"}, 0, "Ledger kept at 300"),
                              (1000, {"led": 420, "_": 1, "_last": "led"}, 0, "Ledger kept at 420"), (768, {"led": 420, "_": 1, "_last": "led"}, 0, "Ledger kept at 420"),
                              (1000, wide, 1, "Ledger kept at 518, menu open"), (1100, wide, 1, "Ledger kept at 518, menu open"), (1000, wide, 0, "Ledger kept at 518"),
                              (1000, None, 0, "nothing kept"), (1100, None, 0, "nothing kept"), (1500, None, 0, "nothing kept")):
        ctx, pg = nl_page(br, w, 800, nlw=nlw, setup=SETUP); E = pg.evaluate
        if menu: pg.click(".side-fold"); pg.wait_for_timeout(700)
        E(FOCUS1); pg.wait_for_timeout(300); E("() => acClose()"); pg.wait_for_timeout(200)
        h = E(HINT)
        ok(isinstance(h, dict) and h["needs"] > 0 and h["shown"] >= min(60, h["needs"] - 1) and h["left"] >= h["frz"] - 1,
           "R6-1 %d, %s: at least 60 px of the suggested name can be seen, the hint not over the frozen columns (%s)" % (w, tag, h))
        if w in (768, 820) and nlw is None: shot(pg, "r6-hint-%d" % w)
        ctx.close()
    # L2: the line's details open: the hint never over the frozen columns, and over Particulars only when the room after
    # it is too small for the name
    for w in (1100, 1500):
        ctx, pg = nl_page(br, w, 800, setup=SETUP); E = pg.evaluate
        E("() => { const b = B(); b.drawer = 'r4'; render(); }"); pg.wait_for_timeout(800)
        E(FOCUS1); pg.wait_for_timeout(300); E("() => acClose()"); pg.wait_for_timeout(200)
        h = E(HINT)
        pt = E("() => { const p = document.querySelector('#app tr[data-rid=r1] td.pt'), l = document.querySelector('#app tr[data-rid=r1] td.lg'); return [Math.round(p.getBoundingClientRect().right), Math.round(l.getBoundingClientRect().left - p.getBoundingClientRect().right)]; }")
        ok(isinstance(h, dict) and h["left"] >= h["frz"] - 1 and (h["left"] >= pt[0] - 1 or pt[1] < 160) and h["shown"] >= min(60, h["needs"] - 1),
           "R6-2 %d, the line's details open: the hint after the frozen columns, over Particulars only when short of room (%s; Particulars ends %d, %d px after it)" % (w, h, pt[0], pt[1]))
        ctx.close()
    # L1 / L9: the compact table sorted by Type or Status: the arrow seen (not under the funnel); Status's sort button the
    # whole heading but its funnel
    ctx, pg = nl_page(br, 1000, 800, setup=SETUP); E = pg.evaluate
    for k in ("vt", "st"):
        pg.click('#app table.bk-table > thead th[data-k="%s"] .lt-sort' % k); pg.wait_for_timeout(400)
        a = E(SORTH, k)
        ok(a and a["sort"] in ("ascending", "descending") and a["seen"] and a["btn"] + a["fw"] >= a["tw"] - 8,
           "R6-3 1000 compact, sorted by %s: the arrow can be seen and the sort button takes the heading but its funnel (%s)" % (k, a))
    ctx.close()
    # L7: a drag on a column with a compact width (Date, Type) in the compact table: once let go, its heading drawn as the page
    # draws it (as a fresh page with the same widths kept), Particulars never under its 120 px
    WK = "(k) => Math.round(document.querySelector('#app thead th[data-k=\"' + k + '\"]').getBoundingClientRect().width)"
    for k in ("date", "vt"):
        ctx, pg = nl_page(br, 1000, 800, setup=SETUP); E = pg.evaluate
        kept = drag(pg, k, 60, "bank:nl"); pg.wait_for_timeout(300)
        c1 = E(COLS); k1 = E(WK, k)
        ctx.close()
        ctx, pg = nl_page(br, 1000, 800, nlw=kept, setup=SETUP); E = pg.evaluate
        c2 = E(COLS); k2 = E(WK, k)
        ok(bool(kept) and c1["pt"] >= 120 and abs(k1 - k2) <= 2 and abs(c1["pt"] - c2["pt"]) <= 2, "R6-4 1000 compact, %s dragged: drawn as a fresh page draws it (%s %d / %d, Particulars %d / %d; kept %s)" % (k, k, k1, k2, c1["pt"], c2["pt"], kept))
        ctx.close()
    # L3 / L4 / L8: a press on the header Confirm that never became a click, then an unrelated ledger change, then Confirm by
    # the keys: its Undo undoes the Confirm only, the other change stays
    SETR = SETUP.replace("render(); }", "S.bank.ledgers.list.push({name: 'Staff Welfare', group: 'Indirect Expenses'}); render(); }")
    ctx, pg = nl_page(br, 1500, 940, setup=SETR); E = pg.evaluate
    E("() => { const b = document.querySelector('[data-nl-confirm-all]'); b.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, button: 0, pointerType: 'mouse'})); b.dispatchEvent(new PointerEvent('pointercancel', {bubbles: true, pointerType: 'mouse'})); }")
    pg.wait_for_timeout(200)
    E("() => { bankSetLedger('r1', 'Staff Welfare'); render(); }"); pg.wait_for_timeout(1300)
    mid = E("() => B().rows.find((x) => x.id === 'r1').ledger")
    pg.focus("[data-nl-confirm-all]"); pg.keyboard.press("Enter"); pg.wait_for_timeout(500)
    chained = E("() => !!(B().undo && B().undo.prev)")
    pg.click(".bs-bankbar .bk-snack button:has-text('Undo')"); pg.wait_for_timeout(500)
    after = E("() => B().rows.find((x) => x.id === 'r1').ledger")
    ok(mid == "Staff Welfare" and not chained and after == "Staff Welfare", "R6-5: a press that never became a click, a later change, then Confirm by the keys: Undo leaves the other change (chained %s; r1 %s -> %s)" % (chained, mid, after))
    ctx.close()
    # A5: the classic look, dates and a column filter on: the bar says 'matching', and confirms that many
    ctx, pg = classic_page(br, 1500, 940); E = pg.evaluate
    E("() => { const b = B(); b.from = '2026-10-01'; b.to = '2026-10-20'; b.f = Object.assign({}, b.f || {}, {min: 4000}); render(); }"); pg.wait_for_timeout(500)
    t = E("() => { const e = [...document.querySelectorAll('.bs-bankbar button')].find((x) => /^Confirm/.test(x.textContent)); return e ? e.textContent : null; }")
    n0 = E(SUG); m = re.search(r"(\d+)", t or "")
    if t: pg.locator(".bs-bankbar button", has_text="Confirm").first.click(); pg.wait_for_timeout(500)
    ok(bool(t) and "matching" in t and "dates" not in t and bool(m) and n0 - E(SUG) == int(m.group(1)), "R6-6 classic, dates and an amount filter: '%s' confirms %d" % (t, n0 - E(SUG)))
    # L10: the classic look's voucher-type list has no new tooltip
    vt = E("() => { const s = document.querySelector('#app select.bs-vt'); return s ? s.getAttribute('title') : 'none'; }")
    ok(vt is None, "R6-7 classic: the voucher type's list has no title of the new look's (%s)" % vt)
    ctx.close()
    # A6: Undo of Confirm puts splits and tdsLedger back exactly (none stays none)
    ctx, pg = nl_page(br, 1500, 940, setup=SETUP); E = pg.evaluate
    q = "() => JSON.stringify(B().rows.filter((r) => r.state === 'suggested' || r.userSet).map((r) => [r.id, 'splits' in r ? (r.splits === undefined ? 'u' : r.splits) : '-', 'tdsLedger' in r ? (r.tdsLedger === undefined ? 'u' : r.tdsLedger) : '-']))"
    ids = E("() => B().rows.filter((r) => r.state === 'suggested').map((r) => r.id)")
    d0 = E("(ids) => JSON.stringify(ids.map((id) => { const r = B().rows.find((x) => x.id === id); return [id, r.splits === undefined ? 'u' : r.splits, r.tdsLedger === undefined ? 'u' : r.tdsLedger]; }))", ids)
    pg.click("[data-nl-confirm-all]"); pg.wait_for_timeout(500)
    pg.click(".bs-bankbar .bk-snack button:has-text('Undo')"); pg.wait_for_timeout(500)
    d1 = E("(ids) => JSON.stringify(ids.map((id) => { const r = B().rows.find((x) => x.id === id); return [id, r.splits === undefined ? 'u' : r.splits, r.tdsLedger === undefined ? 'u' : r.tdsLedger]; }))", ids)
    ok(bool(ids) and d1 == d0, "R6-8: Undo of Confirm puts splits / tdsLedger back as they were (%s -> %s)" % (d0[:80], d1[:80]))
    ctx.close()

# 11. the sixth review of a98eb0c76 (actions M1, regression M8)
def check_review7(br):
    # M1: a filtered view, then a background change (a colleague's, or a rule run) gives a matching line another suggested
    # ledger in place and asks for a redraw (soonRender); the header Confirm pressed within 100 ms acts only on the lines that
    # match the view at the press with the ledger shown, and the snack says the true count. By search, by the Ledger column
    # filter, and by dates (the line stays in the dates: its ledger is no longer the one shown)
    SETR = SETUP2.replace("render(); }", "S.bank.ledgers.list.push({name: 'Staff Welfare', group: 'Indirect Expenses'}); render(); }")
    for how in ("search", "colfilter", "dates", "none"):
        ctx, pg = nl_page(br, 1500, 940, setup=SETR); E = pg.evaluate
        if how == "search": E("() => { B().q = 'Office Rent'; render(); }")
        elif how == "colfilter": E("() => { B().f = Object.assign({}, B().f || {}, {leds: ['Office Rent']}); render(); }")
        elif how == "dates": E("() => { const b = B(); b.from = '2026-10-01'; b.to = '2026-10-28'; render(); }")
        pg.wait_for_timeout(800)
        lab = E(CONF)
        n0 = int(re.search(r"(\d+)", lab[0]).group(1)) if lab else 0
        E("() => render()")
        E("() => { const r = B().rows.find((x) => x.id === 'r0'); r.ledger = 'Staff Welfare'; soonRender(); }")
        pg.wait_for_timeout(100)
        at = E(CONF)
        pg.locator("[data-nl-confirm-all]").first.click(); pg.wait_for_timeout(700)
        res = E("""() => { const b = B(), r0 = b.rows.find((x) => x.id === 'r0'); return {r0: [r0.state, r0.ledger, !!r0.userSet], n: b.undo && b.undo.n,
          learnt: !!(b.hist.rows && Object.values(b.hist.rows).some((h) => JSON.stringify(h).includes('Staff Welfare'))),
          snack: (document.querySelector('.bs-bankbar .bk-snack') || {}).textContent || null}; }""")
        ok(n0 > 1 and res["r0"] == ["suggested", "Staff Welfare", False] and res["n"] == n0 - 1 and not res["learnt"] and bool(res["snack"]) and res["snack"].startswith("%d entr" % (n0 - 1)),
           "R7-1 %s: label '%s' (at the press '%s'), a line's ledger changed in place: the press leaves it suggested and confirms %d, the snack says so (%s)" % (how, lab and lab[0], at and at[0], n0 - 1, res))
        ctx.close()
    # (seventh review A1 / L1 / R1) no filter on: a line with no ledger given a suggestion just before the press is left for
    # the next press, and the press confirms exactly the count its label said
    ctx, pg = nl_page(br, 1500, 940, setup=SETR); E = pg.evaluate; pg.wait_for_timeout(500)
    lab = E(CONF); n0 = lab[1] if lab else 0
    E("() => render()")
    E("() => { const r = B().rows.find((x) => x.id === 'r1'); r.ledger = 'Staff Welfare'; r.state = 'suggested'; soonRender(); }")
    pg.wait_for_timeout(100)
    pg.locator("[data-nl-confirm-all]").first.click(); pg.wait_for_timeout(700)
    res = E("""() => { const b = B(), r1 = b.rows.find((x) => x.id === 'r1'); return {r1: [r1.state, r1.ledger, !!r1.userSet], n: b.undo && b.undo.n,
      snack: (document.querySelector('.bs-bankbar .bk-snack') || {}).textContent || null}; }""")
    ok(n0 > 1 and "all" in lab[0] and res["r1"] == ["suggested", "Staff Welfare", False] and res["n"] == n0 and bool(res["snack"]) and res["snack"].startswith("%d entr" % n0),
       "R7-3 none: label '%s', a line given a suggestion 100 ms before the press: left suggested, the press confirms %d, the snack says so (%s)" % (lab and lab[0], n0, res))
    ctx.close()
    # (seventh review A3) no filter on: a held automatic line (not drawn in 'Waiting for me') is neither counted nor confirmed
    ctx, pg = nl_page(br, 1500, 940, setup=SETR); E = pg.evaluate; pg.wait_for_timeout(500)
    E("() => { const r = B().rows.find((x) => x.id === 'r3'); r.autoHold = {until: new Date(Date.now() + 3600e3).toISOString(), ledger: 'Office Rent', chip: 'Auto', tip: 'made up'}; B().limit = 1000; render(); }"); pg.wait_for_timeout(700)
    shown = E("() => !!document.querySelector('#app tr[data-rid=r3]')")
    vis = E("() => [...document.querySelectorAll('#app tr[data-rid]')].filter((t) => { const r = B().rows.find((x) => x.id === t.dataset.rid); return r && r.state === 'suggested'; }).length")
    lab = E(CONF)
    pg.locator("[data-nl-confirm-all]").first.click(); pg.wait_for_timeout(700)
    res = E("() => { const b = B(), r3 = b.rows.find((x) => x.id === 'r3'); return {r3: [r3.state, !!r3.userSet], n: b.undo && b.undo.n}; }")
    ok(not shown and bool(lab) and lab[1] == vis and res["r3"] == ["suggested", False] and res["n"] == vis,
       "R7-4 none: a held automatic line not in the table: label '%s' counts the %d suggested lines drawn, the press leaves it (%s)" % (lab and lab[0], vis, res))
    ctx.close()
    # M8: the classic look's New-ledger hint as on the base: at 900 px scrolled to the right end (to reach the Ledger box)
    # and at 768 scrolled 300 px, at least 60 px of the name; the line's details open at 1366 and 1500, the whole name
    for w, sx, drawer in ((900, "end", 0), (768, 300, 0), (1366, 0, 1), (1500, 0, 1)):
        ctx, pg = classic_page(br, w, 800); E = pg.evaluate
        if drawer: E("() => { const b = B(); b.drawer = 'r4'; render(); }"); pg.wait_for_timeout(800)
        E("(x) => { const w = document.querySelector('#app .bk-tablewrap'); w.scrollLeft = x === 'end' ? w.scrollWidth : x; }", sx); pg.wait_for_timeout(250)
        E("() => { const e = document.querySelector('#app tr[data-rid=r1] [data-bled]'); e.focus({preventScroll: true}); }"); pg.wait_for_timeout(300)
        E("() => { try { acClose(); } catch (e) {} }"); pg.wait_for_timeout(250)
        h = E(HINT); short = E("() => { const h = document.querySelector('#app tr[data-rid=r1] .nl-hint'); return !!h && h.classList.contains('nl-short'); }")
        want = (lambda h: h["needs"] - 1) if drawer else (lambda h: min(60, h["needs"] - 1))
        ok(isinstance(h, dict) and h["needs"] > 0 and h["shown"] >= want(h) and not short,
           "R7-2 classic %d, %s: the New-ledger name seen as on the base (%s px wanted; %s; nl-short %s)" % (w, "details open" if drawer else "scrolled %s" % sx, isinstance(h, dict) and want(h), h, short))
        ctx.close()

def shot(pg, name):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + ".png"))

with sync_playwright() as p:
    br = p.chromium.launch()
    if os.environ.get("NLS_ONLY") == "4":   # the third review's checks alone
        check_review4(br); br.close(); srv.shutdown(); ok(not errors, "no page errors (%s)" % errors[:3]); print("\n%s: %d failure(s)" % ("FAIL" if fails else "PASS", len(fails))); raise SystemExit(1 if fails else 0)
    if os.environ.get("NLS_ONLY") == "6":   # the fifth review's checks alone
        check_review6(br); br.close(); srv.shutdown(); ok(not errors, "no page errors (%s)" % errors[:3]); print("\n%s: %d failure(s)" % ("FAIL" if fails else "PASS", len(fails))); raise SystemExit(1 if fails else 0)
    if os.environ.get("NLS_ONLY") == "7":   # the sixth review's checks alone
        check_review7(br); br.close(); srv.shutdown(); ok(not errors, "no page errors (%s)" % errors[:3]); print("\n%s: %d failure(s)" % ("FAIL" if fails else "PASS", len(fails))); raise SystemExit(1 if fails else 0)
    if os.environ.get("NLS_ONLY") == "5":   # the fourth review's checks alone
        check_review5(br); br.close(); srv.shutdown(); ok(not errors, "no page errors (%s)" % errors[:3]); print("\n%s: %d failure(s)" % ("FAIL" if fails else "PASS", len(fails))); raise SystemExit(1 if fails else 0)
    only = os.environ.get("NLS_ONLY", "")   # "a": sections 1 to 4 and the classic look's end; "b": sections 5 to 7
    for (w, h) in (((1500, 940), (1440, 900), (1366, 768)) if only in ("", "main", "a") else ()):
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
    if only in ("", "main", "b"):
        check_slim(br)
        check_review2(br)
        check_review3(br)
    if only in ("", "main"): check_review4(br)
    if only == "":   # (a loaded machine: NLS_ONLY=main, then =5, =6 and =7, each under 10 minutes; CI runs a, b, 4, 5, 6, 7)
        check_review5(br)
        check_review6(br)
        check_review7(br)
    if only not in ("", "main", "a"): br.close(); srv.shutdown(); ok(not errors, "no page errors (%s)" % errors[:3]); print("\n%s: %d failure(s)" % ("FAIL" if fails else "PASS", len(fails))); raise SystemExit(1 if fails else 0)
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
