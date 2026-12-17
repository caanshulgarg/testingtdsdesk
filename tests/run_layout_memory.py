"""python3 run_layout_memory.py - a sheet's layout learnt once is used again (the owner, 09-Dec-2026: "If one type of sales
sheet, bank statement, purchase statement or salary sheet has been uploaded, will it be remembered, and next time will
FinCom take the same fields?"; and: what a column means is learnt once and used for every client and every user of the
firm, the ledger and pay-head choices staying each client's). On the React build, FinCom's AI mocked (every call counted),
a stand-in for the firm's cloud (Supabase REST: clients, records; Realtime), two made-up users of one made-up firm, made-up
clients and files only.
  1. Sales register: saved for every client by default (the firm's record in the cloud); next month's workbook (its tab
     named for the month) read as the same format; after a reload; on another client; by another user on another
     computer; a column added (read, the new column named); a mapped column renamed (the closest saved format chosen to
     start from, no AI); firm-wide only with 90% of the headings the same (else asked, the closest preselected); a
     client's own format before the firm's (Change columns, Save for this client only); the worksheet choice kept for
     the firm by the tabs' names without their months, the question skipped when the sheet chosen before has a saved
     format ("as chosen before", Choose another sheet)
  2. Purchase register: the same memory on Purchase (saved for every client, read on another client)
  3. Bank statement sheet (headings FinCom does not know): the AI's columns kept for the client and the firm; next month,
     reload, another client, another user: no AI, "Columns as kept for this layout (saved <date>)"; a column added: the
     kept columns, the new one named; renamed: asked again
  4. Payroll: the layout kept for the client and the firm; next month, reload, Excel tabs named for the month; a column
     added (read, named); renamed (asked again); another client (the firm's layout, the pay heads not copied); another
     user; the worksheet chooser (a Read Me first is never chosen to start with; the choice kept and the question
     skipped next time); Map again (from the read and from the list: the saved columns shown on the sheet, saved, the old
     one put aside) and Delete (asked first; the next sheet asks again)
Screenshots (1440 x 900, scale 2) into SHOTS when set. Run: TDSDESK_SITE=../app/dist-test python3 run_layout_memory.py"""
import os, sys, io, csv, json, datetime, tempfile, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import openpyxl

import os, re, json, time, threading, functools, http.server, itertools, datetime
from urllib.parse import urlparse, parse_qs, unquote
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
def serve(port):
    H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=SITE); H.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("localhost", port), H); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start(); return srv
STAGE = "https://qbocskaiewaxqcvaunzc.supabase.co"
FIRM = "f0000000-0000-0000-0000-00000000000f"
USERS = {"tA": ("u-asha", "Asha"), "tB": ("u-rahul", "Rahul")}
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def say(w): print("  ..   " + w, flush=True)
def now(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
DB = {"records": {}, "clients": {}, "items": {}, "blob": None}
seq = itertools.count(1); SOCKS = []; POSTS = []
def broadcast(table, rec):
    msg = json.dumps({"topic": "realtime:fincom-" + FIRM, "event": "postgres_changes", "ref": None,
                      "payload": {"ids": [1], "data": {"schema": "public", "table": table, "type": "UPDATE", "commit_timestamp": now(), "errors": None, "record": rec}}})
    for s in list(SOCKS):
        try: s.send(msg)
        except Exception: SOCKS.remove(s)
def uid_of(req): return USERS.get((req.headers.get("authorization") or "").replace("Bearer ", ""), ("", ""))[0]
def route(r):
    req = r.request; u = urlparse(req.url); path = u.path; q = parse_qs(u.query)
    j = lambda o, code=200: r.fulfill(status=code, content_type="application/json", body=json.dumps(o))
    try: body = json.loads(req.post_data) if req.post_data else None
    except Exception: body = None
    if path.endswith("/rest/v1/members"): return j([{"user_id": v[0], "firm_id": FIRM, "name": v[1], "email": v[1].lower() + "@zz.test", "role": "owner", "active": True} for v in USERS.values()])
    if path.endswith("/rest/v1/client_book_items"):
        cid = q.get("client_id", ["eq."])[0][3:]; after = int(q.get("seq", ["gt.0"])[0][3:])
        return j(sorted([x for x in DB["items"].values() if x["client_id"] == cid and x["seq"] > after], key=lambda x: x["seq"])[:1000])
    if path.endswith("/rest/v1/rpc/save_book_items"):
        me = uid_of(req); out = []
        for x in body["p_items"]:
            s = next(seq); rec = {"firm_id": FIRM, "client_id": body["p_client"], "key": x["k"], "item": x.get("i", ""), "ord": x.get("o"),
                                  "data": None if x.get("del") else x.get("d"), "deleted": bool(x.get("del")), "seq": s, "updated_at": now(), "updated_by": me}
            DB["items"][(rec["client_id"], rec["key"], rec["item"])] = rec; out.append({"k": rec["key"], "i": rec["item"], "seq": s})
        return j({"ok": True, "items": out, "at": now()})
    if path.endswith("/rest/v1/client_books"): return j([])
    if path.endswith("/rest/v1/clients") and req.method == "PATCH":
        want = q["id"][0][3:]; at = unquote(q.get("updated_at", ["eq."])[0][3:]); me = uid_of(req)
        for k, v in list(DB["clients"].items()):
            if k[2] == want and (not at or v["updated_at"] == at):
                rec = dict(v, **body); rec["updated_at"] = now(); rec["updated_by"] = me; DB["clients"][k] = rec; broadcast("clients", rec)
                POSTS.append(("clients-patch", "client", want, sorted((body.get("data") or {}).keys())))
                return j([rec])
        return j([])
    if path.endswith("/rest/v1/clients") and "status" in q: return j([])
    if path.endswith("/rest/v1/clients") and req.method == "GET" and "id" in q and "updated_at" not in q:
        want = q["id"][0][3:]; return j([v for (k, c, i), v in DB["clients"].items() if i == want])
    if path.endswith("/rest/v1/records") or path.endswith("/rest/v1/clients"):
        table = "records" if path.endswith("/records") else "clients"
        if req.method == "POST":
            me = uid_of(req)
            for x in body:
                rec = dict(x, updated_at=now(), updated_by=me)
                DB[table][(x.get("kind", "client"), x.get("client_id", ""), x["id"])] = rec; broadcast(table, rec); POSTS.append((table, x.get("kind", "client"), x["id"], sorted((x.get("data") or {}).keys()) if isinstance(x.get("data"), dict) else None))
            return r.fulfill(status=201, body="")
        since = unquote(q.get("updated_at", ["gt.1970"])[0][3:])
        return j(sorted([x for x in DB[table].values() if x["updated_at"] > since], key=lambda x: x["updated_at"])[:200])
    if "/rest/v1/rpc/" in path: return j([])
    if "/functions/v1/" in path: return j({})
    if "/storage/v1/" in path: return j({})
    return j([])
def ws_route(ws):
    SOCKS.append(ws)
    def on_msg(m):
        try: x = json.loads(m)
        except Exception: return
        if x.get("event") == "phx_join": ws.send(json.dumps({"topic": x["topic"], "event": "phx_reply", "ref": x["ref"], "payload": {"status": "ok", "response": {"postgres_changes": [{"id": 1}]}}}))
        elif x.get("event") == "heartbeat": ws.send(json.dumps({"topic": "phoenix", "event": "phx_reply", "ref": x["ref"], "payload": {"status": "ok", "response": {}}}))
    ws.on_message(on_msg)
def wait_for(pg, js, t=10):
    s = time.time()
    while time.time() - s < t:
        try:
            if pg.evaluate("() => { try { return !!(" + js + "); } catch (e) { return false; } }"): return time.time() - s
        except Exception: pass
        time.sleep(0.1)
    return None
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
def boot(pg, port, tok):
    pg.goto("http://localhost:%d/" % port); pg.wait_for_timeout(2000); pg.evaluate(READY); pg.wait_for_timeout(800)
    if tok: sign_in(pg, tok)
def sign_in(pg, tok):
    pg.evaluate("""([tok, uid, firm, name]) => { Cloud.setSess({access_token: tok, refresh_token: "r", at: Date.now(), expires_in: 3600, user_id: uid, email: uid + "@zz.test"});
      Cloud.st.firm = firm; Cloud.st.state = "ok"; Cloud.st.members = [{user_id: "u-asha", name: "Asha"}, {user_id: "u-rahul", name: "Rahul"}];
      S.account = Object.assign({}, S.account || {}, {me: {email: uid + "@zz.test", role: "owner", name}, firm: {balance: 499999912, plan: {name: "Firm"}}}); startCloudSync2(); }""",
      [tok, USERS[tok][0], FIRM, USERS[tok][1]])
    wait_for(pg, "Live.st === 'live'", 10)
def computer(br, port, tok, name):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2); pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(name + ": " + str(e)))
    ctx.route(STAGE + "/**", route); ctx.route_web_socket(re.compile(r"wss://qbocskaiewaxqcvaunzc\.supabase\.co/realtime/.*"), ws_route)
    boot(pg, port, tok); return ctx, pg
