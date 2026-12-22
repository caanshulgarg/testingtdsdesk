-- migration-268-recheck-person.sql (22-Dec-2026, branch fix-recheck-268). Written, NOT run: the owner reads it and runs it on
-- staging after his own review. Runs after 258 (each function it writes again is checked against the text staging runs).
--
-- Why (the owner: never check Tally every few minutes, it hangs Tally): 343 rechecks stayed open, judged again every 2 hours;
-- 178 of them have a voucher of the same day and amount in Tally that is not like the entry, whose words already say "a
-- person must look", yet stayed open 30 days asking the bridge again; and FinCom's auto checks were handed to the bridge up
-- to 10 times a day (each a request to Tally on bridge 2.5.40), and stayed waiting for ever on a computer that never polls.
--
-- What 268 does (three functions replaced; nothing else):
--   1. tally_post_recheck_step (258's text, every changed line marked "268"): "kept" with a voucher of that day and amount
--      not like it: left to a person now (its words as before), the bridge not asked; the rest stays open, looked at once a
--      day (next look 24 hours, was 2 hours) and left to a person after 30 days as before, now without one more ask;
--   2. tally_post_checks_for: an auto check (FinCom's own) gets one try: one tried already is given up (tally_post_check_give_up,
--      as today) instead of handed back; a person's check keeps its 10 tries;
--   3. tally_post_recheck_run (the every-minute run): auto checks waiting over 24 hours are given up, whether or not their
--      bridge polls (at most 200 a run, skipping any a bridge is answering this moment).
-- Add-only: no table, column, row or grant changed; nothing dropped or deleted. One transaction; safe twice. SECURITY
-- DEFINER with search_path public, pg_temp; grants explicit (service_role only), as staging has them. No new Tally request.
set lock_timeout = '5s';
begin;

do $guard$
declare bad text[] := '{}'; c text; f text[];
begin
  foreach c in array array['tally_post_checks.auto', 'tally_post_checks.tries', 'tally_post_checks.asked_at', 'tally_post_checks.state', 'tally_post_rechecks.since', 'tally_post_rechecks.state'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(c, '.', 1) and column_name = split_part(c, '.', 2)) then
      bad := bad || ('column ' || c);
    end if;
  end loop;
  if to_regprocedure('public.tally_post_check_give_up(bigint)') is null then bad := bad || 'function tally_post_check_give_up(bigint)'::text; end if;
  -- the functions 268 writes again: the text staging runs (md5 of its source), or 268's own (its comment)
  foreach f slice 1 in array array[['tally_post_recheck_step(uuid,text)', '9d19e57dc15aff6b8dc74241e34461d0'],
                                   ['tally_post_checks_for(uuid,text,boolean)', '538e96501895e81f24caafa1d46c827e'],
                                   ['tally_post_recheck_run(uuid[])', 'f758984601ec4e9340e7f60a5648306c']] loop
    if to_regprocedure('public.' || f[1]) is null or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.' || f[1])
        and (md5(p.prosrc) = f[2] or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 268)')) then
      bad := bad || ('function ' || f[1] || ' is not the text staging runs');
    end if;
  end loop;
  if cardinality(bad) > 0 then raise exception 'migration 268: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- ---------------------------------------------------------------- 1. the recheck (258's text; "268" marks each change)
