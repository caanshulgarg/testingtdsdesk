-- Migration 289 (27-Dec-2026, branch next-subusers-db). Written, NOT run: the owner reads it and runs it on staging.
-- AFTER 286, 287 and 288 (and after 269, whose tally_post_linked_open text it extends).
-- Sub-users phase 1 (database), part 4 of 4: postings to Tally whose maker lost the client wait for an Admin (D3).
-- Why: a sub-user queues postings for their client; an Admin then takes the client away (or switches the person off, or
-- makes an Admin a sub-user without that client). What is not yet in Tally must not go on by itself, and must never be
-- dropped silently: it waits for an Admin, who sends it on or cancels it.
--   tally_post_jobs  + access_held_at, access_held_why (new columns, empty for every row today).
--   subuser_hold_posts(firm, user, why)  marks every WAITING posting made by that person (created_by) whose client they
--                    can no longer work: an active owner: none; a switched-off person: all; else those whose client has no
--                    live member_clients row. Taken or running postings finish (the bridge has them already). Postings
--                    the service role made (created_by null: Assistant, autopost) are never held.
--   triggers         member_clients (taken_at set) and members (switched off, or owner -> staff/readonly) call it.
--   tally_post_linked_open  (269's text, one line added) is false for a held posting. It is the one test every take path of
--                    tally_post_take_for (both versions) asks, and nothing else calls it, so the bridge is handed nothing
--                    held, and everything else it takes is unchanged.
--   tally_post_access_send(job)  an Admin sends a held posting on (stamps confirmed_at/by, so 228's 12-hour rule lets an
--                    old one go). Cancel is the existing tally_post_cancel (a held posting is still 'waiting').
-- Note: tally_post_take(uuid), the version-1 fallback the ingest uses only when tally_post_take_for is missing, does not
-- ask tally_post_linked_open; staging has tally_post_take_for, so it is never used there.
-- ADD-ONLY: two nullable columns, functions, triggers, one function replaced with the same arguments (md5-guarded). No row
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

create or replace function public.subuser_hold_posts(p_firm uuid, p_user uuid, p_why text) returns integer
language plpgsql volatile security definer set search_path = public, pg_temp as $f$
declare n integer;
begin
  if p_firm is null or p_user is null then return 0; end if;
  if exists (select 1 from members m where m.user_id = p_user and m.firm_id = p_firm and m.active and m.role = 'owner') then return 0; end if;
  update tally_post_jobs j
     set access_held_at = now(), access_held_why = left(coalesce(p_why, ''), 300),
         message = left('Held for an Admin: ' || coalesce(p_why, 'the person who made it no longer has this client') ||
                        '. Nothing of it was sent to Tally. An Admin can Send it on or Cancel it.', 500)
   where j.firm_id = p_firm and j.created_by = p_user and j.status = 'waiting' and j.access_held_at is null
     and (not exists (select 1 from members m where m.user_id = p_user and m.firm_id = p_firm and m.active)
          or not exists (select 1 from member_clients g where g.firm_id = p_firm and g.user_id = p_user and g.client_id = j.client_id and g.taken_at is null));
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
  if (old.active and not coalesce(new.active, false)) or (old.role = 'owner' and new.role is distinct from 'owner') then
    perform public.subuser_hold_posts(old.firm_id, old.user_id,
      case when not coalesce(new.active, false) then coalesce(old.name, 'the person who made it') || ' was switched off'
           else coalesce(old.name, 'the person who made it') || ' is no longer an Admin and does not have this client' end);
  end if;
  return null;
end $f$;
drop trigger if exists members_hold_posts on public.members;
create trigger members_hold_posts after update of active, role on public.members for each row execute function public.members_hold_posts();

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

revoke all on function public.subuser_hold_posts(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.subuser_hold_posts(uuid, uuid, text) to service_role;
revoke all on function public.member_clients_hold() from public, anon, authenticated;
revoke all on function public.members_hold_posts() from public, anon, authenticated;
revoke all on function public.tally_post_access_send(uuid) from public, anon;
grant execute on function public.tally_post_access_send(uuid) to authenticated, service_role;
comment on function public.tally_post_access_send(uuid) is 'sub-users: an Admin sends a held posting on (migration 289)';

notify pgrst, 'reload schema';
commit;
