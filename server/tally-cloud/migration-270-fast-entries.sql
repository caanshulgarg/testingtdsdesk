-- migration-270-fast-entries.sql (22-Dec-2026, branch fast-entries-on). Written, NOT run: the owner runs it (staging first).
-- Needs 123 (public.feature_flags, feature_flag_rules; the console's Flags page). Add-only and idempotent: run twice, the
-- same.
-- Why (the owner's "Ok", 22-Dec-2026: "read 30 days at once" for every firm): tally-ingest's beat answer carries
-- fastEntries (bridge 2.5.41 applyFastEntries switches its window read with it), read from the console flag
-- tally.fast_entries at most once a minute:
--   - default_on is the global switch: true (this row) = on for every firm; false = off for every firm;
--   - a firm rule (scope 'firm', value false, optional until) turns one firm off; a firm rule true does NOT turn a firm on
--     while the global switch is off (the kill switch wins); plan rules are not read;
--   - no row, or the read fails: fastEntries false (the safe side).
--     A failed read is kept as false for up to a minute (the cache), then read again: a passing database fault can
--     switch the fast read off everywhere for about a minute.
-- Flip it (service role, the SQL editor; or the console's Flags page):
--   off for all:   update public.feature_flags set default_on = false, updated_at = now() where key = 'tally.fast_entries';
--   on for all:    update public.feature_flags set default_on = true,  updated_at = now() where key = 'tally.fast_entries';
--   off for a firm: insert into public.feature_flag_rules (flag_key, scope, target_id, value, note)
--                   values ('tally.fast_entries', 'firm', '<firm uuid>', false, 'fast read off')
--                   on conflict (flag_key, scope, target_id) do update set value = false, until = null, updated_at = now();
--   back on:        delete from public.feature_flag_rules where flag_key = 'tally.fast_entries' and scope = 'firm' and target_id = '<firm uuid>';
-- Takes effect within a minute (the cache), at each bridge's next beat. The days a book per answer are capped for every bridge of 2.5.41
-- or later (whatever this flag says): max(3, min(30, 3000 / the book's busiest known day)), 3 when none is known. Grants: 123's (both tables service role only);
-- nothing new to grant.

begin;
set local lock_timeout = '10s';

insert into public.feature_flags (key, description, default_on)
values ('tally.fast_entries',
        'FinCom Bridge: read up to 30 days of older entries per Tally request (FastEntries). Off here: off for every firm; a firm rule false: off for that firm.',
        true)
on conflict (key) do nothing;

commit;
