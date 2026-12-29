"""python3 run_trash_server.py - removals kept on the server (request of 02-Oct-2026): removing the books, Tally data and
all GST work, or a bank statement goes to client_trash with who, when and why, and another computer of the firm puts it
back; the browser keeps a copy as an extra and is the only copy while the server table is not there.
Two browser contexts are two computers; a stand-in for the server (client_trash, trash_put, trash_restore) is shared
by both. Offline, made-up client (no client data needed).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_trash_server.py"""
import json, os, threading, functools, http.server, uuid, datetime
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 8191), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# the stand-in server: what migration-17-trash.sql does, for one firm
TRASH, STATE = [], {"missing": False}
def server(path, opts, who):
    o = json.loads(opts or "{}"); body = o.get("body") or {}
    if STATE["missing"]: return json.dumps({"__err": "Could not find the function public.trash_put (PGRST202)"})
    now = datetime.datetime.utcnow().isoformat() + "Z"
    if path == "rpc/trash_put":
        r = {"id": str(uuid.uuid4()), "client_id": body["p_client"], "kind": body["p_kind"], "label": body["p_label"], "reason": body["p_reason"], "data": body["p_data"],
             "deleted_at": now, "deleted_by_email": who, "restored_at": None, "restored_by_email": None}
        TRASH.append(r); return json.dumps(r["id"])
    if path == "rpc/trash_restore":
        r = next((x for x in TRASH if x["id"] == body["p_id"]), None)
        if not r: return json.dumps({"__err": "nothing kept with that id"})
        if r["restored_at"]: return json.dumps({"__err": "already restored"})
        r["restored_at"] = now; r["restored_by_email"] = who
        return json.dumps({"id": r["id"], "kind": r["kind"], "label": r["label"], "data": r["data"]})
    if path.startswith("client_trash?"):
        cid = path.split("client_id=eq.")[1].split("&")[0]
        rows = [{k: x[k] for k in ("id", "kind", "label", "reason", "deleted_at", "deleted_by_email", "restored_at")} for x in TRASH if x["client_id"] == cid and not x["restored_at"]]
        return json.dumps(sorted(rows, key=lambda x: x["deleted_at"], reverse=True))
    return json.dumps(None)

CID = "co_trash_test"
SETUP = """(cid) => {
  const c = newCompany({name: "Testing AAD", gstin: "09AANFG3202D1ZR"}); c.id = cid; c.bankAccounts = [{id: "a1", bank: "ICICI", acct: "0214", ledger: "ICICI Bank"}];
  S.companies[cid] = c; S.data[cid] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  S.coId = cid; S.view = "company"; S.tab = "books"; S.loadingCo = false;
  const vouchers = Array.from({length: 12}, (_, i) => ({id: "v" + i, date: "202504" + String(1 + i).padStart(2, "0"), type: i % 2 ? "Sales" : "Purchase", no: "N" + i, party: "P" + i,
    ent: [{l: "P" + i, a: -1000 - i}, {l: i % 2 ? "Sales" : "Purchases", a: 1000 + i}]}));
  S.books = {loading: false, challans: [], alloc: {}, cid, vouchers, meta: {from: "20250401", to: "20250412"}, twoB: {"202504": {b2b: [{ctin: "09AAACX1234A1Z5"}]}}, gstins: {}};
  S.books.map = Books.mapLedgers(vouchers, {}); window.__bk = S.books; S.booksTab = "import";
  // this computer is signed in to the firm: the trash goes to the (stand-in) server
  Trash.cloud = () => !Trash.off;
  const real = Cloud.api.bind(Cloud);
  Cloud.api = async (path, opts) => {
    if (!/^(rpc\\/trash_|client_trash\\?)/.test(path)) return real(path, opts);
    const j = JSON.parse(await window.srv(path, JSON.stringify(opts || {})));
    if (j && j.__err) throw new Error(j.__err);
    return j;
  };
  render(); }"""
