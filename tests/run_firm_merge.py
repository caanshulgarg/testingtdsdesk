"""python3 run_firm_merge.py - firm merge (next-fix-firmmerge, migration 233): two people save the firm's settings or the
same client's setup at the same moment, on two computers (two browsers), with a stand-in for FinCom's cloud (REST,
record_merge as server/security/migration-233-firm-merge.sql has it, record_merge_log, the Realtime socket, its changes
reaching the other computer a second late, as on a slow office line). Before: the firm record went whole, and the later
save put back everything the other had changed (one person's change lost, on both computers, without a word).
  1. the firm's settings, different settings on A and B at once: both kept, on the server and on both computers; each
     save sent only what it changed (no whole record)
  2. the same setting on A and then on B: B's (the later) kept everywhere; A is told plainly that its value was replaced,
     by whom, and what both values were; B is told it replaced A's
  3. a client's setup, different settings at once: both kept; the same setting: the later kept, the earlier told
  4. record_merge not on the server yet (an older database, PGRST202): the old save, as before; nothing breaks
  5. record_merge there but raising an error of its own: tried once more; still failing: kept on this computer, said,
     sent to Sentry, never the whole record; an answer it cannot use after it merged: read back, not sent again
Made-up firm and clients only. Must fail on the build before next-fix-firmmerge (sections 1-3).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_firm_merge.py"""
import os, re, json, time, threading, functools, http.server, datetime, copy
from urllib.parse import urlparse, parse_qs, unquote
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
H = functools.partial(Quiet, directory=os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test")))
PORT = int(os.environ.get("FM_PORT") or 8233)
srv = http.server.ThreadingHTTPServer(("localhost", PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
STAGE = "https://qbocskaiewaxqcvaunzc.supabase.co"
FIRM = "f0000000-0000-0000-0000-000000000233"; CID = "zzfm1"
USERS = {"tA": ("u-asha", "Asha"), "tB": ("u-rahul", "Rahul")}
LAG = 1.2            # seconds a change takes to reach the other computer (Realtime on a slow line)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
_t = [0.0]
def now():
    t = max(time.time(), _t[0] + 0.001); _t[0] = t
    return datetime.datetime.fromtimestamp(t, datetime.timezone.utc).isoformat()

# ---------- the merge rule (app/src/lib/recordMerge.js, public.record_merge_val), for the stand-in
M = object()
def stable(v): return json.dumps(v, sort_keys=True, separators=(",", ":"))
def same(a, b): return (a is M and b is M) or (a is not M and b is not M and stable(a) == stable(b))
def isobj(v): return isinstance(v, dict)
def objlist(v): return isinstance(v, list) and all(isinstance(x, dict) for x in v)
def ikey(x): return "i:" + str(x["id"]) if isinstance(x.get("id"), (str, int, float)) and not isinstance(x.get("id"), bool) else "v:" + stable(x)
def g(o, k): return o[k] if isinstance(o, dict) and k in o else M
def merge_val(b, c, n, path, out, depth=1):
    if same(n, b): return c
    if same(c, b) or same(c, n): return n
    if depth < 6 and isobj(c) and isobj(n) and (b is M or isobj(b)):
        bb = b if isobj(b) else {}; r = {}
        for k in list(c) + [k for k in n if k not in c]:
            v = merge_val(g(bb, k), g(c, k), g(n, k), path + "." + k, out, depth + 1)
            if v is not M: r[k] = v
        return r
    if depth < 6 and objlist(c) and objlist(n) and (b is M or objlist(b)):
        bl = b if b is not M else []
        mb, mc, mn = ({ikey(x): x for x in a} for a in (bl, c, n))
        if len(mb) == len(bl) and len(mc) == len(c) and len(mn) == len(n):
            r = []
            pk = lambda k: path + "[" + (k[2:] if k.startswith("i:") else "*") + "]"
            for x in c:
                k = ikey(x)
                if k in mn:
                    v = merge_val(mb.get(k, M), x, mn[k], pk(k), out, depth + 1)
                    if v is not M: r.append(v)
                elif k in mb:
                    if not same(x, mb[k]): out.append({"path": pk(k), "theirs": x, "mine": None, "base": mb[k]})
                else: r.append(x)
            for x in n:
                k = ikey(x)
                if k in mc: continue
                if k in mb:
                    if not same(x, mb[k]): out.append({"path": pk(k), "theirs": None, "mine": x, "base": mb[k]}); r.append(x)
                else: r.append(x)
            return r
    out.append({"path": path, "theirs": None if c is M else c, "mine": None if n is M else n, "base": None if b is M else b})
    return n

# ---------- the stand-in database
DB = {"records": {}, "clients": {}, "log": [], "rpc": [], "upserts": [], "no_rpc": False, "fail": 0, "garble": False}
PENDING = []         # [due, msg]: Realtime changes on their way
SOCKS = []
def broadcast(table, rec):
    msg = json.dumps({"topic": "realtime:fincom-" + FIRM, "event": "postgres_changes", "ref": None,
                      "payload": {"ids": [1], "data": {"schema": "public", "table": table, "type": "UPDATE", "commit_timestamp": now(), "errors": None, "record": rec}}})
    PENDING.append([time.time() + LAG, msg])
def flush():
    due = [p for p in PENDING if p[0] <= time.time()]
    for p in due:
        PENDING.remove(p)
        for s in list(SOCKS):
            try: s.send(p[1])
            except Exception: SOCKS.remove(s)
def uid_of(req): return USERS.get((req.headers.get("authorization") or "").replace("Bearer ", ""), ("", ""))[0]
def stamp(rec, old, uid, origin):
    od, nd = (old or {}).get("data") or {}, rec.get("data") or {}
    if old and od == nd and old.get("deleted") == rec.get("deleted"): rec["version"], rec["merge_meta"] = old.get("version", 0), old.get("merge_meta"); return
    rec["version"] = (old or {}).get("version", -1) + 1
    meta = dict((old or {}).get("merge_meta") or {})
    for k in set(od) | set(nd):
        if stable(od.get(k)) != stable(nd.get(k)) or (k in od) != (k in nd): meta[k] = {"v": rec["version"], "u": uid, "o": origin}
    rec["merge_meta"] = meta
def key_of(table, x): return (x.get("kind", "client"), x.get("client_id", "") if table == "records" else x["id"], x["id"])
def route(r):
    flush()
    req = r.request; u = urlparse(req.url); path = u.path; q = parse_qs(u.query)
    j = lambda o, code=200: r.fulfill(status=code, content_type="application/json", body=json.dumps(o))
    body = json.loads(req.post_data) if req.post_data else None
    me = uid_of(req)
    if path.endswith("/rest/v1/members"): return j([{"user_id": v[0], "firm_id": FIRM, "name": v[1], "email": v[1].lower() + "@zz.test", "role": "staff", "active": True} for v in USERS.values()])
    if path.endswith("/rest/v1/rpc/record_merge"):
        if DB["no_rpc"]: return j({"code": "PGRST202", "message": "Could not find the function public.record_merge(p_base, p_base_version, p_del, p_id, p_kind, p_origin, p_set) in the schema cache", "hint": None, "details": None}, 404)
        DB["rpc"].append(body)
        if DB["fail"]:            # an error record_merge raises itself (here: 22023), DB["fail"] times
            DB["fail"] -= 1
            return j({"code": "22023", "message": "record_merge: too large", "hint": None, "details": None}, 400)
        table = "clients" if body["p_kind"] == "client" else "records"
        k = ("client", body["p_id"], body["p_id"]) if table == "clients" else ("firm", "", "firm")
        cur = DB[table].get(k)
        if not cur: return j({"ok": False, "missing": True})
        if cur.get("deleted"): return j({"ok": False, "deleted": True})
        merged = dict(cur["data"]); cfs = []
        for key in list(body["p_set"]) + [x for x in (body["p_del"] or []) if x not in body["p_set"]]:
            out = []
            v = merge_val(g(body["p_base"], key), g(merged, key), g(body["p_set"], key), key, out)
            if v is M: merged.pop(key, None)
            else: merged[key] = v
            for c in out:
                c["key"] = key; cfs.append(c)
        if stable(merged) != stable(cur["data"]):
            rec = dict(cur, data=merged, updated_at=now(), updated_by=me)
            if table == "clients": rec.update(name=merged.get("name", ""), gstin=merged.get("gstin", ""), pan=merged.get("pan", ""), tally_name=merged.get("tallyName", ""))
            stamp(rec, cur, me, body.get("p_origin")); DB[table][k] = rec; broadcast(table, rec)
        else: rec = cur
        for c in cfs:
            m = (cur.get("merge_meta") or {}).get(c["key"]) or {}
            c["lost_by"] = m.get("u") or cur.get("updated_by"); c["lost_origin"] = m.get("o")
            DB["log"].append(dict(c, id=len(DB["log"]) + 1, tbl=body["p_kind"], row_id=body["p_id"], won_by=me, won_origin=body.get("p_origin"), at=now()))
        if DB["garble"]: return j({"ok": True})      # merged, but an answer the page cannot use
        return j({"ok": True, "version": rec["version"], "updated_at": rec["updated_at"], "data": rec["data"], "conflicts": [{k2: c[k2] for k2 in ("key", "path", "theirs", "mine", "lost_by")} for c in cfs]})
    if path.endswith("/rest/v1/record_merge_log"):
        if DB["no_rpc"]: return j({"code": "42P01", "message": "relation \"public.record_merge_log\" does not exist"}, 404)
        o = unquote(q.get("lost_origin", ["eq."])[0][3:]); lb = unquote(q.get("lost_by", ["eq."])[0][3:])
        return j([{k2: x[k2] for k2 in ("id", "tbl", "row_id", "key", "path", "theirs", "mine", "won_by", "won_origin", "at")} for x in DB["log"] if x.get("lost_origin") == o and x.get("lost_by") == lb])
    if path.endswith("/rest/v1/records") or path.endswith("/rest/v1/clients"):
        table = "records" if path.endswith("/records") else "clients"
        if req.method == "POST":
            for x in body:
                k = key_of(table, x); old = DB[table].get(k)
                rec = dict(old or {}, **x, updated_at=now(), updated_by=me)
                stamp(rec, old, me, None); DB[table][k] = rec; broadcast(table, rec)
                DB["upserts"].append((table, x.get("kind", "client"), sorted((x.get("data") or {}).keys())))
            return r.fulfill(status=201, body="")
        if req.method == "PATCH":      # a client's setup saved the old way: written if unchanged since it was read
            rid = q.get("id", ["eq."])[0][3:]; k = ("client", unquote(rid), unquote(rid)); cur = DB[table].get(k)
            want = unquote(q.get("updated_at", ["eq."])[0][3:])
            if not cur or (want and cur["updated_at"] != want): return j([])
            rec = dict(cur, **body, updated_at=now(), updated_by=me); stamp(rec, cur, me, None); DB[table][k] = rec; broadcast(table, rec)
            return j([rec])
        rows = list(DB[table].values())
        if "id" in q: rows = [x for x in rows if x["id"] == unquote(q["id"][0][3:])]
        if "updated_at" in q: since = unquote(q["updated_at"][0][3:]); rows = [x for x in rows if x["updated_at"] > since]
        if "deleted" in q: rows = [x for x in rows if not x.get("deleted")]
        return j(sorted(rows, key=lambda x: x["updated_at"])[:200])
    if "/rest/v1/rpc/" in path: return j([])
    if "/functions/v1/" in path: return j({})
    return j([])
def ws_route(ws):
    SOCKS.append(ws)
    def on_msg(m):
        try: x = json.loads(m)
        except Exception: return
        if x.get("event") == "phx_join":
            ws.send(json.dumps({"topic": x["topic"], "event": "phx_reply", "ref": x["ref"], "payload": {"status": "ok", "response": {"postgres_changes": [{"id": 1}]}}}))
        elif x.get("event") == "heartbeat":
            ws.send(json.dumps({"topic": "phoenix", "event": "phx_reply", "ref": x["ref"], "payload": {"status": "ok", "response": {}}}))
    ws.on_message(on_msg)
def wait_for(pg, js, t=10):
    s = time.time()
    while time.time() - s < t:
        flush()
        try:
            if pg.evaluate("() => { try { return !!(" + js + "); } catch (e) { return false; } }"): return time.time() - s
        except Exception: pass
        pg.wait_for_timeout(50)
    return None
def settle(pages, secs):
    s = time.time()
    while time.time() - s < secs:
        flush()
        for pg in pages: pg.wait_for_timeout(25)
def seed():
    t = now()
    DB["records"] = {("firm", "", "firm"): {"firm_id": FIRM, "kind": "firm", "id": "firm", "client_id": "", "deleted": False, "updated_at": t, "updated_by": "u-asha", "version": 0,
        "data": {"firmName": "ZZ Associates", "rules": {}, "ledTpl": {"rent": "ZZ Rent"}, "sheetPicks": {"bank": "zz-layout-1"},
                 "postLog": [{"at": "2026-12-01T10:00:00.000Z", "what": "ZZ posted %d" % i} for i in range(300)]}}}
    DB["clients"] = {("client", CID, CID): {"firm_id": FIRM, "id": CID, "name": "ZZ FM Traders", "gstin": "", "pan": "", "tally_name": "", "deleted": False, "updated_at": t, "updated_by": "u-asha", "version": 0,
        "data": {"id": CID, "name": "ZZ FM Traders", "gstin": "", "pan": "", "voucherType": "Purchase", "supInvFrom": "ref", "roundOff": "ZZ Round Off"}}}
    DB["log"].clear(); DB["rpc"].clear(); DB["upserts"].clear(); PENDING.clear()
def sign_in(pg, tok):
    pg.evaluate("""([tok, uid, firm]) => { Cloud.setSess({access_token: tok, refresh_token: "r", at: Date.now(), expires_in: 3600, user_id: uid, email: uid + "@zz.test"});
      Cloud.st.firm = firm; Cloud.st.state = "ok"; Cloud.st.members = [{user_id: "u-asha", name: "Asha"}, {user_id: "u-rahul", name: "Rahul"}]; startCloudSync2(); }""", [tok, USERS[tok][0], FIRM])
    wait_for(pg, "Live.st === 'live'", 10)
def computer(br, tok, name):
    ctx = br.new_context(viewport={"width": 1300, "height": 900}); pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(name + ": " + str(e)))
    ctx.route(STAGE + "/**", route); ctx.route_web_socket(re.compile(r"wss://qbocskaiewaxqcvaunzc\.supabase\.co/realtime/.*"), ws_route)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(1500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })")
    pg.wait_for_timeout(500)
    sign_in(pg, tok)
    wait_for(pg, "S.firm && S.firm.firmName === 'ZZ Associates' && S.companies['%s'] && Cloud.st.pending === 0 && !cloudBusy" % CID, 10)
    return ctx, pg
def wait_srv(pages, f, t=6):
    s = time.time()
    while time.time() - s < t:
        if f(): return True
        settle(pages, 0.1)
    return f()
def body_text(pg): return pg.evaluate("() => document.body.innerText + ' ' + ((S.quiet || {}).text || '')")
def firm_srv(): return DB["records"][("firm", "", "firm")]["data"]
def client_srv(): return DB["clients"][("client", CID, CID)]["data"]
def both(f):          # the two edits at the same moment, each computer's save on its way before the other's arrives
    ts = [threading.Thread(target=f[0]), threading.Thread(target=f[1])]
    for t in ts: t.start()
    for t in ts: t.join()
SET_FIRM = "([k, sub, v]) => { if (sub) { S.firm[k] = Object.assign({}, S.firm[k], {[sub]: v}); } else S.firm[k] = v; Store.saveFirm(); }"
SET_CLIENT = "([cid, k, v]) => { const c = S.companies[cid]; c[k] = v; Store.saveCompany(c); }"

with sync_playwright() as p:
    br = p.chromium.launch()
    seed()
    ctxA, A = computer(br, "tA", "A"); ctxB, B = computer(br, "tB", "B")
    fm = A.evaluate("!!(window.FirmMerge && FirmMerge.on)")
    print("  (firm merge in this build: %s)" % ("yes" if fm else "no"))
    settle([A, B], LAG + 0.5)
    DB["upserts"].clear(); DB["rpc"].clear()

    # ---------- 1. the firm's settings: different settings at once
    print("1. the firm's settings, different settings on A and B at the same moment")
    A.evaluate(SET_FIRM, ["ledTpl", "rent", "ZZ Rent (Asha)"]); B.evaluate(SET_FIRM, ["sheetPicks", "bank", "zz-layout-rahul"])
    settle([A, B], 0.9 + LAG + 1.0)
    wait_for(A, "!cloudBusy && Cloud.st.pending === 0", 5); wait_for(B, "!cloudBusy && Cloud.st.pending === 0", 5); settle([A, B], LAG + 0.5)
    s = firm_srv()
    ok(s["ledTpl"]["rent"] == "ZZ Rent (Asha)" and s["sheetPicks"]["bank"] == "zz-layout-rahul", "the server keeps both: A's template (%s) and B's sheet choice (%s)" % (s["ledTpl"]["rent"], s["sheetPicks"]["bank"]))
    for pg, n in ((A, "A"), (B, "B")):
        v = pg.evaluate("[S.firm.ledTpl.rent, S.firm.sheetPicks.bank]")
        ok(v == ["ZZ Rent (Asha)", "zz-layout-rahul"], "computer %s shows both: %s" % (n, v))
    whole = [u for u in DB["upserts"] if u[1] == "firm"]
    ok(not whole and len(DB["rpc"]) >= 2 and all("postLog" not in x["p_set"] for x in DB["rpc"]),
       "each save sent only what it changed (%d patches, %d whole-record saves; the 300-line posting log never resent)" % (len(DB["rpc"]), len(whole)))
    ok(len(s["postLog"]) == 300, "the firm's posting log is whole (%d lines)" % len(s["postLog"]))

    # ---------- 2. the same setting on both
    print("2. the same setting on A, then on B, before either sees the other's")
    A.evaluate(SET_FIRM, ["ledTpl", "rent", "ZZ Rent by Asha"]); A.wait_for_timeout(700)
    B.evaluate(SET_FIRM, ["ledTpl", "rent", "ZZ Rent by Rahul"])
    settle([A, B], 0.6 + LAG + 1.0)
    wait_for(A, "!cloudBusy && Cloud.st.pending === 0", 5); wait_for(B, "!cloudBusy && Cloud.st.pending === 0", 5)
    ok(firm_srv()["ledTpl"]["rent"] == "ZZ Rent by Rahul", "the later save (B's) is kept on the server: " + firm_srv()["ledTpl"]["rent"])
    told = wait_for(A, "(document.body.innerText || '').includes('was replaced')", 6)
    ok(wait_for(A, "S.firm.ledTpl.rent === 'ZZ Rent by Rahul'", 4) is not None and B.evaluate("S.firm.ledTpl.rent") == "ZZ Rent by Rahul", "both computers show the later value")
    ta = body_text(A)
    m = re.search(r"Your change to[^\n]*was replaced[^\n]*", ta)
    ok(told is not None and m and "Rahul" in m.group(0) and "ZZ Rent by Asha" in m.group(0) and "ZZ Rent by Rahul" in m.group(0),
       "A is told plainly: " + (m.group(0) if m else "(nothing said)"))
    tb = body_text(B); mb = re.search(r"Saved\.[^\n]*is kept[^\n]*", tb)
    ok(mb and "Asha" in mb.group(0) and "ZZ Rent by Asha" in mb.group(0), "B is told it replaced Asha's value: " + (mb.group(0) if mb else "(nothing said)"))
    ok(len(DB["log"]) >= 1 and DB["log"][-1]["theirs"] == "ZZ Rent by Asha" and DB["log"][-1]["mine"] == "ZZ Rent by Rahul", "both values are in the server's log")
    ok(firm_srv()["sheetPicks"]["bank"] == "zz-layout-rahul" and firm_srv()["ledTpl"]["rent"] == "ZZ Rent by Rahul", "nothing else of the firm record moved")

    # ---------- 3. a client's setup
    print("3. a client's setup")
    A.evaluate(SET_CLIENT, [CID, "voucherType", "Journal"]); B.evaluate(SET_CLIENT, [CID, "roundOff", "ZZ Rounding"])
    settle([A, B], 0.9 + LAG + 1.0)
    wait_for(A, "!cloudBusy && Cloud.st.pending === 0", 5); wait_for(B, "!cloudBusy && Cloud.st.pending === 0", 5); settle([A, B], LAG + 0.5)
    c = client_srv()
    ok(c["voucherType"] == "Journal" and c["roundOff"] == "ZZ Rounding", "different settings at once: both kept on the server (%s, %s)" % (c["voucherType"], c["roundOff"]))
    ok(all(pg.evaluate("[S.companies['%s'].voucherType, S.companies['%s'].roundOff]" % (CID, CID)) == ["Journal", "ZZ Rounding"] for pg in (A, B)), "and on both computers")
    A.evaluate("() => { try { toastHide(); } catch (e) {} }")
    A.evaluate(SET_CLIENT, [CID, "supInvFrom", "vno"]); A.wait_for_timeout(700)
    B.evaluate(SET_CLIENT, [CID, "supInvFrom", "narr"])
    settle([A, B], 0.6 + LAG + 1.0)
    ok(client_srv()["supInvFrom"] == "narr", "the same setting: the later (B's) kept: " + client_srv()["supInvFrom"])
    told = wait_for(A, "(document.body.innerText || '').includes('client setup of ZZ FM Traders') && (document.body.innerText || '').includes('was replaced')", 6)
    m = re.search(r"Your change to[^\n]*ZZ FM Traders[^\n]*", body_text(A))
    ok(told is not None and m and "“vno”" in m.group(0) and "“narr”" in m.group(0), "A is told: " + (m.group(0) if m else "(nothing said)"))
    ok(wait_for(A, "S.companies['%s'].supInvFrom === 'narr'" % CID, 4) is not None, "A shows the later value")

    # ---------- 4. record_merge not on the server yet
    print("4. record_merge not on the server (an older database)")
    DB["no_rpc"] = True; DB["upserts"].clear()
    if fm: A.evaluate("() => { FirmMerge.offUntil = 0; }")
    A.evaluate(SET_FIRM, ["ledTpl", "rent", "ZZ Rent old way"])
    wait_srv([A, B], lambda: firm_srv()["ledTpl"]["rent"] == "ZZ Rent old way"); wait_for(A, "!cloudBusy && Live.sv.state === 'saved'", 4)
    ok(firm_srv()["ledTpl"]["rent"] == "ZZ Rent old way" and any(u[1] == "firm" for u in DB["upserts"]), "the firm record is saved the old way (whole), as before")
    ok(A.evaluate("Live.sv.state") == "saved" and not A.evaluate("Cloud.st.error"), "no error said; the top bar: saved")
    if fm: ok(A.evaluate("FirmMerge.offUntil > Date.now() + 500000"), "record_merge not asked again for 10 minutes")
    A.evaluate(SET_CLIENT, [CID, "voucherType", "Sales"])
    wait_srv([A, B], lambda: client_srv()["voucherType"] == "Sales")
    ok(client_srv()["voucherType"] == "Sales", "a client's setup is saved the old way too" + ("" if client_srv()["voucherType"] == "Sales" else " (server: %s; here: %s)" % (client_srv()["voucherType"], A.evaluate("[S.companies['%s'].voucherType, Cloud.st.error, Cloud.st.pending, cloudBusy]" % CID))))
    # ---------- 5. record_merge there, but failing or answering badly: never the whole record over a merge
    print("5. record_merge failing (an error of its own) or answering what the page cannot use")
    DB["no_rpc"] = False; DB["upserts"].clear(); DB["rpc"].clear()
    if fm:
        A.evaluate("() => { FirmMerge.offUntil = 0; window.__reported = []; window.__fincomReport = (e, g) => window.__reported.push(g + ': ' + (e && e.message)); try { toastHide(); } catch (e) {} }")
        DB["fail"] = 1
        A.evaluate(SET_FIRM, ["ledTpl", "rent", "ZZ Rent retried"])
        wait_srv([A, B], lambda: firm_srv()["ledTpl"]["rent"] == "ZZ Rent retried")
        ok(firm_srv()["ledTpl"]["rent"] == "ZZ Rent retried" and len(DB["rpc"]) == 2 and not DB["upserts"], "an error of its own once: tried once more, merged (%d calls, no whole-record save)" % len(DB["rpc"]))
        ok(A.evaluate("FirmMerge.offUntil < Date.now()"), "and merging is not switched off by it")
        DB["fail"] = 99; DB["rpc"].clear()
        A.evaluate(SET_FIRM, ["ledTpl", "rent", "ZZ Rent held"])
        said = wait_for(A, "(document.body.innerText || '').includes('Your change is kept on this computer')", 6)
        settle([A, B], 0.5)
        ok(said is not None and firm_srv()["ledTpl"]["rent"] == "ZZ Rent retried" and not DB["upserts"], "still failing: the person is told the change is kept here; nothing whole sent over the server's copy")
        ok(A.evaluate("Cloud.st.pending > 0 || Live.sv.state === 'error'") and A.evaluate("S.firm.ledTpl.rent") == "ZZ Rent held", "the change waits on this computer (to send: %s)" % A.evaluate("Cloud.st.pending"))
        ok(A.evaluate("window.__reported.length > 0 && window.__reported[0].startsWith('firm-merge')"), "the failure goes to Sentry: " + str(A.evaluate("window.__reported[0]")))
        DB["fail"] = 0
        A.evaluate("() => cloudPushNow()")
        ok(wait_srv([A, B], lambda: firm_srv()["ledTpl"]["rent"] == "ZZ Rent held"), "the server works again: the kept change is sent by merge (%s)" % firm_srv()["ledTpl"]["rent"])
        settle([A, B], LAG + 0.8); wait_for(A, "!cloudBusy && Cloud.st.pending === 0", 4)      # the last save's echo in first
        DB["garble"] = True; DB["rpc"].clear(); DB["upserts"].clear()
        A.evaluate(SET_FIRM, ["sheetPicks", "bank", "zz-layout-garbled"])
        wait_srv([A, B], lambda: firm_srv()["sheetPicks"]["bank"] == "zz-layout-garbled"); wait_for(A, "!cloudBusy && Cloud.st.pending === 0", 4)
        ok(len(DB["rpc"]) == 1 and not DB["upserts"] and A.evaluate("Cloud.st.pending") == 0, "an answer it cannot use after it merged: the row read back (its version and the key there), done; not sent again, not whole" + " (%d calls, %d whole, to send %s, %s)" % (len(DB["rpc"]), len(DB["upserts"]), A.evaluate("Cloud.st.pending"), A.evaluate("JSON.stringify(FirmMerge.stats)")) + " here %s server %s state %s" % (A.evaluate("JSON.stringify(S.firm.sheetPicks)"), firm_srv()["sheetPicks"], A.evaluate("Cloud.st.error + '|' + Live.sv.state + '|' + cloudBusy")))
        DB["garble"] = False
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nFAILED: %d" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
