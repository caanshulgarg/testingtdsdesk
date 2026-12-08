-- migration-229-post-person-resend.sql (08-Dec-2026, branch next-fix-cloud3). Written, NOT run: the owner reads it and runs
-- it after his own review. After 36b, 184, 200, 201 and 219 (whose checks it repeats).
-- Why: "Not in Tally? Post again" (src/js/96-not-in-tally.js) asks 219's tally_post_copy_resend, which sends the entry again
-- only when FinCom's copy of Tally shows it deleted, Optional or cancelled, and freshly so. When the copy still shows it
-- posted, or has nothing of it, or is not up to date ("there", "none", "unsure"), nothing was sent, though a person had
-- looked in Tally and pressed the button. The owner's rule now: a person's press always sends.
-- What 229 does. One new function, tally_post_person_resend(p_job, p_id, p_force default false), for a member who may post
-- (can_write()). It is
-- 219's tally_post_copy_resend with 219's checks and locks unchanged:
--   enqueue_core's advisory lock for the firm and client, then the posting's row lock (184's order);
--   a cancelled or failed posting refused with its own words; 'busy' while the posting is waiting, taken or running (or
--   held for checking, or stop-flagged);
--   the posting holds a LIVE id for the entry ('notheld' otherwise); the id not live in another posting and not reserved
--   for another posting's hand-back (201's tally_post_resend_reserved) ('elsewhere' otherwise);
--   posting into the company still allowed (200's tally_post_job_blocked) ('blocked' otherwise);
-- and ONLY 219's decision by FinCom's copy of Tally left out: the copy's state is returned for the page's line instead
-- (copy: there, deleted, optional, cancelled or none; and, when the copy has a live regular voucher of it, its type,
-- voucher no. and day; posted_at: when Tally accepted it, else when the posting was first taken). Then exactly what 219
-- does: the id released (36b's tally_post_release_core, released_by 'owner', reason 'Posted again by <member> (Not in
-- Tally? Post again)') and the posting handed back to send that entry alone (resend_only, status waiting), unless 36b's
-- guard (tally_post_job_accepted: another entry Tally accepted that nobody settled) holds it.
-- One exception, against doubles: when the copy has a LIVE regular voucher of it ('there') and the voucher as stored in the
-- posting carries no REMOTEID="FinCom-..." (postings queued before next-fix-remoteid, payroll), sending it again would make
-- a second voucher in Tally. Then nothing changes and 'there_ask' is answered (with the copy's no., type and day): the page
-- asks the person, and sends only on p_force true. With the REMOTEID, Tally alters that voucher, so it is sent at once.
-- Nothing is asked of Tally.
-- Add-only: one function made (no table, column, index, row or policy changed; nothing dropped or deleted); granted to
-- authenticated (not public, anon). Stops at the start, changing nothing, when the name is taken by another function or a
-- helper it needs is missing. One transaction, lock_timeout 5 s; safe twice. Tested by tests/run_migration228.py (pg_stand).
begin;
set local lock_timeout = '5s';

-- ---------------------------------------------------------------- 0. the name guard
do $names$
declare bad text[] := '{}'; h text;
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_person_resend'
               and (coalesce(obj_description(p.oid, 'pg_proc'), '') <> 'tally post person resend (migration 229)'
                    or pg_get_function_identity_arguments(p.oid) <> 'p_job uuid, p_id text, p_force boolean')) then
    bad := bad || 'a function named tally_post_person_resend exists that is not 229''s'::text;
  end if;
  foreach h in array array['public.my_firm()', 'public.can_write()', 'public.tally_fincom_id(jsonb)', 'public.tally_post_id_match(text, text, text)',
                           'public.tally_post_release_core(uuid, uuid, uuid, text, text)', 'public.tally_post_job_blocked(uuid)',
                           'public.tally_post_job_accepted(uuid, jsonb, jsonb)', 'public.tally_nm(text)', 'public.tally_post_resend_reserved(uuid)',
                           'public.tally_member_name(uuid, uuid)'] loop
    if to_regprocedure(h) is null then bad := bad || ('function ' || h || ' is missing'); end if;
  end loop;
  foreach h in array array['public.tally_post_jobs', 'public.tally_post_ids', 'public.tally_vouchers', 'public.tally_companies', 'public.tally_links'] loop
    if to_regclass(h) is null then bad := bad || ('table ' || h || ' is missing'); end if;
  end loop;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_vouchers' and column_name = 'fincom_id')
     or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_jobs' and column_name = 'resend_only') then
    bad := bad || 'tally_vouchers.fincom_id or tally_post_jobs.resend_only is missing'::text;
  end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 229: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $names$;

-- ---------------------------------------------------------------- 1. a person's "Post again": always sent
create or replace function public.tally_post_person_resend(p_job uuid, p_id text, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; v jsonb; eid text; fid text; bk uuid; n_all int; n_del int; n_opt int;
  r record; st text; why text; held text; acc timestamptz; copy jsonb;
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can post this again' using errcode = '42501'; end if;
  -- (219's checks and locks, unchanged) enqueue_core's lock for the firm and client first (184's order), then the posting's row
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
  select x into v from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) x where tally_post_id_match(tally_fincom_id(x), x->>'id', p_id) limit 1;
  if v is null then raise exception 'the entry % is not in this posting', p_id; end if;
  eid := v->>'id'; fid := tally_fincom_id(v);
  -- the posting must hold the entry now (its own live id row)
  select i.accepted_at into acc from tally_post_ids i where i.job_id = p_job and i.live and tally_post_id_match(i.fincom_id, i.entry_id, p_id) limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'state', 'notheld', 'job', p_job, 'id', eid, 'error', 'That posting does not hold this entry any more, so there is nothing to release. Nothing was changed.');
  end if;
  if exists (select 1 from tally_post_ids o where o.firm_id = f and o.fincom_id = fid and o.live and o.job_id <> p_job)
     or exists (select 1 from tally_post_resend_reserved(f) rr where rr.fincom_id = fid and rr.job_id <> p_job) then
    return jsonb_build_object('ok', false, 'state', 'elsewhere', 'job', p_job, 'id', eid, 'error', 'Another posting holds this entry; it is not sent twice. Nothing was changed.');
  end if;
  held := tally_post_job_blocked(p_job);
  if held is not null then
    return jsonb_build_object('ok', false, 'state', 'blocked', 'job', p_job, 'id', eid, 'error', left('Posting into Tally is not allowed for this posting now: ' || held, 500));
  end if;
  -- (not 219's decision) what FinCom's copy of Tally shows, for the page's line only
  select vv.vtype, vv.vno, vv.day into r from tally_vouchers vv join tally_companies t on t.book_id = vv.book_id
   where t.firm_id = f and t.client_id = j.client_id and lower(tally_nm(t.company)) = lower(tally_nm(j.company))
     and vv.fincom_id = fid and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)
   order by vv.day desc, vv.vno limit 1;
  if found then
    copy := jsonb_build_object('copy', 'there', 'vtype', r.vtype, 'vno', r.vno, 'day', r.day);
  else
    select l.book_id into bk from tally_links l where l.firm_id = f and l.client_id = j.client_id and l.state = 'linked'
       and lower(tally_nm(l.company_name)) = lower(tally_nm(j.company)) order by l.linked_at desc nulls last, l.book_id limit 1;
    select count(*), count(*) filter (where vv.deleted_at is not null),
           count(*) filter (where vv.deleted_at is null and coalesce(vv.optional, false) and not coalesce(vv.cancelled, false))
      into n_all, n_del, n_opt
      from tally_vouchers vv where bk is not null and vv.book_id = bk and vv.fincom_id = fid;
    copy := jsonb_build_object('copy', case when coalesce(n_all, 0) = 0 then 'none' when n_del > 0 then 'deleted' when n_opt > 0 then 'optional' else 'cancelled' end);
  end if;
  copy := copy || jsonb_build_object('posted_at', coalesce(acc, j.first_taken_at, j.taken_at, j.created_at));
  -- live in the copy and no REMOTEID of FinCom's in the stored voucher: a resend would double it; the person decides
  if copy->>'copy' = 'there' and strpos(coalesce(v->>'xml', ''), ' REMOTEID="FinCom-') = 0 and not coalesce(p_force, false) then
    return jsonb_build_object('ok', false, 'state', 'there_ask', 'job', p_job, 'id', eid,
      'error', 'FinCom''s copy of Tally shows this posted, and it was sent without the mark that lets Tally alter it: sent again it would be in Tally twice. Nothing was changed.') || copy;
  end if;
  -- then exactly what 219 does
  why := 'Posted again by ' || coalesce(nullif(tally_member_name(f, auth.uid()), ''), 'a member') || ' (Not in Tally? Post again)';
  perform tally_post_release_core(f, auth.uid(), p_job, p_id, why);
  -- 36b's guard: an entry Tally accepted that nobody settled keeps the posting from the bridge
  select * into j from tally_post_jobs where id = p_job;
  if tally_post_job_accepted(p_job, j.results, j.items) is not null then
    return jsonb_build_object('ok', true, 'state', 'review', 'job', p_job, 'id', eid, 'released', true, 'resent', false, 'review', true,
      'error', 'Released, but another entry of that posting needs a person first, so it was not sent yet.') || copy;
  end if;
  update tally_post_jobs set resend_only = jsonb_build_array(eid), status = 'waiting', checking = false, taken_at = null,
         attempts = coalesce(attempts, 0) + 1, updated_at = now(), message = left(why || ' (this entry alone)', 500)
   where id = p_job;
  return jsonb_build_object('ok', true, 'state', 'resent', 'job', p_job, 'id', eid, 'released', true, 'resent', true, 'why', why) || copy;
end $function$;
comment on function public.tally_post_person_resend(uuid, text, boolean) is 'tally post person resend (migration 229)';
revoke all on function public.tally_post_person_resend(uuid, text, boolean) from public, anon;
grant execute on function public.tally_post_person_resend(uuid, text, boolean) to authenticated;

commit;
