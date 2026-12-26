-- Migration 285 (26-Dec-2026, branch next-bank-held-release; written, NOT run: the owner reads it and runs it). AFTER 111,
-- 174 and 183.
-- Why (the review of 59c8701ed / 721f3bbaa): Check with Tally holds a Ready bank line it cannot prove gone (bankCheckKeep,
-- src/js/96-bank-sent-heal.js: FinCom's posting register has it in Tally, or it carries Tally's receipt and the read was not
-- proof), and nothing let a person move it. The page now offers "Not in Tally – release" on such a line, for an OWNER only,
-- with a reason, after looking in Tally. 183's tally_post_owner_release lets any member who may post (staff too) release, so
-- the bank release has its own function, written the same way:
--   tally_post_bank_release(p_job, p_id, p_why): an owner of the firm (members.role = 'owner', active, as 243); a reason
--   required; never while a posting of that line is waiting, taken or running (this posting, or any other posting holding
--   its id live), nor while its register record is queued or sent; not a bill or a sales invoice (their own releases);
--   released through tally_post_release_core (55) with the person and the reason, so tally_post_marks' trigger (111) puts
--   the register record to released with the owner's name. The words say "If it is in Tally, it will be posted twice."
-- ADD-ONLY: one new function, its grants and a comment. No table, no row written by the file, no function replaced. Guarded:
-- runs after 55/111/183 (their functions present), and never over a function of that name that is not this file's (its
-- comment). One transaction, lock_timeout 10 s, safe twice.
-- Tested on a throwaway stand: tests/run_migration285.py (RED_WITHOUT_285=1 fails).
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regprocedure('public.tally_post_release_core(uuid,uuid,uuid,text,text)') is null or to_regprocedure('public.my_firm()') is null
     or to_regprocedure('public.tally_post_id_match(text,text,text)') is null or to_regclass('public.tally_post_register') is null
     or to_regprocedure('public.tally_post_owner_release(uuid,text,text)') is null then
    raise exception 'migration 285 runs after 55, 111 and 183. Nothing was changed';
  end if;
  if to_regprocedure('public.tally_post_bank_release(uuid,text,text)') is not null
     and coalesce(obj_description(to_regprocedure('public.tally_post_bank_release(uuid,text,text)'), 'pg_proc'), '') <> 'tally post bank release, owner only (migration 285)' then
    raise exception 'migration 285: a tally_post_bank_release that is not this file''s is there. Nothing was changed';
  end if;
end $guard$;

create or replace function public.tally_post_bank_release(p_job uuid, p_id text, p_why text)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare f uuid := my_firm(); why text := left(btrim(coalesce(p_why, '')), 400); j tally_post_jobs%rowtype; g tally_post_register%rowtype;
        k text := regexp_replace(coalesce(p_id, ''), '[^A-Za-z0-9]', '', 'g');
begin
  if f is null or not exists (select 1 from members m where m.user_id = auth.uid() and m.firm_id = f and m.role = 'owner' and coalesce(m.active, true)) then
    raise exception 'only an owner of the firm can release a bank line held for a check in Tally' using errcode = '42501'; end if;
  if why = '' then raise exception 'say where you looked in Tally (kept with your name and the time)'; end if;
  if k = '' then raise exception 'which line? give its id'; end if;
  select * into j from tally_post_jobs where id = p_job and firm_id = f for update;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  select * into g from tally_post_register r where r.firm_id = f
     and (r.entry_id = p_id or r.fincom_id = p_id or regexp_replace(r.fincom_id, '[^A-Za-z0-9]', '', 'g') = k or regexp_replace(coalesce(r.entry_id, ''), '[^A-Za-z0-9]', '', 'g') = k)
   order by (r.entry_id = p_id) desc, r.changed_at desc limit 1;
  if found and g.kind in ('bill', 'sales') then raise exception 'this is not a bank line'; end if;
  if j.status in ('waiting', 'taken', 'running') or (found and g.state in ('queued', 'sent'))
     or exists (select 1 from tally_post_ids i join tally_post_jobs x on x.id = i.job_id
                 where i.firm_id = f and i.live and x.status in ('waiting', 'taken', 'running') and tally_post_id_match(i.fincom_id, i.entry_id, p_id)) then
    return jsonb_build_object('ok', false, 'error', 'A posting of this line is queued or being sent to Tally; wait for it to finish, then look again.');
  end if;
  return tally_post_release_core(f, auth.uid(), p_job, p_id, left('Bank line held for a check in Tally, released by an owner: not in Tally (' || why || '). If it is in Tally, it will be posted twice.', 500))
         || jsonb_build_object('owner', true, 'bank', true);
end $function$;
revoke all on function public.tally_post_bank_release(uuid, text, text) from public, anon;
grant execute on function public.tally_post_bank_release(uuid, text, text) to authenticated;
comment on function public.tally_post_bank_release(uuid, text, text) is 'tally post bank release, owner only (migration 285)';

commit;
