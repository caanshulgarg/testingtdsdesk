"""python3 run_sheet_owner_shape.py - a client's own Tally-style register on Sales and on Purchase, from the first upload
to the posting (next-fix-sheet-import, 13-Nov-2026: a sales sheet was read, every invoice stayed in To review, and
"Create it", "Map to a ledger…" and "Post to Tally" seemed to do nothing).
The files are made up (tests/fixtures/sheets/make_sheets.py), of that shape: a blank first row, the header on row 2
(Date, Customer Name, Voucher Type, Vch No., Sales Ledger, HSN, Taxable Amount, IGST, CGST, SGST, Invoice Amount), " -   "
where a tax is nil, a Total row, the client's own voucher type ("Sales UP"), and books that keep their sales ledgers,
their GST ledgers and some parties in sub-groups (Sales Local under Sales Accounts, GST Output under Duties & Taxes).
  1. Sales, the first time: FinCom's AI (faked, answering as it did: the Sales Ledger column as "ledger", Voucher Type as
     "doctype") is asked once; FinCom's rules put the two columns right (the sales ledger, Tally's voucher type); saved;
  2. the check step: a customer in a sub-group of Sundry Debtors is found; an unknown customer and an unknown sales ledger
     are asked; "Create it" makes the ledger (its group by its role), "Map to a ledger…" sets it;
  3. the invoices: the customer, the sheet's own sales ledger, the output GST ledgers found in their sub-group, nothing
     left "not set": Ready to post; the voucher as it goes to Tally is a Sales voucher (the screen's type, whatever the
     sheet's Voucher Type column says: the owner, 13-Nov-2026); Post is enabled and posts
     once (the masters the person asked for with it); a second Post posts nothing;
  4. the same layout again: no AI; the invoices already here are not added again;
  5. Post disabled says why, with a button to where it is set; set there, the rows clear at once;
  6. a layout saved with the old, wrong columns: the next upload shows the mapping again, corrected, with no AI;
  7. Purchase: the same, with the purchase ledger, the supplier in a sub-group of Sundry Creditors; posted as Purchase;
  8. credit and debit notes: the kind of each row by what the type column says (or, with no such column, a negative
     total), shown in the panel before anything is added; Sales: Credit Note / Debit Note; Purchase: Debit Note, every
     line reversed; the same type asked of Tally in the already-booked check, a note matched only to a note;
  9. the sheet uploaded again over invoices still waiting (review of cf58b7cc9): another party's or another amount's
     invoice of the same number is never written over (it is a new invoice); a ledger a person set is never replaced;
     a Ready invoice whose ledger the upload changed goes back to To review;
 10. Purchase as Journal (the owner, 13-Nov-2026): the panel's "Post as: Purchase / Journal" starts at the client's own
     setting for its bills (Journal there: Journal) and is kept in that setting; chosen Journal, the bill goes as the
     bills' own journal voucher (balanced, the party credited with its bill reference); a return is still a Debit Note;
     a second Post posts nothing, and a journal of that reference already in Tally is found;
 11. held for a person (re-review of d8281e4ea): a negative amount in a sheet whose Type column does not call it a
     return, and "Purchase Return" on a sales sheet, wait in To review with the reason said, never turned positive;
     "Edit type" on the held row sets what it is, there; the sheet uploaded again with its Type put right puts the held
     row right in place (by number, date and party: nothing deleted by hand, nothing added twice);
 12. the final review of ca68ea1ae: two rows of one number (an invoice, and a negative row its Type does not explain):
     the sheet uploaded twice leaves the held row as it is (the other row never rewrites it), the corrected sheet puts
     it right; "Edit type" does nothing to a row that is not held or is approved / posted, and a held bill is not
     approved until its type is set; a return carries no TDS (a 1,00,000 professional-fees return: TDS 0); the client's
     own name for its purchase voucher type is kept when Journal is chosen and chosen back.
 19. next-fix-zoho-sales-sheet (24-Nov-2026): Zoho Books' invoice export (no "Taxable value" column) by rules, no AI:
     Item Total added up an invoice, the taxes far to the right, Draft and Void invoices left out and counted.
 20. next-zoho-sheet-followups: Zoho's shipping charge with its tax, an invoice discount before tax, tax-inclusive
     prices and the Adjustment (to Round Off, posting) taken once an invoice (sales_zoho_more.csv): Z-208 (+25) and
     Z-209 (-10.50) have no problem at all, are Ready and post with it in Round Off.
 21. a client's own saved Zoho mapping, made before FinCom read the status: Draft and Void invoices still left out.
 17. the owner (16-Nov-2026): a number already in Tally or posted from FinCom is never posted without "Post duplicate
     anyway", confirmed twice (bulk Post skips and lists it); the client's own sales voucher type from its books.
 18. the owner (16-Nov-2026): every ledger of an invoice changed on it (a box of the client's Tally ledgers, kept as
     "set by you", undone with "undo, let FinCom pick"; posted ones read-only) and in bulk ("Change ledger": the line, its
     rate, the ledger; skipped ones said; Undo), the checks run again.
 14-16. next-fix-sales-upload (made-up parties and sheets): a sheet with no GSTIN column takes each party's GSTIN and state
     from its Tally ledger (place of supply its state; IGST to a party of the client's own state, CGST + SGST to one of
     another, and IGST with no state known are held with the reason); rows of two rates are one invoice of rate-wise item
     lines, posted in the sales voucher's form of several rates; a GSTIN cleared leaves no "not valid" label; the AI's
     mapping of a new layout is kept until saved or cancelled; the already-booked check asks Tally for every voucher and
     keeps the Sales-class types (the client's "Sales UP"); "Not this Tally entry" shows both sides and asks twice; Tally's
     "created 0 of N" with no line error is "Refused by Tally", posted one by one through the same path, each answer shown.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_sheet_owner_shape.py"""
import os, sys, json, threading, functools, http.server, tempfile, subprocess, re
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_pages_books as BK
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
FX = os.path.join(HERE, "fixtures", "sheets")
PORT = int(os.environ.get("SHAPE_PORT") or 8298)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# FinCom's AI, faked: it answers as the real one did on 13-Nov-2026 (the ledger column as "ledger", the voucher type as
# "doctype"); FinCom's own rules must put the two right
FAKE_AI = """async () => { await registersLoad(); window.__ai = []; SheetAI.map = async (req) => { window.__ai.push(JSON.parse(JSON.stringify(req)));
  const pick = (re) => req.head.find(h => re.test(h)) || undefined;
  const map = {date: pick(/^date/i), no: pick(/vch no/i), party: pick(/customer name|supplier name/i), hsn: pick(/^hsn/i), taxable: pick(/taxable/i), igst: pick(/^igst/i), cgst: pick(/^cgst/i), sgst: pick(/^sgst/i),
    total: pick(/invoice amount/i), doctype: pick(/voucher type/i), ledger: pick(/(sales|purchase) ledger/i)};
  Object.keys(map).forEach(k => map[k] === undefined && delete map[k]);
  return {ok: true, map, transforms: {date: "ymd", groupByNo: false}, why: {}, cost: {usd: 0.0004, inr: 0.03, model: "claude-haiku-5-5"}}; }; }"""
# the client's ledgers as Tally keeps them: the sales, purchase and GST ledgers and some parties in sub-groups
LEDGERS = """() => { const L = [["Asha Textiles Pvt Ltd", "Debtors UP"], ["Chitra Foods (Lucknow)", "Sundry Debtors"], ["Consulting Income (A)", "Sales Local"], ["Consulting Income (B)", "Sales Local"],
    ["Output CGST", "GST Output"], ["Output SGST", "GST Output"], ["Output IGST", "GST Output"], ["Input CGST", "GST Input"], ["Input SGST", "GST Input"], ["Input IGST", "GST Input"],
    ["Purchase of Goods (UP)", "Purchase UP"], ["Dev Packaging", "Creditors UP"], ["Rent Received", "Indirect Incomes"], ["Cash", "Cash-in-Hand"], ["ICICI Bank", "Bank Accounts"]];
  // (next-fix-sales-upload: Asha's state is in its ledger, Delhi: its IGST invoices with no GSTIN have a place of supply)
  S.bank.ledgers = {list: L.map(([name, group]) => Object.assign({name, group}, name === "Asha Textiles Pvt Ltd" ? {state: "Delhi"} : {})), parents: {"Debtors UP": "Sundry Debtors", "Sales Local": "Sales Accounts", "GST Output": "Duties & Taxes", "GST Input": "Duties & Taxes",
    "Purchase UP": "Purchase Accounts", "Creditors UP": "Sundry Creditors"}, importedAt: new Date().toISOString(), live: true};
  S.bank.newLed = []; Ledgers.st[S.coId] = null; delete Ledgers.busy[S.coId]; }"""
# the cloud's queue, as run_sheet_import.py fakes it
QUEUE = """() => { const G = "GARG SHEKHAR & COMPANY"; const rpc0 = TCloud.rpc; window.__enq = [];
  TCloud.rpc = async (fn, a) => { if (fn === "tally_post_enqueue" && a && a.p_payload && (a.p_payload.vouchers || []).length){ const ids = a.p_payload.vouchers.map(v => v.id); window.__enq.push(JSON.parse(JSON.stringify(a.p_payload)));
      window.__jobs.unshift({id: a.p_id, client_id: a.p_client, company: G, status: "done", done: ids.length, n: ids.length, message: ids.length + " of " + ids.length + " sent to Tally", created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        entry_ids: ids, results: window.__postAnswer ? window.__postAnswer(a.p_payload.vouchers) : ids.map(id => ({id, ok: true, verified: true, vchNumber: "V/" + id})), items: ids.map(id => ({id, state: window.__postAnswer ? "refused" : "in_tally"}))}); CloudJobs.changed(); return {ok: true}; }
    if (fn === "tally_vouchers_in"){ window.__vin = (window.__vin || []).concat([JSON.parse(JSON.stringify(a))]); return window.__vinAnswer ? window.__vinAnswer(a) : []; }
    return rpc0(fn, a); };
  Cloud.api = async (p) => { const m = /tally_post_jobs\\?.*id=eq\\.([^&]+)/.exec(p); return m ? JSON.parse(JSON.stringify(window.__jobs.filter(j => j.id === m[1]))) : []; };
  window.syncLedgersFromTally = async () => {}; window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); }; }"""

# review of 44e4c1e97 (item 6): the posting XML of a client of one registration is byte for byte as at 5d3611f5c; that
# commit's salesVoucherXml, salesLines, salesTotals and isInterState are loaded beside today's, under names of their own
# (but for the REMOTEID and ISCANCELLED No every voucher carries since d12e26621, 08-Dec-2026: "a resend alters, never
# doubles")
def old_xml_fns():
    src = subprocess.run(["git", "show", "5d3611f5c:src/js/25-sales.js"], cwd=HERE, capture_output=True, text=True).stdout
    names = ["salesVoucherXml", "salesLines", "salesTotals", "isInterState"]
    out = []
    for n in names:
        m = re.search(r"\nfunction " + n + r"\(.*?(?=\n(?:function |const |let |/\*|// ))", src, re.S)
        if m: out.append(m.group(0))
    code = "\n".join(out)
    for n in names: code = re.sub(r"\b" + n + r"\(", n + "_5d36(", code)
    return code if len(out) == 4 else ""
