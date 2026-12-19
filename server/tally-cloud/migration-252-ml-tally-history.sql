-- migration-252 (next-ml-history, 19-Dec-2026). Written, NOT run: the owner reads it and runs it after his own review
-- (staging first, after 246 and 249). Numbered 252: 250 and 251 are taken.
-- Why: the nightly job (249, server/ml-nightly/train.py) learns only from ml_examples, which is empty until people work
-- bank lines in FinCom; meanwhile each client's own past bank entries are already read from Tally (tally_vouchers,
-- tally_lines). These are labelled examples too: a bank line and the ledger it was booked to.
-- What 252 does (add-only; nothing existing is changed):
--   1. ml_tally_history_rows(firm, client): one row per bank line of the client's own Tally books (book -> client and
--      firm), in the shape train.py reads from ml_training_rows (features, label, event 'tally_history', decided_at,
--      item_ref). A bank line is a voucher line on a ledger under Bank Accounts / Bank OD A/c (Bank OCC A/c); its label is
--      the largest line on the other side (debit vs credit) of the same voucher. Never: a cancelled, optional or deleted
--      voucher, one FinCom posted (source or origin 'fincom', or a fincom_id), a label that is Suspense (by name or group
--      chain) or a ledger gone from Tally (deleted_at). tally_lines.amount: positive is credit, so a bank credit is 'out'.
--   2. ml_tally_history_clients(): the (firm, client) pairs with a Tally book, so a client with no FinCom decision yet
--      is still trained.
-- Both for ml_worker and service_role only. One transaction, lock_timeout 5 s. SECURITY DEFINER with search_path public,
-- pg_temp. A function of the same name not made by this migration stops it: nothing is changed.
begin;
set local lock_timeout = '5s';

do $guard$
declare bad text[] := '{}'; t text; p record;
begin
  if to_regclass('public.ml_training_rows') is null then bad := bad || 'view public.ml_training_rows is missing (run migration 246 first)'::text; end if;
  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then bad := bad || 'role ml_worker is missing (run migration 249 first)'::text; end if;
  foreach t in array array['tally_books','tally_vouchers','tally_lines','tally_ledgers','clients'] loop
    if to_regclass('public.' || t) is null then bad := bad || ('table public.' || t || ' is missing'); end if;
  end loop;
  -- both are new: replace only this migration's own (an earlier reading of this file, by its comment); another of the
  -- same name stops it (no md5 to match: nothing earlier defines them)
  for p in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('ml_tally_history_rows', 'ml_tally_history_clients') loop
    if p.c not like '%(migration 252)' then
      bad := bad || ('another function named ' || p.proname || ' exists');
    end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 252: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- 1. a client's past Tally bank entries, as labelled examples (the columns read_client takes from ml_training_rows)
create or replace function public.ml_tally_history_rows(p_firm uuid, p_client text)
returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text)
language sql stable security definer set search_path = public, pg_temp as $function$
  with bk as (select b.book_id from tally_books b join clients c on c.id = b.client_id and c.firm_id = b.firm_id
               where b.firm_id = p_firm and b.client_id = p_client and not coalesce(c.deleted, false)),
  v as (select v.book_id, v.guid, v.day, v.vtype, v.party, v.narration from tally_vouchers v join bk using (book_id)
         where v.firm_id = p_firm and not coalesce(v.cancelled, false) and not coalesce(v.optional, false) and v.deleted_at is null
           and coalesce(v.source, '') <> 'fincom' and coalesce(v.origin, '') <> 'fincom' and v.fincom_id is null),
  ln as (select l.book_id, l.guid, l.ledger, sum(l.amount) as amt from tally_lines l join v using (book_id, guid)
          where l.firm_id = p_firm group by 1, 2, 3),
  bank as (select ln.* from ln join tally_ledgers g on g.book_id = ln.book_id and g.name = ln.ledger
            where ln.amt <> 0 and (g.parent in ('Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c')
                                   or g.chain && array['Bank Accounts', 'Bank OD A/c', 'Bank OCC A/c'])),
  -- the contra: the largest line on the other side (picked before the filters, so a Suspense contra drops the line)
  pick as (select distinct on (b.book_id, b.guid, b.ledger) b.book_id, b.guid, b.ledger as bank, b.amt, o.ledger as label
             from bank b join ln o on o.book_id = b.book_id and o.guid = b.guid and o.ledger <> b.ledger and sign(o.amt) = -sign(b.amt)
            order by b.book_id, b.guid, b.ledger, abs(o.amt) desc, o.ledger)
  select jsonb_build_object('narr', left(coalesce(v.narration, ''), 160), 'amt', abs(p.amt), 'dir', case when p.amt > 0 then 'out' else 'in' end,
           'date', v.day::text, 'vtype', coalesce(v.vtype, ''), 'party', coalesce(v.party, ''), 'mode', '', 'key', '', 'upi', '', 'name', ''),
         p.label, 'tally_history'::text, v.day::timestamptz, 'tally:' || p.book_id || ':' || p.guid || ':' || p.bank
    from pick p join v using (book_id, guid)
    join tally_ledgers g on g.book_id = p.book_id and g.name = p.label and g.deleted_at is null
   where p.label !~* 'suspense' and coalesce(g.parent, '') !~* 'suspense' and not coalesce(array_to_string(g.chain, '|') ~* 'suspense', false)
$function$;
comment on function public.ml_tally_history_rows(uuid, text) is 'a client''s past Tally bank entries as labelled examples (migration 252)';

-- 2. the clients with a Tally book
create or replace function public.ml_tally_history_clients()
returns table (firm_id uuid, client_id text)
language sql stable security definer set search_path = public, pg_temp as $function$
  select distinct b.firm_id, b.client_id from tally_books b join clients c on c.id = b.client_id and c.firm_id = b.firm_id
   where b.client_id is not null and not coalesce(c.deleted, false)
$function$;
comment on function public.ml_tally_history_clients() is 'clients with a Tally book, for the nightly job (migration 252)';

-- grants: the worker and service_role only
revoke all on function public.ml_tally_history_rows(uuid, text), public.ml_tally_history_clients() from public, anon, authenticated;
grant execute on function public.ml_tally_history_rows(uuid, text), public.ml_tally_history_clients() to ml_worker;
do $svc$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ml_tally_history_rows(uuid, text), public.ml_tally_history_clients() to service_role;
  end if;
end $svc$;

commit;
