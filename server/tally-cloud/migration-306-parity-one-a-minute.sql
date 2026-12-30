-- migration-306-parity-one-a-minute.sql (30-Dec-2026, branch mlfix-1230). Tested by tests/run_migration306.py.
-- Why (staging's morning report, 30-Dec-2026): gst-run's share_parity still answered 546 WORKER_RESOURCE_LIMIT 5 times last
-- night (29-Dec 20:04-21:22 UTC, last 02:52 IST): two of them the two books of one minute's pair together (20:04), as 292
-- found for the 27 books at once: runs side by side share a worker, one run's memory and CPU count against the other's.
-- 292 cut the job to 2 books a minute; that night's work (477 month checks of 28 books, 271 of tables 4-6) was all done by
-- 23:14 UTC and 320 of the runs found nothing left, so 1 book a minute (each book every ~28 minutes, ~8 runs a night) has
-- room to spare.
-- What 306 does: the job gst-share-parity calls gst_share_books_parity(1) instead of (2); schedule, body and functions as 292
-- left them. No table, no function, no grant changed. Guarded by md5 on the job's command (292's, or 306's own: safe twice).
-- Check after:  select schedule, command from cron.job where jobname = 'gst-share-parity';
--               select * from public.fn_health_report(24, 1) where check_name = 'function errors';
-- Undo (292's): select cron.schedule('gst-share-parity', '* 20-23 * * *', $$
--       select public.gst_run_post(array(select jsonb_build_object('action', 'share_parity', 'book_id', d.book_id) from public.gst_share_books_parity(2) d));
--     $$);
begin;
set local lock_timeout = '3s';

do $g$
declare c text;
begin
  if to_regprocedure('public.gst_share_books_parity(integer)') is null then raise exception '306: public.gst_share_books_parity(integer) is missing (needs 292), nothing changed'; end if;
  if to_regprocedure('cron.schedule(text,text,text)') is null then raise exception '306: pg_cron is not there, nothing changed'; end if;
  select j.command into c from cron.job j where j.jobname = 'gst-share-parity';
  if c is null then raise exception '306: the job gst-share-parity is missing (needs 292), nothing changed'; end if;
  if md5(c) not in ('e075ce77aec9fd26bde0058dbe5d7a23', '56107ce683ee3abbd0d0b2e89d9e47ef') then
    raise exception '306: the job gst-share-parity is not the command 292 made (md5 %), nothing changed', md5(c);
  end if;
end $g$;

select cron.schedule('gst-share-parity', '* 20-23 * * *', $job$
      select public.gst_run_post(array(select jsonb_build_object('action', 'share_parity', 'book_id', d.book_id) from public.gst_share_books_parity(1) d));
    $job$);

commit;
