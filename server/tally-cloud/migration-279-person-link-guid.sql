-- Migration 279 (26-Dec-2026, branch next-fix-ci-copy; written, NOT run: the owner reads it and runs it). AFTER 203.
-- The owner's report of 24-Dec-2026 (C&I ADVISORS PRIVATE LIMITED, relinked by a person at 06:15 UTC to the FY 2025-26
-- company "C&I Advisors Private Limited"): the link kept company_guid NULL. tally_link_write (110's tally_link_guid) took
-- no GUID: the new book had no recorded GUID yet, and two computers' beats named a company of that name with two GUIDs
-- (the old company bb53d633-... still in another computer's beat). 155's fill (tally_link_guid_fill) then never filled it
-- either: "another bridge or beat of the firm names a company of that name with another GUID: a person chooses" - but a
-- person HAD chosen, and no guid_pick was ever marked (the linked computer showed only one). With no GUID:
-- tally_read_serving serves nothing, tally_tell_of falls to "The ... open in Tally is another copy" (code 10), and
-- tally_post_linked_ok refuses every posting (they wait 6 h and fail).
-- 279 replaces tally_link_guid_fill (203's text, one block added): a PERSON's link with no GUID takes the GUID that the
-- bridge of the link's own computer (tally_links.device_id) reports open for that exact name, when it reports exactly
-- one; not when the book's own recorded GUID names another, another book records it, or another linked book holds it.
-- Nothing else changes: tally_post_linked_ok still hands a posting out only where that GUID is open, alone under its
-- name, so a same-name company with another GUID (on any computer) is still refused.
-- ADD-ONLY: one function replaced with the same arguments, grants restated. No table, no row written by the file.
-- Tested on a throwaway stand: tests/run_migration279.py.
begin;
set local lock_timeout = '3s';

do $$ begin
  if to_regprocedure('public.tally_link_guid_pick_mark(uuid,uuid,text)') is null or to_regprocedure('public.tally_post_beat_cos(uuid,text)') is null then
    raise exception 'migration 279 runs after 203 (migration-203-post-linked-guid.sql). Nothing was changed';
  end if;
end $$;

create or replace function public.tally_link_guid_fill(p_firm uuid, p_device uuid, p_bridge text)
returns integer language plpgsql security definer set search_path = public, pg_temp as $function$
declare n integer := 0; c record;
begin
  if p_firm is null or p_device is null or coalesce(p_bridge, '') = '' then return 0; end if;
  -- one fill of the firm's links at a time (taken before the links are read)
  perform pg_advisory_xact_lock(hashtext('tally_links:' || p_firm::text));
  for c in
    with src as (
      -- t: l the firm's links (any state), c the firm's company list, m this bridge's own record, r every other bridge's
      -- record of the firm's live computers, b their last beats' companies (what 110's tally_link_guid reads)
      select 'l'::text as t, l.book_id, l.company_name as name, null::text as g, l.state, l.company_guid as cg
        from tally_links l where l.firm_id = p_firm
      union all
      select 'c', null, tc.company, null, null, null from tally_companies tc where tc.firm_id = p_firm
      union all
      select case when d.id = p_device and br.key = p_bridge then 'm' else 'r' end, null, x ->> 0, lower(btrim(x ->> 1)), null, null
        from tally_devices d,
             jsonb_each(case when jsonb_typeof(d.info -> 'bridges') = 'object' then d.info -> 'bridges' else '{}'::jsonb end) br,
             jsonb_array_elements(case when jsonb_typeof(br.value -> 'cos') = 'array' then br.value -> 'cos' else '[]'::jsonb end) x
       where d.firm_id = p_firm and not coalesce(d.revoked, false) and jsonb_typeof(x) = 'array'
      union all
      select 'b', null, x ->> 'name', lower(btrim(x ->> 'guid')), null, null
        from tally_devices d,
             jsonb_array_elements(case when jsonb_typeof(d.info -> 'beat' -> 'companies') = 'array' then d.info -> 'beat' -> 'companies' else '[]'::jsonb end) x
       where d.firm_id = p_firm and not coalesce(d.revoked, false) and jsonb_typeof(x) = 'object'),
    k1 as (
      -- the cleaned name: tally_nm, then tally-ingest's coTrim (spaces and control characters such as Tally's chr(4) off
      -- both ends), case folded
      select src.*, lower(regexp_replace(tally_nm(src.name), '^[\s\x01-\x1f]+|[\s\x01-\x1f]+$', '', 'g')) as nk
        from src where coalesce(src.name, '') <> ''),
    k as (
      -- the look-alike key, kept coarser than link-choose's tallyLookKey (server/_shared/tallyname.js) so that two names
      -- it calls alike are alike here too: "(P)" as pvt, bracketed words, digits and punctuation, single letters, the
      -- forms of Pvt/Ltd/LLP/Co, "and"/"the", and the words of a period (from, FY, months) taken off
      select k1.*, btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(k1.nk,
               '\(\s*p\s*\)', ' pvt ', 'g'), '[(\[{][^()\[\]{}]*[)\]}]', ' ', 'g'), '[^a-z]+', ' ', 'g'),
               '\m([a-z]|pvt|private|ltd|limited|llp|co|company|and|the|fy|from|for|year|st|nd|rd|th|onwards|jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\M', ' ', 'g'),
               '\s+', ' ', 'g')) as lk
        from k1),
    mine as (
      select k.nk, min(k.g) as g from k where k.t = 'm'
       group by k.nk having count(distinct k.g) = 1 and bool_and(coalesce(k.g, '') ~ '^[0-9a-z-]{1,100}$'))
    select l.book_id, mine.g from k l join mine on mine.nk = l.nk
     where l.t = 'l' and l.state = 'linked' and l.cg is null
       -- review B2: exactly one linked book of the firm has that cleaned name
       and (select count(*) from k y where y.t = 'l' and y.state = 'linked' and y.nk = mine.nk) = 1
       -- another bridge or beat of the firm names a company of that name with another GUID: two companies, a person chooses
       and not exists (select 1 from k y where y.t in ('r', 'b') and y.nk = mine.nk and coalesce(y.g, '') ~ '^[0-9a-z-]{1,100}$' and y.g <> mine.g)
       -- link-choose's rule: a company of another name that looks alike, anywhere in the firm (its links, its list, any
       -- bridge's record or beat): never filled, a person chooses
       and not exists (select 1 from k y where y.lk = l.lk and y.nk <> l.nk)
       -- review B1: the book's own recorded GUID (110's tally_link_guid prefers it) names another: left
       and not exists (select 1 from tally_sync_cursor s where s.book_id = l.book_id
                        and nullif(lower(btrim(coalesce(s.company_guid, ''))), '') is not null and lower(btrim(s.company_guid)) <> mine.g)
       -- another book of the firm records that GUID as its own: left
       and not exists (select 1 from tally_sync_cursor s where s.firm_id = p_firm and s.book_id <> l.book_id
                        and lower(btrim(coalesce(s.company_guid, ''))) = mine.g)
  loop
    begin
      update tally_links l set company_guid = c.g
       where l.firm_id = p_firm and l.book_id = c.book_id and l.state = 'linked' and l.company_guid is null
         and not exists (select 1 from tally_links x where x.firm_id = p_firm and x.state = 'linked' and lower(btrim(x.company_guid)) = c.g);
      if found then n := n + 1; end if;
    exception when unique_violation then null;     -- another link took that GUID meanwhile: left as it is
    end;
  end loop;
  -- 279: a person linked this book on this very computer: the GUID this bridge sees open for that name (one only) is the
  -- one they chose, whatever another computer of the firm has open under the same name (155 left it for a person, who had
  -- already chosen). Never over a GUID; never two of the name here (an owner picks: guid_pick); never against the book's own
  -- recorded GUID, nor one another book records or another linked book holds. Postings then go only into that GUID
  -- (tally_post_linked_ok): a same-name company with another GUID, on any computer, is still refused
  for c in
    select l.book_id, min(m.guid) as g
      from tally_links l join tally_post_beat_cos(p_device, p_bridge) m
        on m.name = lower(regexp_replace(tally_nm(l.company_name), '^[\s\x01-\x1f]+|[\s\x01-\x1f]+$', '', 'g'))
     where l.firm_id = p_firm and l.state = 'linked' and l.company_guid is null and l.how = 'person' and l.device_id = p_device
     group by l.book_id
    having count(distinct m.guid) = 1 and bool_and(m.guid ~ '^[0-9a-z-]{1,100}$')
       and not exists (select 1 from tally_sync_cursor s where s.firm_id = p_firm
                        and ((s.book_id = l.book_id and nullif(lower(btrim(coalesce(s.company_guid, ''))), '') is not null and lower(btrim(s.company_guid)) <> min(m.guid))
                          or (s.book_id <> l.book_id and lower(btrim(coalesce(s.company_guid, ''))) = min(m.guid))))
  loop
    begin
      update tally_links l set company_guid = c.g
       where l.firm_id = p_firm and l.book_id = c.book_id and l.state = 'linked' and l.company_guid is null
         and not exists (select 1 from tally_links x where x.firm_id = p_firm and x.state = 'linked' and lower(btrim(x.company_guid)) = c.g);
      if found then n := n + 1; end if;
    exception when unique_violation then null;
    end;
  end loop;
  perform tally_link_guid_pick_mark(p_firm, p_device, p_bridge);   -- 203: two open companies of the name: an owner picks
  return n;
end $function$;
revoke all on function public.tally_link_guid_fill(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_link_guid_fill(uuid, uuid, text) to service_role;

commit;
