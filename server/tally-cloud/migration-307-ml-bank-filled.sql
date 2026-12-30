-- migration-307-ml-bank-filled.sql (30-Dec-2026, branch mlfix-1230). Tested by tests/run_migration307.py.
-- Why: the nightly job's used_autofill / used_autofill_right (ml_client_metrics) count the last run's >= 98% suggestions a
-- person later decided, filled in or not; nothing counted the lines auto-fill really filled (app/src/lib/mlShow.js fill:
-- source 'model', state 'suggested', userSet false). The job (server/ml-nightly/train.py read_filled) now writes
-- model->'filled' {filled_by_model, filled_waiting, filled_kept, filled_changed}: kept and changed from the examples a
-- person's press sent (ml_training_rows, features ml 'filled'), waiting from the lines themselves, which ml_worker cannot
-- read (records): this function gives the count only.
-- What 307 does: one new function, ml_bank_filled(firm, client) -> (waiting): the client's bank lines (records bank_rows,
-- not deleted; a line in several parts once, by its fp or id, as ml_open_bank_lines) that auto-fill filled and no person
-- has decided yet. Add-only; no table, no row changed. SECURITY DEFINER with search_path public, pg_temp; execute for
-- ml_worker (and service_role) only. Guards: 249 run (ml_worker, records); a function of that name not 307's stops it,
-- nothing changed (safe twice).
begin;
set local lock_timeout = '3s';

do $guard$
declare bad text[] := '{}'; f record;
begin
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then bad := bad || 'role ml_worker is missing (run migration 249 first)'::text; end if;
  if to_regclass('public.records') is null then bad := bad || 'table public.records is missing'::text; end if;
  for f in select md5(x.prosrc) m from pg_proc x where x.pronamespace = 'public'::regnamespace and x.proname = 'ml_bank_filled' loop
    if f.m <> 'a18765ef67c1c521107dc70777f77d63' then bad := bad || 'another function named ml_bank_filled exists'::text; end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 307: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create or replace function public.ml_bank_filled(p_firm uuid, p_client text)
returns table (waiting bigint) language sql stable security definer set search_path = public, pg_temp as $function$
  select count(distinct coalesce(nullif(e->>'fp', ''), e->>'id'))
    from records x, jsonb_array_elements(case when jsonb_typeof(x.data->'rows') = 'array' then x.data->'rows' else '[]'::jsonb end) e
   where x.firm_id = p_firm and x.client_id = p_client and x.kind = 'bank_rows' and not coalesce(x.deleted, false)
     and e->>'source' = 'model' and e->>'state' = 'suggested' and coalesce(e->>'userSet', 'false') <> 'true'
     and coalesce(nullif(e->>'fp', ''), e->>'id', '') <> ''
$function$;
comment on function public.ml_bank_filled(uuid, text) is 'how many of a client''s bank lines auto-fill filled that no person has decided yet, for the nightly job (migration 307)';

revoke all on function public.ml_bank_filled(uuid, text) from public, anon, authenticated;
grant execute on function public.ml_bank_filled(uuid, text) to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then grant execute on function public.ml_bank_filled(uuid, text) to service_role; end if;
end $svc$;

commit;
