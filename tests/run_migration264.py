"""python3 run_migration264.py - migration 264 (next-ttfv): time-to-first-value milestones, on a throwaway PostgreSQL
(pg_stand; nothing of a real database is touched). Made-up firms at each step: the backfill keeps what can be worked out
(Tally answering from tally_companies.first_seen, the first link from tally_companies / tally_links / tally_connect_steps,
the 7 days before the link day from tally_days, clamped to a book's first day), leaves the rest unknown (no row); a
re-link later never moves a kept time; ttfv_mark only for the caller's own firm, health only after the 7 days; grants,
SECURITY DEFINER; ttfv_firms' rows (test firms left out, the period); twice is the same; another function of its names
stops 264."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M264 = os.path.join(HERE, "..", "server", "console", "migration-264-ttfv.sql")
U = lambda n: "00000000-0000-4000-8000-%012d" % n
FA, FB, FC, FD, FT, FOLD = U(1), U(2), U(3), U(4), U(5), U(6)      # A all the way, B linked not read, C bridge only, D signed up, T test, OLD outside 30 days
UA, UB = U(11), U(12)
BA, BB = U(21), U(22)
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG264_PORT") or 55764))
try:
    db.sql("""alter table firms add column created_at timestamptz not null default now(), add column is_test boolean not null default false;
      create role service_role bypassrls;
      grant usage on schema auth to authenticated, anon, service_role; grant select on members to authenticated;
      create table tally_companies (firm_id uuid, company text, client_id text, first_seen timestamptz not null default now(), last_seen timestamptz,
        linked_at timestamptz, book_id uuid, primary key (firm_id, company));
      create table tally_links (firm_id uuid, book_id uuid, company_name text, state text default 'linked', linked_at timestamptz);
      create table tally_connect_steps (id bigserial primary key, firm_id uuid not null, user_id uuid, at timestamptz not null default now(), step text not null, detail text);
      create table tally_devices (id uuid primary key, firm_id uuid, name text, revoked boolean not null default false, info jsonb default '{}');
      create table tally_days (book_id uuid, firm_id uuid, day date, n integer default 0, at timestamptz not null default now(), primary key (book_id, day));""")
    # (India's date of '2026-12-10 06:00+00' is 10-Dec: the 7 days before it are 3-Dec to 9-Dec)
    db.sql("""insert into firms (id, name, created_at, is_test) values
        ('%s', 'Alpha & Co', '2026-12-10 05:00+00', false), ('%s', 'Beta Associates', '2026-12-10 05:00+00', false),
        ('%s', 'Gamma LLP', now() - interval '2 hours', false), ('%s', 'Delta & Co', now() - interval '1 hour', false),
        ('%s', 'FinCom Test', now() - interval '1 day', true), ('%s', 'Old Firm', now() - interval '60 days', false);
      insert into members values ('%s', '%s', 'A', 'owner', true), ('%s', '%s', 'B', 'owner', true);""" % (FA, FB, FC, FD, FT, FOLD, UA, FA, UB, FB))
    db.sql("""insert into tally_companies (firm_id, company, first_seen, linked_at, book_id) values
        ('%s', 'Alpha Client', '2026-12-10 05:02+00', '2026-12-10 06:00+00', '%s'), ('%s', 'Alpha Other', '2026-12-10 05:01+00', null, null),
        ('%s', 'Beta Client', '2026-12-10 05:10+00', '2026-12-10 06:00+00', '%s'), ('%s', 'Gamma Client', now() - interval '100 minutes', null, null);
      insert into tally_links (firm_id, book_id, company_name, linked_at) values ('%s', '%s', 'Alpha Client', '2026-12-10 05:58+00');
      insert into tally_connect_steps (firm_id, at, step, detail) values ('%s', now() - interval '90 minutes', 'paired', 'OFFICE-PC user ravi'), ('%s', '2026-12-10 05:59+00', 'linked', null);
      insert into tally_devices values ('%s', '%s', 'OFFICE-PC', false), ('%s', '%s', 'OLD-PC', true);
      insert into tally_books (book_id, firm_id, client_id, from_date) values ('%s', '%s', 'c1', '2026-04-01'), ('%s', '%s', 'c2', '2026-04-01');
      insert into tally_days (book_id, firm_id, day, at) select '%s', '%s', d::date, ('2026-12-10 06:0' || (extract(day from d)::int %% 7) || '+00')::timestamptz from generate_series('2026-12-03'::date, '2026-12-09', '1 day') d;
      insert into tally_days (book_id, firm_id, day, at) select '%s', '%s', d::date, '2026-12-10 06:20+00' from generate_series('2026-12-05'::date, '2026-12-09', '1 day') d;"""
      % (FA, BA, FA, FB, BB, FC, FA, BA, FC, FA, U(31), FC, U(32), FC, BA, FA, BB, FB, BA, FA, BB, FB))

    # a firm that signed up over 366 days ago: never looked at (the report cannot show it)
    db.sql("insert into firms (id, name, created_at) values ('%s', 'Ancient & Co', now() - interval '400 days'); insert into tally_companies (firm_id, company, first_seen, linked_at, book_id) values ('%s', 'Ancient Client', now() - interval '399 days', now() - interval '399 days', null)" % (U(8), U(8)))
    db.sql(open(M264).read()); db.sql(open(M264).read())
    ok(db.one("select count(*) from ttfv_marks where firm_id = '%s'" % U(8)) == "0", "a firm that signed up over 366 days ago: not looked at")
    ok(True, "264 twice (idempotent)")
    kept = {(r["firm_id"], r["step"]): (r["at"], r["source"]) for r in db.rows("select firm_id, step, to_char(at at time zone 'UTC', 'YYYY-MM-DD HH24:MI') at, source from ttfv_marks")}
    ok(kept.get((FA, "tally_answering")) == ("2026-12-10 05:01", "backfill"), "Tally answering: the first company a bridge named (%s)" % (kept.get((FA, "tally_answering")),))
    ok(kept.get((FA, "company_linked"), ("",))[0] == "2026-12-10 05:58", "the first link: least of the three sources (%s)" % (kept.get((FA, "company_linked")),))
    ok(kept.get((FA, "days_read"), ("",))[0] == "2026-12-10 06:06", "7 days read: when the last of 3-Dec..9-Dec came (%s)" % (kept.get((FA, "days_read")),))
    ok((FB, "company_linked") in kept and (FB, "days_read") not in kept, "Beta: linked, 2 of the 7 days missing: days read unknown")
    ok((FC, "tally_answering") in kept and (FC, "company_linked") not in kept, "Gamma: Tally answering only")
    ok(not any(k[0] == FD for k in kept) and not any(k[1] in ("firm_set_up", "health_opened") for k in kept),
       "Delta and the two app-only steps: no row (unknown, never zero)")
    ok(all(v[1] == "backfill" for v in kept.values()), "the migration's rows are marked backfill")

    # a later re-link never moves a kept time; Beta's missing days come: worked out now
    db.sql("update tally_companies set linked_at = now() where firm_id = '%s'; insert into tally_days (book_id, firm_id, day, at) values ('%s', '%s', '2026-12-03', '2026-12-10 07:00+00'), ('%s', '%s', '2026-12-04', '2026-12-10 07:05+00')" % (FA, BB, FB, BB, FB))
    n = db.one("select ttfv_capture()")
    ok(db.one("select to_char(at at time zone 'UTC', 'HH24:MI') from ttfv_marks where firm_id = '%s' and step = 'company_linked'" % FA) == "05:58", "a re-link later: the kept time stays")
    ok(n == "1" and db.one("select to_char(at at time zone 'UTC', 'HH24:MI') || ' ' || source from ttfv_marks where firm_id = '%s' and step = 'days_read'" % FB) == "07:05 worked_out",
       "Beta's last days came: days read kept at the last one, worked_out (%s)" % n)

    # a book whose Tally books start after the 7-day window: clamped to its first day
    db.sql("""insert into firms (id, name, created_at) values ('%s', 'Epsilon', now() - interval '3 hours');
      insert into tally_books (book_id, firm_id, client_id, from_date) values ('%s', '%s', 'c9', '2026-12-08');
      insert into tally_links (firm_id, book_id, company_name, linked_at) values ('%s', '%s', 'New Co', '2026-12-10 06:00+00');
      insert into tally_days (book_id, firm_id, day, at) values ('%s', '%s', '2026-12-08', '2026-12-10 06:03+00'), ('%s', '%s', '2026-12-09', '2026-12-10 06:04+00');"""
      % (U(7), U(23), U(7), U(7), U(23), U(23), U(7), U(23), U(7)))
    db.one("select ttfv_capture('%s')" % U(7))
    ok(db.one("select to_char(at at time zone 'UTC', 'HH24:MI') from ttfv_marks where firm_id = '%s' and step = 'days_read'" % U(7)) == "06:04", "books starting 8-Dec: only 8-Dec and 9-Dec needed")

    # the app's marks: own firm only; health only after the 7 days
    ok(db.one("select ttfv_mark('client_opened')", uid=UB) == "t", "Beta (7 days read): its Overview opened is kept as the health check")
    ok(db.one("select source from ttfv_marks where firm_id = '%s' and step = 'health_opened'" % FB) == "client_page", "   source client_page")
    db.sql("insert into members values ('%s', '%s', 'C', 'owner', true)" % (U(13), FC))
    ok(db.one("select ttfv_mark('health_opened')", uid=U(13)) == "f" and db.one("select count(*) from ttfv_marks where firm_id = '%s' and step = 'health_opened'" % FC) == "0",
       "Gamma (no link): the health check is not kept (false)")
    ok(db.one("select ttfv_mark('firm_set_up')", uid=UA) == "t" and db.one("select ttfv_mark('firm_set_up')", uid=UA) == "t"
       and db.one("select count(*) from ttfv_marks where firm_id = '%s' and step = 'firm_set_up'" % FA) == "1", "firm set up: kept once")
    for bad, who in (("signed_up", UA), ("days_read", UA)):
        try: db.sql("select ttfv_mark('%s')" % bad, uid=who); ok(False, "a step the app may not mark: %s" % bad)
        except RuntimeError as e: ok("unknown step" in str(e), "a step the app may not mark is refused: %s" % bad)
    try: db.sql("set role authenticated; select ttfv_mark('firm_set_up')"); ok(False, "no sign-in: refused")
    except RuntimeError as e: ok("not allowed" in str(e), "no sign-in (no firm): refused")
    db.sql("set fincom.uid = '%s'; set role authenticated; select ttfv_mark('health_opened');" % UA)
    ok(db.one("select step from ttfv_marks where firm_id = '%s' and step = 'health_opened'" % FA) == "health_opened", "as the authenticated role: allowed (its own firm)")

    pv = {r: "".join("t" if db.one("select has_function_privilege('%s', 'public.%s', 'execute')" % (r, f)) == "t" else "f"
                     for f in ("ttfv_capture(uuid,text)", "ttfv_firms(integer)", "ttfv_mark(text)")) for r in ("anon", "authenticated", "service_role")}
    ok(pv == {"anon": "fff", "authenticated": "fft", "service_role": "ttt"}, "grants: capture and the figures service role only; mark signed-in members (%s)" % pv)
    tp = {r: db.one("select has_table_privilege('%s', 'public.ttfv_marks', 'select')" % r) for r in ("anon", "authenticated", "service_role")}
    ok(tp == {"anon": "f", "authenticated": "f", "service_role": "t"} and db.one("select relrowsecurity from pg_class where relname = 'ttfv_marks'") == "t", "ttfv_marks: RLS on, service role only (%s)" % tp)
    sd = db.rows("select proname, prosecdef, array_to_string(proconfig, ',') cfg from pg_proc where proname like 'ttfv\\_%'")
    ok(len(sd) == 3 and all(x["prosecdef"] == "t" and "search_path=public, pg_temp" in x["cfg"] for x in sd), "SECURITY DEFINER, search_path public, pg_temp")

    j = json.loads(db.one("set role service_role; select ttfv_firms(30)"))
    names = sorted(f["name"] for f in j["firms"])
    # (Alpha and Beta signed up on 10-Dec-2026: inside 30 days only while the test runs before 9-Jan-2027; the period is checked with 366)
    j366 = json.loads(db.one("select ttfv_firms(366)"))
    n366 = sorted(f["name"] for f in j366["firms"])
    ok("FinCom Test" not in n366 and "Old Firm" in n366 and "Old Firm" not in names and "Gamma LLP" in names, "ttfv_firms: test firms left out; the period (%s)" % names)
    g = next(f for f in j["firms"] if f["name"] == "Gamma LLP")
    ok(g["bridges"] == 1 and g["last_step"] == "paired" and g["company_linked"] is None and g["tally_answering"] and "detail" not in g and "OFFICE" not in json.dumps(j),
       "a firm's row: bridges (removed left out), the last connect step as a code, unknown as null, no computer or login names (%s)" % g)

    db.sql("drop function public.ttfv_firms(integer); create function public.ttfv_firms(p integer) returns jsonb language sql as $$ select '{}'::jsonb $$; comment on function public.ttfv_firms(integer) is 'someone else'")
    try: db.sql(open(M264).read()); ok(False, "another function stops 264")
    except RuntimeError as e: ok("migration 264" in str(e) and "Nothing was changed" in str(e), "another function of its names stops 264, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
