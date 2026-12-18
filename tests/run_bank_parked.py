"""python3 run_bank_parked.py - bank lines Tally set aside in its Import Exceptions (next-auto-finish, 16-Dec-2026).
The owner: "if any entry is pending, it should automatically come and entry should not be held..it should go". Staging: a
statement's 144 lines, each answered "Tally's reply: created 0 of 1, exceptions 1" ("Voucher No. is missing": the
company numbers Payment and Receipt by hand), the bridge counting each accepted (needs review), stayed "Needs review ...
settle it on Post to Tally" and Post said "Nothing ready to post: 144 need a check with Tally".
Made-up fixtures only. Checked:
 (0) bankParked / bankInReview: created 0 and altered 0 with exceptions (or errors) counted, the bridge holding it
     (accepted), an answer: set aside, never in review; created 1, altered 1, ignored 1, outcome unknown, no counts: not;
 (1) Post 6 lines; Tally sets them all aside (the bridge's 2.5.31 reply): each line ready, not in review, marked set
     aside, its words say Import Exceptions and not to accept that copy by hand, never "Check with Tally"; Post to Tally
     counts all 6 again (bankSendable), and "Nothing ready to post: ... need a check with Tally" is never said;
 (2) lines stored before (postReview from such a reply, the register's needs_review with those words): sendable at once;
     a partly made batch and a no-answer line stay in review;
 (3) the press: the earlier posting holds them (the cloud's "earlier" answer): FinCom's cloud is asked to release and send
     them again in ONE call for the posting (tally_post_parked_resend, migration 234), the lines go on that posting
     ("sent again", no longer marked set aside), the copy's decision (223) is not asked for them; an earlier answer that
     made something goes to the copy's decision as before;
 (4) a cloud without 234: the press goes on as before (the copy's decision), nothing lost;
 (6) the second review (16-Dec-2026): F1 a number given back (vchNumber), F2 every word the voucher-number kind, F3
     set aside goes again only with a number lacking (numberWhy) or from a bridge before 2.5.31, ONCE (parkedSent; the
     cloud's 'again' and 'held' hold the line), F4 numberGiven "true" / tally_words an object / reason, F5 both tails;
 (5) review F4: only the "Voucher No. is missing" kind goes again by itself (no words, or those words, and no number
     given). Set aside with a missing ledger or master named ("does not exist", "Referenced master"), or with a number
     the bridge gave (numberGiven): held as on staging-next (F3), never sendable, never sent again, never released by the
     press (postMadeNothing false); stored words and the register's words of that kind: not set aside.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_parked.py"""
import os, threading, functools, http.server, re, json
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BPK_PORT") or 8476)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

