-- migration-257 (next-ml-shared, 19-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first, after 246, 249 and 252). Numbered 257: 256 is the highest on origin's branches.
-- Why (the owner, 19-Dec-2026, the month plan's Week 2: "ok"): a shared generic model gives every client, new ones too,
-- ledger suggestions from patterns that hold for any business (ESIC challan -> ESI Payable, bank charges, electricity).
-- Owner's standing rules: each client's data trains only its own model; the shared model holds generic patterns only;
-- data stays in Mumbai (this database).
-- What 257 does (add-only: two new tables, two new functions; nothing existing is changed):
--   1. ml_canonical_head(name, groups): a ledger's KIND (a canonical head: Electricity, Telephone/Internet, Fuel, Software
--      Expenses, Bank Charges, Interest Received, Fixed Deposit, ESI Payable, PF Payable, TDS Payable, GST Cash Ledger,
--      PT Payable, Salary Payable, Staff Reimbursement, Rent) by rules on its Tally group plus name keywords; else null
--      (a ledger with no head is left out of the shared model entirely).
--   2. ml_client_heads(firm, client): each live ledger of the client's Tally books with its head (null: none). The job
--      maps a client's labels to heads with it, and a predicted head back to THAT client's own ledger.
--   3. ml_shared_patterns: the shared model. A generic narration token (or two), a direction and a head; how many
--      different clients support it (never under 3, a check: the owner's rule of 20-Dec-2026), lines, share, the usual
--      voucher type. NO firm or client column, no amounts, no ledger or party names (the head is one of the fixed list;
--      the job drops a payee's name words before counting), the token letters only (a check: never a number); the job
--      takes tokens ONLY from its reviewed allow-list of generic words (server/ml-nightly/shared_words.txt). Read and
--      written by ml_worker (and service_role) only: no signed-in user reads it.
--   4. ml_shared_predictions: per client and open bank line, the shared model's head mapped to the client's own ledger
--      (certainty capped at 0.979: never auto-filled). RLS as 249's ml_predictions: a firm reads its own rows only.
--   5. ml_shared_metrics: one row a night for the shared model (its holdout precision and coverage, patterns, clients,
--      cold-start clients served, status ok / rolled_back / failed). ml_worker and service_role only (no firm in it).
--   6. Automatic rollback (20-Dec-2026, "Ok for all 3"): ml_client_metrics.status and ml_task_metrics.status also allow
--      'rolled_back' (a night whose model measured worse than the last good one; its suggestions were not written). The
--      two status checks are replaced by the same list plus that value (widened only; every existing row still passes).
--   7. ml_bank_line_links(firm, client): the bank lines whose ledger is certain (a bill / invoice / TDS link, or Tally's
--      read-back after posting), for the job to weigh those examples more (ml_worker, service_role). ml_client_heads also
--      says which ledgers are parking (under Suspense A/c), never learnt from.
-- Amended 20-Dec-2026 (still not run): firms -> clients (3+ different clients), 5, 6 and 7 added.
-- One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public, pg_temp. A table or function of the same
-- name not made by this migration stops it: nothing is changed.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}'; t text; f record;
begin
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then bad := bad || 'role ml_worker is missing (run migration 249 first)'::text; end if;
  foreach t in array array['ml_runs','tally_books','tally_ledgers','clients','records'] loop
    if to_regclass('public.' || t) is null then bad := bad || ('table public.' || t || ' is missing'); end if;
  end loop;
  foreach t in array array['name','parent','chain','primary_group','deleted_at','merged_into'] loop
    if to_regclass('public.tally_ledgers') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_ledgers' and column_name = t) then
      bad := bad || ('column tally_ledgers.' || t || ' is missing'); end if;
  end loop;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function my_firm is missing'::text; end if;
  foreach t in array array['ml_shared_patterns', 'ml_shared_predictions', 'ml_shared_metrics'] loop
    if to_regclass('public.' || t) is not null and coalesce(obj_description(('public.' || t)::regclass, 'pg_class'), '') not like '%(migration 257)' then
      bad := bad || ('another table named ' || t || ' exists'); end if;
  end loop;
  for f in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('ml_canonical_head', 'ml_client_heads', 'ml_bank_line_links') loop
    if f.c not like '%(migration 257)' then bad := bad || ('another function named ' || f.proname || ' exists'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 257: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. a ledger's canonical head, from Tally's reserved groups up its chain plus words in its name; else null
create or replace function public.ml_canonical_head(p_name text, p_grp text[])
returns text language sql immutable set search_path = public, pg_temp as $function$
  select case
    when coalesce(p_name, '') ~* 'suspense' or coalesce(array_to_string(p_grp, '|'), '') ~* 'suspense' then null
    when p_name ~* 'fixed deposit|term deposit|\mf\.?d\.?r?\M' and p_grp && array['Bank Accounts', 'Deposits (Asset)', 'Investments', 'Loans & Advances (Asset)', 'Current Assets'] then 'Fixed Deposit'
    when p_name ~* 'cash ledger|electronic cash|\mgst\M.*\mcash\M' and p_grp && array['Duties & Taxes', 'Current Assets', 'Loans & Advances (Asset)'] then 'GST Cash Ledger'
    when p_grp && array['Duties & Taxes', 'Current Liabilities', 'Provisions'] then case
      when p_name ~* '\mesic?\M|state insurance' then 'ESI Payable'
      when p_name ~* '\me?pf\M|provident' then 'PF Payable'
      when p_name ~* '\mtds\M' then 'TDS Payable'
      when p_name ~* 'professional tax|prof\.? tax|\mp\.? ?tax\M|\mpt\M' then 'PT Payable'
      when p_name ~* 'reimburs' then 'Staff Reimbursement'
      when p_name ~* 'salar|wage' then 'Salary Payable' end
    when p_grp && array['Direct Expenses', 'Indirect Expenses'] then case
      when p_name ~* 'reimburs' then 'Staff Reimbursement'
      when p_name ~* 'bank charge|bank commission|bank fee' then 'Bank Charges'
      when p_name ~* 'electric' then 'Electricity'
      when p_name ~* 'telephone|\mphone|mobile|internet|broadband|communication' then 'Telephone/Internet'
      when p_name ~* 'fuel|petrol|diesel' then 'Fuel'
      when p_name ~* 'software|subscription' then 'Software Expenses'
      when p_name ~* '\mrent' and p_name !~* 'allowance|\mhra\M' then 'Rent' end
    when p_grp && array['Direct Incomes', 'Indirect Incomes'] and p_name ~* 'interest' then 'Interest Received'
  end
$function$;
comment on function public.ml_canonical_head(text, text[]) is 'a ledger''s canonical head (its kind) by Tally''s groups and name words (migration 257)';

-- 2. a client's live ledgers with their head (null: none) and whether it is parking (under Suspense A/c), the newest
-- book's group where a name is in two books
create or replace function public.ml_client_heads(p_firm uuid, p_client text)
returns table (ledger text, head text, parking boolean)
language sql stable security definer set search_path = public, pg_temp as $function$
  select distinct on (g.name) g.name, ml_canonical_head(g.name, array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null)),
         coalesce(array_to_string(array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null), '|'), '') ~* 'suspense'

    from tally_books b
    join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
    join tally_ledgers g on g.book_id = b.book_id and g.firm_id = p_firm
   where b.firm_id = p_firm and b.client_id = p_client and g.deleted_at is null and coalesce(g.merged_into, '') = ''
   order by g.name, b.from_date desc nulls last
