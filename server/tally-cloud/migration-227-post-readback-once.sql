-- Migration 227 (03-Dec-2026, next-fix-post-readback). Runs AFTER 226 (staging's tally_gap_front is 226's text, md5
-- 5c1e687c3991128cf6f859d420b64433 read on staging; tally_autoday_pickup and tally_period_day_stop are 222's, their md5 as
-- 222 makes them on the stand: CHECK THEM ON STAGING BEFORE RUNNING, the guard refuses any other text). One transaction
-- (lock_timeout 10 s), safe to run twice, add-only: one nullable column is added (tally_check_days.posted_try_at, "if not
-- exists"; the review's F2 below); no other table, column, index or row is changed by the file itself; three functions are
-- replaced with the same arguments and result, each its predecessor's text with every changed line marked "227" (lines
-- only added to 222's two).
-- The fault (staging, one book): the check of today's date was stopped by the bridge at 2 s (over2s), so 222 held its check
-- day back (done_at and upload_at empty, tries 2, last_why dayRetry, next_at about 3 hours ahead). A voucher dated today was
-- then posted and taken by Tally; the posting queued the day for its read back (tally_light_days why 'post', handed_at
-- empty: 182 / 201's tally_post_job_read_back). 226's line in tally_gap_front's light days keeps out every day whose check
-- day is held back, so the posted entry did not come back until the old hold was over (and later if that retry failed).
-- The owner's rule: postings first; a posted entry comes back promptly.
-- Now: a 'post' light day queued AFTER its check day's last hand-out (asked_at) and not handed since (handed_at empty: every
-- new post empties it, every hand-out stamps it) is handed once, at the light pace as before (idle, tally_light_may, one
-- light day, no posting waiting). Its hand-out stamps handed_at, so on the next beats 226's hold applies again (never
-- asked every beat); a refused or stopped attempt counts no try (c below). Only a NEW post after that earns another attempt. Never for a parked day (its book is no longer linked: no bridge
-- should read it; once linked again parked_at is cleared and the post goes then), never for a 'fill' day, and not while
-- 197's hold of the day stands (tally_period_day_retry.retry_at ahead: tally-ingest leaves it out of an older bridge's
-- answer, and the one attempt would be spent for nothing); once that hold is over, the post's attempt goes.
-- Nothing else changes: the gap's own days, the retry, the stops, the order and the pace are as they were.
-- The owner's "fix bridge hold" (03-Dec-2026): the bridge that stopped the day at 2 s holds it ITSELF for 24 hours (bridge
-- 2.5.16, kept across restarts) and refuses every hand-out of it (dayRetry) without asking Tally, while FinCom's own hold
-- is 1 h, then 3 h (222). The one read back above was then refused, and tally_autoday_pickup counted the refusal as one
-- more slow try (tries 3 -> 24 hours): worse than before. Now:
--   b. the item of EVERY 'post' light day tally_gap_front hands (the one-off above, and an ordinary hand-out of a posted day)
--      carries "posted": the post's own time (queued_at, UTC; every new post a new one). Bridge 2.5.23 reads a day so
--      marked ONCE despite its own hold (one read per mark, spent at its first request; at most one such pass of a day's
--      hold per 10 minutes), with the same day read (no new Tally request). tally-ingest (the independent review's F3)
--      passes the mark only to a bridge of 2.5.23 or later, and only then lets the item through 197's hold (an ordinary
--      hand-out of a posted day can come while 197 holds the day and no check day is held); an older bridge gets the item
--      exactly as before 227: no mark, 197's hold leaves it out and tally_period_unstamp puts asked_at back;
--   c. the posted one-off's outcome counts no try. The review's F2: recorded EXACTLY by the one column 227 adds:
--      tally_check_days.posted_try_at = the hand-out's time (one now() with asked_at) when tally_gap_front hands a posted
--      day while the day is held (222's next_at ahead, or 197's retry_at ahead); while posted_try_at = asked_at (no hand-out
--      since), a refusal (tally_autoday_pickup: slow, dayRetry, over2s, window, stopped) or a 2 s stop
--      (tally_period_day_stop) leaves the check day's tries and next_at and 197's fails and retry_at as they were. Any other
--      hand-out's refusal or stop counts as 222 (an ordinary hand-out of a posted day too: a slow word after its counted
--      stop, or a stop after its counted refusal, counts as for any day); a second post between the one-off and the
--      refusal leaves the refusal the one-off's. (227 as first written guessed it from handed_at = asked_at and next_at
--      ahead, which took those two ordinary cases for the one-off and missed the second-post case.) So with an older
--      bridge (it refuses: dayRetry) 227 is harmless: the day comes back when the bridge's hold is over, as before; with
--      2.5.23 it is read once at once. A stop of it: the bridge holds the day 24 hours afresh; FinCom's next try stays when
--      it was.
-- It cannot loop: tally_gap_front hands a posted day once per post (handed_at), the bridge reads once per mark and passes
-- a day's hold for a mark at most once per 10 minutes.
-- Known limits (the second independent review; none asks Tally anything more):
--   1. a posted read of a day held only by 197's hold may count one stop. tally-ingest's beat goes on, after
--      tally_gap_front, to the check's days (tally_days_claim / tally_check_next_open, a transaction of its own); that day
--      is not held by 222 (no next_at ahead), so the call may list it again and stamp asked_at afresh: posted_try_at no
--      longer equals asked_at, and a 2 s stop of the posted read is then counted as any stop (197's retry_at and the check
--      day's next_at set afresh; 197's fails as they were while its hold still runs). tally-ingest drops the repeat from
--      its answer and no longer unstamps that day in the beat (tellday.js laterTake, gapItemTake), but no call takes days
--      to leave out, and 227 replaces no more functions. Bounded: one stop per post; the bridge's own 24-hour hold
--      protects Tally (tests/run_migration227.py shows it: "P4 limit").
--   2. while posted_try_at = asked_at stands, a 2 s stop of a "Bring books from Tally" PERIOD hand-out of the same day
--      (tally_period_days, not the posted read) counts no 197 fail either (tally_period_day_stop cannot tell the two
--      apart). Bounded: until the day's next check hand-out; the bridge's 24-hour hold protects Tally.
--   3. under a hold of 197 only, tally_gap_front may hand the posted day again (an ordinary hand-out, every 30 minutes,
--      the same mark) after the bridge has spent that mark: bridge 2.5.23 refuses it (dayRetry) without asking Tally, and
--      each such hand-out is again recorded (posted_try_at), so its refusal counts no try. Noise only: FinCom cannot know
--      that the mark is spent.
-- Grants as live: service_role only, all three (tally-ingest calls them; tally_gap_front and tally_autoday_pickup check
-- auth.role() = 'service_role', tally_period_day_stop tally_service_or_owner() as 222 has it).
-- Tested on pg_stand: tests/run_migration227.py.

