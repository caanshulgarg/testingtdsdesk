-- migration-264 (next-ttfv, 21-Dec-2026). Written, NOT run: the owner runs it after his own review (staging first).
-- Numbered 264: 257-260, 262 and 263 are taken, 261 is left for a bridge branch. Needs 104 (tally_connect_steps), 110
-- (tally_links) and 118 (the console); firms.is_test (119) is read when it is there.
-- Why: the owner's plan "A new CA firm sees value in 10 minutes", step 1: how long a new firm takes from sign-up to its
-- first client health check, step by step, and which firms are stuck right now (the console's "Time to first value",
-- owner only). Every milestone FinCom can work out from what it already keeps is worked out from it:
--   signed up        firms.created_at (never stored again)
--   firm set up      nothing keeps a firm's GSTIN today: only the app's mark (ttfv_mark('firm_set_up'), from the
--                    Getting started screen once it is built); until then unknown
--   Tally answering  the first time a bridge of the firm named a company open in Tally (tally_companies.first_seen:
--                    written by the bridge's beat / companies message only, never by a person)
--   company linked   the first link: least of tally_companies.linked_at, tally_links.linked_at, tally_connect_steps 'linked'
--   7 days read      a linked book holding all of the 7 days before its link day (tally_days: an empty day comes as a row
--                    too); clamped to the book's first day (tally_books.from_date); the time the last of them came
--   health opened    only the app's mark (ttfv_mark('health_opened'); until the health check screen exists, the first
--                    open of a client's Overview after the 7 days are read: ttfv_mark('client_opened'))
-- A worked-out time can move later (a link removed and made again, a day read again), so each milestone is KEPT once
-- found, in ttfv_marks (first reached wins; never updated). ttfv_capture() keeps them, for firms that signed up in the
-- last 366 days only (the report shows no older one; a step already kept is not looked at again): every 10 minutes
-- (pg_cron, when the database has it), on every mark and before every report. Running 264 keeps those of every such
-- existing firm (source 'backfill'); a milestone that cannot be worked out has no row: unknown, never zero.
-- What 264 adds (add-only; nothing existing is changed or removed):
--   ttfv_marks                 (firm, step) -> at, source; RLS on, no policy: only the functions below and the service role
--   ttfv_capture(firm)         keeps the worked-out milestones not kept yet (one firm, or every firm with null)
--   ttfv_mark(step)            the app: a signed-in member, for their own firm only (my_firm()); true once kept
--   ttfv_firms(days)           the console (service role only): each firm that signed up in the last N days with its
--                              milestones, bridge count and last connect step (codes only: no computer or Windows names)
-- One transaction, lock_timeout 10 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
begin;
set local lock_timeout = '10s';

do $guard$
declare bad text[] := '{}';
begin
  if to_regclass('public.tally_connect_steps') is null then bad := bad || 'tally_connect_steps (migration 104) is missing'::text; end if;
  if to_regclass('public.tally_links') is null then bad := bad || 'tally_links (migration 110) is missing'::text; end if;
  if to_regprocedure('public.my_firm()') is null then bad := bad || 'my_firm() is missing'::text; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'
              and p.proname in ('ttfv_capture', 'ttfv_mark', 'ttfv_firms')
              and coalesce(obj_description(p.oid, 'pg_proc'), '') not like 'migration 264:%') then
    bad := bad || 'a function named ttfv_capture / ttfv_mark / ttfv_firms that is not 264''s exists'::text; end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 264: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $guard$;

-- ---------------------------------------------------------------- the kept milestones
create table if not exists public.ttfv_marks (
  firm_id     uuid not null references public.firms(id) on delete cascade,
  step        text not null check (step in ('firm_set_up', 'tally_answering', 'company_linked', 'days_read', 'health_opened')),
  at          timestamptz not null,
  source      text not null check (source in ('worked_out', 'backfill', 'app', 'client_page')),
  recorded_at timestamptz not null default now(),
  primary key (firm_id, step)
);
alter table public.ttfv_marks enable row level security;
revoke all on public.ttfv_marks from public, anon, authenticated;
grant select, insert on public.ttfv_marks to service_role;

