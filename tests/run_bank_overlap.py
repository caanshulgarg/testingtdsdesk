"""python3 run_bank_overlap.py - a bank statement that overlaps one already uploaded (next-bank-overlap, the owner's approved
design, 08-Nov-2026). Made-up statements and names only. Checked:
(1) April, then a file of April and May: the April lines are skipped as already uploaded, May is added; said plainly
    ("April 2026 already uploaded (6 entries kept as they are). Only May 2026 added (5 entries)."); each statement is
    labelled with the dates it really holds, and its opening, closing and totals are those of its own lines; the
    skipped lines can be seen (See them); the two statements join (no gap said);
(2) the same April lines read again in another style (the narration wrapped differently, PDF against Excel): the same UTR
    and amount, or the same date, amount and balance, are held aside ("Repeat of <date> entry"), out of the books; the
    same amount a day apart with no reference or balance to compare is added but marked "Possible repeat - check"; a
    line marked so is not posted (postBankToTally) nor put in a Tally file until confirmed;
(3) Keep it / It's a repeat / Bring back, on held and marked lines: nothing deleted; kept after a reload, and in the
    firm account's copy (bank_stmt, the same records as before);
(4) two identical lines on one day in one file, with no balance: both kept; matched occurrence by occurrence against a
    later file;
(5) the join check: an opening that is not the closing of the statement before: "Rs X difference between <date> and
    <date>", and the days no statement holds;
(6) a deleted statement uploaded again: all its lines come in, as before;
(7) review of 08-Nov-2026: held lines and repeats stay among the lines (marked, in their place): another computer that
    syncs the parts after "It's a repeat" gets each line once, nothing postable twice; the line's own state decides
    (a kept line cannot be put aside by a stale screen); a reference names one entry only within 2 days (monthly rent to
    the same account is not held), never words ("TRANSFER TO <acct>") or a number on two lines; a cheque number is
    compared as a number (004512 = 4512); a held line is not charged.
(8) review 7: uploads of the same days read two ways (one as the reader before this branch read it), marks only on evidence.
(9) review 8: a statement the earlier reader read, uploaded again; two uploads read two ways over a day whose balance came back.
(10) review 9: an overlapping statement uploaded after one the earlier reader read; a real line beside its mirror, added unmarked.
(11) check round 1 of 06-Dec-2026: a first line misread in silence is never added twice unmarked; a real line of a day whose
     balance came back is added as the base added it; a marked line's words say "same amount" only for the same amount.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_overlap.py   (BANK_SHOTS=<dir>: screenshots)"""
import os, threading, functools, http.server, json
# review 6: two made-up runs of uploads (the reviewer's brute force, seeds 147 and 372): an open repeat mark, a pairing with no evidence
UPS6 = json.loads(r"""{"147":[[{"t":"T4","date":"2026-05-04","narr":"NEFT CR PAVO 215","debit":0,"credit":4120,"balance":2060,"balOk":true},{"t":"T5","date":"2026-05-04","narr":"UPI DR ORION 221","debit":4120,"credit":0,"balance":-2060,"balOk":true}],[{"t":"T2","date":"2026-05-04","narr":"TRF neft cr cetus 224","debit":0,"credit":4120,"balance":2060,"balOk":true},{"t":"T3","date":"2026-05-04","narr":"TRF upi dr orion 201","debit":4120,"credit":0,"balance":-2060,"balOk":true}],[{"t":"T5","date":"2026-05-04","narr":"TRF upi dr orion 221","debit":4120,"credit":0,"balance":-2060,"balOk":true},{"t":"T6","date":"2026-05-05","narr":"TRF neft cr orion 206","debit":0,"credit":4120,"balance":2060,"balOk":true},{"t":"T7","date":"2026-05-05","narr":"TRF upi dr hydra 226","debit":4120,"credit":0,"balance":-2060,"balOk":true},{"t":"T8","date":"2026-05-05","narr":"TRF neft cr norma 229","debit":0,"credit":4120,"balance":2060,"balOk":true}]],"372":[[{"t":"T5","date":"2026-05-05","narr":"NEFT CR NORMA 204","debit":0,"credit":281.2,"balance":1406,"balOk":false},{"t":"T4","date":"2026-05-05","narr":"UPI DR LYRA 214","debit":2812,"credit":0,"balance":-1406,"balOk":true}],[{"t":"T7","date":"2026-05-07","narr":"NEFT/CR/NORMA/219","debit":0,"credit":2812,"balance":1406,"balOk":true},{"t":"T6","date":"2026-05-06","narr":"UPI/DR/ORION/222","debit":2812,"credit":0,"balance":-1406,"balOk":true}],[{"t":"T4","date":"2026-05-05","narr":"TRF upi dr lyra 214","debit":2812,"credit":0,"balance":-1406,"balOk":true},{"t":"T3","date":"2026-05-05","narr":"TRF neft cr orion 227","debit":0,"credit":1500,"balance":1406,"balOk":true},{"t":"T2","date":"2026-05-05","narr":"TRF upi dr cetus 201","debit":188,"credit":0,"balance":-94,"balOk":true},{"t":"T1","date":"2026-05-04","narr":"TRF neft cr pavo 213","debit":0,"credit":188,"balance":94,"balOk":true}]]}""")
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
SHOTS = os.environ.get("BANK_SHOTS", "")
PORT = 8417
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 0), functools.partial(Q, directory=SITE)); PORT = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

def csv(acct, ifsc, lines, period=None):
    out = ["Demo Bank,,,,,", "Account Number: %s,,,,," % acct, "IFSC: %s,,,,," % ifsc]
    if period: out.append("Statement period: %s to %s,,,,," % period)
    out.append("Date,Narration,Chq./Ref.No.,Withdrawal Amt.,Deposit Amt.,Closing Balance")
    for d, narr, ref, wd, dep, bal in lines:
        out.append("%s,%s,%s,%s,%s,%s" % (d, narr, ref, "%.2f" % wd if wd else "", "%.2f" % dep if dep else "", "" if bal is None else "%.2f" % bal))
    return "\n".join(out) + "\n"

A1 = ("50100123454321", "DEMO0001234")
APR = [("02/04/2026", "NEFT CR-ALPHA TRADERS-AXISN26092000111", "", 0, 25000, 125000),
       ("05/04/2026", "UPI/609512345678/BETA STORES/beta@ok", "", 1200, 0, 123800),
       ("09/04/2026", "ATM CASH WDL MG ROAD", "", 5000, 0, 118800),
       ("15/04/2026", "CHQ PAID GAMMA SERVICES", "004512", 8000, 0, 110800),
       ("20/04/2026", "BANK CHARGES", "", 118, 0, 110682),
       ("28/04/2026", "INT CREDIT", "", 0, 350, 111032)]
MAY = [("03/05/2026", "NEFT CR-DELTA AGENCIES-HDFCN26123000222", "", 0, 40000, 151032),
       ("08/05/2026", "UPI/612812345678/EPSILON MART/eps@ok", "", 2300, 0, 148732),
       ("12/05/2026", "ATM CASH WDL PARK ST", "", 3000, 0, 145732),
       ("19/05/2026", "RTGS DR-ZETA METALS-SBINR52026051900333", "", 60000, 0, 85732),
       ("30/05/2026", "SMS CHARGES", "", 17.70, 0, 85714.30)]
# the April lines again as another download reads them: wrapped and worded differently
PDF = [("02/04/2026", "BY TRANSFER NEFT ALPHA TRADERS AXISN26092000111", "", 0, 25000, 125000),     # same UTR and amount: held
       ("05/04/2026", "UPI 609512345678 BETA STORES", "", 1200, 0, 123800),                         # same UTR and amount: held
       ("09/04/2026", "ATM-CASH WDL/MG ROAD BLR", "", 5000, 0, 118800),                              # same date, amount, balance: held
       ("15/04/2026", "CHEQUE 4512 GAMMA SERVICES", "4512", 8000, 0, None),                          # same cheque (004512) and amount: held
       ("21/04/2026", "BANK CHGS INCL GST", "", 118, 0, None),                                       # same amount a day apart: marked
       ("28/04/2026", "INTEREST CREDITED", "", 0, 350, None),                                        # same amount, same day: marked
       ("02/06/2026", "NEFT CR-ETA LTD-ICICN26153000444", "", 0, 10000, None)]                       # new
A2 = ("60200987657788", "DEMO0005678")
SAME = ("10/01/2026", "CASH DEPOSIT BY SELF", "", 0, 5000, None)
I1 = [SAME, SAME, ("12/01/2026", "NEFT CR-ONE TRADING-UTIBN26012000555", "", 0, 100, None)]
I2 = [SAME, SAME, ("12/01/2026", "NEFT CR-ONE TRADING-UTIBN26012000555", "", 0, 100, None), ("15/01/2026", "NEFT CR-TWO TRADING-UTIBN26015000666", "", 0, 700, None)]
I3 = [SAME, ("20/01/2026", "NEFT CR-THREE TRADING-UTIBN26020000777", "", 0, 900, None)]
A3 = ("70300555559911", "DEMO0009012")
J1 = [("05/01/2026", "NEFT CR-KAPPA CO-KKBKN26005000888", "", 0, 20000, 70000), ("28/01/2026", "RENT PAID", "", 20000, 0, 50000)]
# monthly rent to the same account (its number in the narration and in the Chq/Ref column), and an EMI whose loan number is on every line
A5 = ("80400123456789", "DEMO0003456")
K1 = [("01/03/2026", "EMI LOAN 998877665544", "998877665544", 15000, 0, 185000), ("31/03/2026", "NEFT DR-123456789012-LANDLORD RENT", "TRANSFER TO 50100999998888", 30000, 0, 155000)]
K2 = [("01/04/2026", "EMI LOAN 998877665544", "998877665544", 15000, 0, 140000), ("01/04/2026", "NEFT DR-123456789012-LANDLORD RENT", "TRANSFER TO 50100999998888", 30000, 0, 110000),
      ("30/04/2026", "NEFT DR-123456789012-LANDLORD RENT", "TRANSFER TO 50100999998888", 30000, 0, 80000)]
