-- Migration 226 (30-Nov-2026, next-fix-days-handout). Runs AFTER 222 (and 214 / 196: staging's tally_gap_front is 214's text as
-- run on staging, tally_held_front 196's; the guard knows the md5 of each as staging runs it, read 30-Nov-2026). One transaction
-- (lock_timeout 10 s), safe to run twice, add-only: no table, column, index or row is changed by the file itself; two functions are
-- replaced with the same arguments and result, each its predecessor's text with every changed line marked "226".
-- The fault (staging, 30-Nov-2026, one book): 222 holds a check day back after the bridge stopped it (tally_autoday_pickup:
-- slow, dayRetry, over2s, window, stopped -> next_at 1 h, 3 h, then 24 h) and parks the days of a book no longer linked
-- (parked_at). 222's tally_check_next_open keeps both out, but the two front paths that hand a day out before it do not:
--   a. tally_gap_front's light day (a posted day read back, 182 / 214) is handed again 30 minutes after its last hand-out while
--      its check is not done, and the gap's own days every 15 minutes: two days the bridge had stopped for 24 hours were handed
--      out 12 and 13 times in under 8 hours, each refused by the bridge (dayRetry, no Tally request) and counted one more try,
--      and the book's one paced light read went to a day the bridge will not read;
--   b. tally_held_front (158 / 196) hands a held delete's day every 3 minutes for a day, whatever its next_at.
-- Now neither hands out a day whose check day waits (next_at ahead) or is parked; once its time has come, as before. Nothing
-- else changes: which bridge may read a book, the order, the pace and the stops are as they were.
-- Grants as live on staging (30-Nov-2026): both service_role only.
-- Tested on pg_stand: tests/run_migration226.py.

begin;
set local lock_timeout = '10s';     -- never queue long behind a session holding a table here (a timeout rolls the whole file back: run it again)

do $guard$
declare bad text[] := '{}'; n int;
begin
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_gap_front';
  if n <> 2 or to_regprocedure('public.tally_gap_front(uuid, integer, boolean)') is null or to_regprocedure('public.tally_gap_front(uuid, integer)') is null then
    bad := bad || format('there are %s functions named tally_gap_front (expected 182''s two)', n);
  elsif not exists (select 1 from pg_proc p where p.oid = 'public.tally_gap_front(uuid, integer, boolean)'::regprocedure
                     and (md5(pg_get_functiondef(p.oid)) = '21b34789de5f9458e7594d00cd02af04' or (p.prosrc like '%-- 226%' and p.prosrc not like '%-- 227%'))) then     -- (227 keeps 226's lines: never undone by a re-run of 226)
    bad := bad || 'tally_gap_front(uuid, integer, boolean) is not 214''s as staging runs it (nor 226''s)'::text;
  end if;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_held_front';
  if n <> 1 or to_regprocedure('public.tally_held_front(uuid, uuid, text, integer)') is null then
    bad := bad || format('there are %s functions named tally_held_front (expected the one of 196)', n);
  elsif not exists (select 1 from pg_proc p where p.oid = 'public.tally_held_front(uuid, uuid, text, integer)'::regprocedure
                     and (md5(pg_get_functiondef(p.oid)) = 'b1ecc88b4ca99b12939a4c1cb184b2c2' or p.prosrc like '%-- 226%')) then
    bad := bad || 'tally_held_front is not 196''s as staging runs it (nor 226''s)'::text;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'next_at' and data_type = 'timestamp with time zone')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'parked_at' and data_type = 'timestamp with time zone') then
    bad := bad || 'tally_check_days.next_at / parked_at (migration 222) are missing'::text;
  end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 226: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $guard$;

