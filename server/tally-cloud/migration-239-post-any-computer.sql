-- migration-239-post-any-computer.sql (18-Dec-2026, branch next-any-computer). Written, NOT run: the owner reads it and
-- runs it after his own review. Runs after 174 (its tally_post_requeue is checked first); independent of 175-237.
--
-- Why (the owner, 18-Dec-2026: "There should not be 'waiting for its own computer' to post. Anyone opening Tally and FinCom
-- can post that entry."): tally-ingest of this branch lets any computer of the firm whose FinCom Bridge (2.5.33 or later)
-- has the same Tally company open (the linked GUID) take a posting once taken at once (handover.js handoverSplitAny,
-- copyVerdict; index.ts handoverGate / handoverAsk). The cron's words still said "(it is never posted from another
-- computer). Open <company> in Tally there." and named the computer (tally_bridge_words).
--
-- What 239 does: tally_post_requeue replaced from 174's text (the live one: pg_get_functiondef md5
-- 1132d475cb61aea04ebe47641fab1cd0 on staging, 18-Dec-2026) with TWO word changes only, nothing else:
--   M1 (2 hours with no word, its bridge running): "put back in the queue: FinCom Bridge on that computer takes it again,
--      or any other computer of the firm with FinCom Bridge 2.5.33 or later and the company open in Tally takes it ...";
--   4a (waiting 6 hours, once taken): "Still waiting after 6 hours (since ...): no computer of the firm has <company> open
--      in Tally with FinCom Bridge to finish it. Open <company> in Tally on the computer that started it, or on any other
--      computer of the firm ...: while the computer that started it is on, the other computer takes it over at once; if it
--      is off, the firm's owner moves it there with one click on the Post page ..." (no computer named;
--      the start "Still waiting after 6 hours (since " kept: tally-ingest's HANDOVER_SIX_HOURS and the Post page read it).
-- Every status, condition, time and column write as 174 had it. Add-only in effect: one function replaced (its comment
-- names 239); nothing dropped, deleted or truncated, no row changed by the file itself (the cron rewrites a 6-hour
-- posting's words on its next minute, as 174's 4a always did). One transaction, lock_timeout 10 s; safe to run twice.
-- SECURITY DEFINER with search_path public, pg_temp; grants explicit, as 174's (service_role only).
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard: 174's function (or 239's, a second run)
do $guard$
declare src text;
begin
  if to_regprocedure('public.tally_post_requeue()') is null then
    raise exception 'migration 239: public.tally_post_requeue() is missing (run 174 first)';
  end if;
  -- the function's exact text: 174's (md5 of prosrc on staging, 18-Dec-2026) or 239's own (a second run)
  select p.prosrc into src from pg_proc p where p.oid = to_regprocedure('public.tally_post_requeue()');
  if md5(src) not in ('84ad1671efa86ad4748b3ad5301e7189', '7e958de9cd83a1271232e92694c42fcb') then
    raise exception 'migration 239: tally_post_requeue is neither 174''s nor 239''s text; not replaced (look at it first)';
  end if;
end $guard$;

