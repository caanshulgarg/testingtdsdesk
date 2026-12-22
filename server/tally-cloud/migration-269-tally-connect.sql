-- migration-269-tally-connect.sql (22-Dec-2026, branch tally-connect-w1). Written, NOT run: the owner reads it and runs it
-- after his own review (staging first). Needs 265 as staging runs it (its tally_autoday_queue_of), 211 (tally_book_for),
-- 110 (tally_links), 98 (the period tables) and pgcrypto in schema extensions; nothing else.
-- Why (the owner's final design F1-F10 of 22-Dec-2026, "Tally connect"): a computer is connected by downloading FinCom
-- Bridge with a one-time code in its file name (no 6-digit pairing); the open Tally companies that are already clients
-- connect by themselves; each one can be disconnected and connected again without losing anything; and the Tally page
-- shows what has been read (masters by type, entries by financial year), with the older years read by themselves.
-- What 269 does:
--   1. tally_install_tokens (new table): a download code. Only its sha256 is kept; 10 minutes; used once.
--      tally_install_token_mint() -> {token, expires_at}: the firm's owner or staff (can_write()); at most 5 waiting a firm.
--      tally_install_token_claim(p_token, p_name, p_info) -> {ok, key, device_id} | {ok:false, reason: used | expired |
--      not_allowed} (service role only, tally-ingest's claim_install): the code is used in ONE update (a second claim of
--      the same code finds it used); the person who made it must still be the firm's active owner or staff and the firm
--      not paused; then a computer key is made as tally_device_create makes one (fcd_ + 48 hex, only its sha256 kept).
--   2. tally_links.paused_at / paused_by / paused_device (new columns): Disconnect. tally_link_pause(p_book),
--      tally_link_resume(p_book), tally_link_resume_all(): owner or staff, one lock a firm, version + who + when, as 110's.
--      Nothing is deleted and the link stays 'linked' (so the posting triggers do not fire and waiting postings stay waiting):
--        - tally_book_for (211's text, the changed lines marked 269) answers null for a paused book: the bridge's reads of
--          that company are refused as "not linked" and nothing of it is kept or asked;
--        - tally_paused_jobs(p_firm) -> the waiting postings of paused books, which tally-ingest adds to the take's p_skip:
--          they wait and go after Reconnect; a posting already running finishes;
--        - tally_autoday_queue_of queues nothing for a paused book (its days are left as they are).
--      Unlinked while paused: the pause is cleared with it (trigger tally_links_unpause), so a later link is connected.
--   3. tally_autoday_queue_of (265's text, the changed lines marked 269): once the year FinCom started by itself is read
--      (tally_period_year_done), the year before it is started, one year at a time, back to the book's first day; the days
--      go out through the same paced hand-out (tally_period_next_paced). A year a person chose is never moved.
--   4. tally_connect_status() (members of the firm): one row a linked company: the client, how it was linked, paused, the
--      computer's name (never a Windows login), online, last seen, masters read (ledgers, groups, debtors, creditors; the
--      types FinCom keeps no list of are null), entries by financial year (FinCom's count, Tally's own count where every
--      day is counted, else null; done / reading with % / queued), the last change read and the reason reading stopped.
-- No new Tally request. Add-only: one table, three columns, one trigger, two functions replaced (same signatures), new
-- functions. One transaction, lock_timeout 10 s, safe twice; SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
begin
  if to_regprocedure('public.tally_book_for(uuid,text)') is null or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.tally_book_for(uuid,text)')
                  and (md5(p.prosrc) = 'cccbd30f1d52cc3eee0e26bd4be54ad5' or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally-ingest: the book of a linked company, none while disconnected (migration 269)')) then
    raise exception 'migration 269: tally_book_for is not the text staging runs (211''s). Nothing was changed.';
  end if;
  if to_regprocedure('public.tally_autoday_queue_of(uuid)') is null or not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.tally_autoday_queue_of(uuid)')
                  and (md5(p.prosrc) = 'acdeeb5867fea924935187252f05fc1d' or coalesce(obj_description(p.oid, 'pg_proc'), '') = 'tally autoday older years (migration 269)')) then
    raise exception 'migration 269: tally_autoday_queue_of is not the text staging runs (265''s). Nothing was changed.';
  end if;
  if to_regclass('public.tally_links') is null or to_regclass('public.tally_period_pulls') is null or to_regclass('public.tally_period_days') is null
     or to_regclass('public.tally_ledger_progress') is null or to_regclass('public.tally_devices') is null or to_regclass('public.tally_post_jobs') is null then
    raise exception 'migration 269: 98''s or 110''s tables are missing. Nothing was changed.';
  end if;
  if to_regprocedure('extensions.gen_random_bytes(integer)') is null then
    raise exception 'migration 269: pgcrypto is not in schema extensions. Nothing was changed.';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
              and p.proname in ('tally_install_token_mint', 'tally_install_token_claim', 'tally_link_pause', 'tally_link_resume', 'tally_link_resume_all',
                                'tally_paused_jobs', 'tally_connect_status', 'tally_period_year_done', 'tally_links_unpause')
              and coalesce(obj_description(p.oid, 'pg_proc'), '') not like '%(migration 269)') then
    raise exception 'migration 269: a function of this name that is not this migration''s exists. Nothing was changed.';
  end if;
  if to_regclass('public.tally_install_tokens') is not null and coalesce(obj_description(to_regclass('public.tally_install_tokens'), 'pg_class'), '') not like '%(migration 269)' then
    raise exception 'migration 269: a table tally_install_tokens that is not this migration''s exists. Nothing was changed.';
  end if;
end $guard$;

-- ---------------------------------------------------------------- 1. the download code
create table if not exists public.tally_install_tokens (
  id          uuid primary key default gen_random_uuid(),
  firm_id     uuid not null references public.firms(id) on delete cascade,
  created_by  uuid not null,
  token_hash  text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '10 minutes',
  used_at     timestamptz,
  used_device uuid,
  used_ip     text check (used_ip is null or length(used_ip) <= 64)
);
create index if not exists tally_install_tokens_firm on public.tally_install_tokens (firm_id, expires_at);
comment on table public.tally_install_tokens is 'tally download codes (migration 269)';
alter table public.tally_install_tokens enable row level security;
revoke all on public.tally_install_tokens from public, anon, authenticated;
grant all on public.tally_install_tokens to service_role;

create or replace function public.tally_install_token_mint() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); t text; e timestamptz;
begin
  if f is null or not can_write() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('tally_install_tokens:' || f::text));
  if (select count(*) from tally_install_tokens x where x.firm_id = f and x.used_at is null and x.expires_at > now()) >= 5 then
    raise exception 'Five download links are waiting already. Use one of them, or try again in 10 minutes.' using errcode = 'P0001';
  end if;
  t := encode(extensions.gen_random_bytes(16), 'hex');
  insert into tally_install_tokens (firm_id, created_by, token_hash) values (f, auth.uid(), encode(sha256(convert_to(t, 'UTF8')), 'hex')) returning expires_at into e;
  return jsonb_build_object('token', t, 'expires_at', e);
