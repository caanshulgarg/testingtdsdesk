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
 3. a masked number matches an account only when the bank matches: a remembered same-bank "It is <account>" answer is
    not overruled by another bank's account ending in the same four digits (another client's, or the client's own);
 4. during an upload the page never switches client: a file already filed under another client gets an "Already
    uploaded under <client>" card on the page the person is on, with the other files' answers;
 5. an earlier upload's card pressed while a later upload is read is not counted in the later upload's summary;
 6. a different file with the same name, size and modified time as a file being read is read too (by its contents);
 7. a file of the running upload dropped again before it is reached is said to be answered when it is read; a file
    dropped meanwhile is said to be read after the files of the upload (never "read next");
 8. at 390 px several "not a bank statement" cards fold into one line, and each keeps its own button once shown.
 9-10. fix round 2: bank names from a sheet's narration; Remove this upload forgets its answer.
 11. fix round 3: a masked statement of the client's own account goes there unasked when the account's bank was a guess
    (made before the branch, or from a narration), or the heading also names another bank (DICGC's Reserve Bank of
    India, South Indian Bank, an address near another bank); the same bank in its short and full names is one bank.
    Check round 1: addresses the skips missed ('Opp to', 'Nr.', 'Near to', 'Opp:', '<bank> Colony / Layout / Building'),
    a heading naming two banks is a guess; the same bank of the same last 4 is never called 'of another bank'.
 13. check round 2 of fix round 3: the heading's bank is sure only when it is the one bank named at all and its full
    name is on a title line; an address bank ('Staff Colony', 'In front of', 'Besides', 'Adj.', 'Apartments', a line
    under the title starting 'Road' / 'Lane') never decides it, so the client's own masked statement is filed there as on
    base, never asked as 'of another bank' nor sent to another client; an account made before the branch (no bankBy)
    with an IFSC never refuses a masked statement; the title's bank is kept when the next line starts with Road / Lane.
 14. an earlier maybe-file's Remove this upload is kept (folded) after a 41-file upload.
 15. an IBKL IFSC under a co-operative bank's own title keeps that title as the bank's name.
    11 (j)-(k), fix round 1 of 06-Dec: the heading's bank is sure only on its first line (an unlabelled customer address
    naming another bank never refuses the client's own masked statement); a title after a comma line is named as on base.
 16. fix round 2 of 06-Dec: a heading whose bank is not sure (a landmark, an address line) reads the bank and the IFSC
    exactly as before the branch. Check round 1 of it: an IFSC read that way (from the rows under the headings) names the
    statement as before the branch but is never a sure bank (bankBy 'guess'), so the client's own masked sheet is matched
    by its last four digits, and by the IFSCs when both sides have one, exactly as before the branch: the next month's
    sheet in another layout is filed with the first, never asked as 'of another bank' (two real uploads, (d)-(f)).
 12. fix round 3: a savings statement with a lone 'Term Deposit Receipt' line has no remove line; a file added to
    another client from its card is said on the card only.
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
def p3_masked(br):
    print("3. a masked number matches only an account of the same bank")
    put("axm-8888-a.pdf", U.statement_pdf("Axis Bank", "", "XXXXXXXX8888", rows=U.stmt_rows(8, start=datetime.date(2026, 8, 1), seed=501)))
    put("axm-8888-b.pdf", U.statement_pdf("Axis Bank", "", "XXXXXXXX8888", rows=U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=502)))
    put("hdfc-8888.pdf", U.statement_pdf("HDFC Bank", "HDFC0009999", "50100099998888", rows=U.stmt_rows(8, start=datetime.date(2026, 9, 1), seed=503)))
    ctx, pg = setup(br)
    upload(pg, ["axm-8888-a.pdf"], answer=pick("a1"))
    pg.evaluate("() => { S.companies.cOther.bankAccounts.push({id: 'oh', bank: 'HDFC Bank', acct: '50100099998888', last4: '8888', ifsc: 'HDFC0009999', ledger: 'HDFC Bank'}); }")
    w = upload(pg, ["axm-8888-b.pdf"]); cs = mine(w, "axm-8888-b.pdf"); st = pg.evaluate(STM, "cMain")
    ok(not any(c["kind"] == "other" for c in cs) and "Made-up Other Traders" not in " ".join(c["text"] for c in cs), "another client's HDFC ..8888 does not make a masked Axis ..8888 statement that client's (%s)" % texts(cs))
    ok("a1:axm-8888-b.pdf" in st and not w["asked"], "the remembered 'It is ICICI ..4321' answer for Axis ..8888 holds (%s; %s)" % (st, w["asked"][:1]))
    ctx.close()
    ctx, pg = setup(br)
    upload(pg, ["axm-8888-a.pdf"], answer=pick("a1"))
    upload(pg, ["hdfc-8888.pdf"], answer=pick(None))
    hd = [x.split(":")[0] for x in pg.evaluate(ACC, "cMain") if ":HDFC Bank:" in x]
    w = upload(pg, ["axm-8888-b.pdf"]); st = pg.evaluate(STM, "cMain")
    ok(hd and "a1:axm-8888-b.pdf" in st and not any(s.endswith(":axm-8888-b.pdf") and s.split(":")[0] in hd for s in st),
       "the client's own HDFC ..8888 does not take a masked Axis ..8888 statement: it goes where the person said (%s; %s)" % (pg.evaluate(ACC, "cMain"), st))
    ctx.close()

@part
def p4_no_switch(br):
    print("4. during an upload the page never switches client")
    put("axis-7777-there.pdf", U.statement_pdf("Axis Bank", "UTIB0007777", "917020047777", rows=U.stmt_rows(8, start=datetime.date(2026, 9, 1), seed=504)))
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look); pg.evaluate(TOASTS)
        upload(pg, ["axis-7777-there.pdf"]); press(pg, "axis-7777-there.pdf"); pg.wait_for_timeout(4000)
        ok(pg.evaluate(STM, "cOther") == ["ox:axis-7777-there.pdf"], "[%s] filed under Made-up Other Traders by its card (%s)" % (look, pg.evaluate(STM, "cOther")))
        if pg.evaluate("() => S.coId") != "cMain":
            pg.evaluate("() => openCompany('cMain').then(() => { S.tab = 'bank'; render(); })"); pg.wait_for_timeout(2500)
        again = same("axis-7777-there.pdf", "c2-" + look, "axis-7777-there.pdf")
        drop(pg, [again, F["icici-4321-m01.pdf"], F["notes.docx"]]); settle(pg, 120)
        coid = pg.evaluate("() => S.coId"); cs = pg.evaluate(CARDS); by = dict((c["file"], c) for c in cs)
        ok(coid == "cMain", "[%s] Sample Works' page is still the one open at the end (open: %s)" % (look, coid))
        held = next((c for c in cs if c["file"] == "axis-7777-there.pdf" and "Already uploaded under" in c["text"]), None)
        ok(held and "Already uploaded under Made-up Other Traders" in held["text"] and "Nothing was added again" in held["text"],
           "[%s] the file already under the other client: its card here (%s)" % (look, held and held["text"][:200]))
        btn = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-file=\"axis-7777-there.pdf\"] [data-upsay-act]')].map(b => b.innerText)")
        ok(btn == ["Open Made-up Other Traders"], "[%s] with Open Made-up Other Traders (%s)" % (look, btn))
        ok("icici-4321-m01.pdf" in by and by["icici-4321-m01.pdf"]["kind"] == "ok" and "notes.docx" in by, "[%s] the other files' answers are on the page (%s)" % (look, texts(cs)))
        ok(pg.evaluate(STM, "cOther") == ["ox:axis-7777-there.pdf"], "[%s] nothing filed again under the other client (%s)" % (look, pg.evaluate(STM, "cOther")))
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
def p9_bank_names(br):
    print("9. a bank name read only from a wrapped narration, or 'Bank of India' inside 'Central Bank of India', never refuses the client's own account (fix round 2)")
    # (a) Central Bank of India, masked, no IFSC: named Central Bank, and its next statements (IFSC CBIN) go to the same account unasked
    put("cbi-masked-aug.pdf", U.statement_pdf("Central Bank of India", "", "XXXXXXXX5555", rows=U.stmt_rows(6, start=datetime.date(2026, 8, 1), seed=701)))
    put("cbi-full-oct.pdf", U.statement_pdf("Central Bank of India", "CBIN0281234", "3012345555", rows=U.stmt_rows(6, start=datetime.date(2026, 10, 1), seed=702)))
    put("cbi-masked-nov.pdf", U.statement_pdf("Central Bank of India", "CBIN0281234", "XXXXXXXX5555", rows=U.stmt_rows(6, start=datetime.date(2026, 11, 1), seed=703)))
    ctx, pg = setup(br)
    upload(pg, ["cbi-masked-aug.pdf"], answer=pick(None))
    accs = pg.evaluate(ACC, "cMain"); new = [x.split(":")[0] for x in accs if x.split(":")[0] != "a1"]
    ok(len(new) == 1 and ":Central Bank of India:" in [x for x in accs if x.startswith(new[0] + ":")][0], "a masked Central Bank of India statement makes a Central Bank of India account, not Bank of India (%s)" % accs)
    for nm in ["cbi-full-oct.pdf", "cbi-masked-nov.pdf"]:
        w = upload(pg, [nm]); st = pg.evaluate(STM, "cMain")
        ok(not w["asked"] and new and (new[0] + ":" + nm) in st, "%s: added to that account, nothing asked (%s; %s)" % (nm, [a[:120] for a in w["asked"]], st))
    r = pg.evaluate("""() => { const a = {bank: 'Bank of India', acct: 'XXXXXXXX5555', last4: '5555', ifsc: ''};
      return [bankAccIs(a, {bank: 'Central Bank of India', acct: '3012345555', ifsc: 'CBIN0281234', bankBy: 'ifsc'}, '5555', 1), bankAccIs(a, {bank: 'Central Bank of India', acct: 'XXXXXXXX5555', ifsc: 'CBIN0281234', bankBy: 'ifsc'}, '5555', 1),
        statementMeta(['CENTRAL BANK OF INDIA', 'Account No : XXXXXXXX5555', 'IFSC : ']).bank]; }""")
    ok(r == [True, True, "Central Bank of India"], "an account made before as 'Bank of India ··5555' (no IFSC) still takes the Central Bank statements with an IFSC; the heading reads Central Bank of India (%s)" % r)
    ctx.close()
    # (b) an Axis sheet, masked, no IFSC, one wrapped narration row names HDFC Bank: the client's own Axis account, even when another client has HDFC ··1111
    rows = [["AXIS BANK"], ["Statement of Account"], ["Name : Sample Works Pvt Ltd"], ["Account No : XXXXXXXX1111"], [], ["Date", "Narration", "Withdrawal", "Deposit", "Balance"]]
    bal = 50000.0
    for i in range(6):
        d = datetime.date(2026, 10, 2 + 3 * i); amt = 1000.0 + 250 * i; cr = i % 2 == 1; bal = round(bal + amt if cr else bal - amt, 2)
        rows.append([d.strftime("%d/%m/%Y"), ("NEFT CR MADEUP BUYER %d" % i) if cr else ("UPI/DR/MADEUP SHOP %d" % i), "" if cr else U.inr(amt), U.inr(amt) if cr else "", U.inr(bal)])
        if i == 1: rows.append(["", "from HDFC Bank a/c of Madeup Buyer", "", "", ""])
    put("axis-1111-masked.xlsx", U.xlsx(rows))
    AX = "() => { S.companies.cMain.bankAccounts.push({id: 'ax1', bank: 'Axis Bank', acct: '917020041111', last4: '1111', ifsc: 'UTIB0001111', ledger: 'Axis Bank'}); }"
    OH = "() => { S.companies.cOther.bankAccounts.push({id: 'oh1', bank: 'HDFC Bank', acct: '50100012341111', last4: '1111', ifsc: 'HDFC0001111', ledger: 'HDFC Bank'}); }"
    for other in [False, True]:
        ctx, pg = setup(br); pg.evaluate(AX)
        if other: pg.evaluate(OH)
        w = upload(pg, ["axis-1111-masked.xlsx"]); cs = mine(w, "axis-1111-masked.xlsx"); st = pg.evaluate(STM, "cMain"); so = pg.evaluate(STM, "cOther")
        ok(not w["asked"] and "ax1:axis-1111-masked.xlsx" in st and not any(x.endswith("axis-1111-masked.xlsx") for x in so) and not any(c["kind"] == "other" for c in cs) and "HDFC" not in " ".join(c["text"] for c in cs),
           "Axis ··1111 sheet naming HDFC Bank in a narration row%s: added to the client's own Axis ··1111, nothing asked (%s; %s; %s)" % (" (another client has HDFC ··1111)" if other else "", [a[:120] for a in w["asked"]], texts(cs), st))
        ctx.close()
    # (c) an ICICI sheet, masked, no IFSC, a wrapped narration row "NEFT TO HDFC BANK LTD ...": the client's own ICICI ··4321 (a1)
    R = U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=71); body = []
    for i, r in enumerate(R):
        body.append([r["date"].strftime("%d/%m/%Y"), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]])
        if i == 2: body.append([None, "NEFT TO HDFC BANK LTD MADEUP VENDOR", None, None, None])
    put("x-icici-masked.xlsx", U.xlsx([["ICICI Bank"], ["Statement of Account"], ["Account No", "XXXXXXXX4321"], ["Date", "Narration", "Withdrawal", "Deposit", "Balance"]] + body))
    ctx, pg = setup(br)
    w = upload(pg, ["x-icici-masked.xlsx"]); cs = mine(w, "x-icici-masked.xlsx"); st = pg.evaluate(STM, "cMain")
    ok(not w["asked"] and "a1:x-icici-masked.xlsx" in st and "HDFC" not in " ".join(c["text"] for c in cs), "ICICI ··4321 sheet naming HDFC Bank in a narration row: added to a1, nothing asked (%s; %s; %s)" % ([a[:120] for a in w["asked"]], texts(cs), st))
    ctx.close()

