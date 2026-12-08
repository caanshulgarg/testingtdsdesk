"""python3 run_posted_marks.py - every line in step with FinCom's posting register (next-fix-posted-marks, the owner's
team, 08-Dec-2026: entries already posted to Tally still showed "Ready to post", and a statement uploaded again after a
stalled posting was posted twice).
Made-up data, FinCom's cloud stubbed in the page: the posting register (tally_post_register) as the page reads it, one
read a client; no posting followed by this page, no posting in the page's list (CloudJobs.list empty), no FinCom Bridge
record. Checked:
(1) a statement whose posting nobody followed: the lines the register has in Tally are marked posted (In Tally, with
    Tally's id), kept; a line waiting or with the Tally computer says so, a line in review says "Needs review" with Tally's
    words, a refused line "Refused by Tally" with the reason; none of them says plain "Ready to post"; Post counts only
    what may go; one read of the register, none more;
(2) the same after a reload, and in a second browser (its own memory of posted lines empty);
(3) a statement uploaded again (new ids, the same fingerprints; the first statement deleted): the lines the register has
    in Tally under the old ids are "Already in Tally" with the date, not counted by Post, never sent; "Not in Tally? Post
    again" stays on them; a line a person or FinCom's copy made ready again on purpose is left ready;
(4) the register not readable: nothing marked, the page as before (no gate);
(5) Post pressed before the marking ran: nothing the register has in Tally is sent;
(6) sales: an invoice the register has in Tally is Posted; one in review says so with Tally's words; an invoice uploaded
    again (same number, year, type, amount) is Already in Tally;
(7) bills: a bill the register has in Tally is marked; a bill uploaded again after its first copy was deleted in FinCom
    is marked, not offered to Post;
(8) fast: a statement of 700 lines marked with no task over 50 ms.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_posted_marks.py"""
import os, threading, functools, http.server, re
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("POSTED_MARKS_PORT") or 8367)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"

