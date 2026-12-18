"""python3 tests/run_presend_ui.py - the check before anything goes to Tally, in the built app (next-no-exceptions): a
posting through Bridge.post (src/js/24) for a made-up client whose copy of Tally's ledgers is held, sent to a stand-in for
FinCom's cloud queue (CloudPost.run, captured), every name invented:
  1. a ledger written differently (Pvt Ltd, case, spaces, M/s) goes with Tally's exact name; nothing created for it;
  2. a ledger truly missing goes first in the same posting, as a LEDGER master under its group (Sundry Creditors for a
     purchase's party), with no "Create and post" question (the owner, 18-Dec-2026); one of no known kind goes under
     Indirect Expenses and the entry and the page say "FinCom made ledger X under Indirect Expenses; move it if needed";
  3. two of Tally's ledgers alike: that entry is answered "Not sent: ..." with both names, the others go;
  4. legacy.js loads the check from its own file (preSendGlue) only on the first posting.
Run on the React build (app/dist-test, or TDSDESK_SITE). PRESEND_PORT (8633)."""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("PRESEND_PORT") or 8633)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"

SETUP = r"""() => {
  const c = newCompany({name: 'Made Up Widgets'}); c.id = c.id || 'c-made-up'; S.companies[c.id] = c; S.coId = c.id;
  Ledgers.st[c.id] = {list: [{name: 'Alpha Traders Private Limited', group: 'Sundry Creditors'}, {name: 'Purchase 18%', group: 'Purchase Accounts'}, {name: 'Input IGST', group: 'Duties & Taxes'},
    {name: 'Kappa Pvt Ltd', group: 'Sundry Creditors'}, {name: 'K.A.P.P.A. Private Limited', group: 'Sundry Creditors'}], at: new Date().toISOString(), src: 'cloud'};
  window.__sent = []; window.postToProblem = () => ''; window.postToFromLink = async () => '';
  TCloud.on = () => true; TCloud.has = () => true; TCloud.status = async () => ({}); TCloud.st[c.id] = Object.assign({}, TCloud.st[c.id], {books: [{book: 'b-made-up'}]});
  globalThis.FCOffAsk = async () => true; if (typeof ClosedP === 'object') ClosedP.gate = async () => [];
  Ledgers.load = async () => ({ok: true, same: true});
  CloudPost.run = async (cid, payload) => { window.__sent.push(JSON.parse(JSON.stringify(payload))); return {ok: true, results: [].concat(payload.masters, payload.vouchers).map((x) => ({id: x.id, ok: true}))}; };
  return c.id; }"""