-- ---------------------------------------------------------------- worked out from what FinCom keeps
create or replace function public.ttfv_capture(p_firm uuid default null, p_source text default 'worked_out')
returns integer language plpgsql security definer set search_path = public, pg_temp as $fn$
declare n integer := 0; k integer;
begin
  if p_source not in ('worked_out', 'backfill') then raise exception 'ttfv_capture: bad source'; end if;
  -- Tally answering: the first company a bridge of the firm named open
  insert into ttfv_marks (firm_id, step, at, source)
  select c.firm_id, 'tally_answering', min(c.first_seen), p_source from tally_companies c
   where (p_firm is null or c.firm_id = p_firm)
     and exists (select 1 from firms f where f.id = c.firm_id and f.created_at > now() - interval '366 days')
     and not exists (select 1 from ttfv_marks m where m.firm_id = c.firm_id and m.step = 'tally_answering')
   group by c.firm_id
  on conflict (firm_id, step) do nothing;
  get diagnostics k = row_count; n := n + k;
  -- the first company linked
  insert into ttfv_marks (firm_id, step, at, source)
  select x.firm_id, 'company_linked', min(x.at), p_source from (
      select firm_id, linked_at as at from tally_companies where linked_at is not null and (p_firm is null or firm_id = p_firm)
      union all select firm_id, linked_at from tally_links where linked_at is not null and (p_firm is null or firm_id = p_firm)
      union all select firm_id, at from tally_connect_steps where step = 'linked' and (p_firm is null or firm_id = p_firm)) x
   where exists (select 1 from firms f where f.id = x.firm_id and f.created_at > now() - interval '366 days')
     and not exists (select 1 from ttfv_marks m where m.firm_id = x.firm_id and m.step = 'company_linked')
   group by x.firm_id
  on conflict (firm_id, step) do nothing;
  get diagnostics k = row_count; n := n + k;
  -- the 7 days before a linked book's link day (India's date), from the book's first day when it starts later; a book
  -- that starts on its link day: its first day held. The earliest such book of the firm
  insert into ttfv_marks (firm_id, step, at, source)
  select w.firm_id, 'days_read', min(w.done), p_source from (
      select b.firm_id, b.book_id, b.lk, b.d0, b.d1,
             (select case when count(*) = (b.d1 - b.d0 + 1) then greatest(max(d.at), b.lk) end
                from tally_days d where d.book_id = b.book_id and d.day between b.d0 and b.d1) as done
        from (select l.firm_id, l.book_id, l.lk, (l.lk at time zone 'Asia/Kolkata')::date - 1 as d1,
                     greatest((l.lk at time zone 'Asia/Kolkata')::date - 7, coalesce(tb.from_date, '1900-01-01'::date)) as d0
                from (select firm_id, book_id, min(linked_at) as lk from (
                        select firm_id, book_id, linked_at from tally_companies where linked_at is not null and (p_firm is null or firm_id = p_firm)
                        union all select firm_id, book_id, linked_at from tally_links where linked_at is not null and (p_firm is null or firm_id = p_firm)) a
                       group by firm_id, book_id) l
                join tally_books tb on tb.book_id = l.book_id
               where exists (select 1 from firms f where f.id = l.firm_id and f.created_at > now() - interval '366 days')
                 and not exists (select 1 from ttfv_marks m where m.firm_id = l.firm_id and m.step = 'days_read')) b
       where b.d0 <= b.d1
      union all
      -- the books start on (or after) the link day: nothing before it to read; its first day held
      select l.firm_id, l.book_id, null, null, null, greatest((select min(d.at) from tally_days d where d.book_id = l.book_id), l.lk)
        from (select firm_id, book_id, min(linked_at) as lk from (
                select firm_id, book_id, linked_at from tally_companies where linked_at is not null and (p_firm is null or firm_id = p_firm)
                union all select firm_id, book_id, linked_at from tally_links where linked_at is not null and (p_firm is null or firm_id = p_firm)) a
               group by firm_id, book_id) l
        join tally_books tb on tb.book_id = l.book_id
       where tb.from_date >= (l.lk at time zone 'Asia/Kolkata')::date
         and exists (select 1 from firms f where f.id = l.firm_id and f.created_at > now() - interval '366 days')
         and not exists (select 1 from ttfv_marks m where m.firm_id = l.firm_id and m.step = 'days_read')) w
   where w.done is not null and exists (select 1 from firms f where f.id = w.firm_id and f.created_at > now() - interval '366 days')
   group by w.firm_id
  on conflict (firm_id, step) do nothing;
  get diagnostics k = row_count; n := n + k;
  return n;
