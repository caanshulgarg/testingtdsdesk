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
        want = ["Sending \u00b7 in the queue", "Sending \u00b7 with the Tally computer now"] + (["To review \u00b7 Tally\u2019s reply needs a look", "To review \u00b7 Tally\u2019s reply needs a look", "Problem \u00b7 refused by Tally"] if look == "new" else ["Needs review", "Needs review", "Refused by Tally"])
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
    # (the review, M4: an invoice in review is listed under To review, one with the Tally computer under Done; Ready lists what Post sends)
    def cell(i, tab):
        E("(tab) => { S.sales.filter = tab; render(); }", tab); W(400)
        return E("(id) => { const t = document.querySelector('#app [data-sales-st=\"' + id + '\"]'); if (!t) return null; const l = t.parentElement.querySelector('[data-reg=line]'); return {st: t.innerText.trim(), line: l ? l.innerText.trim() : ''}; }", i)
    c2, c3, c4 = cell("sv2", "review"), cell("sv3", "ready"), cell("sv4", "ready")
    ok(bool(c2) and c2["st"] == "Needs review" and c2["line"] == "Needs review: Tally's reply: created 1 of 20, exceptions 19 \u00b7 settle it on Post to Tally", "[%s] (6) the invoice in review says Needs review with Tally's words (%s)" % (look, c2))
    ok(bool(c3) and c3["st"] == "Sending \u00b7 with the Tally computer now" and c3["line"] == "With the Tally computer now", "[%s] (6) the invoice with the Tally computer says Sending (%s)" % (look, c3))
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

