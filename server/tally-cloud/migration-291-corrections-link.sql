-- migration-291 (next-ml-fix-1227, 27-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first). Numbered 291: 286-290 are taken by the sub-users branches. Needs 262 and 263; nothing else.
-- Why (the morning report of 27-Dec-2026): corrections made in Tally after posting did not all reach the learning.
--   * KRATOS: 129 of 135 corrections had no task, item or example (suggested_by 'unknown'); only 6 reached ml_examples.
--     The scan looks for the entry's labelled example by the entry id, then by date and amount. A bank entry's id is the
--     statement row's id (stm...-262) while its examples are keyed by the line's fingerprint (fp), and lines posted to
--     Suspense in bulk have no example at all: nothing was found, so Tally's answer (Suspense -> Helm India) was dropped.
--   * A Suspense line that Tally's user moved to a tax ledger (GST Payable, Input CGST: Duties & Taxes) or split over two
--     ledgers recorded no new ledger: the scan keeps a ledger swap only when exactly one non-tax ledger came in.
-- What 291 does (add-only: one column, one function; nothing existing is removed, running it changes no row):
--   1. tally_post_corrections.labels_new text[]: every ledger that came in when there were several (a split).
--   2. tally_corrections_relink(days): for the bank and card corrections of the last `days` days with no example yet,
--      from the lines the row already holds (no new Tally read): the ledger swapped, where a Suspense ledger's (SUSPENS,
--      SUSPENCES too) answer may be a tax ledger; a split recorded as one ('split' in kinds, labels_new, label_new the
--      ledger with the largest amount, as Tally history picks a bank entry's contra); the item found by the entry id, by
--      the statement row's fingerprint, by date and amount, else built from the statement row itself (as
--      ml_open_bank_lines does); then one 'correct_after_post' example (the same eid as the scan's, so never twice) and
--      the row's task, item, example, label_old / label_new filled where they were empty. -> rows linked.
--   3. tally_corrections_scan(days): 263's text with one line added ("291"): it runs tally_corrections_relink(days) after
--      recording, so the nightly job (which calls only the scan) links tonight's and the last 30 days' rows. Its date-and-
--      amount match of a bank line ("291") now needs the same direction and an entry with no statement row (else the relink
--      links it by that row: another line of the same amount that day may be a person's decision).
-- One transaction, lock_timeout 10 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit: the
-- scan as before (ml_worker, service_role); the relink only through the scan (nobody else may run it).
begin;
set local lock_timeout = '10s';

do $guard$
declare bad text[] := '{}'; p record;
begin
  if to_regclass('public.tally_post_corrections') is null or not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_corrections' and column_name = 'label_new') then
    bad := bad || 'public.tally_post_corrections (migration 262) is missing'::text; end if;
  if to_regprocedure('public.tally_corr_not_a_change(uuid,text,text,boolean)') is null then bad := bad || 'tally_corr_not_a_change (migration 263) is missing'::text; end if;
  if to_regclass('public.records') is null then bad := bad || 'public.records is missing'::text; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ml_examples' and column_name = 'eid') then
    bad := bad || 'ml_examples.eid is missing (migration 246)'::text; end if;
  for p in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('tally_corrections_scan', 'tally_corrections_relink') loop
    if not (p.c like '%(migration 291)' or (p.proname = 'tally_corrections_scan' and p.c like '%(migration 263)')) then
      bad := bad || ('another function named ' || p.proname || ' exists (not 263''s / 291''s)'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 291: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. every ledger that came in, when there were several (a split)
alter table public.tally_post_corrections add column if not exists labels_new text[];
comment on column public.tally_post_corrections.labels_new is 'every ledger that came in when a correction split one line over several (migration 291)';

-- 2. corrections linked to the learning where the data allows
create or replace function public.tally_corrections_relink(p_days integer default 30)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  r record; ex record; g record; b record; k text; olds text[]; news text[]; tax text[]; main text; nid bigint; n integer := 0; cnt integer; item text; who text; dir text;
  d integer := greatest(1, least(coalesce(p_days, 30), 400));
  park constant text := 'suspen[cs]e|\msuspens\M';   -- Suspense, SUSPENS, SUSPENCES; never Suspension
begin
  for r in
    select t.id, t.firm_id, t.client_id, t.entry_id, t.kind, t.book_id, t.guid, t.alter_to, t.kinds, t.before_lines, t.after_lines, t.changed_at, t.task, t.item_ref,
           t.label_old, t.suggested_by, v.day,
           (select x.amount from tally_post_register x where x.firm_id = t.firm_id and x.book_id = t.book_id and x.fincom_id = t.fincom_id order by x.id desc limit 1) as amount
      from tally_post_corrections t
      left join tally_vouchers v on v.book_id = t.book_id and v.guid = t.guid
     where not t.deleted and t.ml_example is null and t.before_lines is not null and t.after_lines is not null
       and coalesce(t.task, 'bank_ledger') in ('bank_ledger', 'card_ledger') and coalesce(t.kind, 'bank') in ('bank', 'card')
       and coalesce(t.changed_at, t.found_at) >= now() - make_interval(days => d)
  loop
    -- the ledgers that went and came, from the lines the row holds: never a bank, cash or round-off ledger; a tax ledger
    -- (Duties & Taxes) only as the answer to a Suspense one
    olds := '{}'; news := '{}'; tax := '{}';
    for k in select x from jsonb_object_keys(r.before_lines) x union select x from jsonb_object_keys(r.after_lines) x loop
      if (r.before_lines ? k) = (r.after_lines ? k) then continue; end if;
      if lower(k) ~ '(^|[^a-z])(round(ing)?[ -]?off|rounding)([^a-z]|$)' then continue; end if;
      select x.parent, coalesce(x.chain, '{}') as chain into g from tally_ledgers x where x.book_id = r.book_id and x.name = k;
      if g.parent in ('Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c', 'Cash-in-Hand') or g.chain && array['Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c', 'Cash-in-Hand'] then continue; end if;
      if g.parent = 'Duties & Taxes' or g.chain && array['Duties & Taxes'] then
        if r.after_lines ? k then tax := tax || k; end if;
        continue;
      end if;
      if r.before_lines ? k then olds := olds || k; else news := news || k; end if;
    end loop;
    if cardinality(olds) = 1 and olds[1] ~* park and cardinality(news) = 0 then news := tax; end if;
    if cardinality(olds) <> 1 or cardinality(news) = 0 then continue; end if;
    select x into main from unnest(news) x order by abs((r.after_lines ->> x)::numeric) desc, x limit 1;
    -- the line's direction: the ledger that went was debited (negative: positive is credit, 252) when money went out
    dir := case when (r.before_lines ->> olds[1])::numeric < 0 then 'out' else 'in' end;
    -- the item: by the entry id, by the statement row's fingerprint, by date and amount (one line only), else the row itself
    ex := null; item := null;
    select e.task, e.item_ref, e.suggested_by, e.features into ex from ml_examples e
     where e.firm_id = r.firm_id and e.client_id = r.client_id and e.superseded_by is null and e.event <> 'correct_after_post'
       and e.task in ('bank_ledger', 'card_ledger') and e.item_ref in (coalesce(r.item_ref, ''), r.entry_id) order by e.decided_at desc, e.id desc limit 1;
    if ex.task is null then
      select coalesce(nullif(e->>'fp', ''), e->>'id') as ref,
             jsonb_build_object('narr', left(coalesce(e->>'narr', ''), 160),
               'amt', (case when (e->>'debit') ~ '^-?\d+(\.\d+)?$' then (e->>'debit')::numeric else 0 end) + (case when (e->>'credit') ~ '^-?\d+(\.\d+)?$' then (e->>'credit')::numeric else 0 end),
               'dir', case when (e->>'debit') ~ '^-?\d+(\.\d+)?$' and (e->>'debit')::numeric <> 0 then 'out' else 'in' end,
               'date', coalesce(e->>'date', ''), 'mode', coalesce(e->'dec'->>'mode', ''), 'key', coalesce(e->'dec'->>'key', ''),
               'upi', coalesce(e->'dec'->>'upi', ''), 'name', coalesce(e->'dec'->>'name', '')) as f into b
        from records x, jsonb_array_elements(case when jsonb_typeof(x.data->'rows') = 'array' then x.data->'rows' else '[]'::jsonb end) e
       where x.firm_id = r.firm_id and x.client_id = r.client_id and x.kind = 'bank_rows' and not coalesce(x.deleted, false) and e->>'id' = r.entry_id
       order by x.id desc limit 1;
      if b.ref is not null then
        select e.task, e.item_ref, e.suggested_by, e.features into ex from ml_examples e
         where e.firm_id = r.firm_id and e.client_id = r.client_id and e.superseded_by is null and e.event <> 'correct_after_post'
           and e.task in ('bank_ledger', 'card_ledger') and e.item_ref = b.ref order by e.decided_at desc, e.id desc limit 1;
      end if;
      -- by date and amount only when the statement row is not found: a found row's line is that line, never another of the
      -- same amount that day (a person's label would be overwritten); the direction must match too (train.py's default 'in')
      if ex.task is null and b.ref is null and r.amount is not null and r.day is not null then
        select count(distinct e.item_ref), min(e.item_ref) into cnt, item from ml_examples e
         where e.firm_id = r.firm_id and e.client_id = r.client_id and e.task in ('bank_ledger', 'card_ledger') and e.superseded_by is null
           and e.features->>'date' = r.day::text and (e.features->>'amt') ~ '^-?[0-9]+(\.[0-9]+)?$' and abs((e.features->>'amt')::numeric) = abs(r.amount)
           and coalesce(e.features->>'dir', 'in') = dir;
        if cnt = 1 then
          select e.task, e.item_ref, e.suggested_by, e.features into ex from ml_examples e
           where e.firm_id = r.firm_id and e.client_id = r.client_id and e.item_ref = item and e.task in ('bank_ledger', 'card_ledger') and e.superseded_by is null
             and e.event <> 'correct_after_post' order by e.decided_at desc, e.id desc limit 1;
        end if;
      end if;
      if ex.task is null and b.ref is not null then   -- posted with no example (a bulk Suspense posting): the line as the page has it
        select case when r.kind = 'card' then 'card_ledger' else 'bank_ledger' end as task, b.ref as item_ref, null::text as suggested_by, b.f as features into ex;
      end if;
    end if;
    if ex.task is null then continue; end if;
    insert into ml_examples (firm_id, client_id, task, item_ref, event, is_suspense, eid, label, suggested, suggested_by, features, is_human, decided_at)
    values (r.firm_id, r.client_id, ex.task, ex.item_ref, 'correct_after_post', main ~* park, 'cap:' || r.book_id || ':' || r.guid || ':' || r.alter_to,
            left(main, 300), left(olds[1], 300), left(coalesce(ex.suggested_by, 'none'), 60), coalesce(ex.features, '{}'::jsonb), true, coalesce(r.changed_at, now()))
    on conflict (firm_id, eid) where eid is not null do nothing returning id into nid;
    if nid is null then select e.id into nid from ml_examples e where e.firm_id = r.firm_id and e.eid = 'cap:' || r.book_id || ':' || r.guid || ':' || r.alter_to; end if;
    who := case when ex.suggested_by is null then r.suggested_by when ex.suggested_by = 'you' then 'staff' when ex.suggested_by = 'model' or ex.suggested_by like 'ml:%' then 'model'
                when ex.suggested_by = 'rule' then 'rule' when ex.suggested_by in ('history', 'pattern', 'firm', 'bill', 'sales', 'ledger') then 'history' else r.suggested_by end;
    update tally_post_corrections t set task = ex.task, item_ref = ex.item_ref, ml_example = nid, suggested_by = coalesce(who, t.suggested_by),
           label_old = coalesce(t.label_old, olds[1]), label_new = coalesce(t.label_new, main),
           labels_new = case when cardinality(news) > 1 then news else t.labels_new end,
           kinds = case when cardinality(news) > 1 and not ('split' = any (t.kinds)) then t.kinds || 'split'::text else t.kinds end
     where t.id = r.id and t.ml_example is null;
    n := n + 1;
  end loop;
  return n;
end $function$;
comment on function public.tally_corrections_relink(integer) is 'corrections after posting linked to the learning: Suspense to a tax ledger, splits, a bank entry by its statement row (migration 291)';

-- 3. the scan: 263's text, the relink line added and the bank line's date-and-amount match narrowed (291)
create or replace function public.tally_corrections_scan(p_days integer default 30)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  c record; b record; l record; ex record; n integer := 0; d integer := greatest(1, least(coalesce(p_days, 30), 400));
  kinds text[]; why text; bl jsonb; ll jsonb; gone boolean; k text; olds text[]; news text[]; who text; at timestamptz; nid bigint; cnt integer; item text; dir text;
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
    -- 291: as FinCom posted it, the bank / cash ledgers' sum (positive is credit: 'out'), else the party's (counter) line
    dir := (select case when sum(e.v::numeric) > 0 then 'out' when sum(e.v::numeric) < 0 then 'in' end from jsonb_each_text(coalesce(bl, '{}'::jsonb)) e(k2, v)
              join tally_ledgers g on g.book_id = c.book_id and g.name = e.k2
             where g.parent in ('Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c', 'Cash-in-Hand') or coalesce(g.chain, '{}') && array['Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c', 'Cash-in-Hand']);
    dir := coalesce(dir, case when (bl ->> c.party)::numeric < 0 then 'out' when (bl ->> c.party)::numeric > 0 then 'in' end);
    -- 291: by date and amount only for an entry with no statement row (the relink takes a found row's own line, never
    -- another line of the same amount that day) and only in the same direction; an unknown direction matches nothing
    if ex.task is null and c.amount is not null and dir is not null
       and not exists (select 1 from records x, jsonb_array_elements(case when jsonb_typeof(x.data->'rows') = 'array' then x.data->'rows' else '[]'::jsonb end) e
                        where x.firm_id = c.firm_id and x.client_id = c.client_id and x.kind = 'bank_rows' and not coalesce(x.deleted, false) and e->>'id' = c.entry_id) then
      select count(distinct e.item_ref), min(e.item_ref) into cnt, item from ml_examples e
       where e.firm_id = c.firm_id and e.client_id = c.client_id and e.task in ('bank_ledger', 'card_ledger') and e.superseded_by is null
         and e.features->>'date' = c.day::text and (e.features->>'amt') ~ '^-?[0-9]+(\.[0-9]+)?$' and abs((e.features->>'amt')::numeric) = abs(c.amount)
         and coalesce(e.features->>'dir', 'in') = dir;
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
  -- 291: the rows of the last p_days days with no example yet, linked where the data allows
  perform public.tally_corrections_relink(d);
  return n;
end $function$;
comment on function public.tally_corrections_scan(integer) is 'posted entries later changed or deleted in Tally, from the cloud copy; feeds correct_after_post (migration 291)';

-- grants: the relink only through the scan (SECURITY DEFINER); the scan as before
revoke all on function public.tally_corrections_relink(integer) from public, anon, authenticated;
do $roles$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then revoke all on function public.tally_corrections_relink(integer) from service_role; end if;
  if exists (select 1 from pg_roles where rolname = 'ml_worker') then revoke all on function public.tally_corrections_relink(integer) from ml_worker; end if;
end $roles$;
revoke all on function public.tally_corrections_scan(integer) from public, anon, authenticated;
grant execute on function public.tally_corrections_scan(integer) to ml_worker;
do $svc$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.tally_corrections_scan(integer) to service_role; end if; end $svc$;

commit;