@part
def p10_remove_back(br):
    print("10. Remove this upload forgets the 'It is <account>' answer it taught; the way back is on the new look's Statements tab (fix round 2)")
    VT = [(40, "Date", "l"), (110, "Particulars", "l"), (330, "Vch Type", "l"), (420, "Vch No.", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    R = U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=91)
    put("axis-6666-ledger.pdf", U.pages_pdf([(["Made-up Traders", "Ledger: Axis Bank A/c No XXXXXXXX6666", "1-Oct-2026 to 31-Oct-2026"], VT,
        [[r["date"].strftime("%d-%m-%Y"), r["narr"][:24], "Payment" if r["dr"] else "Receipt", str(i + 1), U.inr(r["dr"]) if r["dr"] else "", U.inr(r["cr"]) if r["cr"] else "", U.inr(r["bal"]) + " Dr"] for i, r in enumerate(R)])]))
    ctx, pg = setup(br, look="on")
    w = upload(pg, ["axis-6666-ledger.pdf"], answer=pick("a1")); cs = mine(w, "axis-6666-ledger.pdf")
    al = pg.evaluate("() => (S.companies.cMain.bankAccounts.find(a => a.id === 'a1').aliases || []).map(x => x.bank + ':' + x.last4)")
    ok(al == ["Axis Bank:6666"] and cs and "Remove this upload" in pg.evaluate("() => [...document.querySelectorAll('[data-upsay-file=\"axis-6666-ledger.pdf\"] [data-upsay-act]')].map(b => b.innerText)"), "said 'It is ICICI Bank ··4321': remembered, and the card offers Remove this upload (%s; %s)" % (al, texts(cs)))
    btns = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-file=\"axis-6666-ledger.pdf\"] [data-upsay-act]')].map(b => b.innerText)")
    if "Remove this upload" in btns: pg.click("[data-upsay-file='axis-6666-ledger.pdf'] [data-upsay-act='%d']" % btns.index("Remove this upload"))
    pg.wait_for_timeout(2000)
    al = pg.evaluate("() => (S.companies.cMain.bankAccounts.find(a => a.id === 'a1').aliases || []).map(x => x.bank + ':' + x.last4)")
    st = pg.evaluate(STM, "cMain")
    ok(al == [] and st == ["a1:icici-sep.pdf"], "removed: its lines leave and the answer it taught is forgotten (%s; %s)" % (al, st))
    pg.evaluate("() => { S.nlBankTab = 'stmts'; render(); }"); pg.wait_for_timeout(1500)
    more = pg.evaluate("() => { const d = document.querySelector('[data-nl-stmts] [data-bank-empty-more]'); return d && d.offsetParent ? [...d.querySelectorAll('button')].map(b => b.textContent) : null; }")
    ok(more and "Restore a deleted statement" in more, "the new look's Statements tab (with the September statement in it) shows More › Restore a deleted statement (%s)" % more)
    ctx.close()

