"""python3 run_upload_say4.py - Bank > Upload statement, the third review of next-fix-upload-say (04-Dec-2026). Made-up
files only (tests/upload_say_files.py make(), make_more(), make_review2(), make_review3(): never a real document). The
same client and seed as tests/run_upload_say2.py (whose page helpers this file uses): Sample Works Pvt Ltd has ICICI Bank
..4321; another client of the firm, Made-up Other Traders, owns Axis Bank ..7777.
 1. a ledger laid out as Tally prints it (Vch Type / Vch No. columns) is added as before the branch, and its card says
    "If this is not a bank statement (it looks like a ledger exported from Tally), remove it." even when its heading has a
    bank's name or a bank word (sixth review, the lead's design; before: asked about before adding); since the fourth review (04-Dec-2026) a title such as "Ledger Account", "Cash Book" or "Bank
    Book" alone is never a reason to ask when the lines carry a running balance (co-operative banks title their
    statements "Ledger Account": tests/run_upload_say5.py part 1); a real statement whose heading says "Ledger Balance"
    is still not asked;
 2. a savings statement whose heading has a credit card or loan promo, worded a little differently, is added with no
    "It looks like a loan account / credit card statement" line; since the sixth review no statement is called a loan
    account or a credit card statement at all (before: by its own totals or columns);
 3. two different files with the same name (banks name their downloads Statement.pdf): an open "Add it to <other
    client>" card, and a password card, stay when the other file is uploaded; two in one upload get a card each;
 4. one upload of 24 files: the cards that wait for the person come first; same-kind answers with nothing to do fold into
    one line each; the summary says the other client's statement waits for a press (not "not added"); the Statements
    list is near;
 5. a charge refused: the card says why in plain words (no "see the message"), no Try again while the credit is
    finished, and the summary counts it as read but not added; "Add it to <other client>" refused for credit says so on
    the card and keeps its button; a holder's name is not remembered when the charge was then refused.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say4.py [number ...]"""
import os, re, sys, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ["UPSAY2_PORT"] = os.environ.get("UPSAY4_PORT") or "8695"
# the page helpers of run_upload_say2.py (its seed, upload, watch), without running its parts
_src = open(os.path.join(HERE, "run_upload_say2.py")).read(); _src = _src[:_src.rindex("with sync_playwright() as p:")]
exec(compile(_src, os.path.join(HERE, "run_upload_say2.py"), "exec"))
F.update(upload_say_files.make_review2(D)); F.update(upload_say_files.make_review3(D))
PARTS.clear()

def texts(cs): return [c["kind"] + " | " + c["text"][:200] for c in cs]
def same(name, folder, as_name="Statement.pdf"):
    """A copy of a made-up file under another folder and name (two downloads both called Statement.pdf)."""
    d = os.path.join(D, folder); os.makedirs(d, exist_ok=True); q = os.path.join(d, as_name); shutil.copy(F[name], q); return q
def upload_paths(pg, paths, answer=None, limit=120):
    pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }"); pg.set_input_files("#bankIn", paths)
    return watch(pg, sorted(set(os.path.basename(p) for p in paths)), answer, limit)
def copies(name, n, stem):
    out = []
    for i in range(n):
        q = os.path.join(D, "%s-%02d%s" % (stem, i + 1, os.path.splitext(name)[1])); shutil.copy(F[name], q); F[os.path.basename(q)] = q; out.append(os.path.basename(q))
    return out
ALL = "() => bankSayCards(B()).map(c => c.kind + ':' + c.file + ':' + (c.old ? 'old' : ''))"

LOOK = r"""(docs) => { const r = {}; for (const [k, [h, t]] of Object.entries(docs)){
    const items = h.concat(t).map((s, i) => ({s, x: 40, y: 800 - i * 18, h: 10})), diag = {textChars: 500}, L = bankLook(diag, [{items}]);
    r[k] = L ? {kind: L.kind, maybe: !!L.maybe, not: !!L.not} : null; } return r; }"""
