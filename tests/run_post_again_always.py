"""python3 run_post_again_always.py - "Not in Tally? Post again" always sends on a person's press (next-fix-cloud3, migration
229). Until now the button asked FinCom's cloud to decide by its copy of Tally (219's tally_post_copy_resend), and when the
copy still showed the entry posted, had nothing of it, or was not up to date ("there", "none", "unsure"), nothing was sent
though a person had looked in Tally. Now the page then asks 229's tally_post_person_resend (219's checks without its
decision) and says one plain line: "FinCom's copy of Tally still shows this posted on 05-Dec. Posting it again." ("Not found
in FinCom's copy of Tally. Posting it again." when the copy has nothing). Live in the copy and sent without FinCom's REMOTEID,
229 answers there_ask: "FinCom's copy of Tally shows this posted on 05-Dec as voucher 123. Post it again anyway?" with Post
again (p_force) and Keep it (src/js/96-not-in-tally.js NotInTally.again). Made-up data only; FinCom's cloud stubbed. Checked:
  1. there / none / unsure from 219: 229 asked for the posting that holds it; the bill sent again (its posted mark undone);
     the line with the copy's day, else the day FinCom posted it (India time)
  2. 'busy' from 219: 229 never asked, today's words; 229 answering busy, or a cloud without 229: today's behaviour
  3. a client posting Optional vouchers by its setting: nothing asked, as today
  4. the automatic flows (the Post press: postEarlier, 219 and 223) never ask 229
  5. nothing asked of Tally or FinCom Bridge
Run on the React build: TDSDESK_SITE=../app/dist-test SYNC_PORT=8968 python3 run_post_again_always.py"""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "app", "dist-test"))
PORT = int(os.environ.get("SYNC_PORT") or 8968)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
CO = "ZZ Test Again Traders"
LINES = {"there": "FinCom's copy of Tally still shows this posted on 05-Dec. Posting it again.", "none": "Not found in FinCom's copy of Tally. Posting it again.",
         "unsure": "FinCom's copy of Tally shows it deleted in Tally. Posting it again."}
# FinCom's cloud: 219 answers window.__copy, 229 window.__person (a function, or "missing": no such function), every call kept
STUB = """(co) => { window.__toasts = []; const t0 = window.toast; window.toast = (m, o) => { window.__toasts.push(String(m)); return t0 && t0(m, o); };
  window.__rpc = []; window.__bcalls = []; window.__ids = [];
  Bridge.on = () => true; Bridge.up = () => false; Bridge.call = async (url) => { window.__bcalls.push(String(url)); throw {message: "not stubbed"}; };
  window.ensureTallyCompany = async () => co; window.syncLedgersFromTally = async () => true; window.postReconcile = () => 0; window.autoPostTo = async () => {};
  TCloud.on = () => true; TCloud.has = () => true; TCloud.postTargetFor = () => "";
  TCloud.rpc = async (fn, args) => { window.__rpc.push([fn, args]);
    if (fn === "tally_post_copy_resend") return window.__copy(args);
    if (fn === "tally_post_copy_resend_many") return {ok: true, items: args.p_ids.map(id => Object.assign({id}, window.__copy({p_job: args.p_job, p_id: id})))};
    if (fn === "tally_post_person_resend") { if (window.__person === "missing") throw new Error("Could not find the function public.tally_post_person_resend(p_id, p_job) in the schema cache"); return window.__person(args); }
    return {ok: true}; };
  Cloud.api = async (path) => /^tally_post_ids/.test(path) ? window.__ids : []; }"""
NEWCO = """async (co) => {
  const c = newCompany({name: "ZZ Test Again", gstin: "09AANFZ3202D1ZR"}); c.tallyName = co;
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  choiceConfirm(c, "postTo", co);
  await openCompany(c.id); refreshStats(c.id); await window.loadPart("notintally"); return c.id; }"""
BILL = """(id) => { const e = {id, status: "approved", exportedAt: "2026-12-04T20:00:00.000Z", postByReply: true, postedVia: "bridge", x: {invoiceNo: "ZA/" + id, invoiceDate: "2026-12-05", total: 500}, snapshot: {lines: []}};
  D().entries[e.id] = e; window.__ids = [{job_id: "j-" + id}]; window.__rpc = []; window.__toasts = []; return e.id; }"""
