"""python3 run_upload_say7.py - Bank > Upload statement, the sixth review of next-fix-upload-say (04-Dec-2026). Made-up
files only (tests/upload_say_files.py: never a real document). The same client and seed as tests/run_upload_say2.py:
Sample Works Pvt Ltd has ICICI Bank ..4321 and its September statement (icici-sep.pdf, 2 lines); another client of the
firm, Made-up Other Traders, owns Axis Bank ..7777.
The lead's design (sixth review): what kind of document a file is never decides whether the dated lines read from it are
added. No question, no refusal, no "It looks like a loan account / credit card statement" line. A file with a Tally
signal or another kind's title is added as before the branch, and its card adds one line and one button: "If this is not
a bank statement (it looks like ...), remove it." [Remove this upload].
 1. the table (upload_say_files.make_review6): co-operative bank statements with a Vch No / Voucher No column beside
    Debit / Credit (12, 2 and 1 lines) are added; savings / OD statements with a linked loan or card box in the heading
    are added with nothing said about their kind; a co-op OD ledger with a "Term Deposit Receipt" line is added with no
    remove line; Tally / Busy ledgers in edge layouts (an opening balance above the columns, "Fixed Deposits" or
    "Deposits" in the ledger's name) are added with the remove line;
 2. Remove this upload removes exactly the lines of that upload (the September statement and its fingerprints stay),
    asks nothing, charges nothing more, and a double click removes once;
 3, 4. (taken out, 06-Dec-2026: the bank compared for a masked number, the remembered "It is <account>", the "Already
    uploaded under <client>" card; which account or client a statement belongs to is decided as before the answers,
    run_upload_say8.py)
 5. an earlier upload's card pressed while a later upload is read is not counted in the later upload's summary;
 6. a different file with the same name, size and modified time as a file being read is read too (by its contents);
 7. a file of the running upload dropped again before it is reached is said to be answered when it is read; a file
    dropped meanwhile is said to be read after the files of the upload (never "read next");
 8. at 390 px several "not a bank statement" cards fold into one line, and each keeps its own button once shown.
 10. after Remove this upload, the new look's Statements tab shows More > Restore a deleted statement.
 12. a savings statement with a lone 'Term Deposit Receipt' line has no remove line.
 14. an earlier maybe-file's Remove this upload is kept (folded) after a 41-file upload.
 (9, 11, 13, 15, 16 taken out, 06-Dec-2026: they pinned the heading's "sure" bank, its IFSC rules and the co-operative
 bank's name; statementMeta and bankAccIs are again exactly as before the answers, run_upload_say8.py.)
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say7.py [number ...]"""
import os, re, sys, time, shutil, datetime
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ["UPSAY5_PORT"] = os.environ.get("UPSAY7_PORT") or "8693"
# the page helpers of run_upload_say5.py (and through it run_upload_say2.py), without running their parts
_src = open(os.path.join(HERE, "run_upload_say5.py")).read(); _src = _src[:_src.rindex("with sync_playwright() as p:")]
exec(compile(_src, os.path.join(HERE, "run_upload_say5.py"), "exec"))
PARTS.clear()
T6, WANT6 = U.make_review6(os.path.join(D, "r6")); F.update(T6)
RM = "If this is not a bank statement"
TOASTS = "() => { if (window.__t) return; window.__t = []; const t = window.toast; window.toast = function(m){ window.__t.push(String(m)); return t.apply(this, arguments); }; }"
SLOWN = lambda ms: "() => { window.charge = async (...a) => { window.__paid.push('charge:' + a[0] + ':' + a[1]); await new Promise(r => setTimeout(r, %d)); return true; }; }" % ms
SUM = "() => (document.querySelector('[data-upsay-sum]') || {}).innerText || ''"
ACC = "(cid) => (S.companies[cid].bankAccounts || []).map(a => a.id + ':' + a.bank + ':' + a.acct)"
STM = "async (cid) => (((B() && B().cid === cid) ? B().stmts : await BankDB.get('stmts:' + cid)) || []).map(s => s.acctId + ':' + s.fileName)"

