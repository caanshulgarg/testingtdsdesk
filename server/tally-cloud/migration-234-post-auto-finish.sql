-- migration-234-post-auto-finish.sql (16-Dec-2026, branch next-auto-finish). Written, NOT run: the owner reads it and runs
-- it after his own review. Runs after 182, 201, 222, 223 and 227 (their tables and helpers are checked first).
-- Why (the owner, 16-Dec-2026, verbatim): "why do we need it.. this is very hectic..how one remembers.. it should
-- automatically comes.. if any entry is pending, it should automatically come and entry should not be held..it should
-- go", then "payroll entry should not wait for tally update.. both are separate process.. it should go at any cost".
-- Staging: a client's bank statement, 144 lines posted on 15-Dec in one cloud posting, each answered "Tally's reply:
-- created 0 of 1, exceptions 1" (Tally set them aside in its Import Exceptions, "Voucher No. is missing": its Payment and
-- Receipt types are numbered by hand). The bridge counts such an entry accepted (needs review: on its record, never sent
-- again by itself), so every line stayed "Needs review ... settle it on Post to Tally" and Post said "Nothing ready to post:
-- 144 need a check with Tally". A Tally Payroll part with no answer waited for a person to press Update now, then Post.
-- What 234 does (three pieces; no new kind of Tally request, nothing asked of Tally by the database):
--   1. tally_post_parked_resend(p_job, p_ids), for a member who may post (can_write()), under 223's locks and checks (the
--      posting done, not cancelled, failed, still going, checking or blocked): EVERY entry asked is decided by the
--      posting's OWN reply for it: Tally made nothing of its request (created 0 and altered 0 counted, errors or exceptions
--      counted, nothing ignored, an answer: not outcomeUnknown, not alreadySent, not ok) and FinCom's copy has no live
--      regular voucher of it ('there' otherwise); held by this posting ('notheld' otherwise) and by no other posting nor
--      reserved for another's hand-back ('elsewhere'). Anything else: 'notmade0' (the reply does not say Tally made
--      nothing: the day read rules stand), nothing changed. Review F4 (as the page's bankResendKind / heldKindOf): a reply
--      naming a missing master (does not exist, referenced master: lineError, tally_words, message) or with numberGiven is
--      'held' (Tally holds that copy in its Import Exceptions; a second send books it twice); with exceptions counted only
--      no words or "Voucher No. is missing", no number given, goes again. Then, as 223: each released (36b's tally_post_release_core,
--      an owner's release: the posting computer's record lets it go once) and the posting handed back ONCE with
--      resend_only naming them all, unless 36b's guard (tally_post_job_accepted) still holds it. The voucher goes again as
--      stored (no voucher number in it), so bridge 2.5.31 numbers it where it can.
--   2. tally_post_day_again(p_client, p_days), for a member who may post: the posted-day read back of 182/227 (one day of
--      the client's book read again by the bridge, marked "posted" so a bridge of 2.5.23 on reads it once despite its own
--      hold) queued again for those days (at most 31, none after today), at most once in 5 minutes a day. The page asks it
--      5 minutes after a send whose outcome Tally's day must settle (never a whole-year read; no press of Update now).
--   3. tally_post_reread_due() (service role; pg_cron every 5 minutes, 'tally-post-reread-due'): with no page open, each
--      posting done in the last 48 hours at least 5 minutes ago with an entry whose outcome is not settled (needs review,
--      outcome unknown, held, or no result) has its days' read back queued ONCE more (tally_post_rereads keeps which), so
--      Tally's day is read at least 5 minutes after the send (FinCom's settle rule, FRESH_MS) without anyone pressing.
-- The review of 4aaba78a6: the posting read once in 1 (maps, never a scan of its vouchers for each id); every posting the
-- timer looks at noted, settled or not (3); a posting handed back by 1 read again once done again; 2 only for a book of
-- the client's linked Tally company; tally_post_cnt234 (a helper, security invoker) granted to service_role only.
-- The second review (16-Dec-2026): in 1, a number given back (vchNumber) held; every word must be the voucher-number kind; set
-- aside goes again only when the bridge said no number could be given (numberWhy) or is older than 2.5.31; ONE fresh send per
-- entry (tally_post_parked_sent; 'again' after it); counts clamped to an integer's range (tally_post_cnt234).
-- Add-only: two tables (tally_post_rereads, tally_post_parked_sent: row security on, no policy, service_role only), three functions, one cron job;
-- nothing dropped, truncated or replaced. One transaction, lock_timeout 10 s; safe to run twice. SECURITY DEFINER with
-- search_path public, pg_temp; grants explicit (1 and 2: authenticated; 3: service_role).
begin;
set local lock_timeout = '10s';

