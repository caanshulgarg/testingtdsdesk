-- FinCom nightly learning job: the morning report, read-only. One row per client of the last finished run: how it
-- learnt (examples, top-1 / top-3 on the last 20% by date), how much it could auto-fill (share of that 20% at a
-- calibrated certainty >= 98%, and how often it was right there), how many open lines it scored and how many of them
-- are at >= 98% now, how last night's suggestions were used, and why a line is not auto-filled. Reads ml_runs,
-- ml_client_metrics and ml_predictions only (migration 249): no narration is read or printed. shared_accepted and
-- shared_changed (migration 257's shared model): its "Common pattern" suggestions people took or changed between the run
-- before and the last one (the examples the app sends with suggested_by 'shared'; read from ml_training_rows, 246).
--   psql "$FINCOM_ML_DSN" -f morning-report.sql        (as ml_worker or service_role; changes nothing)
begin transaction read only;
with last as (select id, started_at from public.ml_runs where finished_at is not null order by id desc limit 1),
before as (select max(r.started_at) as at from public.ml_runs r, last where r.finished_at is not null and r.id < last.id)
select m.firm_id, m.client_id, m.status, m.examples, m.holdout,
       round(m.all_top1::numeric * 100, 1) as top1_pct,
       round(m.all_top3::numeric * 100, 1) as top3_pct,
       round((m.model -> 'at98' ->> 'coverage')::numeric * 100, 1) as at98_coverage_pct,
       round((m.model -> 'at98' ->> 'accuracy')::numeric * 100, 1) as at98_accuracy_pct,
       m.predictions,
       (select count(*) from public.ml_predictions p
         where p.firm_id = m.firm_id and p.client_id = m.client_id and p.run_id = m.run_id and p.open_line and p.certainty >= 0.98) as open_at98,
       m.used_lines, m.used_accepted, m.used_changed, m.used_autofill, m.used_autofill_right,
       s.shared_accepted, s.shared_changed,
       case when m.status <> 'ok' then coalesce(m.error, m.status)
            when m.model -> 'at98' is null then coalesce(m.error, 'not evaluated')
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
