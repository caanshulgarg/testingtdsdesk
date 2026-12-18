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
--   0. three nullable columns: closed_twin_guid, closed_twin_book (the voucher in Tally a FinCom close rests on), wait_person;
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
--   4. a record closed as a duplicate is never queued, sent or released again: a system writer (the cron's requeue, 201's
--      register pass, apply_row, the queue) leaves that one row as it is and carries on (the trigger returns null for it);
--      the RPCs a person calls (release, copy_resend, person_resend, copy_resend_many) say so in words (copy_resend_many
--      skips the closed ones and goes on). 200's hand-back and 202's recheck never take a closed record, nor one FinCom
--      reopened (wait_person: it waits for a person's Post again). Open records: as before. A close as superseded (244's
--      deleted-from-the-list entry, posted afresh by the line that claims it) is untouched.
--   5. (second review) FinCom closes only once the entry's posting has finished; reopens its own close only on positive
--      evidence (the twin's row deleted, cancelled or optional, the Day Book copy of its date read after the close), and
--      never closes that record again; a bank line whose earlier send went to another bank ledger ("re-addressed") is
--      never proven, only "possible", both ledgers named.
--   6. (the 243 hole) a person's whole Retry of a failed or cancelled posting (201's tally_post_enqueue_core, written again
--      with only lines marked (247) changed) leaves out the entries closed as a duplicate: resend_only names the others
--      (the bridge sends those alone) and the return says which were left out ("N entries closed as duplicates were left
--      out"); every entry closed: refused, "Every entry of this posting was closed as a duplicate — nothing to send.".
--      No entry closed: as before (resend_only null). Run only over 201's own function (the guard checks its md5).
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
  if to_regclass('public.tally_post_ids') is null then bad := bad || 'table public.tally_post_ids is missing'::text; end if;
  if to_regprocedure('public.tally_post_resend_owed(uuid, uuid)') is null then bad := bad || 'migration 200 is not run (tally_post_resend_owed)'::text; end if;
  if to_regprocedure('public.tally_post_recheck_enroll()') is null or to_regprocedure('public.tally_post_recheck_any()') is null then bad := bad || 'migration 202 is not run (tally_post_recheck_enroll, _any)'::text; end if;
  if to_regprocedure('public.tally_post_copy_resend(uuid, text)') is null then bad := bad || 'migration 219 is not run (tally_post_copy_resend)'::text; end if;
  if to_regprocedure('public.tally_post_copy_resend_many(uuid, text[])') is null then bad := bad || 'migration 223 is not run (tally_post_copy_resend_many)'::text; end if;
  if to_regprocedure('public.tally_post_person_resend(uuid, text, boolean)') is null then bad := bad || 'migration 229 is not run (tally_post_person_resend)'::text; end if;
  if to_regprocedure('public.tally_fincom_id(jsonb)') is null then bad := bad || 'function public.tally_fincom_id(jsonb) is missing'::text; end if;
  -- the 243 hole: 247 writes 201's tally_post_enqueue_core again; only over 201's own (or 247's, run a second time)
  if to_regprocedure('public.tally_post_enqueue_core(uuid, text, jsonb, uuid, text)') is null then bad := bad || 'migration 201 is not run (tally_post_enqueue_core)'::text;
  elsif (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.tally_post_enqueue_core(uuid, text, jsonb, uuid, text)'))
        not in ('86c94cbc72a34ac2315139a17bce7a07', '87c2a0fa14863e5b8d14c676e89480f9') then
    bad := bad || 'tally_post_enqueue_core is not migration 201''s (a later change to it: 247 would undo it)'::text; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_register' and column_name = 'closed_at') then
    bad := bad || 'migration 243 is not run (closed_at is missing)'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_register_resolve'
               and pg_get_function_identity_arguments(p.oid) <> 'p_client text') then
    bad := bad || 'another function named tally_post_register_resolve exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 247: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

alter table public.tally_post_register add column if not exists closed_twin_guid text;
alter table public.tally_post_register add column if not exists closed_twin_book uuid;
-- (second review, M-2) a record FinCom reopened (its twin left Tally) waits for a person's Post again: never rechecked,
-- handed back or closed again by FinCom; cleared by its next change of state (a person's Post again)
alter table public.tally_post_register add column if not exists wait_person boolean;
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
               deleted_vno text, deleted_at timestamptz, own_ledger text, twin_ledger text, twin_book uuid, why text, first_ledger text)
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
           tally_post_register_line_text(tally_post_register_xml_tag(pv.xml, 'NARRATION')) as line,
           -- (second review) the bank of an EARLIER send of this entry (another posting that carried its FinCom id)
           (select tally_post_register_xml_bank(v2->>'xml') from tally_post_ids i2 join tally_post_jobs j2 on j2.id = i2.job_id,
                   jsonb_array_elements(case when jsonb_typeof(j2.payload->'vouchers') = 'array' then j2.payload->'vouchers' else '[]'::jsonb end) v2
             where i2.firm_id = g.firm_id and i2.fincom_id = g.fincom_id and i2.job_id is distinct from g.job_id
               and v2->>'id' in (coalesce(nullif(i2.entry_id, ''), i2.fincom_id), i2.fincom_id) and tally_post_register_xml_bank(v2->>'xml') is not null
             order by j2.created_at limit 1) as first_bank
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
  ), rd as (
    -- (second review) a bank line whose bank was re-addressed: an earlier send (another posting, or the copy Tally had and
    -- lost) went to another bank ledger than the latest. Never proven: the person decides
    select g.id, case when g.kind = 'bank' and m.bank is not null then
             (select x from (values (m.first_bank), (case when own.guid is not null and not own.live then nullif(btrim(own.party), '') end)) e(x)
               where x is not null and lower(x) <> lower(m.bank) limit 1) end as first
      from g join own on own.id = g.id join mine m on m.id = g.id
  )
  select g.id as register_id, g.fincom_id,
         case when own.live then 'in_tally'
              when a.n_exact = 1 and coalesce(s.k, 0) = 1 and a.proven and fr.ok and rd.first is null then 'duplicate'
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
              when rd.first is not null then 'readdressed'
              when g.kind = 'bank' and m.bank is not null and a.cledger is not null and lower(m.bank) <> lower(a.cledger) then 'other_ledger'
              when not coalesce(a.proven, false) then 'not_proven'
              when not fr.ok then 'stale' end as why,
         rd.first as first_ledger
    from g join own on own.id = g.id join mine m on m.id = g.id join fresh fr on fr.id = g.id join rd on rd.id = g.id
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
  -- 1. a FinCom close whose twin Tally no longer has, on positive evidence only (second review, M-3): the twin's row is
  -- there and deleted, cancelled or optional, and the Day Book copy of its date was read after the close (a row missing
  -- from the copy proves nothing). Reopened to wait for a person (wait_person): this entry is not in Tally
  for g in select r.* from tally_post_register r
            where r.firm_id = p_firm and r.client_id = p_client and r.closed_at is not null and r.closed_as = 'duplicate'
              and r.closed_twin_guid is not null and r.closed_note like 'Duplicate — already in Tally%'
              and exists (select 1 from tally_vouchers tv where tv.book_id = r.closed_twin_book and tv.guid = r.closed_twin_guid
                            and (tv.deleted_at is not null or coalesce(tv.cancelled, false) or coalesce(tv.optional, false))
                            and exists (select 1 from tally_period_days p where p.book_id = tv.book_id and p.day = tv.day
                                          and greatest(p.done_at, p.counted_at, p.upload_at) > r.closed_at))
            for update loop
    update tally_post_register set closed_at = null, closed_as = null, closed_note = null, closed_twin_guid = null, closed_twin_book = null, wait_person = true where id = g.id;
    insert into tally_post_register_history (register_id, firm_id, fincom_id, by_user, source, from_state, to_state, job_id, master_id, id_inferred, words, note)
      values (g.id, g.firm_id, g.fincom_id, p_by, 'fincom', g.state, g.state, g.job_id, g.master_id, g.id_inferred, g.tally_words,
              left('reopened by FinCom: Twin deleted in Tally — this entry is not in Tally (it was closed as: ' || coalesce(g.closed_note, '') || ')', 500));
    n_r := n_r + 1;
  end loop;
  -- 2. the verdicts
  for v in select * from tally_post_register_dup_verdicts(p_firm, p_client) order by register_id loop
    -- a record a person reopened after a close, or FinCom reopened (its twin left Tally), or one waiting for a person, is
    -- never closed again by FinCom: it is shown as a possible duplicate
    if v.verdict = 'duplicate' and (exists (select 1 from tally_post_register_history h where h.register_id = v.register_id
                                              and ((h.source = 'person' and h.note like 'reopened%') or (h.source = 'fincom' and h.note like 'reopened by FinCom:%')))
                                    or exists (select 1 from tally_post_register w where w.id = v.register_id and coalesce(w.wait_person, false))) then
      v.verdict := 'possible'; v.why := 'reopened';
    end if;
    -- (second review, H-1 c; check F1) closed by FinCom only once its posting is done: never while it is waiting, taken or
    -- running, and never in a failed or cancelled posting (a person's whole Retry of it sends every voucher again): those
    -- are shown as possible only
    if v.verdict = 'duplicate' and not exists (select 1 from tally_post_register w join tally_post_jobs lj on lj.id = w.job_id where w.id = v.register_id and lj.status = 'done') then
      v.verdict := 'possible'; v.why := 'posting_not_done';
    end if;
    if v.verdict in ('possible', 'deleted', 'twin_gone') then
      items := items || jsonb_build_array(jsonb_build_object('fincom_id', v.fincom_id, 'verdict', v.verdict, 'n', v.n, 'vch_type', v.vch_type, 'vch_no', v.vch_no,
                 'vch_date', v.vch_date, 'deleted_vno', v.deleted_vno, 'deleted_at', v.deleted_at, 'own_ledger', v.own_ledger, 'twin_ledger', v.twin_ledger, 'why', v.why,
                 'first_ledger', v.first_ledger));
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
            where r0.client_id is not null and ((r0.closed_at is null and r0.state in ('needs_review', 'refused')) or (r0.closed_at is not null and r0.closed_twin_guid is not null)) loop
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
-- (second review, H-1/H-2) every system writer of the register (the cron's requeue across all firms, 201's register pass of
-- a big posting, apply_row, the queue) may touch a record FinCom or a person closed as a duplicate: that one row is left as
-- it is (return null), silently, so the statement carries on for every other row. The worded refusal is in the RPCs a
-- person calls (release, copy_resend, person_resend, copy_resend_many). Also: any change of state ends wait_person (a
-- person's Post again); a reopen (by anyone) or a change of state clears the twin columns, so resolve_all stops visiting.
-- Named to run before 243's unclose (triggers of one event run in name order). Open records: as before.
create or replace function public.tally_post_register_closed_guard()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if old.closed_at is not null and old.closed_as = 'duplicate' and new.closed_at is not distinct from old.closed_at
     and new.state is distinct from old.state and new.state in ('queued', 'sent', 'released') then
    return null;
  end if;
  if new.state is distinct from old.state then
    new.wait_person := null; new.closed_twin_guid := null; new.closed_twin_book := null;
  end if;
  if new.closed_at is null and old.closed_at is not null then
    new.closed_twin_guid := null; new.closed_twin_book := null;
  end if;
  return new;
end $fn$;
revoke all on function public.tally_post_register_closed_guard() from public, anon, authenticated;
drop trigger if exists tally_post_register_aclosed_guard on public.tally_post_register;
create trigger tally_post_register_aclosed_guard before update on public.tally_post_register
  for each row execute function public.tally_post_register_closed_guard();

-- (second review, M-2) a record closed, or waiting for a person: its open recheck (202) is ended, said as the person's
create or replace function public.tally_post_register_closed_rechecks()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $fn$
begin
  if (new.closed_at is not null and old.closed_at is null) or (coalesce(new.wait_person, false) and not coalesce(old.wait_person, false)) then
    update tally_post_rechecks x set state = 'person', words = left(case when new.closed_at is not null then 'Closed in FinCom: not rechecked' else 'Reopened by FinCom (its twin left Tally): waits for a person''s Post again' end, 500)
     where x.firm_id = new.firm_id and x.fincom_id = new.fincom_id and x.state = 'open';
  end if;
  return null;
end $fn$;
revoke all on function public.tally_post_register_closed_rechecks() from public, anon, authenticated;
drop trigger if exists tally_post_register_zclosed_rechecks on public.tally_post_register;
do $t$ begin
  if to_regclass('public.tally_post_rechecks') is not null then
    create trigger tally_post_register_zclosed_rechecks after update of closed_at, wait_person on public.tally_post_register
      for each row execute function public.tally_post_register_closed_rechecks();
  end if;
end $t$;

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

-- ---------------------------------------------------------------- 200, 202, 219, 223, 229: closed records left alone
-- (second review, M-2 and H-1 b) the functions below are the originals, each with one change marked (247), the same
-- signature and grants; open records: exactly as before (tests/run_migration247_chain.py diffs each against its original):
--   200 tally_post_resend_owed: a closed record, or one waiting for a person, is never handed back;
--   202 tally_post_recheck_enroll / _any: a closed record, or one waiting for a person, is never rechecked;
--   219 tally_post_copy_resend, 229 tally_post_person_resend: a closed duplicate is refused in words;
--   223 tally_post_copy_resend_many: a closed duplicate is skipped and said; the others go on.
-- (as migration 200, one change marked (247))
create or replace function public.tally_post_resend_owed(p_firm uuid, p_job uuid)
returns table (job_id uuid, entry_id text, fincom_id text, check_id bigint, checked_bridge text, checked_device uuid)
language sql stable security definer set search_path = public, pg_temp as $function$
  select distinct on (k.job_id, k.entry_id) k.job_id, k.entry_id, i.fincom_id, k.id, k.checked_bridge, k.checked_device
    from tally_post_checks k
    join tally_post_jobs j on j.id = k.job_id
    -- (its id by key: by the entry id, else the FinCom id of an entry with none; an OR here read the posting's ids for each)
    cross join lateral (select i1.fincom_id, i1.released_at, i1.live from tally_post_ids i1 where i1.job_id = k.job_id and i1.entry_id = k.entry_id
                        union all
                        select i2.fincom_id, i2.released_at, i2.live from tally_post_ids i2 where i2.job_id = k.job_id and i2.fincom_id = k.entry_id and coalesce(i2.entry_id, '') = ''
                        limit 1) i
   where k.state = 'confirmed' and k.resent is not true and k.firm_id = p_firm and j.firm_id = p_firm and (p_job is null or k.job_id = p_job)
     and j.status <> 'cancelled'
     and (k.confirmed_by = '00000000-0000-0000-0000-000000000200'::uuid or (jsonb_typeof(j.resend_only) = 'array' and j.resend_only ? k.entry_id))
     and (j.taken_at is null or k.confirmed_at is null or j.taken_at < k.confirmed_at)
     and i.released_at is not null and not i.live
     -- (247) never one whose record is closed in FinCom, or reopened by FinCom and waiting for a person's Post again
     and not exists (select 1 from tally_post_register rg where rg.firm_id = p_firm and rg.fincom_id = i.fincom_id and (rg.closed_at is not null or coalesce(rg.wait_person, false)))
   order by k.job_id, k.entry_id, k.id desc
$function$;
revoke all on function public.tally_post_resend_owed(uuid, uuid) from public, anon, authenticated;
grant execute on function public.tally_post_resend_owed(uuid, uuid) to service_role;

-- (as migration 202, one change marked (247))
create or replace function public.tally_post_recheck_enroll()
returns integer language sql security definer set search_path = public, pg_temp as $function$
  with n as (
    insert into tally_post_rechecks as rc (job_id, fincom_id, firm_id, entry_id, since, next_at)
    select r.job_id, r.fincom_id, r.firm_id, r.entry_id, r.changed_at, now()
      from tally_post_register r
     where r.state = 'needs_review' and r.changed_at > now() - interval '1 day' and r.job_id is not null and r.closed_at is null and not coalesce(r.wait_person, false)
       and exists (select 1 from tally_post_ids i where i.job_id = r.job_id and i.fincom_id = r.fincom_id)
       and not exists (select 1 from tally_post_rechecks x where x.job_id = r.job_id and x.fincom_id = r.fincom_id and x.since >= r.changed_at)
    on conflict (job_id, fincom_id) do update set since = excluded.since, tries = 0, next_at = now(), state = 'open', words = null
      where rc.since < excluded.since
    returning 1)
  select count(*)::int from n
$function$;
revoke all on function public.tally_post_recheck_enroll() from public, anon, authenticated;
grant execute on function public.tally_post_recheck_enroll() to service_role;

-- (as migration 202, one change marked (247))
create or replace function public.tally_post_recheck_any()
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select exists (select 1 from tally_post_rechecks x where x.state = 'open' and x.next_at <= now())
      or exists (select 1 from tally_post_register r where r.state = 'needs_review' and r.changed_at > now() - interval '1 day' and r.job_id is not null and r.closed_at is null and not coalesce(r.wait_person, false)
                  and not exists (select 1 from tally_post_rechecks x where x.job_id = r.job_id and x.fincom_id = r.fincom_id and x.since >= r.changed_at))
$function$;
revoke all on function public.tally_post_recheck_any() from public, anon, authenticated;
grant execute on function public.tally_post_recheck_any() to service_role;

-- (as migration 219, one change marked (247))
create or replace function public.tally_post_copy_resend(p_job uuid, p_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; v jsonb; eid text; fid text; bk uuid; n_all int; n_del int; n_opt int;
  r record; st text; why text; held text; acc timestamptz; last_send timestamptz; max_del timestamptz; rep timestamptz; fresh boolean;
  unsure constant text := 'FinCom''s copy of Tally is not up to date for this company, so it cannot tell whether this entry is still in Tally. Nothing was sent.';
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can post this again' using errcode = '42501'; end if;
  -- enqueue_core's lock for the firm and client first (184's order), then the posting's row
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
  -- (247) a record closed as a duplicate in FinCom is never posted again from here: a person reopens it first
  if exists (select 1 from tally_post_register cr where cr.firm_id = f and cr.fincom_id = fid and cr.closed_at is not null and cr.closed_as = 'duplicate') then
    return jsonb_build_object('ok', false, 'state', 'closed', 'job', p_job, 'id', eid, 'error', 'This entry was closed as a duplicate in FinCom, so it was not sent. Reopen it first if it is not in Tally.');
  end if;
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
  -- a live regular voucher in any book of the client's company of that name: there
  select vv.vtype, vv.vno, vv.day into r from tally_vouchers vv join tally_companies t on t.book_id = vv.book_id
   where t.firm_id = f and t.client_id = j.client_id and lower(tally_nm(t.company)) = lower(tally_nm(j.company))
     and vv.fincom_id = fid and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)
   order by vv.day desc, vv.vno limit 1;
  if found then
    return jsonb_build_object('ok', false, 'state', 'there', 'job', p_job, 'id', eid, 'vtype', r.vtype, 'vno', r.vno, 'day', r.day,
      'error', 'FinCom''s copy of Tally has it as a regular entry; nothing was sent.');
  end if;
  -- the linked book decides the rest
  select l.book_id into bk from tally_links l where l.firm_id = f and l.client_id = j.client_id and l.state = 'linked'
     and lower(tally_nm(l.company_name)) = lower(tally_nm(j.company)) order by l.linked_at desc nulls last, l.book_id limit 1;
  if bk is null then
    return jsonb_build_object('ok', false, 'state', 'none', 'job', p_job, 'id', eid, 'error', 'This company is not linked to a Tally company in FinCom, so FinCom''s copy cannot tell. Nothing was sent.');
  end if;
  select count(*), count(*) filter (where vv.deleted_at is not null),
         count(*) filter (where vv.deleted_at is null and coalesce(vv.optional, false) and not coalesce(vv.cancelled, false)), max(vv.deleted_at)
    into n_all, n_del, n_opt, max_del
    from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid;
  if n_all = 0 then
    return jsonb_build_object('ok', false, 'state', 'none', 'job', p_job, 'id', eid, 'error', 'FinCom''s copy of Tally has no entry carrying this FinCom id, so it cannot tell whether it is in Tally. Nothing was sent.');
  end if;
  st := case when n_del > 0 then 'deleted' when n_opt > 0 then 'optional' else 'cancelled' end;
  -- the posting's last send of the entry: Tally's acceptance, the entry's own sentAt, the posting's taking
  select greatest(acc, j.taken_at, j.first_taken_at,
                  (select case when x->>'sentAt' ~ '^\d{4}-\d\d-\d\dT' then (x->>'sentAt')::timestamptz end
                     from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) x where x->>'id' = eid limit 1))
    into last_send;
  -- (1) Tally took it and the copy has nothing newer for it (an Optional-only or cancelled-only copy carries no time)
  if acc is not null and (max_del is null or max_del <= acc) then
    return jsonb_build_object('ok', false, 'state', 'unsure', 'copy', st, 'job', p_job, 'id', eid, 'error', unsure);
  end if;
  -- (1) an earlier release of it in this posting newer than the copy's last report of the voucher
  select greatest(max_del, (select max(w.seen_at) from tally_voucher_versions w where w.book_id = bk and w.tally_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)))
    into rep;
  if exists (select 1 from tally_post_marks m where m.job_id = p_job and m.entry_id = eid and m.action = 'released' and m.at > coalesce(rep, '-infinity'::timestamptz)) then
    return jsonb_build_object('ok', false, 'state', 'unsure', 'copy', st, 'job', p_job, 'id', eid, 'error', unsure);
  end if;
  -- (4) the copy fresh for that book since the last send: a recorder line, or a Day Book read of the voucher's day
  -- (the re-review: a recorder line counts only once applied to the copy; and never while a line of this voucher, by its
  -- GUID or its day, is still held or fetching, whichever read made the copy fresh)
  fresh := last_send is not null and (
             exists (select 1 from tally_recorder_lines rl where rl.book_id = bk and rl.state = 'applied' and coalesce(rl.applied_at, rl.received_at) > last_send)
          or exists (select 1 from tally_days d where d.book_id = bk and d.at > last_send and d.day in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)))
       and not exists (select 1 from tally_recorder_lines h where h.book_id = bk and h.state in ('held', 'fetching')
                         and (h.object_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)
                              or h.vch_date in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid)));
  if not fresh then
    return jsonb_build_object('ok', false, 'state', 'unsure', 'copy', st, 'job', p_job, 'id', eid, 'error', unsure);
  end if;
  why := 'FinCom''s copy of Tally shows it ' || case st when 'deleted' then 'deleted in Tally' when 'optional' then 'only as an Optional voucher' else 'only as a cancelled voucher' end
         || ' (' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST): posted again';
  perform tally_post_release_core(f, auth.uid(), p_job, p_id, why);
  -- 36b's guard: an entry Tally accepted that nobody settled keeps the posting from the bridge
  select * into j from tally_post_jobs where id = p_job;
  if tally_post_job_accepted(p_job, j.results, j.items) is not null then
    return jsonb_build_object('ok', true, 'state', st, 'job', p_job, 'id', eid, 'released', true, 'resent', false, 'review', true,
      'error', 'Released, but another entry of that posting needs a person first, so it was not sent yet.');
  end if;
  update tally_post_jobs set resend_only = jsonb_build_array(eid), status = 'waiting', checking = false, taken_at = null,
         attempts = coalesce(attempts, 0) + 1, updated_at = now(), message = left(why || ' (this entry alone)', 500)
   where id = p_job;
  return jsonb_build_object('ok', true, 'state', st, 'job', p_job, 'id', eid, 'released', true, 'resent', true, 'why', why);
