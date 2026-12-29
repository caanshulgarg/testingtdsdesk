-- migration 301: a posting is never pinned to a FinCom Bridge that has gone quiet (branch next-fix-stale-bridge-1229,
-- 29-Dec-2026). After 185 and 288 (replaces the body tally_post_enqueue_to__inner; 288's wrapper is not touched).
-- Staging, 29-Dec 15:25 IST: 100 bank lines of one client were queued for the poster's saved own bridge (tally_member_bridges),
-- last heard 17-Dec, by the `elsif lk` branch, and sat 'waiting' with 0 attempts. Now, when a posting names no bridge:
--   the poster's linked bridge with the company open, or their newest own "go-" bridge with it open, is chosen first only
--   when heard within 10 minutes (an older bridge's 'open' list is its last beat's); else, as before, the firm's bridge that
--   has the company open now (142: GUID and the link's data location); else the linked bridge (142's pick-up rule hands it
--   to any bridge that may take it, data location checked; when it comes back it takes it itself, as before); else queued
--   for no computer (185); else that silent own bridge, as before (never a refusal where it was queued before). A 1.x
--   bridge (no "go-" id) is chosen as before.
-- Unchanged: who may post (firm, can_write, the link's company), the bridge named by the person, the data-location check,
-- the pick-up rules (tally_post_pickable_ok already hands a never-taken posting whose bridge is not serving to a bridge
-- that is, under the same checks). No row is changed.
-- New: tally_bridge_heard(device, bridge, within) (service_role only). Guard: the body must be 185/288's (md5 of prosrc
-- 7094a7cc62d4d48783e9f27dc28a3b8d) or 301's (56c73f98b0d2b7ad4591369e675520a6). One transaction, lock_timeout 3 s, safe twice.
-- SECURITY DEFINER, search_path public, pg_temp; grants explicit.
-- Check after:   select md5(prosrc) from pg_proc where proname = 'tally_post_enqueue_to__inner';
-- Undo:          the body as 185 wrote it (migration-185's tally_post_enqueue_to, renamed __inner), its grants as here.
begin;
set local lock_timeout = '3s';

do $guard$
declare src text;
begin
  select p.prosrc into src from pg_proc p where p.oid = to_regprocedure('public.tally_post_enqueue_to__inner(uuid,text,jsonb,text,uuid)');
  if src is null or md5(src) not in ('7094a7cc62d4d48783e9f27dc28a3b8d', '56c73f98b0d2b7ad4591369e675520a6') then
    raise exception 'migration 301: tally_post_enqueue_to__inner is missing or not 185/288''s or 301''s. Nothing was changed.'; end if;
  if to_regprocedure('public.tally_post_enqueue_to(uuid,text,jsonb,text,uuid)') is null then
    raise exception 'migration 301: 288''s wrapper tally_post_enqueue_to is missing. Nothing was changed.'; end if;
end $guard$;

-- the bridge's own last beat (info.bridges[id].at) within p_within, on a computer key not revoked
create or replace function public.tally_bridge_heard(p_device uuid, p_bridge text, p_within interval)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((select case when coalesce(d.info -> 'bridges' -> p_bridge ->> 'at', '') ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d'
                               then (d.info -> 'bridges' -> p_bridge ->> 'at')::timestamptz > now() - p_within end
                     from tally_devices d where d.id = p_device and not coalesce(d.revoked, false) and coalesce(p_bridge, '') <> ''), false)
$function$;
revoke all on function public.tally_bridge_heard(uuid, text, interval) from public, anon, authenticated;
grant execute on function public.tally_bridge_heard(uuid, text, interval) to service_role;

create or replace function public.tally_post_enqueue_to__inner(p_id uuid, p_client text, p_payload jsonb, p_target text default null, p_device uuid default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); t text := nullif(left(btrim(coalesce(p_target, '')), 40), ''); own record; tdev uuid; is_owner boolean; r jsonb; seen record; co text;
        allowed text; pick jsonb; lk boolean; mine boolean := true; note text; srv jsonb; lnk record;
        unr boolean := false; why text;   -- 185: queued for no computer; why the bridge named cannot post it
        sp jsonb;   -- 301: the poster's own bridge with the company open, not heard within 10 minutes
begin
  if f is null then raise exception 'not allowed'; end if;
  if not can_write() then raise exception 'Only the firm''s owner or staff can post to Tally.' using errcode = '42501'; end if;
  -- the same posting again: the core decides, by 36b's rules, and never moves it to another computer key
  if exists (select 1 from tally_post_jobs j where j.id = p_id) then
    r := tally_post_enqueue_core(p_id, p_client, p_payload, null, null);
    return r || jsonb_build_object('target', (select j.target_bridge from tally_post_jobs j where j.id = p_id and j.firm_id = f));
  end if;
  -- no Tally company for the client, or not the one it may post to: the core's own words (nothing queued)
  select t2.company into co from tally_companies t2 where t2.firm_id = f and t2.client_id = p_client and t2.device_id is not null order by t2.last_seen desc nulls last limit 1;
  if co is null then co := tally_link_post_to(f, p_client, null); end if;   -- 185: no computer keeps it now: the link record's company
  allowed := tally_link_post_to(f, p_client, co);
  if co is null or allowed is null or lower(tally_nm(allowed)) <> lower(tally_nm(co)) then
    return tally_post_enqueue_core(p_id, p_client, p_payload, null, null) || jsonb_build_object('target', null); end if;
  is_owner := exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = f and m.role = 'owner' and coalesce(m.active, true));
  select mb.device_id, mb.bridge_id into own from tally_member_bridges mb where mb.firm_id = f and mb.user_id = auth.uid() and mb.bridge_id is not null;
  if t is null then
    -- 9a: the poster's own bridge: the linked one (when it may post, is still bound to the linked computer, and has the
    -- company open or no other own bridge has it), else the newest of their own that may post with the company open
    lk := own.bridge_id is not null and own.device_id is not null and tally_bridge_device(f, own.bridge_id) is not distinct from own.device_id
          and tally_bridge_may_post(own.device_id, own.bridge_id);
    pick := tally_post_own_bridge(f, co, auth.uid());
    -- 301 (29-Dec-2026: 100 lines sat for a saved bridge silent since 17-Dec): the linked bridge, or the newest own "go-"
    -- bridge, is chosen first only when heard within 10 minutes; else the bridge serving the company now (142) comes first.
    -- With none serving, the linked bridge as before: any bridge 142 allows (data location checked) still takes it
    if pick ->> 'bridge' is not null and not tally_bridge_heard((pick ->> 'device')::uuid, pick ->> 'bridge', interval '10 minutes') then sp := pick; pick := null; end if;
    if lk and tally_bridge_has_open(own.device_id, own.bridge_id, co) and tally_bridge_heard(own.device_id, own.bridge_id, interval '10 minutes') then
      t := own.bridge_id; tdev := own.device_id;
    elsif pick is not null then
      tdev := (pick ->> 'device')::uuid; t := pick ->> 'bridge';
    else
      -- 142 (the owner, 06-Nov-2026: a link belongs to the COMPANY): no own bridge has it open: any bridge of the firm that
      -- has it open now (heard within 3 minutes, may post), the link record's computer key first, else the newest heard
      select l.device_id, l.company_guid into lnk from tally_links l join tally_companies tc on tc.book_id = l.book_id and tc.firm_id = l.firm_id
       where l.firm_id = f and tc.company = co and l.state = 'linked' limit 1;
      srv := tally_post_serving_bridge(f, co, lnk.company_guid, lnk.device_id);
      if srv is not null then
        tdev := (srv ->> 'device')::uuid; t := srv ->> 'bridge'; mine := false;
      elsif lk then
        -- (as before: the poster's own linked bridge; the posting waits, and a bridge that opens the company takes it, 142)
        t := own.bridge_id; tdev := own.device_id;
      elsif tally_post_unrouted_can(f, p_client, co) then
        -- 185 (the owner, 13-Nov-2026): no computer has the company open: queued all the same, for no computer; the first
        -- FinCom Bridge that opens that very company (the link's GUID and data location) takes it
        unr := true;
      elsif sp is not null then
        -- 301: that silent own bridge, as before 301 (never a refusal where it was queued before); 142's pick-up rule applies
        tdev := (sp ->> 'device')::uuid; t := sp ->> 'bridge';
      else
        return jsonb_build_object('ok', false, 'company', co, 'error', 'Open ' || co || ' in Tally (in any Windows login with FinCom Bridge), then post again. Nothing was queued.');
      end if;
    end if;
  else
    tdev := tally_bridge_device(f, t);
    mine := tally_bridge_is_own(f, auth.uid(), tdev, t);
    -- 185: the bridge named cannot post it (the reasons and their words as before, in the same order): the posting is not
    -- sent through it; it is queued for no computer when the link can prove the company to a bridge, else refused as before
    why := case when not mine and not is_owner then 'Only an owner of the firm can post through another bridge than your own.'
                when tdev is null then 'FinCom has not heard from that bridge on any of the firm''s computers; nothing was queued.'
                -- review M3: named with its computer, the one the bridge id is bound to
                when p_device is null or p_device <> tdev then 'That bridge is not on the computer named; nothing was queued. Refresh the Tally page and choose it again.'
                when tally_bridge_changes_only_on(tdev, t) then 'That bridge is set to changes only: it reads Tally''s changes and never posts. Nothing was queued.'
                when not tally_bridge_may_post(tdev, t) then 'That bridge only reads Tally: another bridge of the same Windows user is the main one on its computer. Nothing was queued.' end;
    if why is not null then
      if not tally_post_unrouted_can(f, p_client, co) then return jsonb_build_object('ok', false, 'error', why); end if;
      unr := true;
    end if;
  end if;
  -- 9b: not heard from for more than 3 minutes: queued all the same; the bridge takes it when it is back
  if unr then t := null; tdev := null; end if;
  if t is not null then
    select d.info -> 'bridges' -> t ->> 'at' as at, d.info -> 'bridges' -> t ->> 'user' as u into seen from tally_devices d where d.id = tdev;
    if coalesce(case when coalesce(seen.at, '') ~ '^\d{4}-\d\d-\d\dT' then seen.at::timestamptz >= now() - interval '3 minutes' end, false) is not true then
      -- 142 (7.): whichever bridge has the company open takes it, so the note names the company's Tally, not one login's
      note := 'Queued: waits for the Tally that has ' || co || ' open. It is posted as soon as a FinCom Bridge of the firm is heard with ' || co || ' open in its Tally (none is now'
        || coalesce('; the one chosen was last heard ' || to_char(case when coalesce(seen.at, '') ~ '^\d{4}-\d\d-\d\dT' then seen.at::timestamptz end at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST', '') || ').';
    end if;
  end if;
  r := tally_post_enqueue_core(p_id, p_client, p_payload, tdev, case when unr then '*' else t end);
  -- 185: the bridge named was not used: said, in the answer and after the posting's words
  if why is not null and coalesce((r ->> 'unrouted')::boolean, false) then
    why := 'Not sent through the bridge chosen: ' || regexp_replace(why, '[;:.]? ?[Nn]othing was queued\..*$', '.');
    update tally_post_jobs set message = left(message || '. ' || why, 500) where id = p_id and firm_id = f and status = 'waiting' and device_id is null;
    r := r || jsonb_build_object('note', (r ->> 'note') || '. ' || why, 'targetWhy', why);
  end if;
  if note is not null and coalesce((r ->> 'ok')::boolean, false) then
    update tally_post_jobs set message = left(note, 300) where id = p_id and firm_id = f and status = 'waiting';
    r := r || jsonb_build_object('note', note);
  end if;
  return r || jsonb_build_object('target', (select j.target_bridge from tally_post_jobs j where j.id = p_id and j.firm_id = f));
end $function$;
revoke all on function public.tally_post_enqueue_to__inner(uuid, text, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.tally_post_enqueue_to__inner(uuid, text, jsonb, text, uuid) to service_role;

commit;