@part
def p11_own_bank(br):
    print("11. a masked statement of the client's own account is filed there unasked, as before the branch, when the account's bank was a guess or the heading names other banks too (fix round 3)")
    DC = [(40, "Date", "l"), (120, "Narration", "l"), (560, "Withdrawal", "r"), (670, "Deposit", "r"), (800, "Balance", "r")]
    rowp = lambda R: [[r["date"].strftime("%d/%m/%Y"), r["narr"][:34], U.inr(r["dr"]) if r["dr"] else "", U.inr(r["cr"]) if r["cr"] else "", U.inr(r["bal"])] for r in R]
    pdf = lambda head, seed, m=10: U.pages_pdf([(head, DC, rowp(U.stmt_rows(8, start=datetime.date(2026, m, 1), seed=seed)))])
    # (a) an account made before the branch as 'Bank of India ··5555' (base read a Central Bank heading so): the next Central Bank statement goes there
    put("cb11-nov.pdf", pdf(["CENTRAL BANK OF INDIA", "Statement of Account", "Name : Sample Works Pvt Ltd", "Account No : XXXXXXXX5555", "Branch : Made-up Nagar"], 1101, 11))
    ctx, pg = setup(br)
    pg.evaluate("() => { S.companies.cMain.bankAccounts.push({id: 'boi', bank: 'Bank of India', acct: 'XXXXXXXX5555', last4: '5555', ifsc: '', ledger: ''}); }")
    w = upload(pg, ["cb11-nov.pdf"]); st = pg.evaluate(STM, "cMain"); accs = pg.evaluate(ACC, "cMain")
    ok(not w["asked"] and "boi:cb11-nov.pdf" in st and len(accs) == 2, "an account saved before as Bank of India ··5555 takes the Central Bank ··5555 statement, nothing asked (%s; %s; %s)" % ([a[:120] for a in w["asked"]], st, accs))
    ctx.close()
    # (b) an account the branch named from a sheet's narration (a guess: HDFC Bank ··6666): the next AXIS BANK statement goes there
    R = U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=1102)
    put("ax11-oct.xlsx", U.xlsx([["Statement of Account"], ["Name", "Sample Works Pvt Ltd"], ["Account No", "XXXXXXXX6666"], ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]]
        + sum([[[r["date"].strftime("%d/%m/%Y"), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]]] + ([["", "NEFT TO HDFC BANK LTD", None, None, None]] if i == 2 else []) for i, r in enumerate(R)], [])))
    put("ax11-nov.pdf", pdf(["AXIS BANK", "Statement of Account", "Name : Sample Works Pvt Ltd", "Account No : XXXXXXXX6666"], 1103, 11))
    ctx, pg = setup(br)
    upload(pg, ["ax11-oct.xlsx"], answer=pick(None)); accs = pg.evaluate(ACC, "cMain"); new = [x.split(":")[0] for x in accs if x.split(":")[0] != "a1"]
    w = upload(pg, ["ax11-nov.pdf"]); st = pg.evaluate(STM, "cMain"); accs = pg.evaluate(ACC, "cMain")
    ok(len(new) == 1 and not w["asked"] and (new[0] + ":ax11-nov.pdf") in st and len(accs) == 2, "the account made from the sheet takes the AXIS BANK ··6666 statement, nothing asked, no second account (%s; %s; %s)" % ([a[:120] for a in w["asked"]], st, accs))
    ctx.close()
    # (c) the heading names another bank too: the DICGC line (Reserve Bank of India), South Indian Bank, an address 'Near Bank of Baroda'
    H = {"R": lambda a, i: ["IDBI BANK LTD - STATEMENT OF ACCOUNT", "Name : Sample Works Pvt Ltd", "Account No : " + a] + (["IFSC : " + i] if i else []) + ["Deposits are insured by DICGC, a wholly owned subsidiary of the Reserve Bank of India"],
         "K": lambda a, i: ["Sample Works Pvt Ltd", "Shop 4, Near Bank of Baroda, MG Road, Pune 411001", "Kotak Mahindra Bank - Statement of Account", "Account No : " + a] + (["IFSC : " + i] if i else []),
         "S": lambda a, i: ["THE SOUTH INDIAN BANK LTD", "Statement of Account", "Name : Sample Works Pvt Ltd", "Account No : " + a] + (["IFSC : " + i] if i else [])}
    CF = {"R": ("0123104000002468", "IBKL0000123", "IDBI Bank"), "K": ("4512002468", "KKBK0000721", "Kotak Mahindra Bank"), "S": ("0123053000002468", "SIBL0000123", "South Indian Bank")}
    for k, (full, ifsc, name) in CF.items():
        put(k + "11-full.pdf", pdf(H[k](full, ifsc), 1110 + ord(k), 8)); put(k + "11-masked.pdf", pdf(H[k]("XXXXXXXX2468", ""), 1120 + ord(k), 10))
        ctx, pg = setup(br)
        upload(pg, [k + "11-full.pdf"], answer=pick(None)); accs = pg.evaluate(ACC, "cMain"); own = [x.split(":")[0] for x in accs if x.endswith(":" + full)]
        w = upload(pg, [k + "11-masked.pdf"]); st = pg.evaluate(STM, "cMain")
        ok(own and not w["asked"] and (own[0] + ":" + k + "11-masked.pdf") in st, "[%s] the masked statement of the client's own account is filed there, nothing asked (%s; %s; %s)" % (k, [a[:140] for a in w["asked"]], accs, st))
        m = pg.evaluate("(l) => statementMeta(l).bank", H[k]("XXXXXXXX2468", ""))
        ok(m == name and any((":" + name + ":" + full) in x for x in accs), "[%s] the bank is read as %s, never another bank the heading mentions (%s; %s)" % (k, name, m, accs))
        ctx.close()
    # (d) the same bank in its common forms (short name, full name, IFSC) is never another bank; two sure different banks still are
    ctx, pg = setup(br)
    r = pg.evaluate("""() => [
      bankAccIs({bank: 'SBI', bankBy: 'head', last4: '1234', acct: 'XXXX1234'}, {bank: 'State Bank of India', bankBy: 'head', acct: 'XXXXXXXX1234'}, '1234', 1),
      bankAccIs({bank: 'State Bank of India', last4: '1234', acct: '30123451234', ifsc: 'SBIN0001234'}, {bank: 'SBI', bankBy: 'head', acct: 'XXXXXXXX1234'}, '1234', 1),
      bankAccIs({bank: 'Kotak Mahindra Bank', last4: '1234', acct: '4512001234', ifsc: 'KKBK0000721'}, {bank: 'Kotak Bank', bankBy: 'head', acct: 'XXXXXXXX1234'}, '1234', 1),
      bankAccIs({bank: 'BOB', bankBy: 'head', last4: '1234', acct: 'XXXX1234'}, {bank: 'Bank of Baroda', bankBy: 'ifsc', ifsc: 'BARB0MADEUP', acct: 'XXXXXXXX1234'}, '1234', 1),
      bankAccIs({bank: 'Made-up Co-op Bank', last4: '1234', acct: '1001234', ifsc: 'MCOB0000001'}, {bank: 'Bank of India', bankBy: 'head', acct: 'XXXXXXXX1234'}, '1234', 1),
      bankAccIs({bank: 'HDFC Bank', last4: '1234', acct: '50100001234', ifsc: 'HDFC0001234', bankBy: 'ifsc'}, {bank: 'Axis Bank', bankBy: 'head', acct: 'XXXXXXXX1234'}, '1234', 1),
      bankAccIs({bank: 'HDFC Bank', bankBy: 'head', last4: '1234', acct: 'XXXX1234'}, {bank: 'ICICI Bank', bankBy: 'head', acct: 'XXXXXXXX1234'}, '1234', 1)]""")
    ok(r == [True, True, True, True, True, False, False], "same bank by short name / full name / IFSC: the same account; an unlisted bank's IFSC never refuses; HDFC (IFSC or heading, made by the branch) is not Axis or ICICI (%s)" % r)
    ctx.close()
    # (e) a sure other bank of the same last 4: asked, and the question names that account first (never "has no such account")
    put("ax11-8888.pdf", U.statement_pdf("Axis Bank", "", "XXXXXXXX8888", rows=U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=1104)))
    ctx, pg = setup(br)
    pg.evaluate("() => { S.companies.cMain.bankAccounts.push({id: 'hd8', bank: 'HDFC Bank', acct: '50100099998888', last4: '8888', ifsc: 'HDFC0009999', bankBy: 'ifsc', ledger: ''}); }")
    seen = []
    def look(pg, t):
        seen.append([pg.inner_text("#confirmBox").replace("\n", " "), pg.evaluate("() => [...document.querySelectorAll('#confirmBox [data-up-pick]')].map(b => b.dataset.upPick)")])
        pg.click("#confirmBox [data-up-pick=no]")
    upload(pg, ["ax11-8888.pdf"], answer=look)
    ok(seen and "has HDFC Bank ··8888, of another bank" in seen[0][0] and "no such account" not in seen[0][0] and seen[0][1][:1] == ["hd8"], "a masked Axis ··8888 with the client's HDFC ··8888 (IFSC): asked, naming HDFC Bank ··8888 first (%s)" % (seen[:1],))
    ctx.close()
    # (f) check round 1 of fix round 3: the customer's address names another bank in a form the skips missed ('Opp to',
    # 'Nr.', 'Near to', 'Opp:', a locality named after a bank: 'Canara Bank Colony / Layout', 'State Bank of India Building')
    A = {"C": ("Indian Bank", "IDIB0000123", "4012342468", "12, Canara Bank Colony, Chennai 600001"),
         "O": ("Federal Bank", "FDRL0001234", "14320100012468", "Opp to HDFC Bank, MG Road, Kochi 682001"),
         "N": ("Yes Bank", "YESB0000123", "012345602468", "Nr. ICICI Bank, Station Road, Pune 411001"),
         "B": ("UCO Bank", "UCBA0001234", "01230100002468", "State Bank of India Building, Kolkata 700001"),
         "T": ("IndusInd Bank", "INDB0000123", "201002342468", "Near to Axis Bank ATM, Indore 452001"),
         "D": ("Federal Bank", "FDRL0004321", "14320100022468", "Nr. Bank of Baroda, Thrissur 680001"),
         "L": ("Federal Bank", "FDRL0005555", "14320100032468", "Canara Bank Layout, Bengaluru 560001"),
         "P": ("Yes Bank", "YESB0000456", "012345612468", "Opp: State Bank of India, Nashik 422001"),
         "G": ("ICICI Bank", "ICIC0001234", "123401002468", "Near to HDFC Bank, Surat 395001"),
         "Y": ("Yes Bank", "YESB0000789", "012345622468", "14, Bank of Baroda Colony, Vadodara 390001"),
         "F": ("Federal Bank", "FDRL0006666", "14320100042468", "22, Canara Bank Layout, Bengaluru 560002")}
    HA = lambda bank, addr, a, i: ["Sample Works Pvt Ltd", addr, bank + " - Statement of Account", "Account No : " + a] + (["IFSC : " + i] if i else [])
    for k, (name, ifsc, full, addr) in A.items():
        put(k + "11a-full.pdf", pdf(HA(name, addr, full, ifsc), 1130 + ord(k), 8)); put(k + "11a-masked.pdf", pdf(HA(name, addr, "XXXXXXXX2468", ""), 1140 + ord(k), 10))
        ctx, pg = setup(br)
        upload(pg, [k + "11a-full.pdf"], answer=pick(None)); accs = pg.evaluate(ACC, "cMain"); own = [x.split(":")[0] for x in accs if x.endswith(":" + full)]
        w = upload(pg, [k + "11a-masked.pdf"]); st = pg.evaluate(STM, "cMain"); accs2 = pg.evaluate(ACC, "cMain")
        ok(own and not w["asked"] and (own[0] + ":" + k + "11a-masked.pdf") in st and len(accs2) == len(accs), "[%s] address '%s': the masked %s statement is filed in the client's own account, nothing asked (%s; %s; %s)" % (k, addr, name, [a[:160] for a in w["asked"]], accs2, st))
        m = pg.evaluate("(l) => statementMeta(l).bank", HA(name, addr, "XXXXXXXX2468", ""))
        ok(m == name, "[%s] the heading's bank is %s, not the address's (%s)" % (k, name, m))
        ctx.close()
    # (f2) the heading names two banks that no skip explains: never 'sure' (bankBy guess, base's last-4 match); one bank: sure
    ctx, pg = setup(br)
    r = pg.evaluate("""() => [statementMeta(['Sample Works Pvt Ltd', 'Opposite to Bank of Baroda', 'Yes Bank - Statement of Account', 'Account No : XXXX2468']),
      statementMeta(['Sample Works Pvt Ltd', 'B/h Punjab National Bank', 'Canara Bank - Statement of Account', 'Account No : XXXX2468']),
      statementMeta(['Sample Works Pvt Ltd', '3, Punjab National Bank Chowk', 'Canara Bank - Statement of Account', 'Account No : XXXX2468']),
      statementMeta(['Sample Works Pvt Ltd', 'Bank of Baroda Staff Quarters', 'Yes Bank - Statement of Account', 'Account No : XXXX2468']),
      statementMeta(['YES BANK', 'Statement of Account', 'Account No : XXXX2468'])].map(m => m.bank + '/' + m.bankBy)""")
    ok(r == ["Yes Bank/guess", "Canara Bank/guess", "Canara Bank/guess", "Yes Bank/guess", "Yes Bank/head"], "'Opposite to' / 'B/h' / '<bank> Chowk' / 'Staff Quarters' never name the bank, the title line does; any second bank named: a guess (check round 2); one bank on its title line: sure (%s)" % r)
    ctx.close()
    # (g) the same bank, the same last 4, another account number or another branch: never called 'of another bank'
    G = [("g1", "HDFC Bank", "HDFC0005678", "50100099998888", {"id": "hg", "bank": "HDFC Bank", "acct": "50100012348888", "last4": "8888", "ifsc": "HDFC0001234"}, "another account number"),
         ("g2", "HDFC Bank", "HDFC0005678", "XXXXXXXXXX8888", {"id": "hg", "bank": "HDFC Bank", "acct": "50100012348888", "last4": "8888", "ifsc": "HDFC0001234"}, "another branch"),
         ("g3", "State Bank of India", "SBIN0002222", "XXXXXXXX8888", {"id": "hg", "bank": "State Bank of India", "acct": "XXXXXXX8888", "last4": "8888", "ifsc": "SBIN0001111"}, "another branch")]
    for k, bank, ifsc, acct, acc, why in G:
        put(k + "-8888.pdf", U.statement_pdf(bank, ifsc, acct, rows=U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=1150 + int(k[1]))))
        ctx, pg = setup(br)
        pg.evaluate("(a) => { a.ledger = ''; S.companies.cMain.bankAccounts.push(a); }", acc)
        seen = []
        def look2(pg, t):
            seen.append([pg.inner_text("#confirmBox").replace("\n", " "), pg.evaluate("() => [...document.querySelectorAll('#confirmBox [data-up-pick]')].map(b => b.dataset.upPick)")])
            pg.click("#confirmBox [data-up-pick=no]")
        upload(pg, [k + "-8888.pdf"], answer=look2)
        own = "has " + bank + " ··8888 (" + why + ")"
        ok(seen and own in seen[0][0] and "of another bank" not in seen[0][0] and seen[0][1][:1] == ["hg"], "[%s] %s ··8888 of %s: asked as '%s', never 'of another bank', that account first (%s)" % (k, bank, why, own, seen[:1]))
        ctx.close()
    # (h) a Central Bank of India / South Indian Bank ledger is named so on cards and questions (never Bank of India / Indian Bank)
    ctx, pg = setup(br)
    upload(pg, ["ax11-8888.pdf"], answer=lambda pg, t: pg.click("#confirmBox [data-up-pick=no]"))
    r = pg.evaluate("() => typeof bankNameOf0 === 'function' ? [bankNameOf0('Central Bank of India A/c 5555'), bankNameOf0('South Indian Bank CA'), bankNameOf0('HDFC Bank')] : 'not loaded'")
    ok(r == ["Central Bank of India", "South Indian Bank", "HDFC Bank"], "a ledger's bank is its longest bank name (%s)" % (r,))
    ctx.close()
    # (i) check round 1 of fix round 4: the customer's address wraps so that another bank's name stands alone on a line, the
    # statement's own bank only in its logo: never the sure bank (a guess), the client's own masked statement filed unasked as on base
    AW = {"A1": ["Statement of Account", "Name : Sample Works Pvt Ltd", "Address : Flat 4, Building 2,", "Bank of Baroda", "Apartments, Sector 5, Vashi 400703", "Account No : XXXXXXXX2468"],
          "A2": ["Account Statement", "Sample Works Pvt Ltd", "C-7, Second Floor,", "Canara Bank", "Staff Quarters, Jayanagar", "Bengaluru 560011", "Account No : XXXXXXXX2468"]}
    for k, head in AW.items():
        put(k + "11i.pdf", pdf(head, 1160 + int(k[1]), 10))
        ctx, pg = setup(br)
        pg.evaluate("() => { S.companies.cMain.bankAccounts.push({id: 'sb', bank: 'State Bank of India', acct: '30123456782468', last4: '2468', ifsc: 'SBIN0001234', bankBy: 'ifsc', ledger: 'SBI CA 2468'}); }")
        m = pg.evaluate("(l) => statementMeta(l).bankBy || ''", head)
        w = upload(pg, [k + "11i.pdf"]); st = pg.evaluate(STM, "cMain"); accs = pg.evaluate(ACC, "cMain")
        ok(m != "head" and not w["asked"] and ("sb:" + k + "11i.pdf") in st and len(accs) == 2,
           "[%s] an address bank alone on a wrapped line is no sure bank (%s): the masked statement is filed in the client's own SBI ··2468, nothing asked, no new account (%s; %s; %s)" % (k, m, [a[:170] for a in w["asked"]], accs, st))
        ctx.close()
    # (j) fix round 1 of 06-Dec: the statement's own bank only in its logo, the unlabelled customer address names another bank
    # in any form ('Behind <bank> Main Branch', 'Opp.' / '<bank>' on the next line, '<bank>' alone after a line with no comma,
    # 'C/o' / '<bank>'): the heading's bank is sure only on the heading's first line, so the client's own masked statement is
    # filed in its own account unasked, as on base, and never sent to another client that has the address bank's ··2468
    OWN = {"sb": "{id: 'sb', bank: 'State Bank of India', acct: '30123456782468', last4: '2468', ifsc: 'SBIN0001234', bankBy: 'ifsc', ledger: 'SBI CA 2468'}",
           "hd": "{id: 'hd', bank: 'HDFC Bank', acct: '50100012342468', last4: '2468', ifsc: 'HDFC0001234', bankBy: 'ifsc', ledger: 'HDFC CA 2468'}"}
    SW = ["Statement of account", "Sample Works Pvt Ltd"]
    AJ = {"B1": ("hd", SW + ["Behind State Bank of India Main Branch", "Pune 411001"], ""),
          "B2": ("hd", SW + ["Shop 4, Opp.", "Canara Bank", "Pune 411001"], ""),
          "B3": ("hd", SW + ["Plot 4", "Union Bank of India", "Pune 411001"], ""),
          "B1X": ("hd", SW + ["Behind State Bank of India Main Branch", "Pune 411001"], "{id: 'ox2', bank: 'State Bank of India', acct: 'XXXXXXXX2468', last4: '2468', ifsc: 'SBIN0009999', bankBy: 'ifsc', ledger: ''}"),
          "P1": ("sb", ["MADE-UP TRADERS", "Shop 4, Station Road, Opp.", "Bank of Baroda", "Pune 411001"], ""),
          "P2": ("sb", ["MADE-UP TRADERS", "Plot 7, Lane 3, Near", "HDFC Bank Viman Nagar Branch"], ""),
          "P3": ("sb", ["MADE-UP TRADERS", "Gala 3, Behind", "Axis Bank Ltd"], ""),
          "P4": ("sb", ["MADE-UP TRADERS", "Flat 9 Above", "Canara Bank"], ""),
          "P5": ("sb", ["MADE-UP TRADERS", "Shop 4 Ground Floor", "Bank of Baroda", "Station Road Pune 411001"], ""),
          "P6": ("sb", ["MADE-UP TRADERS", "Flat 2 Sai Kripa", "Union Bank of India", "Staff Quarters, Pune"], ""),
          "P8": ("sb", ["MADE-UP TRADERS", "C/o", "Kotak Mahindra Bank Ltd"], ""),
          "P1X": ("sb", ["MADE-UP TRADERS", "Shop 4, Station Road, Opp.", "Bank of Baroda", "Pune 411001"], "{id: 'ox2', bank: 'Bank of Baroda', acct: 'XXXXXXXX2468', last4: '2468', ifsc: 'BARB0001234', bankBy: 'ifsc', ledger: ''}"),
          # (check round 1 of fix round 1 of 06-Dec) the heading's FIRST line is the home-branch line naming another bank as a landmark
          "G1": ("sb", ["Branch : FC Road Opp. Bank of Baroda", "MADE-UP TRADERS", "Shop 4, Station Road", "Pune 411001", "Statement of Account"], ""),
          "G3": ("sb", ["Home Branch : Camp Behind Bank of Baroda", "MADE-UP TRADERS", "Shop 4, Station Road", "Pune 411001", "Statement of Account"], ""),
          "G5": ("sb", ["Branch: Deccan Gymkhana - Opp. Bank of Baroda", "MADE-UP TRADERS", "Shop 4, Station Road", "Pune 411001", "Statement of Account"], ""),
          "G6": ("sb", ["Behind Bank of Baroda Main Branch", "MADE-UP TRADERS", "Pune 411001", "Statement of Account"], ""),
          "G7": ("hd", ["Branch : Opp. Canara Bank Main Branch", "MADE-UP TRADERS", "Pune 411001", "Statement of Account"], ""),
          "G1X": ("sb", ["Branch : FC Road Opp. Bank of Baroda", "MADE-UP TRADERS", "Shop 4, Station Road", "Pune 411001", "Statement of Account"], "{id: 'ob', bank: 'Bank of Baroda', acct: 'XXXXXXXX2468', last4: '2468', ifsc: 'BARB0001234', bankBy: 'ifsc', ledger: ''}")}
    for i, (k, (own, head, oth)) in enumerate(AJ.items()):
        head = head + ["Account No : XXXXXXXX2468"]
        put(k + "11j.pdf", pdf(head, 1170 + i, 10))
        ctx, pg = setup(br)
        pg.evaluate("() => { S.companies.cMain.bankAccounts.push(%s); %s }" % (OWN[own], ("S.companies.cOther.bankAccounts.push(%s);" % oth) if oth else ""))
        m = pg.evaluate("(l) => statementMeta(l).bankBy || ''", head)
        w = upload(pg, [k + "11j.pdf"]); st = pg.evaluate(STM, "cMain"); accs = pg.evaluate(ACC, "cMain"); cs = mine(w, k + "11j.pdf")
        so = pg.evaluate(STM, "cOther")
        ok(m != "head" and not w["asked"] and (own + ":" + k + "11j.pdf") in st and len(accs) == 2 and not any(c["kind"] == "other" for c in cs) and not any(k + "11j" in x for x in so),
           "[%s] logo-only masked statement, address bank in the heading (%s): filed in the client's own %s ··2468, nothing asked, no new account, no other-client card (%s; %s; %s; %s)" % (k, m, own, [a[:170] for a in w["asked"]], accs, st, texts(cs)))
        ctx.close()
    # (k) a bank title after a line ending with a comma ('Dear Customer,', a period line) is named as on base, never 'Bank'
    ctx, pg = setup(br)
    r = pg.evaluate("""() => [statementMeta(['Dear Customer,', 'STATE BANK OF INDIA', 'Account Statement', 'Account No : 30123456782468']).bank,
      statementMeta(['Statement for the period 01-10-2026 to 15-10-2026,', 'HDFC BANK LTD', 'Account No : 50100012342468']).bank,
      statementMeta(['HDFC BANK LTD', 'Statement of Account', 'Account No : XXXX2468']).bankBy,
      statementMeta(['Statement of Account', 'HDFC BANK LTD', 'Account No : XXXX2468']).bankBy]""")
    ok(r == ["State Bank of India", "HDFC Bank", "head", "guess"], "a title after 'Dear Customer,' or a period line ending in a comma is named; the heading's bank is sure only on its first line (%s)" % r)
    ctx.close()
    # (k2, check round 1 of fix round 1 of 06-Dec) the client's own masked sheet under 'Dear Customer,' / 'HDFC BANK LTD' whose
    # wrapped narration (a row with no date) names another bank with its IFSC: HDFC Bank as on base, filed in the own account unasked
    ctx, pg = setup(br)
    own = "{bank: 'HDFC Bank', ifsc: 'HDFC0001234', bankBy: 'ifsc', acct: '50100012342468', last4: '2468'}"
    r = pg.evaluate("""() => [[['Dear Customer,', 'HDFC BANK LTD', 'Account Statement', 'Account No: XXXXXXXX2468'], ['NEFT TO STATE BANK OF INDIA SBIN0004321 MADE-UP SUPPLIER']],
      [['Statement for the period 01-10-2026 to 15-10-2026,', 'HDFC BANK LTD', 'Account No: XXXXXXXX2468'], ['RTGS AXIS BANK UTIB0000123 MADE-UP VENDOR']],
      [['Dear Customer,', 'HDFC BANK LTD', 'Account No: XXXXXXXX2468'], ['NEFT TO SBI IFSC: SBIN0004321 MADE-UP SUPPLIER']]]
      .map(([h, t]) => { const m = statementMeta(h, t); return m.bank + '/' + (m.ifsc || '') + '/' + bankAccIs(%s, m, '2468', 1); })""" % own)
    # (fix round 2 of 06-Dec: a labelled IFSC under the table is read as before the branch when the heading's bank is not sure,
    # so the third, 'IFSC: SBIN...' in a narration under a comma-wrapped title, is the IFSC's bank again, as on base; part 16)
    ok(r == ["HDFC Bank//true"] * 2 + ["State Bank of India/SBIN0004321/false"], "a fallback-named heading keeps its bank against a narration's other bank and its unlabelled IFSC; a labelled IFSC under the table is read as before the branch (%s)" % (r,))
    ctx.close()
    for k, (pre, narr) in {"T1": (["Dear Customer,"], "NEFT TO STATE BANK OF INDIA SBIN0004321 MADE-UP SUPPLIER"),
                           "T2": (["Statement for the period 01-10-2026 to 15-10-2026,"], "RTGS AXIS BANK UTIB0000123 MADE-UP VENDOR")}.items():
        put(k + "11k-full.pdf", pdf(["HDFC BANK LTD", "Statement of account", "Name : Sample Works Pvt Ltd", "Account No : 50100012342468", "IFSC : HDFC0001234"], 1900 + ord(k[1]), 8))
        R = U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=1950 + ord(k[1]))
        put(k + "11k-masked.xlsx", U.xlsx([[x] for x in pre] + [["HDFC BANK LTD"], ["Account No", "XXXXXXXX2468"], ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]]
            + sum([[[r["date"].strftime("%d/%m/%Y"), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]]] + ([["", narr, None, None, None]] if i == 2 else []) for i, r in enumerate(R)], [])))
        ctx, pg = setup(br)
        upload(pg, [k + "11k-full.pdf"], answer=pick(None)); a1 = pg.evaluate(ACC, "cMain")
        w = upload(pg, [k + "11k-masked.xlsx"]); st = pg.evaluate(STM, "cMain"); a2 = pg.evaluate(ACC, "cMain")
        hd = [x.split(":")[0] for x in a1 if ":HDFC Bank:" in x]
        ok(not w["asked"] and a1 == a2 and hd and (hd[0] + ":" + k + "11k-masked.xlsx") in st,
           "[%s] the client's own masked HDFC sheet whose narration names another bank and its IFSC is filed in its HDFC ··2468, nothing asked, no new account (%s; %s; %s)" % (k, [a[:170] for a in w["asked"]], a2, st))
        ctx.close()

