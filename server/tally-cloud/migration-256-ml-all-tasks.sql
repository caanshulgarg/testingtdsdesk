-- migration-256 (next-ml-all-tasks, 19-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first, after 246, 249, 252 and 253). Numbered 256: 255 is the highest on origin's branches.
-- Why (the owner, 19-Dec-2026: "from today.. we start learning all these things"): the nightly job (train.py) learns every
-- area now, in shadow mode (suggestions stored, never shown), before each area's screens use it. Besides the bank lines
-- (252), each client's own Tally books already hold labelled examples of every other decision.
-- What 256 does (add-only, except where said):
--   1. ml_examples.task may also be 'schedule3' (the balance-sheet head of a ledger): the check made again with one more
--      value, and ml_examples_add replaced by 253's text with 'schedule3' among its tasks, nothing else. Replaced only when
--      it is 253's text as staging runs it (md5 of its source b29e5b29d765a211a1d821b5376eb799) or this migration's own.
--   2. ml_client_metrics and ml_predictions get a column task (default 'bank_ledger': every row there is the bank's), and
--      their primary keys take it in: (run_id, firm_id, client_id, task) and (firm_id, client_id, task, item_ref). The one
--      change that is not an add: the old keys are dropped and made again with task (rows are not changed).
--   3. ml_task_history_rows(firm, client, task): one row per labelled example from the client's own Tally books (book ->
--      client and firm), in the shape train.py reads from ml_training_rows (features, label, event 'tally_history',
--      decided_at, item_ref):
--        purchase_ledger  a Purchase voucher, or a Journal with a creditor: the party (and GSTIN) and narration -> the
--                         largest debit line under Purchase Accounts, Direct / Indirect Expenses or Fixed Assets
--        sales_ledger     a Sales voucher: the customer and narration -> the largest credit line under Sales Accounts or
--                         Direct / Indirect Incomes
--        gst_rate         an item line (tally_item_lines) -> its GST rate, with its HSN; on a voucher with no item line, a
--                         ledger line carrying a rate (tally_lines.rate, the whole rate) and its HSN
--        tds_section      Tally's TDS detail (tally_tds_lines): the party, nature and TDS ledger -> the section; else a
--                         voucher with a credit line on a TDS ledger (Duties & Taxes, named TDS): the party and expense
--                         ledger -> the section in the TDS ledger's name (194C, 194J, ...), else that ledger
--        payroll_head     a Payroll voucher's line on a pay head (a ledger with a pay type) -> that ledger (the head's name
--                         and type, so a salary sheet's column can be mapped by name)
--        schedule3        every ledger -> its Schedule III head, by a rule map from Tally's reserved groups up its chain
--                         (an expense ledger by its name: salary, interest, depreciation); learned for ledgers under the
--                         client's own groups
--        gstr2b_match     a person's accept or reject of a 2B pair (gst_2b_decisions; none on staging yet: collected
--                         from now on), the client from the purchases the app sent for that GSTIN and year
--      Never: a cancelled, optional or deleted voucher, one FinCom posted (source or origin 'fincom', or a fincom_id), a
--      deleted client, a label that is Suspense (by name or group chain) or a ledger gone from Tally (deleted_at).
--   4. ml_open_task_items(firm, client, task): what tonight's model scores: the client's draft bills (purchase_ledger,
--      gst_rate per item), open sales invoices (sales_ledger, gst_rate per item) and every ledger (schedule3); none for
--      the others (no open source yet).
-- The functions for ml_worker and service_role only. One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path
-- public, pg_temp. A function of the same name not made by this migration stops it: nothing is changed.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}'; t text; f record;
begin
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then bad := bad || 'role ml_worker is missing (run migration 249 first)'::text; end if;
  foreach t in array array['ml_examples','ml_client_metrics','ml_predictions','tally_books','tally_vouchers','tally_lines','tally_ledgers','tally_item_lines',
                           'tally_tds_lines','gst_2b_decisions','gst_2b_inputs','records','clients'] loop
    if to_regclass('public.' || t) is null then bad := bad || ('table public.' || t || ' is missing'); end if;
  end loop;
  if to_regprocedure('public.ml_tally_history_rows(uuid,text)') is null then bad := bad || 'function ml_tally_history_rows is missing (run migration 252 first)'::text; end if;
  if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'ml_examples_add'
                   and pg_get_function_identity_arguments(p.oid) = 'p_rows jsonb'
                   and (md5(p.prosrc) = 'b29e5b29d765a211a1d821b5376eb799' or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 256)')) then
    bad := bad || 'function public.ml_examples_add(jsonb) is not migration 253''s (nor 256''s)'::text; end if;
  for f in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace
              and x.proname in ('ml_task_vouchers', 'ml_task_lines', 'ml_schedule3_head', 'ml_task_history_rows', 'ml_open_task_items') loop
    if f.c not like '%(migration 256)' then bad := bad || ('another function named ' || f.proname || ' exists'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 256: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. the task 'schedule3' (every check on ml_examples.task made again as one, named)
do $chk$
declare c record;
begin
  for c in select con.conname from pg_constraint con where con.conrelid = 'public.ml_examples'::regclass and con.contype = 'c'
             and pg_get_constraintdef(con.oid) ~ '\mtask\M' loop
    execute format('alter table public.ml_examples drop constraint %I', c.conname);
  end loop;
end $chk$;
alter table public.ml_examples add constraint ml_examples_task_check
  check (task in ('bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly','bill_field','schedule3')) not valid;
alter table public.ml_examples validate constraint ml_examples_task_check;

-- the one way in, with 'schedule3' among its tasks (otherwise 253's text)
create or replace function public.ml_examples_add(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  f uuid := my_firm(); u uuid := auth.uid(); e jsonb; n integer := 0; nid bigint; last bigint; at timestamptz; cl text; item text; total integer;
  cap constant integer := 50000;
  tasks text[] := array['bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly','bill_field','schedule3'];
  events text[] := array['confirm','correct','undo','ignore','reject','posted','found_in_tally','tally_history'];
  mine text[];
begin
  if f is null or not can_write() then raise exception 'only the firm''s owner or staff can record examples' using errcode = '42501'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'give the examples as a list'; end if;
  if jsonb_array_length(p_rows) > 500 then raise exception 'at most 500 examples at a time'; end if;
  -- the firm's own clients among those named (one look for the whole call)
  select coalesce(array_agg(c.id::text), '{}') into mine from clients c
   where c.firm_id = f and not coalesce(c.deleted, false)
     and c.id::text in (select distinct left(x->>'client_id', 80) from jsonb_array_elements(p_rows) x where jsonb_typeof(x) = 'object');
  for e in select x from jsonb_array_elements(p_rows) x loop
    if jsonb_typeof(e) <> 'object' or coalesce(btrim(e->>'client_id'), '') = '' or coalesce(btrim(e->>'item_ref'), '') = ''
       or not ((e->>'task') = any (tasks)) or not ((e->>'event') = any (events)) then continue; end if;
    cl := left(e->>'client_id', 80); item := left(e->>'item_ref', 300);
    if not (cl = any (mine)) then continue; end if;
    -- the page's clock, never later than the cloud's nor older than a day; else now
    at := now();
    if coalesce(e->>'decided_at', '') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$' then
      begin at := least(now(), greatest(now() - interval '1 day', (e->>'decided_at')::timestamptz)); exception when others then at := now(); end;
    end if;
    nid := null;
    insert into ml_examples (firm_id, client_id, task, item_ref, event, is_suspense, eid, undoes, label, label_key, suggested, suggested_by, suggested_p, features, is_human, decided_by, decided_at)
    values (f, cl, e->>'task', item, e->>'event',
            coalesce(e->'features'->'suspense' = 'true'::jsonb, false) or coalesce(e->'is_suspense' = 'true'::jsonb, false),
            nullif(left(e->>'eid', 80), ''), case when e->>'event' = 'undo' then nullif(left(e->>'undoes', 80), '') end, left(e->>'label', 300), left(e->>'label_key', 300),
            left(e->>'suggested', 300), left(e->>'suggested_by', 60),
            case when jsonb_typeof(e->'suggested_p') = 'number' and (e->>'suggested_p')::real between 0 and 1 then (e->>'suggested_p')::real end,
            case when jsonb_typeof(e->'features') = 'object' and length((e->'features')::text) <= 4000 then e->'features' else '{}'::jsonb end,
            coalesce(e->'is_human' <> 'false'::jsonb, true), u, at)
    on conflict (firm_id, eid) where eid is not null do nothing
    returning id into nid;
    if nid is null then continue; end if;          -- sent before (the same eid): kept once
    if e->>'event' = 'undo' then
      -- an undo takes out only the example it names (undoes: its eid), if live and of the same line, and puts back the one
      -- that example had replaced; an undo naming none takes out nothing (never the line's other decisions)
      last := null;
      if coalesce(e->>'undoes', '') <> '' then
        select x.id into last from ml_examples x
         where x.firm_id = f and x.eid = left(e->>'undoes', 80) and x.client_id = cl and x.task = e->>'task' and x.item_ref = item
           and x.superseded_by is null and x.event <> 'undo';
      end if;
      if last is not null then
        update ml_examples x set superseded_by = null where x.superseded_by = last and x.firm_id = f;
        update ml_examples x set superseded_by = nid where x.id = last;
      end if;
    else
      -- a decision takes every earlier live one of the same item out of training (an undo row too)
      update ml_examples x set superseded_by = nid
       where x.firm_id = f and x.client_id = cl and x.task = e->>'task' and x.item_ref = item and x.id < nid and x.superseded_by is null;
    end if;
    n := n + 1;
  end loop;
  if n > 0 then
    insert into ml_examples_daily as d (firm_id, day, n) values (f, (now() at time zone 'utc')::date, n)
    on conflict (firm_id, day) do update set n = d.n + excluded.n returning d.n into total;
    if total > cap then
      raise exception 'daily limit of 50,000 examples reached for this firm; FinCom sends the rest tomorrow' using errcode = 'P0001';
    end if;
  end if;
  return n;
end $function$;

comment on function public.ml_examples_add(jsonb) is 'labelled examples of decisions on suggestions, and of a read bill''s fields (migration 256)';
revoke all on function public.ml_examples_add(jsonb) from public, anon;
grant execute on function public.ml_examples_add(jsonb) to authenticated;

-- 2. a task on each metrics row and suggestion (every row there now is the bank's)
alter table public.ml_client_metrics add column if not exists task text not null default 'bank_ledger';
alter table public.ml_predictions add column if not exists task text not null default 'bank_ledger';
do $pk$
declare t text; k text; want text;
begin
  foreach t in array array['ml_client_metrics', 'ml_predictions'] loop
    want := case t when 'ml_client_metrics' then 'run_id, firm_id, client_id, task' else 'firm_id, client_id, task, item_ref' end;
    select con.conname into k from pg_constraint con where con.conrelid = ('public.' || t)::regclass and con.contype = 'p';
    if k is null or pg_get_constraintdef((select oid from pg_constraint where conrelid = ('public.' || t)::regclass and contype = 'p')) <> 'PRIMARY KEY (' || want || ')' then
      if k is not null then execute format('alter table public.%I drop constraint %I', t, k); end if;
      execute format('alter table public.%I add primary key (%s)', t, want);
    end if;
    if not exists (select 1 from pg_constraint where conrelid = ('public.' || t)::regclass and conname = t || '_task_check') then
      execute format('alter table public.%I add constraint %I check (task in (''bank_ledger'',''card_ledger'',''gstr2b_match'',''tds_section'',''gst_rate'',''payroll_head'',''sales_ledger'',''purchase_ledger'',''schedule3''))', t, t || '_task_check');
    end if;
  end loop;
end $pk$;

-- 3. the client's own Tally vouchers a trainer may learn from (252's filters)
create or replace function public.ml_task_vouchers(p_firm uuid, p_client text)
returns table (book_id uuid, guid text, day date, vtype text, party text, narration text, gstin text)
language sql stable security definer set search_path = public, pg_temp as $function$
  select v.book_id, v.guid, v.day, coalesce(v.vtype, ''), coalesce(v.party, ''), coalesce(v.narration, ''), coalesce(v.gstin, '')
    from tally_vouchers v
    join tally_books b on b.book_id = v.book_id and b.firm_id = p_firm and b.client_id = p_client
    join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
   where v.firm_id = p_firm and not coalesce(v.cancelled, false) and not coalesce(v.optional, false) and v.deleted_at is null
     and coalesce(v.source, '') <> 'fincom' and coalesce(v.origin, '') <> 'fincom' and v.fincom_id is null
$function$;
comment on function public.ml_task_vouchers(uuid, text) is 'a client''s own Tally vouchers a trainer may learn from (migration 256)';

-- their lines, one per voucher and ledger, with the ledger's groups (parent, chain, primary); live: the ledger is still in
-- Tally; susp: Suspense by name or group
create or replace function public.ml_task_lines(p_firm uuid, p_client text)
returns table (book_id uuid, guid text, day date, vtype text, party text, narration text, gstin text, ledger text, amt numeric,
               grp text[], led_gstin text, pay_type text, pay_stat_type text, tds_nature text, live boolean, susp boolean)
language sql stable security definer set search_path = public, pg_temp as $function$
  with v as (select * from ml_task_vouchers(p_firm, p_client)),
  ln as (select l.book_id, l.guid, l.ledger, sum(l.amount) as amt from tally_lines l join v using (book_id, guid) where l.firm_id = p_firm group by 1, 2, 3)
  select v.book_id, v.guid, v.day, v.vtype, v.party, v.narration, v.gstin, ln.ledger, ln.amt,
         array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null), coalesce(g.gstin, ''),
         coalesce(g.pay_type, ''), coalesce(g.pay_stat_type, ''), coalesce(g.tds_nature, ''), g.name is not null,
         ln.ledger ~* 'suspense' or coalesce(g.parent, '') ~* 'suspense' or coalesce(array_to_string(g.chain, '|'), '') ~* 'suspense'
    from ln join v using (book_id, guid)
    left join tally_ledgers g on g.book_id = ln.book_id and g.name = ln.ledger and g.deleted_at is null
   where ln.amt <> 0
$function$;
comment on function public.ml_task_lines(uuid, text) is 'a client''s own Tally voucher lines with their ledger groups (migration 256)';

-- a ledger's Schedule III head (Division I), from Tally's reserved groups up its chain (the most specific first)
create or replace function public.ml_schedule3_head(p_name text, p_grp text[])
returns text language sql immutable set search_path = public, pg_temp as $function$
  select case
    when p_grp && array['Bank OD A/c', 'Bank OCC A/c'] then 'Short-term borrowings'
    when p_grp && array['Bank Accounts', 'Cash-in-Hand'] then 'Cash and cash equivalents'
    when p_grp && array['Sundry Debtors'] then 'Trade receivables'
    when p_grp && array['Sundry Creditors'] then 'Trade payables'
    when p_grp && array['Duties & Taxes'] then 'Other current liabilities'
    when p_grp && array['Provisions'] then 'Short-term provisions'
    when p_grp && array['Stock-in-Hand'] then 'Inventories'
    when p_grp && array['Deposits (Asset)'] then 'Long-term loans and advances'
    when p_grp && array['Loans & Advances (Asset)'] then 'Short-term loans and advances'
    when p_grp && array['Reserves & Surplus'] then 'Reserves and surplus'
    when p_grp && array['Secured Loans', 'Unsecured Loans', 'Loans (Liability)'] then 'Long-term borrowings'
    when p_grp && array['Capital Account'] then 'Share capital / owners'' capital'
    when p_grp && array['Current Liabilities'] then 'Other current liabilities'
    when p_grp && array['Fixed Assets'] then 'Property, plant and equipment'
    when p_grp && array['Investments'] then 'Non-current investments'
    when p_grp && array['Misc. Expenses (ASSET)'] then 'Other non-current assets'
    when p_grp && array['Current Assets'] then 'Other current assets'
    when p_grp && array['Sales Accounts', 'Direct Incomes'] then 'Revenue from operations'
    when p_grp && array['Indirect Incomes'] then 'Other income'
    when p_grp && array['Purchase Accounts'] then 'Purchases of stock-in-trade'
    when p_grp && array['Direct Expenses', 'Indirect Expenses'] then case
      when p_name ~* 'salar|wage|bonus|gratuity|staff welfare|\mpf\M|provident|\mesic?\M|leave encash|incentive' then 'Employee benefits expense'
      when p_name ~* 'interest|bank charge|finance charge|processing fee' then 'Finance costs'
      when p_name ~* 'depreciation|amorti' then 'Depreciation and amortisation expense'
      else 'Other expenses' end
  end
$function$;
comment on function public.ml_schedule3_head(text, text[]) is 'a ledger''s Schedule III head by Tally''s groups (migration 256)';

create or replace function public.ml_task_history_rows(p_firm uuid, p_client text, p_task text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language plpgsql stable security definer set search_path = public, pg_temp as $function$
#variable_conflict use_column
declare
  exp text[] := array['Purchase Accounts', 'Direct Expenses', 'Indirect Expenses', 'Fixed Assets'];
  inc text[] := array['Sales Accounts', 'Direct Incomes', 'Indirect Incomes'];
begin
  if p_task = 'purchase_ledger' then
    return query
    with t as (select * from ml_task_lines(p_firm, p_client) x where x.vtype ~* 'purchase|journal'),
    pick as (select distinct on (t.book_id, t.guid) t.* from t where t.amt < 0 and t.live and not t.susp and t.grp && exp
              order by t.book_id, t.guid, t.amt, t.ledger),
    cr as (select distinct on (t.book_id, t.guid) t.book_id, t.guid, t.ledger, t.led_gstin from t where t.amt > 0 and t.grp && array['Sundry Creditors']
            order by t.book_id, t.guid, t.amt desc, t.ledger)
    select jsonb_build_object('narr', left(p.narration, 160), 'party', coalesce(nullif(p.party, ''), cr.ledger, ''), 'gstin', coalesce(nullif(p.gstin, ''), cr.led_gstin, ''),
             'amt', abs(p.amt), 'vtype', p.vtype, 'date', p.day::text),
           p.ledger, 'tally_history'::text, p.day::timestamptz, 'tally:' || p.book_id || ':' || p.guid
      from pick p left join cr using (book_id, guid)
     where p.vtype ~* 'purchase' or cr.ledger is not null;
  elsif p_task = 'sales_ledger' then
    return query
    with t as (select * from ml_task_lines(p_firm, p_client) x where x.vtype ~* 'sale' and x.vtype !~* 'purchase|order'),
    pick as (select distinct on (t.book_id, t.guid) t.* from t where t.amt > 0 and t.live and not t.susp and t.grp && inc
              order by t.book_id, t.guid, t.amt desc, t.ledger),
    dr as (select distinct on (t.book_id, t.guid) t.book_id, t.guid, t.ledger, t.led_gstin from t where t.amt < 0 and t.grp && array['Sundry Debtors']
            order by t.book_id, t.guid, t.amt, t.ledger)
    select jsonb_build_object('narr', left(p.narration, 160), 'party', coalesce(nullif(p.party, ''), dr.ledger, ''), 'gstin', coalesce(nullif(p.gstin, ''), dr.led_gstin, ''),
             'amt', abs(p.amt), 'vtype', p.vtype, 'date', p.day::text),
           p.ledger, 'tally_history'::text, p.day::timestamptz, 'tally:' || p.book_id || ':' || p.guid
      from pick p left join dr using (book_id, guid);
  elsif p_task = 'gst_rate' then
    return query
    with v as (select * from ml_task_vouchers(p_firm, p_client))
    select jsonb_build_object('narr', left(coalesce(i.item, ''), 160), 'party', v.party, 'gstin', v.gstin, 'hsn', coalesce(i.hsn, ''), 'amt', abs(coalesce(i.taxable, 0)),
             'vtype', v.vtype, 'date', v.day::text),
           trim_scale(i.gst_rate)::text, 'tally_history'::text, v.day::timestamptz, 'item:' || i.book_id || ':' || i.guid || ':' || i.line_no
      from tally_item_lines i join v using (book_id, guid)
     where i.firm_id = p_firm and i.gone_at is null and i.gst_rate is not null and i.gst_rate >= 0
    union all
    select jsonb_build_object('narr', left(l.ledger, 160), 'party', l.party, 'gstin', l.gstin, 'hsn', l.hsn, 'amt', abs(l.amt), 'vtype', l.vtype, 'date', l.day::text),
           trim_scale(l.rate)::text, 'tally_history'::text, l.day::timestamptz, 'tally:' || l.book_id || ':' || l.guid || ':' || l.ledger
      from (select v.*, x.ledger, max(x.hsn) as hsn, max(x.rate) as rate, sum(x.amount) as amt
              from tally_lines x join v using (book_id, guid)
             where x.firm_id = p_firm and x.rate is not null and x.rate >= 0
               and not exists (select 1 from tally_item_lines i where i.book_id = x.book_id and i.guid = x.guid and i.gone_at is null)
             group by v.book_id, v.guid, v.day, v.vtype, v.party, v.narration, v.gstin, x.ledger) l
      join tally_ledgers g on g.book_id = l.book_id and g.name = l.ledger and g.deleted_at is null
     where not (array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null) && array['Duties & Taxes', 'Sundry Debtors', 'Sundry Creditors'])
       and l.ledger !~* 'suspense' and coalesce(array_to_string(g.chain, '|'), '') !~* 'suspense';
  elsif p_task = 'tds_section' then
    return query
    with v as (select * from ml_task_vouchers(p_firm, p_client)),
    t as materialized (select * from ml_task_lines(p_firm, p_client)),
    e as (select distinct on (x.book_id, x.guid) x.book_id, x.guid, x.ledger, x.amt, x.tds_nature from t x
           where x.amt < 0 and not (x.grp && array['Duties & Taxes', 'Bank Accounts', 'Cash-in-Hand']) order by x.book_id, x.guid, x.amt, x.ledger),
    cr as (select distinct on (x.book_id, x.guid) x.book_id, x.guid, x.ledger from t x where x.amt > 0 and x.grp && array['Sundry Creditors']
            order by x.book_id, x.guid, x.amt desc, x.ledger)
    select jsonb_build_object('narr', left(v.narration, 160), 'party', coalesce(nullif(d.party, ''), v.party), 'nature', coalesce(d.nature, ''), 'ledger', coalesce(d.ledger, ''),
             'amt', abs(coalesce(d.assessable, d.amount, 0)), 'vtype', v.vtype, 'date', v.day::text),
           coalesce(nullif(upper(d.section), ''), upper(substring(d.ledger from '(?i)19[2-6][a-z]{0,2}')), d.ledger),
           'tally_history'::text, v.day::timestamptz, 'tdsl:' || d.book_id || ':' || d.guid || ':' || d.line_no
      from tally_tds_lines d join v on v.book_id = d.book_id and v.guid = d.guid
     where d.firm_id = p_firm and d.gone_at is null and coalesce(nullif(d.section, ''), d.ledger, '') <> '' and coalesce(d.ledger, '') !~* 'suspense'
    union all
    -- (a voucher with no TDS detail: its TDS ledger's credit line, the section by that ledger's name)
    select jsonb_build_object('narr', left(x.narration, 160), 'party', coalesce(nullif(x.party, ''), cr.ledger, ''), 'nature', coalesce(e.tds_nature, ''), 'ledger', coalesce(e.ledger, ''),
             'amt', abs(coalesce(e.amt, 0)), 'vtype', x.vtype, 'date', x.day::text),
           coalesce(upper(substring(x.ledger from '(?i)19[2-6][a-z]{0,2}')), x.ledger),
           'tally_history'::text, x.day::timestamptz, 'tally:' || x.book_id || ':' || x.guid || ':' || x.ledger
      from t x
      left join e on e.book_id = x.book_id and e.guid = x.guid
      left join cr on cr.book_id = x.book_id and cr.guid = x.guid
     where x.amt > 0 and x.live and not x.susp and x.grp && array['Duties & Taxes'] and x.ledger ~* '\mtds\M'
       and not exists (select 1 from tally_tds_lines d where d.book_id = x.book_id and d.guid = x.guid and d.gone_at is null);
  elsif p_task = 'payroll_head' then
    return query
    select jsonb_build_object('narr', left(t.ledger, 160), 'party', t.pay_type, 'nature', t.pay_stat_type, 'amt', abs(t.amt), 'vtype', t.vtype, 'date', t.day::text),
           t.ledger, 'tally_history'::text, t.day::timestamptz, 'tally:' || t.book_id || ':' || t.guid || ':' || t.ledger
      from ml_task_lines(p_firm, p_client) t
     where t.vtype ~* 'payroll' and t.pay_type <> '' and t.live and not t.susp;
  elsif p_task = 'schedule3' then
    return query
    select s.f, s.h, 'tally_history'::text, s.at, 'ledger:' || s.name
      from (select distinct on (g.name) g.name, coalesce(g.seen_at, b.ledgers_at, now()) as at,
                   jsonb_build_object('narr', left(g.name, 160), 'party', coalesce(g.parent, ''), 'chain', array_to_string(g.chain, ' > '), 'vtype', coalesce(g.primary_group, '')) as f,
                   ml_schedule3_head(g.name, array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null)) as h
              from tally_ledgers g
              join tally_books b on b.book_id = g.book_id and b.firm_id = p_firm and b.client_id = p_client
              join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
             where g.firm_id = p_firm and g.deleted_at is null and coalesce(g.merged_into, '') = ''
               and g.name !~* 'suspense' and coalesce(g.parent, '') !~* 'suspense' and coalesce(array_to_string(g.chain, '|'), '') !~* 'suspense'
             order by g.name, b.from_date desc nulls last) s
     where s.h is not null;
  elsif p_task = 'gstr2b_match' then
    return query
    select jsonb_build_object('narr', left(d.pair_id, 300), 'party', d.gstin, 'date', d.at::date::text), d.decision, 'tally_history'::text, d.at,
           '2b:' || d.gstin || ':' || d.fy || ':' || left(d.pair_id, 200)
      from gst_2b_decisions d
      join gst_2b_inputs i on i.firm_id = d.firm_id and i.gstin = d.gstin and i.fy = d.fy and i.side = 'books' and i.period = ''
      join clients c on c.id = i.client_id and c.firm_id = i.firm_id and not coalesce(c.deleted, false)
     where d.firm_id = p_firm and i.client_id = p_client;
  end if;
end $function$;
comment on function public.ml_task_history_rows(uuid, text, text) is 'a client''s own Tally history as labelled examples of one task (migration 256)';

-- 4. what tonight's model scores, per task: draft bills, open sales invoices, every ledger
create or replace function public.ml_open_task_items(p_firm uuid, p_client text, p_task text)
returns table (item_ref text, features jsonb)
language sql stable security definer set search_path = public, pg_temp as $function$
  with r as (select x.kind, x.data, coalesce(x.data->'x', '{}'::jsonb) as d from records x
              where x.firm_id = p_firm and x.client_id = p_client and not coalesce(x.deleted, false) and jsonb_typeof(x.data) = 'object'
                and ((x.kind = 'entry' and x.data->>'status' = 'draft') or (x.kind = 'sales' and x.data->>'status' in ('review', 'ready')))
                and coalesce(x.data->>'id', '') <> '')
  select r.kind || ':' || (r.data->>'id'),
         jsonb_build_object('narr', left(coalesce(nullif(r.d->>'description', ''), r.data->>'narration', ''), 160), 'party', coalesce(r.d->>'vendorName', ''),
           'gstin', coalesce(r.d->>'vendorGstin', ''), 'amt', case when (r.d->>'taxable') ~ '^-?\d+(\.\d+)?$' then abs((r.d->>'taxable')::numeric) else 0 end,
           'vtype', 'Purchase', 'date', coalesce(r.d->>'invoiceDate', ''))
    from r where p_task = 'purchase_ledger' and r.kind = 'entry'
  union all
  select r.kind || ':' || (r.data->>'id'),
         jsonb_build_object('narr', left(coalesce((select string_agg(i->>'desc', ' | ') from jsonb_array_elements(case when jsonb_typeof(r.d->'items') = 'array' then r.d->'items' else '[]' end) i), ''), 160),
           'party', coalesce(r.d->>'customerName', ''), 'gstin', coalesce(r.d->>'customerGstin', ''),
           'amt', case when (r.d->>'taxable') ~ '^-?\d+(\.\d+)?$' then abs((r.d->>'taxable')::numeric) else 0 end, 'vtype', 'Sales', 'date', coalesce(r.d->>'date', ''))
    from r where p_task = 'sales_ledger' and r.kind = 'sales'
  union all
  select r.kind || ':' || (r.data->>'id') || ':' || i.n,
         jsonb_build_object('narr', left(coalesce(i.v->>'desc', ''), 160), 'party', coalesce(r.d->>'vendorName', r.d->>'customerName', ''),
           'gstin', coalesce(r.d->>'vendorGstin', r.d->>'customerGstin', ''), 'hsn', coalesce(i.v->>'hsn', ''),
           'amt', case when (i.v->>'taxable') ~ '^-?\d+(\.\d+)?$' then abs((i.v->>'taxable')::numeric) else 0 end,
           'vtype', case when r.kind = 'entry' then 'Purchase' else 'Sales' end, 'date', '')
    from r, jsonb_array_elements(case when jsonb_typeof(r.d->'items') = 'array' then r.d->'items' else '[]' end) with ordinality i(v, n)
   where p_task = 'gst_rate' and jsonb_typeof(i.v) = 'object'
  union all
  select h.item_ref, h.features from ml_task_history_rows(p_firm, p_client, 'schedule3') h where p_task = 'schedule3'
$function$;
comment on function public.ml_open_task_items(uuid, text, text) is 'what the nightly job scores for one task: draft bills, open invoices, ledgers (migration 256)';

-- grants: the worker and service_role only (the helpers: nobody; the definer functions call them as their owner)
revoke all on function public.ml_task_vouchers(uuid, text), public.ml_task_lines(uuid, text), public.ml_schedule3_head(text, text[]),
  public.ml_task_history_rows(uuid, text, text), public.ml_open_task_items(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ml_task_history_rows(uuid, text, text), public.ml_open_task_items(uuid, text, text) to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function public.ml_task_vouchers(uuid, text), public.ml_task_lines(uuid, text), public.ml_schedule3_head(text, text[]) from service_role;
    grant execute on function public.ml_task_history_rows(uuid, text, text), public.ml_open_task_items(uuid, text, text) to service_role;
  end if;
end $svc$;

commit;
