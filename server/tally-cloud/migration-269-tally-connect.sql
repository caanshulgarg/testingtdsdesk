-- migration-269-tally-connect.sql (22-Dec-2026, branch tally-connect-w1). Written, NOT run: the owner reads it and runs it
-- after his own review (staging first). Needs, as staging runs them: 211 (tally_book_for), 98 (tally_period_heads), 222
-- (tally_period_entries), 265 (tally_autoday_queue_of, tally_period_next_paced), 202 (tally_post_linked_open), 203
-- (tally_post_linked_ok), 110 (tally_links) and pgcrypto in schema extensions; nothing else.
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
--        - tally_book_for (211's text) answers null for a disconnected book: the bridge's reads of it are refused as "not
--          linked" and nothing of it is kept;
--        - tally_post_linked_ok (203's text) and tally_post_linked_open (202's text) are false for a posting of a
--          disconnected book (tally_post_link_paused: the link's GUID, or the client and the company's name as
--          tally_post_link_guid compares it): every take (the computer's own, 142's pick-up, 185's unrouted) and every
--          take-over (tally-ingest's handover gate) passes them, so the posting is never handed out, never held, and is
--          handed out as before after Reconnect; a posting already running finishes;
--        - tally_autoday_queue_of and tally_period_next_paced hand out nothing for a disconnected book.
--      Unlinked while disconnected: the pause is cleared with it (trigger tally_links_unpause), so a later link is connected.
--   3. Older years, read by themselves (the owner's "old entries ... auto reading"): tally_period_older (new table, one row
--      a book: the older year being read). Once the year FinCom started by itself is read (tally_period_year_done),
--      tally_autoday_queue_of starts the year before it there, then the one before, back to the book's first day. The
--      current year's period (tally_period_pulls) is never moved: tally_period_next_paced (265's text kept whole as
--      tally_period_next_paced_part) answers the current year first, with all its re-reads; only when it has nothing to
--      hand out are the older year's days handed out, through the same paced text. tally_period_heads (98's) and
--      tally_period_entries (222's) take a day of that older year too.
--   4. tally_connect_status() (members of the firm): one row a linked company: the client, how it was linked, paused, the
--      computer's name (never a Windows login), online, last seen, masters read (ledgers, groups, debtors, creditors; the
--      types FinCom keeps no list of are null), entries by financial year (FinCom's count, Tally's own count where every
--      day is counted, else null; done / reading with % / queued), the last change read and the reason reading stopped.
-- No new Tally request. Add-only: two tables, three columns, one trigger, seven functions replaced (same signatures), new
-- functions. One transaction, lock_timeout 10 s, safe twice; SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
declare g record;
begin
  -- every function replaced: the text staging runs (its md5), or this migration's own (its comment)
  for g in select * from (values
      ('public.tally_book_for(uuid,text)', 'cccbd30f1d52cc3eee0e26bd4be54ad5', '211'),
      ('public.tally_autoday_queue_of(uuid)', 'acdeeb5867fea924935187252f05fc1d', '265'),
      ('public.tally_period_next_paced(uuid,integer,boolean)', '6fb21a0344adbb9af86206f12ebe83dc', '265'),
      ('public.tally_period_heads(uuid,date,jsonb,text)', 'c8de3a5b7dfedaea9272c48f79adf670', '98'),
      ('public.tally_period_entries(uuid,date,jsonb,jsonb,jsonb,jsonb)', '76db518897c0def398b79daaf46f7b75', '222'),
      ('public.tally_post_linked_ok(uuid,text,text,uuid,text)', '9230a2ac11418069f9881000bfeb1f3e', '203'),
      ('public.tally_post_linked_open(uuid,uuid,text)', '8f56297f81f4354e3363e6a331c1d5fc', '202')) v(sig, m, src) loop
    if to_regprocedure(g.sig) is null or not exists (select 1 from pg_proc p where p.oid = to_regprocedure(g.sig)
                    and (md5(p.prosrc) = g.m or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 269)')) then
      raise exception 'migration 269: % is not the text staging runs (%''s). Nothing was changed.', g.sig, g.src;
    end if;
  end loop;
  if to_regclass('public.tally_links') is null or to_regclass('public.tally_period_pulls') is null or to_regclass('public.tally_period_days') is null
     or to_regclass('public.tally_ledger_progress') is null or to_regclass('public.tally_devices') is null or to_regclass('public.tally_post_jobs') is null
     or to_regclass('public.tally_companies') is null or to_regprocedure('public.tally_nm(text)') is null then
    raise exception 'migration 269: 98''s or 110''s tables are missing. Nothing was changed.';
  end if;
  if to_regprocedure('extensions.gen_random_bytes(integer)') is null then
    raise exception 'migration 269: pgcrypto is not in schema extensions. Nothing was changed.';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
              and p.proname in ('tally_install_token_mint', 'tally_install_token_claim', 'tally_link_pause', 'tally_link_resume', 'tally_link_resume_all',
                                'tally_post_link_paused', 'tally_connect_status', 'tally_period_year_done', 'tally_links_unpause', 'tally_period_next_paced_part')
              and coalesce(obj_description(p.oid, 'pg_proc'), '') not like '%(migration 269)') then
    raise exception 'migration 269: a function of this name that is not this migration''s exists. Nothing was changed.';
  end if;
  if (to_regclass('public.tally_install_tokens') is not null and coalesce(obj_description(to_regclass('public.tally_install_tokens'), 'pg_class'), '') not like '%(migration 269)')
     or (to_regclass('public.tally_period_older') is not null and coalesce(obj_description(to_regclass('public.tally_period_older'), 'pg_class'), '') not like '%(migration 269)') then
    raise exception 'migration 269: a table tally_install_tokens or tally_period_older that is not this migration''s exists. Nothing was changed.';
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
  values (r.firm_id, left(coalesce(nullif(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]<>"''`\\]', '', 'g')), ''), 'Tally computer'), 60), encode(sha256(convert_to(k, 'UTF8')), 'hex'), r.created_by) returning id into d;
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

-- a posting's book disconnected: its link's GUID (when the posting has one), or the client and the company's name compared
-- as tally_post_link_guid compares them (Tally's chr(4) and spaces at the ends taken off too)
create or replace function public.tally_post_link_paused(p_firm uuid, p_client text, p_company text, p_guid text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $function$
  select exists (select 1 from tally_links l
                  where l.firm_id = p_firm and l.state = 'linked' and l.paused_at is not null
                    and ((nullif(btrim(coalesce(p_guid, '')), '') is not null and lower(btrim(l.company_guid)) = lower(btrim(p_guid)))
                         or (l.client_id = p_client and exists (select 1 from tally_companies tc where tc.firm_id = l.firm_id and tc.book_id = l.book_id
                                                                   and lower(btrim(tally_nm(tc.company), ' ' || chr(4))) = lower(btrim(tally_nm(p_company), ' ' || chr(4)))))))
$function$;
comment on function public.tally_post_link_paused(uuid, text, text, text) is 'tally posting of a disconnected book (migration 269)';
revoke all on function public.tally_post_link_paused(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.tally_post_link_paused(uuid, text, text, text) to service_role;

-- ---------------------------------------------------------------- 3. the older year being read (one row a book; the current year's period is never moved)
create table if not exists public.tally_period_older (
  book_id    uuid primary key references public.tally_books(book_id) on delete cascade,
  firm_id    uuid not null,
  fy_start   date not null check (extract(month from fy_start) = 4 and extract(day from fy_start) = 1),
  state      text not null default 'going' check (state in ('going', 'done')),
  started_at timestamptz not null default now(),
  chosen_at  timestamptz not null default now()
);
comment on table public.tally_period_older is 'tally older year being read (migration 269)';
alter table public.tally_period_older enable row level security;
revoke all on public.tally_period_older from public, anon, authenticated;
grant all on public.tally_period_older to service_role;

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

-- ---------------------------------------------------------------- 5. tally_book_for (staging's text, from migration 211; the added lines marked 269)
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

-- ---------------------------------------------------------------- 6. tally_autoday_queue_of (staging's text, from migration 265; the added lines marked 269)
create or replace function public.tally_autoday_queue_of(p_book uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $function$
declare b tally_books%rowtype; l tally_links%rowtype; f uuid; today date := (now() at time zone 'Asia/Kolkata')::date; n int := 0; rw record; eb uuid;
  rn tally_check_runs%rowtype; p tally_period_pulls%rowtype; quiet boolean := false; c tally_check_days%rowtype;
  ol tally_period_older%rowtype;     -- 269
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
  -- 269 (the owner's design of 22-Dec-2026: the old entries read by themselves): once the year FinCom started by itself is     -- 269
  -- read whole, the year before it is read as its own period (tally_period_older; the current year's is never moved, so its     -- 269
  -- re-reads go on), then the one before, back to the book's first day. A year a person chose: no older year by itself     -- 269
  if p.book_id is not null and p.state = 'going' and p.part = 'year' and p.chosen_by is null and b.from_date is not null then     -- 269
    select * into ol from tally_period_older x where x.book_id = p_book;     -- 269
    if not found then     -- 269
      if b.from_date < p.fy_start and p.fy_start > date '2000-04-01' and tally_period_year_done(p_book, p.fy_start) then     -- 269
        insert into tally_period_older (book_id, firm_id, fy_start) values (p_book, f, (p.fy_start - interval '1 year')::date) on conflict (book_id) do nothing;     -- 269
      end if;     -- 269
    elsif ol.state = 'going' and tally_period_year_done(p_book, ol.fy_start) then     -- 269
      if b.from_date < ol.fy_start and ol.fy_start > date '2000-04-01' then     -- 269
        update tally_period_older set fy_start = (fy_start - interval '1 year')::date, chosen_at = now() where book_id = p_book and fy_start = ol.fy_start;     -- 269
      else     -- 269
        update tally_period_older set state = 'done' where book_id = p_book and fy_start = ol.fy_start;     -- 269: back to the book's first day     -- 269
      end if;     -- 269
    end if;     -- 269
  end if;     -- 269
  return n;
end $function$;
comment on function public.tally_autoday_queue_of(uuid) is 'tally autoday older years (migration 269)';
revoke all on function public.tally_autoday_queue_of(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 7. tally_period_next_paced_part (new: staging's text of tally_period_next_paced, from migration 265, with the older year's lines marked 269)
create or replace function public.tally_period_next_paced_part(p_book uuid, p_max integer, p_night boolean, p_fy date) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare p tally_period_pulls%rowtype; r record; fy_to date; today date := (now() at time zone 'Asia/Kolkata')::date; out jsonb := '[]'::jsonb; d date; n int := 0;
  types jsonb; fetch boolean := false; lim int := least(greatest(coalesce(p_max, 3), 0), 30); rc timestamptz; nr int := 0;
  fd date[] := '{}'::date[]; fdone date[] := '{}'::date[]; rsv int := 0; nf int := 0;     -- 238
  alt boolean := false;     -- 250: a one-day answer's turn to fetch
  wk date[] := '{}'::date[]; nw int := 0;     -- 265: the last 7 days, read first
  ol tally_period_older%rowtype;     -- 269
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from tally_period_pulls where book_id = p_book;
  if p_fy is not null then     -- 269: the older year being read (tally_period_older), through this same text; only while the current period goes     -- 269
    select * into ol from tally_period_older x where x.book_id = p_book and x.state = 'going' and x.fy_start = p_fy;     -- 269
    if not found or p.book_id is null then return out; end if;     -- 269
    p.fy_start := ol.fy_start; p.part := 'year'; p.chosen_at := ol.chosen_at;     -- 269
  end if;     -- 269
  if not found or p.state <> 'going' or lim = 0 then return out; end if;
  -- 265 (the owner's plan, step 2: ledgers, then the last 7 days, then the year): a book FinCom has no ledger list of yet waits     -- 265
  -- while its period is under 2 minutes old, so the ledger list asked at the link goes first (never longer: a list that     -- 265
  -- does not come never holds the days)     -- 265
  if p.chosen_at > now() - interval '2 minutes' and exists (select 1 from tally_books b where b.book_id = p_book and b.ledgers_at is null) then return out; end if;     -- 265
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
  if p_fy is not null then rc := null; end if;     -- 269: the light recount is the current year's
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
  -- 265: the last 7 days of the part (today back) not read whole yet, counted or not, go FIRST as days to fetch (one     -- 265
  -- day's list, then the entries FinCom lacks: the same requests as any fetched day), newest first; a day handed out in     -- 265
  -- the last 2 minutes after the others; a day 197 holds or marked to upload left out. The rest of the answer as before     -- 265
  select coalesce(array_agg(g::date order by (x.asked_at is not null and x.asked_at > now() - interval '2 minutes'), g desc), '{}'::date[]) into wk     -- 265
    from generate_series(least(r.d_to, today), greatest(r.d_from, today - 6), interval '-1 day') g     -- 265
    left join tally_period_days x on x.book_id = p_book and x.day = g::date     -- 265
   where x.done_at is null and x.upload_at is null     -- 265 (no row yet: not counted, so not done)
     and (x.first_asked_at is null or x.first_asked_at > now() - interval '1 hour')     -- 265: first only in the day's first hour; then 238's rules (no re-read every beat)
     and not exists (select 1 from tally_period_day_retry rr where rr.book_id = p_book and rr.day = g::date and rr.retry_at > now());     -- 265
  for d in select u.day from unnest(wk) with ordinality as u(day, o) order by u.o limit case when lim >= 3 then lim - 1 else lim end loop     -- 265: one place left for the rest
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', true, 'chosenAt', p.chosen_at));     -- 265
    nw := nw + 1;     -- 265
  end loop;     -- 265
  lim := lim - nw;     -- 265: the room left for the rest
  select coalesce(array_agg(z.day order by z.o1, z.o2, z.day desc), '{}'::date[]) into fd from (     -- 238
    select x.day, (x.done_at is not null) as o1, (x.asked_at is not null and x.asked_at > now() - interval '2 minutes') as o2 from tally_period_days x     -- 238
     where x.book_id = p_book and x.day between r.d_from and least(r.d_to, today) and (x.tally_n > 0 or tally_post_books_due(p_book, x.day)) and x.upload_at is null     -- 238; 251
       and not (x.day = any(wk))     -- 265: the week's days are listed above (or wait for room there)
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
              and not (g::date = any(wk))     -- 265: listed above as days to fetch
            order by exists (select 1 from tally_period_days x where x.book_id = p_book and x.day = g::date and x.asked_at > now() - interval '2 minutes'), g desc
            limit greatest(lim - rsv, 0) loop     -- 238
    out := out || jsonb_build_array(jsonb_build_object('day', to_char(d, 'YYYYMMDD'), 'fetch', false, 'chosenAt', p.chosen_at));
    n := n + 1;
  end loop;
  if n = 0 and rc is not null then perform 1 from tally_light_pace where book_id = p_book for update; end if;
  if n = 0 and rc is not null and lim > 0 and tally_light_may(p_book) then     -- 265: only in room left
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
  n := n + nr + nf + nw;     -- 238; 265: the week's days too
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
comment on function public.tally_period_next_paced_part(uuid, integer, boolean, date) is 'tally period next, current or older year (migration 269)';
revoke all on function public.tally_period_next_paced_part(uuid, integer, boolean, date) from public, anon, authenticated;
grant execute on function public.tally_period_next_paced_part(uuid, integer, boolean, date) to service_role;

-- ---------------------------------------------------------------- 8. tally_period_next_paced (the same answer and callers: the current year, then the older one)
create or replace function public.tally_period_next_paced(p_book uuid, p_max integer, p_night boolean) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare out jsonb; ofy date;
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  -- a book the firm disconnected: nothing handed out (at once, whatever a running copy of tally-ingest remembers)
  if exists (select 1 from tally_links l where l.book_id = p_book and l.state = 'linked' and l.paused_at is not null) then return '[]'::jsonb; end if;
  -- the current year first, with all its re-reads (265's text, whole); the older year only when it has nothing to hand out
  out := tally_period_next_paced_part(p_book, p_max, p_night, null);
  if jsonb_array_length(coalesce(out, '[]'::jsonb)) = 0 then
    select x.fy_start into ofy from tally_period_older x where x.book_id = p_book and x.state = 'going';
    if found then out := tally_period_next_paced_part(p_book, p_max, p_night, ofy); end if;
  end if;
  return coalesce(out, '[]'::jsonb);
end $function$;
comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'tally period current year first, then older years (migration 269)';
revoke all on function public.tally_period_next_paced(uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.tally_period_next_paced(uuid, integer, boolean) to service_role;

-- ---------------------------------------------------------------- 9. tally_period_heads (staging's text, from migration 98; the changed lines marked 269)
create or replace function public.tally_period_heads(p_book uuid, p_day date, p_heads jsonb, p_via text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare p tally_period_pulls%rowtype; n int; h record; fy_to date;
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into p from tally_period_pulls where book_id = p_book;
  fy_to := (p.fy_start + interval '1 year' - interval '1 day')::date;
  -- review 245 R3: only while the pull goes (paused: refused in words, so the bridge leaves the day at once)
  if not found or p.state <> 'going' or p_day is null or p_day > (now() at time zone 'Asia/Kolkata')::date     -- 269
     or (not (p_day between p.fy_start and fy_to)     -- 269
         and not exists (select 1 from tally_period_older o where o.book_id = p_book and o.state = 'going' and p_day between o.fy_start and (o.fy_start + interval '1 year' - interval '1 day')::date)) then     -- 269: a day of the older year being read too
    return jsonb_build_object('ok', false, 'error', 'FinCom did not ask for this day');
  end if;
  if jsonb_typeof(coalesce(p_heads, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_heads) > 100000 then
    return jsonb_build_object('ok', false, 'error', 'the day''s list is not a list');
  end if;
  n := jsonb_array_length(p_heads);
  select * into h from tally_period_held(p_book, p_heads, 2000, coalesce((select x.seen from tally_period_days x where x.book_id = p_book and x.day = p_day), '{}'::jsonb));
  insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, via, counted_at, done_at)
  values (p_book, p.firm_id, p_day, n, h.held, p_heads, case when p_via = 'split' then 'split' else 'day' end, now(), case when h.held >= n then now() end)
  on conflict (book_id, day) do update set tally_n = excluded.tally_n, held_n = excluded.held_n, heads = excluded.heads, via = excluded.via, counted_at = now(),
    done_at = case when excluded.held_n >= excluded.tally_n then coalesce(tally_period_days.done_at, now()) end
    where tally_period_days.upload_at is null;
  return jsonb_build_object('ok', true, 'n', n, 'held', h.held, 'done', h.held >= n, 'want', h.want);
end $function$;
comment on function public.tally_period_heads(uuid, date, jsonb, text) is 'tally period heads, older years too (migration 269)';
revoke all on function public.tally_period_heads(uuid, date, jsonb, text) from public, anon, authenticated;
grant execute on function public.tally_period_heads(uuid, date, jsonb, text) to service_role;

-- ---------------------------------------------------------------- 10. tally_period_entries (staging's text, from migration 222; the changed lines marked 269)
create or replace function public.tally_period_entries(p_book uuid, p_day date, p_vouchers jsonb, p_lines jsonb, p_seen jsonb, p_gone jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $function$
declare d tally_period_days%rowtype; pp tally_period_pulls%rowtype; pr record; lk date; vs jsonb; ls jsonb; g text[]; stale int; res jsonb; h record; sn jsonb := '{}'::jsonb; hd jsonb; k text; w text;
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  select * into d from tally_period_days where book_id = p_book and day = p_day;
  if not found or d.heads is null then return jsonb_build_object('ok', false, 'error', 'FinCom did not ask for this day'); end if;
  -- review 245 R3: only while the pull goes, for a day of the part chosen
  select * into pp from tally_period_pulls where book_id = p_book;
  if not found or pp.state <> 'going' then return jsonb_build_object('ok', false, 'error', 'FinCom did not ask for this day'); end if;
  select d_from, d_to into pr from tally_period_range(pp.fy_start, pp.part);
  if (p_day < pr.d_from or p_day > pr.d_to)     -- 269
     and not exists (select 1 from tally_period_older o where o.book_id = p_book and o.state = 'going' and p_day between o.fy_start and (o.fy_start + interval '1 year' - interval '1 day')::date) then     -- 269: a day of the older year being read too
    return jsonb_build_object('ok', false, 'error', 'FinCom did not ask for this day');     -- 269
  end if;     -- 269
  if exists (select 1 from jsonb_array_elements(coalesce(p_vouchers, '[]'::jsonb)) v where coalesce(v->>'day', '') <> to_char(p_day, 'YYYY-MM-DD')) then
    return jsonb_build_object('ok', false, 'error', 'an entry of another date');
  end if;
  lk := tally_month_locked(p_book, array[p_day]);
  if lk is not null then
    -- review 245 R1: never fetched again; the one quiet line asks for the day to be uploaded once the month is unlocked
    w := 'FinCom did not bring in ' || to_char(p_day, 'DD-Mon-YYYY') || ': its month is locked in FinCom. Unlock the month; FinCom then reads this day by itself.';     -- 222
    update tally_period_days set upload_at = coalesce(upload_at, now()), upload_why = 'locked', upload_words = w where book_id = p_book and day = p_day;
    return jsonb_build_object('ok', true, 'locked', true, 'upload', w, 'stored', 0);
  end if;
  -- entries Tally gave that FinCom keeps no entry of (no ledger line): held as seen at their AlterID
  for k in select jsonb_object_keys(coalesce(case when jsonb_typeof(p_seen) = 'object' then p_seen end, '{}'::jsonb)) loop
    if length(k) between 1 and 100 and coalesce(p_seen->>k, '') ~ '^[0-9]{1,15}$' then sn := sn || jsonb_build_object(k, (p_seen->>k)::bigint); end if;
  end loop;
  -- MasterIDs Tally gave no entry for (p_gone): NOT taken out of the day's list (review 245 R2: one empty answer is no
  -- proof); a day whose entry is really gone ends when it is counted again (its fresh list no longer names it)
  hd := d.heads;
  -- an entry FinCom holds at a higher AlterID than Tally's answer gave: left as it is
  select coalesce(jsonb_agg(v), '[]'::jsonb) into vs from jsonb_array_elements(coalesce(p_vouchers, '[]'::jsonb)) v
   where not exists (select 1 from tally_vouchers t where t.book_id = p_book and t.guid = v->>'guid' and coalesce(t.alter_id, 0) > coalesce((v->>'alter')::bigint, 0));
  stale := jsonb_array_length(coalesce(p_vouchers, '[]'::jsonb)) - jsonb_array_length(vs);
  select coalesce(array_agg(v->>'guid'), '{}') into g from jsonb_array_elements(vs) v;
  select coalesce(jsonb_agg(l), '[]'::jsonb) into ls from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) l where l->>0 = any(g);
  if jsonb_array_length(vs) > 0 then
    res := tally_ingest_entries(p_book, vs, ls, true, false);
    if not coalesce((res->>'ok')::boolean, false) then
      return jsonb_build_object('ok', false, 'error', coalesce(res->>'error', 'not stored'), 'locked', coalesce((res->>'locked')::boolean, false));
    end if;
  end if;
  select * into h from tally_period_held(p_book, hd, 0, d.seen || sn);
  -- (the heads and the count are the latest tally_period_heads stored; only FinCom's side is written here)
  update tally_period_days set seen = seen || sn, held_n = h.held,
         done_at = case when h.held >= coalesce(tally_n, 0) then coalesce(done_at, now()) end where book_id = p_book and day = p_day;
  return jsonb_build_object('ok', true, 'stored', jsonb_array_length(vs), 'stale', stale, 'n', jsonb_array_length(hd), 'held', h.held, 'done', h.held >= jsonb_array_length(hd));
end $function$;
comment on function public.tally_period_entries(uuid, date, jsonb, jsonb, jsonb, jsonb) is 'tally period entries, older years too (migration 269)';
revoke all on function public.tally_period_entries(uuid, date, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.tally_period_entries(uuid, date, jsonb, jsonb, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------- 11. tally_post_linked_ok (staging's text, from migration 203; the added line marked 269)
create or replace function public.tally_post_linked_ok(p_firm uuid, p_client text, p_company text, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((
    select lg.g is not null
       and exists (select 1 from tally_post_beat_cos(p_device, p_bridge) a where a.guid = lg.g)
       and not exists (select 1 from tally_post_beat_cos(p_device, p_bridge) a join tally_post_beat_cos(p_device, p_bridge) b on b.name = a.name and b.guid <> a.guid
                        where a.guid = lg.g)
      from tally_devices me, (select tally_post_link_guid(p_firm, p_client, p_company) as g) lg
     where me.id = p_device and not coalesce(me.revoked, false)), false)
    and not tally_post_link_paused(p_firm, p_client, p_company, null)     -- 269: never for a book the firm disconnected (every take and take-over asks this)
$function$;
comment on function public.tally_post_linked_ok(uuid, text, text, uuid, text) is 'tally post linked ok, not while disconnected (migration 269)';
revoke all on function public.tally_post_linked_ok(uuid, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_linked_ok(uuid, text, text, uuid, text) to service_role;

-- ---------------------------------------------------------------- 12. tally_post_linked_open (staging's text, from migration 202; the added line marked 269)
create or replace function public.tally_post_linked_open(p_job uuid, p_device uuid, p_bridge text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce((select tally_post_linked_ok(j.firm_id, j.client_id, j.company, p_device, p_bridge) from tally_post_jobs j where j.id = p_job), false)
     and not coalesce((select tally_post_link_paused(j.firm_id, j.client_id, j.company, j.company_guid) from tally_post_jobs j where j.id = p_job), false)     -- 269: by the posting's GUID too
$function$;
comment on function public.tally_post_linked_open(uuid, uuid, text) is 'tally post linked open, not while disconnected (migration 269)';
revoke all on function public.tally_post_linked_open(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.tally_post_linked_open(uuid, uuid, text) to service_role;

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
    left join tally_period_older po on po.book_id = l.book_id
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
                          when s.fy = pp.fy_start and pp.state = 'going' then 'reading'
                          when s.fy = pp.fy_start then pp.state
                          when s.fy = po.fy_start and po.state = 'going' then 'reading'
                          when po.fy_start is not null and s.fy > po.fy_start then 'done'     -- read before the older reading moved on
                          else 'queued' end as st
                from (select g0::date as fy, greatest(g0::date, coalesce(b.from_date, g0::date)) as a,
                             least((g0 + interval '1 year' - interval '1 day')::date, t.today) as z,
                             greatest(least((g0 + interval '1 year' - interval '1 day')::date, t.today) - greatest(g0::date, coalesce(b.from_date, g0::date)) + 1, 0) as nd
                        from generate_series(
                               make_date(extract(year from t.today)::int - case when extract(month from t.today) < 4 then 1 else 0 end, 4, 1),
                               greatest(date '2000-04-01', (select make_date(extract(year from o.d)::int - case when extract(month from o.d) < 4 then 1 else 0 end, 4, 1)
                                                              from (select least(coalesce(b.from_date, pp.fy_start, t.today), coalesce(pp.fy_start, t.today), coalesce(po.fy_start, t.today),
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
