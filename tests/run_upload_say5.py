"""python3 run_upload_say5.py - Bank > Upload statement, the fourth review of next-fix-upload-say (04-Dec-2026). Made-up
files only (tests/upload_say_files.py: never a real document). The same client and seed as tests/run_upload_say2.py
(whose page helpers this file uses): Sample Works Pvt Ltd has ICICI Bank ..4321; another client of the firm, Made-up
Other Traders, owns Axis Bank ..7777.
 1. the classify table (upload_say_files.make_review4: 51 made-up headings and column sets, each with what should happen):
    real statements of public, private and co-operative banks (titles such as 'Ledger Account', OD and cash-credit
    accounts with loan or card promotions), and loan and credit card statements, are added with no question and no
    "looks like" line; Tally's ledgers, day books and cash books (Vch Type / Vch No. columns) and not-statements are
    added with "If this is not a bank statement (it looks like ...), remove it." and its button, or (no dated lines with
    amounts read) not added, never asked about (sixth review, the lead's design; before: loan / card were said, Tally's
    ledgers and not-statements were asked about).
    It runs on any build (the base too): TDSDESK_SITE=<base dist-test> python3 run_upload_say5.py 1
 2. an account whose full number matches exactly wins over a remembered alias ("It is <account>");
 3. files dropped while another file is being read each get their own answer (waits its turn, read in turn); a different file with
    the same name as the one being read is read too; the same file pressed again is not read twice; the waiting files
    are not counted in the running upload's summary;
 4. a fold line keeps the one next step (iPhone photos: save as JPG), cards with a different next step are never folded
    together, a few answers are not folded at all; many "read but not added" answers fold into one line that says why
    once; a fold line never says "Nothing was added" twice;
 5. the alias and the holder's name are remembered for the file that was added, not for another file of the same name;
    "don't add" holds for the same account in the upload, not for another account with the same last four digits.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say5.py [number ...]"""
import os, re, sys, time, shutil, datetime
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ["UPSAY2_PORT"] = os.environ.get("UPSAY5_PORT") or "8697"
# the page helpers of run_upload_say2.py (its seed, upload, watch), without running its parts
_src = open(os.path.join(HERE, "run_upload_say2.py")).read(); _src = _src[:_src.rindex("with sync_playwright() as p:")]
exec(compile(_src, os.path.join(HERE, "run_upload_say2.py"), "exec"))
U = upload_say_files
T4, WANT = U.make_review4(os.path.join(D, "r4")); F.update(T4)
PARTS.clear()

def texts(cs): return [c["kind"] + " | " + c["text"][:200] for c in cs]
def put(n, data): q = os.path.join(D, n); open(q, "wb").write(data); F[n] = q; return q
def same(name, folder, as_name="Statement.pdf"):
    d = os.path.join(D, folder); os.makedirs(d, exist_ok=True); q = os.path.join(d, as_name); shutil.copy(F[name], q); return q
def drop(pg, paths):
    pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }"); pg.set_input_files("#bankIn", paths)
def settle(pg, limit=120, answer=None):
    """Wait until nothing is read for 1.5 s (any build: no answer cards needed); answer(pg, text) each question, else Cancel."""
    t0, asked, toasts, quiet = time.time(), [], [], 0
    while time.time() - t0 < limit:
        w = pg.evaluate("() => ({modal: (document.querySelector('#confirmBox[style*=flex] h2') || {}).innerText || '', busy: !!(B() && B().busy), toast: (t => t && !t.classList.contains('hidden') ? t.innerText : '')(document.getElementById('toast'))})")
        if w["toast"] and w["toast"] not in toasts: toasts.append(w["toast"])
        if w["modal"]:
            t = pg.inner_text("#confirmBox").replace("\n", " "); asked.append(t)
            if answer: answer(pg, t)
            else: pg.click("#confirmBox [data-cbx=no]")
            pg.wait_for_timeout(300); quiet = 0; continue
        quiet = quiet + 1 if (not w["busy"] and time.time() - t0 > 2) else 0
        if quiet >= 15: break
        pg.wait_for_timeout(100)
    return asked, toasts
CARDS = "() => (typeof bankSayCards === 'function' && B() ? bankSayCards(B()) : []).map(c => ({kind: c.kind, file: c.file, fid: c.fid, text: c.title + ' ' + c.text}))"

