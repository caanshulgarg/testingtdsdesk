-- Migration 286 (27-Dec-2026, branch next-subusers-db). Written, NOT run: the owner reads it and runs it on staging.
-- Sub-users phase 1 (database), part 1 of 4: the foundation. Design: subusers/PLAN.md §2, owner decisions D1-D7.
-- Why: today every member of a firm sees every client. The owner asked for sub-users who see only the clients an Admin
-- gives them. This file adds what the next three files hang on, and changes nobody's access by itself:
--   member_clients   one row per (person, client) given. Taking a client away MARKS the row (taken_at, taken_by): no row
--                    is ever deleted, so the history stays. Admins (members.role 'owner') need no rows: they see every
--                    client. Read: an Admin all of the firm's rows, a person their own. No write right for anon or
--                    authenticated: written only by the service role (the admin edge function) through member_clients_set.
--   access_asks      "Ask your admin for access" (the no-access page): written through access_ask(client) only.
--   helpers          is_firm_admin, my_clients, my_books, my_gstins, can_see_client, can_work_client, subuser_trusted,
--                    assert_client / assert_work / assert_book / assert_books / assert_gstin / assert_admin / assert_row /
--                    assert_rows / assert_rows_json (each raises 42501 'not_your_client', 'look_only' or 'admin_only'),
--                    subuser_row_client, subuser_keep. Every assert_* lets through a call with no person (service role,
--                    postgres, cron: auth.uid() null and the JWT role not anon/authenticated), FinCom staff
--                    (is_superadmin) and the firm's Admins, so the owner path and the bridge/Tally jobs are unchanged.
--   triggers         clients_give_creator (D1: a client a sub-user makes is theirs), members_keep_an_owner (a firm never
--                    loses its last active owner by an update, except FinCom's console switch-off), audit_member_clients
--                    (access.give / access.take in activity, as audit_members writes person.*).
--   member_clients_set(firm, user, add[], remove[], by)  service role only: the admin edge function's one write path.
--   BACKFILL (D5): every existing non-owner member (staff or readonly, active or not) is given every client of their firm
--                    now, so nobody loses anything when 287 narrows the policies. Re-running the file gives only what is
--                    missing (on conflict do nothing); a row an Admin took away is never given back by it.
-- ADD-ONLY: two new tables, new functions and triggers, grants. No column of an existing table, no policy of an existing
-- table, no row removed. Guarded: runs after the security migrations (my_firm, is_superadmin, can_write present) and never
-- over a member_clients of another shape. One transaction, lock_timeout 10 s, safe twice.
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regprocedure('public.my_firm()') is null or to_regprocedure('public.is_superadmin()') is null
     or to_regprocedure('public.can_write()') is null or to_regclass('public.members') is null or to_regclass('public.clients') is null then
    raise exception 'migration 286 runs after the security migrations (my_firm, is_superadmin, can_write). Nothing was changed';
  end if;
  if to_regclass('public.member_clients') is not null and not exists (
       select 1 from information_schema.columns where table_schema = 'public' and table_name = 'member_clients' and column_name = 'taken_at') then
    raise exception 'migration 286: a member_clients that is not this file''s is there. Nothing was changed';
  end if;
end $guard$;

-- ---------------------------------------------------------------------------------------------------------- tables
create table if not exists public.member_clients (
  firm_id    uuid not null references public.firms(id) on delete cascade,
  user_id    uuid not null references public.members(user_id) on delete cascade,
  client_id  text not null,
  given_by   uuid,                      -- null: given by 286's backfill (D5)
  given_at   timestamptz not null default now(),
  taken_by   uuid,
  taken_at   timestamptz,               -- set when an Admin takes the client away; the row is kept
  primary key (firm_id, user_id, client_id),
  foreign key (firm_id, client_id) references public.clients(firm_id, id) on update cascade on delete cascade
);
create index if not exists member_clients_client on public.member_clients (firm_id, client_id);
create index if not exists member_clients_user_live on public.member_clients (user_id) where taken_at is null;
alter table public.member_clients enable row level security;

create table if not exists public.access_asks (
  id          bigserial primary key,
  firm_id     uuid not null references public.firms(id) on delete cascade,
  user_id     uuid not null,
  client_id   text not null,
  asked_at    timestamptz not null default now(),
  answered_by uuid,
  answered_at timestamptz,
  answer      text check (answer is null or answer in ('given', 'refused'))
);
create index if not exists access_asks_open on public.access_asks (firm_id, asked_at desc) where answered_at is null;
alter table public.access_asks enable row level security;

revoke all on table public.member_clients from public, anon, authenticated;
revoke all on table public.access_asks from public, anon, authenticated;
grant select on table public.member_clients to authenticated;
grant select on table public.access_asks to authenticated;
grant select, insert, update, delete, truncate, references, trigger on table public.member_clients to service_role;
grant select, insert, update, delete, truncate, references, trigger on table public.access_asks to service_role;
grant usage, select on sequence public.access_asks_id_seq to service_role;

-- ---------------------------------------------------------------------------------------------------------- helpers
-- an active owner of the caller's firm (fb_is_owner's test, by its own name)
create or replace function public.is_firm_admin() returns boolean
language sql stable security definer set search_path = public, pg_temp as $f$
  select exists (select 1 from public.members m where m.user_id = auth.uid() and m.active and m.role = 'owner' and m.firm_id = public.my_firm())
