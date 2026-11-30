-- migration-223-post-copy-resend-many.sql (30-Nov-2026, branch next-fix-gone-repost). Written, NOT run: the owner reads it and
-- runs it after its own review. Runs after 219 (and 36b, 184, 200, 201, which 219 needs).
-- Why (staging, 27-Nov-2026: a client's bank statement of some 300 lines posted by FinCom on 23-Nov, deleted in Tally on
-- 27-Nov, the statement uploaded again and posted again): FinCom's copy of Tally showed the vouchers deleted, but 219's
-- tally_post_copy_resend hands the earlier posting back for ONE entry (resend_only replaced by that entry, the posting
-- waiting again), so the next line of the same posting was answered "still being sent or settled" and nothing more went:
-- a statement of hundreds of lines held by four postings would go back four lines per press.
-- What 223 does. One new function, tally_post_copy_resend_many(p_job, p_ids), for a member who may post (can_write()),
-- under the same locks as 219 (enqueue_core's advisory lock for the firm and client, then the posting's row): the posting
-- is checked once (219's words for a cancelled, failed, still going or blocked posting: nothing changes), then EVERY entry
-- asked (by its FinCom id or its entry id, at most 2000) is decided by 219's own rules, word for word:
--   a live regular voucher in any book of the client's company of that name: 'there'; nothing of it in the linked book (or
--   no linked book): 'none'; only deleted, Optional or cancelled vouchers: released only when the copy is fresh for that
--   book since the posting's last send (an APPLIED recorder line, or a Day Book read of its day; no line of this voucher,
--   by GUID or day, held or fetching), Tally's acceptance older than the copy's deletion, and no earlier release of it in
--   this posting newer than the copy's last report; else 'unsure'. Not held by this posting: 'notheld'; held by another
--   posting or reserved for another's hand-back: 'elsewhere'; not in it at all: 'notin'.
-- Every entry is decided first, with nothing changed; then each one to go is released (36b's tally_post_release_core, as
-- 219: released_by 'owner', the copy's state as the reason, so the posting computer's record lets it go once), and the
-- posting is handed back ONCE with resend_only naming all of them (unless 36b's guard, tally_post_job_accepted, holds it).
-- Nothing is asked of Tally. An ordinary new posting of an id is never released by this.
-- Add-only: one function made (no table, column, index, row or policy changed; nothing dropped or deleted); revoked from
-- public, anon, authenticated, then granted to authenticated. Stops at the start, changing nothing, when the name is taken
-- by another function or a helper it needs is missing. One transaction, lock_timeout 10 s; safe twice. Tested by
-- tests/run_migration223.py (pg_stand).
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the name guard
do $names$
declare bad text[] := '{}'; h text;
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_copy_resend_many'
               and (coalesce(obj_description(p.oid, 'pg_proc'), '') <> 'tally post copy resend many (migration 223)'
                    or pg_get_function_identity_arguments(p.oid) <> 'p_job uuid, p_ids text[]')) then
    bad := bad || 'a function named tally_post_copy_resend_many exists that is not 223''s'::text;
  end if;
  foreach h in array array['public.my_firm()', 'public.can_write()', 'public.tally_fincom_id(jsonb)', 'public.tally_post_id_match(text, text, text)',
                           'public.tally_post_release_core(uuid, uuid, uuid, text, text)', 'public.tally_post_job_blocked(uuid)',
                           'public.tally_post_job_accepted(uuid, jsonb, jsonb)', 'public.tally_nm(text)', 'public.tally_post_resend_reserved(uuid)',
                           'public.tally_post_copy_resend(uuid, text)'] loop
    if to_regprocedure(h) is null then bad := bad || ('function ' || h || ' is missing'); end if;
  end loop;
  foreach h in array array['public.tally_post_jobs', 'public.tally_post_ids', 'public.tally_post_marks', 'public.tally_vouchers', 'public.tally_voucher_versions',
                           'public.tally_companies', 'public.tally_links', 'public.tally_recorder_lines', 'public.tally_days'] loop
    if to_regclass(h) is null then bad := bad || ('table ' || h || ' is missing'); end if;
  end loop;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 223: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $names$;

