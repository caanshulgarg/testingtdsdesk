-- migration-237-parked-resend-solvable.sql (17-Dec-2026, branch next-bridge-2534-vchno). Written, NOT run: the owner reads it
-- and runs it after his own review. Runs after 234 (its function, helper and tables are checked first).
--
-- Why (the independent review of bridge 2.5.34, 3287e9cbf): 234's tally_post_parked_resend sends an entry Tally set aside
-- in its Import Exceptions once more whenever the bridge said why it gave no voucher number (numberWhy, or its tail on the
-- reply), whatever the reason. For a reason no read of Tally's books settles (the year's numbers jump, 1 to 11 then
-- 132313; a voucher type Tally does not list; a numbering word FinCom does not know; 2.5.31's unsure number patterns, a
-- copy that does not cover the year) the second send goes without a number again and Tally sets aside a SECOND copy.
-- The payroll page already sends again only for words a books read settles (app/src/lib/payrollPost.js SOLVABLE).
--
-- What 237 does: tally_post_parked_resend replaced from 234's text with ONE change: an entry set aside with only
-- voucher-number words is sent again when the bridge is older than 2.5.31 (as before), or when its numberWhy says a read
-- of Tally settles it (the same words as SOLVABLE: not known on this computer yet, Update now, nightly read, change
-- number, has not read yet, has changes the copy). Any other numberWhy: 'held' (234's words), nothing released or sent.
-- Everything else as 234 had it. Never sends more than 234 did: only fewer. The bank page's bankResendKind
-- (src/js/96-bank-sent-heal.js) changes the same way.
-- Add-only in effect: one function replaced from 234's text (its comment names 237); nothing dropped, deleted or truncated,
-- no row changed by the file. One transaction, lock_timeout 10 s; safe to run twice. SECURITY DEFINER with search_path
-- public, pg_temp; grants explicit, as 234's (authenticated). NOTE: running 234's file again after 237 is refused by 234's
-- own name guard (the comment names 237 now), so it never puts the old rule back silently.
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard: 234's function (or 237's, a second run)
do $names$
declare bad text[] := '{}'; h text;
begin
  if to_regprocedure('public.tally_post_parked_resend(uuid, text[])') is null
     or coalesce(obj_description(to_regprocedure('public.tally_post_parked_resend(uuid, text[])'), 'pg_proc'), '')
          not in ('tally post parked resend (migration 234)', 'tally post parked resend (migration 234; sent again only for words a books read settles: migration 237)') then
    bad := bad || 'tally_post_parked_resend is missing or not 234''s'::text;
  end if;
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_post_parked_resend'
               and pg_get_function_identity_arguments(p.oid) <> 'p_job uuid, p_ids text[]') then
    bad := bad || 'another function named tally_post_parked_resend exists'::text;
  end if;
  foreach h in array array['public.my_firm()', 'public.can_write()', 'public.tally_fincom_id(jsonb)', 'public.tally_post_id_match(text, text, text)',
                           'public.tally_post_release_core(uuid, uuid, uuid, text, text)', 'public.tally_post_job_blocked(uuid)',
                           'public.tally_post_job_accepted(uuid, jsonb, jsonb)', 'public.tally_nm(text)', 'public.tally_post_resend_reserved(uuid)',
                           'public.tally_post_cnt234(jsonb, text)'] loop
    if to_regprocedure(h) is null then bad := bad || ('function ' || h || ' is missing'); end if;
  end loop;
  foreach h in array array['public.tally_post_jobs', 'public.tally_post_ids', 'public.tally_vouchers', 'public.tally_companies', 'public.tally_post_parked_sent'] loop
    if to_regclass(h) is null then bad := bad || ('table ' || h || ' is missing'); end if;
  end loop;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 237: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $names$;

