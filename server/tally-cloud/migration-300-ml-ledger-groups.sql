-- migration-300 (next-ml-next-1229, 30-Dec-2026). The nightly learning job (server/ml-nightly/train.py) reads two more
-- things about a client, both its own only:
--   1. ml_client_ledger_groups(firm, client): each live ledger of the client's Tally books with its Tally parent group, the
--      groups above it ('|'-joined: parent | chain | primary group) and its primary group alone ('' when Tally's chain was
--      not read), as ml_client_heads (257) reads them. The job finds
--      the client's bank, bank OD / OCC and cash ledgers by Tally's reserved groups (Bank Accounts, Bank OD A/c, Bank OCC
--      A/c, Cash-in-Hand) instead of by their names, so a books match never names one of them, and so a transfer between
--      the client's own accounts (a contra) can be suggested as the other account.
--   2. ml_client_bank_accounts(firm, client): the client's bank accounts as FinCom keeps them (clients.data.bankAccounts:
--      id, the Tally ledger confirmed for it, the account's last 4 digits), so the job knows which account each bank line
--      is on (a line's item_ref starts with its account's id) and which other account's number a narration names.
-- Nothing else changes (ml_client_heads is left as it is: the job running before this keeps working; without 300 the job
-- falls back to the ledgers' names, as before). Add-only and idempotent: one transaction, lock_timeout 3 s.
-- SECURITY DEFINER with search_path public, pg_temp; execute for ml_worker (and service_role) only, never anon or the
-- signed-in. Guards: 257 run (ml_client_heads, role ml_worker); either function, if there, must be this migration's
-- (md5 of its source): another stops it, nothing changed.
begin;
set local lock_timeout = '3s';

do $guard$
declare bad text[] := '{}'; t text; f record;
begin
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then bad := bad || 'role ml_worker is missing (run migration 249 first)'::text; end if;
  if to_regprocedure('public.ml_client_heads(uuid,text)') is null then bad := bad || 'function ml_client_heads is missing (run migration 257 first)'::text; end if;
  foreach t in array array['tally_books','tally_ledgers','clients'] loop
    if to_regclass('public.' || t) is null then bad := bad || ('table public.' || t || ' is missing'); end if;
  end loop;
  foreach t in array array['name','parent','chain','primary_group','deleted_at','merged_into'] loop
    if to_regclass('public.tally_ledgers') is not null and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_ledgers' and column_name = t) then
      bad := bad || ('column tally_ledgers.' || t || ' is missing'); end if;
  end loop;
  for f in select x.proname, md5(x.prosrc) m from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('ml_client_ledger_groups', 'ml_client_bank_accounts') loop
    if f.m not in ('7cf196bcd01eb782888e4668a2fda822', 'ae742f64114a58d4615a38c31e92e9ec') then
      bad := bad || ('another function named ' || f.proname || ' exists'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 300: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create or replace function public.ml_client_ledger_groups(p_firm uuid, p_client text)
returns table (ledger text, parent text, groups text, primary_group text) language sql stable security definer set search_path = public, pg_temp as $function$
  select distinct on (g.name) g.name, coalesce(g.parent, ''),
         coalesce(array_to_string(array_remove(array[g.parent] || coalesce(g.chain, '{}') || array[g.primary_group], null), '|'), ''), coalesce(g.primary_group, '')
    from tally_books b
    join clients c on c.id = b.client_id and c.firm_id = b.firm_id and not coalesce(c.deleted, false)
    join tally_ledgers g on g.book_id = b.book_id and g.firm_id = p_firm
   where b.firm_id = p_firm and b.client_id = p_client and g.deleted_at is null and coalesce(g.merged_into, '') = ''
   order by g.name, b.from_date desc nulls last
$function$;
comment on function public.ml_client_ledger_groups(uuid, text) is 'a client''s live ledgers with their Tally parent and the groups above it, for the nightly job (migration 300)';

create or replace function public.ml_client_bank_accounts(p_firm uuid, p_client text)
returns table (account_id text, ledger text, last4 text) language sql stable security definer set search_path = public, pg_temp as $function$
  select a->>'id', coalesce(a->>'ledger', ''), coalesce(a->>'last4', '')
    from clients c, jsonb_array_elements(case when jsonb_typeof(c.data -> 'bankAccounts') = 'array' then c.data -> 'bankAccounts' else '[]'::jsonb end) a
   where c.firm_id = p_firm and c.id = p_client and not coalesce(c.deleted, false) and jsonb_typeof(a) = 'object' and coalesce(a->>'id', '') <> ''
$function$;
comment on function public.ml_client_bank_accounts(uuid, text) is 'a client''s bank accounts (id, Tally ledger, last 4 digits), for the nightly job (migration 300)';

revoke all on function public.ml_client_ledger_groups(uuid, text), public.ml_client_bank_accounts(uuid, text) from public, anon, authenticated;
grant execute on function public.ml_client_ledger_groups(uuid, text), public.ml_client_bank_accounts(uuid, text) to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ml_client_ledger_groups(uuid, text), public.ml_client_bank_accounts(uuid, text) to service_role;
  end if;
end $svc$;

commit;