end $function$;
comment on function public.tally_install_token_mint() is 'tally download code (migration 269)';
revoke all on function public.tally_install_token_mint() from public, anon, authenticated;
grant execute on function public.tally_install_token_mint() to authenticated, service_role;

create or replace function public.tally_install_token_claim(p_token text, p_name text, p_info jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare h text; r record; k text; d uuid;
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  if coalesce(p_token, '') !~ '^[0-9a-f]{32}$' then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  h := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  -- one update: of two claims at the same moment only one finds the code unused
  update tally_install_tokens set used_at = now(), used_ip = left(nullif(p_info->>'ip', ''), 64)
   where token_hash = h and used_at is null and expires_at > now()
  returning id, firm_id, created_by into r;
  if not found then
    return jsonb_build_object('ok', false, 'reason', case when exists (select 1 from tally_install_tokens x where x.token_hash = h and x.used_at is not null) then 'used' else 'expired' end);
  end if;
  -- the person who made the code must still be the firm's active owner or staff, and the firm not paused (firm_is_writable's rule)
  if not exists (select 1 from members m where m.user_id = r.created_by and m.firm_id = r.firm_id and m.active and m.role in ('owner', 'staff'))
     or exists (select 1 from firms fm where fm.id = r.firm_id and (fm.status <> 'active'
                 or exists (select 1 from subscriptions s where s.firm_id = fm.id and s.status in ('read_only', 'paused', 'cancelled')))) then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;
  k := 'fcd_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into tally_devices (firm_id, name, key_hash, created_by)
  values (r.firm_id, left(coalesce(nullif(btrim(p_name), ''), 'Tally computer'), 80), encode(sha256(convert_to(k, 'UTF8')), 'hex'), r.created_by) returning id into d;
  update tally_install_tokens set used_device = d where id = r.id;
  return jsonb_build_object('ok', true, 'key', k, 'device_id', d);
