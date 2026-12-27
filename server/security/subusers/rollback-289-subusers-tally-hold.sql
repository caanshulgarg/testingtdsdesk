-- Rollback of migration 289 (sub-users: postings held for an Admin). NOT a migration: run by hand only if 289 has to be
-- taken back, FIRST (before rollback-288, -287, -286). Puts back 269's tally_post_linked_open, 228's tally_post_count_for
-- and tally_post_confirm_old body, and removes 289's functions and triggers. The two columns stay (add-only; dropping
-- them would lose why a posting was held).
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
comment on function public.tally_post_linked_open(uuid, uuid, text) is 'tally post linked open, not while disconnected (migration 269)';
create or replace function public.tally_post_count_for(p_device uuid, p_bridge text, p_main boolean)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare n integer; w jsonb; go boolean := coalesce(p_bridge, '') ~ '^go-[0-9a-f]{6,32}$'; r record;
begin
  with mine as materialized (
    select j.id, j.firm_id, j.client_id, j.company, j.message, j.stop_reason, j.created_at from tally_post_jobs j
     where j.device_id = p_device and j.status = 'waiting' and tally_post_mine_ok(j.id, p_device, p_bridge, p_main)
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
                 where j.firm_id = me.firm_id and j.status = 'waiting' and j.taken_by is null and tally_post_pickable_ok(j.id, p_device, p_bridge) and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)),   -- 228
              pg as materialized (select g.*, tally_post_linked_ok(g.firm_id, g.client_id, g.company, p_device, p_bridge) as ok from (select distinct * from pk) g)
              select count(*)::int from pk join pg on pg.firm_id = pk.firm_id and pg.client_id is not distinct from pk.client_id and pg.company is not distinct from pk.company where pg.ok)
           + (with uk as materialized (select j.firm_id, j.client_id, j.company from tally_post_jobs j join tally_devices me on me.id = p_device
                                          where j.firm_id = me.firm_id and j.status = 'waiting' and j.device_id is null and tally_post_unrouted_ok(j.id, p_device, p_bridge) and (j.confirmed_at is not null or j.created_at > now() - interval '12 hours' or j.taken_by is not null or j.taken_at is not null or j.first_taken_at is not null or coalesce(j.attempts, 0) > 0)),   -- 228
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
comment on function public.tally_post_count_for(uuid, text, boolean) is null;
do $rb$ begin
  if to_regprocedure('public.tally_post_confirm_old__inner(uuid,boolean)') is not null then
    execute $x$create or replace function public.tally_post_confirm_old__inner(p_job uuid, p_go boolean)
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
  who := coalesce(nullif(tally_member_name(f, auth.uid()), ''), 'a member');
  update tally_post_jobs set confirmed_at = now(), confirmed_by = auth.uid(), updated_at = now(),
         message = left('Post now: ' || who || ' said to post it (' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST); it goes when the Tally computer takes it', 500)
   where id = p_job;
  return jsonb_build_object('ok', true, 'state', 'confirmed', 'job', p_job);
end $function$$x$;
    comment on function public.tally_post_confirm_old__inner(uuid, boolean) is 'tally post confirm old (migration 228)';   -- (its text before 288 renamed it)
  end if;
end $rb$;
drop trigger if exists zz_tally_post_access_hold on public.tally_post_jobs;
drop function if exists public.tally_post_jobs_access_hold();
drop trigger if exists member_clients_hold on public.member_clients;
drop trigger if exists members_hold_posts on public.members;
drop function if exists public.member_clients_hold();
drop function if exists public.members_hold_posts();
drop function if exists public.subuser_hold_posts(uuid, uuid, text);
drop function if exists public.subuser_post_lost(uuid, uuid, text);
drop function if exists public.tally_post_access_send(uuid);
notify pgrst, 'reload schema';
commit;
