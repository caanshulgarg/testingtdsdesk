"""python3 tests/run_bank_held_release.py - a way out for a Ready bank line Check with Tally held (bankCheckKeep, the review
of 59c8701ed / 721f3bbaa: "check in Tally", and nothing to press). Branch next-bank-held-release, 26-Dec-2026. Made-up lines
and parties only, offline (no cloud, no bridge: the posting register, FinCom's cloud and its postings are stands in the
page). Checked:
 1. a line held in cloud mode (Tally's receipt kept, the copy's read is no proof) and one the register has in Tally: under
    Didn't go through, each with "It's in Tally – mark posted" and, for an owner, "Not in Tally – release", in the line's
    drawer too
 2. It's in Tally – mark posted (staff): the line posted, its receipt kept, who and when kept, an audit note; nothing sent
    to Tally and FinCom's cloud not asked
 3. Not in Tally – release (owner): the confirm says "Only do this after looking in Tally for <date, party, amount>. If it
    is there, this will put it in Tally twice."; a reason required; released through tally_post_bank_release (the posting,
    the line, the reason); back to Ready to post with every check of Post (the register's word on it counts again); audited
 4. refused while a posting of the line is queued or being taken (FinCom's list of postings, or the register): no confirm,
    nothing asked of the cloud; a cloud refusal changes nothing here
 5. staff: no release, "Ask an owner to release it"; look-only: neither action, and neither function does anything
Screenshots (SHOTS=dir): the held line with both buttons, and the release confirm, at 390x844 and 1440x900, scale 2.
Run on the React build: TDSDESK_SITE=app/dist-test (the default)."""
import os, re, threading, functools, http.server, json
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("PORT", "8297"))
SHOTS = os.environ.get("SHOTS", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# the made-up statement, the register stand and the page's readiness of run_bank_repost.py (one source)
_src = open(os.path.join(HERE, "run_bank_repost.py")).read()
def _take(name):
    m = re.search(r'^%s = r?"""(.*?)"""' % name, _src, re.S | re.M) or re.search(r'^%s = "(.*?)"$' % name, _src, re.M)
    return m.group(1)
READY, SETUP, REG = _take("READY"), _take("SETUP"), _take("REG")
def rec(row, state, **kw):
    d = {"fincom_id": "f-" + row, "entry_id": row, "kind": "bank", "company": "", "state": state, "master_id": "3000", "id_inferred": False, "vch_type": "Receipt", "vch_no": "",
         "vch_date": "2026-04-01", "amount": 1000, "tally_words": "", "job_id": "job-9", "source": "reply", "changed_by": None, "changed_at": "2026-12-20T10:00:00Z",
         "queued_at": "2026-12-20T09:00:00Z", "sent_at": "2026-12-20T09:30:00Z", "settled_at": None}
    d.update(kw); return d

# Check with Tally in cloud mode (FinCom's copy, empty for those days): r21 keeps Tally's receipt and is held ("could not
# prove"); r1, sent by posting job-9 that ended, is in Tally by the register and held ("FinCom's record says it is in Tally")
HOLD = r"""async () => { const b = B();
  window.CloudJobs = window.CloudJobs || {}; CloudJobs.list = [{id: 'job-9', status: 'done'}, {id: 'job-1', status: 'done'}]; CloudJobs.load = async () => {};
  // r1: its posting job-9 was cleared here before (postClearedJobs), so the register's "in Tally" is not laid on it by itself
  Object.assign(b.rows.find(q => q.id === 'r1'), {postJob: 'job-9', postClearedJobs: ['job-9']});
  window.tallyVia = () => 'cloud'; window.postClearReady = async () => true; window.tallyCall = async () => ({ok: true, vouchers: []}); window.linkGuid = async () => ({guid: ''});
  window.__audit = []; window.auditEvent = (what, detail, cid) => { window.__audit.push([what, String(detail || ''), cid]); };
  window.__rpc = []; window.__rpcAnswer = {ok: true}; window.TCloud = window.TCloud || {}; TCloud.on = () => true;
  TCloud.rpc = async (fn, args) => { window.__rpc.push([fn, args]); const a = window.__rpcAnswer; if (a instanceof Error) throw a; return a; };
  window.__posted = []; const p0 = window.postBankToTally; window.postBankToTally = async ids => { window.__posted.push(ids); };
  const out = await bankCheckReview(); return {kept: (out.kept || []).map(r => r.id).sort(), r1: B().rows.find(q => q.id === 'r1').postError, r21: B().rows.find(q => q.id === 'r21').postError}; }"""
ROLE = "(role) => { S.account = role ? {me: {role, name: 'Made-up ' + role, user_id: 'u-' + role, email: role + '@example.invalid'}, members: []} : null; render(); }"
LINE = "(id) => { const r = B().rows.find(q => q.id === id); return {state: r.state, sentAt: r.sentAt || '', guid: (r.tally || {}).guid || '', release: r.release || null, marked: r.markedPosted || null, tab: bankTabOf(r), why: typeof bankSendWhy === 'function' ? bankSendWhy(r) : '?', kept: typeof bankKeptIs === 'function' ? bankKeptIs(r) : null, err: r.postError || ''}; }"
NT = "() => { S.notThrough = {page: 'bank', cid: S.coId, closed: false}; render(); }"
NTROW = """(id) => { const tr = document.querySelector('[data-nt-row="' + id + '"]'); if (!tr) return null;
  return {mark: !!tr.querySelector('[data-kept-mark]'), release: !!tr.querySelector('[data-kept-release]'), ask: /Ask an owner to release it/.test(tr.textContent), text: tr.textContent}; }"""
DRAWER = """(id) => { S.notThrough = null; const b = B(); b.filter = 'all'; b.drawer = id; render(); return new Promise(res => setTimeout(() => { const d = document.querySelector('[data-drawer-acts]');
  res(d ? {mark: !!d.querySelector('[data-drawer-act=keptmark]'), release: !!d.querySelector('[data-drawer-act=keptrelease]'), ask: /Ask an owner to release it/.test(d.textContent)} : null); }, 300)); }"""
# FinCom's cloud asked to release or mark a line (other reads the page makes by itself are not counted)
RPCN = "() => window.__rpc.filter(x => /release|mark/.test(x[0])).length"
BOX = "() => { const b = document.getElementById('confirmBox'); return b && b.style.display !== 'none' && b.innerHTML ? {text: b.textContent, err: (b.querySelector('.cbx-err') || {}).textContent || ''} : null; }"

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2000); pg.evaluate(READY); pg.wait_for_timeout(800)
    def fresh(role="owner", recs=None):
        cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
        pg.evaluate(REG, [cid, "now", recs if recs is not None else [rec("r1", "in_tally", job_id="job-9")], 0])
        h = pg.evaluate(HOLD); pg.evaluate(ROLE, role); pg.evaluate("() => { window.__toasts = []; }"); pg.wait_for_timeout(200)
        return cid, h
    def toasts(): return pg.evaluate("() => window.__toasts.join(' | ')")
    def yes(): pg.click("#confirmBox [data-cbx=yes]"); pg.wait_for_timeout(300)

    print("1. held lines: under Didn't go through, with both actions; in the drawer too")
    cid, h = fresh("owner")
    ok(h["kept"] == ["r1", "r21"] and "check in Tally" in h["r21"] and "check in Tally" in h["r1"], "Check with Tally held r1 (register) and r21 (cloud mode, receipt) (%s)" % json.dumps(h)[:200])
    r21 = pg.evaluate(LINE, "r21")
    ok(r21["kept"] is True and r21["why"] == "posted" and r21["tab"] == "gone", "r21: held, not sent by Post, under Didn't go through (%s)" % json.dumps(r21))
    pg.evaluate(NT); pg.wait_for_timeout(500)
    for id_ in ("r21", "r1"):
        x = pg.evaluate(NTROW, id_)
        ok(bool(x) and x["mark"] and x["release"], "Didn't go through: %s has It's in Tally – mark posted and Not in Tally – release (%s)" % (id_, x and x["text"][:160]))
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        pg.screenshot(path=os.path.join(SHOTS, "desktop-didnt-go-through.png"), full_page=False)
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(500)
        pg.evaluate("() => { const t = document.querySelector('[data-nt-row=\"r21\"]'); if (t) t.scrollIntoView({block: 'center'}); }"); pg.wait_for_timeout(200)
        pg.screenshot(path=os.path.join(SHOTS, "phone-didnt-go-through.png"), full_page=False)
        pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(300)
    d = pg.evaluate(DRAWER, "r21")
    ok(bool(d) and d["mark"] and d["release"], "the line's drawer: both actions (%s)" % d)
    if SHOTS:
        pg.screenshot(path=os.path.join(SHOTS, "desktop-drawer.png"), full_page=False)
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(500)
        pg.evaluate("() => { const t = document.querySelector('[data-drawer-acts]'); if (t) t.scrollIntoView({block: 'center'}); }"); pg.wait_for_timeout(200)
        pg.screenshot(path=os.path.join(SHOTS, "phone-drawer.png"), full_page=False)
        pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(300)

    print("2. It's in Tally – mark posted (staff, cloud mode)")
    cid, h = fresh("staff")
    pg.evaluate("() => { B().rows.find(q => q.id === 'r21').checking = true; bankKeptMark('r21'); }"); pg.wait_for_timeout(300)
    bx = pg.evaluate(BOX); ok(bool(bx) and "Nothing is sent to Tally" in bx["text"], "a confirm, saying nothing is sent (%s)" % (bx and bx["text"][:160]))
    pg.fill("#keptSeen", "ab"); yes()
    bx = pg.evaluate(BOX); ok(bool(bx) and bx["err"] and pg.evaluate(LINE, "r21")["kept"], "a reason under 3 characters: not marked, asked for one (%s)" % (bx and bx["err"]))
    pg.fill("#keptSeen", "Day Book, 22-Apr, receipt no. 88"); yes()
    r21 = pg.evaluate(LINE, "r21")
    ok(r21["state"] in ("sent", "intally") and r21["guid"] == "g21" and r21["sentAt"] and r21["tab"] in ("done", "old") and not r21["kept"], "posted, Tally's receipt kept, under Posted (%s)" % json.dumps(r21))
    ok(r21["state"] == "sent", "a line still marked checking: posted as sent with its voucher (checking cleared first) (%s)" % r21["state"])
    ok(bool(r21["marked"]) and r21["marked"].get("by") and r21["marked"].get("at") and "Day Book" in r21["marked"].get("why", ""), "who, when and where seen kept on the line (%s)" % r21["marked"])
    au = pg.evaluate("() => window.__audit")
    ok(any(a[0] == "bank_marked_posted" and "nothing" in a[1].lower() and "Day Book" in a[1] for a in au), "an audit note written, with the reason (%s)" % au)
    ok(pg.evaluate(RPCN) == 0 and pg.evaluate("() => window.__posted.length") == 0, "nothing sent to Tally, FinCom's cloud not asked")

    print("3. Not in Tally – release (owner)")
    cid, h = fresh("owner")
    pg.evaluate("() => { bankKeptRelease('r1'); }"); pg.wait_for_timeout(300)
    bx = pg.evaluate(BOX)
    want = pg.evaluate("() => { const r = B().rows.find(q => q.id === 'r1'); return [fmtDate(r.date), r.dec.name, money0(num(r.debit) || num(r.credit))]; }")
    ok(bool(bx) and "Only do this after looking in Tally for " in bx["text"] and all(w in bx["text"] for w in want) and "If it is there, this will put it in Tally twice." in bx["text"],
       "the confirm names the date, party and amount and says it can go in twice (%s)" % (bx and bx["text"][:260]))
    if SHOTS:
        pg.screenshot(path=os.path.join(SHOTS, "desktop-release-confirm.png"), full_page=False)
        pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(500)
        pg.screenshot(path=os.path.join(SHOTS, "phone-release-confirm.png"), full_page=False)
        pg.set_viewport_size({"width": 1440, "height": 900}); pg.wait_for_timeout(300)
    yes()
    bx = pg.evaluate(BOX); ok(bool(bx) and bx["err"] and pg.evaluate(RPCN) == 0, "no reason: not released, asked for one (%s)" % (bx and bx["err"]))
    pg.fill("#keptWhy", "Not in the ICICI Bank book for that day"); yes(); pg.wait_for_timeout(300)
    rp = pg.evaluate("() => window.__rpc")
    ok(len(rp) == 1 and rp[0][0] == "tally_post_bank_release" and rp[0][1].get("p_job") == "job-9" and rp[0][1].get("p_id") == "r1" and "ICICI" in rp[0][1].get("p_why", ""),
       "released through tally_post_bank_release: the posting, the line and the reason (%s)" % rp)
    r1 = pg.evaluate(LINE, "r1")
    ok(r1["state"] == "ready" and not r1["sentAt"] and not r1["guid"] and r1["tab"] == "ready" and not r1["kept"], "back to Ready to post (%s)" % json.dumps(r1))
    ok(bool(r1["release"]) and r1["release"].get("by") and "ICICI" in r1["release"].get("why", ""), "who, when and why kept on the line (%s)" % r1["release"])
    au = pg.evaluate("() => window.__audit")
    ok(any(a[0] == "bank_held_released" and "twice" in a[1] and "ICICI" in a[1] for a in au), "an audit note written (%s)" % au)
    pg.evaluate(REG, [cid, "now", [rec("r1", "released", job_id="job-9", source="owner", changed_at="2026-12-26T12:00:00Z")], 0]); pg.wait_for_timeout(100)
    ok(pg.evaluate(LINE, "r1")["why"] == "", "the register says released: Post sends it, with every check of a Post")
    pg.evaluate(REG, [cid, "now", [rec("r1", "queued", job_id="job-77", changed_at="2026-12-26T12:05:00Z")], 0]); pg.wait_for_timeout(100)
    ok(pg.evaluate(LINE, "r1")["why"] == "sending", "and the register's word counts again: queued in another posting -> not sent twice (%r)" % pg.evaluate(LINE, "r1")["why"])

    print("4. refused while a posting of the line is queued or being taken")
    for label, js, recs in [("its posting waiting", "() => { CloudJobs.list = [{id: 'job-9', status: 'waiting'}]; }", None),
                            ("its posting taken", "() => { CloudJobs.list = [{id: 'job-9', status: 'taken'}]; }", None),
                            ("the register: queued again", "() => {}", [rec("r1", "queued", job_id="job-9")])]:
        cid, h = fresh("owner", recs)
        if recs: pg.evaluate("() => { const r = B().rows.find(q => q.id === 'r1'); r.state = 'ready'; r.sentAt = new Date().toISOString(); r.tally = {guid: 'g1', masterId: '2001', job: 'job-9'}; }")
        pg.evaluate(js); pg.evaluate("() => { window.__toasts = []; }")
        pg.evaluate("() => { bankKeptRelease('r1'); }"); pg.wait_for_timeout(400)
        ok(pg.evaluate(BOX) is None and pg.evaluate(RPCN) == 0 and "queued or being sent" in toasts() and pg.evaluate(LINE, "r1")["kept"],
           "%s: refused, no confirm, nothing asked (%s)" % (label, toasts()[:140]))
    cid, h = fresh("owner")
    pg.evaluate("() => { window.__rpcAnswer = {ok: false, error: 'A posting of this line is queued or being sent to Tally; wait for it to finish, then look again.'}; bankKeptRelease('r21'); }"); pg.wait_for_timeout(300)
    pg.fill("#keptWhy", "looked in the Day Book"); yes(); pg.wait_for_timeout(300)
    r21 = pg.evaluate(LINE, "r21")
    ok(r21["kept"] and r21["guid"] == "g21" and not r21["release"] and "did not release" in toasts(), "the cloud refuses: nothing changed here, said (%s)" % toasts()[:160])

    print("5. who may: staff, look-only")
    cid, h = fresh("staff")
    pg.evaluate(NT); pg.wait_for_timeout(500)
    x = pg.evaluate(NTROW, "r21")
    ok(bool(x) and x["mark"] and not x["release"] and x["ask"], "staff, Didn't go through: mark posted, no release, 'Ask an owner to release it' (%s)" % (x and x["text"][:160]))
    d = pg.evaluate(DRAWER, "r21"); ok(bool(d) and d["mark"] and not d["release"] and d["ask"], "staff, the drawer: the same (%s)" % d)
    pg.evaluate("() => { window.__toasts = []; bankKeptRelease('r21'); }"); pg.wait_for_timeout(300)
    st = [pg.evaluate(BOX), pg.evaluate(RPCN)]
    ok(st[0] is None and st[1] == 0 and "Ask an owner to release it" in toasts(), "staff pressing release anyway: asked to ask an owner, nothing done (%s %s)" % (st, toasts()[:60]))
    cid, h = fresh("readonly")
    pg.evaluate(NT); pg.wait_for_timeout(500)
    x = pg.evaluate(NTROW, "r21"); ok(bool(x) and not x["mark"] and not x["release"] and not x["ask"], "look-only, Didn't go through: neither action (%s)" % (x and x["text"][:160]))
    d = pg.evaluate(DRAWER, "r21"); ok(bool(d) and not d["mark"] and not d["release"] and not d["ask"], "look-only, the drawer: neither action (%s)" % d)
    pg.evaluate("() => { bankKeptMark('r21'); bankKeptRelease('r21'); }"); pg.wait_for_timeout(300)
    st = [pg.evaluate(BOX), pg.evaluate(LINE, "r21")["kept"], pg.evaluate(RPCN)]
    ok(st[0] is None and st[1] and st[2] == 0, "look-only calling either: nothing done (%s)" % st)

    print("6. the register not read yet: release refused until it is")
    cid, h = fresh("owner")
    pg.evaluate(REG, [cid, "never", [], 0]); pg.evaluate("() => { window.__toasts = []; bankKeptRelease('r21'); }"); pg.wait_for_timeout(400)
    ok(pg.evaluate(BOX) is None and pg.evaluate(RPCN) == 0 and "hasn’t loaded yet" in toasts() and pg.evaluate(LINE, "r21")["kept"], "refused, no confirm, nothing asked (%s)" % toasts()[:120])

    print("7. a line held after Check with Tally on the cloud copy, sent again after 7 days, goes out normally")
    cid = pg.evaluate(SETUP); pg.wait_for_timeout(300)
    r = pg.evaluate("""async () => { const b = B(); window.tallyVia = () => 'cloud'; window.postClearReady = async () => true; window.tallyCall = async () => ({ok: true, vouchers: []}); window.linkGuid = async () => ({guid: ''});
      await bankCheckReview({all: true}); const r = b.rows.find(q => q.id === 'r22'); return [r.state, !!r.checkKeep]; }""")
    ok(r == ["sent", True], "the line in a Tally file is held by the check (%s)" % r)
    pg.evaluate(REG, [cid, "now", [], 0]); pg.wait_for_timeout(100)
    r = pg.evaluate("""async () => { const r = B().rows.find(q => q.id === 'r22'); r.sentAt = new Date(Date.now() - 8 * 864e5).toISOString();
      window.__posted = []; window.postBankToTally = async ids => { window.__posted.push(...ids); }; window.askConfirm = async () => ({ok: true});
      await bankFileResend('r22'); return [r.state, bankKeptIs(r), bankTabOf(r), bankSendWhy(r), window.__posted]; }""")
    ok(r == ["ready", False, "ready", "", ["r22"]], "Send again: Ready, not held, through Post (%s)" % r)
    pg.evaluate("() => { delete window.askConfirm; }")
    pg.reload(); pg.wait_for_timeout(2000); pg.evaluate(READY); pg.wait_for_timeout(800)

    print("8. a held line is read again by a later check, and freed when that check proves it gone")
    cid, h = fresh("owner")
    pg.evaluate(REG, [cid, "now", [rec("r1", "released", job_id="job-9", source="owner", changed_at="2026-12-26T12:00:00Z")], 0]); pg.wait_for_timeout(100)
    r = pg.evaluate("""async () => { const b = B(), r = b.rows.find(q => q.id === 'r1'); delete r.postJob;
      window.tallyVia = () => 'bridge'; window.linkGuid = async () => ({guid: 'COGUID'}); window.tallyCall = async () => ({ok: true, via: 'daybook', vouchers: []});
      const out = await bankCheckReview(); return [out.missing.map(x => x.id).includes('r1'), bankKeptIs(r), r.state]; }""")
    ok(r == [True, False, "ready"], "held only by its mark (no posting, no receipt): checked again, not in Tally, freed (%s)" % r)
    ok(not errs, "no page errors (%s)" % errs[:3])
    br.close()
srv.shutdown()
print("\n%s" % ("ALL OK" if not fails else "%d FAILED" % len(fails)))
raise SystemExit(1 if fails else 0)
