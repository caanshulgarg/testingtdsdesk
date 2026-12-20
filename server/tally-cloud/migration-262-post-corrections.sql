-- migration-262 (next-accuracy-checks, 20-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first). Numbered 262: 257-260 are taken and a bridge branch may take 261. Needs 246 (ml_examples), 249
-- (ml_worker) and the posting register (111); nothing of 252-260.
-- Why (the owner approved "Ok", 20-Dec-2026: the true error rate): an entry FinCom posted that a person later changed or
-- deleted in Tally is a mistake the accuracy figures never saw. FinCom already reads Tally's Day Book into its cloud copy
-- (tally_vouchers with the entry's FinCom tag in fincom_id, every version of an entry in tally_voucher_versions with its
-- lines, deleted_at when Tally deleted it): this compares, for each entry the register says is in Tally, the version as
-- FinCom posted it with the latest one read. No new Tally request: it reads only what the bridge's ordinary reads brought.
-- What 262 does (add-only; nothing existing is removed):
--   1. table tally_post_corrections: one row per later change of a posted entry (by its AlterID, or its deletion): what
--      changed (kinds: deleted, date, party, type, amount, ledger, gst, tds), when, before / after (the lines as
--      {ledger: amount}), who suggested what FinCom posted (model | rule | history | staff | unknown, from the entry's
--      latest labelled example), the ledger swapped (label_old -> label_new) and the example it fed.
--   2. tally_corrections_scan(days): the nightly job (server/ml-nightly/train.py) runs it before training: the entries put
--      in Tally in the last `days` days (30), each change recorded once; a single ledger swapped on an entry with a
--      labelled example of a ledger task becomes an example 'correct_after_post' of the same task, item and features, so
--      the night's learning takes Tally's correction as the answer. -> the number of changes recorded.
--   3. tally_corrections_report(days): per client, the last `days` days (7): entries put in Tally, those changed or
--      deleted later, the rate, by kind and by who suggested (server/ml-nightly/morning-report.sql).
--   4. ml_examples may carry the event 'correct_after_post': its event check, ml_training_rows and the worker's policy
--      (249) take it (the same lists with the one more value, nothing else).
-- One transaction, lock_timeout 10 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit: the
-- table read by the firm's own members (RLS), written only by the scan; the functions for ml_worker and service_role only.
begin;
set local lock_timeout = '10s';

do $guard$
declare bad text[] := '{}'; t text; p record;
begin
  foreach t in array array['tally_post_register','tally_post_register_history','tally_ledgers','tally_vouchers','tally_voucher_versions','tally_lines','ml_examples','ml_training_rows'] loop
    if to_regclass('public.' || t) is null then bad := bad || ('public.' || t || ' is missing'); end if;
  end loop;
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then bad := bad || 'role ml_worker is missing (run migration 249 first)'::text; end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  if to_regclass('public.tally_vouchers') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_vouchers' and column_name = 'fincom_id') then
    bad := bad || 'tally_vouchers.fincom_id is missing (migration 37)'::text; end if;
  if to_regclass('public.tally_voucher_versions') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_voucher_versions' and column_name = 'lines') then
    bad := bad || 'tally_voucher_versions.lines is missing (migration 37)'::text; end if;
  if to_regclass('public.tally_post_corrections') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_corrections' and column_name = 'label_new') then
    bad := bad || 'another table named tally_post_corrections exists'::text; end if;
  for p in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('tally_corrections_scan', 'tally_corrections_report', 'tally_corr_lines') loop
    if p.c not like '%(migration 262)' then bad := bad || ('another function named ' || p.proname || ' exists'); end if;
  end loop;
  -- ml_training_rows is replaced below only when it is exactly 246's (or 262's own): its text is compared with the two made
  -- here as temporary views. Migration 257 (next-ml-shared) does not touch it; if a later migration does and runs first,
  -- this stops with nothing changed, and 262's view text below must be written again from that one (plus the one event).
  -- tests/run_migration262.py fails if 262's text is not 246's with 'correct_after_post' added.
  if to_regclass('public.ml_training_rows') is not null then
    execute $v$create temp view v262_a with (security_invoker = true) as select distinct on (e.firm_id, e.client_id, e.task, e.item_ref) e.* from public.ml_examples e
      where e.is_human and e.superseded_by is null and e.event in ('confirm','correct','posted','found_in_tally','tally_history') and coalesce(e.label, '') <> '' and not e.is_suspense
      order by e.firm_id, e.client_id, e.task, e.item_ref, e.decided_at desc, e.id desc$v$;
    execute $v$create temp view v262_b with (security_invoker = true) as select distinct on (e.firm_id, e.client_id, e.task, e.item_ref) e.* from public.ml_examples e
      where e.is_human and e.superseded_by is null and e.event in ('confirm','correct','posted','found_in_tally','tally_history','correct_after_post') and coalesce(e.label, '') <> '' and not e.is_suspense
      order by e.firm_id, e.client_id, e.task, e.item_ref, e.decided_at desc, e.id desc$v$;
    if pg_get_viewdef('public.ml_training_rows'::regclass) not in (pg_get_viewdef('pg_temp.v262_a'::regclass), pg_get_viewdef('pg_temp.v262_b'::regclass)) then
      bad := bad || 'ml_training_rows is not migration 246''s (another migration changed it: write 262''s view again from that one)'::text; end if;
    drop view pg_temp.v262_a; drop view pg_temp.v262_b;
  end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 262: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. the later changes of posted entries