def classify(pg, name, asked, toasts):
    """add / rm (added with the remove line) / ask (its kind asked) / label (a loan or card line) / none (nothing added)"""
    n = pg.evaluate(LINES, name)
    said = " ".join(c["text"] for c in pg.evaluate(CARDS) if c["file"] == name) + " " + " ".join(toasts)
    btn = pg.evaluate("(n) => [...document.querySelectorAll('[data-upsay-file]')].filter(e => e.dataset.upsayFile === n).some(e => [...e.querySelectorAll('button')].some(b => /Remove this upload/.test(b.innerText)))", name)
    kindq = any("as a bank statement?" in a for a in asked)
    label = "looks like a loan account" in said or "looks like a credit card" in said
    r = "ask" if kindq else ("none" if n <= 0 else "label" if label else "rm" if (RM in said and btn) else "add")
    return r + ("" if not asked or kindq else "+asked:" + asked[0][:60]), n, said
def wanted(want, r): return r == want if want in ("add", "rm") else r in ("add", "rm") if want == "added" else r in ("rm", "none")

@part
def p1_table(br):
    print("1. the sixth review's table: %d made-up files" % len(T6))
    bad = []
    for name in sorted(T6):
        ctx, pg = setup(br)
        drop(pg, [F[name]]); asked, toasts = settle(pg)
        r, n, said = classify(pg, name, asked, toasts)
        good = wanted(WANT6[name], r)
        if not good: bad.append(name)
        ok(good, "%-38s want %-6s got %s, %d lines%s" % (name, WANT6[name], r, max(n, 0), "" if good else " (" + said.strip()[:200] + ")"))
        ctx.close()
    print("  table: %d of %d as wanted%s" % (len(T6) - len(bad), len(T6), "" if not bad else "; not: " + ", ".join(bad)))

KEYS = "async () => { const k = (B() && B().cid === 'cMain' ? B().keys : await BankDB.get('keys:cMain')) || {}; const c = {}; Object.values(k).forEach(v => c[v] = (c[v] || 0) + 1); return c; }"
@part
def p2_remove(br):
    print("2. Remove this upload")
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look)
        k0 = pg.evaluate(KEYS); s1 = pg.evaluate("async () => ((await BankDB.get('stmt:cMain:s1')) || []).length")
        w = upload(pg, ["m01-tally-ledger-icici-acno.pdf"]); cs = mine(w, "m01-tally-ledger-icici-acno.pdf")
        st = pg.evaluate(STATE)
        ok(not w["asked"] and len(cs) == 1 and cs[0]["kind"] == "ok" and "12 lines read" in cs[0]["text"] and st["stmts"] == ["a1:icici-sep.pdf", "a1:m01-tally-ledger-icici-acno.pdf"],
           "[%s] a Tally ledger read as dated lines is added as before, nothing asked (%s; %s)" % (look, w["asked"][:1], texts(cs)))
        ok(cs and "If this is not a bank statement (it looks like a ledger exported from Tally), remove it." in cs[0]["text"] and cs[0]["text"].count("looks like") == 1,
           "[%s] its card says once: If this is not a bank statement (it looks like a ledger exported from Tally), remove it. (%s)" % (look, texts(cs)))
        btns = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-file=\"m01-tally-ledger-icici-acno.pdf\"] [data-upsay-act]')].map(b => b.innerText)")
        ok("Remove this upload" in btns, "[%s] with one button Remove this upload (%s)" % (look, btns))
        sid = pg.evaluate("() => B().stmts[B().stmts.length - 1].id"); paid0 = [x for x in pg.evaluate("window.__paid") if x.startswith("charge:")]
        i = btns.index("Remove this upload") if "Remove this upload" in btns else 1
        pg.dblclick("[data-upsay-file='m01-tally-ledger-icici-acno.pdf'] [data-upsay-act='%d']" % i)
        asked = []
        for _ in range(40):
            if pg.evaluate("!!document.querySelector('#confirmBox[style*=flex]')"): asked.append(pg.inner_text("#confirmBox")[:120]); pg.click("#confirmBox [data-cbx=no]")
            pg.wait_for_timeout(100)
        st = pg.evaluate(STATE); k1 = pg.evaluate(KEYS); cs = mine(pg.evaluate(WATCH), "m01-tally-ledger-icici-acno.pdf")
        ok(not asked and st["stmts"] == ["a1:icici-sep.pdf"], "[%s] pressed (twice): that upload's statement leaves, nothing asked (%s; %s)" % (look, asked[:1], st["stmts"]))
        ok(pg.evaluate("async () => ((await BankDB.get('stmt:cMain:s1')) || []).length") == s1 == 2 and k1 == k0 and sid not in k1,
           "[%s] the September statement's 2 lines and its fingerprints stay, the upload's fingerprints go (%s -> %s)" % (look, k0, k1))
        ok([x for x in pg.evaluate("window.__paid") if x.startswith("charge:")] == paid0 == ["charge:bank:12"], "[%s] charged once, for the upload, nothing for the removal (%s)" % (look, pg.evaluate("window.__paid")))
        ok(len(cs) == 1 and cs[0]["kind"] == "removed" and "was removed" in cs[0]["text"] and "Restore" in cs[0]["text"], "[%s] its card says it was removed and how to put it back (%s)" % (look, texts(cs)))
        ctx.close()