def cloud_client(cid):
    for (k, c, i), v in DB["records"].items():
        if k == "client" and i == cid: return v.get("data") or {}
    for (k, c, i), v in DB["clients"].items():
        if i == cid: return v.get("data") or {}
    return None
def ls_keys(pg, pre):
    return pg.evaluate("(p) => Object.keys(localStorage).filter(k => k.startsWith(p))", pre)

from playwright.sync_api import sync_playwright
PORT = int(os.environ.get("UI_PORT") or 8631)
SHOTS = os.environ.get("SHOTS", "")
serve(PORT)
TMP = tempfile.mkdtemp(prefix="layout-memory-")
def shot(pg, name, sel=None):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    if sel and pg.locator(sel).count(): pg.locator(sel).first.scroll_into_view_if_needed(); pg.wait_for_timeout(200)
    pg.screenshot(path=os.path.join(SHOTS, name + ".png"))
FIRM_SEED = """() => { S.firm.firmName = "ZZ Made Up & Co"; Store.saveFirm();
  for (const [id, name] of [["zzc1", "ZZ Made Up One"], ["zzc2", "ZZ Made Up Two"], ["zzc3", "ZZ Made Up Three"], ["zzb1", "ZZ Bank One"], ["zzb2", "ZZ Bank Two"], ["zzs1", "ZZ Salary One"], ["zzs2", "ZZ Salary Two"]]) {
    const c = newCompany({name}); c.id = id; c.stats = {}; S.companies[id] = c; S.data[id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c); } }"""
# ============================================================== registers (sales, purchase)
def book(name, sheets):
    wb = openpyxl.Workbook(); wb.remove(wb.active)
    for title, rws in sheets:
        ws = wb.create_sheet(title)
        for r in rws: ws.append(r)
    p = os.path.join(TMP, name); wb.save(p); return p
HEAD = ["Voucher Date", "Voucher Type Name", "Voucher Number", "Ledger Head", "Party Name", "Ledger Amount", "Item Name", "HSN Code", "Item Amount", "IGST Amount", "CGST Amount", "SGST Amount", "Place of Supply"]
def rows(month, n, base):
    D = datetime.datetime(2026 if month > 3 else 2027, month, 28)
    return [[D, "Made Up Voucher", "MU%02d/%03d" % (month, base + i), "Made Up Ledger 18%", "Made Up Party %d" % (base + i), 1180 + i * 118, "Made Up Item", 9403, 1000 + i * 100, 180 + i * 18, 0, 0, "Assam"] for i in range(n)]
def sheet(h, rws, add=(), rename=None):
    h = list(h) + list(add); rws = [list(r) + ["x"] * len(add) for r in rws]
    if rename: h = [rename[1] if x == rename[0] else x for x in h]
    return [h] + rws