$function$;
comment on function public.ml_client_heads(uuid, text) is 'a client''s live ledgers with their canonical head, for the nightly job (migration 257)';

-- 7. known matches: a client's bank lines whose ledger is certain - linked to a bill, an invoice or a TDS payment, or
-- confirmed by Tally's read-back after posting (records bank_rows: billId, salesIds / sal, tdsAtPay, postVerified)
create or replace function public.ml_bank_line_links(p_firm uuid, p_client text)
returns table (item_ref text, ledger text, link text)
language sql stable security definer set search_path = public, pg_temp as $function$
  select distinct on (l.ref) l.ref, l.e->>'ledger', l.k
    from (select x.id, e, coalesce(nullif(e->>'fp', ''), e->>'id') as ref,
                 case when coalesce(e->>'postVerified', '') = 'true' then 'tally'
                      when coalesce(e->>'billId', '') not in ('', 'null') then 'bill'
                      when (jsonb_typeof(e->'salesIds') = 'array' and jsonb_array_length(e->'salesIds') > 0) or jsonb_typeof(e->'sal') = 'object' then 'invoice'
                      when (e->>'tdsAtPay') ~ '^[0-9]+(\.[0-9]+)?$' and (e->>'tdsAtPay')::numeric > 0 then 'tds' end as k
            from records x, jsonb_array_elements(case when jsonb_typeof(x.data->'rows') = 'array' then x.data->'rows' else '[]'::jsonb end) e
           where x.firm_id = p_firm and x.client_id = p_client and x.kind = 'bank_rows' and not coalesce(x.deleted, false)) l
   where coalesce(l.ref, '') <> '' and l.k is not null and coalesce(l.e->>'ledger', '') <> ''
   order by l.ref, l.id
$function$;
comment on function public.ml_bank_line_links(uuid, text) is 'a client''s bank lines whose ledger a link or Tally''s read-back makes certain, for the nightly job (migration 257)';