CREATE OR REPLACE FUNCTION public.tally_post_recheck_step(p_job uuid, p_mode text DEFAULT 'both'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  j tally_post_jobs%rowtype; w tally_post_windows%rowtype; cur tally_sync_cursor%rowtype; complete boolean := false; bk uuid;
  me constant uuid := '00000000-0000-0000-0000-000000000200';
  at_ text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  day_ text := to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST';
  e jsonb; skm jsonb; res jsonb; its jsonb; hit jsonb; n_in int := 0; n_out int := 0; n_pick int := 0; n_kept int := 0; n_wrong int := 0; n_asked int := 0; n_person int := 0;
  lt0 text; k_ int; byfid jsonb; vchm jsonb; pvm jsonb; rim jsonb; fem jsonb; vdm jsonb; ladm jsonb; days date[]; dk jsonb; byeid jsonb; outc jsonb;
  tagm jsonb;   -- 258: the entries proven not in Tally by the FinCom Bridge's look by FinCom mark
  gdm jsonb := '{}'::jsonb;   -- 258: the entries FinCom's read of Tally saw once and saw deleted since
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  select * into j from tally_post_jobs where id = p_job for no key update skip locked;
  if not found then return jsonb_build_object('ok', true, 'job', p_job, 'busy', true); end if;
  -- a posting being sent, or held for checking (200 settles that), is looked at later
  if j.status in ('waiting', 'taken', 'running') or (j.status = 'done' and coalesce(j.checking, false)) then
    update tally_post_rechecks set next_at = now() + interval '10 minutes' where job_id = p_job and state = 'open' and next_at <= now();
    return jsonb_build_object('ok', true, 'job', p_job, 'later', true);
  end if;
  if p_mode = 'apply' then
    -- (the sixth review) the judging done in the transaction before (its plan, made within 10 minutes), applied now: only the
    -- entries still to recheck (their recheck open, their register record still needing review in this posting); every
    -- write below is guarded again as written (released only while nothing of Tally's came; the counts must agree)
    select p.e, p.complete into e, complete from tally_post_recheck_plans p where p.job_id = p_job and p.at > now() - interval '10 minutes';
    delete from tally_post_recheck_plans where job_id = p_job;
    if e is null then return jsonb_build_object('ok', true, 'job', p_job, 'idle', true, 'noplan', true); end if;
    e := coalesce((select jsonb_agg(x order by x->>'fid') from jsonb_array_elements(e) x
                     join tally_post_rechecks r on r.job_id = p_job and r.fincom_id = x->>'fid' and r.state = 'open'
                     left join tally_post_register g on g.firm_id = j.firm_id and g.fincom_id = x->>'fid'
                    where x->>'cls' = 'settled' or (g.state = 'needs_review' and g.job_id = p_job)), '[]'::jsonb);
  else
  -- FinCom's read of the linked company complete since the posting (as 200: the book's match at or above the window's a1)
  select * into w from tally_post_windows where job_id = p_job;
  if w.id is not null then
    select * into cur from tally_sync_cursor where book_id = w.book_id;
    complete := cur.book_id is not null and cur.match_alter is not null and cur.match_alter >= w.a1 and cur.match_start is not distinct from cur.start_at
                and cur.match_at is not null and cur.match_at >= w.at;
  end if;
  bk := tally_post_register_book(j.firm_id, j.company);
  -- the posting's vouchers, results and items by id, each worked out once into a map and looked up by key (a join of
  -- them to the entries was planned row by row: 20,000 x 2,000)
  -- (the due entries' ids first: the maps hold only theirs)
  select coalesce(jsonb_object_agg(k.k, true), '{}'::jsonb) into dk from (
    select x.fincom_id, coalesce(nullif(i.entry_id, ''), i.fincom_id) as eid from tally_post_rechecks x join tally_post_ids i on i.job_id = x.job_id and i.fincom_id = x.fincom_id
     where x.job_id = p_job and x.state = 'open' and x.next_at <= now() order by x.fincom_id limit 1000) z cross join lateral (values (z.fincom_id), (z.eid)) k(k);
  select coalesce(jsonb_object_agg(z.id, z.xml), '{}'::jsonb) into pvm from (
    select distinct on (v0->>'id') v0->>'id' as id, v0->>'xml' as xml
      from jsonb_array_elements(case when jsonb_typeof(j.payload->'vouchers') = 'array' then j.payload->'vouchers' else '[]'::jsonb end) v0
     where jsonb_typeof(v0) = 'object' and dk ? (v0->>'id') order by v0->>'id') z;
  select coalesce(jsonb_object_agg(z.id, z.a), '{}'::jsonb) into rim from (
    select x->>'id' as id, jsonb_agg(x) as a from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end
                                                              || case when jsonb_typeof(j.items) = 'array' then j.items else '[]'::jsonb end) x
     where jsonb_typeof(x) = 'object' and dk ? (x->>'id') group by x->>'id') z;
  -- the due entries' own fields as the posting carried them (date, type, number, party, amount: the Day Book's fields), by
  -- entry; then the Day Book of the linked company for those days (its vouchers by GUID, and their GUIDs by day and amount)
  select coalesce(jsonb_object_agg(z.fid, jsonb_build_object('day', z.day, 'vtype', z.vtype, 'vno', z.vno, 'party', z.party, 'amt', trim_scale(z.amt)::text)), '{}'::jsonb) into fem from (
    select d0.fid,
           to_date(nullif(substring(vx.xml from '<DATE>(\d{8})</DATE>'), ''), 'YYYYMMDD') as day,
           lower(btrim(coalesce(nullif(substring(vx.xml from 'VCHTYPE="([^"]*)"'), ''), substring(vx.xml from '<VOUCHERTYPENAME>([^<]*)</VOUCHERTYPENAME>'), ''))) as vtype,
           nullif(btrim(coalesce(substring(vx.xml from '<VOUCHERNUMBER>([^<]*)</VOUCHERNUMBER>'), '')), '') as vno,
           nullif(lower(btrim(replace(replace(replace(coalesce(substring(vx.xml from '<PARTYLEDGERNAME>([^<]*)</PARTYLEDGERNAME>'), ''), '&amp;', '&'), '&apos;', ''''), '&quot;', '"'))), '') as party,
           (select max(abs(m.a[1]::numeric)) from regexp_matches(coalesce(vx.xml, ''), '<AMOUNT>\s*(-?\d{1,15}(?:\.\d{1,4})?)\s*</AMOUNT>', 'g') as m(a)) as amt
      from (select x.fincom_id fid, coalesce(nullif(i.entry_id, ''), i.fincom_id) eid from tally_post_rechecks x join tally_post_ids i on i.job_id = x.job_id and i.fincom_id = x.fincom_id
             where x.job_id = p_job and x.state = 'open' and x.next_at <= now() order by x.fincom_id limit 1000) d0
      cross join lateral (select coalesce(pvm ->> d0.eid, pvm ->> d0.fid) as xml) vx) z;
  days := array(select distinct (e0.value ->> 'day')::date from jsonb_each(fem) e0 where e0.value ->> 'day' is not null and e0.value ->> 'amt' is not null);
  select coalesce(jsonb_object_agg(v.guid, jsonb_build_object('vtype', lower(btrim(v.vtype)), 'vno', nullif(btrim(v.vno), ''), 'party', lower(btrim(v.party)), 'fid', v.fincom_id)), '{}'::jsonb)
    into vdm from tally_vouchers v where v.book_id = bk and v.day = any(days) and not v.cancelled and not v.optional and v.deleted_at is null and v.source <> 'fincom';     -- 251
  select coalesce(jsonb_object_agg(v.fincom_id, true), '{}'::jsonb) into gdm from tally_vouchers v   -- 258: seen in Tally once, deleted there since (none live)
   where v.book_id = bk and dk ? v.fincom_id and v.deleted_at is not null and v.source <> 'fincom'   -- 258
     and not exists (select 1 from tally_vouchers v2 where v2.book_id = bk and v2.fincom_id = v.fincom_id and v2.deleted_at is null and v2.source <> 'fincom');   -- 258
  select coalesce(jsonb_object_agg(z.k, z.g), '{}'::jsonb) into ladm from (
    select l.day::text || '|' || trim_scale(abs(l.amount))::text as k, jsonb_agg(distinct l.guid) as g
      from jsonb_object_keys(vdm) g(guid) join tally_lines l on l.book_id = bk and l.guid = g.guid group by 1) z;   -- (each voucher's lines by its key)
  with d as materialized (   -- due, and still needing review in this posting
    select x.fincom_id fid, coalesce(nullif(i.entry_id, ''), i.fincom_id) eid, x.since, x.tries, i.matched_at, coalesce(nullif(i.matched_vch, ''), nullif(i.matched_mid, '')) mvch, nullif(i.matched_mid, '') mid,
           i.accepted_at, nullif(i.reply_vch, '') reply_vch, nullif(i.batch_end, '') batch_end, i.released_at, (r.state = 'needs_review' and r.job_id = p_job) as still
      from tally_post_rechecks x
      join tally_post_ids i on i.job_id = x.job_id and i.fincom_id = x.fincom_id
      left join tally_post_register r on r.firm_id = x.firm_id and r.fincom_id = x.fincom_id
     where x.job_id = p_job and x.state = 'open' and x.next_at <= now()
     order by x.fincom_id limit 1000),
  -- (b) FinCom's read of the Day Book: each entry's candidates by its day and amount (the maps worked out above), and
  -- whether each is like it in type, party and number (when the entry has one): looked up by key, never joined
  cand as materialized (
    select d.fid, g.guid, vdm -> g.guid ->> 'vno' as vno,
           ((vdm -> g.guid ->> 'vtype') = (fem -> d.fid ->> 'vtype') and (fem -> d.fid ->> 'vno' is null or (vdm -> g.guid ->> 'vno') = (fem -> d.fid ->> 'vno'))
            and (fem -> d.fid ->> 'party' is null or (vdm -> g.guid ->> 'party') = (fem -> d.fid ->> 'party'))
            and (vdm -> g.guid ->> 'fid' is null or (vdm -> g.guid ->> 'fid') = d.fid)) as alike
      from d cross join lateral jsonb_array_elements_text(coalesce(ladm -> ((fem -> d.fid ->> 'day') || '|' || (fem -> d.fid ->> 'amt')), '[]'::jsonb)) g(guid)
     where vdm ? g.guid),
  cs as (select cand.fid, count(*) filter (where cand.alike) as n_alike, count(*) as n_loose,
                (array_agg(coalesce(cand.vno, cand.guid) order by cand.guid) filter (where cand.alike))[1] as vch,
                string_agg(coalesce(cand.vno, cand.guid), ', ' order by cand.guid) as vchs
           from cand group by cand.fid),
  lc as (select distinct on (k.entry_id) k.entry_id, k.id, k.state, k.words as k_words, k.asked_at, k.checked_at, k.checked_bridge, k.checked_device, coalesce(k.given_up_at, k.checked_at, k.last_try_at, k.asked_at) as c_last   -- 258: k_words
           from tally_post_checks k where k.job_id = p_job order by k.entry_id, k.id desc),
  pm as (select m.entry_id, max(m.at) as at from tally_post_marks m where m.job_id = p_job and m.action = 'posted' group by m.entry_id),
  ev as (   -- what the posting's own results and items say Tally did with each (as 200 reads them): another company, or took it
    select r.fid, max(nullif(r.r->>'wrongCompany', '')) as wc,
           bool_or(lower(coalesce(r.r->>'accepted', '')) in ('true', 't', '1') or lower(coalesce(r.r->>'held', '')) in ('true', 't', '1')
                   or (coalesce(r.r->>'created', '') ~ '^\d+$' and (r.r->>'created')::int > 0) or (coalesce(r.r->>'altered', '') ~ '^\d+$' and (r.r->>'altered')::int > 0)
                   or coalesce(r.r->>'lastVchId', '') <> '' or coalesce(r.r->>'vchNumber', '') <> '' or coalesce(r.r->>'masterId', '') <> '' or coalesce(r.r->>'guid', '') <> ''
                   or coalesce(r.r->>'batchEnd', '') <> '' or (lower(coalesce(r.r->>'ok', '')) in ('true', 't', '1')  and not coalesce(r.r->>'byItself', '') = 'true')   -- 258: split
                   or (lower(coalesce(r.r->>'outcomeUnknown', '')) in ('true', 't', '1') or coalesce(r.r->>'state', '') in ('sent', 'unknown'))) as took,   -- 258: sent with no answer from Tally: it may be in Tally
           bool_or((lower(coalesce(r.r->>'outcomeUnknown', '')) in ('true', 't', '1') or coalesce(r.r->>'state', '') in ('sent', 'unknown'))   -- 258
                   and coalesce(r.r->>'lastVchId', '') = '' and coalesce(r.r->>'batchEnd', '') = '' and not coalesce(r.r->>'message', '') ~* 'Tally''s reply'   -- 258
                   and not (coalesce(r.r->>'created', '') ~ '^[1-9]' or coalesce(r.r->>'altered', '') ~ '^[1-9]' or coalesce(r.r->>'exceptions', '') ~ '^[1-9]' or coalesce(r.r->>'errors', '') ~ '^[1-9]')) as noans,   -- 258: Tally did not answer its send
           bool_or(lower(coalesce(r.r->>'parked', '')) in ('true', 't', '1') or (coalesce(r.r->>'exceptions', '') ~ '^\d+$' and (r.r->>'exceptions')::int > 0)) as exc   -- 258: Tally kept one in Import Exceptions
      from (select d.fid, x.r from d cross join lateral jsonb_array_elements(coalesce(rim -> d.eid, '[]'::jsonb) || case when d.fid <> d.eid then coalesce(rim -> d.fid, '[]'::jsonb) else '[]'::jsonb end) x(r)) r
     group by r.fid),
  -- each kept as one object keyed by entry and looked up by key (joined, the planner took them row by row)
  csm as materialized (select coalesce(jsonb_object_agg(cs.fid, to_jsonb(cs)), '{}'::jsonb) as m from cs),
  evm as materialized (select coalesce(jsonb_object_agg(ev.fid, to_jsonb(ev)), '{}'::jsonb) as m from ev),
  lcm as materialized (select coalesce(jsonb_object_agg(lc.entry_id, to_jsonb(lc)), '{}'::jsonb) as m from lc),
  pmm as materialized (select coalesce(jsonb_object_agg(pm.entry_id, pm.at), '{}'::jsonb) as m from pm),
  dz as materialized (
    select d.*, z.cs_, z.ev_, z.lc_, z.pm_ from d
     cross join lateral (select (select csm.m from csm) -> d.fid as cs_, (select evm.m from evm) -> d.fid as ev_, (select lcm.m from lcm) -> d.eid as lc_, (select pmm.m from pmm) ->> d.eid as pm_) z),
  c0 as materialized (
    select dz.fid, dz.eid, dz.since, dz.tries, dz.matched_at, dz.mvch, dz.mid, dz.accepted_at, dz.reply_vch, dz.batch_end, dz.released_at, dz.still,
           coalesce((dz.cs_->>'n_alike')::int, 0) as n_alike, coalesce((dz.cs_->>'n_loose')::int, 0) as n_loose, dz.cs_->>'vch' as vch, dz.cs_->>'vchs' as vchs,
           dz.ev_->>'wc' as wc, coalesce((dz.ev_->>'took')::boolean, false) as took, (dz.lc_->>'id')::bigint as cid, dz.lc_->>'state' as cst, dz.lc_->>'k_words' as c_words, coalesce((dz.ev_->>'exc')::boolean, false) as exc, coalesce((dz.ev_->>'noans')::boolean, false) as noans, (gdm ? dz.fid or gdm ? dz.eid) as gone, (dz.lc_->>'checked_at')::timestamptz as c_at,   -- 258: c_words
           dz.lc_->>'checked_bridge' as cb, (dz.lc_->>'checked_device')::uuid as cd, (dz.lc_->>'c_last')::timestamptz as c_last, (dz.lc_->>'asked_at')::timestamptz as c_asked, dz.pm_::timestamptz as marked_at
      from dz),
  c as materialized (
    select c0.*,
           case when not coalesce(c0.still, false) or c0.released_at is not null then 'settled'
                when c0.matched_at is not null then 'in'
                when c0.n_alike = 1 then 'in'
                when c0.n_alike > 1 then 'pick'
                when c0.gone then 'gone'   -- 258: FinCom's read saw it in Tally once and it is deleted there now: a person decides, never sent by itself
                when c0.wc is not null then 'wrong'
                when c0.n_loose > 0 then 'kept'
                -- (the fourth review) its date or amount not read from the posting: FinCom's read of the Day Book cannot prove it is
                -- not there, so it is never sent again by itself: a person looks
                when fem -> c0.fid ->> 'day' is null or fem -> c0.fid ->> 'amt' is null then 'unread'
                when c0.cst = 'notseen' and c0.c_at > c0.since and complete and (c0.marked_at is null or c0.marked_at <= c0.c_asked)
                     and c0.accepted_at is null and c0.reply_vch is null and c0.batch_end is null and not c0.took
                     and tally_post_check_bridge_ok(p_job, c0.cd, c0.cb, true) then 'out'
                -- 258: the posting's own FinCom Bridge looked for it by its FinCom mark on its date (FinComTag: Tally's whole answer
                -- for that company and date, any financial year) since it needed review, and no entry carries the mark, and nothing
                -- of Tally's says it made, kept or may have taken the entry (a send with no answer counts as taken), and FinCom's
                -- read of Tally is complete since the posting: sent again once
                when c0.cst = 'notseen' and c0.c_at > c0.since and coalesce(c0.c_words, '') like 'Not in Tally by its FinCom mark:%' and (c0.marked_at is null or c0.marked_at <= c0.c_asked)   -- 258
                     and c0.accepted_at is null and c0.reply_vch is null and c0.batch_end is null and not c0.took and complete   -- 258
                     and tally_post_check_bridge_ok(p_job, c0.cd, c0.cb, true) then 'out'   -- 258
                -- 258: Tally said it made or kept it (wholly or as part of a batch): never sent again by itself. Kept in Import
                -- Exceptions: a person accepts it there; else, the mark not found on its date and FinCom's read of that date
                -- complete with no voucher like it: a person looks (its date or narration may have been changed in Tally)
                when c0.cst = 'notseen' and c0.c_at > c0.since and coalesce(c0.c_words, '') like 'Not in Tally by its FinCom mark:%' and c0.exc then 'exc'   -- 258
                when c0.cst = 'notseen' and c0.c_at > c0.since and coalesce(c0.c_words, '') like 'Not in Tally by its FinCom mark:%' and complete and c0.n_loose = 0 then 'lost'   -- 258
                when c0.accepted_at is not null or c0.reply_vch is not null or c0.batch_end is not null or c0.took then 'kept'
                else 'wait' end as cls
      from c0)
  select coalesce(jsonb_agg(jsonb_build_object('fid', c.fid, 'eid', c.eid, 'cls', c.cls, 'tries', c.tries, 'since', c.since, 'cst', c.cst, 'c_last', c.c_last, 'cid', c.cid,
                                               'vch', coalesce(c.mvch, c.vch), 'mid', c.mid, 'vchs', c.vchs, 'n', c.n_alike, 'nl', c.n_loose, 'wc', c.wc, 'took', c.took,
                                               'by', case when c.matched_at is not null then 'readback' else 'content' end,
                                               'tag', c.cls = 'out' and coalesce(c.c_words, '') like 'Not in Tally by its FinCom mark:%', 'noans', c.noans, 'day', fem -> c.fid ->> 'day') order by c.fid), '[]'::jsonb)   -- 258: tag
    into e from c;
  if p_mode = 'judge' then
    -- (the sixth review) judged only: the plan kept for the next transaction (tally_post_work_then 'recheck'), nothing else written
    if jsonb_array_length(e) = 0 then return jsonb_build_object('ok', true, 'job', p_job, 'idle', true); end if;
    insert into tally_post_recheck_plans (job_id, e, complete, at) values (p_job, e, complete, now())
      on conflict (job_id) do update set e = excluded.e, complete = excluded.complete, at = excluded.at;
    return jsonb_build_object('ok', true, 'job', p_job, 'planned', jsonb_array_length(e));
  end if;
  end if;
  lt0 := current_setting('lock_timeout');
  perform set_config('lock_timeout', '300ms', true);
  begin

  if jsonb_array_length(e) = 0 then perform set_config('lock_timeout', lt0, true); return jsonb_build_object('ok', true, 'job', p_job, 'idle', true); end if;
  select count(*) filter (where x->>'cls' = 'in'), count(*) filter (where x->>'cls' = 'out'), count(*) filter (where x->>'cls' = 'pick'), count(*) filter (where x->>'cls' = 'kept'),
         count(*) filter (where x->>'cls' = 'wrong'), coalesce(jsonb_object_agg(x->>'fid', x->>'cls') filter (where x->>'cls' in ('in', 'out')), '{}'::jsonb),
         coalesce(jsonb_object_agg(x->>'fid', x->>'vch') filter (where x->>'cls' = 'in' and x->>'vch' is not null), '{}'::jsonb),
         coalesce(jsonb_object_agg(x->>'eid', x->>'cls') filter (where x->>'cls' in ('in', 'out')), '{}'::jsonb),
         coalesce(jsonb_object_agg(x->>'cid', true) filter (where x->>'cls' = 'out' and x->>'cid' is not null), '{}'::jsonb),   -- 258: a comma
         coalesce(jsonb_object_agg(x->>'fid', true) filter (where x->>'cls' = 'out' and coalesce((x->>'tag')::boolean, false)), '{}'::jsonb)   -- 258
    into n_in, n_out, n_pick, n_kept, n_wrong, byfid, vchm, byeid, outc, tagm from jsonb_array_elements(e) x;   -- 258: tagm

  -- found / released: the stamps on the posting's results and items, by itself (200's stamps; found by the Day Book's content
  -- says so); the posting's status as it was (a settled posting stays settled)
  if n_in + n_out > 0 then
    select coalesce(jsonb_object_agg(z.key, z.s), '{}'::jsonb) into skm from (
      select distinct on (k.key) k.key, x s from jsonb_array_elements(e) x cross join lateral (values (x->>'fid'), (x->>'eid')) k(key)
       where x->>'cls' in ('in', 'out') and k.key is not null order by k.key) z;
    with rr as materialized (select t.o, t.r, case when jsonb_typeof(t.r) = 'object' then skm -> (t.r->>'id') end as m
                               from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) with ordinality t(r, o))
    select coalesce(jsonb_agg(case when rr.m is null then rr.r else rr.r || tally_post_self_stamp('r', rr.m->>'cls', j.company, rr.m->>'vch', rr.m->>'mid', at_, day_, null)
                                 || case when rr.m->>'cls' = 'in' and rr.m->>'by' = 'content' then jsonb_build_object('message', 'In Tally: found in FinCom''s read of the Day Book of ' || j.company || ' (the same date, type, amount and party; voucher ' || coalesce(rr.m->>'vch', '?') || '); marked posted by itself on ' || day_) else '{}'::jsonb end
                                 || case when rr.m->>'cls' = 'out' and coalesce((rr.m->>'tag')::boolean, false) then jsonb_build_object('reason', 'Not in Tally (proven on ' || day_ || ': the FinCom Bridge looked for it by its FinCom mark on its date in ' || j.company || ', and Tally''s whole answer for that date has no such entry): released by itself and sent again once') else '{}'::jsonb end   -- 258
                                 || case when rr.m->>'cls' = 'in' then jsonb_build_object('needsReview', false, 'conflict', false) else '{}'::jsonb end end order by rr.o), '[]'::jsonb),
           coalesce(jsonb_object_agg(rr.m->>'eid', true) filter (where rr.m is not null), '{}'::jsonb) into res, hit from rr;
    res := res || coalesce((select jsonb_agg(jsonb_build_object('id', x->>'eid', 'kind', 'voucher') || tally_post_self_stamp('r', x->>'cls', j.company, x->>'vch', x->>'mid', at_, day_, null) order by x->>'eid')
                              from jsonb_array_elements(e) x where x->>'cls' in ('in', 'out') and not (hit ? (x->>'eid'))), '[]'::jsonb);
    with ii as materialized (select t.o, t.i, case when jsonb_typeof(t.i) = 'object' then skm -> (t.i->>'id') end as m
                               from jsonb_array_elements(case when jsonb_typeof(j.items) = 'array' then j.items else '[]'::jsonb end) with ordinality t(i, o))
    select coalesce(jsonb_agg(case when ii.m is null then ii.i else ii.i || tally_post_self_stamp('i', ii.m->>'cls', j.company, null, null, at_, day_, null)
                                 || case when ii.m->>'cls' = 'in' then jsonb_build_object('conflict', false) else '{}'::jsonb end end order by ii.o), '[]'::jsonb),
           coalesce(jsonb_object_agg(ii.m->>'eid', true) filter (where ii.m is not null), '{}'::jsonb) into its, hit from ii;
    its := its || coalesce((select jsonb_agg(jsonb_build_object('id', x->>'eid', 'kind', 'voucher') || tally_post_self_stamp('i', x->>'cls', j.company, null, null, at_, day_, null) order by x->>'eid')
                              from jsonb_array_elements(e) x where x->>'cls' in ('in', 'out') and not (hit ? (x->>'eid'))), '[]'::jsonb);
    perform 1 from tally_post_checks k where k.job_id = p_job and k.state in ('waiting', 'notseen') and byeid ? k.entry_id for update nowait;   -- (by key: maps, never a list searched)
    update tally_post_ids p set accepted_at = coalesce(p.accepted_at, now()), accepted_vch = coalesce(p.accepted_vch, vchm ->> p.fincom_id)
     where p.job_id = p_job and byfid ->> p.fincom_id = 'in';
    -- released as 200 releases (re-checked as written: nothing of Tally's came for it meanwhile)
    update tally_post_ids p set live = false, released_at = now(), released_by = 'owner',
           released_why = left(case when tagm ? p.fincom_id then 'Not in Tally, proven by itself on ' || day_ || ' (the FinCom Bridge looked for it by its FinCom mark on its date in ' || j.company || ': no such entry in Tally''s whole answer)'   -- 258
                                    else 'Not in Tally, proven by itself on ' || day_ || ' (rechecked: the FinCom Bridge did not see it in ' || j.company || ', no voucher like it in its Day Book, and FinCom has read every change in Tally since the posting)' end, 500)
     where p.job_id = p_job and byfid ->> p.fincom_id = 'out'
       and p.released_at is null and p.accepted_at is null and p.matched_at is null and nullif(p.reply_vch, '') is null and nullif(p.batch_end, '') is null;
    get diagnostics k_ = row_count;
    if k_ <> n_out then raise exception 'the evidence changed while it was rechecked' using errcode = 'P0200'; end if;
    update tally_post_checks k set state = 'superseded', superseded_at = now(), checked_at = coalesce(k.checked_at, now()),
           words = left('Found in Tally by FinCom''s recheck on ' || day_ || '; this check is closed by itself', 500)
     where k.job_id = p_job and k.state in ('waiting', 'notseen') and byeid ->> k.entry_id = 'in';
    update tally_post_checks k set state = 'confirmed', confirmed_by = me, confirmed_at = now(), resent = false,
           confirmed_why = left('By itself (recheck): not seen in Tally by the FinCom Bridge, no voucher like it in the Day Book, and FinCom has read every change in Tally since the posting (' || day_ || ')', 500)
     where k.job_id = p_job and k.state = 'notseen' and outc ? k.id::text;
    get diagnostics k_ = row_count;
    if k_ <> n_out then raise exception 'the evidence changed while it was rechecked' using errcode = 'P0200'; end if;
    update tally_post_jobs set results = res, items = its,
           message = left('Rechecked by itself on ' || day_ || ':' || case when n_in > 0 then ' ' || n_in || ' found in Tally, marked posted;' else '' end
                          || case when n_out > 0 then ' ' || n_out || ' proven not in Tally, sent again once;' else '' end || ' ' || coalesce(message, ''), 500), updated_at = now()
     where id = p_job;
  end if;

  -- wait: the bridge's check by narration asked by itself (none waiting, none answered in the last 15 minutes; one "not seen"
  -- waits for FinCom's read of Tally to be complete), at most 100 a run (the bridge answers 5 a turn)
  with ask as (select x->>'eid' eid from jsonb_array_elements(e) x
                where x->>'cls' in ('wait', 'kept') and coalesce(x->>'cst', '') <> 'waiting'
                  and not (x->>'cls' = 'kept' and coalesce((x->>'nl')::int, 0) > 0) and (x->>'since')::timestamptz >= now() - interval '30 days'   -- 268: left to a person: the bridge is not asked
                  and (x->>'c_last' is null or (x->>'c_last')::timestamptz < now() - interval '23 hours' or (x->>'c_last')::timestamptz <= (x->>'since')::timestamptz)   -- 258: Tally asked once a day at most
                  and not coalesce(x->>'cst' = 'notseen' and (x->>'c_last')::timestamptz > (x->>'since')::timestamptz and not complete and (x->>'c_last')::timestamptz > now() - interval '6 hours', false)
                order by x->>'eid' limit 100),
  ins as (insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, last_words, auto)
          select j.firm_id, p_job, ask.eid, j.company, me, 'FinCom rechecks by itself whether Tally has this entry (it needed review)', 'Waiting for the FinCom Bridge to look in ' || j.company || ' in Tally', true from ask
          on conflict do nothing returning 1)
  select count(*) into n_asked from ins;

  -- the recheck rows: their outcome, the next look on the back-off (2, 10, 30 minutes, then hourly), a person after a day
  update tally_post_rechecks x set tries = x.tries + 1, last_at = now(),
         state = case z.cls when 'in' then 'posted' when 'out' then 'resent' when 'settled' then 'settled' when 'pick' then 'person' when 'wrong' then 'person' when 'unread' then 'person'
                            when 'gone' then 'person' when 'exc' then 'person' when 'lost' then 'person'   -- 258
                            else case when x.since < now() - interval '30 days' or (z.cls = 'kept' and coalesce(z.nl, 0) > 0) then 'person' else 'open' end end,   -- 258: 30 days of daily looks; 268: a voucher of that day and amount not like it: a person now
         next_at = now() + interval '24 hours',   -- 268: one look a day (was 2 hours); Tally is asked once a day at most (the ask above)
         words = left(case z.cls
           when 'in' then case when z.by = 'readback' then 'Found in Tally by FinCom''s read-back' else 'Found in FinCom''s read of the Day Book of ' || j.company || ' (voucher ' || coalesce(z.vch, '?') || ')' end || ': marked posted by itself on ' || day_
           when 'out' then 'Not in Tally (proven on ' || day_ || case when tagm ? x.fincom_id then ', by its FinCom mark' else '' end || '): released by itself; sent again once by its posting'   -- 258
           when 'settled' then 'Settled meanwhile'
           when 'gone' then 'FinCom''s read of ' || j.company || ' saw this entry in Tally once, and it is deleted there now: a person decides (Post again if it was deleted by mistake). It is never sent again by itself'   -- 258
           when 'exc' then 'Tally kept this entry in Import Exceptions: open Import Exceptions in Tally, check the ledger, then accept it there. FinCom will not send it again'   -- 258
           when 'lost' then case when z.noans then 'Tally did not answer when this entry was sent, so it may already be in Tally. Check Tally''s Day Book for ' || coalesce(to_char(z.day, 'DD-Mon-YYYY'), 'its date') || '; if it is not there, use Check Tally and send again' else 'Tally said it made this entry, yet FinCom finds it neither by its FinCom mark on its date nor in its read of ' || j.company || ' for that date: a person looks in Tally (its date or narration may have been changed there). It is never sent again by itself' end   -- 258
           when 'pick' then 'Found ' || z.n || ' vouchers like it in ' || j.company || ' (' || coalesce(z.vchs, '') || '): a person picks the one it is (Mark posted). It is never sent again by itself'
           when 'unread' then 'Its date or amount could not be read from the posting, so FinCom cannot prove it is not in ' || j.company || ': a person must look in Tally (Mark posted if it is there, else Not in Tally). It is never sent again by itself'
           when 'wrong' then 'Tally created it in ' || z.wc || ', not in ' || j.company || ' (the company its client is linked to): a person must look in Tally. It is never sent again by itself'
           when 'kept' then case when z.noans and coalesce(z.nl, 0) = 0 then 'Tally did not answer when this entry was sent, so it may already be in Tally. Check Tally''s Day Book for ' || coalesce(to_char(z.day, 'DD-Mon-YYYY'), 'its date') || '; if it is not there, use Check Tally and send again'   -- 258
                                 when coalesce(z.nl, 0) > 0 then   -- 258: split
                                  'A voucher of the same day and amount is in ' || j.company || ' (' || coalesce(z.vchs, '') || ') but not like it in every field: a person must look. It is never sent again by itself'   -- 258: split
                                 else 'Tally''s reply says it took this entry (or part of its batch), yet it is not found yet: looked for by its FinCom mark once a day; never sent again by itself' end   -- 258
           else 'Being rechecked in Tally by itself, once a day (by its FinCom mark on its date)' end   -- 258
           || case when z.cls in ('wait', 'kept') and x.since < now() - interval '30 days' then '. FinCom stopped looking by itself after 30 days of daily looks: a person must look in Tally (Mark posted if it is there, else Not in Tally)' else '' end, 500)   -- 258
    from (select x0->>'fid' fid, x0->>'cls' cls, x0->>'by' by, x0->>'vch' vch, x0->>'vchs' vchs, (x0->>'n')::int n, (x0->>'nl')::int nl, x0->>'wc' wc, coalesce((x0->>'noans')::boolean, false) noans, (x0->>'day')::date as day from jsonb_array_elements(e) x0) z   -- 258: noans, day
   where x.job_id = p_job and x.fincom_id = z.fid;
  select count(*) into n_person from tally_post_rechecks x where x.job_id = p_job and x.state = 'person' and x.last_at = now();
  perform set_config('lock_timeout', lt0, true);
  exception when lock_not_available or sqlstate 'P0200' then
    perform set_config('lock_timeout', lt0, true);
    return jsonb_build_object('ok', true, 'job', p_job, 'busy', true, 'why', sqlerrm);
  end;
  return jsonb_build_object('ok', true, 'job', p_job, 'posted', n_in, 'resend', n_out > 0, 'released', n_out, 'pick', n_pick, 'kept', n_kept, 'wrong', n_wrong, 'asked', n_asked, 'person', n_person,
                            'register', n_in + n_out > 0);
end $function$;

comment on function public.tally_post_recheck_step(uuid, text) is 'tally post recheck step (migration 268)';
revoke all on function public.tally_post_recheck_step(uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_recheck_step(uuid, text) to service_role;

-- ---------------------------------------------------------------- 2. the bridge's checks: an auto check gets one try
CREATE OR REPLACE FUNCTION public.tally_post_checks_for(p_device uuid, p_bridge text, p_main boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; o jsonb;
begin
  for r in select c.id from tally_post_checks c join tally_post_jobs j on j.id = c.job_id
            where c.state = 'waiting' and (c.tries >= 10 or (c.auto and c.tries >= 1) or c.asked_at < now() - interval '24 hours')   -- 268: an auto check gets one try
              and tally_post_check_bridge_ok(j.id, p_device, p_bridge, p_main) loop
    perform tally_post_check_give_up(r.id);
  end loop;
  select coalesce(jsonb_agg(x.o order by x.lt nulls first, x.id), '[]'::jsonb) into o from (
    select c.id, c.last_try_at as lt, jsonb_build_object('check', c.id, 'job', c.job_id, 'entry', c.entry_id, 'company', j.company, 'why', c.why, 'askedAt', c.asked_at, 'tries', c.tries,
             'xml', (select v->>'xml' from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) v where v->>'id' = c.entry_id limit 1),
             -- Tally's own voucher id for the entry from its reply (vchId; LASTVCHID only when the request held this one
             -- entry): the bridge asks Tally for that one voucher (FinComVoucherByMaster)
             'vchId', (select coalesce(nullif(regexp_replace(coalesce(r2->>'vchId', ''), '\D', '', 'g'), ''),
                                       case when coalesce(nullif(regexp_replace(coalesce(r2->>'batchN', ''), '\D', '', 'g'), ''), '1')::bigint <= 1
                                            then nullif(regexp_replace(coalesce(r2->>'lastVchId', ''), '\D', '', 'g'), '') end)
                         from jsonb_array_elements(coalesce(j.results, '[]'::jsonb)) r2 where r2->>'id' = c.entry_id limit 1)) o
      from tally_post_checks c join tally_post_jobs j on j.id = c.job_id
     where c.state = 'waiting' and tally_post_check_bridge_ok(j.id, p_device, p_bridge, p_main)
     order by c.last_try_at nulls first, c.id limit 20) x;
  return o;
end $function$;

comment on function public.tally_post_checks_for(uuid, text, boolean) is 'tally post checks for (migration 268)';
revoke all on function public.tally_post_checks_for(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.tally_post_checks_for(uuid, text, boolean) to service_role;

-- ---------------------------------------------------------------- 3. the recheck run: stale auto checks given up
CREATE OR REPLACE FUNCTION public.tally_post_recheck_run(p_skip uuid[] DEFAULT '{}'::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare r record; o jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  -- 268: auto checks still waiting after 24 hours given up here, every run, whether or not their bridge polls (a waiting one blocks the next ask)
  perform tally_post_check_give_up(k.id) from (select c.id from tally_post_checks c where c.state = 'waiting' and c.auto and c.asked_at < now() - interval '24 hours' order by c.id limit 200 for update skip locked) k;
  perform tally_post_recheck_enroll();
  select x.job_id into r from tally_post_rechecks x where x.state = 'open' and x.next_at <= now() and not (x.job_id = any(coalesce(p_skip, '{}'))) order by x.next_at limit 1;
  if r.job_id is null then return jsonb_build_object('ok', true, 'idle', true); end if;
  begin
    o := tally_post_recheck_step(r.job_id, 'judge');   -- (judged; applied in the caller's next transaction: 'recheck')
  exception when others then
    perform tally_post_work_error('recheck', r.job_id, sqlstate, sqlerrm);
    update tally_post_rechecks set next_at = now() + interval '10 minutes', words = left('Could not be rechecked this time: ' || sqlerrm, 500) where job_id = r.job_id and state = 'open' and next_at <= now();
    o := jsonb_build_object('ok', false, 'error', left(sqlerrm, 300));
  end;
  return jsonb_build_object('ok', true, 'job', r.job_id, 'recheck', o,
    'then', case when o ? 'planned' then 'recheck' when coalesce((o->>'resend')::boolean, false) then 'resend' when coalesce((o->>'register')::boolean, false) then 'register' end);
end $function$;

comment on function public.tally_post_recheck_run(uuid[]) is 'tally post recheck run (migration 268)';
revoke all on function public.tally_post_recheck_run(uuid[]) from public, anon, authenticated;
grant execute on function public.tally_post_recheck_run(uuid[]) to service_role;

commit;
