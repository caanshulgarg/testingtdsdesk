-- migration-266 (next-health, 21-Dec-2026). Written, NOT run: the owner runs it after his own review (staging first).
-- Needs 264 (ttfv_marks, ttfv_capture). The owner's plan "A new CA firm sees value in 10 minutes", step 4: the app's Getting
-- started shows when each of a new firm's steps was done ("Done · 2:15" from sign-up). ttfv_marks is the service role's
-- only (264); this gives a signed-in member their OWN firm's milestones, nothing else:
--   ttfv_mine()  -> {signed_up, firm_set_up, tally_answering, company_linked, days_read, health_opened}  (null: not yet)
-- It keeps what can be worked out first (ttfv_capture for the caller's firm, as ttfv_mark does). Add-only (one function),
-- one transaction, lock_timeout 10 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.ttfv_marks') is null then bad := bad || 'ttfv_marks (migration 264) is missing'::text; end if;
  if to_regprocedure('public.ttfv_capture(uuid,text)') is null then bad := bad || 'ttfv_capture (migration 264) is missing'::text; end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'my_firm() is missing'::text; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
              and p.proname = 'ttfv_mine' and coalesce(obj_description(p.oid, 'pg_proc'), '') not like 'migration 266:%') then
    bad := bad || 'a function named ttfv_mine that is not 266''s exists'::text; end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 266: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $guard$;

create or replace function public.ttfv_mine()
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare f uuid := my_firm();
begin
  if f is null or auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  perform ttfv_capture(f);
  return (select jsonb_build_object(
      'signed_up', fm.created_at,
      'firm_set_up', (select at from ttfv_marks m where m.firm_id = f and m.step = 'firm_set_up'),
      'tally_answering', (select at from ttfv_marks m where m.firm_id = f and m.step = 'tally_answering'),
      'company_linked', (select at from ttfv_marks m where m.firm_id = f and m.step = 'company_linked'),
      'days_read', (select at from ttfv_marks m where m.firm_id = f and m.step = 'days_read'),
      'health_opened', (select at from ttfv_marks m where m.firm_id = f and m.step = 'health_opened'))
    from firms fm where fm.id = f);
end $fn$;
comment on function public.ttfv_mine() is 'migration 266: the caller''s own firm''s time-to-first-value milestones (Getting started)';

revoke all on function public.ttfv_mine() from public, anon;
grant execute on function public.ttfv_mine() to authenticated, service_role;

commit;
