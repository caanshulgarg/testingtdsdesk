-- Migration 232 (OPTIONAL): an hourly timer for the postings sweep (11-Dec-2026, branch next-fix-stuck-postings). A DRAFT,
-- NOT run anywhere. NOT NEEDED for the sweep to work: without it the sweep runs inside assistant-night's existing timers
-- (migration 208's 'assistant-night-remind', daily at 10:13 India time: the whole cloud; migration 206's night run, each
-- client once a night between 02:00 and 05:20 India time: that client). With it, a posting waiting over 6 hours for a
-- FinCom Bridge that is off is failed and told within the hour, whenever it was made.
-- Run only AFTER assistant-night of this branch is deployed (its "post_sweep" action). Once an hour at minute 37 (no other
-- job of migration 157's list uses it), assistant-night is asked {action: "post_sweep"} with the platform's cron key (Vault
-- gst_cron_key, which the function checks with gst_cron_ok, as for the night and the reminders). No table, column,
-- function or grant is made or changed; cron.schedule with the same name replaces the job, so this is safe to run twice.
-- To stop it: select cron.unschedule('assistant-night-post-sweep');
begin;
set local lock_timeout = '10s';

do $cron$
declare cmd text := $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'fincom_project_url') || '/functions/v1/assistant-night',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'gst_cron_key')),
    body := jsonb_build_object('action', 'post_sweep'),
    timeout_milliseconds := 60000)
$job$;
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null or to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    raise notice 'migration 232: pg_cron, pg_net or Vault is not here: nothing scheduled';
  elsif to_regclass('cron.job') is not null and exists (select 1 from cron.job j where j.jobname = 'assistant-night-post-sweep' and j.command <> cmd) then
    raise exception 'migration 232: a job named assistant-night-post-sweep with another command is there. Nothing was changed.';
  else
    perform cron.schedule('assistant-night-post-sweep', '37 * * * *', cmd);
  end if;
end $cron$;

commit;
