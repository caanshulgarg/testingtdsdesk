-- migration 303: a short name for each Windows login's FinCom Bridge (branch bridgeup-build-1230, 30-Dec-2026). After 302.
-- The owner, 30-Dec-2026, approved the design "FinCom Bridge upfront": everyone in the office signs in with one email, so
-- "Windows login 4QX7N" (lib/pcName.js: a code made from the firm's id and the login alone) does not say who is who. An
-- owner (Admin) of the firm may give a login's code a short name ("Monu"); the app shows it instead of "Windows login
-- 4QX7N" wherever that label is shown, else the code as today.
-- What 303 adds (add-only; no existing table, row or function is changed):
--   1. table tally_login_names (firm, code, name): RLS on, no policy; only the two functions below read or write it.
--   2. tally_login_names(): the caller's firm's names (any active member of the firm; the same as my_firm()).
--   3. tally_login_name_set(p_code, p_name): an owner of the caller's firm only (is_firm_admin(), migration 286). The name
--      is trimmed, spaces joined, at most 30 characters, plain text (no < > & " ' `, control or text-direction characters); empty removes it.
-- Guard: my_firm() and is_firm_admin() exist; 303's two functions absent or 303's own text (md5 of prosrc). One
-- transaction, lock_timeout 3 s, safe twice. SECURITY DEFINER, search_path public, pg_temp; grants explicit.
-- Check after:   select proname, md5(prosrc) from pg_proc where proname in ('tally_login_names', 'tally_login_name_set');
-- Undo:          rollback-303-login-names.sql
begin;
set local lock_timeout = '3s';

do $guard$
declare g record; src text;
begin
  if to_regprocedure('public.my_firm()') is null or to_regprocedure('public.is_firm_admin()') is null then
    raise exception 'migration 303: my_firm() or is_firm_admin() is missing. Nothing was changed.'; end if;
  for g in select * from (values
      ('public.tally_login_names()', '637d3959de4849ca038da23809d3652e'),
      ('public.tally_login_name_set(text,text)', '5d83092ad65168bb2215485183967459')) v(sig, new) loop
    select p.prosrc into src from pg_proc p where p.oid = to_regprocedure(g.sig);
    if src is not null and md5(src) <> g.new then
      raise exception 'migration 303: % exists and is not 303''s text. Nothing was changed.', g.sig; end if;
  end loop;
end $guard$;

create table if not exists public.tally_login_names (
  firm_id uuid not null references public.firms(id) on delete cascade,
  code text not null check (code ~ '^[A-Z0-9]{5,12}$'),
  name text not null check (char_length(name) between 1 and 30 and name !~ '[<>&"''`[:cntrl:]\u200B-\u200F\u202A-\u202E\u2066-\u2069]'),
  set_by uuid,
  set_at timestamptz not null default now(),
  primary key (firm_id, code)
);
alter table public.tally_login_names enable row level security;
revoke all on table public.tally_login_names from public, anon, authenticated;
grant all on table public.tally_login_names to service_role;

-- 2. the caller's firm's names
create or replace function public.tally_login_names()
returns table (code text, name text) language sql stable security definer set search_path = public, pg_temp as $function$
  select n.code, n.name from tally_login_names n where n.firm_id = public.my_firm() and public.my_firm() is not null
$function$;
revoke all on function public.tally_login_names() from public, anon;
grant execute on function public.tally_login_names() to authenticated, service_role;

-- 3. an owner of the firm names a login (empty: the name removed)
create or replace function public.tally_login_name_set(p_code text, p_name text)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare f uuid := public.my_firm(); c text := upper(btrim(coalesce(p_code, ''))); n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  if f is null or not public.is_firm_admin() then raise exception 'Only an owner of the firm can name a login.' using errcode = '42501'; end if;
  if c !~ '^[A-Z0-9]{5,12}$' then raise exception 'Not a login code.' using errcode = '22023'; end if;
  if char_length(n) > 30 then raise exception 'A name is at most 30 characters.' using errcode = '22023'; end if;
  if n ~ '[<>&"''`[:cntrl:]\u200B-\u200F\u202A-\u202E\u2066-\u2069]' then raise exception 'A name is plain words only (no < > & quotes or hidden characters).' using errcode = '22023'; end if;
  if n = '' then
    delete from tally_login_names t where t.firm_id = f and t.code = c;
    return jsonb_build_object('code', c, 'name', null);
  end if;
  insert into tally_login_names as t (firm_id, code, name, set_by, set_at) values (f, c, n, auth.uid(), now())
    on conflict (firm_id, code) do update set name = excluded.name, set_by = excluded.set_by, set_at = excluded.set_at;
  return jsonb_build_object('code', c, 'name', n);
end
$function$;
revoke all on function public.tally_login_name_set(text, text) from public, anon;
grant execute on function public.tally_login_name_set(text, text) to authenticated, service_role;

commit;
