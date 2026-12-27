#!/usr/bin/env python3
"""Sub-users phase 1: writes migrations 287 (policies) and 288 (RPC guards), their rollbacks, rpc-scope.json and the
two SQL tests, from the LIVE catalogue of staging (read-only SELECTs), never by hand.

  python3 server/security/subusers/gen_subusers.py --fetch      # read staging's catalogue, save catalogue-snapshot.json, write
  python3 server/security/subusers/gen_subusers.py              # write again from the saved snapshot (no network)

--fetch POSTs select statements only to the Supabase Management API's query endpoint of the staging project
(SUBUSERS_PROJECT, default the staging project) with the session's proxy CA (SUBUSERS_CACERT). Nothing is ever written to a
database by this script.

Classification rules (reviewed by hand; every rule is in this file):
  policies   by the table's key column: client_id (text) > book_id > gstin > a parent row; a fixed list of firm-level money
             and computer tables becomes Admin-only; a fixed list stays as it is, each with its reason. A table that fits none
             is reported as UNCLASSIFIED and the run fails.
  functions  every SECURITY DEFINER function in public that authenticated may execute: by its argument names, with the
             overrides in RPC_OVERRIDES. One that fits no rule is UNCLASSIFIED and the run fails.
"""
import hashlib, json, os, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
SNAP = HERE / "catalogue-snapshot.json"
PROJECT = os.environ.get("SUBUSERS_PROJECT", "qbocskaiewaxqcvaunzc")
CACERT = os.environ.get("SUBUSERS_CACERT", "/root/.ccr/ca-bundle.crt")
TODAY = "27-Dec-2026"

# ----------------------------------------------------------------------------------------------------------------- read
Q = {
  "policies": """select schemaname, tablename, policyname, permissive, cmd, roles::text[] as roles, qual, with_check,
       md5(coalesce(qual, '') || '|' || coalesce(with_check, '')) as md5
  from pg_policies where schemaname in ('public', 'storage') and tablename <> 'member_clients' and tablename <> 'access_asks'
 order by schemaname, tablename, policyname""",
  "columns": """select c.table_name, c.column_name, c.data_type, c.is_nullable = 'YES' as nullable
  from information_schema.columns c
 where c.table_schema = 'public' and c.table_name in (select tablename from pg_policies where schemaname = 'public')
 order by c.table_name, c.ordinal_position""",
  "functions": """select p.oid::regprocedure::text as sig, p.proname, l.lanname as lang, p.provolatile as vol, p.proretset as retset,
       pg_get_function_result(p.oid) as result, pg_get_function_arguments(p.oid) as args,
       pg_get_function_identity_arguments(p.oid) as idargs,
       coalesce(p.proargnames, '{}'::text[]) as argnames, coalesce(p.proargmodes::text[], '{}'::text[]) as argmodes,
       p.pronargs as nin, p.provariadic <> 0 as variadic, md5(p.prosrc) as src_md5,
       md5(pg_get_function_arguments(p.oid) || '|' || pg_get_function_result(p.oid)) as shape_md5,
       coalesce(p.proacl::text[], '{}'::text[]) as acl, p.prosrc ~ 'can_write\\(' as writes,
       has_function_privilege('anon', p.oid, 'execute') as anon,
       pg_get_userbyid(p.proowner) as owner,
       (select count(*) from pg_depend d where d.refobjid = p.oid and d.deptype = 'n'
          and d.classid in ('pg_rewrite'::regclass, 'pg_proc'::regclass)) as hard_deps
  from pg_proc p join pg_language l on l.oid = p.prolang
 where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')
   and p.proname not like '%\\_\\_inner'
 order by 1""",
  "bodies": """select p.oid::regprocedure::text as sig, p.prosrc, md5(p.prosrc) as md5 from pg_proc p
 where p.oid in ('public.fb_my_books()'::regprocedure, 'public.tally_post_linked_open(uuid,uuid,text)'::regprocedure,
                 'public.call_room_visible(uuid)'::regprocedure)""",
}


def fetch():
    out = {"read_at": TODAY, "project": PROJECT}
    for k, sql in Q.items():
        body = json.dumps({"query": sql})
        r = subprocess.run(["curl", "-sS", "-X", "POST", f"https://api.supabase.com/v1/projects/{PROJECT}/database/query",
                            "-H", "Authorization: Bearer dummy", "-H", "Content-Type: application/json",
                            "--cacert", CACERT, "--data-binary", "@-"], input=body.encode(), capture_output=True, check=True)
        rows = json.loads(r.stdout)
        if not isinstance(rows, list):
            sys.exit(f"catalogue read {k} failed: {r.stdout[:400]!r}")
        out[k] = rows
    SNAP.write_text(json.dumps(out, indent=1, sort_keys=True) + "\n")
    return out


# --------------------------------------------------------------------------------------------------- policy rules
ADMIN = "(select public.is_firm_admin())"
SUPER = "(select public.is_superadmin())"
MINE = "array(select public.my_clients())"
BOOKS = "array(select public.my_books())"
GSTS = "array(select public.my_gstins())"
ME = "(select auth.uid())"

# firm-level money and computer set-up: Admin only (decisions D6, D7)
ADMIN_TABLES = {
  "backups": "a firm backup holds every client (D7)", "wallet_entries": "billing (D7)", "usage_period": "billing (D7)",
  "coupon_discounts": "billing (D7)", "coupon_redemptions": "billing (D7)", "subscriptions": "billing (D7)",
  "tally_devices": "Tally computers (D6)", "tally_bridge_alerts": "Tally computers (D6)", "tally_bridge_ids": "Tally computers (D6)",
  "tally_bridge_prefs": "Tally computers (D6)", "tally_bridge_release_log": "Tally computers (D6)",
  "tally_bridge_releases": "Tally computers (D6)", "tally_bridge_rollbacks": "Tally computers (D6)",
  "tally_bridge_switches": "Tally computers (D6)",
}
# left as they are, each with its reason
UNCHANGED = {
  "members": "colleagues' names are fine to see (design §2)", "firms": "the firm's own row",
  "app_settings": "global, no firm data", "modules": "global", "plans": "global", "tax_changes": "global tax tables",
  "tax_documents": "global tax tables", "tax_rates": "global tax tables", "tax_sources": "global tax tables",
  "ml_runs": "global training runs, no client data", "ml_shared_metrics": "ml_worker only", "ml_shared_patterns": "ml_worker only",
  "platform_admins": "FinCom staff only", "platform_secrets": "FinCom staff only", "auth_lockout": "auth hook only",
  "fb_seed_groups": "global seed", "firm_modules": "firm switches, no client data", "firm_signals": "firm-wide wake-ups, no client data",
  "assistant_cert_settings": "firm settings", "assistant_cert_formats": "firm certificate formats, no client data",
  "assistant_mail": "firm mail settings (writing it is Admin-only through assistant_mail_set)",
  "assistant_notice_events": "notice_id only; events say who did what to a notice, the notice itself is client-scoped",
  "app_alert_dismissals": "the person's own rows", "client_timings": "owner-only read already",
  "tally_connect_steps": "the person's own set-up steps", "tally_member_bridges": "which computer is whose, no client data",
  "tally_read_stops": "computer-level stops, no client data (stopping is Admin-only through the RPC)",
  "tally_post_row_flags": "the person's own flags and the firm's 'removed' marks (row keys only)",
  "call_batches": "scoped by call_batch_visible already", "call_batch_members": "scoped by call batches",
  "zoho_grants": "firm-level Zoho login (token metadata only)",
}
# fb_* tables keep their policies: they call fb_my_books(), which 287 narrows to my_books()
FB_BY_FUNCTION = "scoped through fb_my_books(), which 287 narrows to the person's books"
# a nullable client_id whose NULL rows stay visible to everyone in the firm
NULL_OK = {"tally_companies": "unlinked companies: a sub-user links them to their own client (D6)",
           "tally_links": "unlinked companies", "call_rooms": "rooms not tied to a client (call_batch_visible applies)"}
