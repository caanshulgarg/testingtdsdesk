-- migration-297 (next-bulkfix-1229, 29-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first, after 246 and 253; with or without 288). Numbered 297: 294-296 are taken on staging (294 gst-run-warm, 295 and 296 job alerts).
-- Why (the owner, 29-Dec-2026, on the GST bulk fix: "our ml system should study this and don't show this type of mistake
-- again"): each fix made under GST > What to fix > "Tax type does not match the place of supply" (app/src/screens/gst/
-- BulkFix.jsx) is one labelled example sent by the page (window.mlRecord, through app/src/lib/learnLoop.js) with task
-- 'gst_fix': item_ref entry:<voucher guid>, label what was done (tax:igst, tax:cs or pos:<state code>), suggested what
-- FinCom offered, features {party, gstin_state, own, tally_pos, charged, b2b, amt}; undo names the example it takes back.
-- Per client only: the nightly trainer (server/ml-nightly/train.py) and the shared generic model (257) read only their own
-- tasks, so these rows never leave the client's own examples. Until this is run, 253's list skips them (the page's own
-- learning from b.gstPosFix works without it).
-- What 297 does (nothing else changes):
--   1. ml_examples.task may also be 'gst_fix' (the check constraint on task made again with the one more value).
--   2. the examples' function: 253's text with 'gst_fix' added to its tasks, nothing else. With 288 run (sub-users) the
--      body is ml_examples_add__inner behind 288's wrapper: that body is replaced and the wrapper left as it is; without
--      288, ml_examples_add itself. Replaced only when it is 253's text as written (md5 of its source
--      b29e5b29d765a211a1d821b5376eb799) or this migration's own (its comment); any other stops it, nothing changed.
-- Add-only and idempotent. One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public, pg_temp; grants
-- explicit (as 253's; with 288, as 288 left the body: only postgres and service_role may call it directly).
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}'; fn regprocedure := coalesce(to_regprocedure('public.ml_examples_add__inner(jsonb)'), to_regprocedure('public.ml_examples_add(jsonb)'));
begin
  if to_regclass('public.ml_examples') is null then bad := bad || 'table public.ml_examples is missing (run migration 246 first)'::text; end if;
  if fn is null or not exists (select 1 from pg_proc p where p.oid = fn
                   and (md5(p.prosrc) = 'b29e5b29d765a211a1d821b5376eb799' or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 297)')) then
    bad := bad || 'the examples'' function is not migration 253''s (nor 297''s)'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 297: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. the task 'gst_fix' (every check on ml_examples.task made again as one, named)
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
  check (task in ('bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly','bill_field','gst_fix')) not valid;
alter table public.ml_examples validate constraint ml_examples_task_check;

-- 2. the body with 'gst_fix' among its tasks (otherwise 253's text), under the name it has now
do $fn$
declare inner_ boolean := to_regprocedure('public.ml_examples_add__inner(jsonb)') is not null;
  nm text := case when to_regprocedure('public.ml_examples_add__inner(jsonb)') is not null then 'ml_examples_add__inner' else 'ml_examples_add' end;
begin
  execute format($sql$create or replace function public.%I(p_rows jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  f uuid := my_firm(); u uuid := auth.uid(); e jsonb; n integer := 0; nid bigint; last bigint; at timestamptz; cl text; item text; total integer;
  cap constant integer := 50000;
  tasks text[] := array['bank_ledger','card_ledger','gstr2b_match','tds_section','gst_rate','payroll_head','sales_ledger','purchase_ledger','anomaly','bill_field','gst_fix'];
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
end $function$$sql$, nm);
  execute format('comment on function public.%I(jsonb) is %L', nm, 'labelled examples of decisions on suggestions, a read bill''s fields and GST bulk fixes (migration 297)');
  execute format('revoke all on function public.%I(jsonb) from public, anon', nm);
  if inner_ then
    -- (288's rule for a body behind its wrapper: not for the signed-in directly)
    execute 'revoke execute on function public.ml_examples_add__inner(jsonb) from authenticated';
    if exists (select 1 from pg_roles where rolname = 'service_role') then execute 'grant execute on function public.ml_examples_add__inner(jsonb) to service_role'; end if;
  else
    execute 'grant execute on function public.ml_examples_add(jsonb) to authenticated';
  end if;
end $fn$;

commit;