T3 = ["01/10/2026 NEFT CR MADEUP BUYER 1 5,000.00 1,05,000.00", "03/10/2026 UPI/DR/400001/MADEUP SHOP 2,000.00 1,03,000.00", "05/10/2026 ATM WDL 1,000.00 1,02,000.00"]
NOTS = {"ledger+bankname": ["Made-up Traders", "ICICI Bank", "Ledger Account", "Date Particulars Vch Type Vch No. Debit Credit Balance"],
        "ledger+acno-ifsc": ["Made-up Traders", "Ledger: ICICI Bank A/c No 000401004321 IFSC ICIC0004321", "Date Particulars Vch Type Vch No. Debit Credit Balance"]}
# titles alone, with a running balance: not asked (fourth review)
TITLES = {"ledger+bankname-ac": ["Made-up Traders", "ICICI Bank A/c - Ledger Account"],
        "ledger+narration": ["Made-up Traders", "Alpha Supplies Ledger Account", "Date Narration Debit Credit Balance"],
        "ledger+transactions": ["Made-up Traders", "Beta Stores - Ledger Account", "All transactions 1-Apr-2026 to 30-Sep-2026"],
        "cashbook+deposits": ["Made-up Traders", "CASH BOOK", "Date Particulars Deposits Withdrawals Balance"],
        "bankbook+hdfc": ["Made-up Traders", "HDFC Bank Ledger Account", "Bank Book"]}
STMTS = {"ledger-balance": ["ICICI BANK LIMITED", "Account No : 000401004321", "Ledger Balance 1,00,000.00", "Date Narration Withdrawal Deposit Balance"],
         "promo-cc-start": ["ICICI BANK LIMITED", "Account No : 000401004321", "IFSC : ICIC0004321", "Credit Card statement now on WhatsApp - apply today"],
         "promo-home-loan": ["ICICI BANK LIMITED", "Account No : 000401004321", "Home Loan Statement and interest certificate available in iMobile"],
         "promo-get-loan": ["ICICI BANK LIMITED", "Account No : 000401004321", "Get loan statement on WhatsApp"],
         "cover-loan": ["ICICI BANK LIMITED", "Account No : 000401004321", "Your relationship summary", "Loan Account Statement available on request at the branch"]}

@part
def p1_ledgers(br):
    print("1. a ledger or a cash book with a bank's name or a bank word in its heading is asked about")
    ctx, pg = setup(br)
    pg.evaluate("() => bankOv()"); pg.wait_for_function("() => typeof bankLook === 'function'", timeout=30000)
    r = pg.evaluate(LOOK, dict((k, [h, T3]) for k, h in NOTS.items()))
    bad = {k: v for k, v in r.items() if v is None or not v["maybe"]}
    ok(not bad, "bankLook marks Tally's ledgers (the remove line) whatever bank words, A/c No or IFSC their heading has (%s)" % bad)
    r = pg.evaluate(LOOK, dict((k, [h, T3]) for k, h in TITLES.items()))
    bad = {k: v for k, v in r.items() if v is None or v["maybe"] or v["not"]}
    ok(not bad, "a ledger, cash book or bank book title alone, with a running balance: not asked (%s)" % bad)
    r = pg.evaluate(LOOK, {"ledger-balance": [STMTS["ledger-balance"], T3]})
    ok(not r["ledger-balance"]["maybe"] and not r["ledger-balance"]["not"], "a real statement whose heading says 'Ledger Balance' is not asked (%s)" % r)
    ctx.close()
    for name in ["tally-bank-ledger-title.pdf", "party-ledger-narration.pdf", "debtors-ledger-transactions.pdf", "cash-book-deposits.pdf"]:
        ctx, pg = setup(br)
        w = upload(pg, [name]); cs = mine(w, name)
        ok(not w["asked"] and cs and cs[0]["kind"] == "ok", "%s: a title alone, lines with a running balance: added, nothing asked (%s)" % (name, texts(cs)))
        ctx.close()
    # (sixth review: added as before the branch, with the one line and button; before: asked, Cancel added nothing)
    for name in ["tally-bank-ledger.xlsx", "bank-book-tally.pdf"]:
        ctx, pg = setup(br)
        w = upload(pg, [name]); cs = mine(w, name)
        ok(not w["asked"] and cs and cs[0]["kind"] == "ok" and "If this is not a bank statement (it looks like a ledger exported from Tally), remove it." in cs[0]["text"] and "Remove this upload" in cs[0]["text"],
           "%s: added, nothing asked, with the remove line and button (%s; %s)" % (name, [a[:120] for a in w["asked"][:1]], texts(cs)))
        ctx.close()