# ---------- the pins of the review of 5835fc445 (08-Dec-2026): H1, H2, M1-M4, L1, E
def review(pg, look):
    E = pg.evaluate; W = pg.wait_for_timeout
    BILL = r"""const mk = (id, n, no, amt) => { const e = newEntry("Manual entry"); e.id = id; Object.assign(e.x, {vendorName: n, vendorGstin: "", invoiceNo: no, invoiceDate: "2026-11-05", taxable: amt, total: amt});
        e.natureId = "professional"; e.partyLedger = n; e.expenseLedger = "Professional Charges"; S.data[cid].entries[e.id] = e; approve(e); if (e.status !== "approved") Object.assign(e, {status: "approved", approvedAt: new Date(Date.now() - 400 * 3600e3).toISOString()}); return e; };"""
    # H2: a corrected bill after its first copy was deleted in Tally and in FinCom; and one whose amount differs
    r = E(r"""async () => { const T = window.__T, R = window.__rec, cid = S.coId; """ + BILL + r"""
      const old = mk("bOld", "Made Up Vendor Five", "MV-5", 8000);
      Object.assign(old, {exportedAt: "2026-11-23T06:30:00Z", postByReply: true, tally: {guid: "g-made-up-1", vch: "8105"}, goneFromTally: "2026-11-25T06:30:00Z"});
      old.status = "deleted"; old.deleted = {at: "2026-11-26T09:30:00Z", by: "a member", reason: "made up", status: "approved"};
      const nw = mk("bNew", "Made Up Vendor Five", "MV-5", 8000); nw.notDuplicate = true; nw.status = "approved";
      const old2 = mk("cOld", "Made Up Vendor Six", "MV-6", 8000); old2.status = "deleted"; old2.deleted = {at: "2026-11-26T09:30:00Z", by: "a member", reason: "made up", status: "approved"};
      const nw2 = mk("cNew", "Made Up Vendor Six", "MV-6", 8800); nw2.notDuplicate = true; nw2.status = "approved";
      // (two copies uploaded again for one record: neither is taken)
      const old3 = mk("dOld", "Made Up Vendor Seven", "MV-7", 500); old3.status = "deleted"; old3.deleted = {at: "2026-11-26T09:30:00Z", by: "a member", reason: "made up", status: "approved"};
      const d1 = mk("dNew1", "Made Up Vendor Seven", "MV-7", 500), d2 = mk("dNew2", "Made Up Vendor Seven", "MV-7", 500); [d1, d2].forEach(e => { e.notDuplicate = true; e.status = "approved"; });
      const B1 = (id, amt, mid) => R(id, id, "in_tally", {kind: "bill", vch_type: "Purchase", amount: amt, master_id: mid});
      T.reg = [B1("bOld", 8000, "8105"), B1("cOld", 8000, "8106"), B1("dOld", 500, "8107")];
      window.__forget(); S.sales = null; S.tab = "invoices"; S.filter = "approved"; render(); await new Promise(r => setTimeout(r, 2500));
      const pb = postBills(cid).ready.map(x => x.id), D0 = D().entries;
      return {ready: pb, inT: ["bNew", "cNew", "dNew1", "dNew2"].filter(id => billInTally(D0[id]))}; }""")
    ok("bNew" in r["ready"] and "bNew" not in r["inT"], "[review H2] a bill uploaded again after its first copy was deleted in Tally (and in FinCom) is offered to Post, not marked (%s)" % r)
    ok("cNew" in r["ready"] and "cNew" not in r["inT"], "[review H2] a corrected bill (8,800, the deleted copy 8,000) is offered to Post, not marked (%s)" % r)
    ok("dNew1" in r["ready"] and "dNew2" in r["ready"], "[review H2] two bills fitting one record: neither is taken for it (%s)" % r)
    E("() => { const d = D().entries; Object.keys(d).forEach(k => delete d[k]); ENTRY_REV++; }")
    # H1 / M1: sales
    r = E(r"""async () => { const T = window.__T, R = window.__rec;
      const inv = (id, no, cust, tot) => ({id, status: "ready", source: "upload", fileName: "made-up.pdf", customerLedger: cust, x: {date: "2026-11-10", number: no, customerName: cust, customerGstin: "", taxable: tot / 1.18, cgst: 0, sgst: 0, igst: 0, total: tot, rate: 18}});
      const S1 = (id, st, o) => R(id, id, st, Object.assign({kind: "sales", vch_type: "Sales", amount: 1180, vch_date: "2026-11-10"}, o || {}));
      T.reg = [S1("q1", "queued", {vch_no: "MU-21"}), S1("q2", "sent", {vch_no: "MU-22"}), S1("t3", "in_tally", {vch_no: "MU-23", sent_at: "2026-11-23T06:30:00Z"}), S1("t5", "in_tally", {vch_no: "MU-25", sent_at: "2026-11-23T06:30:00Z"}),
        S1("r6", "needs_review", {vch_no: "MU-26", tally_words: "made-up words"})];
      window.__forget();
      S.sales = {cid: S.coId, list: [inv("n1", "MU-21", "Made Up Buyer", 1180), inv("n2", "MU-22", "Made Up Buyer", 1180), inv("n3", "MU-23", "Another Made Up Party", 1180), inv("n4", "MU-23", "Made Up Buyer", 1180), inv("n5", "MU-25", "Made Up Buyer", 1180), inv("n9", "MU-29", "Made Up Buyer", 1180), inv("r6", "MU-26", "Made Up Buyer", 1180)],
        cfg: Object.assign({}, typeof SALES_CFG_DEFAULT === "object" ? SALES_CFG_DEFAULT : {voucherType: "Sales"}), hist: {}, sel: new Set(), sticky: new Set(), undo: null, filter: "ready", q: ""};
      S.tab = "sales"; render(); await new Promise(r => setTimeout(r, 2500));
      const b = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \(/.test(x.innerText.trim()));
      const cell = id => { const t = document.querySelector('#app [data-sales-st="' + id + '"]'); return t ? t.innerText.trim() : null; }, c1 = cell("n1"), c2 = cell("n2");
      const tab = (document.querySelector('#app [data-states="sales"] [data-state="ready"]') || {innerText: ""}).innerText.trim().replace(/\s+/g, " ");
      return {st: Object.fromEntries(S.sales.list.map(v => [v.id, v.status])), btn: b ? b.innerText.trim() : "", go: S.sales.list.filter(v => v.status === "ready" && !(typeof postRegHeld === "function" && postRegHeld(S.coId, v))).map(v => v.id),
        n1: c1, n2: c2, counts: salesCounts(), tab, shown: salesVisible().map(v => v.id).sort()}; }""")
    ok(r["st"]["n3"] == "ready" and r["st"]["n4"] == "ready" and "n3" not in r["go"] and "n4" not in r["go"], "[review H1] two invoices of one number (two customers) and one record in Tally: neither is marked Already in Tally (the re-check, M-a: and both are held) (%s)" % r["st"])
    ok(r["st"]["n5"] == "intally", "[review H1] one invoice fitting one record is still Already in Tally (%s)" % r["st"]["n5"])
    ok("n1" not in r["go"] and "n2" not in r["go"] and r["n1"] == "Sending \u00b7 in the queue" and r["n2"] == "Sending \u00b7 with the Tally computer now", "[review M1] an invoice uploaded again while its first copy waits or is with the Tally computer is held, and says so (%s, %s; Post takes %s)" % (r["n1"], r["n2"], r["go"]))
    ok(r["go"] == ["n9"] and r["btn"] == "Post to Tally (1)" and re.search(r"1 · 2 sending$", r["tab"]) is not None and r["shown"] == ["n1", "n2", "n9"] and r["counts"]["review"] == 3, "[review M4, re-check M-b] Sales: the Ready tab says '1 · 2 sending', lists those 3, and the button says Post to Tally (1); the 3 held for a person are under To review (%s, tab '%s', counts %s, listed %s)" % (r["btn"], r["tab"], r["counts"], r["shown"]))
    E("() => { S.sales = null; }")
    # L1: a record of another Tally company
    r = E(r"""async () => { const T = window.__T, R = window.__rec; T.reg = [R(fpHash("fp-0"), "c5-0", "in_tally", {company: "Made Up Old Company 2025"}), R(fpHash("fp-1"), "c5-1", "in_tally")];
      window.__forget(); S.bank = window.__bank(window.__mk(3, "c5-"), "s55"); S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1500));
      return B().rows.map(r => r.state); }""")
    ok(r == ["ready", "sent", "ready"], "[review L1] a record of another Tally company does not mark this client's line; the client's own does (%s)" % r)
    # M3: a line FinCom's copy showed deleted in Tally (ready again), its statement deleted, the same file uploaded
    r = E(r"""async () => { const T = window.__T, R = window.__rec, old = o => ({changed_at: "2026-11-23T06:31:00Z", sent_at: "2026-11-23T06:30:00Z", settled_at: "2026-11-23T06:31:00Z", queued_at: "2026-11-23T06:00:00Z"});
      T.reg = [R(fpHash("fp-0"), "gone-0", "in_tally", old()), R(fpHash("fp-1"), "gone-1", "in_tally", old()), R(fpHash("fp-2"), "gone-2", "in_tally", old())];
      window.__forget(); Trash.put = async () => true; if (typeof Cloud === "object") Cloud.delete = () => {};
      const rows = window.__mk(3, "gone-"); Object.assign(rows[0], {copyGone: true, postError: "Deleted in Tally (FinCom's copy of Tally): ready to post again."}); rows[1].goneFromTally = true; rows[1].state = "intally";
      const b = window.__bank(rows, "s66"); b.keys = {}; S.bank = b; S.tab = "bank";
      const done = await deleteStatement("s66", "made up");
      const nb = window.__bank(window.__mk(3, "re-"), "s67"); nb.hist = b.hist; nb.postedTags = {}; S.bank = nb; window.__toasts = []; const t0 = window.toast; window.toast = m => { window.__toasts.push(String(m)); return t0(m); };
      PostStep.sig = {}; render(); await new Promise(r => setTimeout(r, 1500)); window.toast = t0;
      return {done, st: nb.rows.map(r => r.state), toasts: window.__toasts, btn: (() => { const x = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \(/.test(x.innerText.trim())); return x ? x.innerText.trim() : ''; })()}; }""")
    ok(r["done"] is not False and r["st"] == ["ready", "ready", "intally"] and r["btn"] == "Post to Tally (2)", "[review M3] uploaded again: the lines whose vouchers were deleted in Tally before the statement was deleted are Ready, not 'Already in Tally'; the third is (%s, %s)" % (r["st"], r["btn"]))
    ok(not any("already in Tally" in x and x.startswith("3") or x.startswith("2 entries") for x in r["toasts"]), "[review M3] and no message calls them already in Tally (%s)" % r["toasts"])
    # M4: Bank: the Ready tab, its list and the Post button agree
    r = E(r"""async () => { const T = window.__T, R = window.__rec, tag = i => fpHash("fp-" + i);
      T.reg = [R(tag(0), "c-0", "queued"), R(tag(1), "c-1", "sent"), R(tag(2), "c-2", "needs_review", {tally_words: "made-up words"})];
      window.__forget(); const b = window.__bank(window.__mk(6, "c-"), "sc"); b.filter = "ready"; S.bank = b; S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1500));
      const btn = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \(/.test(x.innerText.trim())), tc = tabCounts(b.rows);
      const tab = (document.querySelector('#app [data-states="bank"] [data-state="ready"]') || {innerText: ""}).innerText.trim().replace(/\s+/g, " ");
      return {tc: {review: tc.review, ready: tc.ready, done: tc.done}, tab, btn: btn ? btn.innerText.trim() : "", rows: [...document.querySelectorAll('#app table.bk-table tbody tr')].length, all: tc.review + tc.ready + tc.done}; }""")
    ok(re.search(r"3 · 2 sending$", r["tab"]) is not None and r["btn"] == "Post to Tally (3)" and r["rows"] == 5 and r["tc"] == {"review": 1, "ready": 5, "done": 0}, "[review M4, re-check M-b] Bank: the Ready tab says '3 · 2 sending', lists those 5, and the button says Post to Tally (3); the line in review is under To review, none under Posted (%s)" % r)
    # M2: Post pressed before the register's first read has come (the read takes 800 ms)
    r = E(r"""async () => { const T = window.__T, R = window.__rec, tag = i => fpHash("fp-" + i);
      T.reg = [0, 1, 2].map(i => R(tag(i), "old-" + i, "in_tally")); T.sent = []; window.__forget();
      const ra = TCloud.restAll; TCloud.restAll = async (u) => { if (/^tally_post_register/.test(u)) await new Promise(r => setTimeout(r, 800)); return ra(u); };
      S.bank = window.__bank(window.__mk(5, "f-"), "sf"); S.tab = "bank"; render();
      const t0 = performance.now(); await postBankToTally(); const first = Math.round(performance.now() - t0); await new Promise(r => setTimeout(r, 1500)); TCloud.restAll = ra;
      const sent = [].concat(...T.sent).sort();
      // the register already read: what the wait adds to a press (nothing to wait for)
      let add = null; if (typeof postRegReady === "function"){ const a = performance.now(); await postRegReady(S.coId); add = Math.round((performance.now() - a) * 10) / 10; }
      // the register never answering (bank audit BANK-02, 26-Dec-2026): the press is held for PostReg.WAIT_MS, then nothing is sent, said
      T.sent = []; window.__forget(); const wm = PostReg.WAIT_MS; PostReg.WAIT_MS = 1500; TCloud.restAll = async (u) => { if (/^tally_post_register/.test(u)) await new Promise(r => setTimeout(r, 6000)); return ra(u); };
      S.bank = window.__bank(window.__mk(2, "g-"), "sg"); render(); const t1 = performance.now(); await postBankToTally(); const slow = Math.round(performance.now() - t1); TCloud.restAll = ra; PostReg.WAIT_MS = wm;
      return {sent, first, add, slow, sentSlow: [].concat(...T.sent).sort()}; }""")
    ok(r["sent"] == ["f-3", "f-4"], "[review M2] Post pressed before the register's first read: it waits for it (%s ms in all), and the 3 lines in Tally are not sent (%s)" % (r["first"], r["sent"]))
    ok(r["add"] is not None and r["add"] < 30, "[review M2] with the register already read the wait adds nothing to a press (%s ms)" % r["add"])
    ok(r["sentSlow"] == [] and 1400 <= r["slow"] < 4500, "[review M2, BANK-02] a register that does not answer holds the press for PostReg.WAIT_MS, then sends nothing (%s ms, sent %s)" % (r["slow"], r["sentSlow"]))
    W(4500)

