"""python3 run_upload_say6.py - Bank > Upload statement, the fifth review of next-fix-upload-say (04-Dec-2026). Made-up
files only (tests/upload_say_files.py: never a real document). The same client and seed as tests/run_upload_say2.py
(whose page helpers this file uses, through tests/run_upload_say5.py): Sample Works Pvt Ltd has ICICI Bank ..4321;
another client of the firm, Made-up Other Traders, owns Axis Bank ..7777. (The classify rows of this review are in the
table of tests/run_upload_say5.py part 1: upload_say_files.make_review4, rows q*, s*, n07-n09, m13, m14.)
 1. another client opened while a statement is read (of a known account, and of a new one): that client's bank accounts
    are unchanged, the statement under its own;
 2. (taken out, 06-Dec-2026: the remembered alias, run_upload_say8.py)
 3. a card's own button pressed while other files of the same upload are read (Open with this password, Read it) is
    answered at once ("waits its turn") and read in its turn, the password and the reader kept for that one reading;
 4. (taken out, 06-Dec-2026: the account question's "don't add")
 5. a file added in this upload and dropped again while a waiting file is read is not read again (its card stays);
 6. a fold line of many waiting or not-read files speaks of them as "them".
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say6.py [number ...]"""
import os, re, sys, time, shutil, datetime
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ["UPSAY5_PORT"] = os.environ.get("UPSAY6_PORT") or "8698"
_src = open(os.path.join(HERE, "run_upload_say5.py")).read(); _src = _src[:_src.rindex("with sync_playwright() as p:")]
exec(compile(_src, os.path.join(HERE, "run_upload_say5.py"), "exec"))
PARTS.clear()

ACC = "(cid) => (S.companies[cid].bankAccounts || []).map(a => a.id + ':' + a.bank + ':' + a.acct)"
GO = "(cid) => openCompany(cid).then(() => { S.tab = 'bank'; render(); })"
STM = "async (cid) => (((B() && B().cid === cid) ? B().stmts : await BankDB.get('stmts:' + cid)) || []).map(s => s.acctId + ':' + s.fileName)"
SLOWN = lambda ms: "() => { window.__paid = window.__paid || []; window.charge = async (...a) => { window.__paid.push('charge:' + a[0] + ':' + a[1]); await new Promise(r => setTimeout(r, %d)); return true; }; }" % ms
TOASTS = "() => { window.__t = []; const t = window.toast; window.toast = function(m){ window.__t.push(String(m)); return t.apply(this, arguments); }; }"

@part
def p1_switch(br):
    print("1. another client opened while a statement is read: its bank accounts are unchanged")
    ctx, pg = setup(br); pg.evaluate("() => { window.__charging = 0; window.charge = async () => { window.__charging = 1; await new Promise(r => setTimeout(r, 4000)); return true; }; }")
    drop(pg, [F["icici-4321-oct.pdf"]]); pg.wait_for_function("() => !!window.__charging", timeout=60000)
    pg.evaluate(GO, "cOther"); pg.wait_for_timeout(6000)
    a = pg.evaluate(ACC, "cOther")
    ok(a == ["ox:Axis Bank:917020047777"], "no question: Made-up Other Traders keeps only its own Axis account (%s)" % a)
    ok(any(s.endswith(":icici-4321-oct.pdf") for s in pg.evaluate(STM, "cMain")), "the statement is under Sample Works (%s)" % pg.evaluate(STM, "cMain"))
    ctx.close()
    put("hdfc-5678-a.pdf", U.statement_pdf("HDFC Bank", "HDFC0005678", "50100055675678", rows=U.stmt_rows(6, start=datetime.date(2026, 7, 1), seed=71)))
    # a statement of an account the client does not have yet (a new account is made, as before the answers)
    ctx, pg = setup(br); pg.evaluate("() => { window.__charging = 0; window.charge = async () => { window.__charging = 1; await new Promise(r => setTimeout(r, 4000)); return true; }; }")
    drop(pg, [F["hdfc-5678-a.pdf"]]); pg.wait_for_function("() => !!window.__charging", timeout=60000)
    pg.evaluate(GO, "cOther"); pg.wait_for_timeout(6000)
    a = pg.evaluate(ACC, "cOther")
    ok(a == ["ox:Axis Bank:917020047777"], "a new account's statement: the other client's accounts are unchanged (%s)" % a)
    ok(any(s.endswith(":hdfc-5678-a.pdf") for s in pg.evaluate(STM, "cMain")) and not pg.evaluate(STM, "cOther"), "the statement is under Sample Works only (%s; %s)" % (pg.evaluate(STM, "cMain"), pg.evaluate(STM, "cOther")))
    ctx.close()

