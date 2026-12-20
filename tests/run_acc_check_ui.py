"""python3 tests/run_acc_check_ui.py - the accuracy checks before posting (next-accuracy-checks), in the built app: postings
through Bridge.post (src/js/24) for a made-up client, sent to a stand-in for FinCom's cloud queue (CloudPost.run, captured),
every name invented. One entry per check type:
  a. an item at 17% (no GST rate): held;   b. IGST from a Delhi supplier to a Delhi client: held, the fix offered;
  c. a bill set as professional fees (194J) whose TDS goes to the 194C ledger: held;
  d. a supplier's bill number already in the client's Tally books this year: held;   and a clean bill that goes.
The one question at the press: an owner sees Hold / the fix / Post anyway; the fix sends CGST + SGST adding up; Post anyway
is written to the activity log; Hold answers "Not sent (check before posting): ..."; a member who is not an owner gets no
Post anyway. A warning (12% where the client's books have the HSN at 18%) goes with a line on the page, never held.
Screenshots (deviceScaleFactor 2) to ACC_SHOTS (default: the scratchpad given, else /tmp). STAB_PORT (8381)."""
import os, re, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("STAB_PORT") or 8381)
SHOTS = os.environ.get("ACC_SHOTS") or "/tmp"
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"

SETUP = r"""(role) => {
  const c = newCompany({name: 'Made Up Traders', gstin: '07AAACM1234A1ZA'}); c.id = c.id || 'c-made-up'; S.companies[c.id] = c; S.coId = c.id;
  const L = ['Demo Delhi Supplier', 'Demo Mumbai Supplier', 'Demo Consultant', 'Demo Old Supplier', 'Demo Clean Supplier'].map((n) => ({name: n, group: 'Sundry Creditors'}))
    .concat([{name: 'Purchase', group: 'Purchase Accounts'}, {name: 'Professional Fees', group: 'Indirect Expenses'},
      {name: 'Input IGST', group: 'Duties & Taxes'}, {name: 'Input CGST', group: 'Duties & Taxes'}, {name: 'Input SGST', group: 'Duties & Taxes'}, {name: 'TDS 194C Payable', group: 'Duties & Taxes'}]);
  Ledgers.st[c.id] = {list: L, at: new Date().toISOString(), src: 'cloud'}; Ledgers.load = async () => ({ok: true, same: true});
  S.account = Object.assign({}, S.account || {}, {me: {role}});
  S.data[c.id] = {parties: {}, loaded: true, entries: {
    eA: {id: 'eA', status: 'approved', x: {vendorName: 'Demo Delhi Supplier', vendorGstin: '07AAAAA3333A1ZM', invoiceNo: 'A-17', invoiceDate: '2026-11-10', items: [{hsn: '8471', gstRate: 17}]}},
    eC: {id: 'eC', status: 'approved', natureId: 'professional', snapshot: {lines: []}, x: {vendorName: 'Demo Consultant', vendorPan: 'AAAPZ1234C', invoiceNo: 'C-1', invoiceDate: '2026-11-10', items: []}},
    eW: {id: 'eW', status: 'approved', x: {vendorName: 'Demo Clean Supplier', vendorGstin: '07AAAAA6666A1Z4', invoiceNo: 'W-1', invoiceDate: '2026-11-10', items: [{hsn: '84713010', gstRate: 12}]}}}};
  ClosedP.gate = async () => [];
  ClosedP.booksOf = async () => ({vouchers: [{date: '20260601', type: 'Purchase', no: '12', ref: 'INV/0077', party: 'Demo Old Supplier', gstin: '07AAAAA4444A1ZG', narr: '', ent: []}]
    .concat(Array.from({length: 4}, (_, i) => ({date: '2026070' + (i + 1), type: 'Purchase', no: 'h' + i, ref: 'H' + i, party: 'Demo Clean Supplier', narr: '', ent: [{l: 'Purchase', a: -100, h: '84713010', gr: 18}]})))});
  window.__sent = []; window.__audit = []; window.postToProblem = () => ''; window.postToFromLink = async () => '';
  window.auditEvent = (what, detail) => { window.__audit.push({what, detail}); };
  TCloud.on = () => true; TCloud.has = () => true; TCloud.status = async () => ({}); TCloud.st[c.id] = Object.assign({}, TCloud.st[c.id], {books: [{book: 'b-made-up'}]});
  globalThis.FCOffAsk = async () => true;
  CloudPost.run = async (cid, payload) => { window.__sent.push(JSON.parse(JSON.stringify(payload))); return {ok: true, results: [].concat(payload.masters, payload.vouchers).map((x) => ({id: x.id, ok: true}))}; };
  window.__toasts = []; const t = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t && t(m); };
  return c.id; }"""