NOV = book("register_nov_2026.xlsx", [("Register Nov 2026", sheet(HEAD, rows(11, 5, 0)))])
DEC = book("register_dec_2026.xlsx", [("Register Dec 2026", sheet(HEAD, rows(12, 7, 50)))])
ADDED = book("register_jan_2027.xlsx", [("Register Jan 2027", sheet(HEAD, rows(1, 4, 80), add=["Remarks"]))])
ADD2 = book("register_feb_2027.xlsx", [("Register Feb 2027", sheet(HEAD, rows(2, 4, 85), add=["Remarks", "Salesman"]))])
RENAMED = book("register_mar_2027.xlsx", [("Register Mar 2027", sheet(HEAD, rows(3, 4, 90), rename=("Voucher Number", "Bill No")))])
README = [["List of Fields", "Applicable Countries", "Applicable Values"]] + [["Field %d" % i, "All", "notes"] for i in range(20)]
TWO_NOV = book("tally_nov.xlsx", [("Accounting Voucher Nov", sheet(HEAD, rows(11, 3, 100))), ("Read Me", README)])
TWO_NOV_B = book("tally_nov_again.xlsx", [("Accounting Voucher Nov", sheet(HEAD, rows(11, 6, 120))), ("Read Me", README)])
TWO_DEC = book("tally_dec.xlsx", [("Accounting Voucher Dec", sheet(HEAD, rows(12, 3, 140))), ("Read Me", README)])
AI_MAP = {"date": "Voucher Date", "no": "Voucher Number", "party": "Party Name", "sledger": "Ledger Head", "total": "Ledger Amount", "taxable": "Item Amount",
          "igst": "IGST Amount", "cgst": "CGST Amount", "sgst": "SGST Amount", "hsn": "HSN Code", "pos": "Place of Supply"}
REG_AI = """([ai]) => { window.__ai = window.__ai || [];
  SheetAI.map = async (req) => { window.__ai.push(req.side + ':' + req.head.join('|')); const m = {}; Object.entries(ai).forEach(([k, v]) => { if (req.head.includes(v)) m[k] = v; }); return {ok: true, map: m, transforms: {date: 'dmy', groupByNo: true}}; }; return true; }"""
def reg_open(pg, cid):
    # (the panel closed first: closing it goes back in the page's history, which would bring the client before back)
    pg.evaluate("() => { if (typeof SheetImport === 'object' && S.sheetImp) SheetImport.close(); }"); pg.wait_for_timeout(700)
    pg.evaluate("""async (cid) => { await openCompany(cid); S.coId = cid; S.view = 'company'; S.tab = 'sales'; S.step = null; render(); await registersLoad(); }""", cid); pg.wait_for_timeout(700)
    ok(pg.evaluate("S.coId") == cid, "(client %s open)" % cid) if pg.evaluate("S.coId") != cid else None
    pg.evaluate(REG_AI, [AI_MAP])
def reg_up(pg, path, side, pick=None, cancel=False):
    pg.evaluate("() => { if (typeof SheetImport === 'object' && S.sheetImp) SheetImport.close(); }"); pg.wait_for_timeout(200)
    pg.evaluate("""(side) => { let el = document.getElementById('zzIn'); if (!el) { el = document.createElement('input'); el.type = 'file'; el.id = 'zzIn'; el.hidden = true; document.body.appendChild(el); }
      el.onchange = () => { const f = Array.from(el.files || []); el.value = ''; sheetStart(f, side, {asTable: true}); }; }""", side)
    pg.set_input_files("#zzIn", path); pg.wait_for_timeout(2300)
    r = pick_answer(pg, pick, cancel)
    st = pg.evaluate("(() => { const s = S.sheetImp; return s ? {step: s.step, how: s.how || '', name: s.fmtName || '', sheet: s.read && s.read.sheet, docs: (s.docs || []).length, near: s.nearPick || '', fmtScope: s.fmt && s.fmt.scope || ''} : {}; })()")
    t = lambda sel: pg.inner_text(sel) if pg.locator(sel).count() else ""
    st.update(r, howText=t("[data-sheet-how]"), grown=t("[data-sheet-grown]"), nearText=t("[data-sheet-near]"), which=t("[data-sheet-which]"))
    return st
def pick_answer(pg, pick, cancel):
    if not pg.locator("#confirmBox [data-sheet-pick]").count(): return {"asked": False}
    r = {"asked": True, "pre": pg.evaluate("(() => { const r = document.querySelector('#confirmBox input[name=sheetPick]:checked'); return r ? r.closest('label').innerText.replace(/\\s+/g, ' ').trim() : ''; })()")}
    if cancel: pg.click("#confirmBox [data-cbx=no]"); pg.wait_for_timeout(600); return r
    if pick is not None: pg.check("#confirmBox input[name=sheetPick][value='%d']" % pick)
    pg.click("#confirmBox [data-cbx=yes]"); pg.wait_for_timeout(2300); return r
ai_n = lambda pg: pg.evaluate("(window.__ai || []).length")
firm_fmts = lambda pg: pg.evaluate("() => ((S.firm || {}).sheetFormats || []).filter(f => !f.deleted).map(f => f.side + ':' + f.name)")
client_fmts = lambda pg, cid: pg.evaluate("(cid) => ((CO(cid) || {}).sheetFormats || []).filter(f => !f.deleted).map(f => f.side + ':' + f.name)", cid)
def firm_rec():
    fr = [v for (k, c, i), v in DB["records"].items() if k == "firm"]
    return (fr[0].get("data") or {}) if fr else {}
