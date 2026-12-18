-- migration-238-period-fetch-no-wait.sql (18-Dec-2026, branch next-read-gaps). Written, NOT run: the owner reads it and runs
-- it after his own review. Runs after 231 (its function's text is checked first).
--
-- Why (the read-gap scorecard of 18-Dec-2026, staging): Tally's own day counts (tally_period_days.tally_n) were ahead of
-- FinCom's copy on 151 days. On the three books with most of it, EVERY missing entry sat on a day the period had already
-- counted but never handed out to fetch (no hand-out after the count): 231's tally_period_next_paced fetches only once
-- the WHOLE year is counted, and a day Tally was too slow to count (197 holds it 24 hours, the bridge stops it again)
-- stays uncounted, so the year's fetch never started (one book: 3 such days since 30-Nov held 16 counted days, 58
-- entries; another: 3 days on 08-Dec held 58 days, 587 entries, until its company was closed). And a day once done was
-- never read again when FinCom later held fewer entries than its count (an empty Day Book that marked them deleted).
--
-- What 238 does: tally_period_next_paced replaced from 231's text, every changed line marked "238":
--   1. the days to fetch are worked out first and no longer wait for the whole year's count; while there are any, the
--      count leaves them a third of the answer (at least one) when the answer holds two or more (by day 2 counted + 1
--      fetched of 3; at night 20 + 10 of 30). The size of the answer, the pace and the Tally requests are unchanged;
--   2. a day 197 holds (tally_period_day_retry.retry_at ahead) takes no place in the count or the fetch (tally-ingest
--      already drops it, so it only blocked the answer);
--   3. a done day whose count is more than FinCom holds live now (plus the entries kept as seen) is fetched again, at
--      most once in 6 hours: a mismatch is read again by itself. tally_period_heads re-opens it when the list shows it
--      short and closes it when whole; a day Tally now lists shorter is counted again and closes;
--   4. 222's locked-month mark runs every call (it waited for the year's count too).
-- Nothing else changes: no table, no column, no row of the file's own; no new Tally request (the same period day the
-- bridge already reads, fetch true or false). Add-only in effect: one function replaced. One transaction, lock_timeout
-- 10 s; safe to run twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit, as 231's (service_role).
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regprocedure('public.tally_period_next_paced(uuid,integer,boolean)') is null then
    raise exception 'migration 238: tally_period_next_paced(uuid,integer,boolean) is missing; nothing changed';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.tally_period_next_paced(uuid,integer,boolean)')
                  and (md5(p.prosrc) = '6dca0edae18dc640d85942ddf4d87024' or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally period fetch no wait (migration 238)')) then
    raise exception 'migration 238: tally_period_next_paced is not the text staging runs (231''s); nothing changed';
  end if;
  if to_regclass('public.tally_period_day_retry') is null or to_regclass('public.tally_period_days') is null or to_regclass('public.tally_vouchers') is null then
    raise exception 'migration 238: tally_period_day_retry, tally_period_days or tally_vouchers is missing (197, 98); nothing changed';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_period_days' and column_name = 'seen') then
    raise exception 'migration 238: tally_period_days.seen is missing (migration 98''s review); nothing changed';
  end if;
  if to_regprocedure('public.tally_month_locked(uuid,date[])') is null then
    raise exception 'migration 238: tally_month_locked(uuid, date[]) is missing; nothing changed';
  end if;
end $guard$;

create or replace function public.tally_period_next_paced(p_book uuid, p_max integer, p_night boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare p tally_period_pulls%rowtype; r record; fy_to date; today date := (now() at time zone 'Asia/Kolkata')::date; out jsonb := '[]'::jsonb; d date; n int := 0;
  types jsonb; fetch boolean := false; lim int := least(greatest(coalesce(p_max, 3), 0), 30); rc timestamptz; nr int := 0;
  fd date[] := '{}'::date[]; rsv int := 0;     -- 238
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from tally_period_pulls where book_id = p_book;
  if not found or p.state <> 'going' or lim = 0 then return out; end if;
  -- ROUND 103 (the owner's decision of 21-Oct-2026, evening): tally-ingest asks 3 by day, up to 30 outside the computer's
  -- office hours; the pace kept for the status line
  update tally_period_pulls set pace = case when coalesce(p_night, lim > 3) then 'night' else 'day' end, pace_at = now() where book_id = p_book;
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
  select coalesce(array_agg(z.day order by z.o1, z.o2, z.day desc), '{}'::date[]) into fd from (     -- 238
    select x.day, (x.done_at is not null) as o1, (x.asked_at is not null and x.asked_at > now() - interval '2 minutes') as o2 from tally_period_days x     -- 238
     where x.book_id = p_book and x.day between r.d_from and least(r.d_to, today) and x.tally_n > 0 and x.upload_at is null     -- 238
       and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = x.day and rr.retry_at > now())     -- 238: 197's hold
       and (x.done_at is null     -- 238
            or (coalesce(x.asked_at, '-infinity'::timestamptz) < now() - interval '6 hours'     -- 238: a done day read again at most every 6 hours
                and x.tally_n > (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = x.day and v.deleted_at is null)     -- 238
                              + (select count(*) from jsonb_object_keys(case when jsonb_typeof(x.seen) = 'object' then x.seen else '{}'::jsonb end) k)))     -- 238: entries kept as seen (no ledger line)
     order by 2, 3, x.day desc limit lim) z;     -- 238
  -- 238: while days are to be fetched, the count leaves them a third of the answer (at least one) when it holds two or more
  rsv := case when lim >= 2 then least(cardinality(fd), greatest(1, lim / 3)) else 0 end;     -- 238
  -- counting: the year's days with no count yet
  for d in select g::date from generate_series(least(fy_to, today), p.fy_start, interval '-1 day') g
            where not exists (select 1 from tally_period_days x where x.book_id = p_book and x.day = g::date and (x.tally_n is not null or x.upload_at is not null))
              and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = g::date and rr.retry_at > now())     -- 238: a day 197 holds never takes a place
            order by exists (select 1 from tally_period_days x where x.book_id = p_book and x.day = g::date and x.asked_at > now() - interval '2 minutes'), g desc
            limit greatest(lim - rsv, 0) loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', false, 'chosenAt', p.chosen_at));
    n := n + 1;
  end loop;
  if n = 0 and rc is not null then perform 1 from tally_light_pace where book_id = p_book for update; end if;
  if n = 0 and rc is not null and tally_light_may(p_book) then
    for d in select x.day from tally_period_days x
              where x.book_id = p_book and x.day between p.fy_start and least(fy_to, today) and x.tally_n is not null and x.upload_at is null
                and coalesce(x.counted_at, '-infinity'::timestamptz) < rc
              order by (x.asked_at is not null and x.asked_at > now() - interval '2 minutes'), x.day desc limit 1 loop
      out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', false, 'chosenAt', p.chosen_at));
      nr := 1;
      perform tally_light_took(p_book, d, 'period');
    end loop;
  end if;
  -- 238: the days to fetch (worked out above) in the room the count and the light day left
  for d in select u.day from unnest(fd) with ordinality as u(day, o)     -- 238
            where not out @> jsonb_build_array(jsonb_build_object('day', to_char(u.day, 'YYYYMMDD')))     -- 231: not the light day listed above (238: of fd)
            order by u.o limit greatest(lim - n - nr, 0) loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', p.chosen_at));     -- 238 (231's line, in its new loop)
    n := n + 1;     -- 238 (231's line, in its new loop)
  end loop;     -- 238 (231's line, in its new loop)
  n := n + nr;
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

comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'tally period fetch no wait (migration 238)';
revoke all on function public.tally_period_next_paced(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.tally_period_next_paced(uuid, integer, boolean) to service_role;

commit;