end $function$;
comment on function public.tally_post_copy_resend(uuid, text) is 'tally post copy resend (migration 219)';
revoke all on function public.tally_post_copy_resend(uuid, text) from public, anon;
grant execute on function public.tally_post_copy_resend(uuid, text) to authenticated;

-- (as migration 229, one change marked (247))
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
  -- (247) a record closed as a duplicate in FinCom is never posted again from here: a person reopens it first
  if exists (select 1 from tally_post_register cr where cr.firm_id = f and cr.fincom_id = fid and cr.closed_at is not null and cr.closed_as = 'duplicate') then
    return jsonb_build_object('ok', false, 'state', 'closed', 'job', p_job, 'id', eid, 'error', 'This entry was closed as a duplicate in FinCom, so it was not sent. Reopen it first if it is not in Tally.');
  end if;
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

-- (as migration 223, one change marked (247))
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
    -- (247) a record closed as a duplicate in FinCom: skipped and said; the others go on
    if exists (select 1 from tally_post_register cr where cr.firm_id = f and cr.fincom_id = fid and cr.closed_at is not null and cr.closed_as = 'duplicate') then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'closed', 'error', 'Closed as a duplicate in FinCom: not sent. Reopen it first if it is not in Tally.')); continue;
    end if;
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
    perform tally_post_release_core(f, auth.uid(), p_job, go_p[i], why);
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