@part
def p5_summary(br):
    print("5. an earlier upload's card pressed during a later upload")
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look)
        drop(pg, [F["locked-statement.pdf"]]); settle(pg, 60)
        pg.evaluate(SLOWN(5000))
        drop(pg, [F["icici-4321-oct.pdf"], F["icici-4321-m02.pdf"]])
        pg.wait_for_function("() => !!(B() && B().upNow && B().upNow.file === 'icici-4321-oct.pdf')", timeout=60000)
        pg.fill("[data-upsay-card=password] input[type=password]", "4321"); pg.click("[data-upsay-card=password] [data-upsay-act='0']")
        settle(pg, 120)
        s = pg.evaluate(SUM); cs = pg.evaluate(CARDS); by = dict((c["file"], c["kind"]) for c in cs)
        ok("2 added" in s and "3 added" not in s, "[%s] the later upload of 2 files says 2 added (%r)" % (look, s))
        ok(by.get("locked-statement.pdf") == "ok" and len(cs) == 3, "[%s] the password file is read and answered (%s)" % (look, texts(cs)))
        ctx.close()

def mk_same(folder, m):
    d = os.path.join(D, folder); os.makedirs(d, exist_ok=True); q = os.path.join(d, "Statement.pdf")
    open(q, "wb").write(U.statement_pdf("ICICI Bank", "ICIC0004321", "000401004321", rows=U.stmt_rows(8, start=datetime.date(2026, m, 1), seed=2)))
    os.utime(q, (1764000000, 1764000000)); return q

