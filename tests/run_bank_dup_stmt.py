"""python3 run_bank_dup_stmt.py - next-fix-dup-stmt-1229: the same bank statement file saved twice for one client (staging,
03-Nov-2026: two statements, the same file hash, the same account, uploaded 06:41 and 07:04, all 616 lines in both). The
first was in the firm account (its file stored 06:41:29) 23 minutes before the second upload, but the page that took the
second had not got it: the "file already uploaded" check (b.stmts) and the dropping of lines already here (bankNewRows,
b.keys) looked only at what that browser held. Now the firm account is asked at upload time.
  1. another computer's statement in the firm account, not here (no sync mark, no row key): the same file uploaded is
     not saved again: "This statement is already in FinCom (uploaded <date>)", that statement opened, nothing charged,
     one statement in the firm account;
  2. the same lines in a file that is not byte-for-byte the same (another download): nothing added, the statement opened;
  3. a later statement overlapping it: only its new lines come in, only they are charged;
  4. the firm account gets the statement while the file is being read here: still not saved again;
  5. a genuinely new statement uploads (its lines, one charge); the firm account not answering: a new statement still
     uploads (nothing refused because the check could not be made);
  6. a statement deleted here, the delete not yet sent: not brought back by the check, and the same file uploads again
     as a new statement.
A stand-in for the firm account inside the page (records, charge_usage). Made-up statements only.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_dup_stmt.py"""
import os, threading, functools, http.server, datetime, urllib.parse
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("DUP_PORT", "8437"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

def statement(n, start, bal0, tag, head="ICICI Bank", skip=0):
    lines = [head + ",,,,,", "Account Number: 739005000999,,,,,", "IFSC: ICIC0007390,,,,,",
             "Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance"]
    bal, d = bal0, start
    for i in range(n):
        out = i % 3 != 1; amt = 1000 + (i * 37) % 9000 + 0.5
        bal = round(bal - amt if out else bal + amt, 2)
        if i >= skip:
            lines.append("%s,%s %s %s/%05d,,%s,%s,%.2f" % (d.strftime("%d/%m/%Y"), "NEFT DR" if out else "NEFT CR", tag, "PARTY%d" % (i % 23), i,
                                                         "%.2f" % amt if out else "", "" if out else "%.2f" % amt, bal))
        if i % 2: d += datetime.timedelta(days=1)
    return "\n".join(lines) + "\n"
D0 = datetime.date(2026, 10, 4)
CSV1 = statement(120, D0, 2152807.56, "LBC")
CSV1B = statement(120, D0, 2152807.56, "LBC", head="ICICI Bank Ltd")          # the same lines, another download
CSV3 = statement(140, D0, 2152807.56, "LBC", skip=60)                         # lines 60-139: 60 here already, 20 new
CSV2 = statement(30, datetime.date(2026, 12, 1), 900000, "DEC")
CSV5 = statement(650, datetime.date(2027, 2, 1), 700000, "FEB")            # three row parts in the firm account
CSV4 = statement(25, datetime.date(2027, 1, 1), 800000, "JAN")
FIRM = "f0000000-0000-0000-0000-00000000000f"
CID = "zzdup1"

STUB = """(firm) => {
  const db = window.__db = {}; window.__q = []; window.__cap = 1000; window.__charges = []; window.__toasts = []; window.__down = false;
  Cloud.st.firm = firm; Cloud.on = () => true; S.account = {firm: {balance: 1e6}};
  if (typeof LocalOwner === 'object') LocalOwner.mayPush = () => true;
  const t0 = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return t0.apply(this, arguments); };
  Cloud.rpc = async (fn, a) => { if (fn === 'charge_usage') { window.__charges.push(a); return {ok: true, balance: 1e6}; } return null; };
  Cloud.api = async (path, opts) => {
    const m = (opts && opts.method) || 'GET';
    if (path === 'rpc/record_merge') throw new Error('Cloud error 404');
    if (path.startsWith('records?on_conflict') && m === 'POST') { opts.body.forEach(r => { db[r.kind + '|' + r.client_id + '|' + r.id] = JSON.parse(JSON.stringify(r)); }); return null; }
    if (path.startsWith('records?') && m === 'PATCH') {
      if (window.__holdDel) throw new Error('Failed to fetch');          // the delete not sent yet (offline)
      const q = new URLSearchParams(path.split('?')[1]), r = Object.values(db).find(x => 'eq.' + x.kind === q.get('kind') && 'eq.' + x.id === q.get('id'));
      if (r) r.deleted = true; return null; }
    if (path.startsWith('records?select=') && path.includes('client_id=eq.')) {
      if (window.__down) throw new Error('Failed to fetch');
      const cid = decodeURIComponent(path.split('client_id=eq.')[1].split('&')[0]);
      const kinds = /kind=eq\\.([\\w]+)/.exec(path), kin = /kind=in\\.\\(([^)]*)\\)/.exec(path);
      const want = kinds ? [kinds[1]] : kin ? kin[1].split(',') : null;
      window.__q.push(path);
      // or=(kind.eq.x,id.eq.y,id.like.z*) as PostgREST reads it; at most __cap rows an answer (its row cap), limit/offset
      const orm = /[?&]or=\\(([^)]*)\\)/.exec(path), ors = orm ? decodeURIComponent(orm[1]).split(',') : null;
      const hit = r => !ors || ors.some(c => { const [f, op, ...v] = c.split('.'), val = v.join('.'), x = r[f];
        return op === 'eq' ? x === val : op === 'like' ? (val.endsWith('*') ? x.startsWith(val.slice(0, -1)) : x === val) : false; });
      const lim = +((/[?&]limit=(\\d+)/.exec(path) || [])[1] || 1e9), off = +((/[?&]offset=(\\d+)/.exec(path) || [])[1] || 0);
      return Object.values(db).filter(r => r.client_id === cid && /^bank_/.test(r.kind) && (!want || want.includes(r.kind)) && hit(r))
        .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).slice(off, off + Math.min(lim, window.__cap))
        .map(r => Object.assign(JSON.parse(JSON.stringify(r)), path.includes('hash:data') ? {hash: r.data.hash, at: r.data.uploadedAt} : {}));   // (select's aliases)
    }
    return [];
  };
}"""
SETUP = """(cid) => {
  const a = newCompany({name: "Leads Sample Co", gstin: ""}); a.id = cid; a.bankAccounts = [{id: "bazzdup", bank: "ICICI Bank", acct: "739005000999", ifsc: "ICIC0007390", last4: "0999", ledger: "ICICI Bank A/c"}];
  const o = newCompany({name: "Other Sample Co", gstin: ""}); o.id = cid + "b"; o.bankAccounts = [];
  [a, o].forEach(c => { S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c); });
}"""
# this browser as another computer that never pulled the client's bank: nothing of it here, no sync mark naming it
FORGET = """async (cid) => {
  const st = (await BankDB.get('stmts:' + cid)) || [];
  for (const s of st) await BankDB.del('stmt:' + cid + ':' + s.id);
  for (const k of ['stmts', 'keys', 'rules', 'newled', 'hist']) await BankDB.del(k + ':' + cid);
  const m = Cloud.marks(); Object.keys(m).forEach(k => { if (k.split('|')[1] === cid) delete m[k]; }); Cloud.setMarks(m);
  S.bank = null; if (window.bankHeal) bankHeal.done = {};
}"""
OPEN = """(cid) => { S.coId = cid; S.view = "company"; S.tab = "bank"; S.bank = null; render(); }"""
UPLOAD = """([csv, name]) => uploadStatements([new File([csv], name, {type: 'text/csv'})])"""
STMTS = "Object.values(__db).filter(r => r.kind === 'bank_stmt' && r.client_id === '%s' && !r.deleted).length" % CID

def wait(pg, js, t=15000):
    try: pg.wait_for_function("() => { try { return !!(" + js + "); } catch (e) { return false; } }", timeout=t); return True
    except Exception: return False

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={"width": 1440, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    E(STUB, FIRM); E(SETUP, CID)
    toasts = lambda: E("window.__toasts")
    said = lambda: toasts() + E("[...document.querySelectorAll('[data-upsay-card]')].map(e => e.innerText)")
    charges = lambda: E("window.__charges.length")
    push = lambda: (pg.wait_for_timeout(1200), E("cloudPush()"), pg.wait_for_timeout(500))
    def fresh():
        E(FORGET, CID); E("window.__toasts = []"); E(OPEN, CID); wait(pg, "B() && B().cid === '%s' && !B().loading" % CID); pg.wait_for_timeout(1500)

    print("== 0. computer A uploads the statement; it is in the firm account")
    E(OPEN, CID); wait(pg, "B() && B().cid === '%s' && !B().loading" % CID)
    E(UPLOAD, [CSV1, "OpTransactionHistory.xls.csv"]); wait(pg, "B().stmts.length === 1 && !B().busy")
    sid = E("B().stmts[0].id"); up0 = E("B().stmts[0].uploadedAt")
    ok(E("B().rows.length") == 120 and charges() == 1, "120 lines read, charged once")
    push()
    ok(E(STMTS) == 1, "one statement in the firm account")

    print("== 1. computer B (nothing of this client's bank, no sync mark): the same file")
    fresh(); c0 = charges()
    ok(E("B().stmts.length") == 0, "computer B holds no statement of this client")
    E(UPLOAD, [CSV1, "OpTransactionHistory.xls.csv"]); wait(pg, "!B().busy", 10000); pg.wait_for_timeout(800)
    ok(E("B().stmts.length") == 1 and E("B().stmts[0].id") == sid, "not saved again: the one statement, computer A's (%s)" % E("B().stmts.map(s => s.id)"))
    ok(charges() == c0, "nothing charged (%d -> %d)" % (c0, charges()))
    day = E("(d) => fmtDate(d.slice(0, 10))", up0)
    ok(any("This statement is already in FinCom (uploaded " + day + ")" in t for t in said()), "said: This statement is already in FinCom (uploaded %s) (%s)" % (day, said()[-1:]))
    ok(E("B().cur") == sid, "that statement is opened")
    push(); ok(E(STMTS) == 1, "still one statement in the firm account (%d)" % E(STMTS))

    print("== 2. the same lines, another download of the file (not byte-for-byte the same)")
    fresh(); c0 = charges()
    E(UPLOAD, [CSV1B, "OpTransactionHistory (1).csv"]); wait(pg, "!B().busy", 10000); pg.wait_for_timeout(800)
    ok(E("B().stmts.length") == 1 and E("B().stmts[0].id") == sid and charges() == c0, "nothing added, nothing charged (%s, %d)" % (E("B().stmts.map(s => s.n)"), charges() - c0))
    push(); ok(E(STMTS) == 1, "still one statement in the firm account (%d)" % E(STMTS))

    print("== 3. a later statement overlapping it, on computer B")
    fresh(); c0 = charges()
    E(UPLOAD, [CSV3, "OpTransactionHistory later.csv"]); wait(pg, "B().stmts.length === 2 && !B().busy", 10000); pg.wait_for_timeout(500)
    n3 = E("B().stmts.length === 2 ? B().stmts.slice().sort((a, b) => String(a.uploadedAt).localeCompare(String(b.uploadedAt))).pop().n : -1")
    ok(n3 == 20, "only its 20 new lines come in (%s)" % n3)
    ok(charges() == c0 + 1 and E("window.__charges[window.__charges.length - 1].p_qty") == 20, "charged for the 20 only (%s)" % E("JSON.stringify(window.__charges.slice(-1))"))
    push(); ok(E(STMTS) == 2, "two statements in the firm account (%d)" % E(STMTS))
    sid3 = E("B().stmts[1].id")

    print("== 4. the firm account gets the statement while the file is read here")
    # computer B never had it; computer A's record lands in the firm account after B's own check of b.stmts
    fresh()
    rec = E("(k) => JSON.parse(JSON.stringify(Object.entries(__db).filter(([kk]) => kk.includes(k))))", ":" + sid)
    E("""(rec) => { rec.forEach(([k]) => delete __db[k]); window.__later = rec;
      const r0 = window.readStatement; window.readStatement = async function () { const out = await r0.apply(this, arguments); window.__later.forEach(([k, v]) => { __db[k] = v; }); window.readStatement = r0; return out; }; }""", rec)
    c0 = charges()
    E(UPLOAD, [CSV1, "OpTransactionHistory.xls.csv"]); wait(pg, "!B().busy", 10000); pg.wait_for_timeout(800)
    ok(not any(s["n"] == 120 and s["id"] != sid for s in E("B().stmts")) and charges() == c0, "not saved again (%s, charged %d)" % (E("B().stmts.map(s => s.id + ':' + s.n)"), charges() - c0))
    push(); ok(E(STMTS) == 2, "still two statements in the firm account (%d)" % E(STMTS))

    print("== 5. a genuinely new statement; and with the firm account not answering")
    fresh(); c0 = charges()
    E(UPLOAD, [CSV2, "December.csv"]); wait(pg, "B().stmts.length === 3 && !B().busy", 25000); pg.wait_for_timeout(300)
    ok(E("B().stmts.length") == 3 and E("B().stmts.slice().sort((a, b) => String(a.uploadedAt).localeCompare(String(b.uploadedAt))).pop().n") == 30 and charges() == c0 + 1, "a new statement: 30 lines, one charge (%s, %s, %s)" % (E("B().stmts.length"), E("B().rows.length"), charges() - c0))
    push()
    E("window.__down = true"); c0 = charges(); n0 = E("B().stmts.length")
    E(UPLOAD, [CSV4, "January.csv"]); wait(pg, "B().stmts.length === %d && !B().busy" % (n0 + 1), 10000); pg.wait_for_timeout(300)
    ok(E("B().stmts.length") == n0 + 1 and E("B().stmts.slice().sort((a, b) => String(a.uploadedAt).localeCompare(String(b.uploadedAt))).pop().n") == 25 and charges() == c0 + 1, "firm account down: a new statement still uploads (%s lines)" % E("B().rows.length"))
    E("window.__down = false"); push()

    print("== 6. a statement deleted here, the delete not yet sent")
    E("window.confirmTyped = async () => ({reason: 'test'}); window.__holdDel = true")
    E("(sid) => deleteStatement(sid)", sid3); pg.wait_for_timeout(1200)
    ok(sid3 not in E("B().stmts.map(s => s.id)"), "deleted here")
    E("window.__toasts = []"); c0 = charges()
    E(UPLOAD, [CSV3, "OpTransactionHistory later.csv"]); wait(pg, "!B().busy", 10000); pg.wait_for_timeout(800)
    ids = E("B().stmts.map(s => s.id)")
    ok(sid3 not in ids, "the deleted statement is not brought back (%s)" % ids)
    ok(E("B().stmts.slice().sort((a, b) => String(a.uploadedAt).localeCompare(String(b.uploadedAt))).pop().n") == 20 and charges() == c0 + 1, "its file uploads again as a new statement: 20 lines, one charge (%s, %d)" % (E("B().rows.length"), charges() - c0))
    ok(E("(k) => k in Cloud.dels()", "bank_stmt|%s|%s:%s" % (CID, CID, sid3)), "the delete still waits to be sent")
    E("window.__holdDel = false")

    print("== 7. a big statement (3 row parts), the firm account answering at most 2 records at a time")
    E(UPLOAD, [CSV5, "February.csv"]); wait(pg, "B().rows.length === 650 && !B().busy", 25000); push()
    sid5 = E("B().cur"); parts = E("(s) => Object.keys(__db).filter(k => k.includes(':' + s + ':')).length", sid5)
    ok(parts == 3, "in the firm account with 3 row parts (%d)" % parts)
    # this computer had every statement but this one (another computer's upload)
    E("""async ([cid, s]) => { const b = B(); b.stmts = b.stmts.filter(x => x.id !== s); Object.keys(b.keys).forEach(k => { if (b.keys[k] === s) delete b.keys[k]; });
      b.cur = b.rowsOf = null; b.rows = []; await BankDB.set('stmts:' + cid, b.stmts); await BankDB.set('keys:' + cid, b.keys); await BankDB.del('stmt:' + cid + ':' + s);
      const m = Cloud.marks(); Object.keys(m).forEach(k => { if (k.includes(s)) delete m[k]; }); Cloud.setMarks(m); bankHeal.done = {}; }""", [CID, sid5])
    E("window.__toasts = []; window.__cap = 2; window.__q = []"); c0 = charges(); n0 = E(STMTS)
    E(UPLOAD, [CSV5, "February.csv"]); wait(pg, "!B().busy", 25000); pg.wait_for_timeout(800)
    q = [urllib.parse.unquote(x) for x in E("window.__q") if "bank_rows" in x]
    ok(q and all(("id.like." + CID + ":" + sid5) in x for x in q) and not any(("like." + CID + ":" + sid + "*") in x for x in q),
       "the bring-back asks for the missing statement only (%s)" % [x[:170] for x in q[:2]])
    ok(len(q) >= 3, "and pages through the answers (%d asks)" % len(q))
    ok(E("(s) => BankDB.get('stmt:%s:' + s).then(r => (r || []).length)" % CID, sid5) == 650, "all 650 lines brought here")
    ok(charges() == c0 and E(STMTS) == n0 and any("already in FinCom" in t for t in said()), "not saved again, nothing charged, said so (%s)" % said()[-1:])

    print("== 8. its row parts not all in the firm account yet")
    E("window.__cap = 1000")
    k1 = "bank_rows|%s|%s:%s:1" % (CID, CID, sid5); stash = E("(k) => { const r = __db[k]; delete __db[k]; return r; }", k1)
    fresh(); c0 = charges(); n0 = E(STMTS)
    E(UPLOAD, [CSV5, "February.csv"]); wait(pg, "!B().busy", 25000); pg.wait_for_timeout(800)
    ok(charges() == c0 and E(STMTS) == n0, "not saved again, nothing charged (%d, %d)" % (charges() - c0, E(STMTS) - n0))
    ok(any("already in FinCom" in t for t in said()), "said: already in FinCom (%s)" % said()[-1:])
    ok(E("(s) => Promise.all([BankDB.get('stmts:%s'), BankDB.get('stmt:%s:' + s)]).then(([l, r]) => !(l || []).some(x => x.id === s) && !r)" % (CID, CID), sid5),
       "the statement is not written here from part of its lines")
    E("([k, r]) => { __db[k] = r; }", [k1, stash])

    print("== 8b. the same, uploaded on another client's page (the account is this client's: filed under it)")
    # (next-fix-small-1229: fileStatementFor did not look at the statements only partly in the firm account, by hash)
    stash = E("(k) => { const r = __db[k]; delete __db[k]; return r; }", k1)
    fresh(); E(OPEN, CID + "b"); wait(pg, "B() && B().cid === '%sb' && !B().loading" % CID); pg.wait_for_timeout(800)
    E("window.__toasts = []"); c0 = charges(); n0 = E(STMTS)
    E(UPLOAD, [CSV5, "February.csv"]); wait(pg, "!B().busy", 25000); pg.wait_for_timeout(1200); push()
    ok(charges() == c0 and E(STMTS) == n0, "not saved again under the owner, nothing charged (%d, %d)" % (charges() - c0, E(STMTS) - n0))
    ok(any("This statement is already in FinCom" in t and "under Leads Sample Co" in t and "still coming from the firm account" in t for t in toasts()), "said: already in FinCom, under Leads Sample Co, lines still coming (%s)" % toasts()[-1:])
    ok(E("BankDB.get('stmts:%s').then(l => (l || []).every(x => x.n !== 650))" % CID), "nothing written under the owner from this file")
    E("([k, r]) => { __db[k] = r; }", [k1, stash])

    print("== 9. another client opened while the file is read: the answer does not take the page back")
    # (as in 4: computer A's statement lands while the file is read here, and the user opens another client meanwhile)
    fresh(); n0 = E(STMTS)
    rec = E("(k) => JSON.parse(JSON.stringify(Object.entries(__db).filter(([kk]) => kk.includes(k))))", ":" + sid)
    E("""([rec, o]) => { rec.forEach(([k]) => delete __db[k]); window.__later = rec;
      const r0 = window.readStatement; window.readStatement = async function () { const out = await r0.apply(this, arguments); window.__later.forEach(([k, v]) => { __db[k] = v; });
        S.coId = o; S.bank = null; window.readStatement = r0; render(); return out; }; }""", [rec, CID + "b"])
    c0 = charges()
    E(UPLOAD, [CSV1, "OpTransactionHistory.xls.csv"]); pg.wait_for_timeout(4000)
    ok(E("S.coId") == CID + "b", "the other client stays open (%s)" % E("S.coId"))
    pg.wait_for_timeout(1500); E("cloudPush()"); pg.wait_for_timeout(500)
    ok(charges() == c0 and E(STMTS) == n0, "not saved again, nothing charged (%d, %d; %s)" % (charges() - c0, E(STMTS) - n0, said()[-2:]))
    br.close()
errors = [e for e in errors if "ResizeObserver" not in e]
ok(not errors, "no page errors (%s)" % errors[:3])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
