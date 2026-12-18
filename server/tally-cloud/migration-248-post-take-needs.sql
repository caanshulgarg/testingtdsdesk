-- migration-248-post-take-needs.sql (18-Dec-2026, branch next-zero-exceptions). Written, NOT run: the owner reads it and
-- runs it after his own review. Runs after 242 (its four-argument tally_post_take_for is checked first). Made-up data only
-- in its test (tests/run_migration248.py, a throwaway PostgreSQL with the real chain of migrations).
--
-- Why (the final review of next-zero-exceptions, item 1): a posting whose entries need a newer FinCom Bridge (a voucher
-- type Tally numbers by hand: the page stamps vouchers[].needs, app/src/lib/zeroExcGlue.js) must never be handed to an
-- older bridge, nor into a separate copy of the company (another data folder sharing the company's GUID). tally-ingest
-- used to skip such postings before the take and hand one back after it; a posting handed back kept first_taken_at, and
-- 228's text then never hands it to any go- bridge again (it waited for ever). The check now sits in the take itself, in
-- the same statement that locks and takes the posting: nothing to skip before, nothing to hand back after, no race.
--
-- What 248 does:
--   1. tally_post_needs_ok(job, device, bridge): true for a posting none of whose entries carries "needs"; else true only
--      when this bridge's own beat (tally_devices.info.bridges[bridge].version, as the bridge last told the cloud) is at
--      least the newest version its entries need (compared as numbers: 2.5.100 is newer than 2.5.34), and, when the link
--      record knows the company's data place, this bridge reads that very place (tally_link_loc = tally_links.data_loc, as
--      142's tally_post_pickable_ok asks). A version not reported, or not of the form n.n.n: no.
--   2. tally_post_take_for(uuid, text, boolean, uuid[]): 242's text, with "and tally_post_needs_ok(j.id, p_device,
--      p_bridge)" added to each of its three searches and one comment line. Same signature (create or replace); the
--      three-argument function is not touched (tally-ingest of this branch always calls the four-argument one).
-- Add-only in effect: one new function, one replaced with the same signature; nothing dropped, no row changed. One
-- transaction, lock_timeout 10 s; safe to run twice. Guard: the four-argument text is 242's (md5 of prosrc
-- 488ea99b4c754e2cb6b185c8476076c5) or 248's own (in the guard). SECURITY
-- DEFINER with search_path public, pg_temp; grants explicit (service_role only), as 242's.
-- Deploy order: 248, then the tally-ingest of this branch (it no longer skips such postings itself; with an older cloud it
-- logs "migration 248 not run" and such a posting could reach an older bridge, as before this branch).
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard
do $guard$
declare b text;
begin
  select md5(p.prosrc) into b from pg_proc p where p.oid = to_regprocedure('public.tally_post_take_for(uuid, text, boolean, uuid[])');
  if b is null then
    raise exception 'migration 248: tally_post_take_for(uuid, text, boolean, uuid[]) is missing (run 242 first)';
  end if;
  if b not in ('488ea99b4c754e2cb6b185c8476076c5', 'f36f9bb13f2ca8f908b6e28ccd71f9be') then
    raise exception 'migration 248: tally_post_take_for(uuid, text, boolean, uuid[]) is neither 242''s nor 248''s text (md5 %); not replaced (look at it first)', b;
  end if;
end $guard$;

