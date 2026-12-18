-- migration-245 (next-zero-exceptions, 18-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review.
-- Why (the owner: "I don't want held-for-exception type of mistakes in the system"): Tally sets aside an entry whose
-- voucher number its type already has this financial year (staging: 16 sales of one client, 17 of another, 13-Nov and
-- 07-Dec-2026). The check before sending (app/src/lib/zeroExc.js, zeroExcGlue.js numbersTaken) asks FinCom's cloud copy,
-- ONCE a posting and only for the entries that carry a number, whether those numbers are taken. tally_vouchers_in (37)
-- answers by date range only, and a number used on another date of the year would be missed: this function answers
-- exactly the numbers asked, in each one's own financial year (April to March).
-- What 245 does: ONE new function, tally_voucher_numbers_taken(p_client text, p_pairs jsonb) -> jsonb, read-only:
--   p_pairs: [{type, number, date (yyyymmdd)}] (at most 5,000 read); the answer: the client's Tally vouchers (FinCom's copy,
--   not deleted) of that exact voucher type, with that number (letter case and outer spaces aside), dated in the pair's
--   financial year: [{type, number, date, party, guid, tag (FinCom's mark in the narration, "" when none), cancelled,
--   optional}]. The book is tally_pick's (the firm's own: my_firm() inside it), as tally_vouchers_in.
-- Add-only (a new function; nothing dropped, no row changed, no index built: the (book_id, day) index serves the year's
-- range). Idempotent. One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public, pg_temp; grants
-- explicit: signed-in members only (authenticated), never anon or public.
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
  if array_length(bad, 1) > 0 then raise exception 'migration 245: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create or replace function public.tally_voucher_numbers_taken(p_client text, p_pairs jsonb)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $function$
  with w as (
    select distinct btrim(e ->> 'type') as vtype, lower(btrim(e ->> 'number')) as vno, to_date(e ->> 'date', 'YYYYMMDD') as d
      from jsonb_array_elements(case when jsonb_typeof(p_pairs) = 'array' then p_pairs else '[]'::jsonb end) with ordinality as t(e, i)
     where t.i <= 5000 and coalesce(e ->> 'type', '') <> '' and coalesce(btrim(e ->> 'number'), '') <> '' and coalesce(e ->> 'date', '') ~ '^\d{8}$'),
  y as (
    -- each pair's financial year (1 April to 31 March) and the client's book for it (the firm's own: tally_pick)
    select w.vtype, w.vno, tally_pick(p_client, w.d) as b,
           make_date(extract(year from w.d)::int - case when extract(month from w.d) < 4 then 1 else 0 end, 4, 1) as fy_from
      from w),
  v as (
    select distinct on (v.book_id, v.guid) v.*
      from y join tally_vouchers v on v.book_id = y.b and v.day between y.fy_from and (y.fy_from + interval '1 year' - interval '1 day')::date
       and v.vtype = y.vtype and lower(btrim(v.vno)) = y.vno and v.deleted_at is null
     where y.b is not null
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
