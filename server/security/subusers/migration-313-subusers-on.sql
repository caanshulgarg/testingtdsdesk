-- migration-313-subusers-on.sql (01-Jan-2027, branch next-quick-subusers-on). Written, NOT run: the owner runs it (staging first).
-- Tested by tests/run_migration313.py.
-- Why: the owner approved sub-users for every firm. The app shows them only while the console flag "subusers" is on
-- (app/src/subusers/gate.js, read through flags_for_me -> flags_resolve, migration 123); the row had default_on false and
-- one firm rule true. The database's own walls (286-290: member_clients, the narrowed policies, the guarded RPCs) are on for
-- every firm whatever the flag says; the flag only shows the screens (People, Give clients, the no-access page, held postings).
-- What 313 does: feature_flags 'subusers' default_on = true (inserted if missing), so every firm, old and new, gets it.
-- The console keeps its switch: a firm rule false (Flags page) still turns one firm off (flags_resolve: firm rule first).
-- Refuses (nothing changed) unless 286-290 are there. No function, grant or table changed; safe twice (the second run
-- changes nothing). Undo: update public.feature_flags set default_on = false, updated_at = now() where key = 'subusers';
begin;
set local lock_timeout = '3s';

do $g$
begin
  if to_regclass('public.feature_flags') is null then raise exception '313: public.feature_flags is missing (needs 123), nothing changed'; end if;
  if to_regclass('public.member_clients') is null or to_regprocedure('public.my_clients()') is null
     or to_regprocedure('public.access_ask_dismiss(bigint)') is null
     or not exists (select 1 from pg_policy where polrelid = to_regclass('public.clients') and polname = 'clients_read'
                    and pg_get_expr(polqual, polrelid) like '%my_clients()%') then
    raise exception '313: the sub-users database work (286-290) is not all there, nothing changed';
  end if;
end $g$;

insert into public.feature_flags (key, description, default_on)
values ('subusers', 'Sub-users: staff/readonly members see only the clients given to them; only an Admin gives them. On for every firm; a firm rule false turns one firm off.', true)
on conflict (key) do update set default_on = true, description = excluded.description, updated_at = now()
  where public.feature_flags.default_on is distinct from true or public.feature_flags.description is distinct from excluded.description;

commit;
