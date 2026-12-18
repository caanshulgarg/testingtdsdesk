"""A stand-in for Supabase (REST, auth, storage, and the queue functions of migration-13) on port 9300, in memory, for
running the cloud function tally-ingest (server/tally-cloud/index.ts) under Deno in the tests. Only what that function
asks is answered, the way PostgREST, GoTrue and Storage answer it (Storage: also a GET with Range: bytes=a-b, answered 206
with Content-Range, as Supabase Storage does)."""
import json, time, threading, http.server, re, uuid, itertools
from urllib.parse import urlparse, parse_qs, unquote
PORT = 9300
SERVICE = "service-key"
T = {"members": [], "clients": [], "tally_companies": [], "tally_jobs": [], "tally_devices": [], "tally_post_jobs": [], "tally_books": []}
USERS = {}            # bearer token -> {id, email}
FILES = {}            # bucket/path -> bytes
RANGES = []           # (bucket/path, from, to) of each ranged GET (Range: bytes=from-to)
REMOVED = []          # bucket/path of each object removed (Storage remove(), DELETE)
QUEUE = []            # {msg_id, vt, read_ct, message, archived}
DAYS = []             # (book, day, n) of each tally_ingest_day
FAIL = {}             # day -> times tally_ingest_day fails for it before it works
WORK_KEY = "work-key-" + "c" * 32
CALLS = []
QUERIES = []               # (method, path, query string) of every call (next-post-resume-2: which reads a beat makes)
BCAST = []            # the Realtime broadcasts sent (POST /realtime/v1/api/broadcast), as JSON
ARGS = {}             # function -> the arguments of each call (the names sent to the ingest functions, migration-23)
RATE = []             # (bucket, key, when) of each try auth_rate_hit counted (migration-112)
SECRETS = {}          # Vault: name -> value (gsp_secret_put / gsp_secret_get, migration-16)
CRON_KEY = "cron-key-" + "d" * 32
# round 21 (docs/reviews/migration-47-48-review.md): hooks for the upload worker's failure cases
LOCK = threading.Lock()   # a PATCH and tally_upload_advance are atomic, as one SQL statement / transaction is
HEAD_DELAY = [0.0]        # seconds a Range bytes=0-0 GET waits before answering (two upload_done calls then overlap)
IGNORE_RANGE = [False]    # Storage answers 200 with the whole object, ignoring Range
SENT = []                 # (bucket/path, bytes written) of each 200 whole-object answer (stops when the client hangs up)
STORAGE_FAIL = {}         # {status, body, n}: the next n Storage GETs answer this
FAIL_INSERT = {}          # table -> {message, code}: a POST answers this PostgREST error
FAIL_PATCH = {}           # table -> column: a PATCH that sets this column answers a PostgREST error (gst-taxpro: the write after a set-off fails)
FAIL_DONE = {"upload": 0} # the next n tally_work_done of an upload piece fail
FAIL_DAY = {}             # day -> n: the next n calls queuing a day file of that day fail (tally_work_send / tally_upload_advance)
GST_WANT_FAIL = [False]    # gst_calc_want_book fails (tally-ingest must not)
NO_FN = set()             # functions this database does not have yet (an older cloud): PostgREST's 404 PGRST202
FAIL_SELECT = {}          # table -> {message, code}: a GET answers this PostgREST error (bridge 2.3.1 Lows: errors are logged)
FAIL_RPC = {}             # function -> {message, code}: the call answers this PostgREST error (the database cannot be read)
GATEWAY_FAIL = {}         # table -> {status, body, n}: the next n GETs of it (n < 0: every one) answer the gateway's HTML error page
                          # (Cloudflare's 52x in front of Supabase while Postgres restarts; FINCOM-CLOUD-STAGING-8/B/C)
DELAY = [0.0]             # seconds every request waits before it is answered (a slow database)
TABLE_DELAY = {}          # table -> [seconds, ...]: each GET of it waits the next of these (the last kept) before it is answered (a slow but healthy database, or one that hangs)
SPANS = []                # while DELAY is on: (method, path?query, started, ended) of each request, to see which ran at the same time
MAX_URL = [0]             # > 0: a request whose path and query are longer answers 414 (a gateway's URL limit; the refetch chunks)
# migration 130 (bridge 2.5.0): by default a database before it (tally_openings_held not there); run_openings_ingest.py
# removes this to stand for one with it
NO_COL = {"tally_openings_held": {"id"}}   # table -> {column}: a database without these columns (a migration not run): a GET selecting one answers
                          # 42703, a POST carrying one PGRST204, as PostgREST does (bridge 2.3.1: 57's tally_ledgers.tds_deductee_type)
