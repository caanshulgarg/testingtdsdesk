-- migration-259-parked-list.sql (19-Dec-2026, branch next-parked-read, with FinCom Bridge 2.5.39). Written, NOT run: the
-- owner reads it and runs it, then tally-ingest, then bridge 2.5.39. Made-up data only in its test (tests/run_migration259.py,
-- a throwaway PostgreSQL). Number 259: 258 is next-post-autoheal's; this runs after it but needs nothing of it.
--
-- Why (the owner, 19-Dec-2026, offered a separate test script for his test company: "Rather than this give me something in
-- my own client or dont give just make it live and will check there only"): TallyPrime 3.0+ keeps an entry it set aside on
-- import outside the books (Alt+O (Import) > Exceptions). FinCom's reads never see it, so a held entry's page could not
-- say whether Tally still holds it. FinCom Bridge 2.5.39 reads Tally's list once a day (FinComParked, read only) for a
-- company this cloud names, and sends it here.
--
--   tally_parked_lists: one row a book and day (read_on, the bridge's day): Tally's parked entries as the bridge read them
--     (items: [[FinCom mark, Tally's error type, date, voucher type, number, GUID]] of entries carrying a FinCom mark only;
--     the mark, never the narration; an entry without a mark, a person's own in Tally, is a count only: unmarked), or
--     ok = false with why ("Tally can't list parked entries here"); read_at: when the bridge read Tally (the app says
--     nothing of an entry sent, queued or changed after it), received_at: when it came here; held_n / seen_n: the book's
--     held entries then, and how many of them carry a mark in the list (the log). 90 days kept a book.
--   tally_parked_put(firm, book, day, ok, why, form, items, more, read_at, unmarked): the bridge's list kept (service_role:
--     tally-ingest).
--   tally_parked_wanted(firm, books[]): of these books, those with entries held with an exceptions reply (the register's
--     needs_review rows whose words are Tally's exception words) and no list today (India time), nor a "can't list" in
--     the last 7 days: the heartbeat names their companies to the bridge (parkedAsk).
--
-- Shown and logged only: NOTHING here sends, resends, settles or closes an entry; migration 258's resend rules unchanged.
-- Add-only: one new table, two new functions; nothing dropped, deleted (but this table's own rows over 90 days) or
-- altered. One transaction, lock_timeout 10 s; safe to run twice. SECURITY DEFINER with search_path public, pg_temp. Grants
-- explicit: the table: service_role reads and writes, authenticated reads its own firm's rows (row security, my_firm()),
-- anon nothing; the functions: service_role only.
begin;
set local lock_timeout = '10s';

create table if not exists public.tally_parked_lists (
  book_id  uuid not null references public.tally_books(book_id) on delete restrict,
  firm_id  uuid not null,
  read_on  date not null,
  read_at  timestamptz not null default now(),
  ok       boolean not null,
  why      text not null default '',
  form     smallint,
  items    jsonb not null default '[]'::jsonb,
  more     boolean not null default false,
  unmarked integer not null default 0,
  received_at timestamptz not null default now(),
  held_n   integer not null default 0,
  seen_n   integer not null default 0,
  primary key (book_id, read_on)
);
create index if not exists tally_parked_lists_firm on public.tally_parked_lists (firm_id, read_at desc);
alter table public.tally_parked_lists enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tally_parked_lists' and policyname = 'tally_parked_lists_read') then
    create policy tally_parked_lists_read on public.tally_parked_lists for select to authenticated using (firm_id = public.my_firm());
  end if;
end $$;
revoke all on public.tally_parked_lists from public, anon, authenticated;
grant select on public.tally_parked_lists to authenticated;
grant select, insert, update, delete on public.tally_parked_lists to service_role;

create or replace function public.tally_parked_put(p_firm uuid, p_book uuid, p_day date, p_ok boolean, p_why text, p_form integer, p_items jsonb, p_more boolean, p_read_at timestamptz, p_unmarked integer)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare items jsonb := '[]'::jsonb; r jsonb; m text; held integer := 0; seen integer := 0;
  -- when the bridge read Tally; the time received when it sent none, or one ahead by more than 5 minutes or 3 days old
  rat timestamptz := case when p_read_at is null or p_read_at > now() + interval '5 minutes' or p_read_at < now() - interval '3 days' then now() else p_read_at end;
begin
  if coalesce(auth.role(), 'service_role') <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_day is null or p_day < current_date - 2 or p_day > current_date + 1 or p_ok is null then return jsonb_build_object('ok', false, 'error', 'not a day FinCom takes'); end if;
  if p_ok and (p_form is null or p_form not between 0 and 1 or p_items is null or coalesce(p_unmarked, 0) not between 0 and 1000000 or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 2000) then
    return jsonb_build_object('ok', false, 'error', 'not a list FinCom takes');
  end if;
  if not exists (select 1 from public.tally_books b where b.book_id = p_book and b.firm_id = p_firm) then
    return jsonb_build_object('ok', false, 'error', 'no such book in this firm');
  end if;
  if p_ok then
    for r in select * from jsonb_array_elements(p_items) loop
      m := case when jsonb_typeof(r) = 'array' then left(regexp_replace(regexp_replace(coalesce(r->>0, ''), '^\s*TDSDesk:', '', 'i'), '[^A-Za-z0-9]', '', 'g'), 80) else '' end;
      if m <> '' then   -- an entry without a FinCom mark is never kept (the bridge sends it as a count only)
        items := items || jsonb_build_array(jsonb_build_array(m, left(coalesce(r->>1, ''), 120),
          left(coalesce(r->>2, ''), 8), left(coalesce(r->>3, ''), 60), left(coalesce(r->>4, ''), 60), left(coalesce(r->>5, ''), 100)));
      end if;
    end loop;
  end if;
  -- the log: the book's held entries now, and how many carry a mark Tally's list has
  select count(*), count(*) filter (where p_ok and exists (select 1 from jsonb_array_elements(items) i
           where i->>0 <> '' and i->>0 = regexp_replace(g.fincom_id, '[^A-Za-z0-9]', '', 'g')))
    into held, seen
    from public.tally_post_register g where g.book_id = p_book and g.firm_id = p_firm and g.state = 'needs_review';
  insert into public.tally_parked_lists (book_id, firm_id, read_on, read_at, received_at, ok, why, form, items, more, unmarked, held_n, seen_n)
    values (p_book, p_firm, p_day, rat, now(), p_ok, left(coalesce(p_why, ''), 200), case when p_ok then p_form end, items, p_ok and coalesce(p_more, false),
      case when p_ok then coalesce(p_unmarked, 0) else 0 end, held, seen)
    on conflict (book_id, read_on) do update set read_at = excluded.read_at, received_at = excluded.received_at, ok = excluded.ok, why = excluded.why,
      form = excluded.form, items = excluded.items, more = excluded.more, unmarked = excluded.unmarked, held_n = excluded.held_n, seen_n = excluded.seen_n;
  delete from public.tally_parked_lists where book_id = p_book and read_on < p_day - 90;
  return jsonb_build_object('ok', true, 'kept', jsonb_array_length(items), 'held', held, 'seen', seen);
end $function$;
revoke all on function public.tally_parked_put(uuid, uuid, date, boolean, text, integer, jsonb, boolean, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.tally_parked_put(uuid, uuid, date, boolean, text, integer, jsonb, boolean, timestamptz, integer) to service_role;

-- Tally's exception words in a held entry's register words (Import Exceptions, a master or voucher number missing, a
-- ledger that does not exist)
create or replace function public.tally_parked_wanted(p_firm uuid, p_books uuid[])
returns uuid[] language sql stable security definer set search_path = public, pg_temp as $function$
  select coalesce(array_agg(distinct g.book_id), '{}'::uuid[])
    from public.tally_post_register g
   where coalesce(auth.role(), 'service_role') = 'service_role'
     and g.firm_id = p_firm and g.book_id = any((coalesce(p_books, '{}'::uuid[]))[1:50]) and g.state = 'needs_review'
     and coalesce(g.tally_words, '') ~* '(import\s+exceptions|exceptions?\s*[:=]?\s*[1-9]|is\s+missing|does\s+not\s+exist)'
     and not exists (select 1 from public.tally_parked_lists l where l.book_id = g.book_id
                      and (l.read_on >= (now() at time zone 'Asia/Kolkata')::date or (not l.ok and l.read_at > now() - interval '7 days')))
$function$;
revoke all on function public.tally_parked_wanted(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.tally_parked_wanted(uuid, uuid[]) to service_role;

commit;
