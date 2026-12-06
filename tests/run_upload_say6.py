"""python3 run_upload_say6.py - Bank > Upload statement, the fifth review of next-fix-upload-say (04-Dec-2026). Made-up
files only (tests/upload_say_files.py: never a real document). The same client and seed as tests/run_upload_say2.py
(whose page helpers this file uses, through tests/run_upload_say5.py): Sample Works Pvt Ltd has ICICI Bank ..4321;
another client of the firm, Made-up Other Traders, owns Axis Bank ..7777. (The classify rows of this review are in the
table of tests/run_upload_say5.py part 1: upload_say_files.make_review4, rows q*, s*, n07-n09, m13, m14.)
 1. another client opened while a statement is read (of a known account, and of a new one): that client's bank accounts
    are unchanged, the statement under its own;
 2. (taken out, 06-Dec-2026: the remembered alias, run_upload_say8.py)
 3, 5. (taken out, 06-Dec-2026: files waiting their turn; a drop while a file is read is refused as before the answers)
 4. (taken out, 06-Dec-2026: the account question's "don't add")
 6. a fold line of many not-read files speaks of them as "them".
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
def p6_plural(br):
    print("6. fold lines of many files say 'them'")
    ctx, pg = setup(br)
    pg.evaluate("() => bankOv()"); pg.wait_for_function("() => typeof bankSayGroupLine === 'function'", timeout=30000)
    b = pg.evaluate("() => bankSayGroupLine({kind: 'notadded', file: 'a.pdf', title: 'a.pdf was not read.', text: 'Another client was opened before its turn. Upload it again on Sample Works Pvt Ltd’s Bank page.', acts: []}, 3)")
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