VCH = lambda vid, party: ('<VOUCHER VCHTYPE="Purchase" ACTION="Create">\n<DATE>20261101</DATE>\n<VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>\n<PARTYLEDGERNAME>%s</PARTYLEDGERNAME>\n'
  '<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>%s</LEDGERNAME>\n<AMOUNT>118.00</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>purchase  18%%</LEDGERNAME>\n<AMOUNT>-100.00</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n'
  '<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>INPUT IGST</LEDGERNAME>\n<AMOUNT>-18.00</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n</VOUCHER>\n') % (party, party)

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    loaded = []
    pg.on("request", lambda r: loaded.append(r.url) if "preSendGlue" in r.url else None)
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), lambda r: r.abort("connectionrefused"))
    E = lambda js, *a: pg.evaluate(js, *a)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(1500); E(READY); pg.wait_for_timeout(1200)
    cid = E(SETUP)
    ok(not loaded, "the check's file is not fetched before a posting")
    vs = [{"id": "e1", "xml": VCH("e1", "M/s ALPHA TRADERS PVT. LTD.")}, {"id": "e2", "xml": VCH("e2", "New Made-up Supplier")}, {"id": "e3", "xml": VCH("e3", "KAPPA PRIVATE LIMITED")},
          {"id": "e4", "xml": VCH("e4", "Alpha Traders Private Limited").replace("<LEDGERNAME>purchase  18%</LEDGERNAME>", "<LEDGERNAME>Zeta Made Up Widgets</LEDGERNAME>")}]
    E("() => { window.__toasts = []; const t = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t && t(m); }; return true; }")
    E("""([vs]) => { window.__po = null; Bridge.post({company: 'Made Up Widgets', client: CO().id, masters: [], vouchers: vs}).then((x) => { window.__po = x; }, (e) => { window.__po = {err: e && (e.message || e.code)}; }); return true; }""", [vs])
    pg.wait_for_timeout(300)
    ok(pg.locator("#confirmBox [data-create-masters]").count() == 0, "no “Create and post” question for a ledger the check found missing (the owner's rule)")
    pg.wait_for_function("() => window.__po", timeout=10000)
    sent = E("() => window.__sent"); po = E("() => window.__po")
    ok(len(sent) == 1, "one posting queued")
    if sent:
        s = sent[0]; ms = [m["id"] for m in s["masters"]]; ids = [v["id"] for v in s["vouchers"]]
        ok(ms[:1] == ["led:New Made-up Supplier"] and "<PARENT>Sundry Creditors</PARENT>" in s["masters"][0]["xml"], "the missing ledger first, in the same posting, under Sundry Creditors: %s" % ms)
        ok("led:Zeta Made Up Widgets" in ms and "<PARENT>Indirect Expenses</PARENT>" in s["masters"][ms.index("led:Zeta Made Up Widgets")]["xml"], "a ledger of no known kind: Indirect Expenses, as a last resort")
        ok(ids == ["e1", "e2", "e4"], "the ambiguous entry not sent; the others go: %s" % ids)
        n4 = [v for v in s["vouchers"] if v["id"] == "e4"]
        ok(n4 and n4[0].get("note") == "FinCom made ledger Zeta Made Up Widgets under Indirect Expenses; move it if needed.", "the entry carries the note: %s" % (n4 and n4[0].get("note")))
        x1 = s["vouchers"][0]["xml"]
        ok("<PARTYLEDGERNAME>Alpha Traders Private Limited</PARTYLEDGERNAME>" in x1 and "<LEDGERNAME>Purchase 18%</LEDGERNAME>" in x1 and "<LEDGERNAME>Input IGST</LEDGERNAME>" in x1,
           "Tally's exact names: Alpha Traders Private Limited, Purchase 18%, Input IGST")
    ts = E("() => window.__toasts")
    ok(any("FinCom made ledger Zeta Made Up Widgets under Indirect Expenses; move it if needed." in t for t in ts), "said on the page: %s" % ts[-1:])
    r3 = [r for r in (po or {}).get("results", []) if r.get("id") == "e3"]
    ok(r3 and not r3[0].get("ok") and "Kappa Pvt Ltd" in r3[0].get("message", "") and "K.A.P.P.A. Private Limited" in r3[0].get("message", ""), "e3 answered: %s" % (r3[0].get("message", "")[:140] if r3 else po))
    # a master the page itself adds (not found missing by the check) is still asked about
    E("""() => { window.__po = null; PostGate.ok = null; Bridge.post({company: 'Made Up Widgets', client: CO().id, masters: [{id: 'led:Page Made Ledger', xml: '<LEDGER NAME="Page Made Ledger" ACTION="Create">\\n<NAME.LIST>\\n<NAME>Page Made Ledger</NAME>\\n</NAME.LIST>\\n<PARENT>Sundry Debtors</PARENT>\\n</LEDGER>\\n'}], vouchers: []}).then((x) => { window.__po = x; }, (e) => { window.__po = {err: e && (e.message || e.code)}; }); return true; }""")
    try:
        pg.wait_for_selector("#confirmBox [data-create-masters]", timeout=8000); ok(True, "a ledger the page adds is still asked about (Create and post)")
        pg.locator("#confirmBox button").filter(has_text=re.compile("^Cancel$")).first.click(); pg.wait_for_function("() => window.__po", timeout=8000)
    except Exception as e: ok(False, "a ledger the page adds is still asked about: %s" % str(e)[:120])
    ok(len(loaded) == 1, "the check's own file fetched on the first posting (%d)" % len(loaded))
    # 5. speed in the page, end to end through the glue (FCPreSend): 1,000 entries, 5,001 ledgers; all there, and one
    # missing (the one re-read of the copy stood in for: its own time is FinCom's cloud's, measured apart)
    ms = E("""async () => { const cid = CO().id, L = []; for (let i = 0; i < 5000; i++) L.push({name: 'Sample Party ' + i + ' Private Limited', group: 'Sundry Creditors'}); L.push({name: 'HDFC Sample Bank', group: 'Bank Accounts'});
      Ledgers.st[cid] = {list: L, at: new Date().toISOString(), src: 'cloud'}; let reads = 0; Ledgers.load = async () => { reads++; return {ok: true, same: true}; };
      const vx = (i, p) => '<VOUCHER VCHTYPE="Payment" ACTION="Create">\\n<DATE>20261101</DATE>\\n<PARTYLEDGERNAME>' + p + '</PARTYLEDGERNAME>\\n<ALLLEDGERENTRIES.LIST>\\n<LEDGERNAME>' + p + '</LEDGERNAME>\\n<AMOUNT>-1.00</AMOUNT>\\n</ALLLEDGERENTRIES.LIST>\\n<ALLLEDGERENTRIES.LIST>\\n<LEDGERNAME>HDFC Sample Bank</LEDGERNAME>\\n<AMOUNT>1.00</AMOUNT>\\n</ALLLEDGERENTRIES.LIST>\\n</VOUCHER>\\n';
      const vs = []; for (let i = 0; i < 1000; i++) vs.push({id: 's' + i, xml: vx(i, i % 10 ? 'Sample Party ' + i + ' Private Limited' : 'SAMPLE PARTY ' + i + ' PVT LTD')});
      await FCPreSend({company: 'Made Up Widgets', masters: [], vouchers: vs.slice(0, 2)}, CO(), []);   // the chunk loaded first
      const t = (f) => { const a = performance.now(); return f().then(() => performance.now() - a); };
      const all = []; for (let k = 0; k < 3; k++) all.push(await t(() => FCPreSend({company: 'Made Up Widgets', masters: [], vouchers: vs}, CO(), [])));
      const vs2 = vs.slice(); vs2[5] = {id: 'm1', xml: vx(5, 'Brand New Made Up Vendor')};
      const miss = await t(() => FCPreSend({company: 'Made Up Widgets', masters: [], vouchers: vs2}, CO(), []));
      return {all: Math.min(...all), worst: Math.max(...all), miss, reads}; }""")
    print("  speed in the page: 1,000 entries %.1f ms (worst of 3: %.1f), with one missing (re-read stood in) %.1f ms, re-reads %d" % (ms["all"], ms["worst"], ms["miss"], ms["reads"]))
    ok(ms["worst"] < 30 and ms["miss"] < 30 and ms["reads"] == 1, "the check end to end under 30 ms a 1,000-entry posting, one re-read only when something is missing")
    br.close()
print("\n%d failed, %d page errors" % (len(fails), len(errors)))
for e in errors[:5]: print("  page error:", e[:300])
sys.exit(1 if fails or errors else 0)
