-- Migration 298 (29-Dec-2026, branch next-asks-norepeat-1229): Daily Check never asks the client the same thing twice
-- (the owner: "repeat things should not be asked from the client"). Staging, 29-Dec: Leads Brand Connect got 700 Draft
-- questions at once; 247 were the same bank lines again (one statement uploaded twice), and most of the rest were lines
-- to the same few counterparties. Written and tested here (tests/run_migration298.py on pg_stand); not run anywhere.
-- Needs 206 and 207 (night_apply must be 207's, by md5). Deploy assistant-night from the same branch with it: the night's
-- checks (server/_shared/nightchecks.js) give each finding its group key (facts.gk), the group's words (facts.gtext)
-- and count (facts.gn); a night run on the old code gives none, and night_apply then works exactly as 207's.
--
-- What changes:
--   client_asks.group_key   the pattern the line's answer is shared by (the same counterparty and direction; for entries
--                           the same party); kept on every question of the key, so it is never asked twice
--   client_asks.group_of    a line put under another question (its group's head): never sent by itself (asks.js
--                           sendable leaves it out; remind_due only reminds of what was sent), and it follows its head:
--                           Asked, Answered (with the head's reply), Closed and Opened again with it (trigger
--                           client_asks_group_follow). Every finding keeps its own question row (unique finding_id), so
--                           no line is silent: each is resolved, under Needs you, or in exactly one question
--   night_apply             a new line whose key has an open question (Draft or Asked) is put under it, not asked again;
--                           a key already Answered: the line goes under that answer (Answered, the reply shown, "answered
--                           before" in its history), or, if that question was closed, as a new question already Answered
--                           with the earlier reply, for the firm to enter; otherwise one new question for the whole group,
--                           in the group's words. A head whose own line is settled hands its question to the next open
--                           line of its group (ask_group_handover). Counts gain joined and earlier.
--   ask_send_prepare        (ask_send_prepare__inner after migration 288) the send's questions: a group's first question
--                           only; 206's body with that one condition, guarded by md5
--   ask_regroup(firm, client, batch) / ask_regroup_undo(batch)   (the service role only) a one-time regroup of the open
--                           DRAFT questions that were never in any send, by the key the night gave them (run it after the
--                           first night on the new code; a group with words a person edited is left as it is); every change kept in client_asks_regroup, undone by batch
--                           (only where the questions are still Draft). Not run by this migration.
-- ADD-ONLY: two columns, their checks and indexes, one table, four functions, one trigger; night_apply and ask_send_prepare(__inner)
-- replaced with the same arguments, grants and comment. No row changes. Safe to run twice. One transaction, lock_timeout 3 s.
begin;
set local lock_timeout = '3s';

do $g$
declare src text := coalesce((select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure('public.night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text)')), '');
  o text;
begin
  -- 207's body, or this migration's own (run twice)
  if src not in ('e07a52ab57cae62b36f5f6357a22e1e9', '5c83a8cf10276a1a9a153e1d369e6e5d') then
    raise exception 'migration 298: night_apply is not migration 207''s (md5 %): stopped, nothing changed', nullif(src, '');
  end if;
  -- (review) the send's questions (ask_send_prepare, or ask_send_prepare__inner after migration 288): 206's body, or 298's
  if coalesce((select md5(p.prosrc) from pg_proc p where p.oid = coalesce(to_regprocedure('public.ask_send_prepare__inner(text, uuid[], text)'), to_regprocedure('public.ask_send_prepare(text, uuid[], text)'))), '')
     not in ('40fb725a8075837dbf3d823dd5838e83', '2e06d5367bf7996f56e328731970cc61') then
    raise exception 'migration 298: the send''s questions (ask_send_prepare) are not migration 206''s: stopped, nothing changed';
  end if;
  -- a same-named object made by something else: stop, naming it
  foreach o in array array['ask_group_follow()', 'ask_group_handover(uuid)', 'ask_regroup(uuid, text, text)', 'ask_regroup_undo(text)'] loop
    if to_regprocedure('public.' || o) is not null and coalesce(obj_description(to_regprocedure('public.' || o), 'pg_proc'), '') <> 'asks never repeated (migration 298)' then
      raise exception 'migration 298: function % is already there and is not this migration''s: stopped, nothing changed', o;
    end if;
  end loop;
  if to_regclass('public.client_asks_regroup') is not null and coalesce(obj_description(to_regclass('public.client_asks_regroup'), 'pg_class'), '') <> 'asks never repeated (migration 298)' then
    raise exception 'migration 298: table client_asks_regroup is already there and is not this migration''s: stopped, nothing changed';
  end if;
  if exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'client_asks' and ((c.column_name = 'group_key' and c.data_type <> 'text') or (c.column_name = 'group_of' and c.data_type <> 'uuid'))) then
    raise exception 'migration 298: client_asks.group_key or group_of is already there with another type: stopped, nothing changed';
  end if;
