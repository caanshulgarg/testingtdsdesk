-- migration-247 (next-problem-table, 18-Dec-2026; written as 245, renumbered: 245 and 246 are taken). Written, NOT run: the owner reads it and runs it after his own review.
-- Why: entries under "Didn't go through" that FinCom can prove by itself sat waiting for a person. Seen on staging: 19 bank
-- Receipts posted once, deleted in Tally, the same bank lines uploaded again under new ids and posted (live in Tally now);
-- the old copies, sent again, were refused by the bridge's guard ("already sent from this computer"). They are duplicates of
-- entries already in Tally.
-- What 247 does (add-only; every writer of the register, 243's close and 244's claim are untouched):
--   1. tally_post_register_dup_verdicts(firm, client): one SELECT, never writes. For each open record (refused or in
--      review, not closed) whose own voucher is NOT live in Tally:
--        'duplicate'  exactly ONE other record of the same client is in_tally with the same kind, voucher type, Tally book,
--                     date and amount, its voucher live in tally_vouchers, and no other open record points at that same
--                     voucher; a bank or card entry also needs the same bank line (the narration after the FinCom tag)
--                     and the SAME bank / card ledger (the voucher's party in Tally), both vouchers known; another entry
--                     the same party and number where both are known;
--        'possible'   anything less sure: two or more such records, one voucher claimed by two open records, a bank
--                     twin in ANOTHER bank / card ledger (a different ledger may be a different real transaction: closing
--                     it could hide an entry missing from Tally; the page names both ledgers), or, with no exact one, a
--                     near match (the same amount within 3 days, or the same date within Rs 1);
--        'deleted'    no such record, and the record's own voucher is in tally_vouchers only as deleted (posted, then
--                     deleted in Tally): shown "Deleted in Tally after posting"; NEVER posted again by FinCom;
--        'in_tally'   the record's own voucher (by its FinCom id) is live in Tally.
--   2. tally_post_register_resolve(client): any member of the firm (the page calls it when the tab is read). Closes each
--      'duplicate' as closed_as 'duplicate', closed_note "Duplicate — already in Tally as <type> <no> dated <date> …", and
--      marks each 'in_tally' In Tally from the Day Book (the same write as migration 111's settle_book, source 'daybook',
--      Tally's voucher number). Both kept in tally_post_register_history. Answers the 'possible' and 'deleted' verdicts for
--      the page. A record a person reopened is never closed again by FinCom (it is shown as a possible duplicate).
--      Nothing is ever sent to Tally; no record is released or re-queued.
--   3. tally_post_register_resolve_all(): the same for every client with an open record (service role; pg_cron every 10
--      minutes, when pg_cron is there).
-- Idempotent: functions created or replaced, an index if missing, the cron job unscheduled and scheduled again. One
-- transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.tally_post_register') is null then bad := bad || 'table public.tally_post_register is missing'::text; end if;
  if to_regclass('public.tally_post_register_history') is null then bad := bad || 'table public.tally_post_register_history is missing'::text; end if;
  if to_regclass('public.tally_vouchers') is null then bad := bad || 'table public.tally_vouchers is missing'::text; end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  if to_regprocedure('public.tally_post_register_book(uuid, text)') is null then bad := bad || 'migration 111 is not run (tally_post_register_book)'::text; end if;
  if to_regprocedure('public.tally_post_register_put(bigint, text, text, uuid, uuid, text, boolean, text, text, boolean, jsonb)') is null then bad := bad || 'migration 111 is not run (tally_post_register_put)'::text; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_register' and column_name = 'closed_at') then
    bad := bad || 'migration 243 is not run (closed_at is missing)'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_register_resolve'
               and pg_get_function_identity_arguments(p.oid) <> 'p_client text') then
    bad := bad || 'another function named tally_post_register_resolve exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 247: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create index if not exists tally_post_register_dupkey on public.tally_post_register (firm_id, client_id, vch_date, amount) where state = 'in_tally';