# client_id '' marks a firm-level row (read live on staging): it stays visible to everyone in the firm
BLANK_OK = {"records": "the firm's own settings record (kind 'firm', client_id '')",
            "daily_log": "firm-level lines of the daily check (client_id '')"}


def table_cols(snap):
    cols = {}
    for c in snap["columns"]:
        cols.setdefault(c["table_name"], {})[c["column_name"]] = (c["data_type"], c["nullable"])
    return cols


def scope_for(t, cols):
    """(rule name, scope SQL for USING, scope SQL for WITH CHECK or None for the same, reason)"""
    c = cols.get(t, {})
    def has(col, typ=None):
        return col in c and (typ is None or c[col][0] == typ)
    if t in ADMIN_TABLES:
        return "admin", ADMIN, None, ADMIN_TABLES[t]
    if t in UNCHANGED:
        return "unchanged", None, None, UNCHANGED[t]
    if t.startswith("fb_") and has("book_id"):
        return "fb", None, None, FB_BY_FUNCTION
    if t == "clients":
        return "clients", None, None, "special (below)"
    if t == "activity":
        return ("activity", f"{ADMIN} or {t}.client_id = any({MINE}) or {t}.user_id = {ME}",
                f"{ADMIN} or {t}.client_id = '' or {t}.client_id = any({MINE})", "own clients and own actions")
    if t == "tally_alerts":
        return ("client", f"{ADMIN} or {t}.client_id = any({MINE}) or ({t}.client_id is null and ({t}.book_id is null or {t}.book_id = any({BOOKS})))",
                None, "client, else book, else firm-level alert")
    if t == "record_merge_log":   # record_merge writes tbl 'client' (row_id = clients.id) or 'firm' (the firm's own record)
        return ("parent", f"{ADMIN} or ({t}.tbl = 'client' and {t}.row_id = any({MINE})) or {t}.tbl = 'firm'", None,
                "the row's client (tbl 'client': clients.id); tbl 'firm': the firm's own record, as records")
    if t == "sync_refused":   # tbl 'clients' or 'records' (sync guard, read live on staging)
        s = (f"{ADMIN} or ({t}.tbl = 'clients' and {t}.row_id = any({MINE})) or ({t}.tbl = 'records' and exists "
             f"(select 1 from public.records r where r.firm_id = {t}.firm_id and r.id = {t}.row_id and r.client_id = any({MINE})))"
             f" or {t}.user_id = {ME}")
        return "parent", s, None, "the row's client (clients.id or records.client_id)"
    if t == "assistant_mismatch_status":
        return ("parent", f"{ADMIN} or exists (select 1 from public.assistant_mismatches x where x.id = {t}.mismatch_id and x.client_id = any({MINE}))",
                None, "assistant_mismatches.client_id")
    if t == "zoho_log":
        return ("parent", f"{ADMIN} or exists (select 1 from public.zoho_connections z where z.id = {t}.connection_id and z.client_id = any({MINE}))",
                None, "zoho_connections.client_id")
    if has("client_id", "text"):
        nullable = c["client_id"][1]
        if nullable and has("book_id") and not c["book_id"][1] and t not in NULL_OK:
            return "book", f"{ADMIN} or {t}.book_id = any({BOOKS})", None, "book_id (client_id may be empty)"
        s = f"{ADMIN} or {t}.client_id = any({MINE})"
        why = "client_id"
        if t in BLANK_OK:
            s += f" or {t}.client_id = ''"; why += "; " + BLANK_OK[t]
        if nullable:
            if t in NULL_OK:
                s += f" or {t}.client_id is null"; why += "; no client: " + NULL_OK[t]
            elif has("book_id"):
                s += f" or ({t}.client_id is null and {t}.book_id = any({BOOKS}))"; why += "; no client: by book"
            elif has("created_by"):
                s += f" or ({t}.client_id is null and {t}.created_by = {ME})"; why += "; no client: the maker's own"
            elif has("user_id"):
                s += f" or ({t}.client_id is null and {t}.user_id = {ME})"; why += "; no client: the person's own"
            else:
                why += "; no client: hidden from sub-users"
        return "client", s, None, why
    if t.startswith("call_") and has("room_id"):   # a call's rows: its room (call_room_visible: batch, and, from 287, client)
        return "room", f"public.call_room_visible({t}.room_id)", None, "the room's client and class (call_room_visible)"
    if has("book_id"):
        return "book", f"{ADMIN} or {t}.book_id = any({BOOKS})", None, "book_id"
    if has("gstin"):
        return "gstin", f"{ADMIN} or upper({t}.gstin) = any({GSTS})", None, "gstin"
    if has("register_id"):
        return ("parent", f"{ADMIN} or exists (select 1 from public.tally_post_register r where r.id = {t}.register_id and r.client_id = any({MINE}))",
                None, "tally_post_register.client_id")
    if has("job_id"):
        return ("parent", f"{ADMIN} or exists (select 1 from public.tally_post_jobs j where j.id = {t}.job_id and j.client_id = any({MINE}))",
                None, "tally_post_jobs.client_id")
    return "UNCLASSIFIED", None, None, "no rule"


def clients_scope(p):
    t = "clients"
    see = f"{ADMIN} or {t}.id = any({MINE})"
    # D1: the row a sub-user is inserting now (an upsert checks SELECT on the new row before the AFTER trigger gives it):
    # touch_row stamps updated_by = auth.uid() and updated_at = now(); now() is this transaction's start, so the clause
    # is true only inside the inserting (or updating) transaction, and UPDATE needs the row visible already.
    new_row = f" or ({t}.updated_by = {ME} and {t}.updated_at = now())"
    if p["cmd"] == "SELECT":
        return see + new_row, None
    if p["cmd"] == "UPDATE":
        return see, see
    return None, None   # INSERT stays: any member who may write can add a client (D1); the trigger makes it theirs