HONOR_LIMIT = [False]     # True: order=col.asc|desc and limit=n are applied to a GET (off by default: as before)
SETTLE_ITSELF = [None]    # migration 200: what tally_post_settle_itself answers (None: nothing held)
PATCH_GUARD = {}          # table -> fn(old_row, patch) -> words or None: a trigger refusing the update (P0001), as 36b's resend guard
JOB_ACCEPTED = [None]     # fn(args) -> tally_post_job_accepted's answer (None: nothing accepted)
RPC_DELAY = {}            # function -> seconds it waits before it answers (a database that hangs on that call)
LINK_GUID = {}            # migration 203: tally_post_link_guid's answer per (firm, client, company) (none: null)
RESEND_OK = {}            # migration 200: tally_post_resend_ok's words for a posting (none: it may send; its SQL: run_post_never_twice.py)
# next-handover (the owner's "Yes" of 17-Dec-2026): 203's tally_post_linked_ok per (device, bridge, company) (none: false),
# 146's tally_bridge_serves per (device, bridge) (none: false) and 174's tally_post_job_blocked per posting (none: null)
LINKED_OK = {}
SERVES = {}
BLOCKED = {}
# review of 8880c3ee6 (B2): 110/127's tally_link_loc per (device, bridge) ({loc, folder}; none: no place known) and
# tally_link_place_check per (device, bridge) (none: true, as 110 for a place not known)
PLACE = {}
PLACE_CHECK = {}
NO_TAKE_SKIP = [False]    # True: tally_post_take_for has no p_skip overload (a cloud without migration 242)
# migration 174's BEFORE UPDATE trigger (row_version moved on by every update), for the tables named here (none by default)
BUMP_VERSION = set()
# next-db-load-2: migration 216's tally_held_light (its SQL: run_migration216.py). Off by default (a cloud without it: the
# beat reads the lines as before); FAKE_HELD_LIGHT=1 (or HELD_LIGHT[0] = True) stands for a database with it
import os as _os, hashlib as _hl, datetime as _dt
HELD_LIGHT = [_os.environ.get("FAKE_HELD_LIGHT") == "1"]
def _ts(v):
    try: return _dt.datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
    except Exception: return 0.0
def _light(r, resolved=False):
    b, pl = r.get("body"), r.get("payload")
    body = {"vouchers": [0]} if isinstance(b, dict) and isinstance(b.get("vouchers"), list) and b["vouchers"] else None
    payload = {"waitLedgers": pl["waitLedgers"]} if isinstance(pl, dict) and "waitLedgers" in pl else None
    keys = ("id", "line_id", "state", "held_why", "received_at") if resolved else ("id", "line_id", "company", "company_guid", "event", "master_id", "vch_type", "vch_no", "vch_date", "book_id", "received_at", "bridge", "device_id", "object_guid", "held_why", "state")
    return dict({k: r.get(k) for k in keys}, body=body, payload=payload)
def held_light(a):
    rows = T.get("tally_recorder_lines", [])
    if not a.get("p_firm") or not a.get("p_device") or not re.match(r"^go-[0-9a-f]{6,32}$", str(a.get("p_bridge") or "")): return {"ok": False}
    key = lambda r: (_ts(r.get("received_at")), r.get("id") or 0)
    held = lambda r: r.get("state") in ("held", "fetching")
    books, t30 = list(a.get("p_books") or [])[:100], time.time() - 30 * 86400
    # own lines of 30 days, the newest 2,000, oldest first (as migration 216)
    own = sorted(sorted([r for r in rows if r.get("firm_id") == a["p_firm"] and r.get("device_id") == a["p_device"] and r.get("bridge") == a["p_bridge"] and held(r) and _ts(r.get("received_at")) > t30], key=key, reverse=True)[:2000], key=key)
    fol = sorted([r for r in rows if r.get("firm_id") == a["p_firm"] and r.get("book_id") in books and held(r) and r.get("event") in ("created", "altered", "imported") and _ts(r.get("received_at")) > t30], key=key)[:400]
    rids = {str(r.get("line_id")) + ":resolved" for r in own + fol if r.get("line_id")}
    res = sorted([r for r in rows if r.get("firm_id") == a["p_firm"] and r.get("line_id") in rids], key=lambda r: r.get("id") or 0)
    bk = {r.get("book_id") for r in own + fol}
    locks = sorted("%s|%s|%s" % (k.get("book_id"), k.get("month"), k.get("unlocked_at") or "") for k in T.get("tally_month_locks", []) if k.get("book_id") in bk)
    o, f, z = [_light(r) for r in own], [_light(r) for r in fol], [_light(r, True) for r in res]
    fp = _hl.md5(json.dumps([o, f, z, locks], sort_keys=True, default=str).encode()).hexdigest()
    if fp == a.get("p_seen"): return {"ok": True, "same": True, "fp": fp}
    return {"ok": True, "same": False, "fp": fp, "own": o, "follow": f, "resolved": z}
LEASE7_MISSING = [False]  # migration 55 not run: the 7-argument tally_lease_take (p_purpose) is not there (PGRST202 for that call only)
PK = {"gst_sessions": ["firm_id", "gstin"], "gst_filings": ["firm_id", "gstin", "form", "period"], "gst_returns": ["firm_id", "gstin", "form", "period"], "gst_einv_accounts": ["firm_id", "gstin"], "gst_einvoices": ["firm_id", "gstin", "doc_key"]}
ids = itertools.count(1)
def now(): return time.time()
def like_re(pat):   # a LIKE pattern (\\ escapes, % or PostgREST's * any, _ one) as a regular expression
    return re.sub(r"\\(.)|[%*]|_|[^%*_\\]+", lambda m: re.escape(m.group(1)) if m.group(1) is not None else ".*" if m.group(0) in "%*" else "." if m.group(0) == "_" else re.escape(m.group(0)), pat)
