"""python3 run_bank_gone_repost.py - bank lines deleted in Tally post again (next-fix-gone-repost, 30-Nov-2026).
The owner: bank entries "show as posted, but after being deleted from Tally we are not able to post them again". On
staging some 300 lines FinCom posted for one client were deleted in Tally; FinCom's copy of Tally showed them deleted,
but the Bank screen kept them In Tally, and the lines of the statement uploaded again stayed "Already posted in an earlier
posting ... not sent twice" on every Post press: the earlier posting's answer was under the old line's id, so FinCom's
copy was never asked; asked, it was asked by the new id (not in that posting), and 219 hands a posting back for one entry
at a time. Made-up data only. Checked:
  1. by itself, when the Bank screen opens: every line FinCom posted whose voucher FinCom's copy has only as deleted (by
     its FinCom id, deleted after FinCom sent it; one found In Tally by its FinCom tag, whenever it was found) goes back to ready, with the copy's words, all at once; one plain toast;
     a line the copy has live, one posted again after the deletion, one with nothing in the copy, one found in Tally by
     its amount (not FinCom's posting) and one FinCom sent as an Optional voucher stay as they are; a ready line still
     held by "Already posted in an earlier posting" / "posted before from a deleted statement" gets the copy's words and
     is no longer asked about; nothing asked of Tally or of the cloud's posting functions
  2. the Post press for lines of a statement uploaded again, the earlier posting holding them under their old ids:
     FinCom's copy decides (not held for good): that posting asked ONCE for all of them by their FinCom ids
     (tally_post_copy_resend_many, migration 223); each line queued on it again, said the sales way
  3. a cloud without 223: asked one by one (219), by the FinCom ids
  4. the earlier posting refused as a whole (still being sent): each line keeps it as its red note, nothing sent
Run on the React build: TDSDESK_SITE=../app/dist-test SYNC_PORT=8962 python3 run_bank_gone_repost.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("SYNC_PORT") or 8962)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CONAME = "ZZ Test Gone Traders"
# the outside calls stubbed: FinCom Bridge (window.__post), FinCom's cloud (window.__rpc0, its copy window.__copyRows by FinCom id)
STUB = """(co) => { window.__toasts = []; const t0 = window.toast; window.toast = (m) => { window.__toasts.push(String(m)); return t0 && t0(m); };
  window.ensureTallyCompany = async () => co; window.syncLedgersFromTally = async () => true; window.checkBankBalance = async () => null;
  window.tallyVia = () => "bridge"; window.__sent = []; window.__bcalls = []; window.__rpc = []; window.__api = []; window.__copyRows = [];
  Object.assign(Bridge.st, {state: "up", version: "2.5.20", tallyUp: true, open: [{name: co, port: 9000}], allowImport: true});
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: co, port: 9000});
  Bridge.call = async (url) => { window.__bcalls.push(String(url)); return {ok: true, vouchers: []}; };
  TCloud.on = () => true; TCloud.has = () => true; TCloud.postTargetFor = () => "";
  TCloud.book = () => ({book: "bk-gone", from: "2026-04-01", to: "2026-11-30", company: co, daysAt: new Date().toISOString(), state: {seen: new Date().toISOString(), doneTo: "20261130"}});
  CloudTally.call = async () => ({ok: true, via: "cloud", vouchers: []});
  TallyProof.checkBank = async () => 0;
  Cloud.api = async (path) => { window.__api.push(path); const m = /^tally_vouchers\\?.*fincom_id=in\\.\\(([^)]*)\\)/.exec(decodeURIComponent(path));
    if (!m) return []; const want = m[1].split(",").map(s => s.replace(/"/g, "")); const noFc = /[?&]source=neq\\.fincom(&|$)/.test(path);
    return window.__copyRows.filter(v => want.includes(v.fincom_id) && !(noFc && v.source === "fincom")); };
  TCloud.rpc = async (fn, args) => { window.__rpc.push([fn, JSON.parse(JSON.stringify(args))]); return window.__rpc0(fn, args); };
  window.__rpc0 = () => ({ok: true});
  CloudPost.row = async (id) => JSON.parse(JSON.stringify((window.__rows || {})[id] || null));
  if (typeof PostReg === "object") Object.assign(PostReg, {readable: null, by: {}, busy: {}, missingAt: 0});
  Bridge.post = async (p) => { window.__sent.push(p.vouchers.map(v => v.id)); return window.__post(p); }; }"""
BANK = """async (co) => {
  const BK = "Zeta Bank", RCPT = "Sundry Receipts";
  const c = newCompany({name: "ZZ Test Gone Bank", gstin: "09AAKFZ1234C1Z5"}); c.tallyName = co; c.bankAccounts = [{id: "a1", bank: "Zeta Bank", acct: "0001", ledger: BK}];
  choiceConfirm(c, "bank:a1", BK); choiceConfirm(c, "postTo", co);
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  await openCompany(c.id); S.tab = "bank";
  window.__line = (id, fp, i, more) => Object.assign({id, fp, date: "2026-09-" + String(2 + i).padStart(2, "0"), debit: 0, credit: 2000 + 100 * i, narr: "NEFT CR MADE-UP CUSTOMER " + i,
    dec: {name: "MADE-UP CUSTOMER " + i, mode: "NEFT"}, ledger: RCPT, state: "ready", balOk: true, userSet: true}, more || {});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Zeta Bank", acct: "0001", from: "2026-09-01", to: "2026-09-30"}], cur: "s1", rows: [], rules: [], wrules: [],
    ledgers: {list: [{name: BK, group: "Bank Accounts"}, {name: RCPT, group: "Sundry Debtors"}], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  try { localStorage.setItem(wideCheckKey(), String(Date.now())); } catch (e){}
  return c.id; }"""
SENT = "2026-11-23T10:11:59.000Z"
DEL = "2026-11-27T10:20:00.000Z"
HELD = "Already posted in an earlier posting (it stays queued there until its result is marked here); not sent twice."

with sync_playwright() as p:
    br = p.chromium.launch()
    P = br.new_page(viewport={"width": 1440, "height": 900}); P.on("pageerror", lambda e: errors.append(str(e)))
    P.goto("http://localhost:%d/" % PORT); P.wait_for_timeout(2500); P.evaluate(READY); P.wait_for_timeout(800)
    P.evaluate(STUB, CONAME); cid = P.evaluate(BANK, CONAME); P.wait_for_timeout(400)

    print("1. by itself, when the Bank screen opens")
    # (next-fix-gone-sure) the copy has read September again since and is of the company the lines were posted into
    P.evaluate("""([SENT, DEL, HELD, CO]) => { const b = B(), sent = {state: "sent", sentAt: SENT, postedVia: "bridge", postByReply: true, tally: {company: CO}};
      b.rows = [window.__line("s1-1", "fp-g1", 1, sent), window.__line("s1-2", "fp-g2", 2, sent), window.__line("s1-3", "fp-g3", 3, {state: "intally", matchedAt: "2026-11-27T11:41:00.000Z", tallyHow: "posted by FinCom earlier"}),
        window.__line("s1-4", "fp-g4", 4, Object.assign({}, sent, {sentAt: "2026-11-28T09:00:00.000Z"})), window.__line("s1-5", "fp-g5", 5, sent),
        window.__line("s1-6", "fp-g6", 6, {postError: HELD, goneSent: {at: SENT, ok: true}}), window.__line("s1-7", "fp-g7", 7, {state: "intally", matchedAt: SENT, tallyHow: "same amount and date"}),
        window.__line("s1-8", "fp-g8", 8, Object.assign({}, sent, {sentOptional: true})), window.__line("s1-9", "fp-g9", 9, sent)];
      b.postedTags[fpHash("fp-g3")] = SENT; b.postedTags[fpHash("fp-g7")] = "tally:" + SENT;
      const row = (fp, del) => ({fincom_id: fpHash(fp), deleted_at: del || null});
      window.__copyRows = [row("fp-g1", DEL), row("fp-g2"), row("fp-g3", DEL), row("fp-g4", DEL), row("fp-g6", DEL), row("fp-g7", DEL), row("fp-g8", DEL),
        Object.assign(row("fp-g9", DEL), {source: "fincom"})];     // migration 251: FinCom's own row of an accepted entry, retired: no proof of a delete in Tally
      if (typeof BankCopyGone === "object") BankCopyGone.at = {}; window.__toasts = []; window.__rpc = []; window.__api = []; S.tab = "bank"; render(); }""", [SENT, DEL, HELD, CONAME])
    P.wait_for_timeout(1500)
    R = P.evaluate("() => Object.fromEntries(B().rows.map(r => [r.id, {st: r.state, err: r.postError || '', gone: !!r.goneSent, sent: r.sentAt || ''}]))")
    ok(R["s1-1"]["st"] == "ready" and R["s1-3"]["st"] == "ready" and "Deleted in Tally" in R["s1-1"]["err"] and "Deleted in Tally" in R["s1-3"]["err"] and not R["s1-1"]["sent"],
       "a sent line and an In Tally line FinCom posted, deleted in FinCom's copy: ready to post, with the copy's words (%s, %s)" % (R["s1-1"], R["s1-3"]))
    ok([R[k]["st"] for k in ("s1-2", "s1-4", "s1-5", "s1-7", "s1-8")] == ["sent", "sent", "sent", "intally", "sent"],
       "live in the copy, posted again after the deletion, nothing in the copy, found by its amount, sent as Optional: as they were (%s)" % [R[k]["st"] for k in ("s1-2", "s1-4", "s1-5", "s1-7", "s1-8")])
    ok(R["s1-9"]["st"] == "sent" and not R["s1-9"]["err"], "(251) only FinCom's own row of it, retired: not deleted in Tally, nothing to post again (%s)" % R["s1-9"])
    ok(R["s1-6"]["st"] == "ready" and "Deleted in Tally" in R["s1-6"]["err"] and not R["s1-6"]["gone"], "a ready line held by an earlier posting: the copy's words, not asked about again (%s)" % R["s1-6"])
    t = [x for x in P.evaluate("() => window.__toasts") if "deleted in Tally" in x]
    ok(t == ["2 bank lines were deleted in Tally: they are ready to post again."], "one plain toast (%s)" % t)
    ok(P.evaluate("() => window.__rpc.length") == 0 and P.evaluate("() => window.__bcalls.filter(u => u !== '/wake')") == [] and any(a.startswith("tally_vouchers?") and "deleted_at" in a for a in P.evaluate("() => window.__api")),
       "FinCom's copy was read; nothing asked of Tally, no cloud function called (%s)" % [[a[:40] for a in P.evaluate("() => window.__api")], [f for f, _ in P.evaluate("() => window.__rpc")], P.evaluate("() => window.__bcalls")])
    ok(P.evaluate("() => (B().postedTags || {})[fpHash('fp-g3')] === undefined"), "the line's own posted mark is cleared, so the Post press does not take it as In Tally again")

    print("2. the Post press: lines of a statement uploaded again, an earlier posting holding them under their old ids")
    out = P.evaluate("""async () => { const b = B(); b.rows = [0, 1, 2].map(i => window.__line("s2-" + i, "fp-re-" + i, i, {postError: "Deleted in Tally (FinCom's copy of Tally): ready to post again."})); b.postedTags = {}; b.postReport = null;
      window.__rows = {"j-old-gone": {id: "j-old-gone", status: "done", n: 3, done: 3, company: "ZZ Test Gone Traders", results: [0, 1, 2].map(i => ({id: "s1-" + (10 + i), ok: true, kind: "voucher", byReply: true, verified: false, sentAt: "2026-11-23T15:41:59+05:30"}))}};
      window.__rpc0 = (fn, a) => fn === "tally_post_enqueue" ? {ok: false, none: true, company: "ZZ Test Gone Traders", dupes: a.p_payload.vouchers.map(v => ({id: v.id, job: "j-old-gone", status: "done"}))}
        : fn === "tally_post_copy_resend_many" ? {ok: true, job: a.p_job, resent: true, n: a.p_ids.length, items: a.p_ids.map(id => ({id, state: "deleted", released: true, resent: true}))}
        : fn === "tally_post_copy_resend" ? {ok: false, state: "busy", error: "That posting is still being sent or settled; nothing was changed."} : {ok: true};
      window.__post = (pl) => CloudPost.run(b.cid, pl); window.__rpc = []; window.__toasts = []; window.__sent = [];
      await postBankToTally();
      return {rows: b.rows.map(r => ({st: r.state, job: r.postJob || "", err: r.postError || ""})), fids: [0, 1, 2].map(i => fpHash("fp-re-" + i)), rpc: window.__rpc, t: window.__toasts.slice(-1)[0] || ""}; }""")
    many = [a for f, a in out["rpc"] if f == "tally_post_copy_resend_many"]; one = [a for f, a in out["rpc"] if f == "tally_post_copy_resend"]
    ok(len(many) == 1 and many[0]["p_job"] == "j-old-gone" and sorted(many[0]["p_ids"]) == sorted(out["fids"]) and not one, "that posting asked once, for all three, by their FinCom ids (%s)" % [f for f, _ in out["rpc"]])
    ok(all(r["st"] == "ready" and r["job"] == "j-old-gone" and "deleted in Tally: sent again" in r["err"] for r in out["rows"]), "each line queued on it again, said so (%s)" % out["rows"][0])
    ok("3 bank lines were posted before by FinCom and are not in the books: sent again" in out["t"] and HELD not in out["t"], "the toast the sales way (%s)" % out["t"])

    print("3. a cloud without 223: one by one (219), by the FinCom ids")
    out = P.evaluate("""async () => { const b = B(); b.rows = [0, 1].map(i => window.__line("s3-" + i, "fp-re3-" + i, i)); b.postedTags = {};
      window.__rpc0 = (fn, a) => { if (fn === "tally_post_enqueue") return {ok: false, none: true, dupes: a.p_payload.vouchers.map(v => ({id: v.id, job: "j-old-gone", status: "done"}))};
        if (fn === "tally_post_copy_resend_many") throw new Error("Could not find the function public.tally_post_copy_resend_many(p_ids, p_job) in the schema cache");
        if (fn === "tally_post_copy_resend") return {ok: true, state: "deleted", released: true, resent: true}; return {ok: true}; };
      window.__rpc = []; await postBankToTally();
      return {rows: b.rows.map(r => ({st: r.state, job: r.postJob || ""})), fids: [0, 1].map(i => fpHash("fp-re3-" + i)), rpc: window.__rpc}; }""")
    one = [a["p_id"] for f, a in out["rpc"] if f == "tally_post_copy_resend"]
    ok(sorted(one) == sorted(out["fids"]) and all(r["job"] == "j-old-gone" for r in out["rows"]), "asked one by one, by FinCom id, each queued again (%s)" % one)

    print("4. the earlier posting refused as a whole: each line keeps its words, nothing sent")
    out = P.evaluate("""async () => { const b = B(); b.rows = [0, 1].map(i => window.__line("s4-" + i, "fp-re4-" + i, i)); b.postedTags = {};
      window.__rpc0 = (fn, a) => fn === "tally_post_enqueue" ? {ok: false, none: true, dupes: a.p_payload.vouchers.map(v => ({id: v.id, job: "j-old-gone", status: "done"}))}
        : fn === "tally_post_copy_resend_many" ? {ok: false, state: "busy", job: a.p_job, error: "That posting is still being sent or settled; nothing was changed."} : {ok: true};
      window.__rpc = []; await postBankToTally();
      return {rows: b.rows.map(r => ({st: r.state, job: r.postJob || "", err: r.postError || ""})), n: window.__rpc.filter(x => x[0] === "tally_post_copy_resend").length}; }""")
    ok(all(r["st"] == "ready" and not r["job"] and "still being sent" in r["err"] for r in out["rows"]) and out["n"] == 0, "each keeps that posting's words, not queued, not asked again one by one (%s)" % out["rows"][0])
    ok(P.evaluate("() => window.__bcalls.filter(u => /^\\/(vouchers|ledgerlines|tags|daybook)/.test(u))") == [], "nothing read from Tally")
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