-- ---------------------------------------------------------------- 1. may this bridge be handed this posting's entries
create or replace function public.tally_post_needs_ok(p_job uuid, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  with job as (
    select j.id, j.firm_id, j.company, j.payload from tally_post_jobs j where j.id = p_job
  ), need as (
    select max(string_to_array(v ->> 'needs', '.')::int[]) as v
      from job, jsonb_array_elements(case when jsonb_typeof(job.payload -> 'vouchers') = 'array' then job.payload -> 'vouchers' else '[]'::jsonb end) v
     where jsonb_typeof(v) = 'object' and coalesce(v ->> 'needs', '') ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$'
  ), mine as (
    select string_to_array(d.info -> 'bridges' -> p_bridge ->> 'version', '.')::int[] as v
      from tally_devices d
     where d.id = p_device and coalesce(d.info -> 'bridges' -> p_bridge ->> 'version', '') ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$'
  )
  select case
    when (select v from need) is null then true
    else coalesce((select mine.v >= (select v from need) from mine), false)
     and coalesce((select l.data_loc is null or (tally_link_loc(p_device, p_bridge, job.company) ->> 'loc') is not distinct from l.data_loc
                      from job
                      left join tally_companies tc on tc.firm_id = job.firm_id and tc.company = job.company
                      left join tally_links l on l.firm_id = job.firm_id and l.book_id = tc.book_id and l.state = 'linked'), false)
  end
$function$;
comment on function public.tally_post_needs_ok(uuid, uuid, text) is 'a posting whose entries need a newer FinCom Bridge: only to a bridge of that version reading the linked data place (migration 248)';
revoke all on function public.tally_post_needs_ok(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_needs_ok(uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------- 2. the take: 242's searches, each with that check
create or replace function public.tally_post_take_for(p_device uuid, p_bridge text, p_main boolean, p_skip uuid[])
returns setof public.tally_post_jobs language plpgsql security definer set search_path = public, pg_temp as $function$
declare jid uuid; fm uuid; i integer;
begin
  -- 242: as 228's three-argument text, with the postings named in p_skip never handed out (and never held) by this call
  -- 248: and a posting whose entries need a newer bridge, or the linked data place, only to a bridge that has them
  -- 174: the posting about to be handed out is checked (tally_post_job_blocked); one that may no longer be posted is held
  -- (tally_post_hold_job: failed when never taken, else the stop flag) and the next is looked at; a stop-flagged one never
  select d.firm_id into fm from tally_devices d where d.id = p_device;
  -- 54's text: the bridge's own postings first (4a.: a go- bridge only for a company its own beat has open)
  for i in 1..20 loop
    select j.id into jid from tally_post_jobs j
     where j.device_id = p_device and j.status = 'waiting' and not (j.id = any(coalesce(p_skip, '{}'::uuid[]))) and tally_post_mine_ok(j.id, p_device, p_bridge, p_main)
       and j.firm_id = fm and j.stop_reason is null
       and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)   -- 228: an old posting never handed out waits for a person
       and (j.taken_by = p_bridge or (j.taken_by is null and ((j.taken_at is null and j.first_taken_at is null) or p_bridge !~ '^go-[0-9a-f]{6,32}$')))   -- once taken: only by the bridge that took it (H2a; a v1 take, by its history too: a v1 bridge, LOW 6 / fourth review LOW 1)
       and tally_post_linked_open(j.id, p_device, p_bridge)   -- 202: the linked company's GUID open on this bridge
       and tally_post_needs_ok(j.id, p_device, p_bridge)   -- 248
       -- (the sixth review) put back after FinCom could not confirm in time (tally-ingest's posts_update): taken again after 30 s
       and not (j.message like 'Put back for the same FinCom Bridge%' and j.updated_at > now() - interval '30 seconds')
     order by j.created_at limit 1 for update skip locked;
    exit when jid is null;
    if tally_post_job_blocked(jid) is null then
      return query
      update tally_post_jobs set status = 'taken', company_guid = coalesce(company_guid, tally_post_link_guid(firm_id, client_id, company)), taken_at = now(), first_taken_at = coalesce(first_taken_at, now()), updated_at = now(), seq = null, message = 'Taken by the Tally computer',
             taken_by = case when p_bridge ~ '^go-[0-9a-f]{6,32}$' then p_bridge else taken_by end   -- final review M1: the bridge that took it
       where id = jid and tally_post_job_blocked(id) is null   -- (the check again in the stamping statement: a change seen now holds it)
      returning *;
      if found then return; end if;
    end if;
    perform tally_post_hold_job(jid);
  end loop;
  -- 142: a posting of the firm never taken, whose bridge does not have the company open now while this one does
  for i in 1..20 loop
    select j.id into jid from tally_post_jobs j join tally_devices me on me.id = p_device
     where j.firm_id = me.firm_id and j.status = 'waiting' and not (j.id = any(coalesce(p_skip, '{}'::uuid[]))) and j.taken_by is null and tally_post_pickable_ok(j.id, p_device, p_bridge)
       and j.stop_reason is null
       and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)   -- 228: an old posting never handed out waits for a person
       and tally_post_linked_open(j.id, p_device, p_bridge)   -- 202
       and tally_post_needs_ok(j.id, p_device, p_bridge)   -- 248
     order by j.created_at limit 1 for update of j skip locked;
    exit when jid is null;
    if tally_post_job_blocked(jid) is null then
      return query
      update tally_post_jobs set status = 'taken', company_guid = coalesce(company_guid, tally_post_link_guid(firm_id, client_id, company)), taken_at = now(), first_taken_at = coalesce(first_taken_at, now()), updated_at = now(), seq = null, device_id = p_device, target_bridge = p_bridge, taken_by = p_bridge,
             message = left('Taken by the FinCom Bridge that has ' || company || ' open now (the one it was queued for did not have it open)', 300)
       where id = jid and status = 'waiting' and taken_by is null and taken_at is null and tally_post_job_blocked(id) is null
      returning *;
      if found then return; end if;
    end if;
    perform tally_post_hold_job(jid);
  end loop;
  -- 185: a posting queued for no computer (device_id null), never taken: the first FinCom Bridge 2.x that has that very
  -- company open (tally_post_unrouted_ok: the link's GUID in its beat and the link's data location) takes it. The row is
  -- locked (skip locked: a second bridge asking at the same moment is handed nothing) and taken in ONE update that holds
  -- only while it is still waiting, for no computer and never taken: it then belongs to this bridge and its key
  -- (device_id, target_bridge, taken_by), as a posting picked up (142) does. An older bridge (no "go-" id) never comes here
  if coalesce(p_bridge, '') !~ '^go-[0-9a-f]{6,32}$' then return; end if;
  for i in 1..20 loop
    select j.id into jid from tally_post_jobs j
     where j.firm_id = fm and j.status = 'waiting' and not (j.id = any(coalesce(p_skip, '{}'::uuid[]))) and j.device_id is null and j.stop_reason is null and tally_post_unrouted_ok(j.id, p_device, p_bridge)
       and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)   -- 228: an old posting never handed out waits for a person
       and tally_post_linked_open(j.id, p_device, p_bridge)   -- 203: here too (two open companies of the name: never)
       and tally_post_needs_ok(j.id, p_device, p_bridge)   -- 248
     order by j.created_at limit 1 for update of j skip locked;
    if jid is null then return; end if;
    if tally_post_job_blocked(jid) is null then
      return query
      update tally_post_jobs set status = 'taken', company_guid = coalesce(company_guid, tally_post_link_guid(firm_id, client_id, company)), taken_at = now(), first_taken_at = coalesce(first_taken_at, now()), updated_at = now(), seq = null, device_id = p_device, target_bridge = p_bridge, taken_by = p_bridge,
             message = left('Taken by the FinCom Bridge that has ' || company || ' open now (it was queued for whichever computer opens it)', 300)
       where id = jid and status = 'waiting' and device_id is null and taken_by is null and taken_at is null and first_taken_at is null and tally_post_job_blocked(id) is null
      returning *;
      if found then return; end if;
    end if;
    perform tally_post_hold_job(jid);
  end loop;
end $function$;

comment on function public.tally_post_take_for(uuid, text, boolean, uuid[]) is 'tally post take for, skipping some postings and those needing a newer bridge or the linked data place (migrations 242, 248)';
revoke all on function public.tally_post_take_for(uuid, text, boolean, uuid[]) from public, anon, authenticated;
grant execute on function public.tally_post_take_for(uuid, text, boolean, uuid[]) to service_role;

commit;