STORAGE = {  # bucket -> (scope, why); folder n is (storage.foldername(name))[n], folder 1 is the firm
  "client-docs": (f"{ADMIN} or (storage.foldername(name))[2] = any({MINE})", "folder 2 is the client"),
  "assistant-files": (f"{ADMIN} or (storage.foldername(name))[2] = any({MINE})", "folder 2 is the client"),
  "mis-reports": (f"{ADMIN} or (storage.foldername(name))[2] = any({MINE})", "folder 2 is the client"),
  "tally-days": (f"{ADMIN} or (storage.foldername(name))[2] = any(array(select b::text from public.my_books() b))", "folder 2 is the book"),
  # <firm>/<kind>/<room>/... (video-calls handler.ts folder()); a class is <firm>/class/<batch>/<room>/, judged by its batch as before
  "call-recordings": (f"{ADMIN} or (storage.foldername(name))[2] = 'class' or public.call_room_visible(case when (storage.foldername(name))[3] "
                      f"~ '^[0-9a-f-]{{36}}$' then ((storage.foldername(name))[3])::uuid end)", "folder 3 is the room (call_room_visible)"),
  # <firm>/<tally_jobs.id>.xml: a client's Day Book; read through its tally_jobs row (the ingest reads it with the service role)
  "tally-uploads": (f"{ADMIN} or objects.owner_id = ({ME})::text or exists (select 1 from public.tally_jobs j where j.firm_id = (select public.my_firm())"
                    f" and j.id::text = split_part(storage.filename(objects.name), '.', 1) and j.client_id = any({MINE}))",
                    "the file is <firm>/<tally job>.xml: that job's client, or the person's own upload"),
  # <firm>/<file>: no client in the path, no code in the repo writes it and staging has no objects: Admins, or the uploader
  "doc-inbox": (f"{ADMIN} or objects.owner_id = ({ME})::text", "no client in the path: Admins, or the person's own upload"),
}
STORAGE_CMDS = {"tally-uploads": {"SELECT"}, "doc-inbox": {"SELECT", "DELETE"}}   # only these commands narrowed (an upload stays as it is)
STORAGE_UNCHANGED = {"support-files": "FinCom support", "tally-support": "FinCom staff only", "console": "console_upload_ok"}


def storage_bucket(p):
    expr = (p["qual"] or "") + " " + (p["with_check"] or "")
    m = re.findall(r"bucket_id = '([a-z-]+)'::text", expr) or re.findall(r"'([a-z-]+)'::text", expr)
    if "console_upload_ok" in expr:
        return "console"
    return m[0] if m else None


def combine(old, scope, sup):
    if old is None or scope is None:
        return old
    s = scope + (f" or {SUPER}" if sup else "")
    return f"({old}) and ({s})"


def plan_policies(snap):
    cols = table_cols(snap)
    out, report = [], []
    for p in snap["policies"]:
        roles = p["roles"]
        if not ({"authenticated", "public"} & set(roles)):
            report.append((p, "unchanged", f"role {','.join(roles)} only"))
            continue
        sup = "is_superadmin" in ((p["qual"] or "") + (p["with_check"] or ""))
        if p["schemaname"] == "storage":
            b = storage_bucket(p)
            if b in STORAGE and p["cmd"] not in STORAGE_CMDS.get(b, {p["cmd"]}):
                report.append((p, "unchanged", f"bucket {b}: {p['cmd']} stays (only {', '.join(sorted(STORAGE_CMDS[b]))} narrowed)"))
            elif b in STORAGE:
                sc, why = STORAGE[b]
                out.append((p, "storage", combine(p["qual"], sc, sup), combine(p["with_check"], sc, sup), f"bucket {b}: {why}"))
                report.append((p, "storage", f"bucket {b}: {why}"))
            elif b in STORAGE_UNCHANGED:
                report.append((p, "unchanged", f"bucket {b}: {STORAGE_UNCHANGED[b]}"))
            else:
                report.append((p, "UNCLASSIFIED", f"bucket {b}"))
            continue
        t = p["tablename"]
        rule, su, sc, why = scope_for(t, cols)
        if rule == "clients":
            u, c = clients_scope(p)
            if u is None and c is None:
                report.append((p, "unchanged", "INSERT: any member who may write adds a client; the trigger gives it to its maker (D1)"))
                continue
            out.append((p, "clients", combine(p["qual"], u, sup), combine(p["with_check"], c or u, sup), "clients.id"))
            report.append((p, "clients", "clients.id"))
            continue
        if rule in ("unchanged", "fb", "UNCLASSIFIED"):
            report.append((p, rule, why))
            continue
        if rule == "room" and "call_room_visible(room_id)" in (p["qual"] or ""):
            report.append((p, rule, why + "; already calls it, so only the function changes"))
            continue
        out.append((p, rule, combine(p["qual"], su, sup), combine(p["with_check"], sc or su, sup), why))
        report.append((p, rule, why))
    return out, report


# ------------------------------------------------------------------------------------------------- function rules
# class: client | book | books | row:<kind> | rows:<kind> | jsonrows | custom | admin | filter | self | helper | platform
#        | key | trigger | subusers
CLIENT_ARGS = ("p_client", "p_client_id")
ADMIN_FUNCS = {
  "take_backup", "backup_data", "my_backups", "create_drop_key", "revoke_drop_key", "my_drop_keys", "coupon_redeem",
  "firm_name_set", "asst_set_cap", "asst_set_settings", "assistant_mail_set", "call_client_setting_set",
  "tally_install_token_mint", "tally_link_resume_all", "tally_bridge_make_main", "tally_bridge_reset", "tally_bridge_own_key",
  "tally_bridge_changes_only", "tally_bridge_follow_ask", "tally_bridge_alert_read", "tally_member_bridge_link",
  "tally_read_stop", "tally_read_resume", "tally_recorder_silent", "call_recording_delete",
}
ADMIN_PREFIX = ("tally_device_", "tally_release_")
PLATFORM_PREFIX = ("admin_", "console_", "support_", "tax_change", "tax_review")
PLATFORM = {"run_monthly"}
HELPERS = {"my_firm", "can_write", "mfa_ok", "is_superadmin", "firm_is_writable", "fb_is_owner", "fb_my_books",
           "call_batch_visible", "call_room_visible", "billing_low_warn_default", "fc_post_sub", "asst_tds_pick", "asst_tds_rule",
           "tax_rate_at", "tax_rates_in_force", "tax_review_allowed", "gst_portal_role"}