# a long statement (two sync parts of 300 lines): its first line a possible repeat of a line already here
A6 = ("90500111112222", "DEMO0007890")
L0 = [("01/06/2026", "CASH DEP BRANCH", "", 0, 777, None)]
L1 = [("01/06/2026", "CASH DEPOSIT AT BRANCH", "", 0, 777, None)] + [("%02d/06/2026" % (2 + i // 12), "UPI/7%011d/SHOP %d" % (i, i), "", 10 + i, 0, None) for i in range(304)]
J2 = [("03/03/2026", "NEFT CR-LAMBDA CO-KKBKN26062000999", "", 0, 4000, 55500), ("20/03/2026", "ELECTRICITY BILL", "", 2500, 0, 53000)]

STUB = """(firm) => {
  const db = window.__db = {}; window.__charges = []; window.__toasts = [];
  Cloud.st.firm = firm; Cloud.on = () => true; S.account = {firm: {balance: 1e6}};
  if (typeof LocalOwner === 'object') LocalOwner.mayPush = () => true;
  const t0 = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return t0.apply(this, arguments); };
  Cloud.rpc = async (fn, a) => { if (fn === 'charge_usage') { window.__charges.push(a); return {ok: true, balance: 1e6}; } return null; };
  Cloud.api = async (path, opts) => {
    const m = (opts && opts.method) || 'GET';
    if (path.startsWith('records?on_conflict') && m === 'POST') { opts.body.forEach(r => { db[r.kind + '|' + r.client_id + '|' + r.id] = JSON.parse(JSON.stringify(r)); }); return null; }
    if (path.startsWith('records?') && m === 'PATCH') return null;
    if (path.startsWith('records?select=') && path.includes('client_id=eq.')) {
      const cid = decodeURIComponent(path.split('client_id=eq.')[1].split('&')[0]);
      return Object.values(db).filter(r => r.client_id === cid && /^bank_/.test(r.kind)).map(r => JSON.parse(JSON.stringify(r)));
    }
    return [];
  };
}"""
SETUP = """(accs) => {
  accs.forEach(([id, name, acct, ifsc]) => {
    const c = newCompany({name, gstin: ""}); c.id = id;
    c.bankAccounts = [{id: "ba" + id, bank: "Demo Bank", acct, ifsc, last4: acct.slice(-4), ledger: "Demo Bank A/c"}];
    S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c);
  });
}"""
OPEN = """(cid) => { S.coId = cid; S.view = "company"; S.tab = "bank"; S.bank = null; render(); }"""
UPLOAD = """([text, name]) => uploadStatements([new File([text], name, {type: 'text/csv'})])"""

def wait(pg, js, t=15000):
    try: pg.wait_for_function("() => { try { return !!(" + js + "); } catch (e) { return false; } }", timeout=t); return True
    except Exception: return False

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    E(STUB, "f0000000-0000-0000-0000-0000000000ab")
    E(SETUP, [["zzov1", "Sample Works Pvt Ltd", A1[0], A1[1]], ["zzov2", "Model Traders", A2[0], A2[1]], ["zzov3", "Example Stores", A3[0], A3[1]], ["zzov5", "Sample Rentals", A5[0], A5[1]], ["zzov6", "Model Kirana", A6[0], A6[1]]])
    toasts = lambda: E("window.__toasts")
    def up(text, name, n_before):
        E("window.__toasts = []"); E(UPLOAD, [text, name]); wait(pg, "!B().busy && B().stmts.length > %d" % n_before); pg.wait_for_timeout(600)
        return [t for t in toasts() if t.startswith(name + ":")]
    def st(i=-1): return E("(i) => { const s = B().stmts; return JSON.parse(JSON.stringify(s[i < 0 ? s.length + i : i])); }", i)

    print("== 1. April, then April and May")
    E(OPEN, "zzov1"); wait(pg, "B() && B().cid === 'zzov1' && !B().loading")
    up(csv(A1[0], A1[1], APR, ("01/04/2026", "30/04/2026")), "apr.csv", 0)
    s1 = st()
    ok(s1["n"] == 6 and s1["from"] == "2026-04-02" and s1["to"] == "2026-04-28", "April: 6 lines, labelled with its dates 02-Apr to 28-Apr (%s %s-%s)" % (s1["n"], s1["from"], s1["to"]))
    ok(s1.get("fileFrom") == "2026-04-01" and s1.get("fileTo") == "2026-04-30" and s1["opening"] == 100000 and s1["closing"] == 111032, "the file's period kept apart; opening 100000, closing 111032 (%s)" % [s1.get("fileFrom"), s1.get("fileTo"), s1["opening"], s1["closing"]])
    say = up(csv(A1[0], A1[1], APR + MAY), "apr-may.csv", 1)
    s2 = st()
    ok(any("apr-may.csv: April 2026 already uploaded (6 entries kept as they are). Only May 2026 added (5 entries)." in t for t in say), "said plainly: %s" % say)
    ok(E("B().rows.length") == 5 and s2["n"] == 5 and s2["dupRows"] == 6 and E("B().rows.every(r => r.date >= '2026-05-01')"), "only the 5 May lines are added (%s rows, %s skipped)" % (E("B().rows.length"), s2["dupRows"]))
    ok(s2["from"] == "2026-05-03" and s2["to"] == "2026-05-30", "the new statement is labelled with the dates it holds: %s to %s" % (s2["from"], s2["to"]))
    ok(s2["opening"] == 111032 and s2["closing"] == 85714.3 and s2["totDr"] == 65317.7 and s2["totCr"] == 40000, "its opening, closing and totals are its own lines' (%s)" % [s2["opening"], s2["closing"], s2["totDr"], s2["totCr"]])
    ok(s2.get("summaryOk") is True and len(s2.get("dupIds") or []) == 6 and all(i.startswith(s1["id"] + "-") for i in s2["dupIds"]), "it adds up; the 6 skipped lines are listed against April's (%s)" % s2.get("dupIds"))
    ok(E("Object.values(B().keys).filter(v => v === '%s').length" % s1["id"]) == 6, "April's lines still belong to April")
    head = E("(document.querySelector('[data-dup-words]') || {}).innerText || ''")
    ok("April 2026 already uploaded (6 entries kept as they are)" in head, "the header says it: %s" % head)
    pg.click("[data-dup-see]"); wait(pg, "document.querySelectorAll('[data-bo-list=dup] [data-bo-line]').length === 6", 5000)
    ok(E("document.querySelectorAll('[data-bo-list=dup] [data-bo-line]').length") == 6 and "ATM CASH WDL MG ROAD" in E("document.querySelector('[data-dup-list]').innerText"), "See them lists the 6 lines kept as they are")
    ok(not E("document.querySelector('[data-join-gap]')") and not E("document.querySelector('[data-join-days]')"), "May follows on from April: no gap said")
    labels = E("Array.from(document.querySelectorAll('.bk-stmtsel option')).map(o => o.textContent)")
    ok(any("02-Apr-2026 to 28-Apr-2026" in l for l in labels) and any("03-May-2026 to 30-May-2026" in l for l in labels), "the statement list shows each one's own dates (%s)" % labels)
    pg.click("[data-dup-see]")

    print("== 2. the April lines read again in another style")
    say = up(csv(A1[0], A1[1], PDF), "apr-pdf.csv", 2)
    s3 = st(); sid3 = s3["id"]
    HELD = "JSON.parse(JSON.stringify(B().rows.filter(BankOverlap.isHeld)))"
    held = E(HELD)
    ok([h["date"] for h in held] == ["2026-04-02", "2026-04-05", "2026-04-09", "2026-04-15"] and [h["rep"]["of"] for h in held] == ["2026-04-02", "2026-04-05", "2026-04-09", "2026-04-15"] and all(h["rep"]["kind"] == "strong" for h in held),
       "the same UTR and amount (2), the same date, amount and balance (1), the same cheque 004512 = 4512 (1): held aside (%s)" % [(h["date"], h["rep"]["why"]) for h in held])
    ok("same cheque 4512 and amount" in held[3]["rep"]["why"], "the cheque compared as a number: %s" % held[3]["rep"]["why"])
    ok(E("B().rows.length") == 7 and [h["state"] for h in held] == ["ignored"] * 4 and E("B().rows.map(r => r.date).join()") == "2026-04-02,2026-04-05,2026-04-09,2026-04-15,2026-04-21,2026-04-28,2026-06-02",
       "held lines stay among the statement's lines, in their place, ignored and marked")
    ok(E("window.__charges.length && window.__charges[window.__charges.length - 1]") and "3" in str(E("JSON.stringify(window.__charges[window.__charges.length - 1])")), "only the 3 lines not held are charged (%s)" % E("JSON.stringify(window.__charges[window.__charges.length - 1])"))
    rows = E("B().rows.filter(r => !bankAside(r)).map(r => [r.date, r.rep ? r.rep.kind : ''])")
    ok(rows == [["2026-04-21", "weak"], ["2026-04-28", "weak"], ["2026-06-02", ""]], "the same amount near the date with nothing to compare: added and marked; the new line added (%s)" % rows)
    E("() => { B().filter = 'all'; render(); }"); pg.wait_for_timeout(200)
    ok(E("bankVisibleRows().length") == 3 and s3["n"] == 3 and E("tabCounts(B().rows).ignored") == 0 and E("countStates(B().rows).ignored || 0") == 0 and abs(s3["totDr"] - 118) < 0.01,
       "held lines are not in the books: in no tab (not even All or Ignored), not counted, not in the totals (%s)" % [E("bankVisibleRows().length"), s3["n"], s3["totDr"]])
    E("() => { B().filter = 'review'; render(); }"); pg.wait_for_timeout(200)
    ok(any("4 entries are held aside" in t and "2 entries are marked Possible repeat" in t for t in say), "said: %s" % say)
    ok(E("document.querySelectorAll('[data-bo-list=held] [data-bo-line]').length") == 4 and "Repeat of 02-Apr-2026 entry" in E("document.querySelector('[data-held-repeats]').innerText"), "the held lines are listed: Repeat of 02-Apr-2026 entry, Keep it / It's a repeat")
    ok(E("document.querySelectorAll('[data-weak]').length") == 2 and "Possible repeat — check" in E("document.querySelector('[data-weak]').innerText"), "the marked lines say Possible repeat — check")
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        pg.screenshot(path=os.path.join(SHOTS, "held-repeats-page.png"))
        pg.locator("[data-held-repeats]").screenshot(path=os.path.join(SHOTS, "held-repeats.png"))
        pg.locator("[data-weak]").first.screenshot(path=os.path.join(SHOTS, "possible-repeat-line.png"))
    # posting: the marked lines are left out until confirmed
    E("""() => { B().rows.filter(r => !bankAside(r)).forEach(r => { r.ledger = 'Some Ledger'; r.state = 'ready'; }); window.__posted = []; window.ensureTallyCompany = async () => { window.__posted.push('reached'); return null; };
      const o = window.bankGoneAsk; window.bankGoneAsk = async (b, ids) => { const r = await o(b, ids); window.__ids = r; return r; }; render(); }""")
    E("window.__toasts = []; postBankToTally()"); pg.wait_for_timeout(500)
    d = E("B().rows.find(r => r.date === '2026-06-02').id")
    ok(E("window.__ids") == [d] and E("window.__posted.length") == 1, "posting sends the new line only (%s)" % E("window.__ids"))
    ok(any("2 entries are marked Possible repeat" in t and "not posted" in t for t in toasts()), "and says why the 2 were not posted (%s)" % toasts()[-1:])
    probs = E("bankExportProblems(B().rows.filter(r => r.state === 'ready'))")
    ok(any("Possible repeat" in x for x in probs), "the Tally file waits for them too (%s)" % probs[:1])
    pr = E("postRows(CO()).filter(x => x.kind === 'bank').map(x => x.state[0])")
    ok(pr.count("Possible repeat — check") == 2 and pr.count("Waiting for Tally") == 1, "the Post page lists them as Possible repeat — check (%s)" % pr)
    wid = E("B().rows.find(r => r.date === '2026-04-21').id")
    # the drawer is open only while its line is on the screen (f0080c44e): the line is shown first, in All
    E("(id) => { B().filter = 'all'; B().drawer = id; render(); }", wid); pg.wait_for_timeout(400)
    dr = E("(document.querySelector('[data-bank-drawer]') || {}).innerText || ''")
    ok("Possible repeat — check" in dr and not E("document.querySelector('[data-bank-drawer] [data-drawer-act=post]')") and E("!!document.querySelector('[data-bank-drawer] [data-rep-keep]')"),
       "the line's drawer: Possible repeat — check, Keep it / It's a repeat, no Post (%s)" % dr[:80].replace("\n", " "))
    E("() => { B().drawer = null; render(); }")

    print("== 3. Keep it / It's a repeat / Bring back")
    c2, c1 = E("B().rows.find(r => r.date === '2026-04-28').id"), E("B().rows.find(r => r.date === '2026-04-21').id")
    E("() => { B().filter = 'all'; render(); }"); pg.wait_for_timeout(300)
    pg.click("[data-rep-keep='%s']" % c2); pg.wait_for_timeout(300)
    ok(E("(id) => B().rows.find(r => r.id === id).rep.ok", c2) is True and E("document.querySelectorAll('[data-weak]').length") == 1, "Keep it on a marked line: confirmed")
    E("postBankToTally()"); pg.wait_for_timeout(500)
    ok(sorted(E("window.__ids") or []) == sorted([c2, d]), "now it is posted with the new line (%s)" % E("window.__ids"))
    pg.click("[data-rep-repeat='%s']" % c1); pg.wait_for_timeout(300)
    s3 = st()
    REPS = "B().rows.filter(BankOverlap.isRepeat).map(r => r.id)"; HIDS = "B().rows.filter(BankOverlap.isHeld).map(r => r.id)"
    ok(E("B().rows.length") == 7 and E("(id) => B().rows.findIndex(r => r.id === id)", c1) == 4 and E(REPS) == [c1] and s3["n"] == 2 and not E("(id) => bankVisibleRows().some(r => r.id === id)", c1),
       "It's a repeat on a marked line: kept in its place, out of the books (%s)" % E(REPS))
    E("(id) => BankOverlap.repeat(id)", c2); pg.wait_for_timeout(200)
    ok(E("(id) => B().rows.find(r => r.id === id).state", c2) != "ignored" and E(REPS) == [c1], "the line's own state decides: a kept line is not put aside by a stale screen")
    a = held[0]["id"]; bb = held[2]["id"]
    pg.click("[data-held-keep='%s']" % a); pg.wait_for_timeout(300)
    s3 = st()
    ok(E("B().rows[0].id") == a and E("B().rows[0].state") in ("attention", "suggested", "ready", "intally") and E("(id) => bankVisibleRows().some(r => r.id === id) || bankTabOf(B().rows[0]) !== 'aside'", a) and E("(f) => B().keys[f]", held[0]["fp"]) == sid3 and s3["n"] == 3 and s3["from"] == "2026-04-02",
       "Keep it on a held line: into the books in its place by date, with its key; the statement's dates follow (%s)" % [E("B().rows[0].id"), s3["n"], s3["from"]])
    pg.click("[data-held-repeat='%s']" % bb); pg.wait_for_timeout(300)
    s3 = st()
    ok(E(HIDS) == [held[1]["id"], held[3]["id"]] and E(REPS) == [bb, c1] and E("B().rows.length") == 7, "It's a repeat on a held line: kept aside, in its place")
    pg.click("[data-repeats] > summary"); pg.click("[data-rep-back='%s']" % bb); pg.wait_for_timeout(300)
    s3 = st()
    ok(E(HIDS) == [held[1]["id"], bb, held[3]["id"]] and E(REPS) == [c1], "Bring back: held again, to choose")
    E("saveBank({rows: true, stmts: true})"); pg.wait_for_timeout(1300)
    E("(async () => { S.bank = null; await loadBank('zzov1'); await openStatement('%s'); })()" % sid3); wait(pg, "B() && !B().loading && B().cur === '%s'" % sid3); pg.wait_for_timeout(400)
    s3 = st()
    ok(len(E(HIDS)) == 3 and len(E(REPS)) == 1 and E("B().rows.length") == 7 and E("bankVisibleRows().length") + 0 >= 0 and s3["n"] == 3 and E("(id) => B().rows.find(r => r.id === id).rep.ok", c2) is True, "after a reload: held 3, repeats 1, 3 lines in the books, the confirmation kept")
    E("cloudPush()"); pg.wait_for_timeout(800)
    rec = E("(sid) => (Object.values(__db).find(r => r.kind === 'bank_stmt' && r.id.endsWith(':' + sid)) || {}).data || null", sid3)
    rws = E("(sid) => (Object.values(__db).find(r => r.kind === 'bank_rows' && r.id.endsWith(':' + sid + ':0')) || {}).data || null", sid3)
    ok(rec and "held" not in rec and "repeats" not in rec and rec.get("n") == 3 and rws and len(rws["rows"]) == 7 and sum(1 for r in rws["rows"] if r.get("rep") and r["state"] == "ignored" and (r["rep"].get("gone") or not r["rep"].get("ok"))) == 4,
       "the firm account's copy: the lines carry their marks (bank_rows, 7 lines, 4 aside); the statement record holds no list of them")
    rec2 = E("(sid) => (Object.values(__db).find(r => r.kind === 'bank_stmt' && r.id.endsWith(':' + sid)) || {}).data || null", s2["id"])
    ok(rec2 and len(rec2.get("dupIds") or []) == 6, "and the skipped lines' list (bank_stmt of May)")
    kinds = sorted(set(E("Object.values(__db).map(r => r.kind)")))
    ok(kinds == ["bank_meta", "bank_rows", "bank_stmt"] or set(kinds) >= {"bank_meta", "bank_rows", "bank_stmt"} and not [k for k in kinds if k.startswith("bank_") and k not in ("bank_meta", "bank_rows", "bank_stmt")], "the same kinds of record as before (%s)" % kinds)

    print("== 3b. one posting check: Undo, Bring back, an older version's Restore; the reconciliation")
    E("() => { window.__exact0 = window.exactLedger; window.exactLedger = (v) => v; B().filter = 'all'; render(); }")
    POST = "(async () => { window.__ids = null; await postBankToTally(); return window.__ids; })()"
    def blocked(i): return i not in (E(POST) or []) and E("(id) => bankRepOpen(B().rows.find(r => r.id === id))", i) is True
    def buttons(i): pg.wait_for_timeout(250); return E("(id) => !!document.querySelector(`[data-rep-keep='${id}']`) && !!document.querySelector(`[data-rep-repeat='${id}']`)", i)
    # A: a line marked Possible repeat, a ledger picked, It's a repeat, Undo
    E("(id) => { const r = B().rows.find(x => x.id === id); r.rep = {kind: 'weak', of: '2026-04-28', ofId: 'x', why: 'same amount on the same date'}; r.state = 'attention'; r.ledger = ''; B().undo = null; render(); }", c2)
    E("(id) => bankSetLedger(id, 'Some Ledger')", c2); pg.wait_for_timeout(200)
    ok(E("!!(B().undo && B().undo.snaps.some(s => s.rep && s.rep.kind === 'weak' && !s.rep.ok))"), "A: picking a ledger keeps the mark in the Undo snapshot")
    E("() => { window.__u = B().undo; }"); E("(id) => BankOverlap.repeat(id)", c2); pg.wait_for_timeout(200)
    ok(E("B().undo") is None, "A: It's a repeat clears the Undo")
    E("undoBank()"); ok(E("(id) => bankAside(B().rows.find(r => r.id === id))", c2) is True and c2 not in (E(POST) or []), "A: Undo then does nothing: the line stays aside, not posted")
    E("() => { B().undo = window.__u; undoBank(); const r = B().rows.find(x => x.id === '%s'); r.ledger = 'Some Ledger'; r.state = 'ready'; render(); }" % c2)
    ok(blocked(c2) and buttons(c2), "A: even an Undo from before: the line comes back with its mark, not posted, Keep it / It's a repeat shown")
    # B: ... It's a repeat, Bring back, Undo
    E("(id) => { const r = B().rows.find(x => x.id === id); r.state = 'attention'; r.ledger = ''; B().undo = null; bankSetLedger(id, 'Some Ledger'); window.__u = B().undo; }", c2)
    E("(id) => BankOverlap.repeat(id)", c2); E("(id) => BankOverlap.back(id)", c2); pg.wait_for_timeout(200)
    ok(E("B().undo") is None and E("(id) => BankOverlap.isHeld(B().rows.find(r => r.id === id))", c2) is True, "B: Bring back: held, and the Undo cleared")
    E("() => { B().undo = window.__u; undoBank(); const r = B().rows.find(x => x.id === '%s'); r.state = 'ready'; render(); }" % c2)
    ok(blocked(c2) and buttons(c2), "B: an Undo from before: not posted, Keep it / It's a repeat shown")
    # an older version's Restore of a held line: state back in the books, the mark still strong and not confirmed
    o = held[3]["id"]
    E("(id) => { const r = B().rows.find(x => x.id === id); r.state = 'ready'; r.ledger = 'Some Ledger'; render(); }", o)
    ok(blocked(o) and buttons(o) and "looks like the entry of 15-Apr-2026" in E("(id) => document.querySelector(`[data-weak='${id}']`).innerText", o), "an older version's Restore: not posted, Possible repeat — check with Keep it / It's a repeat")
    ok(any("Possible repeat" in x for x in E("bankExportProblems(B().rows.filter(r => r.state === 'ready'))")) and E("(id) => postRows(CO()).find(x => x.id === id).state[0]", o) == "Possible repeat — check", "and the Tally file and the Post page agree")
    pg.click("[data-rep-keep='%s']" % o); pg.wait_for_timeout(300)
    ok(o in (E(POST) or []), "Keep it: now it is posted")
    # a marked line that becomes ready while the posting waits (its ledger confirmed meanwhile): checked again at the end
    d = E("B().rows.find(r => r.date === '2026-06-02').id")
    fin = E("""async ([c, d]) => {
      const names = ['ensureTallyCompany', 'bankSentHeal', 'syncLedgersFromTally', 'bankLedgerReady', 'syncBankBookFromTally', 'tallyCall', 'scanStatementInTally', 'isOwnBank', 'dropOwnBank', 'bankGoneAsk'];
      const sv = {}; names.forEach(n => { sv[n] = window[n]; });
      const r = B().rows.find(x => x.id === c), dr = B().rows.find(x => x.id === d);
      r.rep = {kind: 'weak', of: '2026-04-28', ofId: 'x', why: 'test'}; r.state = 'attention'; r.ledger = 'Some Ledger'; dr.state = 'ready'; dr.ledger = 'Some Ledger';
      window.__final = []; B().ledgers.live = false;
      window.ensureTallyCompany = async () => 'ZZ TEST'; window.bankSentHeal = async () => ({n: 0}); window.bankGoneAsk = async (b, ids) => ids;
      window.syncLedgersFromTally = async () => { r.state = 'ready'; };
      window.bankLedgerReady = () => 'Demo Bank A/c'; window.syncBankBookFromTally = async () => {}; window.tallyCall = async () => ({vouchers: []});
      window.scanStatementInTally = async () => ({extra: [], wrongDate: []});
      window.isOwnBank = (x) => { window.__final.push(x.id); return true; }; window.dropOwnBank = () => {};
      try { await postBankToTally(); } finally { names.forEach(n => { window[n] = sv[n]; }); B().busy = ''; }
      return window.__final; }""", [c2, d])
    ok(d in fin and c2 not in fin, "a marked line made ready while the posting waited is checked again and not sent (sent: %s)" % fin)
    # a line already posted / already in Tally is never set aside
    for stt in ("sent", "intally"):
        E("([id, s]) => { const r = B().rows.find(x => x.id === id); r.rep = {kind: 'weak', of: '2026-04-28', ofId: 'x', why: 'test'}; r.state = s; render(); }", [c2, stt])
        pg.wait_for_timeout(250)
        E("(id) => BankOverlap.repeat(id)", c2); pg.wait_for_timeout(200)
        ok(E("(id) => bankRepOpen(B().rows.find(r => r.id === id))", c2) is False and E("(id) => B().rows.find(r => r.id === id).state", c2) == stt and not E("(id) => bankAside(B().rows.find(r => r.id === id))", c2)
           and not E("(id) => !!document.querySelector(`[data-rep-keep='${id}'],[data-rep-repeat='${id}']`)", c2), "a line %s: no Keep it / It's a repeat, and It's a repeat refused (it stays %s)" % ("already posted" if stt == "sent" else "already in Tally", stt))
    E("(id) => { const r = B().rows.find(x => x.id === id); r.state = 'ready'; r.rep.ok = true; render(); }", c2)
    # the reconciliation: lines set aside are not the statement's entries, never take a Tally voucher
    E("(id) => { B().rows.find(x => x.id === id).state = 'ignored'; B().rows.find(x => x.id === id).rep = {kind: 'strong', of: '2026-04-15', ofId: 'y', why: 'test'}; }", o)
    aside = E("B().rows.filter(bankAside).map(r => r.id)")
    R = E("""async () => { const sv = [window.ensureTallyCompany, window.tallyBankBalance, Bridge.call];
      CO().bankAccounts[0].ledger = 'Demo Bank A/c';
      window.ensureTallyCompany = async () => 'ZZ TEST'; window.tallyBankBalance = async () => ({close: 0, how: 'test'});
      Bridge.call = async () => ({vouchers: [{date: '20260409', guid: 'g1', type: 'Payment', number: '7', entries: [{ledger: 'Demo Bank A/c', amount: '5000'}, {ledger: 'Cash', amount: '-5000'}]},
                                             {date: '20260405', guid: 'g2', type: 'Payment', number: '8', entries: [{ledger: 'Demo Bank A/c', amount: '1200'}, {ledger: 'Beta', amount: '-1200'}]}]});
      try { const R = await reconcileBank({stay: true}); return R && {missing: R.missing, extra: R.extra.length, pairs: R.pairs}; }
      finally { [window.ensureTallyCompany, window.tallyBankBalance, Bridge.call] = sv; S.recon = null; } }""")
    ok(R and not set(R["missing"]) & set(aside) and R["extra"] == 2 and R["pairs"] == 0 and all(E("(id) => B().rows.find(r => r.id === id).state", i) == "ignored" for i in aside),
       "the reconciliation: the %d lines set aside are not left out, take no Tally voucher (both Tally entries stay unpaired), stay aside (%s)" % (len(aside), R))
    E("() => { window.exactLedger = window.__exact0; B().filter = 'review'; render(); }")

    print("== 4. two identical lines on one day, no balance")
    E(OPEN, "zzov2"); wait(pg, "B() && B().cid === 'zzov2' && !B().loading")
    up(csv(A2[0], A2[1], I1), "jan-a.csv", 0)
    r = E("B().rows.map(r => r.fp)")
    ok(len(r) == 3 and len(set(r)) == 3 and E("B().rows.filter(r => r.narr === 'CASH DEPOSIT BY SELF').length") == 2, "both identical lines are kept, each with its own fingerprint (%d)" % len(r))
    up(csv(A2[0], A2[1], I2), "jan-b.csv", 1)
    ok(st()["dupRows"] == 3 and E("B().rows.length") == 1, "the same two again in a later file: both skipped, one by one (skipped %s, added %s)" % (st()["dupRows"], E("B().rows.length")))
    up(csv(A2[0], A2[1], I3), "jan-c.csv", 2)
    ok(st()["dupRows"] == 1 and E("B().rows.length") == 1 and E("B().rows[0].narr").startswith("NEFT CR-THREE"), "a file with one of them: only that one is skipped (%s)" % st()["dupRows"])

    print("== 5. the join check")
    E(OPEN, "zzov3"); wait(pg, "B() && B().cid === 'zzov3' && !B().loading")
    up(csv(A3[0], A3[1], J1, ("01/01/2026", "31/01/2026")), "jan.csv", 0)
    up(csv(A3[0], A3[1], J2, ("01/03/2026", "31/03/2026")), "mar.csv", 1)
    gap = E("(document.querySelector('[data-join-gap]') || {}).innerText || ''"); days = E("(document.querySelector('[data-join-days]') || {}).innerText || ''")
    ok("1,500.00 difference between 28-Jan-2026 and 03-Mar-2026" in gap, "the gap is flagged: %s" % gap[:140])
    ok("No statement for 01-Feb-2026 to 28-Feb-2026" in days, "and the missing days: %s" % days[:140])

    print("== 6. a deleted statement uploaded again")
    j1 = st(0)["id"]
    E("() => { window.confirmTyped = async () => ({reason: 'test'}); }")
    E("(async (sid) => deleteStatement(sid))('%s')" % j1); pg.wait_for_timeout(1200)
    up(csv(A3[0], A3[1], J1, ("01/01/2026", "31/01/2026")), "jan.csv", 1)
    s6 = st()
    ok(s6["n"] == 2 and not s6.get("dupRows") and not s6.get("held") and E("B().rows.length") == 2, "all its lines come in again, none held or skipped (%s)" % [s6["n"], s6.get("dupRows"), len(s6.get("held") or [])])

    print("== 7. a reference names one entry; syncing after It's a repeat")
    E(OPEN, "zzov5"); wait(pg, "B() && B().cid === 'zzov5' && !B().loading")
    up(csv(A5[0], A5[1], K1, ("01/03/2026", "31/03/2026")), "mar-rent.csv", 0)
    say = up(csv(A5[0], A5[1], K2, ("01/04/2026", "30/04/2026")), "apr-rent.csv", 1)
    ok(not E(HIDS) and E("B().rows.length") == 3 and not E("B().rows.some(r => r.rep)"),
       "monthly rent to the same account (31-Mar, 30-Apr), the same text in the Chq/Ref column a day apart, the loan number on every EMI: none held or marked (%s)" % E("JSON.stringify(B().rows.map(r => r.rep || null))"))
    ok(E("BankOverlap.refKey('TRANSFER TO 50100999998888')") == "" and E("BankOverlap.refKey('50100999998888')") == "" and E("BankOverlap.refKey('004512')") == "C:4512" and E("BankOverlap.refKey('012', true)") == "" and E("BankOverlap.refKey('AXISN26092000111')") == "U:AXISN26092000111",
       "references: words and account-shaped numbers are not; a cheque number is a number of 4 digits or more; a UTR is")
    E(OPEN, "zzov6"); wait(pg, "B() && B().cid === 'zzov6' && !B().loading")
    up(csv(A6[0], A6[1], L0), "jun-a.csv", 0)
    up(csv(A6[0], A6[1], L1), "jun-b.csv", 1)
    sid6 = st()["id"]
    w0 = E("B().rows[0].id")
    ok(E("B().rows.length") == 305 and E("B().rows[0].rep && B().rows[0].rep.kind") == "weak", "a statement of 305 lines (two sync parts), its first line marked Possible repeat")
    E("cloudPush()"); pg.wait_for_timeout(900)
    pre = E("JSON.parse(JSON.stringify(B().rows))")
    E("() => { B().filter = 'all'; render(); }"); pg.wait_for_timeout(300)
    E("(id) => BankOverlap.repeat(id)", w0); pg.wait_for_timeout(300)
    E("cloudPush()"); pg.wait_for_timeout(900)
    parts = E("(sid) => Object.values(__db).filter(r => r.kind === 'bank_rows' && r.id.split(':')[1] === sid).map(r => JSON.parse(JSON.stringify(r)))", sid6)
    ok(sorted(p_["id"].split(":")[2] for p_ in parts) == ["0", "1"] and sum(len(p_["data"]["rows"]) for p_ in parts) == 305, "the firm account holds 2 parts, 305 lines (%s)" % [len(p_["data"]["rows"]) for p_ in parts])
    # the other computer: it held the lines before It's a repeat, and now applies the parts sent after it
    got = E("""async ([sid, pre, parts]) => {
      const key = 'stmt:zzdevB:' + sid; await BankDB.set(key, pre);
      for (const p of parts) await cloudApplyBankPart(Object.assign({}, p, {id: p.id.replace(/^[^:]+/, 'zzdevB')}));
      return (await BankDB.get(key)) || []; }""", [sid6, pre, parts])
    ids = [r["id"] for r in got]
    ok(len(got) == 305 and len(set(ids)) == 305 and ids == [r["id"] for r in pre], "the other computer: 305 lines, each once, in the same places (%d lines, %d different)" % (len(got), len(set(ids))))
    postable = [r for r in got if not (r.get("rep") and r["state"] == "ignored")]
    ok(len(postable) == 304 and got[0]["id"] == w0 and got[0]["state"] == "ignored" and got[0]["rep"].get("gone"), "and the repeat is kept aside there too: 304 lines in the books, none twice")
    ok(E("B().rows.length") == 305 and E("bankVisibleRows().length") == 304, "here: 305 lines held, 304 in the books")
    # (review 2 of next-fix-bank-plus) overlapping uploads where a day returns to the same balance (made-up CSVs)
    print("== overlaps: a day returning to the same balance")
    def csv7(lines, fmt):
        out = ["Sample Demo Bank Ltd", "Account No : 123456789012", "Date,Narration,Withdrawal,Deposit,Balance"]
        for d, n, dr, cr, bal in lines: out.append("%s,%s,%s,%s,%.2f" % (d, fmt(n), ("%.2f" % dr) if dr else "", ("%.2f" % cr) if cr else "", bal))
        return "\n".join(out) + "\n"
    B0 = 50000.00
    def run7(uploads, cid):
        E("""async (cid) => { const c = newCompany({name: "ZZ Overlap " + cid}); c.id = cid; c.bankAccounts = [{id: "a1", bank: "Sample Demo Bank", acct: "123456789012", last4: "9012", ledger: "Demo Bank"}];
          S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; await openCompany(c.id); goClient('bank'); }""", cid)
        pg.wait_for_function("() => B() && !B().loading", timeout=20000)
        for name, text in uploads:
            E("async ([t, n]) => { await uploadStatements([new File([t], n, {type: 'text/csv'})]); }", [text, name]); pg.wait_for_timeout(1200)
        return E("""(async () => { const out = []; for (const s of B().stmts){ const l = (await BankDB.get('stmt:' + B().cid + ':' + s.id)) || (B().cur === s.id ? B().rows : []); l.forEach(r => { if (!bankAside(r)) out.push([r.date, r.debit - r.credit, r.balance]); }); } return out.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0); })()""")
    X1, X2, Y1, Y2 = ("15/10/2026", "REV-A", 500, 0, B0 - 500), ("15/10/2026", "REV-A BACK", 0, 500, B0), ("15/10/2026", "REV-B", 2000, 0, B0 - 2000), ("15/10/2026", "REV-B BACK", 0, 2000, B0)
    pre7, post7 = [("14/10/2026", "OPENING SIDE", 0, 1000, B0)], [("16/10/2026", "CHQ 000111", 300, 0, B0 - 300)]
    f1 = lambda n: "TO " + n + " VIA MOBILE BANKING REF 6112223334"; f2 = lambda n: "UPI/" + n.replace(" ", "/") + "/6112223334"
    day15 = lambda got: sorted(x[1] for x in got if x[0] == "2026-10-15")
    got = run7([("mini.csv", csv7([Y1, Y2] + post7, f1)), ("full.csv", csv7(pre7 + [X1, X2, Y1, Y2] + post7, f2))], "zzov1")
    ok(day15(got) == [-2000, -500, 500, 2000], "the later part of a day, then the whole statement: every line once, none set aside wrongly (%s)" % day15(got))
    got = run7([("mini.csv", csv7(pre7 + [X1, X2], f1)), ("full.csv", csv7(pre7 + [X1, X2, Y1, Y2] + post7, f2))], "zzov2")
    ok(day15(got) == [-2000, -500, 500, 2000], "its mirror, the first part of the day first (%s)" % day15(got))
    got = run7([("a.csv", csv7(pre7 + [X1, X2, Y1, Y2], f1)), ("b.csv", csv7([Y1, Y2] + post7, f2))], "zzov3")
    oct = lambda got: [x for x in got if "2026-10-14" <= x[0] <= "2026-10-16"]
    ok(day15(got) == [-2000, -500, 500, 2000] and len(oct(got)) == 6, "two adjoining periods sharing the end of a day: each line once (%s)" % oct(got))
    got = run7([("a.csv", csv7(pre7 + [X1, X2], f1)), ("b.csv", csv7(pre7 + [X1, X2, Y1, Y2], f2)), ("c.csv", csv7([Y1, Y2] + post7, f1))], "zzov4")
    ok(day15(got) == [-2000, -500, 500, 2000] and len(oct(got)) == 6, "the balance returning twice in a day over three uploads: each line once (%s)" % oct(got))
    # (review 3) a line set aside as a repeat of a misread line while that line's own correct reading is added: the line
    # set aside was lost. Paired only when exactly one new line and exactly one misread line share the date and balance.
    # A concrete case, then a brute force of made-up uploads with known truth (BankOverlap.take, as an upload calls it)
    print("== overlaps: a misread line and two lines of its date and balance; a brute force")
    BF = """async ([n, seed]) => {
      let x = seed >>> 0; const R = () => (x = (x * 1664525 + 1013904223) >>> 0) / 4294967296, pick = a => a[Math.floor(R() * a.length)];
      const acc = {id: "bfacc", bank: "Demo Bank", acct: "001234567890"}, chk0 = {okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: null};
      const run = async (uploads, cid) => {
        const ctx = {cid, keys: {}, stmts: []}, got = [];
        for (let u = 0; u < uploads.length; u++){
          const sid = cid + "s" + u, rows = uploads[u].map(r => Object.assign({}, r));
          const res = await BankOverlap.take({rows, meta: {}}, acc, ctx, sid, "Demo Co", Object.assign({bad: rows.filter(r => r.balOk === false).length}, chk0), {name: sid + ".pdf"}, sid);
          await BankDB.set("stmt:" + cid + ":" + sid, res.rows); Object.assign(ctx.keys, res.nk); ctx.stmts.push(res.st); got.push(res.rows);
        }
        return got;
      };
      // books: every line not set aside, of every upload; lost: a true line the books lack, read right or (held) not; twin: a line set aside as a
      // repeat of a line read with another amount whose own correct reading was added
      const judge = (truth, got) => {
        // (a line the books lack by name but hold by value, as often as the truth has it: two lines alike, either one kept)
        const books = [].concat(...got).filter(r => !bankAside(r)), key = r => [r.date, r.debit, r.credit, r.balance].join("|"), cnt = (l, k) => l.filter(r => key(r) === k).length;
        const lost = truth.filter(t => !books.some(r => r.t === t.t) && cnt(books, key(t)) < cnt(truth, key(t))).map(t => t.t);
        const all = [].concat(...got), byId = new Map(all.map(r => [r.id, r])), last = got[got.length - 1];
        const of = r => r.rep && r.rep.ofId && byId.get(r.rep.ofId);
        const twin = last.filter(r => bankAside(r) && of(r) && of(r).t !== r.t && !(of(r).debit === r.debit && of(r).credit === r.credit) && last.some(q => !bankAside(q) && q.t === of(r).t));
        return {lost, twin: twin.map(r => r.t + " as " + byId.get(r.rep.ofId).t)};
      };
      const out = {cases: 0, lost: [], twin: [], aside: 0};
      // the concrete case: the earlier reading lacks L1 (left out, or its statement starts after it) and misread L3 (held)
      const D = "2026-07-15", T0 = [{t: "L0", date: "2026-07-14", narr: "NEFT OPENING DEMO", debit: 0, credit: 1000, balance: 1000}, {t: "L1", date: D, narr: "CASH DEP BRANCH", debit: 0, credit: 700, balance: 1700},
        {t: "L2", date: D, narr: "CHQ 104512 DEMO", debit: 200, credit: 0, balance: 1500}, {t: "L3", date: D, narr: "CASH DEP COUNTER", debit: 0, credit: 200, balance: 1700}, {t: "L4", date: "2026-07-16", narr: "NEFT DEMO TRADERS", debit: 300, credit: 0, balance: 1400}];
      for (const v of [0, 1]){
        const e = T0.filter(r => r.t !== "L1" && r.t !== "L4" && (v === 0 || r.t !== "L0")).map(r => Object.assign({}, r, r.t === "L3" ? {credit: 2000, balOk: false} : {balOk: true}));
        const got = await run([e, T0.map(r => Object.assign({}, r, {narr: r.narr + " REF", balOk: true}))], "zzbfc" + v), j = judge(T0, got);
        out["concrete" + v] = {lost: j.lost, twin: j.twin, l1: [].concat(...got).filter(r => !bankAside(r) && r.t === "L1").length};
      }
      // the brute force: a day or three, amounts from a few values (a day returns to a balance often), two or three uploads:
      // earlier readings that leave lines out (a start mid-day, a line skipped) and misread some (another amount, held),
      // then the whole statement read right
      for (let k = 0; k < n; k++){
        const nL = 3 + Math.floor(R() * 6), days = 1 + Math.floor(R() * 3), T = []; let b = 10000;
        for (let i = 0; i < nL; i++){ const a = pick([200, 500, 700, 200, 500]), cr = R() < 0.5; b += cr ? a : -a;
          T.push({t: "T" + i, date: "2026-08-" + String(10 + Math.floor(i * days / nL)).padStart(2, "0"), narr: pick(["CASH DEP", "UPI DEMO", "CHQ 1045", "NEFT SAMPLE", "IMPS TEST"]) + " " + i, debit: cr ? 0 : a, credit: cr ? a : 0, balance: b}); }
        const reading = () => { const from = R() < 0.4 ? Math.floor(R() * nL) : 0, to = R() < 0.3 ? from + Math.floor(R() * (nL - from)) + 1 : nL;
          return T.slice(from, to).filter(() => R() > 0.2).map(r => R() < 0.3 ? Object.assign({}, r, R() < 0.5 ? {debit: r.credit, credit: r.debit} : {debit: r.debit && r.debit * 10, credit: r.credit && r.credit * 10}, {balOk: false}) : Object.assign({}, r, {balOk: true})); };
        const ups = [reading()]; if (R() < 0.4) ups.push(reading()); ups.push(T.map(r => Object.assign({}, r, {narr: r.narr + " REF", balOk: true})));
        const got = await run(ups.filter(u => u.length), "zzbf" + k), j = judge(T, got);
        out.cases++; out.aside += got[got.length - 1].filter(r => bankAside(r)).length;
        if (j.lost.length) out.lost.push(k + ": " + j.lost.join(", ")); if (j.twin.length) out.twin.push(k + ": " + j.twin.join(", "));
      }
      // (review 5) an account crossing zero within a day, balances printed with their sign: D x to +b, W x to -b (one line's
      // balance the mirror of another's), two adjoining uploads cut anywhere, nothing misread: never a line missing
      out.cross = 0; out.crossLost = []; out.crossMarked = 0;
      for (let k = 0; k < n / 2; k++){
        const nL = 4 + Math.floor(R() * 6), T = []; let b = -pick([500, 250, 1000]);
        for (let i = 0; i < nL; i++){ const a = R() < 0.6 ? Math.abs(b) * 2 : pick([200, 500, 700]), cr = R() < 0.6 ? b < 0 : R() < 0.5; b += cr ? a : -a;
          T.push({t: "C" + i, date: "2026-09-" + String(10 + Math.floor(i / 3)).padStart(2, "0"), narr: pick(["CASH DEP", "UPI DEMO", "NEFT SAMPLE"]) + " " + i, debit: cr ? 0 : a, credit: cr ? a : 0, balance: b}); }
        // (two lines of one date, side, amount and balance are the same line to every reader, the base's too: not this family)
        const sig = r => [r.date, r.debit, r.credit, r.balance].join("|"); if (new Set(T.map(sig)).size < T.length){ k--; continue; }
        const cut = 1 + Math.floor(R() * (nL - 1)), got = await run([T.slice(0, cut).map(r => Object.assign({}, r, {balOk: true})), T.slice(cut).map(r => Object.assign({}, r, {narr: r.narr + " REF", balOk: true}))], "zzcx" + k), j = judge(T, got);
        out.cross++; if (j.lost.length) out.crossLost.push(k + ": " + j.lost.join(", ")); out.crossMarked += got[1].filter(r => r.rep).length;
      }
      return out; }"""
    bf = E(BF, [600, 20261204])
    for v, nm in [(0, "L1 left out of the earlier reading"), (1, "the earlier statement starts after L1")]:
        c = bf["concrete%d" % v]
        ok(c["l1"] == 1 and not c["lost"] and not c["twin"], "%s, L3 misread there, L1 and L3 of one date and balance: L1 kept in the books (%s)" % (nm, c))
    ok(bf["cross"] >= 250 and not bf["crossLost"] and not bf["crossMarked"], "%d accounts crossing zero within a day (a balance the mirror of another's), two adjoining uploads: no line missing, none marked a repeat (%s lost: %s; %s marked)" % (bf["cross"], len(bf["crossLost"]), bf["crossLost"][:3], bf["crossMarked"]))
    ok(bf["cases"] >= 500 and not bf["lost"], "%d made-up uploads of two or three readings: no line ever missing from the books (%s lost: %s)" % (bf["cases"], len(bf["lost"]), bf["lost"][:3]))
    ok(not bf["twin"], "never a line set aside as a repeat while the line it repeats is added again (%s: %s; %d set aside in all)" % (len(bf["twin"]), bf["twin"][:3], bf["aside"]))
    # review 6 (made-up): a line kept with "Keep it" is matched to its own reading again (it was added twice); a line marked
    # a repeat whose mark is still open does not stop the line it repeats being matched exactly (the base held it aside); a
    # "+" statement the base read (its deposit read with another amount, "+X" in the narration, its balance in credit)
    # uploaded again and read as an overdraft is never added unmarked; a line read with another amount is paired with a new
    # one only on evidence (else added, unmarked, as the base added it)
    print("== review 6: Keep it, open marks, a '+' statement read again, pairing only on evidence")
    R6 = """async () => {
      const acc = {id: "r6acc", bank: "Demo Bank", acct: "009900112233"}, chk0 = {bad: 0, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: null};
      const run = async (uploads, cid, answer) => {
        const ctx = {cid, keys: {}, stmts: []}, all = [];
        for (let u = 0; u < uploads.length; u++){
          const sid = cid + "s" + u, rows = uploads[u].map(r => Object.assign({}, r));
          const res = await BankOverlap.take({rows, meta: {}}, acc, ctx, sid, "Demo Co", Object.assign({}, chk0), {name: sid + ".pdf"}, sid);
          // the person answers each mark the true way: a real line kept (Keep it), a repeat put aside (It's a repeat)
          if (answer){ const inBooks = new Set(all.filter(q => !bankAside(q)).map(q => q.t)); res.rows.forEach(x => { if (!x.rep) return; if (inBooks.has(x.t)){ x.rep = Object.assign({}, x.rep, {gone: "now"}); delete x.rep.ok; x.state = "ignored"; } else { x.rep = Object.assign({}, x.rep, {ok: true}); if (x.state === "ignored") x.state = "attention"; } }); }
          await BankDB.set("stmt:" + cid + ":" + sid, res.rows); Object.assign(ctx.keys, res.nk); ctx.stmts.push(res.st); all.push(...res.rows);
        }
        return all;
      };
      const books = (all, t) => all.filter(r => !bankAside(r) && r.t === t).length, fmt = (rows, k) => rows.map(r => Object.assign({}, r, {narr: k ? "TRF " + r.narr.toLowerCase().replace(/ /g, "/") : r.narr, balOk: r.balOk === false ? false : true}));
      const out = {};
      // Keep it: one day's balance returns to the same figure; the second upload's real line T2 is held as a repeat of T0 and kept
      const T = [{t: "T0", date: "2026-05-05", narr: "UPI DR ORION 201", debit: 500, credit: 0, balance: 1000}, {t: "T1", date: "2026-05-05", narr: "NEFT CR VEGA 202", debit: 0, credit: 500, balance: 1500},
        {t: "T2", date: "2026-05-05", narr: "UPI DR LYRA 203", debit: 500, credit: 0, balance: 1000}, {t: "T3", date: "2026-05-05", narr: "NEFT CR CETUS 204", debit: 0, credit: 200, balance: 1200}];
      { const all = await run([fmt([T[0]], 0), fmt([T[1], T[2], T[3]], 0), fmt(T, 1)], "r6keep", true); out.keep = T.map(x => books(all, x.t)); }
      // an open mark: lines s2 held aside as repeats of s1's (not answered); then s3 holds s1's T5 again: matched to it, not added
      const U = %s;
      { const all = await run(U["147"], "r6open", false); out.open = ["T4", "T5", "T6", "T7", "T8"].map(t => books(all, t)); }
      { const all = await run(U["372"], "r6ev", false); const t3 = all.filter(r => r.t === "T3"); out.ev = {n: t3.filter(r => !bankAside(r)).length, rep: t3.map(r => r.rep || null)}; }
      // a "+" statement: the base read the deposit as 14,935.37 (another number on the line), "+14,161.66" left in the narration,
      // the balance in credit, the line held; uploaded again, read right: a deposit of 14,161.66, the balance an overdraft
      { const e = [{t: "P0", date: "2026-08-24", narr: "UPI DEMO SHOP 100", debit: 2000, credit: 0, balance: 127089.52, balOk: true}, {t: "P1", date: "2026-08-25", narr: "NEFT DEMO PARTY 101 +14,161.66", debit: 0, credit: 14935.37, balance: 112927.86, balOk: false}];
        const n = [{t: "P0", date: "2026-08-24", narr: "UPI/DEMO/SHOP/100", debit: 2000, credit: 0, balance: -127089.52}, {t: "P1", date: "2026-08-25", narr: "NEFT/DEMO/PARTY/101", debit: 0, credit: 14161.66, balance: -112927.86}];
        const all = await run([e, n], "r6plus", false), p1 = all.filter(r => r.t === "P1" && !bankAside(r) && !r.rep); out.plus = {unmarked: p1.length}; }
      // the same, the balance in credit both times: the base worked the amount out from the balances (601.46), the "+16,497.04"
      // left in the narration; read right now: the same line, held aside, never added unmarked
      { const e = [{t: "Q0", date: "2026-08-01", narr: "NEFT DEMO SUPPLIER 100 +16,497.04", debit: 0, credit: 601.46, balance: 166497.04, repaired: true, balOk: true}, {t: "Q1", date: "2026-08-01", narr: "UPI DEMO CUSTOMER 101", debit: 601.46, credit: 0, balance: 165895.58, balOk: true}];
        const n = [{t: "Q0", date: "2026-08-01", narr: "NEFT/DEMO/SUPPLIER/100", debit: 0, credit: 16497.04, balance: 166497.04}, {t: "Q1", date: "2026-08-01", narr: "UPI/DEMO/CUSTOMER/101", debit: 601.46, credit: 0, balance: 165895.58}];
        const all = await run([e, n], "r6same", false); out.same = all.filter(r => r.t === "Q0" && !bankAside(r) && !r.rep).length; }
      return out; }""" % json.dumps(UPS6)
    r6 = E(R6)
    ok(r6["keep"] == [1, 1, 1, 1], "a real line kept with Keep it, then the day uploaded again: every line once in the books, none added twice (%s)" % r6["keep"])
    ok(r6["open"] == [1, 1, 1, 1, 1], "a line marked a repeat, not yet answered: the line it repeats, uploaded again, is matched to it, never added a second time (%s)" % r6["open"])
    ok(r6["ev"]["n"] == 1 and not any(r6["ev"]["rep"]), "a line read with another amount and a new line of its date and balance, nothing showing they are the same: the new line added unmarked, as the base added it (%s)" % r6["ev"])
    ok(r6["same"] == 1, "a line the base read with an amount worked out from the balances, its printed amount in the narration ('+X'), uploaded again and read right: held aside, never added unmarked (%s in the books unmarked)" % r6["same"])
    ok(r6["plus"]["unmarked"] == 1, "a '+' statement the base read, uploaded again and read as an overdraft: its misread deposit is held aside or marked, never added unmarked a second time (%s)" % r6["plus"])
    # review 7 (made-up, the reviewer's brute force: tests/fixtures/bank_overlap_r7.json, each upload as read, meta.baseRead
    # where it was read as the reader before this branch read it): two overlapping uploads, one read the earlier way and one
    # this branch's way (seeds 372 and 1003): no line twice in the books, unmarked or marked to check; a real line the base
    # added cleanly (seed 310) is not marked to check without evidence
    print("== review 7: uploads read two ways over the same days, marks only on evidence")
    R7 = """async () => {
      const U = %s, acc = {id: "r7acc", bank: "Demo Bank", acct: "000000001234"}, chk0 = {bad: 0, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: null}, out = {};
      for (const k of Object.keys(U)){
        const ctx = {cid: "r7" + k, keys: {}, stmts: []}, all = [], says = [];
        for (let u = 0; u < U[k].length; u++){
          const sid = ctx.cid + "s" + u, rows = U[k][u].rows.map(r => Object.assign({}, r));
          const res = await BankOverlap.take({rows, meta: U[k][u].base ? {baseRead: true} : {}}, acc, ctx, sid, "Demo Co", Object.assign({}, chk0), {name: sid + ".pdf"}, sid);
          await BankDB.set("stmt:" + ctx.cid + ":" + sid, res.rows); Object.assign(ctx.keys, res.nk); ctx.stmts.push(res.st); all.push(...res.rows); says.push(res.say);
        }
        const books = all.filter(r => !bankAside(r) && r.t), n = t => books.filter(r => r.t === t).length;
        out[k] = {twiceUnmarked: [...new Set(books.filter(r => books.filter(q => q.t === r.t && !q.rep).length > 1).map(r => r.t))],
          weakRepeats: books.filter(r => r.rep && r.rep.kind === "weak" && n(r.t) > 1).map(r => r.t), weak: books.filter(r => r.rep && r.rep.kind === "weak").map(r => r.t),
          once: {T9: n("T9"), T38: n("T38"), T2: n("T2")}, says};
      }
      return out; }""" % json.dumps(json.load(open(os.path.join(HERE, "fixtures", "bank_overlap_r7.json"))))
    r7 = E(R7)
    ok(not r7["372"]["twiceUnmarked"] and r7["372"]["once"]["T9"] == 1, "seed 372: a line read right before, uploaded again read the earlier way ('+19,763.06' in its narration, another amount): never a second unmarked copy in the books (T9 %s times; twice unmarked: %s)" % (r7["372"]["once"]["T9"], r7["372"]["twiceUnmarked"]))
    ok(not r7["1003"]["twiceUnmarked"] and r7["1003"]["once"]["T38"] == 1, "seed 1003: the first line of an upload read the earlier way, its '+X' the earlier line's amount: never a second unmarked copy (T38 %s times; twice unmarked: %s)" % (r7["1003"]["once"]["T38"], r7["1003"]["twiceUnmarked"]))
    ok(not r7["372"]["weakRepeats"] and not r7["1003"]["weakRepeats"], "real repeats over the same days read two ways are set aside, never left in the books marked Possible repeat to confirm (372: %s; 1003: %s)" % (r7["372"]["weakRepeats"], r7["1003"]["weakRepeats"]))
    ok(all("Possible repeat" not in x and "choose Keep it" not in x for x in r7["372"]["says"][2:]) and "not added again" in r7["372"]["says"][2], "the upload read the earlier way says once that its lines were already here and are set aside, nothing to choose (%s)" % r7["372"]["says"][2:])
    ok(r7["310"]["once"]["T2"] == 1 and not r7["310"]["weak"], "seed 310: a real line the base added cleanly, mirrored by an earlier line with nothing to show they are one: added unmarked (T2 %s times; marked: %s)" % (r7["310"]["once"]["T2"], r7["310"]["weak"]))
    # review 8 (made-up: tests/fixtures/bank_overlap_r8.json, each upload as read, with the earlier reader's own reading of
    # the same file beside it, baseAlt, as readStatement keeps it): (a) a '+' statement read by the reader before this branch,
    # uploaded again after it (a fresh download, one of its lines then dropped and its balances read in credit): every line
    # already here is found again, never added a second time unmarked (the base skipped them all); (b) a day whose balance
    # came back to the same figure, split between two uploads read two ways (both orders): the real line is added as the
    # base added it, never set aside as the other's repeat
    print("== review 8: a statement read by the earlier reader uploaded again; two uploads read two ways over one day")
    R8 = """async () => {
      const U = %s, acc = {id: "r8acc", bank: "Demo Bank", acct: "000000001234"}, chk0 = {bad: 0, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: null}, out = {};
      for (const k of Object.keys(U)){
        const ctx = {cid: "r8" + k, keys: {}, stmts: []}, all = [], says = [];
        for (let u = 0; u < U[k].length; u++){
          const sid = ctx.cid + "s" + u, rows = U[k][u].rows.map(r => Object.assign({}, r)), alt = U[k][u].baseAlt;
          const parsed = {rows, meta: U[k][u].base ? {baseRead: true} : {}};
          if (alt) parsed.baseAlt = {rows: alt.rows.map(r => Object.assign({}, r)), meta: Object.assign({}, alt.meta)};
          const res = await BankOverlap.take(parsed, acc, ctx, sid, "Demo Co", Object.assign({}, chk0), {name: sid + ".pdf"}, sid);
          // (old: a statement uploaded on the build before this branch, which kept no baseRead)
          if (U[k][u].old) delete res.st.baseRead;
          await BankDB.set("stmt:" + ctx.cid + ":" + sid, res.rows); Object.assign(ctx.keys, res.nk); ctx.stmts.push(res.st); all.push(...res.rows); says.push(res.say);
        }
        const books = all.filter(r => !bankAside(r)), n = t => books.filter(r => r.t === t).length;
        const tagged = books.filter(r => r.t);
        out[k] = {twiceUnmarked: [...new Set(tagged.filter(r => tagged.filter(q => q.t === r.t && !q.rep).length > 1).map(r => r.t))], once: {T14: n("T14"), T16: n("T16")},
          marked: {T14: books.filter(r => r.t === "T14" && r.rep).length, T16: books.filter(r => r.t === "T16" && r.rep).length},
          markedOnce: [...new Set(tagged.filter(r => r.rep && tagged.filter(q => q.t === r.t).length === 1).map(r => r.t))], says,
          // (review 10) a line of the uploads that is not in the books at all (set aside as another line's repeat)
          lost: [...new Set(all.filter(r => r.t && !tagged.some(q => q.t === r.t)).map(r => r.t))]};
      }
      return out; }"""
    r8 = E(R8 % json.dumps(json.load(open(os.path.join(HERE, "fixtures", "bank_overlap_r8.json")))))
    for k in ("reup7", "reup45", "reup6", "reup5"):
        ok(not r8[k]["twiceUnmarked"], "%s: a statement the earlier reader read, uploaded again after this branch: no line in the books twice unmarked (%s; said: %s)" % (k, r8[k]["twiceUnmarked"], r8[k]["says"][-1]))
    ok(r8["z230"]["once"]["T16"] == 1 and not r8["z230"]["marked"]["T16"], "seed 230: a real line of a day whose balance came back to the same figure, in the upload read this branch's way: added unmarked, as the base added it (T16 %s times, marked %s; said: %s)" % (r8["z230"]["once"]["T16"], r8["z230"]["marked"]["T16"], r8["z230"]["says"][-1]))
    ok(r8["z230r"]["once"]["T14"] == 1 and not r8["z230r"]["marked"]["T14"], "seed 230, the other order: the real line in the upload read the earlier way is added unmarked, never 'already here, read another way' (T14 %s times, marked %s; said: %s)" % (r8["z230r"]["once"]["T14"], r8["z230r"]["marked"]["T14"], r8["z230r"]["says"][-1]))
    # review 9 (made-up: tests/fixtures/bank_overlap_r9.json, as review 8's): (a) a "+" statement read by the reader before
    # this branch, then a statement over part of the same days uploaded after it (the whole month after a part of it, an
    # earlier part, a later part): a line the earlier reader misread (its first line, a "+X" taken for the amount, a line it
    # held) is never added a second time unmarked beside that reading; (b) a real line the base added cleanly, beside an
    # earlier line of the same amount with the balance the other way round or on the other side (a day crossing zero), with
    # nothing but a neighbouring line or another pair to show they are one: added unmarked, never marked Possible repeat
    print("== review 9: an overlapping statement after one the earlier reader read; a real line beside its mirror")
    r9 = E(R8 % json.dumps(json.load(open(os.path.join(HERE, "fixtures", "bank_overlap_r9.json")))))
    for k, what in (("rb285sup", "the whole month after a part of it"), ("rb73earlier", "an earlier part"), ("rb58later", "a later part"), ("rb28earlier", "an earlier part, the line held")):
        ok(not r9[k]["twiceUnmarked"], "%s (%s) after a statement the earlier reader read: no line in the books twice unmarked (%s; said: %s)" % (k, what, r9[k]["twiceUnmarked"], r9[k]["says"][-1]))
    ok("T17" not in r9["ov38"]["markedOnce"] and not r9["ov38"]["twiceUnmarked"], "seed 38: a real line, an earlier line of its amount with the balance the other way round (the day crossed zero): added unmarked, as the base added it (marked: %s)" % r9["ov38"]["markedOnce"])
    ok("T5" not in r9["ov1076"]["markedOnce"], "seed 1076: a real line the upload starts with, beside an earlier line of its amount and balance on the other side: added unmarked, as the base added it (marked: %s)" % r9["ov1076"]["markedOnce"])
    # check round 1 of 06-Dec-2026 (made-up: tests/fixtures/bank_overlap_r10.json, as review 8's; the reviewers' generators):
    # (a) a line the earlier reader misread in silence (the first line of its statement; an overdraft read in credit, only
    # the balance's sign differing; a held line whose narration prints the amount, beside another line of the day's
    # balance) is never added a second time unmarked; (b) a real line of a day whose balance came back, beside another
    # earlier line of its amount or its balance (the two files' order, or their references, say they are two lines), is
    # added as the base added it: never set aside, never marked; (c) the words on a marked line say what is the same
    print("== check round 1: a first line misread in silence; a real line of a day whose balance came back; the words")
    r10 = E(R8 % json.dumps(json.load(open(os.path.join(HERE, "fixtures", "bank_overlap_r10.json")))))
    for k, what in (("rb2632earlier", "date, amount and side the same, only the balance's sign differs"), ("rb4862earlier", "the same"), ("rb3553earlier", "the first line of the earlier statement, misread in silence"), ("rb2508later", "a held line whose narration prints this amount, two lines here of its balance")):
        ok(not r10[k]["twiceUnmarked"], "%s (%s): no line in the books twice unmarked (%s)" % (k, what, r10[k]["twiceUnmarked"]))
    ok("T44" not in r10["r3_6fmtearlier"]["lost"] and "T44" not in r10["r3_6fmtearlier"]["markedOnce"], "rb3 seed 6: a real deposit, the day's balance back at the same figure, beside a later line whose narration prints its amount: added as the base added it, never set aside (lost: %s; marked: %s)" % (r10["r3_6fmtearlier"]["lost"], r10["r3_6fmtearlier"]["markedOnce"]))
    ok("T26" not in r10["r3_1003midadjoin"]["lost"] and "T26" not in r10["r3_1003midadjoin"]["markedOnce"], "rb3 seed 1003: a real line a file starts with, beside an earlier line of its amount and balance with another reference: added as the base added it (lost: %s; marked: %s)" % (r10["r3_1003midadjoin"]["lost"], r10["r3_1003midadjoin"]["markedOnce"]))
    ok("T41" not in r10["r3_471midadjoin"]["markedOnce"] and "T41" not in r10["r3_471midadjoin"]["lost"], "rb3 seed 471: a real deposit a file starts with, beside an earlier line of its balance read right: added unmarked, as the base added it (marked: %s)" % r10["r3_471midadjoin"]["markedOnce"])
    ok("T27" not in r10["r3_9fmtearlier"]["lost"], "rb3 seed 9: a real deposit a file ends with, the earlier statement beginning after it with a line whose narration prints its amount: in the books, never set aside (it may be marked to check) (lost: %s; marked: %s)" % (r10["r3_9fmtearlier"]["lost"], r10["r3_9fmtearlier"]["markedOnce"]))
    ok("T35" not in r10["r3_62midadjoin"]["markedOnce"] and "T35" not in r10["r3_62midadjoin"]["lost"], "rb3 seed 62: a real deposit a file starts with, the line after it paired only as a line of its own amount on a day whose balance came back: added unmarked (marked: %s)" % r10["r3_62midadjoin"]["markedOnce"])
    ok("T24" not in r10["r3_36trifill"]["markedOnce"] and "T24" not in r10["r3_36trifill"]["lost"], "rb3 seed 36: a real line beside the first line of an earlier statement whose narration prints another amount: added unmarked (marked: %s)" % r10["r3_36trifill"]["markedOnce"])
    WORDS = """async ([U, k]) => {
      const c = newCompany({name: "Demo Words " + k, gstin: "09AAKFD1234C1Z5"}), acc = {id: "r10acc", bank: "Demo Bank", acct: "000000001234", last4: "1234"}; c.bankAccounts = [acc];
      S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; Store.saveCompany(c);
      const chk0 = {bad: 0, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: null}, ctx = {cid: c.id, keys: {}, stmts: []}, all = [];
      for (let u = 0; u < U.length; u++){
        const sid = "s" + u, parsed = {rows: U[u].rows.map(r => Object.assign({}, r)), meta: {}}, alt = U[u].baseAlt;
        if (alt) parsed.baseAlt = {rows: alt.rows.map(r => Object.assign({}, r)), meta: Object.assign({}, alt.meta)};
        const res = await BankOverlap.take(parsed, acc, ctx, sid, "Demo Co", Object.assign({}, chk0), {name: sid + ".pdf"}, sid);
        if (U[u].old) delete res.st.baseRead;
        await BankDB.set("stmt:" + c.id + ":" + sid, res.rows); Object.assign(ctx.keys, res.nk); ctx.stmts.push(res.st); all.push(...res.rows);
      }
      await BankDB.set("stmts:" + c.id, ctx.stmts); await BankDB.set("keys:" + c.id, ctx.keys);
      S.coId = c.id; S.view = "company"; S.tab = "bank"; await loadBank(c.id); await openStatement(ctx.stmts[ctx.stmts.length - 1].id); render();
      const out = [];
      for (const r of all.filter(r => r.rep && r.rep.kind === "weak")){ const e = all.find(q => q.id === r.rep.ofId) || {};
        B().drawer = r.id; render(); await new Promise(z => setTimeout(z, 400));
        out.push({amt: r.debit || r.credit, of: e.debit || e.credit, text: Array.from(document.querySelectorAll('[data-weak="' + r.id + '"]')).map(x => x.innerText.replace(/\\s+/g, " ")).join(" | ")}); }
      B().drawer = null; render(); return out; }"""
    FX10 = json.load(open(os.path.join(HERE, "fixtures", "bank_overlap_r10.json")))
    FX9 = json.load(open(os.path.join(HERE, "fixtures", "bank_overlap_r9.json")))
    w = E(WORDS, [FX10["rb3553earlier"], "a"]) + E(WORDS, [FX10["rb2632earlier"], "b"]) + E(WORDS, [FX9["rb58later"], "c"]) + E(WORDS, [FX9["rb28earlier"], "d"])
    diff, eq = [x for x in w if x["amt"] != x["of"]], [x for x in w if x["amt"] == x["of"]]
    ok(diff and all(x["text"] and "same amount as" not in x["text"] and "same date and balance as the entry of" in x["text"] and "which was read with another amount (" in x["text"] and "check which is right" in x["text"] for x in diff), "a line marked beside an earlier line read with another amount never says 'same amount': it says the date and balance are the same, and the other amount (%s)" % [x["text"][:200] for x in diff][:2])
    ok(eq and all("same amount as the entry of" in x["text"] for x in eq), "a line marked beside an earlier line of its amount still says 'same amount as' (%s)" % [x["text"][:120] for x in eq][:1])
    br.close()
errors = [e for e in errors if "ResizeObserver" not in e]
ok(not errors, "no page errors (%s)" % errors[:3])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
