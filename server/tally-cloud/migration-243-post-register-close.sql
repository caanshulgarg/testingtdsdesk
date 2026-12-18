-- migration-243 (next-no-exceptions, 18-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review.
-- Why: some entries of the posting register that did not go in are not to be posted at all, and no state says so:
--   - 7R (19): second copies of bank lines FinCom's assistant already posted (Receipts 3397-3415, its own asst-* entries);
--   - Fingate (87): rows of a statement imported on 31-Oct and imported again since (the re-import is in Tally);
-- marking them "In Tally" would tie them to a voucher that is another entry's, and sending them again would double them.
-- tally_post_row_remove (migration 49) only hides a row on the Post page; the register keeps it in review, so the
-- Refused / Import Exceptions / Stuck tabs would still list it.
-- What 243 does (the smallest change): three nullable columns on the register (closed_at, closed_as: 'duplicate' or
-- 'superseded', closed_note: of what, and why, with who), one function a firm's owner calls to close (or reopen) entries
-- by FinCom id with a reason, and a trigger that ends a close by itself when the entry's state changes (it is posted or
-- queued again). The state check of migration 111 is untouched; every writer of the register is untouched; the tabs read
-- "closed_at is null". Each close or reopen is kept in tally_post_register_history (state unchanged, the note says it).
-- Add-only and idempotent: columns added if missing, functions created or replaced, the trigger dropped and made again.
-- One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.tally_post_register') is null then bad := bad || 'table public.tally_post_register is missing'::text; end if;
  if to_regclass('public.tally_post_register_history') is null then bad := bad || 'table public.tally_post_register_history is missing'::text; end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'function public.my_firm() is missing'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_register_close'
               and pg_get_function_identity_arguments(p.oid) <> 'p_fincom_ids text[], p_as text, p_note text, p_reopen boolean') then
    bad := bad || 'another function named tally_post_register_close exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 243: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

alter table public.tally_post_register add column if not exists closed_at timestamptz;
alter table public.tally_post_register add column if not exists closed_as text;
alter table public.tally_post_register add column if not exists closed_note text;
do $c$ begin
  if not exists (select 1 from pg_constraint where conname = 'tally_post_register_closed_as' and conrelid = 'public.tally_post_register'::regclass) then
    alter table public.tally_post_register add constraint tally_post_register_closed_as check (closed_as is null or closed_as in ('duplicate', 'superseded')) not valid;
  end if;
end $c$;

-- close (or reopen) entries of the caller's firm by FinCom id: only an owner; only an entry not in Tally (refused or in
-- review); a reason required. -> {ok, closed, reopened, skipped: [{id, why}]}
create or replace function public.tally_post_register_close(p_fincom_ids text[], p_as text, p_note text, p_reopen boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); note text := left(btrim(coalesce(p_note, '')), 400); g record; n_c int := 0; n_r int := 0; skipped jsonb := '[]'::jsonb; fid text;
begin
  if f is null or not exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = f and m.role = 'owner' and coalesce(m.active, true)) then
    raise exception 'only an owner of the firm can close entries of the posting register' using errcode = '42501'; end if;
  if not coalesce(p_reopen, false) and coalesce(p_as, '') not in ('duplicate', 'superseded') then raise exception 'say duplicate or superseded'; end if;
  if note = '' then raise exception 'say of what, and why (kept with your name and the time)'; end if;
  if coalesce(array_length(p_fincom_ids, 1), 0) = 0 or array_length(p_fincom_ids, 1) > 2000 then raise exception 'give 1 to 2000 FinCom ids'; end if;
  foreach fid in array p_fincom_ids loop
    select r.* into g from tally_post_register r where r.firm_id = f and r.fincom_id = fid for update;
    if not found then skipped := skipped || jsonb_build_array(jsonb_build_object('id', fid, 'why', 'not in this firm''s register')); continue; end if;
    if coalesce(p_reopen, false) then
      if g.closed_at is null then skipped := skipped || jsonb_build_array(jsonb_build_object('id', fid, 'why', 'not closed')); continue; end if;
      update tally_post_register set closed_at = null, closed_as = null, closed_note = null where tally_post_register.id = g.id;
      insert into tally_post_register_history (register_id, firm_id, fincom_id, by_user, source, from_state, to_state, job_id, master_id, id_inferred, words, note)
        values (g.id, g.firm_id, g.fincom_id, auth.uid(), 'person', g.state, g.state, g.job_id, g.master_id, g.id_inferred, g.tally_words, left('reopened (was closed as ' || coalesce(g.closed_as, '?') || '): ' || note, 500));
      n_r := n_r + 1;
    else
      if g.state not in ('refused', 'needs_review') then skipped := skipped || jsonb_build_array(jsonb_build_object('id', fid, 'why', 'state ' || g.state || ': only an entry refused or in review is closed')); continue; end if;
      update tally_post_register set closed_at = now(), closed_as = p_as, closed_note = note where tally_post_register.id = g.id;
      insert into tally_post_register_history (register_id, firm_id, fincom_id, by_user, source, from_state, to_state, job_id, master_id, id_inferred, words, note)
        values (g.id, g.firm_id, g.fincom_id, auth.uid(), 'person', g.state, g.state, g.job_id, g.master_id, g.id_inferred, g.tally_words, left('closed as ' || p_as || ': ' || note, 500));
      n_c := n_c + 1;
    end if;
  end loop;
  return jsonb_build_object('ok', true, 'closed', n_c, 'reopened', n_r, 'skipped', skipped);
end $function$;
comment on function public.tally_post_register_close(text[], text, text, boolean) is 'tally post register close (migration 243)';
revoke all on function public.tally_post_register_close(text[], text, text, boolean) from public, anon;
grant execute on function public.tally_post_register_close(text[], text, text, boolean) to authenticated;

-- a closed entry posted or queued again: the close ends by itself (its state changed)
create or replace function public.tally_post_register_unclose()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $function$
begin
  if new.closed_at is not null and new.state is distinct from old.state then new.closed_at := null; new.closed_as := null; new.closed_note := null; end if;
  return new;
end $function$;
revoke all on function public.tally_post_register_unclose() from public, anon, authenticated;
drop trigger if exists tally_post_register_unclose on public.tally_post_register;
create trigger tally_post_register_unclose before update of state on public.tally_post_register
  for each row execute function public.tally_post_register_unclose();

commit;
