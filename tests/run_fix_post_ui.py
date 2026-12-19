"""python3 run_fix_post_ui.py <shots dir> - Fix and post on the Bank page (made-up data; reuses run_not_through_tabs.py SETUP). Run from tests/."""
import os, re, sys, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
src = open(os.path.join(T, "run_not_through_tabs.py")).read()
SETUP = re.search(r'SETUP = r"""(.*?)"""', src, re.S).group(1)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(T, "..", "app", "dist-test")); PORT = int(os.environ.get("STAB_PORT", 8384))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp"
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
# made-up: two lines name a ledger Tally lacks ("Demo Ofice Rent", a typo of "Office Rent"); one Tally refused, one it holds
TWEAK = r"""async () => {
  const b = S.bank, R = window.__reg, ML = "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Demo Ofice Rent' does not exist!";
  [1, 3, 9, 10, 11].forEach(i => { b.rows[i].ledger = "Demo Ofice Rent"; });
  // 9: a TDS at payment line (opened, not changed here); 10: names it but is not on the card (never changed); 11: sent
  Object.assign(b.rows[9], {tdsAtPay: 300, tdsLedger: "TDS Payable - Professional"}); b.rows[11].state = "sent"; b.rows[11].postJob = "jw";
  const fp = (i) => fpHash(b.rows[i].fp);
  R.forEach(g => { if (g.fincom_id === fp(1)) { g.state = "refused"; g.tally_words = ML; } if (g.fincom_id === fp(3)) { g.state = "needs_review"; g.tally_words = ML; g.job_id = "jq"; } });
  [9, 11].forEach(i => R.push(Object.assign({}, R[0], {fincom_id: fp(i), entry_id: b.rows[i].id, state: "refused", tally_words: ML, job_id: "jq"})));
  window.__before = JSON.stringify({rules: b.rules, hist: b.hist, r10: b.rows[10], r11: b.rows[11], r9: b.rows[9]});
  await PostReg.load(S.coId, true); render(); }"""