-- the bank line of a voucher FinCom posted: its narration after the FinCom tag ("TDSDesk:<id> | <the line>"), folded
create or replace function public.tally_post_register_line_text(p_narr text) returns text language sql immutable set search_path = public, pg_temp as $fn$
  select nullif(btrim(regexp_replace(lower(case when position('|' in coalesce(p_narr, '')) > 0 then substr(p_narr, position('|' in p_narr) + 1) else coalesce(p_narr, '') end), '\s+', ' ', 'g')), '')
$fn$;
revoke all on function public.tally_post_register_line_text(text) from public, anon, authenticated;

-- what FinCom can prove of each open record of a client (internal; never writes)
create or replace function public.tally_post_register_dup_verdicts(p_firm uuid, p_client text)
returns table (register_id bigint, fincom_id text, verdict text, n integer, match_fincom_id text, vch_type text, vch_no text, vch_date date, guid text,
               deleted_vno text, deleted_at timestamptz, own_ledger text, twin_ledger text)
language sql stable security definer set search_path = public, pg_temp as $fn$
  with g as (
    select r.*, coalesce(r.book_id, tally_post_register_book(r.firm_id, r.company)) as bk
      from tally_post_register r
     where r.firm_id = p_firm and r.client_id = p_client and r.closed_at is null and r.state in ('needs_review', 'refused')
  ), own as (
    -- the record's own voucher in FinCom's copy of Tally: live first, else the newest deleted
    select g.id, ov.guid, ov.vno, ov.party, ov.deleted_at, tally_post_register_line_text(ov.narration) as line,
           (ov.guid is not null and ov.deleted_at is null and not coalesce(ov.cancelled, false)) as live
      from g left join lateral (
        select tv.* from tally_vouchers tv where tv.book_id = g.bk and tv.fincom_id in (g.fincom_id, coalesce(g.entry_id, g.fincom_id))
         order by (tv.deleted_at is null and not coalesce(tv.cancelled, false)) desc, tv.deleted_at desc nulls last limit 1) ov on true
  ), cand as (
    -- every other record of the client in Tally, alike, with its live voucher: exact (same date and amount) or near
    select g.id as gid, c.fincom_id as cfid, cv.guid as cguid, coalesce(nullif(cv.vno, ''), c.vch_no) as cno, c.vch_type as ctype, c.vch_date as cdate,
           (c.vch_date = g.vch_date and c.amount = g.amount) as exact, nullif(btrim(cv.party), '') as cledger,
           -- a bank or card entry: the same bank / card ledger, both known (else never proven); others: as the party rule below
           (g.kind is distinct from 'bank' or (nullif(btrim(own.party), '') is not null and lower(btrim(own.party)) = lower(btrim(cv.party)))) as same_ledger
      from g join own on own.id = g.id
      join tally_post_register c on c.firm_id = g.firm_id and c.client_id = g.client_id and c.state = 'in_tally' and c.closed_at is null and c.id <> g.id
                                and c.kind is not distinct from g.kind and lower(btrim(c.vch_type)) = lower(btrim(g.vch_type))
                                and coalesce(c.book_id, tally_post_register_book(c.firm_id, c.company)) = g.bk
                                and c.vch_date between g.vch_date - 3 and g.vch_date + 3 and abs(c.amount - g.amount) <= 1
                                and (c.vch_date = g.vch_date or c.amount = g.amount)
      join lateral (select tv.* from tally_vouchers tv where tv.book_id = g.bk and tv.fincom_id in (c.fincom_id, coalesce(c.entry_id, c.fincom_id))
                      and tv.deleted_at is null and not coalesce(tv.cancelled, false) limit 1) cv on true
     where not coalesce(own.live, false) and g.vch_date is not null and g.amount is not null
       -- the same bank line (bank entries), or the same party and number (others), where both are known
       and (own.line is null or tally_post_register_line_text(cv.narration) is null or g.kind is distinct from 'bank' or own.line = tally_post_register_line_text(cv.narration))
       and (g.kind = 'bank' or own.party is null or nullif(btrim(cv.party), '') is null or lower(btrim(own.party)) = lower(btrim(cv.party)))
       and (g.kind = 'bank' or nullif(btrim(g.vch_no), '') is null or nullif(btrim(c.vch_no), '') is null or lower(btrim(g.vch_no)) = lower(btrim(c.vch_no)))
  ), agg as (
    select gid, count(*) filter (where exact) as n_exact, count(*) as n_all, bool_and(same_ledger) filter (where exact) as same_ledger,
           (array_agg(cledger order by cfid) filter (where exact))[1] as cledger,
           (array_agg(cfid order by cfid) filter (where exact))[1] as cfid, (array_agg(cguid order by cfid) filter (where exact))[1] as cguid,
           (array_agg(cno order by cfid) filter (where exact))[1] as cno, (array_agg(ctype order by cfid) filter (where exact))[1] as ctype,
           (array_agg(cdate order by cfid) filter (where exact))[1] as cdate,
           (array_agg(cno order by exact desc, cfid))[1] as any_no, (array_agg(ctype order by exact desc, cfid))[1] as any_type, (array_agg(cdate order by exact desc, cfid))[1] as any_date
      from cand group by gid
  ), shared as (
    -- a voucher two open records point at: neither is proven
    select cguid, count(*) as k from cand where exact group by cguid
  )
  select g.id as register_id, g.fincom_id,
         case when coalesce(own.live, false) then 'in_tally'
              when a.n_exact = 1 and coalesce(s.k, 0) = 1 and a.same_ledger then 'duplicate'
              when a.gid is not null then 'possible'
              when own.guid is not null and own.deleted_at is not null then 'deleted' end as verdict,
         coalesce(a.n_all, 0)::int as n,
         case when a.n_exact = 1 then a.cfid end as match_fincom_id,
         case when coalesce(own.live, false) then g.vch_type else coalesce(a.ctype, a.any_type) end as vch_type,
         case when coalesce(own.live, false) then own.vno else coalesce(a.cno, a.any_no) end as vch_no,
         case when coalesce(own.live, false) then g.vch_date else coalesce(a.cdate, a.any_date) end as vch_date,
         case when coalesce(own.live, false) then own.guid else a.cguid end as guid,
         case when not coalesce(own.live, false) and own.deleted_at is not null then own.vno end as deleted_vno,
         case when not coalesce(own.live, false) then own.deleted_at end as deleted_at,
         nullif(btrim(own.party), '') as own_ledger, a.cledger as twin_ledger
    from g join own on own.id = g.id left join agg a on a.gid = g.id left join shared s on s.cguid = a.cguid
   where coalesce(own.live, false) or a.gid is not null or (own.guid is not null and own.deleted_at is not null)