end $fn$;
comment on function public.ttfv_capture(uuid, text) is 'migration 264: keeps the time-to-first-value milestones FinCom can work out';

-- ---------------------------------------------------------------- the app's marks (the caller's own firm only)
-- firm_set_up: the firm's details filled from its GSTIN. health_opened: the client health check opened. client_opened: a
-- client's Overview opened (kept as health_opened until the health check screen exists). Either of the last two counts
-- only once the 7 days are read. true: the milestone is kept (now or before); the app then stops asking
create or replace function public.ttfv_mark(p_step text)
returns boolean language plpgsql security definer set search_path = public, pg_temp as $fn$
declare f uuid := my_firm(); s text := case when p_step = 'client_opened' then 'health_opened' else p_step end;
begin
  if f is null or auth.uid() is null then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_step is null or p_step not in ('firm_set_up', 'health_opened', 'client_opened') then raise exception 'ttfv_mark: unknown step' using errcode = '22023'; end if;
  if exists (select 1 from ttfv_marks where firm_id = f and step = s) then return true; end if;
  if s = 'health_opened' then
    perform ttfv_capture(f);
    if not exists (select 1 from ttfv_marks where firm_id = f and step = 'days_read') then return false; end if;
  end if;
  insert into ttfv_marks (firm_id, step, at, source) values (f, s, now(), case when p_step = 'client_opened' then 'client_page' else 'app' end)
  on conflict (firm_id, step) do nothing;
  return true;
end $fn$;
comment on function public.ttfv_mark(text) is 'migration 264: a time-to-first-value milestone the app saw, for the caller''s own firm';

-- ---------------------------------------------------------------- the console's figures (service role only)
-- each firm that signed up in the last p_days days (1 to 366; FinCom's own test firms left out), its milestones (null:
-- unknown), how many bridges it has (removed ones left out) and its last connect step (a code; never the detail text)
create or replace function public.ttfv_firms(p_days integer default 30)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $fn$
declare d integer := least(greatest(coalesce(p_days, 30), 1), 366);
begin
  perform ttfv_capture(null);
  return jsonb_build_object('as_of', now(), 'days', d, 'firms', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', f.id, 'name', f.name, 'signed_up', f.created_at,
      'firm_set_up', (select at from ttfv_marks m where m.firm_id = f.id and m.step = 'firm_set_up'),
      'tally_answering', (select at from ttfv_marks m where m.firm_id = f.id and m.step = 'tally_answering'),
      'company_linked', (select at from ttfv_marks m where m.firm_id = f.id and m.step = 'company_linked'),
      'days_read', (select at from ttfv_marks m where m.firm_id = f.id and m.step = 'days_read'),
      'health_opened', (select at from ttfv_marks m where m.firm_id = f.id and m.step = 'health_opened'),
      'bridges', (select count(*) from tally_devices t where t.firm_id = f.id and not coalesce(t.revoked, false)),
      'last_step', s.step, 'last_step_at', s.at) order by f.created_at desc)
      from firms f
      left join lateral (select c.step, c.at from tally_connect_steps c where c.firm_id = f.id order by c.at desc limit 1) s on true
     where f.created_at > now() - make_interval(days => d)
       and not coalesce((to_jsonb(f) ->> 'is_test')::boolean, false)), '[]'::jsonb));
end $fn$;
comment on function public.ttfv_firms(integer) is 'migration 264: the console''s time-to-first-value rows';

-- ---------------------------------------------------------------- grants
revoke all on function public.ttfv_capture(uuid, text) from public, anon, authenticated;
grant execute on function public.ttfv_capture(uuid, text) to service_role;
revoke all on function public.ttfv_firms(integer) from public, anon, authenticated;
grant execute on function public.ttfv_firms(integer) to service_role;
revoke all on function public.ttfv_mark(text) from public, anon;
grant execute on function public.ttfv_mark(text) to authenticated, service_role;

-- ---------------------------------------------------------------- the backfill (every existing firm), and the schedule
select public.ttfv_capture(null, 'backfill');
do $cron$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('ttfv-capture', '*/10 * * * *', 'select public.ttfv_capture(null)');   -- same name: replaced, never doubled
  end if;
end $cron$;

commit;