with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=2)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.evaluate("() => { POSTED_KEEP_MS = 1e13; }")
    pg.evaluate(SETUP, {"role": "owner", "n": 12, "extra": 0}); pg.wait_for_timeout(1200)
    if pg.locator(".firmsetup-scrim button:has-text('Later')").count(): pg.click(".firmsetup-scrim button:has-text('Later')"); pg.wait_for_timeout(300)
    pg.evaluate(TWEAK); pg.wait_for_timeout(800)
    # a posting run that ends with more entries out opens the tab by itself
    pg.evaluate("() => { const n0 = window.__reg.length; PostRun.active = 1; render(); }"); pg.wait_for_timeout(400)
    pg.evaluate("() => { const g = window.__reg.find(x => x.fincom_id === fpHash(S.bank.rows[6].fp)); g.state = 'refused'; g.tally_words = \"Tally's reply: created 0 of 1: GSTIN of the party is not valid\"; g.job_id = 'jq'; PostRun.active = 0; PostReg.load(S.coId, true).then(render); }")
    pg.wait_for_timeout(1500)
    ok(pg.locator("#app [data-fp-panel]").count() == 1, "the posting ended with more out: Didn't go through opened with Fix and post")
    ok(pg.locator("#app [data-fp-card=bridge]").count() == 0, "lines FinCom thinks may already be in Tally (alike there) are left to the table: no Post now for them")
    card = '#app [data-fp-card="ledger"][data-fp-name="Demo Ofice Rent"]'
    ok(pg.locator(card).count() == 1, "one card for the missing ledger")
    ok("Office Rent" in (pg.locator(card + " [data-fp-use]").first.get_attribute("data-fp-use") or ""), "closest ledger in Tally suggested: Office Rent")
    ok(pg.locator(card + " [data-fp-post]").count() == 0, "before the fix: no Post now")
    ok(pg.locator(card + " [data-fp-check]").count() == 1 and "Alt+O (Import) › Exceptions" in pg.inner_text(card + " [data-fp-steps]") and "Display More Reports" not in pg.inner_text("#app [data-fp-panel]"), "the held one: steps in Tally and I've done it — check Tally")
    body = pg.inner_text("#app [data-fp-panel]")
    ok(not re.search(r"PC-SECRET|SECRET\\\\|asha", body), "no computer names or Windows logins")
    pg.locator(card).scroll_into_view_if_needed(); pg.evaluate("() => window.scrollTo(0, 0)")
    pg.screenshot(path=os.path.join(OUT, "fix-post-1.png"))
    pg.click(card + " [data-fp-use]"); pg.wait_for_timeout(800)
    ok(pg.evaluate("() => [1, 3].every(i => S.bank.rows[i].ledger === 'Office Rent')"), "Use: the card's own lines now use Office Rent")
    after = pg.evaluate("() => { const b = S.bank, x = JSON.parse(window.__before); return {rules: JSON.stringify(b.rules) === JSON.stringify(x.rules), hist: JSON.stringify(b.hist) === JSON.stringify(x.hist), r10: JSON.stringify(b.rows[10]) === JSON.stringify(x.r10), r11: JSON.stringify(b.rows[11]) === JSON.stringify(x.r11), r9: JSON.stringify(b.rows[9]) === JSON.stringify(x.r9), tds: b.rows[9].tdsAtPay}; }")
    ok(after["r9"] and after["tds"] == 300, "the TDS at payment line is untouched (%s)" % after)
    ok(after["r10"], "a line naming it that is not on the card is untouched")
    ok(after["r11"], "the sent line is untouched")
    ok(after["rules"] and after["hist"], "no rule written and nothing learnt")
    ok("remembered" not in pg.inner_text("body"), "no remembered pop-up")
    ok(pg.evaluate("() => !FCNotThrough.ntList('bank').rows.some(x => x.id === 's1-11')") and pg.locator(card + " [data-fp-open-entry]").count() == 1 and pg.locator(card + " [data-fp-chosen]").count() == 0 and pg.locator(card + " [data-fp-part]").count() == 1, "the TDS line: Open the entry (the sent one is not on the card at all); the card is not called fixed")
    ok(pg.locator(card + " [data-fp-post='1']").count() == 1, "Post now (1) for the refused one re-ledgered here (nothing in Tally)")
    ok("change ledger" in pg.inner_text(card + " [data-fp-steps]"), "the held one: change the ledger in Tally's Import Exceptions and accept it")
    pg.screenshot(path=os.path.join(OUT, "fix-post-2.png"))
    # Post now goes through the page's own posting (postBankToTally), only the refused line
    pg.evaluate("() => { window.__sent = []; window.postBankToTally = async (ids) => { window.__sent.push(ids); }; }")
    pg.click(card + " [data-fp-post]"); pg.wait_for_timeout(400)
    pg.click(".modal button:has-text('Post now'), [role=dialog] button:has-text('Post now')"); pg.wait_for_timeout(800)
    ok(pg.evaluate("() => JSON.stringify(window.__sent)") == '[["s1-1"]]', "Post now: the refused line only, by the page's own posting (%s)" % pg.evaluate("() => JSON.stringify(window.__sent)"))
    # check Tally: the held one asks the bridge (tally_post_settle_ask), nothing sent
    pg.click(card + " [data-fp-check]"); pg.wait_for_timeout(800)
    rpc = pg.evaluate("() => window.__rpc.filter(x => /settle_ask|check_confirm/.test(x[0])).map(x => x[0])")
    ok(rpc == ["tally_post_settle_ask"], "I've done it — check Tally: one look in Tally, nothing sent (%s)" % rpc)
    # 2.5.39 (migration 259): what Tally's parked list says, beside the held entry, on the card and in its row (IST date)
    pg.evaluate("""async () => { window.__rpc0 = window.__rpc.length; window.__pkAt = new Date(Date.now() + 60000).toISOString(); const fp = fpHash(S.bank.rows[3].fp), g = window.__reg.find(x => x.fincom_id === fp); g.book_id = 'bk-demo-1';
      const ra0 = TCloud.restAll; TCloud.restAll = async (u) => /^tally_parked_lists/.test(u) ? (window.__pkAsked = (window.__pkAsked || []).concat([u]),
        [{read_at: window.__pkAt, ok: true, more: false, items: [[fp, 'Referenced master is missing', '20261205', 'Payment', '', 'g-1']]}]) : ra0(u);
      await PostReg.load(S.coId, true); render(); }""")
    pg.wait_for_timeout(1200)
    want = "Seen parked in Tally’s Import Exceptions on " + pg.evaluate("() => { const d = new Date(Date.parse(window.__pkAt) + 19800000); return String(d.getUTCDate()).padStart(2, '0') + '-' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()] + '-' + d.getUTCFullYear(); }") + ": Referenced master is missing."
    ok(pg.locator(card + " [data-fp-parked]").count() == 1 and want in pg.inner_text(card + " [data-fp-parked]"), "Fix and post: the held entry's line from Tally's parked list (%s)" % (pg.inner_text(card + " [data-fp-parked]") if pg.locator(card + " [data-fp-parked]").count() else "none"))
    ok(want in pg.inner_text('#app [data-nt-row="s1-3"]'), "Didn't go through: the same line in the entry's row")
    ok(pg.evaluate("() => (window.__pkAsked || []).length === 1 && /book_id=eq\\.bk-demo-1/.test(window.__pkAsked[0])"), "the list read once, for the entry's own book (%s)" % pg.evaluate("() => window.__pkAsked"))
    n_rpc = pg.evaluate("() => window.__rpc.slice(window.__rpc0).map(x => x[0])"); ok(not [f for f in n_rpc if re.search(r"settle|resend|confirm|resolve|post_|send|close|delete", f)], "nothing sent, settled or closed by the list: %s" % n_rpc)
    pg.screenshot(path=os.path.join(OUT, "fix-post-3-parked.png"))
    # (the independent review) the entry changed after the bridge read Tally: nothing said of it
    pg.evaluate("""async () => { const g = window.__reg.find(x => x.fincom_id === fpHash(S.bank.rows[3].fp)); g.changed_at = new Date(Date.parse(window.__pkAt) + 60000).toISOString(); await PostReg.load(S.coId, true); render(); }""")
    pg.wait_for_timeout(800)
    ok(pg.locator(card + " [data-fp-parked]").count() == 0 and "parked" not in pg.inner_text('#app [data-nt-row="s1-3"]'), "changed after the read: no parked line")
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
print("FAILED: %d" % len(fails) if fails else "all passed")
sys.exit(1 if fails else 0)
