-- migration-236-auto-check-futile.sql (17-Dec-2026, branch next-fix-check-loop). Written, NOT run: the owner reads it and
-- runs it after his own review. Runs after 55, 200, 202, 212 (both steps) and 234 (their tables and helpers are checked first).
--
-- Why (staging, 17-Dec-2026): posting bcba32d0 (Leads Nextech, Tally Payroll part dc-tp-202611-...-p3), answered "Tally's
-- reply: created 0 of 1, exceptions 1" on 16-Dec (Tally set it aside in its Import Exceptions; no voucher number in it, no
-- Tally voucher id, lastVchId "0"), had 202's recheck ask the bridge's check by narration again and again: asked, 10 tries
-- "unable", given up, asked again ~15 minutes after the next look (checks 1805, 1806, 1812, 1818, 1908 ...) for a whole day.
-- Such a check can never settle: the bridge looks an entry up only by its voucher number or by Tally's own id, and this entry
-- has neither (postcheck.go: "FinCom cannot check this entry by itself (it has no voucher number and Tally gave no voucher
-- id)"; with lastVchId "0" it spends a company list and a company check first, then refuses the MasterID 0). Across staging,
-- 1,223 checks were asked by itself for 289 entries Tally set aside (created 0, exceptions counted, no Tally id): not one
-- found or "not seen"; 113 of them still wait on KRATOS since 14-Dec. While such a check waits, 212's tally_post_withdraw
-- refuses (busy), so Payroll's "post again" cannot retire the part; and once a part IS withdrawn, 212's guard raises on the
-- next check asked by itself, so the recheck of posting 7fe3010c (part p2) fails every 10 minutes for ever ("Could not be
-- rechecked this time: Not possible: the entry ... was withdrawn").
--
-- What 236 does (no new Tally request; no bridge change; nothing ever released or sent by it):
--   1. tally_post_check_futile(p_job, p_entry, p_need_reply): true when a check of Tally for that entry can never settle: no Tally id for
--      it anywhere (the posting's replies: vchId, masterId, guid, vchNumber, a lastVchId of a one-voucher request; its id
--      row: accepted / reply / matched voucher, matched_at; an all-zero id counts as none) AND, with no reply saying Tally
--      made or changed something (ok, created, altered), either the voucher FinCom sent carries no voucher number (the bridge
--      has nothing to look it up by) or Tally's reply says it made nothing and set it aside or refused it (created 0, altered
--      0, exceptions or errors counted). Unsure (no voucher found, a reply that made something, any id): false. With
--      p_need_reply (the withdraw's, review F1) also false when the cloud holds no reply of Tally's for it (a report lost: the
--      bridge may still settle it from its own record of the job).
--   2. a BEFORE INSERT trigger on tally_post_checks (tally_post_checks_auto_skip, named to fire before 212's
--      tally_post_checks_withdrawn): a check asked BY ITSELF (auto, 200's and 202's) for such an entry, or for an entry that
--      was withdrawn, is not made (the row is skipped, no error). A check a PERSON asks is made as before (and 212 still
--      refuses one for a withdrawn entry, in words). Fewer checks can only mean fewer releases: by itself an entry is released
--      only on a check the bridge answered "not seen" (200's OUT, 202's 'out'), so an entry Tally set aside is never sent
--      again by itself (the reviewer's question: 234's tally_post_parked_resend, a person's, with its held rules, stays the
--      only way). FinCom's read of Tally's day (202's Day Book look, 234's tally_post_reread_due) still finds it if a person
--      accepts the copy in Tally; after a day 202 leaves it to a person, as before.
--   3. tally_post_withdraw (212's, replaced from its text; everything else as it was): under the posting's lock, a check
--      asked BY ITSELF and still waiting for the very entry withdrawn, when that check is futile (1, with a reply of Tally's), is closed first
--      (superseded, "withdrawn: never sent again"); then 212's busy rule as before, and if anything else still holds the
--      posting the closing is undone (one sub-transaction) and the answer is busy as before. A check a person asked, a
--      "not seen" one, a check the bridge could still answer (the entry has a number or a Tally id), a posting being sent,
--      held for checking, held by its bridge or owing a hand-back: still refused. A late answer of the bridge to the closed
--      check changes nothing (55's tally_post_check_report answers only a waiting check: "already"). Its checks locked
--      NOWAIT: a check being answered at that moment says "try again in a minute", never a wait or a deadlock.
-- Never sent twice: a closed (superseded) check is read by nothing as "not in Tally": releases need a 'notseen' (200, 202)
-- or a 'confirmed' check (174, 200's hand-back), and 212's guards keep a withdrawn entry from being queued, retried, handed out
-- or confirmed. Add-only: two functions new, one trigger (made only when absent), tally_post_withdraw replaced from 212's
-- text; nothing dropped, deleted or truncated, no row changed by the file. One transaction, lock_timeout 10 s; safe to run
-- twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit. NOTE: running 212's file again after 236 is
-- refused by 212's own name guard (tally_post_withdraw's comment names 236 now), so it never puts the old one back silently.
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard: what 236 needs, and its names free
do $names$
declare bad text[] := '{}'; h text; x record;
begin
  for x in select * from (values ('tally_post_check_futile', 'p_job uuid, p_entry text, p_need_reply boolean', 'tally post check futile (migration 236)'),
                                 ('tally_post_checks_auto_skip', '', 'tally post checks auto skip (migration 236)')) v(n, a, c) loop
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.n
                 and (coalesce(obj_description(p.oid, 'pg_proc'), '') <> x.c or pg_get_function_identity_arguments(p.oid) <> x.a)) then
      bad := bad || ('a function named ' || x.n || ' exists that is not 236''s');
    end if;
  end loop;
  if exists (select 1 from pg_trigger t where t.tgname = 'tally_post_checks_auto_skip' and not t.tgisinternal
               and (t.tgrelid <> 'public.tally_post_checks'::regclass or t.tgfoid <> coalesce(to_regprocedure('public.tally_post_checks_auto_skip()'), 0::oid))) then
    bad := bad || 'a trigger named tally_post_checks_auto_skip exists that is not 236''s'::text;
  end if;
  -- 212's withdraw (or 236's, a second run), nothing else
  if to_regprocedure('public.tally_post_withdraw(uuid, text, text)') is null
     or coalesce(obj_description(to_regprocedure('public.tally_post_withdraw(uuid, text, text)'), 'pg_proc'), '')
          not in ('posting withdrawn (migration 212)', 'posting withdrawn (migration 212; auto checks closed: migration 236)') then
    bad := bad || 'tally_post_withdraw is missing or not 212''s'::text;
  end if;
  foreach h in array array['public.my_firm()', 'public.can_write()', 'public.tally_member_name(uuid, uuid)', 'public.tally_post_id_match(text, text, text)', 'public.tally_fincom_id(jsonb)',
                           'public.tally_post_cnt234(jsonb, text)', 'public.tally_post_withdraw_busy(uuid)', 'public.tally_post_withdrawn_words(uuid, text)',
                           'public.tally_post_check_report(bigint, uuid, text, boolean, text, text, text, text, text)', 'public.tally_post_recheck_step(uuid, text)'] loop
    if to_regprocedure(h) is null then bad := bad || ('function ' || h || ' is missing'); end if;
  end loop;
  foreach h in array array['public.tally_post_jobs', 'public.tally_post_ids', 'public.tally_post_checks'] loop
    if to_regclass(h) is null then bad := bad || ('table ' || h || ' is missing'); end if;
  end loop;
  foreach h in array array['tally_post_checks.auto', 'tally_post_checks.superseded_at', 'tally_post_ids.withdrawn_at', 'tally_post_ids.matched_at', 'tally_post_ids.accepted_vch', 'tally_post_ids.reply_vch'] loop
    if not exists (select 1 from information_schema.columns k where k.table_schema = 'public' and k.table_name = split_part(h, '.', 1) and k.column_name = split_part(h, '.', 2)) then
      bad := bad || ('column ' || h || ' is missing');
    end if;
  end loop;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 236: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $names$;

-- ---------------------------------------------------------------- 1. a check of Tally that can never settle
create or replace function public.tally_post_check_futile(p_job uuid, p_entry text, p_need_reply boolean default false) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare res jsonb; pay jsonb; x jsonb; e jsonb := jsonb_build_object('e', coalesce(p_entry, '')); nr int := 0; nv int := 0; numbered boolean := false; made0 boolean := false;
begin
  if coalesce(p_entry, '') = '' then return false; end if;
  -- a Tally id on the entry's id row (matched by the read-back, or a voucher id from Tally's reply): the bridge can look
  if exists (select 1 from tally_post_ids i where i.job_id = p_job and (i.fincom_id = p_entry or i.entry_id = p_entry or tally_post_id_match(i.fincom_id, i.entry_id, p_entry))
               and (i.matched_at is not null or coalesce(i.accepted_vch, '') !~ '^[\s0]*$' or coalesce(i.reply_vch, '') !~ '^[\s0]*$')) then
    return false;
  end if;
  select y.results, y.payload into res, pay from tally_post_jobs y where y.id = p_job;
  if not found then return false; end if;
  -- Tally's own answers for the entry (never a row FinCom added: by itself, an owner's, a withdrawal's); found by its id
  -- (jsonpath, no scan in SQL), else, rarely, by the same letters and digits
  for x in select v from jsonb_path_query(case when jsonb_typeof(res) = 'array' then res else '[]'::jsonb end, '$[*] ? (@.id == $e)', e) v
           union all
           select v from jsonb_array_elements(case when jsonb_typeof(res) = 'array' then res else '[]'::jsonb end) v
            where not jsonb_path_exists(case when jsonb_typeof(res) = 'array' then res else '[]'::jsonb end, '$[*] ? (@.id == $e)', e)
              and jsonb_typeof(v) = 'object' and tally_post_id_match(v->>'id', v->>'id', p_entry) loop
    if jsonb_typeof(x) <> 'object' or lower(coalesce(x->>'byItself', '')) in ('true', 't', '1') or lower(coalesce(x->>'byOwner', '')) in ('true', 't', '1')
       or lower(coalesce(x->>'withdrawn', '')) in ('true', 't', '1') then continue; end if;
    nr := nr + 1;
    -- a Tally id in it (an all-zero id is none: lastVchId "0" is Tally's "nothing made"; a batch's LASTVCHID is not this one's)
    if coalesce(x->>'vchId', '') !~ '^[\s0]*$' or coalesce(x->>'masterId', '') !~ '^[\s0]*$' or coalesce(x->>'guid', '') !~ '^\s*$' or coalesce(x->>'vchNumber', '') !~ '^\s*$'
       or (coalesce(x->>'lastVchId', '') !~ '^[\s0]*$' and coalesce(tally_post_cnt234(x, 'batchN'), 1) <= 1) then
      return false;
    end if;
    -- Tally made or changed something
    if lower(coalesce(x->>'ok', '')) in ('true', 't', '1') or coalesce(tally_post_cnt234(x, 'created'), 0) <> 0 or coalesce(tally_post_cnt234(x, 'altered'), 0) <> 0 then
      return false;
    end if;
    if tally_post_cnt234(x, 'created') = 0 and (coalesce(tally_post_cnt234(x, 'exceptions'), 0) > 0 or coalesce(tally_post_cnt234(x, 'errors'), 0) > 0) then made0 := true; end if;
  end loop;
  -- the vouchers FinCom sent for it, and whether one carries a voucher number (what the bridge looks it up by)
  for x in select v from jsonb_path_query(case when jsonb_typeof(pay->'vouchers') = 'array' then pay->'vouchers' else '[]'::jsonb end, '$[*] ? (@.id == $e)', e) v
           union all
           select v from jsonb_array_elements(case when jsonb_typeof(pay->'vouchers') = 'array' then pay->'vouchers' else '[]'::jsonb end) v
            where not jsonb_path_exists(case when jsonb_typeof(pay->'vouchers') = 'array' then pay->'vouchers' else '[]'::jsonb end, '$[*] ? (@.id == $e)', e)
              and jsonb_typeof(v) = 'object' and strpos(coalesce(v->>'xml', ''), 'TDSDesk:') > 0 and tally_post_id_match(v->>'id', tally_fincom_id(v), p_entry) loop
    if jsonb_typeof(x) <> 'object' then continue; end if;
    nv := nv + 1;
    if coalesce(substring(x->>'xml' from '<VOUCHERNUMBER>\s*([^<\s][^<]*)</VOUCHERNUMBER>'), '') <> '' then numbered := true; end if;
  end loop;
  -- unsure (no voucher of it in the posting): false. Futile: nothing to look it up by, or Tally made nothing of it (set aside
  -- in its Import Exceptions, or refused: 234's tally_post_parked_resend decides, a person's)
  -- (review F1) p_need_reply (the withdraw's): a reply of Tally's in the cloud required; with none (a report lost) the bridge
  -- may still settle it from its own record of the job, so its check is never closed for it
  return nv > 0 and (not numbered or made0) and (nr > 0 or not coalesce(p_need_reply, false));
end $function$;
comment on function public.tally_post_check_futile(uuid, text, boolean) is 'tally post check futile (migration 236)';
revoke all on function public.tally_post_check_futile(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_check_futile(uuid, text, boolean) to service_role;

-- ---------------------------------------------------------------- 2. no check asked by itself that can never settle
create or replace function public.tally_post_checks_auto_skip() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $function$
begin
  -- only a check asked by itself (200's and 202's): a person's is made as before
  if new.auto is true and new.state = 'waiting' then
    -- a withdrawn entry: not asked (212's guard would raise, and the recheck fail every 10 minutes for ever)
    if exists (select 1 from tally_post_ids i where i.job_id = new.job_id and i.withdrawn_at is not null and tally_post_id_match(i.fincom_id, i.entry_id, new.entry_id)) then
      return null;
    end if;
    if tally_post_check_futile(new.job_id, new.entry_id) then
      return null;
    end if;
  end if;
  return new;
end $function$;
comment on function public.tally_post_checks_auto_skip() is 'tally post checks auto skip (migration 236)';
revoke all on function public.tally_post_checks_auto_skip() from public, anon, authenticated, service_role;

-- (made only when absent; it sorts before 212's tally_post_checks_withdrawn, so a skipped row never reaches that guard)
do $trg$
begin
  if not exists (select 1 from pg_trigger t where t.tgname = 'tally_post_checks_auto_skip' and t.tgrelid = 'public.tally_post_checks'::regclass) then
    create trigger tally_post_checks_auto_skip before insert on public.tally_post_checks for each row
      when (new.auto is true and new.state = 'waiting') execute function public.tally_post_checks_auto_skip();
  end if;
end $trg$;

-- ---------------------------------------------------------------- 3. 212's withdraw: a futile check asked by itself closed first
create or replace function public.tally_post_withdraw(p_job uuid, p_id text, p_why text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); why text := left(btrim(coalesce(p_why, '')), 400); j tally_post_jobs%rowtype; n int; busy text; nk int := 0;
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can withdraw an entry' using errcode = '42501'; end if;
  if coalesce(p_id, '') !~ '^dc-tp-\d{6}-(([a-z0-9]{1,40}|h\.[a-z0-9]{1,16})-p)?\d+$' then raise exception 'only a Tally Payroll part (dc-tp-<yyyymm>-<client>-p<n>) can be withdrawn'; end if;
  if why = '' then raise exception 'say why the entry is withdrawn (kept with your name and the time)'; end if;
  -- (re-review 6) the three guards there AND enabled
  if (select count(*) from pg_trigger t where not t.tgisinternal and t.tgenabled in ('O', 'A')
        and ((t.tgname in ('tally_post_jobs_withdrawn', 'tally_post_jobs_withdrawn_filter') and t.tgrelid = 'public.tally_post_jobs'::regclass)
             or (t.tgname = 'tally_post_checks_withdrawn' and t.tgrelid = 'public.tally_post_checks'::regclass))) < 3 then
    return jsonb_build_object('ok', false, 'error', 'FinCom''s cloud cannot withdraw an entry yet (migration 212''s second step is not run).');
  end if;
  select * into j from tally_post_jobs where id = p_job and firm_id = f for update;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  -- (236) a check asked by itself, still waiting, for this very entry, that can never settle (no voucher number and no Tally
  -- id, or Tally made nothing of it): closed first; undone if anything else still holds the posting
  if exists (select 1 from tally_post_checks k where k.job_id = p_job and k.auto is true and k.state = 'waiting' and tally_post_id_match(k.entry_id, k.entry_id, p_id))
     and tally_post_check_futile(p_job, p_id, true) then
    begin
      perform 1 from tally_post_checks k where k.job_id = p_job and k.auto is true and k.state = 'waiting' and tally_post_id_match(k.entry_id, k.entry_id, p_id) for update nowait;
      update tally_post_checks k set state = 'superseded', superseded_at = now(), checked_at = coalesce(k.checked_at, now()),
             words = left('Withdrawn: never sent again. FinCom closed this check by itself (it could never settle: the entry has no voucher number and no Tally id, or Tally made nothing of it) as '
                          || tally_member_name(f, auth.uid()) || ' withdrew the entry on ' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST. Nothing was released or sent.', 500)
       where k.job_id = p_job and k.auto is true and k.state = 'waiting' and tally_post_id_match(k.entry_id, k.entry_id, p_id);
      get diagnostics nk = row_count;
      busy := tally_post_withdraw_busy(p_job);
      if busy is not null then raise exception using errcode = 'P0236', message = busy; end if;
    exception
      when sqlstate 'P0236' then
        return jsonb_build_object('ok', false, 'busy', true, 'error', sqlerrm);
      when lock_not_available then
        return jsonb_build_object('ok', false, 'busy', true, 'error', 'The FinCom Bridge is answering a check of Tally for this entry right now; try again in a minute.');
    end;
  end if;
  busy := tally_post_withdraw_busy(p_job);
  if busy is not null then return jsonb_build_object('ok', false, 'busy', true, 'error', busy); end if;
  update tally_post_ids set withdrawn_at = now(), withdrawn_by = auth.uid(), withdrawn_why = why, undone_at = null, undone_by = null, undone_why = null
   where job_id = p_job and withdrawn_at is null and tally_post_id_match(fincom_id, entry_id, p_id);
  get diagnostics n = row_count;
  if n = 0 and not exists (select 1 from tally_post_ids where job_id = p_job and withdrawn_at is not null and tally_post_id_match(fincom_id, entry_id, p_id)) then
    -- (236) nothing withdrawn: the closing above undone with it
    raise exception using errcode = 'P0237', message = 'the entry ' || p_id || ' is not in this posting';
  end if;
  return jsonb_build_object('ok', true, 'job', p_job, 'id', p_id, 'withdrawn', n, 'status', j.status, 'checks_closed', nk);
exception when sqlstate 'P0237' then
  return jsonb_build_object('ok', false, 'error', sqlerrm);
end $function$;
comment on function public.tally_post_withdraw(uuid, text, text) is 'posting withdrawn (migration 212; auto checks closed: migration 236)';
revoke all on function public.tally_post_withdraw(uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.tally_post_withdraw(uuid, text, text) to authenticated;

commit;