@part
def p12_lows(br):
    print("12. fix round 3, small ones: a savings statement with a lone 'Term Deposit Receipt' line gets no remove line; 'Add it to <client>' is said once")
    DC = [(40, "Date", "l"), (120, "Narration", "l"), (560, "Withdrawal", "r"), (670, "Deposit", "r"), (800, "Balance", "r")]
    R = U.stmt_rows(12, start=datetime.date(2026, 10, 1), seed=1201)
    put("sb12-term-line.pdf", U.pages_pdf([(["Sample Private Bank Ltd", "Savings Account", "Account No : 000401004321", "Term Deposit Receipt", "available on request"],
        [(40, "Txn Date", "l"), (120, "Description", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")],
        [[r["date"].strftime("%d/%m/%Y"), r["narr"], U.inr(r["dr"]) if r["dr"] else "", U.inr(r["cr"]) if r["cr"] else "", U.inr(r["bal"])] for r in R])]))
    ctx, pg = setup(br)
    w = upload(pg, ["sb12-term-line.pdf"], answer=pick("a1")); cs = mine(w, "sb12-term-line.pdf"); n = pg.evaluate(LINES, "sb12-term-line.pdf")
    ok(n > 0 and cs and RM not in " ".join(c["text"] for c in cs), "a savings statement with 12 running-balance lines and a 'Term Deposit Receipt' line: added, no 'If this is not a bank statement' line (%d; %s)" % (n, texts(cs)))
    ctx.close()
    put("axis-7777-once.pdf", U.statement_pdf("Axis Bank", "UTIB0007777", "917020047777", rows=U.stmt_rows(8, start=datetime.date(2026, 11, 1), seed=1202)))
    ctx, pg = setup(br); pg.evaluate(TOASTS)
    upload(pg, ["axis-7777-once.pdf"]); press(pg, "axis-7777-once.pdf"); pg.wait_for_timeout(4000)
    t = [x for x in pg.evaluate("() => window.__t || []") if "axis-7777-once.pdf" in x]
    cs = [c for c in pg.evaluate(CARDS) if c["file"] == "axis-7777-once.pdf"]
    ok(pg.evaluate(STM, "cOther") == ["ox:axis-7777-once.pdf"] and any("Added to Made-up Other Traders" in c["text"] for c in cs) and not t, "filed under Made-up Other Traders from its card: said on the card only, no toast as well (%s; %s)" % (texts(cs), t))
    ctx.close()

@part
def p13_heading_bank(br):
    print("13. check round 2 of fix round 3: an address's bank never refuses the client's own masked statement; the title line names the bank")
    DC = [(40, "Date", "l"), (120, "Narration", "l"), (560, "Withdrawal", "r"), (670, "Deposit", "r"), (800, "Balance", "r")]
    rowp = lambda R: [[r["date"].strftime("%d/%m/%Y"), r["narr"][:34], U.inr(r["dr"]) if r["dr"] else "", U.inr(r["cr"]) if r["cr"] else "", U.inr(r["bal"])] for r in R]
    pdf = lambda head, seed, m=10: U.pages_pdf([(head, DC, rowp(U.stmt_rows(8, start=datetime.date(2026, m, 1), seed=seed)))])
    N = "Name : Sample Works Pvt Ltd"
    # (a) the reviewers' headings (made-up): the full number with its IFSC first (the account is made), then the same heading masked
    C = {"S": (["SBI - Account Statement", N, "12, Canara Bank Staff Colony", "Bengaluru 560001"], "30123456782468", "SBIN0001234"),
         "H": (["Account Statement", N, "Flat 3, Indian Bank Staff Colony", "Chennai 600040"], "50100012342468", "HDFC0001234"),
         "K": (["Kotak Bank - Statement", N, "B-4, Union Bank of India Employees CHS", "Mumbai 400001"], "1234562468", "KKBK0000123"),
         "S1": (["SBI - Statement of Account", N, "Address : Shop 4, In front of HDFC Bank, Station Road", "Pune 411001"], "30123456782468", "SBIN0001234"),
         "S2": (["Statement of Account", N, "Address : Plot 7, Besides Axis Bank, MG Road", "Nashik 422001"], "30123456782468", "SBIN0001234"),
         "S3": (["Account Statement", "Sample Works Pvt Ltd", "Gala 3, Adj. Bank of Baroda, Link Road", "Thane 400601"], "30123456782468", "SBIN0001234"),
         "S4": (["SBI Account Statement", "Sample Works Pvt Ltd", "Near by HDFC Bank, Civil Lines", "Nagpur 440001"], "30123456782468", "SBIN0001234"),
         "S5": (["Statement of Account", "Sample Works Pvt Ltd", "B-12, Bank of Baroda Apartments, Sector 5", "Vashi 400703"], "30123456782468", "SBIN0001234"),
         "S7": (["STATE BANK OF INDIA, NAGAR ROAD BRANCH", "Sample Works Pvt Ltd", "Plot 7, In front of HDFC Bank, Viman Nagar", "Pune 411014"], "30123456782468", "SBIN0001234"),
         "W2": (["STATE BANK OF INDIA", "Lane 3, Civil Lines Branch", N, "Address : 4 Bank of Baroda Apartments, Civil Lines"], "12345678902468", "SBIN0001234"),
         "W3": (["STATE BANK OF INDIA", "Road No 12, Banjara Hills Branch", N, "Sweep linked to : Kotak Mahindra Bank"], "12345678902468", "SBIN0001234"),
         "W4": (["Canara Bank", "Circle Office, Mangaluru", N, "Address : 5, Union Bank of India staff quarters"], "1234101002468", "CNRB0001234")}
    only = os.environ.get("UPSAY7_13")
    for k, (head, full, ifsc) in C.items():
        if only and k not in only.split(","): continue
        put(k + "13-full.pdf", pdf(head + ["Account No : " + full, "IFSC : " + ifsc], 1300 + len(k) * 7 + ord(k[0]), 8))
        put(k + "13-masked.pdf", pdf(head + ["Account No : XXXXXXXX2468"], 1340 + len(k) * 7 + ord(k[0]), 10))
        ctx, pg = setup(br)
        upload(pg, [k + "13-full.pdf"], answer=pick(None)); accs = pg.evaluate(ACC, "cMain"); own = [x.split(":")[0] for x in accs if x.endswith(":" + full)]
        w = upload(pg, [k + "13-masked.pdf"]); st = pg.evaluate(STM, "cMain"); accs2 = pg.evaluate(ACC, "cMain")
        ok(own and not w["asked"] and (own[0] + ":" + k + "13-masked.pdf") in st and len(accs2) == len(accs),
           "[%s] the masked statement of the client's own account is filed there, nothing asked, no new account (%s; %s; %s)" % (k, [a[:170] for a in w["asked"]], accs2, st))
        ctx.close()
    # (b) S1 with another client's HDFC ··2468: still the client's own SBI account, never the other client's card
    put("S1X13-masked.pdf", pdf(C["S1"][0] + ["Account No : XXXXXXXX2468"], 1391, 10))
    ctx, pg = setup(br)
    upload(pg, ["S113-full.pdf"], answer=pick(None)); own = [x.split(":")[0] for x in pg.evaluate(ACC, "cMain") if x.endswith(":30123456782468")]
    pg.evaluate("() => { S.companies.cOther.bankAccounts.push({id: 'oh', bank: 'HDFC Bank', acct: '50100099992468', last4: '2468', ifsc: 'HDFC0001234', bankBy: 'ifsc', ledger: 'HDFC Bank'}); }")
    w = upload(pg, ["S1X13-masked.pdf"]); cs = mine(w, "S1X13-masked.pdf"); st = pg.evaluate(STM, "cMain")
    ok(own and (own[0] + ":S1X13-masked.pdf") in st and not w["asked"] and not any(c["kind"] == "other" for c in cs) and "Made-up Other Traders" not in " ".join(c["text"] for c in cs),
       "[S1X] another client's HDFC ··2468: the client's own masked SBI statement is filed in its own account, no other-client card (%s; %s)" % (texts(cs), st))
    ctx.close()
    # (c) a sure other bank (the title says HDFC BANK) while another client's ··2468 matches only by its last four: asked here, this client's account first
    put("hd13-masked.pdf", pdf(["HDFC BANK LTD", "Statement of Account", N, "Account No : XXXXXXXX2468"], 1392, 10))
    ctx, pg = setup(br)
    upload(pg, ["S113-full.pdf"], answer=pick(None)); own = [x.split(":")[0] for x in pg.evaluate(ACC, "cMain") if x.endswith(":30123456782468")]
    pg.evaluate("() => { S.companies.cOther.bankAccounts.push({id: 'oh', bank: 'HDFC Bank', acct: 'XXXXXXXX2468', last4: '2468', ifsc: '', ledger: 'HDFC Bank'}); }")
    seen = []
    def look(pg, t):
        seen.append([pg.inner_text("#confirmBox").replace("\n", " "), pg.evaluate("() => [...document.querySelectorAll('#confirmBox [data-up-pick]')].map(b => b.dataset.upPick)")])
        pg.click("#confirmBox [data-up-pick=no]")
    w = upload(pg, ["hd13-masked.pdf"], answer=look); cs = mine(w, "hd13-masked.pdf")
    ok(own and seen and "of another bank" in seen[0][0] and seen[0][1][:1] == own[:1] and not any(c["kind"] == "other" for c in cs),
       "[c] a masked HDFC BANK statement, the client's SBI ··2468 and another client's HDFC ··2468 known by its last four only: asked here, SBI ··2468 first, no other-client card (%s; %s)" % (seen[:1], texts(cs)))
    ctx.close()
    # (d) an account made before the branch (no bankBy) whose IFSC base read from a narration: the next masked AXIS sheet goes there
    ctx, pg = setup(br)
    r = pg.evaluate("""() => { const m = statementMeta(['AXIS BANK', 'Statement of Account', 'Name : Sample Works Pvt Ltd', 'Account No : XXXXXXXX6666'], ['NEFT/MADE UP BUYER']);
      return [m.bank + '/' + m.bankBy, bankAccIs({bank: 'HDFC Bank', acct: 'XXXXXXXX6666', last4: '6666', ifsc: 'HDFC0001234'}, m, '6666', 1),
        bankAccIs({bank: 'HDFC Bank', acct: 'XXXXXXXX6666', last4: '6666', ifsc: 'HDFC0001234', bankBy: 'ifsc'}, m, '6666', 1)]; }""")
    ok(r == ["Axis Bank/head", True, False], "an account saved before the branch with an IFSC (maybe a narration's) takes the next masked Axis statement as on base; one the branch made from its IFSC does not (%s)" % (r,))
    put("ax13-6666.pdf", pdf(["AXIS BANK", "Statement of Account", N, "Account No : XXXXXXXX6666"], 1393, 11))
    pg.evaluate("() => { S.companies.cMain.bankAccounts.push({id: 'up6', bank: 'HDFC Bank', acct: 'XXXXXXXX6666', last4: '6666', ifsc: 'HDFC0001234', ledger: ''}); }")
    w = upload(pg, ["ax13-6666.pdf"]); st = pg.evaluate(STM, "cMain")
    ok(not w["asked"] and "up6:ax13-6666.pdf" in st, "the masked Axis ··6666 statement is filed in the account saved before the branch, nothing asked, as on base (%s; %s)" % ([a[:150] for a in w["asked"]], st))
    ctx.close()
    # (e) the title line's bank: kept when the next line starts with Road / Lane / Cross / Circle / Street / Quarters (as on base), named
    # from a short title ('SBI - Account Statement'); a second bank anywhere makes it a guess
    ctx, pg = setup(br)
    H = [["STATE BANK OF INDIA", "Road No 12, Banjara Hills Branch", N], ["STATE BANK OF INDIA", "Cross Road Branch, Kolkata"], ["STATE BANK OF INDIA", "Lane 4, Koregaon Park, Pune"],
         ["Canara Bank", "Circle Office Mangaluru"], ["Punjab National Bank, Road No 3, Banjara Hills"], ["Kotak Mahindra Bank Square One Mall Branch"],
         ["State Bank of India", "Street 5, Bhilai"], ["STATE BANK OF INDIA", "Quarters Road branch"], ["STATE BANK OF INDIA, NAGAR ROAD BRANCH", "Plot 7, In front of HDFC Bank, Viman Nagar", "Pune 411014"],
         ["SBI - Account Statement", N, "12, Canara Bank Staff Colony", "Bengaluru 560001"], ["Account Statement", N, "Flat 3, Indian Bank Staff Colony", "Chennai 600040"]]
    r = pg.evaluate("(H) => H.map(h => { const m = statementMeta(h.concat(['Account No : XXXXXXXX2468'])); return (m.bank || '') + '/' + (m.bankBy || ''); })", H)
    want = ["State Bank of India/head", "State Bank of India/head", "State Bank of India/head", "Canara Bank/head", "Punjab National Bank/guess", "Kotak Mahindra Bank/head",
            "State Bank of India/head", "State Bank of India/head", "State Bank of India/guess", "State Bank of India/guess", "/"]
    ok(r == want, "the title line names the bank (never dropped for a Road / Lane line under it); an address bank never does; a second bank makes it a guess (%s)" % ([(a, b) for a, b in zip(r, want) if a != b] or r,))
    ctx.close()
    # (f) check round 1 of fix round 4: this client's own account matched by its last four only (saved before the branch, no
    # bankBy, or a guess) comes before another client's account of the same bank and last four that the branch made: the
    # client's own masked statement is filed in its own account unasked, as on base, never sent to the other client
    OWN = {"full": {"id": "sb", "bank": "State Bank of India", "acct": "30123456782468", "last4": "2468"},
           "masked": {"id": "sb", "bank": "State Bank of India", "acct": "XXXXXXXX2468", "last4": "2468"},
           "ifsc": {"id": "sb", "bank": "State Bank of India", "acct": "30012342468", "last4": "2468", "ifsc": "SBIN0001234"},
           "guess": {"id": "sb", "bank": "State Bank of India", "acct": "XXXXXXXX2468", "last4": "2468", "bankBy": "guess"}}
    OTH = {"ifsc": {"id": "os", "bank": "State Bank of India", "acct": "30999999992468", "last4": "2468", "ifsc": "SBIN0009999", "bankBy": "ifsc"},
           "same": {"id": "os", "bank": "State Bank of India", "acct": "30999999992468", "last4": "2468", "ifsc": "SBIN0001234", "bankBy": "ifsc"},
           "pre": {"id": "os", "bank": "State Bank of India", "acct": "30999999992468", "last4": "2468", "ifsc": "SBIN0001234"},
           "head": {"id": "os", "bank": "State Bank of India", "acct": "XXXXXXXX2468", "last4": "2468", "bankBy": "head"}}
    XC = [("X1", "", "full", "ifsc"), ("X2", "", "masked", "head"), ("X3", "SBIN0001234", "full", "same"), ("X4", "", "full", "head"),
          ("C2", "SBIN0001234", "masked", "same"), ("C3", "", "guess", "head"), ("C5", "", "masked", "pre"), ("W1", "", "ifsc", "ifsc"), ("W2", "", "guess", "ifsc")]
    for k, ifsc, own, oth in XC:
        if only and k not in only.split(","): continue
        put(k + "13x.pdf", pdf(["STATE BANK OF INDIA", "Statement of Account", N, "Account No : XXXXXXXX2468"] + (["IFSC : " + ifsc] if ifsc else []), 1400 + int(k[1]) + ord(k[0]), 10))
        ctx, pg = setup(br)
        pg.evaluate("([a, b]) => { S.companies.cMain.bankAccounts.push(Object.assign({ledger: 'SBI CA 2468'}, a)); S.companies.cOther.bankAccounts.push(Object.assign({ledger: 'SBI'}, b)); }", [OWN[own], OTH[oth]])
        w = upload(pg, [k + "13x.pdf"]); cs = mine(w, k + "13x.pdf"); st = pg.evaluate(STM, "cMain")
        so = pg.evaluate("async () => ((await BankDB.get('stmts:cOther')) || []).map(s => s.acctId + ':' + s.fileName)")
        ok(("sb:" + k + "13x.pdf") in st and not so and not w["asked"] and not any(c["kind"] == "other" for c in cs) and "Made-up Other Traders" not in " ".join(c["text"] for c in cs),
           "[%s] own %s account, other client's %s account: the masked SBI ··2468 is filed in the client's own account, nothing asked, no other-client card (%s; %s; %s)" % (k, own, oth, texts(cs), st, so))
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

@part
def p15_coop_ifsc(br):
    print("15. an IBKL IFSC under a co-operative bank's own title is not named IDBI Bank")
    ctx, pg = setup(br)
    r = pg.evaluate("""() => [['SAMPLE URBAN CO-OPERATIVE BANK LTD - Statement of Account', 'Name : Sample Works Pvt Ltd', 'Account No : 001234567892468', 'IFSC : IBKL0123SUC'],
      ['IDBI BANK LTD - STATEMENT OF ACCOUNT', 'Account No : 0123104000002468', 'IFSC : IBKL0000123'], ['Statement of Account', 'Account No : 0123104000002468', 'IFSC : IBKL0000123']].map(h => statementMeta(h).bank)""")
    ok(r == ["SAMPLE URBAN CO-OPERATIVE BANK LTD", "IDBI Bank", "IDBI Bank"], "a co-op title with an IBKL IFSC keeps its own name; IDBI's heading, or none, is IDBI Bank as on base (%s)" % (r,))
    # (check round 1 of fix round 4) an account type or a label with 'Bank' in it is no co-operative bank's title
    r = pg.evaluate("""() => [['Account Statement', 'Account Type : Savings Bank', 'IFSC Code : IBKL0000123'], ['Bank Account Statement', 'IFSC Code : IBKL0000123'],
      ['Statement of Account', 'Bank Branch : Andheri East', 'IFSC Code : IBKL0001234'], ['Customer Name : Sample Works Pvt Ltd', 'Bank : Andheri Branch', 'IFSC: IBKL0001234'],
      ['Savings Bank Account', 'IFSC : IBKL0000123'], ['The Sample Nagrik Sahakari Bank Ltd', 'IFSC: IBKL0SNSB01'], ['Made-up Gramin Bank', 'IFSC: IBKL0MGB001']]
      .map(h => statementMeta(h.concat(['Account No : XXXXXXXX2468'])).bank)""")
    ok(r == ["IDBI Bank"] * 5 + ["The Sample Nagrik Sahakari Bank Ltd", "Made-up Gramin Bank"], "'Savings Bank', 'Bank Account', 'Bank Branch :', 'Bank :' are no bank's name: IDBI Bank; a co-op / sahakari / gramin title keeps its name (%s)" % (r,))
    # a bank's title under a line that ends in an address word ('below', 'near', 'Above') keeps its name, as on base
    r = pg.evaluate("""() => [['Your account details are given below', 'STATE BANK OF INDIA', 'Statement of Account'], ['Sample Works Pvt Ltd, 4 Main Road, near', 'HDFC BANK LTD', 'Statement of Account'],
      ['12, Sample Road, Above', 'State Bank of India', 'Statement of Account']].map(h => statementMeta(h.concat(['Account No : XXXXXXXX2468'])).bank)""")
    ok(r == ["State Bank of India", "HDFC Bank", "State Bank of India"], "a bank's title under a line ending 'below' / 'near' / 'Above' is named, as on base (%s)" % (r,))
    ctx.close()

@part
def p16_unsure_as_base(br):
    print("16. fix round 2 of 06-Dec: when the heading's bank is not sure (an address or landmark names another bank, a wrapped address line), the bank and the IFSC are read exactly as before the branch")
    # (a) the function: the reviewers' sheets (heading, rows with no date under the headings). Own: State Bank of India ··2468, SBIN0001234
    own = "{bank: 'State Bank of India', ifsc: 'SBIN0001234', bankBy: 'ifsc', acct: '30012342468', last4: '2468'}"
    SA, SW, M = "Statement of Account", "Sample Works Pvt Ltd", "Account No XXXXXXXX2468"
    Q = {"Q1": ([SA, SW, "Shop 4, Station Road, Near Bank of Baroda", "Pune 411001"], ["NEFT/CNRB0004321/CANARA BANK/MADE-UP SUPPLIER"]),
         "Q6": ([SA, SW, "Near Bank of Baroda ATM", "Pune 411001"], ["NEFT/CNRB0004321/CANARA BANK/MADE-UP SUPPLIER"]),
         "Q7": ([SA, SW, "Behind Bank of Baroda, Camp", "Pune 411001"], ["NEFT UNION BANK OF INDIA UBIN0531234 MADE-UP VENDOR"]),
         "Q3": ([SA, SW, "Flat 4, Sai Kripa,", "Bank of Baroda", "Pune 411001"], ["NEFT BARB0004321 MADE-UP SUPPLIER", "IFSC : SBIN0001234"]),
         "Q4": ([SA, SW, "Flat 4, Sai Kripa,", "Bank of Baroda", "Pune 411001"], ["IFSC : SBIN0001234"]),
         "Q5": ([SA, SW, "Shop 4 Ground Floor", "Bank of Baroda", "Pune 411001"], ["IFSC Code : SBIN0001234"]),
         "Q8": ([SA, SW, "C/o Bank of Baroda", "Pune 411001"], ["IFSC Code : SBIN0001234"])}
    ctx, pg = setup(br)
    r = pg.evaluate("""(Q) => Object.keys(Q).map(k => { const m = statementMeta(Q[k][0].concat(['%s']), Q[k][1]); return k + ':' + (m.ifsc || '-') + ':' + m.bankBy + ':' + bankAccIs(%s, m, '2468', 1); })""" % (M, own), Q)
    ok(r == ["Q1:-:guess:true", "Q6:-:guess:true", "Q7:-:guess:true", "Q3:SBIN0001234:guess:true", "Q4:SBIN0001234:guess:true", "Q5:SBIN0001234:guess:true", "Q8:SBIN0001234:guess:true"],
       "a landmark or wrapped-address bank in the heading: a narration's bank and its IFSC never name the statement, the labelled IFSC under the table is read, as before the branch (%s)" % (r,))
    # a sure heading (its bank's title on the first line) keeps its bank against a narration's labelled IFSC
    r = pg.evaluate("""() => { const m = statementMeta(['HDFC BANK LTD', 'Statement of Account', 'Account No: XXXXXXXX2468'], ['NEFT TO SBI IFSC: SBIN0004321 MADE-UP SUPPLIER']); return m.bank + '/' + (m.ifsc || '') + '/' + m.bankBy; }""")
    ok(r == "HDFC Bank//head", "a title on the heading's first line keeps its bank against a narration's labelled IFSC (%s)" % r)
    ctx.close()
    # (b) uploads: the client's own masked sheet is filed in its own account, nothing asked, never offered to another client
    OWNSB = "{id: 'sb', bank: 'State Bank of India', acct: '30012342468', last4: '2468', ifsc: 'SBIN0001234', ledger: 'SBI CA 2468', bankBy: 'ifsc'}"
    OC = "{id: 'oc', bank: 'Canara Bank', acct: 'XXXXXXXX2468', last4: '2468', ifsc: 'CNRB0004321', bankBy: 'ifsc', ledger: ''}"
    def sheet(name, head, narr, acct, seed):
        R = U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=seed); rows = []
        for j, x in enumerate(R):
            rows.append([x["date"].strftime("%d/%m/%Y"), x["narr"], x["dr"] or None, x["cr"] or None, x["bal"]])
            if j == 2 and narr and not narr[0].startswith("IFSC"): rows.append(["", narr[0], None, None, None])
        rows += [[x] for x in narr if x.startswith("IFSC")]
        put(name, U.xlsx([[x] for x in head] + [["Account No", acct], ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]] + rows))
    only = os.environ.get("UPSAY7_16")
    for i, (k, oth) in enumerate([("Q1", ""), ("Q7", ""), ("Q3", ""), ("Q4", ""), ("Q1", OC)]):
        n = k + ("X" if oth else "") + "16.xlsx"
        if only and n[:-7] not in only.split(","): continue
        sheet(n, Q[k][0], Q[k][1], "XXXXXXXX2468", 1600 + i)
        ctx, pg = setup(br)
        pg.evaluate("() => { S.companies.cMain.bankAccounts.push(%s); %s }" % (OWNSB, ("S.companies.cOther.bankAccounts.push(%s);" % oth) if oth else ""))
        w = upload(pg, [n]); st = pg.evaluate(STM, "cMain"); so = pg.evaluate(STM, "cOther"); accs = pg.evaluate(ACC, "cMain"); cs = mine(w, n)
        ok(not w["asked"] and ("sb:" + n) in st and not so and len(accs) == 2 and not any(c["kind"] == "other" for c in cs),
           "[%s] the client's own masked SBI sheet is filed in its SBI ··2468, nothing asked, no new account, no other-client card (%s; %s; %s; %s)" % (n, [a[:170] for a in w["asked"]], accs, st, texts(cs)))
        ctx.close()
    # (c) a full-number sheet, the address wrapped onto a line naming another bank, the labelled IFSC under the table: the new account is the IFSC's bank
    if not only:
        sheet("F16-full.xlsx", [SW, "Flat 4, Building 2,", "Bank of Baroda", "Pune 411001"], ["IFSC Code : SBIN0001234"], "30123456782468", 1650)
        ctx, pg = setup(br)
        upload(pg, ["F16-full.xlsx"], answer=pick(None))
        a = pg.evaluate("(cid) => (S.companies[cid].bankAccounts || []).map(a => a.bank + ':' + a.acct + ':' + (a.ifsc || '-'))", "cMain")
        ok("State Bank of India:30123456782468:SBIN0001234" in a and not any("Baroda" in x for x in a), "a labelled IFSC under the table names the new account's bank, not the address line's bank (%s)" % a)
        ctx.close()
    # (d) check round 1 of fix round 2 of 06-Dec, the function: an IFSC read while the heading's bank is not sure (from a row
    # under the headings: a narration's) names the statement as before the branch but is a guess, never a sure bank; a
    # labelled IFSC in the heading itself is sure. An own account that is sure by its heading and has no IFSC is matched
    # by its last four digits, as before the branch
    HD = "{bank: 'HDFC Bank', acct: '50100012342468', last4: '2468', ifsc: '', bankBy: 'head'}"
    SBH = "{bank: 'State Bank of India', acct: 'XXXXXXXX2468', last4: '2468', ifsc: '', bankBy: 'head'}"
    SBF = "{bank: 'State Bank of India', acct: '30123456782468', last4: '2468', ifsc: '', bankBy: 'head'}"
    N1, N2, N3 = "NEFT HDFC BANK HDFC0001234 MADE-UP SUPPLIER", "NEFT IFSC: HDFC0009999 MADE-UP SUPPLIER", "NEFT-HDFC0001234-MADE-UP SUPPLIER-HDFC BANK LTD"
    TWO = {"A": (SBF, [SA, "STATE BANK OF INDIA", SW], "NEFT TO MADE-UP TRADERS HDFC BANK HDFC0009999"),
           "B": (SBF, [SA, SW], "NEFT AXIS BANK UTIB0009999 MADE-UP TRADERS"),
           "C": (SBF, ["Dear Customer,", "STATE BANK OF INDIA"], "NEFT MADE-UP TRADERS IFSC: PUNB0099990"),
           "H1": (HD, ["Dear Customer,", "HDFC BANK LTD", SW], "NEFT IFSC CNRB0009999 MADE-UP SUPPLIER"),
           "H2": (HD, [SA, SW, "Pune 411001"], "NEFT/CNRB0004321/CANARA BANK/MADE-UP SUPPLIER"),
           "H3": (HD, [SA, "HDFC Bank", SW], "RTGS IFSC: UBIN0531234 MADE-UP VENDOR"),
           "P": (SBH, [SA, "STATE BANK OF INDIA", SW, "Pune 411001"], N1),
           "B3": (SBH, [SA, "STATE BANK OF INDIA", SW, "Pune 411001"], N3),
           "E": (SBH, ["Dear Customer,", "STATE BANK OF INDIA", SW, "Pune 411001"], N2),
           "G": (SBH, [SA, SW, "Pune 411001"], N1),
           "L": (SBH, [SA, "State Bank of India, Camp Branch", SW], N1)}
    ctx, pg = setup(br)
    r = pg.evaluate("""(T) => Object.keys(T).filter(k => { const m = statementMeta(T[k][1].concat(['%s']), [T[k][2]]), w = {};
      return !(m.bankBy === 'guess' && bankAccIs((0, eval)('(' + T[k][0] + ')'), m, '2468', 1, w) && !w.otherBank); })""" % M, TWO)
    ok(r == [], "an IFSC from a row under the headings (the heading's bank not sure) is a guess: the own account, sure by its heading and with no IFSC, is matched by its last four as before the branch (refused: %s)" % (r,))
    r = pg.evaluate("""() => { const a = statementMeta(['Statement of Account', 'Sample Works Pvt Ltd', 'IFSC Code : SBIN0001234', 'Account No XXXXXXXX2468'], ['NEFT HDFC BANK HDFC0009999 MADE-UP SUPPLIER']),
      b = statementMeta(['Statement of Account', 'STATE BANK OF INDIA', 'Account No XXXXXXXX2468'], ['NEFT TO MADE-UP TRADERS HDFC BANK HDFC0009999']),
      c = statementMeta(['STATE BANK OF INDIA', 'Statement of Account', 'IFSC : SBIN0001234', 'Account No XXXXXXXX2468'], ['NEFT TO MADE-UP TRADERS HDFC BANK HDFC0009999']);
      const o = %s, hd = {bank: 'HDFC Bank', acct: 'XXXXXXXX2468', last4: '2468', ifsc: 'HDFC0001234', bankBy: 'ifsc'};
      return [a.bank + '/' + a.ifsc + '/' + a.bankBy, b.ifsc + '/' + b.bankBy, c.bank + '/' + c.ifsc + '/' + c.bankBy, bankAccIs(hd, a, '2468', 1), bankAccIs(hd, c, '2468', 1),
        bankAccIs(o, statementMeta(['HDFC BANK LTD', 'Statement of Account', 'Account No XXXXXXXX2468']), '2468', 1)]; }""" % SBH)
    ok(r == ["State Bank of India/SBIN0001234/ifsc", "HDFC0009999/guess", "State Bank of India/SBIN0001234/ifsc", False, False, False],
       "a labelled IFSC in the heading itself is sure, a narration's is a guess; two sure banks that differ are still never matched by the last four (%s)" % (r,))
    ctx.close()
    # (e) two real uploads of one account in two layouts (the reviewers' cases; no seeded account). The first makes the
    # account; the second, masked, with a party's bank and IFSC in a wrapped narration, is filed with it, nothing asked
    yes = lambda pg, t: pg.click("#confirmBox [data-cbx=yes]")
    def sheet2(name, head, narr, seed, month):
        R = U.stmt_rows(8, start=datetime.date(2026, month, 1), seed=seed); rows = []
        for j, x in enumerate(R):
            rows.append([x["date"].strftime("%d/%m/%Y"), x["narr"], x["dr"] or None, x["cr"] or None, x["bal"]])
            if j == 2 and narr: rows.append(["", narr, None, None, None])
        put(name, U.xlsx(head + [["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]] + rows))
    SB1 = [["STATE BANK OF INDIA"], [SA], [SW], ["Account No", "30123456782468"]]
    HD1 = [["HDFC Bank Ltd"], [SA], [SW], ["Account No", "50100012342468"]]
    MK = ["Account No", "XXXXXXXXXX2468"]
    E2 = {"A": (SB1, "", [[SA], ["STATE BANK OF INDIA"], [SW], MK], "NEFT TO MADE-UP TRADERS HDFC BANK HDFC0009999"),
          "B": (SB1, "", [[SA], [SW], MK], "NEFT AXIS BANK UTIB0009999 MADE-UP TRADERS"),
          "C": (SB1, "", [["Dear Customer,"], ["STATE BANK OF INDIA"], MK], "NEFT MADE-UP TRADERS IFSC: PUNB0099990"),
          # the other order: the account is made from the sheet whose bank is not sure, then the titled one comes
          "D": ([[SA], ["STATE BANK OF INDIA"], [SW], MK], "NEFT TO MADE-UP TRADERS HDFC BANK HDFC0009999", [["STATE BANK OF INDIA"], [SA], [SW], MK], ""),
          "H1": (HD1, "", [["Dear Customer,"], ["HDFC BANK LTD"], [SW], MK], "NEFT IFSC CNRB0009999 MADE-UP SUPPLIER"),
          "H2": (HD1, "", [[SA], [SW], ["Pune 411001"], MK], "NEFT/CNRB0004321/CANARA BANK/MADE-UP SUPPLIER"),
          "H3": (HD1, "", [[SA], ["HDFC Bank"], [SW], MK], "RTGS IFSC: UBIN0531234 MADE-UP VENDOR"),
          # (the first month masked too)
          "P": ([["STATE BANK OF INDIA"], [SW], ["Pune 411001"], MK], "", [[SA], ["STATE BANK OF INDIA"], [SW], ["Pune 411001"], MK], N1)}
    for i, k in enumerate(E2):
        if only and k not in only.split(","): continue
        h1, n1, h2, n2 = E2[k]
        sheet2(k + "16one.xlsx", h1, n1, 1700 + i, 9); sheet2(k + "16two.xlsx", h2, n2, 1750 + i, 10)
        ctx, pg = setup(br)
        upload(pg, [k + "16one.xlsx"], answer=yes); a1 = pg.evaluate(ACC, "cMain")
        w = upload(pg, [k + "16two.xlsx"]); st = pg.evaluate(STM, "cMain"); a2 = pg.evaluate(ACC, "cMain"); cs = mine(w, k + "16two.xlsx")
        got = [x for x in st if x.endswith(":" + k + "16one.xlsx") or x.endswith(":" + k + "16two.xlsx")]
        ok(not w["asked"] and len(got) == 2 and len(set(x.split(":")[0] for x in got)) == 1 and len(a1) == 2 and a2 == a1 and not any(c["kind"] == "other" for c in cs) and not any("another bank" in t for t in texts(cs)),
           "[%s] the next statement of the same account, in another layout, is filed with the first: nothing asked, no second account (%s; %s; %s; %s)" % (k, [a[:200] for a in w["asked"]], a2, st, texts(cs)))
        ctx.close()
    # (f) the own account as the branch saves it from a title on the first line (sure by its heading, no IFSC): the masked
    # sheet with the title below the first line is filed there, also when another client holds the narration's bank ··2468
    SBS = "{id: 'sb', bank: 'State Bank of India', acct: 'XXXXXXXX2468', last4: '2468', ledger: 'SBI CA 2468', bankBy: 'head'}"
    OH = "{id: 'oc', bank: 'HDFC Bank', acct: 'XXXXXXXX2468', last4: '2468', ifsc: 'HDFC0001234', bankBy: 'ifsc', ledger: ''}"
    L2 = [[SA], ["STATE BANK OF INDIA"], [SW], ["Pune 411001"], MK]
    for i, (k, head, narr, oth) in enumerate([("B", L2, N1, ""), ("Dh", L2, N1, OH), ("E", [["Dear Customer,"], ["STATE BANK OF INDIA"], [SW], ["Pune 411001"], MK], N2, "")]):
        n = k + "16l2.xlsx"
        if only and (k + "l2") not in only.split(","): continue
        sheet2(n, head, narr, 1800 + i, 10)
        ctx, pg = setup(br)
        pg.evaluate("() => { S.companies.cMain.bankAccounts.push(%s); %s }" % (SBS, ("S.companies.cOther.bankAccounts.push(%s);" % oth) if oth else ""))
        w = upload(pg, [n]); st = pg.evaluate(STM, "cMain"); so = pg.evaluate(STM, "cOther"); accs = pg.evaluate(ACC, "cMain"); cs = mine(w, n)
        ok(not w["asked"] and ("sb:" + n) in st and not so and len(accs) == 2 and not any(c["kind"] == "other" for c in cs),
           "[%s] the own masked SBI sheet, its title below the heading's first line, is filed in the own SBI ··2468: nothing asked, no new account, no other-client card (%s; %s; %s; %s)" % (n, [a[:200] for a in w["asked"]], accs, st, texts(cs)))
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