$fn$;
revoke all on function public.tally_post_register_dup_verdicts(uuid, text) from public, anon, authenticated;

-- close what is proven, mark In Tally what Tally has (internal): -> {closed, settled, items: the possible and deleted ones}
create or replace function public.tally_post_register_resolve_for(p_firm uuid, p_client text, p_by uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare v record; g tally_post_register%rowtype; n_c int := 0; n_s int := 0; items jsonb := '[]'::jsonb; note text;
begin
  for v in select * from tally_post_register_dup_verdicts(p_firm, p_client) order by register_id loop
    -- a record a person reopened after a close is never closed again by FinCom: it is shown as a possible duplicate
    if v.verdict = 'duplicate' and exists (select 1 from tally_post_register_history h where h.register_id = v.register_id and h.source = 'person' and h.note like 'reopened%') then
      v.verdict := 'possible';
    end if;
    if v.verdict in ('possible', 'deleted') then
      items := items || jsonb_build_array(jsonb_build_object('fincom_id', v.fincom_id, 'verdict', v.verdict, 'n', v.n, 'vch_type', v.vch_type, 'vch_no', v.vch_no,
                 'vch_date', v.vch_date, 'deleted_vno', v.deleted_vno, 'deleted_at', v.deleted_at, 'own_ledger', v.own_ledger, 'twin_ledger', v.twin_ledger));
      continue;
    end if;
    -- under the row's lock, still open and still as it was judged (a person or a posting may have changed it since)
    select * into g from tally_post_register r where r.id = v.register_id for update;
    continue when not found or g.closed_at is not null or g.state not in ('needs_review', 'refused');
    if v.verdict = 'duplicate' then
      note := left('Duplicate — already in Tally as ' || coalesce(nullif(btrim(v.vch_type), ''), 'voucher') || ' ' || coalesce(nullif(btrim(v.vch_no), ''), '(no number)')
              || ' dated ' || to_char(v.vch_date, 'DD-Mon-YYYY') || '. Closed by FinCom: the same date, amount and type, posted as FinCom entry ' || v.match_fincom_id
              || ' and live in Tally; nothing was sent to Tally.', 400);
      update tally_post_register set closed_at = now(), closed_as = 'duplicate', closed_note = note where id = g.id;
      insert into tally_post_register_history (register_id, firm_id, fincom_id, by_user, source, from_state, to_state, job_id, master_id, id_inferred, words, note)
        values (g.id, g.firm_id, g.fincom_id, p_by, 'fincom', g.state, g.state, g.job_id, g.master_id, g.id_inferred, g.tally_words, left('closed as duplicate: ' || note, 500));
      n_c := n_c + 1;
    elsif v.verdict = 'in_tally' then
      if tally_post_register_put(g.id, 'in_tally', 'daybook', p_by, g.job_id, null, false, null,
           'in the Day Book (' || coalesce(nullif(v.vch_no, ''), 'no number') || '), found by FinCom', false) then
        update tally_post_register set vch_no = coalesce(nullif(v.vch_no, ''), vch_no) where id = g.id;
        n_s := n_s + 1;
      end if;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'closed', n_c, 'settled', n_s, 'items', items);
