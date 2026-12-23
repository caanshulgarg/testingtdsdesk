"""python3 run_bill_learn.py - bill reading learns per client (the owner, 19-Dec-2026): a field a person changed or an amber
field confirmed is one labelled example (ml_examples task 'bill_field', migration 253: field, read value, corrected value,
the supplier's GSTIN and name key, how it was read; never an image, only to FinCom's own database); a supplier's bill
approved with nothing left to check is remembered for that client (party.mem: GSTIN, name, usual HSN and GST rates, where
the bill number and date sit in the PDF text), so its next bill is filled from it with no Claude call; a remembered value
that conflicts with what is printed is never filled in: the printed one stays, marked amber; another client never sees it.
Offline, made-up clients, suppliers and bills (text PDFs made here); the gateway and the cloud are stubs.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bill_learn.py"""
import os, sys, io, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))); H.log_message = lambda *a, **k: None
PORT = int(os.environ.get("STAB_PORT") or 8381)
srv = http.server.ThreadingHTTPServer(("localhost", PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
SHOTS = os.environ.get("BILLLEARN_SHOTS", "")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

def gstin(body):
    cs = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"; t = 0
    for i, ch in enumerate(body):
        v = cs.index(ch) * (2 if i % 2 else 1); t += v // 36 + v % 36
    return body + cs[(36 - t % 36) % 36]
SUP, CLA, CLB = gstin("07AAZFZ9876Q1Z"), gstin("09AAZCZ1234K1Z"), gstin("27AAZCZ5678L1Z")

# a made-up supplier's text PDF: its bill number sits under "Doc Ref", which the free reader does not take as a bill number
def bill(no, date, client, cgstin, rate=18):
    tax = 1000 * rate / 100
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=(595, 842)); y = 800
    for s in ["ZZ Fern Traders Private Limited", "GSTIN: " + SUP, "TAX INVOICE", "Billed to: " + client, "GSTIN: " + cgstin,
              "Invoice No : Dated : " + date, "Doc Ref " + no, "Description HSN Qty Rate Amount", "Printer paper 4802 10 100.00 1,000.00",
              "Taxable Value 1,000.00", "IGST @ %d%% %.2f" % (rate, tax), "Grand Total {:,.2f}".format(1000 + tax)]:
        c.drawString(40, y, s); y -= 22
    c.showPage(); c.save(); return list(b.getvalue())

SETUP = """() => {
  S.account = {firm: {balance: 100, cloudDocs: false}}; S.firm = Object.assign(S.firm || {}, {cloudDocs: false});
  Cloud.on = () => true; Cloud.fresh = async () => {}; Cloud.sess = () => ({access_token: 't', user_id: 'u1'}); Cloud.cfg = () => ({url: 'https://stub.supabase.co', key: 'k'});
  Cloud.rpc = async () => ({ok: true, balance: 100}); CloudDocs.add = () => {};
  S.freeFirst = true; S.engine = 'api'; S.imgMax = 6; S.sampleReady = true; S.askClaudeNewSupplier = false;
  window.__calls = []; window.__ml = []; window.__out = [];
  // the examples' one way in (ml_examples_add), as the cloud would take them
  const api = Cloud.api;
  Cloud.api = async (path, o) => { if (/ml_examples_add/.test(path)) { window.__ml.push(...o.body.p_rows); return o.body.p_rows.length; } return api.apply(Cloud, arguments); };
  const real = window.fetch;
  window.fetch = async (url, init) => {
    const u = String(url);
    if (!/^https?:\\/\\/localhost/.test(new URL(u, location.href).href)) window.__out.push(u);
    if (!/functions\\/v1\\/gateway/.test(u)) return real(url, init);
    const bd = JSON.parse(init.body || "{}"); if (bd.what !== "claude") return new Response(JSON.stringify({ok: true, charged: 1, balance: 99}), {status: 200});
    window.__calls.push(1);
    return new Response(JSON.stringify({ok: true, charged: 1, balance: 99, data: {content: [{type: 'text', text: JSON.stringify(window.__bill)}], stop_reason: 'end_turn'}}), {status: 200});
  };
}"""
UPLOAD = """async ([cid, name, bytes, answer]) => {
  window.__bill = answer; window.__calls = [];
  const f = new File([new Uint8Array(bytes)], name, {type: 'application/pdf'});
  await enqueueFiles([f], cid);
  const j = S.jobs[S.jobs.length - 1];
  await j.donePromise; await new Promise(r => setTimeout(r, 200));
  const e = j.entryId ? S.data[cid].entries[j.entryId] : null;
  return {status: j.status, msg: j.msg || '', method: j.method, calls: window.__calls.length, id: e && e.id,
    x: e && {no: e.x.invoiceNo, date: e.x.invoiceDate, gstin: e.x.vendorGstin, name: e.x.vendorName, igst: e.x.igst, total: e.x.total}, unsure: e ? (e.uncertain || []).slice() : null, mem: e ? e.supMem || null : null};
}"""
CLAUDE = {"vendorName": "ZZ Fern Traders Private Limited", "vendorGstin": SUP, "buyerGstin": CLA, "invoiceNo": "FT-778I", "invoiceDate": "2026-11-05",
          "taxableValue": 1000, "cgst": 0, "sgst": 0, "igst": 180, "totalAmount": 1180, "description": "Printer paper", "natureId": "none", "confidence": 0.9,
          "items": [{"desc": "Printer paper", "hsn": "4802", "qty": 10, "rate": 100, "taxable": 1000, "gstRate": 18}], "uncertainFields": ["invoiceDate"]}
OPEN = "async ([cid, id]) => { await openCompany(cid); S.tab = 'invoices'; S.filter = 'draft'; S.selected = id; S.reviewTable = false; S.step = null; render(); await new Promise(r => setTimeout(r, 600)); }"

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1400, "height": 950}, device_scale_factor=2); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
    mk = "([n, g]) => { const c = newCompany({name: n, gstin: g}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; return c.id; }"
    A = pg.evaluate(mk, ["ZZ Learn Client Co", CLA]); B = pg.evaluate(mk, ["ZZ Other Client Co", CLB])
    pg.evaluate("(cid) => openCompany(cid).then(() => goStep('review', 'bills'))", A); pg.wait_for_timeout(800)
    pg.evaluate(SETUP)
    up = lambda cid, name, b, ans: pg.evaluate(UPLOAD, [cid, name, b, ans])

    print("1. a new supplier's first bill: read by Claude; a correction and a confirmed amber field are examples")
    r1 = up(A, "fern-a.pdf", bill("FT-7781", "05-11-2026", "ZZ Learn Client Co", CLA), CLAUDE)
    ok(r1["calls"] == 1 and r1["x"]["no"] == "FT-778I" and "invoiceDate" in r1["unsure"], "the free reader could not find the bill number: Claude read it, as FT-778I (%s)" % r1)
    pg.evaluate(OPEN, [A, r1["id"]])
    box = pg.locator('#app label:has-text("Invoice no.") input'); box.click(); box.fill("FT-7781"); pg.wait_for_timeout(500)
    pg.evaluate("doAct('fieldsOk')"); pg.wait_for_timeout(300)
    pg.evaluate("(id) => approve(D().entries[id])", r1["id"]); pg.wait_for_timeout(300)
    pg.wait_for_function("() => window.__ml.length >= 2", timeout=15000)
    ml = pg.evaluate("window.__ml")
    own = [x for x in ml if x["task"] != "bill_field"]; ml = [x for x in ml if x["task"] == "bill_field"]
    ok(own == [], "FinCom's own expense ledger left as it was and the tax not touched: no purchase_ledger or gst_rate example (%s)" % own)
    fix = [x for x in ml if x["features"].get("field") == "invoice_no"]; conf = [x for x in ml if x["features"].get("field") == "invoice_date"]
    ok(len(fix) == 1 and fix[0]["task"] == "bill_field" and fix[0]["event"] == "correct" and fix[0]["suggested"] == "FT-778I" and fix[0]["label"] == "FT-7781" and fix[0]["client_id"] == A,
       "the bill number corrected: one example, read FT-778I, corrected FT-7781, for this client (%s)" % fix)
    ok(len(conf) == 1 and conf[0]["event"] == "confirm" and conf[0]["label"] == "2026-11-05", "the amber date confirmed: one example (%s)" % conf)
    ok(all(x["features"].get("gstin") == SUP and x["features"].get("key") and x["features"].get("how") for x in ml), "each example names the supplier's GSTIN and name key and how it was read")
    ok(not any(k in json.dumps(ml) for k in ("data:image", "base64", "Printer paper 4802")) and all(set(x["features"]) <= {"field", "gstin", "key", "how"} for x in ml),
       "no image and nothing of the bill but the field, the two values, the supplier and the reading")
    ok(len(ml) == 2, "only the two fields a person touched (%d)" % len(ml))
    mem = pg.evaluate("(cid) => { const p = Object.values(S.data[cid].parties).find(x => x.gstin === '%s'); return p && p.mem; }" % SUP, A)
    b1 = mem and mem["bills"] and mem["bills"][0]
    ok(b1 and len(mem["bills"]) == 1 and b1["id"] == r1["id"] and b1["no"] == "doc ref" and b1["date"] == "invoice no : dated :" and b1["r"] == 18 and b1["h"] == ["4802"] and mem["gstin"] == SUP,
       "the supplier is remembered for this client, under the bill's id: where the number and date sit, its rate and HSN (%s)" % mem)

    print("2. its second bill: filled from the memory, no Claude call")
    r2 = up(A, "fern-b.pdf", bill("FT-7790", "12-11-2026", "ZZ Learn Client Co", CLA), CLAUDE)
    ok(r2["calls"] == 0 and r2["method"] == "free-text", "no Claude call (%s, %d calls)" % (r2["method"], r2["calls"]))
    ok(r2["x"]["no"] == "FT-7790" and r2["x"]["date"] == "2026-11-12" and r2["x"]["gstin"] == SUP and r2["x"]["name"] == "ZZ Fern Traders Private Limited" and r2["x"]["igst"] == 180,
       "the right fields: FT-7790, 12-Nov-2026, the supplier's GSTIN and name (%s)" % r2["x"])
    ok(r2["unsure"] == ["invoiceNo"] and r2["mem"] and r2["mem"]["n"] == 1 and r2["mem"]["why"], "the filled bill number is amber, with why; filled from 1 earlier bill (%s %s)" % (r2["unsure"], r2["mem"]))
    ok(not pg.evaluate("(id) => (D('%s').entries[id].checks || []).length" % A, r2["id"]), "never 'all checks passed' on a filled number")
    st = pg.evaluate("[S.readStats.memSaved || 0, (CO('%s').readCounts || {}).mem || 0]" % A)
    ok(st == [1, 1], "counted in the reading stats: one bill a remembered supplier saved from a Claude call (%s)" % st)
    pg.evaluate(OPEN, [A, r2["id"]])
    line = pg.locator("#app [data-known-supplier]")
    ok(line.count() == 1 and line.inner_text().strip().startswith("Known supplier: filled from 1 earlier bill. Bill number not found by the free reading") and pg.locator('#app label.unsure:has-text("Invoice no.")').count() == 1 and pg.locator("#app .read-ok").count() == 0,
       "the bill's one line, the reason; the number box amber, no green: %r" % (line.inner_text() if line.count() else None))
    if SHOTS: pg.locator("#app [data-bill-head]").screenshot(path=os.path.join(SHOTS, "known-supplier.png"))
    pg.evaluate("(id) => approve(D().entries[id])", r2["id"]); pg.wait_for_timeout(300)
    NB = "(cid) => Object.values(S.data[cid].parties).find(x => x.gstin === '%s').mem.bills.length" % SUP
    ok(pg.evaluate(NB, A) == 1, "approved with the filled number still amber: not remembered")
    pg.evaluate("(id) => undoApproval(D().entries[id])", r2["id"]); pg.evaluate("doAct('fieldsOk')"); pg.evaluate("(id) => approve(D().entries[id])", r2["id"]); pg.wait_for_timeout(300)
    ok(pg.evaluate(NB, A) == 2, "confirmed, then approved: remembered from 2 bills")

    print("3. a printed value that conflicts with the memory: kept as printed, amber")
    r3 = up(A, "fern-c.pdf", bill("FT-7801", "20-11-2026", "ZZ Learn Client Co", CLA, rate=12), CLAUDE)
    ok(r3["calls"] == 0 and r3["x"]["igst"] == 120 and r3["x"]["total"] == 1120 and r3["x"]["no"] == "FT-7801", "IGST at 12%% (usually 18%%) stays as printed: 120 of 1,120 (%s)" % r3["x"])
    ok("igst" in r3["unsure"] and "invoiceNo" in r3["unsure"], "and is marked amber, as is the filled number (%s)" % r3["unsure"])
    pg.evaluate(OPEN, [A, r3["id"]])
    ok(pg.locator('#app label.unsure:has-text("IGST")').count() == 1 and pg.locator("#app [data-known-supplier]").inner_text().strip().startswith("Known supplier: filled from 2 earlier bills."),
       "the IGST box is amber on the bill, beside the known-supplier line")
    if SHOTS:
        pg.locator("#app [data-bill-head]").screenshot(path=os.path.join(SHOTS, "known-supplier-conflict-line.png"))
        pg.locator('#app .detail .grid').first.screenshot(path=os.path.join(SHOTS, "known-supplier-conflict-amber.png"))

    print("3b. the nightly job's own tasks: only what a person decided, never on a bulk or automatic approval")
    OWN = """([cid, o, auto, userSet]) => { const p = {id: 'p-own', name: 'ZZ Own Supplies', gstin: '%s', natureDefault: 'none', ytd: {}};
      const e = newEntry('own.pdf'); Object.assign(e.x, {vendorName: 'ZZ Own Supplies', vendorGstin: '%s', invoiceNo: 'OW-1', invoiceDate: '2026-11-05', taxable: 1100, igst: 190, total: 1290,
        description: 'Paper and toner', items: [{desc: 'Paper', hsn: '4802', taxable: 1000, gstRate: 18}, {desc: 'Exempt book', hsn: '4901', taxable: 100, gstRate: 0}]});
      e.expenseLedger = 'Printing And Stationery'; e.expenseUserSet = userSet; e.uncertain = [];
      e.read = {x: {taxable: 1100, igst: 180, items: [{gstRate: 12}, {gstRate: 0}]}, u: [], led: 'General Expenses', t: ''};
      const got = [], was = window.mlRecord; window.mlRecord = (l) => got.push(...l);
      if (auto) { if (typeof AutoPost !== 'object') globalThis.AutoPost = {}; AutoPost.approving = {how: 'auto'}; }
      try { billMemLearn(e, p, cid, o); } finally { window.mlRecord = was; if (auto) AutoPost.approving = null; }
      return {id: e.id, own: got.filter(x => x.task !== 'bill_field')}; }""" % (SUP, SUP)
    hand = pg.evaluate(OWN, [A, None, False, True])
    pl = [x for x in hand["own"] if x["task"] == "purchase_ledger"]; gr = [x for x in hand["own"] if x["task"] == "gst_rate"]
    ok(len(pl) == 1 and pl[0]["label"] == "Printing And Stationery" and pl[0]["event"] == "correct" and pl[0]["suggested"] == "General Expenses" and pl[0]["item_ref"] == "entry:" + hand["id"],
       "a ledger the person set: one purchase_ledger example, keyed as the open bill (%s)" % pl)
    ok(len(gr) == 1 and gr[0]["item_ref"] == "entry:" + hand["id"] + ":1" and gr[0]["label"] == "18" and gr[0]["suggested"] == "12" and gr[0]["event"] == "correct" and gr[0]["features"]["hsn"] == "4802",
       "the tax changed: one gst_rate example an item, with that item's own rate (entry:<id>:1); the 0%% item none (%s)" % gr)
    ok(pg.evaluate(OWN, [A, {"bulk": True}, False, True])["own"] == [], "approved in bulk (the review table, Approve all): no purchase_ledger or gst_rate example")
    ok(pg.evaluate(OWN, [A, None, True, True])["own"] == [], "approved by Post automatically (AutoPost.approving): none")
    ok([x["task"] for x in pg.evaluate(OWN, [A, None, False, False])["own"]] == ["gst_rate"], "FinCom's own ledger, not set by the person: no purchase_ledger example")

    print("4. another client: never sees this client's memory")
    n0 = pg.evaluate("window.__ml.length")
    rb = up(B, "fern-other.pdf", bill("FT-7795", "15-11-2026", "ZZ Other Client Co", CLB), dict(CLAUDE, buyerGstin=CLB, invoiceNo="FT-7795"))
    ok(rb["calls"] == 1 and not rb["mem"] and rb["x"]["no"] == "FT-7795", "read as a new supplier: Claude asked, nothing filled from the memory (%s)" % rb)
    ok(not pg.evaluate("(cid) => Object.values(S.data[cid].parties).some(x => x.mem)", B), "the other client keeps no memory of it")
    pg.evaluate(OPEN, [B, rb["id"]])
    ok(pg.locator("#app [data-known-supplier]").count() == 0, "and its bill has no known-supplier line")
    ok(pg.evaluate("window.__out.filter(u => !/^https:\\/\\/stub\\.supabase\\.co\\//.test(u))") == [], "nothing sent anywhere but the stubbed reading service and FinCom's own cloud (%s)" % pg.evaluate("window.__out"))
    ok(pg.evaluate("window.__ml.length") == n0, "no example without a person's change")

    print("5. the reviewer's cases: a value printed twice, a decoy, no GSTIN read, an approval undone or rejected")
    FP = "([t, cid]) => { const r = freeParse(t, cid, 'zz.pdf'); return {ok: r.ok, why: r.why, no: r.j.invoiceNo, gstin: r.j.vendorGstin, name: r.j.vendorName, unsure: r.j.uncertainFields, mem: r.j.mem || null}; }"
    S2 = gstin("07AAZFZ5555R1Z")
    T = lambda ref, extra=[]: "\n".join(["ZZ Shop Supplies", "GSTIN: " + S2, "Shop No. 12, Made Up Market"] + extra + ["Doc Ref : " + ref, "Dated 05-11-2026", "Taxable Value 1,000.00", "IGST @ 18% 180.00", "Grand Total 1,180.00"])
    LEARN = """([cid, no, t, g]) => { const p = {id: 'p-zz-' + no, name: 'ZZ Shop Supplies', gstin: g, natureDefault: 'none', ytd: {}}; S.data[cid].parties[p.id] = p;
      const e = newEntry('zz.pdf'); Object.assign(e.x, {vendorName: 'ZZ Shop Supplies', vendorGstin: g, invoiceNo: no, invoiceDate: '2026-11-05', taxable: 1000, igst: 180, total: 1180});
      e.uncertain = []; e.read = {x: {}, u: [], led: '', t: hintOf(t), sent: 1}; billMemLearn(e, p, cid); const m = p.mem; delete S.data[cid].parties[p.id]; return m; }"""
    m47 = pg.evaluate(LEARN, [B, "47", T("47"), S2])
    ok(m47["bills"][0]["no"].endswith("doc ref :"), "bill 47 beside 'Shop No. 12': learned at 'doc ref :' (%s)" % m47["bills"][0])
    m12 = pg.evaluate(LEARN, [B, "12", T("12"), S2])
    ok(m12["bills"][0]["no"] == "", "bill 12 printed twice (also 'Shop No. 12'): nowhere learned (%s)" % m12["bills"][0])
    put = "([cid, m, g]) => { S.data[cid].parties['p-zz'] = {id: 'p-zz', name: 'ZZ Shop Supplies', gstin: g, natureDefault: 'none', ytd: {}, mem: m}; }"
    pg.evaluate(put, [B, m47, S2]); f = pg.evaluate(FP, [T("52"), B])
    ok(f["no"] in ("52", None) and f["no"] != "12", "the next bill: 52 filled, never 12 (%s)" % f)
    # next-tax-use (review blocker 1): a rate not in force on the bill's date is a note among the checks, never a reason
    T28 = "\n".join(["ZZ Rate Supplies", "GSTIN: " + S2, "Invoice No: ZZ-28", "Dated 05-11-2026", "Taxable Value 1,000.00", "IGST @ 28% 280.00", "Grand Total 1,280.00"])
    r28 = pg.evaluate("""([t, cid]) => { const go = () => { const r = freeParse(t, cid, 'zz.pdf'); return {ok: r.ok, why: r.why, checks: r.checks}; };
      const was = window.TaxRates, a = go(); window.TaxRates = {gstSlabsOn: () => [0, 5, 18, 40]}; let b; try { b = go(); } finally { window.TaxRates = was; } return [a, b]; }""", [T28, B])
    ok(r28[0]["ok"] == r28[1]["ok"] and r28[0]["why"] == r28[1]["why"] and not any("in force" in w for w in r28[1]["why"])
       and (not r28[1]["ok"] or any("not a GST rate in force on" in c for c in r28[1]["checks"])), "28%% on 05-11-2026: ok and the reasons unchanged, a note only (%s)" % r28)
    ok(f["no"] != "52" or "invoiceNo" in f["unsure"], "   and the filled number is amber (%s)" % f["unsure"])
    pg.evaluate(put, [B, m12, S2]); f = pg.evaluate(FP, [T("52"), B])
    ok(f["no"] != "12", "learned nowhere: nothing filled from it, never 12 (%s)" % f["no"])
    ok(pg.evaluate("[memLabOk('phone no :', 'no'), memLabOk('no :', 'no'), memLabOk('due date :', 'date'), memLabOk('doc ref :', 'no'), memLabOk('dated :', 'date')]") == [False, False, False, True, True],
       "a label that is short or names a phone, a shop or a due date is never used")
    pg.evaluate(put, [B, dict(m47, bills=[dict(m47["bills"][0], no="phone no :")]), S2]); f = pg.evaluate(FP, [T("52", ["Phone no : 98100 12345"]), B])
    ok(f["no"] != "98100", "a 'Phone no :' label stored before is ignored: its number never filled (%s)" % f["no"])
    G3 = gstin("07AAZFZ7777S1Z")
    pg.evaluate("([cid, g, m]) => { S.data[cid].parties['p-zz'] = {id: 'p-zz', name: 'Sharma Traders', gstin: g, natureDefault: 'none', ytd: {}, mem: m}; }", [B, G3, {"gstin": G3, "bills": [{"id": "x", "r": 18, "h": [], "no": "doc ref :", "date": ""}]}])
    f = pg.evaluate(FP, ["\n".join(["Sharma Traders & Sons", "Doc Ref : 77", "Dated 05-11-2026", "Taxable Value 1,000.00", "IGST @ 18% 180.00", "Grand Total 1,180.00"]), B])
    ok(not f["gstin"] and "supplier GSTIN not found" in f["why"] and not f["mem"] and not f["ok"], "'Sharma Traders & Sons', no GSTIN: not taken for 'Sharma Traders', no GSTIN put in, read on (%s)" % f)
    f = pg.evaluate(FP, ["\n".join(["ZZ Fern Traders Private Limited", "Invoice No : Dated : 01-12-2026", "Doc Ref FT-7900", "Taxable Value 1,000.00", "IGST @ 18% 180.00", "Grand Total 1,180.00"]), A])
    # (its PAN may still come from the saved deductee of that name, as before this branch: src/js/01-reading-bills.js p0)
    ok(not f["gstin"] and not f["mem"] and not f["ok"] and f["no"] is None, "the known supplier's bill with no GSTIN printed: no GSTIN or number filled, Claude not skipped (%s)" % f)
    pg.evaluate("(cid) => { delete S.data[cid].parties['p-zz']; }", B)
    pg.evaluate(OPEN, [A, r2["id"]]); pg.evaluate("(id) => undoApproval(D().entries[id])", r2["id"])
    ok(pg.evaluate(NB, A) == 1 and not pg.evaluate("(cid) => Object.values(S.data[cid].parties).find(x => x.gstin === '%s').mem.bills.some(b => b.id === '%s')" % (SUP, r2["id"]), A), "an approval undone: what that bill taught is taken back")
    pg.evaluate("(id) => approve(D().entries[id])", r2["id"]); pg.evaluate(OPEN, [A, r2["id"]]); pg.evaluate("doAct('reject')"); pg.wait_for_timeout(200)
    ok(pg.evaluate(NB, A) == 1 and pg.evaluate("(id) => { const e = D().entries[id]; return e.status === 'rejected' && !('t' in (e.read || {})); }", r2["id"]), "rejected: taken back, and its text not kept")

    print("6. a GST bill with no GSTIN read; bulk approve and a bill in amber")
    pg.evaluate("(cid) => { S.data[cid].parties['p-pan'] = {id: 'p-pan', name: 'ZZ Ramesh Contractors', pan: 'AAZPZ4321K', gstin: '', natureDefault: 'contract', ytd: {}}; }", B)
    TP = "\n".join(["ZZ Ramesh Contractors", "Invoice No: PW-11", "Dated 05-11-2026", "Taxable Value 1,000.00", "CGST @ 9% 90.00", "SGST @ 9% 90.00", "Grand Total 1,180.00"])
    f = pg.evaluate("([t, cid]) => { const r = freeParse(t, cid, 'zz.pdf'); return {ok: r.ok, why: r.why, pan: r.j.vendorPan, gstin: r.j.vendorGstin, checks: r.checks, missing: r.missing}; }", [TP, B])
    ok(f["pan"] == "AAZPZ4321K" and not f["gstin"] and not f["ok"] and "GST is charged but the supplier's GSTIN was not found" in f["why"] and f["checks"] == [] and "vendorGstin" in f["missing"],
       "GST charged, no GSTIN, a saved supplier with a PAN: the PAN does not stand in, the GSTIN reason kept, read on, never green (%s)" % f)
    b = io.BytesIO(); c = canvas.Canvas(b, pagesize=(595, 842)); y = 800
    for line in TP.split("\n"): c.drawString(40, y, line); y -= 22
    c.showPage(); c.save()
    pg.evaluate("() => { S.engine = null; }")
    rp = up(B, "panonly.pdf", list(b.getvalue()), CLAUDE)
    pg.evaluate("() => { S.engine = 'api'; }")
    chk = pg.evaluate("([cid, id]) => (S.data[cid].entries[id].checks || []).length", [B, rp["id"]]) if rp["id"] else -1
    ok(rp["calls"] == 0 and rp["id"] and "vendorGstin" in rp["unsure"] and not rp["x"]["gstin"] and chk == 0, "   uploaded with no reading service: a partly read draft, the GSTIN amber, no green (%s, checks %s)" % (rp, chk))
    said = []
    pg.expose_function("__said", lambda m: said.append(m))
    pg.evaluate("() => { const t = window.toast; window.toast = function (m) { window.__said(String(m)); return t.apply(this, arguments); }; }")
    pg.evaluate("(cid) => openCompany(cid)", A); pg.wait_for_timeout(300)
    E3 = "(id) => D().entries[id].status"
    ok(pg.evaluate("(id) => (D().entries[id].uncertain || []).length", r3["id"]) > 0, "the memory-filled bill still has fields in amber")
    pg.evaluate("(id) => approve(D().entries[id], {bulk: true})", r3["id"]); ok(pg.evaluate(E3, r3["id"]) == "draft", "approve as one of many (bulk): not approved")
    pg.evaluate("(id) => { S.revSel = new Set([id]); doAct('revApprove'); }", r3["id"]); pg.wait_for_timeout(300)
    ok(pg.evaluate(E3, r3["id"]) == "draft" and any("1 bill needs a look first" in m for m in said), "the review table's Approve selected: held, '1 bill needs a look first' (%s)" % said[-1:])
    pg.evaluate("doAct('revApproveAll')"); pg.wait_for_timeout(300)
    ok(pg.evaluate(E3, r3["id"]) == "draft", "Approve all: held too")
    pg.evaluate("(id) => revApproveOne(id)", r3["id"]); pg.wait_for_timeout(200)
    ok(pg.evaluate(E3, r3["id"]) == "draft" and "needs a look first" in said[-1], "the table's one-bill Approve: held, and says so (%s)" % said[-1:])
    oo = pg.evaluate("(id) => { const was = window.approve; let got = null; window.approve = function (e, o) { got = o || null; }; try { revApproveOne(id); } finally { window.approve = was; } return got; }", r3["id"])
    ok(oo == {"hold": True}, "   the one-bill Approve is a person's single approval: held for amber, never passed as bulk (%s)" % oo)
    pg.evaluate("(id) => { S.selected = id; doAct('fieldsOk'); S.revSel = new Set([id]); doAct('revApprove'); }", r3["id"]); pg.wait_for_timeout(300)
    ok(pg.evaluate(E3, r3["id"]) == "approved", "once a person confirmed the fields: approved in bulk")
    br.close()
srv.shutdown()
ok(not errors, "no page errors (%s)" % errors[:3])
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails)))
sys.exit(1 if fails else 0)