end $function$;
comment on function public.tally_install_token_claim(text, text, jsonb) is 'tally download code used (migration 269)';
revoke all on function public.tally_install_token_claim(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.tally_install_token_claim(text, text, jsonb) to service_role;

-- ---------------------------------------------------------------- 2. Disconnect / Reconnect
alter table public.tally_links add column if not exists paused_at timestamptz;
alter table public.tally_links add column if not exists paused_by uuid;
alter table public.tally_links add column if not exists paused_device uuid;

create or replace function public.tally_link_pause(p_book uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); r tally_links%rowtype;
begin
  if f is null or not can_write() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('tally_links:' || f::text));
  select * into r from tally_links where firm_id = f and book_id = p_book for update;
  if not found or r.state <> 'linked' then raise exception 'this Tally company is not linked to a client' using errcode = 'P0001'; end if;
  if r.paused_at is null then
    update tally_links set paused_at = now(), paused_by = auth.uid(), paused_device = device_id, updated_by = auth.uid(), updated_at = now(), version = version + 1
     where firm_id = f and book_id = p_book returning * into r;
  end if;
  return to_jsonb(r) - 'windows_user';
end $function$;
comment on function public.tally_link_pause(uuid) is 'tally link disconnect (migration 269)';
revoke all on function public.tally_link_pause(uuid) from public, anon, authenticated;
grant execute on function public.tally_link_pause(uuid) to authenticated, service_role;

create or replace function public.tally_link_resume(p_book uuid) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); r tally_links%rowtype;
begin
  if f is null or not can_write() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('tally_links:' || f::text));
  select * into r from tally_links where firm_id = f and book_id = p_book for update;
  if not found or r.state <> 'linked' then raise exception 'this Tally company is not linked to a client' using errcode = 'P0001'; end if;
  if r.paused_at is not null then
    update tally_links set paused_at = null, paused_by = null, paused_device = null, updated_by = auth.uid(), updated_at = now(), version = version + 1
     where firm_id = f and book_id = p_book returning * into r;
  end if;
  return to_jsonb(r) - 'windows_user';
end $function$;
comment on function public.tally_link_resume(uuid) is 'tally link reconnect (migration 269)';
revoke all on function public.tally_link_resume(uuid) from public, anon, authenticated;
grant execute on function public.tally_link_resume(uuid) to authenticated, service_role;

create or replace function public.tally_link_resume_all() returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare f uuid := my_firm(); n int;
begin
  if f is null or not can_write() then raise exception 'not allowed' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('tally_links:' || f::text));
  update tally_links set paused_at = null, paused_by = null, paused_device = null, updated_by = auth.uid(), updated_at = now(), version = version + 1
   where firm_id = f and state = 'linked' and paused_at is not null;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'resumed', n);
end $function$;
comment on function public.tally_link_resume_all() is 'tally link reconnect all (migration 269)';
revoke all on function public.tally_link_resume_all() from public, anon, authenticated;
grant execute on function public.tally_link_resume_all() to authenticated, service_role;

-- unlinked while disconnected: the pause goes with the link, so a later link of the company is connected
create or replace function public.tally_links_unpause() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $function$
begin
  if new.state = 'unlinked' and new.paused_at is not null then new.paused_at := null; new.paused_by := null; new.paused_device := null; end if;
  return new;
end $function$;
comment on function public.tally_links_unpause() is 'tally link unlinked clears disconnect (migration 269)';
revoke all on function public.tally_links_unpause() from public, anon, authenticated;
do $trg$
begin
  if not exists (select 1 from pg_trigger where tgrelid = 'public.tally_links'::regclass and tgname = 'tally_links_unpause') then
    create trigger tally_links_unpause before update of state on public.tally_links for each row execute function public.tally_links_unpause();
  end if;
end $trg$;