SETUP = r"""async () => {
  const G = "Made Up Traders Pvt Ltd", BANK = "Made Up Bank", PARTY = "Sundry Receipts";
  const c = newCompany({name: G, gstin: ""}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: BANK, acct: "2526", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const mk = (n, p, fpp) => Array.from({length: n}, (_, i) => ({id: p + i, fp: (fpp || "fp-") + i, date: "2026-11-" + String(1 + (i % 28)).padStart(2, "0"), debit: 0, credit: 1000 + i,
    narr: "NEFT CR MADE UP CUSTOMER " + i, dec: {name: "MADE UP CUSTOMER " + i, mode: "NEFT"}, ledger: PARTY, state: "ready", balOk: true, userSet: true}));
  window.__mk = mk; window.__G = G;
  const bank = (rows, sid) => ({cid: c.id, loading: false, stmts: [{id: sid || "s1", acctId: "a1", bank: BANK, acct: "2526", from: "2026-11-01", to: "2026-11-30"}], cur: sid || "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: PARTY, group: "Sundry Debtors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []});
  window.__bank = bank;
  window.ensureTallyCompany = async () => G; window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true; window.checkBankBalance = async () => null;
  window.tallyCall = async () => ({ok: true, via: "copy", vouchers: [], readDays: false});
  // the FinCom Bridge on this computer: up, with no record of any posting; what it is sent is kept
  const T = window.__T = {sent: [], reads: 0, reg: [], regOff: false};
  Object.assign(Bridge.st, {state: "up", version: "2.4.9", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: G, port: 9000}); Bridge.ensureProven = async () => true; Bridge.refresh = async () => true;
  Bridge.call = async (path, body) => {
    if (path === "/jobs" && body){ const vs = [].concat(body.vouchers || []); T.sent.push(vs.map(v => v.id)); const at = new Date().toISOString();
      T.job = {id: body.jobId, status: "done", company: G, total: vs.length, done: vs.length, checking: false, message: "Posted", finishedAt: at,
        results: vs.map(v => ({id: v.id, kind: "voucher", ok: true, verified: false, byReply: true, company: G, created: vs.length, altered: 0, errors: 0, batchN: vs.length, batchEnd: "9000", sentAt: at, vchType: "Receipt", vchDate: "20261101", message: ""}))};
      return {id: body.jobId, status: "running", company: G, total: vs.length, done: 0, results: []}; }
    if (/^\/jobs\?id=/.test(path)){ if (T.job) return JSON.parse(JSON.stringify(T.job)); throw Object.assign(new Error("No such job."), {code: "bridge"}); }
    if (path === "/status") return {ok: true, linkGuid: true};
    return {ok: true};
  };
  // FinCom's cloud: signed in, the client's link, and the posting register as kept in window.__T.reg (one read counted)
  const LINK = {book_id: "bk-1", client_id: c.id, company_guid: "made-up-guid-0001", company_name: G, state: "linked", posting_allowed: true, version: 1};
  TCloud.on = () => true; TCloud.st[c.id] = {at: Date.now(), books: [{book: "bk-1", company: G, from: null}]};
  TCloud.status = async () => TCloud.st[c.id].books; TCloud.rpc = async () => ({ok: true});
  TCloud.restAll = async (u) => { if (/^tally_post_register\?/.test(String(u))){ T.reads++; if (T.regOff) throw Error("PGRST205: Could not find the table 'public.tally_post_register' in the schema cache"); return JSON.parse(JSON.stringify(T.reg)); } return []; };
  CloudJobs.load = async () => null; CloudJobs.list = [];
  Cloud.api = async (u) => /^tally_links\?/.test(String(u)) ? [LINK] : [];
  if (typeof LinkRec === "object") Object.assign(LinkRec.st, {rows: null, at: 0, p: null, pf: null, missing: false, err: ""});
  // a record of the register, as migration 111 keeps it: fincom_id is the tag the voucher carries (a bank line: its
  // fingerprint's hash; a bill or an invoice: its id), entry_id the entry's id when it was sent
  const t = h => new Date(Date.now() - h * 3600e3).toISOString();
  window.__rec = (fid, eid, state, o) => Object.assign({fincom_id: fid, entry_id: eid, kind: "bank", company: G, state, master_id: state === "in_tally" ? String(7000 + T.reg.length) : null, id_inferred: false,
    vch_type: "Receipt", vch_no: "", vch_date: "2026-11-01", amount: 1000, tally_words: null, job_id: "0a0a0a0a-1111-4222-8333-00000000000" + (T.reg.length % 10), source: state === "in_tally" ? "reply" : "status",
    changed_by: null, changed_at: t(3), queued_at: t(20), sent_at: state === "queued" ? null : t(3), settled_at: state === "in_tally" || state === "refused" ? t(3) : null}, o || {});
  window.__forget = () => { if (typeof PostReg === "object") Object.assign(PostReg, {readable: null, by: {}, busy: {}, missingAt: 0}); if (typeof PostStep === "object") Object.assign(PostStep, {sig: {}, fresh: {}, last: null}); T.reads = 0; };
  window.__forget();
  return c.id;
}"""
# the statement of (1): 10 lines; the register: 4 in Tally, 1 waiting, 1 with the Tally computer, 2 in review (Tally made
# 9 of 10), 1 refused, 1 it has never heard of
CASE1 = r"""() => { const T = window.__T, R = window.__rec, tag = i => fpHash("fp-" + i), W = "Tally's reply: created 9 of 10, exceptions 1";
  T.reg = [R(tag(0), "s1-0", "in_tally"), R(tag(1), "s1-1", "in_tally"), R(tag(2), "s1-2", "in_tally"), R(tag(3), "s1-3", "in_tally"), R(tag(4), "s1-4", "queued"), R(tag(5), "s1-5", "sent"),
    R(tag(6), "s1-6", "needs_review", {tally_words: W}), R(tag(7), "s1-7", "needs_review", {tally_words: W}), R(tag(8), "s1-8", "refused", {tally_words: "Ledger 'Made Up Sundry' does not exist!"})];
  window.__forget(); S.bank = window.__bank(window.__mk(10, "s1-")); S.tab = "bank"; render(); }"""