# ---------- the pins of the re-check of 1b2136d31 (08-Dec-2026): H-d, M-a, M-b, M-c, Low
def review2(pg, look):
    E = pg.evaluate; W = pg.wait_for_timeout
    PB = "(() => { const x = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \\(/.test(x.innerText.trim())); return x ? x.innerText.trim() : ''; })()"
    # H-d: marked from the register, released in another browser, then in Tally again (or waiting) under a new posting
    for end in ["in_tally", "queued"]:
        r = E(r"""async (end) => { const T = window.__T, R = window.__rec, tag = fpHash("fp-0"), cid = S.coId;
          const recA = R(tag, "h-0", "in_tally", {changed_at: "2026-12-08T05:00:00Z"}); T.reg = [recA]; window.__forget();
          const b = window.__bank(window.__mk(2, "h-"), "sh" + end); S.bank = b; S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1200));
          const first = b.rows[0].state;
          T.reg = [Object.assign({}, recA, {state: "released", changed_at: "2026-12-08T06:00:00Z", master_id: null})]; await PostReg.load(cid, true); await new Promise(r => setTimeout(r, 800));
          const mid = b.rows[0].state;
          // (a read made before the release, come late: never marks it again)
          T.reg = [recA]; await PostReg.load(cid, true); await new Promise(r => setTimeout(r, 600)); const stale = b.rows[0].state;
          T.reg = [Object.assign({}, recA, {state: end, changed_at: "2026-12-08T07:00:00Z", job_id: "0a0a0a0a-1111-4222-8333-0000000000ee", queued_at: "2026-12-08T06:30:00Z", sent_at: end === "queued" ? null : "2026-12-08T06:40:00Z"})];
          await PostReg.load(cid, true); await new Promise(r => setTimeout(r, 800));
          return {first, mid, stale, end: b.rows[0].state, why: bankSendWhy(b.rows[0], b)}; }""", end)
        ok(r["first"] == "sent" and r["mid"] == "ready" and r["stale"] == "ready" and r["why"] != "" and (r["end"] == "sent" if end == "in_tally" else r["why"] == "sending") and E(PB) == "Post to Tally (1)",
           "[re-check H-d] in Tally, released elsewhere, then %s under a new posting: the line ends %s, never plain Ready, never sent again (%s, %s)" % (end, "marked" if end == "in_tally" else "held", r, E(PB)))
    # M-a: two invoices uploaded again both fit one record in Tally: neither marked, both held with words, settled by a person
    r = E(r"""async () => { const T = window.__T, R = window.__rec;
      const inv = (id, no, cust) => ({id, status: "ready", source: "upload", fileName: "made-up.pdf", customerLedger: cust, x: {date: "2026-11-10", number: no, customerName: cust, customerGstin: "", taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}});
      T.reg = [R("g8", "g8", "in_tally", {kind: "sales", vch_type: "Sales", amount: 1180, vch_no: "MU-8", vch_date: "2026-11-10", sent_at: "2026-11-23T06:30:00Z"})]; window.__forget();
      S.sales = {cid: S.coId, list: [inv("a8", "MU-8", "Made Up Buyer"), inv("z1", "MU-1", "Made Up Buyer"), inv("b8", "MU-8", "Other Made Up Party")], cfg: Object.assign({}, typeof SALES_CFG_DEFAULT === "object" ? SALES_CFG_DEFAULT : {voucherType: "Sales"}), hist: {}, sel: new Set(), sticky: new Set(), undo: null, filter: "review", q: ""};
      S.tab = "sales"; render(); await new Promise(r => setTimeout(r, 1500));
      const btn = () => { const x = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \(/.test(x.innerText.trim())); return x ? x.innerText.trim() : ''; };
      const line = id => { const t = document.querySelector('#app [data-sales-st="' + id + '"]'); const l = t && t.parentElement.querySelector('[data-reg=line]'); return l ? l.innerText.trim() : ''; };
      const out = {st: S.sales.list.map(v => v.status), btn: btn(), a8: line("a8"), b8: line("b8"), go: S.sales.list.filter(v => v.status === "ready" && !(typeof postRegHeld === "function" && postRegHeld(S.coId, v))).map(v => v.id), counts: salesCounts(),
        has: !!document.querySelector('#app [data-reg-notthis="b8"]')};
      // the person says the second is not that entry
      if (out.has){ const ac = window.askConfirm; window.askConfirm = async () => ({ok: true}); document.querySelector('#app [data-reg-notthis="b8"]').click(); await new Promise(r => setTimeout(r, 1500)); window.askConfirm = ac; }
      out.after = S.sales.list.map(v => v.id + ":" + v.status); out.btn2 = btn(); return out; }""")
    ok(r["st"] == ["ready"] * 3 and r["go"] == ["z1"] and r["btn"] == "Post to Tally (1)" and r["counts"]["ready"] == 1, "[re-check M-a] two invoices fitting one record in Tally: neither is marked, both are held: Post takes only the third (%s, %s, takes %s)" % (r["st"], r["btn"], r["go"]))
    ok(r["a8"] == r["b8"] and r["a8"].startswith("One of these 2 invoices is already in Tally (Sales MU-8, posted by FinCom on 23-Nov-2026)") and "Not this Tally entry" in r["a8"], "[re-check M-a] each says why (%s)" % r["a8"])
    ok(r["has"] and r["after"] == ["a8:intally", "z1:ready", "b8:ready"] and r["btn2"] == "Post to Tally (2)", "[re-check M-a] 'Not this Tally entry' on one settles it: the other is Already in Tally, this one goes (%s, %s)" % (r.get("after"), r.get("btn2")))
    E("() => { S.sales = null; }")
    # M-b: lines waiting or with the Tally computer stay under Ready, labelled Sending, not counted by Post; the tab says so
    r = E(r"""async () => { const T = window.__T, R = window.__rec, tag = i => fpHash("fp-" + i);
      T.reg = [R(tag(0), "d-0", "queued"), R(tag(1), "d-1", "sent"), R(tag(2), "d-2", "needs_review", {tally_words: "made-up words"})];
      window.__forget(); const b = window.__bank(window.__mk(5, "d-"), "sd"); b.filter = "ready"; S.bank = b; S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1500));
      const tab = (document.querySelector('#app [data-states="bank"] [data-state="ready"]') || {innerText: ""}).innerText.trim().replace(/\s+/g, " ");
      const done = (document.querySelector('#app [data-states="bank"] [data-state="intally"]') || {innerText: ""}).innerText.trim().replace(/\s+/g, " ");
      const chips = [...document.querySelectorAll('#app table.bk-table tbody tr td.bs-st .tag')].map(t => (t.getAttribute("title") || t.innerText).trim());
      const btn = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \(/.test(x.innerText.trim()));
      return {tabOf: b.rows.map(r => bankTabOf(r)), tab, done, chips, btn: btn ? btn.innerText.trim() : ""}; }""")
    ok(r["tabOf"] == ["ready", "ready", "review", "ready", "ready"] and re.search(r"\b0$", r["done"]) is not None, "[re-check M-b] lines waiting or with the Tally computer are under Ready, never counted as posted (%s, '%s')" % (r["tabOf"], r["done"]))
    ok(re.search(r"2 · 2 sending$", r["tab"]) is not None and r["btn"] == "Post to Tally (2)" and sorted(c.split(" \u00b7 ")[0] for c in r["chips"]).count("Sending") == 2, "[re-check M-b] the tab says '2 · 2 sending', the button Post to Tally (2), the two lines 'Sending' ('%s', %s, %s)" % (r["tab"], r["btn"], r["chips"]))
    # M-c: the record's company written another way is still this client's; a company that is not: held with words, never Ready
    out = []
    for comp in ["MADE UP TRADERS PVT LTD ", "Made Up Traders  Pvt Ltd", "Made Up Traders Pvt. Ltd.", "Made Up\u00a0Traders Pvt Ltd", "Made Up Traders Pvt Ltd (2025-26)", "Made Up Traders Pvt Ltd 2025-26"]:
        out.append(E(r"""async (comp) => { const T = window.__T, R = window.__rec; T.reg = [R(fpHash("fp-0"), "k-0", "in_tally", {company: comp}), R(fpHash("fp-1"), "old-k1", "in_tally", {company: comp})];
          window.__forget(); S.bank = window.__bank(window.__mk(3, "k-"), "sk" + comp.length + comp.charCodeAt(7)); S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1000));
          return B().rows.map(r => r.state).join(","); }""", comp))
    ok(out == ["sent,intally,ready"] * 6, "[re-check M-c] the company's name written another way (case, spaces, a dot, a year at its end) is still the client's: the lines are marked (%s)" % out)
    r = E(r"""async () => { const T = window.__T, R = window.__rec; T.reg = [R(fpHash("fp-0"), "o-0", "in_tally", {company: "Made Up Other Company"}), R(fpHash("fp-1"), "old-o1", "in_tally", {company: "Made Up Other Company"})];
      window.__forget(); const b = window.__bank(window.__mk(3, "o-"), "so"); b.filter = "review"; S.bank = b; S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1200));
      const btn = () => { const x = [...document.querySelectorAll('#app button')].find(x => /^Post to Tally \(/.test(x.innerText.trim())); return x ? x.innerText.trim() : ''; };
      const out = {st: b.rows.map(r => r.state), btn: btn(), why: b.rows.map(r => bankSendWhy(r, b)), line: (document.querySelector('#app [data-reg="line"]') || {textContent: ""}).textContent.trim(), has: !!document.querySelector('#app [data-reg-other="o-0"]')};
      if (out.has){ const ac = window.askConfirm; window.askConfirm = async () => ({ok: true}); document.querySelector('#app [data-reg-other="o-0"]').click(); await new Promise(r => setTimeout(r, 800)); window.askConfirm = ac; }
      out.btn2 = btn(); out.why2 = bankSendWhy(b.rows[0], b); return out; }""")
    ok(r["st"] == ["ready"] * 3 and r["btn"] == "Post to Tally (1)" and r["why"][:2] == ["review", "review"], "[re-check M-c] a record of another Tally company: the lines are not marked, and not Ready either: held, Post (1) (%s, %s)" % (r["st"], r["btn"]))
    ok(r["line"].startswith("In Tally in Made Up Other Company") and r["has"] and r["btn2"] == "Post to Tally (2)" and r["why2"] == "", "[re-check M-c] it says 'In Tally in Made Up Other Company ...', and a person can let it go here (%s; then %s)" % (r["line"], r["btn2"]))
    # Low: a register that never answers is waited for once in a page session; and it is asked again later
    r = E(r"""async () => { const T = window.__T, R = window.__rec; T.reg = [R(fpHash("fp-0"), "old-n0", "in_tally")]; T.sent = []; window.__forget(); if (typeof PostStep === "object") PostStep.waited = {}; const wm = PostReg.WAIT_MS; PostReg.WAIT_MS = 1500;
      const ra = TCloud.restAll; let asked = 0; TCloud.restAll = async (u) => { if (/^tally_post_register/.test(u)){ asked++; return new Promise(() => {}); } return ra(u); };
      S.bank = window.__bank(window.__mk(2, "n-"), "sn"); S.tab = "bank"; render();
      const t1 = performance.now(); await postBankToTally(); const first = Math.round(performance.now() - t1);
      S.bank = window.__bank(window.__mk(2, "n2-", "fq-"), "sn2"); render(); const t2 = performance.now(); await postBankToTally(); const second = Math.round(performance.now() - t2);
      // the stuck read is given up after a while: the register is asked again
      const a0 = asked; Object.keys(PostReg.busy).forEach(k => { if (typeof PostReg.busy[k] === "number") PostReg.busy[k] -= 60000; }); TCloud.restAll = ra; await PostReg.load(S.coId, true);
      PostReg.WAIT_MS = wm; return {first, second, readAgain: !!PostReg.by[S.coId], asked: a0, sent: [].concat(...T.sent)}; }""")
    # (bank audit BANK-02) a Bank press never goes on unread: each press waits again, bounded, and sends nothing
    ok(r["first"] >= 1400 and r["second"] >= 1400 and r["first"] < 4500 and r["second"] < 4500 and r["sent"] == [], "[re-check Low, BANK-02] a register that never answers holds each press for PostReg.WAIT_MS and nothing is sent (%s ms, %s ms, sent %s)" % (r["first"], r["second"], r["sent"]))
    ok(r["readAgain"], "[re-check Low] and a read that never came back does not stop the register being read later")
    W(4500)

