-- migration-240 (next-no-exceptions, 18-Dec-2026): every entry of the posting register that did not go in carries WHY as
-- one stable code beside Tally's words: tally_post_register.sub_code. The codes are server/_shared/postreasons.js's (the
-- app's tabs Refused / Held in Import Exceptions / Stuck waiting read the main reason, the cause, the fix and the action
-- from that file by the code); this is the same table of rules in SQL, first match wins, kept in step by
-- tests/run_post_reasons.mjs (the CASE below must equal sqlCase() exactly) and tests/run_post_sub_sql.py (the same corpus
-- through both gives the same codes).
-- Add-only and idempotent: a column (nullable, no default: no rewrite), a pure function, a BEFORE INSERT / UPDATE OF
-- tally_words, state trigger that sets the code, and the code worked out once for the rows not in Tally (about 1,000 on
-- staging). Nothing else of the register changes; its writers (migrations 111, 199, 201, 234) are untouched.
-- Numbered 240 (238 is next-read-gaps' period-fetch file, 239 next-any-computer's); neither touches these names.
begin;
set local lock_timeout = '5s';

-- the guard: the register is there, and no other object already holds these names in another shape
do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.tally_post_register') is null then bad := bad || 'table public.tally_post_register is missing'::text; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'tally_post_register' and column_name = 'sub_code' and data_type <> 'text') then
    bad := bad || 'tally_post_register.sub_code exists with another type'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'fc_post_sub' and pg_get_function_identity_arguments(p.oid) <> 'p_words text, p_state text') then
    bad := bad || 'another function named fc_post_sub exists'::text; end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_register_sub' and pg_get_function_identity_arguments(p.oid) <> '') then
    bad := bad || 'another function named tally_post_register_sub exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 240: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

alter table public.tally_post_register add column if not exists sub_code text;

-- the code of Tally's words (and the row's state): null for an entry in Tally or with no words
create or replace function public.fc_post_sub(p_words text, p_state text default null)
returns text
language sql
immutable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_state in ('posted', 'in_tally', 'confirmed') then null
    when coalesce(btrim(p_words), '') = '' then case when p_state = 'queued' then 'not_sent_yet' else 'no_answer' end
    when p_words ~* '^Held: .{0,250}(being checked|held for checking), not sent again' then 'being_checked'
    when p_words ~* '^(Taken by (the FinCom Bridge that has|the Tally computer|another computer of the firm)|Sent to the Tally computer again|Moved to another computer of the firm|This posting moved to another computer of the firm|Waiting: the computer it moved to carries on)' then 'being_sent'
    when p_words ~* '^No word from the FinCom Bridge on this posting for' then 'no_answer'
    when p_words ~* '^Still waiting after [0-9]+ hours' then 'still_waiting'
    when p_words ~* '^Waiting: (another computer of the firm has .{0,250}(firm''s owner|separate copy)|the computer that started this posting is off)' then 'handover_owner'
    when p_words ~* '^Not posted yet: (another computer of the firm has .{0,250}(not the same set of books|is not the books)|the computer it moved to could not start it)' then 'handover_not_same'
    when p_words ~* '^Waiting( for you)?: (FinCom''s cloud (was slow|kept timing out)|this posting moved to this computer, but)' then 'stopped_part_way'
    when p_words ~* '^Posting into Tally is not allowed for this posting now' then 'posting_blocked'
    when p_words ~* '^Not posted yet: Tally is closed' then 'tally_closed'
    when p_words ~* '^Not sent: .{0,250}(ledgers under Suspense A/c|is a suspense ledger)' then 'suspense_unclear'
    when p_words ~* '^Not sent: Tally has more than one ledger matching' then 'ambiguous_ledger'
    when p_words ~* '^Not sent: Tally doesn.t have ledger .{0,250}not created' then 'ledger_not_created'
    when p_words ~* '^Not sent: Tally already has an entry numbered ' then 'number_taken'
    when p_words ~* 'could not be reached for over|FinCom Bridge (is )?off|bridge (is )?not running' then 'bridge_off'
    when p_words ~* 'Could not set\s*''?SVCurrentCompany|company .{0,60}not open in Tally|is not open in Tally' then 'company_not_open'
    when p_words ~* 'AllowImport|Posting to Tally is switched off' then 'posting_off'
    when p_words ~* '^already sent from this computer' then 'duplicate_guard'
    when p_words ~* 'before .{0,80}books begin|Dated .{0,40} before' then 'before_books'
    when p_words ~* 'closed period|month is locked|locked month' then 'closed_period'
    when p_words ~* 'choose the Tally company|may post to|not the company linked|company''s GUID|another company' then 'company_not_linked'
    when p_words ~* 'does not add up|do not agree|\yDr\y.{0,30}\yCr\y|not balanced|difference in (amount|debit)' then 'unbalanced'
    when p_words ~* 'Voucher\s*No\.?\s*is\s*missing|voucher number is missing' then 'voucher_no_missing'
    when p_words ~* 'Duplicate\s*(Voucher\s*)?(No|Number)|already\s*exists' then 'duplicate_number'
    when p_words ~* 'date.{0,40}(out of|outside|beyond|not within)|out of (the )?(financial )?(period|year)' then 'date_out_of_period'
    when p_words ~* 'voucher type.{0,60}(inactive|not active|disabled|deactivated)' then 'voucher_type_inactive'
    when p_words ~* 'GSTIN|place of supply|GST registration|state name' then 'gst_details'
    when p_words ~* 'ledger\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_ledger'
    when p_words ~* 'cost\s*cent(?:re|er)\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_cost_centre'
    when p_words ~* 'cost category\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_cost_category'
    when p_words ~* 'stock item\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_stock_item'
    when p_words ~* 'godown\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_godown'
    when p_words ~* 'voucher type\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_voucher_type'
    when p_words ~* '\yunit\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_unit'
    when p_words ~* 'employee\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_employee'
    when p_words ~* 'pay head\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_pay_head'
    when p_words ~* '\ygroup\s*[''"‘“]([^\r\n]+?)[''"’”]\s*does\s*not\s*exist' then 'missing_group'
    when p_words ~* 'Tally ignored it' then 'ignored'
    when p_words ~* 'created\s+[1-9][0-9]*\s+of\s+[0-9]+' then 'partial_batch'
    when p_words ~* 'exceptions?\s+[0-9]+\s*\.?$|Tally reported an exception|Import Exceptions list \(its reply does not say why\)' then 'exception_no_reason'
    when p_words ~* 'did not finish this posting after [0-9]+ tries' then 'not_finished'
    else 'tally_said'
  end
$$;
revoke all on function public.fc_post_sub(text, text) from public, anon;
grant execute on function public.fc_post_sub(text, text) to authenticated, service_role;

create or replace function public.tally_post_register_sub()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.sub_code := public.fc_post_sub(new.tally_words, new.state);
  return new;
end
$$;
revoke all on function public.tally_post_register_sub() from public, anon, authenticated;

drop trigger if exists tally_post_register_sub on public.tally_post_register;
create trigger tally_post_register_sub before insert or update of tally_words, state on public.tally_post_register
  for each row execute function public.tally_post_register_sub();

-- the rows not in Tally, once (the rest stay null until their words or state change)
update public.tally_post_register r set sub_code = public.fc_post_sub(r.tally_words, r.state)
 where r.state not in ('posted', 'in_tally', 'confirmed') and r.sub_code is distinct from public.fc_post_sub(r.tally_words, r.state);

-- the column is read like the rest of the register (its SELECT grant to authenticated is the table's, unchanged)
grant select on public.tally_post_register to authenticated;

commit;