def registers(br):
    print("== 1. Sales register")
    ctxA, A = computer(br, PORT, "tA", "A"); A.evaluate(FIRM_SEED); reg_open(A, "zzc1")
    s = reg_up(A, NOV, "sales")
    ok(s.get("step") == "map" and ai_n(A) == 1, "first upload of a new layout: the AI asked once, the mapping shown (%s)" % s.get("step"))
    ok("Save the format and read the sheet" in A.inner_text("[data-sheet-save]") and A.locator("[data-sheet-save-client]").count() == 1, "Save keeps it for every client; Save for this client only offered")
    A.click("[data-sheet-save]"); A.wait_for_timeout(1500)
    ok(firm_fmts(A) == ["sales:register nov"] and client_fmts(A, "zzc1") == [], "saved for the firm (S.firm.sheetFormats), not only the client")
    ok(wait_for(A, "true", 0.1) is not None and (A.wait_for_timeout(2500) or True) and len(firm_rec().get("sheetFormats") or []) == 1, "the firm's record in the cloud carries it")
    s = reg_up(A, DEC, "sales")
    ok(s.get("how") == "known" and ai_n(A) == 1 and s.get("docs") == 7, "next month's workbook (tab 'Register Dec 2026'): the same format, no AI (%s)" % s.get("how"))
    ok("Format: register nov (every client). A format saved earlier: read by its saved columns, no AI." in s["howText"] and "Change columns" in s["howText"], "said: " + s["howText"])
    shot(A, "remember-sales", "[data-sheet-how]")
    boot(A, PORT, "tA"); reg_open(A, "zzc1"); A.evaluate("() => { window.__ai = []; }")
    s = reg_up(A, DEC, "sales")
    ok(s.get("how") == "known" and ai_n(A) == 0, "after a reload: read by the saved format, no AI")
    s = reg_up(A, ADDED, "sales")
    ok(s.get("how") == "drift" and ai_n(A) == 0 and "“Remarks”" in s["grown"] and "Change columns" in s["grown"], "a column added: read by the saved format, the new column named (%s)" % s["grown"])
    s = reg_up(A, RENAMED, "sales")
    ok(s.get("step") == "map" and ai_n(A) == 0 and s.get("near") and "12 of its 13 headings are in “register nov”" in s["nearText"], "a mapped column renamed: asked, the closest saved format chosen to start from, no AI (%s)" % s["nearText"][:120])
    ok(A.input_value("[data-sheet-near-pick]") == s.get("near") and A.locator("[data-sheet-missing]").count() == 1, "the closest preselected; the field whose column went is asked for")
    A.select_option("[data-sheet-near-pick]", "ai"); A.wait_for_timeout(1200)
    ok(ai_n(A) == 1 and A.locator("[data-sheet-near]").count() == 0, "FinCom's AI chosen instead: asked then")
    A.evaluate("() => SheetImport.cancelMap()")
    print("-- another client of the firm, and the 90% rule")
    reg_open(A, "zzc2"); A.evaluate("() => { window.__ai = []; }")
    s = reg_up(A, DEC, "sales")
    ok(s.get("how") == "known" and ai_n(A) == 0, "client zzc2: the firm's format, no AI")
    reg_open(A, "zzc3")
    s = reg_up(A, ADDED, "sales")
    ok(s.get("how") == "drift" and ai_n(A) == 0, "client zzc3, one column more (13 of 14 headings, 93%): read by the firm's format")
    s = reg_up(A, ADD2, "sales")
    ok(s.get("step") == "map" and ai_n(A) == 0 and "13 of its 15 headings" in s["nearText"], "two columns more (13 of 15, 87%%): not read firm-wide without asking; the closest preselected (%s)" % s["nearText"][:90])
    A.evaluate("() => SheetImport.cancelMap()")
    reg_open(A, "zzc1"); s = reg_up(A, ADD2, "sales")
    ok(s.get("how") == "drift" and ai_n(A) == 0, "on zzc1, where the firm's format was saved: two columns more still read by it (the 90% is for the other clients)")
    print("-- a client's own format before the firm's")
    reg_open(A, "zzc2")
    s = reg_up(A, DEC, "sales")
    A.click("[data-sheet-change]"); A.wait_for_timeout(500)
    ok(A.locator("[data-sheet-step=map] [data-sheet-change]").count() == 1, "Change columns: the saved format's columns on this sheet, to change")
    A.select_option("[data-sheet-field=itemname]", "party"); A.wait_for_timeout(200)
    A.click("[data-sheet-save-client]"); A.wait_for_timeout(1500)
    ok(client_fmts(A, "zzc2") == ["sales:register nov"] and firm_fmts(A) == ["sales:register nov"], "saved for zzc2 only: the firm's format stays for the others")
    s = reg_up(A, DEC, "sales")
    ok(s.get("fmtScope") == "client" and "(this client)" in s["howText"], "zzc2 now reads by its own format: " + s["howText"][:80])
    reg_open(A, "zzc3"); s = reg_up(A, DEC, "sales")
    ok(s.get("fmtScope") == "firm" and "(every client)" in s["howText"], "zzc3 still reads by the firm's (%s)" % s)
    print("-- another user on another computer")
    ctxB, Bp = computer(br, PORT, "tB", "B"); wait_for(Bp, "S.companies.zzc1 && (S.firm.sheetFormats || []).length", 10)
    reg_open(Bp, "zzc1"); s = reg_up(Bp, DEC, "sales")
    ok(s.get("how") == "known" and ai_n(Bp) == 0, "user B, zzc1: read by the format A saved, no AI")
    reg_open(Bp, "zzc2"); s = reg_up(Bp, DEC, "sales")
    ok(s.get("fmtScope") == "client", "user B, zzc2: zzc2's own format (%s)" % s)
    print("-- a client's format changed for every client; deleting or mapping again a firm's format")
    reg_open(A, "zzc2"); s = reg_up(A, DEC, "sales")
    A.click("[data-sheet-change]"); A.wait_for_timeout(500); A.select_option("[data-sheet-field=itemname]", ""); A.wait_for_timeout(200)
    A.click("[data-sheet-save]"); A.wait_for_timeout(1500)
    ok(client_fmts(A, "zzc2") == [], "zzc2's own format changed and saved for every client: its old one put aside")
    s = reg_up(A, DEC, "sales")
    ok(s.get("fmtScope") == "firm", "zzc2 now reads by the firm's new format, not its old one")
    fid = A.evaluate("() => S.firm.sheetFormats.filter(f => !f.deleted && f.side === 'sales')[0].id")
    A.evaluate("() => SheetImport.close()"); A.wait_for_timeout(500)
    A.evaluate("(id) => { SheetImport.remove(id); }", fid); A.wait_for_timeout(400)
    ok("This removes it for every client" in (A.inner_text("#confirmBox") if A.locator("#confirmBox").count() else ""), "deleting a firm's format says it removes it for every client")
    A.click("#confirmBox [data-cbx=no]"); A.wait_for_timeout(300)
    A.evaluate("(id) => { SheetImport.remap(id); }", fid); A.wait_for_timeout(400)
    ok("kept for every client" in (A.inner_text("#confirmBox") if A.locator("#confirmBox").count() else ""), "mapping a firm's format again asks first")
    A.click("#confirmBox [data-cbx=no]"); A.wait_for_timeout(300)
    ok(A.evaluate("(id) => !S.firm.sheetFormats.find(f => f.id === id).deleted", fid), "both cancelled: the format stays")
    print("-- the worksheet chosen")
    reg_open(A, "zzc1")
    s = reg_up(A, TWO_NOV, "sales", pick=1)
    ok(s.get("asked") and s.get("pre", "").startswith("Accounting Voucher Nov"), "two sheets: asked, the register chosen to start with (%s)" % s.get("pre"))
    A.evaluate("() => SheetImport.st() && SheetImport.cancelMap()")
    s = reg_up(A, TWO_NOV_B, "sales", pick=0)
    ok(s.get("asked") and s.get("pre", "").startswith("Read Me"), "the Read Me chosen before (no saved format for it): asked again, it preselected")
    ok(s.get("sheet") == "Accounting Voucher Nov" and s.get("how") in ("known", "drift") and "Worksheet “Accounting Voucher Nov” of 2" in s["which"], "the register chosen now: read by the saved format, the sheet said (%s)" % s)
    s = reg_up(A, TWO_DEC, "sales")
    ok(not s.get("asked") and s.get("sheet") == "Accounting Voucher Dec" and s.get("how") in ("known", "drift"), "next month (tab 'Accounting Voucher Dec'): the sheet chosen before, its layout saved: not asked (%s)" % s)
    ok("as chosen before" in s["which"] and "Choose another sheet" in s["which"], "said: " + s["which"])
    A.click("[data-sheet-repick]"); A.wait_for_timeout(2000)
    r = pick_answer(A, None, True)
    ok(r.get("asked"), "Choose another sheet: asked")
    A.wait_for_timeout(2500)
    s = reg_up(Bp, TWO_DEC, "sales")
    ok(not s.get("asked") and s.get("sheet") == "Accounting Voucher Dec", "user B: the firm's choice, not asked")
    print("== 2. Purchase register")
    reg_open(A, "zzc1"); A.evaluate("() => { window.__ai = []; }")
    s = reg_up(A, NOV, "purchase")
    ok(s.get("step") == "map" and ai_n(A) == 1, "a purchase register: its own format (the sales one is not used for purchases)")
    A.click("[data-sheet-save]"); A.wait_for_timeout(1200)
    reg_open(A, "zzc3"); s = reg_up(A, DEC, "purchase")
    ok(s.get("how") == "known" and ai_n(A) == 1 and "(every client)" in s["howText"], "another client, next month: read by it, no AI")
    ctxA.close(); ctxB.close()