-- ---------------------------------------------------------------- 201: a whole Retry leaves out the closed duplicates
-- (the 243 hole) a person's whole Retry of a failed or cancelled posting put it back to waiting with resend_only null,
-- so its entries closed as a duplicate (by a person, 243, or by FinCom, 247) were sent to Tally again. 201's
-- tally_post_enqueue_core again, the same signature, SECURITY DEFINER, search_path and grants, with only the lines
-- marked (247) changed: such a Retry names the posting's other entries in resend_only (the bridge sends those alone,
-- every other entry kept as it was); every entry closed: refused in words. No entry closed: exactly as before
-- (resend_only null). The guard above refuses this migration while the live function is not 201's (or this one).
-- (as migration 201, the lines marked (247) changed)
create or replace function public.tally_post_enqueue_core(p_id uuid, p_client text, p_payload jsonb, p_device uuid, p_target text)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare f uuid := my_firm(); c record; n int; dup text; allowed text; cname text; j record; dev uuid; rr jsonb;
        vs jsonb; dupes jsonb;   -- 184: the entries queued now, and those an earlier posting holds
        unr boolean := false;    -- 185: queued for no computer
        shut jsonb; rest jsonb;  -- (247) a whole Retry: the entries closed as a duplicate in FinCom (left out), and the others