def vch(vid, party, gstin, lines, ref="", typ="Purchase"):
    L = "".join("<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>%s</LEDGERNAME>\n<ISDEEMEDPOSITIVE>%s</ISDEEMEDPOSITIVE>\n<AMOUNT>%.2f</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n" % (n, "Yes" if a < 0 else "No", a) for n, a in lines)
    return {"id": vid, "xml": '<VOUCHER VCHTYPE="%s" ACTION="Create">\n<DATE>20261110</DATE>\n<VOUCHERTYPENAME>%s</VOUCHERTYPENAME>\n<VOUCHERNUMBER>%s</VOUCHERNUMBER>\n%s<PARTYLEDGERNAME>%s</PARTYLEDGERNAME>\n%s<NARRATION>made up | TDSDesk:%s</NARRATION>\n%s</VOUCHER>\n'
            % (typ, typ, vid, "<REFERENCE>%s</REFERENCE>\n" % ref if ref else "", party, "<PARTYGSTIN>%s</PARTYGSTIN>\n" % gstin if gstin else "", vid, L)}
VS = [vch("eA", "Demo Delhi Supplier", "07AAAAA3333A1ZM", [("Demo Delhi Supplier", 1170), ("Purchase", -1000), ("Input CGST", -85), ("Input SGST", -85)], "A-17"),
      vch("eB", "Demo Delhi Supplier", "07AAAAA3333A1ZM", [("Demo Delhi Supplier", 1180.01), ("Purchase", -1000), ("Input IGST", -180.01)], "B-5"),
      vch("eC", "Demo Consultant", "", [("Demo Consultant", 45000), ("Professional Fees", -50000), ("TDS 194C Payable", 5000)], "C-1"),
      vch("eD", "Demo Old Supplier", "07AAAAA4444A1ZG", [("Demo Old Supplier", 1180), ("Purchase", -1000), ("Input CGST", -90), ("Input SGST", -90)], "INV77"),
      vch("eW", "Demo Clean Supplier", "07AAAAA6666A1Z4", [("Demo Clean Supplier", 1120), ("Purchase", -1000), ("Input CGST", -60), ("Input SGST", -60)], "W-1")]