-- the waiting postings of disconnected books (tally-ingest adds them to the take's p_skip: they wait, nothing is held)
create or replace function public.tally_paused_jobs(p_firm uuid) returns uuid[]
language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce(array_agg(z.id), '{}'::uuid[]) from (
    select j.id from tally_post_jobs j
     where j.firm_id = p_firm and j.status = 'waiting'
       and exists (select 1 from tally_links l where l.firm_id = j.firm_id and l.state = 'linked' and l.paused_at is not null and l.client_id = j.client_id
                    and (j.company_guid = l.company_guid or j.company = l.company_name))
     order by j.created_at limit 200) z
$function$;
comment on function public.tally_paused_jobs(uuid) is 'tally postings of disconnected books (migration 269)';
revoke all on function public.tally_paused_jobs(uuid) from public, anon, authenticated;
grant execute on function public.tally_paused_jobs(uuid) to service_role;

-- ---------------------------------------------------------------- 3. a year read whole (every day counted; every day with entries read, or set aside for an upload)
create or replace function public.tally_period_year_done(p_book uuid, p_fy date) returns boolean
language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((
    select (select count(*) filter (where x.tally_n is not null or x.upload_at is not null) = greatest(r.z - r.a + 1, 0)
                   and count(*) filter (where x.upload_at is null and x.tally_n > 0 and x.done_at is null) = 0
              from tally_period_days x where x.book_id = p_book and x.day between r.a and r.z)
      from (select greatest(p_fy, coalesce(k.from_date, p_fy)) a,
                   least((p_fy + interval '1 year' - interval '1 day')::date, (now() at time zone 'Asia/Kolkata')::date) z
              from tally_books k where k.book_id = p_book) r), false)
$function$;
comment on function public.tally_period_year_done(uuid, date) is 'tally period year read (migration 269)';
revoke all on function public.tally_period_year_done(uuid, date) from public, anon, authenticated;
grant execute on function public.tally_period_year_done(uuid, date) to service_role;

-- ---------------------------------------------------------------- 5. tally_book_for (staging's text, from migration 211; the changed lines marked 269)
create or replace function public.tally_book_for(p_firm uuid, p_company text)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $function$
declare c tally_companies%rowtype; cg text;
begin
  if auth.role() <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into c from tally_companies where firm_id = p_firm and company = p_company;
  if not found or c.client_id is null then return null; end if;
  select gstin into cg from clients where id = c.client_id and firm_id = p_firm and not coalesce(deleted, false);
  if not found then return null; end if;
  -- the company's GSTIN changed to someone else's since it was linked: nothing goes into this client
  if coalesce(cg, '') <> '' and coalesce(c.gstin, '') <> '' and upper(substr(cg, 3, 10)) <> upper(substr(c.gstin, 3, 10)) then return null; end if;
  -- 269: a book the firm disconnected (Disconnect on the Tally page) is not read or posted to until Reconnect; nothing of it is removed     -- 269
  if exists (select 1 from tally_links l where l.firm_id = p_firm and l.book_id = c.book_id and l.state = 'linked' and l.paused_at is not null) then return null; end if;     -- 269
  -- migration 211: written only when the client really changes (a write with nothing new went to every open page)
  insert into tally_books (book_id, firm_id, client_id, company) values (c.book_id, p_firm, c.client_id, p_company)
  on conflict (book_id) do update set client_id = excluded.client_id where tally_books.client_id is distinct from excluded.client_id;
  return c.book_id;
end $function$;
comment on function public.tally_book_for(uuid, text) is 'tally-ingest: the book of a linked company, none while disconnected (migration 269)';
revoke all on function public.tally_book_for(uuid, text) from public, anon, authenticated;
grant execute on function public.tally_book_for(uuid, text) to service_role;

-- ---------------------------------------------------------------- 6. tally_autoday_queue_of (staging's text, from migration 265; the changed lines marked 269)
create or replace function public.tally_autoday_queue_of(p_book uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $function$
declare b tally_books%rowtype; l tally_links%rowtype; f uuid; today date := (now() at time zone 'Asia/Kolkata')::date; n int := 0; rw record; eb uuid;
  rn tally_check_runs%rowtype; p tally_period_pulls%rowtype; quiet boolean := false; c tally_check_days%rowtype;
begin
  if not pg_try_advisory_xact_lock(hashtextextended('tally_autoday:' || p_book::text, 0)) then return 0; end if;     -- one run a book at a time
  select * into b from tally_books where book_id = p_book;
  if not found then return 0; end if;
  f := b.firm_id;
  select * into l from tally_links lk where lk.book_id = p_book and lk.firm_id = f and lk.state = 'linked' order by lk.linked_at desc nulls last limit 1;
  -- (5) a book no longer linked: its days parked (not counted, not handed; the book's sentence says "Link <co>")
  if not found then
    update tally_check_days set parked_at = now() where book_id = p_book and parked_at is null and done_at is null and upload_at is null;
    return 0;
  end if;
  -- 269: a book the firm disconnected: nothing queued or handed, its days left as they are (Reconnect goes on from them)     -- 269
  if l.paused_at is not null then return 0; end if;     -- 269
  update tally_check_days set parked_at = null where book_id = p_book and parked_at is not null;          -- linked again

  -- B.8: lines dated before the book's first day: read into the client's book of that year (the latest that begins on or
  -- before the day), or, with none, closed 'stale' with words, never retried
  if b.from_date is not null then
    for rw in select r.vch_date as day, max(r.received_at) as mx from tally_recorder_lines r
              where r.book_id = p_book and r.state in ('held', 'fetching') and r.vch_date < b.from_date and r.vch_date >= date '2000-04-01'
              group by r.vch_date order by r.vch_date desc limit 400 loop
      -- the client's book of that year, only when it is linked (else it could never be read: closed as no year kept)
      select k2.book_id into eb from tally_books k2 where k2.firm_id = f and k2.client_id = b.client_id and k2.book_id <> p_book and k2.from_date is not null and k2.from_date <= rw.day
         and exists (select 1 from tally_links x2 where x2.book_id = k2.book_id and x2.firm_id = f and x2.state = 'linked')
       order by k2.from_date desc limit 1;
      if eb is null then
        update tally_recorder_lines set state = 'stale', held_why = left(format('Made in Tally in %s, a year FinCom does not keep.', tally_autoday_fy(rw.day)), 600)
         where book_id = p_book and vch_date = rw.day and state in ('held', 'fetching');
      else
        select * into c from tally_check_days where book_id = eb and day = rw.day;
        if c.book_id is not null and c.done_at is not null and c.listed_at > rw.mx then
          update tally_recorder_lines set state = 'stale', held_why = left(format('Read into the %s book from Tally.', tally_autoday_fy(rw.day)), 600)
           where book_id = p_book and vch_date = rw.day and state in ('held', 'fetching') and received_at <= rw.mx;
        else
          n := n + tally_autoday_put(eb, f, rw.day, 'held', 1, rw.mx);
        end if;
      end if;
    end loop;
    -- the book's own days before its first day: closed (never read into this book, never counted as waiting)
    update tally_check_days set done_at = now(), last_why = 'before_book' where book_id = p_book and day < b.from_date and done_at is null and upload_at is null;
  end if;

  -- (3) a line dated after the day it came: its day queued on its own date (India's), not before
  for rw in select r.vch_date as day, max(r.received_at) as mx from tally_recorder_lines r
            where r.book_id = p_book and r.state in ('held', 'fetching') and r.vch_date <= today and r.vch_date > (r.received_at at time zone 'Asia/Kolkata')::date
              and (b.from_date is null or r.vch_date >= b.from_date)
            group by r.vch_date order by r.vch_date desc limit 100 loop
    n := n + tally_autoday_put(p_book, f, rw.day, 'future', 4, rw.mx);
  end loop;
  -- (1) the held lines' days (196's rule), prio 1; never a day before the book's first day (B.8 above)
  n := n + coalesce(tally_held_queue_of(p_book, (select array_agg(distinct r.vch_date) from tally_recorder_lines r
                                                  where r.book_id = p_book and r.state in ('held', 'fetching') and r.vch_date is not null
                                                    and (b.from_date is null or r.vch_date >= b.from_date))), 0);
  -- the days held_queue_of opened again (here, or by the lines' own trigger before) start afresh: never handed since,
  -- so no tries and no wait carried over from an earlier read
  update tally_check_days set tries = 0, next_at = null, last_why = null, empty_lists = 0
   where book_id = p_book and source = 'held' and asked_at is null and listed_at is null and lists = 0 and done_at is null and upload_at is null
     and (tries > 0 or next_at is not null or last_why is not null);
  update tally_check_days set prio = 1 where book_id = p_book and source = 'held' and prio > 1 and done_at is null and upload_at is null;
  update tally_check_days set prio = 3 where book_id = p_book and source = 'gap' and prio > 3 and done_at is null and upload_at is null;
  -- (2) possible deletes, prio 2: (a) a delete or cancel line with no GUID; (b) the day's first whole list lacked an entry
  -- FinCom holds and the second has not come
  for rw in select r.vch_date as day, max(r.received_at) as mx from tally_recorder_lines r
            where r.book_id = p_book and r.state in ('held', 'fetching') and r.event in ('deleted', 'cancelled') and r.object_guid is null
              and r.vch_date <= today and (b.from_date is null or r.vch_date >= b.from_date)
            group by r.vch_date order by r.vch_date desc limit 100 loop
    n := n + tally_autoday_put(p_book, f, rw.day, 'delete', 2, rw.mx);
  end loop;
  update tally_check_days set prio = 2 where book_id = p_book and gone1 is not null and prio > 2 and done_at is null and upload_at is null;
  -- (c) a book read on the AlterID path only (its computer set so, or the add-on silent): every day with an entry created or
  -- altered in the last 7 days, once a day (not listed in the last 20 hours), at most 31 dates a book, the latest edits first
  -- (the owner's YES of 24-Nov-2026)
  quiet := exists (select 1 from tally_devices d where d.id = l.device_id and d.recorder_source = 'alterid')
           or (to_regprocedure('public.tally_tell_of(uuid)') is not null and tally_tell_of(p_book) -> 'changes' ->> 'code' = 'addon_silent');
  if quiet then
    for rw in select v.day from tally_voucher_versions w join tally_vouchers v on v.book_id = w.book_id and v.guid = w.tally_guid
              where w.book_id = p_book and w.seen_at > now() - interval '7 days' and v.day <= today and (b.from_date is null or v.day >= b.from_date)
              group by v.day order by max(w.seen_at) desc, v.day desc limit 31 loop
      n := n + tally_autoday_put(p_book, f, rw.day, 'delete', 2, now() - interval '20 hours');
    end loop;
  end if;
  -- a day given up for a locked month: opened again once the month is unlocked
  for rw in select d.day from tally_check_days d where d.book_id = p_book and d.upload_at is not null and coalesce(d.upload_words, '') ~* 'month is locked' and d.upload_at > now() - interval '400 days' loop
    if tally_month_locked(p_book, array[rw.day]) is null then
      update tally_check_days set queued_at = now(), asked_at = null, lists = 0, tally_n = null, heads = null, via = null, listed_at = null, gone1 = null, gone1_at = null,
             done_at = null, upload_at = null, upload_words = null, tries = 0, next_at = null, last_why = null
       where book_id = p_book and day = rw.day;
      n := n + 1;
    end if;
  end loop;

  -- the period's days given up for another reason (a slow or odd day, entries FinCom could not take, payroll): read again
  -- as a check day of its own source 'retry' (prio 5), under its backoff (6 lists unfinished: 1 h, 3 h, then 24 h); the period day unmarked once that day
  -- is read whole. A payroll day keeps backing off to 24 h until payroll vouchers can be read
  for rw in select d.day, d.upload_at from tally_period_days d
             where d.book_id = p_book and d.upload_at is not null and d.upload_why in ('over2s', 'dates', 'shape', 'entries', 'payroll', 'other')   -- not 'toomany': a check read hits the same limit
               and d.day <= today and (b.from_date is null or d.day >= b.from_date)
             order by d.day desc limit 100 loop
    select * into c from tally_check_days where book_id = p_book and day = rw.day;
    if c.book_id is not null and c.done_at is not null and c.done_at > rw.upload_at then
      update tally_period_days set upload_at = null, upload_why = null, upload_type = null, upload_words = null where book_id = p_book and day = rw.day;
    else
      n := n + tally_autoday_put(p_book, f, rw.day, 'retry', 5, rw.upload_at);      -- its own source: never handed to a bridge before 2.5.16
    end if;
  end loop;
  -- the period's days given up for a locked month: read again once the month is unlocked (as its words promise)
  for rw in select d.day from tally_period_days d where d.book_id = p_book and d.upload_at is not null and d.upload_why = 'locked' loop
    if tally_month_locked(p_book, array[rw.day]) is null then
      update tally_period_days set upload_at = null, upload_why = null, upload_type = null, upload_words = null where book_id = p_book and day = rw.day;
    end if;
  end loop;

  -- (4) the check going (a bridge's stop retried: B.5; a person's Stop kept), and the period started by itself
  insert into tally_check_runs (book_id, firm_id) values (p_book, f) on conflict (book_id) do nothing;
  select * into rn from tally_check_runs where book_id = p_book;
  if rn.state = 'stopped' and rn.stop_why is distinct from 'person' then
    update tally_check_runs set state = 'going', chosen_at = now(), stopped_at = null, stop_day = null, stop_why = null, stop_words = null where book_id = p_book;
    update tally_check_days set tries = tries + 1, last_why = left(coalesce(last_why, rn.stop_why, 'stopped'), 40), next_at = coalesce(rn.stopped_at, now()) + tally_autoday_backoff(tries + 1)
     where book_id = p_book and day = rn.stop_day and done_at is null and upload_at is null and next_at is null;
  end if;
  select * into p from tally_period_pulls where book_id = p_book;
  if not found then
    insert into tally_period_pulls (book_id, firm_id, fy_start, part, state, chosen_at)
    values (p_book, f, make_date((extract(year from (case when b.from_date is not null and exists (select 1 from tally_books k2 join tally_links x2 on x2.book_id = k2.book_id and x2.firm_id = f and x2.state = 'linked' where k2.firm_id = f and k2.client_id = b.client_id and k2.book_id <> p_book and k2.from_date > b.from_date) then b.from_date else today end)) - case when extract(month from (case when b.from_date is not null and exists (select 1 from tally_books k2 join tally_links x2 on x2.book_id = k2.book_id and x2.firm_id = f and x2.state = 'linked' where k2.firm_id = f and k2.client_id = b.client_id and k2.book_id <> p_book and k2.from_date > b.from_date) then b.from_date else today end)) < 4 then 1 else 0 end)::int, 4, 1),     -- 265: this financial year, unless a later linked book of the client holds it (a split's earlier years: 222's year of its first day)
            'year', 'going', coalesce(l.linked_at, now()))
    on conflict (book_id) do nothing;
  elsif p.state = 'going' and p.auto_tries > 0 and exists (select 1 from tally_period_days pdd where pdd.book_id = p_book and pdd.counted_at > p.chosen_at) then
    update tally_period_pulls set auto_tries = 0 where book_id = p_book;          -- it reads again: the next stop waits an hour again
  elsif p.state = 'stopped' and p.stop_why is distinct from 'person' and coalesce(p.stopped_at, '-infinity') <= now() - tally_autoday_backoff(p.auto_tries + 1) then
    update tally_period_pulls set state = 'going', chosen_at = now(), stopped_at = null, stop_day = null, stop_why = null, stop_words = null, auto_tries = auto_tries + 1
     where book_id = p_book and state = 'stopped';
  end if;
  -- 269 (the owner's design of 22-Dec-2026: the old entries read by themselves): the year FinCom started by itself read whole,     -- 269
  -- the year before it is started, one year at a time, back to the book's first day; its days go out through the same paced     -- 269
  -- hand-out (tally_period_next_paced). A year a person chose (chosen_by) is never moved; FinCom keeps no year before April 2000     -- 269
  if p.book_id is not null and p.state = 'going' and p.part = 'year' and p.chosen_by is null and b.from_date is not null and b.from_date < p.fy_start     -- 269
     and p.fy_start > date '2000-04-01' and tally_period_year_done(p_book, p.fy_start) then     -- 269
    update tally_period_pulls set fy_start = (fy_start - interval '1 year')::date, chosen_at = now(), auto_tries = 0, stop_day = null, stop_why = null, stop_words = null     -- 269
     where book_id = p_book and state = 'going' and chosen_by is null and fy_start = p.fy_start;     -- 269
  end if;     -- 269
  return n;
end $function$;
comment on function public.tally_autoday_queue_of(uuid) is 'tally autoday older years (migration 269)';
revoke all on function public.tally_autoday_queue_of(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 4. what is connected and what has been read (members of the firm)
-- years: newest first, from this financial year back to the book's first day (or the oldest year FinCom holds or reads);
-- each {fy '2026-27', from, to, days, daysRead, entries (FinCom holds), tallyCount (Tally's own count, only when every day of
-- it is counted, else null), state done | reading | stopped | paused | queued, pct}. masters: the counts FinCom holds; the
-- kinds it keeps no list of (stock items, cost centres, voucher types) are null. Nothing here asks Tally anything.
create or replace function public.tally_connect_status()
returns table (book_id uuid, client_id text, client_name text, company text, how text, linked_at timestamptz,
               paused boolean, paused_at timestamptz, link_version bigint, posting_allowed boolean,
               device_id uuid, computer text, bridge_online boolean, last_seen timestamptz,
               masters jsonb, years jsonb, last_change_at timestamptz, fail_reason text)
language sql stable security definer set search_path = public, pg_temp as $function$
  with t as (select (now() at time zone 'Asia/Kolkata')::date as today),
       f as (select my_firm() as firm)
  select l.book_id, l.client_id, c.name, l.company_name, l.how, l.linked_at,
         l.paused_at is not null, l.paused_at, l.version, l.posting_allowed,
         l.device_id, d.name, coalesce(not d.revoked and d.last_seen > now() - interval '3 minutes', false), d.last_seen,
         jsonb_build_object('ledgers', m.ledgers, 'groups', m.groups, 'debtors', m.debtors, 'creditors', m.creditors,
                            'stockItems', null, 'costCentres', null, 'voucherTypes', null, 'readAt', b.ledgers_at,
                            'listRead', lp.read, 'listOf', greatest(lp.of, lp.read), 'listDone', lp.done, 'listAt', lp.at),
         y.years,
         greatest(cu.recorder_last_at, cu.read_at, (select max(cd.done_at) from tally_check_days cd where cd.book_id = l.book_id)),
         case when pp.state = 'stopped' then pp.stop_words end
    from f cross join t
    join tally_links l on l.firm_id = f.firm and l.state = 'linked'
    left join clients c on c.firm_id = l.firm_id and c.id = l.client_id
    left join tally_devices d on d.id = l.device_id and d.firm_id = l.firm_id
    left join tally_books b on b.book_id = l.book_id
    left join tally_period_pulls pp on pp.book_id = l.book_id
    left join tally_sync_cursor cu on cu.book_id = l.book_id
    left join tally_ledger_progress lp on lp.book_id = l.book_id
    cross join lateral (select count(*) as ledgers,
                               count(*) filter (where 'Sundry Debtors' = any(g.chain) or g.primary_group = 'Sundry Debtors' or g.parent = 'Sundry Debtors') as debtors,
                               count(*) filter (where 'Sundry Creditors' = any(g.chain) or g.primary_group = 'Sundry Creditors' or g.parent = 'Sundry Creditors') as creditors,
                               (select count(*) from tally_groups gr where gr.book_id = l.book_id) as groups
                          from tally_ledgers g where g.book_id = l.book_id and g.deleted_at is null) m
    cross join lateral (
      select coalesce(jsonb_agg(jsonb_build_object(
               'fy', to_char(z.fy, 'YYYY') || '-' || to_char(z.fy + interval '1 year', 'YY'), 'from', z.a, 'to', z.z,
               'days', z.nd, 'daysRead', z.rd, 'entries', z.ent,
               'tallyCount', case when z.nd > 0 and z.cn = z.nd then z.tn end,
               'state', z.st,
               'pct', case when z.st = 'done' then 100 when z.nd > 0 then floor(100.0 * z.rd / z.nd)::int end) order by z.fy desc), '[]'::jsonb) as years
        from (select s.fy, s.a, s.z, s.nd, a.cnt, a.cn, a.rd, a.tn, a.ent,
                     case when l.paused_at is not null then 'paused'
                          when a.cnt = s.nd and a.pend = 0 then 'done'
                          when pp.fy_start is not null and s.fy > pp.fy_start then 'done'     -- read before the reading moved to an older year
                          when s.fy = pp.fy_start and pp.state = 'going' then 'reading'
                          when s.fy = pp.fy_start then pp.state
                          else 'queued' end as st
                from (select g0::date as fy, greatest(g0::date, coalesce(b.from_date, g0::date)) as a,
                             least((g0 + interval '1 year' - interval '1 day')::date, t.today) as z,
                             greatest(least((g0 + interval '1 year' - interval '1 day')::date, t.today) - greatest(g0::date, coalesce(b.from_date, g0::date)) + 1, 0) as nd
                        from generate_series(
                               make_date(extract(year from t.today)::int - case when extract(month from t.today) < 4 then 1 else 0 end, 4, 1),
                               greatest(date '2000-04-01', (select make_date(extract(year from o.d)::int - case when extract(month from o.d) < 4 then 1 else 0 end, 4, 1)
                                                              from (select least(coalesce(b.from_date, pp.fy_start, t.today), coalesce(pp.fy_start, t.today),
                                                                                 coalesce((select min(v.day) from tally_vouchers v where v.book_id = l.book_id), t.today)) as d) o)),
                               interval '-1 year') g0) s
                cross join lateral (
                  select count(*) filter (where x.tally_n is not null or x.upload_at is not null) as cnt,
                         count(*) filter (where x.tally_n is not null) as cn,
                         count(*) filter (where x.done_at is not null or x.upload_at is not null or x.tally_n = 0) as rd,
                         count(*) filter (where x.upload_at is null and x.tally_n > 0 and x.done_at is null) as pend,
                         coalesce(sum(x.tally_n), 0) as tn,
                         (select count(*) from tally_vouchers v where v.book_id = l.book_id and v.day between s.fy and (s.fy + interval '1 year' - interval '1 day')::date and v.deleted_at is null) as ent
                    from tally_period_days x where x.book_id = l.book_id and x.day between s.a and s.z) a) z) y
   order by c.name, l.company_name
$function$;
comment on function public.tally_connect_status() is 'tally connect status (migration 269)';
revoke all on function public.tally_connect_status() from public, anon, authenticated;
grant execute on function public.tally_connect_status() to authenticated, service_role;

commit;
