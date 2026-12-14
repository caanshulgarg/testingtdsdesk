"""python3 tests/run_payroll_journal_switch.py - next-fix-pay-journal (14-Dec-2026, the owner posting November): the night made
November's entry as a Tally payroll voucher (ready). On the Fix screen the owner chose "Post November as a journal instead"
and pressed "Post November as a journal": the page said "The entry for Nov 2026 was made already." and "Not posted - The
entry FinCom made for Nov 2026 is still a payroll voucher, not a journal, so nothing was sent."; "Make it again as a journal"
led to the same. FinCom's cloud (assistant-night payroll_now) answered "already" for a month that has ended before reading
the books, whatever the press. Now a person's press on an ended month's ready (or held) entry makes it again from the
client's settings (paynow.js pressOpen), so the same press makes November a journal and posts it.
In the built app (TDSDESK_SITE, default app/dist-test), on the made-up books, sheet and Tally payroll of
run_payroll_stale_post.py (its set-up is reused as is); FinCom's cloud faked with the handler's gate, and the journal the
night's own builder makes (dailyjournals.js payrollNow, run here in Node on the page's kept sheet); the bridge and Tally faked.
Every name and figure is invented.
  0. the cloud as it was (already for an ended month): the owner's dead end, as reported (nothing sent)
  1. the cloud now: a journal chosen, pressed once: the ready payroll voucher becomes the journal and is posted as a journal
     in the same press: one Dr line per earning (the step 2 lines), each split by employee (cost centres, the 8 on the
     sheet, adding up to the line); nothing posted as a payroll voucher
  2. back to the payroll voucher: the journal choice undone, "Post November salary to Tally": the entry is made a payroll
     voucher again by the same press and posted as one (8 employees)
  3. part of November already in Tally (a payroll voucher part posted): a journal chosen: refused in plain words, nothing
     made again, claimed or posted; the undo offered
SWITCH_PORT (8493)."""
import os, sys, json, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
os.environ["STALE_PORT"] = os.environ.get("SWITCH_PORT") or "8493"
# the made-up month, the faked cloud, bridge and Tally, and the page helpers of run_payroll_stale_post.py (its set-up only)
_SP = os.path.join(HERE, "run_payroll_stale_post.py"); _SRC = open(_SP).read()
exec(compile(_SRC[:_SRC.index("try:\n    with sync_playwright")], _SP, "exec"))

# the night's own builder on the sheet the page kept: November as a journal (the step 2 lines, split by employee)
JB = """
import { booksOf, gstOf, nightInput } from "../server/assistant-night/nightinput.js";
import * as J from "../server/_shared/dailyjournals.js";
import { gstRows, keepFiled } from "./daily2_books.mjs";
const [L, rows, co, heads] = JSON.parse(process.argv[1]);
const rw = gstRows({ ym: "202610", filed: "", extraLedgers: L, items: [{ key: "salary", item: "", ord: 0, data: rows, deleted: false }] });
Object.assign(rw.co, co, { payrollMethod: { value: "tally" }, payrollJournal: { "202611": { by: "Made-up Person" } } });
keepFiled(rw, "20261214"); const b = booksOf(rw);
const inp = nightInput(rw, b, { today: "20261214", bankRecs: [], inboxRecs: [], entryRecs: [], twob: [], gst: gstOf(rw, b, "20261214"), prior: [], jobs: {}, draftRecs: [], payHeads: heads });
const r = J.payrollNow("202611", inp);
process.stdout.write(JSON.stringify({ kind: r.kind, words: r.words || "", voucher: r.entry ? r.entry.voucher : null }));
"""
def journal_of(rows, co):
    heads = [{"name": h, "type": t[0]} for h, t in HEADS.items()]
    out = subprocess.run(["node", "--input-type=module", "-e", JB, json.dumps([LEDGERS, rows, co, heads])], cwd=HERE, capture_output=True, text=True)
    return json.loads(out.stdout) if out.returncode == 0 else {"kind": "error", "words": out.stderr[-600:]}
# FinCom's cloud's payroll_now as the handler answers now (pressOpen): an entry already there is "already" unless it is
# ready or held and a person pressed (F.oldGate: the cloud as it was, "already" for an ended month whatever the press); a
# part of the month posted to Tally: nothing made (the builder's own answer); else made from the cloud's copy of the client
GATED = """() => { const F = window.__f, fn0 = Cloud.fn; F.now = [];
  Cloud.fn = async (name, body) => {
    if (name === "assistant-night" && body.action === "payroll_now") { const e = F.entry; F.now.push({press: body.press === true, had: e ? (e.voucher || {}).kind : null});
      if (e && (F.oldGate || !(body.press === true && (e.state === "ready" || e.state === "held")))) { F.fn.push(JSON.parse(JSON.stringify(body))); return {ok: true, kind: "already", id: e.id, state: e.state}; }
      if (Object.keys(F.items).some((k) => /^dc-tp-/.test(k))) { F.fn.push(JSON.parse(JSON.stringify(body))); return {ok: true, kind: "none", words: "Nov 2026’s salary is already in the books, or its entry is on its way to Tally."}; }
      const r = await fn0(name, body); return Object.assign({}, r, {ok: true, kind: e ? "updated" : "made"}); }
    return fn0(name, body); };
  return true; }"""
