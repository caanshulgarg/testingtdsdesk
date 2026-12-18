-- migration-244 (next-problem-tabs, 18-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review.
-- Why: an entry a person deleted from FinCom's list (Didn't go through › Delete: migration 243's close, as 'superseded',
-- note "Deleted from FinCom…") may be posted afresh once its statement is uploaded again. Two copies uploaded again (two
-- uploads, or two browsers at once) would each carry a release of the FinCom Bridge's own record and post it twice. The
-- page's own index (the account's fingerprints) stops this in one browser; across browsers only the cloud can: the FIRST
-- line that posts it claims the record, and every other copy is held.
-- What 244 does (the smallest change; 243's functions and trigger are not replaced):
--   1. two nullable columns on the register: claimed_by (the FinCom id of the line that claimed it), claimed_at;
--   2. tally_post_register_claim(fincom id, line, force_if_gone): any member of the firm, before posting such a line.
--      Claims only a record closed by a Delete, and only when no other line holds it (compare-and-set under the row's
--      lock). p_force_if_gone: the page says the line that holds it is gone (its statement deleted, or the line deleted
--      from the list); the cloud takes it over only when it can prove it from the firm's saved bank statements (records:
--      bank_stmt, bank_rows): the holder's statement was saved and is deleted, or the line is marked deleted (ntDel) in
--      its saved rows; never a statement never saved, and never while the claim is under 15 minutes old;
--   3. a trigger that clears the claim when a person closes or reopens the record (243's tally_post_register_close: the
--      close fields change, the state does not). A record un-closed because it was posted (243's unclose trigger, on a
--      state change) KEEPS its claim: the line that claimed it is the one being posted. It is named so that it runs after
--      243's unclose trigger (triggers of one event run in name order).
-- Every writer of the register is untouched. Add-only and idempotent. One transaction, lock_timeout 5 s. SECURITY DEFINER
-- with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.tally_post_register') is null then bad := bad || 'table public.tally_post_register is missing'::text; end if;
  if to_regclass('public.records') is null then bad := bad || 'table public.records is missing'::text; end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_register' and column_name = 'closed_at') then
    bad := bad || 'migration 243 is not run (closed_at is missing)'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_register_claim'
               and pg_get_function_identity_arguments(p.oid) <> 'p_fincom_id text, p_entry_id text, p_force_if_gone boolean') then
    bad := bad || 'another function named tally_post_register_claim exists'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_register_claim_reset'
               and pg_get_function_identity_arguments(p.oid) <> '') then
    bad := bad || 'another function named tally_post_register_claim_reset exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 244: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

alter table public.tally_post_register add column if not exists claimed_by text;
alter table public.tally_post_register add column if not exists claimed_at timestamptz;

