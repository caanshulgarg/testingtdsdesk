-- migration-260 (next-fix-popup, 20-Dec-2026; the owner: "No entry should remain silent.."): one partial index for the
-- firm-wide notice of entries not in Tally yet (app/src/lib/notInTally.js: the bell and Home read, by the firm's own read
-- policy, the firm's register rows that are queued, with the bridge, refused or held, and not closed). Without it that
-- read walks every register row of the firm; with it, only the open ones.
-- Add-only and idempotent: one index, no table, column, function, policy or grant changes (none needed: the index
-- serves the existing select of the firm's own rows). Plain CREATE INDEX (not CONCURRENTLY: that cannot run inside a
-- transaction); the register is small (thousands of rows), so the share lock is brief, and lock_timeout keeps it from
-- waiting behind a writer: if it cannot take the lock in 10 s, nothing changes and it can be run again.
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regclass('public.tally_post_register') is null then raise exception 'migration 260: table public.tally_post_register is missing. Nothing was changed.'; end if;
  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'tally_post_register_open_firm' and c.relkind <> 'i') then
    raise exception 'migration 260: another object named tally_post_register_open_firm exists. Nothing was changed.'; end if;
end $guard$;

create index if not exists tally_post_register_open_firm on public.tally_post_register (firm_id)
  where closed_at is null and state in ('queued', 'sent', 'refused', 'needs_review');

commit;
