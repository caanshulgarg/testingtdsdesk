-- migration-241-handover-place-ok.sql (18-Dec-2026, branch next-any-computer). Written, NOT run: the owner reads it and
-- runs it after his own review. Runs after 110 (tally_link_places); independent of 238 and 239.
--
-- Why (the re-review of next-any-computer, item 2): a posting moves to another computer of the firm whose Tally has the
-- same company open. When FinCom cannot tell that computer's place is the same books (copyVerdict "unknown": a drive
-- letter on two computers, two names of one server), a copy made after the last FinCom posting would pass any proof in
-- Tally, so the FIRST move into that place needs the owner's one click. The click is kept with the place, so later moves
-- into the same place of the same book go by themselves. tally_link_places' states (chosen / waiting / not_used) say
-- which place FinCom READS the company from; "chosen" is one place only, so the owner's word for posting is kept apart.
--
-- What 241 does: two columns on tally_link_places, nothing else:
--   handover_ok_at timestamptz  when the owner said this place holds the books (tally-ingest handover_ok)
--   handover_ok_by uuid         who said it (the owner's user id)
-- tally-ingest reads them (a cloud without 241: never remembered, the owner asked for each posting) and writes them only
-- from the owner's click. Add-only, idempotent (add column if not exists); no row changed; one transaction, lock_timeout
-- 10 s. No function, so no SECURITY DEFINER. Grants explicit and as 110 left them (the table's: select for authenticated
-- under its firm policy, all for service_role; tally-ingest writes as service_role).
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regclass('public.tally_link_places') is null then
    raise exception 'migration 241: public.tally_link_places is missing (run 110 first)';
  end if;
end $guard$;

alter table public.tally_link_places add column if not exists handover_ok_at timestamptz;
alter table public.tally_link_places add column if not exists handover_ok_by uuid;
comment on column public.tally_link_places.handover_ok_at is 'the owner said this place holds the books: postings may move here (migration 241)';
comment on column public.tally_link_places.handover_ok_by is 'who said so (migration 241)';

revoke all on public.tally_link_places from public, anon, authenticated;
grant select on public.tally_link_places to authenticated;
grant all on public.tally_link_places to service_role;

commit;