$f$;

-- a call with no person: service role, postgres, cron (never anon or a signed-in person)
create or replace function public.subuser_trusted() returns boolean
language sql stable security definer set search_path = public, pg_temp as $f$
  select auth.uid() is null and coalesce(auth.role(), '') not in ('anon', 'authenticated')
$f$;

-- the client ids the caller may open: an Admin every client of the firm, anyone else their given rows
create or replace function public.my_clients() returns setof text
language sql stable security definer set search_path = public, pg_temp as $f$
  select c.id from public.clients c where c.firm_id = public.my_firm() and public.is_firm_admin()
  union all
  select g.client_id from public.member_clients g
   where g.firm_id = public.my_firm() and g.user_id = auth.uid() and g.taken_at is null and not public.is_firm_admin()
$f$;

-- the books (Tally and FinCom Books) of those clients; an Admin every book of the firm
create or replace function public.my_books() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $f$
  select b.book_id from public.tally_books b
   where b.firm_id = public.my_firm() and (public.is_firm_admin() or b.client_id = any(array(select public.my_clients())))
  union all
  select b.book_id from public.fb_books b
   where b.firm_id = public.my_firm() and (public.is_firm_admin() or b.client_id = any(array(select public.my_clients())))
$f$;

-- the GSTINs of those clients, upper case (the gst_* tables are keyed by GSTIN)
create or replace function public.my_gstins() returns setof text
language sql stable security definer set search_path = public, pg_temp as $f$
  select distinct upper(btrim(c.gstin)) from public.clients c
   where c.firm_id = public.my_firm() and coalesce(btrim(c.gstin), '') <> '' and c.id = any(array(select public.my_clients()))
$f$;