G = "Zeta Traders Pvt Ltd"
SV = "Could not set 'SVCurrentCompany' to '" + G + "'"
SETUP = r"""async (G) => {
  const BANK = "Zeta Bank", RCPT = "Sundry Receipts", PAY = "Sundry Payments";
  const c = newCompany({name: G, gstin: "09AAKFZ1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  S.data[c.id] = S.data[c.id] || {entries: {}}; S.data[c.id].entries = S.data[c.id].entries || {}; S.data[c.id].loaded = true;
  const mk = (n, p) => Array.from({length: n}, (_, i) => { const cr = i % 3 !== 1, amt = 2000 + 41 * i, d = new Date(Date.UTC(2026, 8, 2 + Math.floor(i * 0.7)));
    return {id: p + i, fp: "fp-" + p + i, date: d.toISOString().slice(0, 10), debit: cr ? 0 : amt, credit: cr ? amt : 0, narr: (cr ? "NEFT CR CUSTOMER " : "NEFT DR SUPPLIER ") + i,
      dec: {name: (cr ? "CUSTOMER " : "SUPPLIER ") + i, mode: "NEFT"}, ledger: cr ? RCPT : PAY, state: "ready", balOk: true, userSet: true}; });
  window.__mkRows = mk;
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-09-01", to: "2026-10-31"}], cur: "s1", rows: mk(39, "s1-"), rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}, {name: PAY, group: "Sundry Creditors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.ensureTallyCompany = async () => G; window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true;
  window.checkBankBalance = async () => null; window.scanStatementInTally = async () => ({extra: [], wrongDate: []});
  // ---- the stand's Tally: the vouchers it holds. T.whole: words for a request it refuses whole (it makes none);
  // T.makeOnly: it makes only the first n of a request and refuses the rest
  // (bridge 2.5.34's review, migration 237) words a read of Tally's books settles: sent again
  const TAIL = " Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up).";
  const T = window.__T = {jobs: {}, rec: {}, imports: [], last: 5100, batch: 50, whole: "", makeOnly: 0, tally: [], park: false};
  const tagOf = x => ((String(x).match(/TDSDesk:([A-Za-z0-9]+)/) || [])[1] || "");
  const dateOf = x => (String(x).match(/<DATE>(\d{8})<\/DATE>/) || [])[1] || "";
  const typeOf = x => (String(x).match(/VCHTYPE="([^"]*)"/) || [])[1] || "";
  window.tallyCall = async () => ({vouchers: []});
  // (next-zero-exceptions) the made-up bridge does what 2.5.31-2.5.34 do (parks, numbers a type numbered by hand): it says
  // so, else the check before sending keeps a type FinCom never saw Tally number from an older bridge (zeroExc.js route)
  Object.assign(Bridge.st, {state: "up", version: "2.5.34", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: G, port: 9000}); Bridge.ensureProven = async () => true; Bridge.refresh = async () => true;
  const err = (m) => Object.assign(new Error(m), {code: "bridge"});
  const key = id => String(id).replace(/[^A-Za-z0-9]/g, "");
  Bridge.call = async (path, body) => {
    if (path === "/jobs" && body){
      const id = body.jobId, results = [], vs = [].concat(body.vouchers || []);
      const todo = [];
      vs.forEach(v => {
        const a = T.rec[key(v.id)];
        if (a){ results.push({id: v.id, kind: "voucher", ok: false, alreadySent: true, refused: true, sent: true, state: "failed", sentOn: a.at, vchId: "", sentJob: a.job, batchN: a.n, batchEnd: a.end,
          message: "already sent from this computer on 19-11-2026 (Tally ids up to " + a.end + ", sent in a batch of " + a.n + "), job " + a.job}); return; }
        const there = T.tally.find(t => tagOf(t.narration) && tagOf(t.narration) === tagOf(v.xml));
        if (there){ results.push({id: v.id, kind: "voucher", ok: false, already: true, sameId: true, company: G, message: "Already in Tally (voucher no. " + there.number + ")", vchNumber: there.number, vchType: there.type, vchDate: there.date, guid: there.guid, masterId: there.masterId}); return; }
        todo.push(v);
      });
      const reqs = []; for (let i = 0; i < todo.length; i += T.batch) reqs.push(todo.slice(i, i + T.batch));
      reqs.forEach((r, k) => {
        const n = r.length, at = new Date(Date.now() + k * 1000).toISOString();
        const made = T.whole || T.park ? [] : T.makeOnly ? r.slice(0, T.makeOnly) : r;
        T.imports.push(r.map(v => v.id));
        made.forEach(v => { T.last++; T.tally.push({date: dateOf(v.xml), type: typeOf(v.xml), number: String(T.last - 5000), guid: "guid-" + T.last, masterId: String(T.last),
          narration: (String(v.xml).match(/<NARRATION>([\s\S]*?)<\/NARRATION>/) || [])[1] || "", cancelled: "No"}); });
        const lv = made.length ? String(T.last) : "0", whole = made.length === n;
        const lineError = T.park ? [] : T.whole ? [T.whole] : whole ? [] : r.slice(made.length).map((v, z) => "Voucher Number '" + (700 + z) + "' already exists!");
        r.forEach(v => {
          // FinCom Bridge 2.4.9 (bridge-go/post.go): a request Tally made nothing of is not on its record (it may go again);
          // any other is recorded as sent
          if (made.length || T.park) T.rec[key(v.id)] = {job: id, end: lv, n, at};
          if (T.park){ results.push(Object.assign({id: v.id, kind: "voucher", company: G, lastVchId: lv, created: 0, altered: 0, errors: 0, exceptions: n, ignored: 0, sentAt: at, batchN: n, batchEnd: lv, vchDate: dateOf(v.xml), vchType: typeOf(v.xml),
            ok: false, needsReview: true, accepted: true, parked: true, numberGiven: false, lineError: [], numberWhy: TAIL.trim(), message: "Tally's reply: created 0 of " + n + ", exceptions " + n + TAIL}, T.parkX || {})); return; }
          results.push(Object.assign({id: v.id, kind: "voucher", company: G, lastVchId: lv, created: made.length, altered: 0, errors: lineError.length, exceptions: 0, ignored: 0, sentAt: at, batchN: n, batchEnd: lv, vchDate: dateOf(v.xml), vchType: typeOf(v.xml)},
            whole ? {ok: true, verified: false, byReply: true, message: ""} : {ok: false, needsReview: true, accepted: made.length > 0, lineError, message: "Tally's reply: created " + made.length + " of " + n + ", errors " + lineError.length + ": " + lineError.slice(0, 2).join(" | ")}));
        });
      });
      T.jobs[id] = {id, status: "done", company: G, total: vs.length, done: vs.length, results, finishedAt: new Date().toISOString(), checking: false, message: "Posted"};
      return {id, status: "running", company: G, total: vs.length, done: 0, results: []};
    }
    let m = /^\/jobs\?id=(.+)$/.exec(path);
    if (m){ const j = T.jobs[decodeURIComponent(m[1])]; if (!j) throw err("No such job."); return JSON.parse(JSON.stringify(j)); }
    if (/^\/jobs\/resume/.test(path)) return T.jobs[body.id];
    // (a bridge that checks the linked company's GUID: linkGuid in its /status)
    if (path === "/status") return {ok: true, linkGuid: true};
    return {ok: true};
  };
  // signed in to FinCom's cloud, and the client's Tally link kept there (tally_links, src/js/98-link-record.js): the client
  // linked to G with the company's GUID (made up), the record the posting gate reads (LinkRec.sendTo, the owner's rule
  // of 19-Nov-2026); anything else asked of the cloud: nothing
  const LINK = {book_id: "bk-1", client_id: c.id, company_guid: "made-up-guid-zeta-0001", company_name: G, state: "linked", posting_allowed: true, version: 1};
  TCloud.on = () => true; TCloud.st[c.id] = {at: Date.now(), books: [{book: "bk-1", company: G, from: null}]};
  TCloud.status = async () => TCloud.st[c.id].books; TCloud.restAll = async () => [];
  Cloud.api = async (u) => /^tally_links\?/.test(String(u)) ? [LINK] : [];
  if (typeof LinkRec === "object") Object.assign(LinkRec.st, {rows: null, at: 0, p: null, pf: null, missing: false, err: ""});
  TCloud.rpc = async () => ({ok: true});
  if (typeof CloudJobs === "object"){ CloudJobs.load = async () => null; }
  render();
  return c.id;
}"""