# ============================================================== bank statement sheet
def stmt(acct, month, n, head="Txn On,Remarks,Chq,Money Out,Money In,Running Total", extra=False, base=100.0):
    out = ["ZZ Sample Bank - account statement", "Account " + acct, "", head + (",Branch" if extra else "")]
    bal = 10000.0; out.append('01/%02d/2026,Opening transfer,,,"10,000.00","10,000.00"%s' % (month, ",ZZ" if extra else ""))
    for i in range(n):
        amt = base + i * 37
        if i % 2: bal += amt; out.append('%02d/%02d/2026,NEFT from ZZ Buyer %d,UTR%04d,,"%s","%s"%s' % (i + 2, month, i, i, f"{amt:,.2f}", f"{bal:,.2f}", ",ZZ" if extra else ""))
        else: bal -= amt; out.append('%02d/%02d/2026,UPI to ZZ Shop %d,,"%s",,"%s"%s' % (i + 2, month, i, f"{amt:,.2f}", f"{bal:,.2f}", ",ZZ" if extra else ""))
    return "\n".join(out)
BANK_AI = {"date": "Txn On", "narration": "Remarks", "ref": "Chq", "debit": "Money Out", "credit": "Money In", "balance": "Running Total"}
BANK_SETUP = """async ([cid, ai]) => { S.coId = cid; S.view = 'company'; S.tab = 'bank'; render(); await registersLoad();
  window.__ai = window.__ai || [];
  SheetAI.map = async (req) => { window.__ai.push(req.head.join('|')); const m = {}; Object.entries(ai).forEach(([k, v]) => { if (req.head.includes(v)) m[k] = v; }); if (req.head.includes('Paid Out')) m.debit = 'Paid Out'; return {ok: true, map: m}; };
  window.charge = async () => true;
  const t0 = Date.now(); while (!(B() && B().cid === cid && !B().loading) && Date.now() - t0 < 8000) await new Promise(r => setTimeout(r, 50)); return !!B(); }"""
BANK_UP = """async ([csv, name]) => { const f = new File([csv], name, {type: 'text/csv'}); const b = B(); b.lastFail = null; await uploadStatements([f]); render();
  const st = b.stmts.find(s => s.id === b.cur) || {}; return {rows: b.rows.length, how: st.cols ? st.cols.how : '', kept: st.cols && st.cols.kept ? st.cols.kept : null}; }"""
