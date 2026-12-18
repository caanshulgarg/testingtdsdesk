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
--   1. tally_post_place(firm, company, device, bridge): the linked data place as this bridge reads it, 'ok' | 'copy' |
--      'unconfirmed'. 'ok': the link knows no place; the very location (127's tally_link_loc: computer and folder); the
--      link's UNC folder (\\server\share\..., normalised by 127's tally_folder_norm) from any computer: the same share is
--      the same data; or the link's folder on the computer key the link was made from (tally_links.device_id), so a
--      computer renamed keeps its place. 'copy': the same computer opens another real folder. 'unconfirmed': another
--      computer on a local path or a mapped drive letter (FinCom cannot prove Z:\ on two computers is the same data), or
--      no real folder known (Tally's "Data:"). The final review of 9c60e3a37: tally_link_loc puts the computer's name in
--      the location, so comparing locations alone refused a shared folder and a renamed computer.
--   2. tally_post_needs_ok(job, device, bridge): true for a posting none of whose entries carries "needs"; an entry's
--      "needs" that is not a version n.n.n: false for that posting only (fails closed, its other postings as ever). Else
--      true only when this bridge's own beat (tally_devices.info.bridges[bridge].version: as the bridge last told the
--      cloud, up to one beat behind, accepted) is at least the newest version its entries need (as numbers: 2.5.100 is
--      newer than 2.5.34), and tally_post_place is 'ok'. A version not reported, or not of the form n.n.n: no.
--   3. tally_post_take_for(uuid, text, boolean, uuid[]): 242's text, with "and tally_post_needs_ok(j.id, p_device,
--      p_bridge)" added to each of its three searches and one comment line. Same signature (create or replace); the
--      three-argument function is not touched (tally-ingest of this branch always calls the four-argument one).
-- The company is joined by its exact name, as 142's tally_post_pickable_ok joins it (left as it is in both).
-- Add-only in effect: two new functions, one replaced with the same signature; nothing dropped, no row changed. One
-- transaction, lock_timeout 10 s; safe to run twice. Guard: the four-argument text is 242's (md5 of prosrc
-- 488ea99b4c754e2cb6b185c8476076c5, staging's) or 248's own (in the guard). SECURITY DEFINER with search_path public,
-- pg_temp; grants explicit (service_role only), as 242's.
-- Deploy order: 248, then the tally-ingest of this branch. Without 248 that tally-ingest keeps postings that need a newer
-- bridge from an older one itself (it names them in p_skip) and logs "migration 248 not run".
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

