-- Migration 283 (26-Dec-2026, branch next-fix-ci-copy; applied on staging: its function comment matches there, checked 26-Dec-2026). AFTER 203.
-- The owner's report of 24-Dec-2026 (C&I ADVISORS PRIVATE LIMITED, relinked by a person at 06:15 UTC to the FY 2025-26
-- company "C&I Advisors Private Limited"): the link kept company_guid NULL. 110's tally_link_guid took none (two
-- computers' beats named a company of that name with two GUIDs: the older bb53d633-... still in another computer's beat);
-- 155's fill then never fills it (another computer names that name with another GUID: "a person chooses"), and 203's
-- "pick which company" mark never came either, because it reads only the beating bridge's own list, which showed one.
-- With no GUID and no mark: nothing serves the book, the Tally page says "is another copy" (tally_tell_of code 10), and
-- every posting is refused by tally_post_linked_ok (it waits 6 h and fails) - with nothing a person can do.
-- The GUID is NEVER guessed (a link's computer is the one that last reported the name, tally_companies.device_id, so it
-- can be the wrong year's computer). 283 replaces tally_link_guid_pick_mark (203's text, one source added): a link a
-- PERSON made, with no GUID, is marked guid_pick when the firm's computers - every bridge's record and every last beat,
-- open or not, the same sources 155's fill refuses on - name its cleaned name with more than one GUID. An owner then picks
-- the exact company on the Tally page (203's tally_link_guid_pick). Auto and backfill links: as 203 (this bridge only).
-- Nothing is filled here; tally_link_guid_fill, tally_post_linked_ok and the pick itself are unchanged.
-- And tally_link_guid_pick_facts (new): the facts that tell the marked companies apart (first day, entries, ledgers,
-- last entry), for the owner's choice on the Tally page.
-- ADD-ONLY: one function replaced with the same arguments, one new, grants restated, a comment set. No table, no row written by the
-- file. Guarded on staging's text (md5 of prosrc, 203's) or this file's own comment (safe twice).
-- Tested on a throwaway stand: tests/run_migration283.py.
begin;
set local lock_timeout = '3s';

