-- FinCom nightly learning job: the morning report, read-only. One row per client of the last finished run: how it
-- learnt (examples, top-1 / top-3 on the last 20% by date), how much it could auto-fill (share of that 20% at a
-- calibrated certainty >= 98%, and how often it was right there), how many open lines it scored and how many of them
-- are at >= 98% now, how last night's suggestions were used, and why a line is not auto-filled. Reads ml_runs,
-- ml_client_metrics and ml_predictions only (migration 249): no narration is read or printed. shared_accepted and
-- shared_changed (migration 257's shared model): its "Common pattern" suggestions people took or changed between the run
-- before and the last one (the examples the app sends with suggested_by 'shared'; read from ml_training_rows, 246).
-- ab_*: the same holdout scored without (old) and with (new) the cleaned counterparty (20-Dec-2026): the cleaning's gain.
-- labels_*: examples left out before training (parking labels such as suspense / misc / to be identified, a Suspense A/c
-- ledger, or an older decision on a line later corrected) and spellings merged into the Tally ledger; known_matches:
-- examples a bill / invoice / TDS link or Tally's read-back confirms, weighed x2; weight_off/on: the same holdout without
-- and with that weight.
-- models: the three models on the same holdout (linear: the current one; trees; meaning; blend, 29-Dec-2026), top-1 / at98 coverage /
-- at98 accuracy each, and served_model: the one whose suggestions staff see (the linear one for the first 7 nights).
-- A night the job could not reach the database (train.py --nightly: retried hourly to 06:30 IST) has no client rows: its
-- ml_runs row says 'database unreachable since HH:MM'; the last section, "last night", says so in one plain line.
-- Then (each section starts with a "-- section:" line) "rolled back": every client model, task model or the shared model
-- the last run measured worse than the last good one, with why (its suggestions were not written: the last good one's
-- stay), and those whose drop was on too few holdout lines to judge (kept); and "shared model": its holdout precision and coverage, and the cold-start clients it served.
--   psql "$FINCOM_ML_DSN" -f morning-report.sql        (as ml_worker or service_role; changes nothing)
begin transaction read only;
with last as (select id, started_at from public.ml_runs where finished_at is not null order by id desc limit 1),
before as (select max(r.started_at) as at from public.ml_runs r, last where r.finished_at is not null and r.id < last.id
                                                                 and coalesce(r.error, '') not like 'database unreachable since %')
select m.firm_id, m.client_id, m.status, m.examples, m.holdout,
       round(m.all_top1::numeric * 100, 1) as top1_pct,
       round(m.all_top3::numeric * 100, 1) as top3_pct,
       round((m.model -> 'at98' ->> 'coverage')::numeric * 100, 1) as at98_coverage_pct,
       round((m.model -> 'at98' ->> 'accuracy')::numeric * 100, 1) as at98_accuracy_pct,
       round((m.model -> 'ab' -> 'old' ->> 'all_top1')::numeric * 100, 1) as ab_old_top1_pct,
       round((m.model -> 'ab' -> 'new' ->> 'all_top1')::numeric * 100, 1) as ab_new_top1_pct,
       round((m.model -> 'ab' -> 'old' -> 'at98' ->> 'coverage')::numeric * 100, 1) as ab_old_at98_coverage_pct,
       round((m.model -> 'ab' -> 'new' -> 'at98' ->> 'coverage')::numeric * 100, 1) as ab_new_at98_coverage_pct,
       round((m.model -> 'ab' -> 'old' -> 'at98' ->> 'accuracy')::numeric * 100, 1) as ab_old_at98_accuracy_pct,
       round((m.model -> 'ab' -> 'new' -> 'at98' ->> 'accuracy')::numeric * 100, 1) as ab_new_at98_accuracy_pct,
       (m.model -> 'labels' ->> 'dropped_bad')::int + (m.model -> 'labels' ->> 'dropped_older')::int as labels_dropped,
       (m.model -> 'labels' ->> 'merged')::int as labels_merged,
       (m.model -> 'labels' ->> 'weighted')::int as known_matches,
       round((m.model -> 'ab_weight' -> 'off' ->> 'all_top1')::numeric * 100, 1) as weight_off_top1_pct,
       round((m.model -> 'ab_weight' -> 'on' ->> 'all_top1')::numeric * 100, 1) as weight_on_top1_pct,
       m.model ->> 'served_model' as served_model,
       (select string_agg(format('%s: top-1 %s%%, at98 %s%% of lines, %s%% right%s', k,
                                 coalesce(round((v ->> 'all_top1')::numeric * 100, 1)::text, '-'), coalesce(round((v -> 'at98' ->> 'coverage')::numeric * 100, 1)::text, '-'),
                                 coalesce(round((v -> 'at98' ->> 'accuracy')::numeric * 100, 1)::text, '-'),
                                 case when coalesce(v ->> 'status', 'ok') <> 'ok' then ' (' || (v ->> 'status') || ')' else '' end), ' | ' order by array_position(array['linear', 'trees', 'meaning', 'blend'], k))
          from jsonb_each(coalesce(m.model -> 'models', '{}')) e(k, v)) as models,
       m.predictions,
       (select count(*) from public.ml_predictions p
         where p.firm_id = m.firm_id and p.client_id = m.client_id and p.run_id = m.run_id and p.open_line and p.certainty >= 0.98) as open_at98,
       m.used_lines, m.used_accepted, m.used_changed, m.used_autofill, m.used_autofill_right,
       (m.model -> 'filled' ->> 'filled_by_model')::int as filled_by_model, (m.model -> 'filled' ->> 'filled_kept')::int as filled_kept,
       (m.model -> 'filled' ->> 'filled_changed')::int as filled_changed, (m.model -> 'filled' ->> 'filled_waiting')::int as filled_waiting,
       s.shared_accepted, s.shared_changed,
       case when m.status = 'rolled_back' then m.error || ' (the last good model''s suggestions kept)'
            when m.status <> 'ok' then coalesce(m.error, m.status)
            when m.model -> 'at98' is null then coalesce(m.error, 'not evaluated')
            when not (coalesce(m.all_top1, 0) >= 0.8 or (m.threshold98 > 0 and m.threshold98 <= 1 and coalesce((m.model -> 'at98' ->> 'accuracy')::numeric, 0) >= 0.98
                      and coalesce((m.model -> 'at98' ->> 'n')::int, 0) >= 20))
              then 'below the app''s bar (top-1 under 80%, not proven at 98%): no suggestions written'
            when coalesce((m.model -> 'at98' ->> 'n')::int, 0) = 0 then 'nothing reached 98% on its last 20%: needs more confirmed lines'
            else 'shadow mode: suggested only, never auto-filled' end as why_not_auto
  from public.ml_client_metrics m join last on m.run_id = last.id
  cross join before
  left join lateral (select count(*) filter (where t.label = t.suggested) as shared_accepted, count(*) filter (where t.label <> t.suggested) as shared_changed
                       from public.ml_training_rows t
                      where t.firm_id = m.firm_id and t.client_id = m.client_id and t.task = 'bank_ledger' and t.suggested_by = 'shared'
                        and t.decided_at <= last.started_at and t.decided_at > coalesce(before.at, '-infinity')) s on true
 order by m.firm_id, m.client_id;
commit;

-- The next two sections need migration 257 (skipped, nothing printed, until it is run).
select to_regclass('public.ml_shared_metrics') is not null as has_257 \gset
\if :has_257
begin transaction read only;
-- section: rolled back
with last as (select id from public.ml_runs where finished_at is not null order by id desc limit 1)
select 'client' as model, m.firm_id::text as firm_id, m.client_id, 'bank_ledger' as task, m.error as why from public.ml_client_metrics m join last on m.run_id = last.id where m.status = 'rolled_back'
union all
select 'task', t.firm_id::text, t.client_id, t.task, t.error from public.ml_task_metrics t join last on t.run_id = last.id where t.status = 'rolled_back'
union all
select 'shared', null, null, 'shared', s.error from public.ml_shared_metrics s join last on s.run_id = last.id where s.status = 'rolled_back'
union all   -- 30-Dec-2026: a drop on fewer than 30 holdout lines is not rolled back: tonight's model kept, noted here
select 'client', m.firm_id::text, m.client_id, 'bank_ledger', m.model ->> 'too_few' from public.ml_client_metrics m join last on m.run_id = last.id where m.model ? 'too_few'
union all
select 'task', t.firm_id::text, t.client_id, t.task, t.model ->> 'too_few' from public.ml_task_metrics t join last on t.run_id = last.id where t.model ? 'too_few'
union all
select 'shared', null, null, 'shared', s.model ->> 'too_few' from public.ml_shared_metrics s join last on s.run_id = last.id where s.model ? 'too_few'
order by 1, 2, 3, 4;
-- section: shared model
with last as (select id from public.ml_runs where finished_at is not null order by id desc limit 1)
select s.status, s.error, s.patterns, s.clients, s.holdout, round(s.coverage::numeric * 100, 1) as coverage_pct, round(s.precision::numeric * 100, 1) as precision_pct,
       s.predictions, s.cold_clients, s.cold_served,
       round((s.model -> 'same_holdout' ->> 'precision')::numeric * 100, 1) as last_good_same_holdout_pct
  from public.ml_shared_metrics s join last on s.run_id = last.id;
commit;
\endif

-- The law (tax_rates; 24-Dec-2026): per client of the last run, its GST rate and TDS section tasks: what was read from
-- tax_rates, the GST rate labels left out as against the one rule in force for their HSN that day, the client model's GST
-- rates the law overruled (law_overrides), and the suggestions made from the law alone for a client with too few examples
-- (cold_start_served, model 'law', never auto-filled). Skipped (nothing printed) until 256 is run.
select to_regclass('public.ml_task_metrics') is not null as has_256 \gset
\if :has_256
begin transaction read only;
-- section: law
with last as (select id from public.ml_runs where finished_at is not null order by id desc limit 1)
select t.firm_id, t.client_id, t.task, t.status, t.model ->> 'law' as law,
       coalesce((t.model ->> 'labels_excluded_by_law')::int, 0) as labels_excluded_by_law,
       coalesce((t.model ->> 'law_overrides')::int, 0) as law_overrides,
       coalesce((t.model ->> 'cold_start_served')::int, 0) as cold_start_served
  from public.ml_task_metrics t join last on t.run_id = last.id
 where t.task in ('gst_rate', 'tds_section')
 order by t.firm_id, t.client_id, t.task;
commit;
\endif

-- Corrections after posting (migration 262): per client, the last 7 days: entries FinCom put in Tally, how many a person
-- later changed or deleted in Tally (FinCom's copy of the Day Book, read by the bridge's ordinary reads; the nightly scan
-- records them), the rate (corrected / posted), by kind (deleted, date, party, type, amount, ledger, gst, tds) and by who
-- suggested what was posted (model, rule, history, staff, unknown). Skipped (nothing printed) until 262 is run.
select to_regprocedure('public.tally_corrections_report(integer)') is not null as has_262 \gset
\if :has_262
begin transaction read only;
select firm_id, client_id, posted, corrected, rate_pct, by_kind, by_who from public.tally_corrections_report(7);
commit;
\endif

-- Last night in one line (26-Dec-2026): did the learning run, when, on a retry, or why not. The job (train.py --nightly)
-- retries hourly to 06:30 IST when the database cannot be reached, and at 07:00 records 'database unreachable since HH:MM'.
begin transaction read only;
-- section: last night
with r as (select * from public.ml_runs where finished_at is not null order by id desc limit 1)
select case when r.id is null or r.started_at < now() - interval '20 hours'
              then 'Last night''s learning did not run: no run recorded since ' || coalesce(to_char(r.started_at at time zone 'Asia/Kolkata', 'DD-Mon HH24:MI') || ' IST', 'ever')
                   || ' (the server could not reach the database to record it, or the job did not start)'
            when r.error like 'database unreachable since %' then 'Last night''s learning did not run: ' || r.error
            when r.error like '%ran on retry at %' then 'Last night''s learning ' || substring(r.error from 'ran on retry at .*$') || ': ' || r.status
            else 'Last night''s learning ran at ' || to_char(r.started_at at time zone 'Asia/Kolkata', 'HH24:MI') || ' IST: ' || r.status || coalesce(' (' || r.error || ')', '')
       end as last_night
  from (select 1) one left join r on true;
commit;

-- Server health (28-Dec-2026, migration 292): what went wrong on the server in the last 24 hours, so a failure is seen
-- the same morning: edge functions that answered pg_cron's calls with 5 or more 5xx / timeouts (by function and action
-- where gst_run_post logged the call), clients whose night check failed (Daily Check did not run; how many of the last 7
-- nights), clients waiting over a day for their GST 3B run, pg_cron jobs that failed. No rows: nothing went wrong.
-- Names and counts only. A database without migration 292: the section is left out (psql's \if).
select to_regprocedure('public.fn_health_report(integer,integer)') is not null as has_health \gset
\if :has_health
begin transaction read only;
-- section: server health
select check_name, subject, n, detail from public.fn_health_report(24, 5);
commit;
\endif
