-- migration-256 (next-ml-all-tasks, 19-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first, after 246, 249 and 252). Numbered 256: 255 is the highest on origin's branches.
-- Why (the owner, 19-Dec-2026: "from today.. we start learning all these things"): the nightly job (train.py) learns every
-- area now, in shadow mode (suggestions stored, never shown), before each area's screens use it. Besides the bank lines
-- (252), each client's own Tally books already hold labelled examples of every other decision.
-- What 256 does (add-only: two new tables, new functions; nothing existing is changed):
--   1. ml_task_metrics: per run, client and task, the metrics ml_client_metrics keeps for the bank (249), plus suggest
--      (whether that task's suggestions are written yet). ml_task_predictions: per client, task and item, the suggestion.
--      RLS as 249's: a firm's members read their own firm's rows; only ml_worker (and service_role) write.
--   2. ml_th_<task>(firm, client), one plain SQL function a task, and ml_task_history_rows(firm, client, task) choosing
--      among them: one row per labelled example from the client's own Tally books (book -> client and firm), in the shape
--      train.py reads from ml_training_rows (features, label, event 'tally_history', decided_at, item_ref):
--        purchase_ledger  a Purchase voucher, or a Journal with a creditor: the party (and GSTIN) and narration -> the
--                         largest debit line under Purchase Accounts, Direct / Indirect Expenses or Fixed Assets
--        sales_ledger     a Sales voucher: the customer and narration -> the largest credit line under Sales Accounts or
--                         Direct / Indirect Incomes
--        gst_rate         an item line (tally_item_lines) -> its own GST rate, above 0 (never a ledger line's, never a
--                         bill's blended rate), with its HSN
--        tds_section      Tally's TDS detail, else a credit line on a TDS ledger: the party, nature and expense ledger ->
--                         a real section code (ml_tds_section: 194C, 194J, ... from the detail or the ledger's name); a row
--                         with none is no example
--        payroll_head     a Payroll voucher's line on a pay head (a ledger with a pay type) -> that ledger
--        schedule3        every ledger -> its Schedule III head by a rule map from Tally's reserved groups (ml_schedule3_head)
--        gstr2b_match     a person's accept or reject of a 2B pair (gst_2b_decisions; none on staging yet)
--      Never: a cancelled, optional or deleted voucher, one FinCom posted (source or origin 'fincom', or a fincom_id), a
--      deleted client, a label that is Suspense (by name or group chain) or a ledger gone from Tally (deleted_at).
--   3. ml_open_task_items(firm, client, task): what tonight's model scores: the client's draft bills (purchase_ledger; and
--      their items, gst_rate, entry:<id>:<n>), open sales invoices (sales_ledger; their items) and every ledger (schedule3).
-- The functions for ml_worker and service_role only (the two helpers: nobody). One transaction, lock_timeout 5 s.
-- SECURITY DEFINER with search_path public, pg_temp. A table or function of the same name not made by this migration
-- stops it: nothing is changed.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}'; t text; f record;
begin
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then bad := bad || 'role ml_worker is missing (run migration 249 first)'::text; end if;
  foreach t in array array['ml_runs','ml_training_rows','tally_books','tally_vouchers','tally_lines','tally_ledgers','tally_item_lines',
                           'tally_tds_lines','gst_2b_decisions','gst_2b_inputs','records','clients'] loop
    if to_regclass('public.' || t) is null then bad := bad || ('table public.' || t || ' is missing'); end if;
  end loop;
  if to_regprocedure('public.ml_tally_history_clients()') is null then bad := bad || 'function ml_tally_history_clients is missing (run migration 252 first)'::text; end if;
  foreach t in array array['ml_task_metrics', 'ml_task_predictions'] loop
    if to_regclass('public.' || t) is not null and coalesce(obj_description(('public.' || t)::regclass, 'pg_class'), '') not like '%(migration 256)' then
      bad := bad || ('another table named ' || t || ' exists'); end if;
  end loop;
  for f in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('ml_tds_section', 'ml_schedule3_head', 'ml_task_history_rows', 'ml_open_task_items', 'ml_th_purchase_ledger', 'ml_th_sales_ledger', 'ml_th_gst_rate', 'ml_th_tds_section', 'ml_th_payroll_head', 'ml_th_schedule3', 'ml_th_gstr2b_match') loop
    if f.c not like '%(migration 256)' then bad := bad || ('another function named ' || f.proname || ' exists'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 256: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. per run, client and task (the bank's stay in ml_client_metrics and ml_predictions, as they are)
create table if not exists public.ml_task_metrics (
  run_id        bigint not null references public.ml_runs(id) on delete cascade,
  firm_id       uuid not null,
  client_id     text not null,
  task          text not null check (task in ('card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','schedule3')),
  status        text not null check (status in ('ok','skipped','failed')),
  error         text,
  suggest       boolean not null default false,  -- the task's suggestions are written (off: trained and measured only)
  examples      integer not null default 0,
  holdout       integer not null default 0,
  repeat_n      integer not null default 0,
  repeat_top1   real,
  all_top1      real,
  all_top3      real,
  coverage98    real,                            -- null while suggest is off
  threshold98   real,
  used_lines    integer not null default 0,
  used_accepted integer not null default 0,
  used_changed  integer not null default 0,
  used_autofill integer not null default 0,
  used_autofill_right integer not null default 0,
  predictions   integer not null default 0,
  seconds       real,
  model         jsonb not null default '{}',
  created_at    timestamptz not null default now(),
  primary key (run_id, firm_id, client_id, task)
);
comment on table public.ml_task_metrics is 'the nightly job''s metrics per run, client and task other than the bank (migration 256)';
create index if not exists ml_task_metrics_client on public.ml_task_metrics (firm_id, client_id, task, run_id desc);
create table if not exists public.ml_task_predictions (
  firm_id       uuid not null,
  client_id     text not null,
  task          text not null check (task in ('card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','schedule3')),
  item_ref      text not null,
  ledger        text not null,                   -- the answer (a ledger, a rate, a section, a head)
  certainty     real not null,
  top3          jsonb not null default '[]',
  model_version text not null,
  run_id        bigint references public.ml_runs(id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (firm_id, client_id, task, item_ref)
);
comment on table public.ml_task_predictions is 'the nightly job''s shadow-mode suggestions per client, task and item (migration 256)';
alter table public.ml_task_metrics enable row level security;
alter table public.ml_task_predictions enable row level security;
do $pol$
declare t text;
begin
  foreach t in array array['ml_task_metrics','ml_task_predictions'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_read') then
      execute format('create policy %I on public.%I for select to authenticated using (firm_id = (select public.my_firm()))', t || '_read', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_worker') then
      execute format('create policy %I on public.%I for all to ml_worker using (true) with check (true)', t || '_worker', t);
    end if;
  end loop;
end $pol$;
revoke all on public.ml_task_metrics, public.ml_task_predictions from public, anon, authenticated;
grant select on public.ml_task_metrics, public.ml_task_predictions to authenticated;
grant select, insert, update on public.ml_task_metrics to ml_worker;
grant select, insert, update, delete on public.ml_task_predictions to ml_worker;

-- 2. each task's history, one plain SQL function a task (each filters its own vouchers first: fast for a large client)
-- a real section code in a text ("TDS 194C Payable", "194Jprof" -> 194J, "194-IA"), the longest that the text starts with; else null
create or replace function public.ml_tds_section(p text)
returns text language sql immutable set search_path = public, pg_temp as $function$
  select (select s from unnest(array['192', '192A', '193', '194', '194A', '194B', '194BB', '194C', '194D', '194DA', '194E', '194EE', '194F', '194G', '194H', '194I', '194IA', '194IB', '194IC', '194J', '194K', '194LA', '194LB', '194LBA', '194LBB', '194LBC', '194LC', '194LD', '194M', '194N', '194O', '194P', '194Q', '194R', '194S', '194T', '195', '196A', '196B', '196C', '196D', '206C']) s
           where replace(replace(upper(substring(p from '(?i)(?<![0-9])(?:19[2-6]|206)(?![0-9])-?[a-z]*')), ' ', ''), '-', '') like s || '%' order by length(s) desc limit 1)
$function$;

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

create or replace function public.ml_th_purchase_ledger(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  with v as (select v.book_id, v.guid, v.day, coalesce(v.vtype, '') as vtype, coalesce(v.party, '') as party, coalesce(v.narration, '') as narration, coalesce(v.gstin, '') as gstin
               from tally_books b
               join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
               join tally_vouchers v on v.book_id = b.book_id and v.firm_id = p_firm
              where b.firm_id = p_firm and b.client_id = p_client and not coalesce(v.cancelled, false) and not coalesce(v.optional, false) and v.deleted_at is null
                and coalesce(v.source, '') <> 'fincom' and coalesce(v.origin, '') <> 'fincom' and v.fincom_id is null
                and v.vtype ~* 'purchase|journal'),
  t as materialized (select v.*, x.ledger, x.amt, g.name is not null as live, coalesce(g.gstin, '') as led_gstin, coalesce(g.pay_type, '') as pay_type,
                coalesce(g.pay_stat_type, '') as pay_stat_type, coalesce(g.tds_nature, '') as tds_nature,
                array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null) as grp,
                x.ledger ~* 'suspense' or coalesce(g.parent, '') ~* 'suspense' or coalesce(array_to_string(g.chain, '|'), '') ~* 'suspense' as susp
           from (select l.book_id, l.guid, l.ledger, sum(l.amount) as amt from tally_lines l join v using (book_id, guid) where l.firm_id = p_firm group by 1, 2, 3) x
           join v using (book_id, guid)
           left join tally_ledgers g on g.book_id = x.book_id and g.name = x.ledger and g.deleted_at is null
          where x.amt <> 0),
  w as (select t.book_id, t.guid, t.day, t.vtype, t.party, t.narration, t.gstin,
               (array_agg(t.ledger order by t.amt, t.ledger) filter (where t.amt < 0 and t.live and not t.susp
                  and t.grp && array['Purchase Accounts', 'Direct Expenses', 'Indirect Expenses', 'Fixed Assets']))[1] as label,
               (array_agg(t.amt order by t.amt, t.ledger) filter (where t.amt < 0 and t.live and not t.susp
                  and t.grp && array['Purchase Accounts', 'Direct Expenses', 'Indirect Expenses', 'Fixed Assets']))[1] as amt,
               (array_agg(t.ledger order by t.amt desc, t.ledger) filter (where t.amt > 0 and t.grp && array['Sundry Creditors']))[1] as cr,
               (array_agg(t.led_gstin order by t.amt desc, t.ledger) filter (where t.amt > 0 and t.grp && array['Sundry Creditors']))[1] as cr_gstin
          from t group by t.book_id, t.guid, t.day, t.vtype, t.party, t.narration, t.gstin)
  select jsonb_build_object('narr', left(w.narration, 160), 'party', coalesce(nullif(w.party, ''), w.cr, ''), 'gstin', coalesce(nullif(w.gstin, ''), w.cr_gstin, ''),
           'amt', abs(w.amt), 'vtype', w.vtype, 'date', w.day::text),
         w.label, 'tally_history'::text, w.day::timestamptz, 'tally:' || w.book_id || ':' || w.guid
    from w where w.label is not null and (w.vtype ~* 'purchase' or w.cr is not null)
$function$;
comment on function public.ml_th_purchase_ledger(uuid, text) is 'a client''s own Tally history as labelled examples of purchase_ledger (migration 256)';

create or replace function public.ml_th_sales_ledger(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  with v as (select v.book_id, v.guid, v.day, coalesce(v.vtype, '') as vtype, coalesce(v.party, '') as party, coalesce(v.narration, '') as narration, coalesce(v.gstin, '') as gstin
               from tally_books b
               join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
               join tally_vouchers v on v.book_id = b.book_id and v.firm_id = p_firm
              where b.firm_id = p_firm and b.client_id = p_client and not coalesce(v.cancelled, false) and not coalesce(v.optional, false) and v.deleted_at is null
                and coalesce(v.source, '') <> 'fincom' and coalesce(v.origin, '') <> 'fincom' and v.fincom_id is null
                and v.vtype ~* 'sale' and v.vtype !~* 'purchase|order'),
  t as materialized (select v.*, x.ledger, x.amt, g.name is not null as live, coalesce(g.gstin, '') as led_gstin, coalesce(g.pay_type, '') as pay_type,
                coalesce(g.pay_stat_type, '') as pay_stat_type, coalesce(g.tds_nature, '') as tds_nature,
                array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null) as grp,
                x.ledger ~* 'suspense' or coalesce(g.parent, '') ~* 'suspense' or coalesce(array_to_string(g.chain, '|'), '') ~* 'suspense' as susp
           from (select l.book_id, l.guid, l.ledger, sum(l.amount) as amt from tally_lines l join v using (book_id, guid) where l.firm_id = p_firm group by 1, 2, 3) x
           join v using (book_id, guid)
           left join tally_ledgers g on g.book_id = x.book_id and g.name = x.ledger and g.deleted_at is null
          where x.amt <> 0),
  w as (select t.book_id, t.guid, t.day, t.vtype, t.party, t.narration, t.gstin,
               (array_agg(t.ledger order by t.amt desc, t.ledger) filter (where t.amt > 0 and t.live and not t.susp
                  and t.grp && array['Sales Accounts', 'Direct Incomes', 'Indirect Incomes']))[1] as label,
               (array_agg(t.amt order by t.amt desc, t.ledger) filter (where t.amt > 0 and t.live and not t.susp
                  and t.grp && array['Sales Accounts', 'Direct Incomes', 'Indirect Incomes']))[1] as amt,
               (array_agg(t.ledger order by t.amt, t.ledger) filter (where t.amt < 0 and t.grp && array['Sundry Debtors']))[1] as dr,
               (array_agg(t.led_gstin order by t.amt, t.ledger) filter (where t.amt < 0 and t.grp && array['Sundry Debtors']))[1] as dr_gstin
          from t group by t.book_id, t.guid, t.day, t.vtype, t.party, t.narration, t.gstin)
  select jsonb_build_object('narr', left(w.narration, 160), 'party', coalesce(nullif(w.party, ''), w.dr, ''), 'gstin', coalesce(nullif(w.gstin, ''), w.dr_gstin, ''),
           'amt', abs(w.amt), 'vtype', w.vtype, 'date', w.day::text),
         w.label, 'tally_history'::text, w.day::timestamptz, 'tally:' || w.book_id || ':' || w.guid
    from w where w.label is not null
$function$;
comment on function public.ml_th_sales_ledger(uuid, text) is 'a client''s own Tally history as labelled examples of sales_ledger (migration 256)';

create or replace function public.ml_th_gst_rate(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  with v as (select v.book_id, v.guid, v.day, coalesce(v.vtype, '') as vtype, coalesce(v.party, '') as party, coalesce(v.narration, '') as narration, coalesce(v.gstin, '') as gstin
               from tally_books b
               join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
               join tally_vouchers v on v.book_id = b.book_id and v.firm_id = p_firm
              where b.firm_id = p_firm and b.client_id = p_client and not coalesce(v.cancelled, false) and not coalesce(v.optional, false) and v.deleted_at is null
                and coalesce(v.source, '') <> 'fincom' and coalesce(v.origin, '') <> 'fincom' and v.fincom_id is null)
  -- each item line's own rate (never a ledger line's, never a bill's blended rate; never 0 or none)
  select jsonb_build_object('narr', left(coalesce(i.item, ''), 160), 'party', v.party, 'gstin', v.gstin, 'hsn', coalesce(i.hsn, ''), 'amt', abs(coalesce(i.taxable, 0)),
           'vtype', v.vtype, 'date', v.day::text),
         trim_scale(i.gst_rate)::text, 'tally_history'::text, v.day::timestamptz, 'item:' || i.book_id || ':' || i.guid || ':' || i.line_no
    from tally_item_lines i join v using (book_id, guid)
   where i.firm_id = p_firm and i.gone_at is null and i.gst_rate > 0
$function$;
comment on function public.ml_th_gst_rate(uuid, text) is 'a client''s own Tally history as labelled examples of gst_rate (migration 256)';

create or replace function public.ml_th_tds_section(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  with v as (select v.book_id, v.guid, v.day, coalesce(v.vtype, '') as vtype, coalesce(v.party, '') as party, coalesce(v.narration, '') as narration, coalesce(v.gstin, '') as gstin
               from tally_books b
               join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
               join tally_vouchers v on v.book_id = b.book_id and v.firm_id = p_firm
              where b.firm_id = p_firm and b.client_id = p_client and not coalesce(v.cancelled, false) and not coalesce(v.optional, false) and v.deleted_at is null
                and coalesce(v.source, '') <> 'fincom' and coalesce(v.origin, '') <> 'fincom' and v.fincom_id is null
                and (exists (select 1 from tally_tds_lines d where d.book_id = v.book_id and d.guid = v.guid and d.gone_at is null)
                     or exists (select 1 from tally_lines l where l.book_id = v.book_id and l.guid = v.guid and l.ledger ~* '\mtds\M'))),
  t as materialized (select v.*, x.ledger, x.amt, g.name is not null as live, coalesce(g.gstin, '') as led_gstin, coalesce(g.pay_type, '') as pay_type,
                coalesce(g.pay_stat_type, '') as pay_stat_type, coalesce(g.tds_nature, '') as tds_nature,
                array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null) as grp,
                x.ledger ~* 'suspense' or coalesce(g.parent, '') ~* 'suspense' or coalesce(array_to_string(g.chain, '|'), '') ~* 'suspense' as susp
           from (select l.book_id, l.guid, l.ledger, sum(l.amount) as amt from tally_lines l join v using (book_id, guid) where l.firm_id = p_firm group by 1, 2, 3) x
           join v using (book_id, guid)
           left join tally_ledgers g on g.book_id = x.book_id and g.name = x.ledger and g.deleted_at is null
          where x.amt <> 0),
  w as materialized (select t.book_id, t.guid,
               (array_agg(t.ledger order by t.amt, t.ledger) filter (where t.amt < 0 and not (t.grp && array['Duties & Taxes', 'Bank Accounts', 'Cash-in-Hand'])))[1] as e_ledger,
               (array_agg(t.amt order by t.amt, t.ledger) filter (where t.amt < 0 and not (t.grp && array['Duties & Taxes', 'Bank Accounts', 'Cash-in-Hand'])))[1] as e_amt,
               (array_agg(t.tds_nature order by t.amt, t.ledger) filter (where t.amt < 0 and not (t.grp && array['Duties & Taxes', 'Bank Accounts', 'Cash-in-Hand'])))[1] as e_nature,
               (array_agg(t.ledger order by t.amt desc, t.ledger) filter (where t.amt > 0 and t.grp && array['Sundry Creditors']))[1] as cr
          from t group by t.book_id, t.guid),
  r as (
    -- Tally's own TDS detail: its section, else the section in its TDS ledger's name
    select jsonb_build_object('narr', left(v.narration, 160), 'party', coalesce(nullif(d.party, ''), v.party), 'nature', coalesce(d.nature, ''), 'ledger', coalesce(d.ledger, ''),
             'amt', abs(coalesce(d.assessable, d.amount, 0)), 'vtype', v.vtype, 'date', v.day::text) as f,
           coalesce(ml_tds_section(d.section), ml_tds_section(d.ledger)) as s, v.day, 'tdsl:' || d.book_id || ':' || d.guid || ':' || d.line_no as ref
      from tally_tds_lines d join v on v.book_id = d.book_id and v.guid = d.guid
     where d.firm_id = p_firm and d.gone_at is null and coalesce(d.ledger, '') !~* 'suspense'
    union all
    -- no TDS detail: the credit line on a TDS ledger (Duties & Taxes, named TDS), the section in that ledger's name
    select jsonb_build_object('narr', left(t.narration, 160), 'party', coalesce(nullif(t.party, ''), w.cr, ''), 'nature', coalesce(w.e_nature, ''), 'ledger', coalesce(w.e_ledger, ''),
             'amt', abs(coalesce(w.e_amt, 0)), 'vtype', t.vtype, 'date', t.day::text),
           ml_tds_section(t.ledger), t.day, 'tally:' || t.book_id || ':' || t.guid || ':' || t.ledger
      from t join w on w.book_id = t.book_id and w.guid = t.guid
     where t.amt > 0 and t.live and not t.susp and t.grp && array['Duties & Taxes'] and t.ledger ~* '\mtds\M'
       and not exists (select 1 from tally_tds_lines d where d.book_id = t.book_id and d.guid = t.guid and d.gone_at is null))
  -- a row with no real section code is no example
  select r.f, r.s, 'tally_history'::text, r.day::timestamptz, r.ref from r where r.s is not null
$function$;
comment on function public.ml_th_tds_section(uuid, text) is 'a client''s own Tally history as labelled examples of tds_section (migration 256)';

create or replace function public.ml_th_payroll_head(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  with v as (select v.book_id, v.guid, v.day, coalesce(v.vtype, '') as vtype, coalesce(v.party, '') as party, coalesce(v.narration, '') as narration, coalesce(v.gstin, '') as gstin
               from tally_books b
               join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
               join tally_vouchers v on v.book_id = b.book_id and v.firm_id = p_firm
              where b.firm_id = p_firm and b.client_id = p_client and not coalesce(v.cancelled, false) and not coalesce(v.optional, false) and v.deleted_at is null
                and coalesce(v.source, '') <> 'fincom' and coalesce(v.origin, '') <> 'fincom' and v.fincom_id is null
                and v.vtype ~* 'payroll'),
  t as materialized (select v.*, x.ledger, x.amt, g.name is not null as live, coalesce(g.gstin, '') as led_gstin, coalesce(g.pay_type, '') as pay_type,
                coalesce(g.pay_stat_type, '') as pay_stat_type, coalesce(g.tds_nature, '') as tds_nature,
                array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null) as grp,
                x.ledger ~* 'suspense' or coalesce(g.parent, '') ~* 'suspense' or coalesce(array_to_string(g.chain, '|'), '') ~* 'suspense' as susp
           from (select l.book_id, l.guid, l.ledger, sum(l.amount) as amt from tally_lines l join v using (book_id, guid) where l.firm_id = p_firm group by 1, 2, 3) x
           join v using (book_id, guid)
           left join tally_ledgers g on g.book_id = x.book_id and g.name = x.ledger and g.deleted_at is null
          where x.amt <> 0)
  select jsonb_build_object('narr', left(t.ledger, 160), 'party', t.pay_type, 'nature', t.pay_stat_type, 'amt', abs(t.amt), 'vtype', t.vtype, 'date', t.day::text),
         t.ledger, 'tally_history'::text, t.day::timestamptz, 'tally:' || t.book_id || ':' || t.guid || ':' || t.ledger
    from t where t.pay_type <> '' and t.live and not t.susp
$function$;
comment on function public.ml_th_payroll_head(uuid, text) is 'a client''s own Tally history as labelled examples of payroll_head (migration 256)';

create or replace function public.ml_th_schedule3(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  select s.f, s.h, 'tally_history'::text, s.at, 'ledger:' || s.name
    from (select distinct on (g.name) g.name, coalesce(g.seen_at, b.ledgers_at, now()) as at,
                 jsonb_build_object('narr', left(g.name, 160), 'party', coalesce(g.parent, ''), 'chain', array_to_string(g.chain, ' > '), 'vtype', coalesce(g.primary_group, '')) as f,
                 ml_schedule3_head(g.name, array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null)) as h
            from tally_books b
            join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
            join tally_ledgers g on g.book_id = b.book_id and g.firm_id = p_firm
           where b.firm_id = p_firm and b.client_id = p_client and g.deleted_at is null and coalesce(g.merged_into, '') = ''
             and g.name !~* 'suspense' and coalesce(g.parent, '') !~* 'suspense' and coalesce(array_to_string(g.chain, '|'), '') !~* 'suspense'
           order by g.name, b.from_date desc nulls last) s
   where s.h is not null
$function$;
comment on function public.ml_th_schedule3(uuid, text) is 'a client''s own Tally history as labelled examples of schedule3 (migration 256)';

create or replace function public.ml_th_gstr2b_match(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  select jsonb_build_object('narr', left(d.pair_id, 300), 'party', d.gstin, 'date', d.at::date::text), d.decision, 'tally_history'::text, d.at,
         '2b:' || d.gstin || ':' || d.fy || ':' || left(d.pair_id, 200)
    from gst_2b_decisions d
    join gst_2b_inputs i on i.firm_id = d.firm_id and i.gstin = d.gstin and i.fy = d.fy and i.side = 'books' and i.period = ''
    join clients c on c.id = i.client_id and c.firm_id = i.firm_id and not coalesce(c.deleted, false)
   where d.firm_id = p_firm and i.client_id = p_client
$function$;
comment on function public.ml_th_gstr2b_match(uuid, text) is 'a client''s own Tally history as labelled examples of gstr2b_match (migration 256)';

create or replace function public.ml_task_history_rows(p_firm uuid, p_client text, p_task text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language plpgsql stable security definer set search_path = public, pg_temp as $function$
begin
  if p_task = 'purchase_ledger' then return query select * from ml_th_purchase_ledger(p_firm, p_client);
  elsif p_task = 'sales_ledger' then return query select * from ml_th_sales_ledger(p_firm, p_client);
  elsif p_task = 'gst_rate' then return query select * from ml_th_gst_rate(p_firm, p_client);
  elsif p_task = 'tds_section' then return query select * from ml_th_tds_section(p_firm, p_client);
  elsif p_task = 'payroll_head' then return query select * from ml_th_payroll_head(p_firm, p_client);
  elsif p_task = 'schedule3' then return query select * from ml_th_schedule3(p_firm, p_client);
  elsif p_task = 'gstr2b_match' then return query select * from ml_th_gstr2b_match(p_firm, p_client);
  end if;
end $function$;
comment on function public.ml_task_history_rows(uuid, text, text) is 'a client''s own Tally history as labelled examples of one task (migration 256)';

-- 3. what tonight's model scores, per task: draft bills, open sales invoices (and their items), every ledger
create or replace function public.ml_open_task_items(p_firm uuid, p_client text, p_task text)
returns table (item_ref text, features jsonb)
language sql stable security definer set search_path = public, pg_temp as $function$
  with r as (select x.kind, x.data, coalesce(x.data->'x', '{}'::jsonb) as d from records x
              where p_task in ('purchase_ledger', 'sales_ledger', 'gst_rate') and x.firm_id = p_firm and x.client_id = p_client
                and not coalesce(x.deleted, false) and jsonb_typeof(x.data) = 'object'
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
  select h.item_ref, h.features from ml_th_schedule3(p_firm, p_client) h where p_task = 'schedule3'
$function$;
comment on function public.ml_open_task_items(uuid, text, text) is 'what the nightly job scores for one task: draft bills, open invoices, ledgers (migration 256)';
comment on function public.ml_tds_section(text) is 'a real TDS section code in a text (migration 256)';
comment on function public.ml_schedule3_head(text, text[]) is 'a ledger''s Schedule III head by Tally''s groups (migration 256)';

-- grants: the worker and service_role run the two; nobody the rest (the definer functions call them as their owner)
revoke all on function public.ml_tds_section(text), public.ml_schedule3_head(text, text[]), public.ml_th_purchase_ledger(uuid, text), public.ml_th_sales_ledger(uuid, text), public.ml_th_gst_rate(uuid, text), public.ml_th_tds_section(uuid, text), public.ml_th_payroll_head(uuid, text), public.ml_th_schedule3(uuid, text), public.ml_th_gstr2b_match(uuid, text), public.ml_task_history_rows(uuid, text, text), public.ml_open_task_items(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ml_task_history_rows(uuid, text, text), public.ml_open_task_items(uuid, text, text) to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function public.ml_tds_section(text), public.ml_schedule3_head(text, text[]), public.ml_th_purchase_ledger(uuid, text), public.ml_th_sales_ledger(uuid, text), public.ml_th_gst_rate(uuid, text), public.ml_th_tds_section(uuid, text), public.ml_th_payroll_head(uuid, text), public.ml_th_schedule3(uuid, text), public.ml_th_gstr2b_match(uuid, text) from service_role;
    grant execute on function public.ml_task_history_rows(uuid, text, text), public.ml_open_task_items(uuid, text, text) to service_role;
    grant select on public.ml_task_metrics, public.ml_task_predictions to service_role;
  end if;
end $svc$;

commit;