@part
def p3_press_busy(br):
    print("3. a card's button pressed while other files of the upload are read")
    ctx, pg = setup(br, look="on"); pg.evaluate(SLOWN(8000))
    drop(pg, [F["locked-statement.pdf"], F["icici-4321-oct.pdf"]]); busy_with(pg, "icici-4321-oct.pdf")
    pg.fill("[data-upsay-card=password] input[type=password]", "4321"); pg.click("[data-upsay-card=password] [data-upsay-act='0']"); pg.wait_for_timeout(600)
    cs = pg.evaluate(CARDS); lk = [c for c in cs if c["file"] == "locked-statement.pdf"]
    ok(len(lk) == 1 and lk[0]["kind"] == "wait" and "waits its turn" in lk[0]["text"], "[on] Open with this password: its card says it waits its turn, at once (sixth review; before: read next) (%s)" % texts(lk))
    settle(pg, 120); st = pg.evaluate(STATE); cs = pg.evaluate(CARDS)
    ok(any(s.endswith(":locked-statement.pdf") for s in st["stmts"]) and dict((c["file"], c["kind"]) for c in cs).get("locked-statement.pdf") == "ok",
       "[on] the locked file is read with that password in its turn (%s; %s)" % (st["stmts"], texts(cs)))
    ok(pg.evaluate("() => !B().upPw && !B().upPwFile"), "[on] the password is not kept after its reading")
    ctx.close()
    ctx, pg = setup(br, look="off", spy="ok"); pg.evaluate(SLOWN(8000))
    drop(pg, [F["faint-scan.pdf"], F["icici-4321-oct.pdf"], F["hdfc-1234-oct.pdf"]]); busy_with(pg, "icici-4321-oct.pdf")
    pg.evaluate(TOASTS)
    sel = "[data-upsay-card=scanned] [data-upsay-act='0']"
    ok(bool(pg.query_selector(sel)), "[off] the scanned file's card has Read it")
    if pg.query_selector(sel):
        pg.click(sel); pg.wait_for_timeout(600)
        fs = [c for c in pg.evaluate(CARDS) if c["file"] == "faint-scan.pdf"]
        ok(len(fs) == 1 and fs[0]["kind"] == "wait" and "waits its turn" in fs[0]["text"], "[off] Read it: its card says it waits its turn, at once (sixth review; before: read next) (%s)" % texts(fs))
        ok(not any(x.startswith("claude:") for x in pg.evaluate("window.__paid")), "[off] nothing sent to Claude before its turn (%s)" % pg.evaluate("window.__paid"))
        settle(pg, 120, answer=pick(None))
        ok(any(x == "claude:faint-scan.pdf" for x in pg.evaluate("window.__paid")), "[off] then read with Claude in its turn (%s)" % pg.evaluate("window.__paid"))
        s = pg.evaluate("() => (document.querySelector('[data-upsay-sum]') || {}).innerText || ''")
        ok("scanned" not in s, "[off] the summary does not still count it as scanned, not read yet (%r)" % s)
    ctx.close()

@part
def p5_again(br):
    print("5. a file added in this upload, dropped again while a waiting file is read, is not read again")
    ctx, pg = setup(br); pg.evaluate(SLOWN(5000))
    drop(pg, [F["icici-4321-oct.pdf"]]); busy_with(pg, "icici-4321-oct.pdf")
    drop(pg, [F["icici-4321-m01.pdf"]]); pg.wait_for_timeout(300)
    pg.wait_for_function("() => !!(B() && B().upNow && B().upNow.file === 'icici-4321-m01.pdf')", timeout=60000)
    pg.evaluate(TOASTS)
    drop(pg, [F["icici-4321-oct.pdf"]]); pg.wait_for_timeout(400)
    t = pg.evaluate("window.__t")
    settle(pg, 90); cs = pg.evaluate(CARDS); by = dict((c["file"], c["kind"]) for c in cs)
    ok(by.get("icici-4321-oct.pdf") == "ok" and by.get("icici-4321-m01.pdf") == "ok", "its card stays 'added', not 'already uploaded' (%s)" % texts(cs))
    ok(any("icici-4321-oct.pdf" in x for x in t), "the drop is answered (%s)" % t)
    ctx.close()

@part
def p6_plural(br):
    print("6. fold lines of many files say 'them'")
    ctx, pg = setup(br)
    pg.evaluate("() => bankOv()"); pg.wait_for_function("() => typeof bankSayGroupLine === 'function'", timeout=30000)
    a = pg.evaluate("() => bankSayGroupLine({kind: 'wait', file: 'a.pdf', title: 'a.pdf waits its turn.', text: 'FinCom reads it after the 3 files before it. Nothing was added yet.', acts: []}, 4)")
    b = pg.evaluate("() => bankSayGroupLine({kind: 'notadded', file: 'a.pdf', title: 'a.pdf was not read.', text: 'Another client was opened before its turn. Upload it again on Sample Works Pvt Ltd’s Bank page.', acts: []}, 3)")
    ok("reads them" in a and " it " not in a and " it." not in a, "waiting files: 'reads them' (%r)" % a)
    ok("Upload them again" in b and "its turn" not in b, "not read: 'Upload them again' (%r)" % b)
    ctx.close()

def put(n, data): q = os.path.join(D, n); open(q, "wb").write(data); F[n] = q; return q

with sync_playwright() as p:
    br = p.chromium.launch()
    for k in (sys.argv[1:] or sorted(PARTS, key=int)):
        try: PARTS[k](br)
        except Exception as e: ok(False, "part %s could not run: %s" % (k, str(e).splitlines()[0][:200]))
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
