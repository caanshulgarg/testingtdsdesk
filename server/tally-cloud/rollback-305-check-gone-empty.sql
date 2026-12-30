-- rollback-305-check-gone-empty.sql: puts back 222's tally_check_heads (4 arguments; md5 c72a9b39fb12869dbcc47b225d09989d) and
-- drops tally_check_gone_lines. Only over 305's own body (md5 9cb151d6941d8c9327f042c24f8f5a3b). Lines 305 closed stay closed ('stale'),
-- and entries it removed stay removed (a later Day Book or list brings an entry back if Tally still has it).
begin;
set local lock_timeout = '3s';

do $g$
declare m text;
begin
  select md5(prosrc) into m from pg_proc where oid = to_regprocedure('public.tally_check_heads(uuid,date,jsonb,text)');
  if m is distinct from '9cb151d6941d8c9327f042c24f8f5a3b' and m is distinct from 'c72a9b39fb12869dbcc47b225d09989d' then
    raise exception 'rollback 305: tally_check_heads is not 305''s body (md5 %), nothing changed', m;
  end if;
end $g$;

create or replace function public.tally_check_heads(p_book uuid, p_day date, p_heads jsonb, p_via text)
 returns jsonb
 language plpgsql
 security definer
 set search_path = public, pg_temp
as $function$
declare d tally_check_days%rowtype; f uuid; n int; w jsonb; cand jsonb := '[]'::jsonb; g1 jsonb; g1at timestamptz; g text; res jsonb; rem int := 0; done boolean; whole boolean := coalesce(p_via, 'day') <> 'split';
  sn jsonb; locked boolean := false;
begin
  if auth.role() <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into d from tally_check_days where book_id = p_book and day = p_day and done_at is null and upload_at is null for update;
  if not found then return jsonb_build_object('ok', true, 'mine', false); end if;
  if jsonb_typeof(coalesce(p_heads, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_heads) > 100000 then
    return jsonb_build_object('ok', false, 'mine', true, 'error', 'the day''s list is not a list');
  end if;
  f := d.firm_id; n := jsonb_array_length(p_heads);
  sn := d.seen || coalesce((select x.seen from tally_period_days x where x.book_id = p_book and x.day = p_day), '{}'::jsonb);
  w := tally_check_want(p_book, p_heads, sn);
  g1 := d.gone1; g1at := d.gone1_at;
  if whole then
    select coalesce(jsonb_agg(v.guid order by v.guid), '[]'::jsonb) into cand from tally_vouchers v
     where v.book_id = p_book and v.day = p_day and v.deleted_at is null and not coalesce(v.optional, false)
       and not exists (select 1 from jsonb_array_elements(p_heads) x where jsonb_typeof(x) = 'array' and x->>0 = v.guid);
    if jsonb_array_length(cand) > 0 and d.gone1 is not null and d.gone1_at <= now() - interval '60 seconds' then
      for g in select jsonb_array_elements_text(cand) intersect select jsonb_array_elements_text(d.gone1) loop
        if tally_autoday_fresh_post(p_book, g) then continue; end if;     -- 222: never a FinCom posting not settled, or settled under 10 minutes ago (the next list)
        if exists (select 1 from tally_recorder_lines rl where rl.book_id = p_book and rl.object_guid = g and rl.state in ('held', 'fetching')) then continue; end if;     -- 222: never one with a line still being brought
        if n = 0 and not (d.empty_lists >= 2 and d.gone1_at <= now() - interval '10 minutes') then continue; end if;     -- 222: an empty list: only on a third, 10 minutes after the first
        res := tally_ingest_delete(p_book, g, null, false, 'upload check: deleted in Tally');
        if res->>'state' = 'applied' and not coalesce((res->>'already')::boolean, false) then
          rem := rem + 1;
          insert into tally_fetch_log (book_id, firm_id, via, what, guid, day) values (p_book, f, 'check', 'deleted', g, p_day);
        elsif coalesce((res->>'locked')::boolean, false) then locked := true;
        end if;
      end loop;
      select coalesce(jsonb_agg(v.guid order by v.guid), '[]'::jsonb) into cand from tally_vouchers v
       where v.book_id = p_book and v.day = p_day and v.deleted_at is null and not coalesce(v.optional, false)
         and not exists (select 1 from jsonb_array_elements(p_heads) x where jsonb_typeof(x) = 'array' and x->>0 = v.guid);
      g1 := case when jsonb_array_length(cand) > 0 then cand end; g1at := case when jsonb_array_length(cand) > 0 then now() end;
    elsif jsonb_array_length(cand) > 0 then
      g1 := coalesce(d.gone1, cand); g1at := coalesce(d.gone1_at, now());
    else
      g1 := null; g1at := null;
    end if;
  end if;
  done := jsonb_array_length(w) = 0 and g1 is null and not locked;
  update tally_check_days set heads = p_heads, tally_n = n, via = case when whole then 'day' else 'split' end, listed_at = now(), lists = lists + 1, gone1 = g1, gone1_at = g1at,
         removed = removed + rem, done_at = case when done then now() end,
         same = case when done then added + updated + removed + rem = 0 end,
         upload_at = case when locked then now() end,     -- 222: an unfinished day is never given up to an upload: it waits and is read again by itself
         upload_words = case when locked then 'FinCom could not correct ' || to_char(p_day, 'DD-Mon-YYYY') || ': its month is locked in FinCom. Unlock the month, and FinCom reads the day again.' end,     -- 222
         tries = tries + case when not done and not locked and lists + 1 >= 6 then 1 else 0 end,     -- 222
         next_at = case when not done and not locked and lists + 1 >= 6 then now() + tally_autoday_backoff(tries + 1) else next_at end,     -- 222
         last_why = case when not done and not locked and lists + 1 >= 6 then 'unfinished' else last_why end,     -- 222
         empty_lists = case when not whole then empty_lists when n = 0 then empty_lists + 1 else 0 end     -- 222
   where book_id = p_book and day = p_day;
  return jsonb_build_object('ok', true, 'mine', true, 'n', n, 'want', w, 'done', done, 'removed', rem);
end $function$;
revoke all on function public.tally_check_heads(uuid, date, jsonb, text) from public;
revoke execute on function public.tally_check_heads(uuid, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.tally_check_heads(uuid, date, jsonb, text) to postgres, service_role;

drop function if exists public.tally_check_gone_lines(uuid, date, text);

commit;