# ---------- the pins of the third re-check of b7ba74d94 (08-Dec-2026): N1, N3 (N2 is speed: the perf figures in the report)
def review3(pg, look):
    E = pg.evaluate; W = pg.wait_for_timeout
    # N1: a record in another Tally company: never marked from (Post's own marking too); "Post it here" then Post SENDS it
    r = E(r"""async () => { const ac = window.askConfirm; window.askConfirm = async () => ({ok: true}); const T = window.__T, R = window.__rec, G = window.__G;
      T.reg = [R(fpHash("fp-0"), "o-0", "in_tally", {company: "Made Up Other Books Pvt Ltd"}), R(fpHash("fp-1"), "o-1", "in_tally", {company: "Made Up Other Books Pvt Ltd"})]; T.sent = []; window.__forget();
      const b = window.__bank(window.__mk(3, "o-"), "so6"); b.filter = "all"; S.bank = b; S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1500));
      const n0 = typeof postReconcile === "function" ? postReconcile(S.coId, true) : 0, st0 = b.rows.map(r => r.state);
      if (typeof postRegOtherOk === "function") await postRegOtherOk("bank", "o-0");
      await postBankToTally(); await new Promise(r => setTimeout(r, 1500)); window.askConfirm = ac;
      return {n0, st0, sent: [].concat(...T.sent).sort(), after: b.rows.map(r => r.state), company: b.rows[0].tally && b.rows[0].tally.company, mine: G,
        mark: typeof postRegMark === "function" ? (postRegMark(S.coId, "o-1") || {}).company || "" : "?", held: bankSendWhy(b.rows[1], b)}; }""")
    ok(r["n0"] == 0 and r["st0"] == ["ready"] * 3, "[re-check 3, N1] a record in another Tally company marks nothing, by the Post page's own marking either (postReconcile marked %s; %s)" % (r["n0"], r["st0"]))
    ok(r["sent"] == ["o-0", "o-2"] and r["after"] == ["sent", "ready", "sent"] and r["company"] == r["mine"], "[re-check 3, N1] after 'Post it here' and Post the line is SENT and ends marked in this client's company; the one not let go stays held (sent %s, %s, in %s)" % (r["sent"], r["after"], r["company"]))
    ok(r["mark"] == "" and r["held"] == "review", "[re-check 3, N1] and no line carries the other company's voucher as its own (%s, %s)" % (r["mark"], r["held"]))
    # (sales and bills by the same rule)
    r = E(r"""async () => { const ac = window.askConfirm; window.askConfirm = async () => ({ok: true}); const T = window.__T, R = window.__rec, cid = S.coId;
      const inv = (id, no) => ({id, status: "ready", source: "upload", fileName: "made-up.pdf", customerLedger: "Made Up Buyer", x: {date: "2026-11-10", number: no, customerName: "Made Up Buyer", customerGstin: "", taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, rate: 18}});
      const e = newEntry("Manual entry"); e.id = "ob1"; Object.assign(e.x, {vendorName: "Made Up Vendor Nine", vendorGstin: "", invoiceNo: "MV-9", invoiceDate: "2026-11-05", taxable: 900, total: 900});
      e.natureId = "professional"; e.partyLedger = "Made Up Vendor Nine"; e.expenseLedger = "Professional Charges"; S.data[cid].entries[e.id] = e; approve(e); if (e.status !== "approved") Object.assign(e, {status: "approved", approvedAt: new Date(Date.now() - 400 * 3600e3).toISOString()});
      const O = {company: "Made Up Other Books Pvt Ltd"};
      T.reg = [R("os1", "os1", "in_tally", Object.assign({kind: "sales", vch_type: "Sales", amount: 1180, vch_no: "MU-31"}, O)), R("ob1", "ob1", "in_tally", Object.assign({kind: "bill", vch_type: "Purchase", amount: 900, master_id: "8109"}, O))]; window.__forget();
      S.sales = {cid, list: [inv("os1", "MU-31")], cfg: Object.assign({}, typeof SALES_CFG_DEFAULT === "object" ? SALES_CFG_DEFAULT : {voucherType: "Sales"}), hist: {}, sel: new Set(), sticky: new Set(), undo: null, filter: "review", q: ""};
      S.tab = "sales"; render(); await new Promise(r => setTimeout(r, 1500));
      const n = typeof postReconcile === "function" ? postReconcile(cid, true) : 0, v = S.sales.list[0];
      const out = {n, sales: v.status, held: typeof postRegHeld === "function" && postRegHeld(cid, v), bill: billInTally(e), bucket: postBucket(e, {jobs: postJobStates(cid)})};
      if (typeof postRegOtherOk === "function") await postRegOtherOk("sales", "os1"); await new Promise(r => setTimeout(r, 600)); window.askConfirm = ac;
      out.held2 = typeof postRegHeld === "function" && postRegHeld(cid, v); out.sales2 = v.status; delete S.data[cid].entries.ob1; ENTRY_REV++; S.sales = null; return out; }""")
    ok(r["n"] == 0 and r["sales"] == "ready" and r["held"] is True and r["held2"] is False and r["sales2"] == "ready", "[re-check 3, N1] an invoice whose record is in another Tally company: held, never marked; 'Post it here' lets Post take it (%s)" % r)
    ok(r["bill"] is False and r["bucket"] == "review", "[re-check 3, N1] a bill whose record is in another Tally company: never marked posted, and not offered as Ready (it waits under Errors with its words) (%s, %s)" % (r["bill"], r["bucket"]))
    # N3: a read given up as never coming back, answered late, never overwrites the read made after it
    r = E(r"""async () => { const T = window.__T, R = window.__rec, cid = S.coId; window.__forget(); const ra = TCloud.restAll, was = PostReg.GIVE_UP; PostReg.GIVE_UP = 200; let k = 0;
      TCloud.restAll = async (u) => { if (!/^tally_post_register/.test(u)) return ra(u); const mine = ++k;
        if (mine === 1){ await new Promise(r => setTimeout(r, 900)); return [R(fpHash("fp-0"), "t-0", "in_tally")]; }
        return [R(fpHash("fp-0"), "t-0", "released", {changed_at: new Date().toISOString()})]; };
      const p1 = PostReg.load(cid, true); await new Promise(r => setTimeout(r, 350)); await PostReg.load(cid, true);
      const mid = PostReg.by[cid] ? PostReg.by[cid].rows[0].state : null; await p1; await new Promise(r => setTimeout(r, 300));
      TCloud.restAll = ra; PostReg.GIVE_UP = was;
      return {k, mid, end: PostReg.by[cid] ? PostReg.by[cid].rows[0].state : null}; }""")
    ok(r["k"] >= 2 and r["mid"] == "released" and r["end"] == "released", "[re-check 3, N3] an old read that answers after a newer one does not overwrite it (reads %s, then %s, in the end %s)" % (r["k"], r["mid"], r["end"]))