-- ---------------------------------------------------------------- 1. the linked data place, as this bridge reads it
-- 'ok' when this bridge reads the linked company's data place: the link knows none; the very location (127's
-- tally_link_loc: the computer and the folder); a UNC folder (\\server\share\...) that is the link's, normalised (the same
-- share is the same data, whichever computer opens it); or the link's own folder on the computer key the link was made
-- from (tally_links.device_id: a computer renamed keeps its key). 'copy': the same computer (by key or name) opens another
-- real folder: a separate copy. 'unconfirmed': anything else (another computer on a local path or a mapped drive, which
-- FinCom cannot prove is the same data; no real folder known, Tally's "Data:"): never posted there. (The company is matched
-- by its exact name, as 142's pick-up matches it; the owner's choice of another place, tally_link_place_choose, moves the
-- link and so is 'ok' there)
create or replace function public.tally_post_place(p_firm uuid, p_company text, p_device uuid, p_bridge text)
returns text language sql stable security definer set search_path = public, pg_temp as $function$
  with l as (
    -- (a link record from before 127 kept no folder: the folder its place recorded, tally_link_places)
    select l.data_loc, coalesce(l.data_folder, (select p.data_folder from tally_link_places p where p.firm_id = l.firm_id and p.book_id = l.book_id and p.data_loc = l.data_loc)) as data_folder,
           l.device_id, l.computer
      from tally_companies tc join tally_links l on l.firm_id = tc.firm_id and l.book_id = tc.book_id and l.state = 'linked'
     where tc.firm_id = p_firm and tc.company = p_company
  ), x as (
    select tally_link_loc(p_device, p_bridge, p_company) as v
  )
  select case
    when not exists (select 1 from l) or (select data_loc from l) is null then 'ok'
    when (select v ->> 'loc' from x) = (select data_loc from l) then 'ok'
    when public.tally_folder_norm((select v ->> 'folder' from x)) is not null
     and public.tally_folder_norm((select v ->> 'folder' from x)) = public.tally_folder_norm((select data_folder from l))
     and (((select data_folder from l) is not null and left(public.tally_folder_norm((select data_folder from l)), 2) = '\\'
           -- a shared folder only on a real host: never \\?\, \\.\, localhost, 127.*, ::1, nor the computer's own name
           and split_part(substr(public.tally_folder_norm((select data_folder from l)), 3), '\', 1) not in ('?', '.', 'localhost', '::1', '[::1]', '')
           and split_part(substr(public.tally_folder_norm((select data_folder from l)), 3), '\', 1) !~ '^127\.'
           and split_part(substr(public.tally_folder_norm((select data_folder from l)), 3), '\', 1) <> lower(btrim(coalesce((select v ->> 'computer' from x), '')))
           and split_part(substr(public.tally_folder_norm((select data_folder from l)), 3), '\', 1) <> lower(btrim(coalesce((select computer from l), ''))))
          or (select device_id from l) = p_device) then 'ok'
    when public.tally_folder_norm((select v ->> 'folder' from x)) is not null
     and ((select device_id from l) = p_device or lower(btrim(coalesce((select v ->> 'computer' from x), ''))) = lower(btrim(coalesce((select computer from l), '-')))) then 'copy'
    else 'unconfirmed'
  end
$function$;
comment on function public.tally_post_place(uuid, text, uuid, text) is 'the linked data place as a bridge reads it: ok, copy or unconfirmed (migration 248)';
revoke all on function public.tally_post_place(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_place(uuid, text, uuid, text) to service_role;

-- ---------------------------------------------------------------- 2. may this bridge be handed this posting's entries
-- true for a posting none of whose entries carries "needs"; an entry's "needs" that is not a version n.n.n (a number,
-- "abc", "2.5", "2.5.31.1"): that posting is handed to no bridge (its other postings as ever). Else only to a bridge whose
-- own beat (tally_devices.info.bridges[bridge].version, as the bridge last told the cloud: up to one beat behind an update
-- or a downgrade, accepted) is at least the newest version its entries need (as numbers: 2.5.100 is newer than 2.5.34),
-- reading the linked data place (tally_post_place 'ok'). A version not reported, or not of the form n.n.n: no
create or replace function public.tally_post_needs_ok(p_job uuid, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  with job as (
    select j.id, j.firm_id, j.company, j.payload from tally_post_jobs j where j.id = p_job
  ), e as (
    select v from job, jsonb_array_elements(case when jsonb_typeof(job.payload -> 'vouchers') = 'array' then job.payload -> 'vouchers' else '[]'::jsonb end) v
     where jsonb_typeof(v) = 'object' and v ? 'needs' and jsonb_typeof(v -> 'needs') <> 'null'
  ), need as (
    select max(string_to_array(v ->> 'needs', '.')::int[]) as v from e
     where jsonb_typeof(v -> 'needs') = 'string' and (v ->> 'needs') ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$'
  ), mine as (
    select string_to_array(d.info -> 'bridges' -> p_bridge ->> 'version', '.')::int[] as v
      from tally_devices d
     where d.id = p_device and coalesce(d.info -> 'bridges' -> p_bridge ->> 'version', '') ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$'
  )
  select case
    when not exists (select 1 from e) then true
    when exists (select 1 from e where not (jsonb_typeof(v -> 'needs') = 'string' and (v ->> 'needs') ~ '^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}$')) then false
    else coalesce((select mine.v >= (select v from need) from mine), false)
     and coalesce((select tally_post_place(job.firm_id, job.company, p_device, p_bridge) = 'ok' from job), false)
  end
$function$;
comment on function public.tally_post_needs_ok(uuid, uuid, text) is 'a posting whose entries need a newer FinCom Bridge: only to a bridge of that version reading the linked data place (migration 248)';
revoke all on function public.tally_post_needs_ok(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_needs_ok(uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------- 3. the take: 242's searches, each with that check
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