@part
def p1_table(br):
    print("1. the classify table: %d made-up headings and column sets" % len(T4))
    got = {}
    for name in sorted(T4):
        ctx, pg = setup(br)
        drop(pg, [F[name]]); asked, toasts = settle(pg)
        n = pg.evaluate(LINES, name)
        said = " ".join(c["text"] for c in pg.evaluate(CARDS) if c["file"] == name) + " " + " ".join(toasts)
        # (sixth review: add, rm (added with "If this is not a bank statement ... remove it." and its button), ask (its kind
        # asked: never wanted now), label (a loan / card line: never wanted now), none (nothing added))
        btn = pg.evaluate("(n) => [...document.querySelectorAll('[data-upsay-file]')].filter(e => e.dataset.upsayFile === n).some(e => [...e.querySelectorAll('button')].some(b => /Remove this upload/.test(b.innerText)))", name)
        kindq = any("as a bank statement?" in a for a in asked)
        label = "looks like a loan account" in said or "looks like a credit card" in said
        r = ("ask" if kindq else "none" if n <= 0 else "label" if label else "rm" if ("If this is not a bank statement" in said and btn) else "add") + ("" if not asked or kindq else "+asked:" + asked[0][:60])
        # (notadd: an account question first, cancelled, is fine too: nothing added unasked)
        want = WANT[name]; good = (r == "rm" or r.startswith("none")) if want == "notadd" else r == want
        got[name] = r
        ok(good, "%-36s want %-6s got %s, %d lines%s" % (name, want, r, max(n, 0), "" if good else " (" + said.strip()[:160] + ")"))
        ctx.close()
    bad = [k for k in got if not ((got[k] == "rm" or got[k].startswith("none")) if WANT[k] == "notadd" else got[k] == WANT[k])]
    print("  table: %d of %d as wanted%s" % (len(got) - len(bad), len(got), "" if not bad else "; not: " + ", ".join(bad)))

def pick(v):
    def f(pg, t):
        s = "#confirmBox [data-up-pick=%s]" % v if v else "#confirmBox [data-cbx=yes]"
        pg.click(s if pg.query_selector(s) else "#confirmBox [data-cbx=yes]")
    return f

@part
def p2_exact(br):
    print("2. an exact full-number match wins over a remembered alias")
    put("axis-masked-8888.pdf", U.statement_pdf("Axis Bank", "", "XXXXXXXX8888", rows=U.stmt_rows(8, start=datetime.date(2026, 8, 1), seed=81)))
    put("axis-8888-ifsc.pdf", U.statement_pdf("Axis Bank", "UTIB0008888", "917020048888", rows=U.stmt_rows(8, start=datetime.date(2026, 9, 1), seed=82)))
    put("axis-8888-noifsc.pdf", U.statement_pdf("Axis Bank", "", "917020048888", rows=U.stmt_rows(8, start=datetime.date(2026, 11, 1), seed=83)))
    ctx, pg = setup(br)
    upload(pg, ["axis-masked-8888.pdf"], answer=pick("a1"))
    upload(pg, ["axis-8888-ifsc.pdf"], answer=pick(None))
    accs = pg.evaluate("() => S.companies.cMain.bankAccounts.map(a => a.id + ':' + a.acct)")
    a2 = [x.split(":")[0] for x in accs if x.endswith(":917020048888")]
    w = upload(pg, ["axis-8888-noifsc.pdf"]); st = pg.evaluate(STATE)
    ok(a2 and st["stmts"][-1] == a2[0] + ":axis-8888-noifsc.pdf" and not w["asked"],
       "Axis 917020048888 goes to the Axis account with that number, not to ICICI ..4321 by the alias (%s; %s)" % (accs, st["stmts"]))
    ok("ICICI" not in " ".join(c["text"] for c in mine(w, "axis-8888-noifsc.pdf")), "its card names the Axis account (%s)" % texts(mine(w, "axis-8888-noifsc.pdf")))
    ctx.close()

SLOW = "() => { window.charge = async (...a) => { window.__paid.push('charge:' + a[0] + ':' + a[1]); await new Promise(r => setTimeout(r, 5000)); return true; }; }"
def busy_with(pg, name):
    pg.wait_for_function("(n) => !!(B() && B().busy && B().upNow && B().upNow.file === n && window.__paid.some(x => x.startsWith('charge:')))", arg=name, timeout=60000)