# ---------- the pins of the fourth re-check of d45d96385 (08-Dec-2026): the bill held for another company, sales end to end, the memo
def review4(pg, look):
    E = pg.evaluate; W = pg.wait_for_timeout
    E("() => { window.__ac = window.askConfirm; window.askConfirm = async () => ({ok: true}); }")
    LED = r"""const now = new Date().toISOString(), names = [["Made Up Vendor Ten", "Sundry Creditors"], ["Professional Charges", "Indirect Expenses"], ["TDS Payable - Professional", "Duties & Taxes"], ["Made Up Buyer", "Sundry Debtors"], ["Made Up Sales", "Sales Accounts"], ["Made Up Bank", "Bank Accounts"], ["Sundry Receipts", "Sundry Debtors"]].map(([name, group]) => ({name, group}));
      Ledgers.st[cid] = {list: names, parents: {}, at: now, srcAt: now, src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++; if (S.bank && S.bank.cid === cid) S.bank.ledgers = {list: names, importedAt: now, live: true};"""
    # 1. a bill whose record is in another Tally company: true words on Post to Tally, "Post it here", then Post sends it here
    r = E(r"""async () => { const T = window.__T, R = window.__rec, cid = S.coId; T.sent = []; """ + LED + r"""
      const e = newEntry("Manual entry"); e.id = "ob4"; Object.assign(e.x, {vendorName: "Made Up Vendor Ten", vendorGstin: "", invoiceNo: "MV-10", invoiceDate: "2026-11-05", taxable: 7000, total: 7000});
      e.natureId = "professional"; e.partyLedger = "Made Up Vendor Ten"; e.expenseLedger = "Professional Charges"; S.data[cid].entries[e.id] = e; approve(e); if (e.status !== "approved") Object.assign(e, {status: "approved", approvedAt: new Date(Date.now() - 400 * 3600e3).toISOString()});
      T.reg = [R("ob4", "ob4", "in_tally", {kind: "bill", vch_type: "Purchase", amount: 7000, company: "Made Up Other Books Pvt Ltd"})]; window.__forget(); S.sales = null;
      S.tab = "export"; render(); await new Promise(r => setTimeout(r, 2000));
      const eb = document.querySelector('#app [data-post-tab=errors]'); if (eb) eb.click(); await new Promise(r => setTimeout(r, 1200));
      const row = () => { const t = [...document.querySelectorAll('#app tr, #app li')].find(t => /MV-10/.test(t.innerText)); return t ? {txt: t.innerText.replace(/\s+/g, " "), btns: [...t.querySelectorAll("button")].map(b => b.innerText.trim())} : null; };
      const out = {row: row(), bucket: postBucket(e, {jobs: postJobStates(cid)})};
      const hb = document.querySelector('#app [data-reg-other="ob4"]'); if (hb) hb.click(); await new Promise(r => setTimeout(r, 1200));
      out.regOther = e.regOther || ""; out.bucket2 = postBucket(e, {jobs: postJobStates(cid)}); out.ready = postBills(cid).ready.map(x => x.id);
      S.tab = "invoices"; S.filter = "approved"; render(); await new Promise(r => setTimeout(r, 800));
      try { await postBillsToTally({cid}); } catch (x) { out.err = String(x && x.message || x); } await new Promise(r => setTimeout(r, 2500));
      out.sent = [].concat(...T.sent); out.inT = billInTally(e); out.into = e.postedInto || (e.tally && e.tally.company) || ""; out.postErr = e.postError || ""; return out; }""")
    txt = (r["row"] or {}).get("txt", "")
    ok(r["bucket"] == "review" and "In Tally in Made Up Other Books Pvt Ltd" in txt and "not this client" in txt and "Tally refused" not in txt and "No answer from Tally" not in txt and "Post it here" in (r["row"] or {}).get("btns", []),
       "[re-check 4] a bill held for another Tally company: Post to Tally says so in true words, with Post it here (%s)" % (r["row"]))
    ok(r["regOther"] and r["bucket2"] == "ready" and "ob4" in r["ready"], "[re-check 4] Post it here lets the bill go: Ready to post (%s, %s)" % (r["bucket2"], r["ready"]))
    ok("ob4" in r["sent"] and r["inT"] and r["into"] == "Made Up Traders Pvt Ltd", "[re-check 4] and Post sends it and marks it with this company's result (sent %s, in Tally %s, into '%s', %s %s)" % (r["sent"], r["inT"], r["into"], r.get("err", ""), r["postErr"]))
    # (the same bill's chip on Purchase, before it is let go)
    r = E(r"""async () => { const T = window.__T, R = window.__rec, cid = S.coId; const e = newEntry("Manual entry"); e.id = "ob5"; Object.assign(e.x, {vendorName: "Made Up Vendor Ten", vendorGstin: "", invoiceNo: "MV-11", invoiceDate: "2026-11-06", taxable: 500, total: 500});
      e.natureId = "professional"; e.partyLedger = "Made Up Vendor Ten"; e.expenseLedger = "Professional Charges"; S.data[cid].entries[e.id] = e; approve(e); if (e.status !== "approved") Object.assign(e, {status: "approved", approvedAt: new Date(Date.now() - 400 * 3600e3).toISOString()});
      T.reg = [R("ob5", "ob5", "in_tally", {kind: "bill", vch_type: "Purchase", amount: 500, company: "Made Up Other Books Pvt Ltd"})]; window.__forget(); S.tab = "invoices"; S.filter = "approved"; render(); await new Promise(r => setTimeout(r, 1800));
      const chip = document.querySelector('#app [data-reg-state="other"]'), b = document.querySelector('#app [data-reg-other="ob5"]');
      const out = {chip: chip ? chip.innerText.trim() : "", title: chip ? chip.getAttribute("title") : "", has: !!b}; if (b) b.click(); await new Promise(r => setTimeout(r, 800)); out.regOther = !!e.regOther;
      delete S.data[cid].entries.ob5; delete S.data[cid].entries.ob4; ENTRY_REV++; return out; }""")
    ok(r["chip"] == "In another Tally company" and "In Tally in Made Up Other Books Pvt Ltd" in (r["title"] or "") and r["has"] and r["regOther"], "[re-check 4] on Purchase the bill's chip says the same, with Post it here (%s)" % r)
    # 2. sales, end to end: held for another company, Post it here, Post sends it and marks it with this company's result
    r = E(r"""async () => { const T = window.__T, R = window.__rec, cid = S.coId; T.sent = []; """ + LED + r"""
      const inv = (id, no) => ({id, status: "ready", source: "upload", fileName: "made-up.pdf", customerLedger: "Made Up Buyer", userLedger: true, custSource: "Set by you", salesLedgers: {0: "Made Up Sales"}, salesBy: {0: true},
        x: {date: "2026-11-10", number: no, customerName: "Made Up Buyer", customerGstin: "", taxable: 1000, cgst: 0, sgst: 0, igst: 0, total: 1000, rate: 0}});
      T.reg = [R("so1", "so1", "in_tally", {kind: "sales", vch_type: "Sales", amount: 1000, vch_no: "MO-1", company: "Made Up Other Books Pvt Ltd"}), R("so3", "so3", "in_tally", {kind: "sales", vch_type: "Sales", amount: 1000, vch_no: "MO-3", company: "Made Up Other Books Pvt Ltd"})]; window.__forget();
      S.sales = {cid, list: [inv("so1", "MO-1"), inv("so2", "MO-2"), inv("so3", "MO-3")], cfg: Object.assign({}, typeof SALES_CFG_DEFAULT === "object" ? SALES_CFG_DEFAULT : {voucherType: "Sales"}, {ledgers: {roundOff: ""}}), hist: {}, sel: new Set(), sticky: new Set(), undo: null, filter: "review", q: ""};
      S.tab = "sales"; render(); await new Promise(r => setTimeout(r, 1800));
      const k = () => S.sales.list.map(v => v.id + ":" + v.status + ":" + ((postRegSales(cid, v) || {}).k || ""));
      const out = {before: k()}; const hb = document.querySelector('#app [data-reg-other="so1"]'); if (hb) hb.click(); await new Promise(r => setTimeout(r, 800)); out.mid = k();
      try { await postSalesToTally(cid); } catch (x) { out.err = String(x && x.message || x); } await new Promise(r => setTimeout(r, 3000));
      out.sent = [].concat(...T.sent).sort(); out.after = S.sales.list.map(v => v.id + ":" + v.status + ":" + (v.postedInto || "") + ":" + (v.postError || "")); S.sales = null; return out; }""")
    ok(r["before"] == ["so1:ready:other", "so2:ready:", "so3:ready:other"] and r["mid"][0] == "so1:ready:", "[re-check 4] sales: two invoices held for another Tally company; Post it here lets one go (%s -> %s)" % (r["before"], r["mid"]))
    ok(r["sent"] == ["so1", "so2"] and r["after"][0].startswith("so1:posted:Made Up Traders Pvt Ltd") and r["after"][2].startswith("so3:ready"), "[re-check 4] sales, end to end: Post sends the one let go (and the plain one), marks it with this company's result, and leaves the held one (sent %s, %s %s)" % (r["sent"], r["after"], r.get("err", "")))
    # 3. a line let go in the same run of code (its release set, then drawn): no stale "Needs review"
    r = E(r"""async () => { const T = window.__T, R = window.__rec; T.reg = [R(fpHash("fp-0"), "mm-0", "needs_review", {tally_words: "made-up words"})]; window.__forget();
      const b = window.__bank(window.__mk(2, "mm-"), "smm"); b.filter = "all"; S.bank = b; S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1500));
      const before = (postRegShow(b.cid, b.rows[0]) || {}).k || "";
      b.rows[0].release = {at: new Date().toISOString(), by: "a member", why: "made up"}; const same = (postRegShow(b.cid, b.rows[0]) || {}).k || ""; render();
      await new Promise(r => setTimeout(r, 400));
      return {before, same, dom: !!document.querySelector('#app [data-reg="line"]'), why: bankSendWhy(b.rows[0], b)}; }""")
    ok(r["before"] == "review" and r["same"] == "" and not r["dom"] and r["why"] == "", "[re-check 4] a line released and drawn in the same run of code says nothing stale: no 'Needs review' left (%s)" % r)
    # the answers are kept from one drawing to the next (not worked out again for every line at every drawing)
    r = E(r"""async () => { const T = window.__T, R = window.__rec; T.reg = Array.from({length: 300}, (_, i) => R(fpHash("fp-" + i), "k-" + i, "needs_review", {tally_words: "made-up words"})); window.__forget();
      const b = window.__bank(window.__mk(400, "k-"), "skk"); b.filter = "review"; b.limit = 50; S.bank = b; S.tab = "bank"; render(); await new Promise(r => setTimeout(r, 1500));
      const pt = window.postReasonText; let n = 0; window.postReasonText = function(){ n++; return pt.apply(this, arguments); };
      const P = typeof PostStep === "object" ? PostStep : {}; const m0 = P.memo;
      render(); await new Promise(r => setTimeout(r, 300)); render(); await new Promise(r => setTimeout(r, 300)); window.postReasonText = pt;
      return {kept: !!m0 && P.memo === m0, tc: tabCounts(b.rows).review}; }""")
    ok(r["kept"] and r["tc"] == 300, "[re-check 4] each line's answer from the register is kept from one drawing to the next while nothing changed (%s)" % r)
    E("() => { window.askConfirm = window.__ac; }")