@part
def p2_promo(br):
    print("2. a savings statement with a credit card or loan promo in its heading: no 'looks like' line")
    ctx, pg = setup(br)
    pg.evaluate("() => bankOv()"); pg.wait_for_function("() => typeof bankLook === 'function'", timeout=30000)
    r = pg.evaluate(LOOK, dict((k, [h, T3]) for k, h in STMTS.items()))
    bad = {k: v for k, v in r.items() if v is None or v["kind"] in ("card", "loan") or v["maybe"] or v["not"]}
    ok(not bad, "bankLook gives no card or loan kind for a promo line (%s)" % bad)
    r = pg.evaluate(LOOK, {"cc": [["CREDIT CARD STATEMENT", "Card No 4386 XXXX XXXX 9012", "Total Amount Due 12,000.00", "Minimum Amount Due 600.00"], T3],
                           "loan": [["LOAN ACCOUNT STATEMENT", "Loan A/c No 923060012345"], T3], "home": [["Home Loan Statement", "Principal outstanding 12,00,000.00   Interest 9.10% p.a."], T3],
                           "totals": [["Home Loan Statement", "Loan A/c No 923060012345", "Principal outstanding 12,00,000.00   EMI 15,000.00"], T3],
                           "cols": [["LOAN ACCOUNT STATEMENT", "Date Particulars EMI Principal Interest Balance"], T3]})
    ok(all(v and v["kind"] == "" and not v["maybe"] and not v["not"] for v in r.values()),
       "a card or loan statement's totals, title or column heading: no kind, nothing extra (sixth review; before: card / loan by totals or columns) (%s)" % r)
    ctx.close()
    for name in ["promo-cc-start.pdf", "promo-home-loan.pdf", "promo-get-loan.pdf", "cover-loan-summary.pdf"]:
        ctx, pg = setup(br)
        w = upload(pg, [name]); cs = mine(w, name)
        ok(not w["asked"] and len(cs) == 1 and cs[0]["kind"] == "ok" and "looks like" not in cs[0]["text"], "%s: added, nothing said about a loan or a card (%s; %s)" % (name, w["asked"][:1], texts(cs)))
        ctx.close()

@part
def p3_same_name(br):
    print("3. two different files with the same name")
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look)
        upload_paths(pg, [same("axis-7777-other-client.pdf", "d1")])
        w = upload_paths(pg, [same("icici-4321-oct.pdf", "d2")])
        pg.evaluate("() => { B().sayOld = true; render(); }"); pg.wait_for_timeout(200)
        kinds = [c["kind"] for c in pg.evaluate(WATCH)["cards"]]
        ok(kinds.count("other") == 1 and kinds.count("ok") == 1, "[%s look] the open 'Add it to Made-up Other Traders' card stays after another Statement.pdf (%s; %s)" % (look, kinds, pg.evaluate(ALL)))
        ok("Add it to Made-up Other Traders" in " ".join(c["text"] for c in pg.evaluate(WATCH)["cards"] if c["kind"] == "other"), "[%s look] its Add button is there" % look)
        if kinds.count("other"):
            pg.click("[data-upsay-card=other] [data-upsay-act='0']"); pg.wait_for_timeout(4000)
            ok(pg.evaluate(STATE)["other"] == ["Statement.pdf"], "[%s look] pressed: filed under Made-up Other Traders (%s)" % (look, pg.evaluate(STATE)["other"]))
        ctx.close()
    ctx, pg = setup(br)
    upload_paths(pg, [same("locked-statement.pdf", "d3")]); upload_paths(pg, [same("office-letter.pdf", "d4")])
    pg.evaluate("() => { B().sayOld = true; render(); }"); pg.wait_for_timeout(200)
    kinds = [c["kind"] for c in pg.evaluate(WATCH)["cards"]]
    ok("password" in kinds and len(kinds) == 2, "a password card stays after another Statement.pdf (%s)" % kinds)
    ctx.close()
    ctx, pg = setup(br)
    w = upload_paths(pg, [same("axis-7777-other-client.pdf", "d5"), same("sale-deed.pdf", "d6")])
    kinds = sorted(c["kind"] for c in w["cards"])
    ok(kinds == ["not", "other"] and w["sum"], "two different Statement.pdf in one upload: a card each and a summary (%s; %r)" % (kinds, w["sum"]))
    ctx.close()
    # the same file again (read again) still replaces its own card
    ctx, pg = setup(br)
    p = same("office-letter.pdf", "d7"); upload_paths(pg, [p]); upload_paths(pg, [p])
    pg.evaluate("() => { B().sayOld = true; render(); }"); pg.wait_for_timeout(200)
    ok(len(pg.evaluate(WATCH)["cards"]) == 1, "the same file uploaded again replaces its own card (%s)" % pg.evaluate(ALL))
    ctx.close()