PRESS = "async (id) => { await billNotInTally(id); return {exp: D().entries[id].exportedAt || null, undo: (D().entries[id].postUndo || {}).why || '', toast: window.__toasts.slice(-1)[0] || '', rpc: window.__rpc.map(x => x[0])}; }"
COPY = {"there": """(a) => ({ok: false, state: "there", job: a.p_job, id: a.p_id, vtype: "Purchase", vno: "ZA/9", day: "2026-11-30", error: "FinCom's copy of Tally has it as a regular entry; nothing was sent."})""",
        "none": """(a) => ({ok: false, state: "none", job: a.p_job, id: a.p_id, error: "FinCom's copy of Tally has no entry carrying this FinCom id, so it cannot tell whether it is in Tally. Nothing was sent."})""",
        "unsure": """(a) => ({ok: false, state: "unsure", copy: "deleted", job: a.p_job, id: a.p_id, error: "FinCom's copy of Tally is not up to date for this company, so it cannot tell whether this entry is still in Tally. Nothing was sent."})""",
        "busy": """(a) => ({ok: false, state: "busy", job: a.p_job, error: "That posting is still being sent or settled; nothing was changed."})"""}
SENT = {"there": """(a) => ({ok: true, state: "resent", job: a.p_job, id: a.p_id, released: true, resent: true, copy: "there", vtype: "Purchase", vno: "ZA/9", day: "2026-12-05", posted_at: "2026-11-01T05:00:00+00:00"})""",
        "none": """(a) => ({ok: true, state: "resent", job: a.p_job, id: a.p_id, released: true, resent: true, copy: "none", day: null, posted_at: "2026-12-04T20:00:00+00:00"})""",
        "unsure": """(a) => ({ok: true, state: "resent", job: a.p_job, id: a.p_id, released: true, resent: true, copy: "deleted", day: null, posted_at: "2026-12-05T06:00:00+00:00"})"""}

