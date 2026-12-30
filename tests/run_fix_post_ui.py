"""python3 run_fix_post_ui.py [shots dir] - the Fix and post pop-up after a posting (next-fix-popup, 20-Dec-2026), on the
React build (TDSDESK_SITE=../app/dist-test). Made-up data only (run_not_through_tabs.py's SETUP). Run from tests/.
  Bank: a run of 6 with 4 failures -> the pop-up opens by itself once, "4 of 6", over the Bank page (the tab is not switched);
    filter by sub problem, select all in the filter, Choose ledger for them: only the bank lines that may change (the TDS line
    is offered Open), no rule, nothing learnt; Post now sends only the refused line fixed here (the page's own posting), the
    held one goes to Check Tally (tally_post_settle_ask, nothing sent); the sent one turns "Sent" in place; Esc closes it and
    one line says what is left, with Fix now; everything left is under Didn't go through; no computer names; phone width.
  Leave the page before the answers come: no pop-up elsewhere; back on the page the line says what is left, and the entries
    are under Didn't go through.
  Sales and Purchase (bills and a journal): a run with failures opens the pop-up with only that run's failures.
  Didn't go through keeps a Fix and post button that opens the same pop-up with everything open."""
import os, re, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
SETUP = re.search(r'SETUP = r"""(.*?)"""', open(os.path.join(T, "run_not_through_tabs.py")).read(), re.S).group(1)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(T, "..", "app", "dist-test")); PORT = int(os.environ.get("STAB_PORT", 8384))
OUT = sys.argv[1] if len(sys.argv) > 1 else ""
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def shot(pg, name):
    if OUT: pg.screenshot(path=os.path.join(OUT, name))

# the run's answers: ids (bank line index, or a sale / bill / journal id) -> [state, Tally's words]; queued now (this run)
ANSWER = r"""async (o) => {
  const R = window.__reg, now = new Date().toISOString(), b = S.bank;
  const fid = (k) => /^\d+$/.test(String(k)) ? fpHash(b.rows[Number(k)].fp) : k;
  Object.entries(o.ans).forEach(([k, v]) => {
    let g = R.find((x) => x.fincom_id === fid(k));
    if (!g) { g = Object.assign({}, R[0], {fincom_id: fid(k), entry_id: /^\d+$/.test(k) ? b.rows[Number(k)].id : k, kind: o.kind || "bank", vch_type: o.vt || "Payment", closed_at: null}); R.push(g); }
    Object.assign(g, {state: v[0], tally_words: v[1], job_id: "jr", queued_at: now, sent_at: now, changed_at: now, closed_at: null});
  });
  PostRun.active = 0;
  await PostReg.load(S.coId, true); render(); }"""
ML = "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Ofice Rent' does not exist!"

def boot(br, w=1280, h=900):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.evaluate("() => { POSTED_KEEP_MS = 1e13; }")
    pg.evaluate(SETUP, {"role": "owner", "n": 12, "extra": 0}); pg.wait_for_timeout(1200)
    if pg.locator(".firmsetup-scrim button:has-text('Later')").count(): pg.click(".firmsetup-scrim button:has-text('Later')"); pg.wait_for_timeout(300)
    # lines 1, 3, 9 name a ledger Tally lacks; 9 has TDS at payment
    pg.evaluate("""() => { const b = S.bank; [1, 3, 9].forEach(i => { b.rows[i].ledger = 'Demo Ofice Rent'; }); Object.assign(b.rows[9], {tdsAtPay: 300, tdsLedger: 'TDS Payable - Professional'});
      window.__sent = []; window.postBankToTally = async (ids) => { window.__sent.push(ids); ids.forEach(id => { const r = b.rows.find(q => q.id === id), g = window.__reg.find(x => x.entry_id === id || (r && x.fincom_id === fpHash(r.fp))); if (g) { g.state = 'queued'; g.tally_words = ''; } }); await PostReg.load(S.coId, true); render(); };
      window.salesPostOneByOne = async (ids) => { window.__sent.push(ids); }; render(); }""")
    return ctx, pg
def run(pg, ans, leave=None, kind=None, vt=None):
    pg.evaluate("() => { render(); PostRun.active = 1; }"); pg.wait_for_timeout(2600)
    if leave: pg.evaluate(leave); pg.wait_for_timeout(300)
    pg.evaluate(ANSWER, {"ans": ans, "kind": kind, "vt": vt}); pg.wait_for_timeout(2800)