-- the line that claimed a record is gone: its statement is not among the client's saved bank statements, or the line is
-- not in that statement's saved rows, or it is marked deleted from the list (ntDel). A line id is "<statement id>-<n>";
-- a saved statement is records(kind 'bank_stmt', id '<…>:<statement id>'), its rows records(kind 'bank_rows',
-- id '<…>:<statement id>:<part>', data.rows)
create or replace function public.tally_post_register_line_gone(p_firm uuid, p_client text, p_line text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  -- proven gone only: the statement was saved and is deleted now (no live copy of it), or the line is marked deleted from
  -- the list in its live saved rows. A statement never saved, or a line not found, proves nothing: false
  with s as (select regexp_replace(coalesce(p_line, ''), '-[0-9]+$', '') as sid)
  select coalesce(p_line, '') <> '' and (
      (exists (select 1 from records st, s where st.firm_id = p_firm and st.client_id = p_client and st.kind = 'bank_stmt' and coalesce(st.deleted, false)
                 and split_part(st.id, ':', 2) = s.sid)
       and not exists (select 1 from records st, s where st.firm_id = p_firm and st.client_id = p_client and st.kind = 'bank_stmt' and not coalesce(st.deleted, false)
                 and split_part(st.id, ':', 2) = s.sid))
    or exists (
      select 1 from records x, s, jsonb_array_elements(case when jsonb_typeof(x.data->'rows') = 'array' then x.data->'rows' else '[]'::jsonb end) e
       where x.firm_id = p_firm and x.client_id = p_client and x.kind = 'bank_rows' and not coalesce(x.deleted, false)
         and split_part(x.id, ':', 2) = s.sid and e->>'id' = p_line and coalesce(e->>'ntDel', '') <> ''))
$function$;
revoke all on function public.tally_post_register_line_gone(uuid, text, text) from public, anon, authenticated;

-- claim a deleted entry for the line that posts it afresh -> {ok, claimed_by[, taken_over]}; ok false (with the line that
-- holds it) when another line claimed it first and is still there, or the record is not one deleted from the list
create or replace function public.tally_post_register_claim(p_fincom_id text, p_entry_id text, p_force_if_gone boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); g record; took boolean := false;
begin
  if f is null or not exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = f and coalesce(m.active, true)) then
    raise exception 'only a member of the firm can post its entries' using errcode = '42501'; end if;
  if coalesce(btrim(p_fincom_id), '') = '' or coalesce(btrim(p_entry_id), '') = '' then raise exception 'give the FinCom id and the line'; end if;
  select r.* into g from tally_post_register r where r.firm_id = f and r.fincom_id = p_fincom_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not in this firm''s register'); end if;
  if g.closed_at is null or g.closed_as is distinct from 'superseded' or coalesce(g.closed_note, '') not like 'Deleted from FinCom%' then
    return jsonb_build_object('ok', false, 'error', 'not an entry deleted from FinCom''s list', 'claimed_by', g.claimed_by); end if;
  if g.claimed_by is not null and g.claimed_by <> p_entry_id then
    if not coalesce(p_force_if_gone, false) or g.claimed_at > now() - interval '15 minutes' or not tally_post_register_line_gone(f, g.client_id, g.claimed_by) then
      return jsonb_build_object('ok', false, 'claimed_by', g.claimed_by) || case when coalesce(p_force_if_gone, false) and g.claimed_at > now() - interval '15 minutes'
        then jsonb_build_object('error', 'claimed under 15 minutes ago') else '{}'::jsonb end; end if;
    took := true;
  end if;
  update tally_post_register set claimed_by = p_entry_id, claimed_at = case when took or claimed_at is null then now() else claimed_at end where tally_post_register.id = g.id;
  return jsonb_build_object('ok', true, 'claimed_by', p_entry_id) || case when took then jsonb_build_object('taken_over', g.claimed_by) else '{}'::jsonb end;
end $function$;
comment on function public.tally_post_register_claim(text, text, boolean) is 'tally post register claim (migration 244)';
revoke all on function public.tally_post_register_claim(text, text, boolean) from public, anon;
grant execute on function public.tally_post_register_claim(text, text, boolean) to authenticated;

-- a record a person closes or reopens (243: the close fields change, the state does not): its claim goes. Un-closed because
-- it was posted (a state change): kept
create or replace function public.tally_post_register_claim_reset()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $function$
begin
  if new.state is not distinct from old.state
     and (new.closed_at is distinct from old.closed_at or new.closed_as is distinct from old.closed_as or new.closed_note is distinct from old.closed_note)
     and (new.claimed_by is not null or new.claimed_at is not null) then
    new.claimed_by := null; new.claimed_at := null;
  end if;
  return new;
end $function$;
revoke all on function public.tally_post_register_claim_reset() from public, anon, authenticated;
drop trigger if exists tally_post_register_zclaim_reset on public.tally_post_register;
create trigger tally_post_register_zclaim_reset before update of closed_at, closed_as, closed_note, state on public.tally_post_register
  for each row execute function public.tally_post_register_claim_reset();

commit;
