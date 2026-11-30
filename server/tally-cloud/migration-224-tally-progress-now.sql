-- migration-224-tally-progress-now.sql (30-Nov-2026, branch next-tally-progress-always). Written, NOT run: the owner reads
-- it and runs it after review. Needs only what staging already runs (tally_books, tally_ledger_progress, tally_ledger_rounds,
-- tally_check_days, tally_period_pulls, tally_period_days, tally_days, my_firm()); it does not need 221 or 222 (222's
-- parked_at is read only when the column is there).
-- Why (the owner, 30-Nov-2026, said "multiple times": "while FinCom is reading a company's masters and entries from Tally,
-- no progress bar shows at all"; he wants a bar for masters and for entries every time reading happens, and a plain
-- "Updated up to <date>"). The Tally page read the progress book by book, and only for some of the ways reading happens:
--   masters: tally_period_status's ledger, asked only for a company the computers' beats show open, every 20 s, and never
--            again in a tab where Update from Tally had been pressed once (TallyProgress.jsx mastersOf); staging's reads
--            last 0 to 50 s (tally_ledger_rounds, 23 to 30-Nov-2026), so most were over before the page looked;
--   entries: a bar only for Bring books (tally_period_pulls); the days FinCom brings by itself (the check, fill, gap, held
--            and delete days of tally_check_days, the automatic day import) had at most a line of text, and that line
--            counted days nobody was reading (staging: 905 check days queued, none asked since 18-Nov).
-- What 224 does. ONE read-only function for the page, for the firm of the person who asks (my_firm()), every book in
-- one call: tally_progress_now() -> {ok, at, books: [{book, client, masters, entries, upTo, upAt}]}
--   masters  {live, read, of, done, at}: live while the bridge's progress (tally_ledger_progress) is not done and was
--            told in the last 3 minutes (2 minutes for a start with nothing read yet), or while a round of ledger_list
--            batches (tally_ledger_rounds) is not complete and had a batch in the last 3 minutes; read / of as told (of 0:
--            no total known)
--   entries  {live, left, done, at}: the days FinCom does not hold whole yet and has not set aside for an upload (its
--            check days of every source, a book's going Bring books days), counted once a day; done: those finished
--            today (India's day); live while days are left and one was handed to a bridge or finished in the last 5
--            minutes (days only waiting are not "reading")
--   upTo     the last day FinCom's copy holds complete: of this financial year from the book's start, the last day of
--            the unbroken run of days FinCom holds (a Day Book's days in tally_days, the days read whole from Tally in
--            tally_check_days and tally_period_days: staging's books read from Tally have no tally_days row at all, so
--            the page's old "Up to" said "Not brought yet" over thousands of entries), or the day before the first day
--            FinCom still lacks (a missing, held or retried day; a Bring books day not done), when that is earlier;
--            null when no such day. upAt: when a day last came in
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
  with bk as (select b.book_id, b.client_id, greatest(coalesce(b.from_date, fy), fy) st from tally_books b where b.firm_id = f),
  lp as (select p.book_id, p.read, p.of, p.done, p.at from tally_ledger_progress p join bk using (book_id)),
  lr as (select distinct on (r.book_id) r.book_id, r.rows_received, r.complete, r.last_seen_at
           from tally_ledger_rounds r join bk using (book_id) where r.last_seen_at > now() - interval '3 minutes'
          order by r.book_id, r.started_at desc),
  pp as (select p.book_id, p.fy_start from tally_period_pulls p join bk using (book_id) where p.state = 'going'),
  -- the days being brought (open, or finished today): FinCom's own day checks of every source, and Bring books' days;
  -- lack: a day FinCom does not hold whole (a missing, held or retried day, a Bring books day), not a re-check of a day held
  od as (select c.book_id, c.day, c.asked_at, c.done_at, c.source in ('fill', 'gap', 'held', 'retry') as lack
           from tally_check_days c join bk using (book_id)
          where c.upload_at is null and (to_jsonb(c) ->> 'parked_at') is null and c.day <= today and (c.done_at is null or c.done_at >= t0)
         union all
         select x.book_id, x.day, x.asked_at, x.done_at, true
           from tally_period_days x join pp using (book_id)
          where x.upload_at is null and x.tally_n > 0 and (x.done_at is null or x.done_at >= t0)
            and x.day between pp.fy_start and least((pp.fy_start + interval '1 year' - interval '1 day')::date, today)),
  dd as (select book_id, day, bool_and(done_at is not null) whole, bool_or(done_at is null and lack) lack, max(greatest(asked_at, done_at)) at
           from od group by book_id, day),
  en as (select book_id, count(*) filter (where not whole) lft, count(*) filter (where whole) dn, max(at) at, min(day) filter (where lack) miss
           from dd group by book_id),
  -- the days FinCom holds (a Day Book's days, the days read whole from Tally), this financial year from the book's start
  hh as (select h.book_id, h.day, max(h.at) at
           from (select d.book_id, d.day, d.at from tally_days d
                 union all select c.book_id, c.day, c.done_at from tally_check_days c where c.done_at is not null and c.upload_at is null
                 union all select x.book_id, x.day, x.done_at from tally_period_days x where x.done_at is not null and x.upload_at is null) h
           join bk using (book_id) where h.day between bk.st and today group by h.book_id, h.day),
  -- complete up to: the last day of the unbroken run of days held from the book's start
  isl as (select book_id, day, day - (row_number() over (partition by book_id order by day))::int g from hh),
  run0 as (select i.book_id, max(i.day) z from isl i join bk using (book_id) group by i.book_id, i.g having min(i.day) = min(bk.st)),
  hd as (select book_id, max(at) at from hh group by book_id)
  select coalesce(jsonb_agg(jsonb_build_object(
      'book', bk.book_id, 'client', bk.client_id,
      'masters', jsonb_build_object('live', m.lp_live or m.lr_live,
        'read', case when m.lp_live then lp.read when m.lr_live then lr.rows_received else coalesce(lp.read, 0) end,
        'of', case when m.lp_live then lp.of when m.lr_live then 0 else coalesce(lp.of, 0) end,
        'done', not (m.lp_live or m.lr_live) and coalesce(lp.done, false), 'at', greatest(lp.at, lr.last_seen_at)),
      'entries', jsonb_build_object(
        'live', coalesce(en.lft, 0) > 0 and coalesce(en.at > now() - interval '5 minutes', false),
        'left', coalesce(en.lft, 0), 'done', coalesce(en.dn, 0), 'at', en.at),
      'upTo', case when run0.z is null then null when en.miss is not null and en.miss <= run0.z then case when en.miss > bk.st then to_char(en.miss - 1, 'YYYY-MM-DD') end
                   else to_char(run0.z, 'YYYY-MM-DD') end,
      'upAt', hd.at) order by bk.book_id), '[]'::jsonb)
    into out
    from bk left join lp using (book_id) left join lr using (book_id) left join en using (book_id) left join run0 using (book_id) left join hd using (book_id)
    cross join lateral (select coalesce(not lp.done and lp.at > now() - case when lp.read > 0 then interval '3 minutes' else interval '2 minutes' end, false) as lp_live,
                               (lr.book_id is not null and lr.complete is not true) as lr_live) m;
  return jsonb_build_object('ok', true, 'at', now(), 'books', out);
end $function$;
comment on function public.tally_progress_now() is 'tally progress now (migration 224)';
revoke all on function public.tally_progress_now() from public, anon, authenticated;
grant execute on function public.tally_progress_now() to authenticated, service_role;

commit;
