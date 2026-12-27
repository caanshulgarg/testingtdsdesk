-- Migration 289 (27-Dec-2026, branch next-subusers-db). Written, NOT run: the owner reads it and runs it on staging.
-- AFTER 286, 287 and 288 (and after 269, whose tally_post_linked_open text it extends).
-- Sub-users phase 1 (database), part 4 of 4: postings to Tally whose maker lost the client wait for an Admin (D3).
-- Why: a sub-user queues postings for their client; an Admin then takes the client away (or switches the person off, or
-- makes an Admin a sub-user without that client). What is not yet in Tally must not go on by itself, and must never be
-- dropped silently: it waits for an Admin, who sends it on or cancels it.
--   tally_post_jobs  + access_held_at, access_held_why (new columns, empty for every row today).
--   subuser_post_lost(firm, user, client)  true when that person may no longer post for that client: not an active owner
--                    and (switched off, or Look only (readonly: can_write() is false), or no live member_clients row).
--   subuser_hold_posts(firm, user, why)  marks every WAITING posting made by that person (created_by) whose client they
--                    have lost (subuser_post_lost). Taken or running postings finish (the bridge has them already); if one
--                    of them comes back to waiting (tally_post_requeue, the bridge's put-back), the trigger below holds it
--                    then. Postings the service role made (created_by null: Assistant, autopost) are never held.
--   triggers         member_clients (taken_at set) and members (switched off, or any role change: owner -> staff,
--                    staff -> readonly ...) call it; zz_tally_post_access_hold (BEFORE UPDATE OF status, message) holds a
--                    posting that goes back to waiting when its maker has lost the client (not when an Admin does it).
--                    It only sets access_held_at: the status change itself, and tally_post_requeue's own rule that never
--                    sends again what Tally accepted, are untouched, so nothing can go to Tally twice through it.
--   tally_post_linked_open  (269's text, one line added) is false for a held posting. It is the one test every take path of
--                    tally_post_take_for (both versions) asks, and nothing else calls it, so the bridge is handed nothing
--                    held, and everything else it takes is unchanged.
--   tally_post_count_for (228's text, one line added in each of its three counts) never counts a held posting: else the
--                    beat says posts > 0 while posts_take hands out nothing, and gatedRelease (tally-cloud index.ts) holds
--                    the bridge's own update back for as long as the posting stays held.
--   tally_post_confirm_old (Post now, 228; its body is tally_post_confirm_old__inner since 288): on a held posting an
--                    Admin's Post now sends it on (the hold goes); anyone else is told "held for an Admin: use Send".
--   tally_post_access_send(job)  an Admin sends a held posting on (stamps confirmed_at/by, so 228's 12-hour rule lets an
--                    old one go). Cancel is the existing tally_post_cancel (a held posting is still 'waiting').
-- Note: tally_post_take(uuid), the version-1 fallback the ingest uses only when tally_post_take_for is missing, does not
-- ask tally_post_linked_open; staging has tally_post_take_for, so it is never used there.
-- ADD-ONLY: two nullable columns, functions, triggers, three functions replaced with the same arguments (md5-guarded). No row
-- is removed; no posting changes status here. One transaction, lock_timeout 10 s (a brief lock on tally_post_jobs for the
-- columns: run it at a quiet moment; on a lock timeout nothing is changed, run it again), safe twice.
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regclass('public.member_clients') is null or to_regprocedure('public.is_firm_admin()') is null then
    raise exception 'migration 289 runs after 286 (migration-286-subusers-foundation.sql). Nothing was changed';
  end if;
  if to_regprocedure('public.tally_post_linked_open(uuid,uuid,text)') is null then
    raise exception 'migration 289 runs after 269 (tally_post_linked_open). Nothing was changed';
  end if;
  if to_regprocedure('public.tally_post_confirm_old__inner(uuid,boolean)') is null then
    raise exception 'migration 289 runs after 288 (tally_post_confirm_old__inner). Nothing was changed';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = 'public.tally_post_count_for(uuid,text,boolean)'::regprocedure
                  and (md5(p.prosrc) = 'd8f781b3cc045d52a74db9b65a3f48ab'
                       or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally post count for, not a held posting (migration 289)')) then
    raise exception 'migration 289: tally_post_count_for is not the text staging runs (228''s). Nothing was changed';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = 'public.tally_post_confirm_old__inner(uuid,boolean)'::regprocedure
                  and (md5(p.prosrc) = '11016f92f04d35bd3cf360da92d75dd7'
                       or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally post confirm old, an Admin sends a held posting (migration 289)')) then
    raise exception 'migration 289: tally_post_confirm_old is not the text staging runs (228''s). Nothing was changed';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = 'public.tally_post_linked_open(uuid,uuid,text)'::regprocedure
                  and (md5(p.prosrc) = '91b28cbf48953cab3b68177cd5f0f77d'
                       or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally post linked open, not while held for an Admin (migration 289)')) then
    raise exception 'migration 289: tally_post_linked_open is not the text staging runs (269''s). Nothing was changed';
  end if;
end $guard$;

alter table public.tally_post_jobs add column if not exists access_held_at timestamptz;
alter table public.tally_post_jobs add column if not exists access_held_why text;
comment on column public.tally_post_jobs.access_held_at is 'sub-users: its maker lost the client; waits for an Admin to Send or Cancel (migration 289)';

-- 269's text; added (289): never while held for an Admin
create or replace function public.tally_post_linked_open(p_job uuid, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((select tally_post_linked_ok(j.firm_id, j.client_id, j.company, p_device, p_bridge) from tally_post_jobs j where j.id = p_job), false)
     and not coalesce((select tally_post_link_paused(j.firm_id, j.client_id, j.company, j.company_guid) from tally_post_jobs j where j.id = p_job), false)     -- 269: by the posting's GUID too
     and not exists (select 1 from tally_post_jobs j where j.id = p_job and j.access_held_at is not null)     -- 289: held for an Admin
$function$;
revoke all on function public.tally_post_linked_open(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_linked_open(uuid, uuid, text) to service_role;
comment on function public.tally_post_linked_open(uuid, uuid, text) is 'tally post linked open, not while held for an Admin (migration 289)';

-- may that person no longer post for that client? (an active owner always may; staff with a live grant may; a switched-off
-- person, a Look-only person or one without the client may not)
create or replace function public.subuser_post_lost(p_firm uuid, p_user uuid, p_client text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $f$
  select p_firm is not null and p_user is not null
     and not exists (select 1 from members m where m.user_id = p_user and m.firm_id = p_firm and m.active and m.role = 'owner')
     and (not exists (select 1 from members m where m.user_id = p_user and m.firm_id = p_firm and m.active and m.role = 'staff')
          or not exists (select 1 from member_clients g where g.firm_id = p_firm and g.user_id = p_user and g.client_id = p_client and g.taken_at is null))
$f$;

create or replace function public.subuser_hold_posts(p_firm uuid, p_user uuid, p_why text) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $f$
declare n integer;
begin
  if p_firm is null or p_user is null then return 0; end if;
  update tally_post_jobs j
     set access_held_at = now(), access_held_why = left(coalesce(p_why, ''), 300),
         message = left('Held for an Admin: ' || coalesce(p_why, 'the person who made it no longer has this client') ||
                        '. Nothing of it was sent to Tally. An Admin can Send it on or Cancel it.', 500)
   where j.firm_id = p_firm and j.created_by = p_user and j.status = 'waiting' and j.access_held_at is null
     and public.subuser_post_lost(p_firm, p_user, j.client_id);
  get diagnostics n = row_count;
  return n;
end $f$;

create or replace function public.member_clients_hold() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if new.taken_at is not null and old.taken_at is null then
    perform public.subuser_hold_posts(new.firm_id, new.user_id,
      coalesce((select m.name from members m where m.user_id = new.user_id), 'the person who made it') || ' no longer has this client');
  end if;
  return null;
end $f$;
drop trigger if exists member_clients_hold on public.member_clients;
create trigger member_clients_hold after update of taken_at on public.member_clients for each row execute function public.member_clients_hold();

create or replace function public.members_hold_posts() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if (old.active and not coalesce(new.active, false)) or old.role is distinct from new.role then
    perform public.subuser_hold_posts(old.firm_id, old.user_id,
      case when not coalesce(new.active, false) then coalesce(old.name, 'the person who made it') || ' was switched off'
           when new.role = 'readonly' then coalesce(old.name, 'the person who made it') || ' can now only look (Look only)'
           else coalesce(old.name, 'the person who made it') || ' is no longer an Admin and does not have this client' end);
  end if;
  return null;
end $f$;
drop trigger if exists members_hold_posts on public.members;
create trigger members_hold_posts after update of active, role on public.members for each row execute function public.members_hold_posts();

-- a taken or running posting that comes back to waiting (tally_post_requeue, the bridge's put-back) after its maker lost
-- the client: held then. Only the hold columns and the words change; the status change is the caller's, under its own
-- rules (the requeue never sends again what Tally accepted). An Admin putting it back (a retry) is not held.
create or replace function public.tally_post_jobs_access_hold() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if new.status = 'waiting' and old.status is distinct from 'waiting' and new.access_held_at is null and new.created_by is not null
     and not public.is_firm_admin() and public.subuser_post_lost(new.firm_id, new.created_by, new.client_id) then
    new.access_held_at := now();
    new.access_held_why := left(coalesce((select m.name from members m where m.user_id = new.created_by), 'the person who made it') || ' no longer has this client', 300);
    new.message := left('Held for an Admin: ' || new.access_held_why || '. It came back to the queue; nothing more of it is sent to Tally until an Admin Sends it on or Cancels it.', 500);
  elsif old.access_held_at is not null and new.access_held_at is not null and new.status = 'waiting'
        and new.message like 'Still waiting after 6 hours%' then   -- tally_post_requeue's 4a words (174/239) must not hide the hold
    new.message := old.message;
  end if;
  return new;
end $f$;
drop trigger if exists zz_tally_post_access_hold on public.tally_post_jobs;   -- (zz: fires after every other BEFORE trigger of the table)
create trigger zz_tally_post_access_hold before update of status, message on public.tally_post_jobs for each row execute function public.tally_post_jobs_access_hold();

-- 228's text; added (289): a held posting is not counted (three lines, "j.access_held_at is null")
create or replace function public.tally_post_count_for(p_device uuid, p_bridge text, p_main boolean)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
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
end $function$;
comment on function public.tally_post_count_for(uuid, text, boolean) is 'tally post count for, not a held posting (migration 289)';

-- 228's text (Post now; renamed tally_post_confirm_old__inner by 288, whose wrapper checks the posting's client first); added (289)
create or replace function public.tally_post_confirm_old__inner(p_job uuid, p_go boolean)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; r jsonb; who text;
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can do this' using errcode = '42501'; end if;
  if p_go is null then raise exception 'say Post now or Cancel'; end if;
  -- enqueue's lock for the firm and client first (184's and 219's order), then the posting's row
  select x.client_id into cl from tally_post_jobs x where x.id = p_job and x.firm_id = f;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  perform pg_advisory_xact_lock(hashtext('tally_post_enqueue'), hashtext(f::text || ':' || coalesce(cl, '')));
  select * into j from tally_post_jobs where id = p_job and firm_id = f for update;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  if j.status <> 'waiting' then
    return jsonb_build_object('ok', false, 'state', j.status, 'job', p_job, 'error', 'This posting is not waiting any more; nothing was changed.');
  end if;
  if not p_go then
    r := tally_post_cancel(p_job);
    return coalesce(r, '{}'::jsonb) || jsonb_build_object('state', case when coalesce((r->>'ok')::boolean, false) then 'cancelled' else 'unchanged' end, 'job', p_job);
  end if;
  -- 289: held for an Admin (its maker lost the client): an Admin's Post now sends it on (the hold goes); anyone else is told
  if j.access_held_at is not null and not is_firm_admin() then
    return jsonb_build_object('ok', false, 'state', 'held', 'job', p_job, 'error', 'This posting is held for an Admin: use Send. Nothing was changed.');
  end if;
  who := coalesce(nullif(tally_member_name(f, auth.uid()), ''), 'a member');
  update tally_post_jobs set confirmed_at = now(), confirmed_by = auth.uid(), updated_at = now(), access_held_at = null, access_held_why = null,   -- 289
         message = left('Post now: ' || who || ' said to post it (' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST); it goes when the Tally computer takes it', 500)
   where id = p_job;
  return jsonb_build_object('ok', true, 'state', 'confirmed', 'job', p_job);
end $function$;
comment on function public.tally_post_confirm_old__inner(uuid, boolean) is 'tally post confirm old, an Admin sends a held posting (migration 289)';

-- an Admin sends a held posting on
create or replace function public.tally_post_access_send(p_job uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $f$
declare f uuid := public.my_firm(); n integer;
begin
  if f is null or not public.is_firm_admin() then
    raise exception 'admin_only' using errcode = '42501', hint = 'Only an Admin of the firm can do this.';
  end if;
  update tally_post_jobs
     set access_held_at = null, access_held_why = null, confirmed_at = coalesce(confirmed_at, now()), confirmed_by = coalesce(confirmed_by, auth.uid()),
         updated_at = now(), message = 'Sent on by an Admin after it was held.'
   where id = p_job and firm_id = f and status = 'waiting' and access_held_at is not null;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'This posting is not held (sent, cancelled or not of your firm).'); end if;
  return jsonb_build_object('ok', true, 'job', p_job);
end $f$;

revoke all on function public.subuser_post_lost(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.subuser_post_lost(uuid, uuid, text) to service_role;
revoke all on function public.tally_post_jobs_access_hold() from public, anon, authenticated;
revoke all on function public.subuser_hold_posts(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.subuser_hold_posts(uuid, uuid, text) to service_role;
revoke all on function public.member_clients_hold() from public, anon, authenticated;
revoke all on function public.members_hold_posts() from public, anon, authenticated;
revoke all on function public.tally_post_access_send(uuid) from public, anon;
grant execute on function public.tally_post_access_send(uuid) to authenticated, service_role;
comment on function public.tally_post_access_send(uuid) is 'sub-users: an Admin sends a held posting on (migration 289)';

notify pgrst, 'reload schema';
commit;