@part
def p3_busy(br):
    print("3. files dropped while another file is being read")
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look); pg.evaluate(SLOW)
        drop(pg, [F["icici-4321-oct.pdf"]]); busy_with(pg, "icici-4321-oct.pdf")
        drop(pg, [F["notes.docx"], F["office-letter.pdf"], F["sale-deed.pdf"]]); pg.wait_for_timeout(400)
        waiting = pg.evaluate(CARDS); kinds0 = pg.evaluate("() => Object.keys(B().upKinds || {})")
        ok(sorted(c["file"] for c in waiting if c["kind"] == "wait") == ["notes.docx", "office-letter.pdf", "sale-deed.pdf"],
           "[%s] each dropped file gets its own card at once (%s)" % (look, [c["kind"] + ":" + c["file"] for c in waiting]))
        ok(not any("notes" in k or "letter" in k or "deed" in k for k in kinds0), "[%s] the waiting files are not in the running upload's summary (%s)" % (look, kinds0))
        ok(all("waits its turn" in c["text"] and "after" in c["text"] for c in waiting if c["kind"] == "wait"), "[%s] the waiting card says it waits its turn (sixth review; before: read next) (%s)" % (look, [c["text"][:120] for c in waiting if c["kind"] == "wait"]))
        settle(pg, 90)
        cs = pg.evaluate(CARDS); by = dict((c["file"], c["kind"]) for c in cs)
        ok(by.get("icici-4321-oct.pdf") == "ok" and by.get("notes.docx") == "type" and by.get("office-letter.pdf") == "not" and by.get("sale-deed.pdf") == "not" and len(cs) == 4,
           "[%s] then each is read in turn and answered (%s)" % (look, [c["kind"] + ":" + c["file"] for c in cs]))
        s = pg.evaluate("() => (document.querySelector('[data-upsay-sum]') || {}).innerText || ''")
        ok("1 added" in s and "2 not a bank statement" in s and "1 not read" in s, "[%s] one summary for the files (%r)" % (look, s))
        ctx.close()
    ctx, pg = setup(br); pg.evaluate(SLOW)
    p1 = same("icici-4321-oct.pdf", "b1"); drop(pg, [p1]); busy_with(pg, "Statement.pdf")
    drop(pg, [same("sale-deed.pdf", "b2")]); pg.wait_for_timeout(300)
    drop(pg, [p1]); pg.wait_for_timeout(300)
    settle(pg, 90); cs = pg.evaluate(CARDS)
    ok(sorted(c["kind"] for c in cs) == ["not", "ok"] and len(set(c["fid"] for c in cs)) == 2,
       "a different Statement.pdf dropped while a Statement.pdf is read is read too; the same file pressed again is not read twice (%s)" % [c["kind"] + ":" + c["fid"] for c in cs])
    ok(pg.evaluate(STATE)["stmts"].count("a1:Statement.pdf") == 1, "the statement is added once (%s)" % pg.evaluate(STATE)["stmts"])
    ctx.close()

GROUPS = "() => [...document.querySelectorAll('[data-upsay-group]')].map(e => e.innerText.replace(/\\s+/g, ' ').trim())"
def heics(n, stem="IMG_40"):
    out = []
    for i in range(n):
        q = put("%s%02d.HEIC" % (stem, i), b"\x00\x00\x00\x18ftypheic" + bytes([i]) * 2000); out.append(os.path.basename(q))
    return out
def copies(name, n, stem):
    out = []
    for i in range(n):
        q = os.path.join(D, "%s-%02d%s" % (stem, i + 1, os.path.splitext(name)[1])); shutil.copy(F[name], q); F[os.path.basename(q)] = q; out.append(os.path.basename(q))
    return out

