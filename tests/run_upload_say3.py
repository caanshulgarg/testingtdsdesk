"""python3 run_upload_say3.py - Bank > Upload statement, the second review of next-fix-upload-say (04-Dec-2026). Made-up
files only (tests/upload_say_files.py make(), make_more(), make_review2(): never a real document). The same client and
seed as tests/run_upload_say2.py (whose page helpers this file uses): Sample Works Pvt Ltd has ICICI Bank ..4321; another
client of the firm, Made-up Other Traders, owns Axis Bank ..7777.
 1. "It is <account>" is remembered only for the same bank (and the same IFSC or full number): a different bank's account
    with the same last four digits is asked again; another client's own statement is never called this client's because
    of it; nothing is remembered when the statement was then not added (the charge refused); the remembered numbers are
    shown under the account in Bank settings, and can be forgotten;
 2. "Add it to <other client>" pressed after a later upload: the card is swapped (no stale Add button), and the later
    upload's summary is left alone;
 3. 24 files at once: a card each, the summary counts 24; an open "Add it to <other client>" card is never dropped by
    20 later files;
 4. several files, the charge for the first refused: every file still gets its answer, the first "read but not added";
 5. real statements are not called loan / credit card statements, nor asked as an FD advice, a salary sheet or an
    invoice for a word of their heading; a newest-first statement is not said to have no running balance; ledgers, a
    cash account with a running balance are added (fourth review: a title alone is no reason), a term deposit
    confirmation is never asked about (sixth review: added with the remove line, or not added); a GSTR-2B sheet is not called an invoice; bankLook's
    kinds over 30+ made-up headings;
 6. ten uploads not added fold: the cards do not take the screen;
 7. a scanned "not a statement" card says a paid reader's cost before the press, and what would help when none is here;
 8. after Read it, the card says which reader read it;
 9. "don't add" says the account once; the account question says a name in it will be remembered;
10. the PDF password box is not one a browser offers to save.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say3.py [number ...]"""
import os, re, sys, shutil, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ["UPSAY2_PORT"] = os.environ.get("UPSAY3_PORT") or "8697"
# the page helpers of run_upload_say2.py (its seed, upload, watch, the paid readers' spy), without running its parts
_src = open(os.path.join(HERE, "run_upload_say2.py")).read(); _src = _src[:_src.rindex("with sync_playwright() as p:")]
exec(compile(_src, os.path.join(HERE, "run_upload_say2.py"), "exec"))
F.update(upload_say_files.make_review2(D))
PARTS.clear()

ACC = "() => S.companies.cMain.bankAccounts.map(a => ({id: a.id, bank: a.bank, acct: a.acct, aliases: (a.aliases || []).map(x => x.bank + ':' + x.acct)}))"
def pick(v): return lambda pg, t: pg.click("#confirmBox [data-up-pick=%s]" % v)
def copies(name, n, stem):
    out = []
    for i in range(n):
        q = os.path.join(D, "%s-%02d%s" % (stem, i + 1, os.path.splitext(name)[1])); shutil.copy(F[name], q); F[os.path.basename(q)] = q; out.append(os.path.basename(q))
    return out
def texts(cs): return [c["kind"] + " | " + c["text"][:200] for c in cs]