POP = "#app [data-fp-pop]"
def rows(pg): return pg.evaluate("() => Array.from(document.querySelectorAll('#app [data-fp-pop] [data-nt-row]')).map(r => r.getAttribute('data-nt-row'))")
def nt_count(pg): return int((re.findall(r"\d+", pg.inner_text("#app [data-nt-tab] [data-nt-count]")) or ["-1"])[0]) if pg.locator("#app [data-nt-tab] [data-nt-count]").count() else 0
def title(pg): return pg.inner_text("#fpTitle") if pg.locator("#fpTitle").count() else ""

with sync_playwright() as p:
    br = p.chromium.launch()
    print("Bank: a run of 6, 4 did not go in")
    ctx, pg = boot(br)
    before = pg.evaluate("() => JSON.stringify({rules: S.bank.rules, hist: S.bank.hist, r9: S.bank.rows[9]})")
    run(pg, {"0": ["refused", "Not sent: Tally has more than one ledger matching 'Sundry Receipts'. Choose one."], "1": ["refused", ML], "3": ["needs_review", ML], "9": ["refused", ML],
             "10": ["in_tally", ""], "11": ["in_tally", ""]})
    ok(pg.locator(POP).count() == 1, "the pop-up opened by itself after the posting")
    ok(re.search(r"4 of 6 didn.t go into Tally", title(pg)) is not None, "title: 4 of 6 didn't go into Tally (%s)" % title(pg))
    ok(sorted(rows(pg)) == ["s1-0", "s1-1", "s1-3", "s1-9"], "only this run's 4 failures (%s)" % rows(pg))
    ok(pg.evaluate("() => !S.notThrough && S.tab === 'bank'"), "the page was not switched to Didn't go through")
    body = pg.inner_text(POP)
    ok(not re.search(r"PC-SECRET|SECRET\\\\|asha", body), "no computer names or Windows logins")
    shot(pg, "fix-popup-bank.png")
    pg.click(POP + " [data-fp-all]"); pg.wait_for_timeout(300)
    ok(pg.get_attribute(POP + " [data-fp-bulk-post]", "data-fp-bulk-post") == "0" and pg.locator(POP + " [data-fp-bulk-post]").is_disabled(), "all 4 ticked, nothing fixed yet: Post now (0), off (two ledgers alike counts only once a ledger is chosen here)")
    ok(pg.get_attribute(POP + " [data-fp-bulk-check]", "data-fp-bulk-check") == "1", "Check Tally (1): only the held one")
    pg.click(POP + " [data-fp-all]"); pg.wait_for_timeout(200)
    pg.wait_for_timeout(2500)
    ok(pg.locator(POP).count() == 1 and len(rows(pg)) == 4, "opened once: still one pop-up after the next ticks")
    pg.click(POP + " [data-fp-sub='missing_ledger']"); pg.wait_for_timeout(300)
    ok(sorted(rows(pg)) == ["s1-1", "s1-3", "s1-9"], "filter: Ledger missing in Tally, 3 rows (%s)" % rows(pg))
    ok("Alt+O (Import) › Exceptions" in pg.inner_text(POP + " [data-fp-steps]"), "the held one: the steps in Tally (Alt+O (Import) › Exceptions)")
    pg.click(POP + " [data-fp-all]"); pg.wait_for_timeout(300)
    shot(pg, "fix-popup-filtered.png")
    pg.click(POP + " [data-fp-bulk-ledger]"); pg.wait_for_timeout(500)
    pg.select_option("#fpLed", "Office Rent"); pg.click("button:has-text('Use this ledger')"); pg.wait_for_timeout(700)
    after = pg.evaluate("(x) => { const b = S.bank, o = JSON.parse(x); return {r1: b.rows[1].ledger, r3: b.rows[3].ledger, r9: JSON.stringify(b.rows[9]) === JSON.stringify(o.r9), rules: JSON.stringify(b.rules) === JSON.stringify(o.rules), hist: JSON.stringify(b.hist) === JSON.stringify(o.hist)}; }", before)
    ok(after["r1"] == "Office Rent" and after["r3"] == "Office Rent", "Choose ledger: the bank lines that may change use Office Rent (%s)" % after)
    ok(after["r9"], "the TDS at payment line is untouched")
    ok(after["rules"] and after["hist"], "no rule written, nothing learnt")
    ok("remembered" not in pg.inner_text("body"), "no remembered pop-up")
    ok(pg.locator(POP + " [data-nt-row='s1-9'] [data-fp-open-entry]").count() == 1, "the TDS line: Open the entry on its row")
    if not pg.evaluate("() => document.querySelector('#app [data-fp-pop] [data-fp-all]').checked"): pg.click(POP + " [data-fp-all]"); pg.wait_for_timeout(200)
    ok(pg.get_attribute(POP + " [data-fp-bulk-post]", "data-fp-bulk-post") == "1", "after the fix: Post now (1), the refused line only")
    if not pg.evaluate("() => document.querySelector('#app [data-fp-pop] [data-fp-all]').checked"): pg.click(POP + " [data-fp-all]"); pg.wait_for_timeout(200)
    pg.click(POP + " [data-fp-bulk-post]"); pg.wait_for_timeout(500)
    pg.click("button:has-text('Post now') >> nth=-1"); pg.wait_for_timeout(1200)
    ok(pg.evaluate("() => JSON.stringify(window.__sent)") == '[["s1-1"]]', "Post now: only the refused line fixed here, by the page's own posting (%s)" % pg.evaluate("() => JSON.stringify(window.__sent)"))
    ok(pg.locator(POP + " [data-fp-sent='s1-1']").count() == 1, "the one sent turns Sent in place")
    pg.click(POP + " [data-fp-sub='']"); pg.wait_for_timeout(200)
    if not pg.evaluate("() => document.querySelector('#app [data-fp-pop] [data-fp-all]').checked"): pg.click(POP + " [data-fp-all]"); pg.wait_for_timeout(200)
    pg.evaluate("() => { window.__rpc.length = 0; }")
    pg.click(POP + " [data-fp-bulk-check]"); pg.wait_for_timeout(1000)
    rpc = pg.evaluate("() => window.__rpc.filter(x => /settle_ask|check_confirm/.test(x[0])).map(x => [x[0], x[1].p_id])")
    ok(len(rpc) == 1 and rpc[0][0] == "tally_post_settle_ask", "Check Tally: only the held one is looked for, nothing sent (%s)" % rpc)
    # an owner deleted one from FinCom's list meanwhile (another browser): said as Deleted, not Sent
    pg.evaluate("async () => { const g = window.__reg.find(x => x.fincom_id === fpHash(S.bank.rows[0].fp)); g.closed_at = new Date().toISOString(); g.closed_as = 'superseded'; g.closed_note = \"Deleted from FinCom's list by Demo Owner\"; await PostReg.load(S.coId, true); render(); }")
    pg.wait_for_timeout(600)
    ok(pg.locator(POP + " [data-fp-gone='s1-0']").count() == 1 and "Deleted" in pg.inner_text(POP + " [data-fp-gone='s1-0']") and pg.locator(POP + " [data-fp-sent='s1-0']").count() == 0, "one deleted by an owner meanwhile: Deleted, not Sent")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    ok(pg.locator(POP).count() == 0 and pg.locator("#app [data-fp-left]").count() == 1, "Esc closes it; one line says what is left")
    left = int(pg.get_attribute("#app [data-fp-left]", "data-fp-left") or 0) if pg.locator("#app [data-fp-left]").count() else -1
    ok(left == 2 and "left in Didn’t go through" in pg.inner_text("#app [data-fp-left]"), "2 left in Didn't go through (%d)" % left)
    ok(pg.evaluate("() => ['s1-3', 's1-9'].every(id => FCNotThrough.ntList('bank').rows.some(x => x.id === id))"), "the ones left are under Didn't go through")
    pg.click("#app [data-fp-fixnow]"); pg.wait_for_timeout(400)
    ok(pg.locator(POP).count() == 1, "Fix now opens it again")
    pg.click(POP + " [data-fp-close]"); pg.wait_for_timeout(300)
    pg.click("#app [data-nt-tab]"); pg.wait_for_timeout(500)
    ok(pg.locator("#app [data-fp-panel]").count() == 0 and pg.locator("#app [data-fp-open]").count() == 1, "Didn't go through: no inline panel, a Fix and post button")
    pg.click("#app [data-fp-open]"); pg.wait_for_timeout(400)
    ok(pg.locator(POP).count() == 1 and len(rows(pg)) == nt_count(pg), "Fix and post opens the pop-up with everything open (%d rows, tab %d)" % (len(rows(pg)), nt_count(pg)))
    pg.click(POP + " [data-fp-close]"); pg.wait_for_timeout(300)
    ctx.close()

    print("Phone width")
    ctx, pg = boot(br, 390, 844)
    run(pg, {"1": ["refused", ML], "3": ["needs_review", ML], "10": ["in_tally", ""]})
    ok(pg.locator(POP).count() == 1, "the pop-up opens at phone width")
    ok(pg.evaluate("() => document.scrollingElement.scrollWidth <= window.innerWidth + 1"), "no page scroll sideways")
    shot(pg, "fix-popup-phone.png")
    ctx.close()

    print("Leave the page before the answers come")
    ctx, pg = boot(br)
    run(pg, {"1": ["refused", ML], "9": ["refused", ML], "10": ["in_tally", ""]}, leave="() => { S.tab = 'sales'; S.sales.filter = 'ready'; render(); }")
    ok(pg.locator(POP).count() == 0, "on another page: no pop-up")
    pg.evaluate("() => { S.tab = 'bank'; S.bank.filter = 'ready'; render(); }"); pg.wait_for_timeout(800)
    ok(pg.locator("#app [data-fp-left='2']").count() == 1, "back on Bank: '2 left in Didn't go through — Fix now'")
    ok(pg.evaluate("() => ['s1-1', 's1-9'].every(id => FCNotThrough.ntList('bank').rows.some(x => x.id === id))"), "both are under Didn't go through")
    ctx.close()

    print("Sales")
    ctx, pg = boot(br)
    pg.evaluate("() => { S.tab = 'sales'; S.sales.filter = 'ready'; render(); }"); pg.wait_for_timeout(1200)
    run(pg, {"sv1": ["refused", "Tally's reply: created 0 of 1: GSTIN of the party is not valid"], "sv3": ["needs_review", "Tally's reply: created 0 of 1, exceptions 1: Duplicate Voucher Number"], "sv4": ["in_tally", ""]}, kind="sales", vt="Sales")
    ok(pg.locator(POP).count() == 1 and sorted(rows(pg)) == ["sv1", "sv3"], "a run of 3 on Sales, 2 did not go in: the pop-up with those 2 (%s)" % rows(pg))
    ok("2 of 3" in title(pg), "2 of 3 (%s)" % title(pg))
    shot(pg, "fix-popup-sales.png")
    ctx.close()

    print("Purchase: bills and a journal")
    ctx, pg = boot(br)
    pg.evaluate("() => { S.notThrough = null; goState('ready', 'bills'); }"); pg.wait_for_timeout(1500)
    run(pg, {"pb1": ["refused", "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Travel' does not exist!"], "jv-demo-1": ["refused", "Tally's reply: created 0 of 1: Voucher type 'Demo JV' is inactive"], "pb3": ["in_tally", ""]}, kind="bill", vt="Purchase")
    r = rows(pg)
    ok(pg.locator(POP).count() == 1 and "pb1" in r and "jv-demo-1" in r, "a run with a bill and a journal refused: the pop-up with both (%s)" % r)
    ctx.close()

    print("Old entries not in Tally: quiet on Home and in the bell; shown on the client's posting page (the owner, 30-Dec-2026)")
    ctx, pg = boot(br)
    # an entry queued 3 hours ago with no answer, refused ones and a held one: earlier postings, none of this browser's run
    pg.evaluate("""async () => { const R = window.__reg, t = (m) => new Date(Date.now() - m * 60000).toISOString();
      R.push(Object.assign({}, R[0], {fincom_id: 'old-q', entry_id: 'old-q', state: 'queued', tally_words: '', sub_code: null, queued_at: t(180), sent_at: null, changed_at: t(180)}));
      R.push(Object.assign({}, R[0], {fincom_id: 'other-stmt', entry_id: 'other-stmt', state: 'needs_review', tally_words: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Z' does not exist!", sub_code: 'missing_ledger'}));
      R.forEach(g => { g.client_id = S.coId; });
      await PostReg.load(S.coId, true); render(); }""")
    pg.wait_for_timeout(1500)
    pg.evaluate("() => navHome('today')"); pg.wait_for_timeout(1500)
    home = pg.inner_text("#app")
    ok(pg.locator("#app [data-home-notin], #app [data-home-off-failed]").count() == 0 and "not in Tally yet" not in home and "were not posted" not in home, "Home: no block or banner of old entries not in Tally")
    ok(pg.locator("#app .metric").count() == 4, "Home keeps its four counts")
    pg.click("[data-bell]"); pg.wait_for_timeout(600)
    ok(pg.locator("[data-alerts-panel] [data-alert-key^='notin:']").count() == 0 and "not in Tally yet" not in pg.inner_text("[data-alerts-panel]"), "the bell: nothing about old entries not in Tally")
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.evaluate("() => { S.view = 'company'; S.tab = 'bank'; S.bank.filter = 'ready'; S.notThrough = null; render(); }"); pg.wait_for_timeout(1200)
    note = pg.locator("#app [data-nt-note]")
    nt = nt_count(pg)
    ok(note.count() == 1 and nt > 0 and pg.get_attribute("#app [data-nt-note]", "data-nt-note") == str(nt), "the client's Bank page: one note with the count (%s, tab %d)" % (note.get_attribute("data-nt-note") if note.count() else None, nt))
    nt_txt = note.inner_text() if note.count() else ""
    ok(("%d entries from earlier were not sent to Tally" % nt) in nt_txt and "Send them now" in nt_txt, "its words: %r" % nt_txt)
    ok(not re.search(r"PC-SECRET|SECRET\\\\|asha", nt_txt), "no computer names in the note")
    shot(pg, "post-page-note.png")
    pg.click("#app [data-nt-note-go]"); pg.wait_for_timeout(800)
    ok(pg.locator(POP).count() == 1 and len(rows(pg)) == nt, "Send them now: the Fix and post pop-up with each entry and its reason (%d rows)" % len(rows(pg)))
    pg.click(POP + " [data-fp-close]"); pg.wait_for_timeout(300)
    pg.click("#app [data-nt-tab]"); pg.wait_for_timeout(500)
    ok(pg.locator("#app [data-nt-note]").count() == 0, "on Didn't go through itself: no note (the list is the note)")
    # the night sweep's bell lines (server/assistant-night/postsweep.js: tally_alerts summary, what post_bridge_off /
    # post_stuck) stay in the table and out of the bell; another summary still shows
    keys = pg.evaluate("""() => { const t = new Date().toISOString(), row = (id, what, words) => ({id, kind: 'summary', client_id: S.coId, book_id: null, device_id: id, at: t, read_at: null, words, data: {what}});
      Rec.alertsOf = () => [row('sum-off', 'post_bridge_off', '3 entries for Demo Client were not posted: Tally could not be reached for over 6 hours.'),
                            row('sum-stuck', 'post_stuck', '2 entries for Demo Client stopped waiting.'), row('sum-day', 'day', "The day's summary.")];
      Rec.firm = () => 'firm-demo'; TCloud.on = () => true;
      return AlertHub.all().map(x => x.key); }""")
    ok("alert:sum-day" in keys and "alert:sum-off" not in keys and "alert:sum-stuck" not in keys, "the bell: the sweep's not-posted lines left out, another summary kept (%s)" % [k for k in keys if k.startswith("alert:")])
    # a live run whose failure was fixed in the pop-up: once closed (its "left" line has nothing), the older entries' note is back
    pg.evaluate("() => { S.notThrough = null; render(); }"); pg.wait_for_timeout(400)
    run(pg, {"11": ["refused", ML]})
    ok(pg.locator(POP).count() == 1, "a posting failing now still opens its pop-up by itself")
    ok(pg.locator("#app [data-nt-note]").count() == 0, "while the pop-up is up: no note")
    pg.evaluate(ANSWER, {"ans": {"11": ["in_tally", ""]}, "kind": None, "vt": None}); pg.wait_for_timeout(1500)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
    ok(pg.locator(POP).count() == 0 and pg.locator("#app [data-fp-left]").count() == 0, "closed, nothing left of the run: no left line")
    ok(pg.locator("#app [data-nt-note]").count() == 1, "the older entries' note is back (%d)" % pg.locator("#app [data-nt-note]").count())
    ctx.close()

    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
print("FAILED: %d" % len(fails) if fails else "all passed")
sys.exit(1 if fails else 0)