-- 3. the shared model: generic patterns only, each supported by 3 or more different clients; nothing that names a firm or a client
create table if not exists public.ml_shared_patterns (
  token         text not null check (token ~ '^[a-z]{2,}( [a-z]{2,})?$'),   -- letters only (the job's allow-list words): never a number, amount or account
  dir           text not null check (dir in ('in', 'out')),
  head          text not null check (head in ('Electricity','Telephone/Internet','Fuel','Software Expenses','Bank Charges','Interest Received','Fixed Deposit',
                                              'ESI Payable','PF Payable','TDS Payable','GST Cash Ledger','PT Payable','Salary Payable','Staff Reimbursement','Rent')),
  clients       integer not null check (clients >= 3),                       -- seen in 3+ different clients (the owner's rule)
  lines         integer not null check (lines >= clients),
  share         real not null check (share between 0 and 1),                 -- of all lines with this token and direction
  vtype         text check (vtype in ('Receipt', 'Payment', 'Contra')),
  model_version text not null,
  created_at    timestamptz not null default now(),
  primary key (token, dir, head)
);
comment on table public.ml_shared_patterns is 'the shared generic model: token -> canonical head, each supported by 3+ clients, no firm or client data (migration 257)';
create table if not exists public.ml_shared_predictions (
  firm_id       uuid not null,
  client_id     text not null,
  item_ref      text not null,
  ledger        text not null,                                               -- the client's own ledger of that head
  head          text not null,
  certainty     real not null check (certainty between 0 and 0.979),         -- never 98%: never auto-filled
  model_version text not null,
  run_id        bigint references public.ml_runs(id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (firm_id, client_id, item_ref)
);
comment on table public.ml_shared_predictions is 'the shared model''s suggestions per client and open bank line (migration 257)';
create table if not exists public.ml_shared_metrics (
  run_id        bigint primary key references public.ml_runs(id) on delete cascade,
  status        text not null check (status in ('ok', 'rolled_back', 'failed')),
  error         text,
  patterns      integer not null default 0,
  clients       integer not null default 0,
  holdout       integer not null default 0,                                  -- every client's last 20% by date
  coverage      real,                                                        -- of those, the share it suggested a head for
  precision     real,                                                        -- of those suggested, the share right
  predictions   integer not null default 0,
  cold_clients  integer not null default 0,                                  -- clients whose own model had too few examples
  cold_served   integer not null default 0,                                  -- of them, with a shared suggestion
  model         jsonb not null default '{}',
  created_at    timestamptz not null default now()
);
comment on table public.ml_shared_metrics is 'the shared model''s nightly measure and status (migration 257)';
-- 6. 'rolled_back' allowed (widened: the same values plus it)
do $chk$
declare t text;
begin
  foreach t in array array['ml_client_metrics', 'ml_task_metrics'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I drop constraint if exists %I', t, t || '_status_check');
      execute format('alter table public.%I add constraint %I check (status in (''ok'', ''skipped'', ''failed'', ''rolled_back''))', t, t || '_status_check');
    end if;
  end loop;
end $chk$;
alter table public.ml_shared_patterns enable row level security;
alter table public.ml_shared_metrics enable row level security;
alter table public.ml_shared_predictions enable row level security;
do $pol$
declare t text;
begin
  -- (no read policy for signed-in users on ml_shared_patterns: the app reads ml_shared_predictions, its own firm's rows)
  drop policy if exists ml_shared_patterns_read on public.ml_shared_patterns;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ml_shared_predictions' and policyname = 'ml_shared_predictions_read') then
    create policy ml_shared_predictions_read on public.ml_shared_predictions for select to authenticated using (firm_id = (select public.my_firm()));
  end if;
  foreach t in array array['ml_shared_patterns', 'ml_shared_predictions', 'ml_shared_metrics'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_worker') then
      execute format('create policy %I on public.%I for all to ml_worker using (true) with check (true)', t || '_worker', t);
    end if;
  end loop;
end $pol$;

-- grants: explicit; readers select, the worker writes; the helper for nobody (the definer function calls it as owner)
revoke all on public.ml_shared_patterns, public.ml_shared_predictions, public.ml_shared_metrics from public, anon, authenticated;
grant select on public.ml_shared_predictions to authenticated;
grant select, insert, delete on public.ml_shared_patterns, public.ml_shared_predictions to ml_worker;
grant select, insert on public.ml_shared_metrics to ml_worker;
revoke all on function public.ml_canonical_head(text, text[]), public.ml_client_heads(uuid, text), public.ml_bank_line_links(uuid, text) from public, anon, authenticated;
grant execute on function public.ml_client_heads(uuid, text), public.ml_bank_line_links(uuid, text) to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function public.ml_canonical_head(text, text[]) from service_role;
    grant execute on function public.ml_client_heads(uuid, text), public.ml_bank_line_links(uuid, text) to service_role;
    revoke all on public.ml_shared_metrics from service_role;
    grant select on public.ml_shared_patterns, public.ml_shared_predictions, public.ml_shared_metrics to service_role;
  end if;
end $svc$;

commit;