SELF = {  # the person's own, or firm-level with no client data
  "my_account": "the person's own account", "mfa_status": "own", "flags_for_me": "own", "my_firm_status": "firm status, no client data",
  "signup_info": "sign-up", "announcements_active": "global announcements", "announcement_dismiss": "own",
  "alert_dismiss": "own dismissals", "alert_dismiss_undo": "own", "alert_dismissals_list": "own",
  "asst_settings": "firm Assistant switch (reading only)", "asst_usage": "per-person detail for owners only already",
  "doc_usage": "file count and bytes of the firm", "ttfv_mark": "first-week marks, no client data", "ttfv_mine": "first-week marks",
  "tally_connect_step": "own set-up steps", "tally_bridge_whose": "which member a computer belongs to, no client data",
  "charge_usage": "the firm's usage charge (billing reads stay Admin-only)",
}
KEY = {"post_inbox": "drop-key agents (anon, no person)", "refresh_inbox_link": "drop-key agents (anon, no person)"}
ROW_ARG = {  # (function name prefix or name, arg) -> row kind
  "p_job": "post_job", "p_check": "post_check", "p_drop": "ledger_drop", "p_line": "recorder_line",
  "p_fincom_id": "register", "p_fincom_ids": "register", "p_keys": "row_key",
}
ID_KIND = [  # functions whose p_id names a row
  (r"^entry_", "night_entry"), (r"^finding_", "night_finding"), (r"^ask_(answer|close|edit|reopen)$", "client_ask"),
  (r"^tally_post_(cancel|dismiss|undismiss)$", "post_job"), (r"^tally_alert_read$", "alert"),
]
FILTERS = {  # firm-wide reads: the output narrowed to the person's clients
  "trust_stats": ("table", "r.client_id = any(array(select public.my_clients()))"),
  "tally_connect_status": ("table", "r.client_id = any(array(select public.my_clients()))"),
  "tally_post_row_flags_now": ("table", "r.row_key ~ '^local:' or exists (select 1 from public.tally_post_jobs j where j.id::text = split_part(r.row_key, ':', 1) and j.client_id = any(array(select public.my_clients())))"),
  "tally_progress_now": ("json", "books"), "tally_read_view": ("json", "books"), "tally_tell_view": ("json", "books"),
  "zoho_status": ("json", "connections"),
}
CUSTOM = {  # guards that need more than one argument
  "record_merge": "select case when $1 = 'client' then public.assert_client($2) end",
  "ask_send_prepare": "select public.assert_client($1); select public.assert_rows('client_ask', $2::text[])",
  "ask_whatsapp_opened": "select public.assert_client($1); select public.assert_rows('client_ask', $2::text[])",
  "entry_unconfirm": "select public.assert_row('night_entry', $1::text); select public.assert_row('night_finding', $2::text)",
}
JSONROWS = {"ml_examples_add": ("p_rows", "client_id")}
NEW_FUNCS = {  # made by 286-290 (not in the snapshot): listed so the catalogue test knows them
  "is_firm_admin()": "helper", "my_clients()": "helper", "my_books()": "helper", "my_gstins()": "helper",
  "can_see_client(text)": "helper", "can_work_client(text)": "helper", "subuser_trusted()": "helper",
  "assert_client(text)": "helper", "assert_work(text)": "helper", "assert_book(uuid)": "helper", "assert_books(uuid[])": "helper",
  "assert_gstin(text)": "helper", "assert_admin()": "helper", "assert_row(text,text)": "helper", "assert_rows(text,text[])": "helper",
  "assert_rows_json(jsonb,text)": "helper", "subuser_row_client(text,text)": "helper", "subuser_keep(jsonb,text)": "helper",
  "access_ask(text)": "subusers", "tally_post_access_send(uuid)": "subusers", "access_ask_dismiss(bigint)": "subusers",
}


def in_args(f):
    """input argument names in order (proargnames covers OUT/TABLE ones too)"""
    names, modes = f["argnames"], f["argmodes"]
    if not modes:
        return names[: f["nin"]]
    return [n for n, m in zip(names, modes) if m in ("i", "b", "v")]


def classify(f):
    n, args = f["proname"], in_args(f)
    if f["result"] == "trigger":
        return "trigger", None, "a trigger function (cannot be called as an RPC)"
    if n in HELPERS:
        return "helper", None, "used by policies or other functions; no client data"
    if n in PLATFORM or n.startswith(PLATFORM_PREFIX):
        return "platform", None, "FinCom staff (is_superadmin inside) or the person's own support/tax review"
    if n in KEY:
        return "key", None, KEY[n]
    if n in SELF:
        return "self", None, SELF[n]
    if n in ADMIN_FUNCS or n.startswith(ADMIN_PREFIX):
        return "admin", "select public.assert_admin()", "Admin only (D6/D7)"
    if n in FILTERS:
        return "filter", None, "firm-wide read narrowed to the person's clients"
    if n in CUSTOM:
        return "custom", CUSTOM[n], "custom guard"
    if n in JSONROWS:
        a, k = JSONROWS[n]
        return "jsonrows", f"select public.assert_rows_json(${args.index(a) + 1}, '{k}')", f"every row's {k}"
    for a in CLIENT_ARGS:
        if a in args:
            return "client", f"select public.assert_client(${args.index(a) + 1})", f"argument {a}"
    if "p_book" in args:
        return "book", f"select public.assert_book(${args.index('p_book') + 1})", "argument p_book"
    if "p_books" in args:
        return "books", f"select public.assert_books(${args.index('p_books') + 1})", "argument p_books"
    for a, kind in ROW_ARG.items():
        if a in args:
            i = args.index(a) + 1
            if a in ("p_fincom_ids", "p_keys"):
                return f"rows:{kind}", f"select public.assert_rows('{kind}', ${i})", f"argument {a}: each row's client"
            return f"row:{kind}", f"select public.assert_row('{kind}', ${i}::text)", f"argument {a}: the row's client"
    if "p_id" in args:
        for rx, kind in ID_KIND:
            if re.search(rx, n):
                return f"row:{kind}", f"select public.assert_row('{kind}', ${args.index('p_id') + 1}::text)", "argument p_id: the row's client"
    return "UNCLASSIFIED", None, "no rule"


def plan_functions(snap):
    rows = []
    for f in snap["functions"]:
        cls, guard, why = classify(f)
        rows.append((f, cls, guard, why))
    return rows


# ----------------------------------------------------------------------------------------------------------- write
def q(s):
    return "'" + s.replace("'", "''") + "'"


def ident(s):
    return '"' + s.replace('"', '""') + '"'


def acl_grantees(acl):
    """grantees with EXECUTE from a proacl text array ('=X/postgres' is PUBLIC)"""
    out = []
    for e in acl:
        who, rest = e.split("=", 1)
        privs = rest.split("/", 1)[0]
        if "X" in privs:
            out.append("public" if who == "" else who)
    return out