-- ---------------------------------------------------------------- 0. the guard: what 234 needs, and its names free
do $names$
declare bad text[] := '{}'; h text; x record;
begin
  for x in select * from (values ('tally_post_parked_resend', 'p_job uuid, p_ids text[]', 'tally post parked resend (migration 234)'),
                                 ('tally_post_day_again', 'p_client text, p_days date[]', 'tally post day again (migration 234)'),
                                 ('tally_post_reread_due', '', 'tally post reread due (migration 234)'),
                                 ('tally_post_cnt234', 'p jsonb, k text', 'tally post cnt (migration 234)')) v(n, a, c) loop
    if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.n
                 and (coalesce(obj_description(p.oid, 'pg_proc'), '') <> x.c or pg_get_function_identity_arguments(p.oid) <> x.a)) then
      bad := bad || ('a function named ' || x.n || ' exists that is not 234''s');
    end if;
  end loop;
  foreach h in array array['public.my_firm()', 'public.can_write()', 'public.tally_fincom_id(jsonb)', 'public.tally_post_id_match(text, text, text)',
                           'public.tally_post_release_core(uuid, uuid, uuid, text, text)', 'public.tally_post_job_blocked(uuid)',
                           'public.tally_post_job_accepted(uuid, jsonb, jsonb)', 'public.tally_nm(text)', 'public.tally_post_resend_reserved(uuid)'] loop
    if to_regprocedure(h) is null then bad := bad || ('function ' || h || ' is missing'); end if;
  end loop;
  foreach h in array array['public.tally_post_jobs', 'public.tally_post_ids', 'public.tally_vouchers', 'public.tally_companies', 'public.tally_books', 'public.tally_light_days', 'public.tally_links', 'public.firms'] loop
    if to_regclass(h) is null then bad := bad || ('table ' || h || ' is missing'); end if;
  end loop;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 234: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $names$;

-- ---------------------------------------------------------------- the postings whose days were read again once (3)
create table if not exists public.tally_post_rereads (
  job_id  uuid primary key references public.tally_post_jobs(id) on delete cascade,
  at      timestamptz not null default now(),
  days    int not null default 0 check (days >= 0)
);
alter table public.tally_post_rereads enable row level security;
revoke all on table public.tally_post_rereads from public, anon, authenticated;
grant select, insert, update, delete on table public.tally_post_rereads to service_role;

-- (second review F3) each entry sent again by 1 noted: one fresh send per entry, never a second (attempts >= 1: 'again')
create table if not exists public.tally_post_parked_sent (
  firm_id   uuid not null references public.firms(id) on delete cascade,
  fincom_id text not null,
  attempts  int not null default 0 check (attempts >= 0),
  job_id    uuid references public.tally_post_jobs(id) on delete set null,
  at        timestamptz not null default now(),
  primary key (firm_id, fincom_id)
);
alter table public.tally_post_parked_sent enable row level security;
revoke all on table public.tally_post_parked_sent from public, anon, authenticated;
grant select, insert, update, delete on table public.tally_post_parked_sent to service_role;

-- a count in a reply (a whole number of digits), else null
create or replace function public.tally_post_cnt234(p jsonb, k text) returns integer
language sql immutable security invoker set search_path = public, pg_temp as $function$
  -- (second review F6) clamped to an integer's range: a count too big never stops the function with an error
  select case when jsonb_typeof(p->k) = 'number' then least(greatest((p->>k)::numeric, -2147483648), 2147483647)::int
              when coalesce(p->>k, '') ~ '^\d{1,40}$' then least((p->>k)::numeric, 2147483647)::int end
$function$;
comment on function public.tally_post_cnt234(jsonb, text) is 'tally post cnt (migration 234)';
revoke all on function public.tally_post_cnt234(jsonb, text) from public, anon, authenticated;
grant execute on function public.tally_post_cnt234(jsonb, text) to service_role;

-- ---------------------------------------------------------------- 1. Tally made nothing: released and sent again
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
        made0 := vno and (nw <> '' or older);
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
comment on function public.tally_post_parked_resend(uuid, text[]) is 'tally post parked resend (migration 234)';
revoke all on function public.tally_post_parked_resend(uuid, text[]) from public, anon, authenticated;
grant execute on function public.tally_post_parked_resend(uuid, text[]) to authenticated;