BANK = """() => {
  const b = B(); const rows = Array.from({length: 6}, (_, i) => ({id: "r" + i, fp: "fp" + i, date: "2025-04-0" + (1 + i), debit: 100 * (i + 1), credit: 0, bal: 0, narr: "NEFT " + i, dec: {}, ledger: "Rent", state: "ready", balOk: true, why: []}));
  Object.assign(b, {loading: false, stmts: [{id: "s1", acctId: "a1", bank: "ICICI", acct: "0214", fileName: "apr.csv", n: 6, from: "2025-04-01", to: "2025-04-30", opening: 0, closing: 0}], cur: "s1", rows,
    keys: {fp0: "s1", fp1: "s1"}, sel: new Set(), sticky: new Set(), undo: null});
  return BankDB.set("stmt:" + b.cid + ":s1", rows); }"""

def computer(br, who):
    ctx = br.new_context(viewport={"width": 1440, "height": 950})
    ctx.expose_function("srv", lambda path, opts: server(path, opts, who))
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(who + ": " + str(e)))
    pg.goto("http://localhost:8191/"); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1000)
    pg.evaluate(SETUP, CID); pg.wait_for_timeout(1200); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(600)
    return pg

def more(pg, sel='#app [data-more="books"]'):
    pg.evaluate("render()"); pg.wait_for_timeout(800)
    # closed first, then opened as a person would: the books' More reads the list again when it opens (the list is shared since 299)
    pg.evaluate("(s) => { const d = document.querySelector(s); d.open = false; setTimeout(() => { d.open = true; }, 50); }", sel); pg.wait_for_timeout(600)

def confirm(pg, why):
    pg.fill("#cbxWhy", why); pg.fill("#cbxName", "Testing AAD"); pg.click('[data-cbx="yes"]'); pg.wait_for_timeout(1200)