def wrapper_sql(f, cls, guard):
    name, idargs = f["proname"], f["idargs"]
    types = idargs_types(f)
    inner = f"{name}__inner"
    nin = f["nin"]
    call_args = ", ".join(f"${i}" for i in range(1, nin + 1))
    vol = {"v": "volatile", "s": "stable", "i": "immutable"}[f["vol"]]
    if f["variadic"]:
        raise SystemExit(f"{f['sig']}: variadic functions are not wrapped by this generator")
    res = f["result"]
    if cls == "filter":
        kind, arg = FILTERS[name]
        if kind == "table":
            body = (f"  select r.* from public.{inner}({call_args}) r\n"
                    f"   where (select public.is_firm_admin()) or (select public.subuser_trusted()) or (select public.is_superadmin()) or {arg};")
        else:
            body = f"  select public.subuser_keep(public.{inner}({call_args}), {q(arg)});"
    else:
        last = f"select public.{inner}({call_args})" if res == "void" else f"select * from public.{inner}({call_args})"
        body = "  " + guard.rstrip(";") + ";\n  " + last + ";"
    grantees = [g for g in acl_grantees(f["acl"])]
    lines = [
        f"-- {f['sig']}: {cls}",
        "do $r$ begin",
        f"  if to_regprocedure({q('public.' + inner + '(' + types + ')')}) is null then",
        f"    alter function public.{name}({types}) rename to {inner};",
        "  end if;",
        "end $r$;",
        f"create or replace function public.{name}({f['args']})",
        f" returns {res} language sql {vol} security definer set search_path = public, pg_temp as $w$",
        body,
        "$w$;",
        f"revoke all on function public.{name}({types}) from public, anon, authenticated;",
    ]
    if grantees:
        lines.append(f"grant execute on function public.{name}({types}) to {', '.join(grantees)};")
    lines += [
        f"revoke execute on function public.{inner}({types}) from public, anon, authenticated;",
        f"comment on function public.{name}({types}) is {q('subusers guard: ' + cls + ' (migration 288); the body is ' + inner)};",
        "",
    ]
    return "\n".join(lines)


def idargs_types(f):
    """'uuid,text' from the regprocedure text 'name(uuid,text)'"""
    return f["sig"][len(f["proname"]) + 1:-1]


def header(num, what, why_lines, after):
    return "\n".join([
        f"-- Migration {num} ({TODAY}, branch next-subusers-db). Written, NOT run: the owner reads it and runs it on staging. AFTER {after}.",
        f"-- Sub-users phase 1 (database): {what}",
        *[f"-- {l}" for l in why_lines],
        "-- GENERATED by server/security/subusers/gen_subusers.py from staging's catalogue (catalogue-snapshot.json, read with",
        f"-- SELECTs only on {TODAY}). Do not edit by hand: change the generator and run it again.",
        "begin;",
        "set local lock_timeout = '10s';",
        "",
    ])


def write_287(pols, snap, report):
    marker = "subusers: client scope (migration 287)"
    changed = [p for p, *_ in pols]
    L = [header(287, "every policy that reads or writes a client's rows, narrowed to the person's clients.", [
        "Why: today every member sees every client of the firm (all policies test the firm only). After this file a policy",
        "also asks: is the caller an Admin (is_firm_admin(): an active owner), or is the row's client one of theirs",
        "(my_clients() / my_books() / my_gstins(), from member_clients)? Admins (owners) pass the first test, so the owner path",
        "is the same as before. Existing staff were given every client by 286's backfill, so nobody loses a row on the day.",
        "FinCom staff: every `or is_superadmin()` stays. Service role, postgres, cron, ml_worker: RLS does not apply to them.",
        f"{len(changed)} policies are dropped and created again with the SAME name, command and roles: (old test) and (scope).",
        "Also: fb_my_books() (FinCom Books' own book list, used by the 21 fb_* policies) gets the same narrowing for non-owners,",
        "and a trigger makes a client's deleted flag (trash / restore) Admin-only (design §2; staff could do it before).",
        "call_room_visible() (the call_* tables and call files) also asks for the room's client, so a client's video calls,",
        "their messages, recordings and transcripts are seen only by the client's people (a room with no client: as before).",
        "ADD-ONLY in effect: no table, column or row changes. Guarded: each policy must still have staging's text (md5 of its",
        "USING|CHECK) or this file's comment (so it is safe twice). Runs after 286 (its functions present).",
    ], "286"),
        "do $guard$",
        "declare bad text;",
        "begin",
        "  if to_regprocedure('public.my_clients()') is null or to_regprocedure('public.my_books()') is null",
        "     or to_regprocedure('public.my_gstins()') is null or to_regprocedure('public.is_firm_admin()') is null then",
        "    raise exception 'migration 287 runs after 286 (migration-286-subusers-foundation.sql). Nothing was changed';",
        "  end if;",
        "  select string_agg(v.s || '.' || v.t || ' ' || v.n, ', ') into bad",
        "    from (values",
    ]
    vals = [f"      ({q(p['schemaname'])}, {q(p['tablename'])}, {q(p['policyname'])}, {q(p['md5'])})" for p in changed]
    L.append(",\n".join(vals))
    L += [
        "    ) v(s, t, n, m)",
        "   where not exists (select 1 from pg_policies x join pg_policy y on y.polname = x.policyname",
        "                       and y.polrelid = (quote_ident(x.schemaname) || '.' || quote_ident(x.tablename))::regclass",
        "                      where x.schemaname = v.s and x.tablename = v.t and x.policyname = v.n",
        "                        and (md5(coalesce(x.qual, '') || '|' || coalesce(x.with_check, '')) = v.m",
        f"                             or coalesce(obj_description(y.oid, 'pg_policy'), '') = {q(marker)}));",
        "  if bad is not null then",
        "    raise exception 'migration 287: these policies are not the text it was written against (or are missing): %. Nothing was changed. Run gen_subusers.py --fetch again', bad;",
        "  end if;",
        "end $guard$;",
        "",
    ]
    for p, rule, using, check, why in pols:
        tbl = f"{p['schemaname']}.{p['tablename']}"
        L.append(f"-- {tbl} {p['policyname']} ({p['cmd']}): {rule}: {why}")
        L.append(f"drop policy if exists {ident(p['policyname'])} on {tbl};")
        s = f"create policy {ident(p['policyname'])} on {tbl} as {p['permissive'].lower()} for {p['cmd'].lower()} to {', '.join(p['roles'])}"
        if using is not None:
            s += f"\n  using ({using})"
        if check is not None:
            s += f"\n  with check ({check})"
        L.append(s + ";")
        L.append(f"comment on policy {ident(p['policyname'])} on {tbl} is {q(marker)};")
        L.append("")
    FB_MY_BOOKS, FB_MY_BOOKS_OLD = fb_sql(snap)
    CALL_ROOM, CALL_ROOM_OLD = call_room_sql(snap)
    L += [FB_MY_BOOKS, CALL_ROOM, CLIENTS_DELETE, "notify pgrst, 'reload schema';", "commit;", ""]
    (HERE / "migration-287-subusers-policies.sql").write_text("\n".join(L))

    # rollback: the snapshot's own text back
    R = [f"-- Rollback of migration 287 (sub-users policies). NOT a migration: run by hand only if 287 has to be taken back,",
         "-- AFTER rollback-288 and rollback-289. Puts back every policy 287 changed with staging's text as read on " + TODAY + ",",
         "-- and fb_my_books() as it was. Every member then sees every client of the firm again (the state before 287).",
         "-- GENERATED by gen_subusers.py. Safe to run twice.", "begin;", "set local lock_timeout = '10s';", ""]
    for p, *_ in pols:
        tbl = f"{p['schemaname']}.{p['tablename']}"
        R.append(f"drop policy if exists {ident(p['policyname'])} on {tbl};")
        s = f"create policy {ident(p['policyname'])} on {tbl} as {p['permissive'].lower()} for {p['cmd'].lower()} to {', '.join(p['roles'])}"
        if p["qual"] is not None:
            s += f"\n  using ({p['qual']})"
        if p["with_check"] is not None:
            s += f"\n  with check ({p['with_check']})"
        R.append(s + ";")
    R += ["", FB_MY_BOOKS_OLD, CALL_ROOM_OLD, CLIENTS_DELETE_OLD, "notify pgrst, 'reload schema';", "commit;", ""]
    (HERE / "rollback-287-subusers-policies.sql").write_text("\n".join(R))