@part
def p4_fold(br):
    print("4. fold lines keep the one next step")
    hs = heics(3)
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look, w=1366, h=768)
        w = upload(pg, ["icici-4321-oct.pdf"] + hs)
        vis = " ".join(c["text"] for c in w["cards"]) + " " + " ".join(pg.evaluate(GROUPS))
        ok(not pg.evaluate(GROUPS) and "JPG" in vis, "[%s] a statement and 3 iPhone photos: no fold, 'save it as JPG' on screen (%s)" % (look, pg.evaluate(GROUPS)))
        ctx.close()
    hs10 = heics(10, "IMG_50"); docs = copies("notes.docx", 10, "fold-notes")
    for look in ["on", "off"]:
        ctx, pg = setup(br, look=look, w=1366, h=768)
        upload(pg, ["icici-4321-oct.pdf"] + hs10 + docs, limit=200)
        g = pg.evaluate(GROUPS)
        ok(len(g) == 2 and any(x.startswith("10 files") and "JPG" in x for x in g) and any(x.startswith("10 files") and "Excel" in x and "iPhone" not in x for x in g),
           "[%s] 10 iPhone photos and 10 Word files: a fold line each, each with its own next step (%s)" % (look, g))
        ok(all(x.count("Nothing was added") <= 1 for x in g), "[%s] said once (%s)" % (look, g))
        ctx.close()
    ms = ["icici-4321-m%02d.pdf" % m for m in range(1, 10)]
    ctx, pg = setup(br, w=1366, h=768)
    pg.evaluate("() => { window.charge = async () => { window.charge.why = 'low_balance'; return false; }; }")
    upload(pg, ms, limit=200); g = pg.evaluate(GROUPS)
    ok(len(g) == 1 and g[0].startswith("9 files") and "credit" in g[0] and "Ask the administrator" in g[0] and g[0].count("Nothing was added") <= 1,
       "9 statements read but not added for credit: one line that says why and what to do, once (%s)" % g)
    ctx.close()
    ctx, pg = setup(br)
    pg.evaluate("() => bankOv()"); pg.wait_for_function("() => typeof bankSayGroupLine === 'function'", timeout=30000)
    line = pg.evaluate("() => bankSayGroupLine({kind: 'notadded', file: 'a.pdf', title: 'a.pdf was not added.', text: 'It looks like a ledger exported from Tally, and you chose not to add it as a bank statement. Nothing was added.', acts: []}, 3)")
    ok(line.count("not added") + line.count("Nothing was added") == 1, "a fold line of 'not added' says it once (%r)" % line)
    ctx.close()

@part
def p5_remember(br):
    print("5. what is remembered, for which file")
    ctx, pg = setup(br)
    pg.evaluate("() => { window.charge = async (k, n) => n <= 11; }")
    w = upload_paths(pg, [same("hdfc-1234-oct.pdf", "r1"), same("icici-4321-oct.pdf", "r2")], answer=pick("a1"))
    al = pg.evaluate("() => (S.companies.cMain.bankAccounts[0].aliases || []).map(x => x.bank + ' ' + x.acct)")
    ok(al == [], "the 'It is ICICI ..4321' answer for a Statement.pdf that was not added is not remembered when another Statement.pdf is added (%s)" % al)
    ctx.close()
    ctx, pg = setup(br)
    pg.evaluate("() => { window.charge = async (k, n) => n !== 7; }")
    upload_paths(pg, [same("icici-4321-other-holder.pdf", "r3"), same("icici-4321-oct.pdf", "r4")], answer=yes)
    hs = pg.evaluate("() => S.companies.cMain.holders || []")
    ok(hs == [], "a holder's name answered for a Statement.pdf that was not added is not remembered (%s)" % hs)
    ctx.close()
    put("hdfc-other-1234.pdf", U.statement_pdf("HDFC Bank", "HDFC0005678", "50200099991234", rows=U.stmt_rows(8, start=datetime.date(2026, 11, 1), seed=84)))
    ctx, pg = setup(br)
    w = upload(pg, ["hdfc-1234-oct.pdf", "hdfc-other-1234.pdf"], answer=lambda pg, t: pg.click("#confirmBox [data-up-pick=no]"))
    ok(len(w["asked"]) == 2, "'don't add' for HDFC 50100012341234 does not refuse HDFC 50200099991234 unasked (%d questions; %s)" % (len(w["asked"]), texts(mine(w, "hdfc-other-1234.pdf"))))
    ctx.close()
    put("hdfc-1234-oct-copy2.pdf", U.statement_pdf("HDFC Bank", "HDFC0001234", "50100012341234", rows=U.stmt_rows(8, start=datetime.date(2026, 12, 1), seed=85)))
    ctx, pg = setup(br)
    w = upload(pg, ["hdfc-1234-oct.pdf", "hdfc-1234-oct-copy2.pdf"], answer=lambda pg, t: pg.click("#confirmBox [data-up-pick=no]"))
    ok(len(w["asked"]) == 1 and "You said" in " ".join(c["text"] for c in mine(w, "hdfc-1234-oct-copy2.pdf")), "the same account's next file in the upload is not asked again (%d)" % len(w["asked"]))
    ctx.close()

def upload_paths(pg, paths, answer=None, limit=120):
    drop(pg, paths); return watch(pg, sorted(set(os.path.basename(p) for p in paths)), answer, limit)

with sync_playwright() as p:
    br = p.chromium.launch()
    for k in (sys.argv[1:] or sorted(PARTS, key=int)):
        try: PARTS[k](br)
        except Exception as e: ok(False, "part %s could not run: %s" % (k, str(e).splitlines()[0][:200]))
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
