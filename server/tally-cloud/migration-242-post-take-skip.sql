-- migration-242-post-take-skip.sql (18-Dec-2026, branch next-any-computer). Written, NOT run: the owner reads it and runs
-- it after his own review. Runs after 228 (its tally_post_take_for is checked first); independent of 238-241.
--
-- Why (the third review of next-any-computer, speed): a posting moved to a FinCom Bridge that it may not be handed now
-- (held from it after it could not start it, or a take-over it cannot read) must not stop that bridge's OTHER postings.
-- tally-ingest then asks tally_post_take_for to skip that one posting.
--
-- What 242 does: ONE new overload, tally_post_take_for(p_device uuid, p_bridge text, p_main boolean, p_skip uuid[]): 228's
-- text exactly, with "and not (j.id = any(coalesce(p_skip, '{}'::uuid[])))" added to each of its three searches (a
-- skipped posting is neither handed out nor held by this call), and one comment line. The three-argument function is not
-- touched (tally-ingest falls back to it on a cloud without 242, as before).
-- Add-only: a new function signature; nothing dropped, no row changed. One transaction, lock_timeout 10 s; safe to run
-- twice. Guard: the live three-argument text is 228's (md5 of prosrc 0bd617763831e39909967606669a98ee on staging,
-- 18-Dec-2026), and an existing four-argument one is 242's own (488ea99b4c754e2cb6b185c8476076c5). SECURITY DEFINER with search_path public, pg_temp;
-- grants explicit, as 54/228's (service_role only).
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard
do $guard$
declare a text; b text;
begin
  select md5(p.prosrc) into a from pg_proc p where p.oid = to_regprocedure('public.tally_post_take_for(uuid, text, boolean)');
  if a is null or a <> '0bd617763831e39909967606669a98ee' then
    raise exception 'migration 242: tally_post_take_for(uuid, text, boolean) is not 228''s text (md5 %); not added (look at it first)', a;
  end if;
  select md5(p.prosrc) into b from pg_proc p where p.oid = to_regprocedure('public.tally_post_take_for(uuid, text, boolean, uuid[])');
  if b is not null and b <> '488ea99b4c754e2cb6b185c8476076c5' then
    raise exception 'migration 242: tally_post_take_for(uuid, text, boolean, uuid[]) exists with another text (md5 %); not replaced', b;
  end if;
end $guard$;

-- ---------------------------------------------------------------- 1. the overload: 228's searches, the skipped postings left out
create or replace function public.tally_post_take_for(p_device uuid, p_bridge text, p_main boolean, p_skip uuid[])
returns setof public.tally_post_jobs language plpgsql security definer set search_path = public, pg_temp as $function$
declare jid uuid; fm uuid; i integer;
begin
  -- 242: as 228's three-argument text, with the postings named in p_skip never handed out (and never held) by this call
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

comment on function public.tally_post_take_for(uuid, text, boolean, uuid[]) is 'tally post take for, skipping some postings (migration 242; 228''s text)';
revoke all on function public.tally_post_take_for(uuid, text, boolean, uuid[]) from public, anon, authenticated;
grant execute on function public.tally_post_take_for(uuid, text, boolean, uuid[]) to service_role;

commit;
