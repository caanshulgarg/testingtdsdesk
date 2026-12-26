"""python3 tests/run_bank_repost.py - bank lines already in Tally are never posted, or put in a Tally file, a second time
(the bank audit of 26-Dec-2026, BANK-01/02/04/05; on staging 345 lines of two clients went back to Ready to post with
Tally's voucher still on them after More > Clear all decisions). Made-up lines and parties only, offline (no cloud, no
bridge: the posting register is a stand in the page). Checked:
 1. Clear all decisions: lines sent to Tally, lines in Tally, and a line that carries Tally's receipt stay as they are;
    suggestAll (any caller, with or without onlyOpen) never changes such a line
 2. Create Tally file and Post leave out a line that carries Tally's receipt or a sentAt (bankSendWhy "posted")
 3. the posting register is waited for before a Tally file or a Post: not read in time -> nothing goes, said plainly;
    read -> a line the register has in Tally is left out of the file even with no mark of its own here
 4. postReconcile puts a line the register has in Tally back to posted, its receipt kept, also when postByReply is true
 5. a batch Tally made only in part, with the register read: only the lines whose ledger Tally lacks stay to review
 6. lines in a Tally file are not under Ready to post: the tab's number and the button's agree
Run on the React build: TDSDESK_SITE=app/dist-test (the default)."""
import os, threading, functools, http.server, json
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("PORT", "8293"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# 20 lines: even ones sent to Tally by a saved rule (userSet false, Tally's receipt), odd ones ready; r20 in Tally (found
# there), r21 the staging shape (Ready, with sentAt and Tally's receipt, postByReply), r22 in a Tally file (sent, no receipt)
SETUP = r"""async () => {
  const G = "ZZ MADEUP TRADERS", c = newCompany({name: G, gstin: "09AAKFG1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "ICICI", acct: "0214", ledger: "ICICI Bank"}];
  choiceConfirm(c, "bank:a1", "ICICI Bank"); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const parties = ["EASEBUZZ PRIVATE LIMITED", "SNAPMINT FINANCIAL", "PAYU PAYMENTS", "WORLDLINE EPAYMENTS", "SHIPROCKET"];
  let bal = 250000; const now = new Date(Date.now() - 2 * 864e5).toISOString();
  const mk = (i, o) => { const amt = 1000 + (i * 37) % 9000; bal += amt; const p = parties[i % 5];
    return Object.assign({id: "r" + i, fp: "fp" + i, date: "2026-04-" + String(1 + (i % 28)).padStart(2, "0"), debit: 0, credit: amt, balance: r2(bal),
      narr: "NEFT CR " + p + " UTR" + (100000 + i), dec: {name: p, mode: "NEFT", utr: "UTR" + (100000 + i), key: "k" + (i % 5)},
      ledger: "Debtors", state: "ready", source: "rule", level: "auto", userSet: false, srcLabel: "Saved rule", why: ["Saved rule"], balOk: true, vtype: "Receipt"}, o || {}); };
  const receipt = i => ({sentAt: now, postedVia: "bridge", postByReply: true, postVerified: false, postError: "",
    tally: {guid: "g" + i, masterId: String(2000 + i), vchType: "Receipt", vchDate: "20260401", company: G, at: now, by: "Tester", job: "job-1"}});
  const rows = Array.from({length: 20}, (_, i) => mk(i, i % 2 === 0 ? Object.assign({state: "sent"}, receipt(i)) : {}));
  rows.push(mk(20, {state: "intally", prevState: "ready", tallyRef: "Receipt · 88 · EASEBUZZ", tallyHow: "found in ICICI Bank", matchedAt: now}));
  rows.push(mk(21, Object.assign({ledger: "Debtors Old", srcLabel: "kept"}, receipt(21))));
  rows.push(mk(22, {state: "sent", sentAt: now}));
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "ICICI", acct: "0214", from: "2026-04-01", to: "2026-04-28", opening: 250000, closing: bal, totDr: 0, totCr: 0}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: "Debtors", group: "Sundry Debtors"}, {name: "Debtors Old", group: "Sundry Debtors"}, {name: "ICICI Bank", group: "Bank Accounts"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false, showSettings: false, q: "", limit: 100, pendingRule: null, busy: "",
    createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  clientRules().push(newRule({name: "PSPs", when: {text: [{op: 'has', v: 'NEFT CR'}], dir: 'in', amtMin: '', amtMax: '', modes: [], acNo: '', account: 'any', from: '', to: ''}, then: {action: 'set', ledger: 'Debtors', kind: '', vtype: '', tdsNature: '', tdsAtPay: false, splits: [], narr: '', ready: true}}));
  window.__toasts = []; const t0 = window.toast; window.toast = (m, ...a) => { window.__toasts.push(String(m)); try { return t0(m, ...a); } catch (e) {} };
  window.__files = []; window.saveFile = async (n, blob) => { window.__files.push([n, typeof blob === "string" ? blob : await blob.text()]); return true; };
  window.ensureTallyCompany = async () => G;
  render();
  if (window.loadPart) { try { await window.loadPart("bankdecide"); } catch (e) {} }
  return c.id;
}"""
ROW = "(id) => { const r = B().rows.find(q => q.id === id); return r && {state: r.state, ledger: r.ledger, srcLabel: r.srcLabel, sentAt: r.sentAt || '', guid: (r.tally || {}).guid || '', userSet: !!r.userSet, tallyRef: r.tallyRef || ''}; }"
COUNT = "() => { const c = {}; B().rows.forEach(r => { c[r.state] = (c[r.state] || 0) + 1; }); return c; }"
VCH = "(i) => { const f = window.__files[i]; return f ? {n: (f[1].match(/<VOUCHER /g) || []).length, ids: (f[1].match(/UTR1000\\d\\d\\b/g) || [])} : null; }"
# the posting register as a stand: never answering, or answering with these records after ms
REG = r"""([cid, mode, recs, ms]) => {
  window.TCloud = window.TCloud || {}; TCloud.on = () => true;
  PostReg.readable = null; delete PostReg.by[cid]; PostReg.busy = {}; PostStep.waited = {}; PostReg.WAIT_MS = 800;
  const put = (c) => { const m = new Map(); recs.forEach(g => { [g.entry_id, g.fincom_id].filter(Boolean).forEach(k => { if (!m.has(String(k))) m.set(String(k), g); }); });
    PostReg.by[c] = {at: Date.now(), got: Date.now(), key: PostReg.key(c), m, rows: recs, sg: JSON.stringify(recs)}; PostReg.readable = true; delete PostReg.busy[c]; };
  if (mode === "now") put(cid);
  PostReg.load = function (c) {
    if (this.busy[c]) return; this.busy[c] = Date.now();
    if (mode === "never") return;
    if (mode === "now") { delete this.busy[c]; return; }
    setTimeout(() => put(c), ms || 0);
  };
}"""
def rec(cid_row, state, **kw):
    d = {"fincom_id": "f-" + cid_row, "entry_id": cid_row, "kind": "bank", "company": "", "state": state, "master_id": "3000", "id_inferred": False, "vch_type": "Receipt", "vch_no": "",
         "vch_date": "2026-04-01", "amount": 1000, "tally_words": "", "job_id": "job-9", "source": "reply", "changed_by": None, "changed_at": "2026-12-20T10:00:00Z",
         "queued_at": "2026-12-20T09:00:00Z", "sent_at": "2026-12-20T09:30:00Z", "settled_at": None}
    d.update(kw); return d

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 900}); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2000); pg.evaluate(READY); pg.wait_for_timeout(800)

    print("1. Clear all decisions never puts a line in Tally back to Ready")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(600)
    before = pg.evaluate(COUNT)
    pg.evaluate("() => { window.askConfirm = async () => ({ok: true, check: false}); }")
    pg.evaluate("() => clearStatement()"); pg.wait_for_timeout(800)
    after = pg.evaluate(COUNT)
    ok(after.get("sent") == before.get("sent") == 11, "the 10 lines sent by a saved rule and the line in a Tally file stay sent (%s -> %s)" % (before, after))
    r0 = pg.evaluate(ROW, "r0")
    ok(r0["state"] == "sent" and r0["guid"] == "g0" and r0["sentAt"], "a sent line keeps its state and Tally's receipt (%s)" % json.dumps(r0))
    r20 = pg.evaluate(ROW, "r20")
    ok(r20["state"] == "intally" and r20["ledger"] == "Debtors" and r20["tallyRef"], "a line found in Tally stays in Tally, its ledger kept (%s)" % json.dumps(r20))
    r21 = pg.evaluate(ROW, "r21")
    ok(r21["ledger"] == "Debtors Old" and r21["srcLabel"] == "kept" and r21["guid"] == "g21", "a Ready line carrying Tally's receipt is not suggested again (%s)" % json.dumps(r21))
    # every other way in: suggestAll with and without onlyOpen, on lines in Tally
    pg.evaluate("() => { const r = B().rows.find(q => q.id === 'r2'); r.ledger = 'Debtors Old'; suggestAll(B().rows); suggestAll([r]); suggestAll(B().rows, true); }")
    r2 = pg.evaluate(ROW, "r2")
    ok(r2["state"] == "sent" and r2["ledger"] == "Debtors Old", "suggestAll (no onlyOpen) leaves a sent line as it is (%s)" % json.dumps(r2))
    pg.evaluate("() => { const r = B().rows.find(q => q.id === 'r3'); r.postJob = 'job-q'; r.ledger = 'Debtors Old'; suggestAll([r]); }")
    ok(pg.evaluate(ROW, "r3")["ledger"] == "Debtors Old", "a line with a posting on its way (postJob) is not suggested again")

    print("2. a line carrying Tally's receipt or a sentAt never goes in a Tally file or a Post")
    w21 = pg.evaluate("() => bankSendWhy(B().rows.find(q => q.id === 'r21'))")
    ok(w21 == "posted", "bankSendWhy: Ready with Tally's receipt -> posted (%r)" % w21)
    w = pg.evaluate("() => { const r = B().rows.find(q => q.id === 'r5'); r.sentAt = new Date().toISOString(); const w = bankSendWhy(r); r.sentAt = ''; return w; }")
    ok(w == "posted", "bankSendWhy: Ready with a sentAt -> posted (%r)" % w)
    pg.evaluate("() => exportBankXml()"); pg.wait_for_timeout(1200)
    f = pg.evaluate(VCH, 0)
    ok(bool(f) and "UTR100021" not in f["ids"] and not any(x in f["ids"] for x in ["UTR100000", "UTR100002", "UTR100004"]), "the Tally file has none of the lines in Tally (%s)" % json.dumps(f))
    ok(bool(f) and f["n"] == 10, "the Tally file has the 10 Ready lines (%s)" % (f and f["n"]))

    print("3. the posting register is waited for before a Tally file or a Post")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(400)
    pg.evaluate(REG, [cid, "never", [], 0])
    pg.evaluate("() => { window.__files = []; window.__toasts = []; }")
    pg.evaluate("() => exportBankXml()"); pg.wait_for_timeout(2000)
    ts = pg.evaluate("() => window.__toasts.join(' | ')")
    ok(pg.evaluate("() => window.__files.length") == 0 and "record" in ts, "register not read in time: no Tally file, said plainly (%s)" % ts[:200])
    pg.evaluate("() => { window.__toasts = []; }")
    pg.evaluate("() => postBankToTally()"); pg.wait_for_timeout(2000)
    ts = pg.evaluate("() => window.__toasts.join(' | ')")
    ok("record" in ts, "register not read in time: Post sends nothing, said plainly (%s)" % ts[:200])
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(400)
    pg.evaluate(REG, [cid, "late", [rec("r1", "in_tally")], 300])
    pg.evaluate("() => { window.__files = []; window.__toasts = []; }")
    pg.evaluate("() => exportBankXml()"); pg.wait_for_timeout(2000)
    f = pg.evaluate(VCH, 0)
    ok(bool(f) and "UTR100001" not in f["ids"] and f["n"] == 9, "register read after 300 ms: the line it has in Tally is left out of the file (%s)" % json.dumps(f))

    print("4. postReconcile marks a line the register has in Tally posted again, its receipt kept")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(400)
    pg.evaluate(REG, [cid, "now", [rec("r21", "in_tally", job_id="job-1", master_id="2021")], 0]); pg.wait_for_timeout(100)
    pg.evaluate("() => { window.CloudJobs = window.CloudJobs || {}; CloudJobs.list = CloudJobs.list || []; }")
    n = pg.evaluate("(cid) => postReconcile(cid, true)", cid)
    r21 = pg.evaluate(ROW, "r21")
    ok(r21["state"] == "sent" and r21["guid"] == "g21" and r21["ledger"] == "Debtors Old", "postByReply line Ready with its receipt -> sent, receipt kept (%s, n=%s)" % (json.dumps(r21), n))

    print("5. a batch Tally made in part, the register read: only the line whose ledger Tally lacks goes to review")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(400)
    pg.evaluate(REG, [cid, "now", [], 0]); pg.wait_for_timeout(100)
    sp = pg.evaluate("""() => { const rows = ['r1', 'r3', 'r5'].map(id => B().rows.find(q => q.id === id)); rows[1].ledger = 'Software';
      const res = rows.map(r => ({id: r.id, ok: false, needsReview: true, accepted: true, batchN: 3, batchEnd: '2402', created: 2, altered: 0, exceptions: 0, sentAt: 't1', lineError: ["Ledger 'Software' does not exist!"], message: "Tally's reply: created 2 of 3"}));
      const m = bankPartialSplit(res, new Map(rows.map(r => [String(r.id), r]))); return Object.fromEntries([...m].map(([k, v]) => [k, Object.keys(v)[0]])); }""")
    ok(sp.get("r1") == "taken" and sp.get("r5") == "taken" and sp.get("r3") in ("refused", "held"), "the 2 lines Tally made are taken, the Software line alone is held back (%s)" % json.dumps(sp))
    pg.evaluate(REG, [cid, "now", [rec("r3", "needs_review", tally_words="Tally's reply: created 2 of 3, errors 1: Ledger 'Software' does not exist!", source="bridge")], 0]); pg.wait_for_timeout(100)
    w3 = pg.evaluate("() => bankSendWhy(B().rows.find(q => q.id === 'r3'))")
    ok(w3 in ("review", "gone"), "the Software line is held by its register record until settled, never sent again by Post (%r)" % w3)

    print("6. lines in a Tally file are not under Ready to post; the tab and the button agree")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(400)
    tc = pg.evaluate("""() => { const rows = B().rows.filter(r => r.id !== 'r21'); rows.forEach(r => { if (r.state === 'sent' && r.id !== 'r22') { r.sentAt = r.sentAt; } });
      // the audit's shape: 10 Ready, 10 in a Tally file (sent, no receipt)
      rows.forEach(r => { if (r.state === 'sent') { delete r.tally; delete r.postedVia; delete r.postByReply; } });
      const t = tabCounts(rows), sendable = rows.filter(r => r.state === 'ready' && !bankSendWhy(r)).length;
      return {ready: t.ready, done: t.done, sendable, tab22: bankTabOf(rows.find(r => r.id === 'r22'))}; }""")
    ok(tc["ready"] == tc["sendable"] == 10 and tc["tab22"] == "done", "Ready tab %s, button %s, a filed line under %s" % (tc["ready"], tc["sendable"], tc["tab22"]))


    print("7. Check with Tally never takes Tally's receipt off a line it cannot prove gone (review of ed5bbc156, HOLD)")
    # cloud mode: FinCom's copy read, empty for those days, or another year's book (a March statement, the April book picked)
    for label, vs in [("an empty copy", []), ("the April book for a March statement", [{"date": "20260415", "type": "Receipt", "number": "9", "guid": "x", "narration": "other year", "entries": [{"ledger": "ICICI Bank", "amount": "-1000.00"}]}])]:
        cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
        r = pg.evaluate("""async (vs) => { const b = B(); b.rows.forEach(r => { r.date = r.date.replace('2026-04', '2026-03'); });
          window.tallyVia = () => 'cloud'; window.postClearReady = async () => true; window.tallyCall = async () => ({ok: true, vouchers: vs});
          window.linkGuid = async () => ({guid: ''});
          const out = await bankCheckReview({all: true}); const r21 = b.rows.find(q => q.id === 'r21'), r2 = b.rows.find(q => q.id === 'r2');
          return {missing: out.missing.map(r => r.id), kept: (out.kept || []).length, r21: [r21.state, !!r21.sentAt, (r21.tally || {}).guid, !!r21.release, r21.postError], r2: [r2.state, (r2.tally || {}).guid, !!r2.release]}; }""", vs)
        ok(r["r21"][:4] == ["ready", True, "g21", False] and "could not prove" in r["r21"][4] and r["r2"] == ["sent", "g2", False] and not r["missing"], "cloud mode, %s: no receipt cleared, nothing released, held with why (%s)" % (label, json.dumps(r)[:300]))
    # bridge mode: a read of Tally in the linked company proves a voucher of that company gone; not one of another company,
    # and never one FinCom's posting register has in Tally
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
    pg.evaluate(REG, [cid, "now", [rec("r4", "in_tally", master_id="2004")], 0]); pg.wait_for_timeout(100)
    r = pg.evaluate("""async () => { const b = B(), at = new Date().toISOString(), rc = (r, g) => Object.assign(r, {state: 'ready', sentAt: at, postedVia: 'bridge', tally: {guid: g, masterId: '1', company: 'ZZ'}});
      rc(b.rows.find(q => q.id === 'r0'), 'COGUID-00000001'); rc(b.rows.find(q => q.id === 'r2'), 'OTHERGUID-00000002'); rc(b.rows.find(q => q.id === 'r4'), 'COGUID-00000004');
      window.tallyVia = () => 'bridge'; window.postClearReady = async () => true; window.linkGuid = async () => ({guid: 'COGUID'});
      window.tallyCall = async () => ({ok: true, via: 'daybook', vouchers: []});
      const out = await bankCheckReview(); const st = id => { const r = b.rows.find(q => q.id === id); return [r.state, !!r.sentAt, !!r.release, r.postError]; };
      return {missing: out.missing.map(r => r.id).sort(), r0: st('r0'), r2: st('r2'), r4: st('r4')}; }""")
    ok(r["missing"] == ["r0"] and r["r0"][:3] == ["ready", False, True], "bridge read in the linked company: its voucher proven gone, cleared and released (%s)" % json.dumps(r["r0"]))
    ok(r["r2"][:3] == ["ready", True, False] and "not of the linked company" in r["r2"][3], "a voucher of another company: kept, held (%s)" % json.dumps(r["r2"]))
    ok(r["r4"][:3] == ["ready", True, False] and "record says it is in Tally" in r["r4"][3], "the register has it in Tally: kept, 'FinCom's record says it is in Tally, but the read did not find it' (%s)" % json.dumps(r["r4"]))

    print("8. a line FinCom's posting register has in Tally never goes in a Tally file, whatever the line says")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
    pg.evaluate(REG, [cid, "now", [rec("r1", "in_tally"), rec("r3", "in_tally")], 0]); pg.wait_for_timeout(100)
    pg.evaluate("() => { window.__files = []; window.__sw = window.bankSendWhy; window.bankSendWhy = () => ''; }")
    pg.evaluate("() => exportBankXml()"); pg.wait_for_timeout(1500)
    pg.evaluate("() => { window.bankSendWhy = window.__sw; }")
    f = pg.evaluate(VCH, 0)
    ok(bool(f) and "UTR100001" not in f["ids"] and "UTR100003" not in f["ids"], "the file leaves out the lines the register has in Tally, even with the line's own check saying go (%s)" % (f and f["n"]))

    print("9. postReconcile leaves a line Tally's read-back did not find in review")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
    pg.evaluate(REG, [cid, "now", [rec("r21", "in_tally", job_id="job-1")], 0]); pg.wait_for_timeout(100)
    r = pg.evaluate("""(cid) => { window.CloudJobs = window.CloudJobs || {}; CloudJobs.list = CloudJobs.list || []; const r = B().rows.find(q => q.id === 'r21');
      const W = 'Failed: not found in Tally when read back after posting, so it is not counted as posted. Look in Tally before posting it again.';
      r.postError = W; postReconcile(cid, true); return [r.state, r.postError === W]; }""", cid)
    ok(r == ["ready", True], "read back and not found: stays Ready with its warning, never flipped to sent (%s)" % r)

    print("10. a posting that ended holds no line from being suggested")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
    r = pg.evaluate("""() => { window.CloudJobs = window.CloudJobs || {}; CloudJobs.list = [{id: 'job-dead', status: 'cancelled'}, {id: 'job-live', status: 'waiting'}];
      const a = B().rows.find(q => q.id === 'r1'), c = B().rows.find(q => q.id === 'r3');
      a.postJob = 'job-dead'; a.ledger = 'Debtors Old'; c.postJob = 'job-live'; c.ledger = 'Debtors Old'; suggestAll([a, c]); CloudJobs.list = [];
      return [a.ledger, c.ledger]; }""")
    ok(r == ["Debtors", "Debtors Old"], "a cancelled posting with no receipt or record: suggested again; one still waiting: held (%s)" % r)

    print("11. a line in a Tally file not seen in Tally for 7 days is under Didn't go through, with a safe Send again")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
    r = pg.evaluate("""() => { const r = B().rows.find(q => q.id === 'r22'), d = n => new Date(Date.now() - n * 864e5).toISOString();
      r.sentAt = d(3); const t3 = bankTabOf(r); r.sentAt = d(8); const t8 = bankTabOf(r); return [t3, t8]; }""")
    ok(r == ["done", "gone"], "3 days: Posted; 8 days: Didn't go through (%s)" % r)
    pg.evaluate(REG, [cid, "now", [rec("r22", "in_tally")], 0]); pg.wait_for_timeout(100)
    r = pg.evaluate("""async () => { const r = B().rows.find(q => q.id === 'r22'); const t = bankTabOf(r); window.__posted = []; window.postBankToTally = async ids => { window.__posted.push(...ids); };
      window.__toasts = []; if (typeof bankFileResend === 'function') await bankFileResend('r22'); else return ['no bankFileResend']; return [t, r.state, window.__posted.length, window.__toasts.join(' | ')]; }""")
    ok(r[0] != "gone" and r[1] == "sent" and r[2] == 0, "the register has it in Tally: not under Didn't go through, never sent again (%s)" % r)
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
    pg.evaluate(REG, [cid, "now", [], 0]); pg.wait_for_timeout(100)
    r = pg.evaluate("""async () => { const r = B().rows.find(q => q.id === 'r22'); r.sentAt = new Date(Date.now() - 8 * 864e5).toISOString();
      window.__posted = []; window.postBankToTally = async ids => { window.__posted.push(...ids); }; window.askConfirm = async () => ({ok: true});
      if (typeof bankFileResend !== 'function') return ['no bankFileResend']; await bankFileResend('r22'); return [r.state, !!r.sentAt, window.__posted]; }""")
    ok(r == ["ready", False, ["r22"]], "Send again after a yes: back to Ready and through Post (with its register check) (%s)" % r)
    ok(not errs, "no page errors (%s)" % errs[:3])
    br.close()
srv.shutdown()
print("\n%s" % ("ALL OK" if not fails else "%d FAILED" % len(fails)))
raise SystemExit(1 if fails else 0)
