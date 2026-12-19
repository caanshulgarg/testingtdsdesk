-- migration-254-stock-positions.sql (19-Dec-2026, branch next-bridge-expalloc, with FinCom Bridge 2.5.36; the owner's
-- decision of 19-Dec-2026: "Approved, read stock positions too"). Written, NOT run: the owner reads it and runs it.
-- Made-up data only in its test (tests/run_migration254.py, a throwaway PostgreSQL).
--
-- Why not 134's tally_stock_reads: that table keeps ONE pair of figures per book and period (the Stock-in-Hand group's
-- opening and closing, on a person's click of "Bring stock from Tally"); it has 0 rows on staging because it is filled only
-- by that click. The stock positions are one row per stock item at a day: a table of their own.
--
--   tally_stock_positions: per book, day (as_of) and stock item (its GUID; godown '' = all godowns together, as bridge
--     2.5.36 reads them), the item's MasterID, name, unit, closing quantity and value as Tally gives them, and when read.
--   tally_stock_positions_on: the switch, one row per computer (tally_devices.id) that may read the stock positions.
--     No row: off (the default for every computer). service_role only: no one signed in reads or writes it; tally-ingest
--     answers the computer's heartbeat with stockPos: true only while its row is here. Leave it empty until
--     FinComStockPositions is timed on ZZ BIG TEST.
--   tally_stock_positions_put(firm, book, as_of, part, rows): one part of a day's read from the bridge (rows: up to 2,000
--     [guid, MasterID, name, unit, quantity, value]). Part 0 starts the day's read: that book's rows of that day are
--     replaced, and its rows more than 31 days older are let go (one month kept). Each row checked; a row that is not one
--     is skipped and counted.
--
-- Two new tables and one new function; nothing else changed. One transaction, lock_timeout 10 s; safe to run twice. Grants
-- explicit: service_role (tally-ingest) reads and writes the table and runs the function; authenticated reads its own
-- firm's rows only (row security, my_firm()); anon nothing. Deploy: this file, then tally-ingest (it answers "not set up
-- yet" until this has run), then bridge 2.5.36.
begin;
set local lock_timeout = '10s';

create table if not exists public.tally_stock_positions (
  book_id   uuid not null references public.tally_books(book_id) on delete restrict,
  firm_id   uuid not null,
  as_of     date not null,
  item_guid text not null check (length(item_guid) between 1 and 100),
  godown    text not null default '',
  master_id bigint,
  name      text not null,
  unit      text not null default '',
  qty       numeric(20,4) not null default 0,
  value     numeric(18,2) not null default 0,
  read_at   timestamptz not null default now(),
  primary key (book_id, as_of, item_guid, godown)
);
alter table public.tally_stock_positions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'tally_stock_positions' and policyname = 'tally_stock_positions_read') then
    create policy tally_stock_positions_read on public.tally_stock_positions for select to authenticated using (firm_id = public.my_firm());
  end if;
end $$;
revoke all on public.tally_stock_positions from public, anon, authenticated;
grant select on public.tally_stock_positions to authenticated;
grant select, insert, update, delete on public.tally_stock_positions to service_role;

create table if not exists public.tally_stock_positions_on (
  device_id uuid primary key references public.tally_devices(id) on delete cascade,
  on_at     timestamptz not null default now(),
  why       text not null default ''
);
alter table public.tally_stock_positions_on enable row level security;
revoke all on public.tally_stock_positions_on from public, anon, authenticated;
grant select, insert, delete on public.tally_stock_positions_on to service_role;

create or replace function public.tally_stock_positions_put(p_firm uuid, p_book uuid, p_as_of date, p_part integer, p_rows jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare r jsonb; n integer := 0; bad integer := 0; g text; nm text; q numeric; v numeric;
begin
  if auth.role() <> 'service_role' then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_as_of is null or p_as_of < date '2000-01-01' or p_as_of > current_date + 1 then return jsonb_build_object('ok', false, 'error', 'not a day FinCom takes'); end if;
  if p_part is null or p_part < 0 or p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    return jsonb_build_object('ok', false, 'error', 'not a part FinCom takes');
  end if;
  if not exists (select 1 from public.tally_books b where b.book_id = p_book and b.firm_id = p_firm) then
    return jsonb_build_object('ok', false, 'error', 'no such book in this firm');
  end if;
  if p_part = 0 then
    delete from public.tally_stock_positions where book_id = p_book and (as_of = p_as_of or as_of < p_as_of - 31);
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      g := r->>0; nm := r->>2; q := (r->>4)::numeric; v := (r->>5)::numeric;
      if jsonb_typeof(r) <> 'array' or g is null or length(g) not between 1 and 100 or coalesce(nm, '') = '' or abs(q) >= 1e16 or abs(v) >= 1e16 then
        bad := bad + 1; continue;
      end if;
      insert into public.tally_stock_positions (book_id, firm_id, as_of, item_guid, master_id, name, unit, qty, value, read_at)
        values (p_book, p_firm, p_as_of, g, nullif(r->>1, '')::bigint, left(nm, 200), left(coalesce(r->>3, ''), 40), round(q, 4), round(v, 2), now())
        on conflict (book_id, as_of, item_guid, godown) do update set master_id = excluded.master_id, name = excluded.name, unit = excluded.unit,
          qty = excluded.qty, value = excluded.value, read_at = excluded.read_at;
      n := n + 1;
    exception when invalid_text_representation or numeric_value_out_of_range then
      bad := bad + 1;
    end;
  end loop;
  return jsonb_build_object('ok', true, 'kept', n, 'skipped', bad);
end $function$;
revoke all on function public.tally_stock_positions_put(uuid, uuid, date, integer, jsonb) from public, anon, authenticated;
grant execute on function public.tally_stock_positions_put(uuid, uuid, date, integer, jsonb) to service_role;

commit;