CLIENTS_DELETE = """-- a client's deleted flag (move to trash, restore): Admin only (design §2). The service role and FinCom staff as before
create or replace function public.clients_delete_admin_only() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if new.deleted is distinct from old.deleted and auth.uid() is not null and not public.is_firm_admin() and not public.is_superadmin() then
    raise exception 'admin_only' using errcode = '42501', hint = 'Only an Admin can move a client to the trash or bring it back.';
  end if;
  return new;
end $f$;
revoke all on function public.clients_delete_admin_only() from public, anon, authenticated;
drop trigger if exists clients_delete_admin_only on public.clients;
create trigger clients_delete_admin_only before update of deleted on public.clients for each row execute function public.clients_delete_admin_only();
"""
CLIENTS_DELETE_OLD = """drop trigger if exists clients_delete_admin_only on public.clients;
drop function if exists public.clients_delete_admin_only();
"""


def fb_sql(snap):
  b = {x["sig"]: x for x in snap["bodies"]}["fb_my_books()"]
  FB_MY_BOOKS_OLD_BODY, FB_MY_BOOKS_MD5 = b["prosrc"], b["md5"]
  FB_MY_BOOKS = f"""-- fb_my_books(): FinCom Books' book list (book grants, fb_grants) also narrowed to the person's clients for non-owners
do $fb$ begin
  if to_regprocedure('public.fb_my_books()') is null then raise notice 'migration 287: no fb_my_books() here; skipped'; return; end if;
  if not exists (select 1 from pg_proc p where p.oid = 'public.fb_my_books()'::regprocedure
                  and (md5(p.prosrc) = '{FB_MY_BOOKS_MD5}' or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'fb my books, narrowed to my clients (migration 287)')) then
    raise exception 'migration 287: fb_my_books() is not the text staging runs. Nothing was changed';
  end if;
end $fb$;
create or replace function public.fb_my_books() returns setof uuid language sql stable security definer set search_path = public, pg_temp as $function$
  select b.book_id from fb_books b
   where b.firm_id = my_firm()
     and (not exists (select 1 from fb_grants g where g.book_id = b.book_id)
          or exists (select 1 from fb_grants g where g.book_id = b.book_id and g.user_id = auth.uid() and (g.valid_until is null or g.valid_until > now()))
          or fb_is_owner())
     and (fb_is_owner() or b.client_id = any(array(select public.my_clients())))   -- 287
$function$;
revoke all on function public.fb_my_books() from public, anon;
grant execute on function public.fb_my_books() to authenticated, service_role;
comment on function public.fb_my_books() is 'fb my books, narrowed to my clients (migration 287)';
"""
  FB_MY_BOOKS_OLD = f"""create or replace function public.fb_my_books() returns setof uuid language sql stable security definer set search_path = public, pg_temp as $function${FB_MY_BOOKS_OLD_BODY}$function$;
comment on function public.fb_my_books() is null;
"""
  return FB_MY_BOOKS, FB_MY_BOOKS_OLD


def call_room_sql(snap):
    b = {x["sig"]: x for x in snap["bodies"]}["call_room_visible(uuid)"]
    mark = "call room visible, and its client is mine (migration 287)"
    new = f"""-- call_room_visible(): a room tied to a client only for the client's people (call_messages, call_pieces, call_captions,
-- call_participants, call_consents, call_recordings, call_transcripts and the call-recordings/call-files folders use it).
-- Before 287 a room with no batch (every client call) was visible to the whole firm.
do $cr$ begin
  if not exists (select 1 from pg_proc p where p.oid = 'public.call_room_visible(uuid)'::regprocedure
                  and (md5(p.prosrc) = '{b["md5"]}' or coalesce(obj_description(p.oid, 'pg_proc'), '') = '{mark}')) then
    raise exception 'migration 287: call_room_visible() is not the text staging runs. Nothing was changed. Run gen_subusers.py --fetch again';
  end if;
end $cr$;
create or replace function public.call_room_visible(p_room uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((select public.call_batch_visible(r.batch_id)
                          and (r.client_id is null or public.is_firm_admin() or r.client_id = any(array(select public.my_clients())))   -- 287
                     from public.call_rooms r where r.id = p_room), false)
$function$;
comment on function public.call_room_visible(uuid) is '{mark}';
"""
    old = f"""create or replace function public.call_room_visible(p_room uuid) returns boolean language sql stable security definer set search_path = public, pg_temp as $function${b["prosrc"]}$function$;
comment on function public.call_room_visible(uuid) is null;
"""
    return new, old