@part
def p1_aliases(br):
    print("1. 'It is <account>' is remembered for the same bank only, and never decides another client")
    ctx, pg = setup(br)
    upload(pg, ["sbi-masked-9999.pdf"], answer=pick("a1"))
    w = upload(pg, ["sbi-masked-9999-nov.pdf"], answer=pick("no")); a = pg.evaluate(STATE)
    ok(not w["asked"] and a["stmts"][-1] == "a1:sbi-masked-9999-nov.pdf", "the same SBI ··9999 next month goes to ICICI ··4321 unasked, as answered (%s; %s)" % (w["asked"][:1], a["stmts"]))
    w = upload(pg, ["hdfc-9999-real.pdf"], answer=pick("no")); a = pg.evaluate(STATE)
    ok(len(w["asked"]) == 1 and not any(s.endswith("hdfc-9999-real.pdf") for s in a["stmts"]), "a real HDFC Bank ··9999 (another bank, same last four) is asked, not added to ICICI ··4321 (%s; %s)" % (w["asked"][:1], a["stmts"]))
    # the remembered numbers under the account, in Bank settings: seen, and forgotten
    pg.evaluate("() => { bankAct('bankSettings'); render(); }"); pg.wait_for_timeout(600)
    al = pg.evaluate("() => [...document.querySelectorAll('[data-bank-alias]')].map(e => e.innerText.replace(/\\s+/g, ' '))")
    ok(len(al) == 1 and "State Bank of India ··9999" in al[0] and "Forget" in al[0], "Bank settings shows what statements also go to ICICI ··4321, with Forget (%s)" % al)
    if al:
        pg.click("[data-bank-alias] button"); pg.wait_for_timeout(400)
        ok(pg.evaluate(ACC)[0]["aliases"] == [] and not pg.evaluate("document.querySelectorAll('[data-bank-alias]').length"), "Forget takes it away (%s)" % pg.evaluate(ACC)[0]["aliases"])
    ctx.close()
    # another client's own statement is never called this client's because of an answer here
    ctx, pg = setup(br)
    upload(pg, ["hdfc-1234-oct.pdf"], answer=pick("a1"))
    pg.evaluate("() => openCompany('cOther').then(() => { S.tab = 'bank'; render(); })"); pg.wait_for_timeout(2500)
    w = upload(pg, ["hdfc-1234-dec-other.pdf"], answer=yes); cs = mine(w, "hdfc-1234-dec-other.pdf")
    ok(cs and cs[0]["kind"] != "other" and "Sample Works" not in cs[0]["text"], "on the other client, its own HDFC ··1234 is not called Sample Works' account (%s)" % texts(cs))
    w = upload(pg, ["hdfc-9999-other.pdf"], answer=yes); cs = mine(w, "hdfc-9999-other.pdf")
    ok(cs and cs[0]["kind"] != "other" and "Sample Works" not in cs[0]["text"], "nor its own HDFC ··9999 (%s)" % texts(cs))
    ctx.close()
    # the charge refused: nothing remembered
    ctx, pg = setup(br)
    pg.evaluate("() => { window.charge = async () => false; }")
    upload(pg, ["hdfc-1234-oct.pdf"], answer=pick("a1"))
    ok(pg.evaluate(ACC)[0]["aliases"] == [], "'It is ICICI ··4321', then the charge refused: nothing remembered (%s)" % pg.evaluate(ACC)[0]["aliases"])
    ctx.close()

@part
def p2_other_swap(br):
    print("2. 'Add it to <other client>' after a later upload")
    ctx, pg = setup(br)
    upload(pg, ["axis-7777-other-client.pdf"]); upload(pg, ["icici-4321-oct.pdf"])
    press(pg, "axis-7777-other-client.pdf"); pg.wait_for_timeout(4000); w = pg.evaluate(WATCH)
    stale = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-card=other] [data-upsay-act]')].map(b => b.innerText)")
    cs = mine(w, "axis-7777-other-client.pdf")
    ok(pg.evaluate(STATE)["other"] == ["axis-7777-other-client.pdf"] and not stale and len(cs) == 1 and cs[0]["kind"] == "moved", "filed there once, the card swapped: no Add left (%s; %s)" % (stale, texts(cs)))
    ok("2 added" not in w["sum"], "the later upload's summary is left alone (%r)" % w["sum"])
    ctx.close()

@part
def p3_many(br):
    print("3. many files: no answer is dropped")
    ctx, pg = setup(br)
    names = copies("empty.pdf", 12, "month-empty") + copies("notes.docx", 12, "month-notes")
    w = upload(pg, names, limit=180); got = set(c["file"] for c in w["cards"])
    if not all(n in got for n in names):
        pg.evaluate("() => { B().sayOld = true; render(); }"); pg.wait_for_timeout(200); got = set(c["file"] for c in pg.evaluate(WATCH)["cards"])
    ok(all(n in got for n in names), "24 files at once: a card each (missing %s)" % sorted(set(names) - got)[:5])
    ok(w["sum"].startswith("24 not read"), "the summary counts 24 (%r)" % w["sum"])
    ctx.close()
    ctx, pg = setup(br)
    upload(pg, ["axis-7777-other-client.pdf"])
    names = copies("empty.pdf", 20, "later-empty"); upload(pg, names, limit=180)
    pg.evaluate("() => { B().sayOld = true; render(); }"); pg.wait_for_timeout(200)
    cs = mine(pg.evaluate(WATCH), "axis-7777-other-client.pdf")
    ok(len(cs) == 1 and cs[0]["kind"] == "other", "the open 'Add it to Made-up Other Traders' card is kept after 20 more files (%s)" % texts(cs))
    ctx.close()

