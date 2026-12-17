-- migration-235-day-read-at.sql (17-Dec-2026, branch next-fix-payroll-stuck). Written, NOT run: the owner reads it and runs
-- it after his own review. Runs after 182 and 234 (their tables and helpers are checked first).
-- Why (staging, 17-Dec-2026 ~13:45 IST, a client's November payroll): Post to Tally said for over 10 minutes "Part 1: FinCom
-- is checking Tally's 30-Nov and will send it again by itself (about 2 minutes)". The Tally computer DID read 30-Nov (234's
-- read back, handed 13:57:42 IST, listed 13:57:44, Tally's day the same as FinCom's copy), but a day read that finds Tally the
-- same as FinCom's copy uploads nothing, so tally_days.at (the only read time the page could see) stayed at the day's last
-- upload, before the send; and tally_check_days / tally_period_days (where that read is recorded) have row security with no
-- policy for members. The page waited for a time that never moves.
-- What 235 does (one function; nothing asked of Tally, nothing written):
--   tally_days_read_at(p_books uuid[], p_days date[]), for a member of the firm: for each of the firm's books asked and each
--   day (at most 62 days, 8 books), when FinCom's copy of that day was last known to match Tally: the latest of the day's
--   upload (tally_days.at), a whole-day check read that found it the same and needed no upload (tally_check_days: via day or
--   split, done, upload_at empty, same not false: 182's tally_day_read_for rule), and a period count that needed no upload
--   (tally_period_days: done, upload_at empty). -> [{book_id, day, at}]
-- Add-only: one function; nothing dropped, truncated or replaced. One transaction, lock_timeout 10 s; safe to run twice.
-- SECURITY DEFINER with search_path public, pg_temp; grants explicit (authenticated).
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard: what 235 needs, and its name free
do $names$
declare bad text[] := '{}'; h text;
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_days_read_at'
               and (coalesce(obj_description(p.oid, 'pg_proc'), '') <> 'tally days read at (migration 235)'
                    or pg_get_function_identity_arguments(p.oid) <> 'p_books uuid[], p_days date[]')) then
    bad := bad || 'a function named tally_days_read_at exists that is not 235''s'::text;
  end if;
  foreach h in array array['public.my_firm()'] loop
    if to_regprocedure(h) is null then bad := bad || ('function ' || h || ' is missing'); end if;
  end loop;
  foreach h in array array['public.tally_books', 'public.tally_days', 'public.tally_check_days', 'public.tally_period_days'] loop
    if to_regclass(h) is null then bad := bad || ('table ' || h || ' is missing'); end if;
  end loop;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 235: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $names$;

-- ---------------------------------------------------------------- 1. when each day was last known to match Tally
create or replace function public.tally_days_read_at(p_books uuid[], p_days date[]) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm();
begin
  if f is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(array_length(p_books, 1), 0) = 0 or coalesce(array_length(p_days, 1), 0) = 0 then return '[]'::jsonb; end if;
  if array_length(p_books, 1) > 8 or array_length(p_days, 1) > 62 then
    return jsonb_build_object('ok', false, 'error', 'At most 8 books and 62 days at a time.'); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('book_id', z.book_id, 'day', z.day, 'at', z.at) order by z.book_id, z.day)
      from (select b.book_id, d.day,
                   greatest((select t.at from tally_days t where t.book_id = b.book_id and t.day = d.day),
                            (select max(k.listed_at) from tally_check_days k
                              where k.book_id = b.book_id and k.day = d.day and k.via in ('day', 'split') and k.done_at is not null
                                and k.upload_at is null and k.same is not false),
                            (select max(x.counted_at) from tally_period_days x
                              where x.book_id = b.book_id and x.day = d.day and x.done_at is not null and x.upload_at is null)) as at
              from tally_books b
              cross join (select distinct y as day from unnest(p_days) y where y is not null) d
             where b.firm_id = f and b.book_id = any(p_books)) z
     where z.at is not null), '[]'::jsonb);
end $function$;
comment on function public.tally_days_read_at(uuid[], date[]) is 'tally days read at (migration 235)';
revoke all on function public.tally_days_read_at(uuid[], date[]) from public, anon, authenticated;
grant execute on function public.tally_days_read_at(uuid[], date[]) to authenticated;

commit;
