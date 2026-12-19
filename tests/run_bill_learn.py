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
    fix = [x for x in ml if x["features"].get("field") == "invoice_no"]; conf = [x for x in ml if x["features"].get("field") == "invoice_date"]
    ok(len(fix) == 1 and fix[0]["task"] == "bill_field" and fix[0]["event"] == "correct" and fix[0]["suggested"] == "FT-778I" and fix[0]["label"] == "FT-7781" and fix[0]["client_id"] == A,
       "the bill number corrected: one example, read FT-778I, corrected FT-7781, for this client (%s)" % fix)
    ok(len(conf) == 1 and conf[0]["event"] == "confirm" and conf[0]["label"] == "2026-11-05", "the amber date confirmed: one example (%s)" % conf)
    ok(all(x["features"].get("gstin") == SUP and x["features"].get("key") and x["features"].get("how") for x in ml), "each example names the supplier's GSTIN and name key and how it was read")
    ok(not any(k in json.dumps(ml) for k in ("data:image", "base64", "Printer paper 4802")) and all(set(x["features"]) <= {"field", "gstin", "key", "how"} for x in ml),
       "no image and nothing of the bill but the field, the two values, the supplier and the reading")
    ok(len(ml) == 2, "only the two fields a person touched (%d)" % len(ml))
    mem = pg.evaluate("(cid) => { const p = Object.values(S.data[cid].parties).find(x => x.gstin === '%s'); return p && p.mem; }" % SUP, A)
    ok(mem and mem["n"] == 1 and mem["at"].get("no") == "doc ref" and mem.get("rates") == [18] and mem.get("hsn") == ["4802"], "the supplier is remembered for this client: where the number sits, its rate and HSN (%s)" % mem)

    print("2. its second bill: filled from the memory, no Claude call")
    r2 = up(A, "fern-b.pdf", bill("FT-7790", "12-11-2026", "ZZ Learn Client Co", CLA), CLAUDE)
    ok(r2["calls"] == 0 and r2["method"] == "free-text", "no Claude call (%s, %d calls)" % (r2["method"], r2["calls"]))
    ok(r2["x"]["no"] == "FT-7790" and r2["x"]["date"] == "2026-11-12" and r2["x"]["gstin"] == SUP and r2["x"]["name"] == "ZZ Fern Traders Private Limited" and r2["x"]["igst"] == 180,
       "the right fields: FT-7790, 12-Nov-2026, the supplier's GSTIN and name (%s)" % r2["x"])
    ok(r2["unsure"] == [] and r2["mem"] and r2["mem"]["n"] == 1, "nothing amber; the bill says it was filled from 1 earlier bill (%s %s)" % (r2["unsure"], r2["mem"]))
    st = pg.evaluate("[S.readStats.memSaved || 0, (CO('%s').readCounts || {}).mem || 0]" % A)
    ok(st == [1, 1], "counted in the reading stats: one bill a remembered supplier saved from a Claude call (%s)" % st)
    pg.evaluate(OPEN, [A, r2["id"]])
    line = pg.locator("#app [data-known-supplier]")
    ok(line.count() == 1 and line.inner_text().strip() == "Known supplier: filled from 1 earlier bill", "the bill's one line: %r" % (line.inner_text() if line.count() else None))
    if SHOTS: pg.locator("#app [data-bill-head]").screenshot(path=os.path.join(SHOTS, "known-supplier.png"))
    pg.evaluate("(id) => approve(D().entries[id])", r2["id"]); pg.wait_for_timeout(300)
    ok(pg.evaluate("(cid) => Object.values(S.data[cid].parties).find(x => x.gstin === '%s').mem.n" % SUP, A) == 2, "approved with nothing to check: remembered from 2 bills")

    print("3. a printed value that conflicts with the memory: kept as printed, amber")
    r3 = up(A, "fern-c.pdf", bill("FT-7801", "20-11-2026", "ZZ Learn Client Co", CLA, rate=12), CLAUDE)
    ok(r3["calls"] == 0 and r3["x"]["igst"] == 120 and r3["x"]["total"] == 1120 and r3["x"]["no"] == "FT-7801", "IGST at 12%% (usually 18%%) stays as printed: 120 of 1,120 (%s)" % r3["x"])
    ok("igst" in r3["unsure"], "and is marked amber (%s)" % r3["unsure"])
    pg.evaluate(OPEN, [A, r3["id"]])
    ok(pg.locator('#app label.unsure:has-text("IGST")').count() == 1 and pg.locator("#app [data-known-supplier]").inner_text().strip() == "Known supplier: filled from 2 earlier bills",
       "the IGST box is amber on the bill, beside the known-supplier line")
    if SHOTS:
        pg.locator("#app [data-bill-head]").screenshot(path=os.path.join(SHOTS, "known-supplier-conflict-line.png"))
        pg.locator('#app .detail .grid').first.screenshot(path=os.path.join(SHOTS, "known-supplier-conflict-amber.png"))

    print("4. another client: never sees this client's memory")
    n0 = pg.evaluate("window.__ml.length")
    rb = up(B, "fern-other.pdf", bill("FT-7795", "15-11-2026", "ZZ Other Client Co", CLB), dict(CLAUDE, buyerGstin=CLB, invoiceNo="FT-7795"))
    ok(rb["calls"] == 1 and not rb["mem"] and rb["x"]["no"] == "FT-7795", "read as a new supplier: Claude asked, nothing filled from the memory (%s)" % rb)
    ok(not pg.evaluate("(cid) => Object.values(S.data[cid].parties).some(x => x.mem)", B), "the other client keeps no memory of it")
    pg.evaluate(OPEN, [B, rb["id"]])
    ok(pg.locator("#app [data-known-supplier]").count() == 0, "and its bill has no known-supplier line")
    ok(pg.evaluate("window.__out.filter(u => !/^https:\\/\\/stub\\.supabase\\.co\\//.test(u))") == [], "nothing sent anywhere but the stubbed reading service and FinCom's own cloud (%s)" % pg.evaluate("window.__out"))
    ok(pg.evaluate("window.__ml.length") == n0, "no example without a person's change")
    br.close()
srv.shutdown()
ok(not errors, "no page errors (%s)" % errors[:3])
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails)))
sys.exit(1 if fails else 0)