begin;
set local lock_timeout = '10s';     -- never queue long behind a session holding a table here (a timeout rolls the whole file back: run it again)

do $guard$
declare bad text[] := '{}'; n int; x record;
begin
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_gap_front';
  if n <> 2 or to_regprocedure('public.tally_gap_front(uuid, integer, boolean)') is null or to_regprocedure('public.tally_gap_front(uuid, integer)') is null then
    bad := bad || format('there are %s functions named tally_gap_front (expected 182''s two)', n);
  elsif not exists (select 1 from pg_proc p where p.oid = 'public.tally_gap_front(uuid, integer, boolean)'::regprocedure
                     and (md5(pg_get_functiondef(p.oid)) = '5c1e687c3991128cf6f859d420b64433' or p.prosrc like '%-- 227%')) then
    bad := bad || 'tally_gap_front(uuid, integer, boolean) is not 226''s (nor 227''s)'::text;
  end if;
  for x in select * from (values ('tally_autoday_pickup', 'public.tally_autoday_pickup(uuid, date, text)', '93ce06d517c198f7553b45eb36447d00'),
                                 ('tally_period_day_stop', 'public.tally_period_day_stop(uuid, date, text)', 'ba525d4069db1c1014f30e10a8c2591e')) v(nm, sig, h) loop     -- 227: 222's texts
    select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.nm;
    if n <> 1 or to_regprocedure(x.sig) is null then
      bad := bad || format('there are %s functions named %s (expected 222''s one)', n, x.nm);
    elsif not exists (select 1 from pg_proc p where p.oid = to_regprocedure(x.sig) and (md5(pg_get_functiondef(p.oid)) = x.h or p.prosrc like '%-- 227%')) then
      bad := bad || format('%s is not 222''s (nor 227''s)', x.sig);
    end if;
  end loop;
  if to_regclass('public.tally_light_days') is null or to_regclass('public.tally_period_day_retry') is null then
    bad := bad || 'tally_light_days (182) or tally_period_day_retry (197) is missing'::text;
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'next_at' and data_type = 'timestamp with time zone')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'parked_at' and data_type = 'timestamp with time zone')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'asked_at' and data_type = 'timestamp with time zone')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_light_days' and column_name = 'handed_at' and data_type = 'timestamp with time zone')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_period_day_retry' and column_name = 'retry_at' and data_type = 'timestamp with time zone') then
    bad := bad || 'a column 227 reads is missing (tally_check_days next_at / parked_at / asked_at, tally_light_days handed_at, tally_period_day_retry retry_at)'::text;
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'posted_try_at' and data_type <> 'timestamp with time zone') then
    bad := bad || 'tally_check_days.posted_try_at is there with another type'::text;     -- (227 adds it as timestamptz)
  end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 227: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $guard$;

