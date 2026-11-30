-- migration-224-tally-progress-now.sql (30-Nov-2026, branch next-tally-progress-always; revised the same day after two
-- reviews). Written, NOT run: the owner reads it and runs it after review. Needs what staging already runs (tally_books,
-- tally_ledger_progress, tally_ledger_rounds, tally_check_days with 222's parked_at, tally_period_pulls,
-- tally_period_days, tally_days, my_firm()); the file stops, changing nothing, when one is missing.
-- Why (the owner, 30-Nov-2026, said "multiple times": "while FinCom is reading a company's masters and entries from Tally,
-- no progress bar shows at all"; he wants a bar for masters and for entries every time reading happens, and a plain
-- "Updated up to <date>"). The Tally page read the progress book by book, and only for some of the ways reading happens:
--   masters: tally_period_status's ledger, asked only for a company the computers' beats show open, every 20 s, and never
--            again in a tab where Update from Tally had been pressed once (TallyProgress.jsx mastersOf); staging's reads
--            last 0 to 50 s (tally_ledger_rounds, 23 to 30-Nov-2026), so most were over before the page looked;
--   entries: a bar only for Bring books (tally_period_pulls); the days FinCom brings by itself (the fill, gap, held,
--            delete and post days of tally_check_days, the automatic day import) had at most a line of text, and that
--            line counted days nobody was reading (staging: 905 'check' days queued, none asked since 18-Nov).
-- What 224 does. ONE read-only function for the page, for the firm of the person who asks (my_firm()), every book in
-- one call: tally_progress_now() -> {ok, at, books: [{book, client, masters, entries, upTo, upAt}]}
--   masters  {live, read, of, done, at}: live while the bridge's progress (tally_ledger_progress) is not done and was
--            told in the last 3 minutes (2 minutes for a start with nothing read yet), or while the book's latest round
--            of ledger_list batches (tally_ledger_rounds) is not complete and had a batch in the last 3 minutes; read /
--            of as told (of 0: no total known)
--   entries  {live, left, done, at}: the days in hand. left: days not read yet that FinCom reads by itself (every source
--            but 'check'; a 'check' day only once handed out today; not parked, not set aside for an upload, up to
--            today), and a going Bring books' days; done: days finished today (India's day); live while days are left
--            and one was handed out or finished in the last 5 minutes (days only waiting are not "reading")
--   upTo     the last day FinCom's copy holds complete: the last day of the unbroken run of days FinCom holds (a Day
--            Book's days in tally_days, the days read whole in tally_check_days and tally_period_days; staging's books
--            read from Tally have no tally_days row at all) from the book's start this financial year, up to YESTERDAY
--            (today is still being written in Tally); never later than the day before the first day FinCom knows it
--            lacks (an open day of any source but 'check' - fill, gap, held, retry, post, delete, future, ... - parked or
--            not, or set aside for an upload; a Bring books day not done). A book with no day of this year yet (after
--            1 April): the same for the year before. null when no such day. upAt: when FinCom last brought a day of the
--            book (a Day Book's day, a day read whole), never an entry's own time
-- Cost: every read is by book on the tables' (book_id, day) keys, the asker's firm's books only.
-- Nothing is written, nothing new is asked of a bridge or of Tally. Add-only: one function made; no table, no row, no
-- grant of any other object touched. One transaction, lock_timeout 10 s, safe twice. Tested by tests/run_migration224.py.
begin;
set local lock_timeout = '10s';

do $names$
declare bad text[] := '{}'; h text;
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_progress_now'
               and (coalesce(obj_description(p.oid, 'pg_proc'), '') <> 'tally progress now (migration 224)'
                    or pg_get_function_identity_arguments(p.oid) <> '')) then
    bad := bad || 'a function named tally_progress_now exists that is not 224''s'::text;
  end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  foreach h in array array['public.tally_books', 'public.tally_ledger_progress', 'public.tally_ledger_rounds', 'public.tally_check_days',
                           'public.tally_period_pulls', 'public.tally_period_days', 'public.tally_days'] loop
    if to_regclass(h) is null then bad := bad || ('table ' || h || ' is missing'); end if;
  end loop;
  if to_regclass('public.tally_check_days') is not null and not exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'parked_at') then
    bad := bad || 'column tally_check_days.parked_at is missing (run migration 222 first)'::text;
  end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 224: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $names$;

