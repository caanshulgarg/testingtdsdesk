"""python3 tests/run_ux_wave2.py - UX wave 2 (the owner: "it should work like SaaS that nobody needs training for": connect
Tally, then accounting, then GST and TDS). In the built app (TDSDESK_SITE, default app/dist-test), the new look, signed out
then signed in with FinCom's cloud stood in for (tests/run_tally_firstlink.py's SETUP), made-up clients and the made-up
books of tests/fixtures/books; FinCom Bridge on this computer is never there (every request to 127.0.0.1 refused).
Every name is invented.
  1. One Tally page. Not connected: ONE card "Connect Tally in 3 steps" (Download FinCom Bridge, Run it, Open Tally),
     Download FinCom Bridge the one primary button above the fold, nothing else there but "Advanced (for support)"
     (closed; the six steps, the clients' table, this computer's ports are inside it); the page short (no 1,900 px);
     each step ticks by itself (Download pressed: 1; the bridge found and connecting: 2). Connected (the firm's bridge heard
     now): the companies seen in Tally with a tick box each and "Add N as clients" (one click adds and links them), then a
     books line a client. The boxes elsewhere lead to this page ("Open the Tally page"), not "step 3 of 6".
  2. Pre-check before posting: the ledgers an entry needs that FinCom's copy of Tally lacks ("Tally doesn't have: X, Y",
     "Create them in Tally and post": a LEDGER master by the existing Import, with its group); a group FinCom cannot tell:
     listed, nothing sent; the copy empty or unknown: nothing held back. (Payroll's employees: tests/run_payroll_flow.py.)
  3. Bridge off: the posting bridge not heard for over 3 minutes, Bridge.post asks first ("FinCom Bridge is off on
     <its label>: your entries will wait until it's back", "Post anyway (they'll wait)"), never a computer's or Windows
     name; Cancel queues nothing. Home says nothing of postings waiting for Tally (the owner, 30-Dec-2026: "don't show
     these as errors.. when someone wants to post it only then"); the posting page still shows each one under Ready to
     post with its grey "Waiting for Tally …" line.
  4. GST/TDS ledgers: the near-certain ones (the ledger check's "high", agreeing with the master) accepted by FinCom,
     shown folded as "Matched by FinCom (N) — review"; only the rest asked (the count on the TDS page drops).
Screenshots (1440x900, scale 2) when SHOTS is set: SHOTS/ux2-<name>-<TAG>.png (TAG: after, or $TAG). UX2_PORT (8621)."""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ.setdefault("TDSDESK_DATA", os.path.join(HERE, "fixtures", "books"))   # made-up books only
from playwright.sync_api import sync_playwright
from books_data import CACHE
import run_tally_firstlink as FLT   # its stand-in for FinCom's cloud (SETUP, FRESH, dev, cos)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UX2_PORT") or 8621)
SHOTS, TAG = os.environ.get("SHOTS", ""), os.environ.get("TAG", "after")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the page's main view: everything but Advanced (for support)
MAIN = "() => { const a = document.querySelector('#app'); if (!a) return ''; const c = a.cloneNode(true); c.querySelectorAll('[data-for-support]').forEach((x) => x.remove()); document.body.appendChild(c); c.style.position = 'absolute'; c.style.left = '-99999px'; const t = c.innerText; c.remove(); return t.replace(/\\s+/g, ' '); }"
PRIMS = "() => [...document.querySelectorAll('#app .btn.primary, #app button.primary')].filter((b) => b.offsetParent && !b.closest('[data-for-support]')).map((b) => b.innerText.trim())"
SEED_BOOKS = """([books]) => { const c = CO(); c.tan = 'DELT12345A'; const b = Object.assign({loading: false, challans: [], alloc: {}}, books, {cid: c.id});
  S.books = b; S.books.map = Books.mapLedgers(b.vouchers, {}); LedMaster.refresh(S.books); refreshStats(c.id); Store.saveCompany(c); if (typeof saveBooks === 'function') saveBooks(); render(); return b.vouchers.length; }"""
NAMES = ["NWS144", "anshul", "NW144"]
CO_NAMES = ("KESTREL MADE-UP TRADERS (2025-26)", "HERON TEST FOODS PRIVATE LIMITED (2024-25)")   # invented   # the stand-in bridge's computer and Windows login: never on a page here