-- ---------------------------------------------------------------- the review's F2: the posted one-off recorded exactly
-- tally_check_days.posted_try_at: the time of a hand-out tally_gap_front made of a posted day while the day was held
-- (222's next_at ahead, or 197's retry_at ahead); it equals asked_at (one now()) until the day's next hand-out. Nullable,
-- no default, no index: every existing row reads "no posted one-off"; nothing else reads it
alter table public.tally_check_days add column if not exists posted_try_at timestamptz;

-- ---------------------------------------------------------------- a, b: 226's tally_gap_front, lines marked "227"
create or replace function public.tally_gap_front(p_book uuid, p_max integer, p_idle boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare c tally_sync_cursor%rowtype; bk tally_books%rowtype; r tally_check_runs%rowtype; p tally_period_pulls%rowtype; t tally_gap_retries%rowtype; n tally_gap_numbers%rowtype;
  has_p boolean; has_r boolean; ca timestamptz; out jsonb := '[]'::jsonb; e record; a date; z date := (now() at time zone 'Asia/Kolkata')::date; since_ timestamptz;
  lim int := least(greatest(coalesce(p_max, 1), 0), 7); idle boolean := coalesce(p_idle, false); retry boolean := false; old boolean; light boolean; fa timestamptz; posting boolean;
  days date[] := '{}'; gaps date[] := '{}'; lights date[] := '{}'; nogap boolean;
  pdays date[] := '{}';     -- 227 (F2): the posted days handed while held (their check day's posted_try_at)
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
                   and not exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = l.day and k.done_at is null and k.upload_at is null and (k.parked_at is not null or k.next_at > now())     -- 227: 226's hold (next_at ahead, or parked), except:
                                     and not (l.why = 'post' and l.handed_at is null and k.parked_at is null and l.queued_at > coalesce(k.asked_at, '-infinity'::timestamptz)     -- 227: posted on after its last try, not handed since: one read back
                                              and not exists (select 1 from tally_period_day_retry dr where dr.book_id = p_book and dr.day = l.day and dr.retry_at > now())))     -- 227: not while 197 holds it (tally-ingest leaves it out)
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
                            || coalesce((select jsonb_build_object('posted', to_char(l.queued_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) from tally_light_days l where l.book_id = p_book and l.day = d and l.why = 'post' and d = any (lights)), '{}'::jsonb)     -- 227: a posted day's read back says so (the post's own time): bridge 2.5.23 reads it once despite its own 24-hour hold
                            || case when retry then jsonb_build_object('retry', true) else '{}'::jsonb end order by o), '[]'::jsonb) into out
    from unnest(days) with ordinality u(d, o);
  -- 227 (F2): the posted days handed while held (222's next_at or 197's retry_at ahead), looked at before the rows below change
  select coalesce(array_agg(l.day), '{}') into pdays from tally_light_days l where l.book_id = p_book and l.day = any (lights) and l.why = 'post'     -- 227
     and (exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = l.day and k.done_at is null and k.upload_at is null and k.next_at > now())     -- 227
          or exists (select 1 from tally_period_day_retry dr where dr.book_id = p_book and dr.day = l.day and dr.retry_at > now()));     -- 227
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
  update tally_check_days set posted_try_at = now() where book_id = p_book and day = any (pdays);     -- 227 (F2): = asked_at: this hand-out is the posted one-off
  return out;
end $function$;