ROWS = "B().rows.map(r => ({id: r.id, st: r.state, by: r.postByReply === true, vch: r.tally && (r.tally.vch || r.tally.masterId), how: r.tallyHow || '', err: r.postError || '', at: r.sentAt || ''}))"
BTN = "(() => { const b = [...document.querySelectorAll('#app button')].find(x => /^(Post to Tally|Create Tally file) \\(/.test(x.innerText.trim())); return b ? b.innerText.trim() : ''; })()"
# the row of a line as the page shows it: its status words and the words under its ledger
SHOWN = """(id) => { const tr = [...document.querySelectorAll('#app table.bk-table tbody tr')].find(t => t.querySelector('[data-bled="' + id + '"]') || (t.getAttribute('data-id') || t.getAttribute('data-row') || '') === id) ||
    [...document.querySelectorAll('#app table.bk-table tbody tr')].find(t => t.innerText.includes('CUSTOMER ' + id.split('-').pop() + '\\n') || t.innerText.includes('CUSTOMER ' + id.split('-').pop() + ' '));
  if (!tr) return null; const tag = tr.querySelector('td.bs-st .tag'), reg = tr.querySelector('[data-reg="line"]');
  return {st: tag ? (tag.getAttribute('title') || tag.innerText).trim() : '', reg: reg ? reg.textContent.trim() : '', k: reg ? reg.getAttribute('data-reg-state') : '', seen: !!(reg && getComputedStyle(reg).display !== 'none' && reg.getClientRects().length), text: tr.innerText.replace(/\\s+/g, ' ')}; }"""

