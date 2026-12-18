"""python3 run_bank_parked_held.py - bank lines Tally holds in its Import Exceptions are never released or sent again
(review F3, 16-Dec-2026). A bridge result where Tally kept the entry in its Import Exceptions (parked:true; exceptions
counted with "Ledger '...' does not exist" / "Referenced master" words; needsReview + accepted + not ok with exceptions)
showed "in review: press Check with Tally"; Check with Tally read the bank ledger, did not find it (it is held, not in the
books), released it, and the next Post sent it again: accepted later in Tally, it was there twice.
Made-up fixtures only. Checked:
 (0) bankInReview / bankParkedHeld: the three held shapes are held; a partly made batch with errors only, no answer, and
     a refusal of the whole request are not;
 (1) Post 4 lines, Tally holds each in its Import Exceptions (a missing ledger, a referenced master, a number given and
     parked, a batch of 2 that made one): each line in review and held; its words are Tally's own plus "Tally is holding
     this entry in its Import Exceptions ... FinCom will not send it again", never "Press Check with Tally"; none sendable;
 (2) Check with Tally that finds none of them: none released, none listed as missing, words kept, none sendable; Post to
     Tally again sends nothing; "Post them again" (days not readable) releases none of them;
 (3) once accepted in Tally, Check with Tally finds the entry: marked posted;
 (4) bankPartialSplit: a missing ledger with exceptions counted is held, never "Tally refused this line"; with errors only
     it stays a refusal; the line it names gets the missing ledger's words.
Second review (16-Dec-2026): F2 a refusal in Tally's own words ("Voucher totals do not match!") with exceptions counted is
refused, not held; F3 the words by kind (a missing ledger named; no voucher number; a number it was sent with; a batch
made in part never claims this line held); F4 days not readable and every line held: no "Post the 0 again", the held
said; F5 the post report counts the held apart and offers Check with Tally only for the others; (5) F1 lines stored in
review before this fix (no held mark) and no job record: never released, never sent, found ones still marked posted;
(6) F6 the heal path takes a held line's release away.
Re-review (16-Dec-2026): (7) a parked line is its own verdict in a batch made in part; the bridge's notes never in "Tally
said"; no words: "Tally did not say why"; (8) old lines keeping Tally's words (accepted, a missing ledger or no voucher
number): never released or sent, never "Check with Tally" on the Post page; (9) the Post page's register row of a held
line: accept it in Import Exceptions, only "Deleted in Tally – post again" lets it go.
Fourth review: (10) that press never loops (the check waiting, the bridge's notseen, the confirm worded for Import
Exceptions; the release reaches the Bank line, which goes once and once only); the register's held rule is the Bank
page's (bank lines only); old rows held only when exceptions show; days not readable count only lines held for certain.
Fifth review: (11) a check confirmed before the held reply never frees the line and the press asks a fresh check; times
compared as times, an unknown time never frees; old unmarked held lines freed by the two steps; the cloud's own words on
the confirm; the cloud sending it again itself is said and the page never sends it too; (10) a missing ledger with no
counts kept is held, the posting record's counts settle it; the stand's bridge honours a release with its time, once.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_parked_held.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BPH_PORT") or 8479)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

G = "Zeta Traders Pvt Ltd"
# the words of each kind (review of 16-Dec-2026, F3)
LED = "Tally is holding this entry in its Import Exceptions because the ledger 'Made Up Ledger' is not in Tally. Create that ledger in Tally and accept the entry there; FinCom will not send it again."
NONO = "Tally is holding this entry in its Import Exceptions (no voucher number). FinCom will not send it again by itself."
NOT_AGAIN = "FinCom will not send it again"
SETUP = r"""async (G) => {
  const BANK = "Zeta Bank", RCPT = "Sundry Receipts", PAY = "Sundry Payments";
  const c = newCompany({name: G, gstin: "09AAKFZ1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BANK}];
  // (next-zero-exceptions) the client's word that Tally numbers its bank voucher types itself (co.vchMethods): the made-up
  // bridge here is older than 2.5.34, and a type FinCom never saw Tally number is not sent to it otherwise
  c.vchMethods = {Receipt: "tally", Payment: "tally", Contra: "tally"};
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  S.data[c.id] = S.data[c.id] || {entries: {}}; S.data[c.id].entries = S.data[c.id].entries || {}; S.data[c.id].loaded = true;
  const mk = (n, p) => Array.from({length: n}, (_, i) => { const cr = i % 2 === 0, amt = 3000 + 57 * i, d = new Date(Date.UTC(2026, 8, 3 + i));
    return {id: p + i, fp: "fp-" + p + i, date: d.toISOString().slice(0, 10), debit: cr ? 0 : amt, credit: cr ? amt : 0, narr: (cr ? "NEFT CR CUSTOMER " : "NEFT DR SUPPLIER ") + i,
      dec: {name: (cr ? "CUSTOMER " : "SUPPLIER ") + i, mode: "NEFT"}, ledger: cr ? RCPT : PAY, state: "ready", balOk: true, userSet: true}; });
  window.__mkRows = mk;
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-09-01", to: "2026-10-31"}], cur: "s1", rows: mk(5, "h-"), rules: [], wrules: [],
    ledgers: {list: [{name: BANK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}, {name: PAY, group: "Sundry Creditors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "ready", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.ensureTallyCompany = async () => G; window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true;
  window.checkBankBalance = async () => null; window.scanStatementInTally = async () => ({extra: [], wrongDate: []});
  // the stand's Tally: T.tally the vouchers in its books (each {date, type, number, narration, ...}); T.plan[k] how request
  // k is answered: {made: how many of it Tally made, x: fields of every line's result}
  const T = window.__T = {jobs: {}, rec: {}, imports: [], last: 6100, plan: [], k: 0, tally: [], sizes: []};
  const tagOf = x => ((String(x).match(/TDSDesk:([A-Za-z0-9]+)/) || [])[1] || "");
  const dateOf = x => (String(x).match(/<DATE>(\d{8})<\/DATE>/) || [])[1] || "";
  const typeOf = x => (String(x).match(/VCHTYPE="([^"]*)"/) || [])[1] || "";
  const narrOf = x => (String(x).match(/<NARRATION>([\s\S]*?)<\/NARRATION>/) || [])[1] || "";
  window.__tagOf = tagOf;
  // the bank ledger as read from Tally: every voucher in its books (T.noDays: the days cannot be read)
  const ledgerLines = () => T.noDays ? {readDays: false} : {vouchers: T.tally.map(t => ({date: t.date, type: t.type, number: t.number, guid: t.guid, masterId: t.masterId, narration: t.narration, cancelled: "No",
    entries: [{ledger: BANK, amount: String(t.eff * -1)}]}))};
  Object.assign(Bridge.st, {state: "up", version: "2.4.9", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: G, port: 9000}); Bridge.ensureProven = async () => true; Bridge.refresh = async () => true;
  const err = (m) => Object.assign(new Error(m), {code: "bridge"});
  const key = id => String(id).replace(/[^A-Za-z0-9]/g, "");
  Bridge.call = async (path, body) => {
    if (path === "/jobs" && body){
      const id = body.jobId, results = [], vs = [].concat(body.vouchers || []), todo = [];
      vs.forEach(v => {
        const a = T.rec[key(v.id)];
        // (FinCom Bridge's resend guard: a line on its record goes again only when FinCom released it)
        // (as the bridge, accepted.go: a release with its time, honoured once)
        const rel = [].concat(body.released || []).find(z => z && z.id === v.id && String(z.at || "").trim() && !(T.usedRel || (T.usedRel = new Set())).has(z.id + "|" + z.at));
        if (rel) T.usedRel.add(rel.id + "|" + rel.at);
        if (a && !rel){ results.push({id: v.id, kind: "voucher", ok: false, alreadySent: true, refused: true, sent: true, state: "failed", sentOn: a.at, vchId: "", sentJob: a.job, batchN: a.n, batchEnd: a.end,
          message: "already sent from this computer on 15-12-2026 (Tally ids up to " + a.end + ", sent in a batch of " + a.n + "), job " + a.job}); return; }
        todo.push(v);
      });
      const reqs = []; let i = 0;
      while (i < todo.length){ const p = T.plan[T.k + reqs.length] || {n: 1, made: 1}; reqs.push(todo.slice(i, i + (p.n || 1))); i += p.n || 1; }
      reqs.forEach((r) => {
        const p = T.plan[T.k++] || {made: r.length}, n = r.length, at = new Date().toISOString();
        const made = r.slice(0, p.made);
        T.imports.push(r.map(v => v.id));
        made.forEach(v => { T.last++; const row = B().rows.find(q => q.id === v.id);
          T.tally.push({date: dateOf(v.xml), type: typeOf(v.xml), number: String(T.last - 6000), guid: "guid-" + T.last, masterId: String(T.last), narration: narrOf(v.xml), eff: row ? bankEffect(row) : 0}); });
        const lv = made.length ? String(T.last) : "0";
        r.forEach(v => {
          T.rec[key(v.id)] = {job: id, end: lv, n, at};
          results.push(Object.assign({id: v.id, kind: "voucher", company: G, lastVchId: lv, created: made.length, altered: 0, errors: 0, exceptions: 0, ignored: 0, sentAt: at, batchN: n, batchEnd: lv, vchDate: dateOf(v.xml), vchType: typeOf(v.xml)},
            made.length === n ? {ok: true, verified: false, byReply: true, message: ""} : Object.assign({ok: false, needsReview: true, accepted: true, lineError: []}, p.x)));
        });
      });
      T.jobs[id] = {id, status: "done", company: G, total: vs.length, done: vs.length, results, finishedAt: new Date().toISOString(), checking: false, message: "Posted"};
      return {id, status: "running", company: G, total: vs.length, done: 0, results: []};
    }
    if (/^\/(ledgerlines|vouchers)\?/.test(path)) return ledgerLines();
    let m = /^\/jobs\?id=(.+)$/.exec(path);
    if (m){ const j = T.jobs[decodeURIComponent(m[1])]; if (!j) throw err("No such job."); return JSON.parse(JSON.stringify(j)); }
    if (/^\/jobs\/resume/.test(path)) return T.jobs[body.id];
    if (path === "/status") return {ok: true, linkGuid: true};
    return {ok: true};
  };
  const LINK = {book_id: "bk-1", client_id: c.id, company_guid: "made-up-guid-zeta-0002", company_name: G, state: "linked", posting_allowed: true, version: 1};
  TCloud.on = () => true; TCloud.st[c.id] = {at: Date.now(), books: [{book: "bk-1", company: G, from: null}]};
  TCloud.status = async () => TCloud.st[c.id].books; TCloud.restAll = async () => [];
  Cloud.api = async (u) => /^tally_links\?/.test(String(u)) ? [LINK] : [];
  if (typeof LinkRec === "object") Object.assign(LinkRec.st, {rows: null, at: 0, p: null, pf: null, missing: false, err: ""});
  TCloud.rpc = async () => ({ok: true});
  if (typeof CloudJobs === "object"){ CloudJobs.load = async () => { Object.assign(CloudJobs, {list: [], at: Date.now(), err: "", busy: false}); return null; }; }
  render();
  return c.id;
}"""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    cid = E(SETUP, G); pg.wait_for_timeout(600)
    E("() => new Promise((r) => { const go = (k) => typeof bankCheckReview === 'function' || k > 100 ? r() : setTimeout(() => go(k + 1), 50); go(0); })")
    rows = lambda: E("B().rows.map(r => ({id: r.id, st: r.state, err: r.postError || '', rev: !!r.postReview, held: !!(r.postReview && r.postReview.held), rel: !!r.release, why: bankSendWhy(r)}))")

    # (0) the shapes
    cs = E("""() => { const B0 = {ok: false, needsReview: true, accepted: true, created: 0, altered: 0, errors: 0, ignored: 0, batchN: 1};
      const w = (o) => Object.assign({}, B0, o), f = typeof bankParkedHeld === 'function' ? bankParkedHeld : () => null, k = typeof bankHeldKind === 'function' ? bankHeldKind : () => null;
      const shapes = {parkedGiven: w({parked: true, exceptions: 1, numberGiven: true, message: "Tally's reply: created 0 of 1, exceptions 1"}),
        ledger: w({exceptions: 1, lineError: ["Ledger 'Made Up Ledger' does not exist!"], message: "Tally's reply: created 0 of 1, exceptions 1"}),
        master: w({exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"}),
        partExc: w({created: 1, batchN: 2, exceptions: 1, message: "Tally's reply: created 1 of 2, exceptions 1"}),
        vno: w({exceptions: 1, lineError: ["Voucher No. is missing"], message: "Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing"}),
        bare: w({exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1"})};
      const not = {partErr: w({created: 1, batchN: 2, errors: 1, lineError: ["Voucher Number '7' already exists!"]}), unknown: {ok: false, outcomeUnknown: true, needsReview: true},
        none: {ok: false, needsReview: true, accepted: false, created: 0, altered: 0, errors: 1, exceptions: 0, lineError: ["Could not set 'SVCurrentCompany' to 'X'"]},
        // F2: Tally refused it outright in its own words, exceptions counted with it: refused, not held
        totals: w({errors: 1, exceptions: 1, lineError: ["Voucher totals do not match!"], message: "Tally's reply: created 0 of 1, errors 1, exceptions 1: Voucher totals do not match!"}),
        totals2: w({created: 1, batchN: 2, errors: 1, exceptions: 1, lineError: ["Voucher totals do not match!"], message: "Tally's reply: created 1 of 2, errors 1, exceptions 1: Voucher totals do not match!"})};
      const pk = typeof bankParked === 'function' ? bankParked : () => false;
      const o = {}; for (const x in shapes) o[x] = [f(shapes[x]), bankInReview(shapes[x]), k(shapes[x]), pk(shapes[x])]; for (const x in not) o["not_" + x] = [f(not[x])]; return o; }""")
    # (next-auto-finish: a shape Tally made nothing of may instead be the kind sent again by itself, bankParked; never released
    # by Check with Tally either way)
    ok(all(cs[k][0] is True and (cs[k][1] is True or cs[k][3] is True) for k in ("parkedGiven", "ledger", "master", "partExc", "vno", "bare")), "(0) the held shapes: held in Import Exceptions and in review (%s)" % cs)
    ok(all(cs[k] == [False] for k in ("not_partErr", "not_unknown", "not_none")), "(0) errors only, no answer, refused whole: not held (%s)" % cs)
    ok(cs["not_totals"] == [False] and cs["not_totals2"] == [False], "(0) F2: 'Voucher totals do not match!' with exceptions counted: refused, not held (%s, %s)" % (cs["not_totals"], cs["not_totals2"]))
    ok([cs[k][2] for k in ("ledger", "master", "vno", "bare", "partExc")] == ["master", "master", "number", "unsaid", "part"], "(0) the kinds (%s)" % [cs[k][2] for k in ("ledger", "master", "vno", "bare", "partExc")])

    # (1) Post 5 lines: requests 1-3 one line each, request 4 two lines of which Tally made one
    E("""() => { const T = window.__T; T.plan = [
      {n: 1, made: 0, x: {exceptions: 1, lineError: ["Ledger 'Made Up Ledger' does not exist!"], message: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Made Up Ledger' does not exist!"}},
      {n: 1, made: 0, x: {exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"}},
      {n: 1, made: 0, x: {exceptions: 1, parked: true, vchNumber: "R-17", message: "Tally's reply: created 0 of 1, exceptions 1 the copy does not cover the whole financial year and holds no number of this type in it"}},
      {n: 2, made: 1, x: {exceptions: 1, message: "Tally's reply: created 1 of 2, exceptions 1"}}]; }""")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    R = rows()
    n0 = E("() => window.__T.imports.length")
    ok(n0 == 4 and all(r["st"] == "ready" and r["rev"] and r["held"] for r in R), "(1) all 5 lines in review, held (%s)" % R)
    ok(all(NOT_AGAIN in r["err"] for r in R), "(1) every line: FinCom will not send it again (%s)" % [r["err"][:60] for r in R])
    ok(R[0]["err"] == LED, "(1) F3 a missing ledger: named, plain (%s)" % R[0]["err"])
    ok("Referenced master" in R[1]["err"] and "Import Exceptions" in R[1]["err"] and "Press Check with Tally" not in R[1]["err"], "(1) F3 a referenced master: Tally's words kept (%s)" % R[1]["err"])
    ok("R-17" in R[2]["err"] and "no voucher number" not in R[2]["err"] and "computer" not in R[2]["err"], "(1) F3 a number given and held: says the number, never 'no voucher number' (%s)" % R[2]["err"])
    ok(all("Tally made only some of this batch" in r["err"] and not r["err"].startswith("Tally is holding this entry") for r in R[3:]), "(1) F3 a part-made batch, no words of its own: not claimed held (%s)" % R[3]["err"])
    ok(all(r["why"] == "review" for r in R), "(1) none sendable (%s)" % [r["why"] for r in R])
    rep = E("() => { const p = B().postReport || {}; return {review: p.review, held: p.held, btn: !!document.querySelector('[data-check-review]'), txt: (document.querySelector('[data-bank-report]') || {}).textContent || ''}; }")
    ok(rep["held"] == 3 and rep["review"] == 2 and "3 held in Tally" in rep["txt"] and rep["btn"], "(1) F5 the report: 3 held in Tally's Import Exceptions, 2 for a check with Tally (%s)" % rep)

    # (2) Check with Tally: the made one of the batch of 2 is found; the four held are not, and are never released
    out = E("async () => { const o = await bankCheckReview(); return {found: o.found.map(r => r.id), missing: o.missing.map(r => r.id), rc: B().reviewCheck}; }")
    R = rows()
    ok(out["found"] == ["h-3"] and out["missing"] == [], "(2) found the one Tally made; none listed missing (%s)" % {k: out[k] for k in ("found", "missing")})
    held = [r for r in R if r["id"] != "h-3"]
    ok(all(r["held"] and not r["rel"] and r["why"] == "review" and NOT_AGAIN in r["err"] for r in held), "(2) the 4 held: not released, words kept, not sendable (%s)" % held)
    ok("Import Exceptions" in R[4]["err"] and "Not in" in R[4]["err"], "(2) the part-made line not found: now said held (%s)" % R[4]["err"])
    E("() => postBankToTally()"); pg.wait_for_timeout(1200)
    ok(E("() => window.__T.imports.length") == n0, "(2) Post to Tally again sends nothing (%d requests)" % E("() => window.__T.imports.length"))
    rep = E("() => { const p = B().postReport || {}; return {review: p.review, held: p.held, btn: !!document.querySelector('[data-check-review]'), f: (p.failed || []).map(f => [f.id, f.review, f.held, B().rows.find(r => r.id === f.id).postReview])}; }")
    ok(rep["held"] == 4 and not rep["review"] and not rep["btn"], "(2) F5 all held: no Check with Tally offered for them (%s)" % rep)
    # the days cannot be read: "Post them again" releases none of the held; F4: with every line held, no "Post the 0 again"
    E("() => { window.__T.noDays = true; }")
    rc = E("async () => { await bankCheckReview(); return B().reviewCheck; }")
    pg.wait_for_timeout(300)
    nc = E("() => { const d = document.querySelector('[data-review-check=\"not-covered\"]'); return {txt: d ? d.textContent : '', btn: !!document.querySelector('[data-review-post-again]')}; }")
    ok(rc and rc.get("n") == 0 and not nc["btn"] and "4" in nc["txt"] and "Import Exceptions" in nc["txt"] and "0 lines" not in nc["txt"], "(2) F4 days not readable, all held: no 'Post the 0 again', the held said (%s)" % nc)
    E("() => doAct('bankReviewPostAgain')"); pg.wait_for_timeout(1200)
    R = rows()
    ok(all(not r["rel"] for r in R if r["held"]) and E("() => window.__T.imports.length") == n0, "(2) days not readable, Post them again: none released, nothing sent (%s, n %s)" % ([r["rel"] for r in R], rc and rc.get("n")))
    E("() => { window.__T.noDays = false; }")

    # (3) accepted in Tally later: Check with Tally finds it and marks it posted
    E("""() => { const T = window.__T, r = B().rows.find(q => q.id === 'h-0'); T.last++;
      T.tally.push({date: r.date.replace(/-/g, ''), type: 'Receipt', number: '901', guid: 'guid-acc', masterId: String(T.last), narration: 'accepted from exceptions TDSDesk:' + fpHash(r.fp || r.id), eff: bankEffect(r)}); }""")
    out = E("async () => { const o = await bankCheckReview(); return {found: o.found.map(r => r.id), missing: o.missing.map(r => r.id)}; }")
    st = E("() => B().rows.find(q => q.id === 'h-0').state")
    ok("h-0" in out["found"] and st in ("sent", "intally") and out["missing"] == [], "(3) accepted in Tally: found and marked posted (%s, %s)" % (out, st))

    # (4) bankPartialSplit
    sp = E("""() => { const rs = window.__mkRows(3, 'sp-'); rs[2].ledger = 'Made Up Ledger'; const rowOf = new Map(rs.map(r => [r.id, r]));
      const g = (o) => rs.map(r => Object.assign({id: r.id, ok: false, needsReview: true, accepted: true, created: 2, altered: 0, batchN: 3, batchEnd: '7002', sentAt: '2026-12-15T10:00:00Z', lineError: ["Ledger 'Made Up Ledger' does not exist!"]}, o));
      const pr = window.PostReg; let a, b; try { if (pr) pr.readable = false; a = bankPartialSplit(g({exceptions: 1, errors: 0}), rowOf).get('sp-2'); b = bankPartialSplit(g({exceptions: 0, errors: 1}), rowOf).get('sp-2'); } finally {}
      const r = rs[2]; if (a && a.held) bankReviewMark(r, a.held, 'job-sp');
      return {exc: a ? (a.refused || '') + '|' + (a.held ? 'held' : '') : null, err: b ? (b.refused || '') + '|' + (b.held ? 'held' : '') : null, say: r.postError || ''}; }""")
    ok(sp["exc"] is not None and "refused" not in sp["exc"] and "held" in sp["exc"], "(4) a missing ledger with exceptions counted: held, not 'Tally refused this line' (%s)" % sp)
    ok(sp["err"] and "held" not in sp["err"] and "Tally refused this line" in sp["err"], "(4) with errors only: still a refusal (%s)" % sp)
    ok(sp["say"] == LED, "(4) the line the split names: the missing ledger's words, not the batch's (%s)" % sp["say"])

    # (5) F1: lines put in review before this fix (postReview, no held flag) and no job record (another computer, or the
    # FinCom Bridge down): never released, never sent. A real refusal stored the same way is released as before.
    E("""() => { const b = B(), rs = window.__mkRows(4, 'old-'), at = '2026-12-10T10:00:00Z';
      const pr = (o) => Object.assign({job: 'oldjob-' + Math.random().toString(36).slice(2, 10), created: 0, n: 1, batchEnd: '', unknown: false, at}, o);
      rs.forEach((r, i) => { r.date = '2026-09-2' + i; });
      // a: before 19-Nov-2026 (no accepted), the bridge's words for an exception
      rs[0].postReview = pr({words: ["Tally reported an exception. Check the ledger names and the voucher type. Tally keeps it in its Import Exceptions list (its reply does not say why)."]});
      rs[0].postError = "Tally made 0 of the 1 lines sent together and does not say which. Tally said: Tally reported an exception. Press Check with Tally to find which of them are in Tally.";
      // b: released by a check before this fix
      rs[1].postReview = pr({accepted: true, words: ["Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"]});
      rs[1].release = {at, by: 'Someone', why: 'Not in Zeta Bank at a check with Tally on 11-Dec-2026'};
      rs[1].postError = "Not in Tally: Zeta Bank read on 11-Dec-2026 for 01-Sep-2026 to 30-Sep-2026 has no entry for this line (Tally had said: Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing). Post it again: the FinCom Bridge looks in Tally for it once more just before it posts it.";
      // c: the bridge's own words for an exception
      rs[2].postReview = pr({accepted: true, words: ["Tally reported an exception. Check the ledger names and the voucher type. Tally keeps it in its Import Exceptions list (its reply does not say why)."]});
      rs[2].postError = "Tally made 0 of the 1 lines sent together and does not say which. Tally said: Tally reported an exception. Press Check with Tally to find which of them are in Tally.";
      // d: refused outright in Tally's words (F2): released by Check with Tally, as before
      rs[3].postReview = pr({accepted: true, words: ["Voucher totals do not match!"]});
      rs[3].postError = "Tally made 0 of the 1 lines sent together and does not say which. Tally said: Voucher totals do not match!. Press Check with Tally to find which of them are in Tally.";
      rs.forEach(r => { r.postJob = r.postReview.job; });
      b.rows = b.rows.concat(rs); window.__T.plan = []; render(); }""")
    old = lambda: E("B().rows.filter(r => /^old-/.test(r.id)).map(r => ({id: r.id, why: bankSendWhy(r), rel: !!r.release, err: r.postError || '', held: !!(r.postReview && r.postReview.held)}))")
    O = old()
    ok([o["why"] for o in O[:3]] == ["review"] * 3, "(5) F1 old-shape held lines, no job record: not sendable (%s)" % [o["why"] for o in O])
    n1 = E("() => window.__T.imports.length")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    sent = E("() => [].concat(...window.__T.imports.slice(%d))" % n1)
    ok(not any(i in sent for i in ("old-0", "old-1", "old-2")), "(5) F1 Post: none of the old held lines sent (%s)" % sent)
    out = E("async () => { const o = await bankCheckReview(); return {found: o.found.map(r => r.id), missing: o.missing.map(r => r.id), held: (o.held || []).map(r => r.id)}; }")
    O = old()
    ok(not any(o["rel"] for o in O[:3]) and all(i not in out["missing"] for i in ("old-0", "old-1", "old-2")), "(5) F1 Check with Tally: the old held lines not released (%s, %s)" % (out, [o["rel"] for o in O]))
    ok(all("Import Exceptions" in o["err"] and "Post it again" not in o["err"] for o in O[:3]), "(5) F1 their words now say held (%s)" % [o["err"][:80] for o in O[:3]])
    ok("old-3" in out["missing"] and O[3]["rel"] and O[3]["why"] == "", "(5) F2 the old real refusal: released, may go again (%s, %s)" % (out, O[3]))
    n2 = E("() => window.__T.imports.length")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    sent = E("() => [].concat(...window.__T.imports.slice(%d))" % n2)
    ok(sent == ["old-3"], "(5) F1 Post after the check: only the real refusal goes (%s)" % sent)
    # an old held line Tally accepted later: found in the ledger read, marked posted
    E("""() => { const T = window.__T, r = B().rows.find(q => q.id === 'old-0'); T.last++;
      T.tally.push({date: r.date.replace(/-/g, ''), type: 'Receipt', number: '902', guid: 'guid-old', masterId: String(T.last), narration: 'accepted TDSDesk:' + fpHash(r.fp || r.id), eff: bankEffect(r)}); }""")
    out = E("async () => { const o = await bankCheckReview(); return {found: o.found.map(r => r.id)}; }")
    ok("old-0" in out["found"] and E("() => B().rows.find(q => q.id === 'old-0').state") in ("sent", "intally"), "(5) F1 an old held line accepted in Tally: found, marked posted (%s)" % out)

    # (6) F6: the heal path marks a line held and takes its release away
    f6 = E("""async () => { const b = B(), r = window.__mkRows(1, 'f6-')[0]; r.date = '2026-09-28'; r.postJob = 'job-f6-0001';
      r.release = {at: '2026-12-10T10:00:00Z', by: 'Someone', why: 'made up'}; b.rows.push(r);
      window.__T.jobs['job-f6-0001'] = {id: 'job-f6-0001', status: 'done', company: b.cid, results: [{id: r.id, kind: 'voucher', ok: false, needsReview: true, accepted: true, parked: true, created: 0, altered: 0, exceptions: 1, batchN: 1, batchEnd: '0', sentAt: '2026-12-10T09:00:00Z', numberGiven: true, vchNumber: 'R-31', message: "Tally's reply: created 0 of 1, exceptions 1"}]};
      await bankSentHeal(b.cid, b.rows, '', new Set([r.id]));
      return {rel: !!r.release, held: !!(r.postReview && r.postReview.held), why: bankSendWhy(r)}; }""")
    ok(f6 == {"rel": False, "held": True, "why": "review"}, "(6) F6 heal: held, release taken away, not sendable (%s)" % f6)
    # (7) the re-review (16-Dec-2026, DO NOT SHIP), its probes: 2.5.32's parked line in a batch Tally made 49 of 50 is this
    # line's own verdict, never "part"; the bridge's notes never inside "Tally said"; no words: "Tally did not say why"
    pr = E("""() => { const mark = (x) => { const r = {state: 'ready'}; bankReviewMark(r, x, 'j1'); return {kind: bankHeldKind(x), err: r.postError, firm: bankHeldFirm(r)}; };
      const NOTE = " Tally holds it in its Import Exceptions list (Referenced master is missing), so it is not in the books; it stays on this computer's record and is not sent again by itself.";
      return {
        a: mark({id: 'z', ok: false, parked: true, accepted: true, needsReview: true, numberGiven: true, vchNumber: 'R-5', created: 49, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 50, batchEnd: '7049',
          lineError: ["Ledger 'Made Up Ledger' does not exist!"], message: "Tally's reply: created 49 of 50, exceptions 1: Ledger 'Made Up Ledger' does not exist!" + NOTE}),
        a3: mark({id: 'z', ok: false, parked: true, accepted: true, needsReview: true, numberGiven: true, vchNumber: 'R-5', created: 49, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 50, batchEnd: '7049', lineError: [], message: "Tally's reply: created 49 of 50, exceptions 1"}),
        a4: mark({ok: false, parked: true, accepted: true, needsReview: true, created: 0, exceptions: 1, batchN: 1, lineError: ["Ledger 'A' does not exist!", "Ledger 'TDS B' does not exist!"], message: "Tally's reply: created 0 of 1, exceptions 1" + NOTE}),
        a5: mark({ok: false, accepted: true, needsReview: true, created: 0, exceptions: 1, batchN: 1, lineError: [], parked: true, message: "Tally's reply: created 0 of 1, exceptions 1 Tally numbers Payment by hand; FinCom could not work out the next number: the copy does not cover the whole financial year and holds no number of this type in it."}),
        bare: mark({ok: false, accepted: true, needsReview: true, created: 0, exceptions: 1, batchN: 1, message: "Tally's reply: created 0 of 1, exceptions 1"}),
        vno: mark({ok: false, accepted: true, needsReview: true, created: 0, exceptions: 1, batchN: 1, lineError: ["Voucher No. is missing"], message: "Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing"}),
        not: [bankHeldKind({ok: true, verified: false, byReply: true}), bankHeldKind({ok: false, needsReview: true, accepted: true, created: 48, batchN: 50, errors: 2, exceptions: 0, lineError: ["Voucher totals do not match!"]}),
          bankHeldKind({ok: false, needsReview: true, accepted: true, created: 0, batchN: 1, errors: 0, exceptions: 0, ignored: 1, message: "Tally's reply: created 0 of 1, ignored 1"}),
          bankHeldKind({ok: false, needsReview: true, accepted: true, created: 48, batchN: 50, errors: 2, exceptions: 0, lineError: ["Ledger 'X' does not exist!"]})]}; }""")
    ok(pr["a"]["kind"] == "master" and pr["a"]["firm"] and "'Made Up Ledger' is not in Tally" in pr["a"]["err"] and "only some of this batch" not in pr["a"]["err"], "(7) 2.5.32 parked, batch made 49 of 50, a missing ledger: this line's own, the ledger named, held for certain (%s)" % pr["a"])
    ok(pr["a3"]["kind"] == "given" and pr["a3"]["firm"] and "R-5" in pr["a3"]["err"], "(7) 2.5.31 parked with no words in a batch made in part: this line's own, not 'part' (%s)" % pr["a3"])
    ok(pr["a4"]["kind"] == "master" and "Import Exceptions list" not in pr["a4"]["err"] and "computer" not in pr["a4"]["err"] and "'A'" in pr["a4"]["err"], "(7) two ledgers missing: Tally's words only, never the bridge's note (%s)" % pr["a4"]["err"])
    ok(all("no voucher number)" not in pr[k]["err"] and "Tally did not say why" in pr[k]["err"] and "copy" not in pr[k]["err"] and "Tally numbers" not in pr[k]["err"] for k in ("a5", "bare")), "(7) exceptions counted, no words: 'Tally did not say why', never 'no voucher number', never the bridge's note (%s | %s)" % (pr["a5"]["err"], pr["bare"]["err"]))
    ok(pr["vno"]["err"] == NONO, "(7) 'Voucher No. is missing': no voucher number (%s)" % pr["vno"]["err"])
    ok(pr["not"] == ["", "", "", ""], "(7) not held: unconfirmed, errors only, ignored, a missing ledger with errors and no exceptions (%s)" % pr["not"])

    # (8) the re-review's HIGH: old lines that kept Tally's own words (accepted, a missing ledger or no voucher number), no job
    # record: never released, never sent, nor by "Post them again"
    E("""() => { const b = B(), rs = window.__mkRows(2, 'leg-'); rs.forEach((r, i) => { r.date = '2026-09-2' + i; });
      rs[0].postReview = {job: 'oldjob-aaaa1111', created: 0, n: 1, batchEnd: '', unknown: false, accepted: true, at: '2026-12-01T10:00:00Z', words: ["Ledger 'Made Up Ledger' does not exist!"]};
      rs[0].postError = "Tally made 0 of the 1 lines sent together and does not say which. Tally said: Ledger 'Made Up Ledger' does not exist!. Press Check with Tally to find which of them are in Tally.";
      rs[1].postReview = {job: 'oldjob-bbbb2222', created: 0, n: 1, batchEnd: '', unknown: false, accepted: true, at: '2026-12-01T10:00:00Z', words: ["Voucher No. is missing"]};
      rs[1].postError = "Tally made 0 of the 1 lines sent together and does not say which. Tally said: Voucher No. is missing. Press Check with Tally to find which of them are in Tally.";
      rs.forEach(r => { r.postJob = r.postReview.job; }); b.rows = rs; b.reviewCheck = null; b.postReport = null; render(); }""")
    w8 = E("() => B().rows.map(r => [bankSendWhy(r), bankHeldIs(r)])")
    ok(w8 == [["review", "master"], ["review", "number"]], "(8) old lines with Tally's own words: held, not sendable (%s)" % w8)
    out = E("async () => { const o = await bankCheckReview(); return {missing: o.missing.map(r => r.id), held: (o.held || []).map(r => r.id), rel: B().rows.map(r => !!r.release)}; }")
    ok(out["missing"] == [] and out["held"] == ["leg-0", "leg-1"] and out["rel"] == [False, False], "(8) Check with Tally: neither released (%s)" % out)
    n8 = E("() => window.__T.imports.length")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    E("() => { window.__T.noDays = true; }"); E("async () => { await bankCheckReview(); }"); E("() => doAct('bankReviewPostAgain')"); pg.wait_for_timeout(1200); E("() => { window.__T.noDays = false; }")
    ok(E("() => window.__T.imports.length") == n8 and not any(E("() => B().rows.map(r => !!r.release)")), "(8) Post, and Post them again with the days unread: nothing sent, nothing released (%d)" % (E("() => window.__T.imports.length") - n8))
    # the Post page: a bank line held is never "Check with Tally"
    lab = E("() => (postEntryRowsNow(B().cid) || []).filter(x => x.kind === 'bank').map(x => [x.id, x.st.action && x.st.action.label, x.st.reason && x.st.reason.id])")
    ok(lab and all(l[1] != "Check with Tally" and l[2] == "held" for l in lab), "(8) the Post page: a held bank line is said held, never 'Check with Tally' (%s)" % lab)

    # (9) the re-review's 3: the Post page's register row of a held bank line offers no "Not in Tally – post again"; it says to
    # accept it in Import Exceptions, and only "Deleted in Tally – post again" (naming Import Exceptions) lets it go
    rg = E("""async () => { await window.loadPart('postreg').catch(() => null); const mk = (code, todo, action, more) => Object.assign({code, todo, action}, more || {});
      const job = {id: 'job-r', client_id: B().cid, status: 'done'}, R = (w) => ({fincom_id: 'f1', entry_id: 'e1', kind: 'bank', state: 'needs_review', tally_words: w, job_id: 'job-r', changed_at: '2026-12-10T10:00:00Z'});
      const st = (w) => { const z = postRegStatus(R(w), null, job, mk, {}, {}); return {held: !!z.held, todo: z.todo, label: z.action && z.action.label}; };
      return {led: st("Tally's reply: created 0 of 1, exceptions 1: Ledger 'Made Up Ledger' does not exist!"), vno: st("Voucher No. is missing"), exc: st("Tally's reply: created 0 of 1, exceptions 1"),
        part: st("Tally's reply: created 8 of 39, errors 31: Voucher Number '7' already exists!"), held: typeof postRegExcHeld === 'function' && !!postRegExcHeld({kind: 'bank', tally_words: "Referenced master is missing"})}; }""")
    ok(all(rg[k]["held"] and "Import Exceptions" in rg[k]["todo"] and "Deleted in Tally – post again" in rg[k]["todo"] and "Not in Tally – post again" not in rg[k]["todo"] for k in ("led", "vno", "exc")),
       "(9) held by the register's words: accept it in Import Exceptions; only 'Deleted in Tally – post again' (%s)" % {k: rg[k] for k in ("led", "vno", "exc")})
    ok(not rg["part"]["held"] and "Not in Tally – post again" in rg["part"]["todo"] and rg["held"] is True, "(9) a batch made in part with errors only: as before (%s)" % rg["part"])
    # (10) the fourth review (16-Dec-2026, DO NOT SHIP), its probe (probe3)
    # 1. HIGH: "Deleted in Tally – post again" never loops: the held row says the check waiting, then the bridge's notseen
    # with the confirm worded for Import Exceptions; the release reaches the Bank line, which goes once, and once only
    p1 = E("""async () => { const mk = (code, todo, action, more) => Object.assign({code, todo, action}, more || {});
      const job = {id: 'job-r', client_id: B().cid, status: 'done'}, R = (w) => ({fincom_id: 'f1', entry_id: 'e1', kind: 'bank', state: 'needs_review', tally_words: w, job_id: 'job-r', changed_at: '2026-12-10T10:00:00Z'});
      const st = (w, ctx, e) => { const z = postRegStatus(R(w), e || null, job, mk, {}, ctx || {}); return z ? {held: !!z.held, todo: z.todo, notSeen: !!z.notSeen, check: !!z.check} : null; };
      const W = "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Made Up Ledger' does not exist!";
      return {waiting: st(W, {check: {state: 'waiting', asked_at: '2026-12-11'}}), notseen: st(W, {check: {state: 'notseen', words: 'Tally has no such voucher', asked_at: '2026-12-11T09:00:00Z', checked_at: '2026-12-11T09:30:00Z'}}),
        totals: st("Tally's reply: created 0 of 1, errors 1, exceptions 1: Voucher totals do not match!"), exc0: st("Tally's reply: created 0 of 1, errors 1, exceptions 0: Voucher totals do not match!"),
        mastErr: st("Tally's reply: created 0 of 1, errors 1: Ledger 'X' does not exist!"), vno: st("Voucher No. is missing"),
        sales: (() => { const z = postRegStatus(Object.assign(R(W), {kind: 'invoice'}), null, job, mk, {}, {}); return z ? {held: !!z.held} : null; })(),
        bill: (() => { const z = postRegStatus(R(W), {x: {invoiceNo: 'B1'}, status: 'approved'}, job, mk, {}, {}); return z ? {held: !!z.held} : null; })(),
        confirm: typeof PostReg.confirmHeld === 'function'}; }""")
    ok(p1["waiting"]["held"] and p1["waiting"]["check"] and "Checking Tally" in p1["waiting"]["todo"] and "Deleted in Tally – post again" not in p1["waiting"]["todo"], "(10) 1. a check waiting on a held line: 'Checking Tally…', no press again (%s)" % p1["waiting"])
    ok(p1["notseen"]["held"] and p1["notseen"]["notSeen"] and "I deleted it from Tally’s Import Exceptions and Tally does not have it – post again" in p1["notseen"]["todo"] and p1["confirm"], "(10) 1. the bridge did not see it: the confirm press, worded for Import Exceptions (%s)" % p1["notseen"])
    ok(not p1["totals"]["held"] and not p1["exc0"]["held"] and not p1["mastErr"]["held"] and p1["vno"]["held"], "(10) 2. the register's held rule is the Bank page's: a refusal in Tally's words, errors only: not held; 'Voucher No. is missing': held (%s)" % {k: p1[k]["held"] for k in ("totals", "exc0", "mastErr", "vno")})
    ok(not p1["sales"]["held"] and not p1["bill"]["held"], "(10) 4. only a bank line: a sales invoice and a bill are never said held here (%s %s)" % (p1["sales"], p1["bill"]))
    # the release by that confirm reaches the Bank page line: no longer held, released, sent once and once only
    E("""() => { const b = B(), r = window.__mkRows(1, 'rel-')[0]; r.date = '2026-09-29'; r.postJob = 'job-rel-0001';
      r.postReview = {job: 'job-rel-0001', created: 0, n: 1, batchEnd: '0', unknown: false, accepted: true, held: 'master', at: '2026-12-10T10:00:00Z', words: ["Ledger 'Made Up Ledger' does not exist!"]};
      r.postError = "Tally is holding this entry in its Import Exceptions because the ledger 'Made Up Ledger' is not in Tally."; b.rows = [r];
      window.__T.rec[r.id.replace(/[^A-Za-z0-9]/g, '')] = {job: 'job-rel-0001', end: '0', n: 1, at: '2026-12-10T10:00:00Z'}; window.__T.plan = []; window.__T.k = 0; }""")
    w0 = E("() => bankSendWhy(B().rows[0])")
    fr = E("""async () => { const cid = B().cid, r = B().rows[0], g = {fincom_id: r.id, entry_id: r.id, kind: 'bank', state: 'released', tally_words: 'Deleted from Tally’s Import Exceptions: made up', job_id: 'job-rel-0001', changed_at: '2026-12-12T10:00:00Z'};
      PostReg.readable = true; PostReg.by[cid] = {at: Date.now(), got: Date.now(), key: PostReg.key(cid), m: new Map([[r.id, g]]), rows: [g], sg: 'x'};
      // (fifth review) the check asked and confirmed after the held reply
      PostChecks.readable = true; PostChecks.by[cid] = {at: Date.now(), key: 'k', sig: 'k', m: new Map([['job-rel-0001|' + r.id, {job_id: 'job-rel-0001', entry_id: r.id, state: 'confirmed', asked_at: '2026-12-11T09:00:00Z', confirmed_at: '2026-12-11T10:00:00Z', resent: false}]])};
      await postRegStep(cid); return {held: !!(r.postReview && r.postReview.held), rel: !!r.release, why: bankSendWhy(r), err: r.postError}; }""")
    n10 = E("() => window.__T.imports.length")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    if os.environ.get("DBG"): print("DBG", E("() => JSON.stringify({rep: B().postReport, rows: B().rows.map(r => [r.state, r.postError, bankSendWhy(r)])})")[:1500])
    sent1 = E("() => [].concat(...window.__T.imports.slice(%d))" % n10)
    E("() => postBankToTally()"); pg.wait_for_timeout(1200)
    sent2 = E("() => [].concat(...window.__T.imports.slice(%d))" % n10)
    ok(w0 == "review" and not fr["held"] and fr["rel"] and fr["why"] == "" and "Import Exceptions" in fr["err"], "(10) 1. released by that confirm: the Bank line no longer held, released, said (%s, %s)" % (w0, fr))
    ok(sent1 == ["rel-0"] and sent2 == ["rel-0"] and E("() => B().rows[0].state") in ("sent", "intally"), "(10) 1. it goes once, and once only (%s / %s)" % (sent1, sent2))
    # 3. old rows: held only when the stored words or counts show exceptions; errors only with a missing master may go again,
    # and words that cannot tell never claim Import Exceptions
    p5 = E("""() => { const t = (pv, pe) => bankHeldIs({id: 'o', state: 'ready', postReview: Object.assign({job: 'j'}, pv), postError: pe || ''});
      return {accRefusal: t({created: 0, n: 1, accepted: true, words: ["Tally's reply: created 0 of 1, errors 1, exceptions 1: Voucher totals do not match!"]}),
        accRefusal2: t({created: 0, n: 1, accepted: true, words: ["Voucher totals do not match!"]}, "Tally made 0 of the 1 lines sent together. Tally said: Voucher totals do not match!. Tally's reply: created 0 of 1, errors 1, exceptions 1"),
        errsMissing: t({created: 8, n: 39, accepted: true, words: ["Tally's reply: created 8 of 39, errors 31: Ledger 'X' does not exist!"]}),
        cannotTell: t({created: 8, n: 39, accepted: true, words: ["Ledger 'X' does not exist!"]}, "Tally made 8 of the 39 lines sent together and does not say which. Tally said: Ledger 'X' does not exist!."),
        noAccNoVch: t({created: 0, n: 1, words: ["Voucher No. is missing"]}), excMsg: t({created: 0, n: 1, words: ["Tally's reply: created 0 of 1, exceptions 1"]}),
        accLedger: t({created: 0, n: 1, accepted: true, words: ["Ledger 'Made Up Ledger' does not exist!"]})}; }""")
    ok(p5["accRefusal"] == "" and p5["accRefusal2"] == "" and p5["errsMissing"] == "", "(10) 3. old rows: refused in Tally's words, or errors only: not held (%s)" % p5)
    # (fifth review, 2) Tally took the batch, names a missing ledger, and no counts are kept: cannot tell, so held (part)
    ok(p5["cannotTell"] == "part", "(10) 3. counts not known, a missing ledger named: held, the two steps release it (%s)" % p5["cannotTell"])
    ok(p5["noAccNoVch"] == "number" and p5["excMsg"] == "unsaid" and p5["accLedger"] == "master", "(10) 3. old rows whose words or counts show exceptions (or Tally took it and made nothing): held (%s)" % p5)
    E("""() => { const b = B(), r = window.__mkRows(1, 'ct-')[0]; r.date = '2026-09-30'; r.postJob = 'job-ct';
      r.postReview = {job: 'job-ct', created: 8, n: 39, batchEnd: '5120', unknown: false, accepted: true, at: '2026-12-01T10:00:00Z', words: ["Ledger 'X' does not exist!"]};
      r.postError = "Tally made 8 of the 39 lines sent together and does not say which. Tally said: Ledger 'X' does not exist!. Press Check with Tally."; b.rows = [r]; }""")
    E("async () => { await bankCheckReview(); }")
    ct = E("() => ({err: B().rows[0].postError, rel: !!B().rows[0].release, why: bankSendWhy(B().rows[0])})")
    ok(not ct["rel"] and ct["why"] == "review" and "may be in its Import Exceptions" in ct["err"] and "Deleted in Tally – post again" in ct["err"], "(10) 3. counts not known, not found: held, never sent by itself, never said to be in Import Exceptions for certain (%s)" % ct)
    # the counts kept by FinCom's posting record settle it: errors only, a missing ledger named: a refusal, released at the check
    E("""() => { const b = B(), r = window.__mkRows(1, 'ce-')[0]; r.date = '2026-09-30'; r.postJob = 'job-ce';
      r.postReview = {job: 'job-ce', created: 8, n: 39, batchEnd: '5120', unknown: false, accepted: true, at: '2026-12-01T10:00:00Z', words: ["Ledger 'X' does not exist!"]};
      r.postError = "Tally made 8 of the 39 lines sent together and does not say which. Tally said: Ledger 'X' does not exist!. Press Check with Tally."; b.rows = [r];
      const g = {fincom_id: r.id, entry_id: r.id, kind: 'bank', state: 'needs_review', tally_words: "Tally's reply: created 8 of 39, errors 31: Ledger 'X' does not exist!", job_id: 'job-ce', changed_at: '2026-12-01T10:00:05Z'};
      PostReg.readable = true; PostReg.by[b.cid] = {at: Date.now(), got: Date.now(), key: PostReg.key(b.cid), m: new Map([[r.id, g]]), rows: [g], sg: 'ce'}; }""")
    held_ce = E("() => bankHeldIs(B().rows[0])")
    E("async () => { await bankCheckReview(); }")
    ce = E("() => ({err: B().rows[0].postError, rel: !!B().rows[0].release})")
    ok(held_ce == "" and ce["rel"] and "Tally did not take this entry because the ledger 'X' is not in Tally. Create the ledger in Tally, then press Post again." in ce["err"], "(10) 3. the posting record's counts say errors only: a refusal, released, said plainly (%s, %s)" % (held_ce, ce))
    E("() => { PostReg.by[B().cid] = null; }")
    # 5. days not readable: lines of a batch made in part are not counted as held (bankHeldFirm, as the post report)
    E("""() => { const b = B(), rs = window.__mkRows(2, 'nc-'); rs.forEach((r, i) => { r.date = '2026-09-1' + i; r.postJob = 'job-nc'; });
      rs[0].postReview = {job: 'job-nc', created: 0, n: 1, accepted: true, held: 'master', at: '2026-12-01T10:00:00Z', words: ["Ledger 'Made Up Ledger' does not exist!"]}; rs[0].postError = 'held';
      rs[1].postReview = {job: 'job-nc', created: 3, n: 5, accepted: true, held: 'part', at: '2026-12-01T10:00:00Z', words: ["Tally's reply: created 3 of 5, exceptions 2"]}; rs[1].postError = 'part';
      b.rows = rs; window.__T.noDays = true; }""")
    rc = E("async () => { await bankCheckReview(); return B().reviewCheck; }"); E("() => { window.__T.noDays = false; }")
    pg.wait_for_timeout(300)
    nc = E("() => (document.querySelector('[data-review-check=\"not-covered\"]') || {}).textContent || ''")
    ok(rc and rc.get("held") == ["nc-0"] and "1 line is held" in nc and "nc-1" in (rc.get("part") or []) and "check with Tally" in nc, "(10) 5. days not readable: held counts only lines held for certain; the part-made one said apart (%s; %s)" % (rc, nc[:300]))
    # (11) the fifth review (16-Dec-2026, DO NOT SHIP), its probe (r5/probe5)
    # 1. the second round: a check confirmed before the line was held again never frees it, and the press asks a fresh check
    # (tally_post_settle_ask), never tally_post_register_release (which releases at once on any confirmed check)
    p11 = E("""async () => { const b = B(), cid = b.cid, mkr = (p, at) => { const r = window.__mkRows(1, p)[0]; r.postJob = 'job-' + p;
        r.postReview = {job: 'job-' + p, created: 0, n: 1, accepted: true, held: 'master', at, words: ["Ledger 'X' does not exist!"]}; r.postError = 'held'; return r; };
      const old = mkr('r2-', '2026-12-12T10:00:00Z'), tz = mkr('tz-', '2026-12-10T15:30:00+05:30'), na = mkr('na-', ''), ns = mkr('nh-', '2026-12-10T10:00:00Z');
      delete ns.postReview.held; ns.postReview.words = ["Tally's reply: created 0 of 1, exceptions 1: Ledger 'X' does not exist!"];
      b.rows = [old, tz, na, ns];
      const G = (r, st, at) => ({fincom_id: r.id, entry_id: r.id, kind: 'bank', state: st, tally_words: 'x', job_id: r.postJob, changed_at: at});
      const gs = [G(old, 'released', '2026-12-12T11:00:00Z'), G(tz, 'released', '2026-12-10T10:30:00.123+00:00'), G(na, 'released', '2026-12-12T11:00:00Z'), G(ns, 'released', '2026-12-12T11:00:00Z')];
      PostReg.readable = true; PostReg.by[cid] = {at: Date.now(), got: Date.now(), key: PostReg.key(cid), m: new Map(gs.map(g => [g.fincom_id, g])), rows: gs, sg: 'p11'};
      const C = (r, asked, conf) => [r.postJob + '|' + r.id, {job_id: r.postJob, entry_id: r.id, state: 'confirmed', asked_at: asked, confirmed_at: conf, resent: false}];
      // old: confirmed on the first round (before this held reply); tz: asked and confirmed after the held reply (10:00 UTC) by
      // a few minutes in another zone; na: the held reply's time unknown; ns: an old held line with no held mark, confirmed after
      PostChecks.readable = true; PostChecks.by[cid] = {at: Date.now(), key: 'k', sig: 'p11', m: new Map([C(old, '2026-12-11T09:00:00Z', '2026-12-11T10:00:00Z'), C(tz, '2026-12-10T10:10:00Z', '2026-12-10T10:20:00+00:00'),
        C(na, '2026-12-12T09:00:00Z', '2026-12-12T10:00:00Z'), C(ns, '2026-12-11T09:00:00Z', '2026-12-11T10:00:00Z')])};
      await postRegStep(cid);
      const out = b.rows.map(r => [r.id, !r.postReview, !!r.release, bankSendWhy(r)]);
      // the press on the held line of the second round: a fresh check
      const calls = []; const rpc0 = TCloud.rpc, ask0 = window.askConfirm, toast0 = window.toast, toasts = [];
      TCloud.rpc = async (fn, a) => { calls.push([fn, a]); return fn === 'tally_post_check_confirm' ? {ok: true, state: 'confirmed', resent: false, words: 'released; it is sent again when the posting\\'s other entries are settled'} : {ok: true, state: 'waiting', asked: true}; };
      window.askConfirm = async () => ({ok: true, data: {why: 'deleted it in Tally'}}); window.toast = (m) => toasts.push(String(m));
      const x = {id: old.id, reg: gs[0], d: {no: 'R2'}};
      try { await PostReg.release(cid, x, true); await PostReg.confirmHeld(cid, x, {id: old.postJob}); } finally { TCloud.rpc = rpc0; window.askConfirm = ask0; window.toast = toast0; }
      const mk = (code, todo, action, more) => Object.assign({code, todo, action}, more || {}), job = {id: old.postJob, client_id: cid, status: 'done'};
      const reg = Object.assign({}, gs[0], {state: 'needs_review', tally_words: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'X' does not exist!", changed_at: '2026-12-12T10:00:05Z'});
      const stale = postRegStatus(reg, old, job, mk, {}, {check: {state: 'notseen', asked_at: '2026-12-11T09:00:00Z', checked_at: '2026-12-11T09:30:00Z'}});
      return {out, calls: calls.map(c => c[0]), toasts, stale: {held: !!stale.held, notSeen: !!stale.notSeen, todo: stale.todo}}; }""")
    o = {r[0]: r[1:] for r in p11["out"]}
    ok(o["r2-0"] == [False, False, "review"], "(11) 1. a check confirmed on the first round never frees the line held again (%s)" % o["r2-0"])
    ok(o["tz-0"] == [True, True, ""], "(11) 3. times compared as times (an IST held reply, a UTC check): freed (%s)" % o["tz-0"])
    ok(o["na-0"] == [False, False, "review"], "(11) 3. the held reply's time unknown: never freed (%s)" % o["na-0"])
    ok(o["nh-0"] == [True, True, ""], "(11) 4. an old held line with no held mark: freed by the two steps too (%s)" % o["nh-0"])
    ok(p11["calls"][:1] == ["tally_post_settle_ask"] and "tally_post_register_release" not in p11["calls"], "(11) 1. 'Deleted in Tally – post again' asks a fresh check, never the register's release (%s)" % p11["calls"])
    ok(any("other entries are settled" in t for t in p11["toasts"]) and not any("is sent again, once" in t for t in p11["toasts"]), "(11) 5. the confirm says the cloud's own words (%s)" % p11["toasts"])
    ok(not p11["stale"]["notSeen"] and "Deleted in Tally – post again" in p11["stale"]["todo"], "(11) 1. a 'not there' from before the held reply is not offered for the confirm (%s)" % p11["stale"])
    # 5. the cloud sends it again itself (the check's resent, the posting record queued): the Bank line is freed, says FinCom is
    # sending it now, and the page never sends it too (the posting record's guard): posted once
    p12 = E("""async () => { const b = B(), cid = b.cid, r = window.__mkRows(1, 'cs-')[0]; r.date = '2026-09-27'; r.postJob = 'job-cs';
      r.postReview = {job: 'job-cs', created: 0, n: 1, accepted: true, held: 'master', at: '2026-12-10T10:00:00Z', words: ["Ledger 'X' does not exist!"]}; r.postError = 'held'; b.rows = [r];
      window.__T.rec[r.id.replace(/[^A-Za-z0-9]/g, '')] = {job: 'job-cs', end: '0', n: 1, at: '2026-12-10T10:00:00Z'};
      const g = {fincom_id: r.id, entry_id: r.id, kind: 'bank', state: 'queued', tally_words: '', job_id: 'job-cs', changed_at: '2026-12-11T10:01:00Z', queued_at: '2026-12-11T10:01:00Z'};
      PostReg.readable = true; PostReg.by[cid] = {at: Date.now(), got: Date.now(), key: PostReg.key(cid), m: new Map([[r.id, g]]), rows: [g], sg: 'p12'};
      PostChecks.readable = true; PostChecks.by[cid] = {at: Date.now(), key: 'k', sig: 'p12', m: new Map([['job-cs|' + r.id, {job_id: 'job-cs', entry_id: r.id, state: 'confirmed', asked_at: '2026-12-11T09:00:00Z', confirmed_at: '2026-12-11T10:00:00Z', resent: true}]])};
      await postRegStep(cid); return {held: !!(r.postReview && r.postReview.held), rel: !!r.release, why: bankSendWhy(r), err: r.postError}; }""")
    n12 = E("() => window.__T.imports.length")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    sent12 = E("() => [].concat(...window.__T.imports.slice(%d))" % n12)
    # the cloud's posting puts it in Tally: the posting record says so, and the line is marked posted from it
    p12b = E("""async () => { const b = B(), cid = b.cid, r = b.rows[0], g = {fincom_id: r.id, entry_id: r.id, kind: 'bank', state: 'in_tally', source: 'reply', master_id: '7301', tally_words: '', job_id: 'job-cs', changed_at: '2026-12-11T10:05:00Z', sent_at: '2026-12-11T10:02:00Z', company: ''};
      PostReg.by[cid] = {at: Date.now(), got: Date.now(), key: PostReg.key(cid), m: new Map([[r.id, g]]), rows: [g], sg: 'p12b'}; await postRegStep(cid); return r.state; }""")
    ok(not p12["held"] and not p12["rel"] and p12["why"] == "sending" and "FinCom is sending it again now" in p12["err"], "(11) 5. the cloud sends it again itself: freed, said, not released here (%s)" % p12)
    ok(sent12 == [] and p12b in ("sent", "intally"), "(11) 5. the page never sends it too; the cloud's posting marks it posted: once (%s, %s)" % (sent12, p12b))
    E("() => { PostReg.by[B().cid] = null; PostChecks.by[B().cid] = null; }")
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