-- ---------------------------------------------------------------- 1. the entries of one posting, by FinCom's copy of Tally
create or replace function public.tally_post_copy_resend_many(p_job uuid, p_ids text[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; v jsonb; pid text; eid text; fid text; bk uuid; n_all int; n_del int; n_opt int;
  r record; st text; held text; acc timestamptz; last_send timestamptz; max_del timestamptz; rep timestamptz; fresh boolean;
  out jsonb := '[]'::jsonb; go_f text[] := '{}'; go_e text[] := '{}'; go_s text[] := '{}'; go_p text[] := '{}'; why text; i int; review boolean := false;
  unsure constant text := 'FinCom''s copy of Tally is not up to date for this company, so it cannot tell whether this entry is still in Tally. Nothing was sent.';
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can post this again' using errcode = '42501'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'job', p_job, 'error', 'Nothing to post again.'); end if;
  if array_length(p_ids, 1) > 2000 then return jsonb_build_object('ok', false, 'job', p_job, 'error', 'Too many entries in one go; post fewer at a time.'); end if;
  -- (219's order) enqueue_core's lock for the firm and client first, then the posting's row
  select x.client_id into cl from tally_post_jobs x where x.id = p_job and x.firm_id = f;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  perform pg_advisory_xact_lock(hashtext('tally_post_enqueue'), hashtext(f::text || ':' || coalesce(cl, '')));
  select * into j from tally_post_jobs where id = p_job and firm_id = f for update;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  if j.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'state', 'cancelled', 'job', p_job, 'error', 'That posting was cancelled, so it is not sent again from here. Nothing was changed.');
  end if;
  if j.status = 'failed' then
    return jsonb_build_object('ok', false, 'state', 'failed', 'job', p_job, 'error', 'That posting did not finish. Use Retry on it on the Post page. Nothing was changed.');
  end if;
  if j.status <> 'done' or coalesce(j.checking, false) or j.stop_reason is not null then
    return jsonb_build_object('ok', false, 'state', 'busy', 'job', p_job, 'error', 'That posting is still being sent or settled; nothing was changed.');
  end if;
  held := tally_post_job_blocked(p_job);
  if held is not null then
    return jsonb_build_object('ok', false, 'state', 'blocked', 'job', p_job, 'error', left('Posting into Tally is not allowed for this posting now: ' || held, 500));
  end if;
  select l.book_id into bk from tally_links l where l.firm_id = f and l.client_id = j.client_id and l.state = 'linked'
     and lower(tally_nm(l.company_name)) = lower(tally_nm(j.company)) order by l.linked_at desc nulls last, l.book_id limit 1;
  -- 1. every entry decided, nothing changed yet (219's rules, in its order)
  for pid in select distinct x from unnest(p_ids) x where coalesce(x, '') <> '' loop
    v := null;
    select x into v from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) x where tally_post_id_match(tally_fincom_id(x), x->>'id', pid) limit 1;
    if v is null then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'state', 'notin', 'error', 'That posting does not carry this entry. Nothing was changed.')); continue;
    end if;
    eid := v->>'id'; fid := tally_fincom_id(v);
    if fid = any(go_f) then continue; end if;   -- (the same entry asked twice: decided once)
    select x.accepted_at into acc from tally_post_ids x where x.job_id = p_job and x.live and tally_post_id_match(x.fincom_id, x.entry_id, pid) limit 1;
    if not found then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'notheld', 'error', 'That posting does not hold this entry any more, so there is nothing to release. Nothing was changed.')); continue;
    end if;
    if exists (select 1 from tally_post_ids o where o.firm_id = f and o.fincom_id = fid and o.live and o.job_id <> p_job)
       or exists (select 1 from tally_post_resend_reserved(f) rr where rr.fincom_id = fid and rr.job_id <> p_job) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'elsewhere', 'error', 'Another posting holds this entry; it is not sent twice. Nothing was changed.')); continue;
    end if;
    select vv.vtype, vv.vno, vv.day into r from tally_vouchers vv join tally_companies t on t.book_id = vv.book_id
     where t.firm_id = f and t.client_id = j.client_id and lower(tally_nm(t.company)) = lower(tally_nm(j.company))
       and vv.fincom_id = fid and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)
     order by vv.day desc, vv.vno limit 1;
    if found then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'there', 'vtype', r.vtype, 'vno', r.vno, 'day', r.day,
        'error', 'FinCom''s copy of Tally has it as a regular entry; nothing was sent.')); continue;
    end if;
    if bk is null then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'none', 'error', 'This company is not linked to a Tally company in FinCom, so FinCom''s copy cannot tell. Nothing was sent.')); continue;
    end if;
    select count(*), count(*) filter (where vv.deleted_at is not null),
           count(*) filter (where vv.deleted_at is null and coalesce(vv.optional, false) and not coalesce(vv.cancelled, false)), max(vv.deleted_at)
      into n_all, n_del, n_opt, max_del
      from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid;
    if n_all = 0 then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'none', 'error', 'FinCom''s copy of Tally has no entry carrying this FinCom id, so it cannot tell whether it is in Tally. Nothing was sent.')); continue;
    end if;
    st := case when n_del > 0 then 'deleted' when n_opt > 0 then 'optional' else 'cancelled' end;
    select greatest(acc, j.taken_at, j.first_taken_at,
                    (select case when x->>'sentAt' ~ '^\d{4}-\d\d-\d\dT' then (x->>'sentAt')::timestamptz end
                       from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) x where x->>'id' = eid limit 1))
      into last_send;
    if acc is not null and (max_del is null or max_del <= acc) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'unsure', 'copy', st, 'error', unsure)); continue;
    end if;
    select greatest(max_del, (select max(w.seen_at) from tally_voucher_versions w where w.book_id = bk and w.tally_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)))
      into rep;
    if exists (select 1 from tally_post_marks m where m.job_id = p_job and m.entry_id = eid and m.action = 'released' and m.at > coalesce(rep, '-infinity'::timestamptz)) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'unsure', 'copy', st, 'error', unsure)); continue;
    end if;
    fresh := last_send is not null and (
               exists (select 1 from tally_recorder_lines rl where rl.book_id = bk and rl.state = 'applied' and coalesce(rl.applied_at, rl.received_at) > last_send)
            or exists (select 1 from tally_days d where d.book_id = bk and d.at > last_send and d.day in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)))
         and not exists (select 1 from tally_recorder_lines h where h.book_id = bk and h.state in ('held', 'fetching')
                           and (h.object_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)
                                or h.vch_date in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)));
    if not fresh then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'unsure', 'copy', st, 'error', unsure)); continue;
    end if;
    go_f := go_f || fid; go_e := go_e || eid; go_s := go_s || st; go_p := go_p || pid;
  end loop;
  if coalesce(array_length(go_f, 1), 0) = 0 then
    return jsonb_build_object('ok', true, 'job', p_job, 'resent', false, 'n', 0, 'items', out);
  end if;
  -- 2. each one to go released (as 219), then the posting handed back once for all of them
  for i in 1 .. array_length(go_f, 1) loop
    why := 'FinCom''s copy of Tally shows it ' || case go_s[i] when 'deleted' then 'deleted in Tally' when 'optional' then 'only as an Optional voucher' else 'only as a cancelled voucher' end
           || ' (' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST): posted again';
    perform tally_post_release_core(f, auth.uid(), p_job, go_f[i], why);
  end loop;
  select * into j from tally_post_jobs where id = p_job;
  review := tally_post_job_accepted(p_job, j.results, j.items) is not null;
  if not review then
    update tally_post_jobs set resend_only = to_jsonb(go_e), status = 'waiting', checking = false, taken_at = null,
           attempts = coalesce(attempts, 0) + 1, updated_at = now(),
           message = left('FinCom''s copy of Tally shows ' || array_length(go_e, 1) || case when array_length(go_e, 1) = 1 then ' entry' else ' entries' end
                          || ' of this posting deleted in Tally (or only Optional or cancelled): posted again (those alone)', 500)
     where id = p_job;
  end if;
  for i in 1 .. array_length(go_f, 1) loop
    out := out || jsonb_build_array(jsonb_build_object('id', go_p[i], 'eid', go_e[i], 'state', go_s[i], 'released', true, 'resent', not review)
                 || case when review then jsonb_build_object('review', true, 'error', 'Released, but another entry of that posting needs a person first, so it was not sent yet.') else '{}'::jsonb end);
  end loop;
  return jsonb_build_object('ok', true, 'job', p_job, 'resent', not review, 'n', array_length(go_f, 1), 'items', out);
end $function$;
comment on function public.tally_post_copy_resend_many(uuid, text[]) is 'tally post copy resend many (migration 223)';
revoke all on function public.tally_post_copy_resend_many(uuid, text[]) from public, anon, authenticated;
grant execute on function public.tally_post_copy_resend_many(uuid, text[]) to authenticated;

commit;