POST = """([vs]) => { window.__po = null; Bridge.post({company: 'Made Up Traders', client: CO().id, masters: [], vouchers: vs}).then((x) => { window.__po = x; }, (e) => { window.__po = {err: e && (e.message || e.code)}; }); return true; }"""

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1180, "height": 900}, device_scale_factor=2); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), lambda r: r.abort("connectionrefused"))
    E = lambda js, *a: pg.evaluate(js, *a)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(1500); E(READY); pg.wait_for_timeout(1200)
    E(SETUP, "owner")
    E(POST, [VS])
    pg.wait_for_selector("#confirmBox [data-acc-holds]", timeout=10000)
    box = re.sub(r"\s+", " ", pg.inner_text("#confirmBox"))
    subs = E("() => Array.from(document.querySelectorAll('#confirmBox .acc-hold')).map((x) => x.dataset.accSub)")
    ok(subs == ["acc_gst_rate", "acc_gst_type", "acc_tds_section", "acc_dup_bill"], "one question, the four held entries, one per check type (%s)" % subs)
    ok("17%" in box and "IGST is charged" in box and "194C" in box and "194J" in box and "INV/0077" not in box and "in Tally (Purchase 12 01-06-2026)" in box, "in plain words, each with what to do (%s)" % box[:300])
    ok(pg.locator("#confirmBox [data-acc-pick='1'] option[value=fix]").count() == 1 and pg.locator("#confirmBox [data-acc-pick='0'] option[value=fix]").count() == 0, "the fix offered only where there is one (the tax heads)")
    ok(pg.locator("#confirmBox option[value=post]").count() == 4 and pg.locator("#confirmBox [data-acc-owner-only]").count() == 0, "an owner may post each anyway")
    pg.locator("#confirmBox .cbx").screenshot(path=os.path.join(SHOTS, "acc-check-1-holds.png"))
    pg.select_option("#confirmBox [data-acc-pick='1']", "fix"); pg.select_option("#confirmBox [data-acc-pick='3']", "post")
    pg.locator("#confirmBox .cbx").screenshot(path=os.path.join(SHOTS, "acc-check-2-choices.png"))
    pg.click("#confirmBox [data-cbx=yes]"); pg.wait_for_function("() => window.__po", timeout=10000)
    sent = E("() => window.__sent"); po = E("() => window.__po")
    ids = [v["id"] for v in sent[0]["vouchers"]] if sent else []
    ok(ids == ["eB", "eD", "eW"], "sent: the fixed one, the one posted anyway, the clean one (%s)" % ids)
    xb = sent[0]["vouchers"][0]["xml"] if sent else ""
    ok("<LEDGERNAME>Input CGST</LEDGERNAME>" in xb and "<AMOUNT>-90.00</AMOUNT>" in xb and "<AMOUNT>-90.01</AMOUNT>" in xb and "Input IGST" not in xb, "the fix: IGST to CGST + SGST, the paisa on SGST")
    held = {r["id"]: r.get("message", "") for r in (po or {}).get("results", []) if not r.get("ok")}
    ok(set(held) == {"eA", "eC"} and all(m.startswith("Not sent (check before posting): ") for m in held.values()), "the held ones answered in words (%s)" % held)
    au = E("() => window.__audit")
    ok(len(au) == 1 and au[0]["what"] == "post_anyway_check" and "eD" in au[0]["detail"] and "acc_dup_bill" in au[0]["detail"], "Post anyway written to the activity log (%s)" % au)
    ts = E("() => window.__toasts")
    ok(any("sent with a note" in t and "18%" in t for t in ts), "the warning: a line on the page, the entry sent (%s)" % ts[-2:])
    pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(SHOTS, "acc-check-3-warning.png"), clip={"x": 0, "y": 600, "width": 1180, "height": 300})
    # the page's own words for the held one (the post reasons' table)
    w = E("() => (typeof postReason === 'function' ? postReason : (globalThis.FCPostReason || (() => null)))")
    # a member who is not an owner: no Post anyway
    E(SETUP, "staff"); E(POST, [VS[3:4]])
    pg.wait_for_selector("#confirmBox [data-acc-holds]", timeout=10000)
    ok(pg.locator("#confirmBox option[value=post]").count() == 0 and pg.locator("#confirmBox [data-acc-owner-only]").count() == 1, "staff: no Post anyway, said so")
    pg.locator("#confirmBox .cbx").screenshot(path=os.path.join(SHOTS, "acc-check-4-staff.png"))
    pg.click("#confirmBox [data-cbx=yes]"); pg.wait_for_function("() => window.__po", timeout=10000)
    ok(not E("() => window.__sent").__len__() or not E("() => window.__sent")[0]["vouchers"], "   held, nothing sent")
    br.close()
print("\n%d failed, %d page errors" % (len(fails), len(errors)))
for e in errors[:5]: print("  page error:", e[:300])
sys.exit(1 if fails or errors else 0)