OLD_XML = old_xml_fns()
SAME_XML = """(code) => { if (!code) return "the old functions were not found"; (0, eval)(code); const co = CO();
  const bad = SL().list.filter(v => !(v.x.items || []).some(it => it.tax != null)).filter(v => salesVoucherXml(v, co).replace(/ REMOTEID="[^"]*"/, "").replace("<ISCANCELLED>No</ISCANCELLED>\\n", "") !== salesVoucherXml_5d36(v, co)).map(v => v.x.number);
  return bad.length ? "differs: " + bad.join(", ") : "same:" + SL().list.length; }"""
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = lambda js, *a: pg.evaluate(js, *a)
    W = pg.wait_for_timeout
    cid = E(BK.PURCHASE); W(1500)
    E(FAKE_AI); E(QUEUE)
    # (step 13 leaves Client setup's Tally draft unsaved: its "Save your changes?" is answered first)
    E("() => { if (typeof Drafts === 'object' && Drafts.clear) try { Drafts.clear(); } catch (e){} }")
    E("(id) => { S.tab = 'sales'; S.step = null; return loadSales(id).then(() => render()); }", cid); W(1200)
    def no_save():
        b = pg.locator("#confirmBox button", has_text="Don’t save")
        if b.count() and b.first.is_visible(): b.first.click(); W(400)
    no_save()
    E(LEDGERS); E("() => { ensureFileInputs(); SL().list = []; render(); }"); W(300)
    panel = lambda: pg.inner_text("#app [data-sheet-panel]") if pg.locator("#app [data-sheet-panel]").count() else ""
    step = lambda: E("(document.querySelector('#app [data-sheet-step]') || {getAttribute: () => ''}).getAttribute('data-sheet-step')")
    field = lambda col: pg.locator('#app select[data-sheet-field="%s"]' % col).input_value() if pg.locator('#app select[data-sheet-field="%s"]' % col).count() else None
    def upload(name, sel):
        E("() => { pickMode = 'company'; }")
        pg.set_input_files(sel, os.path.join(FX, name)); W(1800)
    def answer(qid, v, ledger=None):
        pg.click('#app [data-sheet-q="%s"] [data-sheet-a="%s"]' % (qid, v)); W(200)
        if ledger: E("([id, l]) => SheetImport.answer(id, 'map', l)", [qid, ledger]); W(200)
    qids = lambda: E("[...document.querySelectorAll('#app [data-sheet-q]')].map(q => [q.getAttribute('data-sheet-q'), q.getAttribute('data-sheet-q-kind'), q.innerText.split('\\n')[0]])")

    print("1. Sales, the first time: the AI once, the two columns put right, saved")
    upload("sales_owner_shape.xlsx", "#salesIn")
    ok(step() == "map" and len(E("window.__ai")) == 1, "a new layout: the mapping is shown, FinCom's AI asked once (%s, %s)" % (step(), len(E("window.__ai") or [])))
    ok("sledger" in (E("window.__ai[0].fields") or []) and "vchtype" not in (E("window.__ai[0].fields") or []), "the AI is offered the sales / purchase ledger as a field of its own; the voucher type is not asked for (the screen's is used)")
    ok(field("salesledger") == "sledger", "the Sales Ledger column is the sales ledger, not the party's (%s)" % field("salesledger"))
    ok(field("vouchertype") == "doctype", "the Voucher Type column only tells the kind of document (%s)" % field("vouchertype"))
    ok(field("customername") == "party" and field("vchno") == "no" and field("invoiceamount") == "total", "the rest as the AI read it")
    opts = pg.locator('#app select[data-sheet-field="salesledger"] option').all_inner_texts() if pg.locator('#app select[data-sheet-field="salesledger"]').count() else []
    ok(any("Sales ledger" in o for o in opts) and any("Party" in o and "ledger" in o for o in opts) and any("Voucher type" in o for o in opts), "the fields offered: the sales ledger, the party's ledger and the voucher type, each its own (%s)" % [o for o in opts if "edger" in o or "oucher" in o])
    if step() == "map": pg.click("#app [data-sheet-save]"); W(800)
    fm = E("SheetImport.allFmts().filter(f => !f.deleted).map(f => f.map)")
    ok(len(fm) == 1 and fm[0].get("sledger") == "salesledger" and fm[0].get("doctype") == "vouchertype" and "ledger" not in fm[0], "saved so (%s)" % fm)

    print("2. the check step: found in sub-groups; what is not in Tally is asked; Create it and Map work")
    docs = E("(SheetImport.st().docs || []).map(d => [d.no, d.date, d.taxable, d.igst, d.cgst, d.sgst, d.total, d.check.ok])")
    ok(docs == [["UP/26-27/0001", "2026-10-06", 1000, 180, 0, 0, 1180, True], ["UP/26-27/0002", "2026-10-07", 2000, 0, 180, 180, 2360, True], ["UP/26-27/0003", "2026-10-08", 500, 0, 0, 0, 500, True], ["UP/26-27/0004", "2026-10-09", 3000, 0, 270, 270, 3540, True]],
       "the blank first row, the dash cells and the Total row: 4 invoices, to the paisa (%s)" % docs)
    ok("a total row" in panel(), "the Total row left out, and said")
    qs = qids()
    ok(sorted(q[0] for q in qs) == ["party:bharat tools", "party:chitra foods", "sled:trainingincomenew"], "asked: the two customers not in Tally and the sales ledger not in Tally; Asha Textiles (under Debtors UP) is found (%s)" % qs)
    ok(any(q[1] == "sledger" and "Sales ledger" in q[2] and "Training Income New" in q[2] for q in qs), "the sales ledger's question says what it is")
    for q, v, l in [("party:bharat tools", "create", None), ("party:chitra foods", "map", "Chitra Foods (Lucknow)"), ("sled:trainingincomenew", "create", None)]:
        if pg.locator('#app [data-sheet-q="%s"]' % q).count(): answer(q, v, l)
    ok(pg.locator("#app [data-sheet-add]:not([disabled])").count() == 1, "answered: the invoices can be added")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    new = E("B().newLed.map(l => [l.name, l.group])")
    ok(sorted(new) == [["Bharat Tools LLP", "Sundry Debtors"], ["Training Income New", "Sales Accounts"]], "Create it: the customer under Sundry Debtors, the sales ledger under Sales Accounts, made in Tally with the posting (%s)" % new)

    print("3. the invoices: every ledger set, Ready to post, a Sales voucher; Post posts once")
    inv = E("""SL().list.map(v => ({no: v.x.number, st: v.status, cust: v.customerLedger, issues: (v.problems || []).concat(v.ledgerIssues || []), lines: salesLines(v).map(l => l.side + " " + l.ledger + " " + l.amt)}))""")
    by = {v["no"]: v for v in inv}
    g = lambda no: by.get(no, {"st": "", "cust": "", "issues": ["missing"], "lines": []})
    ok(len(inv) == 4 and all(not v["issues"] for v in inv), "nothing “not set” on any invoice (%s)" % [(v["no"], v["issues"]) for v in inv if v["issues"]])
    ok(g("UP/26-27/0001")["cust"] == "Asha Textiles Pvt Ltd" and g("UP/26-27/0002")["cust"] == "Bharat Tools LLP" and g("UP/26-27/0004")["cust"] == "Chitra Foods (Lucknow)", "the customers: found in a sub-group, created, mapped (%s)" % [v["cust"] for v in inv])
    ok(g("UP/26-27/0001")["lines"] == ["Dr Asha Textiles Pvt Ltd 1180", "Cr Consulting Income (A) 1000", "Cr Output IGST 180"], "the sheet's own sales ledger, and the output IGST ledger from its sub-group (%s)" % g("UP/26-27/0001")["lines"])
    ok(g("UP/26-27/0002")["lines"] == ["Dr Bharat Tools LLP 2360", "Cr Consulting Income (A) 2000", "Cr Output CGST 180", "Cr Output SGST 180"] and g("UP/26-27/0003")["lines"] == ["Dr Bharat Tools LLP 500", "Cr Consulting Income (B) 500"]
       and g("UP/26-27/0004")["lines"][1] == "Cr Training Income New 3000", "each invoice its own sales ledger; CGST and SGST from the sub-group (%s)" % [g("UP/26-27/0002")["lines"], g("UP/26-27/0003")["lines"], g("UP/26-27/0004")["lines"]])
    ok(all(v["st"] == "ready" for v in inv), "all four Ready to post (%s)" % [v["st"] for v in inv])
    xml = E("SL().list.length ? salesVoucherXml(SL().list[0], CO()) : ''")
    ok(sorted(set(E("[...document.querySelectorAll('#app [data-sheet-vt]')].map(x => x.innerText)") or ["closed"])) in (["Sales"], ["closed"]) and 'VCHTYPE="Sales"' in xml and "<VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>" in xml and "Sales UP" not in xml and "<LEDGERNAME>Consulting Income (A)</LEDGERNAME>" in xml and "<LEDGERNAME>Output IGST</LEDGERNAME>" in xml,
       "the voucher as it goes to Tally: a Sales voucher (the sheet says “Sales UP”: never used), with the sheet's ledgers")
    sx = E(SAME_XML, OLD_XML)
    ok(sx.startswith("same:") and sx != "same:0", "a client of one registration: each voucher's XML is byte for byte as at 5d3611f5c (%s)" % sx)
    E("() => { SheetImport.close(); SL().filter = 'ready'; render(); }"); W(500)
    btn = pg.locator("#app .bk-actionbar button.primary", has_text="Post to Tally")
    ok(btn.count() == 1 and btn.is_enabled() and "(4)" in btn.inner_text(), "Post to Tally is enabled (%s)" % (btn.inner_text() if btn.count() else "no button"))
    def post():
        if not (btn.count() and btn.is_enabled()): return
        btn.click(); W(600)
        for i in range(30):
            if pg.locator('#confirmBox [data-cbx="yes"]').count() and pg.locator('#confirmBox [data-cbx="yes"]').is_visible(): pg.click('#confirmBox [data-cbx="yes"]')
            W(300)
            if not E("SL().busy"): break
    post()
    enq = E("window.__enq")
    ok(len(enq) == 1 and len(enq[0]["vouchers"]) == 4 and all('VCHTYPE="Sales"' in v["xml"] for v in enq[0]["vouchers"]), "posted through the existing path: one posting, four Sales vouchers (%s; %s)" % (len(enq), E("window.__toasts")[-2:]))
    ms = sorted(m["id"] for m in (enq[0].get("masters") or [])) if enq else []
    mx = " ".join(m["xml"] for m in (enq[0].get("masters") or [])) if enq else ""
    ok(ms == ["led:Bharat Tools LLP", "led:Training Income New"] and "<PARENT>Sales Accounts</PARENT>" in mx and "<PARENT>Sundry Debtors</PARENT>" in mx, "with the two ledgers the person asked to create, each under its group (%s)" % ms)
    st = E("SL().list.map(v => v.status)")
    ok(all(s == "posted" for s in st), "the four are Posted (%s)" % st)
    E("() => { SL().filter = 'ready'; render(); }"); W(300)
    post(); E("() => postSalesToTally()"); W(800)
    ok(len(E("window.__enq")) == 1, "Post again: nothing is posted twice")

    print("4. the same layout again: no AI; the invoices already here are not added again")
    upload("sales_owner_shape.xlsx", "#salesIn")
    ok(len(E("window.__ai")) == 1 and step() == "check" and E("SheetImport.st().how") == "known", "read by the saved layout, no AI (%s, %s)" % (step(), E("SheetImport.st() && SheetImport.st().how")))
    ok(len(qids()) == 0, "nothing asked: every ledger is known now (%s)" % qids())
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(800)
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    ok("0 added" in res and "4 already here, not added again" in res and E("SL().list.length") == 4 and all(s == "posted" for s in E("SL().list.map(v => v.status)")), "not added again, the posted ones untouched (%s)" % res)
    E("SheetImport.close()"); W(300)

    print("5. Post disabled says why, with a button to where it is set")
    E("""() => { const mk = (n) => { const v = newInvoice({number: "W/" + n, date: "2026-10-1" + n, customerName: "Asha Textiles Pvt Ltd", pos: "07", taxable: 1000, igst: 180, total: 1180}, "upload"); SL().list.push(v); mapInvoice(v); };
      mk(1); mk(2); SL().filter = "review"; saveSales(); render(); }"""); W(500)
    iss = E("SL().list.filter(v => /^W\\//.test(v.x.number)).map(v => [v.status, v.ledgerIssues])")
    ok(all(x[0] == "review" and x[1] == ["sales ledger for 18% not set"] for x in iss), "two invoices with no sales ledger (two under Sales Accounts, none chosen): To review (%s)" % iss)
    ok(btn.count() == 1 and not btn.is_enabled(), "Post to Tally is disabled")
    why = pg.locator("#app [data-post-why]")
    wt = why.inner_text() if why.count() else ""
    ok("2 invoices need the sales ledger" in wt, "and says exactly why (%s)" % wt)
    if why.count() and why.locator("button").count(): why.locator("button").first.click(); W(500)
    ok(E("!!SL().showSettings") and "Tally ledgers" in pg.inner_text("#app"), "its button opens where the sales ledger is set (Sales settings → Tally ledgers)")
    E("() => { salesCfgLedger('sales_18_i', 'Consulting Income (A)'); }"); W(300)
    iss = E("SL().list.filter(v => /^W\\//.test(v.x.number)).map(v => [v.status, v.ledgerIssues])")
    ok(all(x[1] == [] for x in iss), "the ledger chosen there: “sales ledger not set” is gone from the rows at once (%s)" % iss)
    E("() => { salesClick({dataset: {act: 'salesSettingsClose'}}); }"); W(400)
    E("() => { SL().list.filter(v => /^W\\//.test(v.x.number)).forEach(v => { v.x.customerName = 'Nobody Known'; v.customerLedger = ''; v.userLedger = false; mapInvoice(v); }); render(); }"); W(400)
    wt = why.inner_text() if why.count() else ""
    ok("2 invoices need a customer ledger" in wt, "another reason, said the same way (%s)" % wt)
    E("() => { postSalesToTally(); }"); W(600)
    ok(any("ready" in t.lower() for t in E("window.__toasts")[-2:]), "Post asked for with nothing ready is answered, never silent (%s)" % E("window.__toasts")[-2:])
    E("() => { SL().list = SL().list.filter(v => !/^W\\//.test(v.x.number)); saveSales(); render(); }")

    print("6. a layout saved with the old columns: shown again, corrected, with no AI")
    E("""() => { const f = SheetImport.allFmts().find(x => !x.deleted); f.map = Object.assign({}, f.map, {ledger: f.map.sledger}); delete f.map.sledger; delete f.v;   // (as saved before 13-Nov-2026: not yet checked by a person since)
      window.__old = f.id; SL().list = []; saveSales(); render(); }"""); W(300)
    upload("sales_owner_shape.xlsx", "#salesIn")
    ok(step() == "map" and len(E("window.__ai")) == 1, "the mapping is shown again by itself, without the AI (%s, %d calls)" % (step(), len(E("window.__ai"))))
    note = pg.inner_text("#app [data-sheet-remap]") if pg.locator("#app [data-sheet-remap]").count() else ""
    ok("Sales Ledger" in note and "not" in note and "customer" in note.lower(), "and says why: the Sales Ledger column was read as the customer's ledger (%s)" % note)
    ok(field("salesledger") == "sledger" and field("vouchertype") == "doctype", "corrected: the sales ledger")
    if step() == "map": pg.click("#app [data-sheet-save]"); W(800)
    fs = E("SheetImport.allFmts().map(f => [f.id === window.__old, !!f.deleted, f.deleted ? f.deleted.why : '', f.map.sledger || ''])")
    ok(len(fs) == 2 and [True, True, "mapped again", ""] in fs and [False, False, "", "salesledger"] in fs, "saved: the old layout put aside (kept), the corrected one in its place (%s)" % fs)
    ok(step() == "check" and len(qids()) == 0, "and the sheet read by it")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(800)
    st = E("SL().list.map(v => [v.status, (v.ledgerIssues || []).length, (salesVoucherXml(v, CO()).match(/VCHTYPE=\"([^\"]*)\"/) || [])[1]])")
    ok(len(st) == 4 and all(x == ["ready", 0, "Sales"] for x in st), "the four invoices Ready to post again (%s)" % st)
    E("SheetImport.close()"); W(300)
    # a layout that maps the column as a voucher type (saved so for a while) still reads, and still posts as Sales
    E("""() => { const f = SheetImport.allFmts().find(x => !x.deleted); f.map = Object.assign({}, f.map, {vchtype: f.map.doctype}); delete f.map.doctype; SL().list = []; saveSales(); render(); }"""); W(300)
    upload("sales_owner_shape.xlsx", "#salesIn")
    ok(step() == "check" and E("SheetImport.st() && SheetImport.st().how") == "known" and len(E("window.__ai")) == 1, "a layout that maps a voucher-type column still reads, with no AI and nothing asked again (%s)" % step())
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(800)
    st = E("SL().list.map(v => (salesVoucherXml(v, CO()).match(/VCHTYPE=\"([^\"]*)\"/) || [])[1])")
    ok(st == ["Sales"] * 4, "and its invoices post as Sales (%s)" % st)
    E("() => { const f = SheetImport.allFmts().find(x => !x.deleted); f.map = Object.assign({}, f.map, {doctype: f.map.vchtype}); delete f.map.vchtype; SheetImport.close(); }"); W(300)

    print("7. Purchase: the purchase ledger, the supplier in a sub-group; posted as Purchase")
    n0 = len(E("window.__ai"))
    E("() => goStep('review', 'bills')"); W(600)
    upload("purchase_owner_shape.xlsx", "#fileIn")
    ok(step() == "map" and len(E("window.__ai")) == n0 + 1, "a new layout: FinCom's AI asked once")
    ok(field("purchaseledger") == "sledger" and field("vouchertype") == "doctype" and field("suppliername") == "party", "the Purchase Ledger column is the purchase ledger, Voucher Type the kind of document (%s, %s)" % (field("purchaseledger"), field("vouchertype")))
    if step() == "map": pg.click("#app [data-sheet-save]"); W(800)
    qs = qids()
    ok([q[0] for q in qs] == ["party:esha"], "asked: only the supplier not in Tally; Dev Packaging (under Creditors UP) and the purchase ledger are found (%s)" % qs)
    pa = lambda: pg.locator("#app [data-sheet-postas]").input_value() if pg.locator("#app [data-sheet-postas]").count() else None
    vt7 = lambda: sorted(set(E("[...document.querySelectorAll('#app [data-sheet-vt]')].map(x => x.innerText)")))
    ok(E("CO().voucherType") == "Journal" and pa() == "Journal" and vt7() == ["Journal"] and pg.locator("#app [data-sheet-postas-note]").count() == 0,
       "Post as: the client's own setting for its bills is Journal, so the switch starts at Journal and the rows say Journal (%s, %s, %s)" % (E("CO().voucherType"), pa(), vt7()))
    if pa(): pg.select_option("#app [data-sheet-postas]", "Purchase"); W(300)
    note = pg.inner_text("#app [data-sheet-postas-note]") if pg.locator("#app [data-sheet-postas-note]").count() else ""
    ok(pa() == "Purchase" and vt7() == ["Purchase"] and E("billVt(CO())") == "Purchase" and E("CO().voucherType") == "Journal" and "also changes it for bills of this client" in note, "Purchase chosen: the rows say Purchase, it is kept in the client's setting, and the panel says it changes the bills too (%s)" % note)
    if pg.locator('#app [data-sheet-q="party:esha"]').count(): answer("party:esha", "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    bills = E("Object.values(D().entries).filter(e => e.readMode === 'sheet').map(e => [e.x.invoiceNo, e.partyLedger, e.expenseLedger, vchTypeOf(e, CO()), e.status])")
    ok(sorted(bills) == [["DP/501", "Dev Packaging", "Purchase of Goods (UP)", "Purchase", "draft"], ["ET/77", "Esha Traders", "Purchase of Goods (UP)", "Purchase", "draft"]],
       "the bills: the supplier (found, created), the sheet's purchase ledger; a Purchase voucher as chosen (the sheet says “Purchase UP”: never used) (%s)" % bills)
    W(600)
    bills2 = E("Object.values(D().entries).filter(e => e.readMode === 'sheet').map(e => [e.x.invoiceNo, e.partyLedger, e.expenseLedger])")
    ok(sorted(bills2) == [b[:3] for b in sorted(bills)], "and they stay so when the books are looked at again (%s)" % bills2)
    px = E("""() => { const co = CO(), e = Object.values(D().entries).find(e => e.readMode === 'sheet' && e.x.invoiceNo === 'DP/501'); if (!e) return {xml: "", why: "no bill"};
      e.natureId = "none"; approve(e); return {xml: e.status === "approved" ? voucherXml(e, co) : "", why: e.status + " " + JSON.stringify((e.snapshot || {}).lines || compute(e, S.coId).missing || "")}; }""")
    ok('VCHTYPE="Purchase"' in px["xml"] and "Purchase UP" not in px["xml"] and "<LEDGERNAME>Purchase of Goods (UP)</LEDGERNAME>" in px["xml"] and "Dev Packaging" in px["xml"] and "<LEDGERNAME>Input CGST</LEDGERNAME>" in px["xml"],
       "approved, the voucher as it goes to Tally: Purchase, the purchase ledger, the input GST ledger from its sub-group (%s)" % (px["why"][:400] if 'VCHTYPE="Purchase"' not in px["xml"] or "Input CGST" not in px["xml"] else "ok"))
    E("() => goStep('review', 'bills')"); W(500)
    upload("purchase_owner_shape.xlsx", "#fileIn")
    ok(len(E("window.__ai")) == n0 + 1 and step() == "check" and E("SheetImport.st() && SheetImport.st().how") == "known", "the same layout again: no AI")
    for q in qids(): answer(q[0], "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(800)
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    ok("0 added" in res and "2 held as duplicates" in res, "the same bills again: held as duplicates, never twice (%s)" % res)

    print("8. credit and debit notes: by the kind of row, shown before Post; the screen's voucher types")
    vts = lambda: E("Object.fromEntries([...document.querySelectorAll('#app [data-sheet-vt]')].map(x => [x.getAttribute('data-sheet-vt'), x.innerText]))")
    vtx = "(x) => (x.match(/VCHTYPE=\"([^\"]*)\"/) || [])[1]"
    # -- Purchase, a type column: a return, our debit note (DN, DBN) and the supplier's credit note are all a Debit Note
    E("() => goStep('review', 'bills')"); W(500)
    upload("purchase_notes.xlsx", "#fileIn")
    ok(step() == "check" and E("SheetImport.st() && SheetImport.st().how") == "known", "Purchase notes: the saved layout reads the sheet")
    ok(vts() == {"DP/601": "Purchase", "DP/PR1": "Debit Note", "DP/DN1": "Debit Note", "DP/DBN1": "Debit Note", "DP/CN1": "Debit Note"}, "the panel shows each row's kind before anything is added: the bill Purchase; “Purchase Return”, “Debit Note”, “dbn”, “Credit Note” each a Debit Note (%s)" % vts())
    for q in qids(): answer(q[0], "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    pn = E("""() => { const co = CO(); return Object.values(D().entries).filter(e => e.readMode === 'sheet' && /^DP\/(6|PR|DN|DBN|CN)/.test(e.x.invoiceNo)).map(e => { e.natureId = "none"; if (e.status === "draft") approve(e);
      const x = e.status === "approved" ? voucherXml(e, co) : "", m = x.match(/<LEDGERNAME>Dev Packaging<\/LEDGERNAME>\s*<ISDEEMEDPOSITIVE>(\w+)</);
      return [e.x.invoiceNo, vchTypeOf(e, co), (x.match(/VCHTYPE="([^"]*)"/) || [])[1] || e.status, m ? m[1] : "", e.x.total]; }).sort(); }""")
    ok(pn == [["DP/601", "Purchase", "Purchase", "No", 1180], ["DP/CN1", "Debit Note", "Debit Note", "Yes", 354], ["DP/DBN1", "Debit Note", "Debit Note", "Yes", 59], ["DP/DN1", "Debit Note", "Debit Note", "Yes", 118], ["DP/PR1", "Debit Note", "Debit Note", "Yes", 236]],
       "the bills: Purchase with the supplier credited; each note a Debit Note with every line reversed (the supplier debited), amounts positive (%s)" % pn)
    # -- Purchase, no type column: a negative total is a note
    E("() => goStep('review', 'bills')"); W(500)
    n1 = len(E("window.__ai"))
    upload("purchase_negative.xlsx", "#fileIn")
    if step() == "map": pg.click("#app [data-sheet-save]"); W(800)
    ok(vts() == {"DP/701": "Purchase", "DP/702": "Debit Note"}, "no type column: the row with a negative total is a Debit Note, the other a Purchase (%s)" % vts())
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    pn = E("Object.values(D().entries).filter(e => /^DP\\/70/.test(e.x.invoiceNo)).map(e => [e.x.invoiceNo, vchTypeOf(e, CO()), e.x.taxable, e.x.igst, e.x.total]).sort()")
    ok(pn == [["DP/701", "Purchase", 1000, 180, 1180], ["DP/702", "Debit Note", 400, 72, 472]], "and its amounts are taken positive (%s)" % pn)
    pu = E("() => { const e = Object.values(D().entries).find(e => e.x.invoiceNo === 'DP/702'); return decodeURIComponent(PostCheck.vouchersUrl(CO(), 'T', e)); }")
    ok("Purchase" in pu and "Debit Note" in pu and "Journal" in pu, "the already-booked check asks Tally for Purchase, Journal and Debit Note vouchers (%s)" % pu[-60:])
    # -- Sales, a type column
    E("(id) => { S.tab = 'sales'; S.step = null; SL().list = []; saveSales(); render(); }", cid); W(600)
    upload("sales_notes.xlsx", "#salesIn")
    ok(step() == "check" and E("SheetImport.st() && SheetImport.st().how") == "known", "Sales notes: the saved layout reads the sheet")
    want = {"UP/26-27/0011": "Sales", "CN/26-27/01": "Credit Note", "SR/26-27/02": "Credit Note", "CRN/26-27/03": "Credit Note", "DN/26-27/01": "Debit Note", "DBN/26-27/02": "Debit Note"}
    ok(vts() == want, "the panel shows each row's kind: “Sales UP” Sales; “Credit Note”, “Sales Return”, “crn” Credit Note; “Debit Note”, “DBN” Debit Note (%s)" % vts())
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    sn = E("""SL().list.map(v => { const x = salesVoucherXml(v, CO()), m = x.match(/<ISPARTYLEDGER>Yes<\/ISPARTYLEDGER>\s*<AMOUNT>(-?[\d.]+)</), d = x.match(/<ISDEEMEDPOSITIVE>(\w+)<\/ISDEEMEDPOSITIVE>\s*<ISPARTYLEDGER>Yes/);
      return [v.x.number.replace(" (CN)", ""), (x.match(/VCHTYPE="([^"]*)"/) || [])[1], d ? d[1] : "", v.x.total, v.status]; })""")
    ok(sorted(sn) == sorted([["UP/26-27/0011", "Sales", "Yes", 1180, "ready"], ["CN/26-27/01", "Credit Note", "No", 590, "ready"], ["SR/26-27/02", "Credit Note", "No", 236, "ready"], ["CRN/26-27/03", "Credit Note", "No", 118, "ready"],
        ["DN/26-27/01", "Debit Note", "Yes", 354, "ready"], ["DBN/26-27/02", "Debit Note", "Yes", 118, "ready"]]), "the vouchers: Sales and Debit Note debit the customer, a Credit Note credits it; amounts positive; all Ready (%s)" % sn)
    # the already-booked check: the same types asked of Tally; a note is matched to a note, an invoice never to a note
    chk = E("""async () => { const tv = window.tallyVia, tc = window.tallyCall; let url = "";
      const cn = SL().list.find(v => /^CN\//.test(v.x.number)), inv = SL().list.find(v => v.x.number === "UP/26-27/0011"), dn = SL().list.find(v => /^DN\//.test(v.x.number));
      window.tallyVia = () => true; window.tallyCall = async (co, u) => { url = decodeURIComponent(u); return {vouchers: [{number: cn.x.number, type: "Credit Note", date: "20261013", amount: 590, guid: "g1", party: cn.customerLedger},
        {number: inv.x.number, type: "Credit Note", date: "20261012", amount: 1180, guid: "g2", party: inv.customerLedger}, {number: dn.x.number, type: "Sales", date: "20261016", amount: 354, guid: "g3", party: dn.customerLedger}]}; };
      try { await salesCheckTally(SL().list.filter(v => v.status === "ready")); } finally { window.tallyVia = tv; window.tallyCall = tc; }
      const r = {url, cn: cn.status, inv: inv.status, dn: dn.status}; [cn, inv, dn].forEach(v => { if (v.status === "intally"){ v.status = "ready"; delete v.tallyMatch; } }); return r; }""")
    # (next-fix-sales-upload, item 2: every voucher of the period is asked for, and the Sales-class types kept here)
    ok(chk["url"].startswith("/vouchers?") and "types=" not in chk["url"], "the already-booked check asks Tally for every voucher of the period, so no Sales, Credit Note or Debit Note type is left out (%s)" % chk["url"][-60:])
    ok(chk["cn"] == "intally" and chk["inv"] == "ready" and chk["dn"] == "ready", "a Credit Note of that number in Tally sets the credit note aside; an invoice or a debit note is not taken for another kind's voucher (%s)" % chk)
    # -- Sales, no type column: a negative total is a credit note
    E("() => { SheetImport.close(); SL().list = []; saveSales(); render(); }"); W(400)
    upload("sales_negative.xlsx", "#salesIn")
    if step() == "map": pg.click("#app [data-sheet-save]"); W(800)
    ok(vts() == {"UP/26-27/0021": "Sales", "UP/26-27/0022": "Credit Note"}, "no type column: the row with a negative total is a Credit Note (%s)" % vts())
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    sn = E("SL().list.map(v => [v.x.number.replace(' (CN)', ''), (salesVoucherXml(v, CO()).match(/VCHTYPE=\"([^\"]*)\"/) || [])[1], v.x.taxable, v.x.igst, v.x.total, v.status]).sort()")
    ok(sn == [["UP/26-27/0021", "Sales", 1000, 180, 1180, "ready"], ["UP/26-27/0022", "Credit Note", 400, 72, 472, "ready"]], "and its amounts are taken positive (%s)" % sn)
    E("SheetImport.close()"); W(200)

    print("9. the sheet again over waiting invoices: never another invoice's, never a person's ledger; a changed Ready one to review")
    E("() => { SL().list = []; saveSales(); render(); }"); W(300)
    upload("sales_owner_shape.xlsx", "#salesIn")
    for q in qids(): answer(q[0], "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    ok(E("SL().list.map(v => v.status)") == ["ready"] * 4, "four invoices from the sheet, waiting (%s)" % E("SL().list.map(v => v.status)"))
    E("""() => { const g = (n) => SL().list.find(v => v.x.number === "UP/26-27/000" + n);
      // 1: another customer's invoice of the same number and date (H1: the party differs)
      Object.assign(g(1).x, {customerName: "Chitra Foods"}); Object.assign(g(1), {customerLedger: "Chitra Foods (Lucknow)", userLedger: true, salesLedgers: {18: "Consulting Income (B)"}, id: "keep1"});
      // 4: the same customer and number, another amount (H1: the total differs)
      Object.assign(g(4).x, {taxable: 1000, cgst: 90, sgst: 90, total: 1180}); Object.assign(g(4), {salesLedgers: {18: "Consulting Income (B)"}, id: "keep4"});
      // 2: the person chose the customer ledger on the Sales page (its mark: "Set by you"), in any group (Cash), and a sales ledger: theirs stand
      Object.assign(g(2), {customerLedger: "Cash", userLedger: true, custSource: "Set by you", salesLedgers: {18: "Consulting Income (B)"}, status: "ready"});
      // 3: a Ready invoice whose customer FinCom had only matched (not a person's): the upload sets it (M2: back to To review)
      Object.assign(g(3), {customerLedger: "Asha Textiles Pvt Ltd", userLedger: false, custSure: true, status: "ready"});
      saveSales(); render(); }"""); W(300)
    upload("sales_owner_shape.xlsx", "#salesIn")
    for q in qids(): answer(q[0], "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    L = E("SL().list.map(v => ({id: v.id, no: v.x.number, name: v.x.customerName, total: v.x.total, cust: v.customerLedger, sl: Object.values(v.salesLedgers || {}).join(), st: v.status, p: (v.problems || []).join()}))")
    one = lambda f: ([v for v in L if f(v)] or [{"cust": "", "sl": "", "st": "", "name": "", "total": 0, "p": ""}])[0]
    k1, k4 = one(lambda v: v["id"] == "keep1"), one(lambda v: v["id"] == "keep4")
    ok(k1["cust"] == "Chitra Foods (Lucknow)" and k1["sl"] == "Consulting Income (B)" and k1["name"] == "Chitra Foods", "H1: another customer's invoice of the same number and date is not written over (%s)" % k1)
    ok(k4["total"] == 1180 and k4["sl"] == "Consulting Income (B)", "H1: nor one of the same customer with another total (%s)" % k4)
    ok("2 added" in res and "2 already here" in res and len(L) == 6, "the sheet's two are new invoices; the two that are the same are not added again (%s; %d here)" % (res, len(L)))
    n1 = one(lambda v: v["no"] == "UP/26-27/0001" and v["id"] != "keep1"); n4 = one(lambda v: v["no"] == "UP/26-27/0004" and v["id"] != "keep4")
    ok(n1["cust"] == "Asha Textiles Pvt Ltd" and n1["total"] == 1180 and n4["total"] == 3540 and "already exists" in n1["p"] and n1["st"] == "review", "the new ones carry the sheet's figures and say the number already exists: To review, never posted by themselves (%s)" % [n1, n4])
    v2 = one(lambda v: v["no"] == "UP/26-27/0002")
    ok(v2["cust"] == "Cash" and v2["sl"] == "Consulting Income (B)" and v2["st"] == "ready", "M2: the customer ledger a person set (“Set by you”, whatever its group: Cash) and their sales ledger are not replaced (%s)" % v2)
    v3 = one(lambda v: v["no"] == "UP/26-27/0003")
    ok(v3["cust"] == "Bharat Tools LLP" and v3["st"] == "review", "M2: a Ready invoice whose ledger the upload changed goes back to To review (%s)" % v3)
    E("SheetImport.close()"); W(200)

    print("10. Purchase as Journal: chosen on the panel, the bills' own journal voucher; never posted twice")
    E("() => { SheetImport.close(); S.tab = null; goStep('review', 'bills'); }"); W(600)
    upload("purchase_journal.xlsx", "#fileIn")
    ok(step() == "check" and pa() == "Purchase", "the choice made before is remembered for the client: Purchase (%s)" % pa())
    if pa(): pg.select_option("#app [data-sheet-postas]", "Journal"); W(300)
    ok(pa() == "Journal" and E("billVt(CO())") == "Journal" and vts() == {"DP/801": "Journal", "DP/802": "Journal", "DP/PR8": "Debit Note"} and pg.locator("#app [data-sheet-postas-note]").count() == 1,
       "Journal chosen: the rows say Journal, the return still Debit Note; kept in the client's setting, and said (%s)" % vts())
    for q in qids(): answer(q[0], "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    oth = E("Object.values(D().entries).filter(e => /^DP\\/(5|6|7)0/.test(e.x.invoiceNo) && !e.noteKind && e.status !== 'duplicate').map(e => [e.x.invoiceNo, vchTypeOf(e, CO())]).sort()")
    ok(oth == [["DP/501", "Purchase"], ["DP/601", "Purchase"], ["DP/701", "Journal"]], "the client's other bill still waiting follows the same setting (bills and sheets agree); the two approved while it was Purchase keep Purchase (%s)" % oth)
    APPROVE = """(no) => { const co = CO(), e = Object.values(D().entries).find(e => e.x.invoiceNo === no); e.natureId = "none"; if (e.status === "draft") approve(e);
      (e.snapshot.lines || []).forEach(l => { const ck = l.ck || (/^Client setup/.test(l.why || "") ? (l.role === "gst" && l.head ? "gst:" + l.head.toLowerCase() : "") : ""); if (ck && l.ledger) choiceConfirm(co, ck, l.ledger); });
      const x = voucherXml(e, co), amts = [...x.matchAll(/<ALLLEDGERENTRIES\.LIST>\s*<LEDGERNAME>([^<]*)<\/LEDGERNAME>\s*<ISDEEMEDPOSITIVE>(\w+)<\/ISDEEMEDPOSITIVE>[\s\S]*?<AMOUNT>(-?[\d.]+)<\/AMOUNT>/g)].map(m => [m[1], m[2], Number(m[3])]);
      return {id: e.id, type: (x.match(/VCHTYPE="([^"]*)"/) || [])[1], name: (x.match(/<VOUCHERTYPENAME>([^<]*)</) || [])[1], lines: amts, sum: Math.round(amts.reduce((a, l) => a + l[2], 0) * 100) / 100,
        ref: /<BILLALLOCATIONS\.LIST>\s*<NAME>([^<]*)</.test(x) ? x.match(/<BILLALLOCATIONS\.LIST>\s*<NAME>([^<]*)</)[1] : "", note: vchTypeOf(e, co)}; }"""
    j1 = E(APPROVE, "DP/801")
    L = {l[0]: l for l in j1["lines"]}
    ok(j1["type"] == "Journal" and j1["name"] == "Journal", "the voucher as it goes to Tally is a Journal (%s)" % j1["type"])
    ok(j1["sum"] == 0 and L.get("Dev Packaging", [0, "", 0])[1:] == ["No", 2360] and L.get("Purchase of Goods (UP)", [0, "", 0])[1:] == ["Yes", -2000] and L.get("Input CGST", [0, "", 0])[1:] == ["Yes", -180] and L.get("Input SGST", [0, "", 0])[1:] == ["Yes", -180] and j1["ref"] == "DP/801",
       "the bills' own journal: Dr the purchase ledger 2,000 and input CGST / SGST 180 each, Cr the party 2,360 with its bill reference; balanced (%s, ref %s)" % (j1["lines"], j1["ref"]))
    r8 = E(APPROVE, "DP/PR8")
    ok(r8["type"] == "Debit Note" and r8["sum"] == 0 and {l[0]: l[1] for l in r8["lines"]}.get("Dev Packaging") == "Yes", "the return is still a Debit Note, the party debited (%s)" % r8["type"])
    E("""(id) => { Object.values(D().entries).forEach(e => { if (e.readMode === 'sheet' && e.status === 'approved' && e.id !== id){ e.status = 'draft'; e.snapshot = null; } });
      Ledgers.st[S.coId] = null; delete Ledgers.busy[S.coId]; window.__enq.length = 0; refreshStats(S.coId); S.postTabs[S.coId] = "topost"; goStep("post", "bills"); }""", j1["id"]); W(900)
    def post_bills():
        if not pg.locator("#app [data-post-main]").count() or not pg.locator("#app [data-post-main]").is_enabled(): return
        pg.click("#app [data-post-main]"); W(800)
        for i in range(30):
            if pg.locator('#confirmBox [data-cbx="yes"]').count() and pg.locator('#confirmBox [data-cbx="yes"]').is_visible(): pg.click('#confirmBox [data-cbx="yes"]')
            W(300)
            if not E("!!(S.billPost && S.billPost.busy)") and not (pg.locator('#confirmBox [data-cbx="yes"]').count() and pg.locator('#confirmBox [data-cbx="yes"]').is_visible()): break
    post_bills()
    enq = E("window.__enq")
    ok(len(enq) == 1 and [v["id"] for v in enq[0]["vouchers"]] == [j1["id"]] and 'VCHTYPE="Journal"' in enq[0]["vouchers"][0]["xml"], "Post: one posting, the Journal voucher (%s; %s)" % (len(enq), (E("window.__toasts") or [])[-2:]))
    E("""() => { S.postTabs[S.coId] = "topost"; goStep("post", "bills"); }"""); W(600)
    post_bills(); E("() => postBillsToTally()"); W(1200)
    ok(len(E("window.__enq")) == 1, "a second Post posts nothing: the journal is not sent twice (%d)" % len(E("window.__enq")))
    # a journal of that reference and party already in Tally (posted from elsewhere): found by reference, as a bill's is
    j2 = E(APPROVE, "DP/802")
    found = E("""(id) => { const e = D().entries[id], co = CO();
      const vs = [{type: "Journal", number: "77", reference: "DP/802", party: "Dev Packaging", date: "20261025", amount: 1180, guid: "gj", narration: ""}, {type: "Journal", number: "78", reference: "ZZ/1", party: "Dev Packaging", date: "20261025", amount: 1180, guid: "other"}];
      return {url: decodeURIComponent(PostCheck.vouchersUrl(co, "T", e)), r: JSON.stringify(PostCheck.match(e, vs) || null).slice(0, 300)}; }""", j2["id"])
    ok("Journal" in found["url"].split("types=")[-1] and "gj" in found["r"], "the already-booked check asks Tally for Journal vouchers and finds the journal by its reference (%s; %s)" % (found["url"][-70:], found["r"][:160]))

    print("11. held for a person: a negative amount the Type column does not explain; Purchase Return on Sales")
    E("(id) => { S.tab = 'sales'; S.step = null; SL().list = []; SL().filter = 'review'; saveSales(); render(); }", cid); W(600)
    upload("sales_held.xlsx", "#salesIn")
    hold = E("Object.fromEntries([...document.querySelectorAll('#app [data-sheet-hold]')].map(x => [x.getAttribute('data-sheet-vt'), x.innerText]))")
    ok(sorted(hold) == ["UP/26-27/0031", "UP/26-27/0032"] and "Negative amount: is this a return? Set it in the Type column" in hold.get("UP/26-27/0031", "") and "Purchase Return" in hold.get("UP/26-27/0032", "") and vts().get("UP/26-27/0033") == "Sales",
       "the panel says which rows wait for a person and why; “Non-returnable” is a plain Sales invoice (%s)" % hold)
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    hs = E("Object.fromEntries(SL().list.map(v => [v.x.number, [v.status, (v.problems || [])[0] || '', v.x.total, v.x.noteKind || '']]))")
    ok(hs.get("UP/26-27/0031") == ["review", "Negative amount: is this a return? Set it in the Type column", -472, ""], "the negative invoice waits in To review with the plain reason, its amount as the sheet has it: not turned positive, not a credit note by itself (%s)" % hs.get("UP/26-27/0031"))
    ok((hs.get("UP/26-27/0032") or ["", "", 0, ""])[0] == "review" and "credit note or a debit note" in (hs.get("UP/26-27/0032") or ["", ""])[1] and hs.get("UP/26-27/0033") == ["ready", "", 118, ""], "“Purchase Return” on Sales waits too; the plain invoice is Ready (%s)" % [hs.get("UP/26-27/0032"), hs.get("UP/26-27/0033")])
    E("() => { SheetImport.close(); SL().list = SL().list.filter(v => v.status !== 'ready'); render(); }"); W(400)
    wt = pg.inner_text("#app [data-post-why]") if pg.locator("#app [data-post-why]").count() else ""
    ok("2 invoices need a correction" in wt, "and Post says why nothing is ready (%s)" % wt)
    # Edit type on the held row, there
    id32 = E("SL().list.find(v => v.x.number === 'UP/26-27/0032').id")
    ok(pg.locator("#app select[data-edit-type]").count() == 2, "each held row has “Edit type” (%d)" % pg.locator("#app select[data-edit-type]").count())
    if pg.locator('#app select[data-edit-type="%s"]' % id32).count(): pg.select_option('#app select[data-edit-type="%s"]' % id32, "debit"); W(400)
    v32 = E("(id) => { const v = SL().list.find(v => v.id === id); return [v.x.noteKind, v.x.total, v.hold || '', v.status, (v.problems || []).length, (salesVoucherXml(v, CO()).match(/VCHTYPE=\"([^\"]*)\"/) || [])[1]]; }", id32)
    ok(v32 == ["debit", 354, "", "ready", 0, "Debit Note"], "Edit type → Debit Note: the row is a debit note, held no more, Ready (%s)" % v32)
    # the sheet again with its Type column put right: the held row is put right in place
    id31 = E("SL().list.find(v => v.x.number === 'UP/26-27/0031').id")
    upload("sales_held_fixed.xlsx", "#salesIn")
    ok(pg.locator("#app [data-sheet-hold]").count() == 0, "the corrected sheet holds nothing")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    L = E("SL().list.map(v => [v.id, v.x.number, v.x.noteKind || '', v.x.total, v.hold || '', v.status])")
    v31 = ([x for x in L if x[0] == id31] or [[]])[0]
    ok(v31[1:] == ["26-27/0031-CN1", "credit", 472, "", "ready"] and len(L) == 3 and "1 held before, now put right" in res and "1 added" in res and "1 already here" in res,
       "the held invoice itself becomes the credit note (the same row: nothing deleted by hand, nothing twice); the one set by Edit type is already here (%s; %s)" % (v31, res))
    E("SheetImport.close()"); W(200)
    E("() => { S.tab = null; goStep('review', 'bills'); }"); W(600)
    upload("purchase_held.xlsx", "#fileIn")
    hold = E("[...document.querySelectorAll('#app [data-sheet-hold]')].map(x => x.innerText)")
    ok(len(hold) == 2 and "Negative amount" in hold[0], "Purchase: the negative bills their Type column calls “Purchase UP” are held the same way (%s)" % hold)
    ok(pg.locator("#app [data-sheet-panel] select[data-edit-type]").count() == 2, "and the panel's held rows have “Edit type” too")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    hb = E("""() => { const e = Object.values(D().entries).find(e => e.x.invoiceNo === 'DP/901'); if (!e) return null; e.natureId = "none"; try { approve(e); } catch (x){}
      return [e.x.total, e.noteKind || "", e.readNote || "", e.status, (e.uncertain || []).join()]; }""")
    ok(hb and hb[0] == -472 and hb[1] == "" and "Negative amount: is this a return?" in hb[2] and hb[3] == "draft", "the bill keeps the sheet's figure, says the reason, and cannot be approved as it is (%s)" % hb)
    # Edit type on the held bill, and the sheet again with its Type put right
    id902 = E("Object.values(D().entries).find(e => e.x.invoiceNo === 'DP/902').id")
    E("() => { SheetImport.close(); goStep('review', 'bills'); }"); W(500)
    E("(id) => { S.filter = 'draft'; S.selected = id; S.drawerOpen = true; render(); }", id902); W(700)
    ok(pg.locator('#app select[data-edit-type="%s"]' % id902).count() == 1, "the held bill has “Edit type”")
    if pg.locator('#app select[data-edit-type="%s"]' % id902).count(): pg.select_option('#app select[data-edit-type="%s"]' % id902, "credit"); W(400)
    else: E("(id) => billSetKind(id, 'credit')", id902)
    E("() => { S.drawerOpen = false; S.selected = null; render(); }"); W(300)
    b902 = E("(id) => { const e = D().entries[id]; return [e.noteKind || '', e.x.total, e.hold || '', vchTypeOf(e, CO()), e.tdsSkip || '']; }", id902)
    ok(b902 == ["credit", 118, "", "Debit Note", "note"], "Edit type → Debit Note (a return): the bill is one, its amount positive, held no more (%s)" % b902)
    id901 = E("Object.values(D().entries).find(e => e.x.invoiceNo === 'DP/901').id")
    E("() => goStep('review', 'bills')"); W(400)
    upload("purchase_held_fixed.xlsx", "#fileIn")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    b = E("Object.values(D().entries).filter(e => /^DP\\/90/.test(e.x.invoiceNo) && e.status !== 'duplicate').map(e => [e.id, e.x.invoiceNo, e.noteKind || '', e.x.total, e.hold || '', e.status]).sort((a, b) => a[1].localeCompare(b[1]))")
    ok(len(b) == 2 and b[0] == [id901, "DP/901", "credit", 472, "", "draft"] and "1 held before, now put right" in res, "the corrected sheet puts the held bill right in place; the other is not added twice (%s; %s)" % (b, res))
    E("SheetImport.close()"); W(200)

    print("12. the final review: one number on two rows; Edit type's guards; no TDS on a return; the client's own type name")
    # -- Sales: UP/X/1 1,180 and UP/X/1 -472 (its Type says only "Sales UP")
    E("(id) => { S.tab = 'sales'; S.step = null; SL().list = []; SL().filter = 'review'; saveSales(); render(); }", cid); W(600)
    def up_sales(name):
        upload(name, "#salesIn")
        if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
        r = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
        E("SheetImport.close()"); W(200)
        return r
    rows = lambda: E("SL().list.map(v => [v.id, v.x.number, v.x.noteKind || '', v.x.total, !!v.hold]).sort((a, b) => b[3] - a[3])")
    up_sales("sales_repro.xlsx")
    r0 = rows()
    ok(len(r0) == 2 and r0[0][1:] == ["UP/X/1", "", 1180, False] and r0[1][1:] == ["UP/X/1", "", -472, True], "the two rows of UP/X/1: the invoice of 1,180, and the negative row held (%s)" % [x[1:] for x in r0])
    res = up_sales("sales_repro.xlsx")
    ok(rows() == r0 and "0 added" in res and "2 already here" in res and "put right" not in res, "the same sheet again: the held row is as it was (the 1,180 row does not rewrite it), nothing added (%s; %s)" % ([x[1:] for x in rows()], res))
    # Edit type does nothing to a row that is not held, or is not waiting
    g = E("""() => { const inv1 = SL().list.find(v => !v.hold), held = SL().list.find(v => v.hold); salesSetKind(inv1.id, "credit"); const a = [inv1.x.noteKind || "", inv1.x.number];
      held.status = "posted"; salesSetKind(held.id, "credit"); const b = [held.x.noteKind || "", held.x.total, !!held.hold]; held.status = "review"; return [a, b]; }"""); W(300)
    ok(g == [["", "UP/X/1"], ["", -472, True]], "Edit type does nothing to an invoice that is not held, nor to one already posted (%s)" % g)
    res = up_sales("sales_repro_fixed.xlsx")
    r1 = rows()
    ok(len(r1) == 2 and r1[0] == r0[0] and r1[1] == [r0[1][0], "UP/X/1-CN1", "credit", 472, False] and "1 held before, now put right" in res and "1 already here" in res,
       "the corrected sheet: the held row itself becomes the credit note of 472; the invoice of 1,180 is untouched (%s; %s)" % ([x[1:] for x in r1], res))
    # -- Purchase: QP/2 1,180 and QP/2 -472; a 1,00,000 professional-fees bill and its return
    E("() => { S.tab = null; goStep('review', 'bills'); }"); W(600)
    def up_bills(name):
        upload(name, "#fileIn")
        for q in qids(): answer(q[0], "create")
        if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
        r = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
        E("SheetImport.close()"); W(200)
        return r
    qp = lambda ids=None: E("(ids) => Object.values(D().entries).filter(e => /^QP\\//.test(e.x.invoiceNo) && (ids ? ids.includes(e.id) : (e.hold || e.status !== 'duplicate'))).map(e => [e.id, e.x.invoiceNo, e.noteKind || '', e.x.total, !!e.hold, e.tdsSkip || '']).sort((a, b) => a[1].localeCompare(b[1]) || b[3] - a[3])", ids)
    up_bills("purchase_repro.xlsx")
    q0 = qp(); qids0 = [x[0] for x in q0]
    ok([x[1:] for x in q0] == [["QP/1", "", 118000, False, ""], ["QP/2", "", 1180, False, ""], ["QP/2", "", -472, True, ""], ["QP/R1", "credit", 118000, False, "note"]], "the bills: QP/2 of 1,180 and its negative row held; the return marked as carrying no TDS (%s)" % [x[1:] for x in q0])
    tds = E("""() => { const co = CO(); return ["QP/1", "QP/R1"].map(no => { const e = Object.values(D().entries).find(e => e.x.invoiceNo === no && e.status === "draft"); e.natureId = "professional"; const p = compute(e, S.coId);
      return [no, Math.round(num(p.tds)), vchTypeOf(e, co)]; }); }""")
    ok(len(tds) == 2 and tds[0][1] > 0 and tds[1][1] == 0 and tds[1][2] == "Debit Note", "professional fees of 1,00,000: the bill has TDS (%s), its return (a Debit Note) TDS 0 (%s)" % (tds[0][1] if tds else "", tds))
    held = [x for x in q0 if x[4]]
    hid = held[0][0] if held else ""
    na = E("""(id) => { const e = D().entries[id]; if (!e) return null; const keep = Object.assign({}, e.x); ["taxable", "igst", "total"].forEach(f => { e.x[f] = Math.abs(e.x[f]); }); e.natureId = "none";
      const miss = (compute(e, S.coId).missing || []).join("; "); try { approve(e); } catch (x){} const st = e.status; Object.assign(e.x, keep); return [st, miss]; }""", hid)
    ok(na and na[0] != "approved" and "its type" in na[1], "a held bill is not approved until its type is set, even with its amount typed positive (%s)" % na)
    res = up_bills("purchase_repro.xlsx")
    ok(qp(qids0) == q0 and "0 added" in res and "put right" not in res, "the same sheet again: the held bill is as it was (the 1,180 row does not rewrite it), nothing added (%s; %s)" % ([x[1:] for x in qp(qids0)], res))
    res = up_bills("purchase_repro_fixed.xlsx")
    q1 = qp(qids0)
    was = [x for x in q1 if x[0] == hid]
    ok(len(q1) == 4 and was and was[0][1:] == ["QP/2", "credit", 472, False, "note"] and [x for x in q1 if x[1] == "QP/2" and x[3] == 1180] == [x for x in q0 if x[1] == "QP/2" and x[3] == 1180] and "1 held before, now put right" in res,
       "the corrected sheet: the held bill itself becomes the return of 472 (no TDS on it); the bill of 1,180 is untouched (%s; %s)" % ([x[1:] for x in q1], res))
    g = E("""(id) => { const e = D().entries[id]; const st = e.status; e.hold = "x"; e.status = "approved"; billSetKind(id, "bill"); const a = [e.noteKind || "", e.tdsSkip || ""]; e.status = st; delete e.hold; return a; }""", hid)
    ok(g == ["credit", "note"], "Edit type does nothing to an approved bill (%s)" % g)
    # -- the client's own name for its purchase voucher type
    E("() => { const co = CO(); co.voucherType = 'Purchase GST'; delete co.postAs; goStep('review', 'bills'); }"); W(400)
    upload("purchase_journal.xlsx", "#fileIn")
    a = [pa(), vts().get("DP/801"), vts().get("DP/PR8")]
    if pa(): pg.select_option("#app [data-sheet-postas]", "Journal"); W(300)
    b = [pa(), vts().get("DP/801"), E("CO().voucherType"), E("billVt(CO())")]
    if pa(): pg.select_option("#app [data-sheet-postas]", "Purchase"); W(300)
    c = [pa(), vts().get("DP/801"), E("CO().voucherType"), E("billVt(CO())"), E("CO().postAs || null")]
    ok(a == ["Purchase", "Purchase GST", "Debit Note"] and b == ["Journal", "Journal", "Purchase GST", "Journal"] and c == ["Purchase", "Purchase GST", "Purchase GST", "Purchase GST", None],
       "a client whose own type is “Purchase GST”: Purchase posts as it; Journal chosen leaves the name alone; Purchase chosen back posts as it again (%s %s %s)" % (a, b, c))
    E("() => { SheetImport.close(); CO().voucherType = 'Journal'; delete CO().postAs; }"); W(200)

    print("13. Client setup undoes the panel's Post as; an approved bill keeps the type it was approved with")
    E("() => { const co = CO(); co.voucherType = 'Journal'; delete co.postAs; SheetPost.setPostAs('Purchase'); }"); W(200)
    a = [E("CO().voucherType"), E("billVt(CO())")]
    E("() => goTab('cotally')"); W(700)
    radios = lambda: E("[...document.querySelectorAll('#app input[name=vtype]')].map(r => r.checked)")
    txt = pg.inner_text("#app .vtype") if pg.locator("#app .vtype").count() else ""
    ok(a == ["Journal", "Purchase"] and radios() == [False, True, False] and "“Purchase” vouchers" in txt, "Client setup shows what bills really post as: Purchase, chosen on a sheet over the client's Journal (%s %s)" % (a, radios()))
    if pg.locator("#app input[name=vtype]").count(): pg.locator("#app input[name=vtype]").nth(0).check(); W(400)
    b = [E("CO().voucherType"), E("billVt(CO())"), E("CO().postAs || null")]
    ok(b == ["Journal", "Journal", None] and radios() == [True, False, False], "Journal chosen in Client setup: bills post as Journal again; the sheet's choice is gone (%s)" % b)
    E("() => { const co = CO(); co.voucherType = 'Purchase GST'; delete co.postAs; SheetPost.setPostAs('Journal'); coCommit('voucherType', 'Purchase GST'); }"); W(200)
    ok(E("billVt(CO())") == "Purchase GST" and E("CO().postAs || null") is None, "and the client's own name typed there again undoes a sheet's Journal (%s)" % E("billVt(CO())"))
    # an approved bill keeps its type: QP/1 approved under Journal, then the client's type changed
    st = E("""() => { const co = CO(); co.voucherType = "Journal"; delete co.postAs; const e = Object.values(D().entries).find(e => e.x.invoiceNo === "QP/1" && e.status === "draft"); if (!e) return null;
      e.natureId = "none"; approve(e); const a = [e.status, vchTypeOf(e, co), (voucherXml(e, co).match(/VCHTYPE="([^"]*)"/) || [])[1]];
      coCommit("voucherType", "Purchase"); const b = [vchTypeOf(e, co), (voucherXml(e, co).match(/VCHTYPE="([^"]*)"/) || [])[1]];
      const d = Object.values(D().entries).find(x => x.x.invoiceNo === "DP/801" && x.status === "draft") || Object.values(D().entries).find(x => x.status === "draft" && !x.noteKind && !x.hold);
      const c = d ? vchTypeOf(d, co) : "no draft"; e.status = "draft"; const back = vchTypeOf(e, co); coCommit("voucherType", "Journal"); return [a, b, c, back]; }""")
    ok(st and st[0] == ["approved", "Journal", "Journal"] and st[1] == ["Journal", "Journal"] and st[2] == "Purchase" and st[3] == "Purchase",
       "a bill approved as Journal still posts as Journal after the client's type is changed to Purchase; a bill waiting, and that bill sent back to To review, take Purchase (%s)" % st)
    print("14. next-fix-sales-upload: a sheet with no GSTIN column; rows of two rates; the AI's mapping kept until saved")
    # made-up parties: their GSTIN and state only in their Tally ledgers (the client is in Uttar Pradesh, 09)
    TMP = tempfile.mkdtemp(prefix="salesfix-")
    # (step 13 leaves Client setup's Tally draft unsaved: its "Save your changes?" is answered first)
    E("() => { if (typeof Drafts === 'object' && Drafts.clear) try { Drafts.clear(); } catch (e){} }")
    E("(id) => { S.tab = 'sales'; S.step = null; return loadSales(id).then(() => render()); }", cid); W(1200)
    def no_save():
        b = pg.locator("#confirmBox button", has_text="Don’t save")
        if b.count() and b.first.is_visible(): b.first.click(); W(400)
    no_save()
    G = E("() => { const g = b => b + gstinCheckChar(b); return {delhi: g('07AAACZ1111A1Z'), home: g('09AAACZ2222B1Z')}; }")
    E("""(G) => { const L = S.bank.ledgers.list; [["ZZ Delhi Buyers", "Sundry Debtors", G.delhi, ""], ["ZZ Home Buyers", "Sundry Debtors", G.home, ""], ["ZZ Far Buyers", "Sundry Debtors", "", "Delhi"], ["ZZ Nowhere Buyers", "Sundry Debtors", "", ""]]
        .forEach(([name, group, gstin, state]) => L.push({name, group, gstin, state})); Ledgers.st[S.coId] = null; delete Ledgers.busy[S.coId]; Ledgers.ver = (Ledgers.ver || 0) + 1;
      salesCfgLedger('sales_5_i', 'Consulting Income (B)'); salesCfgLedger('sales_18_i', 'Consulting Income (A)'); salesCfgLedger('sales_18_l', 'Consulting Income (A)');
      SheetImport.close(); SL().list = []; SL().filter = 'review'; saveSales(); render(); }""", G); W(400)
    csvp = os.path.join(TMP, "zz_no_gstin_sales.csv")
    open(csvp, "w").write("Date,Vch No.,Customer Name,Taxable Amount,IGST,CGST,SGST,Invoice Amount\n" +
        "2026-10-20,ZZ/1,ZZ Delhi Buyers,1000,180,0,0,1180\n2026-10-20,ZZ/2,ZZ Home Buyers,1000,180,0,0,1180\n2026-10-21,ZZ/3,ZZ Far Buyers,1000,0,90,90,1180\n" +
        "2026-10-21,ZZ/4,ZZ Nowhere Buyers,500,90,0,0,590\n2026-10-22,MX/1,ZZ Delhi Buyers,1000,50,0,0,1050\n2026-10-22,MX/1,ZZ Delhi Buyers,2000,360,0,0,2360\n")
    def upload_tmp(path):
        E("() => { pickMode = 'company'; }")
        pg.set_input_files("#salesIn", path); W(1800)
    n0 = len(E("window.__ai"))
    upload_tmp(csvp)
    ok(step() == "map" and len(E("window.__ai")) == n0 + 1, "a new layout: FinCom's AI asked once (%s, %d)" % (step(), len(E("window.__ai")) - n0))
    # item 7: the same layout again before it is saved: the mapping waiting is shown again, the AI not asked again
    E("() => SheetImport.close()"); W(300)
    upload_tmp(csvp)
    ok(step() == "map" and len(E("window.__ai")) == n0 + 1 and pg.locator("#app [data-sheet-pending]").count() == 1, "uploaded again before saving: the mapping proposed is shown again, no second AI call (%d)" % (len(E("window.__ai")) - n0))
    E("() => SheetImport.close()"); W(300)
    upload_tmp(csvp)
    ok(len(E("window.__ai")) == n0 + 1, "and a third time: still the one AI call (%d)" % (len(E("window.__ai")) - n0))
    if pg.locator("#app [data-sheet-map-cancel]").count(): pg.locator("#app [data-sheet-map-cancel]").first.dispatch_event("click"); W(400)
    upload_tmp(csvp)
    ok(step() == "map" and len(E("window.__ai")) == n0 + 2, "Cancel lets the mapping go: the next upload asks the AI again (%d)" % (len(E("window.__ai")) - n0))
    no_save()
    # (the faked AI answers "rows are not grouped"; this sheet's rows of one number are one invoice)
    E("() => SheetImport.setTransform('groupByNo', true)"); W(200)
    if step() == "map": pg.click("#app [data-sheet-save]"); W(800)
    ok(E("Object.keys(SheetImport._pend).length") == 0, "saved: nothing is kept waiting any more")
    upload_tmp(csvp)
    ok(step() == "check" and len(E("window.__ai")) == n0 + 2, "after saving, the layout is known: no AI (%s)" % step())
    docs = E("(SheetImport.st().docs || []).map(d => [d.no, d.gstin, d.taxable, d.total, (d.items || []).map(it => [it.rate, it.taxable, it.tax])])")
    mx = [d for d in docs if d[0] == "MX/1"]
    ok(len(docs) == 5 and mx and mx[0][2] == 3000 and mx[0][3] == 3410 and mx[0][4] == [[5, 1000, 50], [18, 2000, 360]], "item 5: MX/1’s rows at 5%% and 18%% are one invoice with an item line a rate (%s)" % mx)
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    E("SheetImport.close()"); W(300)
    V = lambda no: E("""(no) => { const v = SL().list.find(v => v.x.number === no); if (!v) return null; const x = salesVoucherXml(v, CO());
      return {id: v.id, st: v.status, gstin: v.x.customerGstin, pos: v.x.pos, p: (v.problems || []).join(" | "), li: (v.ledgerIssues || []).join(" | "), lines: salesLines(v).map(l => l.side + " " + l.ledger + " " + l.amt),
        reg: (x.match(/<GSTREGISTRATIONTYPE>([^<]*)</) || [])[1] || "", pg: (x.match(/<PARTYGSTIN>([^<]*)</) || [])[1] || "", place: (x.match(/<PLACEOFSUPPLY>([^<]*)</) || [])[1] || "", xml: x}; }""", no)
    a = V("ZZ/1") or {}
    ok(a.get("gstin") == G["delhi"] and a.get("pos") == "07" and a.get("reg") == "Regular" and a.get("pg") == G["delhi"] and a.get("place") == "Delhi" and not a.get("p"),
       "item 1: no GSTIN on the sheet: the party's GSTIN from its Tally ledger, place of supply its state (Delhi), posted as Regular, not to a consumer (%s)" % {k: a.get(k) for k in ["gstin", "pos", "reg", "place", "p"]})
    b = V("ZZ/2") or {}
    ok(b.get("st") == "review" and "IGST is charged, but the place of supply is Uttar Pradesh (the party’s state in its Tally ledger), the state" in b.get("p", "") and "CGST + SGST are expected" in b.get("p", ""),
       "IGST charged to a party of the client's own state: held, the reason said (%s)" % b.get("p"))
    c = V("ZZ/3") or {}
    ok(c.get("st") == "review" and c.get("pos") == "07" and c.get("gstin") == "" and "CGST + SGST are charged, but the place of supply is Delhi (the party’s state in its Tally ledger)" in c.get("p", "") and "so IGST is expected" in c.get("p", ""),
       "CGST + SGST charged to a party of another state (its state only in its ledger): held, said (%s)" % c.get("p"))
    d4 = V("ZZ/4") or {}
    ok(d4.get("st") == "review" and "IGST is charged, but the party’s state is not known" in d4.get("p", ""),
       "IGST with no GSTIN or state anywhere: held with the reason, so it never posts (its XML is left as before) (%s)" % d4.get("p"))
    m = V("MX/1") or {}
    ok(m.get("lines") == ["Dr ZZ Delhi Buyers 3410", "Cr Consulting Income (B) 1000", "Cr Consulting Income (A) 2000", "Cr Output IGST 410"] and not m.get("p") and not m.get("li"),
       "item 5: MX/1 posts in the sales voucher's form of several rates: a sales ledger a rate, the tax as the sheet has it (%s; %s %s)" % (m.get("lines"), m.get("p"), m.get("li")))
    ok(m.get("xml", "").count("<ALLLEDGERENTRIES.LIST>") == 4 and "<LEDGERNAME>Consulting Income (B)</LEDGERNAME>" in m.get("xml", "") and "<AMOUNT>-3410.00</AMOUNT>" in m.get("xml", ""), "… the same voucher XML as any invoice of several rates (no new form)")
    E("() => { SL().filter = 'review'; render(); }"); W(300)
    E("() => { SL().filter = 'ready'; render(); }"); W(300)
    tagged = E("[...document.querySelectorAll('#app [data-gstin-from]')].map(x => x.getAttribute('data-gstin-from'))")
    ok(a.get("id") in tagged and len(tagged) >= 1, "the GSTIN filled from the ledger is said on the invoice: “GSTIN from Tally ledger” (%s)" % tagged)
    E("(id) => salesOpen(id)", a.get("id")); W(700)
    ok("Customer GSTIN (GSTIN from Tally ledger)" in (pg.inner_text("body") or ""), "… and in the open invoice")
    E("() => salesAct('salesClose')"); W(300)
    sx = E(SAME_XML, OLD_XML)
    ok(sx.startswith("same:"), "the invoices of one rate here: XML byte for byte as at 5d3611f5c, the place of supply kept (%s)" % sx)
    nf = E("""() => { const base = {date: "2026-10-23", party: "ZZ Delhi Buyers", gstin: "", pos: "", hsn: "", ledger: "", against: "", note: "", taxable: 100, igst: 18, cgst: 0, sgst: 0, cess: 0, total: 118, rates: [18], lines: 1, rows: [], check: {ok: true}};
      const docs = [Object.assign({}, base, {no: "B2CL/1", sec: "B2CL"}), Object.assign({}, base, {no: "B2CS/1", sec: "B2CS", summary: true}), Object.assign({}, base, {no: "UR/1", regType: "Unregistered"}), Object.assign({}, base, {no: "OK/1"})];
      SheetPost.toSales(docs, S.coId, "zz.json");
      return Object.fromEntries(["B2CL/1", "B2CS/1", "UR/1", "OK/1"].map(n => { const v = SL().list.find(v => v.x.number === n); return [n, v ? [v.x.customerGstin, !!v.sheetHad] : null]; })); }""")
    ok(nf.get("B2CL/1") == ["", False] and nf.get("B2CS/1") == ["", False] and nf.get("UR/1") == ["", False] and nf.get("OK/1") == [G["delhi"], True],
       "GSTR-1's B2CL and B2CS rows, and a row the file calls unregistered: no GSTIN from the ledger; a plain row takes it (%s)" % nf)
    E("() => { SL().list = SL().list.filter(v => !['B2CL/1', 'B2CS/1', 'UR/1', 'OK/1'].includes(v.x.number)); saveSales(); }")
    # an invoice uploaded before this rule (no v.sheetHad): left as it was, also when the page is opened again
    E("""() => { const v = newInvoice({number: "OLD/1", date: "2026-10-24", customerName: "ZZ Delhi Buyers", taxable: 1000, cgst: 90, sgst: 90, total: 1180}, "sheet"); v.customerLedger = "ZZ Delhi Buyers"; v.userLedger = true;
      SL().list.push(v); mapInvoice(v); saveSales(); }"""); W(700)
    E("(id) => loadSales(id).then(() => render())", cid); W(1200)
    ov = E("() => { const v = SL().list.find(v => v.x.number === 'OLD/1'); return v ? [v.x.customerGstin, v.x.pos, !!v.filled] : null; }")
    ok(ov == ["", "", False], "an invoice uploaded before: reloaded, its GSTIN and place of supply are not changed (%s)" % ov)
    E("() => { SL().list = SL().list.filter(v => v.x.number !== 'OLD/1'); saveSales(); }")
    # item 6: a GSTIN typed wrong, then cleared: the label goes at once; a label left from before goes on opening
    E("(id) => { SL().openId = id; salesSetField('customerGstin', '07AAACZ1111A1ZZ'); }", a.get("id"))
    p1 = E("(id) => SL().list.find(v => v.id === id).problems.join(' | ')", a.get("id"))
    E("(id) => { SL().openId = id; salesSetField('customerGstin', ''); }", a.get("id"))
    p2 = E("(id) => SL().list.find(v => v.id === id).problems.join(' | ')", a.get("id"))
    ok("customer GSTIN is not valid" in p1 and "not valid" not in p2, "item 6: a wrong GSTIN is said; cleared, the label goes at once (%r → %r)" % (p1, p2))
    E("(id) => { SL().openId = id; salesSetField('customerGstin', '%s'); }" % G["delhi"], a.get("id"))
    E("(id) => { const v = SL().list.find(v => v.id === id); v.problems = ['customer GSTIN is not valid']; v.x.customerGstin = ''; saveSales(); }", a.get("id")); W(700)
    E("(id) => loadSales(id).then(() => render())", cid); W(1200)
    p3 = E("(id) => { const v = SL().list.find(v => v.id === id); return [(v.problems || []).join(' | '), v.x.customerGstin]; }", a.get("id"))
    ok("not valid" not in p3[0], "a “not valid” label kept from before on a blank GSTIN is gone when the page opens (%s)" % p3)
    E("(id) => { SL().openId = id; salesSetField('customerGstin', '%s'); SL().openId = null; }" % G["delhi"], a.get("id"))

    print("15. the already-booked check: the same entry (its exact type); Not this Tally entry side by side, asked twice")
    box = lambda: pg.inner_text("#confirmBox").replace("\n", " ") if pg.locator("#confirmBox .cbx").count() else ""
    chk = E("""async (G) => { const tv = window.tallyVia, tc = window.tallyCall; let url = "";
      const a = SL().list.find(v => v.x.number === "ZZ/1"), m = SL().list.find(v => v.x.number === "MX/1");
      window.tallyVia = () => true; window.tallyCall = async (co, u) => { url = decodeURIComponent(u); return {vouchers: [
        {number: "ZZ/1", type: "Sales", date: "20261020", party: "ZZ Delhi Buyers", guid: "zz1", entries: [{ledger: "ZZ Delhi Buyers", amount: "-1180.00"}, {ledger: "Consulting Income (A)", amount: "1000.00"}, {ledger: "Output IGST", amount: "180.00"}]},
        {number: "MX/1", type: "GST Sales", date: "20261022", party: "ZZ Delhi Buyers", guid: "mx1", entries: [{ledger: "ZZ Delhi Buyers", amount: "-3410.00"}, {ledger: "Consulting Income (A)", amount: "2000.00"}]},
        {number: "ZZ/3", type: "Journal", date: "20261021", party: "ZZ Far Buyers", guid: "jv", entries: [{ledger: "ZZ Far Buyers", amount: "-1180.00"}, {ledger: "Consulting Income (A)", amount: "1180.00"}]},
        {number: "ZZ/4", type: "Tax Invoice", date: "20261021", party: "ZZ Nowhere Buyers", guid: "ti", entries: [{ledger: "ZZ Nowhere Buyers", amount: "-590.00"}, {ledger: "Consulting Income (A)", amount: "500.00"}]},
        {number: "ZZ/2", type: "Sales", date: "20261020", party: "ZZ Home Buyers", guid: "zz2", entries: [{ledger: "ZZ Home Buyers", amount: "-999.00"}, {ledger: "Consulting Income (A)", amount: "999.00"}]}]}; };
      try { await salesCheckTally(SL().list.filter(v => ["review", "ready"].includes(v.status))); } finally { window.tallyVia = tv; window.tallyCall = tc; }
      const g = n => SL().list.find(v => v.x.number === n);
      return {url, a: a.status, am: a.tallyMatch || null, m: m.status, c: g("ZZ/3").status, d: g("ZZ/4").status, b: g("ZZ/2").status, bn: g("ZZ/2").dupBlock || null, bp: (g("ZZ/2").problems || []).join(" | ")}; }""", G)
    ok("types=" not in chk["url"] and "from=20261019" in chk["url"] and "to=20261023" in chk["url"], "the invoices' own dates only (20 to 22 Oct, a day either side), every type (%s)" % chk["url"][-80:])
    ok(chk["a"] == "intally" and (chk["am"] or {}).get("type") == "Sales" and (chk["am"] or {}).get("amount") == 1180 and (chk["am"] or {}).get("party") == "ZZ Delhi Buyers",
       "the same entry (number, type, year, amount, customer) is found, with its real amount 1,180 and its party (%s)" % chk["am"])
    # (the owner, 24-Nov-2026: both with a GSTIN and the same one, any Sales-class type is the same type: "GST Sales" of the
    # same customer GSTIN, number, year and amount is the same entry; never a Journal. A "Tax Invoice" is a sale too, and
    # with neither GSTIN the same number, date and amount is the same entry: ZZ/4 is In Tally)
    ok(chk["m"] == "intally" and chk["c"] != "intally" and chk["d"] == "intally", "another sales series (“GST Sales”) of the same GSTIN is the same entry; not a Journal of that number crediting Sales Accounts; a “Tax Invoice” of the same number, date and amount, neither with a GSTIN, is (%s, %s, %s)" % (chk["m"], chk["c"], chk["d"]))
    # next-dup-cloud-only (the owner, 23-Nov-2026, "it should flow", superseding 16-Nov-2026's "Post duplicate anyway"):
    # the same number of another amount is another entry: nothing holds it
    ok(not chk["bn"] and "Already in Tally" not in chk["bp"] and "Post again anyway?" not in chk["bp"],
       "the same number of another amount (999 against 1,180): not taken for this invoice, and not held for it (%s; %s)" % (chk["b"], chk["bp"]))
    bid = E("() => SL().list.find(v => v.x.number === 'ZZ/2').id")
    E("(id) => { SL().filter = 'review'; SL().openId = null; render(); }", bid); W(400)
    ok(pg.locator("#app [data-dup-override]").count() == 0 and "Post duplicate anyway" not in pg.inner_text("#app"), "no “Post duplicate anyway” on the page")
    # the cloud copy's read stops at 20,000 entries: an answer that long is not trusted, nothing is posted
    # the cloud copy's read stops at 20,000 entries: an answer that long is read again in smaller pieces (review of
    # d487be4c1), by itself; only one day still at the cap is refused, said plainly
    cap = E("""async () => { const tc = window.tallyCall, asked = []; window.tallyCall = async (co, u) => { const q = new URLSearchParams(decodeURIComponent(u).split("?")[1]), f = q.get("from"), t = q.get("to"); asked.push(f + "-" + t);
        return {vouchers: f === t ? [{number: "D" + f, type: "Sales", date: f, guid: "g" + f}] : Array.from({length: 20000}, (x, i) => ({number: "X" + i, type: "Sales", date: f, guid: "x" + f + i}))}; };
      let r = null, e = null; try { r = await salesVouchersIn(CO(), "2026-10-19", "2026-10-23"); } catch (x){ e = x; } finally { window.tallyCall = tc; }
      return {n: r ? r.length : -1, nums: r ? r.map(x => x.number).sort() : [], asked: asked.length, e: e ? e.message : ""}; }""")
    ok(cap["n"] == 5 and cap["nums"] == ["D20261019", "D20261020", "D20261021", "D20261022", "D20261023"] and not cap["e"], "five days at the cap together: read again in smaller pieces by itself, every day's vouchers in (%s)" % cap)
    cap = E("""async () => { const tc = window.tallyCall; window.tallyCall = async () => ({vouchers: Array.from({length: 20000}, (x, i) => ({number: "X" + i, type: "Sales", date: "20261020", guid: "x" + i}))});
      let e = null; try { await salesVouchersIn(CO(), "2026-10-19", "2026-10-23"); } catch (x){ e = x; } finally { window.tallyCall = tc; } return e ? e.message : "no error"; }""")
    ok(cap.startswith("Too many entries in Tally on " + E("fmtDate('2026-10-19')")) and "in one day" in cap and "nothing was posted" in cap, "one day still at the cap: refused, said plainly (%s)" % cap)
    E("(id) => salesRowAct('nottally', id)", a.get("id")); W(400)
    bx = box()
    ok("Same number and type already in Tally. Posting it again will create a duplicate." in bx and pg.locator("#confirmBox [data-nottally-compare]").count() == 1, "the box: the plain words (%r)" % bx[:160])
    cmp_ = pg.inner_text("#confirmBox [data-nottally-compare]") if pg.locator("#confirmBox [data-nottally-compare]").count() else ""
    ok("In FinCom" in cmp_ and "In Tally" in cmp_ and cmp_.count("1,180") == 2 and cmp_.count("Sales") >= 2 and cmp_.count("ZZ Delhi Buyers") == 2 and cmp_.count(E("fmtDate('2026-10-20')")) == 2,
       "FinCom's and Tally's date, number and type, amount and party side by side (%r)" % cmp_)
    if pg.locator('#confirmBox [data-cbx="yes"]').count(): pg.click('#confirmBox [data-cbx="yes"]'); W(400)
    ok(pg.locator("#confirmBox [data-nottally-again]").count() == 1 and E("(id) => SL().list.find(v => v.id === id).status", a.get("id")) == "intally", "a second confirmation is asked; nothing changes until it is answered")
    if pg.locator('#confirmBox [data-cbx="no"]').count(): pg.click('#confirmBox [data-cbx="no"]'); W(300)
    ok(E("(id) => SL().list.find(v => v.id === id).status", a.get("id")) == "intally", "Cancel at the second: still In Tally")
    E("(id) => salesRowAct('nottally', id)", a.get("id")); W(400)
    for i in range(2):
        if pg.locator('#confirmBox [data-cbx="yes"]').count(): pg.click('#confirmBox [data-cbx="yes"]'); W(400)
    ok(E("(id) => SL().list.find(v => v.id === id).status", a.get("id")) == "review", "both answered: not that entry, back to To review (the override as before)")
    pz = E("(id) => (SL().list.find(v => v.id === id).problems || []).join(' | ')", a.get("id"))
    ok("Post again anyway?" not in pz and "Already in Tally" not in pz, "… and nothing else holds it: no “Post again anyway?” (%s)" % pz)

    print("16. Tally refuses a batch with no reason: Refused by Tally; posted one by one, each one's own answer")
    E("""() => { SL().list.forEach(v => { if (["ZZ/1", "MX/1"].includes(v.x.number)){ delete v.tallyMatch; delete v.dupBlock; v.notTally = []; v.status = "review"; v.userLedger = true; mapInvoice(v); v.status = "ready"; } });
      SL().list = SL().list.filter(v => ["ZZ/1", "MX/1"].includes(v.x.number)); SL().cfg.notTally = {}; window.__enq.length = 0;
      window.__postAnswer = (vs) => vs.map(v => ({id: v.id, ok: false, needsReview: true, accepted: false, created: 0, altered: 0, errors: 0, exceptions: vs.length, ignored: 0, batchN: vs.length, lineError: [], message: "Tally's reply: created 0 of " + vs.length + ", exceptions " + vs.length}));
      SL().filter = 'ready'; saveSales(); render(); }"""); W(500)
    ok(E("SL().list.map(v => v.status)") == ["ready", "ready"], "two invoices Ready (%s)" % E("SL().list.map(v => [v.x.number, v.status, v.problems, v.ledgerIssues])"))
    E("() => { window.__vin = []; window.__vinAnswer = () => Array.from({length: 20000}, (x, i) => ({number: 'X' + i, type: 'Sales', date: '20261020', entries: []})); window.__toasts = []; }")
    # next-dup-cloud-only (the owner, 23-Nov-2026, "it should flow"): the copy at its cap is a check not made, never a
    # stop: the posting goes on, nothing said in the result
    post()
    ok(len(E("window.__enq")) == 1 and not any("Too many entries" in t for t in E("window.__toasts")),
       "the cloud copy at its cap even for one day: posted all the same, nothing said (%s)" % E("window.__toasts")[-1:])
    vin = E("window.__vin")
    ok(vin and vin[0].get("p_from") == "2026-10-19" and vin[0].get("p_to") == "2026-10-23", "the cloud copy is asked for the invoices' own dates only, a day either side (%s)" % (vin[:1],))
    E("() => { window.__vinAnswer = null; }")
    rf = E("SL().list.map(v => [v.x.number, v.status, !!v.refused, (v.problems || [])[0] || ''])")
    ok(len(E("window.__enq")) == 1 and all(x[1] == "review" and x[2] and x[3].startswith("Refused by Tally: Tally created none of the 2 vouchers sent together and gave no reason") for x in rf),
       "“created 0 of 2”, exceptions, no line error: both Refused by Tally with a plain hint, not Ready (%s)" % rf)
    E("() => { SL().filter = 'review'; render(); }"); W(400)
    tags = E("[...document.querySelectorAll('#app [data-sales-st]')].map(x => x.innerText)")
    ok(tags == ["Refused by Tally"] * 2 and pg.locator("#app [data-sales-onebyone]").count() == 1, "the rows say Refused by Tally; “Post one by one to find the cause” is offered (%s)" % tags)
    E("() => { SL().filter = 'ready'; render(); }"); W(300)
    post(); E("() => postSalesToTally()"); W(900)
    ok(len(E("window.__enq")) == 1, "never sent again as it is by Post to Tally (%d postings)" % len(E("window.__enq")))
    batch_xml = sorted(v["xml"] for v in E("window.__enq")[0]["vouchers"])
    E("""() => { window.__postAnswer = (vs) => vs.map(v => { const mx = SL().list.find(x => x.id === v.id).x.number === "MX/1";
      return mx ? {id: v.id, ok: false, needsReview: true, accepted: false, created: 0, exceptions: 1, batchN: 1, lineError: [], message: "Tally's reply: created 0 of 1, exceptions 1"} : {id: v.id, ok: true, verified: true, vchNumber: "V/1"}; });
      SL().filter = 'review'; render(); }"""); W(300)
    if pg.locator("#app [data-sales-onebyone]").count(): pg.click("#app [data-sales-onebyone]")
    for i in range(40):
        W(300)
        if pg.locator('#confirmBox [data-cbx="yes"]').count() and pg.locator('#confirmBox [data-cbx="yes"]').is_visible(): pg.click('#confirmBox [data-cbx="yes"]')
        if not E("SL().busy") and len(E("window.__enq")) >= 3: break
    W(500)
    enq = E("window.__enq")
    ok(len(enq) == 3 and [len(x["vouchers"]) for x in enq[1:]] == [1, 1] and sorted(x["vouchers"][0]["xml"] for x in enq[1:]) == batch_xml, "one by one: each refused voucher in a posting of its own, the same XML as in the batch (%s)" % [len(x["vouchers"]) for x in enq])
    st = E("Object.fromEntries(SL().list.map(v => [v.x.number, [v.status, v.refused ? v.refused.single : null, (v.problems || [])[0] || '']]))")
    ok(st.get("ZZ/1", [""])[0] == "posted" and st.get("MX/1", ["", None])[0] == "review" and st["MX/1"][1] is True and "sent on its own" in st["MX/1"][2], "ZZ/1 posted on its own; MX/1 refused on its own: the one that stops the batch (%s)" % st)
    res = pg.inner_text("#app [data-sales-onebyone-result]") if pg.locator("#app [data-sales-onebyone-result]").count() else ""
    ok("ZZ/1" in res and "Posted" in res and "MX/1" in res and "Refused by Tally on its own" in res, "each one's own result is shown (%r)" % res)
    # Try again on the invoice itself (the cause put right in Tally): the duplicate check first, then sent on its own; an
    # answer that does not come is "Not confirmed", held until the check has run again
    mid = E("() => SL().list.find(v => v.x.number === 'MX/1').id")
    E("() => { SL().filter = 'review'; SL().openId = null; window.__vin = []; window.__postAnswer = (vs) => vs.map(v => ({id: v.id, ok: false, outcomeUnknown: true, message: 'Sent to Tally, but no answer came'})); render(); }"); W(400)
    ok(pg.locator('#app [data-sales-retry="%s"]' % mid).count() == 1, "a refused invoice has “Try again” on it")
    def retry(id_):
        n = len(E("window.__enq"))
        if pg.locator('#app [data-sales-retry="%s"]' % id_).count(): pg.locator('#app [data-sales-retry="%s"]' % id_).first.click()
        for i in range(40):
            W(300)
            if pg.locator('#confirmBox [data-cbx="yes"]').count() and pg.locator('#confirmBox [data-cbx="yes"]').is_visible(): pg.click('#confirmBox [data-cbx="yes"]')
            if not E("SL().busy") and len(E("window.__enq")) > n: break
        W(500)
    retry(mid)
    t1 = E("(id) => { const v = SL().list.find(v => v.id === id); return [v.status, !!v.refused, !!v.needsCheck, (v.problems || [])[0] || '', window.__vin.length]; }", mid)
    ok(t1[0] == "review" and not t1[1] and t1[2] and t1[3] == "Not confirmed: check Tally before posting again" and t1[4] >= 1, "Try again: checked first; no answer came, so “Not confirmed: check Tally before posting again”, never “Refused by Tally” (%s)" % t1)
    res = pg.inner_text("#app [data-sales-onebyone-result]") if pg.locator("#app [data-sales-onebyone-result]").count() else ""
    ok("Not confirmed: check Tally before posting again" in res and "Refused" not in res, "and the result says so (%r)" % res)
    E("() => { SL().list.find(v => v.x.number === 'MX/1').status = 'review'; SL().filter = 'ready'; render(); }"); W(300)
    n_enq = len(E("window.__enq")); E("() => postSalesToTally()"); W(1200)
    ok(len(E("window.__enq")) == n_enq, "Post to Tally does not send it again until the check has run (%d)" % (len(E("window.__enq")) - n_enq))
    E("() => { window.__postAnswer = null; SL().filter = 'review'; render(); }"); W(300)
    retry(mid)
    t2 = E("(id) => { const v = SL().list.find(v => v.id === id); return [v.status, !!v.needsCheck]; }", mid)
    ok(t2 == ["posted", False], "Try again once more: the check runs again, then it posts (%s)" % t2)
    E("() => { window.__postAnswer = null; }")

    print("17. the owner, 23-Nov-2026: the same number of another amount is posted, never held; the client's own sales type")
    E("""(G) => { SL().list = []; SL().dupSkipped = []; window.__enq.length = 0; window.__vin = [];
      const mk = (no, t, d) => { const v = newInvoice({number: no, date: d, customerName: "ZZ Delhi Buyers", customerGstin: G.delhi, pos: "07", taxable: t, igst: r2(t * 0.18), total: r2(t * 1.18)}, "upload");
        v.customerLedger = "ZZ Delhi Buyers"; v.userLedger = true; SL().list.push(v); mapInvoice(v); };
      mk("DUP/1", 1000, "2026-10-25"); mk("DUP/2", 2000, "2026-10-25");
      window.__vinAnswer = () => [{number: "DUP/1", type: "Sales UP", date: "20261025", party: "ZZ Delhi Buyers", guid: "d1", entries: [{ledger: "ZZ Delhi Buyers", amount: "-500.00"}]}];
      SL().filter = 'ready'; saveSales(); render(); }""", G); W(500)
    ok(E("SL().list.map(v => v.status)") == ["ready", "ready"], "two invoices Ready (%s)" % E("SL().list.map(v => [v.x.number, v.status, v.problems, v.ledgerIssues])"))
    post()
    enq = E("window.__enq")
    ok(len(enq) == 1 and len(enq[0]["vouchers"]) == 2, "Post to Tally (all): DUP/1 (₹500 in Tally, ₹1,180 here) and DUP/2 posted together (%s)" % [len(x["vouchers"]) for x in enq])
    E("() => { SL().filter = 'review'; render(); }"); W(400)
    ok(pg.locator("#app [data-sales-dupskipped]").count() == 0 and pg.locator("#app [data-dup-override]").count() == 0, "nothing listed as skipped, no “Post duplicate anyway”")
    # FinCom's own posted record: the same entry (number, type, year and amount) In Tally quietly; another amount posted
    E("""(G) => { window.__vinAnswer = null; window.__enq.length = 0; const v = newInvoice({number: "DUP/2", date: "2026-10-26", customerName: "ZZ Delhi Buyers", customerGstin: G.delhi, pos: "07", taxable: 2000, igst: 360, total: 2360}, "upload");
      v.customerLedger = "ZZ Delhi Buyers"; v.userLedger = true; v.id = "dup2again"; SL().list.push(v); mapInvoice(v); SL().filter = 'ready'; render(); }""", G); W(400)
    post()
    d3 = E("() => { const v = inv('dup2again'); return [v.status, v.postNote || '']; }")
    ok(len(E("window.__enq")) == 0 and d3 == ["intally", "Already in Tally"], "DUP/2 again, as FinCom posted it: In Tally quietly, not sent (%s)" % d3)
    E("""(G) => { const v = newInvoice({number: "DUP/2", date: "2026-10-26", customerName: "ZZ Delhi Buyers", customerGstin: G.delhi, pos: "07", taxable: 10, igst: 1.8, total: 11.8}, "upload");
      v.customerLedger = "ZZ Delhi Buyers"; v.userLedger = true; v.id = "dup2other"; SL().list.push(v); mapInvoice(v); SL().filter = 'all'; render(); }""", G); W(400)
    d3 = E("() => { const v = inv('dup2other'); return [v.status, (v.problems || []).join(' | ')]; }")
    ok("Post again anyway?" not in d3[1] and "Already in Tally" not in d3[1] and "already exists" not in d3[1] and pg.locator("#app [data-dup-override]").count() == 0,
       "DUP/2 of another amount: never held for it (%s)" % d3)
    # B: the client's own sales voucher type, from the vouchers of its books FinCom already holds
    vt = E("""() => { window.__books0 = S.books; const cid = SL().cid, mk = (t, n) => Array.from({length: n}, (x, i) => ({id: t + i, type: t, no: String(i), date: "2026-10-01", ent: []}));
      S.books = Object.assign({}, S.books || {}, {cid, vouchers: mk("Sales UP", 12).concat(mk("Sales", 1), mk("Journal", 9))});
      const c = SL().cfg; delete c.vtBy; delete c.vtFrom; c.voucherType = "Sales"; salesLearnVt(); render();
      const v = SL().list.find(v => v.status !== "posted");
      return [c.voucherType, c.vtFrom, (salesVoucherXml(v, CO()).match(/VCHTYPE="([^"]*)"/) || [])[1], !!SL().vtAsk]; }"""); W(400)
    vn = pg.inner_text("#app [data-sales-vt-notice]") if pg.locator("#app [data-sales-vt-notice]").count() else ""
    ok(vt == ["Sales UP", "books", "Sales UP", False] and "Voucher type changed to Sales UP (from your Tally). Change" in vn, "the default “Sales” untouched: the books' sales type is used, the change said once (%s; %r)" % (vt, vn))
    if pg.locator("#app [data-vt-notice-close]").count(): pg.click("#app [data-vt-notice-close]"); W(300)
    vtl = pg.inner_text("#app [data-sales-vt]") if pg.locator("#app [data-sales-vt]").count() else ""
    ok(pg.locator("#app [data-sales-vt-notice]").count() == 0 and "Voucher type: Sales UP (from your Tally)" in vtl, "closed, it is not said again; the type is shown (%r)" % vtl)
    vt = E("() => { const c = SL().cfg; c.voucherType = 'Sales GST'; delete c.vtBy; delete c.vtFrom; delete c.vtNotice; salesLearnVt(); return [c.voucherType, c.vtFrom || '', !!SL().vtAsk]; }")
    ok(vt == ["Sales GST", "", False], "a type set before to anything but “Sales” (old settings, no mark of who): never replaced by the books' (%s)" % vt)
    vt = E("() => { salesCfg('voucherType', 'Sales Local'); salesLearnVt(); return [SL().cfg.voucherType, SL().cfg.vtBy]; }")
    ok(vt == ["Sales Local", "you"], "a type the person types is kept, the books' not put back over it (%s)" % vt)
    E("""() => { const cid = SL().cid, mk = (t, n) => Array.from({length: n}, (x, i) => ({id: t + i, type: t, no: String(i), date: "2026-10-01", ent: []}));
      S.books = Object.assign({}, S.books, {vouchers: mk("Sales UP", 12).concat(mk("Sales Delhi", 7))}); const c = SL().cfg; delete c.vtBy; delete c.vtFrom; c.voucherType = "Sales"; salesLearnVt(); render(); }"""); W(400)
    ok(pg.locator("#app [data-sales-vt-ask] [data-vt-pick]").count() == 2 and "Choose the voucher type" in pg.inner_text("#app [data-sales-vt-ask]"), "two sales types in real use: asked, which (%d)" % pg.locator("#app [data-sales-vt-ask] [data-vt-pick]").count())
    hv = E("() => { const v = SL().list.find(v => v.status === 'review' || v.status === 'ready'); return [SL().cfg.voucherType, v.status, (v.problems || []).includes('Choose the voucher type'), v.id]; }")
    ok(hv[0] == "Sales" and hv[1] == "review" and hv[2], "neither applied until answered: the invoices wait with “Choose the voucher type” (%s)" % hv)
    ok(pg.locator('#app [data-sales-vt-row="%s"] [data-vt-pick-row]' % hv[3]).count() == 2, "with a one-click choice on the invoice")
    if pg.locator('#app [data-sales-vt-row="%s"] [data-vt-pick-row="Sales Delhi"]' % hv[3]).count(): pg.click('#app [data-sales-vt-row="%s"] [data-vt-pick-row="Sales Delhi"]' % hv[3]); W(400)
    vt = E("() => { salesLearnVt(); render(); return [SL().cfg.voucherType, SL().cfg.vtBy, !!SL().vtAsk]; }"); W(300)
    ok(vt == ["Sales Delhi", "asked", False] and pg.locator("#app [data-sales-vt-ask]").count() == 0, "the answer is kept for the client and not asked again (%s)" % vt)
    ok(not E("(id) => (SL().list.find(v => v.id === id).problems || []).includes('Choose the voucher type')", hv[3]), "answered: the invoices no longer wait for it")
    E("() => { S.books = window.__books0; const c = SL().cfg; delete c.vtBy; delete c.vtFrom; delete c.vtNotice; c.voucherType = 'Sales'; SL().vtAsk = null; saveSales({cfg: true}); SL().list.forEach(v => mapInvoice(v)); render(); }")
    # never posted twice: Tally makes the voucher but no answer comes; Try again checks FinCom's copy again, finds the same
    # entry there, and marks it In Tally, without sending it a second time
    E("""(G) => { SL().list = []; window.__enq.length = 0; const v = newInvoice({number: "DUP/9", date: "2026-10-28", customerName: "ZZ Delhi Buyers", customerGstin: G.delhi, pos: "07", taxable: 1000, igst: 180, total: 1180}, "upload");
      v.customerLedger = "ZZ Delhi Buyers"; v.userLedger = true; SL().list.push(v); mapInvoice(v);
      window.__vinAnswer = () => [{number: "DUP/9", type: "Sales", date: "20261028", party: "ZZ Delhi Buyers", guid: "old9", entries: [{ledger: "ZZ Delhi Buyers", amount: "-700.00"}]}];
      window.__postAnswer = (vs) => vs.map(v => ({id: v.id, ok: false, outcomeUnknown: true, message: "Sent to Tally, but no answer came"}));
      v.status = "review"; v.refused = {n: 2, said: "Tally created nothing"}; SL().filter = 'review'; saveSales(); render(); }""", G); W(400)
    d9 = E("() => SL().list.find(v => v.x.number === 'DUP/9').id")
    retry(d9)
    o9 = E("(id) => { const v = SL().list.find(v => v.id === id); return [v.status, !!v.needsCheck]; }", d9)
    ok(len(E("window.__enq")) == 1 and o9 == ["review", True], "DUP/9: Tally has the number of another amount (₹700): posted all the same; no answer: it waits for the check (%s)" % o9)
    E("""() => { window.__postAnswer = null; window.__vinAnswer = () => [{number: "DUP/9", type: "Sales", date: "20261028", party: "ZZ Delhi Buyers", guid: "old9", entries: [{ledger: "ZZ Delhi Buyers", amount: "-700.00"}]},
        {number: "DUP/9", type: "Sales", date: "20261028", party: "ZZ Delhi Buyers", guid: "new9", entries: [{ledger: "ZZ Delhi Buyers", amount: "-1180.00"}]}]; SL().filter = 'review'; render(); }"""); W(300)
    if pg.locator('#app [data-sales-retry="%s"]' % d9).count(): pg.locator('#app [data-sales-retry="%s"]' % d9).first.click()
    for i in range(30):
        W(300)
        if not E("SL().busy"): break
    W(400)
    a9 = E("(id) => { const v = SL().list.find(v => v.id === id); return [v.status, (v.tallyMatch || {}).key || '']; }", d9)
    ok(not any(w in pg.inner_text("#app") for w in ["Post duplicate anyway", "Post again anyway?"]), "no “Post duplicate anyway” on the page")
    ok(len(E("window.__enq")) == 1 and a9 == ["intally", "new9"], "Try again: the copy has it (₹1,180): In Tally, nothing sent a second time (%s, %d postings)" % (a9, len(E("window.__enq"))))
    E("() => { window.__vinAnswer = null; SL().list = []; saveSales(); render(); }")

    print("18. the owner, 16-Nov-2026: every ledger on an invoice can be changed, on it and in bulk; kept as set by you")
    E("""(G) => { const L = S.bank.ledgers.list; [["ZZ Sales Alt", "Sales Local"], ["ZZ Output IGST Alt", "GST Output"], ["ZZ Output CGST Alt", "GST Output"], ["ZZ Cash Buyer", "Sundry Debtors"]].forEach(([name, group]) => L.push({name, group}));
      Ledgers.st[S.coId] = null; delete Ledgers.busy[S.coId]; Ledgers.ver = (Ledgers.ver || 0) + 1; SL().list = []; SL().undo = null; SL().sel = new Set();
      const mk = (no, party, gstin, pos, tax, extra) => { const v = newInvoice(Object.assign({number: no, date: "2026-10-27", customerName: party, customerGstin: gstin, pos, taxable: 1000, total: 1180}, tax), "upload");
        v.customerLedger = party; v.userLedger = true; Object.assign(v, extra || {}); SL().list.push(v); mapInvoice(v); return v; };
      mk("L/1", "ZZ Delhi Buyers", G.delhi, "07", {igst: 180});
      mk("L/2", "ZZ Home Buyers", G.home, "09", {cgst: 90, sgst: 90}, {salesLedgers: {18: "No Such Sales Ledger"}});
      const p = mk("L/3", "ZZ Delhi Buyers", G.delhi, "07", {igst: 180}); p.status = "posted";
      SL().filter = 'review'; saveSales(); render(); }""", G); W(500)
    LS = lambda no: E("""(no) => { const v = SL().list.find(v => v.x.number === no); return {st: v.status, lines: salesLines(v).filter(l => l.role !== 'roundoff').map(l => [l.role === 'tax' ? l.kind : l.role, l.ledger, l.by || '']), iss: (v.ledgerIssues || []).join(' | ')}; }""", no)
    ok(LS("L/2")["st"] == "review" and "is not a Tally ledger" in LS("L/2")["iss"], "L/2 waits: its sales ledger is not in Tally (%s)" % LS("L/2"))
    l1 = E("() => SL().list.find(v => v.x.number === 'L/1').id")
    E("(id) => salesOpen(id)", l1); W(700)
    boxes = E("[...document.querySelectorAll('[data-svline-box]')].map(b => b.getAttribute('data-svline-box'))")
    ok(sorted(boxes) == ["igst", "party", "sales:18"], "on the invoice, every ledger line has a box: party, sales, IGST (%s)" % boxes)
    def pick(sel, name):
        b = pg.locator(sel).first; b.click(); b.fill(name); b.press("Tab"); W(500)
    pick('[data-svline-box="igst"]', "ZZ Output IGST Alt")
    pick('[data-svline-box="sales:18"]', "ZZ Sales Alt")
    pick('[data-svline-box="party"]', "ZZ Cash Buyer")
    a = LS("L/1")
    ok(a["lines"] == [["party", "ZZ Cash Buyer", "you"], ["sales", "ZZ Sales Alt", "you"], ["igst", "ZZ Output IGST Alt", "you"]], "each line picked by hand, from the client's Tally ledgers (%s)" % a["lines"])
    ok(pg.locator("[data-set-by-you]").count() == 3 and pg.locator("[data-svline-undo]").count() == 3, "each shown “set by you”, with “undo, let FinCom pick”")
    pick('[data-svline-box="igst"]', "Not A Ledger At All")
    ok(LS("L/1")["lines"][2][1] == "ZZ Output IGST Alt", "a name that is not a Tally ledger is refused, the line as it was")
    E("() => { salesCfgLedger('sales_18_i', 'Consulting Income (B)'); SL().list.forEach(v => mapInvoice(v)); }"); W(300)
    ok(LS("L/1")["lines"] == a["lines"], "FinCom working the invoices out again (a Sales settings change) leaves the person's ledgers as they are (%s)" % LS("L/1")["lines"])
    pg.locator('[data-svline="igst"] [data-svline-undo]').first.click(); W(400)
    # (two output IGST ledgers now, Output IGST and the made-up Alt: FinCom's own pick is to ask, as for any invoice)
    ok(LS("L/1")["lines"][2][2] == "" and LS("L/1")["lines"][2][1] != "ZZ Output IGST Alt", "undo, let FinCom pick: the IGST line is FinCom's again, not the person's (%s)" % LS("L/1")["lines"][2])
    pg.locator('[data-svline="sales"] [data-svline-undo]').first.click(); W(400)
    ok(LS("L/1")["lines"][1] == ["sales", "Consulting Income (B)", ""], "… and the sales ledger (%s)" % LS("L/1")["lines"][1])
    E("() => salesAct('salesClose')"); W(300)
    l3 = E("() => SL().list.find(v => v.x.number === 'L/3').id")
    E("(id) => salesOpen(id)", l3); W(600)
    b3 = LS("L/3")["lines"]
    ok(pg.locator("[data-svline-box]").count() == 0 and E("(id) => salesLinePick(id, 'igst', 18, 'ZZ Output IGST Alt')", l3) is False and LS("L/3")["lines"] == b3, "a posted invoice is read-only: no boxes, nothing changed")
    E("() => salesAct('salesClose')"); W(300)
    # in bulk: the line, its rate, the ledger; on every ticked invoice that is not posted; Undo
    E("() => { SL().sel = new Set(SL().list.map(v => v.id)); SL().filter = 'review'; SL().sticky = new Set(SL().list.map(v => v.id)); render(); }"); W(500)
    def bulk(role, rate, name):
        pg.select_option("#app [data-svbulkline-role]", role); W(200)
        if rate is not None and pg.locator("#app [data-svbulkline-rate]").count(): pg.select_option("#app [data-svbulkline-rate]", rate); W(200)
        b = pg.locator("#app [data-svbulkline-led]").first; b.click(); b.fill(name); b.press("Tab"); W(400)
        pg.click("#app [data-svbulkline-apply]"); W(500)
        return E("SL().bulkLineMsg")
    m1 = bulk("cgst", "18", "ZZ Output CGST Alt")
    ok(m1 == "Changed on 1 invoice; 2 skipped (posted / no such line)" and LS("L/2")["lines"][2] == ["cgst", "ZZ Output CGST Alt", "you"] and LS("L/2")["lines"][3][0] == "sgst" and LS("L/2")["lines"][3][1] != "ZZ Output CGST Alt",
       "CGST at 18%%: changed on L/2 only; L/1 has no CGST line, L/3 is posted (%s; %s)" % (m1, LS("L/2")["lines"]))
    m2 = bulk("sales", "all", "ZZ Sales Alt")
    ok(m2 == "Changed on 2 invoices; 1 skipped (posted / no such line)" and LS("L/2")["st"] in ("ready", "review") and not LS("L/2")["iss"], "sales, all rates: L/1 and L/2 (%s); L/2's checks run again: its ledger problem gone (%s)" % (m2, LS("L/2")))
    ok(LS("L/2")["st"] == "ready", "… and it moves to Ready (%s)" % LS("L/2")["st"])
    E("() => salesUndo()"); W(400)
    ok(LS("L/2")["lines"][1] == ["sales", "No Such Sales Ledger", ""] and LS("L/2")["st"] == "review" and LS("L/1")["lines"][1][1] == "Consulting Income (B)", "Undo: both put back, L/2 back to To review (%s, %s)" % (LS("L/2"), LS("L/1")["lines"][1]))
    m3 = bulk("igst", "5", "ZZ Output IGST Alt")
    ok(m3 == "Changed on 0 invoices; 3 skipped (posted / no such line)", "IGST at 5%%: no such line on any: nothing changed, said (%s)" % m3)
    E("() => { SL().sel = new Set(); SL().list = []; saveSales(); render(); }")
    # the party set on one invoice is also set on the others of this customer still waiting (as before): said, Undo;
    # never on a posted one
    E("""() => { const mk = (no, st) => { const v = newInvoice({number: no, date: "2026-10-29", customerName: "ZZ Share Co", pos: "09", taxable: 100, cgst: 9, sgst: 9, total: 118}, "upload"); SL().list.push(v); mapInvoice(v); if (st) v.status = st; return v; };
      mk("S/1"); mk("S/2"); mk("S/3", "posted"); SL().filter = 'review'; SL().undo = null; saveSales(); render(); }"""); W(300)
    s1 = E("() => SL().list.find(v => v.x.number === 'S/1').id")
    E("(id) => salesLinePick(id, 'party', null, 'ZZ Cash Buyer')", s1); W(400)
    sh = E("() => SL().list.map(v => [v.x.number, v.customerLedger || '', v.status])")
    ut = E("SL().undo ? SL().undo.text : ''")
    ok([x[1] for x in sh] == ["ZZ Cash Buyer", "ZZ Cash Buyer", ""] and "Also set on 1 other invoice of this customer." in ut and any("Also set on 1 other invoice of this customer." in t for t in E("window.__toasts")),
       "S/2 of the same customer follows, said “Also set on 1 other invoice of this customer.” with Undo; the posted S/3 untouched (%s; %r)" % (sh, ut))
    snack = pg.inner_text("#app .bk-snack") if pg.locator("#app .bk-snack").count() else ""
    ok("Also set on 1 other invoice of this customer." in snack and pg.locator("#app .bk-snack button", has_text="Undo").count() == 1, "the bar says it, with Undo (%r)" % snack)
    E("() => salesUndo()"); W(300)
    ok([x[1] for x in E("() => SL().list.map(v => [v.x.number, v.customerLedger || ''])")] == ["", "", ""], "Undo: both as they were")
    E("() => { SL().list = []; SL().undo = null; saveSales(); render(); }")

    print("19. next-fix-zoho-sales-sheet: Zoho Books' invoice export on Sales, by rules; Draft and Void left out, said")
    E("() => { SheetImport.close(); SL().list = []; saveSales(); render(); }"); W(300)
    ai0 = len(E("window.__ai") or [])
    upload("sales_zoho_invoice.xlsx", "#salesIn")
    zd = E("(SheetImport.st() && SheetImport.st().docs || []).map(d => [d.no, d.lines, d.taxable, r2(d.igst + d.cgst + d.sgst), d.total, d.pos, d.gstin, d.check.ok])")
    ok(step() == "check" and len(E("window.__ai") or []) == ai0 and E("SheetImport.st().how") == "builtin" and "Zoho Books invoices" in panel(), "a format FinCom knows: no AI, straight to the check (%s, %s)" % (step(), E("SheetImport.st() && SheetImport.st().how")))
    ok(zd == [["INV-000101", 2, 15000, 2700, 17700, "07", "07AABCD1111E1Z1", True], ["INV-000102", 1, 2000, 360, 2360, "09", "09AABCU2222F1Z2", True], ["INV-000106", 1, 8000, 0, 8000, "29", "29AABCK3333G1Z3", True], ["INV-000107", 3, 3500, 500, 4000, "07", "07AABCD1111E1Z1", True]],
       "the issued invoices: Item Total added up an invoice, the tax, the place of supply from the state code, the customer's GSTIN (%s)" % zd)
    note = pg.inner_text("#app [data-sheet-status-skipped]") if pg.locator("#app [data-sheet-status-skipped]").count() else ""
    ok(note == "2 draft invoices and 1 void invoice left out: only issued invoices are read." and "note" in (pg.get_attribute("#app [data-sheet-status-skipped]", "class") or "") and pg.locator("#app [data-sheet-skipped]").count() == 0,
       "said plainly, in the info tone, as invoices (%r)" % note)
    tx = pg.locator("#app [data-sheet-step='check'] td", has_text="15,000.00").count()
    ok(tx >= 1, "the taxable value is shown in the panel")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count() == 0:
        for q in qids():
            if pg.locator('#app [data-sheet-q="%s"] [data-sheet-a="create"]' % q[0]).count(): answer(q[0], "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    zl = E("SL().list.map(v => [v.x.number, num(v.x.taxable)]).sort()")
    ok(zl == [["INV-000101", 15000], ["INV-000102", 2000], ["INV-000106", 8000], ["INV-000107", 3500]], "four invoices in To review, each with its taxable value; no draft or void one (%s)" % zl)
    E("() => { SheetImport.close(); SL().list = []; saveSales(); render(); }")

    print("20. next-zoho-sheet-followups: Zoho's shipping, invoice discount, tax-inclusive prices and Adjustment, once an invoice")
    # (made-up books for the posting: a Round Off ledger, the customer with its GSTIN, one output ledger a tax: step 18's
    # "Alt" ledgers put aside)
    E("""() => { S.bank.ledgers.list = S.bank.ledgers.list.filter(x => !/ Alt$/.test(x.name)).concat([{name: 'ZZ Round Off', group: 'Indirect Expenses'},
      {name: 'Ujala Lamps', group: 'Sundry Debtors', gstin: '09AAACU5555J1ZZ'}]); Ledgers.st[S.coId] = null; delete Ledgers.busy[S.coId]; }""")
    upload("sales_zoho_more.csv", "#salesIn")
    zm = E("Object.fromEntries((SheetImport.st() && SheetImport.st().docs || []).map(d => [d.no, [d.taxable, r2(d.igst + d.cgst + d.sgst), d.total, d.check.ok, d.roundOff || 0]]))")
    ok(step() == "check" and E("SheetImport.st().how") == "builtin", "the more cases: Zoho's rule, no AI (%s)" % step())
    ok(zm.get("Z-201") == [1500, 270, 1770, True, 0] and zm.get("Z-205") == [4500, 810, 5310, True, 0] and zm.get("Z-207") == [2000, 230, 2230, True, 0] and zm.get("Z-208") == [1000, 180, 1205, True, 25] and zm.get("Z-210", [0, 0, 0, None])[3] is False,
       "shipping with its tax, the discount before tax, tax-inclusive, Adjustment 25 as round off; an unexplained one does not add up (%s)" % zm)
    if pg.locator("#app [data-sheet-add]:not([disabled])").count() == 0:
        for q in qids():
            if pg.locator('#app [data-sheet-q="%s"] [data-sheet-a="create"]' % q[0]).count(): answer(q[0], "create")
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    z8 = E("""(() => { const v = SL().list.find(v => v.x.number === 'Z-208'); if (!v) return null; const l = hasLedgerList() ? salesLines(v) : [];
      return {ro: num(v.x.roundOff), lines: l.filter(x => x.role === 'roundoff').map(x => x.side + ' ' + x.amt), held: salesProblemsNow(v).filter(p => /Round Off/.test(p)).length, list: hasLedgerList()}; })()""")
    ok(z8 and z8["ro"] == 25 and z8["held"] == 0 and (not z8["list"] or z8["lines"] == ["Cr 25"]), "Z-208 in To review with 25 in Round Off, not held for it (%s)" % z8)
    # (review of 4bd26c5e9, the owner: a Zoho Adjustment that explains the gap exactly goes to Round Off and posts, with
    # no hold): Z-208 (+25) and Z-209 (-10.50) have no problem at all, are Ready, and post with it in Round Off
    E("() => { SheetImport.close(); SL().filter = 'all'; render(); }"); W(400)
    zz = E("""(() => SL().list.filter(v => ['Z-208', 'Z-209'].includes(v.x.number)).map(v => { const l = hasLedgerList() ? salesLines(v) : [];
      return {no: v.x.number, st: v.status, ro: num(v.x.roundOff), probs: salesProblemsNow(v), why: [v.customerLedger, v.custSure, v.ledgerIssues, v.heldBack || false, v.source], lines: l.filter(x => x.role === 'roundoff').map(x => x.side + ' ' + x.amt + ' ' + x.ledger)}; }).sort((a, b) => a.no < b.no ? -1 : 1))()""")
    ok(len(zz) == 2 and zz[0]["probs"] == [] and zz[1]["probs"] == [], "Z-208 and Z-209: no problem at all, not one (%s)" % [(z["no"], z["probs"]) for z in zz])
    ok([z["st"] for z in zz] == ["ready", "ready"], "both Ready to post (%s)" % [(z["no"], z["st"], z["why"]) for z in zz])
    ok([z["lines"] for z in zz] == [["Cr 25 ZZ Round Off"], ["Dr 10.5 ZZ Round Off"]], "Round Off: Cr 25 on Z-208, Dr 10.50 on Z-209 (%s)" % [z["lines"] for z in zz])
    # (posted as step 17 does: the two alone, the faked queue answering "in Tally", nothing of theirs already there)
    E("""() => { SL().list = SL().list.filter(v => ['Z-208', 'Z-209'].includes(v.x.number)); SL().sel = new Set(); SL().dupSkipped = []; window.__enq.length = 0; window.__postAnswer = null;
      window.__vin = []; window.__vinAnswer = () => []; window.__toasts = []; SL().filter = 'ready'; saveSales(); render(); }"""); W(500)
    pb = btn.inner_text() if btn.count() else "no button"
    post()
    en = E("window.__enq") or []
    xs = [x for e in en for x in (v["xml"] for v in e.get("vouchers", []))]
    x8 = next((x for x in xs if "Z-208" in x), ""); x9 = next((x for x in xs if "Z-209" in x), "")
    ro8 = re.search(r"<LEDGERNAME>ZZ Round Off</LEDGERNAME>.*?<AMOUNT>([^<]*)</AMOUNT>", x8, re.S); ro9 = re.search(r"<LEDGERNAME>ZZ Round Off</LEDGERNAME>.*?<AMOUNT>([^<]*)</AMOUNT>", x9, re.S)
    ok(ro8 and ro9 and float(ro8.group(1)) == 25 and float(ro9.group(1)) == -10.5, "posted: Z-208 with Round Off Cr 25, Z-209 with Round Off Dr 10.50 (%s, %s; %r, %d postings, %s)" % (ro8 and ro8.group(1), ro9 and ro9.group(1), pb, len(en), E("window.__toasts")[-2:]))
    ok(E("SL().list.filter(v => ['Z-208', 'Z-209'].includes(v.x.number)).map(v => v.status)") == ["posted", "posted"], "both Posted (%s)" % E("SL().list.filter(v => ['Z-208', 'Z-209'].includes(v.x.number)).map(v => v.status)"))
    E("() => { SheetImport.close(); SL().list = []; SL().sel = new Set(); saveSales(); render(); }")

    print("21. review of 4bd26c5e9: a client's own saved Zoho mapping, made before FinCom read the status: Draft and Void still left out")
    upload("sales_zoho_invoice.xlsx", "#salesIn")
    E("""(() => { const st = SheetImport.st(); const fp = SheetFmt.fingerprint(st.head, st.read.sheet); const co = CO(); co.sheetFormats = (co.sheetFormats || []).concat([{id: 'sf-old-zoho', name: 'Our Zoho (old)', side: 'sales', fp, cols: st.head.length,
      headers: st.head.map(h => SheetFmt.norm(h)), map: {date: 'invoicedate', no: 'invoicenumber', party: 'customername', gstin: 'gstidentificationnumbergstin', taxable: 'subtotal', igst: 'igst', cgst: 'cgst', sgst: 'sgst', total: 'total'},
      transforms: {date: 'dmy', groupByNo: true}, at: new Date().toISOString(), v: 2}]); return fp; })()""")
    E("() => { SheetImport.close(); SL().list = []; saveSales(); render(); }"); W(300)
    upload("sales_zoho_invoice.xlsx", "#salesIn")
    zs = E("(SheetImport.st() && SheetImport.st().docs || []).map(d => [d.no, d.taxable, d.total, d.check.ok])")
    ok(E("SheetImport.st().how") == "known" and E("SheetImport.st().fmt.id") == "sf-old-zoho", "the client's own saved mapping is used (%s)" % E("[SheetImport.st().how, SheetImport.st().fmt && SheetImport.st().fmt.id]"))
    ok(zs == [["INV-000101", 15000, 17700, True], ["INV-000102", 2000, 2360, True], ["INV-000106", 8000, 8000, True], ["INV-000107", 3500, 4000, True]],
       "four issued invoices, SubTotal taken once each; the Draft INV-000103 / 104 and the Void INV-000105 left out (%s)" % zs)
    note = pg.inner_text("#app [data-sheet-status-skipped]") if pg.locator("#app [data-sheet-status-skipped]").count() else ""
    ok(note == "2 draft invoices and 1 void invoice left out: only issued invoices are read.", "and said (%r)" % note)
    E("() => { SheetImport.close(); SL().list = []; const co = CO(); co.sheetFormats = (co.sheetFormats || []).filter(f => f.id !== 'sf-old-zoho'); saveSales(); render(); }")

    ok(not errors, "no page errors " + str(errors[:2]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
