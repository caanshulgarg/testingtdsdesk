-- Migration 283 (26-Dec-2026, branch next-fix-ci-copy; written, NOT run: the owner reads it and runs it). AFTER 203.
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
-- ADD-ONLY: one function replaced with the same arguments, grants restated, a comment set. No table, no row written by the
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

commit;
