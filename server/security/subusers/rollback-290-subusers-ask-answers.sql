-- Rollback of migration 290 (sub-users: access requests answered). NOT a migration: run by hand only if 290 has to be
-- taken back, FIRST (before rollback-289 ... -286). Removes access_ask_dismiss and the give trigger. The answers already
-- written stay, and so does the CHECK that allows 'dismissed' (add-only; narrowing it would fail on a dismissed row).
-- Safe to run twice.
begin;
set local lock_timeout = '10s';
drop trigger if exists access_asks_answer_given on public.member_clients;
drop function if exists public.access_asks_answer_given();
drop function if exists public.access_ask_dismiss(bigint);
notify pgrst, 'reload schema';
commit;
