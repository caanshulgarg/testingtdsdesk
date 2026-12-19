-- migration-249 (next-ml-nightly, 19-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first). Numbered 249: 245-248 are held.
-- Why (the ML plan, phase 1, shadow mode): a nightly job on FinCom's own server in Mumbai (server/ml-nightly/train.py)
-- trains one model per client from ml_training_rows (migration 246) and writes what it would suggest, how right it was,
-- and what it learnt. Nothing here changes a bank line: the app does not read these tables yet.
-- What 249 does:
--   1. ml_runs: one row per night (started, finished, status, error, counts).
--   2. ml_client_metrics: per run and client: examples, repeat-entry and all-entry accuracy, top-3, coverage at >=98%
--      with its threshold, drift, where last night's suggestions were used (accepted / changed / would auto-fill), and the
--      model's small summary (its party patterns; never the raw lines).
--   3. ml_learned: per run and client, what changed since the last run: a new, corrected or forgotten pattern, its source.
--   4. ml_predictions: per client and line (item_ref, the line's fp): the ledger the model would suggest, its certainty.
--   5. ml_open_bank_lines(): the open bank lines of a client (records bank_rows in attention / suggested, or ready
--      that FinCom set, never one the person already set), once per line, as the features the page sends with an
--      example; for the worker only.
--   6. Role ml_worker (NOLOGIN; the owner gives it a password from the dashboard): reads ml_training_rows (an RLS
--      policy shows it only rows a trainer may learn from: never Suspense, undo, ignore, reject or FinCom's own posts),
--      ml_predictions, and the open lines through 5; writes the four tables. Nothing else.
-- RLS: a firm's members read their own firm's rows; ml_runs shows only its time and status. Only ml_worker writes, and
-- service_role (Supabase's admin role, which bypasses RLS and gets table rights by default).
-- Add-only and idempotent. One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public, pg_temp.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  if to_regclass('public.ml_examples') is null then bad := bad || 'table public.ml_examples is missing (run migration 246 first)'::text; end if;
  if to_regclass('public.ml_training_rows') is null then bad := bad || 'view public.ml_training_rows is missing (run migration 246 first)'::text; end if;
  if to_regclass('public.records') is null then bad := bad || 'table public.records is missing'::text; end if;
  if to_regclass('public.ml_runs') is not null and not exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'ml_runs' and column_name = 'clients_failed') then
    bad := bad || 'another table named ml_runs exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 249: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

do $role$
begin
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then create role ml_worker nologin; end if;
end $role$;
alter role ml_worker set statement_timeout = '120s';

-- 1. one row per night
create table if not exists public.ml_runs (
  id             bigint generated always as identity primary key,
  started_at     timestamptz not null default now(),
  finished_at    timestamptz,
  status         text not null default 'running' check (status in ('running','ok','partial','failed')),
  error          text,
  model_version  text,
  clients_ok     integer not null default 0,
  clients_failed integer not null default 0,
  examples       integer not null default 0,
  predictions    integer not null default 0
);

-- 2. per run and client
create table if not exists public.ml_client_metrics (
  run_id        bigint not null references public.ml_runs(id) on delete cascade,
  firm_id       uuid not null,
  client_id     text not null,
  status        text not null check (status in ('ok','skipped','failed')),
  error         text,
  examples      integer not null default 0,
  holdout       integer not null default 0,   -- the last 20% by date, scored by a model trained on the rest
  repeat_n      integer not null default 0,   -- holdout lines of a party seen before
  repeat_top1   real,
  all_top1      real,
  all_top3      real,
  coverage98    real,                          -- share of holdout lines at or above threshold98 (measured on the holdout it was chosen on)
  threshold98   real,                          -- the lowest certainty at which the holdout lines at or above it (ties included) were >= 98% right
  drift         boolean not null default false,
  drift_why     text,
  used_lines    integer not null default 0,   -- last run's suggestions decided since by a person
  used_accepted integer not null default 0,
  used_changed  integer not null default 0,
  used_autofill integer not null default 0,   -- would have been auto-filled (>= last run's threshold98); shadow mode: none was
  used_autofill_right integer not null default 0, -- of those, the person chose the same ledger (the out-of-sample check)
  predictions   integer not null default 0,
  seconds       real,
  model         jsonb not null default '{}',  -- the model's summary: party patterns, ledgers, version (never raw lines)
  created_at    timestamptz not null default now(),
  primary key (run_id, firm_id, client_id)
);
alter table public.ml_client_metrics add column if not exists used_autofill_right integer not null default 0;
comment on column public.ml_client_metrics.coverage98 is 'share of holdout lines at or above threshold98, measured on the holdout it was chosen on (used_autofill_right is the next night''s out-of-sample check)';
create index if not exists ml_client_metrics_client on public.ml_client_metrics (firm_id, client_id, run_id desc);

-- 3. what was learnt, per run and client
create table if not exists public.ml_learned (
  id         bigint generated always as identity primary key,
  run_id     bigint not null references public.ml_runs(id) on delete cascade,
  firm_id    uuid not null,
  client_id  text not null,
  kind       text not null check (kind in ('new','corrected','forgotten')),
  pattern    text not null,                    -- the party key and direction, e.g. "upi:demo payee / out"
  ledger     text,                             -- what it goes to now (null: forgotten)
  was_ledger text,                             -- what it went to before (null: new)
  source     text,                             -- what taught it: confirm, correct, posted, found_in_tally, tally_history
  n          integer not null default 0,       -- lines behind it
  created_at timestamptz not null default now()
);
create index if not exists ml_learned_client on public.ml_learned (firm_id, client_id, run_id desc);

-- 4. shadow-mode suggestions, one per client and line
create table if not exists public.ml_predictions (
  firm_id       uuid not null,
  client_id     text not null,
  item_ref      text not null,
  ledger        text not null,
  certainty     real not null,
  top3          jsonb not null default '[]',
  model_version text not null,
  open_line     boolean not null default true, -- false: a recent example's line (no open line found)
  run_id        bigint references public.ml_runs(id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (firm_id, client_id, item_ref)
);

alter table public.ml_runs enable row level security;
alter table public.ml_client_metrics enable row level security;
alter table public.ml_learned enable row level security;
alter table public.ml_predictions enable row level security;
do $pol$
declare t text;
begin
  foreach t in array array['ml_client_metrics','ml_learned','ml_predictions'] loop
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_read') then
      execute format('create policy %I on public.%I for select to authenticated using (firm_id = (select public.my_firm()))', t || '_read', t);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = t || '_worker') then
      execute format('create policy %I on public.%I for all to ml_worker using (true) with check (true)', t || '_worker', t);
    end if;
  end loop;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ml_runs' and policyname = 'ml_runs_read') then
    create policy ml_runs_read on public.ml_runs for select to authenticated using (true);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ml_runs' and policyname = 'ml_runs_worker') then
    create policy ml_runs_worker on public.ml_runs for all to ml_worker using (true) with check (true);
  end if;
  -- the worker sees only what a trainer may learn from (the same filter as ml_training_rows; it reads through the view)
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ml_examples' and policyname = 'ml_examples_worker') then
    create policy ml_examples_worker on public.ml_examples for select to ml_worker
      using (is_human and not is_suspense and event in ('confirm','correct','posted','found_in_tally','tally_history'));
  end if;
end $pol$;

-- 5. a client's open bank lines, as the features the page sends with an example (learnLoop.js feats)
create or replace function public.ml_open_bank_lines(p_firm uuid, p_client text)
returns table (item_ref text, features jsonb) language sql stable security definer set search_path = public, pg_temp as $function$
  -- once per line (a line repeated across parts is scored once); no cap, so no line is dropped silently
  select distinct on (l.ref) l.ref,
         jsonb_build_object('narr', left(coalesce(l.e->>'narr', ''), 160), 'amt', l.dr + l.cr, 'dir', case when l.dr <> 0 then 'out' else 'in' end,
           'date', coalesce(l.e->>'date', ''), 'mode', coalesce(l.e->'dec'->>'mode', ''), 'key', coalesce(l.e->'dec'->>'key', ''),
           'upi', coalesce(l.e->'dec'->>'upi', ''), 'name', coalesce(l.e->'dec'->>'name', ''))
    from (select x.id, e, coalesce(nullif(e->>'fp', ''), e->>'id') as ref,
                 case when (e->>'debit') ~ '^-?\d+(\.\d+)?$' then (e->>'debit')::numeric else 0 end as dr,
                 case when (e->>'credit') ~ '^-?\d+(\.\d+)?$' then (e->>'credit')::numeric else 0 end as cr
            from records x, jsonb_array_elements(case when jsonb_typeof(x.data->'rows') = 'array' then x.data->'rows' else '[]'::jsonb end) e
           where x.firm_id = p_firm and x.client_id = p_client and x.kind = 'bank_rows' and not coalesce(x.deleted, false)
             and (e->>'state' in ('attention','suggested') or (e->>'state' = 'ready' and coalesce(e->>'userSet', 'false') <> 'true'))) l
   where coalesce(l.ref, '') <> ''
   order by l.ref, l.id
$function$;
revoke all on function public.ml_open_bank_lines(uuid, text) from public, anon, authenticated;

-- grants: explicit, the worker only what it needs
revoke all on public.ml_runs, public.ml_client_metrics, public.ml_learned, public.ml_predictions from public, anon, authenticated;
grant select (id, started_at, finished_at, status, model_version) on public.ml_runs to authenticated;
grant select on public.ml_client_metrics, public.ml_learned, public.ml_predictions to authenticated;
grant usage on schema public to ml_worker;
grant select on public.ml_examples, public.ml_training_rows to ml_worker;
grant select, insert, update on public.ml_runs, public.ml_client_metrics to ml_worker;
grant select, insert on public.ml_learned to ml_worker;
grant select, insert, update, delete on public.ml_predictions to ml_worker;
grant execute on function public.ml_open_bank_lines(uuid, text) to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select on public.ml_runs, public.ml_client_metrics, public.ml_learned, public.ml_predictions to service_role;
  end if;
end $svc$;

commit;