def ccs(xml, ledger):
    "the employees' cost centres (name, amount) of a ledger's line in a journal's XML"
    import re as _re
    m = _re.search(r"<LEDGERNAME>" + _re.escape(ledger) + r"</LEDGERNAME>(.*?)</ALLLEDGERENTRIES\.LIST>", xml, _re.S)
    if not m: return None, None
    amt = _re.search(r"<AMOUNT>(-?[\d.]+)</AMOUNT>", m.group(1))
    return [(n, abs(float(a))) for n, a in _re.findall(r"<COSTCENTREALLOCATIONS\.LIST>\s*<NAME>([^<]*)</NAME>\s*<AMOUNT>(-?[\d.]+)</AMOUNT>", m.group(1))], abs(float(amt.group(1))) if amt else None

try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.25.exe", "version": "2.5.25", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        ok(pg.evaluate(SEED, [DATA, {}]) > 0 and pg.evaluate(PATCH) and pg.evaluate(GATED), "the made-up company, its Tally payroll, the cloud (the handler's gate), the night and the bridge faked")
        pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        to_fix(pg, True)
        sal0 = pg.evaluate("() => JSON.parse(JSON.stringify(S.books.salary))"); saved = F(pg, "co")
        jr = journal_of([r for r in sal0 if r.get("month") == "202611"], {"payrollLines": saved["payrollLines"], "payrollLinesInfo": saved["payrollLinesInfo"]})
        JV = jr.get("voucher")
        ok(jr["kind"] == "made" and JV and JV["type"] == "Journal", "the night's builder: November as a journal from the step 2 lines (%s %s)" % (jr["kind"], jr["words"][:300]))
        if JV: JV["book"] = ""   # the made-up books here carry no book id (as the faked payroll voucher)
        pg.evaluate("(j) => { window.__f.journal = j; return true; }", JV)
        def fresh():
            "November's sheet kept; the night made its entry as a payroll voucher (ready); no journal chosen; nothing in Tally"
            pg.evaluate("""(s) => { S.books.salary = JSON.parse(JSON.stringify(s)); const F = window.__f; F.entry = null; F.items = {}; F.posts = []; F.fn = []; F.rpc = []; F.now = []; F.answer = 'ok';
              F.oldGate = false; F.cloudSal = null; F.cloudItems = null; F.cloudList = null; F.salDels = []; delete S.companies.c1.payrollJournal; if (F.cloudCo) delete F.cloudCo.payrollJournal;
              if (window.asstDrafts) { asstDrafts.by = {}; asstDrafts.at = {}; } render(); return true; }""", sal0)
            settle(pg, 400); night(pg)
            ok(F(pg, "entry")["voucher"]["kind"] == "tallyPayroll" and F(pg, "entry")["state"] == "ready", "the night's entry for November: a payroll voucher, ready")
            remount(pg); reopen(pg); pg.evaluate("() => { const F = window.__f; F.items = {}; F.fn = []; F.now = []; return true; }"); to_fix(pg, False)

        print("== 0. the cloud as it was: already for an ended month, whatever the press (the owner's dead end)")
        fresh(); pg.evaluate("() => { window.__f.oldGate = true; return true; }")
        pg.click("[data-fix-choice=journal]"); settle(pg, 200)
        ok(txt(pg, "[data-approve]") == "Post November as a journal", "“Post November as a journal” (%s)" % txt(pg, "[data-approve]"))
        press(pg, "journal"); pt = post_text(pg)
        ok(not F(pg, "posts") and "was made already" in pt and "still a payroll voucher, not a journal, so nothing was sent" in pt and pg.locator("[data-remake]").count() == 1,
           "as reported: “made already”, “still a payroll voucher”, nothing sent (%s)" % pt[:300].replace("\n", " "))

        print("== 1. the cloud now: a journal chosen, one press: the entry becomes the journal and is posted as one")
        fresh()
        busy = press(pg, "journal"); pt = post_text(pg); posts = F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]
        now = F(pg, "now"); en = F(pg, "entry")
        ok(now and now[-1] == {"press": True, "had": "tallyPayroll"} and len([x for x in F(pg, "fn") if x.get("action") == "payroll_now"]) == 1, "payroll_now pressed once, on the ready payroll voucher (%s)" % now)
        ok(en["voucher"]["type"] == "Journal" and en["voucher"].get("kind") != "tallyPayroll" and en["state"] == "approved", "the entry is now November's journal, approved (%s, %s)" % (en["voucher"]["type"], en["state"]))
        ok("made already" not in pt and "still a payroll voucher" not in pt and pg.locator("[data-remake]").count() == 0, "no “made already”, no “still a payroll voucher”, no Make it again (%s)" % pt[-300:].replace("\n", " "))
        xml = vp[0].get("xml", "") if len(vp) == 1 else ""
        ok(len(vp) == 1 and "<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>" in xml and "<EMPLOYEENAME>" not in xml and "entry_claim" in F(pg, "rpc"), "posted in the same press: one Journal, claimed first, no payroll voucher (%d)" % len(vp))
        drs = [l for l in JV["lines"] if l.get("dr")]
        ok(sorted(l["ledger"] for l in drs) == ["Basic Pay", "House Rent Allowance", "Special Allowance"], "one Dr line per earning, each to its step 2 ledger (%s)" % [l["ledger"] for l in drs])
        for l in drs:
            cc, amt = ccs(xml, l["ledger"])
            ok(cc and sorted(n for n, _ in cc) == sorted(e[1] for e in EMP) and round(sum(a for _, a in cc), 2) == round(float(l["dr"]), 2) == amt,
               "%s: split by employee, the 8 on the sheet, adding up to the line (%s)" % (l["ledger"], (len(cc or []), cc and round(sum(a for _, a in cc), 2), l["dr"], amt)))
        ok(pg.locator("[data-posted]").count() == 1 and "Tally created the journal" in pt, "said: posted, Tally's journal (%s)" % txt(pg, "[data-posted]")[:120].replace("\n", " "))

        print("== 2. back to the payroll voucher: the choice undone, the entry made a payroll voucher again by the same press")
        fresh()
        # November chosen as a journal and its entry made one (not posted yet): as the owner may have left it
        pg.evaluate("""(j) => { const F = window.__f, c = S.companies.c1; c.payrollJournal = {'202611': {by: 'Made-up Person', at: '2026-12-14T06:00:00Z'}};
          F.cloudCo = JSON.parse(JSON.stringify(c)); F.entry = Object.assign({}, F.entry, {voucher: JSON.parse(JSON.stringify(j)), state: 'ready'}); render(); return true; }""", JV)
        remount(pg); reopen(pg); settle(pg, 400)
        ok(F(pg, "entry")["voucher"]["type"] == "Journal" and pg.locator("[data-once-undo] [data-once-off]").count() == 1, "November's entry a journal (ready), the journal choice shown with its undo")
        pg.click("[data-once-undo] [data-once-off]"); settle(pg, 500)
        ok(not (F(pg, "co")["payrollJournal"] or {}).get("202611"), "the journal choice undone: November a payroll voucher again")
        pg.evaluate("() => { const F = window.__f; F.fn = []; F.now = []; F.posts = []; F.rpc = []; return true; }")
        remount(pg); reopen(pg); to_fix(pg, False)
        busy = press(pg, "added"); pt = post_text(pg); posts = F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]
        ok(F(pg, "now") and F(pg, "now")[0] == {"press": True, "had": "payroll"} and len(F(pg, "now")) == 1, "payroll_now pressed on the journal entry (%s)" % F(pg, "now"))
        ok(F(pg, "entry")["voucher"]["kind"] == "tallyPayroll" and F(pg, "entry")["state"] == "approved", "the entry a payroll voucher again, approved (%s)" % F(pg, "entry")["voucher"].get("kind"))
        ok(len(vp) == 1 and len(emps_of(posts[0])) == 8 and "still a journal" not in pt, "posted as a payroll voucher, 8 employees (%s)" % pt[:200].replace("\n", " "))

        print("== 3. part of November already in Tally (a payroll voucher part): a journal chosen: refused, nothing made or sent")
        fresh()
        pg.evaluate("() => { const F = window.__f; F.items['dc-tp-202611-c1-p1'] = {id: 'dc-tp-202611-c1-p1', dedupe: 'payroll:202611', part: 1, parts: 2, results: {'dc-tp-202611-c1-p1': {ok: true, state: 'posted'}}}; if (window.asstDrafts) { asstDrafts.at = {}; } return true; }")
        press(pg, "journal"); pt = post_text(pg)
        ok(not F(pg, "posts") and not F(pg, "now") and "entry_claim" not in F(pg, "rpc") and F(pg, "entry")["voucher"]["kind"] == "tallyPayroll", "nothing made again, claimed or posted; the payroll voucher as it was (%s)" % F(pg, "now"))
        ok("part of Nov 2026 is already in Tally, on its way, or waiting for Tally" in pt and "Nothing was sent to Tally." in pt and "made already" not in pt, "said plainly (%s)" % pt[:400].replace("\n", " "))
        ok(pg.locator("[data-once-undo] [data-once-off]").count() == 1, "the way on offered: Post it as a payroll voucher instead")
        ctx.close(); br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error %s" % errors[:2])
print("\nrun_payroll_journal_switch: %s (%d failed)" % ("PASS" if not fails else "FAIL", len(fails)))
sys.exit(1 if fails else 0)