-- ---------------------------------------------------------------- 1. the cron's words: any computer of the firm
create or replace function public.tally_post_requeue() returns integer language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare n integer; m integer;
begin
  -- HIGH 1: stopped (2b) and its bridge silent: held for an owner, its ids kept
  update tally_post_jobs set status = 'done', checking = true, updated_at = now(),
         message = left('Stopped: ' || stop_reason || ' Its FinCom Bridge said nothing more of it, so how far it got is not known: held for checking, not posted again. Check in Tally: Mark posted what is there, release the rest (Not in Tally).', 500)
   where stop_reason is not null
     and ((status = 'taken' and coalesce(updated_at, taken_at) < now() - interval '10 minutes' and not tally_post_bridge_holds(id))
       or (status = 'running' and updated_at < now() - interval '30 minutes' and not tally_post_bridge_holds(id))
       or (status = 'waiting' and stop_at < now() - interval '10 minutes')
       or (status in ('taken', 'running') and coalesce(updated_at, taken_at) < now() - interval '2 hours'));
  -- MED 2: reported on by its bridge, which can no longer post (not the main bridge, Changes only, its key revoked): held
  update tally_post_jobs j set status = 'done', checking = true, updated_at = now(),
         message = left('Held: ' || coalesce(nullif(tally_bridge_words(j.device_id, j.taken_by), ''), 'the FinCom Bridge') || ' was posting this and can no longer post (not the main bridge any more, or Changes only); how far it got is not known: held for checking, not sent again. Make it able to post again, or check in Tally: Mark posted what is there, release the rest (Not in Tally).', 500)
   where j.stop_reason is null and j.seq is not null and coalesce(j.taken_by, '') ~ '^go-[0-9a-f]{6,32}$'
     and ((j.status = 'taken' and coalesce(j.updated_at, j.taken_at) < now() - interval '10 minutes') or (j.status = 'running' and j.updated_at < now() - interval '30 minutes'))
     and (not tally_bridge_may_post(j.device_id, j.taken_by) or exists (select 1 from tally_devices d where d.id = j.device_id and coalesce(d.revoked, false)));
  update tally_post_jobs j set status = 'done', checking = true, updated_at = now(),
         message = left('Held: Tally accepted ' || who || ' of this posting but nobody has confirmed it; being checked, not sent again. An owner marks it posted or releases it.', 500)
    from (select id, tally_post_job_accepted(id, results, items) who from tally_post_jobs
           where ((status = 'taken' and coalesce(updated_at, taken_at) < now() - interval '10 minutes') or (status = 'running' and updated_at < now() - interval '30 minutes'))
             and stop_reason is null and not tally_post_bridge_holds(id)) a
   where j.id = a.id and a.who is not null;
  update tally_post_jobs set status = case when attempts >= 5 then 'failed' else 'waiting' end, attempts = attempts + 1, updated_at = now(),
         message = case when attempts >= 5 then 'The Tally computer did not finish this posting after 5 tries; part of it may be in Tally. Check Tally on that computer first: Mark posted what is there, then post the rest again.'
                        else 'Sent to the Tally computer again: it had not answered for a while.' end
   where ((status = 'taken' and coalesce(updated_at, taken_at) < now() - interval '10 minutes')
      or (status = 'running' and updated_at < now() - interval '30 minutes'))
     and tally_post_job_accepted(id, results, items) is null
     and stop_reason is null and not tally_post_bridge_holds(id);
  get diagnostics n = row_count;
  -- M1: held by a bridge that beats but has said nothing of it for 2 hours: back to the SAME bridge (taken_by, taken_at,
  -- attempts kept: 142's pick-up never takes a posting once taken), in words for the owner
  update tally_post_jobs set status = 'waiting', updated_at = now(),
         message = 'No word from the FinCom Bridge on this posting for 2 hours, though the bridge is running: put back in the queue: FinCom Bridge on that computer takes it again, or any other computer of the firm with FinCom Bridge 2.5.33 or later and the company open in Tally takes it (it looks in Tally first: nothing is sent twice). If it stays so, restart FinCom Bridge on that computer.'
   where status in ('taken', 'running') and coalesce(updated_at, taken_at) < now() - interval '2 hours'
     and stop_reason is null and tally_post_bridge_holds(id) and tally_post_job_accepted(id, results, items) is null;
  get diagnostics m = row_count;
  n := n + m;
  -- 4a: waiting more than 6 hours: the reason, written only when it changes (updated_at not moved); never over a held
  -- posting's words ("Started on ..."); for one never taken: any bridge with the company open; once taken (migration 239,
  -- next-any-computer): any computer of the firm with the company open, no computer named
  update tally_post_jobs set message = w.t
    from (select x.id, left(case when x.taken_by is null and x.taken_at is null and x.first_taken_at is null and coalesce(x.attempts, 0) = 0
             then 'Still waiting after 6 hours (since ' || to_char(coalesce(x.updated_at, x.created_at) at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST): no FinCom Bridge with '
                  || x.company || ' open in Tally has taken it. Open ' || x.company || ' in Tally on a computer with FinCom Bridge, or cancel this posting.'
             else 'Still waiting after 6 hours (since ' || to_char(coalesce(x.updated_at, x.created_at) at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST): no computer of the firm has '
                  || x.company || ' open in Tally with FinCom Bridge to finish it. Open ' || x.company || ' in Tally on the computer that started it, or on any other computer of the firm with FinCom Bridge 2.5.33 or later: while the computer that started it is on, the other computer takes it over at once; if it is off, the firm''s owner moves it there with one click on the Post page. It looks in Tally first, so nothing is sent twice.' end, 500) t
            from tally_post_jobs x
           where x.status = 'waiting' and x.stop_reason is null and coalesce(x.updated_at, x.created_at) < now() - interval '6 hours'
             and coalesce(x.message, '') not like 'Started on %') w
   where tally_post_jobs.id = w.id and tally_post_jobs.message is distinct from w.t;
  return n;
end $function$;

comment on function public.tally_post_requeue() is 'tally post requeue (migration 174; words: any computer of the firm with the company open, migration 239)';
revoke all on function public.tally_post_requeue() from public, anon, authenticated;
grant execute on function public.tally_post_requeue() to service_role;

commit;