@part
def p4_charge(br):
    print("4. several files, the charge refused for the first")
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look)
        pg.evaluate("() => { window.charge = async () => false; }")
        names = ["icici-4321-oct.pdf", "sale-deed.pdf", "notes.docx"]
        w = upload(pg, names, limit=90)
        ok(all(len(mine(w, n)) == 1 for n in names), "[%s look] every file gets its answer (%s)" % (look, [c["file"] + ":" + c["kind"] for c in w["cards"]]))
        cs = mine(w, "icici-4321-oct.pdf")
        ok(cs and "read but not added" in cs[0]["text"] and "Nothing was added" in cs[0]["text"], "[%s look] the first: read but not added (%s)" % (look, texts(cs)))
        ctx.close()

LOOK = r"""(docs) => { const r = {}; for (const [k, [h, t]] of Object.entries(docs)){
    const items = h.concat(t).map((s, i) => ({s, x: 40, y: 800 - i * 18, h: 10})), diag = {textChars: 500}, L = bankLook(diag, [{items}]);
    r[k] = L ? {kind: L.kind, maybe: !!L.maybe, not: !!L.not} : null; } return r; }"""
T3 = ["01/10/2026 NEFT CR MADEUP BUYER 1 5,000.00 1,05,000.00", "03/10/2026 UPI/DR/400001/MADEUP SHOP 2,000.00 1,03,000.00", "05/10/2026 ATM WDL 1,000.00 1,02,000.00"]
T3N = list(reversed(T3))
# dated lines with amounts and no running balance
T3NB = ["01/10/2026 NEFT CR MADEUP BUYER 1 5,000.00", "03/10/2026 UPI/DR/400001/MADEUP SHOP 2,000.00", "05/10/2026 ATM WDL 1,000.00"]
STMTS = {"st-plain": ["ICICI BANK LIMITED", "Statement of Transactions in Saving Account", "Account No : 000401004321"],
         "st-linked-loan": ["ICICI BANK LIMITED", "Account Number 000401004321", "Linked Loan Account NIL"],
         "st-od-against-fd": ["STATE BANK OF INDIA", "Overdraft against Fixed Deposit Receipt No 1234", "Account Number 30020045555"],
         "st-promo-cc": ["HDFC BANK", "Account No 50100012341234", "Pay your Credit Card bill from this account"],
         "st-sweep-fd": ["ICICI BANK", "Account No 000401004321", "Sweep-in Fixed Deposit Advice sent by email"],
         "st-salary-acct": ["SALARY ACCOUNT", "Gross interest earned 1,234.00"],
         "st-nobank-salary": ["Salary Account", "Net Pay credits and other transactions"],
         "st-registration": ["Registration of nominee Not registered"],
         "st-gst-footer": ["GSTR-1 filed invoices are not shown here", "Current Account 1234"],
         "st-tax-invoice-nobank": ["This statement is also a Tax Invoice under GST", "Current Account transactions"],
         "st-ledger-balance": ["Ledger Balance 1,00,000.00", "Account details"],
         "st-ledger-colon": ["Ledger : 1,00,000.00 Available : 98,000.00"],
         "st-kisan": ["Kisan Credit Card Account Statement", "Bank of Baroda"],
         "st-nohead": []}
NOTS = {"ns-tally-ledger": ["Made-up Traders", "Alpha Supplies", "Ledger Account", "Date Particulars Vch Type Vch No. Debit Credit"],
        "ns-cash-account": ["Made-up Traders", "Cash Account"],
        "ns-cashbook": ["Made-up Traders", "Cash Book"],
        "ns-26as": ["FORM 26AS", "Annual Tax Statement"],
        "ns-sales-reg": ["Sales Register"],
        "ns-amort": ["HDFC BANK", "Repayment Schedule", "Loan No 923060012345"],
        "ns-gstr3b": ["FORM GSTR-3B"]}

