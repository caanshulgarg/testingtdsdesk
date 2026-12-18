-- migration-247 (next-problem-table, 18-Dec-2026; written as 245, renumbered: 245 and 246 are taken). Written, NOT run: the
-- owner reads it and runs it after his own review.
-- Why: entries under "Didn't go through" that FinCom can prove by itself sat waiting for a person. Seen on staging: 19 bank
-- Receipts posted once, deleted in Tally, the same bank lines uploaded again under new ids and posted (live in Tally now);
-- the old copies, sent again, were refused by the bridge's guard ("already sent from this computer"). They are duplicates of
-- entries already in Tally.
-- The rule (review of fe7308505: a close must never rest on type, date and amount alone). FinCom closes an entry by itself
-- ONLY when its own data (the voucher FinCom sent for it, in its posting's payload) and exactly one live voucher in Tally
-- agree on:
--   (a) a sales invoice: the invoice number, the party, the date and the amount, all known on both sides;
--   (b) a bank or card line (a voucher with a bank allocation): the bank line (the narration without FinCom's tag), the
--       bank / card ledger, the date and the amount, all known on both sides;
-- and the Tally book's Day Book copy of that date was read after the entry was last sent or refused. Everything else
-- (purchase bills, journals, card journals, payroll parts, an entry with no number or no party of its own, two twins, a
-- twin two entries point at, a near match, a stale copy) is only ever "possible": a person decides.
-- What 247 does (add-only; every writer of the register, 243's close and 244's claim are untouched):
--   0. two nullable columns: closed_twin_guid, closed_twin_book (the voucher in Tally a FinCom close rests on);
--   1. tally_post_register_dup_verdicts(firm, client): one SELECT, never writes: 'duplicate' (the rule above), 'possible',
--      'deleted' (its own voucher is in Tally's copy only as deleted, no twin: "Deleted in Tally after posting", NEVER
--      posted again by FinCom), 'in_tally' (its own voucher live in Tally by its FinCom id; never a cancelled or optional
--      one), 'twin_gone' (FinCom closed it, then its twin left Tally: reopened, "this entry is not in Tally");
--   2. tally_post_register_resolve(client): any member of the firm (the page calls it). First every FinCom close of the
--      client is checked again: its twin voucher deleted, cancelled or optional now -> reopened, with a history line
--      "Twin deleted in Tally — this entry is not in Tally". Then each 'duplicate' is closed ("Duplicate — already in Tally
--      as <type> <no> dated <date> …") and each 'in_tally' marked In Tally from the Day Book (migration 111's put, source
--      'daybook'). All kept in tally_post_register_history. A record a person reopened is never closed again by FinCom.
--   3. tally_post_register_resolve_all(): every client with an open or FinCom-closed record (service role; pg_cron every
--      10 minutes); one client's error is reported (a warning and the result's errors) and the run carries on.
--   4. a record closed as a duplicate is never queued, sent or released again (a trigger that refuses it, and
--      tally_post_register_release says so): a person reopens it first. Open records: as before. A close as superseded
--      (244's deleted-from-the-list entry, posted afresh by the line that claims it) is untouched.
-- Idempotent: columns and an index if missing, functions created or replaced, the trigger dropped and made again, the cron
-- job scheduled the house way. One transaction, lock_timeout 5 s (and in each function); SECURITY DEFINER with search_path
-- public, pg_temp; grants explicit.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.tally_post_register') is null then bad := bad || 'table public.tally_post_register is missing'::text; end if;
  if to_regclass('public.tally_post_register_history') is null then bad := bad || 'table public.tally_post_register_history is missing'::text; end if;
  if to_regclass('public.tally_vouchers') is null then bad := bad || 'table public.tally_vouchers is missing'::text; end if;
  if to_regclass('public.tally_post_jobs') is null then bad := bad || 'table public.tally_post_jobs is missing'::text; end if;
  if to_regclass('public.tally_period_days') is null then bad := bad || 'table public.tally_period_days is missing'::text; end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  if to_regprocedure('public.tally_post_register_book(uuid, text)') is null then bad := bad || 'migration 111 is not run (tally_post_register_book)'::text; end if;
  if to_regprocedure('public.tally_post_register_put(bigint, text, text, uuid, uuid, text, boolean, text, text, boolean, jsonb)') is null then bad := bad || 'migration 111 is not run (tally_post_register_put)'::text; end if;
  if to_regprocedure('public.tally_post_register_release(text, text)') is null then bad := bad || 'migration 111 is not run (tally_post_register_release)'::text; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_register' and column_name = 'closed_at') then
    bad := bad || 'migration 243 is not run (closed_at is missing)'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_register_resolve'
               and pg_get_function_identity_arguments(p.oid) <> 'p_client text') then
    bad := bad || 'another function named tally_post_register_resolve exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 247: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

alter table public.tally_post_register add column if not exists closed_twin_guid text;
alter table public.tally_post_register add column if not exists closed_twin_book uuid;
create index if not exists tally_post_register_dupkey on public.tally_post_register (firm_id, client_id, vch_date, amount) where state = 'in_tally';

-- ---------------------------------------------------------------- the entry's own data, from the voucher FinCom sent
-- a bank line, folded: the narration without FinCom's tag ("TDSDesk:<id>") and its bar
create or replace function public.tally_post_register_line_text(p_narr text) returns text language sql immutable set search_path = public, pg_temp as $fn$
  select nullif(btrim(regexp_replace(regexp_replace(lower(coalesce(p_narr, '')), 'tdsdesk:\S*|\|', ' ', 'g'), '\s+', ' ', 'g')), '')
$fn$;
revoke all on function public.tally_post_register_line_text(text) from public, anon, authenticated;
-- the text of the first <TAG>…</TAG> of a voucher's XML, its entities read
create or replace function public.tally_post_register_xml_tag(p_xml text, p_tag text) returns text language sql immutable set search_path = public, pg_temp as $fn$
  select nullif(btrim(replace(replace(replace(replace(replace(substring(coalesce(p_xml, '') from '<' || p_tag || '>([^<]*)</' || p_tag || '>'),
         '&lt;', '<'), '&gt;', '>'), '&quot;', '"'), '&apos;', ''''), '&amp;', '&')), '')
$fn$;
revoke all on function public.tally_post_register_xml_tag(text, text) from public, anon, authenticated;
-- the bank / card ledger of a voucher's XML: the ledger line that carries a bank allocation (null when none or two)
create or replace function public.tally_post_register_xml_bank(p_xml text) returns text language sql immutable set search_path = public, pg_temp as $fn$
  select case when count(*) = 1 then min(tally_post_register_xml_tag(part, 'LEDGERNAME')) end
    from regexp_split_to_table(coalesce(p_xml, ''), '<ALLLEDGERENTRIES\.LIST>|<LEDGERENTRIES\.LIST>') as part
   where part like '%<BANKALLOCATIONS.LIST>%'
$fn$;
revoke all on function public.tally_post_register_xml_bank(text) from public, anon, authenticated;
-- a voucher live in Tally: there, not deleted, not cancelled, not optional
create or replace function public.tally_post_register_vlive(v public.tally_vouchers) returns boolean language sql immutable set search_path = public, pg_temp as $fn$
  select v.guid is not null and v.deleted_at is null and not coalesce(v.cancelled, false) and not coalesce(v.optional, false)
$fn$;
revoke all on function public.tally_post_register_vlive(public.tally_vouchers) from public, anon, authenticated;

-- ---------------------------------------------------------------- what FinCom can prove of each record of a client (never writes)
create or replace function public.tally_post_register_dup_verdicts(p_firm uuid, p_client text)
returns table (register_id bigint, fincom_id text, verdict text, n integer, match_fincom_id text, vch_type text, vch_no text, vch_date date, guid text,
               deleted_vno text, deleted_at timestamptz, own_ledger text, twin_ledger text, twin_book uuid, why text)
language sql stable security definer set search_path = public, pg_temp as $fn$
  with g as (
    select r.*, coalesce(r.book_id, tally_post_register_book(r.firm_id, r.company)) as bk,
           exists (select 1 from tally_post_register_history h where h.register_id = r.id and h.source = 'fincom' and h.note like 'reopened by FinCom:%') as twin_gone
      from tally_post_register r
     where r.firm_id = p_firm and r.client_id = p_client and r.closed_at is null and r.state in ('needs_review', 'refused')
  ), mine as (
    -- the voucher FinCom sent for it (its posting's payload): the party, the number, the bank ledger and the bank line
    select g.id, pv.xml,
           tally_post_register_xml_tag(pv.xml, 'PARTYLEDGERNAME') as party,
           coalesce(tally_post_register_xml_tag(pv.xml, 'VOUCHERNUMBER'), nullif(btrim(g.vch_no), '')) as no,
           tally_post_register_xml_bank(pv.xml) as bank,
           tally_post_register_line_text(tally_post_register_xml_tag(pv.xml, 'NARRATION')) as line
      from g left join lateral (
        select v->>'xml' as xml from tally_post_jobs j,
               jsonb_array_elements(case when jsonb_typeof(j.payload->'vouchers') = 'array' then j.payload->'vouchers' else '[]'::jsonb end) v
         where j.id = g.job_id and v->>'id' in (coalesce(g.entry_id, g.fincom_id), g.fincom_id) limit 1) pv on true
  ), own as (
    -- the record's own voucher in FinCom's copy of Tally: live first, else the newest deleted
    select g.id, ov.guid, ov.vno, ov.party, ov.deleted_at, coalesce(tally_post_register_vlive(ov), false) as live
      from g left join lateral (
        select tv.* from tally_vouchers tv where tv.book_id = g.bk and tv.fincom_id in (g.fincom_id, coalesce(g.entry_id, g.fincom_id))
         order by tally_post_register_vlive(tv) desc, tv.deleted_at desc nulls last limit 1) ov on true
  ), fresh as (
    -- the Day Book copy of the entry's date was read after it was last sent or refused
    select g.id, exists (select 1 from tally_period_days p where p.book_id = g.bk and p.day = g.vch_date
                          and greatest(p.done_at, p.counted_at, p.upload_at) > greatest(g.sent_at, g.queued_at, g.settled_at, g.changed_at)) as ok
      from g
  ), cand as (
    -- every other record of the client in Tally, alike, with its live voucher: exact (same date and amount) or near
    select g.id as gid, c.fincom_id as cfid, cv.guid as cguid, coalesce(nullif(cv.vno, ''), c.vch_no) as cno, c.vch_type as ctype, c.vch_date as cdate,
           nullif(btrim(cv.party), '') as cledger, (c.vch_date = g.vch_date and c.amount = g.amount) as exact,
           case
             -- (a) a sales invoice: number, party, date, amount, all known on both sides
             when g.kind = 'sales' then m.no is not null and m.party is not null and nullif(btrim(cv.vno), '') is not null and nullif(btrim(cv.party), '') is not null
                                        and lower(btrim(cv.vno)) = lower(m.no) and lower(btrim(cv.party)) = lower(m.party)
             -- (b) a bank or card line: the bank line and the bank / card ledger, known on both sides (a voucher posted to a
             -- bank ledger names it as its party in Tally's Day Book)
             when g.kind = 'bank' then m.bank is not null and m.line is not null and nullif(btrim(cv.party), '') is not null
                                       and lower(btrim(cv.party)) = lower(m.bank) and tally_post_register_line_text(cv.narration) = m.line
             else false end as proven
      from g join own on own.id = g.id join mine m on m.id = g.id
      join tally_post_register c on c.firm_id = g.firm_id and c.client_id = g.client_id and c.state = 'in_tally' and c.closed_at is null and c.id <> g.id
                                and c.kind is not distinct from g.kind and lower(btrim(c.vch_type)) = lower(btrim(g.vch_type))
                                and coalesce(c.book_id, tally_post_register_book(c.firm_id, c.company)) = g.bk
                                and c.vch_date between g.vch_date - 3 and g.vch_date + 3 and abs(c.amount - g.amount) <= 1
                                and (c.vch_date = g.vch_date or c.amount = g.amount)
      join lateral (select tv.* from tally_vouchers tv where tv.book_id = g.bk and tv.fincom_id in (c.fincom_id, coalesce(c.entry_id, c.fincom_id))
                      and tally_post_register_vlive(tv) limit 1) cv on true
     where not own.live and g.vch_date is not null and g.amount is not null
       -- a twin is not one when what is known of both says it is another entry: another bank line, another invoice number
       and (g.kind is distinct from 'bank' or m.line is null or tally_post_register_line_text(cv.narration) is null or m.line = tally_post_register_line_text(cv.narration))
       and (g.kind = 'bank' or m.no is null or nullif(btrim(c.vch_no), '') is null or lower(m.no) = lower(btrim(c.vch_no)))
  ), agg as (
    select gid, count(*) filter (where exact) as n_exact, count(*) as n_all, bool_and(proven) filter (where exact) as proven,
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
         case when own.live then 'in_tally'
              when a.n_exact = 1 and coalesce(s.k, 0) = 1 and a.proven and fr.ok then 'duplicate'
              when a.gid is not null then 'possible'
              when g.twin_gone then 'twin_gone'
              when own.guid is not null and own.deleted_at is not null then 'deleted' end as verdict,
         coalesce(a.n_all, 0)::int as n,
         case when a.n_exact = 1 then a.cfid end as match_fincom_id,
         case when own.live then g.vch_type else coalesce(a.ctype, a.any_type) end as vch_type,
         case when own.live then own.vno else coalesce(a.cno, a.any_no) end as vch_no,
         case when own.live then g.vch_date else coalesce(a.cdate, a.any_date) end as vch_date,
         case when own.live then own.guid else a.cguid end as guid,
         case when not own.live and own.deleted_at is not null then own.vno end as deleted_vno,
         case when not own.live then own.deleted_at end as deleted_at,
         case when g.kind = 'bank' then m.bank else m.party end as own_ledger, a.cledger as twin_ledger, g.bk as twin_book,
         case when a.gid is null then null
              when a.n_exact = 0 then 'near'
              when a.n_exact > 1 or coalesce(s.k, 0) > 1 then 'many'
              when g.kind = 'bank' and m.bank is not null and a.cledger is not null and lower(m.bank) <> lower(a.cledger) then 'other_ledger'
              when not coalesce(a.proven, false) then 'not_proven'
              when not fr.ok then 'stale' end as why
    from g join own on own.id = g.id join mine m on m.id = g.id join fresh fr on fr.id = g.id
         left join agg a on a.gid = g.id left join shared s on s.cguid = a.cguid
   where own.live or a.gid is not null or g.twin_gone or (own.guid is not null and own.deleted_at is not null)
$fn$;
revoke all on function public.tally_post_register_dup_verdicts(uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------- the writes (internal)
-- FinCom's own closes checked again, then what is proven closed and what Tally has marked: {closed, settled, reopened, items}
create or replace function public.tally_post_register_resolve_for(p_firm uuid, p_client text, p_by uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $fn$
declare v record; g tally_post_register%rowtype; n_c int := 0; n_s int := 0; n_r int := 0; items jsonb := '[]'::jsonb; note text;
begin
  -- 1. a FinCom close whose twin is no longer live in Tally (deleted, cancelled, optional): this entry is not in Tally
  for g in select r.* from tally_post_register r
            where r.firm_id = p_firm and r.client_id = p_client and r.closed_at is not null and r.closed_as = 'duplicate'
              and r.closed_twin_guid is not null and r.closed_note like 'Duplicate — already in Tally%'
              and not exists (select 1 from tally_vouchers tv where tv.book_id = r.closed_twin_book and tv.guid = r.closed_twin_guid and tally_post_register_vlive(tv))
            for update loop
    update tally_post_register set closed_at = null, closed_as = null, closed_note = null, closed_twin_guid = null, closed_twin_book = null where id = g.id;
    insert into tally_post_register_history (register_id, firm_id, fincom_id, by_user, source, from_state, to_state, job_id, master_id, id_inferred, words, note)
      values (g.id, g.firm_id, g.fincom_id, p_by, 'fincom', g.state, g.state, g.job_id, g.master_id, g.id_inferred, g.tally_words,
              left('reopened by FinCom: Twin deleted in Tally — this entry is not in Tally (it was closed as: ' || coalesce(g.closed_note, '') || ')', 500));
    n_r := n_r + 1;
  end loop;
  -- 2. the verdicts
  for v in select * from tally_post_register_dup_verdicts(p_firm, p_client) order by register_id loop
    -- a record a person reopened after a close is never closed again by FinCom: it is shown as a possible duplicate
    if v.verdict = 'duplicate' and exists (select 1 from tally_post_register_history h where h.register_id = v.register_id and h.source = 'person' and h.note like 'reopened%') then
      v.verdict := 'possible'; v.why := 'reopened';
    end if;
    if v.verdict in ('possible', 'deleted', 'twin_gone') then
      items := items || jsonb_build_array(jsonb_build_object('fincom_id', v.fincom_id, 'verdict', v.verdict, 'n', v.n, 'vch_type', v.vch_type, 'vch_no', v.vch_no,
                 'vch_date', v.vch_date, 'deleted_vno', v.deleted_vno, 'deleted_at', v.deleted_at, 'own_ledger', v.own_ledger, 'twin_ledger', v.twin_ledger, 'why', v.why));
      continue;
    end if;
    -- under the row's lock, still open and still as it was judged (a person or a posting may have changed it since)
    select * into g from tally_post_register r where r.id = v.register_id for update;
    continue when not found or g.closed_at is not null or g.state not in ('needs_review', 'refused');
    if v.verdict = 'duplicate' then
      note := left('Duplicate — already in Tally as ' || coalesce(nullif(btrim(v.vch_type), ''), 'voucher') || ' ' || coalesce(nullif(btrim(v.vch_no), ''), '(no number)')
              || ' dated ' || to_char(v.vch_date, 'DD-Mon-YYYY') || '. Closed by FinCom: the same ' || case when g.kind = 'sales' then 'invoice number, party' else 'bank line, bank ledger' end
              || ', date and amount, posted as FinCom entry ' || v.match_fincom_id || ' and live in Tally; nothing was sent to Tally.', 400);
      update tally_post_register set closed_at = now(), closed_as = 'duplicate', closed_note = note, closed_twin_guid = v.guid, closed_twin_book = v.twin_book where id = g.id;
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
  return jsonb_build_object('ok', true, 'closed', n_c, 'settled', n_s, 'reopened', n_r, 'items', items);
end $fn$;
revoke all on function public.tally_post_register_resolve_for(uuid, text, uuid) from public, anon, authenticated;

-- the page (any member of the firm): one client's records
create or replace function public.tally_post_register_resolve(p_client text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $fn$
declare f uuid := my_firm();
begin
  if f is null or not exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = f and coalesce(m.active, true)) then
    raise exception 'only a member of the firm can read its posting register' using errcode = '42501'; end if;
  if coalesce(btrim(p_client), '') = '' then raise exception 'give the client'; end if;
  return tally_post_register_resolve_for(f, p_client, auth.uid());
end $fn$;
comment on function public.tally_post_register_resolve(text) is 'tally post register: close proven duplicates, reopen closes whose twin left Tally, settle what Tally has (migration 247)';
revoke all on function public.tally_post_register_resolve(text) from public, anon;
grant execute on function public.tally_post_register_resolve(text) to authenticated;

-- every client with an open record or a FinCom close (service role; pg_cron): one client's error never stops the run
create or replace function public.tally_post_register_resolve_all()
returns jsonb language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $fn$
declare x record; r jsonb; n_c int := 0; n_s int := 0; n_r int := 0; k int := 0; errs jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  for x in select distinct r0.firm_id, r0.client_id from tally_post_register r0
            where r0.client_id is not null and ((r0.closed_at is null and r0.state in ('needs_review', 'refused')) or r0.closed_twin_guid is not null) loop
    begin
      r := tally_post_register_resolve_for(x.firm_id, x.client_id, null); k := k + 1;
      n_c := n_c + coalesce((r->>'closed')::int, 0); n_s := n_s + coalesce((r->>'settled')::int, 0); n_r := n_r + coalesce((r->>'reopened')::int, 0);
    exception when others then
      raise warning 'tally_post_register_resolve_all: client % of firm %: % (%)', x.client_id, x.firm_id, sqlerrm, sqlstate;
      errs := errs || jsonb_build_array(jsonb_build_object('firm', x.firm_id, 'client', x.client_id, 'error', left(sqlerrm, 300), 'code', sqlstate));
    end;
  end loop;
  return jsonb_build_object('ok', true, 'clients', k, 'closed', n_c, 'settled', n_s, 'reopened', n_r, 'errors', errs);
end $fn$;
revoke all on function public.tally_post_register_resolve_all() from public, anon, authenticated;
grant execute on function public.tally_post_register_resolve_all() to service_role;

-- ---------------------------------------------------------------- a record closed as a duplicate is never posted again
-- (review M2) queued, sent or released again would end the close by itself (243's unclose): it is refused instead; a
-- person reopens it first. Named to run before 243's unclose (triggers of one event run in name order). Open records, a
-- close as superseded (244) and a record found in Tally (state in_tally): as before.
create or replace function public.tally_post_register_closed_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if old.closed_at is not null and old.closed_as = 'duplicate' and new.closed_at is not distinct from old.closed_at
     and new.state is distinct from old.state and new.state in ('queued', 'sent', 'released') then
    raise exception 'Not sent: % was closed as a duplicate (%). Reopen it first if it is not in Tally.', coalesce(old.entry_id, old.fincom_id), left(coalesce(old.closed_note, ''), 160)
      using errcode = 'P0001';
  end if;
  return new;
end $fn$;
revoke all on function public.tally_post_register_closed_guard() from public, anon, authenticated;
drop trigger if exists tally_post_register_aclosed_guard on public.tally_post_register;
create trigger tally_post_register_aclosed_guard before update of state on public.tally_post_register
  for each row execute function public.tally_post_register_closed_guard();

-- 111's Not in Tally, the same, with a record closed as a duplicate refused in words (the trigger above would refuse it
-- only once the bridge answered)
create or replace function public.tally_post_register_release(p_fincom_id text, p_why text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare f uuid := my_firm(); g tally_post_register%rowtype; r jsonb;
begin
  if f is null or not can_write() then raise exception 'only a member of the firm who may post can release an entry' using errcode = '42501'; end if;
  if btrim(coalesce(p_why, '')) = '' then raise exception 'say why: what you saw in Tally (kept with the entry)'; end if;
  select * into g from tally_post_register where firm_id = f and (fincom_id = p_fincom_id or entry_id = p_fincom_id) order by (fincom_id = p_fincom_id) desc limit 1;
  if not found or g.job_id is null then raise exception 'this entry is not in your firm''s posting register'; end if;
  if g.closed_at is not null and g.closed_as = 'duplicate' then
    return jsonb_build_object('ok', false, 'state', g.state, 'closed', true, 'error', 'This entry was closed as a duplicate (' || left(coalesce(g.closed_note, ''), 160) || '). Reopen it first if it is not in Tally.'); end if;
  if g.state in ('queued', 'sent') then return jsonb_build_object('ok', false, 'state', g.state, 'error', 'This entry is still being sent to Tally; wait for it to finish.'); end if;
  if g.state = 'released' then return jsonb_build_object('ok', true, 'state', g.state, 'already', true); end if;
  if exists (select 1 from tally_post_checks k where k.job_id = g.job_id and k.state = 'confirmed' and tally_post_id_match(k.entry_id, k.entry_id, coalesce(g.entry_id, g.fincom_id))) then
    r := tally_post_id_release_owner(g.job_id, coalesce(g.entry_id, g.fincom_id), p_why);
  else
    r := tally_post_settle_ask(g.job_id, coalesce(g.entry_id, g.fincom_id), p_why) || jsonb_build_object('asked', true);
  end if;
  select * into g from tally_post_register where id = g.id;
  return coalesce(r, '{}'::jsonb) || jsonb_build_object('state', g.state);
end $fn$;
revoke all on function public.tally_post_register_release(text, text) from public, anon;
grant execute on function public.tally_post_register_release(text, text) to authenticated;

-- every 10 minutes (the house way: pg_cron's own functions; a job of that name with another command stops it)
do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice 'migration 247: pg_cron is not here: tally_post_register_resolve_all is not scheduled';
  elsif to_regclass('cron.job') is not null and exists (select 1 from cron.job c where c.jobname = 'tally-post-register-resolve' and c.command <> 'select public.tally_post_register_resolve_all()') then
    raise exception 'migration 247: a job named tally-post-register-resolve with another command is there. Nothing was changed.';
  else
    perform cron.schedule('tally-post-register-resolve', '4-59/10 * * * *', 'select public.tally_post_register_resolve_all()');
  end if;
end $cron$;

commit;
