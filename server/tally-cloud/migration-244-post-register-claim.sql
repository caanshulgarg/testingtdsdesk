-- migration-244 (next-problem-tabs, 18-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review.
-- Why: an entry a person deleted from FinCom's list (Didn't go through › Delete: migration 243's close, as 'superseded',
-- note "Deleted from FinCom…") may be posted afresh once its statement is uploaded again. Two copies uploaded again (two
-- uploads, or two browsers at once) would each carry a release of the FinCom Bridge's own record and post it twice. The
-- page's own index (the account's fingerprints) stops this in one browser; across browsers only the cloud can: the FIRST
-- line that posts it claims the record, and every other copy is held.
-- What 244 does (the smallest change): one nullable column on the register (claimed_by: the FinCom id of the line that
-- claimed it, with claimed_at), and one function any member of the firm calls before posting such a line. It claims only
-- a record closed by a Delete and not claimed by another line (compare-and-set, under the row's lock). Nothing else is
-- changed; every writer of the register is untouched. Add-only and idempotent. One transaction, lock_timeout 5 s.
begin;
set local lock_timeout = '5s';

do $guard$
begin
  if to_regclass('public.tally_post_register') is null then raise exception 'migration 244: table public.tally_post_register is missing. Nothing was changed.'; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_register' and column_name = 'closed_at') then
    raise exception 'migration 244: run migration 243 first (closed_at is missing). Nothing was changed.'; end if;
  if to_regprocedure('public.my_firm()') is null then raise exception 'migration 244: function public.my_firm() is missing. Nothing was changed.'; end if;
end $guard$;

alter table public.tally_post_register add column if not exists claimed_by text;
alter table public.tally_post_register add column if not exists claimed_at timestamptz;

-- claim a deleted entry for the line that posts it afresh -> {ok, claimed_by}; ok false (with the line that holds it) when
-- another line claimed it first, or the record is not one deleted from the list
create or replace function public.tally_post_register_claim(p_fincom_id text, p_entry_id text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); g record;
begin
  if f is null or not exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = f and coalesce(m.active, true)) then
    raise exception 'only a member of the firm can post its entries' using errcode = '42501'; end if;
  if coalesce(btrim(p_fincom_id), '') = '' or coalesce(btrim(p_entry_id), '') = '' then raise exception 'give the FinCom id and the line'; end if;
  select r.* into g from tally_post_register r where r.firm_id = f and r.fincom_id = p_fincom_id for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not in this firm''s register'); end if;
  if g.closed_at is null or g.closed_as is distinct from 'superseded' or coalesce(g.closed_note, '') not like 'Deleted from FinCom%' then
    return jsonb_build_object('ok', false, 'error', 'not an entry deleted from FinCom''s list', 'claimed_by', g.claimed_by); end if;
  if g.claimed_by is not null and g.claimed_by <> p_entry_id then return jsonb_build_object('ok', false, 'claimed_by', g.claimed_by); end if;
  update tally_post_register set claimed_by = p_entry_id, claimed_at = coalesce(claimed_at, now()) where tally_post_register.id = g.id;
  return jsonb_build_object('ok', true, 'claimed_by', p_entry_id);
end $function$;
comment on function public.tally_post_register_claim(text, text) is 'tally post register claim (migration 244)';
revoke all on function public.tally_post_register_claim(text, text) from public, anon;
grant execute on function public.tally_post_register_claim(text, text) to authenticated;

commit;