def bank_up(pg, csv, name):
    r = pg.evaluate(BANK_UP, [csv, name]); pg.wait_for_timeout(600)
    r["line"] = pg.inner_text("#app [data-cols-read]").replace("\n", " ") if pg.locator("#app [data-cols-read]").count() else ""; return r
def bank(br):
    print("== 3. Bank statement sheet")
    ctxA, A = computer(br, PORT, "tA", "A"); A.evaluate(FIRM_SEED)
    A.evaluate(BANK_SETUP, ["zzb1", BANK_AI]); A.evaluate("() => { window.__ai = []; }")
    r = bank_up(A, stmt("000011112222", 11, 4), "zz-nov.csv")
    ok(r["rows"] == 5 and ai_n(A) == 1 and r["how"] == "ai" and not r["kept"] and r["line"].startswith("Columns read as: Date ← “Txn On”"), "first statement: read through the AI's columns, said (%s)" % r["line"][:60])
    ok(A.evaluate("(cid) => Object.keys(CO(cid).aiColumns || {}).filter(k => k.startsWith('bank:')).length", "zzb1") == 1 and A.evaluate("Object.keys(S.firm.aiColumns || {}).filter(k => k.startsWith('bank:')).length") == 1, "kept for the client and for the firm")
    A.wait_for_timeout(2500); ok(any(k.startswith("bank:") for k in (firm_rec().get("aiColumns") or {})), "the firm's record in the cloud carries it")
    r = bank_up(A, stmt("000011112222", 12, 6), "zz-dec.csv")
    day = datetime.date.today().strftime("%d-%b-%Y")
    ok(r["rows"] == 7 and ai_n(A) == 1 and r["line"].startswith("Columns as kept for this layout (saved ") and "Change" in r["line"], "next month: the kept columns, no AI, said: " + r["line"][:70])
    ok(" by " not in r["line"] and "computer" not in r["line"], "no user or computer named on the line")
    shot(A, "remember-bank", "#app [data-cols-read]")
    boot(A, PORT, "tA"); A.evaluate(BANK_SETUP, ["zzb1", BANK_AI]); A.evaluate("() => { window.__ai = []; }")
    r = bank_up(A, stmt("000011112222", 8, 3), "zz-aug.csv")
    ok(r["rows"] == 4 and ai_n(A) == 0 and r["kept"], "after a reload: the kept columns, no AI")
    r = bank_up(A, stmt("000011112222", 10, 3, extra=True), "zz-oct-branch.csv")
    ok(r["rows"] == 4 and ai_n(A) == 0 and r["kept"] and r["kept"]["near"] and "Not read (new in this statement): “Branch”" in r["line"], "a column added: the kept columns, the new one named (%s)" % r["line"][-60:])
    r = bank_up(A, stmt("000011112222", 9, 3, head="Txn On,Remarks,Chq,Paid Out,Money In,Running Total"), "zz-sep-renamed.csv")
    ok(ai_n(A) == 1 and r["rows"] == 4 and not r["kept"], "a column renamed: the AI asked again")
    A.evaluate(BANK_SETUP, ["zzb2", BANK_AI]); A.evaluate("() => { window.__ai = []; }")
    r = bank_up(A, stmt("000055556666", 12, 5, base=211.0), "zz-other-dec.csv")
    ok(r["rows"] == 6 and ai_n(A) == 0 and r["kept"] and r["kept"]["from"] == "firm", "another client, the same bank layout: the firm's columns, no AI")
    ok(A.evaluate("(cid) => Object.keys(CO(cid).aiColumns || {}).length", "zzb2") == 0, "nothing of zzb1's copied onto zzb2's client record")
    ctxB, Bp = computer(br, PORT, "tB", "B"); wait_for(Bp, "S.companies.zzb1 && Object.keys(S.firm.aiColumns || {}).length", 10)
    Bp.evaluate(BANK_SETUP, ["zzb1", BANK_AI])
    r = bank_up(Bp, stmt("000011112222", 7, 3), "zz-jul.csv")
    ok(r["rows"] == 4 and ai_n(Bp) == 0 and r["kept"], "user B on another computer: the kept columns, no AI")
    ctxA.close(); ctxB.close()