def write_288(rows):
    wrapped = [(f, c, g) for f, c, g, _ in rows if g is not None or c == "filter"]
    for f, c, g in wrapped:
        if f["hard_deps"]:
            raise SystemExit(f"{f['sig']}: a view or SQL-body function depends on it by OID; the wrapper would be skipped. Review by hand")
        if f["owner"] != "postgres":
            raise SystemExit(f"{f['sig']}: owned by {f['owner']}, not postgres")
    L = [header(288, "one guard line in front of every RPC that touches a client (and Admin-only ones).", [
        "Why: SECURITY DEFINER functions skip RLS; each checks my_firm() itself and none checks the client. Each function in",
        "rpc-scope.json whose class guards is renamed to <name>__inner (same OID, body untouched, authenticated may no longer",
        "call it) and a wrapper of the same name, arguments, defaults, result and volatility takes its place: first the guard",
        "(assert_client / assert_book / assert_row / assert_admin ...), then the body. Internal callers and cron go through",
        "the wrapper and pass (assert_* lets through calls with no person: service role, postgres, cron). Policies and",
        "triggers that bind a function by OID keep calling the body. Admins (owners) and FinCom staff pass every guard, so",
        "the owner path is unchanged; firm-wide reads (trust_stats, tally_connect_status, tally_progress_now ...) are narrowed",
        f"to the person's clients for sub-users only. {len(wrapped)} functions wrapped.",
        "Guarded: each function must still have staging's arguments and result (md5) or be this file's wrapper. Safe twice.",
    ], "286 and 287"),
        "do $guard$",
        "declare bad text;",
        "begin",
        "  if to_regprocedure('public.assert_client(text)') is null or to_regprocedure('public.assert_row(text,text)') is null",
        "     or to_regprocedure('public.subuser_keep(jsonb,text)') is null then",
        "    raise exception 'migration 288 runs after 286 (migration-286-subusers-foundation.sql). Nothing was changed';",
        "  end if;",
        "  select string_agg(v.s, ', ') into bad from (values",
        ",\n".join(f"    ({q(f['sig'])}, {q(f['shape_md5'])})" for f, _, _ in wrapped),
        "  ) v(s, m)",
        "  where not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.' || v.s)",
        "                      and md5(pg_get_function_arguments(p.oid) || '|' || pg_get_function_result(p.oid)) = v.m);",
        "  if bad is not null then",
        "    raise exception 'migration 288: these functions are missing or changed shape since the catalogue was read: %. Nothing was changed. Run gen_subusers.py --fetch again', bad;",
        "  end if;",
        "end $guard$;",
        "",
    ]
    for f, c, g in wrapped:
        L.append(wrapper_sql(f, c, g))
    L += ["notify pgrst, 'reload schema';", "commit;", ""]
    (HERE / "migration-288-subusers-rpc-guards.sql").write_text("\n".join(L))

    R = ["-- Rollback of migration 288 (sub-users RPC guards). NOT a migration: run by hand only if 288 has to be taken back,",
         "-- BEFORE rollback-287 and AFTER rollback-289. For each wrapped function: the wrapper is dropped, <name>__inner gets its",
         "-- name back and its grants as staging had them. Only where <name>__inner exists (else the function was never wrapped).",
         "-- GENERATED by gen_subusers.py. Safe to run twice.", "begin;", "set local lock_timeout = '10s';", ""]
    for f, c, g in wrapped:
        types, name = idargs_types(f), f["proname"]
        grants = acl_grantees(f["acl"])
        R += [
            "do $r$ begin",
            f"  if to_regprocedure({q('public.' + name + '__inner(' + types + ')')}) is not null then",
            f"    drop function if exists public.{name}({types});",
            f"    alter function public.{name}__inner({types}) rename to {name};",
            f"    revoke all on function public.{name}({types}) from public, anon, authenticated;",
            (f"    grant execute on function public.{name}({types}) to {', '.join(grants)};" if grants else ""),
            "  end if;",
            "end $r$;",
        ]
    R += ["notify pgrst, 'reload schema';", "commit;", ""]
    (HERE / "rollback-288-subusers-rpc-guards.sql").write_text("\n".join(l for l in R if l != ""))


def write_scope(rows, report):
    scope = {"read_at": TODAY, "project": "staging", "classes": {
        "client": "assert_client(<client argument>)", "book": "assert_book(<book argument>)", "books": "assert_books(<books>)",
        "row:<kind>": "assert_row(<kind>, <row id>): the row's client", "rows:<kind>": "assert_rows(<kind>, <ids>)",
        "jsonrows": "assert_rows_json(<rows>, 'client_id')", "custom": "a guard of its own (see guard)",
        "admin": "assert_admin(): Admin (owner) or FinCom staff only", "filter": "firm-wide read, output narrowed to my_clients()",
        "self": "the person's own or firm-level without client data: unchanged", "helper": "used by policies/functions: unchanged",
        "platform": "FinCom staff (is_superadmin inside) or own support/tax: unchanged", "key": "drop-key agents: unchanged",
        "trigger": "trigger function: cannot be called as an RPC", "subusers": "made by 286-290, guards of its own"},
        "functions": {}}
    for f, c, g, why in rows:
        scope["functions"][f["sig"]] = {"class": c, "why": why, **({"guard": g} if g else {}),
                                        "mode": "work" if f["writes"] else "read"}
    for sig, c in NEW_FUNCS.items():
        scope["functions"][sig] = {"class": c, "why": "made by the sub-users migrations"}
    (HERE / "rpc-scope.json").write_text(json.dumps(scope, indent=1, sort_keys=True) + "\n")
    pol = {}
    for p, rule, why in report:
        pol.setdefault(rule, []).append(f"{p['schemaname']}.{p['tablename']} {p['policyname']} ({p['cmd']}): {why}")
    (HERE / "policy-scope.json").write_text(json.dumps({"read_at": TODAY, "policies": pol}, indent=1, sort_keys=True) + "\n")