-- ---------------------------------------------------------------- 226 a: 214's tally_gap_front, lines marked "226"
create or replace function public.tally_gap_front(p_book uuid, p_max integer, p_idle boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare c tally_sync_cursor%rowtype; bk tally_books%rowtype; r tally_check_runs%rowtype; p tally_period_pulls%rowtype; t tally_gap_retries%rowtype; n tally_gap_numbers%rowtype;
  has_p boolean; has_r boolean; ca timestamptz; out jsonb := '[]'::jsonb; e record; a date; z date := (now() at time zone 'Asia/Kolkata')::date; since_ timestamptz;
  lim int := least(greatest(coalesce(p_max, 1), 0), 7); idle boolean := coalesce(p_idle, false); retry boolean := false; old boolean; light boolean; fa timestamptz; posting boolean;
  days date[] := '{}'; gaps date[] := '{}'; lights date[] := '{}'; nogap boolean;
begin
  if auth.role() <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_book is null or lim = 0 then return out; end if;
  -- the book's rows written under the lock 135's tally_check_request and tally_fill_request take first (one order for all)
  perform pg_advisory_xact_lock(hashtext('tally_check_request:' || p_book::text));
  -- 182 (the owner's decision of 13-Nov-2026): a retry whose day Tally gave whole (the bridge stops a request over 2 s, so
  -- a day listed is one given in time) and not stopped resumes the check by itself, under the retry's choice time
  select * into t from tally_gap_retries where book_id = p_book;
  if found and t.stopped_at is null and t.resumed_at is null and t.day is not null
     and exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = t.day and k.via is not null and k.listed_at >= t.started_at) then
    update tally_gap_retries set resumed_at = now() where book_id = p_book and stopped_at is null and resumed_at is null and chosen_at = t.chosen_at;
    if found then
      update tally_check_runs set state = 'going', chosen_at = t.chosen_at, stopped_at = null, stop_day = null, stop_why = null, stop_words = null
       where book_id = p_book and state = 'stopped' and coalesce(stop_why, '') in ('over2s', 'window');
    end if;
  end if;
  -- postings first: none while a posting of the book's company waits or runs (touched in the last 30 minutes: one stuck
  -- for hours never holds the reads all day; and the computer is not idle for the light reads);
  -- 182: whether the book's computer is idle now, kept at every beat for every book (98's recount and 135's check of a
  -- resumed check read it), gap or not
  select * into bk from tally_books where book_id = p_book;
  if not found then return out; end if;
  posting := exists (select 1 from tally_post_jobs j where j.firm_id = bk.firm_id and j.company = bk.company and j.status in ('waiting', 'taken', 'running')
                       and j.updated_at > now() - interval '30 minutes');
  insert into tally_light_pace (book_id, firm_id, idle_at) values (p_book, bk.firm_id, case when idle and not posting then now() end)
  on conflict (book_id) do update set idle_at = excluded.idle_at;
  if posting then return out; end if;
  select * into c from tally_sync_cursor where book_id = p_book;
  -- 214: no gap open (or no cursor yet): the light days only (posted days, older days asked by From Tally), idle and paced
  -- as with a gap open 6 hours (one day, tally_light_may, tally_light_took), under the same stops but no retry (a stopped
  -- check waits for the person's Resume); the gap's own days and its wait for held lines are for a gap only
  nogap := not found or c.gap is null or c.gap_at is null;
  if nogap and not idle then return out; end if;
  c.firm_id := coalesce(c.firm_id, bk.firm_id);
  if not nogap then
  if c.gap_at > now() - interval '2 minutes' or coalesce(c.gap->>'since', '') !~ '^\d{4}-\d\d-\d\d' then return out; end if;
  since_ := (c.gap->>'since')::timestamptz;
  a := (since_ at time zone 'Asia/Kolkata')::date;
  -- nothing of the book held or waiting since the gap began (the held lines' own path goes first)
  if exists (select 1 from tally_recorder_lines l where l.book_id = p_book and l.received_at >= since_ and l.state in ('held', 'received')) then return out; end if;
  end if;
  -- 135's stop rules; 182: a 2 s stop an hour old or more is tried again, one light day, at most every 3 hours
  select * into r from tally_check_runs where book_id = p_book;
  has_r := found;
  select * into t from tally_gap_retries where book_id = p_book;
  if has_r and r.state <> 'going' then
    if nogap then return out; end if;
    if not (coalesce(r.stop_why, '') in ('over2s', 'window') and r.stopped_at <= now() - interval '1 hour'
            and (t.book_id is null or t.started_at <= now() - interval '3 hours')) then return out; end if;
    retry := true;
  end if;
  select * into p from tally_period_pulls where book_id = p_book;
  has_p := found;
  if has_p and p.state = 'paused' then return out; end if;
  if has_p and p.state = 'stopped' and not coalesce(has_r and r.chosen_at > coalesce(p.stopped_at, p.chosen_at), false)
     and not (retry and coalesce(p.stop_why, '') in ('over2s', 'window')) then return out; end if;
  -- 182: a gap open more than 6 hours, and a retry: light reads only (idle, paced, one day)
  old := nogap or c.gap_at < now() - interval '6 hours';
  perform 1 from tally_light_pace where book_id = p_book for update;
  light := idle and tally_light_may(p_book);
  if (retry or old) and not light then return out; end if;
  select * into n from tally_gap_numbers where book_id = p_book;
  fa := case when n.book_id is not null and n.altvchid::text = c.gap->>'tally_altvchid' then n.first_at end;
  -- the days: one light day (posted, or older days asked by From Tally) not read since Tally's number was seen, then the
  -- gap's own days (at most 7), each at most once per 15 minutes; 182 (C): a day of the gap read whole after Tally's number
  -- was seen, and done, is not asked again for it
  for e in select q.day, q.o from (
             select distinct on (x.day) x.day, x.o from (
               (select l.day, 0 as o from tally_light_days l
                 where light and l.book_id = p_book and l.day <= z
                   and (l.handed_at is null or (l.handed_at < now() - interval '30 minutes'
                                                and exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = l.day and k.done_at is null and k.upload_at is null)))
                   and not tally_day_read_for(p_book, l.day, greatest(fa, l.queued_at))
                   and not exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = l.day and k.done_at is null and k.upload_at is null and (k.parked_at is not null or k.next_at > now()))     -- 226: not while its check day is held back (222's next_at) or parked
                 order by l.day desc limit 1)
               union all
               select s.d::date, 1 from generate_series(a, z, interval '1 day') s(d)
                where a <= z and z - a <= 6
                  and not exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = s.d::date
                                    and (k.upload_at is not null or (k.asked_at is not null and k.asked_at > now() - interval '15 minutes')))
                  and not exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = s.d::date and k.done_at is null and k.upload_at is null and (k.parked_at is not null or k.next_at > now()))     -- 226: the same
                  and not tally_day_read_for(p_book, s.d::date, fa)) x
             order by x.day, x.o) q
           order by q.o, q.day desc limit case when retry or old then 1 else lim end loop
    days := days || e.day;
    if e.o = 0 then lights := lights || e.day; else gaps := gaps || e.day; end if;
  end loop;
  if coalesce(array_length(days, 1), 0) = 0 then return out; end if;
  if retry then
    insert into tally_gap_retries (book_id, firm_id, chosen_at, started_at, day) values (p_book, c.firm_id, now(), now(), days[1])
    on conflict (book_id) do update set chosen_at = excluded.chosen_at, started_at = excluded.started_at, stopped_at = null, stop_day = null, stop_why = null,
      day = excluded.day, resumed_at = null;
    ca := now();
  else
    ca := coalesce(case when has_p and p.state = 'going' then p.chosen_at end, case when has_r then r.chosen_at end, c.gap_at);
  end if;
  if retry or old or array_length(lights, 1) > 0 then perform tally_light_took(p_book, days[1], 'check'); end if;
  select coalesce(jsonb_agg(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', ca, 'check', true, 'gap', true)
                            || case when retry then jsonb_build_object('retry', true) else '{}'::jsonb end order by o), '[]'::jsonb) into out
    from unnest(days) with ordinality u(d, o);
  -- the days queued for 133's check (a day read already: read again; what its earlier checks found is kept, as 158's trigger)
  insert into tally_check_days (book_id, firm_id, day, source, queued_at)
  select p_book, c.firm_id, d, 'gap', now() from unnest(gaps) d
  on conflict (book_id, day) do update set source = 'gap', queued_at = now(), lists = 0, same = null, done_at = null
    where tally_check_days.done_at is not null and tally_check_days.upload_at is null;
  insert into tally_check_days (book_id, firm_id, day, source, queued_at)
  select p_book, c.firm_id, l.day, l.why, now() from tally_light_days l where l.book_id = p_book and l.day = any (lights)
  on conflict (book_id, day) do update set source = excluded.source, queued_at = now(), lists = 0, same = null, done_at = null
    where tally_check_days.done_at is not null and tally_check_days.upload_at is null;
  update tally_light_days set handed_at = now() where book_id = p_book and day = any (lights);
  update tally_check_days x set asked_at = now(), first_asked_at = coalesce(x.first_asked_at, now())
   where x.book_id = p_book and x.day = any (days);
  return out;
