-- migration-305-check-gone-empty.sql (30-Dec-2026, branch next-autogone-1230). Tested by tests/run_migration305.py.
-- Why (the owner, staging 30-Dec-2026, IX Designs: "why did it stuck if we have found that these entries are deleted then it
-- should remove from fincom also and move ahead.."): 5 purchase entries deleted in Tally came up from the add-on as
-- "altered" with no body; FinCom Bridge asked Tally for each by its GUID and twice got back no entry FinCom could take
-- ("<line id>:resolved" with body {}, 716 bytes of XML); the lines stayed 'fetching'; 222's tally_check_heads never removes an entry while a line
-- of it is being brought, so the days (04, 05, 18, 23-Nov) were listed again and again (tries 3, next_at +24 h, 'unfinished')
-- until the nightly sweep's 7 days. Fixed by hand that morning (the lines closed 'stale', the days reset).
-- What 305 does: in tally_check_heads (4 arguments; the 5-argument one calls it), an entry FinCom holds that a WHOLE day list
-- does not have, and did not have on the list a minute or more before (222's gone1: unchanged), and whose lines are still
-- being brought, is removed after all when nothing of it is still on its way from Tally: tally_check_gone_lines (new) gives its lines
-- only when (1) all of them are of that day and none carries Tally's entry, (2) what Tally gave for the GUID of that day came
-- with no entry in it twice at least, after the newest change line of it, a minute or more apart as received and as read
-- by the bridge (a ":resolved" line, body {}, its XML came, no reason given), and (3) Tally's entry never came for it since.
-- The whole-day lists stay the proof that it is gone (as 222); the empty answers only say nothing more is on its way. The removal is 222's own: tally_autoday_fresh_post, the empty-list rule, tally_ingest_delete (its month
-- lock: a locked month is not touched, the day waits as before), the fetch log ('check', 'deleted': shown in Check for
-- changes as every deletion found in Tally) and the entry's version history. Only once the entry is out are its lines
-- closed ('stale', with plain words), so the day finishes on that list. Anything else (a body came, a split list, one
-- empty answer, an old bridge that sends no XML size): as today.
-- Add-only: one new function (service role only), one body replaced (guarded by md5 on staging's text = 222's, or 305's own:
-- safe twice); no table, nothing new asked of a bridge or of Tally. Grants as 222 left them. Rollback: rollback-305-check-gone-empty.sql.
begin;
set local lock_timeout = '3s';

do $g$
declare m text;
begin
  if to_regprocedure('public.tally_check_heads(uuid,date,jsonb,text)') is null then raise exception '305: public.tally_check_heads(uuid,date,jsonb,text) is missing (needs 222)'; end if;
  if to_regprocedure('public.tally_ingest_delete(uuid,text,bigint,boolean,text)') is null then raise exception '305: public.tally_ingest_delete is missing'; end if;
  select md5(prosrc) into m from pg_proc where oid = 'public.tally_check_heads(uuid,date,jsonb,text)'::regprocedure;
  if m not in ('c72a9b39fb12869dbcc47b225d09989d', '9cb151d6941d8c9327f042c24f8f5a3b') then
    raise exception '305: tally_check_heads is not the body 305 expects (md5 %), nothing changed', m;
  end if;
  if to_regprocedure('public.tally_check_gone_lines(uuid,date,text)') is not null then
    select md5(prosrc) into m from pg_proc where oid = 'public.tally_check_gone_lines(uuid,date,text)'::regprocedure;
    if m <> '4d4446d3a192e189b0f29f0bf78fb6df' then raise exception '305: tally_check_gone_lines is not 305''s (md5 %), nothing changed', m; end if;
  end if;
end $g$;

-- an entry's lines still being brought, when Tally twice sent nothing FinCom could take for it and nothing came since (else null): tally_check_heads only
create or replace function public.tally_check_gone_lines(p_book uuid, p_day date, p_guid text)
 returns bigint[]
 language plpgsql
 stable security definer
 set search_path = public, pg_temp
as $function$
declare ids bigint[]; t0 timestamptz; e0 timestamptz; e1 timestamptz; b0 timestamptz; b1 timestamptz;
begin
  if p_book is null or p_day is null or coalesce(p_guid, '') = '' then return null; end if;
  -- the entry's lines still being brought: by its GUID, or a delete sent without one whose MasterID makes that GUID under
  -- its company GUID (Tally's own rule, as 196 reads it)
  select array_agg(l.id order by l.id) into ids from tally_recorder_lines l
   where l.book_id = p_book and l.state in ('held', 'fetching')
     and (l.object_guid = p_guid
          or (l.object_guid is null and l.event = 'deleted' and coalesce(l.master_id, '') ~ '^[1-9][0-9]{0,9}$' and coalesce(l.company_guid, '') <> ''
              and lower(l.company_guid) || '-' || lpad(to_hex(l.master_id::bigint), 8, '0') = lower(p_guid)));
  if ids is null then return null; end if;
  -- every one of them of this day (an entry moved to another date is never removed here), none carrying Tally's entry
  if exists (select 1 from tally_recorder_lines l where l.id = any (ids)
              and (l.vch_date is distinct from p_day or (jsonb_typeof(l.body->'vouchers') = 'array' and jsonb_array_length(l.body->'vouchers') > 0))) then
    return null;
  end if;
  -- the answers count only after the newest line of a change of it still open (a change is news that it is there)
  select max(l.received_at) into t0 from tally_recorder_lines l
   where l.book_id = p_book and l.object_guid = p_guid and l.state in ('held', 'fetching') and l.line_id not like '%:resolved';
  -- what Tally gave for the GUID of this day came with no entry in it ("<line id>:resolved", body {}, its XML came, no reason
  -- given), twice at least: a minute or more apart both as FinCom received them and as the bridge read them (a resend of
  -- one answer is one)
  select min(r.received_at), max(r.received_at),
         min(case when r.payload->>'received_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z$' then (r.payload->>'received_at')::timestamptz end),
         max(case when r.payload->>'received_at' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?Z$' then (r.payload->>'received_at')::timestamptz end)
    into e0, e1, b0, b1
    from tally_recorder_lines r
   where r.book_id = p_book and r.object_guid = p_guid and r.line_id like '%:resolved' and r.body = '{}'::jsonb and r.vch_date = p_day
     and (t0 is null or r.received_at > t0)
     and coalesce(r.payload->>'heldWhy', '') = '' and coalesce(r.payload->>'xmlBytes', '') ~ '^[1-9][0-9]{0,9}$';
  if e0 is null or e1 < e0 + interval '1 minute' or b0 is null or b1 < b0 + interval '1 minute' then return null; end if;
  -- and Tally's entry never came for it since the first of them
  if exists (select 1 from tally_recorder_lines r where r.book_id = p_book and r.object_guid = p_guid and r.received_at >= e0
              and jsonb_typeof(r.body->'vouchers') = 'array' and jsonb_array_length(r.body->'vouchers') > 0) then
    return null;
  end if;
  return ids;
end 
$function$;
revoke all on function public.tally_check_gone_lines(uuid, date, text) from public;
revoke execute on function public.tally_check_gone_lines(uuid, date, text) from public, anon, authenticated;
grant execute on function public.tally_check_gone_lines(uuid, date, text) to postgres, service_role;

create or replace function public.tally_check_heads(p_book uuid, p_day date, p_heads jsonb, p_via text)
 returns jsonb
 language plpgsql
 security definer
 set search_path = public, pg_temp
as $function$
declare d tally_check_days%rowtype; f uuid; n int; w jsonb; cand jsonb := '[]'::jsonb; g1 jsonb; g1at timestamptz; g text; res jsonb; rem int := 0; done boolean; whole boolean := coalesce(p_via, 'day') <> 'split';
  sn jsonb; locked boolean := false; gl bigint[];
begin
  if auth.role() <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into d from tally_check_days where book_id = p_book and day = p_day and done_at is null and upload_at is null for update;
  if not found then return jsonb_build_object('ok', true, 'mine', false); end if;
  if jsonb_typeof(coalesce(p_heads, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_heads) > 100000 then
    return jsonb_build_object('ok', false, 'mine', true, 'error', 'the day''s list is not a list');
  end if;
  f := d.firm_id; n := jsonb_array_length(p_heads);
  sn := d.seen || coalesce((select x.seen from tally_period_days x where x.book_id = p_book and x.day = p_day), '{}'::jsonb);
  w := tally_check_want(p_book, p_heads, sn);
  g1 := d.gone1; g1at := d.gone1_at;
  if whole then
    select coalesce(jsonb_agg(v.guid order by v.guid), '[]'::jsonb) into cand from tally_vouchers v
     where v.book_id = p_book and v.day = p_day and v.deleted_at is null and not coalesce(v.optional, false)
       and not exists (select 1 from jsonb_array_elements(p_heads) x where jsonb_typeof(x) = 'array' and x->>0 = v.guid);
    if jsonb_array_length(cand) > 0 and d.gone1 is not null and d.gone1_at <= now() - interval '60 seconds' then
      for g in select jsonb_array_elements_text(cand) intersect select jsonb_array_elements_text(d.gone1) loop
        if tally_autoday_fresh_post(p_book, g) then continue; end if;     -- 222: never a FinCom posting not settled, or settled under 10 minutes ago (the next list)
        gl := null;
        if exists (select 1 from tally_recorder_lines rl where rl.book_id = p_book and rl.object_guid = g and rl.state in ('held', 'fetching')) then     -- 222: never one with a line still being brought
          perform pg_advisory_xact_lock(hashtext(p_book::text));     -- 305: tally_ingest_delete's lock, taken before the evidence is read (a body coming meanwhile waits)
          gl := tally_check_gone_lines(p_book, p_day, g);     -- 305: unless Tally sent no entry for it twice (its lines then closed below)
          if gl is null then continue; end if;
        end if;
        if n = 0 and not (d.empty_lists >= 2 and d.gone1_at <= now() - interval '10 minutes') then continue; end if;     -- 222: an empty list: only on a third, 10 minutes after the first
        res := tally_ingest_delete(p_book, g, null, false, 'upload check: deleted in Tally');
        if res->>'state' = 'applied' and not coalesce((res->>'already')::boolean, false) then
          rem := rem + 1;
          insert into tally_fetch_log (book_id, firm_id, via, what, guid, day) values (p_book, f, 'check', 'deleted', g, p_day);
        elsif coalesce((res->>'locked')::boolean, false) then locked := true;
        end if;
        if gl is not null and res->>'state' = 'applied' then     -- 305: the entry is out of FinCom's copy: its lines are closed, so nothing waits for them
          update tally_recorder_lines set state = 'stale',
                 held_why = 'Tally no longer lists this entry on ' || to_char(p_day, 'DD-Mon-YYYY') || ' (two whole lists a minute apart) and sent no entry for it twice: deleted in Tally; FinCom removed it from its copy'
           where id = any (gl) and state in ('held', 'fetching');
        end if;
      end loop;
      select coalesce(jsonb_agg(v.guid order by v.guid), '[]'::jsonb) into cand from tally_vouchers v
       where v.book_id = p_book and v.day = p_day and v.deleted_at is null and not coalesce(v.optional, false)
         and not exists (select 1 from jsonb_array_elements(p_heads) x where jsonb_typeof(x) = 'array' and x->>0 = v.guid);
      g1 := case when jsonb_array_length(cand) > 0 then cand end; g1at := case when jsonb_array_length(cand) > 0 then now() end;
    elsif jsonb_array_length(cand) > 0 then
      g1 := coalesce(d.gone1, cand); g1at := coalesce(d.gone1_at, now());
    else
      g1 := null; g1at := null;
    end if;
  end if;
  done := jsonb_array_length(w) = 0 and g1 is null and not locked;
  update tally_check_days set heads = p_heads, tally_n = n, via = case when whole then 'day' else 'split' end, listed_at = now(), lists = lists + 1, gone1 = g1, gone1_at = g1at,
         removed = removed + rem, done_at = case when done then now() end,
         same = case when done then added + updated + removed + rem = 0 end,
         upload_at = case when locked then now() end,     -- 222: an unfinished day is never given up to an upload: it waits and is read again by itself
         upload_words = case when locked then 'FinCom could not correct ' || to_char(p_day, 'DD-Mon-YYYY') || ': its month is locked in FinCom. Unlock the month, and FinCom reads the day again.' end,     -- 222
         tries = tries + case when not done and not locked and lists + 1 >= 6 then 1 else 0 end,     -- 222
         next_at = case when not done and not locked and lists + 1 >= 6 then now() + tally_autoday_backoff(tries + 1) else next_at end,     -- 222
         last_why = case when not done and not locked and lists + 1 >= 6 then 'unfinished' else last_why end,     -- 222
         empty_lists = case when not whole then empty_lists when n = 0 then empty_lists + 1 else 0 end     -- 222
   where book_id = p_book and day = p_day;
  return jsonb_build_object('ok', true, 'mine', true, 'n', n, 'want', w, 'done', done, 'removed', rem);
end $function$;
revoke all on function public.tally_check_heads(uuid, date, jsonb, text) from public;
revoke execute on function public.tally_check_heads(uuid, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.tally_check_heads(uuid, date, jsonb, text) to postgres, service_role;

commit;
