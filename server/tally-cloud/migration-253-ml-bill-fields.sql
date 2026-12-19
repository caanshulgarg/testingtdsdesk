-- migration-253 (next-bill-learn, 19-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first, after 246). Numbered 253: 252 is the highest on origin's branches (251 is taken twice).
-- Why: bill reading learns per client from staff (the owner, 19-Dec-2026). Each field a person changes on a read bill, or
-- confirms while it is amber, is one labelled example sent by the page (billMemLearn, src/js/01, through
-- app/src/lib/learnLoop.js) with task 'bill_field': item_ref <bill id>:<field>, label the value kept, suggested the value
-- read, features {field, gstin, key (the supplier's name key), how (the reading)}. Never an image. 246 takes only its nine
-- tasks (its check and ml_examples_add's list): until this is run, it skips them (counted as sent, so lost, not kept).
-- What 253 does (nothing else of 246 changes):
--   1. ml_examples.task may also be 'bill_field' (the check constraint on task, made again with the one more value).
--   2. ml_examples_add: 246's text with 'bill_field' added to its tasks, nothing else. Replaced only when it is 246's text
--      as staging runs it (md5 of its source 466c13a75e66566ad871ac3fbe8f9e27) or this migration's own (its comment);
--      any other stops it, nothing changed.
-- The nightly trainer (server/ml-nightly/train.py) reads only task 'bank_ledger': these rows do not reach it.
-- Add-only and idempotent. One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public, pg_temp; grants
-- explicit.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.ml_examples') is null then bad := bad || 'table public.ml_examples is missing (run migration 246 first)'::text; end if;
  if not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'ml_examples_add'
                   and pg_get_function_identity_arguments(p.oid) = 'p_rows jsonb'
                   and (md5(p.prosrc) = '466c13a75e66566ad871ac3fbe8f9e27' or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 253)')) then
    bad := bad || 'function public.ml_examples_add(jsonb) is not migration 246''s (nor 253''s)'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 253: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. the task 'bill_field' (every check on ml_examples.task made again as one, named)
do $chk$
declare c record;
begin
  for c in select con.conname from pg_constraint con where con.conrelid = 'public.ml_examples'::regclass and con.contype = 'c'
             and pg_get_constraintdef(con.oid) ~ '\mtask\M' loop
    execute format('alter table public.ml_examples drop constraint %I', c.conname);
  end loop;
end $chk$;
-- (NOT VALID, then VALIDATE: the brief lock only to add it; the rows are checked under a lighter one)
alter table public.ml_examples add constraint ml_examples_task_check
  check (task in ('bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly','bill_field')) not valid;
alter table public.ml_examples validate constraint ml_examples_task_check;

-- 2. the one way in, with 'bill_field' among its tasks (otherwise 246's text)
create or replace function public.ml_examples_add(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  f uuid := my_firm(); u uuid := auth.uid(); e jsonb; n integer := 0; nid bigint; last bigint; at timestamptz; cl text; item text; total integer;
  cap constant integer := 50000;
  tasks text[] := array['bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly','bill_field'];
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

comment on function public.ml_examples_add(jsonb) is 'labelled examples of decisions on suggestions, and of a read bill''s fields (migration 253)';
revoke all on function public.ml_examples_add(jsonb) from public, anon;
grant execute on function public.ml_examples_add(jsonb) to authenticated;

commit;