def main():
    books = json.load(open(CACHE))
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), lambda r: r.abort("connectionrefused"))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"version": "2.5.25", "url": "FinComBridge-Setup-2.5.25.exe", "sha256": "ab" * 32}})))
        pg.route("**/assets/bridge-go/FinComBridge-Setup-*", lambda r: r.fulfill(status=200, content_type="application/octet-stream", body=b"made-up"))
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        def settle(ms=500):
            pg.wait_for_timeout(ms)
            try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=15000)
            except Exception: pass
        def shot(name, full=False):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True); E("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(250)
            pg.screenshot(path=os.path.join(SHOTS, "ux2-%s-%s.png" % (name, TAG)), full_page=full)
        def tryit(name, fn):
            try: fn()
            except Exception as e: ok(False, "%s: %s" % (name, str(e).splitlines()[0][:200]))
        def tally():
            E("() => { S.tallyFocus = ''; S.tallyGuide = {}; S.tallyMore = {}; S.tallyTab = 'computers'; navHome('tally'); }"); settle(2500)

        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(1500); E(READY); settle(1200)
        E("() => { S.firm.firmName = 'Made Up & Co'; Store.saveFirm(); navHome('today'); }"); settle(800)

        def s1a():
            print("== 1. the Tally page, not connected (signed out)")
            tally()
            ok(n("#app [data-t1]") == 1 and "Connect Tally in 3 steps" in txt("#app [data-t1]"), "one card: Connect Tally in 3 steps")
            steps = E("() => [...document.querySelectorAll('#app [data-t1] [data-t1-step] .t1-title')].map((x) => x.innerText.trim())")
            ok(steps == ["Download FinCom Bridge", "Run it", "Open Tally"], "the 3 steps: Download FinCom Bridge, Run it, Open Tally (%s)" % steps)
            prim = E(PRIMS)
            ok(prim == ["Download FinCom Bridge"], "Download FinCom Bridge is the one primary button above the fold (%s)" % prim)
            ok(n("#app [data-tsm-guide]") == 0 and n("#app [data-firstlink]") == 0 and n("#app [data-nl-steps]") == 0 and n("#app [data-tsm-top]") == 0,
               "no second step list, no other card on the main view")
            ok(n("#app [data-for-support][data-support-toggle], #app [data-for-support] [data-support-toggle]") == 1 and n("#app [data-for-support] [data-support-body], #app [data-ux2-adv-body]") == 0, "Advanced (for support): one, closed")
            h = E("() => document.documentElement.scrollHeight")
            ok(h <= 1000, "the page is short: %d px (was about 1,900)" % h)
            shot("tally-connect-signedout")
        tryit("1a", s1a)

        def s1b():
            print("== 1. signed in, no computer heard: the same one card; its steps tick by themselves")
            E(FLT.FRESH); E(FLT.SETUP, [[], []]); E("() => { try { localStorage.removeItem('fincom:ux2:dlAt'); } catch (e) {} navHome('today'); }"); settle(600)
            tally()
            main = E(MAIN)
            ok(n("#app [data-t1]") == 1 and E(PRIMS) == ["Download FinCom Bridge"], "one card, Download the one primary (%s)" % E(PRIMS))
            bad = [w for w in ["Windows login", "own port", "on port", "step 1 of 6", "6 steps"] + NAMES if w in main]
            ok(not bad, "plain words on the main view (%s)" % bad)
            h = E("() => document.documentElement.scrollHeight")
            ok(h <= 1000, "short page signed in too: %d px" % h)
            shot("tally-connect", full=True)
            ok(E("() => document.querySelector('#app [data-t1-step=\"1\"]').hasAttribute('data-t1-done')") is False, "step 1 not ticked before the Download")
            with pg.expect_download(timeout=10000) as dl: pg.click("#app [data-t1-download]")
            settle(600)
            ok(E("() => document.querySelector('#app [data-t1-step=\"1\"]').hasAttribute('data-t1-done') && document.querySelector('#app [data-t1-step=\"2\"]').getAttribute('aria-current') === 'step'"),
               "Download pressed: step 1 ticks, step 2 is the one to do")
            ok("Looking for FinCom Bridge" in txt("#app [data-t1-wait]"), "and it says what it waits for (%s)" % txt("#app [data-t1-wait]"))
            E("() => { window.FCFirstLink.FL.st = 'linking'; render(); return true; }"); settle(400)
            ok(E("() => document.querySelector('#app [data-t1-step=\"2\"]').hasAttribute('data-t1-done')") and n("#app [data-t1-linking]") == 1,
               "the bridge found and connecting: step 2 ticks (%s)" % txt("#app [data-t1-step='2']"))
            E("() => { window.FCFirstLink.FL.st = 'code'; window.FCFirstLink.FL.found = {version: '2.5.25', bridgeId: 'go-made-up'}; render(); return true; }"); settle(400)
            ok(n("#app [data-t1-step='2'] [data-fl-code]") == 1, "a bridge that asks for its code: the code box in step 2")
            E("() => { window.FCFirstLink.reset(); render(); return true; }"); settle(300)
            pg.click("#app [data-t1-check]"); pg.wait_for_selector("#app [data-t1-checked]", timeout=15000)
            ok(bool(txt("#app [data-t1-checked]")), "Check again says what it found (%s)" % txt("#app [data-t1-checked]")[:120])
            pg.click("#app [data-support-toggle]"); settle(1500)
            ok(n("#app [data-for-support] [data-tsm-guide]") == 1 and n("#app [data-for-support] [data-nl-this]") == 1 and n("#app [data-for-support] [data-firstlink]") == 0,
               "Advanced (for support): the six steps and this computer, inside; no second Connect this computer")
            pg.click("#app [data-support-toggle]"); settle(300)
        tryit("1b", s1b)

        def s1c():
            print("== 1. connected (the firm's FinCom Bridge heard now): the companies in Tally, Add N as clients")
            cos = [dict(c, company=nm) for c, nm in zip(FLT.cos(), CO_NAMES)]
            E(FLT.SETUP, [[FLT.dev(opened=CO_NAMES)], cos]); settle(300)
            tally(); settle(1500)
            st = E("() => { const a = document.querySelector('#app [data-ux2-tally]'); return a ? a.getAttribute('data-ux2-tally') : ''; }")
            ok(st == "connected" and n("#app [data-t1-download]") == 0, "connected: no connect card (%s, %d)" % (st, n("#app [data-t1-download]")))
            cos = E("() => [...document.querySelectorAll('#app [data-t1-co]')].map((x) => x.getAttribute('data-t1-co'))")
            ok(len(cos) == 2 and n("#app [data-t1-pick]:checked") == 2, "the 2 companies seen in Tally, each ticked (%s)" % cos)
            ok(txt("#app [data-t1-add]") == "Add 2 as clients" and E(PRIMS) == ["Add 2 as clients"], "Add 2 as clients, the one primary (%s)" % E(PRIMS))
            pg.locator("#app [data-t1-pick]").nth(1).uncheck(); settle(200)
            ok(txt("#app [data-t1-add]") == "Add 1 as client", "untick one: Add 1 as client")
            main = E(MAIN); bad = [w for w in NAMES if w in main]
            ok(not bad, "no computer name or Windows login on the page (%s)" % bad)
            shot("tally-companies")
            pg.click("#app [data-t1-add]")
            pg.wait_for_selector("#app [data-t1-added]", timeout=20000); settle(1200)
            links = E("() => (window.__calls || []).filter((c) => c[0] === 'tally_company_link' || c[0] === 'tally_link_now' || /link/.test(c[0])).map((c) => c[0])")
            names = E("() => Object.values(S.companies).filter((c) => !c.deleted).map((c) => c.name)")
            ok(E("() => document.querySelector('#app [data-t1-added]').getAttribute('data-t1-added')") == "ok" and len(links) >= 1 and len(names) == 1,
               "one click: the client made and linked (%s; %s; %s)" % (txt("#app [data-t1-added]"), links, names))
            ok(n("#app [data-t1-co][data-t1-linked]") == 1 and txt("#app [data-t1-add]") == "Add 1 as client", "the company shows its client; the other still offered")
            pg.wait_for_selector("#app [data-t1-books]", timeout=15000)
            ok(n("#app [data-t1-book]") == 1 and ("Reading from Tally" in txt("#app [data-t1-book]") or "Up to date" in txt("#app [data-t1-book]")), "a books line for the client (%s)" % txt("#app [data-t1-book]"))
            shot("tally-books")
            # the owner (16-Dec): "I am not able to click any company": a linked company opens its client
            cid = E("() => document.querySelector('#app [data-t1-open]').getAttribute('data-t1-open')")
            pg.click("#app [data-t1-open]"); settle(1500)
            ok(E("() => S.cur || (S.open && S.open.id) || ''") == cid or E("() => !!document.querySelector('#app [data-t1-cos]')") is False,
               "clicking a linked company opens its client (%s)" % E("() => location.hash"))
        tryit("1c", s1c)

        def s1d():
            print("== 1. the other surfaces lead to this page")
            ok(E("() => globalThis.FCStepsLabel && globalThis.FCStepsLabel()") == "Open the Tally page" and E("() => globalThis.FCStepLine({n: 3, say: 'Open TallyPrime.'})") == "Tally: Open TallyPrime.",
               "a client's box: “Open the Tally page”, never “Step 3 of 6”")
        tryit("1d", s1d)

        def s2():
            print("== 2. pre-check before posting: the ledgers Tally lacks")
            L = "globalThis.FCTallyLacks"
            v = [{"lines": [{"ledger": "Office Rent", "dr": "100"}, {"ledger": "Rent Payable", "cr": "100"}, {"ledger": "Made-up Bank", "dr": "0"}]}]
            ok(E("([v]) => %s.ledgersLacking(v, null).known === false && %s.ledgersLacking(v, []).known === false" % (L, L), [v]), "the copy unknown or empty: nothing held back (Tally decides)")
            r = E("([v]) => %s.ledgersLacking(v, [{name: 'office rent'}, {name: 'Made-up Bank'}])" % L, [v])
            ok(r["known"] and r["missing"] == ["Rent Payable"], "the copy known: what it lacks (%s)" % r)
            ok(E("() => [%s.groupGuess('Rent Payable'), %s.groupGuess('TDS on Rent 194I'), %s.groupGuess('Staff Welfare'), %s.groupGuess('Made-up Bank')]" % (L, L, L, L)) == ["Current Liabilities", "Duties & Taxes", "Indirect Expenses", ""],
               "the group from the name; a bank: not told")
            E("() => { window.__la = null; %s.lacksAsk(['Rent Payable', 'Staff Welfare'], 'Made Up Traders').then((x) => { window.__la = x; }); }" % L)
            pg.wait_for_selector("#confirmBox [data-tally-lacks]", timeout=5000)
            ok("Tally doesn't have: Rent Payable, Staff Welfare" in txt("#confirmBox") and pg.locator("#confirmBox button:has-text('Create them in Tally and post')").count() == 1,
               "“Tally doesn't have: Rent Payable, Staff Welfare” with one button, Create them in Tally and post")
            shot("lacks")
            pg.click("#confirmBox button:has-text('Create them in Tally and post')"); pg.wait_for_function("() => window.__la", timeout=5000)
            la = E("() => window.__la")
            ok(la["go"] and len(la["masters"]) == 2 and la["masters"][0]["xml"].startswith('<LEDGER NAME="Rent Payable" ACTION="Create">') and "<PARENT>Current Liabilities</PARENT>" in la["masters"][0]["xml"],
               "pressed: two LEDGER masters (the existing Import), each with its group")
            x = E("() => %s.lacksAsk(['Made-up Bank'], 'Made Up Traders')" % L)
            ok(not x["go"] and "Tally doesn't have: Made-up Bank" in x["why"] and "create it in Tally" in x["why"] and n("#confirmBox [data-tally-lacks]") == 0,
               "a group FinCom cannot tell: listed, nothing sent (%s)" % x["why"])
        tryit("2", s2)

        def s3():
            print("== 3. FinCom Bridge off: said before a posting is queued")
            E("() => Rec.openClientTab(Object.values(S.companies).find((c) => !c.deleted).id, 'dash')"); settle(1200)
            cid = E("() => CO().id")
            E("""([cid]) => { const d = window.__devs[0]; const old = new Date(Date.now() - 12 * 60000).toISOString(); d.info.beat.at = old; Object.values(d.info.bridges).forEach((b) => { b.at = old; }); d.last_seen = old;
              TCloud.pane.devices = window.__devs; window.__pt = TCloud.postThrough; TCloud.postThrough = () => TCloud.bridgesHeard()[0]; return true; }""", [cid])
            off = E("() => globalThis.FCBridgeOff(CO())")
            ok(bool(off) and off["label"] and not any(w.lower() in off["label"].lower() for w in NAMES), "the posting bridge not heard for 12 minutes: off, said by its label (%s)" % (off and off["label"]))
            # through Bridge.post's own route to FinCom's cloud: the question first; Cancel queues nothing
            E("""() => { window.__q = 0; window.__bp = [postToProblem, postToFromLink, TCloud.has, CloudPost.run]; window.postToProblem = () => ''; window.postToFromLink = async () => '';
              TCloud.has = () => true; TCloud.st[CO().id] = Object.assign({}, TCloud.st[CO().id], {books: [{book: 'b-1'}]}); CloudPost.run = async () => { window.__q++; return {ok: true, results: []}; };
              PostGate.approve(['Made-up X'], 'Made Up Traders'); window.__po = null; Bridge.post({company: 'Made Up Traders', client: CO().id, masters: [{id: 'led:Made-up X', xml: '<LEDGER NAME="Made-up X" ACTION="Create"></LEDGER>'}], vouchers: []}).then((x) => { window.__po = x || 'done'; }, (e) => { window.__po = e; }); return true; }""")
            try: pg.wait_for_selector("#confirmBox [data-bridge-off]", timeout=8000)
            except Exception: print("   (Bridge.post said: %s; box: %s)" % (str(E("() => JSON.stringify(window.__po)"))[:400], txt("#confirmBox")[:200])); raise
            w = txt("#confirmBox")
            ok(re.search(r"FinCom Bridge is off on .+: your entries will wait until it's back", w) is not None and pg.locator("#confirmBox button:has-text(\"Post anyway (they'll wait)\")").count() == 1,
               "“FinCom Bridge is off on …: your entries will wait until it's back”, Post anyway (they'll wait) (%s)" % w[:160])
            ok(not any(x.lower() in w.lower() for x in NAMES), "no computer name or Windows login in it")
            shot("bridge-off")
            pg.locator("#confirmBox button").filter(has_text=re.compile("^Cancel$")).first.click(); pg.wait_for_function("() => window.__po", timeout=8000)
            po = E("() => window.__po")
            ok(E("() => window.__q") == 0 and isinstance(po, dict) and po.get("code") == "cancelled", "Cancel: nothing queued, said (%s)" % (po if not isinstance(po, dict) else po.get("message")))
            E("() => { CloudPost.run = window.__bp[3]; window.postToProblem = window.__bp[0]; window.postToFromLink = window.__bp[1]; TCloud.has = window.__bp[2]; TCloud.postThrough = window.__pt; return true; }")
            print("== 3. postings waiting for Tally: not on Home, still on the posting page")
            E("""() => { const t = Date.now(); CloudJobs.at = t; CloudJobs.busy = false; CloudJobs.list = [{id: 'j1', client_id: CO().id, company: 'Made Up Traders', status: 'waiting', n: 3, done: 0, created_at: new Date(t - 3 * 3600e3).toISOString(), entry_ids: ['uw1'], items: [{id: 'uw1', state: 'waiting'}]},
              {id: 'j2', client_id: CO().id, company: 'Made Up Traders', status: 'waiting', n: 2, done: 0, created_at: new Date(t - 10 * 60000).toISOString()}, {id: 'j3', client_id: CO().id, status: 'done', n: 4, done: 4, created_at: new Date(t - 5 * 3600e3).toISOString()}];
              navHome('today'); return true; }"""); settle(1200)
            home = E("() => document.querySelector('#app').innerText")
            ok(n("#app [data-home-waiting]") == 0 and "waiting for Tally" not in home and "post by themselves" not in home, "Home: no “N entries waiting for Tally since …” line with waiting postings seeded")
            shot("home-no-waiting")
            # the posting page: a made-up approved bill whose register record is queued (job j1, 3 hours ago)
            E("""async () => { const cid = CO().id, t = (m) => new Date(Date.now() - m * 60000).toISOString();
              const e = newEntry('Manual entry'); e.id = 'uw1'; Object.assign(e.x, {vendorName: 'Made Up Stationers', vendorGstin: '', invoiceNo: 'MS/1', invoiceDate: '2026-12-03', taxable: 950, total: 950});
              e.natureId = 'professional'; e.partyLedger = 'Made Up Stationers'; e.expenseLedger = 'Professional Charges'; e.fileHash = 'fh-uw1'; S.data[cid].entries[e.id] = e; approve(e); e.approvedAt = t(500);
              const g = {fincom_id: 'uw1', entry_id: 'uw1', kind: 'bill', company: CO().postTo || CO().tallyName || CO().name, state: 'queued', master_id: null, id_inferred: false, vch_type: 'Journal', vch_no: '', vch_date: '2026-12-03', amount: 950,
                tally_words: '', job_id: 'j1', source: 'reply', changed_by: null, changed_at: t(180), queued_at: t(180), sent_at: null, settled_at: null, sub_code: null, closed_at: null, closed_as: null, closed_note: null};
              window.__ra = TCloud.restAll; TCloud.restAll = async (u) => /^tally_post_register/.test(u) ? [g] : window.__ra(u);
              for (let i = 0; i < 100 && typeof PostReg === 'undefined'; i++) await new Promise((r) => setTimeout(r, 100));
              await PostReg.load(cid, true); await Rec.openClientTab(cid, 'dash'); return true; }"""); settle(1200)
            E("() => goStep('post', 'bills')"); settle(2000)
            w = txt('#app [data-queue-row="uw1"] [data-nt-wait]')
            ok(n('#app [data-queue-row="uw1"]') == 1 and w.startswith("Waiting for Tally since"), "the posting page: the waiting bill listed, with its grey “Waiting for Tally since …” line (%s)" % w)
            shot("post-waiting")
            E("() => { TCloud.restAll = window.__ra; delete S.data[CO().id].entries.uw1; CloudJobs.list = []; navHome('today'); }"); settle(400)
        tryit("3", s3)

        def s4():
            print("== 4. GST/TDS ledgers: the near-certain ones accepted by FinCom")
            E("() => Rec.openClientTab(Object.values(S.companies).find((c) => !c.deleted).id, 'dash')"); settle(1200)
            nv = E(SEED_BOOKS, [books]); settle(1200)
            ok(nv > 0, "%d made-up entries" % nv)
            before = E("() => { LedPage.ensure(S.books); return TaxLed.pending(S.books, 'all').length; }")
            sure = E("() => { const it = (S.books.ledCheck || {}).items || {}; return TaxLed.pending(S.books, 'all').filter(([n, m]) => it[n] && it[n].s && it[n].s.conf === 'high' && !it[n].s.fromAi && it[n].s.what === m.what).length; }")
            E("() => goClient('books:tds')"); settle(2500)
            E("() => TaxLed.go('tds')"); settle(3000)
            pg.wait_for_selector("#app [data-tax-ledgers]", timeout=20000); settle(2500)
            after = E("() => TaxLed.pending(S.books, 'all').length")
            auto = int(pg.get_attribute("#app [data-tl-auto]", "data-tl-auto") or 0) if n("#app [data-tl-auto]") else 0
            ok(sure > 0 and after < before and auto > 0, "to confirm: %d before, %d after; %d near-certain; Matched by FinCom (%d)" % (before, after, sure, auto))
            ok(n("#app details[data-tl-auto]") == 1 and not E("() => document.querySelector('#app details[data-tl-auto]').open") and re.match(r"^Matched by FinCom \(\d+\) — review$", txt("#app [data-tl-auto-open]")) is not None,
               "shown folded: “Matched by FinCom (N) — review” (%s)" % txt("#app [data-tl-auto-open]"))
            muts = E("() => new Promise((r) => { let k = 0; const o = new MutationObserver((m) => { k += m.length; }); o.observe(document.querySelector('#app'), {subtree: true, childList: true, attributes: true}); setTimeout(() => { o.disconnect(); r(k); }, 2000); })")
            ok(muts < 50, "the Ledgers page is still once drawn (%d changes in 2 s)" % muts)
            pg.click("#app [data-tl-auto-open]", timeout=5000)
            settle(400)
            first = E("() => { const r = document.querySelector('#app details[data-tl-auto] [data-led-unconfirm]'); return r && r.getAttribute('data-led-unconfirm'); }")
            ok(bool(first), "each with Unconfirm")
            shot("ledgers-auto")
            if first:
                pg.click("#app details[data-tl-auto] [data-led-unconfirm='%s']" % first.replace("'", "\\'")); settle(1500)
                ok(E("([n]) => { const m = S.books.map[n]; return !!m && !m.ok && !!m.unok; }", [first]), "Unconfirm: back to confirm, and never matched again by FinCom (%s)" % first)
        tryit("4", s4)
        br.close()

main()
print("\n%d failed, %d page errors" % (len(fails), len(errors)))
for e in errors[:5]: print("  page error:", e[:300])
sys.exit(1 if fails or errors else 0)