end $fn$;
revoke all on function public.tally_post_register_resolve_for(uuid, text, uuid) from public, anon, authenticated;

-- the page (any member of the firm): one client's records
create or replace function public.tally_post_register_resolve(p_client text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare f uuid := my_firm();
begin
  if f is null or not exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = f and coalesce(m.active, true)) then
    raise exception 'only a member of the firm can read its posting register' using errcode = '42501'; end if;
  if coalesce(btrim(p_client), '') = '' then raise exception 'give the client'; end if;
  return tally_post_register_resolve_for(f, p_client, auth.uid());
end $fn$;
comment on function public.tally_post_register_resolve(text) is 'tally post register: close proven duplicates, settle what Tally has (migration 247)';
revoke all on function public.tally_post_register_resolve(text) from public, anon;
grant execute on function public.tally_post_register_resolve(text) to authenticated;

-- every client with an open record (service role; pg_cron)
create or replace function public.tally_post_register_resolve_all()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare x record; r jsonb; n_c int := 0; n_s int := 0; k int := 0;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  for x in select distinct r0.firm_id, r0.client_id from tally_post_register r0
            where r0.closed_at is null and r0.state in ('needs_review', 'refused') and r0.client_id is not null loop
    r := tally_post_register_resolve_for(x.firm_id, x.client_id, null); k := k + 1;
    n_c := n_c + coalesce((r->>'closed')::int, 0); n_s := n_s + coalesce((r->>'settled')::int, 0);
  end loop;
  return jsonb_build_object('ok', true, 'clients', k, 'closed', n_c, 'settled', n_s);
end $fn$;
revoke all on function public.tally_post_register_resolve_all() from public, anon, authenticated;
grant execute on function public.tally_post_register_resolve_all() to service_role;

do $cron$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'tally-post-register-resolve';
    perform cron.schedule('tally-post-register-resolve', '4-59/10 * * * *', 'select public.tally_post_register_resolve_all()');
  end if;
end $cron$;

commit;