with sync_playwright() as p:
    br = p.chromium.launch()
    a = computer(br, "asha@firm.test")
    # 1. the books removed on computer A, with a reason: on the server with who, when and why
    more(a); a.click('#app [data-more="books"] button:has-text("Remove what is here")'); pg = a; pg.wait_for_timeout(300)
    ok(a.locator("#cbxWhy").count() == 1, "the confirmation asks for a reason, with the client's name")
    confirm(a, "read again from Tally")
    row = TRASH[-1] if TRASH else {}
    ok(a.evaluate("S.books.vouchers.length") == 0 and row.get("kind") == "books" and row.get("reason") == "read again from Tally" and row.get("deleted_by_email") == "asha@firm.test"
       and len((row.get("data") or {}).get("vouchers") or []) == 12, "1. removed on A: kept on the server with who, when and why (12 entries)")
    local = a.evaluate("(cid) => IDBStore.prefix('trash:' + cid + ':').then(l => l.map(x => x[1]))", CID)
    ok(len(local) == 1 and local[0].get("sid") == row.get("id"), "1. A's browser keeps a copy as an extra, tied to the server's row")
    ok(a.evaluate("S.books.trashLog.slice(-1)[0].server") is True, "1. the books' own log says the server has it")

    # 2. computer B (its own browser, nothing kept there) sees it and puts it back
    b = computer(br, "ravi@firm.test")
    b.evaluate("S.books.vouchers = []; window.__bk = S.books; render()"); b.wait_for_timeout(300)
    more(b)
    txt = b.inner_text('#app [data-more="books"]')
    ok("Restore" in txt and "asha@firm.test" in txt and "read again from Tally" in txt, "2. B's More menu: Restore, with who removed it and why")
    b.click('#app [data-more="books"] button[data-restore]'); b.wait_for_timeout(1500)
    ok(b.evaluate("S.books.vouchers.length") == 12, "2. B restores the books from the server (12 entries)")
    ok(row.get("restored_at") and row.get("restored_by_email") == "ravi@firm.test", "2. the server marks it restored, by whom (the row is not deleted)")
    ok(len(TRASH) == 1, "2. the server keeps the row")
    n = a.evaluate("(cid) => Trash.list(cid).then(l => l.length)", CID)
    ok(n == 0, "2. A no longer offers it (restored elsewhere), its own copy not offered twice")

    # 3. Tally data and all GST work, removed on B, put back on A
    more(b); b.click('#app [data-more="books"] button:has-text("Remove Tally data")'); b.wait_for_timeout(300); confirm(b, "start again")
    w = TRASH[-1]
    ok(w["kind"] == "wipe" and w["reason"] == "start again" and "twoB" in (w["data"] or {}) and b.evaluate("!S.books.twoB || !Object.keys(S.books.twoB).length"), "3. Tally data and GST work: on the server with the 2B copies")
    a.evaluate("S.books.vouchers = []; S.books.twoB = {}; window.__bk = S.books; render()")
    # A's menu, still open since step 1, shows the books' removal B already restored: pressing it puts back nothing (before
    # next-fix-trash-1229 it took the newest in the list, the wipe, though the button named the books)
    a.click('#app [data-more="books"] button[data-restore]'); a.wait_for_timeout(1200)
    ok(a.evaluate("S.books.vouchers.length") == 0 and a.evaluate("Object.keys(S.books.twoB || {}).length") == 0, "3. a stale Restore button restores nothing, not another removal")
    more(a); a.click('#app [data-more="books"] button[data-restore]'); a.wait_for_timeout(1500)
    ok(a.evaluate("S.books.vouchers.length") == 12 and a.evaluate("Object.keys(S.books.twoB || {}).length") == 1, "3. A puts them back from the server: the entries and the 2B")

    # 4. a bank statement with its rows, deleted on A, restored on B with its rows
    for pg_ in (a, b):
        pg_.evaluate("S.tab = 'bank'; render()"); pg_.wait_for_timeout(600)
    a.evaluate(BANK); a.wait_for_timeout(300)
    a.evaluate("() => { deleteStatement('s1'); }"); a.wait_for_timeout(400); confirm(a, "wrong account")
    st = TRASH[-1]
    ok(st["kind"] == "statement" and st["reason"] == "wrong account" and len(st["data"]["rows"]) == 6 and a.evaluate("B().stmts.length") == 0, "4. a statement deleted on A: on the server with its 6 rows")
    b.evaluate("const b = B(); b.loading = false; b.stmts = []; b.cur = null; b.rows = []; b.keys = {}; b.stmtsTrash = null; render()"); b.wait_for_timeout(1200)
    b.evaluate("render()"); b.wait_for_timeout(300)
    # (no statement left on B: the bank's empty-state More, data-bank-empty-more, offers it)
    b.evaluate("document.querySelectorAll('details.bk-menu, [data-bank-empty-more]').forEach(d => { d.open = true; })"); b.wait_for_timeout(300)
    ok("wrong account" in b.evaluate("Array.from(document.querySelectorAll('details.bk-menu button, [data-bank-empty-more] button')).map(x => x.textContent).join(' | ')"), "4. B's bank More menu offers it, with the reason")
    b.evaluate("restoreStatement(0)"); b.wait_for_timeout(1500)
    ok(b.evaluate("B().stmts.map(s => s.id).join()") == "s1" and b.evaluate("(B().rows || []).length") == 6, "4. B restores the statement with its 6 rows")

    # 4b. the restore goes back to the cloud records: B deletes s1 again, the delete is sent (its mark "gone"), B restores it;
    # the next sync sends bank_stmt s1 as not deleted (other computers list it again) and no bank part as deleted
    K = "bank_stmt|%s|%s:s1" % (CID, CID)
    b.evaluate("() => { deleteStatement('s1'); }"); b.wait_for_timeout(400); confirm(b, "again")
    b.evaluate("(k) => { const m = Cloud.marks(); m[k] = 'gone'; Cloud.setMarks(m); const d = Cloud.dels(); delete d[k]; Cloud.setDels(d); }", K)
    b.evaluate("restoreStatement(0, B().stmtsTrash && B().stmtsTrash[0] && B().stmtsTrash[0].id)"); b.wait_for_timeout(1500)
    ch = b.evaluate("(cid) => cloudChanges().changes.filter(r => r.client_id === cid && /^bank_/.test(r.kind)).map(r => r.kind + ':' + r.id + ':' + !!r.deleted)", CID)
    ok(("bank_stmt:%s:s1:false" % CID) in ch and not any(x.endswith(":true") for x in ch), "4b. restored: the next sync sends bank_stmt s1 as not deleted, nothing as deleted (%s)" % ch)

    # 4c. another client opened while the server answers: the statement goes back to its own client, the other is untouched
    SLOW = "() => { if (!window.__slow){ window.__slow = 1; const f = Cloud.api; Cloud.api = async (p, o) => { if (/trash_restore/.test(p)) await new Promise(r => setTimeout(r, 900)); return f(p, o); }; } }"
    b.evaluate(SLOW)
    b.evaluate("() => { deleteStatement('s1'); }"); b.wait_for_timeout(400); confirm(b, "switch test")
    b.evaluate("""(cid) => { const id = Trash.list(cid, 'statement').then(l => { window.__p = restoreStatement(0, l[0].id); setTimeout(() => {
      window.__mine = S.bank; S.bank = Object.assign({}, S.bank, {cid: 'co_other', stmts: [], keys: {}, cur: null, rows: [], rowsOf: null, sel: new Set(), sticky: new Set()}); }, 300); }); }""", CID)
    b.wait_for_timeout(2500)
    ok(b.evaluate("S.bank.cid === 'co_other' && !S.bank.stmts.length && !S.bank.cur") and b.evaluate("(cid) => BankDB.get('stmts:' + cid).then(l => (l || []).map(s => s.id).join())", CID) == "s1",
       "4c. another client opened during the restore: s1 saved under its own client, the open one untouched")
    b.evaluate("S.bank = window.__mine; render()"); b.wait_for_timeout(300)

    # 4d. the same for the books: removed books put back while another client is opened go to their own client
    a.evaluate(SLOW)
    a.evaluate("(cid) => Trash.put(cid, 'books', 'switch books', {vouchers: [{id: 'q1', date: '20250401', type: 'Sales', ent: []}]}, 'switch')", CID)
    a.evaluate("S.tab = 'books'; S.booksTab = 'import'; S.books = window.__bk; render()"); more(a)
    a.click('#app [data-more="books"] button[data-restore]:has-text("switch books")'); a.wait_for_timeout(300)
    a.evaluate("window.__other = S.books = {loading: false, cid: 'co_other', vouchers: [], challans: [], alloc: {}, meta: null, twoB: {}, gstins: {}}")
    a.wait_for_timeout(2000)
    ok(a.evaluate("window.__other.vouchers.length") == 0 and a.evaluate("window.__bk.vouchers.some(v => v.id === 'q1')"), "4d. books restored during a client switch go to their own client, not the open one")
    a.evaluate("S.books = window.__bk; render()"); a.wait_for_timeout(300)

    # 4e. Restore pressed while only the opening placeholder books are up: refused before the server gives it up (before
    # next-fix-small-1229 it was taken off the server, then the save refused: the restored books lost)
    a.evaluate("(cid) => Trash.put(cid, 'books', 'placeholder books', {vouchers: [{id: 'p1', date: '20250401', type: 'Sales', ent: []}]}, 'ph')", CID)
    pid = TRASH[-1]["id"]
    a.evaluate("(id) => { window.__toasts = []; const t0 = toast; window.toast = (m) => { window.__toasts.push(m); return t0(m); }; S.books = {cid: S.coId, loading: true}; doAct('trashRestore', {dataset: {id}}); }", pid)
    a.wait_for_timeout(1500)
    ok(not TRASH[-1]["restored_at"] and any("Books are still opening" in m for m in a.evaluate("window.__toasts")), "4e. Restore while the books are still opening: refused, still on the server, and it says so")
    a.evaluate("S.books = window.__bk; render()"); a.wait_for_timeout(300)
    a.evaluate("(id) => doAct('trashRestore', {dataset: {id}})", pid); a.wait_for_timeout(1500)
    ok(TRASH[-1]["restored_at"] and a.evaluate("window.__bk.vouchers.some(v => v.id === 'p1')"), "4e. pressed again once open: restored")

    # 4f. a statement restored while the user leaves the client and comes back (the bank read afresh, before the restore was
    # written, with a statement s2 uploaded meanwhile): the reloaded page's next save keeps s1, and s2 is not dropped
    b.evaluate("S.tab = 'bank'; render()"); b.wait_for_timeout(400)
    b.evaluate("() => { deleteStatement('s1'); }"); b.wait_for_timeout(400); confirm(b, "leave and return")
    b.evaluate("""(cid) => { Trash.list(cid, 'statement').then(l => { restoreStatement(0, l[0].id); setTimeout(() => {
      S.bank = Object.assign({}, S.bank, {stmts: [{id: 's2', acctId: 'a1', bank: 'ICICI', acct: '0214', fileName: 'may.csv', n: 0}], keys: {fpz: 's2'}, cur: null, rows: [], rowsOf: null, sel: new Set(), sticky: new Set()});
      BankDB.set('stmts:' + cid, S.bank.stmts); }, 300); }); }""", CID)
    b.wait_for_timeout(2500)
    b.evaluate("saveBank({stmts: true, keys: true})"); b.wait_for_timeout(500)
    got = b.evaluate("(cid) => Promise.all([BankDB.get('stmts:' + cid), BankDB.get('keys:' + cid)]).then(([l, k]) => [(l || []).map(s => s.id).sort().join(), k.fp0, k.fpz])", CID)
    ok(got == ["s1,s2", "s1", "s2"], "4f. left and came back during the restore: s1 and s2 both kept after the reloaded page saves, with their keys (%s)" % got)

    # 4g. the same, the page still reading the records when the restore answers (it read them before the restore was written)
    b.evaluate("(cid) => { S.bank = Object.assign({}, S.bank, {cur: null, rows: [], rowsOf: null}); return BankDB.set('stmts:' + cid, S.bank.stmts); }", CID)
    b.evaluate("() => { deleteStatement('s1'); }"); b.wait_for_timeout(400); confirm(b, "still reading")
    b.evaluate("""(cid) => { Trash.list(cid, 'statement').then(l => { restoreStatement(0, l[0].id); setTimeout(() => {
      const old = S.bank.stmts.filter(s => s.id !== 's1'); S.bank = Object.assign({}, S.bank, {loading: true, stmts: [], keys: {}, cur: null, rows: [], rowsOf: null, sel: new Set(), sticky: new Set()});
      const nb = S.bank; setTimeout(() => Object.assign(nb, {stmts: old, keys: {fpz: 's2'}, loading: false}), 1500); }, 300); }); }""", CID)
    b.wait_for_timeout(3000)
    b.evaluate("saveBank({stmts: true, keys: true})"); b.wait_for_timeout(500)
    got = b.evaluate("(cid) => BankDB.get('stmts:' + cid).then(l => (l || []).map(s => s.id).sort().join())", CID)
    ok(got == "s1,s2", "4g. the page still reading when the restore answered: s1 kept after its next save (%s)" % got)

    # 5. no server table yet: kept in this browser, and it says so
    STATE["missing"] = True
    a.evaluate("S.tab = 'books'; S.booksTab = 'import'; S.books = window.__bk = Object.assign(S.books, {vouchers: S.books.vouchers.length ? S.books.vouchers : [{id: 'x', date: '20250401', type: 'Sales', ent: []}]}); render()")
    more(a); a.click('#app [data-more="books"] button:has-text("Remove what is here")'); a.wait_for_timeout(300); confirm(a, "offline test")
    ok(a.evaluate("Trash.off") is True and a.evaluate("S.books.trashLog.slice(-1)[0].server") is False, "5. no server table: kept in this browser only")
    more(a)
    ok("kept in this browser only" in a.inner_text('#app [data-more="books"]'), "5. and the Restore item says so")
    a.click('#app [data-more="books"] button[data-restore]'); a.wait_for_timeout(1200)
    ok(a.evaluate("S.books.vouchers.length") > 0, "5. restored from this browser's copy")
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nFAILED: %d" % len(fails) if fails else "\nall passed")