end $g$;

alter table public.client_asks add column if not exists group_key text;
alter table public.client_asks add column if not exists group_of uuid;
do $c$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.client_asks'::regclass and conname = 'client_asks_group_key_len') then
    alter table public.client_asks add constraint client_asks_group_key_len check (group_key is null or length(group_key) between 1 and 300);
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.client_asks'::regclass and conname = 'client_asks_group_of_fkey') then
    alter table public.client_asks add constraint client_asks_group_of_fkey foreign key (group_of) references public.client_asks (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.client_asks'::regclass and conname = 'client_asks_group_not_self') then
    alter table public.client_asks add constraint client_asks_group_not_self check (group_of is null or group_of <> id);
  end if;
end $c$;
create index if not exists client_asks_group on public.client_asks (firm_id, client_id, group_key) where group_key is not null;
create index if not exists client_asks_group_of on public.client_asks (group_of) where group_of is not null;
comment on column public.client_asks.group_key is 'the pattern the line''s answer is shared by (migration 298): never asked twice';
comment on column public.client_asks.group_of is 'the question this line is put under (migration 298): never sent by itself, follows it';

-- the regroup's record: what each question was before, so a batch can be undone
create table if not exists public.client_asks_regroup (
  id bigserial primary key,
  batch text not null check (length(batch) between 1 and 100),
  firm_id uuid not null,
  client_id text not null,
  ask_id uuid not null,
  old_text text not null,
  old_edited text,
  old_group_key text,
  old_group_of uuid,
  new_group_of uuid,
  at timestamptz not null default now(),
  undone_at timestamptz
);
create index if not exists client_asks_regroup_batch on public.client_asks_regroup (batch);
alter table public.client_asks_regroup enable row level security;
revoke all on table public.client_asks_regroup from public, anon, authenticated;
revoke all on sequence public.client_asks_regroup_id_seq from public, anon, authenticated;
grant select on table public.client_asks_regroup to service_role;
comment on table public.client_asks_regroup is 'asks never repeated (migration 298)';

-- a group's head settled by itself (its document came, its entry is in the books, the firm looks first, no longer found):
-- the next open line of the group leads the question from now on, with the same words; the old head goes under it
create or replace function public.ask_group_handover(p_id uuid) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare a public.client_asks; nh uuid;
begin
  select * into a from public.client_asks x where x.id = p_id;
  if a.id is null or a.group_of is not null then return null; end if;
  select x.id into nh from public.client_asks x join public.night_findings n on n.id = x.finding_id where x.group_of = a.id and x.state <> 'closed' order by x.created_at, n.key, x.id limit 1;
  if nh is null then return null; end if;
  update public.client_asks set group_of = null, text = a.text, edited = a.edited, history = public.asst_hist(history, 'Leads its group''s question now') where id = nh;
  update public.client_asks set group_of = nh where group_of = a.id and id <> nh;
  update public.client_asks set group_of = nh where id = a.id;
  return nh;
end $$;

-- the lines under a question follow it: Asked, Answered (with its reply), Closed, Opened again
create or replace function public.ask_group_follow() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.group_of is not null or (new.state is not distinct from old.state and new.answer is not distinct from old.answer) then return null; end if;
  if new.state = 'closed' then
    update public.client_asks m set state = 'closed', closed_by = new.closed_by, close_ref = new.close_ref, history = public.asst_hist(m.history, 'Closed with its group''s question')
     where m.group_of = new.id and m.state <> 'closed';
  elsif old.state = 'closed' then
    -- (only what a person's close of the question closed: a line settled by itself stays closed)
    update public.client_asks m set state = new.state, answer = new.answer, closed_by = null, close_ref = null, history = public.asst_hist(m.history, 'Opened again with its group''s question')
     where old.closed_by = 'person' and m.group_of = new.id and m.state = 'closed' and m.closed_by = 'person';
  else
    update public.client_asks m set state = new.state, answer = new.answer,
      history = public.asst_hist(m.history, case new.state when 'asked' then 'Asked with its group''s question' when 'answered' then 'Reply (to its group''s question): ' || left(coalesce(new.answer, ''), 200) else 'With its group''s question' end)
     where m.group_of = new.id and m.state <> 'closed';
  end if;
  return null;
end $$;
create or replace trigger client_asks_group_follow after update of state, answer on public.client_asks
  for each row when (new.group_of is null) execute function public.ask_group_follow();

-- one client's night: findings, questions, entries, the run, all at once and safe to repeat (rule 4); 207's, with groups
create or replace function public.night_apply(p_firm uuid, p_client text, p_night date, p_version text, p_findings jsonb, p_entries jsonb, p_complete boolean, p_why text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  f jsonb; e jsonb; cur public.night_findings; fid uuid; st text; ev jsonb; seen text[] := '{}'; eseen text[] := '{}';
  q public.client_asks; h public.client_asks; gk text; gt text; nm text;
  wk date := public.asst_week(p_night); c_new int := 0; c_asks int := 0; c_closed int := 0; c_res int := 0; c_you int := 0; c_ent int := 0; c_clear int := 0; c_join int := 0; c_earl int := 0;
begin
  perform pg_advisory_xact_lock(hashtext('night|' || p_firm::text || '|' || p_client));
  insert into public.night_runs as r (firm_id, client_id, night, books_version, status) values (p_firm, p_client, p_night, coalesce(p_version, ''), 'running')
    on conflict (firm_id, client_id, night) do update set books_version = excluded.books_version;
  -- (298) the questions already there learn their key first, so a new line finds them whichever comes first tonight
  update public.client_asks a set group_key = left(x.gk, 300)
    from (select y->>'kind' as k, y->>'key' as ky, y->'facts'->>'gk' as gk from jsonb_array_elements(coalesce(p_findings, '[]'::jsonb)) y where coalesce(y->'facts'->>'gk', '') <> '') x, public.night_findings n
   where n.firm_id = p_firm and n.client_id = p_client and n.kind = x.k and n.key = x.ky and a.finding_id = n.id and a.group_key is null;
  for f in select * from jsonb_array_elements(coalesce(p_findings, '[]'::jsonb)) loop
    seen := seen || ((f->>'kind') || '|' || (f->>'key'));
    st := f->>'state'; ev := case when st = 'resolved' then coalesce(f->'evidence', '[]'::jsonb) else '[]'::jsonb end;
    gk := nullif(left(coalesce(f->'facts'->>'gk', ''), 300), ''); gt := nullif(left(btrim(coalesce(f->'facts'->>'gtext', '')), 1000), '');
    cur := null;
    select * into cur from public.night_findings x where x.firm_id = p_firm and x.client_id = p_client and x.kind = f->>'kind' and x.key = f->>'key';
    if cur.id is not null then
      if cur.decided_by is not null or cur.state = 'dismissed' then st := cur.state; ev := cur.evidence;      -- a person's choice stays
      elsif cur.undone_at is not null and st = 'resolved' then                                               -- undone or rejected: never resolved again
        st := case when cur.state = 'you' then 'you' else 'ask' end; ev := '[]'::jsonb; end if;
      update public.night_findings set facts = coalesce(f->'facts', '{}'::jsonb), state = st, evidence = ev,
        candidates = case when st = 'you' and cur.decided_by is null then coalesce(f->'candidates', '[]'::jsonb) else candidates end, last_seen = greatest(last_seen, p_night)
       where id = cur.id;
      fid := cur.id;
    else
      insert into public.night_findings (firm_id, client_id, kind, key, facts, state, evidence, candidates, first_seen, last_seen)
        values (p_firm, p_client, f->>'kind', f->>'key', coalesce(f->'facts', '{}'::jsonb), st, ev, case when st = 'you' then coalesce(f->'candidates', '[]'::jsonb) else '[]'::jsonb end, p_night, p_night)
        returning id into fid;
      c_new := c_new + 1;
    end if;
    if st = 'resolved' then c_res := c_res + 1; elsif st = 'you' then c_you := c_you + 1; end if;
    q := null;
    select * into q from public.client_asks a where a.finding_id = fid;
    h := null;
    -- (298) the question of this key already there: an open one first (the oldest), then one answered, then the latest
    -- closed by a person with a reply
    if st = 'ask' and gk is not null and (q.id is null or (q.state = 'closed' and q.closed_by in ('document', 'entry', 'fincom') and cur.id is not null and cur.state <> 'ask')) then
      select * into h from public.client_asks a where a.firm_id = p_firm and a.client_id = p_client and a.group_key = gk and a.group_of is null and a.id is distinct from q.id
         and (a.state in ('draft', 'asked', 'answered') or (a.state = 'closed' and a.closed_by = 'person' and a.answer is not null))
       order by case when a.state in ('draft', 'asked') then 0 when a.state = 'answered' then 1 else 2 end,
                case when a.state = 'closed' then -extract(epoch from a.created_at) else extract(epoch from a.created_at) end, a.id
       limit 1;
      nm := to_char(h.created_at at time zone 'Asia/Kolkata', 'DD-Mon');
    end if;
    if st = 'ask' and q.id is null and coalesce(f->'facts'->>'ask_text', '') <> '' then
      if h.id is not null and h.state in ('draft', 'asked') then
        -- never asked twice: put under the open question of the same kind of line
        insert into public.client_asks (firm_id, client_id, finding_id, week, text, state, group_key, group_of, history)
          values (p_firm, p_client, fid, wk, f->'facts'->>'ask_text', h.state, gk, h.id, public.asst_hist(null, 'Found by the night check: put under the open question of ' || nm || ', not asked again'))
          on conflict (finding_id) do nothing;
        c_join := c_join + 1;
      elsif h.id is not null and h.state = 'answered' then
        -- answered already: the reply stands for this line too
        insert into public.client_asks (firm_id, client_id, finding_id, week, text, state, answer, group_key, group_of, history)
          values (p_firm, p_client, fid, wk, f->'facts'->>'ask_text', 'answered', h.answer, gk, h.id, public.asst_hist(null, 'Answered before: the client''s reply to the same question of ' || nm || ' (not asked again)'))
          on conflict (finding_id) do nothing;
        c_earl := c_earl + 1;
      elsif h.id is not null then
        -- answered and closed before: a question already Answered with that reply, for the firm to enter; never sent
        insert into public.client_asks (firm_id, client_id, finding_id, week, text, state, answer, group_key, history)
          values (p_firm, p_client, fid, wk, coalesce(gt, f->'facts'->>'ask_text'), 'answered', h.answer, gk,
                  public.asst_hist(null, 'Answered before: the client''s reply to the same question of ' || nm || ': ' || left(coalesce(h.answer, ''), 200) || ' (not asked again)'))
          on conflict (finding_id) do nothing;
        c_earl := c_earl + 1;
      else
        -- a new question; one a finding, ever: a closed or answered one is never made again (unique finding_id); a group's
        -- first line carries the group's words
        insert into public.client_asks (firm_id, client_id, finding_id, week, text, group_key, history)
          values (p_firm, p_client, fid, wk, coalesce(gt, f->'facts'->>'ask_text'), gk, public.asst_hist(null, 'Found by the night check')) on conflict (finding_id) do nothing;
        c_asks := c_asks + 1;
      end if;
    elsif st = 'ask' and q.id is not null and q.state = 'closed' and q.closed_by in ('document', 'entry', 'fincom') and cur.id is not null and cur.state <> 'ask' then
      -- back to a question (FinCom's answer is gone, the firm's look is no longer needed, or it is found again): under the
      -- open or answered question of its key if there is one, else a new Draft on this week's list (a question a PERSON
      -- closed stays closed)
      if h.id is not null and h.state in ('draft', 'asked', 'answered') then
        update public.client_asks set state = h.state, answer = h.answer, closed_by = null, close_ref = null, week = wk, group_key = gk, group_of = h.id,
          history = public.asst_hist(history, 'Found again: put under the question of ' || nm) where id = q.id;
        c_join := c_join + 1;
      else
        update public.client_asks set state = 'draft', closed_by = null, close_ref = null, week = wk, group_of = null, history = public.asst_hist(history, 'Asked again: found again by the night check') where id = q.id;
        c_asks := c_asks + 1;
      end if;
    elsif st = 'resolved' and q.id is not null and q.state <> 'closed' then
      -- closes by itself: the document came, or the entry is in the books (a group's head hands its question on first)
      perform public.ask_group_handover(q.id);
      update public.client_asks set state = 'closed',
        closed_by = case when exists (select 1 from jsonb_array_elements(ev) x where x->>'t' in ('doc', 'twob', 'challan', 'salary')) then 'document' else 'entry' end,
        close_ref = ev->0->>'ref', history = public.asst_hist(history, 'Closed: ' || coalesce(ev->0->>'label', 'answered'))
       where id = q.id;
      c_closed := c_closed + 1;
    elsif st in ('you', 'dismissed') and q.id is not null and q.state = 'draft' then
      -- (207) not a question any more: the firm looks first. Its Draft is closed (never sent); an Asked or Answered one stays
      -- as it is (the page shows it under Needs you, never From clients)
      perform public.ask_group_handover(q.id);
      update public.client_asks set state = 'closed', closed_by = 'fincom', history = public.asst_hist(history, 'Closed: the firm looks at it first') where id = q.id;
      c_closed := c_closed + 1;
    end if;
    -- (298) a group's words follow tonight's lines while nobody has sent or edited them (a question of one keeps its own)
    if st = 'ask' and gt is not null then
      update public.client_asks a set text = gt
       where a.id = (select coalesce(x.group_of, x.id) from public.client_asks x where x.finding_id = fid) and a.state = 'draft' and a.group_of is null and a.edited is null and a.text <> gt
         and exists (select 1 from public.client_asks m where m.group_of = a.id);
    end if;
  end loop;
  if p_complete then
    -- what is no longer found (the books were put right): cleared, its open question closed
    for cur in select * from public.night_findings x where x.firm_id = p_firm and x.client_id = p_client and x.state in ('ask', 'you') and x.decided_by is null
                and not ((x.kind || '|' || x.key) = any (seen)) loop
      update public.night_findings set state = 'cleared' where id = cur.id;
      perform public.ask_group_handover(a.id) from public.client_asks a where a.finding_id = cur.id and a.state in ('draft', 'asked');
      update public.client_asks set state = 'closed', closed_by = case when state = 'draft' then 'fincom' else 'entry' end, history = public.asst_hist(history, 'Closed: no longer found in the books')
       where finding_id = cur.id and state in ('draft', 'asked');
      c_clear := c_clear + 1;
    end loop;
  end if;
  for e in select * from jsonb_array_elements(coalesce(p_entries, '[]'::jsonb)) loop
    eseen := eseen || (e->>'dedupe');
    select x.id into fid from public.night_findings x where x.firm_id = p_firm and x.client_id = p_client and (x.kind || '|' || x.key) = e->>'finding_key';
    -- only for a finding still resolved by FinCom (an undone one makes none)
    if fid is null or not exists (select 1 from public.night_findings x where x.id = fid and x.state = 'resolved' and x.undone_at is null) then continue; end if;
    insert into public.night_entries as n (firm_id, client_id, finding_id, source, dedupe, work_ref, voucher, reason, why, evidence, checks, state)
      values (p_firm, p_client, fid, e->>'source', e->>'dedupe', coalesce(e->>'work_ref', ''), coalesce(e->'voucher', '{}'::jsonb), coalesce(e->>'reason', ''), coalesce(e->>'why', ''),
              coalesce(e->'evidence', '[]'::jsonb), coalesce(e->'checks', '[]'::jsonb), case when (e->>'ready')::boolean then 'ready' else 'held' end)
      on conflict (firm_id, client_id, dedupe) do update set voucher = excluded.voucher, reason = excluded.reason, why = excluded.why, evidence = excluded.evidence, checks = excluded.checks,
        state = excluded.state, finding_id = excluded.finding_id, work_ref = excluded.work_ref, updated_at = now()
       where n.state in ('ready', 'held', 'withdrawn') and n.decided_by is null;
    c_ent := c_ent + 1;
  end loop;
  if p_complete then
    update public.night_entries set state = 'withdrawn', updated_at = now()
     where firm_id = p_firm and client_id = p_client and state in ('ready', 'held') and not (dedupe = any (eseen));
    -- an approval the books and FinCom do not show (the night made the same entry again: its bill is still not approved, its
    -- bank line still has no ledger) more than 30 minutes after it was recorded: put back as ready, logged
    for e in select jsonb_build_object('id', n.id, 'dedupe', n.dedupe) from public.night_entries n
              where n.firm_id = p_firm and n.client_id = p_client and n.state = 'approved' and n.dedupe = any (eseen) and n.decided_at < now() - interval '30 minutes' loop
      update public.night_entries set state = 'ready', decided_by = null, decided_at = null, updated_at = now() where id = (e->>'id')::uuid;
      insert into public.daily_log (firm_id, client_id, what, ref, evidence) values (p_firm, p_client, 'approval_not_found', e->>'id', e);
    end loop;
  end if;
  update public.night_runs set finished_at = now(), status = case when p_complete then 'ok' else 'partial' end, why = left(coalesce(p_why, ''), 500),
    counts = jsonb_build_object('findings', jsonb_array_length(coalesce(p_findings, '[]'::jsonb)), 'new', c_new, 'asks', c_asks, 'closed', c_closed, 'resolved', c_res, 'you', c_you, 'entries', c_ent, 'cleared', c_clear, 'joined', c_join, 'earlier', c_earl)
   where firm_id = p_firm and client_id = p_client and night = p_night;
  insert into public.daily_log (firm_id, client_id, what, ref, evidence) values (p_firm, p_client, 'night', p_night::text,
    jsonb_build_object('new', c_new, 'asks', c_asks, 'closed', c_closed, 'resolved', c_res, 'you', c_you, 'entries', c_ent, 'cleared', c_clear, 'joined', c_join, 'earlier', c_earl, 'version', p_version));
  return jsonb_build_object('new', c_new, 'asks', c_asks, 'closed', c_closed, 'resolved', c_res, 'you', c_you, 'entries', c_ent, 'cleared', c_clear, 'joined', c_join, 'earlier', c_earl);
end $$;

-- (review) the send's questions: a group's first question only (its lines are in its words, and follow it). 206's body with
-- one more condition; ask_send_prepare__inner where migration 288 put its guard in front, else ask_send_prepare. Grants and
-- comment stay as they are (create or replace)
do $s$
declare fn text := case when to_regprocedure('public.ask_send_prepare__inner(text, uuid[], text)') is not null then 'ask_send_prepare__inner' else 'ask_send_prepare' end;
begin
  execute format('create or replace function public.%I(p_client text, p_ids uuid[], p_channel text) returns jsonb language plpgsql stable security definer set search_path = '''' as %L', fn,
$body$
declare f uuid := public.my_firm(); m public.assistant_mail; qs jsonb; ct jsonb; real_today int; firm_today int; test_today int;
begin
  if f is null or not public.asst_is_owner() then raise exception 'Only the firm''s owner sends questions.' using errcode = '42501'; end if;
  if p_channel not in ('email', 'whatsapp') then raise exception 'Email or WhatsApp.' using errcode = '22023'; end if;
  select * into m from public.assistant_mail where firm_id = f;
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'text', coalesce(a.edited, a.text), 'state', a.state) order by a.created_at), '[]'::jsonb) into qs
    from public.client_asks a join public.night_findings n on n.id = a.finding_id
   where a.firm_id = f and a.client_id = p_client and a.id = any (coalesce(p_ids, '{}')) and a.state in ('draft', 'asked') and a.group_of is null and n.state = 'ask';
  select coalesce(jsonb_agg(jsonb_build_object('name', c.name, 'email', case when c.by_email then c.email else '' end, 'whatsapp', case when c.by_whatsapp then c.whatsapp else '' end) order by c.created_at), '[]'::jsonb) into ct
    from public.client_contacts c where c.firm_id = f and c.client_id = p_client and c.removed_at is null;
  select count(*) filter (where s.client_id = p_client and not s.test_mode), count(*) filter (where not s.test_mode), count(*) filter (where s.test_mode)
    into real_today, firm_today, test_today
    from public.ask_sends s where s.firm_id = f and s.channel = 'email' and s.status = 'sent' and s.sent_at > now() - interval '24 hours';
  return jsonb_build_object('firm_id', f, 'by', auth.uid(), 'questions', qs, 'contacts', ct, 'real_send', coalesce(m.real_send, false), 'test_to', coalesce(m.test_to, ''), 'test_whatsapp', coalesce(m.test_whatsapp, ''),
    'client', (select to_jsonb(cl)->>'name' from public.clients cl where cl.firm_id = f and cl.id::text = p_client),
    'firm', (select to_jsonb(fi)->>'name' from public.firms fi where fi.id = f), 'real_today', real_today, 'firm_today', firm_today, 'test_today', test_today);
end $body$);
end $s$;

-- the one-time regroup of open Draft questions never in any send (the service role, by hand, after the first night on the
-- new code): one question per key; every change recorded under the batch's name
create or replace function public.ask_regroup(p_firm uuid, p_client text, p_batch text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare g record; hd uuid; n_g int := 0; n_m int := 0;
begin
  if coalesce(btrim(p_batch), '') = '' or length(p_batch) > 100 then raise exception 'Name the batch (up to 100 letters).' using errcode = '22023'; end if;
  if exists (select 1 from public.client_asks_regroup r where r.batch = p_batch) then raise exception 'Batch % was used already.', p_batch using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('night|' || p_firm::text || '|' || p_client));
  for g in
    select coalesce(a.group_key, n.facts->>'gk') as gk, array_agg(a.id order by a.created_at, n.key, a.id) as ids, max(n.facts->>'gtext') as gt
      from public.client_asks a join public.night_findings n on n.id = a.finding_id
     where a.firm_id = p_firm and a.client_id = p_client and a.state = 'draft' and a.group_of is null and n.state = 'ask'
       and coalesce(a.group_key, n.facts->>'gk', '') <> ''
       and not exists (select 1 from public.ask_sends s where s.firm_id = a.firm_id and s.client_id = a.client_id and a.id = any (s.ask_ids))
     -- (review) a group where a person edited any question's words is left as it is
     group by 1 having count(*) > 1 and bool_and(a.edited is null)
  loop
    hd := g.ids[1];
    insert into public.client_asks_regroup (batch, firm_id, client_id, ask_id, old_text, old_edited, old_group_key, old_group_of, new_group_of)
      select p_batch, a.firm_id, a.client_id, a.id, a.text, a.edited, a.group_key, a.group_of, case when a.id = hd then null else hd end from public.client_asks a where a.id = any (g.ids);
    update public.client_asks set group_key = left(g.gk, 300), group_of = hd, history = public.asst_hist(history, 'Put under one question with the same kind of lines (regroup ' || p_batch || ')')
     where id = any (g.ids) and id <> hd;
    update public.client_asks set group_key = left(g.gk, 300), text = coalesce(nullif(left(btrim(coalesce(g.gt, '')), 1000), ''), text),
      history = public.asst_hist(history, 'Asks for ' || array_length(g.ids, 1) || ' lines now (regroup ' || p_batch || ')') where id = hd;
    n_g := n_g + 1; n_m := n_m + array_length(g.ids, 1) - 1;
  end loop;
  insert into public.daily_log (firm_id, client_id, what, ref, evidence) values (p_firm, p_client, 'regroup', p_batch, jsonb_build_object('groups', n_g, 'joined', n_m));
  return jsonb_build_object('batch', p_batch, 'groups', n_g, 'joined', n_m);
end $$;

-- the regroup undone: each question back as it was, where it (and its head) is still Draft; one sent since stays
create or replace function public.ask_regroup_undo(p_batch text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.client_asks_regroup; n int := 0; s int := 0;
begin
  for r in select * from public.client_asks_regroup x where x.batch = p_batch and x.undone_at is null order by x.id loop
    if exists (select 1 from public.client_asks a where a.id = r.ask_id and a.state = 'draft')
       and not exists (select 1 from public.client_asks hh where hh.id = coalesce(r.new_group_of, r.ask_id) and hh.state <> 'draft') then
      update public.client_asks set text = r.old_text, edited = r.old_edited, group_key = r.old_group_key, group_of = r.old_group_of, history = public.asst_hist(history, 'Regroup ' || p_batch || ' undone')
       where id = r.ask_id;
      update public.client_asks_regroup set undone_at = now() where id = r.id;
      n := n + 1;
    else s := s + 1; end if;
  end loop;
  if n + s > 0 then
    insert into public.daily_log (firm_id, client_id, what, ref, evidence) select r2.firm_id, r2.client_id, 'regroup_undo', p_batch, jsonb_build_object('undone', n, 'kept', s)
      from public.client_asks_regroup r2 where r2.batch = p_batch limit 1;
  end if;
  return jsonb_build_object('batch', p_batch, 'undone', n, 'kept', s);
end $$;

revoke all on function public.night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text) from public, anon, authenticated;
grant execute on function public.night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text) to service_role;
comment on function public.night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text) is 'daily check (migration 206)';
revoke all on function public.ask_group_handover(uuid) from public, anon, authenticated, service_role;
revoke all on function public.ask_group_follow() from public, anon, authenticated, service_role;
revoke all on function public.ask_regroup(uuid, text, text) from public, anon, authenticated;
revoke all on function public.ask_regroup_undo(text) from public, anon, authenticated;
grant execute on function public.ask_regroup(uuid, text, text) to service_role;
grant execute on function public.ask_regroup_undo(text) to service_role;
comment on function public.ask_group_handover(uuid) is 'asks never repeated (migration 298)';
comment on function public.ask_group_follow() is 'asks never repeated (migration 298)';
comment on function public.ask_regroup(uuid, text, text) is 'asks never repeated (migration 298)';
comment on function public.ask_regroup_undo(text) is 'asks never repeated (migration 298)';

commit;
