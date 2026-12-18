-- FinCom learning loop: labelled examples, model registry, scores, accuracy.
-- DRAFT ONLY. Not applied anywhere. Review, number it to the next migration, try on staging first.
-- Privacy: every row is scoped by firm_id + client_id; RLS mirrors `records` (firm members only).
-- The bridge never reads these tables; posting never waits on them.

-- 1. Every human decision on a suggestion is one labelled example ------------------------------
create table if not exists public.ml_examples (
  id            bigint generated always as identity primary key,
  firm_id       uuid   not null,
  client_id     text   not null,
  task          text   not null check (task in ('bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly')),
  item_ref      text   not null,                 -- e.g. bank row fp, 2B doc key, entry id
  event         text   not null check (event in ('confirm','correct','undo','ignore','posted','found_in_tally','tally_history')),
  label         text,                            -- the answer the person chose (ledger name, section, rate, bill id)
  label_key     text,                            -- normalised label (ledgerKey) so renames can be followed
  suggested     text,                            -- what FinCom showed, if anything
  suggested_by  text,                            -- rule | history | name | pattern | firm | ml:<model_version> | none
  suggested_p   real,                            -- model probability shown, if ML
  features      jsonb  not null default '{}',    -- the inputs at decision time: narration, amount, dr/cr, date, mode, party key, upi
  is_human      boolean not null default true,   -- false for rows FinCom posted without a person touching them: never trained on
  decided_by    uuid,
  decided_at    timestamptz not null default now(),
  superseded_by bigint references public.ml_examples(id),  -- an undo or later correction points the old example here
  created_at    timestamptz not null default now()
);
create index if not exists ml_examples_client_task_time on public.ml_examples (firm_id, client_id, task, decided_at);
create index if not exists ml_examples_item on public.ml_examples (firm_id, client_id, task, item_ref);
alter table public.ml_examples enable row level security;

-- The view a trainer reads: the latest live human decision per item, undo removes it
create or replace view public.ml_training_rows as
select distinct on (e.firm_id, e.client_id, e.task, e.item_ref) e.*
from public.ml_examples e
where e.is_human and e.superseded_by is null and e.event in ('confirm','correct','posted','found_in_tally','tally_history')
order by e.firm_id, e.client_id, e.task, e.item_ref, e.decided_at desc;

-- 2. Model registry ---------------------------------------------------------------------------
create table if not exists public.ml_models (
  id            bigint generated always as identity primary key,
  firm_id       uuid   not null,
  client_id     text,                            -- null = firm-wide generic-pattern model (no party names in its features)
  task          text   not null,
  version       int    not null,
  algo          text   not null,                 -- e.g. tfidf-char35+word12/linearsvc/softmax-T
  trained_at    timestamptz not null default now(),
  train_rows    int    not null,
  train_from    date, train_to date,
  holdout_month text,                            -- YYYY-MM the model was scored on before it went live
  metrics       jsonb  not null default '{}',    -- top1, top3, acc/cov at .95/.90/.80, per-head accuracy
  threshold     real,                            -- auto-confirm cut-off measured for this client; null = shadow only
  status        text   not null default 'shadow' check (status in ('shadow','live','retired','rolled_back')),
  artifact_path text,                            -- Supabase Storage path of the compact model (JSON, float16 weights)
  artifact_sha  text,
  size_bytes    int,
  notes         text,
  unique (firm_id, client_id, task, version)
);
alter table public.ml_models enable row level security;

-- 3. Precomputed scores the app reads (never computed while posting) -----------------------------
create table if not exists public.ml_scores (
  firm_id     uuid not null,
  client_id   text not null,
  task        text not null,
  item_ref    text not null,
  model_id    bigint not null references public.ml_models(id),
  top         jsonb not null,                    -- [{label, p}, …] best 3
  scored_at   timestamptz not null default now(),
  primary key (firm_id, client_id, task, item_ref)
);
alter table public.ml_scores enable row level security;

-- 4. Accuracy per client per month (the dashboard reads this) -----------------------------------
create table if not exists public.ml_accuracy (
  firm_id     uuid not null,
  client_id   text not null,
  task        text not null,
  month       text not null,                     -- YYYY-MM of the decisions
  source      text not null,                     -- rule | history | ml:<version> | hybrid | none
  shown       int  not null default 0,
  accepted    int  not null default 0,           -- person kept the suggestion
  corrected   int  not null default 0,
  auto_ok     int  not null default 0,           -- auto-confirmed and never changed
  auto_bad    int  not null default 0,           -- auto-confirmed then changed or undone
  drift       jsonb not null default '{}',       -- share of unseen parties, unseen words, new ledgers this month
  updated_at  timestamptz not null default now(),
  primary key (firm_id, client_id, task, month, source)
);
alter table public.ml_accuracy enable row level security;

-- 5. Training runs (what the nightly job did, for audit and rollback) ----------------------------
create table if not exists public.ml_runs (
  id          bigint generated always as identity primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  firm_id     uuid, client_id text, task text,
  outcome     text check (outcome in ('trained','skipped_too_few','kept_old','promoted','rolled_back','failed')),
  detail      jsonb not null default '{}'
);
alter table public.ml_runs enable row level security;

-- RLS policies: copy the firm-membership policy used on public.records for each table above
-- (select for firm members; insert into ml_examples for firm members; writes to ml_models / ml_scores /
--  ml_accuracy / ml_runs only by the service role used by the trainer).

-- Nightly trigger (pg_cron is installed): the job only enqueues work; the Python worker does the training.
-- select cron.schedule('ml-nightly', '30 21 * * *', $$ select pgmq.send('ml_train', jsonb_build_object('at', now())) $$);  -- 03:00 IST
