-- migration-245 (next-zero-exceptions, 18-Dec-2026; reworked after the review of 19e2f4d21). Written, NOT run: the owner
-- reads it and runs it after his own review.
-- Why (the owner: "I don't want held-for-exception type of mistakes in the system", and posting must flow): Tally sets
-- aside an entry whose voucher number its type already has this financial year ONLY when the type prevents duplicates.
-- For a type the client said does (Client setup › Tally numbering, app/src/lib/zeroExcGlue.js), the check before sending
-- asks FinCom's cloud copy ONCE a posting, for those entries' numbers only, stopped at 1.5 s on the page (no answer: sent).
-- What 245 does:
--   1. ONE new function, tally_voucher_numbers_taken(p_client text, p_pairs jsonb) -> jsonb, read-only: p_pairs
--      [{type, number, date (yyyymmdd)}] (at most 5,000 read; a date that is no day is left out, never an error); the
--      answer: the client's Tally vouchers (FinCom's copy, not deleted) of that voucher type (letter case aside), with that
--      number (letter case and outer spaces aside), dated in the pair's financial year (April to March): [{type, number,
--      date, party, guid, tag (FinCom's mark in the narration, "" when none), cancelled, optional}]. The book is
--      tally_pick's (the firm's own: my_firm() inside it), resolved once a financial year, not once a pair.
--   2. Its comment names 245; a function of that name with another comment (or other arguments) is never replaced.
--   3. AFTER the transaction, one separate statement: an index on (book_id, lower(vtype), lower(btrim(vno))) for live
--      vouchers, built CONCURRENTLY (no write lock on tally_vouchers; it cannot run inside a transaction, so it is its own
--      statement: run it on its own, e.g. psql -1 is NOT used for it). IF NOT EXISTS: safe to run twice. The function works
--      without it (the (book_id, day) index serves the year's range), only slower on a large book.
-- Add-only (a new function and an index; nothing dropped, no row changed). Idempotent. lock_timeout 5 s. SECURITY DEFINER
-- with search_path public, pg_temp; grants explicit: signed-in members only (authenticated), never anon or public.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.tally_vouchers') is null then bad := bad || 'table public.tally_vouchers is missing'::text; end if;
  if to_regprocedure('public.tally_pick(text, date)') is null then bad := bad || 'function public.tally_pick(text, date) is missing'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_voucher_numbers_taken'
               and pg_get_function_identity_arguments(p.oid) <> 'p_client text, p_pairs jsonb') then
    bad := bad || 'another function named tally_voucher_numbers_taken exists'::text; end if;
  -- (as 237) an existing one must be 245's own: its comment says so
  if to_regprocedure('public.tally_voucher_numbers_taken(text, jsonb)') is not null
     and coalesce(obj_description(to_regprocedure('public.tally_voucher_numbers_taken(text, jsonb)'), 'pg_proc'), '') not like 'next-zero-exceptions (migration 245)%' then
    bad := bad || 'tally_voucher_numbers_taken exists and is not 245''s'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 245: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create or replace function public.tally_voucher_numbers_taken(p_client text, p_pairs jsonb)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $function$
  with raw as (
    select btrim(e ->> 'type') as vtype, lower(btrim(e ->> 'number')) as vno, coalesce(e ->> 'date', '') as ds
      from jsonb_array_elements(case when jsonb_typeof(p_pairs) = 'array' then p_pairs else '[]'::jsonb end) with ordinality as t(e, i)
     where t.i <= 5000 and coalesce(btrim(e ->> 'type'), '') <> '' and coalesce(btrim(e ->> 'number'), '') <> ''
       and coalesce(e ->> 'date', '') ~ '^[0-9]{4}(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])$'),
  w as (
    -- the day without to_date (never an error): the month's first day plus the day; a day past the month's end is left out
    select vtype, vno, d from (
      select vtype, vno, (substr(ds, 1, 4) || '-' || substr(ds, 5, 2) || '-01')::date + (substr(ds, 7, 2)::int - 1) as d, substr(ds, 5, 2)::int as m from raw) z
     where extract(month from d)::int = m),
  y as (
    select distinct lower(w.vtype) as vtype, w.vno,
           make_date(extract(year from w.d)::int - case when extract(month from w.d) < 4 then 1 else 0 end, 4, 1) as fy_from from w),
  bk as (
    -- the client's book once a financial year (the firm's own: tally_pick)
    select f.fy_from, tally_pick(p_client, f.fy_from) as b from (select distinct fy_from from y) f),
  v as (
    select distinct on (v.book_id, v.guid) v.*
      from y join bk on bk.fy_from = y.fy_from
      join tally_vouchers v on v.book_id = bk.b and lower(v.vtype) = y.vtype and lower(btrim(v.vno)) = y.vno and v.deleted_at is null
       and v.day between y.fy_from and (y.fy_from + interval '1 year' - interval '1 day')::date
     where bk.b is not null
     limit 5000)
  select coalesce(jsonb_agg(jsonb_build_object('type', v.vtype, 'number', v.vno, 'date', to_char(v.day, 'YYYYMMDD'), 'party', v.party, 'guid', v.guid,
      'tag', coalesce(substring(v.narration from 'TDSDesk:([A-Za-z0-9._-]+)'), ''),
      'cancelled', case when v.cancelled then 'Yes' else 'No' end, 'optional', case when v.optional then 'Yes' else 'No' end)), '[]'::jsonb)
    from v;
$function$;

revoke all on function public.tally_voucher_numbers_taken(text, jsonb) from public, anon;
grant execute on function public.tally_voucher_numbers_taken(text, jsonb) to authenticated;
comment on function public.tally_voucher_numbers_taken(text, jsonb) is 'next-zero-exceptions (migration 245): the voucher numbers asked that the client''s Tally (FinCom''s copy) already has in their type and financial year';

commit;

-- 3. its own statement, outside any transaction (CREATE INDEX CONCURRENTLY cannot run inside one); safe to run twice
create index concurrently if not exists tally_vouchers_type_no on public.tally_vouchers (book_id, lower(vtype), lower(btrim(vno))) where deleted_at is null;