@part
def p6_same_key(br):
    print("6. a different file with the same name, size and modified time")
    jan, feb = mk_same("sk-jan", 1), mk_same("sk-feb", 2)
    ok(os.path.getsize(jan) == os.path.getsize(feb) and open(jan, "rb").read() != open(feb, "rb").read(), "(two different made-up files of one size)")
    ctx, pg = setup(br); pg.evaluate(SLOWN(4000))
    drop(pg, [jan]); busy_with(pg, "Statement.pdf"); drop(pg, [feb]); pg.wait_for_timeout(400)
    settle(pg, 120); st = pg.evaluate(STATE)
    ok(st["stmts"].count("a1:Statement.pdf") == 2, "dropped while the other is read: both months are added (%s)" % st["stmts"])
    ctx.close()
    ctx, pg = setup(br); pg.evaluate(SLOWN(4000))
    drop(pg, [F["icici-4321-oct.pdf"]]); busy_with(pg, "icici-4321-oct.pdf"); drop(pg, [jan, feb]); pg.wait_for_timeout(400)
    settle(pg, 120); st = pg.evaluate(STATE)
    ok(st["stmts"].count("a1:Statement.pdf") == 2, "both dropped while another file is read: both are added (%s)" % st["stmts"])
    ctx.close()
    ctx, pg = setup(br); pg.evaluate(SLOWN(4000)); pg.evaluate(TOASTS)
    drop(pg, [jan]); busy_with(pg, "Statement.pdf"); drop(pg, [same("icici-4321-oct.pdf", "sk-x", "x.pdf")]); drop(pg, [jan]); pg.wait_for_timeout(600)
    settle(pg, 120); st = pg.evaluate(STATE)
    ok(st["stmts"].count("a1:Statement.pdf") == 1 and any("being read now" in t for t in pg.evaluate("window.__t")), "the same file dropped again while it is read: read once, and said (%s; %s)" % (st["stmts"], pg.evaluate("window.__t")[-2:]))
    ctx.close()

@part
def p7_words(br):
    print("7. what a file dropped during an upload is told")
    ctx, pg = setup(br); pg.evaluate(SLOWN(4000)); pg.evaluate(TOASTS)
    drop(pg, [F["icici-4321-oct.pdf"], F["locked-statement.pdf"]]); busy_with(pg, "icici-4321-oct.pdf")
    drop(pg, [F["locked-statement.pdf"]]); pg.wait_for_timeout(400)
    t = pg.evaluate("window.__t")
    ok(any("locked-statement.pdf" in x and "when it is read" in x for x in t) and not any("locked-statement.pdf" in x and "on the page" in x for x in t),
       "a file of this upload not reached yet: its answer comes when it is read (%s)" % t[-2:])
    drop(pg, [F["hdfc-1234-oct.pdf"]]); pg.wait_for_timeout(400)
    cs = [c for c in pg.evaluate(CARDS) if c["file"] == "hdfc-1234-oct.pdf"]
    ok(cs and cs[0]["kind"] == "wait" and "read next" not in cs[0]["text"] and "as soon as" not in cs[0]["text"] and "after" in cs[0]["text"],
       "a file dropped meanwhile: read after the files of this upload (%s)" % texts(cs))
    settle(pg, 120)
    by = dict((c["file"], c["kind"]) for c in pg.evaluate(CARDS))
    ok(by.get("icici-4321-oct.pdf") == "ok" and by.get("locked-statement.pdf") == "password" and "hdfc-1234-oct.pdf" in by, "each answered once (%s)" % by)
    ctx.close()

@part
def p8_narrow(br):
    print("8. at 390 px the 'not a bank statement' cards fold")
    lets = copies("office-letter.pdf", 4, "narrow-letter"); docs = copies("notes.docx", 3, "narrow-notes")
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look, w=390, h=844)
        upload(pg, ["icici-4321-oct.pdf"] + lets + docs, limit=200)
        g = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-group=not]')].map(e => e.innerText.replace(/\\s+/g, ' ').trim())")
        ok(len(g) == 1 and g[0].startswith("4 files") and "bank statement" in g[0], "[%s] 4 not-a-statement answers: one line (%s)" % (look, g))
        pg.click("[data-upsay-group=not] button"); pg.wait_for_timeout(300)
        n = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-card=not]')].filter(e => [...e.querySelectorAll('button')].some(b => /It is a bank statement/.test(b.innerText))).length")
        ok(n == 4, "[%s] shown: each has its own 'It is a bank statement: read it' (%d)" % (look, n))
        ctx.close()
    ctx, pg = setup(br, w=1366, h=768)
    upload(pg, ["icici-4321-oct.pdf"] + lets + docs, limit=200)
    ok(pg.evaluate("() => document.querySelectorAll('[data-upsay-card=not]').length") == 4, "at 1366 px they stay cards, as before")
    ctx.close()