-- ---------------------------------------------------------------- 1. tally_post_parked_resend (234's, one rule changed)
create or replace function public.tally_post_parked_resend(p_job uuid, p_ids text[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; v jsonb; x jsonb; pid text; pk text; eid text; fid text; r record; held text;
  out jsonb := '[]'::jsonb; go_f text[] := '{}'; go_e text[] := '{}'; go_p text[] := '{}'; why text; i int; review boolean := false; made0 boolean;
  vmap jsonb; rmap jsonb; lives text[]; reserved text[]; ws text; wm text; wt text; nw text; tailre text; vno boolean; older boolean; bv text; sat text;
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can post this again' using errcode = '42501'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'job', p_job, 'error', 'Nothing to post again.'); end if;
  if array_length(p_ids, 1) > 2000 then return jsonb_build_object('ok', false, 'job', p_job, 'error', 'Too many entries in one go; post fewer at a time.'); end if;
  -- (223's order) enqueue_core's lock for the firm and client first, then the posting's row
  select y.client_id into cl from tally_post_jobs y where y.id = p_job and y.firm_id = f;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  perform pg_advisory_xact_lock(hashtext('tally_post_enqueue'), hashtext(f::text || ':' || coalesce(cl, '')));
  select * into j from tally_post_jobs where id = p_job and firm_id = f for update;
  if not found then raise exception 'this posting is not in your firm (or not found)'; end if;
  if j.status = 'cancelled' then
    return jsonb_build_object('ok', false, 'state', 'cancelled', 'job', p_job, 'error', 'That posting was cancelled, so it is not sent again from here. Nothing was changed.');
  end if;
  if j.status = 'failed' then
    return jsonb_build_object('ok', false, 'state', 'failed', 'job', p_job, 'error', 'That posting did not finish. Use Retry on it on the Post page. Nothing was changed.');
  end if;
  if j.status <> 'done' or coalesce(j.checking, false) or j.stop_reason is not null then
    return jsonb_build_object('ok', false, 'state', 'busy', 'job', p_job, 'error', 'That posting is still being sent or settled; nothing was changed.');
  end if;
  held := tally_post_job_blocked(p_job);
  if held is not null then
    return jsonb_build_object('ok', false, 'state', 'blocked', 'job', p_job, 'error', left('Posting into Tally is not allowed for this posting now: ' || held, 500));
  end if;
  -- the posting read ONCE (the review of 4aaba78a6: no scan of its vouchers for every id asked): its vouchers by FinCom id
  -- and by entry id, its results by entry id, the ids it holds live, the ids reserved for another posting's hand-back; all
  -- keyed as tally_post_id_match compares them (letters and digits only)
  select coalesce(jsonb_object_agg(z.k, z.v), '{}'::jsonb) into vmap
    from (select distinct on (k.k) k.k, y as v from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) with ordinality y0(y, o)
            cross join lateral (values (regexp_replace(coalesce(tally_fincom_id(y), ''), '[^A-Za-z0-9]', '', 'g')), (regexp_replace(coalesce(y->>'id', ''), '[^A-Za-z0-9]', '', 'g'))) k(k)
           where k.k <> '' order by k.k, y0.o) z;
  select coalesce(jsonb_object_agg(z.k, z.y), '{}'::jsonb) into rmap
    from (select distinct on (y->>'id') y->>'id' as k, y from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) y where coalesce(y->>'id', '') <> '') z;
  select coalesce(array_agg(distinct k), '{}') into lives from tally_post_ids y
   cross join lateral (values (regexp_replace(coalesce(y.fincom_id, ''), '[^A-Za-z0-9]', '', 'g')), (regexp_replace(coalesce(y.entry_id, ''), '[^A-Za-z0-9]', '', 'g'))) kk(k)
   where y.job_id = p_job and y.live and kk.k <> '';
  select coalesce(array_agg(rr.fincom_id), '{}') into reserved from tally_post_resend_reserved(f) rr where rr.job_id <> p_job;
  -- 1. every entry decided, nothing changed yet
  for pid in select distinct y from unnest(p_ids) y where coalesce(y, '') <> '' loop
    pk := regexp_replace(pid, '[^A-Za-z0-9]', '', 'g');
    v := case when pk <> '' then vmap->pk end;
    if v is null then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'state', 'notin', 'error', 'That posting does not carry this entry. Nothing was changed.')); continue;
    end if;
    eid := v->>'id'; fid := tally_fincom_id(v);
    if fid = any(go_f) then continue; end if;
    if not (pk = any(lives)) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'notheld', 'error', 'That posting does not hold this entry any more, so there is nothing to release. Nothing was changed.')); continue;
    end if;
    if exists (select 1 from tally_post_ids o where o.firm_id = f and o.fincom_id = fid and o.live and o.job_id <> p_job)
       or fid = any(reserved) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'elsewhere', 'error', 'Another posting holds this entry; it is not sent twice. Nothing was changed.')); continue;
    end if;
    -- the posting's own reply for the entry: Tally made nothing of its request
    x := rmap->eid;
    made0 := x is not null and coalesce(x->>'ok', '') <> 'true' and coalesce(x->>'outcomeUnknown', '') <> 'true' and coalesce(x->>'alreadySent', '') <> 'true'
             and coalesce(x->>'notAnswered', '') <> 'true' and coalesce(x->>'held', '') <> 'true'
             and tally_post_cnt234(x, 'created') = 0 and coalesce(tally_post_cnt234(x, 'altered'), 0) = 0 and coalesce(tally_post_cnt234(x, 'ignored'), 0) = 0
             and (coalesce(tally_post_cnt234(x, 'exceptions'), 0) > 0 or coalesce(tally_post_cnt234(x, 'errors'), 0) > 0)
             and coalesce(x->>'vchId', '') = '';
    -- (review F4, as the page's bankResendKind / payrollPost.js heldKindOf) a missing ledger or master named (does not exist,
    -- referenced master) in Tally's words (lineError, tally_words, message), or a number the bridge gave (numberGiven): Tally
    -- holds that copy in its Import Exceptions and accepting it there books it, so it is never sent again ('held'). With
    -- exceptions counted only no words, or "Voucher No. is missing", goes again (the bridge's number tail read apart)
    -- The second review of 16-Dec-2026 (the page's bankResendKind the same): F1 a number given back (vchNumber, numberGiven
    -- not true: Tally made nothing) is held too; F4 numberGiven as the text 'true', tally_words or lineError as an object (read
    -- as its JSON), and the reply's reason when it has no message; F2 only when EVERY word is the voucher-number kind ("Voucher No.
    -- is missing | Cost Centre 'Q' is not allowed" is held), a master "not found" / "could not find" named too; F5 the
    -- bridge's "could not place the number in the entry" tail read apart; F3 (as payrollPost.js parkedResendOk) set aside
    -- in Import Exceptions goes again only when the bridge said no voucher number could be given (numberWhy, or its tail on
    -- the reply) or the bridge is older than 2.5.31 (third review M2: its version kept, else sent before 2.5.31's commit, 16-Dec-2026 12:38:26 UTC)
    if made0 then
      ws := concat_ws(' | ', case jsonb_typeof(x->'lineError') when 'array' then (select string_agg(e #>> '{}', ' | ') from jsonb_array_elements(x->'lineError') e) when 'string' then x->>'lineError' when 'number' then x->>'lineError' when 'object' then (x->'lineError')::text end,
                             case jsonb_typeof(x->'tally_words') when 'array' then (select string_agg(e #>> '{}', ' | ') from jsonb_array_elements(x->'tally_words') e) when 'string' then x->>'tally_words' when 'number' then x->>'tally_words' when 'object' then (x->'tally_words')::text end);
      tailre := '((Tally numbers .{1,120} by hand; FinCom could not (work out the next number: |place the number in the entry)|FinCom sent no voucher number for ).*)$';
      wm := coalesce(nullif(x->>'message', ''), x->>'reason', '');   -- (F4: the reason when there is no message, as payrollPost.js replyOf)
      nw := coalesce(nullif(btrim(coalesce(x->>'numberWhy', '')), ''), (regexp_match(wm, tailre))[1], '');
      wm := regexp_replace(wm, '\s*' || tailre, '');
      if lower(btrim(coalesce(x->>'numberGiven', ''))) in ('true', '1') or btrim(coalesce(x->>'vchNumber', '')) <> ''
         or concat_ws(' ', ws, wm) ~* 'does\s*not\s*exist|referenced master|not\s*found|could\s*not\s*find' then
        made0 := false;
      elsif coalesce(tally_post_cnt234(x, 'exceptions'), 0) > 0 then
        wt := (regexp_match(wm, 'created \d+ of \d+(?:,\s*[a-z]+\s+\d+)*\s*:?', 'i'))[1];
        if wt is not null then wm := substr(wm, strpos(wm, wt) + length(wt)); end if;
        select coalesce(bool_and(btrim(g) ~* '^voucher\s*(no\.?|number)\s*(is\s*)?missing\s*[.!]*$'), true) into vno
          from regexp_split_to_table(concat_ws(' | ', ws, wm), '\s*(\||;|\n)\s*') g where btrim(g) <> '';
        -- (third review M2) older than 2.5.31, one rule with the bank page and payroll: by the posting bridge's version when
        -- the result keeps it (bridgeVer, stamped by tally-ingest), else sent before 2.5.31's commit (16-Dec-2026
        -- 12:38:26 UTC, commit 565f2c447); never by the parked / numberGiven keys (the ingest's own, not the bridge's)
        bv := btrim(coalesce(x->>'bridgeVer', '')); sat := btrim(coalesce(x->>'sentAt', ''));
        -- (the review that passed) a full ISO time with a zone only; a time Postgres cannot read (a rolled-over date) is not
        -- older, never an error that fails the call
        older := false;
        if bv ~ '^\d{1,4}\.\d{1,4}\.\d{1,6}$' then older := string_to_array(bv, '.')::int[] < array[2, 5, 31];
        elsif sat ~ '^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?(Z|[+-](0\d|1[0-4]):[0-5]\d)$' then
          begin older := sat::timestamptz < timestamptz '2026-12-16 12:38:26+00';
          exception when others then older := false; end;
        end if;
        -- 237: the bridge's words must say a read of Tally's books settles it (payrollPost.js SOLVABLE, the bank page's
        -- bankResendKind the same); words no read settles (an outlier series, a type Tally does not list, a numbering word
        -- FinCom does not know, 2.5.31's unsure patterns) are held: a second send makes a second set-aside copy
        made0 := vno and ((nw <> '' and nw ~* 'not known on this computer yet|update now|nightly read|change number|has not read yet|has changes the copy') or older);
      end if;
      if not made0 then
        out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'held', 'error', 'Tally holds it in its Import Exceptions (a ledger or other master it does not have, a voucher number given, or a reason a voucher number does not settle), so it is not sent again: accepting the copy there books it. Nothing was changed.')); continue;
      end if;
    end if;
    if not made0 then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'notmade0', 'error', 'Tally''s answer for it does not say it made nothing, so FinCom checks Tally''s day for it first. Nothing was changed.')); continue;
    end if;
    select vv.vtype, vv.vno, vv.day into r from tally_vouchers vv join tally_companies t on t.book_id = vv.book_id
     where t.firm_id = f and t.client_id = j.client_id and lower(tally_nm(t.company)) = lower(tally_nm(j.company))
       and vv.fincom_id = fid and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)
     order by vv.day desc, vv.vno limit 1;
    if found then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'there', 'vtype', r.vtype, 'vno', r.vno, 'day', r.day,
        'error', 'FinCom''s copy of Tally has it as a regular entry; nothing was sent.')); continue;
    end if;
    -- (second review F3) one fresh send per entry: set aside again after it, never sent a third time
    if exists (select 1 from tally_post_parked_sent ps where ps.firm_id = f and ps.fincom_id = fid and ps.attempts >= 1) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'again', 'error', 'FinCom sent it once more already, and Tally set it aside in its Import Exceptions again, so it is not sent a third time: look at it in Tally. Nothing was changed.')); continue;
    end if;
    go_f := go_f || fid; go_e := go_e || eid; go_p := go_p || pid;
  end loop;
  if coalesce(array_length(go_f, 1), 0) = 0 then
    return jsonb_build_object('ok', true, 'job', p_job, 'resent', false, 'n', 0, 'items', out);
  end if;
  -- 2. each released (as 223), then the posting handed back once for all of them
  for i in 1 .. array_length(go_f, 1) loop
    why := 'Tally made nothing of it (set aside in its Import Exceptions, or refused; ' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST): posted again';
    perform tally_post_release_core(f, auth.uid(), p_job, go_p[i], why);
    insert into tally_post_parked_sent (firm_id, fincom_id, attempts, job_id, at) values (f, go_f[i], 1, p_job, now())
      on conflict (firm_id, fincom_id) do update set attempts = tally_post_parked_sent.attempts + 1, job_id = excluded.job_id, at = now();
  end loop;
  select * into j from tally_post_jobs where id = p_job;
  review := tally_post_job_accepted(p_job, j.results, j.items) is not null;
  if not review then
    update tally_post_jobs set resend_only = to_jsonb(go_e), status = 'waiting', checking = false, taken_at = null,
           attempts = coalesce(attempts, 0) + 1, updated_at = now(),
           message = left('Tally made nothing of ' || array_length(go_e, 1) || case when array_length(go_e, 1) = 1 then ' entry' else ' entries' end
                          || ' of this posting (set aside in its Import Exceptions, or refused): posted again (those alone)', 500)
     where id = p_job;
  end if;
  -- (the review of 4aaba78a6) the days of a posting sent again are read again once it is done again (3)
  if not review then delete from tally_post_rereads where job_id = p_job; end if;
  for i in 1 .. array_length(go_f, 1) loop
    out := out || jsonb_build_array(jsonb_build_object('id', go_p[i], 'eid', go_e[i], 'state', 'made0', 'released', true, 'resent', not review)
                 || case when review then jsonb_build_object('review', true, 'error', 'Released, but another entry of that posting needs a person first, so it was not sent yet.') else '{}'::jsonb end);
  end loop;
  return jsonb_build_object('ok', true, 'job', p_job, 'resent', not review, 'n', array_length(go_f, 1), 'items', out);
end $function$;

comment on function public.tally_post_parked_resend(uuid, text[]) is 'tally post parked resend (migration 234; sent again only for words a books read settles: migration 237)';
revoke all on function public.tally_post_parked_resend(uuid, text[]) from public, anon, authenticated;
grant execute on function public.tally_post_parked_resend(uuid, text[]) to authenticated;

commit;