do $guard$
begin
  if to_regprocedure('public.tally_link_guid_pick_mark(uuid,uuid,text)') is null or to_regprocedure('public.tally_post_beat_cos(uuid,text)') is null
     or to_regprocedure('public.tally_link_guid_pick(uuid,text)') is null then
    raise exception 'migration 283 runs after 203 (migration-203-post-linked-guid.sql). Nothing was changed';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.tally_link_guid_pick_mark(uuid,uuid,text)')
                  and (md5(p.prosrc) = 'b0e90be5a78e5c609c3fa4b42002857e' or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally link guid pick mark, firm-wide for a person''s link (migration 283)')) then
    raise exception 'migration 283: tally_link_guid_pick_mark is not the text staging runs (203''s). Nothing was changed';
  end if;
end $guard$;

-- 203's text; added (283): for a person's link, the GUIDs every computer of the firm names under its cleaned name
create or replace function public.tally_link_guid_pick_mark(p_firm uuid, p_device uuid, p_bridge text)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare n integer := 0; c record;
begin
  update tally_links set guid_pick = null where firm_id = p_firm and guid_pick is not null and (company_guid is not null or state <> 'linked');
  for c in
    select l.book_id, array_agg(distinct b.guid order by b.guid) as guids
      from tally_links l join (
        select x.name, x.guid, false as firm from tally_post_beat_cos(p_device, p_bridge) x
        union all   -- 283: every bridge's record of the firm's computers (what 155's fill reads)
        select lower(regexp_replace(tally_nm(x ->> 0), '^[\s\x01-\x1f]+|[\s\x01-\x1f]+$', '', 'g')), lower(btrim(coalesce(x ->> 1, ''))), true
          from tally_devices d,
               jsonb_each(case when jsonb_typeof(d.info -> 'bridges') = 'object' then d.info -> 'bridges' else '{}'::jsonb end) br,
               jsonb_array_elements(case when jsonb_typeof(br.value -> 'cos') = 'array' then br.value -> 'cos' else '[]'::jsonb end) x
         where d.firm_id = p_firm and not coalesce(d.revoked, false) and jsonb_typeof(x) = 'array'
        union all   -- 283: and every computer's last beat, open or not
        select lower(regexp_replace(tally_nm(x ->> 'name'), '^[\s\x01-\x1f]+|[\s\x01-\x1f]+$', '', 'g')), lower(btrim(coalesce(x ->> 'guid', ''))), true
          from tally_devices d,
               jsonb_array_elements(case when jsonb_typeof(d.info -> 'beat' -> 'companies') = 'array' then d.info -> 'beat' -> 'companies' else '[]'::jsonb end) x
         where d.firm_id = p_firm and not coalesce(d.revoked, false) and jsonb_typeof(x) = 'object') b
        on b.name = lower(regexp_replace(tally_nm(l.company_name), '^[\s\x01-\x1f]+|[\s\x01-\x1f]+$', '', 'g'))
       and (not b.firm or l.how = 'person')   -- 283
     where l.firm_id = p_firm and l.state = 'linked' and l.company_guid is null and b.guid ~ '^[0-9a-z-]{1,100}$'
     group by l.book_id having count(distinct b.guid) > 1
  loop
    update tally_links set guid_pick = jsonb_build_object('at', now(), 'guids', to_jsonb(c.guids), 'device', p_device, 'bridge', p_bridge)
     where firm_id = p_firm and book_id = c.book_id and company_guid is null
       and (guid_pick is null or guid_pick -> 'guids' is distinct from to_jsonb(c.guids));
    if found then n := n + 1; end if;
  end loop;
  return n;
end $function$;
revoke all on function public.tally_link_guid_pick_mark(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_link_guid_pick_mark(uuid, uuid, text) to service_role;
comment on function public.tally_link_guid_pick_mark(uuid, uuid, text) is 'tally link guid pick mark, firm-wide for a person''s link (migration 283)';

-- the facts that tell the marked companies apart, for the owner's choice on the Tally page (a phone: never a GUID, never
-- a computer's or Windows login's name): per marked GUID, what FinCom already read of the books that recorded it (their
-- recorded, read or starting GUID): the first day of the books, the entries and ledgers kept, the last entry's day.
-- A GUID FinCom never read: nothing (from and last null, counts 0). Members of the link's firm only; null otherwise
create or replace function public.tally_link_guid_pick_facts(p_book uuid)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); l tally_links%rowtype; g text; bks uuid[]; o jsonb := '[]'::jsonb;
begin
  if f is null then return null; end if;
  select * into l from tally_links where firm_id = f and book_id = p_book and state = 'linked';
  if not found or jsonb_typeof(l.guid_pick -> 'guids') is distinct from 'array' then return null; end if;
  for g in select lower(btrim(x)) from jsonb_array_elements_text(l.guid_pick -> 'guids') x loop
    select coalesce(array_agg(distinct s.book_id), '{}') into bks from tally_sync_cursor s
     where s.firm_id = f and g in (lower(btrim(coalesce(s.company_guid, ''))), lower(btrim(coalesce(s.read_guid, ''))), lower(btrim(coalesce(s.start_guid, ''))));
    o := o || jsonb_build_array(jsonb_build_object('guid', g,
      'from', (select to_char(min(b.from_date), 'YYYY-MM-DD') from tally_books b where b.firm_id = f and b.book_id = any (bks)),
      'entries', (select count(*) from tally_vouchers v where v.book_id = any (bks) and v.deleted_at is null),
      'ledgers', (select count(*) from tally_ledgers x where x.book_id = any (bks) and x.deleted_at is null),
      'last', (select to_char(max(v.day), 'YYYY-MM-DD') from tally_vouchers v where v.book_id = any (bks) and v.deleted_at is null)));
  end loop;
  return jsonb_build_object('book', p_book, 'picks', o);
end $function$;
revoke all on function public.tally_link_guid_pick_facts(uuid) from public, anon;
grant execute on function public.tally_link_guid_pick_facts(uuid) to authenticated, service_role;

commit;
