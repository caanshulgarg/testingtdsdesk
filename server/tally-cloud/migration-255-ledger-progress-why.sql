-- migration-255-ledger-progress-why.sql (19-Dec-2026, branch next-bridge-masters, FinCom Bridge 2.5.37). Written, NOT run:
-- the owner reads it and runs it after his own review. Needs what staging already runs: tally_ledger_progress (98);
-- the file stops, changing nothing, when it is missing. Made-up data only in its test (tests/run_migration255.py, a throwaway PostgreSQL).
--
-- Why (the masters investigation of 19-Dec-2026): a masters read that failed sent its reason with the round's end
-- (ledger_progress why), and tally-ingest dropped it; and nothing compared Tally's own ledger count (FinComLedgerIds) with
-- the ledgers read, so a book could stay short of ledgers with nothing asking again.
--
-- What 255 does (add-only: two columns, one function; nothing dropped, no row changed by the file):
--   1. tally_ledger_progress: why (the failed round's reason as the bridge said it, at most 300 characters), tally_of
--      (Tally's own count at the round's end, FinComLedgerIds), so FinCom can set Tally's count beside its live ledgers.
--   2. tally_ledger_progress_note(book, round, why, tally_of): kept on the book's progress row of that round (a row of
--      another round is left alone); a round's end with no why clears it.
-- (The owner, 19-Dec-2026: "precise, in one go". The bridge compares Tally's count with what it read in the same pass and
-- re-reads only the missing ledgers by MasterID; FinCom asks no whole-list re-read from this count.)
-- One transaction, lock_timeout 10 s; safe to run twice. SECURITY DEFINER with search_path public, pg_temp; grants
-- explicit: service_role only (tally-ingest), nothing for public, anon or authenticated.
-- Deploy order: 255, then the tally-ingest of this branch. Without 255 that tally-ingest keeps the progress as before
-- (said once in its log).
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard
do $guard$
begin
  if to_regclass('public.tally_ledger_progress') is null then
    raise exception 'migration 255: tally_ledger_progress is missing (run 98 first)';
  end if;
end $guard$;

-- ---------------------------------------------------------------- 1. the columns
alter table public.tally_ledger_progress add column if not exists why text check (why is null or length(why) <= 300);
alter table public.tally_ledger_progress add column if not exists tally_of integer check (tally_of is null or tally_of between 0 and 10000000);

-- ---------------------------------------------------------------- 2. a round's end: why and Tally's count
create or replace function public.tally_ledger_progress_note(p_book uuid, p_round text, p_why text, p_tally_of integer) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare n int;
begin
  update tally_ledger_progress
     set why = nullif(left(btrim(coalesce(p_why, '')), 300), ''),
         tally_of = case when p_tally_of is null or p_tally_of <= 0 then null else least(p_tally_of, 10000000) end
   where book_id = p_book and round = left(coalesce(p_round, ''), 64);
  get diagnostics n = row_count;
  return jsonb_build_object('ok', n > 0);
end $function$;
comment on function public.tally_ledger_progress_note(uuid, text, text, integer) is 'a ledger round''s end: why it failed and Tally''s own count (migration 255)';
revoke all on function public.tally_ledger_progress_note(uuid, text, text, integer) from public, anon, authenticated;
grant execute on function public.tally_ledger_progress_note(uuid, text, text, integer) to service_role;

commit;
