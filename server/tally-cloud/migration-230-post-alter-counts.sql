-- migration-230-post-alter-counts.sql (08-Dec-2026, branch next-fix-cloud3). Written, NOT run: the owner reads it and runs it
-- after his own review. After 201 (whose tally_post_register_judged_part is the text changed here).
-- Why: since next-fix-remoteid every voucher FinCom sends carries Tally's REMOTEID, so a voucher sent again that is still
-- in Tally is ALTERED by Tally, not made twice. Tally's reply then says created 0, altered 1, and the register judged any
-- altered > 0 "needs_review" (201: "the proof's rule: never in_tally"), so a clean resend asked a person to settle it.
-- What 230 does. 201's tally_post_register_judged_part, changed in three lines only:
--   1. one line added before "when c.has_reply then 'needs_review'": a reply with no errors, no exceptions, no line error,
--      at least one altered and created + altered = the vouchers sent (batchN) is 'in_tally';
--   2. the batch's guessed Tally ids (the last id minus the place in the batch) are not guessed when the batch had alters
--      (an altered voucher keeps its own older id, so the ids are not consecutive): no id is written for them then.
--   3. a single voucher's Tally id from the reply is never '0' (Tally's LASTVCHID for an alter): no id then, so the
--      register keeps the real id it had (201's apply keeps r.master_id when the new one is null).
-- Everything else of the function, its signature and grants (service role only) unchanged. A reply with an error, an
-- exception or a line error, or whose counts do not add up, is judged exactly as before.
-- Add-only: one function changed (CREATE OR REPLACE, same signature); nothing dropped, deleted or altered. One transaction,
-- lock_timeout 5 s; safe twice. Tested by tests/run_migration228.py (pg_stand).
begin;
set local lock_timeout = '5s';

do $need$
begin
  if to_regprocedure('public.tally_post_register_judged_part(public.tally_post_jobs, jsonb, jsonb, jsonb, jsonb)') is null then
    raise exception 'migration 230: tally_post_register_judged_part (201) is missing. Nothing was changed.';
  end if;
end $need$;

-- 201's text; changed: the three lines marked 230
create or replace function public.tally_post_register_judged_part(j public.tally_post_jobs, p_v jsonb, p_rm jsonb, p_im jsonb, p_mm jsonb)
returns table (fincom_id text, entry_id text, ord integer, state text, source text, master_id text, id_inferred boolean, words text,
               by_user uuid, at timestamptz, vch_type text, vch_no text, vch_date date, amount numeric)
language sql stable security definer set search_path = public, pg_temp as $judge$
-- 201: the vouchers of this chunk ([ord, fincom id, entry id, xml]) and the maps of the pass (tally_post_register_maps)
with v1 as (
  select (x->>0)::int as ord, x->>1 as fid, x->>2 as eid, coalesce(x->>3, '') as xml,
         regexp_replace(x->>1, '[^A-Za-z0-9]', '', 'g') as kf, regexp_replace(coalesce(x->>2, ''), '[^A-Za-z0-9]', '', 'g') as ke
    from jsonb_array_elements(coalesce(p_v, '[]'::jsonb)) x),
rm as materialized (select coalesce(p_rm, '{}'::jsonb) as m),
im as materialized (select coalesce(p_im, '{}'::jsonb) as m),
mm as materialized (select coalesce(p_mm, '{}'::jsonb) as m),
b as materialized (
  select v1.fid, v1.eid, v1.ord, v1.xml, r.r, r.pos, r.gn, it.i,
         mk.action as mk_action, mk.vch as mk_vch, mk.note as mk_note, mk.by_user as mk_by, mk.at as mk_at,
         pid.accepted_at, pid.released_at, pid.released_by, pid.matched_at, pid.matched_mid, pid.live as pid_live,
         ((j).status in ('waiting', 'taken', 'running') and (jsonb_typeof((j).resend_only) is distinct from 'array' or jsonb_array_length((j).resend_only) = 0
            or (j).resend_only ? coalesce(v1.eid, '') or (j).resend_only ? v1.fid)) as in_scope
    from v1
    -- (each map an uncorrelated subquery: worked out once; a join to it copied the whole map for every voucher)
    cross join lateral (select (select rm.m from rm) -> v1.kf as ra, (select rm.m from rm) -> v1.ke as rb, (select im.m from im) -> v1.kf as ia,
                               (select im.m from im) -> v1.ke as ib, (select mm.m from mm) -> v1.kf as ma, (select mm.m from mm) -> v1.ke as mb) z
    cross join lateral (select case when z.rb is not null and (z.ra is null or (z.rb->>'ord')::int > (z.ra->>'ord')::int) then z.rb else z.ra end as x) rx
    cross join lateral (select rx.x->'r' as r, (rx.x->>'pos')::int as pos, (rx.x->>'gn')::int as gn) r
    cross join lateral (select case when z.ib is not null and (z.ia is null or (z.ib->>'ord')::int < (z.ia->>'ord')::int) then z.ib else z.ia end -> 'i' as i) it
    left join lateral (select x.action, x.vch, x.note, x.by_user, x.at from (values (z.ma->>'action', z.ma->>'vch', z.ma->>'note', (z.ma->>'by_user')::uuid, (z.ma->>'at')::timestamptz, (z.ma->>'id')::bigint),
                                                                                (z.mb->>'action', z.mb->>'vch', z.mb->>'note', (z.mb->>'by_user')::uuid, (z.mb->>'at')::timestamptz, (z.mb->>'id')::bigint))
                                 as x(action, vch, note, by_user, at, id) where x.id is not null order by x.at desc, x.id desc limit 1) mk on true
    left join lateral (select p.accepted_at, p.released_at, p.released_by, p.matched_at, p.matched_mid, p.live from tally_post_ids p
                        where p.job_id = (j).id and p.fincom_id = v1.fid limit 1) pid on true),
c as materialized (
  select b.*,
         (b.r is not null and lower(coalesce(b.r->>'byOwner', '')) in ('true', 't', '1')) or (b.i is not null and lower(coalesce(b.i->>'byOwner', '')) in ('true', 't', '1')) as own,
         case when b.r->>'batchN' ~ '^\d{1,6}$' then (b.r->>'batchN')::int else 0 end as n,
         case when b.r->>'created' ~ '^\d{1,9}$' then (b.r->>'created')::int else 0 end as created,
         case when b.r->>'altered' ~ '^\d{1,9}$' then (b.r->>'altered')::int else 0 end as altered,
         case when b.r->>'errors' ~ '^\d{1,9}$' then (b.r->>'errors')::int else 0 end as errs,
         case when b.r->>'exceptions' ~ '^\d{1,9}$' then (b.r->>'exceptions')::int else 0 end as excs,
         case when jsonb_typeof(b.r->'lineError') = 'array' then (select nullif(string_agg(x.t, '; '), '') from jsonb_array_elements_text(b.r->'lineError') as x(t) where x.t <> '')
              else nullif(b.r->>'lineError', '') end as le,
         coalesce(nullif(b.r->>'batchEnd', ''), nullif(b.r->>'lastVchId', '')) as lv,
         (tally_post_bool(b.r->>'byReply') or tally_post_bool(b.r->>'needsReview')) as has_reply
    from b),
d as materialized (
  select c.*,
         (c.has_reply and c.errs = 0 and c.excs = 0 and c.le is null and c.altered = 0 and c.n >= 1 and c.created = c.n) as clean,
         case when c.r is null then null
              when tally_post_bool(c.r->>'alreadySent') then 'needs_review'                                    -- the bridge's own record: sent before
              when tally_post_bool(c.r->>'refused') and tally_post_bool(c.r->>'postOnly') then 'refused'       -- refused by the bridge, nothing sent
              when c.has_reply and c.errs = 0 and c.excs = 0 and c.le is null and c.altered = 0 and c.n = 1 and c.created = 1 and coalesce(c.lv, '') ~ '^\d+$' then 'in_tally'
              when c.has_reply and c.errs = 0 and c.excs = 0 and c.le is null and c.altered = 0 and c.n > 1 and c.created = c.n then 'in_tally'
              when c.has_reply and c.created = 0 and c.altered = 0 and (c.errs + c.excs > 0 or c.le is not null) then 'refused'
              when c.has_reply and c.errs = 0 and c.excs = 0 and c.le is null and c.altered > 0 and c.n >= 1 and c.created + c.altered = c.n then 'in_tally'   -- 230: an alter counts
              when c.has_reply then 'needs_review'                                                             -- the proof's rule: never in_tally
              when tally_post_bool(c.r->>'outcomeUnknown') or c.r->>'state' in ('unknown', 'sent') or tally_post_bool(c.r->>'sent') then
                   case when tally_post_bool(c.r->>'ok') and tally_post_bool(c.r->>'verified') then 'in_tally' else 'needs_review' end
              when tally_post_bool(c.r->>'ok') and (tally_post_bool(c.r->>'verified') or c.r->>'state' = 'in_tally' or tally_post_bool(c.r->>'already') or tally_post_bool(c.r->>'alreadyThere')) then 'in_tally'
              when tally_post_bool(c.r->>'ok') then 'needs_review'                                             -- an older bridge: posted, not read back
              when tally_post_bool(c.r->>'already') or coalesce(c.r->>'message', '') ~* '^Already in Tally \(voucher no\.' then 'in_tally'
              when tally_post_result_accepted(c.r) then 'needs_review'                                        -- Tally accepted it, unconfirmed
              else 'refused' end as rstate
    from c),
e as materialized (
  select d.*,
         case
           -- a person's word on this posting (Mark posted, Not in Tally): the mark, unless the bridge reported the entry again since
           when d.own or (d.r is null and d.mk_action is not null and not d.in_scope) then
             case when d.mk_action = 'posted' then 'in_tally' when d.mk_action = 'released' then 'released'
                  when coalesce(d.r->>'state', d.i->>'state') = 'in_tally' then 'in_tally' when coalesce(d.r->>'state', d.i->>'state') = 'notfound' then 'released' else 'needs_review' end
           when d.rstate is not null then d.rstate
           when d.i is not null and d.i->>'state' in ('in_tally', 'posted') then 'in_tally'
           when d.i is not null and d.i->>'state' in ('needs_review', 'unknown') then 'needs_review'
           when d.i is not null and d.i->>'state' in ('failed', 'notfound') then case when tally_post_accept_text(d.i->>'reason') then 'needs_review' else 'refused' end
           when (j).status = 'waiting' then 'queued'
           when (j).status in ('taken', 'running') then 'sent'
           -- (174, fifth review H1) cancelled after its bridge had it, the id kept live (tally_post_cancel): it may be in Tally
           when (j).status = 'cancelled' and coalesce(d.pid_live, false) and d.released_at is null then 'needs_review'
           when (j).status = 'cancelled' and (j).taken_at is null then 'released'
           when (j).status in ('failed', 'cancelled') and (j).taken_at is null then 'refused'
           else 'needs_review' end as s0,
         case when d.own or (d.r is null and d.mk_action is not null and not d.in_scope) then 'owner'
              when d.rstate is not null or (d.i is not null and d.i->>'state' in ('in_tally', 'posted', 'needs_review', 'unknown', 'failed', 'notfound')) then 'reply'
              else 'status' end as src0
    from d),
f as (
  select e.*,
         case when e.in_scope and (j).status = 'waiting' and e.s0 not in ('in_tally', 'needs_review') then 'queued'
              when e.in_scope and (j).status in ('taken', 'running') and e.s0 in ('released', 'queued') then 'sent'
              when e.matched_at is not null and e.s0 in ('needs_review', 'refused', 'sent', 'in_tally') and e.src0 <> 'owner' then 'in_tally'
              when e.accepted_at is not null and e.released_at is null and e.s0 = 'refused' and e.src0 <> 'owner' then 'needs_review'
              when e.released_by = 'owner' and e.released_at is not null and e.mk_action is null and e.src0 <> 'owner' and e.s0 <> 'in_tally' and not e.in_scope then 'released'
              else e.s0 end as st
    from e)
-- 199: each voucher field read from its XML at the tag's first place with plain string functions (what the pattern captures
-- there: the text up to the next '<' or '"', of the pattern's length, then its closing tag); anything else by the pattern over
-- the whole XML as before: the same answer (each pattern begins with its tag), without a regular expression for every
-- voucher (20,000 vouchers: some 6 s)
select f.fid, f.eid, f.ord, f.st,
       case when f.in_scope and f.st in ('queued', 'sent') and f.s0 <> f.st then 'status'
            when f.matched_at is not null and f.st = 'in_tally' and f.src0 <> 'owner' then 'recorder'
            when f.src0 = 'owner' and coalesce(f.mk_note, '') like 'Found in % by the FinCom Bridge%' then 'bridge'
            when f.released_by = 'owner' and f.st = 'released' and f.src0 <> 'owner' and f.s0 <> 'released' then 'owner'
            else f.src0 end,
       case when f.st <> 'in_tally' then null
            when f.src0 = 'owner' then coalesce(nullif(btrim(f.mk_vch), ''), nullif(f.r->>'vchNumber', ''))
            when f.matched_at is not null and nullif(f.matched_mid, '') is not null then f.matched_mid
            when f.has_reply and f.n = 1 then nullif(coalesce(nullif(f.r->>'vchId', ''), f.lv), '0')   -- 230: never an id of 0 (an alter's reply)
            when f.has_reply and f.n > 1 and f.gn = f.n and f.altered = 0 and coalesce(f.lv, '') ~ '^\d{1,18}$' then (f.lv::bigint - (f.n - 1 - f.pos))::text   -- 230: not guessed past an alter
            when f.has_reply then null
            else coalesce(nullif(f.r->>'masterId', ''), nullif(f.matched_mid, '')) end,
       (f.st = 'in_tally' and f.src0 = 'reply' and f.has_reply and f.n > 1 and f.matched_at is null),
       case when f.src0 = 'owner' and f.st in ('in_tally', 'released', 'needs_review') then left(coalesce(nullif(f.mk_note, ''), nullif(f.r->>'reason', ''), nullif(f.i->>'reason', '')), 1000)
            when f.st in ('in_tally', 'queued', 'sent') then null
            else left(coalesce(nullif(f.r->>'message', ''), f.le, nullif(f.r->>'reason', ''), nullif(f.i->>'reason', ''),
                               case when f.st = 'released' and f.released_why is not null then f.released_why end, nullif((j).message, '')), 1000) end,
       case when f.src0 = 'owner' then f.mk_by end,
       case when f.src0 = 'owner' then f.mk_at end,
       coalesce(nullif(f.r->>'vchType', ''), nullif(case when strpos(f.xml, '<VOUCHERTYPENAME>') = 0 then null when length(split_part(substr(f.xml, strpos(f.xml, '<VOUCHERTYPENAME>') + 17, 101), '<', 1)) between 1 and 100 and substr(f.xml, strpos(f.xml, '<VOUCHERTYPENAME>') + 17 + length(split_part(substr(f.xml, strpos(f.xml, '<VOUCHERTYPENAME>') + 17, 101), '<', 1)), 18) = '</VOUCHERTYPENAME>' then split_part(substr(f.xml, strpos(f.xml, '<VOUCHERTYPENAME>') + 17, 101), '<', 1) else substring(f.xml from '<VOUCHERTYPENAME>([^<]{1,100})</VOUCHERTYPENAME>') end, ''), nullif(case when strpos(f.xml, 'VCHTYPE="') = 0 then null when length(split_part(substr(f.xml, strpos(f.xml, 'VCHTYPE="') + 9, 101), '"', 1)) between 1 and 100 and substr(f.xml, strpos(f.xml, 'VCHTYPE="') + 9 + length(split_part(substr(f.xml, strpos(f.xml, 'VCHTYPE="') + 9, 101), '"', 1)), 1) = '"' then split_part(substr(f.xml, strpos(f.xml, 'VCHTYPE="') + 9, 101), '"', 1) else substring(f.xml from 'VCHTYPE="([^"]{1,100})"') end, '')),
       coalesce(nullif(f.r->>'vchNumber', ''), nullif(f.r->>'vchNo', ''), nullif(case when strpos(f.xml, '<VOUCHERNUMBER>') = 0 then null when length(split_part(substr(f.xml, strpos(f.xml, '<VOUCHERNUMBER>') + 15, 61), '<', 1)) between 1 and 60 and substr(f.xml, strpos(f.xml, '<VOUCHERNUMBER>') + 15 + length(split_part(substr(f.xml, strpos(f.xml, '<VOUCHERNUMBER>') + 15, 61), '<', 1)), 16) = '</VOUCHERNUMBER>' then split_part(substr(f.xml, strpos(f.xml, '<VOUCHERNUMBER>') + 15, 61), '<', 1) else substring(f.xml from '<VOUCHERNUMBER>([^<]{1,60})</VOUCHERNUMBER>') end, '')),
       case when coalesce(nullif(f.r->>'vchDate', ''), case when strpos(f.xml, '<DATE>') = 0 then null when length(substr(f.xml, strpos(f.xml, '<DATE>') + 6, 8)) = 8 and translate(substr(f.xml, strpos(f.xml, '<DATE>') + 6, 8), '0123456789', '') = '' and substr(f.xml, strpos(f.xml, '<DATE>') + 14, 7) = '</DATE>' then substr(f.xml, strpos(f.xml, '<DATE>') + 6, 8) else substring(f.xml from '<DATE>(\d{8})</DATE>') end) ~ '^(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$'
            then to_date(coalesce(nullif(f.r->>'vchDate', ''), case when strpos(f.xml, '<DATE>') = 0 then null when length(substr(f.xml, strpos(f.xml, '<DATE>') + 6, 8)) = 8 and translate(substr(f.xml, strpos(f.xml, '<DATE>') + 6, 8), '0123456789', '') = '' and substr(f.xml, strpos(f.xml, '<DATE>') + 14, 7) = '</DATE>' then substr(f.xml, strpos(f.xml, '<DATE>') + 6, 8) else substring(f.xml from '<DATE>(\d{8})</DATE>') end), 'YYYYMMDD') end,
       (select max(abs(m.a[1]::numeric)) from regexp_matches(f.xml, '<AMOUNT>\s*(-?\d{1,15}(?:\.\d{1,4})?)\s*</AMOUNT>', 'g') as m(a))
  from (select f0.*, (select p.released_why from tally_post_ids p where p.job_id = (j).id and p.fincom_id = f0.fid limit 1) as released_why from f f0) f
 order by f.ord
$judge$;
revoke all on function public.tally_post_register_judged_part(public.tally_post_jobs, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.tally_post_register_judged_part(public.tally_post_jobs, jsonb, jsonb, jsonb, jsonb) to service_role;

commit;
