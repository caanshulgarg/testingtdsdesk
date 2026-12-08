-- migration-228-post-old-ask.sql (08-Dec-2026, branch next-fix-cloud3). Written, NOT run: the owner reads it and runs it
-- after his own review. After 203 (its tally_post_take_for is the text changed here) and 174 (tally_post_cancel).
-- Why (the owner: "Yes, it should ask..ideally it should not stop"): a posting that waited a long time (the Tally computer
-- off for days, the company not open) went into Tally by itself the moment a bridge could take it, long after anyone
-- expected it. Now such a posting waits for a person, and the postings queued after it keep going.
-- What 228 does:
--   1. tally_post_jobs.confirmed_at, confirmed_by (new, nullable, no default: ADD COLUMN IF NOT EXISTS, no rewrite): when
--      and by whom a person said "Post now" for an old posting.
--   2. 203's tally_post_take_for (the bridge's only hand-out, tally-ingest posts_take), changed by ONE added line in each
--      of its three looks: a posting still waiting more than 12 hours after it was made, never handed to a bridge (no
--      taken_by, taken_at, first_taken_at, no attempts: a Retry, a hand-back or a put-back counts as a person's or the
--      queue's own act and is never held) and not confirmed, is skipped: the look goes on to the next posting, so a held
--      one never blocks the queue behind it. Its signature, grants and every other rule are unchanged.
--  2b. 203's tally_post_count_for (the beat's "posts"), changed the same way in its three counts (one line added, two
--      lines with the rule appended): a held posting is not counted, so the beat does not report work for it (no empty
--      posts_take each beat, and tally-ingest's gatedRelease does not hold the bridge's own update back for it).
--   3. tally_post_confirm_old(p_job, p_go), for a member who may post (can_write()), under enqueue's advisory lock for the
--      firm and client (184's and 219's order: the lock, then the posting's row): p_go true: "Post now" (confirmed_at,
--      confirmed_by stamped; it goes in its turn, by created_at as before); p_go false: "Cancel", by 174's
--      tally_post_cancel itself (cancelled; a posting never taken frees its ids, tally_post_ids_sync, and the register
--      judges its entries released: they are ready to post again).
-- Add-only: two nullable columns, two functions changed (the rule above, three times each), one function made; nothing dropped
-- or deleted. Granted: tally_post_confirm_old to authenticated (not public, anon); tally_post_take_for and tally_post_count_for
-- as 203 (service role only). Stops at the start, changing nothing, when a helper it needs is missing. One transaction, lock_timeout 5 s;
-- safe twice. Tested by tests/run_migration228.py (pg_stand).
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------- 0. the helpers it needs
do $need$
declare bad text[] := '{}'; h text;
begin
  foreach h in array array['public.my_firm()', 'public.can_write()', 'public.tally_post_cancel(uuid)', 'public.tally_member_name(uuid, uuid)',
                           'public.tally_post_job_blocked(uuid)', 'public.tally_post_mine_ok(uuid, uuid, text, boolean)', 'public.tally_post_pickable_ok(uuid, uuid, text)',
                           'public.tally_post_unrouted_ok(uuid, uuid, text)', 'public.tally_post_linked_open(uuid, uuid, text)', 'public.tally_post_link_guid(uuid, text, text)',
                           'public.tally_post_hold_job(uuid)', 'public.tally_post_linked_ok(uuid, text, text, uuid, text)',
                           'public.tally_post_linked_why_for(uuid, text, text, uuid, text)', 'public.tally_bridge_may_post(uuid, text)'] loop
    if to_regprocedure(h) is null then bad := bad || ('function ' || h || ' is missing'); end if;
  end loop;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_jobs' and column_name = 'company_guid') then
    bad := bad || 'tally_post_jobs.company_guid (203) is missing'::text;
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_confirm_old'
               and pg_get_function_identity_arguments(p.oid) <> 'p_job uuid, p_go boolean') then
    bad := bad || 'a function named tally_post_confirm_old exists with other arguments'::text;
  end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 228: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $need$;

-- ---------------------------------------------------------------- 1. who said "Post now", and when
alter table public.tally_post_jobs add column if not exists confirmed_at timestamptz;
alter table public.tally_post_jobs add column if not exists confirmed_by uuid;

-- ---------------------------------------------------------------- 2. the hand-out (203's tally_post_take_for)
-- 203's text; changed: the one line marked 228 in each of the three looks
create or replace function public.tally_post_take_for(p_device uuid, p_bridge text, p_main boolean)
returns setof public.tally_post_jobs language plpgsql security definer set search_path = public, pg_temp as $function$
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
end $function$;
revoke all on function public.tally_post_take_for(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_take_for(uuid, text, boolean) to service_role;

-- ---------------------------------------------------------------- 2b. the beat's count (203's tally_post_count_for)
-- 203's text; changed: the same rule in each of its three counts (marked 228), so a held posting is not counted: the beat
-- does not say "posts" for it (no empty posts_take each beat, the bridge's own update not held back by it)
create or replace function public.tally_post_count_for(p_device uuid, p_bridge text, p_main boolean)
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $function$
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
revoke all on function public.tally_post_count_for(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_count_for(uuid, text, boolean) to service_role;

-- ---------------------------------------------------------------- 3. Post now / Cancel
create or replace function public.tally_post_confirm_old(p_job uuid, p_go boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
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
end $function$;
comment on function public.tally_post_confirm_old(uuid, boolean) is 'tally post confirm old (migration 228)';
revoke all on function public.tally_post_confirm_old(uuid, boolean) from public, anon;
grant execute on function public.tally_post_confirm_old(uuid, boolean) to authenticated;

commit;
