-- migration-251-post-to-books.sql (19-Dec-2026, branch next-post-to-books). Written, NOT run: the owner reads it and runs it
-- after his own review. Runs after 250 (every function it writes again is checked against the text staging runs first).
--
-- Why (the owner's decision, 19-Dec-2026): an entry FinCom posts to Tally goes into FinCom's own books (tally_vouchers and
-- its lines, so reports, GST / TDS, ledgers and balances show it) as soon as Tally accepts it, not only once the bridge
-- reads the day back (staging, last 7 days: 1,097 entries accepted, 329 read back; about 100 minutes on average).
--
-- The rule (review of 3c96cbee2, B3): FinCom's row (source 'fincom') lives ONLY until the first COMPLETE read of its day
-- that finishes after its acceptance (a Day Book day read, a period fetch of the day, a whole-day check). That read retires
-- it, in the same transaction, whatever it found: from then on Tally's data alone is the truth for that day. Tally has the
-- entry (tagged or not): it is counted once. Tally does not: 247's "not in Tally" rules apply, and no check of Tally's read
-- ever takes FinCom's row for Tally's (4 below), so a retired row is never "deleted in Tally".
--
-- What 251 does:
--   1. tally_post_books_put(firm, book, items)   service role, one call per book (tally-ingest, after posts_update stamps
--      Tally's acceptances: the entries read from the POSTED XML with parse.js, exactly as a Day Book is read). One lock,
--      each entry in its own savepoint (one that fails is reported, the others go on), each day's totals rebuilt once.
--      Each written through the one entry path (tally_ingest_entries: header, lines, bills, GST / TDS details) as source
--      'fincom', origin 'fincom', with its FinCom id, under Tally's GUID when the reply gave one, else 'fincom:<id>'. ONLY
--      for an entry Tally accepted that nobody released, withdrew or undid; never when its day was read completely after
--      the acceptance (the read is the truth), in a locked month, in a month a GST return was filed for (gst_returns, status
--      ok, the company's GSTIN: the month or its quarter's last month), over a row Tally's read wrote, over a live FinCom
--      row, nor back over one taken out after the acceptance; one a delete already received takes out again is not
--      reported as written.
--   2. Retired (deleted_at, as a read takes an entry out; kept, never removed; never in a locked month):
--        tally_vouchers_post_books   a Tally row carrying the FinCom id (another GUID), the moment it is written; the same
--                                    GUID: the row itself turns Tally's (source 'tally')
--        tally_lines_post_books      a Tally row WITHOUT the tag (an edited narration) written after the acceptance whose
--                                    day, voucher type, number (when both have one), total and ledgers are exactly the
--                                    FinCom row's, one to one; anything less certain is left to the day's complete read
--        tally_ingest_day            its complete read marks every entry of the day it lacks, FinCom's row too (as is)
--        tally_post_books_read_done  a period fetch (tally_period_days) or a whole-day check (tally_check_days) of the day
--                                    done (or, done already, its list taken again), its list taken after the acceptance.
--                                    A day whose FinCom row is over an hour old is overdue (tally_post_books_due): 238's
--                                    fetch reads it again (with 238's back-off, never in a locked month) and 250's status
--                                    counts it unread, so even an edited Tally row the exact match cannot pair is settled
--        tally_post_ids_books_out    an id released, withdrawn or undone (unless another live acceptance of it keeps it)
--        tally_post_books_cap        the hard cap: 24 hours after the acceptance, whatever else happened (pg_cron, every 30
--                                    minutes, the job 'tally-post-books-cap'); never in a locked month nor a GST-filed month
--   3. The checks that ask "what has Tally's read told us" (in the database, tally-ingest and the browser) leave the
--      'fincom' rows out, so each answers exactly as before 251 (each the staging text, every changed line marked "251"):
--        tally_unread_status, tally_period_next_paced (238's count)   a day holding only FinCom's row is still unread
--        tally_recorder_gap_check (182)        a posted entry not read back still counts as not read back
--        tally_post_copy_resend, _copy_resend_many, _person_resend, _parked_resend   never "there" / "deleted" by it
--        tally_post_register_dup_verdicts (247)   never 'in_tally' or 'deleted' by it
--        tally_post_register_settle_book (111)    never "in the Day Book" by it
--        tally_post_recheck_step (202)            never matched against it
--      The rest include it as an entry of the books: the voucher-number reservations (245), the day cache and every
--      report, GST and TDS reader, the self-check's totals. A function this cloud does not have is skipped.
-- Add-only: nine functions, five triggers and one pg_cron job added; ten functions replaced (same signatures, same grants); no column, no
-- row of the file's own; no new Tally request, no bridge change. One transaction, lock_timeout 10 s; safe to run twice.
-- SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
declare bad text[] := '{}'; c text; r record;
begin
  foreach c in array array['tally_vouchers.source', 'tally_vouchers.origin', 'tally_vouchers.fincom_id', 'tally_vouchers.deleted_at', 'tally_vouchers.alter_id',
                           'tally_post_ids.accepted_at', 'tally_post_ids.released_at', 'tally_post_ids.withdrawn_at', 'tally_post_ids.undone_at',
                           'tally_post_jobs.company', 'tally_companies.book_id', 'tally_days.at', 'tally_days.n', 'tally_voucher_versions.seen_at'] loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = split_part(c, '.', 1) and column_name = split_part(c, '.', 2)) then
      bad := bad || ('column ' || c);
    end if;
  end loop;
  foreach c in array array['tally_ingest_entries(uuid,jsonb,jsonb,boolean,boolean)', 'tally_month_locked(uuid,date[])', 'tally_ledger_day_rebuild(uuid,date[])', 'tally_d8(text)'] loop
    if to_regprocedure('public.' || c) is null then bad := bad || ('function ' || c); end if;
  end loop;
  -- the functions 251 writes again: the text staging runs (md5 of its source), or 251's own (its comment)
  for r in select * from (values
      ('tally_unread_status(uuid)', '1df08e4021efb5c1204af4e4ccf1fe35'),
      ('tally_period_next_paced(uuid,integer,boolean)', 'aa555b16c52cd294958debdd9b0a14c6'),
      ('tally_recorder_gap_check(uuid,uuid,bigint,timestamp with time zone)', '4b6ed08aac4e0c7ac3ff5791f499f885'),
      ('tally_post_copy_resend(uuid,text)', '46dff98a81fdbd86d4dc6cae8a00e053'),
      ('tally_post_copy_resend_many(uuid,text[])', '8af7b46e9e5dd202b5a06692778bfd14'),
      ('tally_post_person_resend(uuid,text,boolean)', 'f304a7ecd7914817beca4b1ae476de9f'),
      ('tally_post_parked_resend(uuid,text[])', 'c201ceed393f7c920712c453beee3b18'),
      ('tally_post_register_dup_verdicts(uuid,text)', 'ae5bb6dbd24738c2dd288e1bbf348aa5'),
      ('tally_post_register_settle_book(uuid)', '24dcf89f950abe1989d47342897a1558'),
      ('tally_post_recheck_step(uuid,text)', '50725292a930d14ea74a1c1d2fa9b5a1')) v(sig, md) loop
    if to_regprocedure('public.' || r.sig) is not null and not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.' || r.sig)
        and (md5(p.prosrc) = r.md or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 251)')) then
      bad := bad || ('function ' || r.sig || ' is not the text staging runs');
    end if;
  end loop;
  for r in select * from (values ('tally_vouchers_post_books', 'tally_vouchers'), ('tally_lines_post_books', 'tally_lines'), ('tally_post_ids_books_out', 'tally_post_ids'),
                                 ('tally_period_days_books_done', 'tally_period_days'), ('tally_check_days_books_done', 'tally_check_days')) v(tg, tb) loop
    if to_regclass('public.' || r.tb) is not null and exists (select 1 from pg_trigger g join pg_proc p on p.oid = g.tgfoid where g.tgname = r.tg and g.tgrelid = to_regclass('public.' || r.tb)
                                                               and coalesce(obj_description(p.oid, 'pg_proc'), '') not like '%(migration 251)') then
      bad := bad || ('a trigger ' || r.tg || ' that is not 251''s');
    end if;
  end loop;
  if cardinality(bad) > 0 then raise exception 'migration 251: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- ---------------------------------------------------------------- the pieces
-- the time Tally accepted this FinCom id for this book (its live acceptance: not released, withdrawn or undone), or null
create or replace function public.tally_post_books_acc(p_firm uuid, p_book uuid, p_fid text) returns timestamptz
language sql stable security definer set search_path = public, pg_temp as $function$
  select max(i.accepted_at) from tally_post_ids i join tally_post_jobs j on j.id = i.job_id
    join tally_companies c on c.firm_id = j.firm_id and c.company = j.company and c.book_id = p_book
   where i.firm_id = p_firm and j.firm_id = p_firm and i.fincom_id = p_fid and i.accepted_at is not null
     and i.released_at is null and i.withdrawn_at is null and i.undone_at is null
$function$;
comment on function public.tally_post_books_acc(uuid, uuid, text) is 'an accepted entry''s acceptance (migration 251)';
revoke all on function public.tally_post_books_acc(uuid, uuid, text) from public, anon, authenticated, service_role;

-- was the day read COMPLETELY after p_at? A Day Book stored after it whose count the copy holds (never a short read), a
-- period fetch or a whole-day check done whose list was taken after it
create or replace function public.tally_post_books_read_after(p_book uuid, p_day date, p_at timestamptz) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare hit boolean := false;
begin
  select true into hit from tally_days t where t.book_id = p_book and t.day = p_day and t.at > p_at and coalesce(t.n, -1) >= 0
     and t.n = (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = p_day and v.deleted_at is null and v.source <> 'fincom');
  if coalesce(hit, false) then return true; end if;
  if to_regclass('public.tally_period_days') is not null then
    execute 'select exists (select 1 from tally_period_days d where d.book_id = $1 and d.day = $2 and d.done_at > $3 and d.counted_at > $3)' into hit using p_book, p_day, p_at;
    if hit then return true; end if;
  end if;
  if to_regclass('public.tally_check_days') is not null then
    execute 'select exists (select 1 from tally_check_days d where d.book_id = $1 and d.day = $2 and d.done_at > $3 and d.listed_at > $3)' into hit using p_book, p_day, p_at;
    if hit then return true; end if;
  end if;
  return false;
end $function$;
comment on function public.tally_post_books_read_after(uuid, date, timestamptz) is 'a complete read of the day after a time (migration 251)';
revoke all on function public.tally_post_books_read_after(uuid, date, timestamptz) from public, anon, authenticated, service_role;

-- FinCom's live rows of these GUIDs retired as a read takes an entry out (never in a locked month); their days rebuilt
create or replace function public.tally_post_books_retire(p_book uuid, p_guids text[]) returns integer
language plpgsql security definer set search_path = public, pg_temp as $function$
declare days date[]; n int;
begin
  if coalesce(cardinality(p_guids), 0) = 0 then return 0; end if;
  with u as (update tally_vouchers v set deleted_at = now()
              where v.book_id = p_book and v.guid = any(p_guids) and v.source = 'fincom' and v.deleted_at is null and tally_month_locked(p_book, array[v.day]) is null
              returning v.day)
  select array_agg(distinct u.day), count(*) into days, n from u;
  if coalesce(cardinality(days), 0) > 0 then perform tally_ledger_day_rebuild(p_book, days); end if;
  return coalesce(n, 0);
end $function$;
comment on function public.tally_post_books_retire(uuid, text[]) is 'FinCom''s rows retired (migration 251)';
revoke all on function public.tally_post_books_retire(uuid, text[]) from public, anon, authenticated, service_role;

-- a day holding a live FinCom row Tally accepted over an hour ago (never a locked month's day): its read-back is overdue,
-- so 238's period fetch reads the day again and 250's status counts it unread (review of 8ea59661: an edited Tally row the
-- exact match cannot pair comes only through the recorder; nothing else would ever read the day whole)
create or replace function public.tally_post_books_due(p_book uuid, p_day date) returns boolean
language sql stable security definer set search_path = public, pg_temp as $function$
  select tally_month_locked(p_book, array[p_day]) is null and exists (
    select 1 from tally_vouchers f where f.book_id = p_book and f.day = p_day and f.source = 'fincom' and f.deleted_at is null
       and coalesce((select max(i.accepted_at) from tally_post_ids i where i.firm_id = f.firm_id and i.fincom_id = f.fincom_id and i.accepted_at is not null),
                    'infinity'::timestamptz) < now() - interval '1 hour')
$function$;
comment on function public.tally_post_books_due(uuid, date) is 'an accepted entry''s day overdue for a read (migration 251)';
revoke all on function public.tally_post_books_due(uuid, date) from public, anon, authenticated, service_role;

-- a month a GST return was filed for (gst_returns, status ok, the company's GSTIN or the entry's: the month, or its
-- quarter's last month): never changed by 251 (the put and the hard cap use this one rule)
create or replace function public.tally_post_books_filed(p_firm uuid, p_book uuid, p_day date, p_cmp text) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare regs text[]; filed boolean := false;
begin
  if p_day is null or to_regclass('public.gst_returns') is null then return false; end if;
  select array_agg(distinct upper(btrim(z))) into regs from (
    select p_cmp as z union all select c.gstin from tally_companies c where c.book_id = p_book) q where coalesce(btrim(z), '') <> '';
  if regs is null then return false; end if;
  execute 'select exists (select 1 from public.gst_returns r where r.firm_id = $1 and r.status = ''ok'' and upper(btrim(r.gstin)) = any($2) and r.period = any($3))'
    into filed using p_firm, regs, array[to_char(p_day, 'MMYYYY'), to_char((date_trunc('quarter', p_day) + interval '2 months')::date, 'MMYYYY')];
  return coalesce(filed, false);
end $function$;
comment on function public.tally_post_books_filed(uuid, uuid, date, text) is 'a GST-filed month (migration 251)';
revoke all on function public.tally_post_books_filed(uuid, uuid, date, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 1. accepted entries into the books, one call per book
create or replace function public.tally_post_books_put(p_firm uuid, p_book uuid, p_items jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare it jsonb; fid text; x jsonb; d date; g text; g0 text; acc timestamptz; cur record; lk date; ls jsonb; res jsonb;
  outs jsonb := '[]'::jsonb; days date[] := '{}'; r jsonb; n int := 0;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  perform set_config('lock_timeout', '5s', true);
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 500 then
    return jsonb_build_object('ok', false, 'error', 'a list of at most 500 entries is needed');
  end if;
  if not exists (select 1 from tally_books k where k.book_id = p_book and k.firm_id = p_firm) then return jsonb_build_object('ok', false, 'error', 'no such book'); end if;
  perform pg_advisory_xact_lock(hashtext(p_book::text));     -- the entry path's own lock (re-entrant), once for the call
  perform set_config('fincom.post_books', 'on', true);
  for it in select y from jsonb_array_elements(p_items) y loop
    fid := it->>'fid'; d := null;
    begin     -- each entry in its own savepoint: one that fails is reported, the others go on
      r := null;
      if coalesce(fid, '') !~ '^[A-Za-z0-9._-]{1,80}$' then r := jsonb_build_object('skipped', 'no FinCom id'); end if;
      if r is null and (jsonb_typeof(it->'vouchers') is distinct from 'array' or jsonb_array_length(it->'vouchers') <> 1 or jsonb_typeof(it->'lines') is distinct from 'array') then
        r := jsonb_build_object('skipped', 'one entry and its lines are needed');
      end if;
      if r is null then
        acc := tally_post_books_acc(p_firm, p_book, fid);
        x := it->'vouchers'->0;
        d := tally_d8(replace(coalesce(x->>'day', ''), '-', ''));
        g0 := nullif(btrim(coalesce(x->>'guid', '')), '');
        g := coalesce(g0, 'fincom:' || fid);
        cur := null;
        select v.guid, v.deleted_at into cur from tally_vouchers v where v.book_id = p_book and v.fincom_id = fid and v.source = 'fincom'
         order by v.deleted_at desc nulls first limit 1;
        if acc is null then r := jsonb_build_object('skipped', 'not accepted');
        elsif d is null then r := jsonb_build_object('skipped', 'no date');
        elsif exists (select 1 from tally_vouchers v where v.book_id = p_book and (v.fincom_id = fid or v.guid = g) and v.source <> 'fincom') then
          r := jsonb_build_object('skipped', 'in the books from Tally');
        elsif cur.guid is not null and cur.deleted_at is null then r := jsonb_build_object('skipped', 'in the books already');
        elsif cur.guid is not null and cur.deleted_at >= acc then r := jsonb_build_object('skipped', 'taken out after the acceptance');
        elsif tally_post_books_read_after(p_book, d, acc) then r := jsonb_build_object('skipped', 'its day was read from Tally after the acceptance');
        else
          lk := tally_month_locked(p_book, array[d]);
          if lk is not null then r := jsonb_build_object('skipped', 'month locked: ' || to_char(lk, 'YYYY-MM')); end if;
        end if;
      end if;
      if r is null and tally_post_books_filed(p_firm, p_book, d, x->>'cmp') then
        r := jsonb_build_object('skipped', 'a GST return is filed for ' || to_char(d, 'YYYY-MM'));
      end if;
      if r is null then
        if cur.guid is not null then g := cur.guid; end if;     -- one row per FinCom id
        select coalesce(jsonb_agg(jsonb_set(l, '{0}', to_jsonb(g)) order by o), '[]'::jsonb) into ls
          from jsonb_array_elements(it->'lines') with ordinality as t(l, o) where jsonb_typeof(l) = 'array' and l->>0 = coalesce(g0, 'fincom:' || fid);
        res := tally_ingest_entries(p_book, jsonb_build_array(x || jsonb_build_object('guid', g, 'fid', fid, 'alter', 0, 'day', d)), ls, false, false);
        update tally_vouchers v set source = 'fincom', origin = 'fincom', fincom_id = fid where v.book_id = p_book and v.guid = g;
        days := days || d;
        if not coalesce((res->>'ok')::boolean, false) then r := jsonb_build_object('skipped', coalesce(res->>'refused', 'not stored'));
        -- a delete or cancel already received for this GUID took it out again at once: not written
        elsif exists (select 1 from tally_vouchers v where v.book_id = p_book and v.guid = g and (v.deleted_at is not null or v.cancelled)) then
          r := jsonb_build_object('skipped', 'deleted or cancelled in Tally since');
        else r := jsonb_build_object('written', true, 'guid', g); n := n + 1;
        end if;
      end if;
    exception when others then
      r := jsonb_build_object('error', left(sqlerrm, 300));
    end;
    outs := outs || jsonb_build_array(jsonb_build_object('fid', fid) || r || case when d is null then '{}'::jsonb else jsonb_build_object('day', d) end);
  end loop;
  perform set_config('fincom.post_books', '', true);
  -- each day's totals rebuilt once
  if cardinality(days) > 0 then perform tally_ledger_day_rebuild(p_book, array(select distinct z from unnest(days) z)); end if;
  return jsonb_build_object('ok', true, 'written', n, 'results', outs);
end $function$;
comment on function public.tally_post_books_put(uuid, uuid, jsonb) is 'accepted entries into the books (migration 251)';
revoke all on function public.tally_post_books_put(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.tally_post_books_put(uuid, uuid, jsonb) to service_role;

-- ---------------------------------------------------------------- 2. retired: Tally's row carrying the FinCom id
create or replace function public.tally_vouchers_post_books() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $function$
begin
  if coalesce(current_setting('fincom.post_books', true), '') = 'on' then return new; end if;     -- 251's own writes
  if tg_op = 'UPDATE' and old.source = 'fincom' and new.source = 'fincom' then
    -- the read's upsert of the same GUID brings Tally's version (an AlterID above 0): the row is Tally's from now on
    if coalesce(new.alter_id, 0) > 0 then new.source := 'tally'; end if;
    return new;
  end if;
  -- Tally's row with the FinCom id (written now, or tagged now): FinCom's row of that id under another GUID is retired
  if new.fincom_id is not null and coalesce(new.source, 'tally') <> 'fincom' and (tg_op = 'INSERT' or old.fincom_id is distinct from new.fincom_id) then
    perform tally_post_books_retire(new.book_id, array(select v.guid from tally_vouchers v where v.book_id = new.book_id and v.fincom_id = new.fincom_id
                                                         and v.source = 'fincom' and v.guid <> new.guid and v.deleted_at is null));
  end if;
  return new;
end $function$;
comment on function public.tally_vouchers_post_books() is 'Tally''s version wins over an accepted entry (migration 251)';
revoke all on function public.tally_vouchers_post_books() from public, anon, authenticated, service_role;
drop trigger if exists tally_vouchers_post_books on public.tally_vouchers;
create trigger tally_vouchers_post_books before insert or update on public.tally_vouchers for each row execute function public.tally_vouchers_post_books();

-- ---------------------------------------------------------------- 2. retired: Tally's row without the tag, matched exactly
-- (statement level, after the lines of the entries just written: inside the same call of the entry path)
create or replace function public.tally_lines_post_books() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $function$
declare r record; gs text[];
begin
  if coalesce(current_setting('fincom.post_books', true), '') = 'on' then return null; end if;
  -- nothing to do unless a FinCom row is live on a day these lines are of (one indexed look)
  if not exists (select 1 from (select distinct nl.book_id, nl.day from nl) k
                  where exists (select 1 from tally_vouchers f where f.book_id = k.book_id and f.day = k.day and f.source = 'fincom' and f.deleted_at is null)) then
    return null;
  end if;
  for r in
    with nv as (select distinct v.book_id, v.guid, v.day, lower(btrim(v.vtype)) as t, nullif(btrim(v.vno), '') as no
                  from (select distinct nl.book_id, nl.guid from nl) k join tally_vouchers v on v.book_id = k.book_id and v.guid = k.guid
                 where v.source <> 'fincom' and v.fincom_id is null and v.deleted_at is null and not coalesce(v.cancelled, false) and not coalesce(v.optional, false)),
         fv as (select f.book_id, f.guid, f.day, lower(btrim(f.vtype)) as t, nullif(btrim(f.vno), '') as no,
                       (select max(i.accepted_at) from tally_post_ids i where i.firm_id = f.firm_id and i.fincom_id = f.fincom_id and i.accepted_at is not null) as acc
                  from tally_vouchers f join (select distinct book_id, day from nv) k on k.book_id = f.book_id and k.day = f.day
                 where f.source = 'fincom' and f.deleted_at is null),
         sig as (select l.book_id, l.guid, round(sum(abs(l.amount)), 2) as tot, array_agg(distinct l.ledger order by l.ledger) as leds
                   from tally_lines l join (select book_id, guid from nv union select book_id, guid from fv) k on k.book_id = l.book_id and k.guid = l.guid
                  group by l.book_id, l.guid),
         pairs as (select n.book_id, n.guid as tg, f.guid as fg
                     from nv n join fv f on f.book_id = n.book_id and f.day = n.day and f.t = n.t and (n.no is null or f.no is null or n.no = f.no)
                     join sig sn on sn.book_id = n.book_id and sn.guid = n.guid join sig sf on sf.book_id = f.book_id and sf.guid = f.guid
                    where sn.tot = sf.tot and sn.leds = sf.leds
                      -- Tally's row first seen after the acceptance (never an older entry that only looks the same)
                      and f.acc is not null and (select min(w.seen_at) from tally_voucher_versions w where w.book_id = n.book_id and w.tally_guid = n.guid) >= f.acc)
    -- one to one only: a FinCom row two Tally rows could be (or a Tally row two FinCom rows could be) is left to the day's read
    select p.book_id, array_agg(p.fg) as fgs from pairs p
     where (select count(*) from pairs a where a.book_id = p.book_id and a.fg = p.fg) = 1
       and (select count(*) from pairs b where b.book_id = p.book_id and b.tg = p.tg) = 1
     group by p.book_id
  loop
    perform tally_post_books_retire(r.book_id, r.fgs);
  end loop;
  return null;
end $function$;
comment on function public.tally_lines_post_books() is 'an untagged Tally row retires the accepted entry it exactly is (migration 251)';
revoke all on function public.tally_lines_post_books() from public, anon, authenticated, service_role;
drop trigger if exists tally_lines_post_books on public.tally_lines;
create trigger tally_lines_post_books after insert on public.tally_lines referencing new table as nl for each statement execute function public.tally_lines_post_books();

-- ---------------------------------------------------------------- 2. retired: a period fetch or a whole-day check done
create or replace function public.tally_post_books_read_done() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $function$
declare lt timestamptz; lt0 timestamptz; k text := case when tg_table_name = 'tally_check_days' then 'listed_at' else 'counted_at' end;
begin
  -- done now, or done and its list taken again (a re-read of a done day whose entries FinCom holds: done_at stays)
  lt := nullif(to_jsonb(new)->>k, '')::timestamptz;
  if tg_op = 'UPDATE' then lt0 := nullif(to_jsonb(old)->>k, '')::timestamptz; end if;
  if new.done_at is null or lt is null or (tg_op = 'UPDATE' and old.done_at is not null and lt0 is not distinct from lt) then return null; end if;
  if nullif(to_jsonb(new)->>'upload_at', '') is not null then return null; end if;
  if not exists (select 1 from tally_vouchers f where f.book_id = new.book_id and f.day = new.day and f.source = 'fincom' and f.deleted_at is null) then return null; end if;
  -- the book's lock, as every writer of its entries takes it (re-entrant: the fetch's entry path holds it already)
  perform pg_advisory_xact_lock(hashtext(new.book_id::text));
  -- the day's FinCom rows accepted before the list was taken: the read is the truth for them
  perform tally_post_books_retire(new.book_id, array(
    select f.guid from tally_vouchers f where f.book_id = new.book_id and f.day = new.day and f.source = 'fincom' and f.deleted_at is null
       and coalesce((select max(i.accepted_at) from tally_post_ids i where i.firm_id = f.firm_id and i.fincom_id = f.fincom_id and i.accepted_at is not null), 'infinity'::timestamptz) < lt));
  return null;
end $function$;
comment on function public.tally_post_books_read_done() is 'a complete read of the day retires the accepted entries (migration 251)';
revoke all on function public.tally_post_books_read_done() from public, anon, authenticated, service_role;
do $t$
begin
  if to_regclass('public.tally_period_days') is not null then
    drop trigger if exists tally_period_days_books_done on public.tally_period_days;
    create trigger tally_period_days_books_done after insert or update of done_at, counted_at on public.tally_period_days for each row execute function public.tally_post_books_read_done();
  end if;
  if to_regclass('public.tally_check_days') is not null then
    drop trigger if exists tally_check_days_books_done on public.tally_check_days;
    create trigger tally_check_days_books_done after insert or update of done_at, listed_at on public.tally_check_days for each row execute function public.tally_post_books_read_done();
  end if;
end $t$;

-- ---------------------------------------------------------------- 2. retired: released, withdrawn or undone
create or replace function public.tally_post_ids_books_out() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $function$
declare bk uuid;
begin
  if not ((old.released_at is null and new.released_at is not null) or (old.withdrawn_at is null and new.withdrawn_at is not null)
          or (old.undone_at is null and new.undone_at is not null)) then return null; end if;
  -- another live acceptance of the same FinCom id keeps the entry
  if exists (select 1 from tally_post_ids i where i.firm_id = new.firm_id and i.fincom_id = new.fincom_id and i.job_id <> new.job_id
               and i.accepted_at is not null and i.released_at is null and i.withdrawn_at is null and i.undone_at is null) then return null; end if;
  select c.book_id into bk from tally_post_jobs j join tally_companies c on c.firm_id = j.firm_id and c.company = j.company where j.id = new.job_id;
  if bk is null then return null; end if;
  perform pg_advisory_xact_lock(hashtext(bk::text));
  perform tally_post_books_retire(bk, array(select v.guid from tally_vouchers v where v.book_id = bk and v.fincom_id = new.fincom_id and v.source = 'fincom' and v.deleted_at is null));
  return null;
end $function$;
comment on function public.tally_post_ids_books_out() is 'a released, withdrawn or undone entry out of the books (migration 251)';
revoke all on function public.tally_post_ids_books_out() from public, anon, authenticated, service_role;
drop trigger if exists tally_post_ids_books_out on public.tally_post_ids;
create trigger tally_post_ids_books_out after update of released_at, withdrawn_at, undone_at on public.tally_post_ids for each row execute function public.tally_post_ids_books_out();

-- ---------------------------------------------------------------- 2. retired: the hard cap, 24 hours after the acceptance
-- Whatever else happened (a book whose pull is not going, a day outside its part), a FinCom row never lives more than 24
-- hours past its acceptance: retired as a read takes an entry out, book by book under the book's lock (one book's error
-- never stops the run), never in a locked month nor a GST-filed month (a return filed inside the 24 hours never sees
-- its month change). From then on Tally's read alone is the truth for that entry, exactly as
-- before 251; the checks of Tally's read (3) never take the retired row for a delete in Tally. pg_cron, every 30 minutes
create or replace function public.tally_post_books_cap() returns jsonb
language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $function$
declare b record; n int := 0; k int := 0; errs jsonb := '[]'::jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  for b in select f.book_id, array_agg(f.guid) as gs from tally_vouchers f
            where f.fincom_id is not null and f.source = 'fincom' and f.deleted_at is null     -- (the partial index tally_vouchers_fincom)
              and not tally_post_books_filed(f.firm_id, f.book_id, f.day, f.cmp_gstin)     -- never a GST-filed month (as the put)
              and coalesce((select max(i.accepted_at) from tally_post_ids i where i.firm_id = f.firm_id and i.fincom_id = f.fincom_id and i.accepted_at is not null),
                           (select min(w.seen_at) from tally_voucher_versions w where w.book_id = f.book_id and w.tally_guid = f.guid), now()) < now() - interval '24 hours'
            group by f.book_id order by f.book_id loop
    begin
      perform pg_advisory_xact_lock(hashtext(b.book_id::text));
      n := n + tally_post_books_retire(b.book_id, b.gs); k := k + 1;
    exception when others then
      raise warning 'tally_post_books_cap: book %: % (%)', b.book_id, sqlerrm, sqlstate;
      errs := errs || jsonb_build_array(jsonb_build_object('book', b.book_id, 'error', left(sqlerrm, 300), 'code', sqlstate));
    end;
  end loop;
  return jsonb_build_object('ok', true, 'books', k, 'retired', n, 'errors', errs);
end $function$;
comment on function public.tally_post_books_cap() is 'accepted entries retired 24 hours on (migration 251)';
revoke all on function public.tally_post_books_cap() from public, anon, authenticated;
grant execute on function public.tally_post_books_cap() to service_role;
do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null or to_regclass('cron.job') is null then
    raise notice 'migration 251: pg_cron is not here: tally_post_books_cap is not scheduled';
  else
    -- by its name: taken off, then scheduled again (safe to run twice)
    if exists (select 1 from cron.job c where c.jobname = 'tally-post-books-cap') then perform cron.unschedule('tally-post-books-cap'); end if;
    perform cron.schedule('tally-post-books-cap', '13,43 * * * *', 'select public.tally_post_books_cap()');
  end if;
end $cron$;

-- ---------------------------------------------------------------- 3. the checks of Tally's read leave FinCom's rows out
-- tally_unread_status (staging's text, from migration 250; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_unread_status(uuid)') is null then raise notice 'migration 251: tally_unread_status is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_unread_status(p_book uuid) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $function$
declare n bigint := 0; d0 date; d1 date; md date[];     -- 251
begin
  if not tally_service_or_owner() then perform tally_period_member(p_book, false); end if;
  select coalesce(sum(s.miss), 0), min(s.day), max(s.day), array_agg(s.day) into n, d0, d1, md from (     -- 251
    select x.day, x.tally_n - case when jsonb_typeof(x.heads) = 'array' then (select h.held from tally_period_held(p_book, x.heads, 0, c.seen) h) else c.n end as miss
      from tally_period_days x
     cross join lateral (select case when jsonb_typeof(x.seen) = 'object' then x.seen else '{}'::jsonb end as seen) s0
     cross join lateral (select s0.seen, (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = x.day and v.deleted_at is null and v.source <> 'fincom')     -- 251
                                       + (select count(*) from jsonb_object_keys(s0.seen)) as n) c
     where x.book_id = p_book and x.tally_n > 0 and x.upload_at is null and x.tally_n > c.n) s     -- the cheap count first, as 238
   where s.miss > 0;     -- 251
  -- an entry Tally accepted over an hour ago that only FinCom's row holds (not read back yet, on a day not counted above)     -- 251
  select n + count(*), least(d0, min(f.day)), greatest(d1, max(f.day)) into n, d0, d1 from tally_vouchers f     -- 251
   where f.book_id = p_book and f.source = 'fincom' and f.deleted_at is null and not (f.day = any(coalesce(md, '{}'::date[])))     -- 251
     and tally_month_locked(p_book, array[f.day]) is null and coalesce((select max(i.accepted_at) from tally_post_ids i where i.firm_id = f.firm_id and i.fincom_id = f.fincom_id and i.accepted_at is not null), 'infinity'::timestamptz) < now() - interval '1 hour';     -- 251
  return jsonb_build_object('ok', true, 'n', n, 'from', to_char(d0, 'YYYYMMDD'), 'to', to_char(d1, 'YYYYMMDD'));
end $function$;
$x251$;
  comment on function public.tally_unread_status(uuid) is 'tally unread status (migration 251)';
  revoke all on function public.tally_unread_status(uuid) from public, anon;
  grant execute on function public.tally_unread_status(uuid) to authenticated, service_role;
end $w251$;

-- tally_period_next_paced (staging's text, from migration 250; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_period_next_paced(uuid,integer,boolean)') is null then raise notice 'migration 251: tally_period_next_paced is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_period_next_paced(p_book uuid, p_max integer, p_night boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare p tally_period_pulls%rowtype; r record; fy_to date; today date := (now() at time zone 'Asia/Kolkata')::date; out jsonb := '[]'::jsonb; d date; n int := 0;
  types jsonb; fetch boolean := false; lim int := least(greatest(coalesce(p_max, 3), 0), 30); rc timestamptz; nr int := 0;
  fd date[] := '{}'::date[]; fdone date[] := '{}'::date[]; rsv int := 0; nf int := 0;     -- 238
  alt boolean := false;     -- 250: a one-day answer's turn to fetch
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from tally_period_pulls where book_id = p_book;
  if not found or p.state <> 'going' or lim = 0 then return out; end if;
  -- ROUND 103 (the owner's decision of 21-Oct-2026, evening): tally-ingest asks 3 by day, up to 30 outside the computer's
  -- office hours; the pace kept for the status line
  update tally_period_pulls set pace = case when coalesce(p_night, lim > 3) then 'night' else 'day' end, pace_at = now(), fetch_turn = case when lim = 1 then not fetch_turn else fetch_turn end where book_id = p_book returning fetch_turn into alt;     -- 250: a one-day answer turns between count and fetch
  fy_to := (p.fy_start + interval '1 year' - interval '1 day')::date;
  -- 182 (B): the book's gap open 2 minutes whose own days Tally's Day Book matches (the changes are on older dates): a day
  -- counted before FinCom first saw Tally's number now is counted again, once a book and number, one light day at a time
  -- (the computer idle, paced: tally_light_may), after the days never counted
  select case when cu.gap_at <= now() - interval '2 minutes' and tally_gap_own_read(p_book, cu.gap) then gn.first_at end into rc
    from tally_sync_cursor cu join tally_gap_numbers gn on gn.book_id = cu.book_id and gn.altvchid::text = cu.gap->>'tally_altvchid'
   where cu.book_id = p_book and cu.gap is not null;
  select d_from, d_to into r from tally_period_range(p.fy_start, p.part);
  -- 238: the part's days to fetch are worked out FIRST, so they never wait for the whole year's count (staging, Dec-2026: one
  -- day Tally was too slow to count, held 24 hours by 197, kept a year's fetch from ever starting). A locked month's days
  -- marked to upload, not fetched (222's rule, now each call). Then the days FinCom does not hold whole, then (238) a day
  -- already done whose count is MORE than FinCom holds live now (an entry marked deleted since, or moved), at most once
  -- in 6 hours: a mismatch is read again by itself, never waiting for a person. A day 197 holds is left out of both
  update tally_period_days x set upload_at = now(), upload_why = 'locked',     -- 238 (222's text, no longer only once the year is counted)
         upload_words = 'FinCom did not bring in ' || to_char(x.day, 'DD-Mon-YYYY') || ': its month is locked in FinCom. Unlock the month; FinCom then reads this day by itself.'     -- 238 (222's words)
   where x.book_id = p_book and x.day between r.d_from and least(r.d_to, today) and x.tally_n > 0 and x.done_at is null and x.upload_at is null     -- 238
     and tally_month_locked(p_book, array[x.day]) is not null;     -- 238
  select coalesce(array_agg(z.day order by z.o1, z.o2, z.day desc), '{}'::date[]) into fd from (     -- 238
    select x.day, (x.done_at is not null) as o1, (x.asked_at is not null and x.asked_at > now() - interval '2 minutes') as o2 from tally_period_days x     -- 238
     where x.book_id = p_book and x.day between r.d_from and least(r.d_to, today) and (x.tally_n > 0 or tally_post_books_due(p_book, x.day)) and x.upload_at is null     -- 238; 251
       and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = x.day and rr.retry_at > now())     -- 238: 197's hold
       and (x.done_at is null     -- 238
            -- a day whose entry Tally accepted over an hour ago only FinCom's row holds: read again, with 238's back-off (its fetch, done     -- 251
            -- on a list taken after the acceptance, retires the row: tally_post_books_read_done); never a locked month's day (the function)     -- 251
            or (tally_post_books_due(p_book, x.day) and coalesce(x.asked_at, '-infinity'::timestamptz) < now() - interval '6 hours' * power(2, least(x.refetch_n, 5)))     -- 251
            or (jsonb_typeof(x.heads) = 'array' and tally_month_locked(p_book, array[x.day]) is null     -- 238: never a locked month's day (review 4); 251
                -- 238 (review 2): read again 6 h after its last hand-out, then 12, 24, 48, 96, 192 h (refetch_n: the re-reads so far)
                and coalesce(x.asked_at, '-infinity'::timestamptz) < now() - interval '6 hours' * power(2, least(x.refetch_n, 5))     -- 238
                -- 238: the cheap count first (live entries dated the day, plus those kept as seen), then 98's own rule by GUID on
                -- any date (tally_period_held): an entry FinCom holds under another date is held, so such a day is never re-read
                and x.tally_n > (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = x.day and v.deleted_at is null and v.source <> 'fincom')     -- 238; 251
                              + (select count(*) from jsonb_object_keys(case when jsonb_typeof(x.seen) = 'object' then x.seen else '{}'::jsonb end) k)     -- 238
                and (select h.held from tally_period_held(p_book, x.heads, 0, case when jsonb_typeof(x.seen) = 'object' then x.seen else '{}'::jsonb end) h) < x.tally_n))     -- 238 (review 2)
     order by 2, 3, x.day desc limit lim) z;     -- 238
  select coalesce(array_agg(x.day), '{}'::date[]) into fdone from tally_period_days x where x.book_id = p_book and x.day = any(fd) and x.done_at is not null;     -- 238: the re-reads among them
  -- 238: while days are to be fetched, the count leaves them a third of the answer (at least one) when it holds two or more
  rsv := case when lim >= 2 then least(cardinality(fd), greatest(1, lim / 3)) when alt then least(cardinality(fd), 1) else 0 end;     -- 250: a one-day answer fetches every other call (238: only counted until the year was)
  -- 238 (review 1): the reserved days to fetch go FIRST in the answer: a caller that keeps only the first days of it (the
  -- beat's room, tally_days_claim's) never drops them, so a done day is never stamped asked without being handed out
  for d in select u.day from unnest(fd) with ordinality as u(day, o) order by u.o limit rsv loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', p.chosen_at));     -- 238
    nf := nf + 1;     -- 238
  end loop;     -- 238
  -- counting: the year's days with no count yet
  for d in select g::date from generate_series(least(fy_to, today), p.fy_start, interval '-1 day') g
            where not exists (select 1 from tally_period_days x where x.book_id = p_book and x.day = g::date and (x.tally_n is not null or x.upload_at is not null))
              and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = g::date and rr.retry_at > now())     -- 238: a day 197 holds never takes a place
            order by exists (select 1 from tally_period_days x where x.book_id = p_book and x.day = g::date and x.asked_at > now() - interval '2 minutes'), g desc
            limit greatest(lim - rsv, 0) loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', false, 'chosenAt', p.chosen_at));
    n := n + 1;
  end loop;
  if n = 0 and rc is not null then perform 1 from tally_light_pace where book_id = p_book for update; end if;
  if n = 0 and rc is not null and tally_light_may(p_book) then
    for d in select x.day from tally_period_days x
              where x.book_id = p_book and x.day between p.fy_start and least(fy_to, today) and x.tally_n is not null and x.upload_at is null
                and coalesce(x.counted_at, '-infinity'::timestamptz) < rc
                and not out @> jsonb_build_array(jsonb_build_object('day', to_char(x.day, 'YYYYMMDD')))     -- 238: not a day to fetch listed above
              order by (x.asked_at is not null and x.asked_at > now() - interval '2 minutes'), x.day desc limit 1 loop
      out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', false, 'chosenAt', p.chosen_at));
      nr := 1;
      perform tally_light_took(p_book, d, 'period');
    end loop;
  end if;
  -- 238: the days to fetch (worked out above) in the room the count and the light day left
  for d in select u.day from unnest(fd) with ordinality as u(day, o)     -- 238
            where not out @> jsonb_build_array(jsonb_build_object('day', to_char(u.day, 'YYYYMMDD')))     -- 231: not the light day listed above (238: of fd)
            order by u.o limit greatest(lim - n - nr - nf, 0) loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', p.chosen_at));     -- 238 (231's line, in its new loop)
    nf := nf + 1;     -- 238
  end loop;     -- 238 (231's line, in its new loop)
  n := n + nr + nf;     -- 238
  -- 238 (review 2): each re-read of a done day handed out counts, so the next waits twice as long
  update tally_period_days x set refetch_n = least(x.refetch_n + 1, 30) where x.book_id = p_book and x.day = any(fdone)     -- 238
     and out @> jsonb_build_array(jsonb_build_object('day', to_char(x.day, 'YYYYMMDD')));     -- 238
  if n > 0 then
    -- the types (only when a day is listed): the six first, then the book's own, the most used first
    select coalesce(jsonb_agg(t order by o, c desc, t), '[]'::jsonb) into types from (
      select t, min(o) as o, sum(c) as c from (
        select unnest(array['Sales', 'Purchase', 'Receipt', 'Payment', 'Journal', 'Contra']) as t, 0 as o, 0::bigint as c
        union all select v.vtype, 1, count(*) from tally_vouchers v where v.book_id = p_book group by v.vtype
        union all select h->>3, 1, count(*) from tally_period_days x, jsonb_array_elements(coalesce(x.heads, '[]'::jsonb)) h
                   where x.book_id = p_book and x.day between p.fy_start and fy_to and jsonb_typeof(h) = 'array' group by h->>3) a
       where t is not null and t <> '' and t !~ '["[:cntrl:]]' and length(t) <= 60 and t = btrim(t)
       group by t order by min(o), sum(c) desc, t limit 40) z;
    select coalesce(jsonb_agg(e || jsonb_build_object('types', types)), '[]'::jsonb) into out from jsonb_array_elements(out) e;
    insert into tally_period_days (book_id, firm_id, day, asked_at, first_asked_at)
    select distinct p_book, p.firm_id, to_date(e->>'day', 'YYYYMMDD'), now()::timestamptz, now()::timestamptz from jsonb_array_elements(out) e     -- 231: each day once
    on conflict (book_id, day) do update set asked_at = now(), first_asked_at = coalesce(tally_period_days.first_asked_at, now());
  end if;
  return out;
end $function$;
$x251$;
  comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'tally period next paced (migration 251)';
  revoke all on function public.tally_period_next_paced(uuid, integer, boolean) from public, anon, authenticated;
  grant execute on function public.tally_period_next_paced(uuid, integer, boolean) to service_role;
end $w251$;

-- tally_recorder_gap_check (staging's text, from migration 182; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_recorder_gap_check(uuid,uuid,bigint,timestamp with time zone)') is null then raise notice 'migration 251: tally_recorder_gap_check is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_recorder_gap_check(p_book uuid, p_device uuid, p_altvchid bigint, p_at timestamptz)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid; bk tally_books%rowtype; c tally_sync_cursor%rowtype; dmax bigint; base bigint; g jsonb; byd jsonb; at_ timestamptz := coalesce(p_at, now()); missing bigint;
  mbase bigint; since_ timestamptz; w record; lo bigint; hi bigint; above bigint; kk bigint; dup bigint; cr bigint; credit bigint := 0; ww text := ''; wins jsonb := '[]'::jsonb;
  fb bigint := 0; fbm bigint := 0; wm bigint := 0; since_fb timestamptz; cg text; lost bigint := 0; lost_w text := ''; kn bigint; un bigint := 0;
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into bk from tally_books where book_id = p_book;
  f := bk.firm_id;
  if f is null then raise exception 'no such book'; end if;
  if p_altvchid is null or p_altvchid >= 1000000000000000 then raise exception 'the check needs Tally''s highest voucher AlterID'; end if;
  -- 0 or less is unknown (the bridge read no ALTVCHID): never a starting point, never a rewind; the cursor untouched (review M2)
  if p_altvchid <= 0 then return jsonb_build_object('ok', true, 'gap', null, 'unknown', true); end if;
  perform pg_advisory_xact_lock(hashtext('cursor' || p_book::text));
  insert into tally_sync_cursor (book_id, firm_id) values (p_book, f) on conflict (book_id) do nothing;
  select * into c from tally_sync_cursor where book_id = p_book;
  -- no starting point yet: this number is it (7.), and there is no gap
  if c.start_at is null then
    update tally_sync_cursor set last_voucher_alterid = p_altvchid, start_at = now(), start_device = p_device, start_guid = coalesce(start_guid, company_guid), gap = null, gap_at = null, updated_at = now() where book_id = p_book;
    return jsonb_build_object('ok', true, 'startRecorded', true, 'gap', null, 'startVoucher', p_altvchid);
  end if;
  -- below the starting point: a backup restored or the data rewritten - needs_baseline as today, never a gap (45: the last
  -- match's number cleared too)
  if p_altvchid < coalesce(c.last_voucher_alterid, 0) then
    update tally_sync_cursor set state = 'needs_baseline', state_at = now(), gap = null, gap_at = null, match_alter = null, match_start = null, updated_at = now(),
           state_why = format('Tally''s highest voucher AlterID (%s) is below the starting point (%s): a backup restored or the data rewritten', p_altvchid, c.last_voucher_alterid)
     where book_id = p_book;
    return jsonb_build_object('ok', true, 'gap', null, 'needsBaseline', true, 'why', format('below the starting point (%s < %s)', p_altvchid, c.last_voucher_alterid));
  end if;
  select max(d.alter_max) into dmax from tally_days d where d.book_id = p_book;
  -- 45: the last check that matched under this starting point accounted everything up to its number
  mbase := case when c.match_start is not distinct from c.start_at then c.match_alter end;
  -- review L10: below that number, read after that match, is a restore as below the start (needs_baseline as 44, never
  -- matched); a reading older than the match (two beats crossing) changes nothing and says nothing
  if mbase is not null and p_altvchid < mbase then
    if c.last_match_at is null or at_ > c.last_match_at then
      update tally_sync_cursor set state = 'needs_baseline', state_at = now(), gap = null, gap_at = null, updated_at = now(),
             state_why = format('Tally''s highest voucher AlterID (%s) is below the last matched check''s (%s): a backup restored or the data rewritten', p_altvchid, mbase)
       where book_id = p_book;
      return jsonb_build_object('ok', true, 'gap', null, 'needsBaseline', true, 'why', format('below the last match (%s < %s)', p_altvchid, mbase));
    end if;
    return jsonb_build_object('ok', true, 'gap', null, 'behind', true, 'why', format('a reading older than the last match (%s < %s)', p_altvchid, mbase));
  end if;
  base := greatest(coalesce(c.last_voucher_alterid, 0), coalesce(c.recorder_max_alter, 0), coalesce(dmax, 0), coalesce(mbase, 0));
  since_ := coalesce(c.last_match_at, c.start_at);
  missing := p_altvchid - base;
  if missing > 0 then
    -- (a) the posting windows above the baseline and below Tally's number now (review M1), of this book's company GUID
    cg := coalesce(c.start_guid, c.company_guid);
    for w in select pw.job_id, pw.a0, pw.a1, pw.created_vch, pw.created_mst, pw.company_guid, coalesce(j.taken_at, j.created_at, pw.at) as posted_at
               from tally_post_windows pw left join tally_post_jobs j on j.id = pw.job_id
              where pw.book_id = p_book and pw.a1 > base and pw.a0 < p_altvchid and pw.a1 >= pw.a0 order by pw.a0, pw.id loop
      if w.company_guid is null or cg is null or w.company_guid <> cg then
        ww := ww || format('; FinCom''s posting of %s not counted (made in company GUID %s; this book''s is %s)', to_char(w.posted_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI'),
                           coalesce(w.company_guid, 'not sent'), coalesce(cg, 'not known yet'));
        wins := wins || jsonb_build_array(jsonb_build_object('job', w.job_id, 'a0', w.a0, 'a1', w.a1, 'created', w.created_vch, 'counted', 0, 'otherCompany', true));
        continue;
      end if;
      lo := greatest(w.a0, base); hi := least(w.a1, p_altvchid); above := greatest(hi - lo, 0);
      -- the changes in the window that are not FinCom's vouchers (a person's, or its masters'): at most kk; of the part above
      -- the baseline at least above - kk is FinCom's (review M1), and only vouchers raise ALTVCHID's count here (review M2)
      kk := greatest(w.a1 - w.a0 - w.created_vch, 0); wm := wm + w.created_mst;
      -- never subtract twice: the window's entries a recorder line matched carry their AlterID into recorder_max_alter, so they
      -- are inside the baseline already; counted here they are taken off (review L7: empty by construction, kept as the guard)
      select count(*) into dup from tally_post_ids p where p.job_id = w.job_id and p.matched_at is not null and p.matched_alter > lo and p.matched_alter <= w.a1
         and p.matched_alter <= coalesce(c.recorder_max_alter, 0);
      -- 182 (A): of the posting's entries only those FinCom KNOWS are in Tally count: matched by a recorder line, or read back
      -- (the copy holds the entry by FinCom's id: a day read brought it). Tally's reply alone is not enough (Client CL,
      -- 12-Nov-2026: 42 posted, none matched or read back, the gap closed as a match)
      -- (only those above the window's floor here: matched at an AlterID > lo, or held by the copy at an AlterID > lo)
      select count(*) into kn from tally_post_ids p where p.job_id = w.job_id and p.accepted_at is not null and p.released_at is null
         and ((p.matched_at is not null and coalesce(p.matched_alter, 0) > lo)
              or exists (select 1 from tally_vouchers v where v.book_id = p_book and v.fincom_id is not null and (v.fincom_id = p.fincom_id or v.fincom_id = p.entry_id)
                           and coalesce(v.alter_id, 0) > lo));
      un := un + greatest(least(above, w.created_vch, above - kk) - kn, 0);
      cr := greatest(least(above, w.created_vch, above - kk, kn) - dup, 0);
      if kk > 0 then     -- not fully accounted: someone else changed something while it ran (or it made ledgers)
        ww := ww || format('; up to %s changes not received during the posting of %s', kk, to_char(w.posted_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI'));
      end if;
      credit := credit + cr;
      wins := wins || jsonb_build_array(jsonb_build_object('job', w.job_id, 'a0', w.a0, 'a1', w.a1, 'created', w.created_vch, 'masters', w.created_mst, 'full', kk = 0, 'counted', cr, 'known', kn));
    end loop;
    -- (c) the fallback: the vouchers of FinCom's postings without a window, accepted after the last match (else the starting
    -- point), not matched by a recorder line and not in the copy (a day read or a line brought them: inside the baseline;
    -- review L1: also when the copy marked it deleted since). Review H1: "after" is the SERVER's time of the latest thing that
    -- set the baseline: the last match (match_at, the server's clock), the last recorder line that raised recorder_max_alter
    -- (recorder_last_at), the day read that brought the highest AlterID. A posting accepted before it has its changes under
    -- the baseline already; no posting is subtracted at two checks. Residual: these are the times acceptances REACHED the
    -- cloud, not Tally's; a batch reported seconds after a later person's line still counts (at most one request; closed by
    -- 2.2.0's windows; docs/reviews/migration-45-review.md, Fixed)
    since_fb := greatest(coalesce(case when c.match_start is not distinct from c.start_at then coalesce(c.match_at, c.last_match_at) end, c.start_at),
                         case when coalesce(c.recorder_max_alter, 0) > coalesce(c.last_voucher_alterid, 0) then c.recorder_last_at end,
                         (select max(d.at) from tally_days d where d.book_id = p_book and d.alter_max >= base));
    select count(*) into fb from tally_post_ids p join tally_post_jobs j on j.id = p.job_id
     where p.firm_id = f and j.firm_id = f and j.company = bk.company
       and not exists (select 1 from tally_post_windows pw where pw.job_id = j.id)
       and p.accepted_at is not null and p.accepted_at > since_fb and p.released_at is null and p.matched_at is null
       and not exists (select 1 from tally_vouchers v where v.book_id = p_book and v.fincom_id = p.fincom_id and v.source <> 'fincom');     -- 251
    if fb > 0 then
      select coalesce(sum((select count(*) from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) r
                            where r->>'kind' = 'master' and tally_post_result_accepted(r))), 0) into fbm
        from tally_post_jobs j
       where j.firm_id = f and j.company = bk.company and not exists (select 1 from tally_post_windows pw where pw.job_id = j.id)
         and exists (select 1 from tally_post_ids p where p.job_id = j.id and p.accepted_at > since_fb);
    end if;
    missing := p_altvchid - base - credit - fb;
    if un > 0 then     -- 182 (A): said plainly; their days are read again (tally_post_job_read_back)
      ww := ww || format('; %s of FinCom''s posted entries not read back from Tally yet', un);
    end if;
    fbm := fbm + wm;
  end if;
  -- 47 (review H1): the lines of a queued send that failed for good are NOT received, though later lines raised the
  -- recorder's highest AlterID above them: each one not brought since (a later line of that entry at its AlterID or above,
  -- or the copy holding the entry so: a day read) is counted, so the check is never fooled into a match
  select count(*) into lost from tally_recorder_lines r
   where r.book_id = p_book and r.state = 'failed' and r.held_why like 'queued send failed%'
     and r.event in ('created', 'altered', 'imported', 'deleted', 'cancelled') and r.object_guid is not null and r.alter_id is not null
     and not exists (select 1 from tally_recorder_lines r2 where r2.book_id = p_book and r2.object_guid = r.object_guid and r2.alter_id >= r.alter_id and r2.state in ('applied', 'duplicate', 'stale'))
     and case when r.event = 'deleted' then exists (select 1 from tally_vouchers v where v.book_id = p_book and v.guid = r.object_guid and v.deleted_at is null and coalesce(v.alter_id, 0) < r.alter_id)
              when r.event = 'cancelled' then exists (select 1 from tally_vouchers v where v.book_id = p_book and v.guid = r.object_guid and v.deleted_at is null and not coalesce(v.cancelled, false) and coalesce(v.alter_id, 0) < r.alter_id)
              else not exists (select 1 from tally_vouchers v where v.book_id = p_book and v.guid = r.object_guid and coalesce(v.alter_id, 0) >= r.alter_id) end;
  if lost > 0 then
    missing := greatest(coalesce(missing, 0), 0) + lost;
    lost_w := format('; %s of them in a queued send that failed (Sync activity: failed): send them again or read those days again', lost);
  end if;
  -- 150: a gap Tally was asked about day by day since it began, with nothing found missing, is closed (the match below)
  if missing > 0 and not (lost = 0 and tally_recorder_gap_asked(p_book, c.gap_at, since_, at_, greatest(p_altvchid, coalesce((c.gap->>'tally_altvchid')::bigint, 0)))) then
    -- an UPPER bound: each create, alter or delete raises ALTVCHID by at least one, so the changes missed are at most this
    select jsonb_object_agg(s.device_id::text, jsonb_build_object('max', s.mx, 'lastAt', s.la)) into byd
      from (select r.device_id, max(r.alter_id) mx, max(r.received_at) la from tally_recorder_lines r
             where r.book_id = p_book and r.device_id is not null and r.event in ('created', 'altered', 'deleted', 'cancelled', 'imported') group by r.device_id) s;
    g := jsonb_build_object('tally_altvchid', p_altvchid, 'recorder_max', c.recorder_max_alter, 'day_max', dmax, 'start_point', c.last_voucher_alterid, 'missing', missing, 'missingMax', missing,
           'since', since_, 'last_match_at', c.last_match_at, 'by_device', coalesce(byd, '{}'::jsonb), 'device', p_device, 'at', at_,
           'accounted', credit, 'posted', fb, 'unread', un, 'windows', wins, 'ledgers', fbm, 'lost', lost,
           'words', format('up to %s changes not received since %s', missing, to_char(since_ at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI')) || ww || lost_w
                    || case when fbm > 0 then format('; of which up to %s may be FinCom''s own new ledgers', least(fbm, missing)) else '' end);
    update tally_sync_cursor set gap = g, gap_at = coalesce(gap_at, now()), updated_at = now() where book_id = p_book;
    return jsonb_build_object('ok', true, 'gap', g, 'missing', missing, 'missingMax', missing);
  end if;
  update tally_sync_cursor set gap = null, gap_at = null, last_match_at = at_, match_at = now(), match_alter = greatest(coalesce(mbase, 0), p_altvchid), match_start = c.start_at, updated_at = now() where book_id = p_book;
  return jsonb_build_object('ok', true, 'gap', null, 'matched', true, 'lastMatchAt', at_, 'accounted', credit + fb);
end $function$;
$x251$;
  comment on function public.tally_recorder_gap_check(uuid, uuid, bigint, timestamp with time zone) is 'tally recorder gap check (migration 251)';
  revoke all on function public.tally_recorder_gap_check(uuid, uuid, bigint, timestamp with time zone) from public, anon, authenticated;
  grant execute on function public.tally_recorder_gap_check(uuid, uuid, bigint, timestamp with time zone) to service_role;
end $w251$;

-- tally_post_copy_resend (staging's text, from migration 247; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_post_copy_resend(uuid,text)') is null then raise notice 'migration 251: tally_post_copy_resend is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_post_copy_resend(p_job uuid, p_id text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; v jsonb; eid text; fid text; bk uuid; n_all int; n_del int; n_opt int;
  r record; st text; why text; held text; acc timestamptz; last_send timestamptz; max_del timestamptz; rep timestamptz; fresh boolean;
  unsure constant text := 'FinCom''s copy of Tally is not up to date for this company, so it cannot tell whether this entry is still in Tally. Nothing was sent.';
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can post this again' using errcode = '42501'; end if;
  -- enqueue_core's lock for the firm and client first (184's order), then the posting's row
  select x.client_id into cl from tally_post_jobs x where x.id = p_job and x.firm_id = f;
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
  select x into v from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) x where tally_post_id_match(tally_fincom_id(x), x->>'id', p_id) limit 1;
  if v is null then raise exception 'the entry % is not in this posting', p_id; end if;
  eid := v->>'id'; fid := tally_fincom_id(v);
  -- (247) a record closed as a duplicate in FinCom is never posted again from here: a person reopens it first
  if exists (select 1 from tally_post_register cr where cr.firm_id = f and cr.fincom_id = fid and cr.closed_at is not null and cr.closed_as = 'duplicate') then
    return jsonb_build_object('ok', false, 'state', 'closed', 'job', p_job, 'id', eid, 'error', 'This entry was closed as a duplicate in FinCom, so it was not sent. Reopen it first if it is not in Tally.');
  end if;
  -- the posting must hold the entry now (its own live id row)
  select i.accepted_at into acc from tally_post_ids i where i.job_id = p_job and i.live and tally_post_id_match(i.fincom_id, i.entry_id, p_id) limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'state', 'notheld', 'job', p_job, 'id', eid, 'error', 'That posting does not hold this entry any more, so there is nothing to release. Nothing was changed.');
  end if;
  if exists (select 1 from tally_post_ids o where o.firm_id = f and o.fincom_id = fid and o.live and o.job_id <> p_job)
     or exists (select 1 from tally_post_resend_reserved(f) rr where rr.fincom_id = fid and rr.job_id <> p_job) then
    return jsonb_build_object('ok', false, 'state', 'elsewhere', 'job', p_job, 'id', eid, 'error', 'Another posting holds this entry; it is not sent twice. Nothing was changed.');
  end if;
  held := tally_post_job_blocked(p_job);
  if held is not null then
    return jsonb_build_object('ok', false, 'state', 'blocked', 'job', p_job, 'id', eid, 'error', left('Posting into Tally is not allowed for this posting now: ' || held, 500));
  end if;
  -- a live regular voucher in any book of the client's company of that name: there
  select vv.vtype, vv.vno, vv.day into r from tally_vouchers vv join tally_companies t on t.book_id = vv.book_id
   where t.firm_id = f and t.client_id = j.client_id and lower(tally_nm(t.company)) = lower(tally_nm(j.company))
     and vv.fincom_id = fid and vv.source <> 'fincom' and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)     -- 251
   order by vv.day desc, vv.vno limit 1;
  if found then
    return jsonb_build_object('ok', false, 'state', 'there', 'job', p_job, 'id', eid, 'vtype', r.vtype, 'vno', r.vno, 'day', r.day,
      'error', 'FinCom''s copy of Tally has it as a regular entry; nothing was sent.');
  end if;
  -- the linked book decides the rest
  select l.book_id into bk from tally_links l where l.firm_id = f and l.client_id = j.client_id and l.state = 'linked'
     and lower(tally_nm(l.company_name)) = lower(tally_nm(j.company)) order by l.linked_at desc nulls last, l.book_id limit 1;
  if bk is null then
    return jsonb_build_object('ok', false, 'state', 'none', 'job', p_job, 'id', eid, 'error', 'This company is not linked to a Tally company in FinCom, so FinCom''s copy cannot tell. Nothing was sent.');
  end if;
  select count(*), count(*) filter (where vv.deleted_at is not null),
         count(*) filter (where vv.deleted_at is null and coalesce(vv.optional, false) and not coalesce(vv.cancelled, false)), max(vv.deleted_at)
    into n_all, n_del, n_opt, max_del
    from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom';     -- 251
  if n_all = 0 then
    return jsonb_build_object('ok', false, 'state', 'none', 'job', p_job, 'id', eid, 'error', 'FinCom''s copy of Tally has no entry carrying this FinCom id, so it cannot tell whether it is in Tally. Nothing was sent.');
  end if;
  st := case when n_del > 0 then 'deleted' when n_opt > 0 then 'optional' else 'cancelled' end;
  -- the posting's last send of the entry: Tally's acceptance, the entry's own sentAt, the posting's taking
  select greatest(acc, j.taken_at, j.first_taken_at,
                  (select case when x->>'sentAt' ~ '^\d{4}-\d\d-\d\dT' then (x->>'sentAt')::timestamptz end
                     from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) x where x->>'id' = eid limit 1))
    into last_send;
  -- (1) Tally took it and the copy has nothing newer for it (an Optional-only or cancelled-only copy carries no time)
  if acc is not null and (max_del is null or max_del <= acc) then
    return jsonb_build_object('ok', false, 'state', 'unsure', 'copy', st, 'job', p_job, 'id', eid, 'error', unsure);
  end if;
  -- (1) an earlier release of it in this posting newer than the copy's last report of the voucher
  select greatest(max_del, (select max(w.seen_at) from tally_voucher_versions w where w.book_id = bk and w.tally_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')))     -- 251
    into rep;
  if exists (select 1 from tally_post_marks m where m.job_id = p_job and m.entry_id = eid and m.action = 'released' and m.at > coalesce(rep, '-infinity'::timestamptz)) then
    return jsonb_build_object('ok', false, 'state', 'unsure', 'copy', st, 'job', p_job, 'id', eid, 'error', unsure);
  end if;
  -- (4) the copy fresh for that book since the last send: a recorder line, or a Day Book read of the voucher's day
  -- (the re-review: a recorder line counts only once applied to the copy; and never while a line of this voucher, by its
  -- GUID or its day, is still held or fetching, whichever read made the copy fresh)
  fresh := last_send is not null and (
             exists (select 1 from tally_recorder_lines rl where rl.book_id = bk and rl.state = 'applied' and coalesce(rl.applied_at, rl.received_at) > last_send)
          or exists (select 1 from tally_days d where d.book_id = bk and d.at > last_send and d.day in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')))     -- 251
       and not exists (select 1 from tally_recorder_lines h where h.book_id = bk and h.state in ('held', 'fetching')
                         and (h.object_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')     -- 251
                              or h.vch_date in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')));     -- 251
  if not fresh then
    return jsonb_build_object('ok', false, 'state', 'unsure', 'copy', st, 'job', p_job, 'id', eid, 'error', unsure);
  end if;
  why := 'FinCom''s copy of Tally shows it ' || case st when 'deleted' then 'deleted in Tally' when 'optional' then 'only as an Optional voucher' else 'only as a cancelled voucher' end
         || ' (' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST): posted again';
  perform tally_post_release_core(f, auth.uid(), p_job, p_id, why);
  -- 36b's guard: an entry Tally accepted that nobody settled keeps the posting from the bridge
  select * into j from tally_post_jobs where id = p_job;
  if tally_post_job_accepted(p_job, j.results, j.items) is not null then
    return jsonb_build_object('ok', true, 'state', st, 'job', p_job, 'id', eid, 'released', true, 'resent', false, 'review', true,
      'error', 'Released, but another entry of that posting needs a person first, so it was not sent yet.');
  end if;
  update tally_post_jobs set resend_only = jsonb_build_array(eid), status = 'waiting', checking = false, taken_at = null,
         attempts = coalesce(attempts, 0) + 1, updated_at = now(), message = left(why || ' (this entry alone)', 500)
   where id = p_job;
  return jsonb_build_object('ok', true, 'state', st, 'job', p_job, 'id', eid, 'released', true, 'resent', true, 'why', why);
end $function$;
$x251$;
  comment on function public.tally_post_copy_resend(uuid, text) is 'tally post copy resend (migration 251)';
  revoke all on function public.tally_post_copy_resend(uuid, text) from public, anon;
  grant execute on function public.tally_post_copy_resend(uuid, text) to authenticated, service_role;
end $w251$;

-- tally_post_copy_resend_many (staging's text, from migration 247; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_post_copy_resend_many(uuid,text[])') is null then raise notice 'migration 251: tally_post_copy_resend_many is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_post_copy_resend_many(p_job uuid, p_ids text[]) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; v jsonb; pid text; eid text; fid text; bk uuid; n_all int; n_del int; n_opt int;
  r record; st text; held text; acc timestamptz; last_send timestamptz; max_del timestamptz; rep timestamptz; fresh boolean;
  out jsonb := '[]'::jsonb; go_f text[] := '{}'; go_e text[] := '{}'; go_s text[] := '{}'; go_p text[] := '{}'; why text; i int; review boolean := false;
  unsure constant text := 'FinCom''s copy of Tally is not up to date for this company, so it cannot tell whether this entry is still in Tally. Nothing was sent.';
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can post this again' using errcode = '42501'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then return jsonb_build_object('ok', false, 'job', p_job, 'error', 'Nothing to post again.'); end if;
  if array_length(p_ids, 1) > 2000 then return jsonb_build_object('ok', false, 'job', p_job, 'error', 'Too many entries in one go; post fewer at a time.'); end if;
  -- (219's order) enqueue_core's lock for the firm and client first, then the posting's row
  select x.client_id into cl from tally_post_jobs x where x.id = p_job and x.firm_id = f;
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
  select l.book_id into bk from tally_links l where l.firm_id = f and l.client_id = j.client_id and l.state = 'linked'
     and lower(tally_nm(l.company_name)) = lower(tally_nm(j.company)) order by l.linked_at desc nulls last, l.book_id limit 1;
  -- 1. every entry decided, nothing changed yet (219's rules, in its order)
  for pid in select distinct x from unnest(p_ids) x where coalesce(x, '') <> '' loop
    v := null;
    select x into v from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) x where tally_post_id_match(tally_fincom_id(x), x->>'id', pid) limit 1;
    if v is null then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'state', 'notin', 'error', 'That posting does not carry this entry. Nothing was changed.')); continue;
    end if;
    eid := v->>'id'; fid := tally_fincom_id(v);
    -- (247) a record closed as a duplicate in FinCom: skipped and said; the others go on
    if exists (select 1 from tally_post_register cr where cr.firm_id = f and cr.fincom_id = fid and cr.closed_at is not null and cr.closed_as = 'duplicate') then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'closed', 'error', 'Closed as a duplicate in FinCom: not sent. Reopen it first if it is not in Tally.')); continue;
    end if;
    if fid = any(go_f) then continue; end if;   -- (the same entry asked twice: decided once)
    select x.accepted_at into acc from tally_post_ids x where x.job_id = p_job and x.live and tally_post_id_match(x.fincom_id, x.entry_id, pid) limit 1;
    if not found then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'notheld', 'error', 'That posting does not hold this entry any more, so there is nothing to release. Nothing was changed.')); continue;
    end if;
    if exists (select 1 from tally_post_ids o where o.firm_id = f and o.fincom_id = fid and o.live and o.job_id <> p_job)
       or exists (select 1 from tally_post_resend_reserved(f) rr where rr.fincom_id = fid and rr.job_id <> p_job) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'elsewhere', 'error', 'Another posting holds this entry; it is not sent twice. Nothing was changed.')); continue;
    end if;
    select vv.vtype, vv.vno, vv.day into r from tally_vouchers vv join tally_companies t on t.book_id = vv.book_id
     where t.firm_id = f and t.client_id = j.client_id and lower(tally_nm(t.company)) = lower(tally_nm(j.company))
       and vv.fincom_id = fid and vv.source <> 'fincom' and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)     -- 251
     order by vv.day desc, vv.vno limit 1;
    if found then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'there', 'vtype', r.vtype, 'vno', r.vno, 'day', r.day,
        'error', 'FinCom''s copy of Tally has it as a regular entry; nothing was sent.')); continue;
    end if;
    if bk is null then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'none', 'error', 'This company is not linked to a Tally company in FinCom, so FinCom''s copy cannot tell. Nothing was sent.')); continue;
    end if;
    select count(*), count(*) filter (where vv.deleted_at is not null),
           count(*) filter (where vv.deleted_at is null and coalesce(vv.optional, false) and not coalesce(vv.cancelled, false)), max(vv.deleted_at)
      into n_all, n_del, n_opt, max_del
      from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom';     -- 251
    if n_all = 0 then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'none', 'error', 'FinCom''s copy of Tally has no entry carrying this FinCom id, so it cannot tell whether it is in Tally. Nothing was sent.')); continue;
    end if;
    st := case when n_del > 0 then 'deleted' when n_opt > 0 then 'optional' else 'cancelled' end;
    select greatest(acc, j.taken_at, j.first_taken_at,
                    (select case when x->>'sentAt' ~ '^\d{4}-\d\d-\d\dT' then (x->>'sentAt')::timestamptz end
                       from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) x where x->>'id' = eid limit 1))
      into last_send;
    if acc is not null and (max_del is null or max_del <= acc) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'unsure', 'copy', st, 'error', unsure)); continue;
    end if;
    select greatest(max_del, (select max(w.seen_at) from tally_voucher_versions w where w.book_id = bk and w.tally_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')))     -- 251
      into rep;
    if exists (select 1 from tally_post_marks m where m.job_id = p_job and m.entry_id = eid and m.action = 'released' and m.at > coalesce(rep, '-infinity'::timestamptz)) then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'unsure', 'copy', st, 'error', unsure)); continue;
    end if;
    fresh := last_send is not null and (
               exists (select 1 from tally_recorder_lines rl where rl.book_id = bk and rl.state = 'applied' and coalesce(rl.applied_at, rl.received_at) > last_send)
            or exists (select 1 from tally_days d where d.book_id = bk and d.at > last_send and d.day in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')))     -- 251
         and not exists (select 1 from tally_recorder_lines h where h.book_id = bk and h.state in ('held', 'fetching')
                           and (h.object_guid in (select vv.guid from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')     -- 251
                                or h.vch_date in (select vv.day from tally_vouchers vv where vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom')));     -- 251
    if not fresh then
      out := out || jsonb_build_array(jsonb_build_object('id', pid, 'eid', eid, 'state', 'unsure', 'copy', st, 'error', unsure)); continue;
    end if;
    go_f := go_f || fid; go_e := go_e || eid; go_s := go_s || st; go_p := go_p || pid;
  end loop;
  if coalesce(array_length(go_f, 1), 0) = 0 then
    return jsonb_build_object('ok', true, 'job', p_job, 'resent', false, 'n', 0, 'items', out);
  end if;
  -- 2. each one to go released (as 219), then the posting handed back once for all of them
  for i in 1 .. array_length(go_f, 1) loop
    why := 'FinCom''s copy of Tally shows it ' || case go_s[i] when 'deleted' then 'deleted in Tally' when 'optional' then 'only as an Optional voucher' else 'only as a cancelled voucher' end
           || ' (' || to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST): posted again';
    perform tally_post_release_core(f, auth.uid(), p_job, go_p[i], why);
  end loop;
  select * into j from tally_post_jobs where id = p_job;
  review := tally_post_job_accepted(p_job, j.results, j.items) is not null;
  if not review then
    update tally_post_jobs set resend_only = to_jsonb(go_e), status = 'waiting', checking = false, taken_at = null,
           attempts = coalesce(attempts, 0) + 1, updated_at = now(),
           message = left('FinCom''s copy of Tally shows ' || array_length(go_e, 1) || case when array_length(go_e, 1) = 1 then ' entry' else ' entries' end
                          || ' of this posting deleted in Tally (or only Optional or cancelled): posted again (those alone)', 500)
     where id = p_job;
  end if;
  for i in 1 .. array_length(go_f, 1) loop
    out := out || jsonb_build_array(jsonb_build_object('id', go_p[i], 'eid', go_e[i], 'state', go_s[i], 'released', true, 'resent', not review)
                 || case when review then jsonb_build_object('review', true, 'error', 'Released, but another entry of that posting needs a person first, so it was not sent yet.') else '{}'::jsonb end);
  end loop;
  return jsonb_build_object('ok', true, 'job', p_job, 'resent', not review, 'n', array_length(go_f, 1), 'items', out);
end $function$;
$x251$;
  comment on function public.tally_post_copy_resend_many(uuid, text[]) is 'tally post copy resend many (migration 251)';
  revoke all on function public.tally_post_copy_resend_many(uuid, text[]) from public, anon;
  grant execute on function public.tally_post_copy_resend_many(uuid, text[]) to authenticated, service_role;
end $w251$;

-- tally_post_person_resend (staging's text, from migration 247; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_post_person_resend(uuid,text,boolean)') is null then raise notice 'migration 251: tally_post_person_resend is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_post_person_resend(p_job uuid, p_id text, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); cl text; j tally_post_jobs%rowtype; v jsonb; eid text; fid text; bk uuid; n_all int; n_del int; n_opt int;
  r record; st text; why text; held text; acc timestamptz; copy jsonb;
begin
  if f is null or not can_write() then
    raise exception 'only a member of the firm who may post (an owner or staff) can post this again' using errcode = '42501'; end if;
  -- (219's checks and locks, unchanged) enqueue_core's lock for the firm and client first (184's order), then the posting's row
  select x.client_id into cl from tally_post_jobs x where x.id = p_job and x.firm_id = f;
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
  select x into v from jsonb_array_elements(coalesce(j.payload->'vouchers', '[]'::jsonb)) x where tally_post_id_match(tally_fincom_id(x), x->>'id', p_id) limit 1;
  if v is null then raise exception 'the entry % is not in this posting', p_id; end if;
  eid := v->>'id'; fid := tally_fincom_id(v);
  -- (247) a record closed as a duplicate in FinCom is never posted again from here: a person reopens it first
  if exists (select 1 from tally_post_register cr where cr.firm_id = f and cr.fincom_id = fid and cr.closed_at is not null and cr.closed_as = 'duplicate') then
    return jsonb_build_object('ok', false, 'state', 'closed', 'job', p_job, 'id', eid, 'error', 'This entry was closed as a duplicate in FinCom, so it was not sent. Reopen it first if it is not in Tally.');
  end if;
  -- the posting must hold the entry now (its own live id row)
  select i.accepted_at into acc from tally_post_ids i where i.job_id = p_job and i.live and tally_post_id_match(i.fincom_id, i.entry_id, p_id) limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'state', 'notheld', 'job', p_job, 'id', eid, 'error', 'That posting does not hold this entry any more, so there is nothing to release. Nothing was changed.');
  end if;
  if exists (select 1 from tally_post_ids o where o.firm_id = f and o.fincom_id = fid and o.live and o.job_id <> p_job)
     or exists (select 1 from tally_post_resend_reserved(f) rr where rr.fincom_id = fid and rr.job_id <> p_job) then
    return jsonb_build_object('ok', false, 'state', 'elsewhere', 'job', p_job, 'id', eid, 'error', 'Another posting holds this entry; it is not sent twice. Nothing was changed.');
  end if;
  held := tally_post_job_blocked(p_job);
  if held is not null then
    return jsonb_build_object('ok', false, 'state', 'blocked', 'job', p_job, 'id', eid, 'error', left('Posting into Tally is not allowed for this posting now: ' || held, 500));
  end if;
  -- (not 219's decision) what FinCom's copy of Tally shows, for the page's line only
  select vv.vtype, vv.vno, vv.day into r from tally_vouchers vv join tally_companies t on t.book_id = vv.book_id
   where t.firm_id = f and t.client_id = j.client_id and lower(tally_nm(t.company)) = lower(tally_nm(j.company))
     and vv.fincom_id = fid and vv.source <> 'fincom' and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)     -- 251
   order by vv.day desc, vv.vno limit 1;
  if found then
    copy := jsonb_build_object('copy', 'there', 'vtype', r.vtype, 'vno', r.vno, 'day', r.day);
  else
    select l.book_id into bk from tally_links l where l.firm_id = f and l.client_id = j.client_id and l.state = 'linked'
       and lower(tally_nm(l.company_name)) = lower(tally_nm(j.company)) order by l.linked_at desc nulls last, l.book_id limit 1;
    select count(*), count(*) filter (where vv.deleted_at is not null),
           count(*) filter (where vv.deleted_at is null and coalesce(vv.optional, false) and not coalesce(vv.cancelled, false))
      into n_all, n_del, n_opt
      from tally_vouchers vv where bk is not null and vv.book_id = bk and vv.fincom_id = fid and vv.source <> 'fincom';     -- 251
    copy := jsonb_build_object('copy', case when coalesce(n_all, 0) = 0 then 'none' when n_del > 0 then 'deleted' when n_opt > 0 then 'optional' else 'cancelled' end);
  end if;
  copy := copy || jsonb_build_object('posted_at', coalesce(acc, j.first_taken_at, j.taken_at, j.created_at));
  -- live in the copy and no REMOTEID of FinCom's in the stored voucher: a resend would double it; the person decides
  if copy->>'copy' = 'there' and strpos(coalesce(v->>'xml', ''), ' REMOTEID="FinCom-') = 0 and not coalesce(p_force, false) then
    return jsonb_build_object('ok', false, 'state', 'there_ask', 'job', p_job, 'id', eid,
      'error', 'FinCom''s copy of Tally shows this posted, and it was sent without the mark that lets Tally alter it: sent again it would be in Tally twice. Nothing was changed.') || copy;
  end if;
  -- then exactly what 219 does
  why := 'Posted again by ' || coalesce(nullif(tally_member_name(f, auth.uid()), ''), 'a member') || ' (Not in Tally? Post again)';
  perform tally_post_release_core(f, auth.uid(), p_job, p_id, why);
  -- 36b's guard: an entry Tally accepted that nobody settled keeps the posting from the bridge
  select * into j from tally_post_jobs where id = p_job;
  if tally_post_job_accepted(p_job, j.results, j.items) is not null then
    return jsonb_build_object('ok', true, 'state', 'review', 'job', p_job, 'id', eid, 'released', true, 'resent', false, 'review', true,
      'error', 'Released, but another entry of that posting needs a person first, so it was not sent yet.') || copy;
  end if;
  update tally_post_jobs set resend_only = jsonb_build_array(eid), status = 'waiting', checking = false, taken_at = null,
         attempts = coalesce(attempts, 0) + 1, updated_at = now(), message = left(why || ' (this entry alone)', 500)
   where id = p_job;
  return jsonb_build_object('ok', true, 'state', 'resent', 'job', p_job, 'id', eid, 'released', true, 'resent', true, 'why', why) || copy;
end $function$;
$x251$;
  comment on function public.tally_post_person_resend(uuid, text, boolean) is 'tally post person resend (migration 251)';
  revoke all on function public.tally_post_person_resend(uuid, text, boolean) from public, anon;
  grant execute on function public.tally_post_person_resend(uuid, text, boolean) to authenticated, service_role;
end $w251$;

-- tally_post_parked_resend (staging's text, from migration 237; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_post_parked_resend(uuid,text[])') is null then raise notice 'migration 251: tally_post_parked_resend is not here: skipped'; return; end if;
  execute $x251$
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
       and vv.fincom_id = fid and vv.source <> 'fincom' and vv.deleted_at is null and not coalesce(vv.cancelled, false) and not coalesce(vv.optional, false)     -- 251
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
$x251$;
  comment on function public.tally_post_parked_resend(uuid, text[]) is 'tally post parked resend (migration 251)';
  revoke all on function public.tally_post_parked_resend(uuid, text[]) from public, anon;
  grant execute on function public.tally_post_parked_resend(uuid, text[]) to authenticated, service_role;
end $w251$;

-- tally_post_register_dup_verdicts (staging's text, from migration 247; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_post_register_dup_verdicts(uuid,text)') is null then raise notice 'migration 251: tally_post_register_dup_verdicts is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_post_register_dup_verdicts(p_firm uuid, p_client text)
returns table (register_id bigint, fincom_id text, verdict text, n integer, match_fincom_id text, vch_type text, vch_no text, vch_date date, guid text,
               deleted_vno text, deleted_at timestamptz, own_ledger text, twin_ledger text, twin_book uuid, why text, first_ledger text)
language sql stable security definer set search_path = public, pg_temp as $fn$
  with g as (
    select r.*, coalesce(r.book_id, tally_post_register_book(r.firm_id, r.company)) as bk,
           exists (select 1 from tally_post_register_history h where h.register_id = r.id and h.source = 'fincom' and h.note like 'reopened by FinCom:%') as twin_gone
      from tally_post_register r
     where r.firm_id = p_firm and r.client_id = p_client and r.closed_at is null and r.state in ('needs_review', 'refused')
  ), mine as (
    -- the voucher FinCom sent for it (its posting's payload): the party, the number, the bank ledger and the bank line
    select g.id, pv.xml,
           tally_post_register_xml_tag(pv.xml, 'PARTYLEDGERNAME') as party,
           coalesce(tally_post_register_xml_tag(pv.xml, 'VOUCHERNUMBER'), nullif(btrim(g.vch_no), '')) as no,
           tally_post_register_xml_bank(pv.xml) as bank,
           tally_post_register_line_text(tally_post_register_xml_tag(pv.xml, 'NARRATION')) as line,
           -- (second review) the bank of an EARLIER send of this entry (another posting that carried its FinCom id)
           (select tally_post_register_xml_bank(v2->>'xml') from tally_post_ids i2 join tally_post_jobs j2 on j2.id = i2.job_id,
                   jsonb_array_elements(case when jsonb_typeof(j2.payload->'vouchers') = 'array' then j2.payload->'vouchers' else '[]'::jsonb end) v2
             where i2.firm_id = g.firm_id and i2.fincom_id = g.fincom_id and i2.job_id is distinct from g.job_id
               and v2->>'id' in (coalesce(nullif(i2.entry_id, ''), i2.fincom_id), i2.fincom_id) and tally_post_register_xml_bank(v2->>'xml') is not null
             order by j2.created_at limit 1) as first_bank
      from g left join lateral (
        select v->>'xml' as xml from tally_post_jobs j,
               jsonb_array_elements(case when jsonb_typeof(j.payload->'vouchers') = 'array' then j.payload->'vouchers' else '[]'::jsonb end) v
         where j.id = g.job_id and v->>'id' in (coalesce(g.entry_id, g.fincom_id), g.fincom_id) limit 1) pv on true
  ), own as (
    -- the record's own voucher in FinCom's copy of Tally: live first, else the newest deleted
    select g.id, ov.guid, ov.vno, ov.party, ov.deleted_at, coalesce(tally_post_register_vlive(ov), false) as live
      from g left join lateral (
        select tv.* from tally_vouchers tv where tv.book_id = g.bk and tv.fincom_id in (g.fincom_id, coalesce(g.entry_id, g.fincom_id)) and tv.source <> 'fincom'     -- 251
         order by tally_post_register_vlive(tv) desc, tv.deleted_at desc nulls last limit 1) ov on true
  ), fresh as (
    -- the Day Book copy of the entry's date was read after it was last sent or refused
    select g.id, exists (select 1 from tally_period_days p where p.book_id = g.bk and p.day = g.vch_date
                          and greatest(p.done_at, p.counted_at, p.upload_at) > greatest(g.sent_at, g.queued_at, g.settled_at, g.changed_at)) as ok
      from g
  ), cand as (
    -- every other record of the client in Tally, alike, with its live voucher: exact (same date and amount) or near
    select g.id as gid, c.fincom_id as cfid, cv.guid as cguid, coalesce(nullif(cv.vno, ''), c.vch_no) as cno, c.vch_type as ctype, c.vch_date as cdate,
           nullif(btrim(cv.party), '') as cledger, (c.vch_date = g.vch_date and c.amount = g.amount) as exact,
           case
             -- (a) a sales invoice: number, party, date, amount, all known on both sides
             when g.kind = 'sales' then m.no is not null and m.party is not null and nullif(btrim(cv.vno), '') is not null and nullif(btrim(cv.party), '') is not null
                                        and lower(btrim(cv.vno)) = lower(m.no) and lower(btrim(cv.party)) = lower(m.party)
             -- (b) a bank or card line: the bank line and the bank / card ledger, known on both sides (a voucher posted to a
             -- bank ledger names it as its party in Tally's Day Book)
             when g.kind = 'bank' then m.bank is not null and m.line is not null and nullif(btrim(cv.party), '') is not null
                                       and lower(btrim(cv.party)) = lower(m.bank) and tally_post_register_line_text(cv.narration) = m.line
             else false end as proven
      from g join own on own.id = g.id join mine m on m.id = g.id
      join tally_post_register c on c.firm_id = g.firm_id and c.client_id = g.client_id and c.state = 'in_tally' and c.closed_at is null and c.id <> g.id
                                and c.kind is not distinct from g.kind and lower(btrim(c.vch_type)) = lower(btrim(g.vch_type))
                                and coalesce(c.book_id, tally_post_register_book(c.firm_id, c.company)) = g.bk
                                and c.vch_date between g.vch_date - 3 and g.vch_date + 3 and abs(c.amount - g.amount) <= 1
                                and (c.vch_date = g.vch_date or c.amount = g.amount)
      join lateral (select tv.* from tally_vouchers tv where tv.book_id = g.bk and tv.fincom_id in (c.fincom_id, coalesce(c.entry_id, c.fincom_id)) and tv.source <> 'fincom'     -- 251
                      and tally_post_register_vlive(tv) limit 1) cv on true
     where not own.live and g.vch_date is not null and g.amount is not null
       -- a twin is not one when what is known of both says it is another entry: another bank line, another invoice number
       and (g.kind is distinct from 'bank' or m.line is null or tally_post_register_line_text(cv.narration) is null or m.line = tally_post_register_line_text(cv.narration))
       and (g.kind = 'bank' or m.no is null or nullif(btrim(c.vch_no), '') is null or lower(m.no) = lower(btrim(c.vch_no)))
  ), agg as (
    select gid, count(*) filter (where exact) as n_exact, count(*) as n_all, bool_and(proven) filter (where exact) as proven,
           (array_agg(cledger order by cfid) filter (where exact))[1] as cledger,
           (array_agg(cfid order by cfid) filter (where exact))[1] as cfid, (array_agg(cguid order by cfid) filter (where exact))[1] as cguid,
           (array_agg(cno order by cfid) filter (where exact))[1] as cno, (array_agg(ctype order by cfid) filter (where exact))[1] as ctype,
           (array_agg(cdate order by cfid) filter (where exact))[1] as cdate,
           (array_agg(cno order by exact desc, cfid))[1] as any_no, (array_agg(ctype order by exact desc, cfid))[1] as any_type, (array_agg(cdate order by exact desc, cfid))[1] as any_date
      from cand group by gid
  ), shared as (
    -- a voucher two open records point at: neither is proven
    select cguid, count(*) as k from cand where exact group by cguid
  ), rd as (
    -- (second review) a bank line whose bank was re-addressed: an earlier send (another posting, or the copy Tally had and
    -- lost) went to another bank ledger than the latest. Never proven: the person decides
    select g.id, case when g.kind = 'bank' and m.bank is not null then
             (select x from (values (m.first_bank), (case when own.guid is not null and not own.live then nullif(btrim(own.party), '') end)) e(x)
               where x is not null and lower(x) <> lower(m.bank) limit 1) end as first
      from g join own on own.id = g.id join mine m on m.id = g.id
  )
  select g.id as register_id, g.fincom_id,
         case when own.live then 'in_tally'
              when a.n_exact = 1 and coalesce(s.k, 0) = 1 and a.proven and fr.ok and rd.first is null then 'duplicate'
              when a.gid is not null then 'possible'
              when g.twin_gone then 'twin_gone'
              when own.guid is not null and own.deleted_at is not null then 'deleted' end as verdict,
         coalesce(a.n_all, 0)::int as n,
         case when a.n_exact = 1 then a.cfid end as match_fincom_id,
         case when own.live then g.vch_type else coalesce(a.ctype, a.any_type) end as vch_type,
         case when own.live then own.vno else coalesce(a.cno, a.any_no) end as vch_no,
         case when own.live then g.vch_date else coalesce(a.cdate, a.any_date) end as vch_date,
         case when own.live then own.guid else a.cguid end as guid,
         case when not own.live and own.deleted_at is not null then own.vno end as deleted_vno,
         case when not own.live then own.deleted_at end as deleted_at,
         case when g.kind = 'bank' then m.bank else m.party end as own_ledger, a.cledger as twin_ledger, g.bk as twin_book,
         case when a.gid is null then null
              when a.n_exact = 0 then 'near'
              when a.n_exact > 1 or coalesce(s.k, 0) > 1 then 'many'
              when rd.first is not null then 'readdressed'
              when g.kind = 'bank' and m.bank is not null and a.cledger is not null and lower(m.bank) <> lower(a.cledger) then 'other_ledger'
              when not coalesce(a.proven, false) then 'not_proven'
              when not fr.ok then 'stale' end as why,
         rd.first as first_ledger
    from g join own on own.id = g.id join mine m on m.id = g.id join fresh fr on fr.id = g.id join rd on rd.id = g.id
         left join agg a on a.gid = g.id left join shared s on s.cguid = a.cguid
   where own.live or a.gid is not null or g.twin_gone or (own.guid is not null and own.deleted_at is not null)
$fn$;
$x251$;
  comment on function public.tally_post_register_dup_verdicts(uuid, text) is 'tally post register dup verdicts (migration 251)';
  revoke all on function public.tally_post_register_dup_verdicts(uuid, text) from public, anon, authenticated;
  grant execute on function public.tally_post_register_dup_verdicts(uuid, text) to service_role;
end $w251$;

-- tally_post_register_settle_book (staging's text, from migration 111; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_post_register_settle_book(uuid)') is null then raise notice 'migration 251: tally_post_register_settle_book is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_post_register_settle_book(p_book uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare b record; g record; l record; v record; n integer := 0;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  select bk.book_id, bk.firm_id, bk.company into b from tally_books bk where bk.book_id = p_book;
  if b.book_id is null then return jsonb_build_object('ok', false, 'error', 'no such book'); end if;
  for g in select r.* from tally_post_register r
            where r.firm_id = b.firm_id and (r.book_id = p_book or (r.book_id is null and lower(coalesce(r.company, '')) = lower(coalesce(b.company, ''))))
              and (r.state in ('sent', 'needs_review', 'refused') or (r.state = 'in_tally' and r.id_inferred)) loop
    select ln.id, ln.master_id, ln.vch_no, ln.object_guid into l from tally_recorder_lines ln
     where ln.book_id = p_book and ln.event in ('created', 'altered', 'imported') and ln.state <> 'failed' and ln.payload ? 'fid'
       and (ln.payload->>'fid') in (g.fincom_id, coalesce(g.entry_id, g.fincom_id))
     order by ln.id desc limit 1;
    if l.id is null then
      select ln.id, ln.master_id, ln.vch_no, ln.object_guid into l from tally_recorder_lines ln
       where ln.book_id = p_book and ln.event in ('created', 'altered', 'imported') and ln.state <> 'failed'
         and coalesce(ln.payload->>'remoteGuid', ln.payload->>'remote_guid', '') <> ''
         and coalesce(ln.payload->>'remoteGuid', ln.payload->>'remote_guid') in (g.fincom_id, coalesce(g.entry_id, g.fincom_id))
       order by ln.id desc limit 1;
    end if;
    if l.id is not null then
      if tally_post_register_put(g.id, 'in_tally', 'recorder', null, g.job_id, nullif(l.master_id, ''), false, null,
           'the add-on''s line ' || l.id || ' (' || coalesce(nullif(l.vch_no, ''), 'no number') || ')', false, jsonb_build_object('vch_no', l.vch_no)) then
        update tally_post_register set vch_no = coalesce(nullif(l.vch_no, ''), vch_no) where id = g.id;
        n := n + 1;
      end if;
      continue;
    end if;
    select tv.guid, tv.vno into v from tally_vouchers tv
     where tv.book_id = p_book and tv.fincom_id in (g.fincom_id, coalesce(g.entry_id, g.fincom_id)) and tv.source <> 'fincom' and tv.deleted_at is null and not coalesce(tv.cancelled, false)     -- 251
     limit 1;
    if v.guid is not null then
      if tally_post_register_put(g.id, 'in_tally', 'daybook', null, g.job_id, case when g.state = 'in_tally' then g.master_id end, g.state = 'in_tally' and g.id_inferred, null,
           'in the Day Book (' || coalesce(nullif(v.vno, ''), 'no number') || ')', false) then
        update tally_post_register set vch_no = coalesce(nullif(v.vno, ''), vch_no) where id = g.id;
        n := n + 1;
      end if;
    end if;
    l := null; v := null;
  end loop;
  return jsonb_build_object('ok', true, 'settled', n);
end $fn$;
$x251$;
  comment on function public.tally_post_register_settle_book(uuid) is 'tally post register settle book (migration 251)';
  revoke all on function public.tally_post_register_settle_book(uuid) from public, anon, authenticated;
  grant execute on function public.tally_post_register_settle_book(uuid) to service_role;
end $w251$;

-- tally_post_recheck_step (staging's text, from migration 202; every changed line marked 251)
do $w251$
begin
  if to_regprocedure('public.tally_post_recheck_step(uuid,text)') is null then raise notice 'migration 251: tally_post_recheck_step is not here: skipped'; return; end if;
  execute $x251$
create or replace function public.tally_post_recheck_step(p_job uuid, p_mode text default 'both')
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  j tally_post_jobs%rowtype; w tally_post_windows%rowtype; cur tally_sync_cursor%rowtype; complete boolean := false; bk uuid;
  me constant uuid := '00000000-0000-0000-0000-000000000200';
  at_ text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
  day_ text := to_char(now() at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') || ' IST';
  e jsonb; skm jsonb; res jsonb; its jsonb; hit jsonb; n_in int := 0; n_out int := 0; n_pick int := 0; n_kept int := 0; n_wrong int := 0; n_asked int := 0; n_person int := 0;
  lt0 text; k_ int; byfid jsonb; vchm jsonb; pvm jsonb; rim jsonb; fem jsonb; vdm jsonb; ladm jsonb; days date[]; dk jsonb; byeid jsonb; outc jsonb;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'service role only' using errcode = '42501'; end if;
  select * into j from tally_post_jobs where id = p_job for no key update skip locked;
  if not found then return jsonb_build_object('ok', true, 'job', p_job, 'busy', true); end if;
  -- a posting being sent, or held for checking (200 settles that), is looked at later
  if j.status in ('waiting', 'taken', 'running') or (j.status = 'done' and coalesce(j.checking, false)) then
    update tally_post_rechecks set next_at = now() + interval '10 minutes' where job_id = p_job and state = 'open' and next_at <= now();
    return jsonb_build_object('ok', true, 'job', p_job, 'later', true);
  end if;
  if p_mode = 'apply' then
    -- (the sixth review) the judging done in the transaction before (its plan, made within 10 minutes), applied now: only the
    -- entries still to recheck (their recheck open, their register record still needing review in this posting); every
    -- write below is guarded again as written (released only while nothing of Tally's came; the counts must agree)
    select p.e, p.complete into e, complete from tally_post_recheck_plans p where p.job_id = p_job and p.at > now() - interval '10 minutes';
    delete from tally_post_recheck_plans where job_id = p_job;
    if e is null then return jsonb_build_object('ok', true, 'job', p_job, 'idle', true, 'noplan', true); end if;
    e := coalesce((select jsonb_agg(x order by x->>'fid') from jsonb_array_elements(e) x
                     join tally_post_rechecks r on r.job_id = p_job and r.fincom_id = x->>'fid' and r.state = 'open'
                     left join tally_post_register g on g.firm_id = j.firm_id and g.fincom_id = x->>'fid'
                    where x->>'cls' = 'settled' or (g.state = 'needs_review' and g.job_id = p_job)), '[]'::jsonb);
  else
  -- FinCom's read of the linked company complete since the posting (as 200: the book's match at or above the window's a1)
  select * into w from tally_post_windows where job_id = p_job;
  if w.id is not null then
    select * into cur from tally_sync_cursor where book_id = w.book_id;
    complete := cur.book_id is not null and cur.match_alter is not null and cur.match_alter >= w.a1 and cur.match_start is not distinct from cur.start_at
                and cur.match_at is not null and cur.match_at >= w.at;
  end if;
  bk := tally_post_register_book(j.firm_id, j.company);
  -- the posting's vouchers, results and items by id, each worked out once into a map and looked up by key (a join of
  -- them to the entries was planned row by row: 20,000 x 2,000)
  -- (the due entries' ids first: the maps hold only theirs)
  select coalesce(jsonb_object_agg(k.k, true), '{}'::jsonb) into dk from (
    select x.fincom_id, coalesce(nullif(i.entry_id, ''), i.fincom_id) as eid from tally_post_rechecks x join tally_post_ids i on i.job_id = x.job_id and i.fincom_id = x.fincom_id
     where x.job_id = p_job and x.state = 'open' and x.next_at <= now() order by x.fincom_id limit 1000) z cross join lateral (values (z.fincom_id), (z.eid)) k(k);
  select coalesce(jsonb_object_agg(z.id, z.xml), '{}'::jsonb) into pvm from (
    select distinct on (v0->>'id') v0->>'id' as id, v0->>'xml' as xml
      from jsonb_array_elements(case when jsonb_typeof(j.payload->'vouchers') = 'array' then j.payload->'vouchers' else '[]'::jsonb end) v0
     where jsonb_typeof(v0) = 'object' and dk ? (v0->>'id') order by v0->>'id') z;
  select coalesce(jsonb_object_agg(z.id, z.a), '{}'::jsonb) into rim from (
    select x->>'id' as id, jsonb_agg(x) as a from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end
                                                              || case when jsonb_typeof(j.items) = 'array' then j.items else '[]'::jsonb end) x
     where jsonb_typeof(x) = 'object' and dk ? (x->>'id') group by x->>'id') z;
  -- the due entries' own fields as the posting carried them (date, type, number, party, amount: the Day Book's fields), by
  -- entry; then the Day Book of the linked company for those days (its vouchers by GUID, and their GUIDs by day and amount)
  select coalesce(jsonb_object_agg(z.fid, jsonb_build_object('day', z.day, 'vtype', z.vtype, 'vno', z.vno, 'party', z.party, 'amt', trim_scale(z.amt)::text)), '{}'::jsonb) into fem from (
    select d0.fid,
           to_date(nullif(substring(vx.xml from '<DATE>(\d{8})</DATE>'), ''), 'YYYYMMDD') as day,
           lower(btrim(coalesce(nullif(substring(vx.xml from 'VCHTYPE="([^"]*)"'), ''), substring(vx.xml from '<VOUCHERTYPENAME>([^<]*)</VOUCHERTYPENAME>'), ''))) as vtype,
           nullif(btrim(coalesce(substring(vx.xml from '<VOUCHERNUMBER>([^<]*)</VOUCHERNUMBER>'), '')), '') as vno,
           nullif(lower(btrim(replace(replace(replace(coalesce(substring(vx.xml from '<PARTYLEDGERNAME>([^<]*)</PARTYLEDGERNAME>'), ''), '&amp;', '&'), '&apos;', ''''), '&quot;', '"'))), '') as party,
           (select max(abs(m.a[1]::numeric)) from regexp_matches(coalesce(vx.xml, ''), '<AMOUNT>\s*(-?\d{1,15}(?:\.\d{1,4})?)\s*</AMOUNT>', 'g') as m(a)) as amt
      from (select x.fincom_id fid, coalesce(nullif(i.entry_id, ''), i.fincom_id) eid from tally_post_rechecks x join tally_post_ids i on i.job_id = x.job_id and i.fincom_id = x.fincom_id
             where x.job_id = p_job and x.state = 'open' and x.next_at <= now() order by x.fincom_id limit 1000) d0
      cross join lateral (select coalesce(pvm ->> d0.eid, pvm ->> d0.fid) as xml) vx) z;
  days := array(select distinct (e0.value ->> 'day')::date from jsonb_each(fem) e0 where e0.value ->> 'day' is not null and e0.value ->> 'amt' is not null);
  select coalesce(jsonb_object_agg(v.guid, jsonb_build_object('vtype', lower(btrim(v.vtype)), 'vno', nullif(btrim(v.vno), ''), 'party', lower(btrim(v.party)), 'fid', v.fincom_id)), '{}'::jsonb)
    into vdm from tally_vouchers v where v.book_id = bk and v.day = any(days) and not v.cancelled and not v.optional and v.deleted_at is null and v.source <> 'fincom';     -- 251
  select coalesce(jsonb_object_agg(z.k, z.g), '{}'::jsonb) into ladm from (
    select l.day::text || '|' || trim_scale(abs(l.amount))::text as k, jsonb_agg(distinct l.guid) as g
      from jsonb_object_keys(vdm) g(guid) join tally_lines l on l.book_id = bk and l.guid = g.guid group by 1) z;   -- (each voucher's lines by its key)
  with d as materialized (   -- due, and still needing review in this posting
    select x.fincom_id fid, coalesce(nullif(i.entry_id, ''), i.fincom_id) eid, x.since, x.tries, i.matched_at, coalesce(nullif(i.matched_vch, ''), nullif(i.matched_mid, '')) mvch, nullif(i.matched_mid, '') mid,
           i.accepted_at, nullif(i.reply_vch, '') reply_vch, nullif(i.batch_end, '') batch_end, i.released_at, (r.state = 'needs_review' and r.job_id = p_job) as still
      from tally_post_rechecks x
      join tally_post_ids i on i.job_id = x.job_id and i.fincom_id = x.fincom_id
      left join tally_post_register r on r.firm_id = x.firm_id and r.fincom_id = x.fincom_id
     where x.job_id = p_job and x.state = 'open' and x.next_at <= now()
     order by x.fincom_id limit 1000),
  -- (b) FinCom's read of the Day Book: each entry's candidates by its day and amount (the maps worked out above), and
  -- whether each is like it in type, party and number (when the entry has one): looked up by key, never joined
  cand as materialized (
    select d.fid, g.guid, vdm -> g.guid ->> 'vno' as vno,
           ((vdm -> g.guid ->> 'vtype') = (fem -> d.fid ->> 'vtype') and (fem -> d.fid ->> 'vno' is null or (vdm -> g.guid ->> 'vno') = (fem -> d.fid ->> 'vno'))
            and (fem -> d.fid ->> 'party' is null or (vdm -> g.guid ->> 'party') = (fem -> d.fid ->> 'party'))
            and (vdm -> g.guid ->> 'fid' is null or (vdm -> g.guid ->> 'fid') = d.fid)) as alike
      from d cross join lateral jsonb_array_elements_text(coalesce(ladm -> ((fem -> d.fid ->> 'day') || '|' || (fem -> d.fid ->> 'amt')), '[]'::jsonb)) g(guid)
     where vdm ? g.guid),
  cs as (select cand.fid, count(*) filter (where cand.alike) as n_alike, count(*) as n_loose,
                (array_agg(coalesce(cand.vno, cand.guid) order by cand.guid) filter (where cand.alike))[1] as vch,
                string_agg(coalesce(cand.vno, cand.guid), ', ' order by cand.guid) as vchs
           from cand group by cand.fid),
  lc as (select distinct on (k.entry_id) k.entry_id, k.id, k.state, k.asked_at, k.checked_at, k.checked_bridge, k.checked_device, coalesce(k.given_up_at, k.checked_at, k.last_try_at, k.asked_at) as c_last
           from tally_post_checks k where k.job_id = p_job order by k.entry_id, k.id desc),
  pm as (select m.entry_id, max(m.at) as at from tally_post_marks m where m.job_id = p_job and m.action = 'posted' group by m.entry_id),
  ev as (   -- what the posting's own results and items say Tally did with each (as 200 reads them): another company, or took it
    select r.fid, max(nullif(r.r->>'wrongCompany', '')) as wc,
           bool_or(lower(coalesce(r.r->>'accepted', '')) in ('true', 't', '1') or lower(coalesce(r.r->>'held', '')) in ('true', 't', '1')
                   or (coalesce(r.r->>'created', '') ~ '^\d+$' and (r.r->>'created')::int > 0) or (coalesce(r.r->>'altered', '') ~ '^\d+$' and (r.r->>'altered')::int > 0)
                   or coalesce(r.r->>'lastVchId', '') <> '' or coalesce(r.r->>'vchNumber', '') <> '' or coalesce(r.r->>'masterId', '') <> '' or coalesce(r.r->>'guid', '') <> ''
                   or coalesce(r.r->>'batchEnd', '') <> '' or (lower(coalesce(r.r->>'ok', '')) in ('true', 't', '1') and not coalesce(r.r->>'byItself', '') = 'true')) as took
      from (select d.fid, x.r from d cross join lateral jsonb_array_elements(coalesce(rim -> d.eid, '[]'::jsonb) || case when d.fid <> d.eid then coalesce(rim -> d.fid, '[]'::jsonb) else '[]'::jsonb end) x(r)) r
     group by r.fid),
  -- each kept as one object keyed by entry and looked up by key (joined, the planner took them row by row)
  csm as materialized (select coalesce(jsonb_object_agg(cs.fid, to_jsonb(cs)), '{}'::jsonb) as m from cs),
  evm as materialized (select coalesce(jsonb_object_agg(ev.fid, to_jsonb(ev)), '{}'::jsonb) as m from ev),
  lcm as materialized (select coalesce(jsonb_object_agg(lc.entry_id, to_jsonb(lc)), '{}'::jsonb) as m from lc),
  pmm as materialized (select coalesce(jsonb_object_agg(pm.entry_id, pm.at), '{}'::jsonb) as m from pm),
  dz as materialized (
    select d.*, z.cs_, z.ev_, z.lc_, z.pm_ from d
     cross join lateral (select (select csm.m from csm) -> d.fid as cs_, (select evm.m from evm) -> d.fid as ev_, (select lcm.m from lcm) -> d.eid as lc_, (select pmm.m from pmm) ->> d.eid as pm_) z),
  c0 as materialized (
    select dz.fid, dz.eid, dz.since, dz.tries, dz.matched_at, dz.mvch, dz.mid, dz.accepted_at, dz.reply_vch, dz.batch_end, dz.released_at, dz.still,
           coalesce((dz.cs_->>'n_alike')::int, 0) as n_alike, coalesce((dz.cs_->>'n_loose')::int, 0) as n_loose, dz.cs_->>'vch' as vch, dz.cs_->>'vchs' as vchs,
           dz.ev_->>'wc' as wc, coalesce((dz.ev_->>'took')::boolean, false) as took, (dz.lc_->>'id')::bigint as cid, dz.lc_->>'state' as cst, (dz.lc_->>'checked_at')::timestamptz as c_at,
           dz.lc_->>'checked_bridge' as cb, (dz.lc_->>'checked_device')::uuid as cd, (dz.lc_->>'c_last')::timestamptz as c_last, (dz.lc_->>'asked_at')::timestamptz as c_asked, dz.pm_::timestamptz as marked_at
      from dz),
  c as materialized (
    select c0.*,
           case when not coalesce(c0.still, false) or c0.released_at is not null then 'settled'
                when c0.matched_at is not null then 'in'
                when c0.n_alike = 1 then 'in'
                when c0.n_alike > 1 then 'pick'
                when c0.wc is not null then 'wrong'
                when c0.n_loose > 0 then 'kept'
                -- (the fourth review) its date or amount not read from the posting: FinCom's read of the Day Book cannot prove it is
                -- not there, so it is never sent again by itself: a person looks
                when fem -> c0.fid ->> 'day' is null or fem -> c0.fid ->> 'amt' is null then 'unread'
                when c0.cst = 'notseen' and c0.c_at > c0.since and complete and (c0.marked_at is null or c0.marked_at <= c0.c_asked)
                     and c0.accepted_at is null and c0.reply_vch is null and c0.batch_end is null and not c0.took
                     and tally_post_check_bridge_ok(p_job, c0.cd, c0.cb, true) then 'out'
                when c0.accepted_at is not null or c0.reply_vch is not null or c0.batch_end is not null or c0.took then 'kept'
                else 'wait' end as cls
      from c0)
  select coalesce(jsonb_agg(jsonb_build_object('fid', c.fid, 'eid', c.eid, 'cls', c.cls, 'tries', c.tries, 'since', c.since, 'cst', c.cst, 'c_last', c.c_last, 'cid', c.cid,
                                               'vch', coalesce(c.mvch, c.vch), 'mid', c.mid, 'vchs', c.vchs, 'n', c.n_alike, 'nl', c.n_loose, 'wc', c.wc, 'took', c.took,
                                               'by', case when c.matched_at is not null then 'readback' else 'content' end) order by c.fid), '[]'::jsonb)
    into e from c;
  if p_mode = 'judge' then
    -- (the sixth review) judged only: the plan kept for the next transaction (tally_post_work_then 'recheck'), nothing else written
    if jsonb_array_length(e) = 0 then return jsonb_build_object('ok', true, 'job', p_job, 'idle', true); end if;
    insert into tally_post_recheck_plans (job_id, e, complete, at) values (p_job, e, complete, now())
      on conflict (job_id) do update set e = excluded.e, complete = excluded.complete, at = excluded.at;
    return jsonb_build_object('ok', true, 'job', p_job, 'planned', jsonb_array_length(e));
  end if;
  end if;
  lt0 := current_setting('lock_timeout');
  perform set_config('lock_timeout', '300ms', true);
  begin

  if jsonb_array_length(e) = 0 then perform set_config('lock_timeout', lt0, true); return jsonb_build_object('ok', true, 'job', p_job, 'idle', true); end if;
  select count(*) filter (where x->>'cls' = 'in'), count(*) filter (where x->>'cls' = 'out'), count(*) filter (where x->>'cls' = 'pick'), count(*) filter (where x->>'cls' = 'kept'),
         count(*) filter (where x->>'cls' = 'wrong'), coalesce(jsonb_object_agg(x->>'fid', x->>'cls') filter (where x->>'cls' in ('in', 'out')), '{}'::jsonb),
         coalesce(jsonb_object_agg(x->>'fid', x->>'vch') filter (where x->>'cls' = 'in' and x->>'vch' is not null), '{}'::jsonb),
         coalesce(jsonb_object_agg(x->>'eid', x->>'cls') filter (where x->>'cls' in ('in', 'out')), '{}'::jsonb),
         coalesce(jsonb_object_agg(x->>'cid', true) filter (where x->>'cls' = 'out' and x->>'cid' is not null), '{}'::jsonb)
    into n_in, n_out, n_pick, n_kept, n_wrong, byfid, vchm, byeid, outc from jsonb_array_elements(e) x;

  -- found / released: the stamps on the posting's results and items, by itself (200's stamps; found by the Day Book's content
  -- says so); the posting's status as it was (a settled posting stays settled)
  if n_in + n_out > 0 then
    select coalesce(jsonb_object_agg(z.key, z.s), '{}'::jsonb) into skm from (
      select distinct on (k.key) k.key, x s from jsonb_array_elements(e) x cross join lateral (values (x->>'fid'), (x->>'eid')) k(key)
       where x->>'cls' in ('in', 'out') and k.key is not null order by k.key) z;
    with rr as materialized (select t.o, t.r, case when jsonb_typeof(t.r) = 'object' then skm -> (t.r->>'id') end as m
                               from jsonb_array_elements(case when jsonb_typeof(j.results) = 'array' then j.results else '[]'::jsonb end) with ordinality t(r, o))
    select coalesce(jsonb_agg(case when rr.m is null then rr.r else rr.r || tally_post_self_stamp('r', rr.m->>'cls', j.company, rr.m->>'vch', rr.m->>'mid', at_, day_, null)
                                 || case when rr.m->>'cls' = 'in' and rr.m->>'by' = 'content' then jsonb_build_object('message', 'In Tally: found in FinCom''s read of the Day Book of ' || j.company || ' (the same date, type, amount and party; voucher ' || coalesce(rr.m->>'vch', '?') || '); marked posted by itself on ' || day_) else '{}'::jsonb end
                                 || case when rr.m->>'cls' = 'in' then jsonb_build_object('needsReview', false, 'conflict', false) else '{}'::jsonb end end order by rr.o), '[]'::jsonb),
           coalesce(jsonb_object_agg(rr.m->>'eid', true) filter (where rr.m is not null), '{}'::jsonb) into res, hit from rr;
    res := res || coalesce((select jsonb_agg(jsonb_build_object('id', x->>'eid', 'kind', 'voucher') || tally_post_self_stamp('r', x->>'cls', j.company, x->>'vch', x->>'mid', at_, day_, null) order by x->>'eid')
                              from jsonb_array_elements(e) x where x->>'cls' in ('in', 'out') and not (hit ? (x->>'eid'))), '[]'::jsonb);
    with ii as materialized (select t.o, t.i, case when jsonb_typeof(t.i) = 'object' then skm -> (t.i->>'id') end as m
                               from jsonb_array_elements(case when jsonb_typeof(j.items) = 'array' then j.items else '[]'::jsonb end) with ordinality t(i, o))
    select coalesce(jsonb_agg(case when ii.m is null then ii.i else ii.i || tally_post_self_stamp('i', ii.m->>'cls', j.company, null, null, at_, day_, null)
                                 || case when ii.m->>'cls' = 'in' then jsonb_build_object('conflict', false) else '{}'::jsonb end end order by ii.o), '[]'::jsonb),
           coalesce(jsonb_object_agg(ii.m->>'eid', true) filter (where ii.m is not null), '{}'::jsonb) into its, hit from ii;
    its := its || coalesce((select jsonb_agg(jsonb_build_object('id', x->>'eid', 'kind', 'voucher') || tally_post_self_stamp('i', x->>'cls', j.company, null, null, at_, day_, null) order by x->>'eid')
                              from jsonb_array_elements(e) x where x->>'cls' in ('in', 'out') and not (hit ? (x->>'eid'))), '[]'::jsonb);
    perform 1 from tally_post_checks k where k.job_id = p_job and k.state in ('waiting', 'notseen') and byeid ? k.entry_id for update nowait;   -- (by key: maps, never a list searched)
    update tally_post_ids p set accepted_at = coalesce(p.accepted_at, now()), accepted_vch = coalesce(p.accepted_vch, vchm ->> p.fincom_id)
     where p.job_id = p_job and byfid ->> p.fincom_id = 'in';
    -- released as 200 releases (re-checked as written: nothing of Tally's came for it meanwhile)
    update tally_post_ids p set live = false, released_at = now(), released_by = 'owner',
           released_why = left('Not in Tally, proven by itself on ' || day_ || ' (rechecked: the FinCom Bridge did not see it in ' || j.company || ', no voucher like it in its Day Book, and FinCom has read every change in Tally since the posting)', 500)
     where p.job_id = p_job and byfid ->> p.fincom_id = 'out'
       and p.released_at is null and p.accepted_at is null and p.matched_at is null and nullif(p.reply_vch, '') is null and nullif(p.batch_end, '') is null;
    get diagnostics k_ = row_count;
    if k_ <> n_out then raise exception 'the evidence changed while it was rechecked' using errcode = 'P0200'; end if;
    update tally_post_checks k set state = 'superseded', superseded_at = now(), checked_at = coalesce(k.checked_at, now()),
           words = left('Found in Tally by FinCom''s recheck on ' || day_ || '; this check is closed by itself', 500)
     where k.job_id = p_job and k.state in ('waiting', 'notseen') and byeid ->> k.entry_id = 'in';
    update tally_post_checks k set state = 'confirmed', confirmed_by = me, confirmed_at = now(), resent = false,
           confirmed_why = left('By itself (recheck): not seen in Tally by the FinCom Bridge, no voucher like it in the Day Book, and FinCom has read every change in Tally since the posting (' || day_ || ')', 500)
     where k.job_id = p_job and k.state = 'notseen' and outc ? k.id::text;
    get diagnostics k_ = row_count;
    if k_ <> n_out then raise exception 'the evidence changed while it was rechecked' using errcode = 'P0200'; end if;
    update tally_post_jobs set results = res, items = its,
           message = left('Rechecked by itself on ' || day_ || ':' || case when n_in > 0 then ' ' || n_in || ' found in Tally, marked posted;' else '' end
                          || case when n_out > 0 then ' ' || n_out || ' proven not in Tally, sent again once;' else '' end || ' ' || coalesce(message, ''), 500), updated_at = now()
     where id = p_job;
  end if;

  -- wait: the bridge's check by narration asked by itself (none waiting, none answered in the last 15 minutes; one "not seen"
  -- waits for FinCom's read of Tally to be complete), at most 100 a run (the bridge answers 5 a turn)
  with ask as (select x->>'eid' eid from jsonb_array_elements(e) x
                where x->>'cls' in ('wait', 'kept') and coalesce(x->>'cst', '') <> 'waiting'
                  and (x->>'c_last' is null or (x->>'c_last')::timestamptz < now() - interval '15 minutes' or (x->>'c_last')::timestamptz <= (x->>'since')::timestamptz)
                  and not coalesce(x->>'cst' = 'notseen' and (x->>'c_last')::timestamptz > (x->>'since')::timestamptz and not complete and (x->>'c_last')::timestamptz > now() - interval '6 hours', false)
                order by x->>'eid' limit 100),
  ins as (insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, last_words, auto)
          select j.firm_id, p_job, ask.eid, j.company, me, 'FinCom rechecks by itself whether Tally has this entry (it needed review)', 'Waiting for the FinCom Bridge to look in ' || j.company || ' in Tally', true from ask
          on conflict do nothing returning 1)
  select count(*) into n_asked from ins;

  -- the recheck rows: their outcome, the next look on the back-off (2, 10, 30 minutes, then hourly), a person after a day
  update tally_post_rechecks x set tries = x.tries + 1, last_at = now(),
         state = case z.cls when 'in' then 'posted' when 'out' then 'resent' when 'settled' then 'settled' when 'pick' then 'person' when 'wrong' then 'person' when 'unread' then 'person'
                            else case when x.since < now() - interval '1 day' then 'person' else 'open' end end,
         next_at = now() + case x.tries when 0 then interval '2 minutes' when 1 then interval '10 minutes' when 2 then interval '30 minutes' else interval '1 hour' end,
         words = left(case z.cls
           when 'in' then case when z.by = 'readback' then 'Found in Tally by FinCom''s read-back' else 'Found in FinCom''s read of the Day Book of ' || j.company || ' (voucher ' || coalesce(z.vch, '?') || ')' end || ': marked posted by itself on ' || day_
           when 'out' then 'Not in Tally (proven on ' || day_ || '): released by itself; sent again once by its posting'
           when 'settled' then 'Settled meanwhile'
           when 'pick' then 'Found ' || z.n || ' vouchers like it in ' || j.company || ' (' || coalesce(z.vchs, '') || '): a person picks the one it is (Mark posted). It is never sent again by itself'
           when 'unread' then 'Its date or amount could not be read from the posting, so FinCom cannot prove it is not in ' || j.company || ': a person must look in Tally (Mark posted if it is there, else Not in Tally). It is never sent again by itself'
           when 'wrong' then 'Tally created it in ' || z.wc || ', not in ' || j.company || ' (the company its client is linked to): a person must look in Tally. It is never sent again by itself'
           when 'kept' then case when coalesce(z.nl, 0) > 0 then 'A voucher of the same day and amount is in ' || j.company || ' (' || coalesce(z.vchs, '') || ') but not like it in every field: a person must look. It is never sent again by itself'
                                 else 'Tally''s reply says it took this entry, yet it is not found yet: looked at again by itself; never sent again by itself' end
           else 'Being rechecked in Tally by itself (look ' || (x.tries + 1) || ')' end
           || case when z.cls in ('wait', 'kept') and x.since < now() - interval '1 day' then '. FinCom stopped looking by itself after a day: a person must look in Tally (Mark posted if it is there, else Not in Tally)' else '' end, 500)
    from (select x0->>'fid' fid, x0->>'cls' cls, x0->>'by' by, x0->>'vch' vch, x0->>'vchs' vchs, (x0->>'n')::int n, (x0->>'nl')::int nl, x0->>'wc' wc from jsonb_array_elements(e) x0) z
   where x.job_id = p_job and x.fincom_id = z.fid;
  select count(*) into n_person from tally_post_rechecks x where x.job_id = p_job and x.state = 'person' and x.last_at = now();
  perform set_config('lock_timeout', lt0, true);
  exception when lock_not_available or sqlstate 'P0200' then
    perform set_config('lock_timeout', lt0, true);
    return jsonb_build_object('ok', true, 'job', p_job, 'busy', true, 'why', sqlerrm);
  end;
  return jsonb_build_object('ok', true, 'job', p_job, 'posted', n_in, 'resend', n_out > 0, 'released', n_out, 'pick', n_pick, 'kept', n_kept, 'wrong', n_wrong, 'asked', n_asked, 'person', n_person,
                            'register', n_in + n_out > 0);
end $fn$;
$x251$;
  comment on function public.tally_post_recheck_step(uuid, text) is 'tally post recheck step (migration 251)';
  revoke all on function public.tally_post_recheck_step(uuid, text) from public, anon, authenticated;
  grant execute on function public.tally_post_recheck_step(uuid, text) to service_role;
end $w251$;

commit;
