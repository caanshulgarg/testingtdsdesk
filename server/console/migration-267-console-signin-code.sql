-- migration-267 (next-console-nototp, 21-Dec-2026). Written, NOT run: the owner runs it after his own review (staging).
-- Needs 118 (console_audit_add, console_admin_owner_check) and 119 (console_settings).
-- The console's authenticator-code (aal2) requirement becomes a switch, kept in console_settings under key 'signin':
--   {"require_code": true|false}. No row, or no 267 at all: the code is required (console-admin's default, fail closed).
--   console_require_code()                            -> boolean (console-admin's router asks it only for an aal1 token)
--   console_signin_code_on(p_by, p_reason, p_ip, p_ua) -> {require_code: true}; owner only; the change and its
--                                                         change-history row together. Turning it OFF is not offered
--                                                         here: only by a migration like this one, on the owner's request.
-- Add-only (two functions, one settings row), one transaction, lock_timeout 10 s, safe twice (the row is only inserted
-- when missing: an owner's later "back on" is never undone by running this again). SECURITY DEFINER with search_path
-- public, pg_temp; the service role only.
begin;
set local lock_timeout = '10s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.console_settings') is null then bad := bad || 'console_settings (migration 119) is missing'::text; end if;
  if to_regprocedure('public.console_audit_add(uuid,text,text,text,text,jsonb,jsonb,text,text,text)') is null then
    bad := bad || 'console_audit_add (migration 118) is missing'::text; end if;
  if to_regprocedure('public.console_admin_owner_check(uuid)') is null then
    bad := bad || 'console_admin_owner_check (migration 118) is missing'::text; end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 267: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $guard$;

create or replace function public.console_require_code()
returns boolean language sql stable security definer set search_path = public, pg_temp as $fn$
  select coalesce((select (s.value ->> 'require_code')::boolean from console_settings s where s.key = 'signin'), true)
$fn$;
comment on function public.console_require_code() is 'migration 267: is the console''s authenticator code (aal2) required (default true)';

create or replace function public.console_signin_code_on(p_by uuid, p_reason text, p_ip text, p_ua text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare v_before boolean;
begin
  perform console_admin_owner_check(p_by);
  perform pg_advisory_xact_lock(hashtextextended('console_settings:signin', 0));
  v_before := console_require_code();
  if v_before then raise exception 'console: same_value' using errcode = 'P0001'; end if;
  insert into console_settings (key, value, updated_by, updated_at) values ('signin', '{"require_code": true}', p_by, now())
  on conflict (key) do update set value = console_settings.value || excluded.value, updated_by = p_by, updated_at = now();
  perform console_audit_add(p_by, 'owner', 'settings.signin_code_on', 'settings', 'signin',
    jsonb_build_object('require_code', v_before), jsonb_build_object('require_code', true), p_reason, p_ip, p_ua);
  return jsonb_build_object('require_code', true);
end $fn$;
comment on function public.console_signin_code_on(uuid, text, text, text) is 'migration 267: an owner turns the console''s authenticator code back on';

revoke all on function public.console_require_code() from public, anon, authenticated;
revoke all on function public.console_signin_code_on(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.console_require_code() to service_role;
grant execute on function public.console_signin_code_on(uuid, text, text, text) to service_role;

-- staging: OFF. The owner, 21-Dec-2026, verbatim: "Dont use totp as of now, just by passord it ahould open".
-- Only when there is no 'signin' row yet; recorded in the change history once.
do $off$
begin
  insert into public.console_settings (key, value, updated_at) values ('signin', '{"require_code": false}', now())
  on conflict (key) do nothing;
  if found then
    perform public.console_audit_add(null, 'migration', 'settings.signin_code_off', 'settings', 'signin',
      jsonb_build_object('require_code', true), jsonb_build_object('require_code', false),
      'Migration 267, the owner on 21-Dec-2026: "Dont use totp as of now, just by passord it ahould open"', null, null);
  end if;
end $off$;

commit;