create table if not exists public.tally_post_corrections (
  id           bigint generated always as identity primary key,
  firm_id      uuid not null,
  client_id    text not null,
  fincom_id    text not null,                 -- the register's FinCom tag of the entry
  entry_id     text,                          -- FinCom's own entry id (a bill, a bank line, an invoice)
  kind         text,                          -- the register's kind (bill | bank | sales | journal | ...)
  book_id      uuid not null,
  guid         text not null,                 -- Tally's GUID of the entry
  alter_from   bigint,                        -- the AlterID as FinCom posted it
  alter_to     bigint not null,               -- the AlterID read later (a deletion: the one it had then)
  deleted      boolean not null default false,
  kinds        text[] not null,               -- deleted | date | party | type | amount | ledger | gst | tds
  posted_at    timestamptz,                   -- when the register put it in Tally
  changed_at   timestamptz,                   -- when FinCom first read the change (the version's seen_at, or deleted_at)
  found_at     timestamptz not null default now(),
  before_lines jsonb,                         -- {ledger: amount} as posted (positive: credit, as tally_lines)
  after_lines  jsonb,                         -- {ledger: amount} now (null: deleted)
  suggested_by text not null default 'unknown',   -- model | rule | history | staff | unknown
  task         text,                          -- the labelled example's task, when there is one
  item_ref     text,
  label_old    text,                          -- the one ledger taken out ...
  label_new    text,                          -- ... and the one put in its place
  ml_example   bigint                         -- the 'correct_after_post' example it fed
);
create unique index if not exists tally_post_corrections_once on public.tally_post_corrections (book_id, guid, alter_to, deleted);
create index if not exists tally_post_corrections_client on public.tally_post_corrections (firm_id, client_id, posted_at desc);
alter table public.tally_post_corrections enable row level security;
drop policy if exists tally_post_corrections_read on public.tally_post_corrections;
create policy tally_post_corrections_read on public.tally_post_corrections for select to authenticated using (firm_id = (select public.my_firm()));
revoke all on public.tally_post_corrections from public, anon, authenticated;
grant select on public.tally_post_corrections to authenticated;
do $svc$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant select on public.tally_post_corrections to service_role; end if; end $svc$;

-- 4. the event 'correct_after_post' (246's lists with the one more value)
do $ev$
declare c record;
begin
  for c in select con.conname from pg_constraint con where con.conrelid = 'public.ml_examples'::regclass and con.contype = 'c'
            and pg_get_constraintdef(con.oid) like '%tally_history%' and pg_get_constraintdef(con.oid) like '%event%' loop
    execute format('alter table public.ml_examples drop constraint %I', c.conname);
  end loop;
end $ev$;
alter table public.ml_examples add constraint ml_examples_event_check
  check (event in ('confirm','correct','undo','ignore','reject','posted','found_in_tally','tally_history','correct_after_post')) not valid;
alter table public.ml_examples validate constraint ml_examples_event_check;
create or replace view public.ml_training_rows with (security_invoker = true) as
select distinct on (e.firm_id, e.client_id, e.task, e.item_ref) e.*
  from public.ml_examples e
 where e.is_human and e.superseded_by is null and e.event in ('confirm','correct','posted','found_in_tally','tally_history','correct_after_post')
   and coalesce(e.label, '') <> '' and not e.is_suspense
 order by e.firm_id, e.client_id, e.task, e.item_ref, e.decided_at desc, e.id desc;
revoke all on public.ml_training_rows from public, anon, authenticated;
grant select on public.ml_training_rows to ml_worker;
do $svc$ begin if exists (select 1 from pg_roles where rolname = 'service_role') then grant select on public.ml_training_rows to service_role; end if; end $svc$;
drop policy if exists ml_examples_worker on public.ml_examples;
create policy ml_examples_worker on public.ml_examples for select to ml_worker
  using (is_human and not is_suspense and event in ('confirm','correct','posted','found_in_tally','tally_history','correct_after_post'));

-- an entry's lines as {ledger: amount}, from a version's [[ledger, amount, hsn, rate, bills], ...] (null: none kept)
create or replace function public.tally_corr_lines(p jsonb) returns jsonb
language sql immutable security definer set search_path = public, pg_temp as $function$
  select case when jsonb_typeof(p) <> 'array' then null else
    (select coalesce(jsonb_object_agg(k, a), '{}'::jsonb) from (
       select e->>0 as k, sum(case when (e->>1) ~ '^-?[0-9]+(\.[0-9]+)?$' then (e->>1)::numeric else 0 end) as a
         from jsonb_array_elements(p) e where jsonb_typeof(e) = 'array' and coalesce(e->>0, '') <> '' group by 1) s where a <> 0) end
$function$;
comment on function public.tally_corr_lines(jsonb) is 'a voucher version''s lines as {ledger: amount} (migration 262)';

-- 2. the scan
create or replace function public.tally_corrections_scan(p_days integer default 30)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare
  c record; b record; l record; ex record; n integer := 0; d integer := greatest(1, least(coalesce(p_days, 30), 400));
  kinds text[]; bl jsonb; ll jsonb; gone boolean; k text; olds text[]; news text[]; who text; at timestamptz; nid bigint; cnt integer; item text;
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
  loop
    gone := c.deleted_at is not null;
    -- FinCom's own last sending of the entry (an entry edited in FinCom and posted again alters it in Tally: never a
    -- correction made in Tally): the later of the register's settling and its last queued / sent / in Tally step
    -- (by the history's own index, register_id: migration 111)
    select greatest(c.posted_at, max(h.at)) into posted from tally_post_register_history h
     where h.register_id = c.id and h.to_state in ('queued', 'sent', 'in_tally');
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
comment on function public.tally_corrections_scan(integer) is 'posted entries later changed or deleted in Tally, from the cloud copy; feeds correct_after_post (migration 262)';

-- 3. the report: per client, the last p_days days
create or replace function public.tally_corrections_report(p_days integer default 7)
returns table (firm_id uuid, client_id text, posted bigint, corrected bigint, rate_pct numeric, by_kind jsonb, by_who jsonb)
language sql stable security definer set search_path = public, pg_temp as $function$
  with w as (select now() - make_interval(days => greatest(1, least(coalesce(p_days, 7), 400))) as since),
  p as (select r.firm_id, r.client_id, count(*) n from tally_post_register r, w
         where r.state = 'in_tally' and coalesce(r.settled_at, r.changed_at) >= w.since group by 1, 2),
  -- one row an entry: its latest recorded change (a deletion wins), all its kinds
  c as (select t.firm_id, t.client_id, t.fincom_id, bool_or(t.deleted) del, array_agg(distinct k) ks,
               (array_agg(t.suggested_by order by t.found_at desc))[1] who
          from tally_post_corrections t cross join w cross join lateral unnest(t.kinds) k
         where t.posted_at >= w.since group by 1, 2, 3),
  kc as (select c.firm_id, c.client_id, jsonb_object_agg(k, n) j from (select c.firm_id, c.client_id, k, count(*) n from c, unnest(case when c.del then array['deleted'] else c.ks end) k group by 1, 2, 3) c group by 1, 2),
  wc as (select c.firm_id, c.client_id, jsonb_object_agg(who, n) j from (select c.firm_id, c.client_id, c.who, count(*) n from c group by 1, 2, 3) c group by 1, 2),
  cc as (select c.firm_id, c.client_id, count(*) n from c group by 1, 2)
  select p.firm_id, p.client_id, p.n, coalesce(cc.n, 0), round(coalesce(cc.n, 0)::numeric * 100 / p.n, 1), coalesce(kc.j, '{}'::jsonb), coalesce(wc.j, '{}'::jsonb)
    from p left join cc using (firm_id, client_id) left join kc using (firm_id, client_id) left join wc using (firm_id, client_id)
   order by 1, 2
$function$;
comment on function public.tally_corrections_report(integer) is 'per client: entries put in Tally, later corrected, the rate, by kind and by who suggested (migration 262)';

revoke all on function public.tally_corrections_scan(integer), public.tally_corrections_report(integer), public.tally_corr_lines(jsonb) from public, anon, authenticated;
grant execute on function public.tally_corrections_scan(integer), public.tally_corrections_report(integer) to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.tally_corrections_scan(integer), public.tally_corrections_report(integer) to service_role;
    revoke all on function public.tally_corr_lines(jsonb) from service_role;   -- the scan's own helper
  end if;
end $svc$;

commit;
