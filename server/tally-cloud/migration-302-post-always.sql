-- migration 302: a posting goes to Tally whenever a FinCom Bridge of the firm has the linked company open, however many
-- days later (branch next-fix-post-always-1229, 29-Dec-2026). After 301 (and 142, 185, 228, 248, 289 whose texts it changes).
-- The owner, 29-Dec-2026: "It should post whenever we try to post irrespective of days of opening of bridge..it should work
-- smoothly". Staging, 29-Dec 15:25 IST: 100 bank lines (job 904939ad) sat 'waiting', 0 attempts: the one live bridge with
-- the company open (same firm, same computer NWS144, the link's GUID open) reports Tally's data folder as "Data:" (a folder
-- relative to Tally, not a real path), so the link's data location was never proved there and no rule let it take them.
-- What 302 changes:
--   1. tally_post_place (248's text; the one rule for "the linked data place"): new 'ok' when the bridge sends Tally's own
--      word "Data:" for its folder (no real path; never a blank, %VAR%, D:, \Data or no folder) AND it is a bridge of the
--      same firm, on the computer the link's data location was read on (a tally_link_places row with that location, else
--      tally_links.computer), AND it reports the linked company open by the link's company name with the link's GUID, and
--      no other GUID under that name. A bridge whose folder IS resolvable and differs stays refused ('copy'/'unconfirmed').
--   2. tally_post_pickable_ok (142), tally_post_serving_bridge (142) and tally_post_unrouted_ok (185): their data-location
--      check is now tally_post_place(...) = 'ok' (248's take already asks it for entries that need the place), so pick-up,
--      routing (301's body uses tally_post_serving_bridge) and the queue for no computer never contradict one another.
--      (tally_post_place's 'ok' also covers the link's shared UNC folder read from another computer, as 248 decided.)
--   3. 228's 12-hour hold is lifted: tally_post_take_for (both) and tally_post_count_for no longer skip a posting never
--      handed out only because it was made more than 12 hours ago (`j.created_at > now() - interval '12 hours'` becomes
--      `true`, in each of their three looks, and 228's words beside it say so; every other rule of theirs unchanged). A posting once taken or attempted was
--      never held by 228 and still goes only to the bridge that took it. tally_post_confirm_old stays (StuckPostAsk uses it).
-- Unchanged: who may post, the firm, the GUID checks (tally_post_linked_open in every take), one taker (skip locked),
-- grants. No row is changed. Guard: each body staging's text (md5 of prosrc) or 302's. One transaction, lock_timeout 3 s,
-- safe twice. SECURITY DEFINER, search_path public, pg_temp; grants explicit (service_role only, as before).
-- Routing (tally_post_serving_bridge) puts a bridge that reads the link's very location before a "Data:" one.
-- Known and accepted (the owner's decision; review of 29-Dec findings 2, 3, 5):
--   - FinCom Bridge 2.5.35+ also sends "Data:" when it could not trust the folder (tally.ini saved after Tally started, this
--     login's VirtualStore copy, Tally under Program Files). A separate copy of the company in such a login, with the same
--     GUID and name (a restored backup), on the same computer, would be taken for the linked one.
--   - The computer is the Windows name the bridge reports (no machine id is kept yet): two computers of the firm with the
--     same name are not told apart.
--   - A posting is not re-read against Tally before it is sent (the bridge's round 15: its own posted-ids.json only): an
--     entry keyed into Tally by hand while its posting waited goes in twice. Before running, list what flows at once:
--       select firm_id, client_id, company, count(*), min(created_at) from tally_post_jobs where status = 'waiting' and
--       taken_by is null and taken_at is null and first_taken_at is null and coalesce(attempts, 0) = 0 and confirmed_at is
--       null and created_at < now() - interval '12 hours' group by 1, 2, 3;   (staging 29-Dec: none)
-- Check after:   select proname, md5(prosrc) from pg_proc where proname in ('tally_post_place','tally_post_pickable_ok',
--                'tally_post_serving_bridge','tally_post_unrouted_ok','tally_post_take_for','tally_post_count_for');
-- Undo:          rollback-302-post-always.sql (staging's seven bodies before 302, as read on 29-Dec).
begin;
set local lock_timeout = '3s';

do $guard$
declare g record; src text;
begin
  for g in select * from (values
      ('public.tally_post_place(uuid,text,uuid,text)', '43059e9c70a9e835a4d21261c7c02e17', 'dd771b962eeba39d032fd3a8d066f4ac'),
      ('public.tally_post_pickable_ok(uuid,uuid,text)', '060edde087ef41fdd47c9193b7d17e83', 'ffe4609b088e3576683724cfcd788a5b'),
      ('public.tally_post_serving_bridge(uuid,text,text,uuid)', '6ebd57ca83845004ccdea456e0a71f7a', '4b20c8596df6005fb9b4b697adf4d3fe'),
      ('public.tally_post_unrouted_ok(uuid,uuid,text)', 'f9e076e12cf8aa31350d067dc595c259', '08b4373ebee72efc40c01cd1edb0fa3b'),
      ('public.tally_post_take_for(uuid,text,boolean,uuid[])', 'f36f9bb13f2ca8f908b6e28ccd71f9be', '3150c753377a780e6eeef8cf53773fdb'),
      ('public.tally_post_take_for(uuid,text,boolean)', '0bd617763831e39909967606669a98ee', '2ae75076a704c0d92c4b83ddd955ac26'),
      ('public.tally_post_count_for(uuid,text,boolean)', '59511da008f42eb6eaf7b0eedb95c537', '79f71f94d4e073e37bad748cfc3f95ab')) v(sig, old, new) loop
    select p.prosrc into src from pg_proc p where p.oid = to_regprocedure(g.sig);
    if src is null or md5(src) not in (g.old, g.new) then
      raise exception 'migration 302: % is missing or not staging''s text or 302''s. Nothing was changed.', g.sig; end if;
  end loop;
  foreach src in array array['public.tally_post_beat_cos(uuid,text)', 'public.tally_link_loc(uuid,text,text)', 'public.tally_nm(text)', 'public.tally_folder_norm(text)'] loop
    if to_regprocedure(src) is null then raise exception 'migration 302: % is missing. Nothing was changed.', src; end if;
  end loop;
end $guard$;

-- 1. the linked data place, 248's rule, with "no real folder, same computer, the link's GUID open" as 'ok'
create or replace function public.tally_post_place(p_firm uuid, p_company text, p_device uuid, p_bridge text)
returns text language sql stable security definer set search_path = public, pg_temp as $function$
  with l as (
    -- (a link record from before 127 kept no folder: the folder its place recorded, tally_link_places)
    select l.data_loc, coalesce(l.data_folder, (select p.data_folder from tally_link_places p where p.firm_id = l.firm_id and p.book_id = l.book_id and p.data_loc = l.data_loc)) as data_folder,
           l.device_id, l.computer,
           -- 302: the computer the link's data location was read on: a place that read that very location (its hash is made
           -- of that computer's name), else the link record's
           coalesce((select nullif(btrim(p.computer), '') from tally_link_places p where p.firm_id = l.firm_id and p.data_loc = l.data_loc
                      and nullif(btrim(p.computer), '') is not null order by p.last_seen desc nulls last limit 1), nullif(btrim(l.computer), '')) as loc_computer,
           lower(btrim(coalesce(l.company_guid, ''))) as guid, l.company_name
      from tally_companies tc join tally_links l on l.firm_id = tc.firm_id and l.book_id = tc.book_id and l.state = 'linked'
     where tc.firm_id = p_firm and tc.company = p_company
  ), x as (
    select tally_link_loc(p_device, p_bridge, p_company) as v
  ), c as (
    -- 302: the companies this bridge reports open, with their GUIDs (its own list, else its key's beat)
    select a.name, a.guid from tally_post_beat_cos(p_device, p_bridge) a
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
    -- 302 (the owner, 29-Dec-2026: "It should post whenever we try to post"): the bridge sends Tally's own word "Data:" for
    -- the folder (no real path, so no location of its own; a resolvable other folder is refused above or below). The same
    -- firm, the computer the link's location was read on, the link's company name open with the link's GUID and no other
    -- GUID under it
    when (select v ->> 'loc' from x) is null
     and rtrim(lower(btrim(coalesce((select d.info -> 'bridges' -> p_bridge ->> 'dataFolder' from tally_devices d where d.id = p_device), ''))), '\') = 'data:'
     and (select guid from l) <> ''
     and lower(btrim(coalesce((select v ->> 'computer' from x), ''))) <> ''
     and lower(btrim(coalesce((select v ->> 'computer' from x), ''))) = lower(coalesce((select loc_computer from l), ''))
     and lower(tally_nm((select company_name from l))) = lower(tally_nm(p_company))
     and exists (select 1 from tally_devices d where d.id = p_device and d.firm_id = p_firm and not coalesce(d.revoked, false))
     and exists (select 1 from c where c.guid = (select guid from l) and c.name = lower(regexp_replace(tally_nm(p_company), '^[\s\x01-\x1f]+|[\s\x01-\x1f]+$', '', 'g')))
     and not exists (select 1 from c c1 join c c2 on c2.name = c1.name and c2.guid <> c1.guid where c1.guid = (select guid from l)) then 'ok'
    else 'unconfirmed'
  end
$function$;
revoke all on function public.tally_post_place(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_place(uuid, text, uuid, text) to service_role;

-- 2. pick-up (142), with the data place by tally_post_place
create or replace function public.tally_post_pickable_ok(p_job uuid, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((
    select j.status = 'waiting' and j.taken_by is null and j.taken_at is null and coalesce(j.attempts, 0) = 0 and j.resend_only is null
       and not coalesce(j.checking, false) and j.target_bridge is not null and j.target_bridge <> p_bridge
       and coalesce(p_bridge, '') ~ '^go-[0-9a-f]{6,32}$' and me.firm_id = j.firm_id
       and not exists (select 1 from tally_post_checks c where c.job_id = j.id)
       and tally_bridge_device(j.firm_id, p_bridge) = p_device and tally_bridge_may_post(p_device, p_bridge)
       and not tally_bridge_serves(j.device_id, j.target_bridge, j.company, l.company_guid)
       and tally_bridge_serves(p_device, p_bridge, j.company, l.company_guid)
       and tally_post_place(j.firm_id, j.company, p_device, p_bridge) = 'ok'   -- 302 (was: the link's data_loc exactly)
      from tally_post_jobs j
      join tally_devices me on me.id = p_device and not coalesce(me.revoked, false)
      left join tally_companies tc on tc.firm_id = j.firm_id and tc.company = j.company
      left join tally_links l on l.firm_id = j.firm_id and l.book_id = tc.book_id and l.state = 'linked'
     where j.id = p_job), false)
$function$;
revoke all on function public.tally_post_pickable_ok(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_pickable_ok(uuid, uuid, text) to service_role;

-- routing's "the bridge serving the company now" (142), with the data place by tally_post_place
create or replace function public.tally_post_serving_bridge(p_firm uuid, p_company text, p_guid text, p_pref uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $function$
  select jsonb_build_object('device', d.id, 'bridge', k.key)
    from tally_devices d, jsonb_each(case when jsonb_typeof(d.info -> 'bridges') = 'object' then d.info -> 'bridges' else '{}'::jsonb end) k
   where d.firm_id = p_firm and not coalesce(d.revoked, false) and k.key ~ '^go-[0-9a-f]{6,32}$'
     and tally_bridge_device(p_firm, k.key) = d.id and tally_bridge_may_post(d.id, k.key)
     and tally_bridge_serves(d.id, k.key, p_company, p_guid)
     -- review 1 (142): never a copy of the company elsewhere; 302: the place by tally_post_place, as pick-up asks
     and tally_post_place(p_firm, p_company, d.id, k.key) = 'ok'
   -- 302: a bridge that reads the link's very location first, then (as before) the link's computer key, the newest beat
   order by coalesce((tally_link_loc(d.id, k.key, p_company) ->> 'loc') = (select l.data_loc from tally_links l join tally_companies tc on tc.firm_id = l.firm_id and tc.book_id = l.book_id
              where l.firm_id = p_firm and tc.company = p_company and l.state = 'linked'), false) desc,
            (d.id = p_pref) desc nulls last, k.value ->> 'at' desc nulls last, k.key limit 1
$function$;
revoke all on function public.tally_post_serving_bridge(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.tally_post_serving_bridge(uuid, text, text, uuid) to service_role;

-- the queue for no computer (185), with the data place by tally_post_place
create or replace function public.tally_post_unrouted_ok(p_job uuid, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((
    select j.status = 'waiting' and j.device_id is null and j.target_bridge is null
       and j.taken_by is null and j.taken_at is null and j.first_taken_at is null and j.resend_only is null
       and not coalesce(j.checking, false) and j.stop_reason is null and coalesce(j.payload ->> 'recorded', '') <> 'true'
       and coalesce(p_bridge, '') ~ '^go-[0-9a-f]{6,32}$' and me.firm_id = j.firm_id
       and not exists (select 1 from tally_post_checks c where c.job_id = j.id)
       and tally_bridge_device(j.firm_id, p_bridge) = p_device and tally_bridge_may_post(p_device, p_bridge)
       -- 174's check for another bridge (tally_post_check_bridge_ok), all of it required: the very company (the link's
       -- GUID named for it in this key's beat), open in this bridge's Tally now, read from the link's data place
       and exists (select 1 from tally_links l join tally_companies tc on tc.firm_id = l.firm_id and tc.book_id = l.book_id
                    -- (posting stopped since it was queued is not judged here: the take holds it with the reason, as 174)
                    where l.firm_id = j.firm_id and l.client_id = j.client_id and l.state = 'linked'
                      and lower(tally_nm(tc.company)) = lower(tally_nm(j.company))
                      and nullif(btrim(coalesce(l.company_guid, '')), '') is not null
                      and tally_bridge_serves(p_device, p_bridge, j.company, l.company_guid)
                      and l.data_loc is not null and tally_post_place(j.firm_id, tc.company, p_device, p_bridge) = 'ok'   -- 302 (was: data_loc exactly)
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
$function$;
revoke all on function public.tally_post_unrouted_ok(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_unrouted_ok(uuid, uuid, text) to service_role;

-- 3. 228's 12-hour hold lifted: in each look of the hand-out and the count, the age clause becomes true (only that text)
do $lift$
declare g record; src text; def text; n int; clause constant text := 'j.created_at > now() - interval ''12 hours''';
        words constant text := '-- 228: an old posting never handed out waits for a person';
begin
  for g in select * from (values
      ('public.tally_post_take_for(uuid,text,boolean,uuid[])', '3150c753377a780e6eeef8cf53773fdb'),
      ('public.tally_post_take_for(uuid,text,boolean)', '2ae75076a704c0d92c4b83ddd955ac26'),
      ('public.tally_post_count_for(uuid,text,boolean)', '79f71f94d4e073e37bad748cfc3f95ab')) v(sig, new) loop
    select p.prosrc, pg_get_functiondef(p.oid) into src, def from pg_proc p where p.oid = to_regprocedure(g.sig);
    if md5(src) = g.new then continue; end if;   -- (run before: nothing to do)
    n := (length(src) - length(replace(src, clause, ''))) / length(clause);
    if n <> 3 then raise exception 'migration 302: % has % age clauses, not 3. Nothing was changed.', g.sig, n; end if;
    execute replace(replace(def, clause, 'true'), words, '-- 302: never held for its age (228''s hold lifted)');
    select p.prosrc into src from pg_proc p where p.oid = to_regprocedure(g.sig);
    if md5(src) <> g.new then raise exception 'migration 302: % is not the text expected after the change. Nothing was changed.', g.sig; end if;
  end loop;
end $lift$;
revoke all on function public.tally_post_take_for(uuid, text, boolean, uuid[]) from public, anon, authenticated;
grant execute on function public.tally_post_take_for(uuid, text, boolean, uuid[]) to service_role;
revoke all on function public.tally_post_take_for(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_take_for(uuid, text, boolean) to service_role;
revoke all on function public.tally_post_count_for(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_count_for(uuid, text, boolean) to service_role;

commit;