@part
def p4_many(br):
    print("4. one upload of 24 files")
    names = ["axis-7777-other-client.pdf", "locked-statement.pdf", "icici-4321-oct.pdf", "sale-deed.pdf"] + copies("empty.pdf", 10, "many-empty") + copies("notes.docx", 10, "many-notes")
    for look, (wd, ht) in [("on", (1366, 768)), ("off", (1366, 768)), ("on", (390, 844))]:
        ctx, pg = setup(br, look=look, w=wd, h=ht)
        w = upload(pg, names, limit=240)
        kinds = [c["kind"] for c in w["cards"]]
        ok(kinds[:2] and set(kinds[:2]) == {"other", "password"}, "[%s %dx%d] the cards that wait for the person come first (%s)" % (look, wd, ht, kinds[:6]))
        g = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-group]')].map(e => e.innerText.replace(/\\s+/g, ' ').trim())")
        ok(len(g) == 2 and any(x.startswith("10 files") and "empty" in x for x in g) and any(x.startswith("10 files") for x in g), "[%s %dx%d] the 20 files with nothing to do fold into one line a kind (%s)" % (look, wd, ht, g))
        ok("to add to another client" in w["sum"] and "not added" not in w["sum"], "[%s %dx%d] the summary says the other client's statement waits for a press (%r)" % (look, wd, ht, w["sum"]))
        h = pg.evaluate("() => Math.round(document.querySelector('[data-upsay]').getBoundingClientRect().height)")
        ok(h < (1000 if wd < 500 else 700), "[%s %dx%d] the answers take %d px" % (look, wd, ht, h))
        if g:
            pg.click("[data-upsay-group] button"); pg.wait_for_timeout(300)
            ok(len(pg.evaluate(WATCH)["cards"]) >= 14, "[%s %dx%d] 'show' opens that kind's cards (%d)" % (look, wd, ht, len(pg.evaluate(WATCH)["cards"])))
        ctx.close()

@part
def p5_charge(br):
    print("5. a charge refused")
    ctx, pg = setup(br)
    pg.evaluate("() => { window.charge = async () => { window.charge.why = 'low_balance'; return false; }; }")
    w = upload(pg, ["icici-4321-oct.pdf", "notes.docx"], limit=90); cs = mine(w, "icici-4321-oct.pdf")
    ok(cs and "read but not added" in cs[0]["text"] and "credit" in cs[0]["text"] and "see the message" not in cs[0]["text"] and "Try again" not in cs[0]["text"],
       "the card says the credit is finished, with no Try again (%s)" % texts(cs))
    ok("read but not added" in w["sum"] and "2 not read" not in w["sum"], "the summary counts it as read but not added (%r)" % w["sum"])
    ctx.close()
    ctx, pg = setup(br)
    upload(pg, ["axis-7777-other-client.pdf"])
    pg.evaluate("() => { window.charge = async () => { window.charge.why = 'low_balance'; return false; }; }")
    press(pg, "axis-7777-other-client.pdf"); pg.wait_for_timeout(4000)
    cs = mine(pg.evaluate(WATCH), "axis-7777-other-client.pdf")
    ok(len(cs) == 1 and cs[0]["kind"] == "other" and "credit" in cs[0]["text"] and "Add it to Made-up Other Traders" in cs[0]["text"] and pg.evaluate(STATE)["other"] == [],
       "'Add it to' refused for credit: the card says so and keeps its button (%s)" % texts(cs))
    ctx.close()
    ctx, pg = setup(br)
    pg.evaluate("() => { window.charge = async () => false; }")
    upload(pg, ["icici-4321-other-holder.pdf"], answer=yes)
    hs = pg.evaluate("() => S.companies.cMain.holders || []")
    ok(hs == [], "a holder's name is not remembered when the charge was then refused (%s)" % hs)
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
