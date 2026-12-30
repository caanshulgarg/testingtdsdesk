-- migration-304-progress-waiting-days.sql (30-Dec-2026, branch fix-readstuck-1230). Tested by tests/run_migration304.py.
-- Why (the owner, staging 30-Dec-2026 07:51 IST, IX Designs: "it is showing 4 of 8 from very long time.. no progress.."):
-- the Tally page's bar "Reading from Tally now · 4 of 8 days" (tally_progress_now, 224; the body is 288's
-- tally_progress_now__inner) counted as days left being read now three days (04, 18 and 23-Nov) that had been listed 8
-- times each without coming out whole and were set to wait 24 hours (tally_check_days.next_at tomorrow, last_why
-- 'unfinished', 222's backoff); a fourth day handed out kept the row "live", so the bar never moved.
-- What 304 does: ONE change in that body: a day not done whose next_at is still ahead is not in hand (not "left", not
-- what makes the row live). It still lowers upTo (FinCom still lacks it), and a day done today still counts as done.
-- Add-only: one body replaced (guarded by md5 on staging's text, or 304's own: safe twice); nothing written, no table,
-- nothing new asked of a bridge or of Tally. Grants as 288 left them. Rollback: put the previous body (md5
-- dadcc48c990437db3aaa223961591904) back as public.tally_progress_now__inner(); do NOT re-run 224's file, which would
-- overwrite 288's tally_progress_now() wrapper and drop the sub-user filter.
begin;
set local lock_timeout = '3s';

do $g$
declare m text;
begin
  if to_regprocedure('public.tally_progress_now__inner()') is null then raise exception '304: public.tally_progress_now__inner() is missing (needs 224 and 288)'; end if;
  select md5(prosrc) into m from pg_proc where oid = 'public.tally_progress_now__inner()'::regprocedure;
  if m not in ('dadcc48c990437db3aaa223961591904', '8959ef52c697161b0cbbbacaeed5dcb2') then
    raise exception '304: tally_progress_now__inner is not the body 304 expects (md5 %), nothing changed', m;
  end if;
end $g$;

create or replace function public.tally_progress_now__inner()
 returns jsonb
 language plpgsql
 stable security definer
 set search_path = public, pg_temp
as $function$
declare f uuid := my_firm(); today date := (now() at time zone 'Asia/Kolkata')::date; t0 timestamptz; fy date; out jsonb;
begin
  if f is null then raise exception 'only a member of a firm can read its Tally progress' using errcode = '42501'; end if;
  t0 := today::timestamp at time zone 'Asia/Kolkata';
  fy := make_date(extract(year from today)::int - case when extract(month from today) < 4 then 1 else 0 end, 4, 1);
  select coalesce(jsonb_agg(jsonb_build_object(
      'book', b.book_id, 'client', b.client_id,
      'masters', jsonb_build_object('live', m.lp_live or m.lr_live,
        'read', case when m.lp_live then lp.read when m.lr_live then lr.rows_received else coalesce(lp.read, 0) end,
        'of', case when m.lp_live then lp.of when m.lr_live then 0 else coalesce(lp.of, 0) end,
        'done', not (m.lp_live or m.lr_live) and coalesce(lp.done, false), 'at', greatest(lp.at, lr.last_seen_at)),
      'entries', jsonb_build_object('live', e.lft > 0 and coalesce(e.at > now() - interval '5 minutes', false),
        'left', e.lft, 'done', e.dn, 'at', e.at),
      'upTo', to_char(u.up, 'YYYY-MM-DD'),
      'upAt', e.upat) order by b.book_id), '[]'::jsonb)
    into out
    from tally_books b
    left join tally_ledger_progress lp on lp.book_id = b.book_id
    left join lateral (select r.rows_received, r.complete, r.last_seen_at from tally_ledger_rounds r where r.book_id = b.book_id
                        order by r.started_at desc limit 1) lr on true
    left join tally_period_pulls pp on pp.book_id = b.book_id and pp.state = 'going'
    cross join lateral (select coalesce(not lp.done and lp.at > now() - case when lp.read > 0 then interval '3 minutes' else interval '2 minutes' end, false) as lp_live,
                               coalesce(lr.complete is not true and lr.last_seen_at > now() - interval '3 minutes', false) as lr_live,
                               greatest(coalesce(b.from_date, fy), fy) as st,
                               greatest(coalesce(b.from_date, (fy - interval '1 year')::date), (fy - interval '1 year')::date) as st0) m
    -- one read of the book's days (its day checks, Bring books' days, a Day Book's days; from last year's start), and
    -- from it: the days in hand (lft: not read yet, read by FinCom by itself; dn: finished today; each day once), the
    -- first day FinCom knows it lacks (any source but 'check', parked or not, or set aside for an upload; a Bring books
    -- day not done: d1 this year, d0 from last year), the unbroken run of days held from the start up to yesterday
    -- (z1 this year with n1 days held this year, z0 last year) and when a day last came in (upat)
    cross join lateral (
      select count(*) filter (where y.hand and not y.whole)::int lft, count(*) filter (where y.hand and y.whole)::int dn, max(y.hat) at,
             min(y.day) filter (where y.lack and y.day >= m.st) d1, min(y.day) filter (where y.lack) d0,
             max(y.day) filter (where y.held and y.yr and y.g = m.st - 1) z1, count(*) filter (where y.held and y.yr)::int n1,
             max(y.day) filter (where y.held and not y.yr and y.g = m.st0 - 1) z0, max(y.upat) upat
        from (select z.*, z.day >= fy yr,
                     case when z.held then z.day - (row_number() over (partition by z.held, z.day >= fy order by z.day))::int end g
                from (select a.day, bool_or(a.hd) and a.day < today and (a.day >= m.st or a.day < fy) held, bool_or(a.lk) lack, bool_or(a.h) hand,
                             coalesce(bool_and(a.done_at is not null) filter (where a.h), false) whole,
                             max(greatest(a.asked_at, a.done_at)) filter (where a.h) hat, max(a.done_at) upat
                        -- each row once: hd held (read whole, or a Day Book's day), lk lacking, h in hand (304: never a day
                        -- not done that waits for its next_at, tried again later: it is not being read now)
                        from (select c.day, c.asked_at, c.done_at, c.done_at is not null hd, c.done_at is null and c.source <> 'check' lk,
                                     c.parked_at is null and c.upload_at is null and c.day <= today
                                       and ((c.done_at is null and (c.source <> 'check' or c.asked_at >= t0) and not coalesce(c.next_at > now(), false)) or c.done_at >= t0) h
                                from tally_check_days c where c.book_id = b.book_id and c.day >= m.st0
                              union all
                              select x.day, x.asked_at, x.done_at, x.done_at is not null, x.done_at is null and x.tally_n > 0,
                                     pp.book_id is not null and x.upload_at is null and x.tally_n > 0 and (x.done_at is null or x.done_at >= t0)
                                       and x.day between pp.fy_start and least((pp.fy_start + interval '1 year' - interval '1 day')::date, today)
                                from tally_period_days x where x.book_id = b.book_id and x.day >= m.st0
                              union all
                              select d.day, null, d.at, true, false, false from tally_days d where d.book_id = b.book_id and d.day >= m.st0) a
                       group by a.day) z) y) e
    -- this year's run, cut the day before the first day lacking; a book with no day of this year yet: last year's
    cross join lateral (select case when q.z is null then null when q.d is not null and q.d <= q.z then case when q.d > q.s then q.d - 1 end else q.z end up
                          from (select case when e.n1 > 0 then e.z1 else e.z0 end z, case when e.n1 > 0 then m.st else m.st0 end s,
                                       case when e.n1 > 0 then e.d1 else e.d0 end d) q) u
   where b.firm_id = f;
  return jsonb_build_object('ok', true, 'at', now(), 'books', out);
end $function$;
revoke all on function public.tally_progress_now__inner() from public;
revoke execute on function public.tally_progress_now__inner() from public, anon, authenticated;
grant execute on function public.tally_progress_now__inner() to postgres, service_role;

commit;