# E: two browsers. A marked a line from the register; B then released it ("Not in Tally? Post again": the register says
# released, then waiting again). A, on its next read, takes its mark back; and a line carrying B's release is never
# marked in Tally again from a read made before the release
def two_browsers(br):
    mk = lambda: br.new_context(viewport={"width": 1440, "height": 950})
    A, Bc = mk(), mk(); pa, pb = A.new_page(), Bc.new_page()
    for pg in (pa, pb):
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(300); pg.evaluate(SETUP); pg.wait_for_timeout(300)
        pg.evaluate("(() => { S.tab = 'bank'; S.bank = window.__bank(window.__mk(1, 'w-')); render(); return 1; })()"); pg.wait_for_timeout(600)
    REG = r"""(st) => { const T = window.__T, R = window.__rec; T.reg = [R(fpHash("fp-0"), "e-0", st, st === "in_tally" ? {} : {changed_at: new Date().toISOString(), settled_at: null})]; }"""
    # A: opens the statement, the register has the line in Tally: marked
    pa.evaluate(REG, "in_tally"); pa.evaluate("() => { window.__forget(); S.bank = window.__bank(window.__mk(2, 'e-'), 'se'); render(); }"); pa.wait_for_timeout(1200)
    a1 = pa.evaluate("B().rows[0].state")
    # B: the same line posted, released there by a person (its release mark, cleared posting), its copy of the register still the old read
    pb.evaluate(REG, "in_tally"); pb.evaluate("""async () => { window.__forget(); await PostReg.load(S.coId, true); const rows = window.__mk(2, 'e-');
      Object.assign(rows[0], {postClearedJobs: [], postClearedMark: new Date().toISOString(), postJob: "0a0a0a0a-1111-4222-8333-000000000000", postError: "FinCom's copy of Tally shows it deleted in Tally: sent again. It posts by itself; FinCom marks it when Tally answers."});
      S.bank = window.__bank(rows, 'se'); if (typeof PostStep === "object") PostStep.sig = {}; render(); }"""); pb.wait_for_timeout(1200)
    b1 = pb.evaluate("B().rows[0].state")
    ok(a1 == "sent" and b1 == "ready", "[review E] browser A marks the line from the register; in browser B, where a person released it, a read made before the release does not mark it again (A %s, B %s)" % (a1, b1))
    # the cloud now says released, then waiting again: A reads the register anew
    pa.evaluate(REG, "queued"); pa.evaluate("async () => { await PostReg.load(S.coId, true); }"); pa.wait_for_timeout(1200)
    a2 = pa.evaluate("(() => { const r = B().rows[0]; return {st: r.state, show: typeof postRegShow === 'function' && postRegShow(B().cid, r) ? postRegShow(B().cid, r).line : '', kept: null}; })()")
    kept = pa.evaluate("(async () => { await new Promise(r => setTimeout(r, 1200)); const rows = await BankDB.get('stmt:' + B().cid + ':se'); return rows ? rows[0].state : null; })()")
    ok(a2["st"] == "ready" and a2["show"] == "Waiting to be sent to Tally", "[review E] once the register says it was released and waits again, browser A takes its mark back: the line says where it stands, and A never saves it as in Tally over B's release (%s, kept %s)" % (a2, kept))
    A.close(); Bc.close()

with sync_playwright() as p:
    br = p.chromium.launch()
    for look in ["classic", "new"]:
        ctx = br.new_context(viewport={"width": 1440, "height": 950})
        if look == "new": ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
        ctx.route(re.compile(r"sentry", re.I), lambda r: r.abort())
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        try: run(pg, look)
        except Exception as e: ok(False, "[%s] the run ended early: %s" % (look, str(e)[:300]))
        if look == "classic":
            try: review(pg, look)
            except Exception as e: ok(False, "[review] the run ended early: %s" % str(e)[:300])
            try: review2(pg, look)
            except Exception as e: ok(False, "[re-check] the run ended early: %s" % str(e)[:300])
            try: review3(pg, look)
            except Exception as e: ok(False, "[re-check 3] the run ended early: %s" % str(e)[:300])
            try: review4(pg, look)
            except Exception as e: ok(False, "[re-check 4] the run ended early: %s" % str(e)[:300])
        ctx.close()
    try: two_browsers(br)
    except Exception as e: ok(False, "[review E] the run ended early: %s" % str(e)[:300])
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