# ============================================================== payroll
PJS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
import * as SH from "./payroll_sheets.mjs";
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Professional Tax Payable": "Duties & Taxes", "Salary Payable": "Provisions", "PF Payable": "Duties & Taxes", "ESI Payable": "Duties & Taxes" };
const b = booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: PL }));
process.stdout.write(JSON.stringify({ books: b, sheets: { A: SH.A, A_NOV: SH.A_NOV, A_CHANGED: SH.A_CHANGED }, ai: SH.AI_ANSWERS }));
"""
PAY_SEED = """async ([data, cid]) => { await registersLoad(); S.coId = cid; window.__pr = window.__pr || {ai: []};
  const b = JSON.parse(JSON.stringify(data.books)); b.cid = cid; b.salary = []; b.payroll = {book: "b1", at: "", employees: [], heads: {}, allocs: [], pays: [], vouchers: {}};
  S.books = b; window.saveBooks = async () => {};
  const ans = data.ai;
  window.SheetAI = Object.assign(window.SheetAI || {}, {map: async (req) => { window.__pr.ai.push(req.head.join('|')); const k = Object.keys(ans).find((x) => (ans[x].map.name && req.head.includes(ans[x].map.name)) && Object.values(ans[x].map).every((c) => req.head.includes(c)) && (ans[x].earn || []).every((c) => req.head.includes(c)));
    return Object.assign({ok: true}, ans[k] || {map: {}}); }});
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return true; }"""
def payroll(br):
    print("== 4. Payroll")
    DATA = json.loads(subprocess.run(["node", "--input-type=module", "-e", PJS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
    F = {}
    for k, n in (("A", "salary-oct-2026.csv"), ("A_NOV", "salary-nov-2026.csv"), ("A_CHANGED", "salary-dec-2026.csv")):
        F[k] = os.path.join(TMP, n); open(F[k], "w").write(DATA["sheets"][k])
    F["RENAMED"] = os.path.join(TMP, "salary-jan-2027.csv"); open(F["RENAMED"], "w").write(DATA["sheets"]["A_NOV"].replace("Prof Tax", "Professional Tax").replace("Nov-2026", "Jan-2027"))
    def xl(name, sheets):
        wb = openpyxl.Workbook(); wb.remove(wb.active)
        for t, text in sheets:
            ws = wb.create_sheet(t)
            for r in csv.reader(io.StringIO(text)): ws.append(r)
        p = os.path.join(TMP, name); wb.save(p); return p
    two = DATA["sheets"]["A_NOV"].split("\n")
    F["TWO_MORE"] = os.path.join(TMP, "salary-feb-2027.csv"); open(F["TWO_MORE"], "w").write("\n".join([two[0], two[1] + ",Bonus,Arrears"] + [l + ",0,0" for l in two[2:]]))
    F["XL_NOV"] = xl("salary-nov.xlsx", [("Salary Nov 2026", DATA["sheets"]["A_NOV"])])
    RM = "Instructions,Column,Meaning\n" + "\n".join("Fill,Column %d,what it holds" % i for i in range(12))
    F["XL_RM_NOV"] = xl("salary-pack-nov.xlsx", [("Read Me", RM), ("Salary Nov 2026", DATA["sheets"]["A_NOV"])])
    F["XL_RM_DEC"] = xl("salary-pack-dec.xlsx", [("Read Me", RM), ("Salary Dec 2026", DATA["sheets"]["A_NOV"].replace("Nov-2026", "Dec-2026"))])
    def seed(pg, cid):
        pg.evaluate("() => { S.booksTab = 'ledgers'; render(); }"); pg.wait_for_timeout(500)
        pg.evaluate(PAY_SEED, [DATA, cid]); pg.wait_for_selector("[data-payroll]", timeout=15000); pg.wait_for_timeout(400)
    def up(pg, path, pick=None, cancel=False):
        pg.set_input_files("[data-sheet-in]", path); pg.wait_for_timeout(1800)
        r = pick_answer(pg, pick, cancel); pg.wait_for_timeout(600)
        t = lambda sel: pg.inner_text(sel).replace("\n", " ") if pg.locator(sel).count() else ""
        r.update(how=pg.get_attribute("[data-step=read]", "data-how") if pg.locator("[data-step=read]").count() else "", map=pg.locator("[data-step=map]").count() > 0,
                 title=t("[data-step=read] .pr-title") or t("[data-step=map] .pr-title"), added=t("[data-rule-added]"), which=t("[data-sheet-which]"),
                 # next-payroll-declutter: when the layout was saved, and for whom, behind the card's Details
                 how2=(pg.text_content("[data-step=read] [data-read-how]") or "") if pg.locator("[data-step=read] [data-read-how]").count() else "")
        return r
    pn = lambda pg: len(pg.evaluate("window.__pr.ai"))
    rules = lambda pg, cid: pg.evaluate("(cid) => (CO(cid).payrollFormats || []).filter(r => !r.deleted).length", cid)
    frules = lambda pg: pg.evaluate("() => (S.firm.payrollFormats || []).filter(r => !r.deleted).length")
    cancel_map = lambda pg: (pg.click("[data-map-acts] .linkbtn"), pg.wait_for_timeout(400))
    ctxA, A = computer(br, PORT, "tA", "A"); A.evaluate(FIRM_SEED); seed(A, "zzs1")
    r = up(A, F["A"])
    ok(r["map"] and pn(A) == 1, "a new salary sheet layout: the AI asked once, the mapping shown (%s, %s)" % (r, A.evaluate("window.__pr.ai")))
    A.click("[data-save-rule]"); A.wait_for_timeout(1200)
    ok(rules(A, "zzs1") == 1 and frules(A) == 1, "saved for the client and for the firm")
    ok(A.evaluate("() => !('payHeadPlan' in S.firm.payrollFormats[0]) && !('payrollPayable' in S.firm.payrollFormats[0])"), "the firm's layout holds the columns only (no pay heads, no ledgers)")
    A.evaluate("() => { const co = CO('zzs1'); co.payHeadPlan = {'earn:Basic': 'Basic Pay'}; Store.saveCompany(co); }")
    A.wait_for_timeout(2500); ok(len(firm_rec().get("payrollFormats") or []) == 1, "the firm's record in the cloud carries it")
    seed(A, "zzs1"); r = up(A, F["A_NOV"])
    ok(r["how"] == "rule" and pn(A) == 1 and "Read by your saved layout “salary-oct-2026”" in r["title"] and "Layout saved on " in r["how2"] and "no AI" in r["how2"] and "Map again" in r["title"], "next month: read by the saved layout, no AI, Map again offered: " + r["title"])
    shot(A, "remember-payroll", "[data-step=read]")
    boot(A, PORT, "tA"); seed(A, "zzs1"); A.evaluate("() => { window.__pr.ai = []; }")
    r = up(A, F["A_NOV"]); ok(r["how"] == "rule" and pn(A) == 0, "after a reload: the saved layout, no AI")
    seed(A, "zzs1"); r = up(A, F["A_CHANGED"])
    ok(r["how"] == "rule" and pn(A) == 0 and "“Bonus”" in r["added"], "a column added (Bonus): read by the saved layout, Bonus named: " + r["added"])
    seed(A, "zzs1"); r = up(A, F["RENAMED"])
    near = A.inner_text("[data-rule-near]") if A.locator("[data-rule-near]").count() else ""
    ok(r["map"] and pn(A) == 0 and "Like the saved layout" in near and "15 of its 16 headings" in near, "a mapped column renamed (Prof Tax -> Professional Tax): asked, the closest saved layout's columns filled in, no AI (%s)" % near[:90])
    A.click("[data-rule-near-ai]"); A.wait_for_timeout(1500)
    ok(pn(A) == 1 and A.locator("[data-rule-near]").count() == 0, "Ask FinCom's AI instead: asked then"); cancel_map(A)
    seed(A, "zzs1"); r = up(A, F["XL_NOV"])
    ok(r["how"] == "rule" and not r["asked"], "an Excel of one sheet named for the month: the saved layout")
    print("-- the worksheet chooser")
    seed(A, "zzs1"); r = up(A, F["XL_RM_NOV"])
    ok(r.get("asked") and r.get("pre", "").startswith("Salary Nov 2026"), "a workbook with a Read Me first: asked, the salary sheet chosen to start with (%s)" % r.get("pre"))
    ok(r["how"] == "rule" and "Worksheet “Salary Nov 2026” of 2" in r["which"], "read by the saved layout, the sheet said")
    seed(A, "zzs1"); r = up(A, F["XL_RM_DEC"])
    ok(not r.get("asked") and r["how"] == "rule" and "as chosen before" in r["which"], "next month's workbook: the sheet chosen before, not asked: " + r["which"])
    print("-- another client, another user")
    seed(A, "zzs2"); n0 = pn(A); r = up(A, F["A_NOV"])
    ok(r["how"] == "rule" and pn(A) == n0 and "learnt for the firm" in r["how2"], "client zzs2: the firm's layout, no AI: " + r["title"])
    ok(A.evaluate("() => !CO('zzs2').payHeadPlan && !(CO('zzs2').payrollFormats || []).length"), "zzs1's pay heads and layouts are not copied to zzs2")
    fname = A.evaluate("() => S.firm.payrollFormats.filter(r => !r.deleted)[0].name")
    ok(fname.startswith("Salary sheet: Emp Code, Employee Name, PAN") and "salary-oct" not in fname, "the firm's copy is named by its headings, not the file: " + fname)
    seed(A, "zzs2"); n0 = pn(A); r = up(A, F["A_CHANGED"])
    ok(r["how"] == "rule" and pn(A) == n0 and "“Bonus”" in r["added"], "zzs2, one column more (16 of 17 headings, 94%): the firm's layout reads it, Bonus named")
    seed(A, "zzs2"); r = up(A, F["TWO_MORE"])
    ok(r["map"] and pn(A) == n0 and A.locator("[data-rule-near]").count() == 1, "zzs2, two columns more (16 of 18, 89%): not read firm-wide without asking; the closest filled in")
    cancel_map(A)
    seed(A, "zzs1"); r = up(A, F["TWO_MORE"])
    ok(r["how"] == "rule" and pn(A) == n0, "zzs1, where it was saved: the same sheet read by its own layout")
    ctxB, Bp = computer(br, PORT, "tB", "B"); wait_for(Bp, "S.companies.zzs1 && (S.firm.payrollFormats || []).length", 10)
    seed(Bp, "zzs1"); r = up(Bp, F["A_NOV"])
    ok(r["how"] == "rule" and pn(Bp) == 0, "user B: the saved layout, no AI")
    ctxB.close()
    print("-- Map again and Delete")
    seed(A, "zzs1"); r = up(A, F["A_NOV"])
    A.click("[data-remap-rule]"); A.wait_for_timeout(500)
    ok(A.locator("[data-step=map]").count() == 1 and "Map again · the saved layout" in A.inner_text("[data-step=map] .pr-title") and A.input_value("[data-col=grosssalary] select") == "gross", "Map again on the read: the saved columns on this sheet")
    A.select_option("[data-col=empcode] select", ""); A.click("[data-save-rule]"); A.wait_for_timeout(1000)
    ok(rules(A, "zzs1") == 1 and frules(A) == 1 and A.evaluate("() => CO('zzs1').payrollFormats.filter(r => r.deleted && r.deleted.why === 'mapped again').length") == 1 and A.evaluate("() => !CO('zzs1').payrollFormats.find(r => !r.deleted).map.code"), "saved: the new layout for the client and the firm, the old one put aside")
    seed(A, "zzs1"); A.click("[data-rules-open]"); A.wait_for_timeout(300)
    ok(A.locator("[data-rules] [data-rule-remap]").count() == 1 and A.locator("[data-rules] [data-rule-delete]").count() == 1, "the saved layouts listed, each with Map again and Delete")
    shot(A, "remember-payroll-layouts", "[data-rules]")
    A.click("[data-rule-remap]"); A.wait_for_timeout(300); n0 = pn(A)
    r = up(A, F["A_NOV"])
    ok(r["map"] and pn(A) == n0 and "Map again" in r["title"], "Map again from the list: the next sheet shows the saved columns, no AI")
    cancel_map(A)
    seed(A, "zzs1"); A.click("[data-rules-open]"); A.wait_for_timeout(300); A.click("[data-rule-delete]"); A.wait_for_timeout(500)
    ok("Delete the saved layout" in (A.inner_text("#confirmBox") if A.locator("#confirmBox").count() else ""), "Delete asks first")
    shot(A, "remember-payroll-delete", "#confirmBox")
    A.click("#confirmBox [data-cbx=yes]"); A.wait_for_timeout(600)
    ok(rules(A, "zzs1") == 0 and frules(A) == 0, "deleted: for the client and the firm")
    seed(A, "zzs1"); n0 = pn(A); r = up(A, F["A_NOV"])
    ok(r["map"] and pn(A) == n0 + 1, "the next sheet of that layout: asked again")
    ctxA.close()
with sync_playwright() as p:
    br = p.chromium.launch()
    only = sys.argv[1:]
    for name, fn in (("registers", registers), ("bank", bank), ("payroll", payroll)):
        if not only or name in only:
            DB["records"].clear(); DB["clients"].clear()
            fn(br)
    br.close()
ok(not errors, "no page errors %s" % errors[:2])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails))
