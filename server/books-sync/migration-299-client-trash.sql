-- migration 299: removals kept on the server, client_trash (branch next-fix-trash-1229, 29-Dec-2026). Replaces 17.
-- migration-17-trash.sql (01-Oct-2026) was written "staging, not applied yet" and never run: staging has no client_trash,
-- trash_put or trash_restore, so every "Delete statement", "Remove the books" and "Remove Tally data and all GST work" was
-- kept in the deleting browser only (the app falls back quietly on PGRST202). 17 predates the sub-users (286-290): its
-- read policy and functions let any member of the firm read and restore every client's removals. 299 is 17 scoped to the
-- client, the same rule as records:
--   client_trash      one row per removal; never deleted. Read: the firm's members who may see the client
--                     (can_see_client: the owner, or a member the client is given to), or a superadmin.
--   trash_put(client, kind, label, reason, data)  keeps a removal; only a member who may work on the client
--                     (can_work_client) and only for a client of the caller's firm; returns its id
--   trash_restore(id) marks it restored (who, when) and returns what was kept; same rule, on the row's own client
-- Guards: trash_put / trash_restore, if there, must be 17's or 299's (md5 of the body); a client_trash already there must
-- have 17's columns. Add-only: nothing dropped, no row deleted or changed. One transaction, lock_timeout 3 s, safe twice.
-- SECURITY DEFINER, search_path public, pg_temp; grants explicit.
-- How to apply:  sbq.sh server/books-sync/migration-299-client-trash.sql
-- Check after:   select polname, pg_get_expr(polqual, polrelid) from pg_policy where polrelid = 'public.client_trash'::regclass;
-- Undo:          revoke execute on function public.trash_put(text, text, text, text, jsonb), public.trash_restore(uuid) from authenticated;
--                (the app then keeps removals in the browser again; the rows stay)
begin;
set local lock_timeout = '3s';

do $guard$
declare bad text[] := '{}'; src text; f text; missing text[];
begin
  foreach f in array array['my_firm', 'can_write', 'is_superadmin', 'is_firm_admin', 'my_clients', 'can_see_client', 'can_work_client'] loop
    if not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = f) then bad := bad || (f || '() is not there'); end if;
  end loop;
  if to_regclass('public.clients') is null or to_regclass('public.firms') is null then bad := bad || 'clients / firms are not there'::text; end if;
  select p.prosrc into src from pg_proc p where p.oid = to_regprocedure('public.trash_put(text, text, text, text, jsonb)');
  if src is not null and md5(src) not in ('b263de483fa13ce2ce735376cd2a8037', '873d899be92a5bcb5b6c31958b9cdc6b') then bad := bad || 'trash_put is not 17''s or 299''s'::text; end if;
  src := null;
  select p.prosrc into src from pg_proc p where p.oid = to_regprocedure('public.trash_restore(uuid)');
  if src is not null and md5(src) not in ('a3a5768e20e325c92f9dca987c8c2f1d', '6636b2c098f51ba361d24deaa6f0d5c3') then bad := bad || 'trash_restore is not 17''s or 299''s'::text; end if;
  if to_regclass('public.client_trash') is not null then
    select array_agg(c) into missing from unnest(array['id', 'firm_id', 'client_id', 'kind', 'label', 'reason', 'data', 'deleted_at', 'deleted_by',
      'deleted_by_email', 'restored_at', 'restored_by', 'restored_by_email']) c
     where not exists (select 1 from information_schema.columns i where i.table_schema = 'public' and i.table_name = 'client_trash' and i.column_name = c);
    if missing is not null then bad := bad || ('client_trash has no ' || array_to_string(missing, ', ')); end if;
  end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 299: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create table if not exists public.client_trash (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms(id),
  client_id   text not null,
  kind        text not null,
  label       text not null default '',
  reason      text not null default '',
  data        jsonb,
  deleted_at  timestamptz not null default now(),
  deleted_by  uuid default auth.uid(),
  deleted_by_email text,
  restored_at timestamptz,
  restored_by uuid,
  restored_by_email text
);
create index if not exists client_trash_client on public.client_trash (firm_id, client_id, deleted_at desc);

alter table public.client_trash enable row level security;
drop policy if exists client_trash_read on public.client_trash;
create policy client_trash_read on public.client_trash for select to authenticated using (
  ((firm_id = (select public.my_firm())) and ((select public.is_firm_admin()) or (client_id = any (array(select public.my_clients())))))
  or (select public.is_superadmin()));
-- read through the policy above; written only through the two functions below; nobody may delete
revoke all on public.client_trash from public, anon, authenticated, service_role;
grant select on public.client_trash to authenticated;
grant select, insert, update on public.client_trash to service_role;

create or replace function public.trash_put(p_client text, p_kind text, p_label text, p_reason text, p_data jsonb)
returns uuid language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare f uuid := public.my_firm(); new_id uuid;
begin
  -- (migration 299) only for a client of the caller's firm that the caller may work on
  if f is null or not public.can_work_client(p_client)
     or not exists (select 1 from public.clients c where c.id = p_client and c.firm_id = f) then
    raise exception 'not allowed to remove for this client' using errcode = '42501'; end if;
  if coalesce(p_kind, '') = '' or length(p_kind) > 40 then raise exception 'kind is needed (at most 40 characters)' using errcode = '22023'; end if;
  insert into public.client_trash (firm_id, client_id, kind, label, reason, data, deleted_by, deleted_by_email)
  values (f, p_client, p_kind, left(coalesce(p_label, ''), 300), left(coalesce(p_reason, ''), 500), p_data, auth.uid(), auth.jwt() ->> 'email')
  returning id into new_id;
  return new_id;
end $function$;

create or replace function public.trash_restore(p_id uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare f uuid := public.my_firm(); r public.client_trash%rowtype;
begin
  -- (migration 299) the row's own firm and client; another firm's or an unseen client's row reads as not there
  if f is null then raise exception 'not allowed to restore for this firm' using errcode = '42501'; end if;
  select * into r from public.client_trash t where t.id = p_id and t.firm_id = f for update;
  if not found or not public.can_see_client(r.client_id) then raise exception 'nothing kept with that id' using errcode = 'P0002'; end if;
  if not public.can_work_client(r.client_id) then raise exception 'not allowed to restore for this client' using errcode = '42501'; end if;
  if r.restored_at is not null then raise exception 'already restored on %', to_char(r.restored_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI'); end if;
  update public.client_trash set restored_at = now(), restored_by = auth.uid(), restored_by_email = auth.jwt() ->> 'email' where id = p_id;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'label', r.label, 'data', r.data);
end $function$;

revoke all on function public.trash_put(text, text, text, text, jsonb) from public, anon, service_role;
revoke all on function public.trash_restore(uuid) from public, anon, service_role;
grant execute on function public.trash_put(text, text, text, text, jsonb) to authenticated;
grant execute on function public.trash_restore(uuid) to authenticated;

commit;