with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    cid = E(SETUP, G); pg.wait_for_timeout(600)
    E("() => new Promise((r) => { const go = (k) => typeof bankParked === 'function' || k > 100 ? r() : setTimeout(() => go(k + 1), 50); go(0); })")
    E("() => { const b = B(); b.rows = window.__mkRows(6, 'p1-'); window.__T.batch = 1; }")
    rows = lambda: E("B().rows.map(r => ({id: r.id, st: r.state, err: r.postError || '', rev: !!r.postReview, park: !!r.postParked, job: r.postJob || ''}))")
    sendable = lambda: E("() => B().rows.filter(r => !bankSendWhy(r)).length")

    # (0)
    cs = E("""() => { const P = {ok: false, needsReview: true, accepted: true, parked: true, created: 0, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 1, numberWhy: "Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up).", message: "Tally's reply: created 0 of 1, exceptions 1"};
      const w = (o) => Object.assign({}, P, o);
      return {parked: bankParked(P), inReview: bankInReview(P), errors: bankParked(w({exceptions: 0, errors: 1})), created: bankParked(w({created: 1})), altered: bankParked(w({altered: 1})),
        ignored: bankParked(w({ignored: 1})), unknown: bankParked(w({outcomeUnknown: true})), nocounts: bankParked({ok: false, needsReview: true, accepted: true}), notAccepted: bankParked(w({accepted: false})),
        reviewCreated: bankInReview(w({created: 1}))}; }""")
    ok(cs["parked"] is True and cs["inReview"] is False and cs["errors"] is True, "(0) set aside (or refused) with the bridge holding it: parked, never in review (%s)" % cs)
    ok(not any(cs[k] for k in ("created", "altered", "ignored", "unknown", "nocounts", "notAccepted")) and cs["reviewCreated"] is True, "(0) made something, ignored, no answer, no counts, or not held by the bridge: not parked (%s)" % cs)

    # (1) Tally sets all 6 aside
    E("() => { window.__T.park = true; }")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    R = rows()
    ok(len(R) == 6 and all(r["st"] == "ready" and not r["rev"] and r["park"] for r in R), "(1) every line ready, not in review, marked set aside (%s)" % R[0])
    ok(all("Import Exceptions" in r["err"] and "do not accept it there by hand" in r["err"] and "Check with Tally" not in r["err"] for r in R), "(1) its words: Import Exceptions, not to accept that copy by hand, no Check with Tally (%s)" % R[0]["err"])
    ok(sendable() == 6, "(1) Post to Tally counts all 6 again (%d)" % sendable())
    # (2) stored lines from before: postReview of such a reply; a partly made batch and a no-answer line stay in review
    E("""() => { const b = B(); b.rows = window.__mkRows(4, 'p2-');
      b.rows.forEach((r, i) => { r.postReview = [{job: 'job-p', created: 0, n: 1, batchEnd: '0', at: '2026-12-15T10:00:00Z', accepted: true, words: ["Tally's reply: created 0 of 1, exceptions 1"]},
        {job: 'job-p', created: 0, n: 1, batchEnd: '0', at: '2026-12-15T10:00:00Z', accepted: true, words: ["Tally's reply: created 0 of 1, errors 1: Voucher Number '7' already exists!"]},
        {job: 'job-q', created: 8, n: 39, batchEnd: '5120', at: '2026-12-15T10:00:00Z', words: ["Tally's reply: created 8 of 39, exceptions 31"]},
        {job: 'job-u', created: 0, n: 1, batchEnd: '', at: '2026-12-15T10:00:00Z', unknown: true, words: ['Sent to Tally, but no answer came']}][i]; r.postJob = r.postReview.job; r.postError = 'Needs review'; }); }""")
    why = E("() => B().rows.map(r => bankSendWhy(r))")
    ok(why[0] == "" and why[1] == "" and why[2] == "review" and why[3] == "review", "(2) stored set-aside lines sendable at once; partly made and no-answer still wait (%s)" % why)
    reg = E("""() => { const r = {state: 'ready'}; return [bankParkedIs(r, {k: 'review', reg: {tally_words: "Tally's reply: created 0 of 1, exceptions 1", sent_at: '2026-12-15T10:00:00Z'}}), bankParkedIs(r, {k: 'review', reg: {tally_words: "Tally's reply: created 1 of 2, exceptions 1", sent_at: '2026-12-15T10:00:00Z'}}),
      bankParkedIs(r, {k: 'review', reg: {tally_words: "Tally's reply: created 0 of 1, exceptions 1", sent_at: '2026-12-16T14:00:00Z'}})]; }""")
    ok(reg == [True, False, False], "(2) the posting register's needs review with such words, sent before bridge 2.5.31: sendable; one that made something: not; one sent since with no word of a number lacking: not (second review F3) (%s)" % reg)
    tl = E("""async () => { await window.loadPart('notintally'); const t = " Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up).";
      return [bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1" + t), bankParkedSaid("Tally's reply: created 1 of 1, exceptions 1" + t),
        bankParkedIs({state: 'ready'}, {k: 'review', reg: {tally_words: "Tally's reply: created 0 of 1, exceptions 1" + t}}),
        postMadeNothing({id: 'x', ok: false, message: "Tally's reply: created 0 of 1, exceptions 1" + t})]; }""")
    ok(tl == [True, False, True, True], "(2) 2.5.31's appended no-number words: still read as set aside (%s)" % tl)
    nothing = E("() => { return typeof bankNothingWords === 'function' ? bankNothingWords(B().rows) : null; }")
    ok(not nothing or "need a check with Tally" not in nothing, "(2) never 'Nothing ready to post: ... need a check with Tally' while they can go (%s)" % nothing)

    # (3) the press: the earlier posting holds them; the cloud is asked once to release and send them again
    out = E("""async () => { const b = B(), co = CO(b.cid); b.rows = window.__mkRows(3, 'p3-'); const calls = [];
      TCloud.rpc = async (fn, a) => { calls.push([fn, a.p_job, (a.p_ids || [a.p_id]).length]);
        if (fn === 'tally_post_parked_resend') return {ok: true, resent: true, n: a.p_ids.length, items: a.p_ids.map(i => ({id: i, state: 'made0', released: true, resent: true}))};
        if (fn === 'tally_post_copy_resend_many') return {ok: true, items: a.p_ids.map(i => ({id: i, state: 'none'}))};
        if (fn === 'tally_post_copy_resend') return {ok: true, state: 'none'};
        return {ok: true}; };
      const P = (id) => ({id, ok: false, earlier: 'job-old-1', needsReview: true, accepted: true, created: 0, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 1, sentAt: '2026-12-15T10:00:00Z', message: "Tally's reply: created 0 of 1, exceptions 1"});
      const early = [[b.rows[0], P(b.rows[0].id)], [b.rows[1], P(b.rows[1].id)], [b.rows[2], Object.assign(P(b.rows[2].id), {created: 1})]];
      b.rows[0].postParked = {job: 'job-old-1'};
      await window.loadPart('notintally'); const words = await postEarlier('bank', co, early, co.tallyName, b);
      return {calls, words, rows: b.rows.map(r => ({st: r.state, job: r.postJob || '', err: r.postError || '', park: !!r.postParked}))}; }""")
    pc = [c for c in out["calls"] if c[0] == "tally_post_parked_resend"]
    ok(len(pc) == 1 and pc[0][1] == "job-old-1" and pc[0][2] == 2, "(3) one call to release and send again, for the two set-aside lines of that posting (%s)" % out["calls"])
    ok(all(r["job"] == "job-old-1" and "sent again" in r["err"] and not r["park"] for r in out["rows"][:2]), "(3) both go on that posting, said, no longer marked set aside (%s)" % out["rows"][:2])
    ok(any(c[0] in ("tally_post_copy_resend_many", "tally_post_copy_resend") for c in out["calls"]) and "sent again" not in out["rows"][2]["err"], "(3) the one that made something: the copy's decision, as before (%s)" % out["rows"][2])
    # (4) a cloud without 234
    out = E("""async () => { const b = B(), co = CO(b.cid); b.rows = window.__mkRows(1, 'p4-'); const calls = [];
      TCloud.rpc = async (fn, a) => { calls.push(fn); if (fn === 'tally_post_parked_resend') throw new Error('PGRST202 Could not find the function'); return {ok: true, state: 'none'}; };
      const early = [[b.rows[0], {id: b.rows[0].id, ok: false, earlier: 'job-old-2', needsReview: true, accepted: true, created: 0, altered: 0, exceptions: 1, batchN: 1, sentAt: '2026-12-15T10:00:00Z', message: "Tally's reply: created 0 of 1, exceptions 1"}]];
      await postEarlier('bank', co, early, co.tallyName, b); return calls; }""")
    ok(out[:1] == ["tally_post_parked_resend"] and any(c in ("tally_post_copy_resend", "tally_post_copy_resend_many") for c in out), "(4) a cloud without 234: the copy's decision as before (%s)" % out)
    # (5) review F4
    cs = E("""() => { const P = {ok: false, needsReview: true, accepted: true, parked: true, created: 0, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 1, lineError: [], numberWhy: "Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up).", message: "Tally's reply: created 0 of 1, exceptions 1"};
      const w = (o) => Object.assign({}, P, o), mn = (x) => postMadeNothing(x, {state: 'ready'});
      const bad = {ledger: w({parked: false, lineError: ["Ledger 'Made Up Ledger' does not exist!"], message: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Made Up Ledger' does not exist!"}),
        master: w({message: "Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"}), regWords: w({tally_words: "Referenced Master 'Zed' is missing"}),
        given: w({numberGiven: true, vchNumber: "R-17"}), otherWords: w({parked: false, lineError: ["Cost Centre 'Q' is not allowed"], message: "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Q' is not allowed"})};
      const good = {none: P, vno: w({tally_words: "Voucher No. is missing"}), vnoMsg: w({message: "Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing"})};
      const o = {}; for (const k in bad) o["bad_" + k] = [bankParked(bad[k]), bankInReview(bad[k]), bankParkedHeld(bad[k]), mn(bad[k])];
      for (const k in good) o["good_" + k] = [bankParked(good[k]), bankInReview(good[k]), mn(good[k])];
      o.said = [bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1: Ledger 'X' does not exist!"), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"),
        bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing", "2026-12-15T10:00:00Z"), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-15T10:00:00Z")];
      o.is = [bankParkedIs({state: 'ready'}, {k: 'review', reg: {tally_words: "Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"}}),
        bankParkedIs({state: 'ready', postReview: {created: 0, n: 1, held: true, words: ["Tally's reply: created 0 of 1, exceptions 1"]}})];
      return o; }""")
    ok(all(cs[k] == [False, True, True, False] for k in cs if k.startswith("bad_") and k != "bad_otherWords"), "(5) missing ledger or master, or a number given: held, in review, never sent again by itself (%s)" % {k: cs[k] for k in cs if k.startswith("bad_")})
    # (the held review's F2, 16-Dec-2026: Tally's own words that name no missing master or number refuse it outright: in review, not held; never sent again by itself)
    ok(cs["bad_otherWords"] == [False, True, False, False], "(5) other words with exceptions: refused in Tally's words, in review, never sent again by itself (%s)" % cs["bad_otherWords"])
    ok(all(cs[k] == [True, False, True] for k in cs if k.startswith("good_")), "(5) 'Voucher No. is missing' (no words, or those words), no number: still goes again (%s)" % {k: cs[k] for k in cs if k.startswith("good_")})
    ok(cs["said"] == [False, False, True, True] and cs["is"] == [False, False], "(5) stored and register words of a missing master, a held review: not set aside (%s %s)" % (cs["said"], cs["is"]))
    # the press: Tally holds 3 lines with a missing ledger named, a number given: none sendable, none sent again
    E("""() => { const b = B(); b.rows = window.__mkRows(3, 'p5-'); const T = window.__T; T.park = true; T.batch = 1;
      T.parkX = {numberGiven: true, vchNumber: "R-21"}; }""")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    R = rows(); n5 = E("() => window.__T.imports.length")
    ok(all(r["st"] == "ready" and r["rev"] and not r["park"] and "will not send it again" in r["err"] for r in R) and sendable() == 0, "(5) a number given: held in review, not sendable (%s, %d)" % (R[0], sendable()))
    E("() => postBankToTally()"); pg.wait_for_timeout(1200)
    ok(E("() => window.__T.imports.length") == n5, "(5) Post again: nothing sent (%d)" % E("() => window.__T.imports.length"))
    E("""() => { const b = B(); b.rows = window.__mkRows(2, 'p6-'); const T = window.__T; T.parkX = {parked: false, lineError: ["Ledger 'Made Up Ledger' does not exist!"], message: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Made Up Ledger' does not exist!"}; }""")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    R = rows(); n6 = E("() => window.__T.imports.length")
    ok(all(r["rev"] and not r["park"] and "Made Up Ledger" in r["err"] and "will not send it again" in r["err"] for r in R) and sendable() == 0, "(5) a missing ledger named: held, Tally's words kept, not sendable (%s)" % R[0])
    E("() => postBankToTally()"); pg.wait_for_timeout(1200)
    ok(E("() => window.__T.imports.length") == n6, "(5) Post again: nothing sent")
    E("() => { window.__T.parkX = null; }")

    # (6) the second review of next-auto-finish (16-Dec-2026)
    cs = E("""() => { const N = {ok: false, needsReview: true, accepted: true, created: 0, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 1, message: "Tally's reply: created 0 of 1, exceptions 1"};
      const w = (o) => Object.assign({}, N, o), k = (x) => [bankResendKind(x), bankParked(x)];
      const held = {vchBack: w({parked: true, vchNumber: "2"}), givenText: w({numberGiven: "true"}), twObj: w({tally_words: {line: "Ledger 'Zed' does not exist!"}}),
        reason: w({message: "", reason: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Zed' not found"}), vnoPlus: w({message: "Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing | Cost Centre 'Q' is not allowed"}),
        vnoFind: w({lineError: ["Voucher No. is missing", "Could not find Ledger 'A'"]}), vnoSemi: w({message: "Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing; Ledger 'A' not found"}),
        newNoWhy: w({parked: true, numberGiven: false}), newVno: w({parked: true, numberGiven: false, message: "Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing"})};
      // (third review M2) older than 2.5.31: the posting bridge's version when kept, else sent before its first build
      // (16-Dec-2026 12:38:26 UTC, 2.5.31's commit); never by the parked / numberGiven keys (the ingest's own)
      const O = {sentAt: '2026-12-15T10:00:00+05:30'};
      Object.assign(held, {noTime: N, since: w({sentAt: '2026-12-17T09:00:00+05:30'}), ver31: w({bridgeVer: '2.5.31', sentAt: '2026-12-15T10:00:00Z'}), given1: w(Object.assign({numberGiven: 1}, O)), lineNum: w(Object.assign({lineError: 42}, O))});
      const go = {oldBridge: w(O), dbs: w(Object.assign({parked: false, numberGiven: false}, O)), ver30: w({bridgeVer: '2.5.30', sentAt: '2026-12-17T09:00:00Z'}), oldVno: w(Object.assign({lineError: ["  Voucher No. is missing "]}, O)), why: w({parked: true, numberGiven: false, numberWhy: "Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up)."}),
        tailA: w({parked: true, message: N.message + " Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up)."}),
        errs: w({parked: true, exceptions: 0, errors: 1})};
      // (bridge 2.5.34's review, migration 237) words no read of Tally settles: never sent again by itself (a second copy)
      Object.assign(held, {tailC: w({parked: true, message: N.message + " Tally numbers Payment by hand; FinCom could not place the number in the entry."}),
        outlier: w({parked: true, numberGiven: false, numberWhy: "Tally numbers Payment by hand; FinCom could not work out the next number: Tally's Payment numbers this year go 1–11 and then 132313; FinCom does not guess the next number, so it did not send this entry: set the next number in Tally."}),
        notListed: w({parked: true, numberGiven: false, numberWhy: "FinCom sent no voucher number for Made Up Type, and Tally did not list a voucher type of that name when FinCom read its voucher types just now."}),
        cover: w({parked: true, message: N.message + " Tally numbers Payment by hand; FinCom could not work out the next number: the copy does not cover the whole financial year and holds no number of this type in it."})});
      const o = {}; for (const x in held) o["held_" + x] = k(held[x]); for (const x in go) o["go_" + x] = k(go[x]);
      { const r = window.__mkRows(1, 'uns-')[0]; bankReviewMark(r, held.newNoWhy, 'job-u'); o.unsaid = [bankHeldKind(held.newNoWhy), r.postError]; }
      // (the review that passed, nit) a line set aside with words that name no master: Tally's words, never "did not say why"
      { const r = window.__mkRows(1, 'unw-')[0]; bankReviewMark(r, w({parked: true, lineError: ["Cost Centre 'Q' is not allowed"]}), 'job-u'); o.unsaidWords = r.postError; }
      const T = " Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up).";
      o.unsolvable = bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1 Tally numbers Payment by hand; FinCom could not place the number in the entry.");
      o.said = [bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1" + T), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing | Cost Centre 'Q' is not allowed" + T),
        bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1: Ledger 'A' not found" + T), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-15T10:00:00Z"), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-16T14:00:00Z"),
        bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-16T18:08:00+05:30"), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-16T12:30:00Z"),
        // (the review that passed) the cut-off is 2.5.31's commit (12:38:26 UTC); a time that is no time, or with no zone, is not older
        bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-16T13:00:00Z"), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-02-30T10:00:00Z"),
        bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-15T25:00:00Z"), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-15T10:00:00+99:00"),
        bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-15T10:00:00"), bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-15"),
        bankParkedSaid("Tally's reply: created 0 of 1, exceptions 1", "2026-12-15T10:00Z")];
      o.cap = [bankParkedIs({state: 'ready', postParked: {job: 'j'}, parkedSent: 1}), bankParkedIs({state: 'ready', parkedSent: 1, postReview: {created: 0, n: 1, at: '2026-12-15T10:00:00Z', words: ["Tally's reply: created 0 of 1, exceptions 1"]}}), postMadeNothing({id: 'x', ok: false, message: "Tally's reply: created 0 of 1, exceptions 1" + T}, {state: 'ready', parkedSent: 1})];
      return o; }""")
    ok(all(cs[k] == [False, False] for k in cs if k.startswith("held_")), "(6) F1/F2/F3/F4 a number given back, numberGiven 'true', tally_words an object, a reason, a voucher-number word beside another, a master not found, a 2.5.31 reply with no number lacking: never sent again by itself (%s)" % {k: cs[k] for k in cs if k.startswith("held_")})
    ok(cs["unsaid"][0] == "unsaid" and "Tally did not say why" in cs["unsaid"][1] and "(no voucher number)" not in cs["unsaid"][1], "(6) a 2.5.31 reply with no number lacking: held, never said to lack a number (%s)" % cs["unsaid"])
    ok("Cost Centre 'Q' is not allowed" in cs["unsaidWords"] and "did not say why" not in cs["unsaidWords"] and "Import Exceptions" in cs["unsaidWords"], "(6) set aside with Tally's other words: those words said (%s)" % cs["unsaidWords"])
    ok(all(cs[k] == [True, True] for k in cs if k.startswith("go_")), "(6) F3/F5 an older bridge, a numberWhy, both number tails, errors only: sent again (%s)" % {k: cs[k] for k in cs if k.startswith("go_")})
    ok(cs["said"] == [True, False, False, True, False, True, True] + [False] * 7, "(6) stored or register words: the tail read apart; every word the number kind; with no tail only when sent before 2.5.31 (%s)" % cs["said"])
    ok(cs["cap"] == [False, False, False], "(6) F3 cap: a line sent again once is not set aside to go again (%s)" % cs["cap"])
    ok(cs["unsolvable"] is False, "(6) bridge 2.5.34's review: stored words no read of Tally settles (could not place the number): not set aside to go again (%s)" % cs["unsolvable"])
    # the press: the cloud sends 2 again; Tally sets them aside again: held, never a third time; the cloud refusing one ('again', 'held'): held with its words
    out = E("""async () => { const b = B(), co = CO(b.cid); b.rows = window.__mkRows(4, 'p7-'); const calls = [];
      TCloud.rpc = async (fn, a) => { calls.push([fn, (a.p_ids || [a.p_id]).join(',')]);
        if (fn === 'tally_post_parked_resend') return {ok: true, resent: true, n: 2, items: a.p_ids.map((i, z) => z < 2 ? {id: i, state: 'made0', released: true, resent: true} : {id: i, state: z === 2 ? 'again' : 'held', error: z === 2 ? 'FinCom sent it once more already, and Tally set it aside in its Import Exceptions again, so it is not sent a third time: look at it in Tally. Nothing was changed.' : 'Tally holds it in its Import Exceptions (a made-up reason), so it is not sent again: accepting the copy there books it. Nothing was changed.'})};
        return {ok: true, state: 'none', items: (a.p_ids || []).map(i => ({id: i, state: 'none'}))}; };
      const P = (id) => ({id, ok: false, earlier: 'job-old-7', needsReview: true, accepted: true, created: 0, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 1, sentAt: '2026-12-15T10:00:00Z', message: "Tally's reply: created 0 of 1, exceptions 1"});
      await window.loadPart('notintally'); await postEarlier('bank', co, b.rows.map(r => [r, P(r.id)]), co.tallyName, b);
      const r0 = b.rows[0], x = Object.assign(P(r0.id), {parked: true, numberGiven: false, numberWhy: 'Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (made up).', jobId: 'job-old-7'});
      const a = bankAnswer(r0, x, {b, cid: b.cid, tname: co.tallyName, now: new Date().toISOString(), pressAt: '', jobId: 'job-old-7', guesses: new Map(), split: new Map()});
      return {calls, a: a.kind, rows: b.rows.map(r => ({sent: r.parkedSent || 0, why: bankSendWhy(r), held: !!(r.postReview && r.postReview.held), park: !!r.postParked, err: r.postError || ''}))}; }""")
    R = out["rows"]
    ok([r["sent"] for r in R[:2]] == [1, 1], "(6) the two sent again: counted once each (%s)" % R)
    ok(out["a"] == "review" and R[0]["held"] and not R[0]["park"] and R[0]["why"] == "review" and "third time" in R[0]["err"], "(6) set aside again after that: held, its words say it is not sent a third time (%s, %s)" % (out["a"], R[0]))
    ok(all(r["held"] and r["why"] == "review" and "Import Exceptions" in r["err"] and "Nothing was changed" not in r["err"] for r in R[2:]) and not any(c[0] != "tally_post_parked_resend" for c in out["calls"]),
       "(6) the cloud refusing a second send or holding one: held with its words, the copy's decision never asked (%s; %s)" % (R[2:], out["calls"]))
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
