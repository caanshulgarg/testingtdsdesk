-- rollback of migration 302 (branch next-fix-post-always-1229): staging's seven bodies as they were before 302, read with
-- pg_get_functiondef on 29-Dec-2026 (md5 of prosrc as 302's guard names them). Runs only over 302's own texts. Grants as
-- before (service_role only). One transaction, lock_timeout 3 s.
begin;
set local lock_timeout = '3s';
do $guard$
declare g record; src text;
begin
  for g in select * from (values
      ('public.tally_post_place(uuid,text,uuid,text)', 'dd771b962eeba39d032fd3a8d066f4ac'),
      ('public.tally_post_pickable_ok(uuid,uuid,text)', 'ffe4609b088e3576683724cfcd788a5b'),
      ('public.tally_post_serving_bridge(uuid,text,text,uuid)', '4b20c8596df6005fb9b4b697adf4d3fe'),
      ('public.tally_post_unrouted_ok(uuid,uuid,text)', '08b4373ebee72efc40c01cd1edb0fa3b'),
      ('public.tally_post_take_for(uuid,text,boolean,uuid[])', '3150c753377a780e6eeef8cf53773fdb'),
      ('public.tally_post_take_for(uuid,text,boolean)', '2ae75076a704c0d92c4b83ddd955ac26'),
      ('public.tally_post_count_for(uuid,text,boolean)', '79f71f94d4e073e37bad748cfc3f95ab')) v(sig, cur) loop
    select p.prosrc into src from pg_proc p where p.oid = to_regprocedure(g.sig);
    if src is null or md5(src) <> g.cur then raise exception 'rollback 302: % is not 302''s text. Nothing was changed.', g.sig; end if;
  end loop;
end $guard$;
CREATE OR REPLACE FUNCTION public.tally_post_place(p_firm uuid, p_company text, p_device uuid, p_bridge text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
$function$

;
revoke all on function public.tally_post_place(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_place(uuid, text, uuid, text) to service_role;

CREATE OR REPLACE FUNCTION public.tally_post_pickable_ok(p_job uuid, p_device uuid, p_bridge text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((
    select j.status = 'waiting' and j.taken_by is null and j.taken_at is null and coalesce(j.attempts, 0) = 0 and j.resend_only is null
       and not coalesce(j.checking, false) and j.target_bridge is not null and j.target_bridge <> p_bridge
       and coalesce(p_bridge, '') ~ '^go-[0-9a-f]{6,32}$' and me.firm_id = j.firm_id
       and not exists (select 1 from tally_post_checks c where c.job_id = j.id)
       and tally_bridge_device(j.firm_id, p_bridge) = p_device and tally_bridge_may_post(p_device, p_bridge)
       and not tally_bridge_serves(j.device_id, j.target_bridge, j.company, l.company_guid)
       and tally_bridge_serves(p_device, p_bridge, j.company, l.company_guid)
       and (l.data_loc is null or (tally_link_loc(p_device, p_bridge, j.company) ->> 'loc') is not distinct from l.data_loc)
      from tally_post_jobs j
      join tally_devices me on me.id = p_device and not coalesce(me.revoked, false)
      left join tally_companies tc on tc.firm_id = j.firm_id and tc.company = j.company
      left join tally_links l on l.firm_id = j.firm_id and l.book_id = tc.book_id and l.state = 'linked'
     where j.id = p_job), false)
$function$

;
revoke all on function public.tally_post_pickable_ok(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_pickable_ok(uuid, uuid, text) to service_role;

CREATE OR REPLACE FUNCTION public.tally_post_serving_bridge(p_firm uuid, p_company text, p_guid text, p_pref uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object('device', d.id, 'bridge', k.key)
    from tally_devices d, jsonb_each(case when jsonb_typeof(d.info -> 'bridges') = 'object' then d.info -> 'bridges' else '{}'::jsonb end) k
   where d.firm_id = p_firm and not coalesce(d.revoked, false) and k.key ~ '^go-[0-9a-f]{6,32}$'
     and tally_bridge_device(p_firm, k.key) = d.id and tally_bridge_may_post(d.id, k.key)
     and tally_bridge_serves(d.id, k.key, p_company, p_guid)
     -- review 1: the link's data location (tally_links.data_loc, when it has one): never a copy of the company elsewhere
     and coalesce((select l.data_loc is null or (tally_link_loc(d.id, k.key, p_company) ->> 'loc') is not distinct from l.data_loc
                     from tally_links l join tally_companies tc on tc.firm_id = l.firm_id and tc.book_id = l.book_id
                    where l.firm_id = p_firm and tc.company = p_company and l.state = 'linked' limit 1), true)
   order by (d.id = p_pref) desc nulls last, k.value ->> 'at' desc nulls last, k.key limit 1
$function$

;
revoke all on function public.tally_post_serving_bridge(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.tally_post_serving_bridge(uuid, text, text, uuid) to service_role;

CREATE OR REPLACE FUNCTION public.tally_post_unrouted_ok(p_job uuid, p_device uuid, p_bridge text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce((
    select j.status = 'waiting' and j.device_id is null and j.target_bridge is null
       and j.taken_by is null and j.taken_at is null and j.first_taken_at is null and j.resend_only is null
       and not coalesce(j.checking, false) and j.stop_reason is null and coalesce(j.payload ->> 'recorded', '') <> 'true'
       and coalesce(p_bridge, '') ~ '^go-[0-9a-f]{6,32}$' and me.firm_id = j.firm_id
       and not exists (select 1 from tally_post_checks c where c.job_id = j.id)
       and tally_bridge_device(j.firm_id, p_bridge) = p_device and tally_bridge_may_post(p_device, p_bridge)
       -- 174's check for another bridge (tally_post_check_bridge_ok), all of it required: the very company (the link's
       -- GUID named for it in this key's beat), open in this bridge's Tally now, read from the link's data location
       and exists (select 1 from tally_links l join tally_companies tc on tc.firm_id = l.firm_id and tc.book_id = l.book_id
                    -- (posting stopped since it was queued is not judged here: the take holds it with the reason, as 174)
                    where l.firm_id = j.firm_id and l.client_id = j.client_id and l.state = 'linked'
                      and lower(tally_nm(tc.company)) = lower(tally_nm(j.company))
                      and nullif(btrim(coalesce(l.company_guid, '')), '') is not null
                      and tally_bridge_serves(p_device, p_bridge, j.company, l.company_guid)
                      and l.data_loc is not null and (tally_link_loc(p_device, p_bridge, j.company) ->> 'loc') = l.data_loc
                      -- the bridge's own list of open companies with their GUIDs (info.bridges[id].cos, migration 146) when it
                      -- sends one; else its key's beat
                      and case when jsonb_typeof(me.info -> 'bridges' -> p_bridge -> 'cos') = 'array'
                            then exists (select 1 from jsonb_array_elements(me.info -> 'bridges' -> p_bridge -> 'cos') c where jsonb_typeof(c) = 'array'
                                          and lower(tally_nm(c ->> 0)) = lower(tally_nm(j.company)) and lower(btrim(coalesce(c ->> 1, ''))) = lower(btrim(l.company_guid)))
                            else jsonb_typeof(me.info -> 'beat' -> 'companies') = 'array'
                             and exists (select 1 from jsonb_array_elements(me.info -> 'beat' -> 'companies') c where jsonb_typeof(c) = 'object'
                                          and lower(tally_nm(c ->> 'name')) = lower(tally_nm(j.company)) and lower(btrim(coalesce(c ->> 'guid', ''))) = lower(btrim(l.company_guid))) end)
      from tally_post_jobs j
      join tally_devices me on me.id = p_device and not coalesce(me.revoked, false)
     where j.id = p_job), false)
$function$

;
revoke all on function public.tally_post_unrouted_ok(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_unrouted_ok(uuid, uuid, text) to service_role;

CREATE OR REPLACE FUNCTION public.tally_post_take_for(p_device uuid, p_bridge text, p_main boolean, p_skip uuid[])
 RETURNS SETOF tally_post_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
end $function$

;
revoke all on function public.tally_post_take_for(uuid, text, boolean, uuid[]) from public, anon, authenticated;
grant execute on function public.tally_post_take_for(uuid, text, boolean, uuid[]) to service_role;

CREATE OR REPLACE FUNCTION public.tally_post_take_for(p_device uuid, p_bridge text, p_main boolean)
 RETURNS SETOF tally_post_jobs
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare jid uuid; fm uuid; i integer;
begin
  -- 174: the posting about to be handed out is checked (tally_post_job_blocked); one that may no longer be posted is held
  -- (tally_post_hold_job: failed when never taken, else the stop flag) and the next is looked at; a stop-flagged one never
  select d.firm_id into fm from tally_devices d where d.id = p_device;
  -- 54's text: the bridge's own postings first (4a.: a go- bridge only for a company its own beat has open)
  for i in 1..20 loop
    select j.id into jid from tally_post_jobs j
     where j.device_id = p_device and j.status = 'waiting' and tally_post_mine_ok(j.id, p_device, p_bridge, p_main)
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
     where j.firm_id = me.firm_id and j.status = 'waiting' and j.taken_by is null and tally_post_pickable_ok(j.id, p_device, p_bridge)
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
     where j.firm_id = fm and j.status = 'waiting' and j.device_id is null and j.stop_reason is null and tally_post_unrouted_ok(j.id, p_device, p_bridge)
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
end $function$

;
revoke all on function public.tally_post_take_for(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_take_for(uuid, text, boolean) to service_role;

CREATE OR REPLACE FUNCTION public.tally_post_count_for(p_device uuid, p_bridge text, p_main boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare n integer; w jsonb; go boolean := coalesce(p_bridge, '') ~ '^go-[0-9a-f]{6,32}$'; r record;
begin
  with mine as materialized (
    select j.id, j.firm_id, j.client_id, j.company, j.message, j.stop_reason, j.created_at from tally_post_jobs j
     where j.device_id = p_device and j.status = 'waiting' and j.access_held_at is null and tally_post_mine_ok(j.id, p_device, p_bridge, p_main)
       and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)   -- 228: an old posting never handed out waits for a person
       and not (j.message like 'Put back for the same FinCom Bridge%' and j.updated_at > now() - interval '30 seconds')),   -- (the put-back's pause, as the hand-out)
  gk as materialized (
    select g.firm_id, g.client_id, g.company, tally_post_linked_ok(g.firm_id, g.client_id, g.company, p_device, p_bridge) as ok
      from (select distinct m.firm_id, m.client_id, m.company from mine m) g),
  gw as materialized (select gk.*, case when not gk.ok then left(tally_post_linked_why_for(gk.firm_id, gk.client_id, gk.company, p_device, p_bridge), 300) end as why from gk)
  select (select count(*)::int from mine m join gw on gw.firm_id = m.firm_id and gw.client_id is not distinct from m.client_id and gw.company is not distinct from m.company where gw.ok),
         -- the words: refused, the gate's words (empty over its own once open: never another writer's)
         (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'why', x.why)), '[]'::jsonb) from (
            select m.id, coalesce(gw.why, '') as why from mine m join gw on gw.firm_id = m.firm_id and gw.client_id is not distinct from m.client_id and gw.company is not distinct from m.company
             where m.stop_reason is null and ((not gw.ok and gw.why is not null and m.message is distinct from gw.why and (coalesce(m.message, '') = '' or m.message like 'Not posted yet: %'))
                                              or (gw.ok and m.message like 'Not posted yet: %'))
             order by m.created_at limit 20) x)
    into n, w;
  if go then
    n := n + (with pk as materialized (
                select j.firm_id, j.client_id, j.company from tally_post_jobs j join tally_devices me on me.id = p_device
                 where j.firm_id = me.firm_id and j.status = 'waiting' and j.access_held_at is null and j.taken_by is null and tally_post_pickable_ok(j.id, p_device, p_bridge) and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)),   -- 228
              pg as materialized (select g.*, tally_post_linked_ok(g.firm_id, g.client_id, g.company, p_device, p_bridge) as ok from (select distinct * from pk) g)
              select count(*)::int from pk join pg on pg.firm_id = pk.firm_id and pg.client_id is not distinct from pk.client_id and pg.company is not distinct from pk.company where pg.ok)
           + (with uk as materialized (select j.firm_id, j.client_id, j.company from tally_post_jobs j join tally_devices me on me.id = p_device
                                          where j.firm_id = me.firm_id and j.status = 'waiting' and j.access_held_at is null and j.device_id is null and tally_post_unrouted_ok(j.id, p_device, p_bridge) and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)),   -- 228
                   ug as materialized (select g.*, tally_post_linked_ok(g.firm_id, g.client_id, g.company, p_device, p_bridge) as ok from (select distinct * from uk) g)
              select count(*)::int from uk join ug on ug.firm_id = uk.firm_id and ug.client_id is not distinct from uk.client_id and ug.company is not distinct from uk.company where ug.ok);
  end if;
  if jsonb_array_length(w) > 0 then
    begin
      if tally_bridge_may_post(p_device, p_bridge) then   -- (cleared too only by a bridge that may post: its gate is the one judged)
        for r in select (x->>'id')::uuid as id, x->>'why' as why from jsonb_array_elements(w) x loop
          perform 1 from tally_post_jobs j where j.id = r.id for update skip locked;
          if found then
            update tally_post_jobs set message = r.why
             where id = r.id and status = 'waiting' and stop_reason is null and (coalesce(message, '') = '' or message like 'Not posted yet: %') and message is distinct from r.why;
          end if;
        end loop;
      end if;
    exception when others then null;   -- (the words are a courtesy; the count stands)
    end;
  end if;
  return n;
end $function$

;
revoke all on function public.tally_post_count_for(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_count_for(uuid, text, boolean) to service_role;

commit;