with sync_playwright() as p:
    br = p.chromium.launch()
    A = br.new_page(viewport={"width": 1280, "height": 900}); A.on("pageerror", lambda e: errors.append(str(e)))
    A.goto("http://localhost:%d/" % PORT); A.wait_for_timeout(2500); A.evaluate(READY); A.wait_for_timeout(600)
    A.evaluate(STUB, CO)
    cid = A.evaluate(NEWCO, CO); A.wait_for_timeout(800)

    print("1. the copy says there / none / unsure: sent all the same, one plain line")
    for k in ("there", "none", "unsure"):
        bid = A.evaluate(BILL, "b-" + k)
        A.evaluate("([c, s]) => { window.__copy = eval(c); window.__person = eval(s); }", [COPY[k], SENT[k]])
        r = A.evaluate(PRESS, bid)
        pr = [a for f, a in A.evaluate("() => window.__rpc") if f == "tally_post_person_resend"]
        ok(r["rpc"] == ["tally_post_copy_resend", "tally_post_person_resend"] and pr == [{"p_job": "j-" + bid, "p_id": bid}], "%s: 219 asked, then 229 for the posting that holds it (%s)" % (k, r["rpc"]))
        ok(r["exp"] is None and r["undo"] == LINES[k], "%s: the bill sent again, its posted mark undone with the line (%s)" % (k, r["undo"]))
        ok(r["toast"].endswith(": " + LINES[k]), "%s: said in one plain line (%s)" % (k, r["toast"]))

    print("1b. live in the copy, sent without FinCom's REMOTEID (229: there_ask): asked, sent only on Post again")
    ASK = """(a) => a.p_force === true ? ({ok: true, state: "resent", job: a.p_job, id: a.p_id, released: true, resent: true, copy: "there", vtype: "Purchase", vno: "123", day: "2026-12-05"})
                                : ({ok: false, state: "there_ask", job: a.p_job, id: a.p_id, copy: "there", vtype: "Purchase", vno: "123", day: "2026-12-05", posted_at: "2026-12-05T06:00:00+00:00"})"""
    QUESTION = "FinCom's copy of Tally shows this posted on 05-Dec as voucher 123. Post it again anyway?"
    for keep in (True, False):
        bid = A.evaluate(BILL, "b-ask-%s" % keep)
        A.evaluate("([c, s]) => { window.__copy = eval(c); window.__person = eval(s); }", [COPY["there"], ASK])
        r = A.evaluate(PRESS, bid)
        tt = A.locator("#toast").inner_text() if A.locator("#toast").count() else ""
        ok(r["exp"] == "2026-12-04T20:00:00.000Z" and r["toast"].endswith(": " + QUESTION), "asked in one plain question, nothing sent yet (%s)" % r["toast"])
        ok(A.locator("#toast [data-toast-act]").all_inner_texts() == ["Post again", "Keep it"], "two buttons: Post again, Keep it (%s)" % A.locator("#toast [data-toast-act]").all_inner_texts())
        A.locator("#toast [data-toast-act='%s']" % ("Keep it" if keep else "Post again")).click(); A.wait_for_timeout(600)
        pr = [a for f, a in A.evaluate("() => window.__rpc") if f == "tally_post_person_resend"]
        st = A.evaluate("(id) => ({exp: D().entries[id].exportedAt || null, toast: window.__toasts.slice(-1)[0] || ''})", bid)
        if keep:
            ok(pr == [{"p_job": "j-" + bid, "p_id": bid}] and st["exp"] == "2026-12-04T20:00:00.000Z", "Keep it: nothing more asked, nothing sent (%s)" % pr)
        else:
            ok(pr == [{"p_job": "j-" + bid, "p_id": bid}, {"p_job": "j-" + bid, "p_id": bid, "p_force": True}], "Post again: asked again with p_force true (%s)" % pr)
            ok(st["exp"] is None and st["toast"].endswith(": " + LINES["there"]), "sent, said in the line (%s)" % st)

    print("2. busy, or 229 refusing or missing: today's behaviour")
    bid = A.evaluate(BILL, "b-busy"); A.evaluate("(c) => { window.__copy = eval(c); window.__person = () => ({ok: true, resent: true, day: '2026-12-05'}); }", COPY["busy"])
    r = A.evaluate(PRESS, bid)
    ok(r["rpc"] == ["tally_post_copy_resend"] and r["exp"] == "2026-12-04T20:00:00.000Z" and "still being sent" in r["toast"], "219 busy: 229 never asked, nothing changes, today's words (%s)" % r)
    bid = A.evaluate(BILL, "b-busy2"); A.evaluate("(c) => { window.__copy = eval(c); window.__person = (a) => ({ok: false, state: 'busy', job: a.p_job, error: 'That posting is still being sent or settled; nothing was changed.'}); }", COPY["there"])
    r = A.evaluate(PRESS, bid)
    ok(r["rpc"] == ["tally_post_copy_resend", "tally_post_person_resend"] and r["exp"] == "2026-12-04T20:00:00.000Z" and "posted before by FinCom; nothing was sent" in r["toast"], "229 busy: nothing changes, today's words (%s)" % r["toast"])
    bid = A.evaluate(BILL, "b-old"); A.evaluate("(c) => { window.__copy = eval(c); window.__person = 'missing'; }", COPY["none"])
    r = A.evaluate(PRESS, bid)
    ok(r["exp"] == "2026-12-04T20:00:00.000Z" and "can't tell if it is still there. Nothing was sent." in r["toast"], "a cloud without 229: today's behaviour (%s)" % r["toast"])

    print("3. a client posting Optional vouchers by its setting")
    A.evaluate("() => { CO().createOptional = true; }")
    bid = A.evaluate(BILL, "b-opt"); A.evaluate("([c, s]) => { window.__copy = eval(c); window.__person = eval(s); }", [COPY["there"], SENT["there"]])
    r = A.evaluate(PRESS, bid)
    ok(r["rpc"] == [] and r["exp"] == "2026-12-04T20:00:00.000Z" and "Optional voucher in Tally is the posting itself" in r["toast"], "nothing asked, as today (%s)" % r["toast"])
    A.evaluate("() => { CO().createOptional = false; }")

    print("4. the automatic flows never ask 229")
    out = A.evaluate("""async ([c]) => { window.__rpc = []; window.__copy = eval(c); window.__person = () => ({ok: true, resent: true});
      const old = {ok: true, byReply: true, verified: false, sentAt: "2026-11-18T11:23:12+05:30", kind: "voucher"};
      const e1 = {id: "b-auto-1", status: "approved", x: {invoiceNo: "ZA/1", invoiceDate: "2026-11-12", total: 600, vendorName: "Made-up Vendor"}, snapshot: {lines: []}},
            e2 = {id: "b-auto-2", status: "approved", x: {invoiceNo: "ZA/2", invoiceDate: "2026-11-12", total: 700, vendorName: "Made-up Vendor"}, snapshot: {lines: []}},
            e3 = {id: "b-auto-3", status: "approved", x: {invoiceNo: "ZA/3", invoiceDate: "2026-11-12", total: 800, vendorName: "Made-up Vendor"}, snapshot: {lines: []}};
      [e1, e2, e3].forEach(e => { D().entries[e.id] = e; });
      await postEarlier("bill", CO(), [[e1, Object.assign({id: e1.id, earlier: "j-a1"}, old)], [e2, Object.assign({id: e2.id, earlier: "j-a1"}, old)], [e3, Object.assign({id: e3.id, earlier: "j-a2"}, old)]], "ZZ Test Again Traders");
      await NotInTally.resend("j-a3", "b-auto-4", "bill", "");
      return window.__rpc.map(x => x[0]); }""", [COPY["there"]])
    ok("tally_post_person_resend" not in out and "tally_post_copy_resend_many" in out and "tally_post_copy_resend" in out, "the Post press (postEarlier: 223, 219) and NotInTally.resend: 229 never asked (%s)" % out)

    print("5. nothing asked of Tally or FinCom Bridge")
    ok(A.evaluate("() => window.__bcalls") == [], "no call to the bridge (%s)" % A.evaluate("() => window.__bcalls"))
    ok(not errors, "no page errors (%s)" % errors[:3])
    br.close()
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