@part
def p5_kinds(br):
    print("5. what a file is: fewer, stronger signals")
    ctx, pg = setup(br)
    pg.evaluate("() => bankOv()"); pg.wait_for_function("() => typeof bankLook === 'function'", timeout=30000)
    r = pg.evaluate(LOOK, dict([(k, [h, T3]) for k, h in STMTS.items()] + [(k + "-newest", [h, T3N]) for k, h in STMTS.items()]))
    bad = {k: v for k, v in r.items() if v is None or v["maybe"] or v["not"] or v["kind"] in ("card", "loan")}
    ok(not bad, "real statements' headings (oldest or newest first): no remove line, never not-a-statement, never called card or loan (%s)" % bad)
    r = pg.evaluate(LOOK, {"cc": [["CREDIT CARD STATEMENT", "Card No 4386 XXXX XXXX 9012", "Total Amount Due 9,000.00 Minimum Amount Due 450.00"], T3], "loan": [["LOAN ACCOUNT STATEMENT", "Loan A/c No 923060012345", "Principal Interest EMI"], T3]})
    ok(r["cc"]["kind"] == "" and r["loan"]["kind"] == "", "a credit card or loan account statement: no kind said (sixth review; before: card / loan) (%s)" % r)
    # (fourth review: a title counts only when the lines carry no consistent running balance; Tally's columns always. Sixth
    # review: it only gives the remove line on the card of the file added, never a question)
    r = pg.evaluate(LOOK, dict((k, [h, T3NB]) for k, h in NOTS.items()))
    bad = {k: v for k, v in r.items() if v is None or not v["maybe"]}
    ok(not bad, "ledgers, cash books, registers, a 26AS, a GST return, a repayment schedule with no running balance: the remove line (%s)" % bad)
    r = pg.evaluate(LOOK, {"ns-tally-ledger": [NOTS["ns-tally-ledger"], T3]})
    ok(r["ns-tally-ledger"]["maybe"], "a Tally ledger (Vch Type) with a running balance: the remove line (%s)" % r)
    ctx.close()
    for name in ["icici-linked-loan-nocolon.pdf", "icici-promo-credit-card.pdf", "icici-sweep-fd-line.pdf", "salary-account-export.xlsx", "current-account-invoice-date.pdf"]:
        ctx, pg = setup(br)
        w = upload(pg, [name]); cs = mine(w, name)
        asked = [x for x in w["asked"] if "as a bank statement" in x]
        ok(not asked and len(cs) == 1 and cs[0]["kind"] == "ok" and "looks like" not in cs[0]["text"], "%s: a real statement, added, nothing asked or said about its kind (%s; %s)" % (name, asked[:1], texts(cs)))
        ctx.close()
    ctx, pg = setup(br)
    w = upload(pg, ["newest-first-plusminus.pdf"]); cs = mine(w, "newest-first-plusminus.pdf")
    ok(cs and "running balance" not in cs[0]["text"] and "no dated lines" not in cs[0]["text"], "a newest-first statement is not said to have no lines with a running balance (%s)" % texts(cs))
    w = upload(pg, ["sale-deed.pdf"]); cs = mine(w, "sale-deed.pdf")
    ok(cs and cs[0]["kind"] == "not" and "could not find a bank statement" in cs[0]["text"] and "found no" not in cs[0]["text"], "the not-a-statement card words it as what FinCom could not find (%s)" % texts(cs))
    ctx.close()
    for name in ["party-ledger-title-after.pdf", "cash-account.pdf"]:
        ctx, pg = setup(br)
        w = upload(pg, [name]); cs = mine(w, name)
        ok(not w["asked"] and cs and cs[0]["kind"] == "ok", "%s: a title alone, lines with a running balance: added, nothing asked (fourth review) (%s)" % (name, texts(cs)))
        ctx.close()
    # (sixth review: never asked; added with the one line and button when its lines are read, else not added. Before:
    # asked before adding, Cancel added nothing)
    for name, words in [("term-deposit-confirmation.pdf", "fixed deposit advice")]:
        ctx, pg = setup(br)
        w = upload(pg, [name]); cs = mine(w, name)
        ok(not [a for a in w["asked"] if "as a bank statement" in a] and cs and ((cs[0]["kind"] == "ok" and "(it looks like a " + words + "), remove it." in cs[0]["text"]) or (cs[0]["kind"] != "ok" and "Nothing was added" in cs[0]["text"])),
           "%s: not asked; added with the remove line, or not added (%s; %s)" % (name, w["asked"][:1], texts(cs)))
        ctx.close()
    ctx, pg = setup(br)
    w = upload(pg, ["gstr2b.xlsx"]); cs = mine(w, "gstr2b.xlsx")
    ok(cs and "invoice" not in cs[0]["text"].lower() and "Purchase" not in cs[0]["text"], "a GSTR-2B sheet is not called an invoice (%s)" % texts(cs))
    ctx.close()

