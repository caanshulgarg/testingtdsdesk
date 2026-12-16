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
     it stays a refusal.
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
HELD = "Tally is holding this entry in its Import Exceptions. Create the missing ledger in Tally and accept it there; FinCom will not send it again."
SETUP = r"""async (G) => {
  const BANK = "Zeta Bank", RCPT = "Sundry Receipts", PAY = "Sundry Payments";
  const c = newCompany({name: G, gstin: "09AAKFZ1234C1Z5"}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BANK}];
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
        if (a && ![].concat(body.released || []).includes(v.id)){ results.push({id: v.id, kind: "voucher", ok: false, alreadySent: true, refused: true, sent: true, state: "failed", sentOn: a.at, vchId: "", sentJob: a.job, batchN: a.n, batchEnd: a.end,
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

    # (0)
    cs = E("""() => { const B0 = {ok: false, needsReview: true, accepted: true, created: 0, altered: 0, errors: 0, ignored: 0, batchN: 1};
      const w = (o) => Object.assign({}, B0, o), f = typeof bankParkedHeld === 'function' ? bankParkedHeld : () => null;
      const shapes = {parkedGiven: w({parked: true, exceptions: 1, numberGiven: true, message: "Tally's reply: created 0 of 1, exceptions 1"}),
        ledger: w({exceptions: 1, lineError: ["Ledger 'Made Up Ledger' does not exist!"], message: "Tally's reply: created 0 of 1, exceptions 1"}),
        master: w({exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"}),
        partExc: w({created: 1, batchN: 2, exceptions: 1, message: "Tally's reply: created 1 of 2, exceptions 1"})};
      const not = {partErr: w({created: 1, batchN: 2, errors: 1, lineError: ["Voucher Number '7' already exists!"]}), unknown: {ok: false, outcomeUnknown: true, needsReview: true},
        none: {ok: false, needsReview: true, accepted: false, created: 0, altered: 0, errors: 1, exceptions: 0, lineError: ["Could not set 'SVCurrentCompany' to 'X'"]}};
      const o = {}; for (const k in shapes) o[k] = [f(shapes[k]), bankInReview(shapes[k])]; for (const k in not) o["not_" + k] = [f(not[k])]; return o; }""")
    ok(all(cs[k] == [True, True] for k in ("parkedGiven", "ledger", "master", "partExc")), "(0) the held shapes: held in Import Exceptions and in review (%s)" % cs)
    ok(all(cs[k] == [False] for k in ("not_partErr", "not_unknown", "not_none")), "(0) errors only, no answer, refused whole: not held (%s)" % cs)

    # (1) Post 5 lines: requests 1-3 one line each, request 4 two lines of which Tally made one
    E("""() => { const T = window.__T; T.plan = [
      {n: 1, made: 0, x: {exceptions: 1, lineError: ["Ledger 'Made Up Ledger' does not exist!"], message: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Made Up Ledger' does not exist!"}},
      {n: 1, made: 0, x: {exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"}},
      {n: 1, made: 0, x: {exceptions: 1, parked: true, numberGiven: true, vchNumber: "R-17", message: "Tally's reply: created 0 of 1, exceptions 1"}},
      {n: 2, made: 1, x: {exceptions: 1, message: "Tally's reply: created 1 of 2, exceptions 1"}}]; }""")
    E("() => postBankToTally()"); pg.wait_for_timeout(1500)
    R = rows()
    n0 = E("() => window.__T.imports.length")
    ok(n0 == 4 and all(r["st"] == "ready" and r["rev"] and r["held"] for r in R), "(1) all 5 lines in review, held (%s)" % R)
    ok(all(HELD in r["err"] and "Press Check with Tally" not in r["err"] for r in R), "(1) the held sentence, never 'Press Check with Tally' (%s)" % R[0]["err"])
    ok("Made Up Ledger" in R[0]["err"] and "Referenced master" in R[1]["err"], "(1) Tally's own words kept (%s | %s)" % (R[0]["err"][:90], R[1]["err"][:90]))
    ok(all(r["why"] == "review" for r in R), "(1) none sendable (%s)" % [r["why"] for r in R])

    # (2) Check with Tally: the made one of the batch of 2 is found; the four held are not, and are never released
    out = E("async () => { const o = await bankCheckReview(); return {found: o.found.map(r => r.id), missing: o.missing.map(r => r.id), rc: B().reviewCheck}; }")
    R = rows()
    ok(out["found"] == ["h-3"] and out["missing"] == [], "(2) found the one Tally made; none listed missing (%s)" % {k: out[k] for k in ("found", "missing")})
    held = [r for r in R if r["id"] != "h-3"]
    ok(all(r["held"] and not r["rel"] and r["why"] == "review" and HELD in r["err"] for r in held), "(2) the 4 held: not released, words kept, not sendable (%s)" % held)
    E("() => postBankToTally()"); pg.wait_for_timeout(1200)
    ok(E("() => window.__T.imports.length") == n0, "(2) Post to Tally again sends nothing (%d requests)" % E("() => window.__T.imports.length"))
    # the days cannot be read: "Post them again" releases none of the held
    E("() => { window.__T.noDays = true; }")
    rc = E("async () => { await bankCheckReview(); return B().reviewCheck; }")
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
      return {exc: a ? (a.refused || '') + '|' + (a.held ? 'held' : '') : null, err: b ? (b.refused || '') + '|' + (b.held ? 'held' : '') : null}; }""")
    ok(sp["exc"] is not None and "refused" not in sp["exc"] and "held" in sp["exc"], "(4) a missing ledger with exceptions counted: held, not 'Tally refused this line' (%s)" % sp)
    ok(sp["err"] and "held" not in sp["err"] and "Tally refused this line" in sp["err"], "(4) with errors only: still a refusal (%s)" % sp)
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