def _split(s):   # PostgREST's or=(...) terms at the top level (commas inside and(...) / or(...) kept)
    out, d, cur = [], 0, ""
    for ch in s:
        if ch == "," and d == 0: out.append(cur); cur = ""; continue
        d += (ch == "(") - (ch == ")"); cur += ch
    return out + [cur] if cur else out
def _term(row, t):   # one term of or=(...): col.op.val, and(...) or or(...)
    for g in ("and", "or"):
        if t.startswith(g + "("):
            r = [_term(row, x) for x in _split(t[len(g) + 1:-1])]
            return all(r) if g == "and" else any(r)
    col, _, rest = t.partition(".")
    return match(row, {col: [rest]})
def _contains(a, b):   # jsonb a @> b: every key of an object in a, every element of an array matched by one of a's
    if isinstance(b, dict): return isinstance(a, dict) and all(k in a and _contains(a[k], v) for k, v in b.items())
    if isinstance(b, list): return isinstance(a, list) and all(any(_contains(x, y) for x in a) for y in b)
    return a == b
def match(row, q):
    for k, vs in q.items():
        if k in ("select", "order", "limit", "offset", "on_conflict", "columns"): continue
        v = vs[0]
        if k == "or":   # or=(a.eq.x,and(b.is.null,c.eq.y)): any of its terms
            if not any(_term(row, t) for t in _split(v.strip()[1:-1])): return False
            continue
        op, _, val = v.partition(".")
        cell = row.get(k)
        cs = "" if cell is None else str(cell).lower() if isinstance(cell, bool) else str(cell)
        if op == "eq" and cs != val: return False
        if op == "neq" and cs == val: return False
        if op == "lt" and not cs < val: return False
        if op == "gt" and not cs > val: return False
        if op == "is" and val == "null" and cell is not None: return False
        if op == "in" and cs not in val.strip("()").split(","): return False
        if op == "ilike" and not re.fullmatch(like_re(val), cs, re.I | re.S): return False   # bridge 2.3.1: a name in other capitals
        if op == "like" and not re.fullmatch(like_re(val), cs, re.S): return False
        if op == "not" and val == "is.null" and cell is None: return False   # not.is.null
        if op == "cs" and not _contains(cell, json.loads(val)): return False   # next-zero-exceptions: jsonb @> (PostgREST's cs.)
    return True
# migration 228's rule (kept in 242 and 248): a posting once taken goes only to the bridge that took it; a go- bridge is
# handed one with no taker only when it was never taken (taken_at and first_taken_at empty)
def _taken_ok(j, bridge):
    go = bool(re.match(r"^go-[0-9a-f]{6,32}$", str(bridge or "")))
    return j.get("taken_by") == bridge or (j.get("taken_by") is None and ((j.get("taken_at") is None and j.get("first_taken_at") is None) or not go))
# migration 248's tally_post_needs_ok: a posting whose entries need a newer bridge only to a bridge of that version (its
# beat's info.bridges[bridge].version) reading the link's data place (PLACE, tally_links.data_loc). NO_248[0]: a cloud without it
NO_248 = [False]
def _ver(v):
    m = re.match(r"^(\d{1,4})\.(\d{1,4})\.(\d{1,6})$", str(v or ""))
    return tuple(int(x) for x in m.groups()) if m else None
def _needs_ok(j, device, bridge):
    if NO_248[0]: return True
    vs = (j.get("payload") or {}).get("vouchers") if isinstance(j.get("payload"), dict) else None
    es = [v for v in (vs if isinstance(vs, list) else []) if isinstance(v, dict) and v.get("needs") is not None]
    if any(not isinstance(v.get("needs"), str) or not _ver(v.get("needs")) for v in es): return False   # (248: an unreadable need: that posting to none)
    need = max([_ver(v.get("needs")) for v in es] or [None], key=lambda x: x or (-1,))
    if need is None: return True
    d = next((x for x in T["tally_devices"] if x["id"] == device), {})
    mine = _ver((((d.get("info") or {}).get("bridges") or {}).get(bridge) or {}).get("version"))
    if not mine or mine < need: return False
    tc = next((c for c in T.get("tally_companies", []) if c.get("firm_id") == j.get("firm_id") and c.get("company") == j.get("company")), None)
    lk = next((l for l in T.get("tally_links", []) if tc and l.get("firm_id") == j.get("firm_id") and l.get("book_id") == tc.get("book_id") and l.get("state") == "linked"), None)
    return _place(j.get("firm_id"), j.get("company"), device, bridge) == "ok"
# migration 248's tally_post_place: the link's place as a bridge reads it (PLACE[(device, bridge)]: {loc, folder, computer})
def _fnorm(f):
    s = str(f or "").strip().replace("/", "\\").lower()
    if not s: return None
    unc = s.startswith("\\\\")
    s = ("\\\\" + re.sub(r"\\+", r"\\", s[2:])) if unc else re.sub(r"\\+", r"\\", s)
    s = s.rstrip("\\")
    return s if re.match(r"^([a-z]:\\[^\\]|\\\\[^\\]+\\[^\\]+|\\[^\\])", s) else None
