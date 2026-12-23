-- migration-273b-tax-review.sql (23-Dec-2026, branch next-tax-page). Written, NOT run: the owner reads it and runs it after
-- his own review (staging first). Needs migration 271 (tax_changes, tax_change_apply) and, as 271 does, console_admins
-- (118) and is_superadmin() (security migration 2).
-- Why: the Tax law page's "Needs a look" tab. A change the watcher could not fill in by itself waits there with its two
-- readings; the platform owner chooses one (it is then filled in by the SAME path as the watcher's, tax_change_apply) or
-- marks the notice not relevant.
-- What 273b adds (add-only; nothing existing is changed):
--   1. tax_review_allowed() -> boolean: may the person signed in choose or undo (the check tax_change_undo makes)
--   2. tax_review_choose(id, 'a' | 'b'): ONLY a reading that passed every evidence check on its own (its gate, kept by
--      the watcher: complete, quote_in_doc, code_in_quote, number_in_quote, official_host, area_known, sane, date_ok all
--      true), on a change that waits only because the two readings disagreed or only one read found it. The owner's
--      choice never stands in for missing evidence: anything else is refused ("this reading failed the evidence check
--      (...); it cannot be applied"). The reading's value and dates go on the change, which is applied through
--      tax_change_apply; refused there = the change stays in needs_review with the new reason. A scanned or unreadable
--      notice has no reading: it can only be set aside
--   3. tax_review_ignore(id): a change in needs_review is set rejected ("not relevant")
-- Who: the console's owner or a platform admin only. One transaction, lock_timeout 10 s, safe twice; SECURITY DEFINER
-- with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
declare g text;
begin
  if to_regprocedure('public.tax_change_apply(bigint)') is null then
    raise exception 'migration 273b: migration 271 (tax_change_apply) is not here. Nothing was changed.';
  end if;
  foreach g in array array['public.tax_review_allowed()', 'public.tax_review_choose(bigint,text)', 'public.tax_review_ignore(bigint)'] loop
    if to_regprocedure(g) is not null and coalesce(obj_description(to_regprocedure(g), 'pg_proc'), '') not like '%(migration 273b)' then
      raise exception 'migration 273b: % is already there and is not this migration''s. Nothing was changed.', g;
    end if;
  end loop;
end $guard$;

-- the same check as tax_change_undo (migration 271)
create or replace function public.tax_review_allowed() returns boolean
language sql stable security definer set search_path = public, pg_temp as $function$
  select auth.uid() is not null and (coalesce(is_superadmin(), false)
    or exists (select 1 from console_admins a where a.user_id = auth.uid() and a.active and a.role = 'owner'))
$function$;
comment on function public.tax_review_allowed() is 'May this person choose a reading or undo a tax change (migration 273b)';
revoke all on function public.tax_review_allowed() from public, anon;
grant execute on function public.tax_review_allowed() to authenticated;

-- use reading A or B: its value and dates go on the change, then the watcher's own apply
create or replace function public.tax_review_choose(p_id bigint, p_read text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare c tax_changes; r jsonb; failed text; other text;
begin
  if not tax_review_allowed() then
    raise exception 'tax_review_choose: only the console''s owner or a platform admin' using errcode = '42501';
  end if;
  if p_read is null or p_read not in ('a', 'b') then raise exception 'tax_review_choose: choose reading a or b'; end if;
  select * into c from tax_changes where id = p_id for update;
  if not found or c.status <> 'needs_review' then raise exception 'tax_review_choose: only a change that needs a look can be chosen'; end if;
  r := case p_read when 'a' then c.read_a else c.read_b end;
  if r is null or jsonb_typeof(r) <> 'object' or jsonb_typeof(r -> 'new_value') <> 'object'
     or coalesce(r ->> 'effective_from', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'tax_review_choose: reading % is not complete (no value or no start date); it cannot be applied', upper(p_read);
  end if;
  -- every check of the reading's own gate must be true (a check not recorded counts as failed)
  select string_agg(case k when 'complete' then 'incomplete' when 'quote_in_doc' then 'the quote is not in the notice'
           when 'code_in_quote' then 'the quote does not name the code' when 'number_in_quote' then 'the quote does not state the new number'
           when 'official_host' then 'not an official government site' when 'area_known' then 'no rules yet for the area'
           when 'sane' then 'the value is not sane' else 'the date is not certain' end, ', ' order by o)
    into failed
    from unnest(array['complete', 'quote_in_doc', 'code_in_quote', 'number_in_quote', 'official_host', 'area_known', 'sane', 'date_ok']) with ordinality as g(k, o)
   where coalesce(r -> 'gate' -> k, 'false'::jsonb) <> 'true'::jsonb;
  if failed is not null then
    raise exception 'tax_review_choose: this reading failed the evidence check (%); it cannot be applied', failed;
  end if;
  -- the change may wait only because the readings disagreed or one read found it (a reading's own failures are named
  -- "reading A: ..."; the chosen one has none, as checked above)
  select string_agg(p, '; ') into other
    from unnest(string_to_array(coalesce(c.reason, ''), '; ')) as x(p)
   where p <> '' and p !~ '^(the two readings disagreed|only one read found this change|reading [AB]: )';
  if other is not null then
    raise exception 'tax_review_choose: this change waits for another reason (%); it cannot be applied', other;
  end if;
  update tax_changes set
    area = coalesce(nullif(r ->> 'area', ''), area), code = coalesce(nullif(r ->> 'code', ''), code),
    item = coalesce(nullif(r ->> 'item', ''), item), new_value = r -> 'new_value',
    effective_from = (r ->> 'effective_from')::date,
    effective_to = case when coalesce(r ->> 'effective_to', '') ~ '^\d{4}-\d{2}-\d{2}$' then (r ->> 'effective_to')::date end,
    citation = coalesce(nullif(r ->> 'citation', ''), citation),
    status = 'proposed', reason = 'reading ' || upper(p_read) || ' chosen by ' || auth.uid()::text
   where id = p_id;
  return tax_change_apply(p_id);
end $function$;
comment on function public.tax_review_choose(bigint, text) is 'Use reading A or B of a tax change that needs a look (migration 273b)';
revoke all on function public.tax_review_choose(bigint, text) from public, anon, service_role;
grant execute on function public.tax_review_choose(bigint, text) to authenticated;

-- not relevant: the change is set aside
create or replace function public.tax_review_ignore(p_id bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
begin
  if not tax_review_allowed() then
    raise exception 'tax_review_ignore: only the console''s owner or a platform admin' using errcode = '42501';
  end if;
  update tax_changes set status = 'rejected', reason = 'not relevant (marked by ' || auth.uid()::text || ')'
   where id = p_id and status = 'needs_review';
  if not found then raise exception 'tax_review_ignore: only a change that needs a look can be set aside'; end if;
  return jsonb_build_object('ok', true);
end $function$;
comment on function public.tax_review_ignore(bigint) is 'Mark a tax change that needs a look not relevant (migration 273b)';
revoke all on function public.tax_review_ignore(bigint) from public, anon, service_role;
grant execute on function public.tax_review_ignore(bigint) to authenticated;

commit;
