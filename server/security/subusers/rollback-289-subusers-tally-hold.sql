-- Rollback of migration 289 (sub-users: postings held for an Admin). NOT a migration: run by hand only if 289 has to be
-- taken back, FIRST (before rollback-288, -287, -286). Puts back 269's tally_post_linked_open and removes 289's functions
-- and triggers. The two columns stay (add-only; dropping them would lose why a posting was held).
-- Refused while a waiting posting is held: without 289 the bridge would take it at once. An Admin sends or cancels each
-- first; or, after reading them (select id, client_id, created_by, access_held_why from tally_post_jobs where status =
-- 'waiting' and access_held_at is not null), the person sets for this session: set fincom.subusers_rollback = 'send-held';
-- Safe to run twice.
begin;
set local lock_timeout = '10s';
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_jobs' and column_name = 'access_held_at')
     and exists (select 1 from public.tally_post_jobs where status = 'waiting' and access_held_at is not null)
     and coalesce(current_setting('fincom.subusers_rollback', true), '') <> 'send-held' then
    raise exception 'postings are held for an Admin (%): send or cancel them first, or set fincom.subusers_rollback = ''send-held''',
      (select count(*) from public.tally_post_jobs where status = 'waiting' and access_held_at is not null);
  end if;
end $$;
create or replace function public.tally_post_linked_open(p_job uuid, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((select tally_post_linked_ok(j.firm_id, j.client_id, j.company, p_device, p_bridge) from tally_post_jobs j where j.id = p_job), false)
     and not coalesce((select tally_post_link_paused(j.firm_id, j.client_id, j.company, j.company_guid) from tally_post_jobs j where j.id = p_job), false)     -- 269: by the posting's GUID too
$function$;
revoke all on function public.tally_post_linked_open(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_linked_open(uuid, uuid, text) to service_role;
comment on function public.tally_post_linked_open(uuid, uuid, text) is null;
drop trigger if exists member_clients_hold on public.member_clients;
drop trigger if exists members_hold_posts on public.members;
drop function if exists public.member_clients_hold();
drop function if exists public.members_hold_posts();
drop function if exists public.subuser_hold_posts(uuid, uuid, text);
drop function if exists public.tally_post_access_send(uuid);
notify pgrst, 'reload schema';
commit;
