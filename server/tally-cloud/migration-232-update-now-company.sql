-- migration-232-update-now-company.sql (16-Dec-2026, branch next-bridge-2531; NOT applied: for the owner's OK).
-- FinCom Bridge 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now reads only the company it was pressed for. A press
-- ({kind:"wake", what:"now", client} to tally-ingest) keeps its companies in tally_devices.info.nowFor (and, for a
-- person's press, info.nowPress) so the heartbeat's answer can say updateNow {companies, press}. tally-ingest wrote the
-- whole info back from the row it had read, which could overwrite what a heartbeat wrote meanwhile (the independent
-- review of 2.5.31). This function merges ONLY nowFor and nowPress, inside one UPDATE with the row locked, and sets
-- want_update_at as tally_want_update does; two presses for different clients keep both companies (a union).
-- An older FinCom's press (tally_want_update alone) still to be told when a new press comes is kept as every company
-- ('*'), never narrowed to the new press's company. Entries older than an hour are dropped.
-- Add-only: one new function; no table, column or row removed; no Tally request. Service role only.
-- Without it, tally-ingest sets want_update_at alone (the bridge reads every company open, as before 2.5.31).
-- One transaction, lock_timeout 10 s, safe to run twice.
begin;
set local lock_timeout = '10s';

create or replace function public.tally_now_for_add(p_firm uuid, p_device uuid, p_companies text[], p_at timestamptz, p_press boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare d tally_devices%rowtype; nf jsonb; np jsonb; c text; pending boolean;
  iso text := to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_at is null then raise exception 'no time given'; end if;
  select * into d from tally_devices where id = p_device and firm_id = p_firm and not coalesce(revoked, false) for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'no such computer'); end if;
  -- an older FinCom's press not told yet: none of the companies kept (before the hour's pruning) carries its very time
  pending := d.want_update_at is not null and (d.want_sent_at is null or d.want_update_at > d.want_sent_at)
    and not exists (select 1 from jsonb_each_text(case when jsonb_typeof(d.info -> 'nowFor') = 'object' then d.info -> 'nowFor' else '{}'::jsonb end) e
                     where case when e.value ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$' then e.value::timestamptz end = d.want_update_at);
  -- what is kept: an ISO time of the last hour only
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into nf
    from jsonb_each_text(case when jsonb_typeof(d.info -> 'nowFor') = 'object' then d.info -> 'nowFor' else '{}'::jsonb end) e
   where case when e.value ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$' then e.value::timestamptz end > p_at - interval '1 hour';
  select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) into np
    from jsonb_each_text(case when jsonb_typeof(d.info -> 'nowPress') = 'object' then d.info -> 'nowPress' else '{}'::jsonb end) e
   where case when e.value ~ '^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$' then e.value::timestamptz end > p_at - interval '1 hour';
  foreach c in array coalesce(p_companies, '{}'::text[]) loop
    c := left(btrim(coalesce(c, '')), 200);
    if c <> '' and c <> '*' then
      nf := nf || jsonb_build_object(c, iso);
      if coalesce(p_press, false) then np := np || jsonb_build_object(c, iso); end if;
    end if;
  end loop;
  if pending then nf := nf || jsonb_build_object('*', iso); end if;
  update tally_devices
     set want_update_at = p_at,
         info = jsonb_set(jsonb_set(case when jsonb_typeof(info) = 'object' then info else '{}'::jsonb end, '{nowFor}', nf, true), '{nowPress}', np, true)
   where id = d.id;
  return jsonb_build_object('ok', true, 'pending', pending);
end $function$;
comment on function public.tally_now_for_add(uuid, uuid, text[], timestamptz, boolean) is 'update now company (migration 232)';
revoke all on function public.tally_now_for_add(uuid, uuid, text[], timestamptz, boolean) from public, anon, authenticated;
grant execute on function public.tally_now_for_add(uuid, uuid, text[], timestamptz, boolean) to service_role;

commit;