def _place(firm, company, device, bridge):
    tc = next((c for c in T.get("tally_companies", []) if c.get("firm_id") == firm and c.get("company") == company), None)
    lk = next((l for l in T.get("tally_links", []) if tc and l.get("firm_id") == firm and l.get("book_id") == tc.get("book_id") and l.get("state") == "linked"), None)
    if not (lk and lk.get("data_loc")): return "ok"
    x = PLACE.get((device, bridge)) or {}
    if x.get("loc") == lk.get("data_loc"): return "ok"
    f, lf = _fnorm(x.get("folder")), _fnorm(lk.get("data_folder"))
    host = lf.lstrip("\\").split("\\")[0] if lf and lf.startswith("\\\\") else ""
    shared = bool(host) and host not in ("?", ".", "localhost", "::1", "[::1]") and not host.startswith("127.") and host not in (str(x.get("computer") or "").strip().lower(), str(lk.get("computer") or "").strip().lower())
    if f and f == lf and (shared or lk.get("device_id") == device): return "ok"
    if f and (lk.get("device_id") == device or str(x.get("computer") or "").strip().lower() == str(lk.get("computer") or "-").strip().lower()): return "copy"
    return "unconfirmed"
def rpc(fn, a):
    ARGS.setdefault(fn, []).append(a)
    if fn == "tally_post_place":
        if NO_248[0]: raise LookupError("tally_post_place")
        return _place(a.get("p_firm"), a.get("p_company"), a.get("p_device"), a.get("p_bridge"))
    if fn == "tally_post_needs_ok":
        if NO_248[0]: raise LookupError("tally_post_needs_ok")
        return _needs_ok(next((j for j in T["tally_post_jobs"] if j["id"] == a.get("p_job")), {}), a.get("p_device"), a.get("p_bridge"))
    if fn == "tally_post_id_accept_many":   # migration 199: each entry stamped as by the one-by-one calls (recorded under their own names, a test's hook too)
        me, out = globals()["rpc"], {"ok": True, "n": 0, "stamped": 0, "zero": []}
        for x in a.get("p_list") or []:
            r = (me("tally_post_id_accept_reply", {"p_job": a["p_job"], "p_id": x.get("id"), "p_vch": x.get("vchId"), "p_batch_end": x.get("batchEnd"), "p_batch_n": x.get("batchN")}) if x.get("reply")
                 else me("tally_post_id_accept", {"p_job": a["p_job"], "p_id": x.get("id"), "p_vch": x.get("vch")}))
            r = (r.get("accept") or r) if isinstance(r, dict) else {}
            out["n"] += 1; out["stamped"] += int(r.get("stamped") or 0)
            if r.get("ok") and not r.get("stamped"): out["zero"].append(x.get("id"))
        return out
    if fn == "tally_post_settle_itself":   # migration 200 (its SQL: run_migration200.py): nothing held here unless a test sets SETTLE_ITSELF
        return dict(SETTLE_ITSELF[0] or {"ok": True, "job": a.get("p_job"), "held": False}, job=a.get("p_job"))
    if fn == "tally_post_settle_resend": return {"ok": True, "job": a.get("p_job"), "resent": False}
    if fn == "tally_post_resend_ok": return RESEND_OK.get(a.get("p_job"))
    if fn == "tally_post_link_guid": return LINK_GUID.get((a.get("p_firm"), a.get("p_client"), a.get("p_company")))
    if fn == "tally_post_job_accepted": return JOB_ACCEPTED[0](a) if JOB_ACCEPTED[0] else None
    if fn == "tally_post_linked_ok": return bool(LINKED_OK.get((a.get("p_device"), a.get("p_bridge"), a.get("p_company"))))
    if fn == "tally_bridge_serves": return bool(SERVES.get((a.get("p_device"), a.get("p_bridge"))))
    if fn == "tally_post_job_blocked": return BLOCKED.get(a.get("p_job"))
    if fn == "tally_link_loc": return PLACE.get((a.get("p_device"), a.get("p_bridge"))) or {"loc": None, "folder": None}
    if fn == "tally_link_place_check": return PLACE_CHECK.get((a.get("p_device"), a.get("p_bridge")), True)
    if fn == "mfa_ok": return True
    if fn == "auth_rate_hit":   # migration-112: allowed (and counted) while the key has under max tries in the window
        t, w = now(), a["p_window_s"]
        seen = [x for x in RATE if x[0] == a["p_bucket"] and x[1] == a["p_key"] and t - x[2] < w]
        if len(seen) >= a["p_max"]: return False
        RATE.append((a["p_bucket"], a["p_key"], t)); return True
    if fn == "gst_calc_want_book":    # migration 153: the book's client queued for its 3B in the cloud (gst-run)
        if GST_WANT_FAIL[0]: raise RuntimeError("the queue is busy (test)")
        return True
    if fn == "tally_ingest_ledgers_g": return {"ok": True, "ledgers": len(a.get("p_ledgers") or []), "groups": len(a.get("p_groups") or [])}
    if fn == "tally_year_openings": return {"ok": True, "moved": 0, "ledgers": 0, "twins": 0}
    if fn == "tally_book_for": return next((c.get("book_id") for c in T["tally_companies"] if c["firm_id"] == a["p_firm"] and c["company"] == a["p_company"]), None)     # (an unlinked company's row has no book_id)
    if fn == "tally_ingest_day":
        d = a["p_day"].replace("-", "")
        if FAIL.get(d, 0) > 0: FAIL[d] -= 1; raise RuntimeError("the database is busy (test)")
        DAYS.append((a["p_book"], d, a["p_n"])); return {"ok": True}
    if fn == "tally_work_send":
        fail_day([a["p_msg"]])
        m = next(ids); QUEUE.append({"msg_id": m, "vt": 0, "read_ct": 0, "message": a["p_msg"], "archived": False}); return m
    if fn == "tally_upload_advance":          # migration 47 (review M3): the piece's messages queued once, the cursor moved, in one go
        with LOCK:
            j = next((x for x in T["tally_jobs"] if x["id"] == a["p_job"] and x.get("kind") == "upload"), None)
            if not j: raise RuntimeError("no such upload")
            up = j.get("upload") or {}
            if "at" in up and up["at"] != a["p_at"]: return {"ok": True, "moved": False, "at": up["at"]}
            msgs = a.get("p_msgs") or []
            if any(not isinstance(m_, dict) or m_.get("job") != a["p_job"] for m_ in msgs): raise RuntimeError("a piece of another job")
            fail_day(msgs)
            for m_ in msgs: QUEUE.append({"msg_id": next(ids), "vt": 0, "read_ct": 0, "message": m_, "archived": False})
            j["upload"] = dict(up, at=a.get("p_next") or "end"); j["total"] = j.get("total", 0) + max(0, a.get("p_late") or 0)
            return {"ok": True, "moved": True, "sent": len(msgs)}
    if fn == "tally_work_read":
        out = []
        for q in QUEUE:
            if len(out) >= a["p_n"]: break
            if not q["archived"] and q["vt"] <= now(): q["vt"] = now() + a["p_vt"]; q["read_ct"] += 1; out.append({"msg_id": q["msg_id"], "read_ct": q["read_ct"], "message": q["message"]})
        return out
    if fn == "tally_work_done":
        q0 = next((q for q in QUEUE if q["msg_id"] == a["p_msg"]), None)
        if q0 and isinstance((q0["message"] or {}).get("upload"), dict) and FAIL_DONE["upload"] > 0:
            FAIL_DONE["upload"] -= 1; raise RuntimeError("the database is busy (test)")
        for q in QUEUE:
            if q["msg_id"] == a["p_msg"]: q["archived"] = True
        return True
    if fn == "tally_job_step":
        for j in T["tally_jobs"]:
            if j["id"] == a["p_job"]:
                j["done"] += a["p_done"] or 0; j["bad"] = j["bad"] + (a["p_bad"] or [])
                j["status"] = "failed" if a.get("p_failed") else ("done" if j["sealed"] and j["done"] >= j["total"] else "running")
                if a.get("p_failed"): j["message"] = a["p_failed"][:300]
        return None
    if fn == "tally_work_key_ok": return a.get("p_key") == WORK_KEY
    if fn == "gsp_secret_put":
        if not a["p_name"].startswith("gsp:"): raise RuntimeError("not a GST secret")
        SECRETS[a["p_name"]] = a["p_value"]; return "sec-" + a["p_name"]
    if fn == "gsp_secret_get": return SECRETS.get(a["p_name"]) if a["p_name"].startswith("gsp:") else None
    if fn == "gst_cron_ok": return a.get("k") == CRON_KEY
    if fn == "tally_bridge_bind":       # migration 54 (review M3, M-A): a bridge id belongs to the first of the firm's computers that reports it
        bound = T.setdefault("tally_bridge_ids", [])
        if not re.match(r"^go-[0-9a-f]{6,32}$", a.get("p_bridge") or ""): return {"own": True}
        firm = next((x.get("firm_id") for x in T["tally_devices"] if x["id"] == a["p_device"]), None)
        hit = next((x for x in bound if x["bridge_id"] == a["p_bridge"] and x.get("firm_id") == firm), None)
        if not hit: hit = {"bridge_id": a["p_bridge"], "device_id": a["p_device"], "firm_id": firm}; bound.append(hit)
        if hit["device_id"] == a["p_device"]: return {"own": True}
        d = next((x for x in T["tally_devices"] if x["id"] == hit["device_id"]), {}); e = ((d.get("info") or {}).get("bridges") or {}).get(a["p_bridge"]) or {}
        return {"own": False, "words": "This computer key cannot use bridge %s: it belongs to %s. Ask the firm's owner." % (a["p_bridge"], " · ".join(x for x in (e.get("computer"), e.get("user")) if x) or d.get("name", ""))}
    if fn == "tally_post_take_for":     # migration 54: the oldest waiting posting of the computer for this bridge (or none named, when main)
        if "p_skip" in a and NO_TAKE_SKIP[0]: raise LookupError("tally_post_take_for(p_skip)")   # (a cloud without migration 242)
        if any(p.get("device_id") == a["p_device"] and p.get("bridge_id") == a["p_bridge"] and p.get("changes_only") for p in T.get("tally_bridge_prefs", [])): return []
        if not any(a["p_bridge"] in ((d.get("info") or {}).get("bridges") or {}) for d in T["tally_devices"] if d["id"] == a["p_device"]): return []
        for j in sorted(T["tally_post_jobs"], key=lambda j: j.get("created_at") or ""):
            if j["id"] in (a.get("p_skip") or []): continue   # migration 242: the postings named in p_skip are left as they are
            if j["device_id"] == a["p_device"] and j["status"] == "waiting" and (j.get("target_bridge") == a["p_bridge"] or (j.get("target_bridge") is None and a.get("p_main"))) \
               and _taken_ok(j, a["p_bridge"]) and _needs_ok(j, a["p_device"], a["p_bridge"]):
                j["status"] = "taken"
                # (as 228/248's text: a go- bridge that takes it is kept, and when it was first taken)
                if re.match(r"^go-[0-9a-f]{6,32}$", str(a["p_bridge"] or "")):
                    j["taken_by"] = a["p_bridge"]; j["taken_at"] = j.get("taken_at") or _dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S.000Z")
                    j["first_taken_at"] = j.get("first_taken_at") or j["taken_at"]
                if "tally_post_jobs" in BUMP_VERSION:   # (migration 54/203's hand-out: taken now; 174's trigger)
                    j["taken_at"] = _dt.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%S.000Z")
                    if isinstance(j.get("row_version"), int): j["row_version"] += 1
                return [j]
        return []
    if fn == "tally_post_rescue":       # migration 54 (review M-B): a computer's waiting postings for a bridge that may no longer post: moved to its main bridge
        # (the owner's rule of 05-Oct-2026: only the main bridge of the SAME Windows user stops a bridge, and a posting moves only to it)
        d = next((x for x in T["tally_devices"] if x["id"] == a["p_device"]), {}); main = d.get("main_bridge"); bs = (d.get("info") or {}).get("bridges") or {}
        u = lambda b: str((bs.get(b) or {}).get("user") or "").strip().lower()
        same = lambda t: bool(main) and main in bs and u(main) == u(t)
        co = {p.get("bridge_id") for p in T.get("tally_bridge_prefs", []) if p.get("device_id") == a["p_device"] and p.get("changes_only")}
        moved = failed = 0
        for j in T["tally_post_jobs"]:
            t = j.get("target_bridge")
            if j["device_id"] != a["p_device"] or j["status"] != "waiting" or not t or ((not same(t) or main == t) and t not in co): continue
            if same(t) and main not in co: j["target_bridge"] = main; moved += 1
            else: j["status"] = "failed"; failed += 1
        return {"ok": True, "moved": moved, "failed": failed}
    if fn == "tally_post_checks_for":   # migration 55 (decision B): the waiting checks of this bridge's postings
        out = []
        for c in T.get("tally_post_checks", []):
            j = next((x for x in T["tally_post_jobs"] if x["id"] == c["job_id"]), None)
            if c.get("state") != "waiting" or not j or j["device_id"] != a["p_device"]: continue
            if not (j.get("target_bridge") == a["p_bridge"] or (j.get("target_bridge") is None and a.get("p_main"))): continue
            xml = next((v.get("xml") for v in (j.get("payload") or {}).get("vouchers", []) if v.get("id") == c["entry_id"]), None)
            out.append({"check": c["id"], "job": j["id"], "entry": c["entry_id"], "company": j["company"], "why": c.get("why"), "xml": xml})
        return out
    if fn == "tally_post_check_report":  # migration 55: the bridge's answer (the SQL is tested on pg_stand: run_migration55.py)
        return {"ok": True, "state": "waiting" if a.get("p_result") == "unable" else a.get("p_result"), "check": a.get("p_check")}
    if fn == "tally_lease_take":        # 32/37 (6 arguments) and 55 (7, p_purpose): free unless the test says otherwise
        if "p_purpose" in a and LEASE7_MISSING[0]: raise LookupError("PGRST202")
        return {"ok": True, "held": False, "purpose": a.get("p_purpose") or "", "lease": {"until": "2026-10-05T12:00:00Z", "ttl": a.get("p_ttl")}}
    if fn == "tally_lease_release": return {"ok": True, "released": True}
    if fn == "tally_bridge_own_key_move": return {"ok": True, "moved": True, "bridge": a.get("p_bridge"), "from": a.get("p_from"), "to": a.get("p_to")}   # migration 54 (final review M3; the SQL: run_migration54.py)
    if fn == "tally_held_light":
        if not HELD_LIGHT[0]: raise LookupError("PGRST202")
        return held_light(a)
    if fn == "tally_post_take":
        for j in T["tally_post_jobs"]:
            if j["device_id"] == a["p_device"] and j["status"] == "waiting": j["status"] = "taken"; return [j]
        return []
    raise RuntimeError("no such function " + fn)