-- ---------------------------------------------------------------- c: 222's tally_autoday_pickup, lines added marked "227"
create or replace function public.tally_autoday_pickup(p_book uuid, p_day date, p_code text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare c text := coalesce(nullif(btrim(coalesce(p_code, '')), ''), 'other'); slow boolean; d tally_check_days%rowtype;
begin
  if auth.role() <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  if c !~ '^[A-Za-z0-9_]{1,40}$' then c := 'other'; end if;
  slow := c in ('slow', 'dayRetry', 'over2s', 'window', 'stopped');
  -- 227: the posted one-off (the day's last hand-out was a posted day's, handed while the day was held: posted_try_at =
  -- 227: asked_at, set by tally_gap_front): a bridge that refuses it (its own hold, an older bridge: dayRetry) or stops it
  -- 227: asked Tally nothing new for the day's count; its tries and next_at stay as they were (the word is kept as last_why)
  if slow and exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = p_day and k.done_at is null and k.upload_at is null and k.posted_try_at = k.asked_at) then slow := false; end if;     -- 227
  update tally_check_days set last_why = case when c = 'started' then null else c end,
         tries = tries + case when slow then 1 else 0 end,
         next_at = case when slow then now() + tally_autoday_backoff(tries + 1) else next_at end
   where book_id = p_book and day = p_day and done_at is null and upload_at is null
  returning * into d;
  return jsonb_build_object('ok', true, 'mine', d.book_id is not null, 'tries', d.tries, 'retryAt', d.next_at);
end $function$;

-- ---------------------------------------------------------------- c: 222's tally_period_day_stop, lines added marked "227"
create or replace function public.tally_period_day_stop(p_book uuid, p_day date, p_why text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid; r tally_period_day_retry%rowtype; n int; up boolean := false; w text;
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select firm_id into f from tally_books where book_id = p_book;
  if f is null or p_day is null then return jsonb_build_object('ok', false, 'error', 'no such book or day'); end if;
  -- 227: a 2 s stop of the posted one-off (the day's last hand-out was a posted day's, handed while the day was held:
  -- 227: posted_try_at = asked_at): no try counted; 197's fails and retry_at and the check day's tries and next_at stay as
  -- 227: they were (the bridge holds the day its own 24 hours afresh); the answer as for a stop, never an upload
  if exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = p_day and k.done_at is null and k.upload_at is null and k.posted_try_at = k.asked_at) then     -- 227
    select * into r from tally_period_day_retry where book_id = p_book and day = p_day;     -- 227
    return jsonb_build_object('ok', true, 'fails', coalesce(r.fails, 0), 'upload', false, 'posted', true,     -- 227
      'retryAt', (select x.next_at from tally_check_days x where x.book_id = p_book and x.day = p_day),     -- 227
      'words', 'Tally was slow for ' || to_char(p_day, 'DD-Mon-YYYY') || '. FinCom tries it again by itself.');     -- 227
  end if;     -- 227
  insert into tally_period_day_retry (book_id, firm_id, day, fails, first_at, last_at, retry_at, why)
  values (p_book, f, p_day, 0, now(), now() - interval '1 day', now(), left(coalesce(p_why, ''), 40))
  on conflict (book_id, day) do nothing;
  select * into r from tally_period_day_retry where book_id = p_book and day = p_day for update;
  -- 222: each try after the day's wait is over counts; a stop while it still waits is the same try's
  n := case when r.fails = 0 or r.retry_at <= now() then r.fails + 1 else r.fails end;     -- 222
  update tally_period_day_retry set fails = n, last_at = case when n > r.fails then now() else last_at end, retry_at = now() + tally_autoday_backoff(n),     -- 222: 1 h, 3 h, then 24 h
         why = left(coalesce(p_why, ''), 40)
   where book_id = p_book and day = p_day;
  -- 222: never "upload the Day Book": the day waits (1 h, 3 h, then every 24 h) and is read again by itself, said plainly;
  -- its check day (if any) waits the same
  w := 'Tally was slow for ' || to_char(p_day, 'DD-Mon-YYYY') || '. FinCom tries it again by itself.';     -- 222
  update tally_check_days set tries = greatest(tries, n), last_why = left(coalesce(nullif(p_why, ''), 'slow'), 40), next_at = now() + tally_autoday_backoff(n)     -- 222
   where book_id = p_book and day = p_day and done_at is null and upload_at is null;     -- 222
  return jsonb_build_object('ok', true, 'fails', n, 'upload', up, 'retryAt', now() + tally_autoday_backoff(n), 'words', w);     -- 222
end $function$;

revoke all on function public.tally_gap_front(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.tally_gap_front(uuid, integer, boolean) to service_role;
revoke all on function public.tally_autoday_pickup(uuid, date, text) from public, anon, authenticated;
grant execute on function public.tally_autoday_pickup(uuid, date, text) to service_role;
revoke all on function public.tally_period_day_stop(uuid, date, text) from public, anon, authenticated;
grant execute on function public.tally_period_day_stop(uuid, date, text) to service_role;

commit;
