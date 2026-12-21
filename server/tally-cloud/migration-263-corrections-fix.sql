-- migration-263 (next-corrections-fix, 21-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first). Numbered 263: 257-260 and 262 are taken, 261 is left for a bridge branch. Needs 262 (and 251's
-- tally_vouchers.source); nothing else.
-- Why: 262's first nightly scan (21-Dec 02:30 IST, staging) recorded 1,634 "corrections after posting" against 5,612
-- entries posted in 30 days (29%). Checked row by row against tally_vouchers / tally_voucher_versions / the register and its
-- history / tally_post_ids / tally_check_days / tally_fetch_log, 1,043 of them are no correction of the entry made in Tally:
--   * 519 "deleted": FinCom's OWN provisional row (251: source 'fincom', GUID 'fincom:<id>'), retired by design as soon
--     as Tally's read brings the entry; the real Tally voucher with the same FinCom tag is live in every one of them. The
--     scan joined the register to tally_vouchers by fincom_id, so it walked the provisional row too.
--   * 524 "deleted": bulk removals: 14 to 359 FinCom-posted entries of one book gone from Tally within one hour, over many
--     days at once (4 books, 2 of them holding nothing but FinCom's entries): a whole posting batch taken out (a test
--     company cleaned, a batch posted to the wrong company and removed), never a person correcting one entry. Every entry
--     deletion left (31) had at most 7 such neighbours, so the line at 10 has a wide gap on both sides.
--   The 560 changes (ledger / party / type / date / amount / gst) are real: each between two versions read from Tally
--   (none FinCom's own), no FinCom sending or job touching the entry between posting and the change, no case / spacing
--   difference, 110 of them a Suspense ledger replaced by the real one. So 591 real (10.5%), not 1,634 (29%).
-- What 263 does (add-only; nothing existing is removed, no row is changed by running it):
--   1. tally_corr_not_a_change(book, guid, fincom_id, deleted) -> why an entry's recorded change is none (null: it is
--      one): 'fincom_own_row' (the voucher row is FinCom's provisional one), and for a deletion 'back_in_tally' (the row
--      is live again), 'fincom_entry_live' (its FinCom tag is live in Tally under another GUID: FinCom's entry is still
--      there), 'bulk_removal' (10 or more FinCom-posted entries of the book taken out within an hour of it).
--   2. tally_corrections_scan(days) replaced: 262's text with three changes marked "263": it walks Tally's rows only (never
--      a provisional 'fincom' one), skips a deletion (1) says is none, and FinCom's last sending of an entry no longer
--      counts a Day Book / recorder re-read of it (in_tally -> in_tally), which moved "as posted" past a person's change.
--   3. tally_corrections_cleanup(apply default false): the one-time clean-up of rows 262 recorded: every row (1) says is
--      none, by reason; with apply true those rows are DELETED (only those; a row that fed ml_examples is kept and
--      reported). The owner's approval is needed before running it with true: run it with false first and read the counts.
--      Nobody but the database owner runs it (revoked from public, anon, authenticated, service_role, ml_worker).
-- One transaction, lock_timeout 10 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
declare bad text[] := '{}'; p record;
begin
  if to_regclass('public.tally_post_corrections') is null or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_corrections' and column_name = 'label_new') then
    bad := bad || 'public.tally_post_corrections (migration 262) is missing'::text; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_vouchers' and column_name = 'source') then
    bad := bad || 'tally_vouchers.source is missing (migration 251)'::text; end if;
  if to_regprocedure('public.tally_corrections_scan(integer)') is null then bad := bad || 'tally_corrections_scan(integer) is missing (migration 262)'::text; end if;
  if to_regprocedure('public.tally_corr_lines(jsonb)') is null then bad := bad || 'tally_corr_lines(jsonb) is missing (migration 262)'::text; end if;
  for p in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('tally_corrections_scan', 'tally_corr_not_a_change', 'tally_corrections_cleanup') loop
    if not (p.c like '%(migration 263)' or (p.proname = 'tally_corrections_scan' and p.c like '%(migration 262)')) then
      bad := bad || ('another function named ' || p.proname || ' exists (not 262''s / 263''s)'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 263: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. why a recorded change of a posted entry is none (null: it is one)
create or replace function public.tally_corr_not_a_change(p_book uuid, p_guid text, p_fincom text, p_deleted boolean)
returns text language sql stable security definer set search_path = public, pg_temp as $function$
  select case
    when v.guid is null then null
    when v.source = 'fincom' or v.guid like 'fincom:%' then 'fincom_own_row'
    when not p_deleted then null
    when v.deleted_at is null then 'back_in_tally'
    when exists (select 1 from tally_vouchers w where w.book_id = p_book and w.fincom_id = p_fincom and w.guid <> p_guid and w.deleted_at is null
                   and w.source is distinct from 'fincom' and w.guid not like 'fincom:%') then 'fincom_entry_live'
    when (select count(*) from tally_vouchers w where w.book_id = p_book and w.fincom_id is not null
            and w.deleted_at between v.deleted_at - interval '1 hour' and v.deleted_at + interval '1 hour'
            and w.source is distinct from 'fincom' and w.guid not like 'fincom:%') >= 10 then 'bulk_removal'
  end
  from (select 1) one left join tally_vouchers v on v.book_id = p_book and v.guid = p_guid
$function$;
comment on function public.tally_corr_not_a_change(uuid, text, text, boolean) is 'why a posted entry''s recorded change is none: FinCom''s own row, back in Tally, its tag live elsewhere, a bulk removal (migration 263)';

-- 2. the scan: 262's text, three changes marked 263
create or replace function public.tally_corrections_scan(p_days integer default 30)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  c record; b record; l record; ex record; n integer := 0; d integer := greatest(1, least(coalesce(p_days, 30), 400));
  kinds text[]; why text; bl jsonb; ll jsonb; gone boolean; k text; olds text[]; news text[]; who text; at timestamptz; nid bigint; cnt integer; item text;
  posted timestamptz; got integer; ledger_tasks constant text[] := array['bank_ledger', 'card_ledger', 'purchase_ledger', 'sales_ledger'];
  gst constant text := '(^|[^a-z])(i|c|s|ut)gst([^a-z]|$)|integrated tax|central tax|state tax|(^|[^a-z])cess([^a-z]|$)';
  tds constant text := '(^|[^a-z])tds([^a-z]|$)';
begin
  for c in
    select r.id, r.firm_id, r.client_id, r.fincom_id, r.entry_id, r.kind, r.book_id, r.amount, coalesce(r.settled_at, r.changed_at) as posted_at,
           v.guid, coalesce(v.alter_id, 0) as alter_id, v.deleted_at, v.day, v.party
      from tally_post_register r
      join tally_vouchers v on v.book_id = r.book_id and v.fincom_id = r.fincom_id and v.firm_id = r.firm_id
     where r.state = 'in_tally' and r.book_id is not null and r.closed_at is null
       and coalesce(r.settled_at, r.changed_at) >= now() - make_interval(days => d)
       -- 263: FinCom's own provisional row (251: source 'fincom', 'fincom:<id>') is never Tally's entry; its retirement is no deletion
       and v.source is distinct from 'fincom' and v.guid not like 'fincom:%'
  loop
    gone := c.deleted_at is not null;
    -- 263: a deletion that is no correction of this entry (its FinCom tag live in Tally under another GUID; a bulk removal)
    if gone then why := tally_corr_not_a_change(c.book_id, c.guid, c.fincom_id, true); if why is not null then continue; end if; end if;
    -- FinCom's own last sending of the entry (an entry edited in FinCom and posted again alters it in Tally: never a
    -- correction made in Tally): the later of the register's settling and its last queued / sent / in Tally step
    -- (by the history's own index, register_id: migration 111)
    select greatest(c.posted_at, max(h.at)) into posted from tally_post_register_history h
     where h.register_id = c.id and h.to_state in ('queued', 'sent', 'in_tally')
       and (h.from_state, h.to_state) is distinct from ('in_tally', 'in_tally');   -- 263: a Day Book / recorder re-read is no sending
    posted := coalesce(posted, c.posted_at);
    -- as FinCom posted it: the latest version read within 30 minutes of that (FinCom's own resends included), else the
    -- first version read. shortcut: a person who altered it within those 30 minutes is not seen
    select x.alter_id, x.payload, x.lines, x.seen_at into b from tally_voucher_versions x
     where x.book_id = c.book_id and x.tally_guid = c.guid
     order by (x.seen_at <= posted + interval '30 minutes') desc,
              case when x.seen_at <= posted + interval '30 minutes' then x.alter_id end desc nulls last, x.alter_id asc
     limit 1;
    if not found then continue; end if;
    select x.alter_id, x.payload, x.lines, x.seen_at into l from tally_voucher_versions x
     where x.book_id = c.book_id and x.tally_guid = c.guid order by x.alter_id desc limit 1;
    if not gone and l.alter_id <= b.alter_id then continue; end if;
    if exists (select 1 from tally_post_corrections t where t.book_id = c.book_id and t.guid = c.guid and t.alter_to = greatest(l.alter_id, c.alter_id) and t.deleted = gone) then continue; end if;
    bl := tally_corr_lines(b.lines);
    ll := case when gone then null else coalesce(tally_corr_lines(l.lines),
            (select coalesce(jsonb_object_agg(s.ledger, s.a), '{}'::jsonb) from (select t.ledger, sum(t.amount) a from tally_lines t
               where t.book_id = c.book_id and t.guid = c.guid group by 1 having sum(t.amount) <> 0) s)) end;
    kinds := '{}'; olds := '{}'; news := '{}';
    if gone then kinds := array['deleted'];
    else
      if (b.payload->>'day') is distinct from (l.payload->>'day') then kinds := kinds || 'date'::text; end if;
      if lower(coalesce(b.payload->>'party', '')) <> lower(coalesce(l.payload->>'party', '')) then kinds := kinds || 'party'::text; end if;
      if coalesce(b.payload->>'vtype', '') <> coalesce(l.payload->>'vtype', '') then kinds := kinds || 'type'::text; end if;
      if bl is not null and ll is not null then
        for k in select x from jsonb_object_keys(bl) x union select x from jsonb_object_keys(ll) x loop
          if coalesce((bl->>k)::numeric, 0) = coalesce((ll->>k)::numeric, 0) then continue; end if;
          if lower(k) ~ gst then kinds := kinds || 'gst'::text;
          elsif lower(k) ~ tds then kinds := kinds || 'tds'::text;
          elsif bl ? k and ll ? k then kinds := kinds || 'amount'::text;
          else
            kinds := kinds || 'ledger'::text;
            -- the ledger swapped, never a bank, cash, tax or round-off ledger (a bank voucher's party is its counter ledger: kept)
            if not exists (select 1 from tally_ledgers g where g.book_id = c.book_id and g.name = k
                             and (g.parent in ('Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c', 'Cash-in-Hand', 'Duties & Taxes')
                                  or coalesce(g.chain, '{}') && array['Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c', 'Cash-in-Hand', 'Duties & Taxes']))
               and lower(k) !~ '(^|[^a-z])(round(ing)?[ -]?off|rounding)([^a-z]|$)' then
              if bl ? k then olds := olds || k; else news := news || k; end if;
            end if;
          end if;
        end loop;
        if (select coalesce(sum(greatest(v::numeric, 0)), 0) from jsonb_each_text(bl) e(k2, v)) <> (select coalesce(sum(greatest(v::numeric, 0)), 0) from jsonb_each_text(ll) e(k2, v))
          then kinds := kinds || 'amount'::text; end if;
      end if;
      select coalesce(array_agg(distinct x order by x), '{}') into kinds from unnest(kinds) x;
      if cardinality(kinds) = 0 then continue; end if;   -- a narration or the like: no correction of the books
    end if;
    -- who suggested what FinCom posted: the entry's latest labelled example (a bill's or invoice's by its id; a bank line's
    -- by its date and amount, only when one line of the client matches). shortcut: a bank line is found by date and amount
    ex := null; item := null;
    select e.task, e.item_ref, e.suggested_by, e.features into ex from ml_examples e
     where e.firm_id = c.firm_id and e.client_id = c.client_id and e.superseded_by is null and e.event <> 'correct_after_post'
       and e.task = any (ledger_tasks) and e.item_ref in (c.entry_id, 'sales:' || c.entry_id) order by e.decided_at desc, e.id desc limit 1;
    if ex.task is null and c.amount is not null then
      select count(distinct e.item_ref), min(e.item_ref) into cnt, item from ml_examples e
       where e.firm_id = c.firm_id and e.client_id = c.client_id and e.task in ('bank_ledger', 'card_ledger') and e.superseded_by is null
         and e.features->>'date' = c.day::text and (e.features->>'amt') ~ '^-?[0-9]+(\.[0-9]+)?$' and abs((e.features->>'amt')::numeric) = abs(c.amount);
      if cnt = 1 then
        select e.task, e.item_ref, e.suggested_by, e.features into ex from ml_examples e
         where e.firm_id = c.firm_id and e.client_id = c.client_id and e.item_ref = item and e.task in ('bank_ledger', 'card_ledger') and e.superseded_by is null
           and e.event <> 'correct_after_post' order by e.decided_at desc, e.id desc limit 1;
      end if;
    end if;
    who := case when ex.task is null then 'unknown' when ex.suggested_by = 'you' then 'staff' when ex.suggested_by = 'model' or ex.suggested_by like 'ml:%' then 'model'
                when ex.suggested_by = 'rule' then 'rule' when ex.suggested_by in ('history', 'pattern', 'firm', 'bill', 'sales', 'ledger') then 'history' else 'unknown' end;
    at := case when gone then c.deleted_at else l.seen_at end;
    nid := null;
    -- a bill's or invoice's label is its purchase / sales / expense ledger: the party (Sundry Creditors / Debtors) is not
    if ex.task in ('purchase_ledger', 'sales_ledger') then
      select coalesce(array_agg(x), '{}') into olds from unnest(olds) x where lower(x) <> lower(coalesce(b.payload->>'party', '')) and not exists (select 1 from tally_ledgers g
        where g.book_id = c.book_id and g.name = x and (g.parent in ('Sundry Creditors', 'Sundry Debtors') or coalesce(g.chain, '{}') && array['Sundry Creditors', 'Sundry Debtors']));
      select coalesce(array_agg(x), '{}') into news from unnest(news) x where lower(x) <> lower(coalesce(l.payload->>'party', '')) and not exists (select 1 from tally_ledgers g
        where g.book_id = c.book_id and g.name = x and (g.parent in ('Sundry Creditors', 'Sundry Debtors') or coalesce(g.chain, '{}') && array['Sundry Creditors', 'Sundry Debtors']));
    end if;
    -- a single ledger swapped on an entry of a ledger task: Tally's correction is the answer the night learns from
    if not gone and cardinality(olds) = 1 and cardinality(news) = 1 and ex.task = any (ledger_tasks) then
      insert into ml_examples (firm_id, client_id, task, item_ref, event, is_suspense, eid, label, suggested, suggested_by, features, is_human, decided_at)
      values (c.firm_id, c.client_id, ex.task, ex.item_ref, 'correct_after_post', news[1] ~* 'suspen', 'cap:' || c.book_id || ':' || c.guid || ':' || l.alter_id,
              left(news[1], 300), left(olds[1], 300), left(coalesce(ex.suggested_by, 'none'), 60), coalesce(ex.features, '{}'::jsonb), true, coalesce(at, now()))
      on conflict (firm_id, eid) where eid is not null do nothing returning id into nid;
    end if;
    insert into tally_post_corrections (firm_id, client_id, fincom_id, entry_id, kind, book_id, guid, alter_from, alter_to, deleted, kinds, posted_at, changed_at,
                                        before_lines, after_lines, suggested_by, task, item_ref, label_old, label_new, ml_example)
    values (c.firm_id, c.client_id, c.fincom_id, c.entry_id, c.kind, c.book_id, c.guid, b.alter_id, greatest(l.alter_id, c.alter_id), gone, kinds, posted, at,
            bl, ll, who, ex.task, ex.item_ref, case when cardinality(olds) = 1 then olds[1] end, case when cardinality(news) = 1 then news[1] end, nid)
    on conflict (book_id, guid, alter_to, deleted) do nothing;
    get diagnostics got = row_count;
    n := n + got;
  end loop;
  return n;
end $function$;
comment on function public.tally_corrections_scan(integer) is 'posted entries later changed or deleted in Tally, from the cloud copy; feeds correct_after_post (migration 263)';

-- 3. the one-time clean-up of 262's rows: counts by reason; apply = true deletes the rows that are no change (owner's approval)
create or replace function public.tally_corrections_cleanup(p_apply boolean default false)
returns table (reason text, found bigint, removed bigint)
language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '10s' as $function$
begin
  return query
  with x as materialized (select t.id, t.ml_example, tally_corr_not_a_change(t.book_id, t.guid, t.fincom_id, t.deleted) why from tally_post_corrections t),
       d as (delete from tally_post_corrections t using x where coalesce(p_apply, false) and t.id = x.id and x.why is not null and x.ml_example is null returning t.id)
  select case when x.why is null then 'a change (kept)' when x.ml_example is not null then x.why || ' (kept: it fed ml_examples)' else x.why end, count(*), count(d.id)
    from x left join d on d.id = x.id group by 1 order by 1;
end $function$;
comment on function public.tally_corrections_cleanup(boolean) is 'one-time: 262''s rows that are no change, by reason; true deletes them (migration 263)';

revoke all on function public.tally_corr_not_a_change(uuid, text, text, boolean), public.tally_corrections_cleanup(boolean) from public, anon, authenticated;
do $roles$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function public.tally_corr_not_a_change(uuid, text, text, boolean), public.tally_corrections_cleanup(boolean) from service_role; end if;
  if exists (select 1 from pg_roles where rolname = 'ml_worker') then
    revoke all on function public.tally_corr_not_a_change(uuid, text, text, boolean), public.tally_corrections_cleanup(boolean) from ml_worker; end if;
end $roles$;
-- the scan keeps 262's grants (create or replace keeps them); stated again
revoke all on function public.tally_corrections_scan(integer) from public, anon, authenticated;
grant execute on function public.tally_corrections_scan(integer) to ml_worker;
do $svc$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.tally_corrections_scan(integer) to service_role; end if; end $svc$;

commit;
