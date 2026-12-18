-- migration-246 (next-ml-phase0, 18-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first). Numbered 246: 244 is the latest applied, and 245 is held by another branch in progress
-- (next-zero-exceptions: migration-245-voucher-numbers-taken.sql).
-- Why (the ML plan, phase 0; backtest on staging, SELECT only): FinCom learns from the choices made on bank lines, but kept
-- no record of what it showed and what the person did with it, so it could not measure itself or be trained. From this
-- build every confirm, correction, undo, set-aside ("ignore") and "not ready after all" ("reject") on a bank line is one
-- labelled example, sent by the page in one write a little after the press's own save (app/src/lib/learnLoop.js). The page
-- skips quietly while this is not run.
-- What 246 does (only the examples; the model registry, scores, accuracy and runs of the draft are phase 1):
--   1. public.ml_examples: one row per decision, scoped by firm and client. RLS: the firm's members read their own firm's
--      rows; nobody writes the table directly (no insert, update or delete is granted). is_suspense: the label is a
--      Suspense ledger (the page knows by the ledger's group chain, not its name), kept as an example, never trained on.
--      eid: the page's own id of an example, so one sent twice (a page closed while it went) is kept once.
--   2. public.ml_examples_add(p_rows jsonb): the one way in, for the firm's owner or staff (can_write()): up to 500 examples
--      a call; firm_id and decided_by are the caller's, never the page's; a row of a client not of the caller's firm, with
--      an unknown task or event, or without a client or item, is skipped; at most 50,000 a firm a day (UTC; then a clear
--      error, nothing of that call kept). A decision takes every earlier live one of the same item out of training
--      (superseded_by); an undo names the example it reverses (undoes: that example's eid) and takes out only that one,
--      putting back the one it had replaced; an undo that names none (or one not found, or not live) takes out nothing.
--      Returns the count kept.
--   3. public.ml_training_rows: the latest live human decision per item that a trainer may learn from (never is_suspense,
--      never an undo, an ignore or a reject), security_invoker so RLS holds; for the service role only.
-- Add-only and idempotent (create ... if not exists, create or replace, policies by name). One transaction, lock_timeout
-- 5 s. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  if to_regprocedure('public.can_write()') is null then bad := bad || 'function public.can_write() is missing'::text; end if;
  if to_regclass('public.clients') is null then bad := bad || 'table public.clients is missing'::text; end if;
  if to_regclass('public.ml_examples') is not null and not exists (select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'ml_examples' and column_name = 'item_ref') then
    bad := bad || 'another table named ml_examples exists'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'ml_examples_add'
               and pg_get_function_identity_arguments(p.oid) <> 'p_rows jsonb') then
    bad := bad || 'another function named ml_examples_add exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 246: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. every human decision on a suggestion is one labelled example
create table if not exists public.ml_examples (
  id            bigint generated always as identity primary key,
  firm_id       uuid   not null,
  client_id     text   not null,
  task          text   not null check (task in ('bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly')),
  item_ref      text   not null,                 -- the bank line's fingerprint (fp), a 2B document's key, an entry's id
  event         text   not null check (event in ('confirm','correct','undo','ignore','reject','posted','found_in_tally','tally_history')),
  is_suspense   boolean not null default false, -- the label is a Suspense ledger: parking, not an answer (never trained on)
  eid           text,                            -- the page's own id of the example (one sent twice is kept once)
  undoes        text,                            -- an undo: the eid of the example it reverses
  label         text,                            -- the answer the person chose (for undo / ignore / reject: the one taken back)
  label_key     text,                            -- the label normalised (ledgerKey), so a renamed ledger can be followed
  suggested     text,                            -- what FinCom showed, if anything
  suggested_by  text,                            -- rule | history | ledger | pattern | firm | bill | sales | you | none | ml:<version>
  suggested_p   real,                            -- the model's probability shown (phase 1)
  features      jsonb  not null default '{}',    -- the inputs at the decision: narration, amount, direction, date, mode, party key, UPI
  is_human      boolean not null default true,   -- false: posted by FinCom with no person touching it (never trained on)
  decided_by    uuid,
  decided_at    timestamptz not null default now(),
  superseded_by bigint references public.ml_examples(id),
  created_at    timestamptz not null default now()
);
-- (add-only: a table made by an earlier reading of this file gets the columns too)
alter table public.ml_examples add column if not exists is_suspense boolean not null default false;
alter table public.ml_examples add column if not exists eid text;
alter table public.ml_examples add column if not exists undoes text;
create unique index if not exists ml_examples_eid on public.ml_examples (firm_id, eid) where eid is not null;
create index if not exists ml_examples_superseded on public.ml_examples (superseded_by) where superseded_by is not null;
create index if not exists ml_examples_client_task_time on public.ml_examples (firm_id, client_id, task, decided_at);
create index if not exists ml_examples_item on public.ml_examples (firm_id, client_id, task, item_ref) where superseded_by is null;
alter table public.ml_examples enable row level security;
do $pol$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'ml_examples' and policyname = 'ml_examples_read') then
    create policy ml_examples_read on public.ml_examples for select to authenticated using (firm_id = (select public.my_firm()));
  end if;
end $pol$;
revoke all on public.ml_examples from public, anon, authenticated;
grant select on public.ml_examples to authenticated;

-- the examples kept per firm per day (UTC), for the daily cap; written only by ml_examples_add
create table if not exists public.ml_examples_daily (
  firm_id uuid not null,
  day     date not null,
  n       integer not null default 0,
  primary key (firm_id, day)
);
alter table public.ml_examples_daily enable row level security;
revoke all on public.ml_examples_daily from public, anon, authenticated;

-- 2. the one way in
create or replace function public.ml_examples_add(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  f uuid := my_firm(); u uuid := auth.uid(); e jsonb; n integer := 0; nid bigint; last bigint; at timestamptz; cl text; item text; total integer;
  cap constant integer := 50000;
  tasks text[] := array['bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly'];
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
comment on function public.ml_examples_add(jsonb) is 'labelled examples of decisions on suggestions (migration 246)';
revoke all on function public.ml_examples_add(jsonb) from public, anon;
grant execute on function public.ml_examples_add(jsonb) to authenticated;

-- 3. what a trainer learns from: the latest live human decision per item; never Suspense (is_suspense, as the page found it
-- by the ledger's group: parking, not an answer), never an undo, an ignore or a reject
create or replace view public.ml_training_rows with (security_invoker = true) as
select distinct on (e.firm_id, e.client_id, e.task, e.item_ref) e.*
  from public.ml_examples e
 where e.is_human and e.superseded_by is null and e.event in ('confirm','correct','posted','found_in_tally','tally_history')
   and coalesce(e.label, '') <> '' and not e.is_suspense
 order by e.firm_id, e.client_id, e.task, e.item_ref, e.decided_at desc, e.id desc;
revoke all on public.ml_training_rows from public, anon, authenticated;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant select on public.ml_examples to service_role;
    grant select on public.ml_training_rows to service_role;
  end if;
end $svc$;

commit;