@part
def p10_remove_back(br):
    print("10. after Remove this upload the way back is on the new look's Statements tab (fix round 2)")
    M = "m01-tally-ledger-icici-acno.pdf"
    ctx, pg = setup(br, look="on")
    upload(pg, [M])
    btns = pg.evaluate("(m) => [...document.querySelectorAll('[data-upsay-file=\"' + m + '\"] [data-upsay-act]')].map(b => b.innerText)", M)
    ok("Remove this upload" in btns, "the card offers Remove this upload (%s)" % btns)
    if "Remove this upload" in btns: pg.click("[data-upsay-file='%s'] [data-upsay-act='%d']" % (M, btns.index("Remove this upload")))
    pg.wait_for_timeout(2000)
    st = pg.evaluate(STM, "cMain")
    ok(st == ["a1:icici-sep.pdf"], "removed: its lines leave (%s)" % st)
    pg.evaluate("() => { S.nlBankTab = 'stmts'; render(); }"); pg.wait_for_timeout(1500)
    more = pg.evaluate("() => { const d = document.querySelector('[data-nl-stmts] [data-bank-empty-more]'); return d && d.offsetParent ? [...d.querySelectorAll('button')].map(b => b.textContent) : null; }")
    ok(more and "Restore a deleted statement" in more, "the new look's Statements tab (with the September statement in it) shows More › Restore a deleted statement (%s)" % more)
    ctx.close()

@part
def p12_lows(br):
    print("12. fix round 3: a savings statement with a lone 'Term Deposit Receipt' line gets no remove line")
    DC = [(40, "Date", "l"), (120, "Narration", "l"), (560, "Withdrawal", "r"), (670, "Deposit", "r"), (800, "Balance", "r")]
    R = U.stmt_rows(12, start=datetime.date(2026, 10, 1), seed=1201)
    put("sb12-term-line.pdf", U.pages_pdf([(["Sample Private Bank Ltd", "Savings Account", "Account No : 000401004321", "Term Deposit Receipt", "available on request"],
        [(40, "Txn Date", "l"), (120, "Description", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")],
        [[r["date"].strftime("%d/%m/%Y"), r["narr"], U.inr(r["dr"]) if r["dr"] else "", U.inr(r["cr"]) if r["cr"] else "", U.inr(r["bal"])] for r in R])]))
    ctx, pg = setup(br)
    w = upload(pg, ["sb12-term-line.pdf"]); cs = mine(w, "sb12-term-line.pdf"); n = pg.evaluate(LINES, "sb12-term-line.pdf")
    ok(n > 0 and cs and RM not in " ".join(c["text"] for c in cs), "a savings statement with 12 running-balance lines and a 'Term Deposit Receipt' line: added, no 'If this is not a bank statement' line (%d; %s)" % (n, texts(cs)))
    ctx.close()

@part
def p14_remove_kept(br):
    print("14. an earlier maybe-file's 'Remove this upload' is never dropped by a later many-file upload (kept folded, counted)")
    M = "m01-tally-ledger-icici-acno.pdf"
    ctx, pg = setup(br)
    upload(pg, [M])
    drop(pg, [F[x] for x in copies("notes.docx", 41, "r14n")]); settle(pg, 200)
    has = [c for c in pg.evaluate(CARDS) if c["file"] == M]
    ok(has and "Remove this upload" in pg.evaluate("(m) => (bankSayCards(B()).find(c => c.file === m) || {acts: []}).acts.map(a => a.label)", M),
       "after a 41-file upload the earlier maybe-file's card and its Remove this upload stay (%s)" % (texts(has),))
    ctx.close()

with sync_playwright() as p:
    br = p.chromium.launch()
    for k in (sys.argv[1:] or sorted(PARTS, key=int)):
        try: PARTS[k](br)
        except Exception as e: ok(False, "part %s could not run: %s" % (k, str(e).splitlines()[0][:200]))
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