begin
  if f is null then raise exception 'not allowed'; end if;
  if not can_write() then raise exception 'Only the firm''s owner or staff can post to Tally.' using errcode = '42501'; end if;
  -- 184: one posting of a client is queued at a time (two pages posting overlapping entries at the same moment: the second
  -- waits here, then sees the first one's posting); held to the end of the transaction
  perform pg_advisory_xact_lock(hashtext('tally_post_enqueue'), hashtext(f::text || ':' || coalesce(p_client, '')));
  select t.company, t.device_id into c from tally_companies t
   where t.firm_id = f and t.client_id = p_client and t.device_id is not null
     and not exists (select 1 from tally_split_links x where x.firm_id = f and x.book_id = t.book_id and x.client_id = p_client and x.state = 'linked')
   order by t.last_seen desc nulls last limit 1;
  -- 185: no computer keeps the company now (its key removed): the company of the client's link record
  if c.company is null then c.company := tally_link_post_to(f, p_client, null); end if;
  if c.company is null then return jsonb_build_object('ok', false, 'error', 'No Tally computer keeps this client''s company yet.'); end if;
  -- the one Tally company this client may post to: its link record's (migration 110), never clients.data postTo
  select tally_link_post_to(f, p_client, c.company), cl.name into allowed, cname from clients cl where cl.firm_id = f and cl.id = p_client;
  if allowed is null then return jsonb_build_object('ok', false, 'notAllowed', true, 'company', c.company,
      'error', case when exists (select 1 from tally_links l where l.firm_id = f and l.client_id = p_client and l.state = 'linked')
        then 'Posting into Tally is stopped for ' || coalesce(cname, 'this client') || ': allow it on the Tally page (the company''s ⋯ Post entries here). Nothing was posted.'
        else 'Link ' || coalesce(cname, 'this client') || ' to its company in Tally first (the Tally page). Its books in FinCom''s cloud come from ' || c.company || '.' end); end if;
  if lower(tally_nm(allowed)) <> lower(tally_nm(c.company)) then return jsonb_build_object('ok', false, 'notAllowed', true, 'company', c.company,
      'error', coalesce(cname, 'This client') || ' may post only to ' || allowed || ', but its books in FinCom''s cloud come from ' || c.company || '. Nothing was posted.'); end if;
  -- the same posting again (Retry, by its id alone): a failed or cancelled one waits again, under the same id (and on the
  -- same computer as before: never moved to another computer key, review M2; its bridge no longer able to post: that
  -- computer's bridge that may post, else refused in plain words, review M-B)
  select * into j from tally_post_jobs where id = p_id;
  if found then
    if j.firm_id <> f or j.client_id <> p_client then raise exception 'not allowed'; end if;
    if j.status in ('failed', 'cancelled') then
      select coalesce(i.entry_id, i.fincom_id) into dup from tally_post_ids i
       where i.job_id = p_id and exists (select 1 from tally_post_ids o where o.firm_id = i.firm_id and o.fincom_id = i.fincom_id and o.job_id <> p_id and o.live) limit 1;
      -- (never twice) or one an earlier posting proved not in Tally and is still to send again by itself (201)
      if dup is null then
        select coalesce(i.entry_id, i.fincom_id) into dup from tally_post_resend_reserved(f) rv join tally_post_ids i on i.job_id = p_id and i.fincom_id = rv.fincom_id
         where rv.job_id <> p_id limit 1;
      end if;
      if dup is not null then return jsonb_build_object('ok', false, 'error', 'Not queued again: the entry ' || dup || ' is being posted in another posting; wait for that one to finish (or cancel it).'); end if;
      -- (247) a whole Retry leaves out the entries closed as a duplicate in FinCom (by a person or by FinCom): the others go
      -- (247) as the posting's resend_only (the bridge sends those alone); every entry closed: refused in words
      select coalesce(jsonb_agg(v->>'id' order by v->>'id') filter (where cr.id is not null), '[]'::jsonb),   -- (247)
             coalesce(jsonb_agg(v->>'id' order by v->>'id') filter (where cr.id is null), '[]'::jsonb)   -- (247)
        into shut, rest   -- (247)
        from jsonb_array_elements(case when jsonb_typeof(j.payload->'vouchers') = 'array' then j.payload->'vouchers' else '[]'::jsonb end) v   -- (247)
        left join lateral (select r.id from tally_post_register r where r.firm_id = f and r.fincom_id = tally_fincom_id(v)   -- (247)
                             and r.closed_at is not null and r.closed_as = 'duplicate' limit 1) cr on true   -- (247)
       where coalesce(v->>'id', '') <> '';   -- (247)
      if jsonb_array_length(shut) > 0 and jsonb_array_length(rest) = 0 then   -- (247)
        return jsonb_build_object('ok', false, 'company', j.company, 'leftOut', shut, 'error', 'Every entry of this posting was closed as a duplicate — nothing to send.');   -- (247)
      end if;   -- (247)
      rr := tally_post_reroute(p_id, false);
      if rr ->> 'state' = 'stranded' then return jsonb_build_object('ok', false, 'company', j.company, 'error', 'Not queued again for ' || j.company || ': ' || (rr ->> 'words')); end if;
      update tally_post_jobs set status = 'waiting', message = case when rr ->> 'state' = 'unrouted' then tally_post_unrouted_words(f, p_client, j.company) else 'Retry: waiting for the Tally computer' end, taken_at = null, updated_at = now(),
             attempts = coalesce(attempts, 0) + 1, resend_only = case when jsonb_array_length(shut) > 0 then rest end where id = p_id;     -- final review M1: a person's Retry is a whole Retry; (247) less those closed
      return jsonb_build_object('ok', true, 'id', p_id, 'company', j.company, 'retry', true)   -- (247) and the entries left out, in words
             || case when jsonb_array_length(shut) > 0 then jsonb_build_object('leftOut', shut, 'words', jsonb_array_length(shut) ||   -- (247)
                  case when jsonb_array_length(shut) = 1 then ' entry closed as a duplicate was left out' else ' entries closed as duplicates were left out' end) else '{}'::jsonb end;   -- (247)
    end if;
    -- still waiting for a bridge that can no longer post: moved, or failed in plain words (review M-B)
    if j.status = 'waiting' then
      rr := tally_post_reroute(p_id, true);
      if rr ->> 'state' = 'stranded' then return jsonb_build_object('ok', false, 'company', j.company, 'error', 'Not posted into ' || j.company || ': ' || (rr ->> 'words')); end if;
    end if;
    return jsonb_build_object('ok', true, 'id', p_id, 'company', j.company, 'again', true);
  end if;
  if octet_length(p_payload::text) > 8 * 1024 * 1024 then return jsonb_build_object('ok', false, 'error', 'Too many entries in one go; post fewer at a time.'); end if;
  n := coalesce(jsonb_array_length(p_payload->'vouchers'), 0) + coalesce(jsonb_array_length(p_payload->'masters'), 0);
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'Nothing to post.'); end if;
  -- 184: an entry an earlier posting holds is left out of this one, not a reason to refuse the rest: one in a posting
  -- still waiting, taken or running (by its entry id, as before), or one whose FinCom id is live in another posting
  -- (tally_post_ids: sent and not settled, or in Tally; before 184 the insert below raised on it and refused them all).
  -- Each is answered with the posting that holds it (dupes: [{id, job, status}]); the page follows that posting
  -- (the review of 19-Nov-2026, never twice) and one an earlier posting proved not in Tally and is still to send again by
  -- itself (tally_post_resend_reserved: released, so neither of the above): held by that posting, answered as one waiting
  -- to be posted there ('resend'); read in the same statement as the postings waiting, so the hand-back is seen either way
  with lv as materialized (select v->>'id' as id, j2.id as job, j2.status, j2.created_at
                from tally_post_jobs j2, jsonb_array_elements(case when jsonb_typeof(j2.payload->'vouchers') = 'array' then j2.payload->'vouchers' else '[]'::jsonb end) v
               where j2.firm_id = f and j2.client_id = p_client and j2.status in ('waiting', 'taken', 'running')),
       rv as materialized (select distinct on (r.fincom_id) r.fincom_id, r.job_id from tally_post_resend_reserved(f) r where r.job_id <> p_id order by r.fincom_id, r.job_id),
       x as (select t.v, t.o, coalesce(a.job, b.job, rz.job_id) as job, coalesce(a.status, b.status, case when rz.job_id is not null then 'done' end) as status,
                    (a.job is null and b.job is null and rz.job_id is not null) as resend
               from jsonb_array_elements(case when jsonb_typeof(p_payload->'vouchers') = 'array' then p_payload->'vouchers' else '[]'::jsonb end) with ordinality t(v, o)
               cross join lateral (select tally_fincom_id(t.v) as fid) z
               left join (select distinct on (lv.id) lv.id, lv.job, lv.status from lv order by lv.id, lv.created_at) a on a.id = t.v->>'id'
               left join lateral (select i.job_id as job, j3.status from tally_post_ids i join tally_post_jobs j3 on j3.id = i.job_id
                                   where i.firm_id = f and i.live and i.fincom_id = z.fid and i.job_id <> p_id limit 1) b on true
               left join rv rz on rz.fincom_id = z.fid)   -- (not c: a variable of this function)
  select coalesce(jsonb_agg(x.v order by x.o) filter (where x.job is null), '[]'::jsonb),
         coalesce(jsonb_agg(jsonb_build_object('id', x.v->>'id', 'job', x.job, 'status', x.status) || case when x.resend then jsonb_build_object('resend', true) else '{}'::jsonb end order by x.o) filter (where x.job is not null), '[]'::jsonb)
    into vs, dupes from x;
  -- every entry is in an earlier posting: nothing is queued (ok false with the words an older page shows; none: the page
  -- of this branch follows the posting named instead)
  if jsonb_array_length(dupes) > 0 and jsonb_array_length(vs) = 0 then
    return jsonb_build_object('ok', false, 'none', true, 'company', c.company, 'dupes', dupes,
      'error', case when exists (select 1 from jsonb_array_elements(dupes) d where d->>'status' in ('waiting', 'taken', 'running') or d->>'resend' = 'true')
        then 'These entries are already waiting to be posted in an earlier posting, which goes on by itself. Nothing was queued again.'
        else 'These entries are held by an earlier posting (sent to Tally, or waiting to be settled there); they are not sent twice. Nothing was queued again.' end);
  end if;
  n := jsonb_array_length(vs) + coalesce(jsonb_array_length(p_payload->'masters'), 0);
  -- review M4: the computer: the target's; else the newest that may post and has the company open
  -- 185: no computer named and none has the company open (or tally_post_enqueue_to asks for none: p_target '*'): queued
  -- all the same, for no computer (device_id null), when the link can prove the company to a bridge (its GUID and data
  -- location); else refused in the words as before
  dev := case when p_device is null and p_target = '*' then null else coalesce(p_device, tally_post_device_for(f, c.company, c.device_id)) end;
  if dev is null and not tally_post_unrouted_can(f, p_client, c.company) then return jsonb_build_object('ok', false, 'company', c.company, 'error', tally_post_nobody_words(f, c.company)); end if;
  unr := dev is null;
  insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, target_bridge)
    values (p_id, f, p_client, c.company, dev, jsonb_build_object('masters', coalesce(p_payload->'masters', '[]'::jsonb), 'vouchers', vs, 'ledger', coalesce(p_payload->>'ledger', '')), n,
            case when p_device is null then null else p_target end);
  if unr then
    update tally_post_jobs set message = tally_post_unrouted_words(f, p_client, c.company) where id = p_id and status = 'waiting' and device_id is null;
  end if;
  return jsonb_build_object('ok', true, 'id', p_id, 'company', c.company) || case when unr then jsonb_build_object('unrouted', true, 'note', tally_post_unrouted_words(f, p_client, c.company)) else '{}'::jsonb end || case when jsonb_array_length(dupes) > 0 then jsonb_build_object('dupes', dupes) else '{}'::jsonb end;
end $function$;
revoke all on function public.tally_post_enqueue_core(uuid, text, jsonb, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_enqueue_core(uuid, text, jsonb, uuid, text) to service_role;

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
