-- Migration 290 (27-Dec-2026, branch next-subusers-fn). Written, NOT run: the owner reads it and runs it on staging.
-- AFTER 286-289. Sub-users: "Ask your admin for access" requests get answered.
-- Why: nothing set access_asks.answered_at, so an Admin's Dismiss lived on that Admin's device only (the other Admins
-- still saw the request), and access_ask's cap (20 unanswered per person) filled up and stayed full for good.
--   access_asks_answer_given  trigger on member_clients: when a client is given (a new row, or a taken row given back,
--                    taken_at null), that person's open requests for that client get answered_at, answered_by (the
--                    giver) and answer 'given'. It covers every give path: member_clients_set (the admin edge function's
--                    set_clients, invite acceptance), clients_give_creator.
--   access_ask_dismiss(p_ask bigint)  an Admin of the caller's firm (is_firm_admin, as 289's tally_post_access_send)
--                    dismisses one open request: answered_at, answered_by, answer 'dismissed'. A request of another
--                    firm, or one answered already, is not changed. The person may ask again later.
--   access_asks.answer  its CHECK also allows 'dismissed' (no new column: 286 made answer for this).
-- access_ask's cap already counts only unanswered requests (answered_at is null): unchanged.
-- ADD-ONLY: one function, one trigger, one CHECK widened. No row is changed here. One transaction, lock_timeout 10 s
-- (access_asks is locked for a moment to swap its CHECK), safe twice.
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regclass('public.access_asks') is null or to_regprocedure('public.is_firm_admin()') is null
     or to_regprocedure('public.tally_post_access_send(uuid)') is null then
    raise exception 'migration 290 runs after 286-289. Nothing was changed';
  end if;
end $guard$;

alter table public.access_asks drop constraint if exists access_asks_answer_check;
alter table public.access_asks add constraint access_asks_answer_check
  check (answer is null or answer in ('given', 'refused', 'dismissed'));

-- a client given: that person's open requests for it are answered
create or replace function public.access_asks_answer_given() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $f$
begin
  update access_asks set answered_at = now(), answered_by = coalesce(new.given_by, auth.uid()), answer = 'given'
   where firm_id = new.firm_id and user_id = new.user_id and client_id = new.client_id and answered_at is null;
  return null;
end $f$;
drop trigger if exists access_asks_answer_given on public.member_clients;
create trigger access_asks_answer_given after insert or update of taken_at on public.member_clients
  for each row when (new.taken_at is null) execute function public.access_asks_answer_given();

-- an Admin dismisses one open request of their firm
create or replace function public.access_ask_dismiss(p_ask bigint) returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $f$
declare f uuid := public.my_firm(); n integer;
begin
  if f is null or auth.uid() is null or not public.is_firm_admin() then
    raise exception 'admin_only' using errcode = '42501', hint = 'Only an Admin of the firm can do this.';
  end if;
  update access_asks set answered_at = now(), answered_by = auth.uid(), answer = 'dismissed'
   where id = p_ask and firm_id = f and answered_at is null;
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('ok', false, 'error', 'This request was answered already (or is not of your firm).'); end if;
  return jsonb_build_object('ok', true, 'ask', p_ask);
end $f$;

revoke all on function public.access_asks_answer_given() from public, anon, authenticated;
revoke all on function public.access_ask_dismiss(bigint) from public, anon;
grant execute on function public.access_ask_dismiss(bigint) to authenticated, service_role;
comment on function public.access_ask_dismiss(bigint) is 'sub-users: an Admin dismisses an access request (migration 290)';
comment on function public.access_asks_answer_given() is 'sub-users: a given client answers the open access requests (migration 290)';

notify pgrst, 'reload schema';
commit;