def run(pg, look):
    E = pg.evaluate; W = pg.wait_for_timeout
    pg.goto("http://localhost:%d/" % PORT); W(2500); E(OPEN); W(300)
    cid = E(SETUP); W(300)
    ok(E("typeof PostReg") == "object", "[%s] the Bank page loads the posting register's part" % look) if E("(() => { S.tab = 'bank'; S.bank = window.__bank(window.__mk(1, 'w-')); render(); return 1; })()") and (W(600) or True) else None

    # ---------- (1) a posting nobody followed
    E(CASE1); W(1500)
    R = E(ROWS)
    ok([r["st"] for r in R] == ["sent"] * 4 + ["ready"] * 6, "[%s] (1) the 4 lines the register has in Tally are marked posted, the others kept (%s)" % (look, [r["st"] for r in R]))
    ok(all(r["by"] and r["vch"] and r["at"] for r in R[:4]), "[%s] (1) each with Tally's id and when it was sent (%s)" % (look, R[0]))
    sh = [E(SHOWN, "s1-%d" % i) for i in range(10)]
    ok(all(s for s in sh), "[%s] (1) every line is on the page" % look)
    if all(s for s in sh):
        ok(all("in Tally" in s["st"] or "In Tally" in s["st"] for s in sh[:4]) and all("Posted to Tally: voucher id" in s for s in E("B().rows.slice(0, 4).map(r => postMarkWords(postMarkFor(B().cid, r.id, r)))")) and (look == "new" or "Posted to Tally: voucher id" in sh[0]["text"]), "[%s] (1) the 4 say In Tally, 'Posted to Tally: voucher id ...' (%s / %s)" % (look, sh[0]["st"], sh[0]["text"][:150]))
        ok(sh[4]["k"] == "sending" and sh[4]["reg"] == "Waiting to be sent to Tally" and sh[5]["k"] == "sending" and sh[5]["reg"] == "With the Tally computer now", "[%s] (1) the line waiting and the one with the Tally computer say so (%s | %s)" % (look, sh[4]["reg"], sh[5]["reg"]))
        ok(all(s["k"] == "review" and s["reg"] == "Needs review: Tally's reply: created 9 of 10, exceptions 1 \u00b7 settle it on Post to Tally" for s in sh[6:8]), "[%s] (1) the lines in review say Needs review with Tally's words (%s)" % (look, sh[6]["reg"]))
        ok(all(s["seen"] for s in sh[6:9]) and (look == "new" or all(s["seen"] for s in sh[4:6])), "[%s] (1) the words are in view under the ledger (the new look: the red ones; the others are the status word's)" % look)
        ok(sh[8]["k"] == "refused" and sh[8]["reg"] == "Refused by Tally: Ledger 'Made Up Sundry' does not exist!", "[%s] (1) the refused line says Refused by Tally with the reason (%s)" % (look, sh[8]["reg"]))
        want = ["Sent \u00b7 waiting for the Tally computer", "Sent \u00b7 with the Tally computer now", "To review \u00b7 Tally\u2019s reply needs a look", "To review \u00b7 Tally\u2019s reply needs a look", "Problem \u00b7 refused by Tally"] if look == "new" else ["In the queue", "Sent to Tally", "Needs review", "Needs review", "Refused by Tally"]
        ok([s["st"] for s in sh[4:9]] == want, "[%s] (1) their status words (%s)" % (look, [s["st"] for s in sh[4:9]]))
        ok(not any(re.match(r"^Ready( to post)?$", s["st"]) for s in sh[:9]) and re.match(r"^Ready( to post)?$", sh[9]["st"]), "[%s] (1) none of the 9 says plain Ready; the line the register has never heard of does (%s)" % (look, sh[9]["st"]))
    ok(E(BTN) == "Post to Tally (2)", "[%s] (1) Post counts what may go: the refused line and the new one (%s)" % (look, E(BTN)))
    ok(E("window.__T.reads") == 1, "[%s] (1) one read of the register, none more (%s)" % (look, E("window.__T.reads")))
    ok(len(E("window.__T.sent")) == 0, "[%s] (1) nothing was sent to Tally" % look)

    # ---------- (2) a reload, and a second browser: the lines as the cloud kept them before (ready), no memory here
    E("""async () => { const b = B(); await BankDB.set('stmts:' + b.cid, b.stmts); await BankDB.set('stmt:' + b.cid + ':s1', window.__mk(10, 's1-')); await BankDB.set('posted:' + b.cid, {});
      const led = b.ledgers; window.__forget(); bankHealOpen.done = {}; await loadBank(b.cid); B().ledgers = led; B().filter = 'all'; render(); }"""); W(1500)
    R = E(ROWS)
    ok([r["st"] for r in R] == ["sent"] * 4 + ["ready"] * 6 and E(BTN) == "Post to Tally (2)", "[%s] (2) after a reload, in a browser with no memory of the posting: the same marks, Post (2) (%s, %s)" % (look, [r["st"] for r in R], E(BTN)))
    kept = E("(async () => { await new Promise(r => setTimeout(r, 1200)); const rows = await BankDB.get('stmt:' + B().cid + ':s1'); return rows.map(r => r.state); })()")
    ok(kept == ["sent"] * 4 + ["ready"] * 6, "[%s] (2) and the marks are kept with the statement, for everyone (%s)" % (look, kept))

    # ---------- (3) the statement uploaded again: new ids, the same fingerprints; the register holds the old ids
    E(r"""() => { const T = window.__T, R = window.__rec, tag = i => fpHash("fp-" + i);
      T.reg = [0, 1, 2, 3, 4, 5].map(i => R(tag(i), "old-" + i, "in_tally", {vch_no: String(40 + i), sent_at: "2026-11-23T06:30:00Z", settled_at: "2026-11-23T06:31:00Z", changed_at: "2026-11-23T06:31:00Z", queued_at: "2026-11-23T06:00:00Z"}))
        .concat([R(tag(6), "old-6", "sent")]);
      window.__forget(); const rows = window.__mk(10, "new-"); rows[1].state = "suggested"; rows[1].userSet = false;
      // made ready again on purpose: FinCom's copy said deleted in Tally (4); a person took it back out of Tally (5)
      rows[4].copyGone = true; rows[4].postError = "Deleted in Tally (FinCom's copy of Tally): ready to post again.";
      Object.assign(rows[5], {postClearedJobs: [], postClearedMark: "2026-12-01T00:00:00Z"});
      S.bank = window.__bank(rows, "s2"); render(); }"""); W(1500)
    R = E(ROWS)
    ok([r["st"] for r in R] == ["intally"] * 4 + ["ready"] * 6, "[%s] (3) uploaded again: the 4 lines the register has in Tally under the old ids are Already in Tally (%s)" % (look, [r["st"] for r in R]))
    ok(all(r["how"] == "posted by FinCom on 23-Nov-2026" for r in R[:4]), "[%s] (3) with the date FinCom posted them (%s)" % (look, R[0]["how"]))
    s0 = E(SHOWN, "new-0"); s6 = E(SHOWN, "new-6"); s4 = E(SHOWN, "new-4"); s5 = E(SHOWN, "new-5")
    if look == "new" and s0: s0["text"] = E("(() => { B().drawer = 'new-0'; render(); return 1; })()") and (W(500) or True) and pg.inner_text("#app [data-drawer-tally]"); E("() => { B().drawer = null; render(); }")
    ok(bool(s0) and "Already in Tally: Receipt \u00b7 40 (posted by FinCom on 23-Nov-2026)" in s0["text"] and ("already in Tally" in s0["st"] or "Already in Tally" in s0["st"]), "[%s] (3) the line says: Already in Tally: Receipt \u00b7 40 (posted by FinCom on 23-Nov-2026) (%s)" % (look, s0 and s0["text"][:170]))
    ok(bool(s6) and s6["k"] == "sending" and s6["reg"] == "With the Tally computer now", "[%s] (3) a line still with the Tally computer under its old id says so (%s)" % (look, s6 and s6["reg"]))
    ok(bool(s4) and bool(s5) and not s4["k"] and not s5["k"] and R[4]["st"] == "ready" and R[5]["st"] == "ready" and "Deleted in Tally (FinCom's copy of Tally): ready to post again." in R[4]["err"], "[%s] (3) a line made ready again on purpose (deleted in Tally by FinCom's copy; taken back by a person) stays ready, its words kept (%s)" % (look, R[4]["err"]))
    ok(E(BTN) == "Post to Tally (5)", "[%s] (3) Post counts the 5 that may go: not the 4 in Tally, not the one with the Tally computer (%s)" % (look, E(BTN)))
    ok(E("bankOwnPost(B().rows[0])") is True, "[%s] (3) such a line is FinCom's own posting: 'Not in Tally? Post again' is offered on it as before" % look)
    E("() => postBankToTally()"); W(2000)
    sent = [x for b in E("window.__T.sent") for x in b]
    ok(sorted(sent) == ["new-4", "new-5", "new-7", "new-8", "new-9"], "[%s] (3) Post sends those 5 only; nothing the register has in Tally or with the Tally computer goes again (%s)" % (look, sorted(sent)))

    # ---------- (4) the register cannot be read: nothing marked, the page as before
    E("""() => { window.__T.regOff = true; window.__T.sent = []; window.__forget(); S.bank = window.__bank(window.__mk(10, "new-"), "s3"); render(); }"""); W(1200)
    R = E(ROWS)
    ok(all(r["st"] == "ready" for r in R) and E(BTN) == "Post to Tally (10)" and not pg.locator("#app [data-reg='line']").count(), "[%s] (4) the register not readable: nothing marked, nothing held back, Post (10) as before (%s)" % (look, E(BTN)))
    E("() => { window.__T.regOff = false; }")

    # ---------- (5) Post pressed before the marking ran (the register read, the lines not yet gone over)
    E(r"""async () => { const T = window.__T, R = window.__rec, tag = i => fpHash("fp-" + i);
      T.reg = [0, 1, 2].map(i => R(tag(i), "old-" + i, "in_tally")); T.sent = []; window.__forget();
      await PostReg.load(S.coId, true); const P = typeof PostStep === "object" ? PostStep : {}; clearTimeout(P.t); P.t = 1;       // the marking held back
      S.bank = window.__bank(window.__mk(6, "p5-"), "s5"); await postBankToTally(); P.t = 0; }"""); W(2000)
    sent = sorted(x for b in E("window.__T.sent") for x in b)
    ok(sent == ["p5-3", "p5-4", "p5-5"], "[%s] (5) Post pressed before the marking: the 3 lines in Tally are not sent (%s)" % (look, sent))
    ok(E("B().rows.slice(0, 3).map(r => r.state)") == ["intally"] * 3, "[%s] (5) and they are marked Already in Tally by the press itself (%s)" % (look, E("B().rows.slice(0, 3).map(r => r.state)")))

    # ---------- (8) fast: 700 lines, 500 of them in Tally by the register
    E(r"""() => { const T = window.__T, R = window.__rec; T.reg = Array.from({length: 500}, (_, i) => R(fpHash("fp-" + i), "big-" + i, "in_tally")); window.__forget();
      window.__lt = []; if (!window.__po){ window.__po = new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))); window.__po.observe({type: "longtask"}); }
      const b = window.__bank(window.__mk(700, "big-"), "s8"); b.filter = "ready"; b.limit = 100; S.bank = b; window.__t8 = performance.now(); render(); }"""); W(2500)
    last = E("typeof PostStep === 'object' ? PostStep.last : null"); lt = E("window.__lt")
    ok(E("B().rows.filter(r => r.state === 'sent').length") == 500 and E(BTN) == "Post to Tally (200)", "[%s] (8) 700 lines: the 500 in Tally marked, Post (200) (%s)" % (look, E(BTN)))
    ok(bool(last) and last["longest"] < 50, "[%s] (8) the marking never held the page 50 ms (its longest stretch %s ms, in %s tasks)" % (look, last and last["longest"], last and last["tasks"]))
    print("       long tasks while the 700 lines were opened and marked: %s" % lt)

    # a statement of 6,000 lines, 5,000 in Tally: gone over a part a task, never 50 ms in one
    big = E(r"""async () => { if (typeof postRegStep !== "function") return null; const T = window.__T, R = window.__rec; T.reg = Array.from({length: 5000}, (_, i) => R(fpHash("fp-" + i), "huge-" + i, "in_tally")); window.__forget();
      await PostReg.load(S.coId, true); const b = window.__bank(window.__mk(6000, "huge-"), "s9"); b.filter = "ready"; b.limit = 50; S.bank = b; PostStep.sig = {};
      await postRegStep(S.coId, {quiet: true}); return {last: PostStep.last, sent: b.rows.filter(r => r.state === "sent").length}; }"""); W(1500)
    ok(bool(big) and big["sent"] == 5000 and big["last"]["longest"] < 50, "[%s] (8) 6,000 lines, 5,000 in Tally: marked a part a task, the longest %s ms of %s tasks" % (look, big and big["last"]["longest"], big and big["last"]["tasks"]))

    # ---------- (6) sales
    E(r"""() => { const T = window.__T, R = window.__rec, G = window.__G;
      const inv = (id, no, st) => ({id, status: st || "ready", source: "upload", fileName: "made-up.pdf", customerLedger: "Made Up Buyer", x: {date: "2026-11-10", number: no, customerName: "Made Up Buyer", customerGstin: "", taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}});
      const S1 = (id, st, o) => R(id, id, st, Object.assign({kind: "sales", vch_type: "Sales", amount: 1180}, o || {}));
      T.reg = [S1("sv1", "in_tally", {vch_no: "MU-1", sent_at: "2026-12-05T08:00:00Z", settled_at: "2026-12-05T08:01:00Z"}), S1("sv2", "needs_review", {vch_no: "MU-2", tally_words: "Tally's reply: created 1 of 20, exceptions 19"}),
        S1("sv3", "sent", {vch_no: "MU-3"}), S1("gone9", "in_tally", {vch_no: "MU-9", vch_date: "2026-11-10", sent_at: "2026-11-23T06:30:00Z"})];
      window.__forget();
      S.sales = {cid: S.coId, list: [inv("sv1", "MU-1"), inv("sv2", "MU-2"), inv("sv3", "MU-3"), inv("sv4", "MU-4"), inv("again9", "MU-9"), inv("sv10", "MU-10")], cfg: Object.assign({}, typeof SALES_CFG_DEFAULT === "object" ? SALES_CFG_DEFAULT : {voucherType: "Sales"}), hist: {}, sel: new Set(), sticky: new Set(), undo: null, filter: "ready", q: ""};
      S.sales.list[1].postJob = "0a0a0a0a-1111-4222-8333-000000000001";
      S.tab = "sales"; render(); }"""); W(1800)
    SV = E("S.sales.list.map(v => ({id: v.id, st: v.status, at: v.postedAt || '', note: v.postNote || ''}))")
    ok(SV[0]["st"] == "posted" and SV[0]["at"] == "2026-12-05T08:00:00Z", "[%s] (6) the invoice the register has in Tally is Posted, with when it was sent (%s)" % (look, SV[0]))
    ok([v["st"] for v in SV[1:4]] == ["ready"] * 3 and SV[5]["st"] == "ready", "[%s] (6) the others keep their state (%s)" % (look, [v["st"] for v in SV]))
    ok(SV[4]["st"] == "intally" and SV[4]["note"] == "Already in Tally (posted by FinCom on 23-Nov-2026)", "[%s] (6) an invoice uploaded again (same number, year, type, amount as a record in Tally) is Already in Tally (%s)" % (look, SV[4]))
    cell = lambda i: E("(id) => { const t = document.querySelector('#app [data-sales-st=\"' + id + '\"]'); if (!t) return null; const l = t.parentElement.querySelector('[data-reg=line]'); return {st: t.innerText.trim(), line: l ? l.innerText.trim() : ''}; }", i)
    c2, c3, c4 = cell("sv2"), cell("sv3"), cell("sv4")
    ok(bool(c2) and c2["st"] == "Needs review" and c2["line"] == "Needs review: Tally's reply: created 1 of 20, exceptions 19 \u00b7 settle it on Post to Tally", "[%s] (6) the invoice in review says Needs review with Tally's words (%s)" % (look, c2))
    ok(bool(c3) and c3["st"] == "Sent to Tally" and c3["line"] == "With the Tally computer now", "[%s] (6) the invoice with the Tally computer says Sent to Tally (%s)" % (look, c3))
    ok(bool(c4) and c4["st"] == "Ready to post" and not c4["line"], "[%s] (6) an invoice the register has never heard of is Ready to post (%s)" % (look, c4))

    sb = E("(() => { const b = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \\(/.test(x.innerText.trim())); return b ? b.innerText.trim() : ''; })()")
    ok(sb == "Post to Tally (2)", "[%s] (6) Post counts the 2 invoices that may go, not the one in review nor the one with the Tally computer (%s)" % (look, sb))
    ok(E("typeof postRegHeld === 'function' && S.sales.list.filter(v => v.status === 'ready' && !postRegHeld(S.coId, v)).map(v => v.id)") == ["sv4", "sv10"], "[%s] (6) and the press takes only those two (postRegHeld, the answer postSalesToTally asks)" % look)

    # ---------- (7) bills
    E(r"""() => { const T = window.__T, R = window.__rec, cid = S.coId;
      const mk = (id, n, no, amt) => { const e = newEntry("Manual entry"); e.id = id; Object.assign(e.x, {vendorName: n, vendorGstin: "", invoiceNo: no, invoiceDate: "2026-11-05", taxable: amt, total: amt});
        e.natureId = "professional"; e.partyLedger = n; e.expenseLedger = "Professional Charges"; S.data[cid].entries[e.id] = e; approve(e); if (e.status !== "approved") Object.assign(e, {status: "approved", approvedAt: new Date(Date.now() - 400 * 3600e3).toISOString()}); return e; };
      mk("bill1", "Made Up Vendor One", "MV-1", 5000); mk("bill2", "Made Up Vendor Two", "MV-2", 6000); mk("bill3", "Made Up Vendor Three", "MV-3", 7000);
      const old = mk("billold", "Made Up Vendor Four", "MV-4", 8000); old.status = "deleted"; old.deleted = {at: "2026-11-24T09:30:00Z", by: "a member", reason: "made up", status: "approved"};
      const again = mk("billnew", "Made Up Vendor Four", "MV-4", 8000); again.notDuplicate = true; again.status = "approved";
      const B1 = (id, st, o) => R(id, id, st, Object.assign({kind: "bill", vch_type: "Purchase", amount: 5000}, o || {}));
      T.reg = [B1("bill1", "in_tally", {master_id: "8101"}), B1("bill2", "needs_review", {tally_words: "Tally's reply: created 9 of 10, exceptions 1"}), B1("billold", "in_tally", {master_id: "8104", sent_at: "2026-11-23T06:30:00Z"})];
      window.__forget(); S.sales = null; S.tab = "invoices"; S.filter = "approved"; render(); }"""); W(2500)
    BL = E("['bill1', 'bill2', 'bill3', 'billnew'].map(id => { const e = D().entries[id]; return {id, sent: !!e.exportedAt, inT: billInTally(e), vch: e.tally && e.tally.vch, note: e.postNote || ''}; })")
    ok(BL[0]["inT"] and str(BL[0]["vch"]) == "8101", "[%s] (7) the bill the register has in Tally is marked posted, with Tally's id (%s)" % (look, BL[0]))
    ok(not BL[1]["sent"] and not BL[2]["sent"], "[%s] (7) a bill in review and a bill never sent are not marked (%s)" % (look, BL[1:3]))
    ok(BL[3]["inT"] and BL[3]["note"] == "Posted before by FinCom; in Tally", "[%s] (7) a bill uploaded again after its first copy was deleted in FinCom is marked: Posted before by FinCom; in Tally (%s)" % (look, BL[3]))
    pb = E("(() => { const b = postBills(S.coId); return {ready: b.ready.map(e => e.id), review: b.review.map(e => e.id)}; })()")
    ok(pb["ready"] == ["bill3"] and pb["review"] == ["bill2"], "[%s] (7) Post to Tally offers only the bill never sent; the one in review waits under Errors (%s)" % (look, pb))
    tag2 = E("(() => { const t = document.querySelector('#app [data-reg-state=\"review\"]'); return t ? {w: t.innerText.trim(), title: t.getAttribute('title')} : null; })()")
    ok(bool(tag2) and tag2["w"] == "Needs review" and "created 9 of 10, exceptions 1" in tag2["title"], "[%s] (7) on Purchase the bill in review says Needs review, with Tally's words (%s)" % (look, tag2))

with sync_playwright() as p:
    br = p.chromium.launch()
    for look in ["classic", "new"]:
        ctx = br.new_context(viewport={"width": 1440, "height": 950})
        if look == "new": ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
        ctx.route(re.compile(r"sentry", re.I), lambda r: r.abort())
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        try: run(pg, look)
        except Exception as e: ok(False, "[%s] the run ended early: %s" % (look, str(e)[:300]))
        ctx.close()
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
