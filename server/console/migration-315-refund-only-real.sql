-- Migration 315: refund_charge gives money back only for a real charge (1-Jan-2027, branch next-fix-charge-ref).
-- After 119. refund_charge (119) reversed the last unreversed charge with that code and ref, but when it found none it still
-- posted the refund under a random idempotency key (coalesce(v_charge, gen_random_uuid())): staging's firm f06d2543 had 53
-- unbacked ₹1 refunds (reverses_id null) from failed Vision calls. Now, with no matching unreversed charge, it posts nothing
-- and answers {ok: true, amount: 0, refunded: false, reason: 'no_charge'}. Otherwise the same as 119: same signature,
-- same answer, linked to the charge (reverses_id), idempotent per charge. The gateway now gives each request its own ref
-- (handler.ts), so the refund finds exactly this request's charge.
-- Existing unbacked refunds are NOT touched. Guard: refuses, nothing changed, unless refund_charge's body is 119's
-- (md5 931f9b2b8d27a5a5ce6379dfa620c885, as on staging 1-Jan-2027) or this file's own (safe twice).
-- Grants as on staging 1-Jan-2027: execute service_role only (and the owner). Tested: tests/run_migration315.py.
-- Undo: run migration 119's refund_charge definition again.

begin;
set local lock_timeout = '5s';

do $$ begin
  if to_regprocedure('public.refund_charge(uuid,numeric,text,text,uuid)') is null then
    raise exception 'migration 315 needs refund_charge (migration 119) first';
  end if;
  if (select md5(prosrc) from pg_proc where oid = 'public.refund_charge(uuid,numeric,text,text,uuid)'::regprocedure)
     not in ('931f9b2b8d27a5a5ce6379dfa620c885', 'a63ecf3114e8d83ac0b3541c657110a6') then
    raise exception 'migration 315: refund_charge is not the body migration 119 left; nothing changed';
  end if;
end $$;

create or replace function public.refund_charge(p_firm uuid, p_amount numeric, p_code text, p_ref text, p_user uuid default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_charge bigint; v_post jsonb;
begin
  if coalesce(p_amount, 0) <= 0 then return jsonb_build_object('ok', true, 'amount', 0); end if;
  select id into v_charge from public.wallet_entries
   where firm_id = p_firm and kind = 'charge' and code = p_code and ref = coalesce(p_ref, '') and coalesce(p_ref, '') <> ''
     and not exists (select 1 from public.wallet_entries r where r.reverses_id = wallet_entries.id)
   order by id desc limit 1;
  -- no charge to reverse: nothing is given back
  if v_charge is null then return jsonb_build_object('ok', true, 'amount', 0, 'refunded', false, 'reason', 'no_charge'); end if;
  perform set_config('fincom.ledger_meta', jsonb_build_object('code', p_code, 'note', 'Refund: the provider failed', 'ref', coalesce(p_ref, ''),
                                                              'reverses_id', v_charge, 'category', 'provider_failed')::text, true);
  v_post := public.console_credit_post(p_firm, round(p_amount * 100)::bigint, 'refund',
              'auto:' || p_firm::text || ':' || v_charge::text, 'The provider failed', p_user);
  return jsonb_build_object('ok', true, 'amount', p_amount, 'balance', (v_post ->> 'balance')::numeric);
end $$;

revoke all on function public.refund_charge(uuid, numeric, text, text, uuid) from public, anon, authenticated;
grant execute on function public.refund_charge(uuid, numeric, text, text, uuid) to service_role;

commit;
