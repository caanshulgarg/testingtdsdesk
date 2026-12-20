-- FinCom nightly learning job: the morning report, read-only. One row per client of the last finished run: how it
-- learnt (examples, top-1 / top-3 on the last 20% by date), how much it could auto-fill (share of that 20% at a
-- calibrated certainty >= 98%, and how often it was right there), how many open lines it scored and how many of them
-- are at >= 98% now, how last night's suggestions were used, and why a line is not auto-filled. Reads ml_runs,
-- ml_client_metrics and ml_predictions only (migration 249): no narration is read or printed.
--   psql "$FINCOM_ML_DSN" -f morning-report.sql        (as ml_worker or service_role; changes nothing)
begin transaction read only;
with last as (select id from public.ml_runs where finished_at is not null order by id desc limit 1)
select m.firm_id, m.client_id, m.status, m.examples, m.holdout,
       round(m.all_top1::numeric * 100, 1) as top1_pct,
       round(m.all_top3::numeric * 100, 1) as top3_pct,
       round((m.model -> 'at98' ->> 'coverage')::numeric * 100, 1) as at98_coverage_pct,
       round((m.model -> 'at98' ->> 'accuracy')::numeric * 100, 1) as at98_accuracy_pct,
       m.predictions,
       (select count(*) from public.ml_predictions p
         where p.firm_id = m.firm_id and p.client_id = m.client_id and p.run_id = m.run_id and p.open_line and p.certainty >= 0.98) as open_at98,
       m.used_lines, m.used_accepted, m.used_changed, m.used_autofill, m.used_autofill_right,
       case when m.status <> 'ok' then coalesce(m.error, m.status)
            when m.model -> 'at98' is null then coalesce(m.error, 'not evaluated')
            when coalesce((m.model -> 'at98' ->> 'n')::int, 0) = 0 then 'nothing reached 98% on its last 20%: needs more confirmed lines'
            else 'shadow mode: suggested only, never auto-filled' end as why_not_auto
  from public.ml_client_metrics m join last on m.run_id = last.id
 order by m.firm_id, m.client_id;
commit;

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
