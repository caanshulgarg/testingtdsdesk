-- Rollback of migration 286 (sub-users foundation). NOT a migration: run by hand only if 286 has to be taken back, LAST
-- (after rollback-289, -288 and -287: their policies and wrappers call 286's functions, so a drop here fails while they
-- are there, and nothing is changed). Removes 286's two tables, then its triggers and functions.
-- member_clients holds who was given which client (the backfill's rows too) and access_asks the questions people asked:
-- refused while either has rows unless, after keeping a copy (select * from member_clients; select * from access_asks),
-- the person sets for this session:  set fincom.subusers_rollback = 'drop-with-rows';
-- Safe to run twice.
begin;
set local lock_timeout = '10s';
do $$
begin
  if to_regclass('public.member_clients') is not null
     and (exists (select 1 from public.member_clients) or exists (select 1 from public.access_asks))
     and coalesce(current_setting('fincom.subusers_rollback', true), '') <> 'drop-with-rows' then
    raise exception 'member_clients has % rows and access_asks % rows: keep a copy first, then set fincom.subusers_rollback = ''drop-with-rows''',
      (select count(*) from public.member_clients), (select count(*) from public.access_asks);
  end if;
end $$;
drop table if exists public.access_asks;
drop table if exists public.member_clients;   -- its policy, trigger and index go with it
drop trigger if exists clients_give_creator on public.clients;
drop trigger if exists members_keep_an_owner on public.members;
drop function if exists public.clients_give_creator();
drop function if exists public.members_keep_an_owner();
drop function if exists public.audit_member_clients();
drop function if exists public.member_clients_set(uuid, uuid, text[], text[], uuid);
drop function if exists public.access_ask(text);
drop function if exists public.subuser_keep(jsonb, text);
drop function if exists public.assert_rows_json(jsonb, text);
drop function if exists public.assert_rows(text, text[]);
drop function if exists public.assert_row(text, text);
drop function if exists public.subuser_row_client(text, text);
drop function if exists public.assert_admin();
drop function if exists public.assert_gstin(text);
drop function if exists public.assert_books(uuid[]);
drop function if exists public.assert_book(uuid);
drop function if exists public.assert_work(text);
drop function if exists public.assert_client(text);
drop function if exists public.can_work_client(text);
drop function if exists public.can_see_client(text);
drop function if exists public.my_gstins();
drop function if exists public.my_books();
drop function if exists public.my_clients();
drop function if exists public.subuser_trusted();
drop function if exists public.is_firm_admin();
notify pgrst, 'reload schema';
commit;