@part
def p6_fold(br):
    print("6. ten uploads not added: the cards fold")
    ctx, pg = setup(br, w=1366, h=768)
    for n in copies("office-letter.pdf", 10, "upload-letter"): upload(pg, [n])
    m = pg.evaluate("() => { const s = document.querySelector('[data-upsay]'); return {h: s ? Math.round(s.getBoundingClientRect().height) : 0, cards: document.querySelectorAll('[data-upsay-card]').length, more: (document.querySelector('[data-upsay-more]') || {}).innerText || ''}; }")
    ok(m["h"] < 768 * 0.5 and "9" in m["more"], "the answers take %d px of 768 (%d cards shown; %r)" % (m["h"], m["cards"], m["more"]))
    pg.click("[data-upsay-more]"); pg.wait_for_timeout(300)
    ok(len(pg.evaluate(WATCH)["cards"]) == 10, "'show' shows all ten (%d)" % len(pg.evaluate(WATCH)["cards"]))
    ctx.close()
    # a card waiting for the person stays open
    ctx, pg = setup(br)
    upload(pg, ["axis-7777-other-client.pdf"]); upload(pg, ["office-letter.pdf"])
    ok([c["kind"] for c in pg.evaluate(WATCH)["cards"]].count("other") == 1, "an open 'Add it to' card is not folded (%s)" % [c["kind"] for c in pg.evaluate(WATCH)["cards"]])
    ctx.close()

@part
def p7_scanned_not(br):
    print("7. a scanned 'not a statement' card: the paid reader's cost said before the press")
    ctx, pg = setup(br, spy="ok")
    w = upload(pg, ["registry-copy.pdf"], limit=180); cs = mine(w, "registry-copy.pdf")
    ok(cs and cs[0]["kind"] == "not" and "Claude" in cs[0]["text"] and "charged" in cs[0]["text"], "Claude is offered with its cost (%s)" % texts(cs))
    ok(pg.evaluate("window.__claude") == 0, "nothing sent before the press")
    ctx.close()
    ctx, pg = setup(br)
    pg.evaluate("() => { window.claudeReady = () => false; window.googleReady = () => false; }")
    w = upload(pg, ["registry-copy.pdf"], limit=180); cs = mine(w, "registry-copy.pdf")
    ok(cs and cs[0]["kind"] == "not" and re.search(r"sign in|not set up", cs[0]["text"]), "with no reader for scanned pages, the card says what would help (%s)" % texts(cs))
    ctx.close()

@part
def p8_reader_said(br):
    print("8. after Read it, which reader read it")
    ctx, pg = setup(br, spy="ok")
    upload(pg, ["scan-blurred-table.pdf"], limit=180)
    press(pg, "scan-blurred-table.pdf"); idle(pg); cs = mine(pg.evaluate(WATCH), "scan-blurred-table.pdf")
    ok(cs and cs[0]["kind"] == "ok" and "Claude read it" in cs[0]["text"], "the card says Claude read it (%s)" % texts(cs))
    ctx.close()

@part
def p9_words(br):
    print("9. the account's answers in plain words, said once")
    ctx, pg = setup(br)
    w = upload(pg, ["hdfc-1234-oct.pdf"], answer=pick("no")); cs = mine(w, "hdfc-1234-oct.pdf")
    ok(cs and cs[0]["text"].count("HDFC Bank ··1234") == 1 and "(Sample Works Pvt Ltd)" not in cs[0]["text"], "'don't add': the account said once, no client in brackets (%s)" % texts(cs))
    w = upload(pg, ["sbi-5555-other-holder.pdf"])
    ok(w["asked"] and "Made-up Person Nine" in w["asked"][0] and "will not ask again" in w["asked"][0], "a statement in another name: the question says the name will be remembered (%s)" % w["asked"][:1])
    ctx.close()

@part
def p10_password(br):
    print("10. the password box")
    ctx, pg = setup(br)
    upload(pg, ["locked-statement.pdf"])
    ac = pg.evaluate("() => (document.querySelector('[data-upsay-pw]') || {}).autocomplete")
    ok(ac and ac != "off", "the password box tells the browser not to save it (autocomplete=%r)" % ac)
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