end $function$;
revoke all on function public.tally_gap_front(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.tally_gap_front(uuid, integer, boolean) to service_role;

-- ---------------------------------------------------------------- 226 b: 196's tally_held_front, lines marked "226"
create or replace function public.tally_held_front(p_book uuid, p_device uuid, p_bridge text, p_max integer) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare r tally_check_runs%rowtype; p tally_period_pulls%rowtype; has_p boolean; ca timestamptz; out jsonb := '[]'::jsonb; d date; lim int := least(greatest(coalesce(p_max, 1), 0), 30);
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if auth.role() <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_book is null or p_device is null or coalesce(p_bridge, '') = '' or lim = 0 then return out; end if;
  select * into r from tally_check_runs where book_id = p_book;
  if not found or r.state <> 'going' then return out; end if;
  select * into p from tally_period_pulls where book_id = p_book;
  has_p := found;
  if has_p and p.state = 'paused' then return out; end if;
  if has_p and p.state = 'stopped' and not (r.chosen_at > coalesce(p.stopped_at, p.chosen_at)) then return out; end if;
  ca := case when has_p and p.state = 'going' then p.chosen_at else r.chosen_at end;
  for d in select x.day from tally_check_days x
            where x.book_id = p_book and x.done_at is null and x.upload_at is null and x.day <= today
              and (x.asked_at is null or x.asked_at < now() - interval '3 minutes')
              and x.parked_at is null and (x.next_at is null or x.next_at <= now())     -- 226: not while the day is held back (222's next_at) or parked
              and exists (select 1 from tally_recorder_lines l
                           where l.book_id = p_book and l.vch_date = x.day and l.state in ('held', 'fetching') and l.event in ('deleted', 'cancelled')     -- 196
                             and (l.object_guid is null or l.object_guid ~ '-0{8}$') and l.device_id = p_device and l.bridge = p_bridge
                             and l.received_at > now() - interval '1 day')
            order by x.day desc limit lim loop
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', ca, 'check', true, 'held', true));
  end loop;
  update tally_check_days x set asked_at = now(), first_asked_at = coalesce(x.first_asked_at, now())
   where x.book_id = p_book and x.day in (select to_date(e->>'day', 'YYYYMMDD') from jsonb_array_elements(out) e);
  return out;
end $function$;
revoke all on function public.tally_held_front(uuid, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.tally_held_front(uuid, uuid, text, integer) to service_role;

commit;