-- ---------------------------------------------------------------- 2. one day of the client's book read again (a page asks)
create or replace function public.tally_post_day_again(p_client text, p_days date[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); today date := (now() at time zone 'Asia/Kolkata')::date; n int := 0; m int; d date; bk uuid;
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can ask this' using errcode = '42501'; end if;
  if p_days is null or coalesce(array_length(p_days, 1), 0) = 0 then return jsonb_build_object('ok', false, 'error', 'Which day?'); end if;
  if array_length(p_days, 1) > 31 then return jsonb_build_object('ok', false, 'error', 'At most 31 days at a time.'); end if;
  for d in select distinct y from unnest(p_days) y where y is not null and y <= today and y > today - 800 order by 1 loop
    -- (182's rule) the book whose year has the day: the latest of the client's books that begins on or before it
    -- (the review of 4aaba78a6) only a book of the Tally company the client is linked to (tally_links, linked: the company
    -- FinCom posts into), never another company a client id once had
    select t.book_id into bk from tally_books t
     where t.firm_id = f and t.client_id = p_client and t.from_date <= d
       and exists (select 1 from tally_links l where l.firm_id = f and l.client_id = p_client and l.state = 'linked'
                     and (l.book_id = t.book_id or lower(tally_nm(l.company_name)) = lower(tally_nm(t.company))))
     order by t.from_date desc, t.book_id limit 1;
    if bk is null then continue; end if;
    insert into tally_light_days (book_id, firm_id, day, why, queued_at)
    values (bk, f, d, 'post', now())
    on conflict (book_id, day) do update set why = 'post', queued_at = now(), handed_at = null
      where tally_light_days.queued_at < now() - interval '5 minutes' or tally_light_days.why <> 'post';
    get diagnostics m = row_count;
    n := n + m;
  end loop;
  return jsonb_build_object('ok', true, 'queued', n);
end $function$;
comment on function public.tally_post_day_again(text, date[]) is 'tally post day again (migration 234)';
revoke all on function public.tally_post_day_again(text, date[]) from public, anon, authenticated;
grant execute on function public.tally_post_day_again(text, date[]) to authenticated;

-- ---------------------------------------------------------------- 3. with no page open: each unsettled posting's days once more
create or replace function public.tally_post_reread_due() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare jb record; b record; ds date[]; today date := (now() at time zone 'Asia/Kolkata')::date; n int := 0; nd int;
begin
  if coalesce(auth.role(), '') <> 'service_role' and current_user not in ('postgres', 'supabase_admin') then
    raise exception 'not allowed' using errcode = '42501'; end if;
  -- (the review of 4aaba78a6) every posting looked at is noted (settled or not), so a done posting is looked at once in its
  -- 48 hours, never again each 5 minutes; only one with an entry not settled has its days read again
  for jb in select j.id, j.firm_id, j.company, j.payload,
                   exists (select 1 from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) v
                            where not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) x
                                               where x->>'id' = v->>'id' and coalesce(x->>'ok', '') = 'true' and coalesce(x->>'needsReview', '') <> 'true')) as open
              from tally_post_jobs j
             where j.status = 'done' and j.updated_at > now() - interval '48 hours' and j.updated_at <= now() - interval '5 minutes'
               and not exists (select 1 from tally_post_rereads rr where rr.job_id = j.id)
             order by j.updated_at limit 200 loop
    nd := 0;
    if jb.open then
      -- (201's read back: the vouchers' own dates, none after today, at most 100)
      ds := array(select y.d from (select distinct to_date(substring(coalesce(v->>'xml', '') from '<DATE>(\d{8})</DATE>'), 'YYYYMMDD') as d
                                     from jsonb_array_elements(coalesce(jb.payload->'vouchers', '[]'::jsonb)) v
                                    where substring(coalesce(v->>'xml', '') from '<DATE>(\d{8})</DATE>') ~ '^(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$') y
                   where y.d <= today order by y.d desc limit 100);
      if coalesce(array_length(ds, 1), 0) > 0 then
        for b in select bk.book_id, bk.firm_id from tally_books bk where bk.firm_id = jb.firm_id and bk.company = jb.company loop
          insert into tally_light_days (book_id, firm_id, day, why, queued_at)
          select b.book_id, b.firm_id, d, 'post', now() from unnest(ds) d
          on conflict (book_id, day) do update set why = 'post', queued_at = now(), handed_at = null;
          nd := nd + coalesce(array_length(ds, 1), 0);
        end loop;
      end if;
      n := n + 1;
    end if;
    insert into tally_post_rereads (job_id, days) values (jb.id, nd) on conflict (job_id) do nothing;
  end loop;
  return jsonb_build_object('ok', true, 'postings', n);
end $function$;
comment on function public.tally_post_reread_due() is 'tally post reread due (migration 234)';
revoke all on function public.tally_post_reread_due() from public, anon, authenticated;
grant execute on function public.tally_post_reread_due() to service_role;

-- the timer: every 5 minutes (pg_cron when here; cron.schedule with the same name replaces it, so safe twice)
do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null then
    raise notice 'migration 234: pg_cron is not here: tally_post_reread_due is not scheduled';
  elsif to_regclass('cron.job') is not null and exists (select 1 from cron.job c where c.jobname = 'tally-post-reread-due' and c.command <> 'select public.tally_post_reread_due()') then
    raise exception 'migration 234: a job named tally-post-reread-due with another command is there. Nothing was changed.';
  else
    perform cron.schedule('tally-post-reread-due', '*/5 * * * *', 'select public.tally_post_reread_due()');
  end if;
end $cron$;

commit;
