-- Migration 233 (12-Dec-2026, branch next-fix-firmmerge). A DRAFT: written and tested here (tests/run_migration233.py on
-- pg_stand); NOT run anywhere. The owner reads it and runs it on staging; the app works before and after it.
-- WHEN TO RUN: at a quiet moment (few people saving). It takes a brief ACCESS EXCLUSIVE lock on public.clients, then on
-- public.records (ALTER TABLE ... ADD COLUMN, and the triggers); lock_timeout is 10 s, so if a long save holds either
-- table it stops with "lock timeout" and nothing is changed: run it again a little later.
--
--
-- Firm merge: a save of the firm record or of a client's setup merged on the server, setting by setting, never laid over
-- the other person's save whole.
--   Before: the firm record (records, kind 'firm') went as the whole record (an upsert, merge-duplicates): two people, tabs
--   or computers saving it at about the same time, or one coming back online with an older copy, put back everything the
--   other had changed since. A client's setup was merged in the browser (read, merge, write if unchanged), but a setting
--   changed on both sides was taken from the later save without a word, and a browser with no copy to merge against
--   dropped its own change.
--   Now (app/src/lib/firmMerge.js, which falls back to the old save while this function is not on the database):
--   public.record_merge(kind, id, base_version, set, del, base, origin): the keys changed in the browser since the copy it
--   last had (its base), each with its new value and its value in the base. Under a lock on the row, each key is merged
--   with the server's value now by public.record_merge_val (app/src/lib/recordMerge.js has the same rule, line for line):
--   changed on one side only: that side's; objects: setting by setting inside; lists of objects: item by item (by id, or
--   by the item); the same setting changed on both sides to different values: the later save (this one) wins, and both
--   values go to record_merge_log with who and which page lost. Returns the merged record, its new version and the
--   conflicts. The page whose value was replaced reads its own rows of record_merge_log and says so.
--
--   clients, records  + version bigint (0 for every row now), merge_meta jsonb (per top-level key: the version, user, page
--                       and time of its last change). Set ONLY by the trigger zz_merge_stamp, on every update whose data
--                       or deleted flag changes, whichever way it came (record_merge, or an older page's upsert or PATCH);
--                       on records only for kind 'firm'. No insert or update right on either column for anon or
--                       authenticated (the columns' rights are given one by one on these tables).
--   record_merge_log    one row per conflict: firm, table, row, setting (key and path), base, the replaced value (theirs),
--                       the kept value (mine), who and which page lost and won, the versions. Read by the firm's members
--                       (RLS: their firm); written only by record_merge, at most 50 rows a save (then one row: how many
--                       more). Only short previews: a value up to 1 KB, else its size and md5. Kept 90 days; the rows of a
--                       removed client go: record_merge_log_purge(), daily by pg_cron job 'fincom-record-merge-log-purge'.
--                       The page id (origin) is the caller's label: used only to find that page's own rows, never shown;
--                       people are named from lost_by / won_by (auth.uid(), stamped by the trigger).
--   record_merge        SECURITY DEFINER, search_path public, pg_temp. The same firm check as the other functions: my_firm()
--                       (an active member, two-step done where asked), can_write() (owner or staff, the firm not paused or
--                       read-only), else 42501. Kind 'client' or 'firm' (id 'firm'); a row not there or deleted is answered
--                       {ok:false, missing|deleted} and the app saves it the old way. Runs through the tables' own triggers
--                       (sync guard, keys kept, Post automatically's owner check, the time and who), so what they keep, they
--                       keep here too. Execute: authenticated only.
--   record_merge_val, record_merge_key, record_merge_objlist, record_merge_small, record_merge_stamp: helpers; no right
--                       for public, anon or authenticated.
-- ADD-ONLY: two columns per table, one table, functions, two triggers. Nothing is dropped, deleted or changed in a row
-- (adding a column with a constant default writes no row). Safe to run twice (if not exists, create or replace).
-- One transaction, lock_timeout 10 s (the two ALTER TABLEs take a brief lock on clients and records).
-- UNDO (only if the owner asks; the app goes back to the old save by itself once record_merge is gone):
--   drop function public.record_merge(text, text, bigint, jsonb, text[], jsonb, text);
--   drop trigger zz_merge_stamp on public.clients; drop trigger zz_merge_stamp on public.records;
begin;
set local lock_timeout = '10s';

do $names$
begin
  if to_regclass('public.clients') is null or to_regclass('public.records') is null then
    raise exception 'migration 233: public.clients or public.records is not on this database. Nothing was changed.';
  end if;
end $names$;

alter table public.clients add column if not exists version bigint not null default 0;
alter table public.clients add column if not exists merge_meta jsonb;
alter table public.records add column if not exists version bigint not null default 0;
alter table public.records add column if not exists merge_meta jsonb;

create table if not exists public.record_merge_log (
  id           bigserial primary key,
  at           timestamptz not null default now(),
  firm_id      uuid not null,
  tbl          text not null,            -- 'client' or 'firm'
  row_id       text not null,
  key          text not null,            -- the top-level setting
  path         text not null,            -- where inside it: key, key.sub, key[id]
  base         jsonb,
  theirs       jsonb,                    -- the value replaced (the earlier save's)
  mine         jsonb,                    -- the value kept (the later save's)
  lost_by      uuid,
  lost_origin  text,
  won_by       uuid,
  won_origin   text,
  base_version bigint,
  version      bigint
);
create index if not exists record_merge_log_firm on public.record_merge_log (firm_id, id);
create index if not exists record_merge_log_origin on public.record_merge_log (lost_origin, id) where lost_origin is not null;
alter table public.record_merge_log enable row level security;
drop policy if exists record_merge_log_read on public.record_merge_log;
create policy record_merge_log_read on public.record_merge_log for select to authenticated
  using ((firm_id = (select my_firm())) or (select is_superadmin()));
revoke all on table public.record_merge_log from public, anon, authenticated;
grant select on table public.record_merge_log to authenticated;
revoke all on sequence public.record_merge_log_id_seq from public, anon, authenticated;

-- ---------------------------------------------------------------- the stamp: version and who changed each key
create or replace function public.record_merge_stamp()
returns trigger language plpgsql set search_path = public, pg_temp as $function$
declare k text; o text := nullif(current_setting('fincom.merge_origin', true), ''); u uuid := auth.uid(); m jsonb;
        t text := to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'); od jsonb;
begin
  if tg_op = 'INSERT' then new.version := 0; new.merge_meta := null; return new; end if;
  if new.data is not distinct from old.data and new.deleted is not distinct from old.deleted then
    new.version := old.version; new.merge_meta := old.merge_meta; return new;
  end if;
  new.version := coalesce(old.version, 0) + 1;
  m := case when jsonb_typeof(old.merge_meta) = 'object' then old.merge_meta else '{}'::jsonb end;
  if jsonb_typeof(new.data) = 'object' then
    od := case when jsonb_typeof(old.data) = 'object' then old.data else '{}'::jsonb end;
    for k in select jsonb_object_keys(new.data) union select jsonb_object_keys(od) loop
      if new.data -> k is distinct from od -> k then
        m := m || jsonb_build_object(k, jsonb_build_object('v', new.version, 'u', u, 'o', o, 'at', t));
      end if;
    end loop;
  end if;
  new.merge_meta := m;
  return new;
end $function$;
-- last of the BEFORE triggers on each table (they fire in name order), so it sees the data the others left
create or replace trigger zz_merge_stamp before insert or update on public.clients
  for each row execute function public.record_merge_stamp();
create or replace trigger zz_merge_stamp before insert or update on public.records
  for each row when (new.kind = 'firm') execute function public.record_merge_stamp();

-- ---------------------------------------------------------------- the rule (app/src/lib/recordMerge.js mergeVal)
create or replace function public.record_merge_key(x jsonb)
returns text language sql immutable set search_path = public, pg_temp as $function$
  select case when jsonb_typeof(x -> 'id') in ('string', 'number') then 'i:' || (x ->> 'id') else 'v:' || x::text end
$function$;
create or replace function public.record_merge_objlist(a jsonb)
returns boolean language sql immutable set search_path = public, pg_temp as $function$
  select jsonb_typeof(a) = 'array' and not exists (select 1 from jsonb_array_elements(a) x where jsonb_typeof(x) <> 'object')
$function$;
-- a value kept in the log or sent back: a short preview only (as it is up to 1 KB), else its size and md5; the log never
-- keeps a whole large value (a client's details, a bank account's numbers)
create or replace function public.record_merge_small(v jsonb)
returns jsonb language sql immutable set search_path = public, pg_temp as $function$
  select case when v is null or octet_length(v::text) <= 1024 then v
              else jsonb_build_object('truncated', true, 'bytes', octet_length(v::text), 'md5', md5(v::text)) end
$function$;

-- b: the value in the base, c: the server's now, n: this save's; SQL NULL is "missing" (not JSON null). v NULL: removed.
-- Objects and lists are built set-based (jsonb_object_agg / jsonb_agg over the keys or items), never by appending one at a
-- time (that was O(n^2) on a long list, all under the row's lock). Every call checks the deadline: 5 s after the
-- statement began (statement_timestamp(); a SET statement_timeout on a function does not bound the call it is in), then
-- 57014, the transaction rolls back and the row's lock goes.
create or replace function public.record_merge_val(b jsonb, c jsonb, n jsonb, p_path text, p_depth int, out v jsonb, out cf jsonb)
language plpgsql volatile set search_path = public, pg_temp as $function$
declare bb jsonb; mb jsonb; mc jsonb; mn jsonb;
begin
  if clock_timestamp() - statement_timestamp() > interval '5 seconds' then
    raise exception 'record_merge: took too long; nothing was saved' using errcode = '57014';
  end if;
  cf := '[]'::jsonb;
  if n is not distinct from b then v := c; return; end if;
  if c is not distinct from b or c is not distinct from n then v := n; return; end if;
  -- objects: setting by setting
  if p_depth < 6 and jsonb_typeof(c) = 'object' and jsonb_typeof(n) = 'object' and (b is null or jsonb_typeof(b) = 'object') then
    bb := coalesce(b, '{}'::jsonb);
    select coalesce(jsonb_object_agg(k.key, r.v) filter (where r.v is not null), '{}'::jsonb),
           coalesce(jsonb_agg(x.e) filter (where x.e is not null), '[]'::jsonb)
      into v, cf
      from (select jsonb_object_keys(c) as key union select jsonb_object_keys(n)) k
      cross join lateral public.record_merge_val(bb -> k.key, c -> k.key, n -> k.key, p_path || '.' || k.key, p_depth + 1) r
      left join lateral jsonb_array_elements(r.cf) x(e) on true;
    -- (a key with several conflicts appears once per conflict in the join: jsonb_object_agg keeps one, the same value)
    return;
  end if;
  -- lists of objects: item by item (by id, else by the item); a list with the same item twice is one value
  if p_depth < 6 and public.record_merge_objlist(c) and public.record_merge_objlist(n) and (b is null or public.record_merge_objlist(b)) then
    select coalesce(jsonb_object_agg(public.record_merge_key(e), e), '{}'::jsonb) into mb from jsonb_array_elements(coalesce(b, '[]'::jsonb)) e;
    select coalesce(jsonb_object_agg(public.record_merge_key(e), e), '{}'::jsonb) into mc from jsonb_array_elements(c) e;
    select coalesce(jsonb_object_agg(public.record_merge_key(e), e), '{}'::jsonb) into mn from jsonb_array_elements(n) e;
    if (select count(*) from jsonb_object_keys(mb)) = jsonb_array_length(coalesce(b, '[]'::jsonb))
       and (select count(*) from jsonb_object_keys(mc)) = jsonb_array_length(c)
       and (select count(*) from jsonb_object_keys(mn)) = jsonb_array_length(n) then
      with ci as (select t.e, t.i, public.record_merge_key(t.e) k from jsonb_array_elements(c) with ordinality t(e, i)),
           ni as (select t.e, t.i, public.record_merge_key(t.e) k from jsonb_array_elements(n) with ordinality t(e, i)),
           parts as (
             -- the server's items, in its order: merged (in both), removed here (gone), or added there (kept)
             select 1 as grp, ci.i as ord,
                    case when mn ? ci.k then r.v when mb ? ci.k then null else ci.e end as val,
                    case when mn ? ci.k then r.cf
                         when mb ? ci.k and ci.e is distinct from mb -> ci.k
                           then jsonb_build_array(jsonb_build_object('path', p_path || '[' || case when ci.k like 'i:%' then substr(ci.k, 3) else '*' end || ']', 'theirs', ci.e, 'mine', null, 'base', mb -> ci.k))
                         else '[]'::jsonb end as cfs
               from ci left join lateral public.record_merge_val(mb -> ci.k, ci.e, mn -> ci.k,
                      p_path || '[' || case when ci.k like 'i:%' then substr(ci.k, 3) else '*' end || ']', p_depth + 1) r on mn ? ci.k
             union all
             -- this save's items the server has not: added here (kept), or removed there (gone; changed here: kept, a conflict)
             select 2, ni.i,
                    case when mb ? ni.k and ni.e is not distinct from mb -> ni.k then null else ni.e end,
                    case when mb ? ni.k and ni.e is distinct from mb -> ni.k
                           then jsonb_build_array(jsonb_build_object('path', p_path || '[' || case when ni.k like 'i:%' then substr(ni.k, 3) else '*' end || ']', 'theirs', null, 'mine', ni.e, 'base', mb -> ni.k))
                         else '[]'::jsonb end
               from ni where not (mc ? ni.k))
      select coalesce((select jsonb_agg(p.val order by p.grp, p.ord) from parts p where p.val is not null), '[]'::jsonb),
             coalesce((select jsonb_agg(x.e order by p.grp, p.ord) from parts p cross join lateral jsonb_array_elements(p.cfs) x(e)), '[]'::jsonb)
        into v, cf;
      return;
    end if;
  end if;
  -- the same setting changed on both sides: the later save (this one) wins
  cf := jsonb_build_array(jsonb_build_object('path', p_path, 'theirs', c, 'mine', n, 'base', b));
  v := n;
end $function$;

-- ---------------------------------------------------------------- the save
create or replace function public.record_merge(p_kind text, p_id text, p_base_version bigint, p_set jsonb, p_del text[], p_base jsonb, p_origin text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '3s' as $function$
-- (lock_timeout 3 s: a save waiting for another's lock on the row gives up, 55P03, and the app sends it again; the work
-- under the lock is bounded by record_merge_val's 5 s deadline)
declare f uuid := my_firm(); me uuid := auth.uid(); cur record; k text; r record; merged jsonb; cfs jsonb := '[]'::jsonb;
        s_data jsonb; s_ver bigint; s_at timestamptz; wrote boolean := false; ncf int;
        -- the page's id: the caller's own label, used ONLY to tell that page from others (whose value was replaced);
        -- never shown to anyone (people are named from lost_by / won_by: auth.uid(), the trigger's stamp)
        o text := case when p_origin ~ '^[A-Za-z0-9_-]{1,40}$' then p_origin end;
begin
  if f is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if not can_write() then raise exception 'Only the firm''s owner or staff can change its settings.' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('client', 'firm') then raise exception 'record_merge: kind must be client or firm' using errcode = '22023'; end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_\-.:@]{1,160}$' or (p_kind = 'firm' and p_id <> 'firm') then raise exception 'record_merge: not a record id' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_set, '{}'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p_base, '{}'::jsonb)) <> 'object' then
    raise exception 'record_merge: set and base must be objects' using errcode = '22023';
  end if;
  if octet_length(coalesce(p_set, '{}'::jsonb)::text) + octet_length(coalesce(p_base, '{}'::jsonb)::text) > 32 * 1024 * 1024 then
    raise exception 'record_merge: too large' using errcode = '54000';
  end if;
  if p_kind = 'client' then
    select c.data, c.version, c.deleted, c.merge_meta, c.updated_by into cur from clients c where c.firm_id = f and c.id = p_id for update;
  else
    select x.data, x.version, x.deleted, x.merge_meta, x.updated_by into cur from records x where x.firm_id = f and x.kind = 'firm' and x.id = p_id for update;
  end if;
  if not found then return jsonb_build_object('ok', false, 'missing', true); end if;
  if cur.deleted then return jsonb_build_object('ok', false, 'deleted', true); end if;
  merged := case when jsonb_typeof(cur.data) = 'object' then cur.data else '{}'::jsonb end;
  for k in select jsonb_object_keys(coalesce(p_set, '{}'::jsonb)) union select unnest(coalesce(p_del, '{}'::text[])) loop
    select * into r from public.record_merge_val(p_base -> k, merged -> k, p_set -> k, k, 1);
    merged := case when r.v is null then merged - k else merged || jsonb_build_object(k, r.v) end;
    cfs := cfs || coalesce((select jsonb_agg(x || jsonb_build_object('key', k)) from jsonb_array_elements(r.cf) x), '[]'::jsonb);
  end loop;
  if merged is distinct from cur.data then
    perform set_config('fincom.merge_origin', coalesce(o, ''), true);
    if p_kind = 'client' then
      update clients c set data = merged, name = coalesce(merged ->> 'name', ''), gstin = coalesce(merged ->> 'gstin', ''),
             pan = coalesce(merged ->> 'pan', ''), tally_name = coalesce(merged ->> 'tallyName', '')
       where c.firm_id = f and c.id = p_id returning c.data, c.version, c.updated_at into s_data, s_ver, s_at;
    else
      update records x set data = merged where x.firm_id = f and x.kind = 'firm' and x.id = p_id returning x.data, x.version, x.updated_at into s_data, s_ver, s_at;
    end if;
    wrote := found;
    perform set_config('fincom.merge_origin', '', true);
  end if;
  if not wrote then
    -- nothing to change (or the same record: records_skip_same wrote nothing): the server's copy as it is
    if p_kind = 'client' then select c.data, c.version, c.updated_at into s_data, s_ver, s_at from clients c where c.firm_id = f and c.id = p_id;
    else select x.data, x.version, x.updated_at into s_data, s_ver, s_at from records x where x.firm_id = f and x.kind = 'firm' and x.id = p_id; end if;
  end if;
  -- the conflicts: at most 50 rows a save in the log (keys and short previews), and one row saying how many more
  ncf := jsonb_array_length(cfs);
  insert into record_merge_log (firm_id, tbl, row_id, key, path, base, theirs, mine, lost_by, lost_origin, won_by, won_origin, base_version, version)
  select f, p_kind, p_id, x.e ->> 'key', left(x.e ->> 'path', 300), record_merge_small(x.e -> 'base'), record_merge_small(x.e -> 'theirs'), record_merge_small(x.e -> 'mine'),
         coalesce(nullif(cur.merge_meta -> (x.e ->> 'key') ->> 'u', '')::uuid, cur.updated_by), nullif(cur.merge_meta -> (x.e ->> 'key') ->> 'o', ''),
         me, o, p_base_version, s_ver
    from jsonb_array_elements(cfs) with ordinality x(e, i) where x.i <= 50;
  if ncf > 50 then
    insert into record_merge_log (firm_id, tbl, row_id, key, path, mine, won_by, won_origin, base_version, version)
    values (f, p_kind, p_id, '*', '*', jsonb_build_object('more', ncf - 50), me, o, p_base_version, s_ver);
  end if;
  return jsonb_build_object('ok', true, 'version', s_ver, 'updated_at', s_at, 'data', s_data,
    'changed_since_base', p_base_version is distinct from cur.version, 'more_conflicts', greatest(ncf - 50, 0),
    'conflicts', coalesce((select jsonb_agg(jsonb_build_object('key', x.e ->> 'key', 'path', left(x.e ->> 'path', 300), 'theirs', record_merge_small(x.e -> 'theirs'),
                          'mine', record_merge_small(x.e -> 'mine'), 'lost_by', coalesce(nullif(cur.merge_meta -> (x.e ->> 'key') ->> 'u', '')::uuid, cur.updated_by)) order by x.i)
                          from jsonb_array_elements(cfs) with ordinality x(e, i) where x.i <= 50), '[]'::jsonb));
end $function$;

-- ---------------------------------------------------------------- the log kept short: 90 days, and nothing of a removed client
create or replace function public.record_merge_log_purge()
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare n1 int; n2 int;
begin
  delete from record_merge_log where at < now() - interval '90 days';
  get diagnostics n1 = row_count;
  delete from record_merge_log l where l.tbl = 'client'
     and not exists (select 1 from clients c where c.firm_id = l.firm_id and c.id = l.row_id and not c.deleted);
  get diagnostics n2 = row_count;
  return n1 + n2;
end $function$;
revoke all on function public.record_merge_log_purge() from public, anon, authenticated;
-- daily at 21:47 UTC (03:17 India time), job 'fincom-record-merge-log-purge': unscheduled first if there, then scheduled
do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null or to_regclass('cron.job') is null then
    raise notice 'migration 233: pg_cron is not here: the log purge is not scheduled (run select public.record_merge_log_purge() by hand)';
  else
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname = 'fincom-record-merge-log-purge';
    perform cron.schedule('fincom-record-merge-log-purge', '47 21 * * *', 'select public.record_merge_log_purge()');
  end if;
end $cron$;

revoke all on function public.record_merge(text, text, bigint, jsonb, text[], jsonb, text) from public, anon, authenticated;
grant execute on function public.record_merge(text, text, bigint, jsonb, text[], jsonb, text) to authenticated;
revoke all on function public.record_merge_val(jsonb, jsonb, jsonb, text, int) from public, anon, authenticated;
revoke all on function public.record_merge_key(jsonb), public.record_merge_objlist(jsonb), public.record_merge_small(jsonb) from public, anon, authenticated;
revoke all on function public.record_merge_stamp() from public, anon, authenticated;
-- the new columns: read with the rows (the tables' SELECT), never written through the API
revoke insert (version, merge_meta), update (version, merge_meta) on public.clients from anon, authenticated;
revoke insert (version, merge_meta), update (version, merge_meta) on public.records from anon, authenticated;

commit;