def write_catalogue_test(rows, scope_rows):
    known = sorted([f["sig"] for f, *_ in rows] + list(NEW_FUNCS))
    guarded = sorted(f["sig"] for f, c, g, _ in rows if g is not None or c == "filter")
    admin = sorted(f["sig"] for f, c, g, _ in rows if c == "admin")
    L = [
        "-- Sub-users catalogue test (design §6.1). Read-only: SELECTs only, safe on staging or a branch at any time.",
        "-- Run after 286-289. One row per check: PASS or FAIL and what failed. CI fails on any FAIL row.",
        "-- GENERATED by server/security/subusers/gen_subusers.py (the lists below come from rpc-scope.json).",
        "with known(sig) as (values",
        ",\n".join(f"  ({q(s)})" for s in known),
        "), guarded(sig) as (values",
        ",\n".join(f"  ({q(s)})" for s in guarded),
        "), admin(sig) as (values",
        ",\n".join(f"  ({q(s)})" for s in admin),
        "),",
        "fns as (",
        "  select p.oid, p.oid::regprocedure::text as sig, p.proname, p.prosrc from pg_proc p",
        "   where p.pronamespace = 'public'::regnamespace and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')",
        "     and p.proname not like '%\\_\\_inner'),",
        "c1 as (  -- every definer function authenticated may run is in rpc-scope.json",
        "  select 'every definer RPC is in rpc-scope.json' as test, string_agg(f.sig, ', ' order by f.sig) as bad",
        "    from fns f where not exists (select 1 from known k where k.sig = f.sig)),",
        "c2 as (  -- each guarded one is a wrapper (its __inner exists, authenticated cannot run the __inner) with an assert or filter",
        "  select 'every guarded RPC has its guard' as test, string_agg(g.sig, ', ' order by g.sig) as bad",
        "    from guarded g left join fns f on f.sig = g.sig",
        "   where f.oid is null",
        "      or to_regprocedure('public.' || replace(g.sig, f.proname || '(', f.proname || '__inner(')) is null",
        "      or has_function_privilege('authenticated', to_regprocedure('public.' || replace(g.sig, f.proname || '(', f.proname || '__inner(')), 'execute')",
        "      or f.prosrc !~ '(assert_[a-z_]+|subuser_keep|my_clients)\\('),",
        "c3 as (",
        "  select 'every Admin-only RPC calls assert_admin' as test, string_agg(a.sig, ', ') as bad",
        "    from admin a left join fns f on f.sig = a.sig where f.oid is null or f.prosrc !~ 'assert_admin\\('),",
        "c4 as (  -- every policy for people on a table with client_id/book_id/gstin names a scope function",
        "  select 'every client/book/gstin policy is scoped' as test,",
        "         string_agg(x.tablename || '.' || x.policyname, ', ' order by x.tablename, x.policyname) as bad",
        "    from pg_policies x",
        "   where x.schemaname = 'public' and x.roles && array['authenticated', 'public']::name[]",
        "     and x.tablename not in ('members', 'firms')",
        "     and exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = x.tablename",
        "                  and c.column_name in ('client_id', 'book_id', 'gstin'))",
        "     and coalesce(x.qual, '') || coalesce(x.with_check, '') !~ '(my_clients|my_books|my_gstins|fb_my_books|is_firm_admin)\\('",
        "     and not (x.cmd = 'INSERT' and x.tablename = 'clients')),",
        "c5 as (",
        "  select 'nobody but the service role may write member_clients' as test,",
        "         string_agg(distinct g.grantee || ' ' || g.privilege_type, ', ') as bad",
        "    from information_schema.role_table_grants g",
        "   where g.table_schema = 'public' and g.table_name in ('member_clients', 'access_asks')",
        "     and g.grantee in ('anon', 'authenticated', 'PUBLIC') and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')),",
        "c6 as (",
        "  select 'member_clients has RLS and no write policy' as test,",
        "         case when not (select relrowsecurity from pg_class where oid = 'public.member_clients'::regclass) then 'RLS off'",
        "              else (select string_agg(policyname, ', ') from pg_policies where schemaname = 'public' and tablename = 'member_clients' and cmd <> 'SELECT') end as bad),",
        "c7 as (",
        "  select 'a held posting is not counted for the bridge (tally_post_count_for, 289)' as test,",
        "         case when coalesce((select (length(p.prosrc) - length(replace(p.prosrc, 'j.access_held_at is null', ''))) / length('j.access_held_at is null')",
        "                               from pg_proc p where p.oid = to_regprocedure('public.tally_post_count_for(uuid,text,boolean)')), 0) < 3",
        "              then 'tally_post_count_for does not skip held postings in its three counts' end as bad),",
        "c8 as (",
        "  select 'a call room tied to a client needs the client (call_room_visible, 287)' as test,",
        "         case when coalesce((select p.prosrc from pg_proc p where p.oid = to_regprocedure('public.call_room_visible(uuid)')), '') !~ 'my_clients\\('",
        "              then 'call_room_visible does not ask my_clients()' end as bad)",
        "select case when bad is null then 'PASS' else 'FAIL' end as result, test, bad from (",
        "  select * from c1 union all select * from c2 union all select * from c3 union all select * from c4",
        "  union all select * from c5 union all select * from c6 union all select * from c7 union all select * from c8) t",
        "order by result desc, test;",
        "",
    ]
    (HERE / "tests" / "catalogue-check.sql").write_text("\n".join(L))


def guard_spec(f, c, g):
    """'pos:kind;...' for the security test: which argument gets the other client's value, and of what kind"""
    if c in ("admin", "filter") or g is None:
        return ""
    if f["proname"] == "record_merge":
        return "1:lit:client;2:client"
    out = []
    for m in re.finditer(r"assert_(client|book|books|rows_json)\(\$(\d+)", g):
        out.append(f"{m.group(2)}:{ {'rows_json': 'jsonrows'}.get(m.group(1), m.group(1)) }")
    for m in re.finditer(r"assert_(row|rows)\('([a-z_]+)', \$(\d+)", g):
        out.append(f"{m.group(3)}:{m.group(1)}:{m.group(2)}")
    return ";".join(out)


def write_security_test(rows, report, snap):
    cols = table_cols(snap)
    rules = {}
    for p, rule, why in report:
        if p["schemaname"] == "public" and rule in ("client", "book", "gstin", "parent", "clients", "activity", "admin", "fb", "room"):
            rules[p["tablename"]] = rule
    tvals = []
    for t in sorted(rules):
        c, rule = cols[t], rules[t]
        if rule == "admin":
            key = ""
        elif t == "clients":
            key = "id"
        elif rule == "room":
            key = "room_id"
        elif "client_id" in c and c["client_id"][0] == "text" and rule != "book":
            key = "client_id"
        else:
            key = next((k for k in ("book_id", "gstin", "job_id", "register_id", "mismatch_id", "connection_id", "row_id") if k in c), "")
        tvals.append(f"    array[{q(t)}, {q(key)}, {q(rule)}]")
    fvals = []
    for f, c, g, _ in rows:
        if g is None and c != "filter":
            continue
        fvals.append(f"    array[{q(f['proname'])}, {q(idargs_types(f))}, {q(c)}, {q(guard_spec(f, c, g))}]")
    body = (HERE / "tests" / "security-test.template.sql").read_text()
    body = body.replace("--@TABLES@", ",\n".join(tvals)).replace("--@FUNCS@", ",\n".join(fvals))
    (HERE / "tests" / "security-test.sql").write_text(body)


def main():
    snap = fetch() if "--fetch" in sys.argv else json.loads(SNAP.read_text())
    pols, report = plan_policies(snap)
    rows = plan_functions(snap)
    bad_p = [(p, why) for p, rule, why in report if rule == "UNCLASSIFIED"]
    bad_f = [f["sig"] for f, c, *_ in rows if c == "UNCLASSIFIED"]
    (HERE / "tests").mkdir(exist_ok=True)
    write_287(pols, snap, report)
    write_288(rows)
    write_scope(rows, report)
    write_catalogue_test(rows, rows)
    write_security_test(rows, report, snap)
    counts = {}
    for _, c, *_ in rows:
        counts[c.split(":")[0]] = counts.get(c.split(":")[0], 0) + 1
    prules = {}
    for _, r, _ in report:
        prules[r] = prules.get(r, 0) + 1
    print(f"policies read {len(snap['policies'])}: changed {len(pols)}; by rule {json.dumps(prules, sort_keys=True)}")
    print(f"functions read {len(rows)}: by class {json.dumps(counts, sort_keys=True)}")
    if bad_p or bad_f:
        for p, why in bad_p:
            print("UNCLASSIFIED policy:", p["schemaname"], p["tablename"], p["policyname"], why)
        for s in bad_f:
            print("UNCLASSIFIED function:", s)
        sys.exit(1)


if __name__ == "__main__":
    main()
