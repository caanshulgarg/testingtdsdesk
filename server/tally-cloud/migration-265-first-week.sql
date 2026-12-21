-- migration-265-first-week.sql (21-Dec-2026, branch next-autolink). Written, NOT run: the owner reads it and runs it after
-- his own review (staging first). Numbered 265: 264 is reserved for next-ttfv. Needs 251 (its text of
-- tally_period_next_paced, as staging runs it), 98 and 222; nothing else.
-- Why (the owner's plan "A new CA firm sees value in 10 minutes", step 2 of 4): auto-link the open Tally company and read
-- the last 7 days + ledgers first. After a link, the period (222's year, started by itself) was read newest day first but
-- in 3-day answers by day of which two were spent COUNTING older days, so the last week's entries came in over 5-8 beats
-- (3-4 minutes) behind the year's count, and the days could start before the ledger list asked at the link.
-- What 265 does (no new Tally request: the days are handed out through the same beat answer and read by the bridge with
-- the requests it already sends for a fetched day: FinComDayHeads, then FinComVoucherObject / FinComVoucherBatch):
--   1. tally_period_next_paced: 251's text, every changed line marked "265":
--      a. a book with no ledger list yet (tally_books.ledgers_at null) whose period is under 2 minutes old gets no days,
--         so the ledger list asked at the link goes first; after 2 minutes the days go whatever came;
--      b. the last 7 days of the period (today back, within the period's part) not read whole go FIRST in the answer as
--         days to fetch, counted or not (a fetched day is counted by its own list), newest first; the rest of the answer
--         (238's reserved days to fetch, the count, the light day, the room left) as before in the room left.
--      The pace (3 a beat by day, 30 at night or while Tally is left alone), the gates and the requests are unchanged.
--   2. tally_first_week(p_book) (new; a member of the book's firm, or the service role): the signal for the health check
--      and time-to-first-value: {ok, period, from, to, days, read, skipped, done, doneAt, ledgersAt}. done: every day of the
--      last 7 days of the period is read whole (or given up: skipped); doneAt: the time the last of them was (the latest
--      done_at / upload_at), so it is the moment the week finished, whenever it is asked. Reads only.
-- Add-only: one function replaced (same signature), one added; no table, column or row. One transaction, lock_timeout 10 s,
-- safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regprocedure('public.tally_period_next_paced(uuid,integer,boolean)') is null then
    raise exception 'migration 265: tally_period_next_paced(uuid,integer,boolean) is missing; nothing changed';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.tally_period_next_paced(uuid,integer,boolean)')
                  and (md5(p.prosrc) = 'f9b6624e5602655be92859671e30fc55' or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally period first week (migration 265)')) then
    raise exception 'migration 265: tally_period_next_paced is not the text staging runs (251''s); nothing changed';
  end if;
  if to_regclass('public.tally_period_pulls') is null or to_regclass('public.tally_period_days') is null or to_regclass('public.tally_period_day_retry') is null
     or to_regprocedure('public.tally_period_member(uuid,boolean)') is null or to_regprocedure('public.tally_period_range(date,text)') is null then
    raise exception 'migration 265: 98''s or 197''s tables or functions are missing; nothing changed';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_books' and column_name = 'ledgers_at') is not true then
    raise exception 'migration 265: tally_books.ledgers_at is missing; nothing changed';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'tally_first_week'
              and coalesce(obj_description(p.oid, 'pg_proc'), '') <> 'tally first week (migration 265)') then
    raise exception 'migration 265: a function tally_first_week that is not this migration''s exists; nothing changed';
  end if;
end $guard$;

-- 1. tally_period_next_paced (staging's text, from migration 251; every changed line marked 265)
create or replace function public.tally_period_next_paced(p_book uuid, p_max integer, p_night boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare p tally_period_pulls%rowtype; r record; fy_to date; today date := (now() at time zone 'Asia/Kolkata')::date; out jsonb := '[]'::jsonb; d date; n int := 0;
  types jsonb; fetch boolean := false; lim int := least(greatest(coalesce(p_max, 3), 0), 30); rc timestamptz; nr int := 0;
  fd date[] := '{}'::date[]; fdone date[] := '{}'::date[]; rsv int := 0; nf int := 0;     -- 238
  alt boolean := false;     -- 250: a one-day answer's turn to fetch
  wk date[] := '{}'::date[]; nw int := 0;     -- 265: the last 7 days, read first
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from tally_period_pulls where book_id = p_book;
  if not found or p.state <> 'going' or lim = 0 then return out; end if;
  -- 265 (the owner's plan, step 2: ledgers, then the last 7 days, then the year): a book FinCom has no ledger list of yet waits     -- 265
  -- while its period is under 2 minutes old, so the ledger list asked at the link goes first (never longer: a list that     -- 265
  -- does not come never holds the days)     -- 265
  if p.chosen_at > now() - interval '2 minutes' and exists (select 1 from tally_books b where b.book_id = p_book and b.ledgers_at is null) then return out; end if;     -- 265
  -- ROUND 103 (the owner's decision of 21-Oct-2026, evening): tally-ingest asks 3 by day, up to 30 outside the computer's
  -- office hours; the pace kept for the status line
  update tally_period_pulls set pace = case when coalesce(p_night, lim > 3) then 'night' else 'day' end, pace_at = now(), fetch_turn = case when lim = 1 then not fetch_turn else fetch_turn end where book_id = p_book returning fetch_turn into alt;     -- 250: a one-day answer turns between count and fetch
  fy_to := (p.fy_start + interval '1 year' - interval '1 day')::date;
  -- 182 (B): the book's gap open 2 minutes whose own days Tally's Day Book matches (the changes are on older dates): a day
  -- counted before FinCom first saw Tally's number now is counted again, once a book and number, one light day at a time
  -- (the computer idle, paced: tally_light_may), after the days never counted
  select case when cu.gap_at <= now() - interval '2 minutes' and tally_gap_own_read(p_book, cu.gap) then gn.first_at end into rc
    from tally_sync_cursor cu join tally_gap_numbers gn on gn.book_id = cu.book_id and gn.altvchid::text = cu.gap->>'tally_altvchid'
   where cu.book_id = p_book and cu.gap is not null;
  select d_from, d_to into r from tally_period_range(p.fy_start, p.part);
  -- 238: the part's days to fetch are worked out FIRST, so they never wait for the whole year's count (staging, Dec-2026: one
  -- day Tally was too slow to count, held 24 hours by 197, kept a year's fetch from ever starting). A locked month's days
  -- marked to upload, not fetched (222's rule, now each call). Then the days FinCom does not hold whole, then (238) a day
  -- already done whose count is MORE than FinCom holds live now (an entry marked deleted since, or moved), at most once
  -- in 6 hours: a mismatch is read again by itself, never waiting for a person. A day 197 holds is left out of both
  update tally_period_days x set upload_at = now(), upload_why = 'locked',     -- 238 (222's text, no longer only once the year is counted)
         upload_words = 'FinCom did not bring in ' || to_char(x.day, 'DD-Mon-YYYY') || ': its month is locked in FinCom. Unlock the month; FinCom then reads this day by itself.'     -- 238 (222's words)
   where x.book_id = p_book and x.day between r.d_from and least(r.d_to, today) and x.tally_n > 0 and x.done_at is null and x.upload_at is null     -- 238
     and tally_month_locked(p_book, array[x.day]) is not null;     -- 238
  -- 265: the last 7 days of the part (today back) not read whole yet, counted or not, go FIRST as days to fetch (one     -- 265
  -- day's list, then the entries FinCom lacks: the same requests as any fetched day), newest first; a day handed out in     -- 265
  -- the last 2 minutes after the others; a day 197 holds or marked to upload left out. The rest of the answer as before     -- 265
  select coalesce(array_agg(g::date order by (x.asked_at is not null and x.asked_at > now() - interval '2 minutes'), g desc), '{}'::date[]) into wk     -- 265
    from generate_series(least(r.d_to, today), greatest(r.d_from, today - 6), interval '-1 day') g     -- 265
    left join tally_period_days x on x.book_id = p_book and x.day = g::date     -- 265
   where x.done_at is null and x.upload_at is null     -- 265 (no row yet: not counted, so not done)
     and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = g::date and rr.retry_at > now());     -- 265
  for d in select u.day from unnest(wk) with ordinality as u(day, o) order by u.o limit lim loop     -- 265
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', p.chosen_at));     -- 265
    nw := nw + 1;     -- 265
  end loop;     -- 265
  lim := lim - nw;     -- 265: the room left for the rest
  select coalesce(array_agg(z.day order by z.o1, z.o2, z.day desc), '{}'::date[]) into fd from (     -- 238
    select x.day, (x.done_at is not null) as o1, (x.asked_at is not null and x.asked_at > now() - interval '2 minutes') as o2 from tally_period_days x     -- 238
     where x.book_id = p_book and x.day between r.d_from and least(r.d_to, today) and (x.tally_n > 0 or tally_post_books_due(p_book, x.day)) and x.upload_at is null     -- 238; 251
       and not (x.day = any(wk))     -- 265: the week's days are listed above (or wait for room there)
       and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = x.day and rr.retry_at > now())     -- 238: 197's hold
       and (x.done_at is null     -- 238
            -- a day whose entry Tally accepted over an hour ago only FinCom's row holds: read again, with 238's back-off (its fetch, done     -- 251
            -- on a list taken after the acceptance, retires the row: tally_post_books_read_done); never a locked month's day (the function)     -- 251
            or (tally_post_books_due(p_book, x.day) and coalesce(x.asked_at, '-infinity'::timestamptz) < now() - interval '6 hours' * power(2, least(x.refetch_n, 5)))     -- 251
            or (jsonb_typeof(x.heads) = 'array' and tally_month_locked(p_book, array[x.day]) is null     -- 238: never a locked month's day (review 4); 251
                -- 238 (review 2): read again 6 h after its last hand-out, then 12, 24, 48, 96, 192 h (refetch_n: the re-reads so far)
                and coalesce(x.asked_at, '-infinity'::timestamptz) < now() - interval '6 hours' * power(2, least(x.refetch_n, 5))     -- 238
                -- 238: the cheap count first (live entries dated the day, plus those kept as seen), then 98's own rule by GUID on
                -- any date (tally_period_held): an entry FinCom holds under another date is held, so such a day is never re-read
                and x.tally_n > (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = x.day and v.deleted_at is null and v.source <> 'fincom')     -- 238; 251
                              + (select count(*) from jsonb_object_keys(case when jsonb_typeof(x.seen) = 'object' then x.seen else '{}'::jsonb end) k)     -- 238
                and (select h.held from tally_period_held(p_book, x.heads, 0, case when jsonb_typeof(x.seen) = 'object' then x.seen else '{}'::jsonb end) h) < x.tally_n))     -- 238 (review 2)
     order by 2, 3, x.day desc limit lim) z;     -- 238
  select coalesce(array_agg(x.day), '{}'::date[]) into fdone from tally_period_days x where x.book_id = p_book and x.day = any(fd) and x.done_at is not null;     -- 238: the re-reads among them
  -- 238: while days are to be fetched, the count leaves them a third of the answer (at least one) when it holds two or more
  rsv := case when lim >= 2 then least(cardinality(fd), greatest(1, lim / 3)) when alt then least(cardinality(fd), 1) else 0 end;     -- 250: a one-day answer fetches every other call (238: only counted until the year was)
  -- 238 (review 1): the reserved days to fetch go FIRST in the answer: a caller that keeps only the first days of it (the
  -- beat's room, tally_days_claim's) never drops them, so a done day is never stamped asked without being handed out
  for d in select u.day from unnest(fd) with ordinality as u(day, o) order by u.o limit rsv loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', p.chosen_at));     -- 238
    nf := nf + 1;     -- 238
  end loop;     -- 238
  -- counting: the year's days with no count yet
  for d in select g::date from generate_series(least(fy_to, today), p.fy_start, interval '-1 day') g
            where not exists (select 1 from tally_period_days x where x.book_id = p_book and x.day = g::date and (x.tally_n is not null or x.upload_at is not null))
              and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = g::date and rr.retry_at > now())     -- 238: a day 197 holds never takes a place
              and not (g::date = any(wk))     -- 265: listed above as days to fetch
            order by exists (select 1 from tally_period_days x where x.book_id = p_book and x.day = g::date and x.asked_at > now() - interval '2 minutes'), g desc
            limit greatest(lim - rsv, 0) loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', false, 'chosenAt', p.chosen_at));
    n := n + 1;
  end loop;
  if n = 0 and rc is not null then perform 1 from tally_light_pace where book_id = p_book for update; end if;
  if n = 0 and rc is not null and lim > 0 and tally_light_may(p_book) then     -- 265: only in room left
    for d in select x.day from tally_period_days x
              where x.book_id = p_book and x.day between p.fy_start and least(fy_to, today) and x.tally_n is not null and x.upload_at is null
                and coalesce(x.counted_at, '-infinity'::timestamptz) < rc
                and not out @> jsonb_build_array(jsonb_build_object('day', to_char(x.day, 'YYYYMMDD')))     -- 238: not a day to fetch listed above
              order by (x.asked_at is not null and x.asked_at > now() - interval '2 minutes'), x.day desc limit 1 loop
      out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', false, 'chosenAt', p.chosen_at));
      nr := 1;
      perform tally_light_took(p_book, d, 'period');
    end loop;
  end if;
  -- 238: the days to fetch (worked out above) in the room the count and the light day left
  for d in select u.day from unnest(fd) with ordinality as u(day, o)     -- 238
            where not out @> jsonb_build_array(jsonb_build_object('day', to_char(u.day, 'YYYYMMDD')))     -- 231: not the light day listed above (238: of fd)
            order by u.o limit greatest(lim - n - nr - nf, 0) loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', p.chosen_at));     -- 238 (231's line, in its new loop)
    nf := nf + 1;     -- 238
  end loop;     -- 238 (231's line, in its new loop)
  n := n + nr + nf + nw;     -- 238; 265: the week's days too
  -- 238 (review 2): each re-read of a done day handed out counts, so the next waits twice as long
  update tally_period_days x set refetch_n = least(x.refetch_n + 1, 30) where x.book_id = p_book and x.day = any(fdone)     -- 238
     and out @> jsonb_build_array(jsonb_build_object('day', to_char(x.day, 'YYYYMMDD')));     -- 238
  if n > 0 then
    -- the types (only when a day is listed): the six first, then the book's own, the most used first
    select coalesce(jsonb_agg(t order by o, c desc, t), '[]'::jsonb) into types from (
      select t, min(o) as o, sum(c) as c from (
        select unnest(array['Sales', 'Purchase', 'Receipt', 'Payment', 'Journal', 'Contra']) as t, 0 as o, 0::bigint as c
        union all select v.vtype, 1, count(*) from tally_vouchers v where v.book_id = p_book group by v.vtype
        union all select h->>3, 1, count(*) from tally_period_days x, jsonb_array_elements(coalesce(x.heads, '[]'::jsonb)) h
                   where x.book_id = p_book and x.day between p.fy_start and fy_to and jsonb_typeof(h) = 'array' group by h->>3) a
       where t is not null and t <> '' and t !~ '["[:cntrl:]]' and length(t) <= 60 and t = btrim(t)
       group by t order by min(o), sum(c) desc, t limit 40) z;
    select coalesce(jsonb_agg(e || jsonb_build_object('types', types)), '[]'::jsonb) into out from jsonb_array_elements(out) e;
    insert into tally_period_days (book_id, firm_id, day, asked_at, first_asked_at)
    select distinct p_book, p.firm_id, to_date(e->>'day', 'YYYYMMDD'), now()::timestamptz, now()::timestamptz from jsonb_array_elements(out) e     -- 231: each day once
    on conflict (book_id, day) do update set asked_at = now(), first_asked_at = coalesce(tally_period_days.first_asked_at, now());
  end if;
  return out;
end $function$;
comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'tally period first week (migration 265)';
revoke all on function public.tally_period_next_paced(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.tally_period_next_paced(uuid, integer, boolean) to service_role;

-- 2. the signal: the last 7 days of the book's period read (the health check opens on it; time-to-first-value records it)
create or replace function public.tally_first_week(p_book uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare p tally_period_pulls%rowtype; r record; today date := (now() at time zone 'Asia/Kolkata')::date; f date; t date;
  n int := 0; rd int := 0; sk int := 0; at timestamptz; la timestamptz;
begin
  if not tally_service_or_owner() then perform tally_period_member(p_book, false); end if;
  select b.ledgers_at into la from tally_books b where b.book_id = p_book;
  select * into p from tally_period_pulls where book_id = p_book;
  if not found then return jsonb_build_object('ok', true, 'period', false, 'done', false, 'ledgersAt', la); end if;
  select d_from, d_to into r from tally_period_range(p.fy_start, p.part);
  t := least(r.d_to, today); f := greatest(r.d_from, today - 6);
  -- (a period of an earlier year: its days are not this week's; nothing to say)
  if f > t then return jsonb_build_object('ok', true, 'period', true, 'days', 0, 'done', false, 'ledgersAt', la); end if;
  select count(*), count(*) filter (where x.done_at is not null or x.upload_at is not null), count(*) filter (where x.done_at is null and x.upload_at is not null),
         max(coalesce(x.done_at, x.upload_at))
    into n, rd, sk, at
    from generate_series(t, f, interval '-1 day') g left join tally_period_days x on x.book_id = p_book and x.day = g::date;
  return jsonb_build_object('ok', true, 'period', true, 'from', to_char(f, 'YYYYMMDD'), 'to', to_char(t, 'YYYYMMDD'), 'days', n, 'read', rd, 'skipped', sk,
                            'done', n > 0 and rd = n, 'doneAt', case when n > 0 and rd = n then at end, 'ledgersAt', la);
end $function$;
comment on function public.tally_first_week(uuid) is 'tally first week (migration 265)';
revoke all on function public.tally_first_week(uuid) from public, anon;
grant execute on function public.tally_first_week(uuid) to authenticated, service_role;

commit;