create or replace function public.can_see_client(p_client text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $f$
  select public.my_firm() is not null and (public.is_firm_admin() or p_client = any(array(select public.my_clients())))
$f$;

create or replace function public.can_work_client(p_client text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $f$
  select public.can_see_client(p_client) and public.can_write()
$f$;

create or replace function public.assert_client(p_client text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  if p_client is null or not (p_client = any(array(select public.my_clients()))) then
    raise exception 'not_your_client' using errcode = '42501', hint = 'This client is not one of yours. Ask your admin for access.';
  end if;
end $f$;

-- for edge functions that write or post: the client, and (for a sub-user) not look-only
create or replace function public.assert_work(p_client text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  perform public.assert_client(p_client);
  if not public.can_write() then
    raise exception 'look_only' using errcode = '42501', hint = 'You can look at this client but not change it.';
  end if;
end $f$;

create or replace function public.assert_book(p_book uuid) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  if p_book is null or not (p_book = any(array(select public.my_books()))) then
    raise exception 'not_your_client' using errcode = '42501', hint = 'This client is not one of yours. Ask your admin for access.';
  end if;
end $f$;

create or replace function public.assert_books(p_books uuid[]) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare mine uuid[];
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  mine := array(select public.my_books());
  if p_books is null or exists (select 1 from unnest(p_books) b where b is null or not (b = any(mine))) then
    raise exception 'not_your_client' using errcode = '42501', hint = 'This client is not one of yours. Ask your admin for access.';
  end if;
end $f$;

create or replace function public.assert_gstin(p_gstin text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  if p_gstin is null or not (upper(btrim(p_gstin)) = any(array(select public.my_gstins()))) then
    raise exception 'not_your_client' using errcode = '42501', hint = 'This client is not one of yours. Ask your admin for access.';
  end if;
end $f$;

create or replace function public.assert_admin() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  raise exception 'admin_only' using errcode = '42501', hint = 'Only an Admin of the firm can do this.';
end $f$;

-- the client a row belongs to, inside the caller's firm: its client id, '*' for a firm-level row anyone may touch,
-- null when the row is not in the firm (refused the same way as another person's client: nothing is given away)
create or replace function public.subuser_row_client(p_kind text, p_id text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare f uuid := public.my_firm(); c text; b uuid;
begin
  if f is null or p_id is null then return null; end if;
  case p_kind
    when 'post_job' then
      select j.client_id into c from tally_post_jobs j where j.firm_id = f and j.id::text = p_id;
    when 'post_check' then
      select j.client_id into c from tally_post_checks k join tally_post_jobs j on j.id = k.job_id where k.firm_id = f and k.id::text = p_id;
    when 'night_entry' then
      select x.client_id into c from night_entries x where x.firm_id = f and x.id::text = p_id;
    when 'night_finding' then
      select x.client_id into c from night_findings x where x.firm_id = f and x.id::text = p_id;
    when 'client_ask' then
      select x.client_id into c from client_asks x where x.firm_id = f and x.id::text = p_id;
    when 'register' then
      select x.client_id into c from tally_post_register x where x.firm_id = f and x.fincom_id = p_id;
    when 'alert' then
      select x.client_id, x.book_id into c, b from tally_alerts x where x.firm_id = f and x.id::text = p_id;
      if found and c is null then
        if b is null then return '*'; end if;
        select t.client_id into c from tally_books t where t.book_id = b and t.firm_id = f;
      end if;
    when 'ledger_drop' then
      select t.client_id into c from tally_ledger_drops x join tally_books t on t.book_id = x.book_id where x.firm_id = f and x.id::text = p_id;
    when 'recorder_line' then
      select coalesce(x.client_id, t.client_id) into c from tally_recorder_lines x left join tally_books t on t.book_id = x.book_id
       where x.firm_id = f and x.id::text = p_id;
    when 'row_key' then   -- a posting row: '<job uuid>:<entry>', or 'local:<id>' (a bill posted straight to a bridge)
      if p_id ~ '^local:' then return '*'; end if;
      select j.client_id into c from tally_post_jobs j where j.firm_id = f and j.id::text = split_part(p_id, ':', 1);
    else
      raise exception 'subuser_row_client: unknown kind %', p_kind using errcode = '22023';
  end case;
  return c;
end $f$;

create or replace function public.assert_row(p_kind text, p_id text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare c text;
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  c := public.subuser_row_client(p_kind, p_id);
  if c = '*' then return; end if;
  if c is null or not (c = any(array(select public.my_clients()))) then
    raise exception 'not_your_client' using errcode = '42501', hint = 'This client is not one of yours. Ask your admin for access.';
  end if;
end $f$;

create or replace function public.assert_rows(p_kind text, p_ids text[]) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare i text;
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  if p_ids is null then return; end if;   -- the function itself refuses an empty list
  if cardinality(p_ids) > 2000 then raise exception 'too many rows at once' using errcode = '22023'; end if;
  foreach i in array p_ids loop perform public.assert_row(p_kind, i); end loop;
end $f$;

-- every element's client of a jsonb list (ml_examples_add's rows)
create or replace function public.assert_rows_json(p_rows jsonb, p_key text) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare e jsonb;
begin
  if public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then return; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then return; end if;   -- the function itself refuses it
  for e in select value from jsonb_array_elements(p_rows) loop perform public.assert_client(e ->> p_key); end loop;
end $f$;

-- a firm-wide answer's list p_key narrowed to the caller's clients ({..., "books": [{"book": .., "client": ..}, ..]});
-- an element with neither key is dropped for a sub-user. Admins, FinCom staff and the service role get it whole.
create or replace function public.subuser_keep(p_out jsonb, p_key text) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $f$
declare mine text[]; bks text[];
begin
  if p_out is null or jsonb_typeof(p_out -> p_key) is distinct from 'array'
     or public.subuser_trusted() or public.is_superadmin() or public.is_firm_admin() then
    return p_out;
  end if;
  mine := array(select public.my_clients());
  bks := array(select b::text from public.my_books() b);
  return jsonb_set(p_out, array[p_key], coalesce((
    select jsonb_agg(e order by o) from jsonb_array_elements(p_out -> p_key) with ordinality x(e, o)
     where (e ->> 'client') = any(mine) or (e ->> 'book') = any(bks)), '[]'::jsonb));
end $f$;

-- "Ask your admin for access" (no-access page). The client must be one of the firm's; a person who already has it is told so
create or replace function public.access_ask(p_client text) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $f$
declare f uuid := public.my_firm(); u uuid := auth.uid();
begin
  if f is null or u is null then raise exception 'not a member of a firm' using errcode = '42501'; end if;
  if not exists (select 1 from clients c where c.firm_id = f and c.id = p_client) then
    return jsonb_build_object('ok', false, 'error', 'no such client');
  end if;
  if public.can_see_client(p_client) then return jsonb_build_object('ok', true, 'already', true); end if;
  if exists (select 1 from access_asks a where a.firm_id = f and a.user_id = u and a.client_id = p_client and a.answered_at is null) then
    return jsonb_build_object('ok', true, 'asked', true);
  end if;
  if (select count(*) from access_asks a where a.firm_id = f and a.user_id = u and a.answered_at is null) >= 20 then
    return jsonb_build_object('ok', false, 'error', 'You have 20 questions waiting for your admin already.');
  end if;
  insert into access_asks (firm_id, user_id, client_id) values (f, u, p_client);
  return jsonb_build_object('ok', true, 'asked', true);
end $f$;

-- the admin edge function's write path (service role only): give and take clients for one person, in one transaction.
-- The edge function checks that the caller is an Admin of p_firm; this refuses a person changing their own access,
-- a person or client not of the firm. Giving clears taken_at; taking marks it (the row is kept).
create or replace function public.member_clients_set(p_firm uuid, p_user uuid, p_add text[], p_remove text[], p_by uuid) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $f$
declare n_add int := 0; n_rm int := 0; bad text;
begin
  if p_by is null or p_by = p_user then raise exception 'nobody changes their own access' using errcode = '42501'; end if;
  if not exists (select 1 from members m where m.user_id = p_user and m.firm_id = p_firm) then
    raise exception 'not a member of this firm' using errcode = '42501';
  end if;
  select string_agg(x, ', ') into bad from unnest(coalesce(p_add, '{}') || coalesce(p_remove, '{}')) x
   where not exists (select 1 from clients c where c.firm_id = p_firm and c.id = x);
  if bad is not null then raise exception 'not clients of this firm: %', left(bad, 300) using errcode = '22023'; end if;
  insert into member_clients (firm_id, user_id, client_id, given_by, given_at)
  select p_firm, p_user, x, p_by, now() from unnest(coalesce(p_add, '{}')) x
  on conflict (firm_id, user_id, client_id) do update set given_by = excluded.given_by, given_at = now(), taken_by = null, taken_at = null
   where member_clients.taken_at is not null;
  get diagnostics n_add = row_count;
  update member_clients set taken_by = p_by, taken_at = now()
   where firm_id = p_firm and user_id = p_user and taken_at is null and client_id = any(coalesce(p_remove, '{}'));
  get diagnostics n_rm = row_count;
  return jsonb_build_object('ok', true, 'given', n_add, 'taken', n_rm);
end $f$;

-- ---------------------------------------------------------------------------------------------------------- triggers
-- D1: a client made by a sub-user is theirs (Admins see it anyway)
create or replace function public.clients_give_creator() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if auth.uid() is not null and exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = new.firm_id
                                          and m.active and m.role <> 'owner') then
    insert into member_clients (firm_id, user_id, client_id, given_by) values (new.firm_id, auth.uid(), new.id, auth.uid())
    on conflict (firm_id, user_id, client_id) do nothing;
  end if;
  return null;
end $f$;
drop trigger if exists clients_give_creator on public.clients;
create trigger clients_give_creator after insert on public.clients for each row execute function public.clients_give_creator();

-- a firm never loses its last active owner by an update (the admin function checks it too: this is the second wall).
-- FinCom's console switch-off (console_off_at set) and FinCom staff are let through, as today
create or replace function public.members_keep_an_owner() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  if old.role = 'owner' and old.active
     and (new.role is distinct from 'owner' or not coalesce(new.active, false) or new.firm_id is distinct from old.firm_id)
     and new.console_off_at is not distinct from old.console_off_at and not public.is_superadmin()
     and not exists (select 1 from members m where m.firm_id = old.firm_id and m.user_id <> old.user_id and m.active and m.role = 'owner') then
    raise exception 'last_admin' using errcode = '42501', hint = 'A firm needs at least one Admin. Make someone else an Admin first.';
  end if;
  return new;
end $f$;
drop trigger if exists members_keep_an_owner on public.members;
create trigger members_keep_an_owner before update on public.members for each row execute function public.members_keep_an_owner();

-- access.give / access.take in activity (the backfill, given_by null, writes one summary row per person instead)
create or replace function public.audit_member_clients() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
declare who text;
begin
  if tg_op = 'INSERT' and new.given_by is null then return null; end if;
  if tg_op = 'UPDATE' and new.taken_at is not distinct from old.taken_at then return null; end if;
  select m.email into who from members m where m.user_id = new.user_id;
  insert into activity (firm_id, user_id, client_id, what, detail, at)
  values (new.firm_id, coalesce(auth.uid(), case when new.taken_at is null then new.given_by else new.taken_by end), new.client_id,
          case when new.taken_at is null then 'access.give' else 'access.take' end, coalesce(who, new.user_id::text), now());
  return null;
end $f$;
drop trigger if exists audit_member_clients on public.member_clients;
create trigger audit_member_clients after insert or update on public.member_clients for each row execute function public.audit_member_clients();

-- ---------------------------------------------------------------------------------------------------------- policies
drop policy if exists member_clients_read on public.member_clients;
create policy member_clients_read on public.member_clients as permissive for select to authenticated
  using (firm_id = (select public.my_firm()) and ((select public.is_firm_admin()) or user_id = (select auth.uid())));
drop policy if exists access_asks_read on public.access_asks;
create policy access_asks_read on public.access_asks as permissive for select to authenticated
  using (firm_id = (select public.my_firm()) and ((select public.is_firm_admin()) or user_id = (select auth.uid())));

-- ---------------------------------------------------------------------------------------------------------- grants
do $g$
declare s text;
begin
  foreach s in array array['is_firm_admin()', 'subuser_trusted()', 'my_clients()', 'my_books()', 'my_gstins()', 'can_see_client(text)',
    'can_work_client(text)', 'assert_client(text)', 'assert_work(text)', 'assert_book(uuid)', 'assert_books(uuid[])', 'assert_gstin(text)',
    'assert_admin()', 'assert_row(text,text)', 'assert_rows(text,text[])', 'assert_rows_json(jsonb,text)',
    'subuser_keep(jsonb,text)', 'access_ask(text)'] loop
    execute format('revoke all on function public.%s from public, anon', s);
    execute format('grant execute on function public.%s to authenticated, service_role', s);
  end loop;
  -- subuser_row_client names any row's client: only the assert_* functions (definer) call it, never a person
  foreach s in array array['member_clients_set(uuid,uuid,text[],text[],uuid)', 'subuser_row_client(text,text)', 'clients_give_creator()', 'members_keep_an_owner()', 'audit_member_clients()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', s);
    execute format('grant execute on function public.%s to service_role', s);
  end loop;
end $g$;
comment on table public.member_clients is 'sub-users: the clients given to each non-Admin member; taken_at marks access taken away (migration 286)';
comment on table public.access_asks is 'sub-users: "ask your admin for access" (migration 286)';
comment on function public.my_clients() is 'sub-users: the client ids the caller may open (migration 286)';

-- ---------------------------------------------------------------------------------------------------------- backfill (D5)
with given as (
  insert into public.member_clients (firm_id, user_id, client_id, given_by, given_at)
  select m.firm_id, m.user_id, c.id, null, now()
    from public.members m join public.clients c on c.firm_id = m.firm_id
   where m.role in ('staff', 'readonly')
     and not exists (select 1 from public.member_clients g where g.user_id = m.user_id)   -- never touched: a person handled before keeps their list
  on conflict (firm_id, user_id, client_id) do nothing
  returning firm_id, user_id)
insert into public.activity (firm_id, user_id, client_id, what, detail, at)
select g.firm_id, null, '', 'access.backfill', coalesce(m.email, g.user_id::text) || ': every current client (' || count(*) || ')', now()
  from given g left join public.members m on m.user_id = g.user_id
 group by g.firm_id, g.user_id, m.email;

notify pgrst, 'reload schema';
commit;