def fail_day(msgs):
    for m_ in msgs:
        for d in ((m_ or {}).get("days") or []):
            if FAIL_DAY.get(d.get("day"), 0) > 0: FAIL_DAY[d["day"]] -= 1; raise RuntimeError("the database is busy (test)")
class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def send(self, code, obj=None, headers=None, raw=None):
        b = raw if raw is not None else (json.dumps(obj).encode() if obj is not None else b"")
        self.send_response(code)
        for k, v in (headers or {}).items(): self.send_header(k, v)
        if raw is None: self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def body(self):
        n = int(self.headers.get("Content-Length") or 0); return self.rfile.read(n) if n else b""
    def who(self):
        t = (self.headers.get("Authorization") or "").replace("Bearer ", "")
        return "service" if t == SERVICE else USERS.get(t)
    def handle_any(self, method):
        u = urlparse(self.path); path = u.path; q = parse_qs(u.query, keep_blank_values=True); raw = self.body() if method in ("POST", "PATCH", "DELETE") else b""
        CALLS.append((method, path)); QUERIES.append((method, path, u.query))
        if MAX_URL[0] and len(self.path) > MAX_URL[0]: return self.send(414, {"message": "URI Too Long"})
        if path == "/auth/v1/user":
            w = self.who(); return self.send(200, w) if isinstance(w, dict) else self.send(401, {"msg": "bad token"})
        if path.startswith("/rest/v1/rpc/"):
            if path.rsplit("/", 1)[1] in FAIL_RPC:
                return self.send(500, dict(FAIL_RPC[path.rsplit("/", 1)[1]], details=None, hint=None))
            if path.rsplit("/", 1)[1] in NO_FN:
                return self.send(404, {"code": "PGRST202", "message": "Could not find the function public.%s in the schema cache" % path.rsplit("/", 1)[1], "details": None, "hint": None})
            if RPC_DELAY.get(path.rsplit("/", 1)[1]): time.sleep(RPC_DELAY[path.rsplit("/", 1)[1]])
            try: return self.send(200, rpc(path.rsplit("/", 1)[1], json.loads(raw or b"{}")))
            except LookupError:   # an overload this database does not have (PostgREST answers 404 PGRST202)
                return self.send(404, {"code": "PGRST202", "message": "Could not find the function public.%s with those arguments in the schema cache" % path.rsplit("/", 1)[1], "details": None, "hint": None})
            except Exception as e: return self.send(400, {"message": str(e), "code": "P0001"})
        if path.startswith("/rest/v1/"):
            t = path.rsplit("/", 1)[1]; rows = T.setdefault(t, []); single = "vnd.pgrst.object" in (self.headers.get("Accept") or "")
            g = GATEWAY_FAIL.get(t)
            if method in ("GET", "HEAD") and g and g.get("n", 0) != 0:
                g["n"] = g["n"] - 1 if g["n"] > 0 else g["n"]
                return self.send(g["status"], raw=g["body"].encode(), headers={"Content-Type": "text/html; charset=UTF-8"})
            if method in ("GET", "HEAD") and t in FAIL_SELECT:
                return self.send(400, dict(FAIL_SELECT[t], details=None, hint=None))
            if method in ("GET", "HEAD") and NO_COL.get(t):
                bad = [c.strip() for c in (q.get("select") or ["*"])[0].split(",") if c.strip() in NO_COL[t]]
                if bad: return self.send(400, {"code": "42703", "message": "column %s.%s does not exist" % (t, bad[0]), "details": None, "hint": None})
            if method == "POST" and NO_COL.get(t):
                d0 = json.loads(raw or b"[]"); d0 = d0 if isinstance(d0, list) else [d0]
                bad = sorted(set(k for d in d0 for k in d if k in NO_COL[t]))
                if bad: return self.send(400, {"code": "PGRST204", "message": "Could not find the '%s' column of '%s' in the schema cache" % (bad[0], t), "details": None, "hint": None})
            if method in ("GET", "HEAD"):
                hit = [r for r in rows if match(r, q)]
                if HONOR_LIMIT[0]:
                    for o in reversed(((q.get("order") or [""])[0]).split(",")):
                        if o: col, _, d = o.partition("."); hit.sort(key=lambda r: (r.get(col) is None, r.get(col) if r.get(col) is not None else 0), reverse=d.startswith("desc"))
                    if q.get("limit"): hit = hit[:int(q["limit"][0])]
                sel = (q.get("select") or ["*"])[0]
                if t.startswith("gst_") and sel != "*" and "(" not in sel:      # the columns asked for (gst-taxpro's tests)
                    cols = [c.strip() for c in sel.split(",")]; hit = [{c: r.get(c) for c in cols} for r in hit]
                if method == "HEAD" or "count=exact" in (self.headers.get("Prefer") or ""):
                    return self.send(200, None if method == "HEAD" else hit, {"Content-Range": "*/%d" % len(hit)})
                if single: return self.send(200, hit[0]) if len(hit) == 1 else self.send(406, {"message": "not one row"})
                return self.send(200, hit)
            if method == "POST" and t in FAIL_INSERT:
                return self.send(400, dict(FAIL_INSERT[t], details=None, hint=None))
            if method == "POST":
                data = json.loads(raw); data = data if isinstance(data, list) else [data]; out = []
                keys = (q.get("on_conflict") or [""])[0].split(",") if q.get("on_conflict") else PK.get(t)
                for d in data:
                    d = dict(d)
                    if t == "tally_jobs":
                        d = dict({"id": str(uuid.uuid4()), "status": "queued", "total": 0, "done": 0, "sealed": False, "bad": [], "message": "", "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ")}, **d)
                    old = next((r for r in rows if keys and all(str(r.get(k)) == str(d.get(k)) for k in keys)), None)
                    if old and t.startswith("gst_") and "resolution=ignore-duplicates" in (self.headers.get("Prefer") or ""): continue   # on conflict do nothing (gst-taxpro)
                    if old: old.update(d); out.append(old)
                    else: rows.append(d); out.append(d)
                if "return=representation" in (self.headers.get("Prefer") or ""):
                    return self.send(201, out[0] if single else out)
                return self.send(201)
            if method == "PATCH" and t in FAIL_PATCH and FAIL_PATCH[t] in json.loads(raw or b"{}"):
                return self.send(503, {"code": "57P01", "message": "terminating connection due to administrator command (test)", "details": None, "hint": None})
            if method == "PATCH":
                d = json.loads(raw); hit = []
                with LOCK:                                   # one UPDATE ... WHERE ... RETURNING: atomic
                    g = PATCH_GUARD.get(t)
                    if g:
                        for r in rows:
                            w = match(r, q) and g(r, d)
                            if w: return self.send(400, {"code": "P0001", "message": w, "details": None, "hint": None})
                    for r in rows:
                        if match(r, q):
                            r.update(d); hit.append(r)
                            if t in BUMP_VERSION and isinstance(r.get("row_version"), int) and "row_version" not in d: r["row_version"] += 1
                if "return=representation" in (self.headers.get("Prefer") or ""):
                    return self.send(200, hit[0] if single and hit else hit)
                return self.send(204)
        if path == "/realtime/v1/api/broadcast":                      # the firm's broadcast channel (index.ts broadcast()): the messages kept for the tests
            try: BCAST.append(json.loads(raw or b"{}"))
            except Exception: BCAST.append({"raw": raw.decode("utf-8", "replace")})
            return self.send(202)
        if path.startswith("/storage/v1/object/list/"):
            b = path.split("/")[-1]; a = json.loads(raw or b"{}"); pre = b + "/" + a.get("prefix", "").strip("/") + "/"
            names = sorted(set(k[len(pre):].split("/")[0] for k in FILES if k.startswith(pre)))
            return self.send(200, [{"name": n, "id": None if "." not in n else n} for n in names])
        if path.startswith("/storage/v1/object/"):
            key = unquote(path[len("/storage/v1/object/"):]).replace("authenticated/", "", 1)
            if method == "DELETE":                                    # remove([paths]): DELETE /storage/v1/object/<bucket> {prefixes}
                gone = []
                for pf in (json.loads(raw or b"{}").get("prefixes") or []):
                    k = key.rstrip("/") + "/" + pf
                    if k in FILES: del FILES[k]; gone.append({"name": pf})
                REMOVED.extend(key.rstrip("/") + "/" + g["name"] for g in gone)
                return self.send(200, gone)
            if method == "POST" or method == "PUT": FILES[key] = raw; return self.send(200, {"Key": key})
            if method == "GET":
                if key not in FILES: return self.send(404, {"message": "not found"})
                if STORAGE_FAIL.get("n", 0) > 0:
                    STORAGE_FAIL["n"] -= 1; return self.send(STORAGE_FAIL["status"], raw=STORAGE_FAIL["body"].encode(), headers={"Content-Type": "text/plain"})
                if (self.headers.get("Range") or "").strip() == "bytes=0-0" and HEAD_DELAY[0]: time.sleep(HEAD_DELAY[0])
                if IGNORE_RANGE[0] and self.headers.get("Range"):     # a proxy or backend that ignores Range: the whole object, 200
                    data = FILES[key]; RANGES.append((key, 0, len(data) - 1)); n = 0
                    self.send_response(200); self.send_header("Content-Type", "application/octet-stream"); self.send_header("Content-Length", str(len(data))); self.end_headers()
                    try:
                        for i in range(0, len(data), 65536): self.wfile.write(data[i:i + 65536]); n += len(data[i:i + 65536])
                    except (BrokenPipeError, ConnectionResetError, OSError): pass
                    SENT.append((key, n)); self.close_connection = True; return
                rg = re.match(r"bytes=(\d+)-(\d*)$", (self.headers.get("Range") or "").strip())
                if rg:                                                    # a byte range (tally-ingest's upload worker, round 20)
                    data = FILES[key]; a = int(rg.group(1)); b = int(rg.group(2)) if rg.group(2) else len(data) - 1
                    RANGES.append((key, a, b))
                    if a >= len(data): return self.send(416, {"message": "range not satisfiable"}, {"Content-Range": "bytes */%d" % len(data)})
                    b = min(b, len(data) - 1)
                    return self.send(206, raw=data[a:b + 1], headers={"Content-Type": "application/octet-stream", "Content-Range": "bytes %d-%d/%d" % (a, b, len(data))})
                return self.send(200, raw=FILES[key], headers={"Content-Type": "application/gzip"})
        self.send(404, {"message": "no such path " + path})
    def timed(self, method):
        td = TABLE_DELAY.get(self.path.split("?", 1)[0].rsplit("/", 1)[-1]) if method == "GET" and self.path.startswith("/rest/v1/") else None
        if td:
            time.sleep(td.pop(0) if len(td) > 1 else td[0])
            try: return self.handle_any(method) if not DELAY[0] else self.timed_rest(method)
            except (BrokenPipeError, ConnectionResetError): return   # the caller gave up waiting (its own time limit)
        return self.timed_rest(method)
    def timed_rest(self, method):
        if not DELAY[0]: return self.handle_any(method)
        t0 = time.time(); time.sleep(DELAY[0])
        try: return self.handle_any(method)
        finally: SPANS.append((method, self.path, t0, time.time()))
    def do_GET(self): self.timed("GET")
    def do_HEAD(self): self.timed("HEAD")
    def do_POST(self): self.timed("POST")
    def do_PATCH(self): self.timed("PATCH")
    def do_PUT(self): self.timed("PUT")
    def do_DELETE(self): self.timed("DELETE")
def start():
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start(); return srv