create or replace function public.tally_progress_now() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); today date := (now() at time zone 'Asia/Kolkata')::date; t0 timestamptz; fy date; out jsonb;
begin
  if f is null then raise exception 'only a member of a firm can read its Tally progress' using errcode = '42501'; end if;
  t0 := today::timestamp at time zone 'Asia/Kolkata';
  fy := make_date(extract(year from today)::int - case when extract(month from today) < 4 then 1 else 0 end, 4, 1);
  select coalesce(jsonb_agg(jsonb_build_object(
      'book', b.book_id, 'client', b.client_id,
      'masters', jsonb_build_object('live', m.lp_live or m.lr_live,
        'read', case when m.lp_live then lp.read when m.lr_live then lr.rows_received else coalesce(lp.read, 0) end,
        'of', case when m.lp_live then lp.of when m.lr_live then 0 else coalesce(lp.of, 0) end,
        'done', not (m.lp_live or m.lr_live) and coalesce(lp.done, false), 'at', greatest(lp.at, lr.last_seen_at)),
      'entries', jsonb_build_object('live', e.lft > 0 and coalesce(e.at > now() - interval '5 minutes', false),
        'left', e.lft, 'done', e.dn, 'at', e.at),
      'upTo', to_char(u.up, 'YYYY-MM-DD'),
      'upAt', e.upat) order by b.book_id), '[]'::jsonb)
    into out
    from tally_books b
    left join tally_ledger_progress lp on lp.book_id = b.book_id
    left join lateral (select r.rows_received, r.complete, r.last_seen_at from tally_ledger_rounds r where r.book_id = b.book_id
                        order by r.started_at desc limit 1) lr on true
    left join tally_period_pulls pp on pp.book_id = b.book_id and pp.state = 'going'
    cross join lateral (select coalesce(not lp.done and lp.at > now() - case when lp.read > 0 then interval '3 minutes' else interval '2 minutes' end, false) as lp_live,
                               coalesce(lr.complete is not true and lr.last_seen_at > now() - interval '3 minutes', false) as lr_live,
                               greatest(coalesce(b.from_date, fy), fy) as st,
                               greatest(coalesce(b.from_date, (fy - interval '1 year')::date), (fy - interval '1 year')::date) as st0) m
    -- one read of the book's days (its day checks, Bring books' days, a Day Book's days; from last year's start), and
    -- from it: the days in hand (lft: not read yet, read by FinCom by itself; dn: finished today; each day once), the
    -- first day FinCom knows it lacks (any source but 'check', parked or not, or set aside for an upload; a Bring books
    -- day not done: d1 this year, d0 from last year), the unbroken run of days held from the start up to yesterday
    -- (z1 this year with n1 days held this year, z0 last year) and when a day last came in (upat)
    cross join lateral (
      select count(*) filter (where y.hand and not y.whole)::int lft, count(*) filter (where y.hand and y.whole)::int dn, max(y.hat) at,
             min(y.day) filter (where y.lack and y.day >= m.st) d1, min(y.day) filter (where y.lack) d0,
             max(y.day) filter (where y.held and y.yr and y.g = m.st - 1) z1, count(*) filter (where y.held and y.yr)::int n1,
             max(y.day) filter (where y.held and not y.yr and y.g = m.st0 - 1) z0, max(y.upat) upat
        from (select z.*, z.day >= fy yr,
                     case when z.held then z.day - (row_number() over (partition by z.held, z.day >= fy order by z.day))::int end g
                from (select a.day, bool_or(a.hd) and a.day < today and (a.day >= m.st or a.day < fy) held, bool_or(a.lk) lack, bool_or(a.h) hand,
                             coalesce(bool_and(a.done_at is not null) filter (where a.h), false) whole,
                             max(greatest(a.asked_at, a.done_at)) filter (where a.h) hat, max(a.done_at) upat
                        -- each row once: hd held (read whole, or a Day Book's day), lk lacking, h in hand
                        from (select c.day, c.asked_at, c.done_at, c.done_at is not null hd, c.done_at is null and c.source <> 'check' lk,
                                     c.parked_at is null and c.upload_at is null and c.day <= today
                                       and ((c.done_at is null and (c.source <> 'check' or c.asked_at >= t0)) or c.done_at >= t0) h
                                from tally_check_days c where c.book_id = b.book_id and c.day >= m.st0
                              union all
                              select x.day, x.asked_at, x.done_at, x.done_at is not null, x.done_at is null and x.tally_n > 0,
                                     pp.book_id is not null and x.upload_at is null and x.tally_n > 0 and (x.done_at is null or x.done_at >= t0)
                                       and x.day between pp.fy_start and least((pp.fy_start + interval '1 year' - interval '1 day')::date, today)
                                from tally_period_days x where x.book_id = b.book_id and x.day >= m.st0
                              union all
                              select d.day, null, d.at, true, false, false from tally_days d where d.book_id = b.book_id and d.day >= m.st0) a
                       group by a.day) z) y) e
    -- this year's run, cut the day before the first day lacking; a book with no day of this year yet: last year's
    cross join lateral (select case when q.z is null then null when q.d is not null and q.d <= q.z then case when q.d > q.s then q.d - 1 end else q.z end up
                          from (select case when e.n1 > 0 then e.z1 else e.z0 end z, case when e.n1 > 0 then m.st else m.st0 end s,
                                       case when e.n1 > 0 then e.d1 else e.d0 end d) q) u
   where b.firm_id = f;
  return jsonb_build_object('ok', true, 'at', now(), 'books', out);
end $function$;
comment on function public.tally_progress_now() is 'tally progress now (migration 224)';
revoke all on function public.tally_progress_now() from public, anon, authenticated;
grant execute on function public.tally_progress_now() to authenticated, service_role;

commit;
