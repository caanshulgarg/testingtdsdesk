-- Migration 225 (30-Nov-2026, next-fix-recorder-dupkey; FINCOM-CLOUD-STAGING-J / -H). Runs AFTER 196 (staging's tally_recorder_line
-- is 196's text, tally_recorder_apply 53's, tally_recorder_settle 47's: the guard knows the md5 of each as staging runs it). One
-- transaction (lock_timeout 10 s), safe to run twice, add-only: no table, index or row is changed by the file itself; three functions
-- are replaced, each its predecessor's text with every changed line marked "225".
-- The fault (25-Nov-2026, one book, 24 retries over nine hours): the add-on's line of a new entry carried the entry before it's ids
-- (idsMismatch) and no body, so it waited ('fetching'); its ":resolved" line then brought Tally's entry at the AlterID that entry's
-- own line had applied two seconds before. A line whose ids did not belong together skips the "same change already here" check
-- (51), so tally_recorder_line ended it 'applied', and its last UPDATE, outside its own exception block, broke the unique index
-- tally_recorder_lines_applied_once (one applied row a book, GUID, AlterID and event). The error rolled back tally_recorder_apply
-- whole: every line of that request, and of each retry, so the entries saved after it in Tally did not come in.
--   a. tally_recorder_line: a line that would end 'applied' for a change another line applied already (the same row key as
--      applied_once) ends 'duplicate', "the same change already came as line <n> (applied)"; a renumbering (67 / 196) is not one
--      (it replaces the earlier applied line itself). The days its entry was written to are still rebuilt.
--      A duplicate raises no filed-month alert, as any other duplicate: the line it repeats raised it when it was applied.
--   b. tally_recorder_apply: each line in a sub-transaction of its own. On the DIRECT path (tally_recorder_send applying now,
--      tally-ingest's fallback) a line that raises (its own work rolled back) is answered 'failed' in plain words, with its
--      SQLSTATE and constraint for tally-ingest's error report, and kept as ONE 'failed' row (sent again while it still fails:
--      that row's words updated); the rest of its request and every later request go in. FinCom Bridge sends a 'failed' line
--      again by itself; once it is stored, the earlier 'failed' row is settled ('replaced'). An error that passes by itself
--      (40001, 40P01, 55P03, 57014, classes 08, 53, 57, 58) is raised as before, so the request is tried again whole.
--   c. tally_recorder_settle (47's; the queue's drain): marks its apply as the QUEUED path, where any error a line raises is
--      raised as before: the drain retries the message, and after its tries tally_recorder_fail keeps its lines 'failed'
--      ("queued send failed ...", counted by the gap check) and raises the book's 'gap' alert. (tally-ingest answered those lines
--      'queued' and the bridge marked them sent: a 'failed' answer inside the drain would never be sent again.)
-- Grants as live on staging (30-Nov-2026): tally_recorder_apply service_role only; tally_recorder_line and tally_recorder_settle
-- nobody's.
-- Tested on pg_stand: tests/run_migration225.py.

begin;
set local lock_timeout = '10s';     -- never queue long behind a session holding a table here (a timeout rolls the whole file back: run it again)

do $guard$
declare bad text[] := '{}'; n int;
begin
  -- one function of each name (a second one of either name: refused), and it is staging's (196's / 53's) or this file's
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_recorder_line';
  if n <> 1 or to_regprocedure('public.tally_recorder_line(uuid, uuid, jsonb, bigint)') is null then
    bad := bad || format('there are %s functions named tally_recorder_line (expected the one of 196)', n);
  elsif not exists (select 1 from pg_proc p where p.oid = 'public.tally_recorder_line(uuid, uuid, jsonb, bigint)'::regprocedure
                     and (md5(pg_get_functiondef(p.oid)) = '2733e41e483da8640486d059293d2483' or p.prosrc like '%-- 225%')) then
    bad := bad || 'tally_recorder_line is not 196''s as staging runs it (nor 225''s)'::text;
  end if;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_recorder_apply';
  if n <> 1 or to_regprocedure('public.tally_recorder_apply(uuid, uuid, uuid, jsonb)') is null then
    bad := bad || format('there are %s functions named tally_recorder_apply (expected the one of 53)', n);
  elsif not exists (select 1 from pg_proc p where p.oid = 'public.tally_recorder_apply(uuid, uuid, uuid, jsonb)'::regprocedure
                     and (md5(pg_get_functiondef(p.oid)) = 'c5505b672a9f2d0404656b76aa714baf' or p.prosrc like '%-- 225%')) then
    bad := bad || 'tally_recorder_apply is not 53''s as staging runs it (nor 225''s)'::text;
  end if;
  select count(*) into n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'tally_recorder_settle';
  if n <> 1 or to_regprocedure('public.tally_recorder_settle(bigint, jsonb)') is null then
    bad := bad || format('there are %s functions named tally_recorder_settle (expected the one of 47)', n);
  elsif not exists (select 1 from pg_proc p where p.oid = 'public.tally_recorder_settle(bigint, jsonb)'::regprocedure
                     and (md5(pg_get_functiondef(p.oid)) = '5ca563c856bdace199c74aed1ba3fd15' or p.prosrc like '%-- 225%')) then
    bad := bad || 'tally_recorder_settle is not 47''s as staging runs it (nor 225''s)'::text;
  end if;
  if to_regclass('public.tally_recorder_lines') is null or to_regprocedure('public.tally_recorder_why(text, text)') is null or to_regprocedure('public.tally_d8(text)') is null then
    bad := bad || 'table tally_recorder_lines, or function tally_recorder_why(text, text) or tally_d8(text), is missing'::text;
  end if;
  if array_length(bad, 1) > 0 then
    raise exception 'migration 225: %. Nothing was changed.', array_to_string(bad, '; ');
  end if;
end $guard$;

-- ---------------------------------------------------------------- 225 a: 196's tally_recorder_line, lines marked "225"
create or replace function public.tally_recorder_line(p_book uuid, p_device uuid, p_line jsonb, p_row bigint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare b tally_books%rowtype; rid bigint := p_row; ev text := left(btrim(coalesce(p_line->>'event', '')), 40);
  og text := nullif(left(btrim(coalesce(p_line->>'object_guid', '')), 100), '');
  alt bigint := case when coalesce(p_line->>'alter_id', '') ~ '^[0-9]{1,15}$' then (p_line->>'alter_id')::bigint end;     -- below 10^15 (review L9)
  vd date := tally_d8(replace(coalesce(p_line->>'vch_date', ''), '-', ''));
  sa timestamptz; pl jsonb; pltxt text; bd jsonb; stt text; wy text; t text; res jsonb; vs jsonb; lk date;
  c_found boolean := false; c_alter bigint; c_day date; c_del timestamptz; c_fid text;
  frm text; dst text; l_name text; l_del timestamptz; l_alt bigint;
  -- 45: the FinCom id of a short line (fid, else "TDSDesk:<id>" in the narration it carries) and its posting
  lf text := coalesce(case when coalesce(p_line->>'fid', '') ~ '^[A-Za-z0-9._-]{1,80}$' then p_line->>'fid' end,
                      substring(coalesce(p_line->>'narration', '') from 'TDSDesk:([A-Za-z0-9._-]{1,80})'));
  is_short boolean; m_job uuid; m_fid text; m_guid text; m_done boolean := false; sh_changed boolean := false;
  vno text := nullif(left(btrim(coalesce(p_line->>'vch_no', '')), 60), ''); mid text := nullif(left(btrim(coalesce(p_line->>'master_id', '')), 40), '');
  -- 48: inside tally_recorder_apply (fincom.day_rebuild_once on) an entry's days are not rebuilt here but returned in 'touched'
  once boolean := coalesce(current_setting('fincom.day_rebuild_once', true), '') = 'on'; tch jsonb;
  -- 50: the add-on's placeholder GUID ("<company GUID>-00000000": written before Tally saved the entry) is no entry's GUID;
  -- the line's entry by its MasterID, or its type, number and date under its company; a held line run again: its row's time
  ph boolean := coalesce(og ~ '-0{8}$', false); lt text := nullif(left(btrim(coalesce(p_line->>'vch_type', '')), 60), ''); lno text := vno;
  lcg text := nullif(left(btrim(coalesce(p_line->>'company_guid', '')), 100), ''); r_at timestamptz := now(); dt text; d_hit text; d_alt bigint; d_day date;
  nfit int; pref text; dg text; del_alt bigint; del_ev text; hd record; res2 jsonb; d_at timestamptz; d_n int; d_live int; twin bigint;
  known constant text[] := array['created', 'altered', 'deleted', 'cancelled', 'imported', 'ledger_created', 'ledger_altered', 'ledger_renamed', 'ledger_deleted'];
  -- 51: FinCom Bridge 2.2.2's idsMismatch / lineGuid / heldWhy (the line's own fields; a held line run again: its stored payload's)
  rp jsonb; r_why text; mm boolean := false; hb boolean := false; hw text; lg text; mdv bigint;
  -- 52: the entry the line names (type, number, date) against the copy's entry at its GUID (cx_*) and the entry sent with it (b_*);
  -- the entry an applied line brought (a_*)
  lw text; cx_found boolean := false; cx_t text; cx_n text; cx_d date; bv jsonb; b_t text; b_n text; b_d date; dif_c boolean := false; dif_b boolean := false;
  a_t text; a_n text; a_d date; cx_a bigint; sh boolean := false;
  -- 53: the book's starting point; the one live entry of the line's type, number and date (s_*); a FinCom id on the line or its row
  sp bigint; s_n int; s_g text; s_a bigint; s_t text; s_no text; s_d date; fc boolean;
  -- 53 (review M1): an altered line: the highest AlterID of the book's lines settled before it came
  s_m bigint;
  -- 60 (migration-50 review R3-L2): a create late after a cancel applied above it: applied, then cancelled again
  then_cancel boolean := false; res3 jsonb;
  -- 63: a repeat of a line this computer sent before (the same line id, and the same "again" marker when the bridge sends one)
  lid text := nullif(left(coalesce(p_line->>'line_id', ''), 80), ''); ag text := case when p_line ? 'again' then left(coalesce(p_line->>'again', ''), 20) end;     -- 63
  rp_id bigint; rp_st text;     -- 63
  -- 67 (next-renumber): Tally renumbered the entry (an insert or delete before it, the voucher type renumbering): its body under
  -- the same AlterID with another number than the copy's
  renum boolean := false;     -- 67
  -- 196 (next-fix-no-held): the line named another entry than Tally's entry sent under its GUID (nb); the bridge proved the
  -- line's MasterID is not this entry's (pv: Tally's voucher with it was not saved after the line, or is an older entry)
  nb boolean := false; pv boolean := false;     -- 196
  -- 196: a candidate's answer ("<held line id>.p<round>c<k>:resolved", tally_recorder_probe_take): the held line it was asked for
  -- (o_*), and whether Tally's entry is that line's (type, number and date all the same, the GUID its company's with a MasterID 1 to 5
  -- above the held line's)
  cand boolean := false; cand_ok boolean := false; o_id bigint; o_t text; o_n text; o_d date; o_cg text; o_mid bigint;     -- 196
  -- 196: a filed (locked) month the entry is applied in anyway (filed); a FinCom id line taken as a plain Tally entry (plain)
  filed date; plain boolean := false;     -- 196
  -- 225: the line ended 'applied' for a change another line applied already (tally_recorder_lines_applied_once): 'duplicate'
  dup225 boolean := false;     -- 225
begin
  select * into b from tally_books where book_id = p_book;
  if b.book_id is null then raise exception 'no such book'; end if;
  -- 63 (next-outbox): a line FinCom has already, sent again by the same computer (its answer lost, the bridge restarted): the
  -- same book, computer and line id, and the same "again" marker when the line carries one (a bridge after 2.3.1 marks its
  -- deliberate resends "items" / "ledger"; a line without the key is an older bridge's). Never stored or applied twice:
  -- answered 'duplicate' with already: true and the first arrival's state (was), so the bridge marks it sent. Not a repeat:
  -- a row ended 'failed' (sent again on purpose, e.g. after a failed queued send); and, for a bridge that does not mark (no
  -- "again" key), a ":resolved" line whose last row is 'held' (2.3.1 sends it once more on purpose: FinCom held it waiting
  -- for a ledger, or its body was incomplete). A held row run again (p_row) is never a repeat
  if rid is null and lid is not null then     -- 63
    select r.id, r.state into rp_id, rp_st from tally_recorder_lines r     -- 63
     where r.book_id = p_book and r.line_id = lid and r.device_id is not distinct from p_device and r.state <> 'failed'     -- 63
       and (ag is null or coalesce(left(r.payload->>'again', 20), '') = ag)     -- 63
     order by r.id desc limit 1;     -- 63
    if rp_id is not null and not (ag is null and lid like '%:resolved' and rp_st in ('held', 'fetching')) then     -- 63     -- 196
      return jsonb_build_object('id', rp_id, 'line_id', lid, 'state', 'duplicate', 'already', true, 'was', rp_st,     -- 63
        'why', format('already have this line (row %s, %s): the same line sent again, not stored or applied again', rp_id, rp_st));     -- 63
    end if;     -- 63
  end if;     -- 63
  -- 50: a held line run again (an owner's release, a Day Book day stored): its own type, company, MasterID and arrival time
  if rid is not null then
    select coalesce(lt, r.vch_type), coalesce(lcg, r.company_guid), r.received_at, coalesce(mid, nullif(r.master_id, '')), r.payload, r.held_why
      into lt, lcg, r_at, mid, rp, r_why from tally_recorder_lines r where r.id = rid;     -- 51: its payload and words too
  end if;
  -- 51: the bridge's plain reason for a line without the entry's body, and the add-on's GUID (words only, never looked up)
  hw := nullif(left(btrim(coalesce(p_line->>'heldWhy', p_line->'payload'->>'heldWhy', rp->>'heldWhy', '')), 300), '');
  lg := nullif(left(btrim(coalesce(p_line->>'lineGuid', p_line->'payload'->>'lineGuid', rp->>'lineGuid', '')), 100), '');
  pv := coalesce(hw, '') ~ '(was not saved after this line|an older entry, not this save)' or coalesce(r_why, '') ~ '(was not saved after this line|an older entry, not this save)';     -- 196
  -- 51: the line carries its entry (Tally's own, under the line's GUID)
  hb := og is not null and not ph and exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_line->'vouchers') = 'array' then p_line->'vouchers' else '[]'::jsonb end) x where x->>'guid' = og);
  -- 51: the ids did not belong together: the bridge says so (idsMismatch), or a line without a body whose GUID is not the GUID its
  -- MasterID makes (its last 8 hex digits are not the MasterID in hex; an older bridge's line, or a row 51 held again). Review M:
  -- inferred only for a GUID under the line's own company GUID: an entry from Tally sync or an XML import keeps another
  -- company's prefix and that company's MasterID, a genuine Tally GUID
  mdv := case when coalesce(mid, '') ~ '^[0-9]{1,10}$' then mid::bigint else 0 end;
  mm := ev in ('created', 'altered', 'imported', 'deleted', 'cancelled') and coalesce(
          'true' in (lower(coalesce(p_line->>'idsMismatch', '')), lower(coalesce(p_line->'payload'->>'idsMismatch', '')), lower(coalesce(rp->>'idsMismatch', '')))
          or (ev in ('created', 'altered', 'imported') and not hb and not ph and og ~ '-[0-9A-Fa-f]{8}$' and mdv between 1 and 4294967295
              and lcg is not null and lower(left(og, length(lcg) + 1)) = lower(lcg) || '-'
              and lower(right(og, 8)) <> lpad(to_hex(mdv), 8, '0')), false);
  -- 52: a line is never 'duplicate' of, applied as an alteration of, deleted / cancelled against, or replaced by an entry whose
  -- type, date or number (each only when both have one) differ from the line's: the add-on's pre line of an entry made by
  -- duplicating another carries the source's GUID, MasterID and AlterID, all consistent with each other
  lw := concat_ws(' ', lt, lno, 'of ' || to_char(vd, 'DD-Mon-YYYY'));
  if og is not null and not ph and ev in ('created', 'altered', 'imported', 'deleted', 'cancelled') then
    select true, nullif(btrim(v.vtype), ''), nullif(left(btrim(v.vno), 60), ''), v.day, coalesce(v.alter_id, 0) into cx_found, cx_t, cx_n, cx_d, cx_a from tally_vouchers v where v.book_id = p_book and v.guid = og;
    cx_found := coalesce(cx_found, false);
    -- the decision on 52: a line WITH a body (Tally's entry under the line's own GUID, naming what the line names) is the
    -- alteration of that GUID, whatever date or number the copy had; only a line without one is checked against the copy.
    -- Review of 52 (M1, M2, M3): only when the copy is not newer than the line (a late old line is 'stale' as in 51; an
    -- intermediate change is replaced by the later one); a delete / cancel only when its AlterID is not above the copy's (one
    -- above carries the entry's newer number / date: applied as in 51). L1: types in any case; L2: numbers cut as stored (60)
    dif_c := cx_found and not hb
             and case when ev in ('deleted', 'cancelled') then alt is null or alt <= cx_a else alt is null or alt >= cx_a end
             and ((lt is not null and cx_t is not null and lower(lt) <> lower(cx_t)) or (vd is not null and cx_d is not null and vd <> cx_d) or (lno is not null and cx_n is not null and lno <> cx_n));
  end if;
  if hb then
    select x into bv from jsonb_array_elements(p_line->'vouchers') x where x->>'guid' = og limit 1;
    b_t := nullif(btrim(coalesce(bv->>'type', '')), ''); b_n := nullif(left(btrim(coalesce(bv->>'no', '')), 60), ''); b_d := tally_d8(replace(coalesce(bv->>'day', ''), '-', ''));
    -- review of 52 (H): a FinCom short line's body is built from the posting, with the POSTED number, while Tally numbers the
    -- entry itself: its number is not compared (type and date are)
    sh := coalesce(lf, nullif(rp->>'fid', '')) is not null and 'true' in (lower(coalesce(p_line->>'short', '')), lower(coalesce(rp->>'short', '')));
    dif_b := (lt is not null and b_t is not null and lower(lt) <> lower(b_t)) or (vd is not null and b_d is not null and vd <> b_d) or (not sh and lno is not null and b_n is not null and lno <> b_n);
    -- 196: Tally's own entry under the line's own GUID (the ids together, not built by FinCom from a posting) is the truth for
    -- that GUID, whatever the line names: applied by the rules below (not older than the copy's AlterID), never held
    if dif_b and not mm and not sh then nb := true; dif_b := false; end if;     -- 196
  end if;
  -- 67: an altered line WITH Tally's entry at the AlterID the copy holds, numbered otherwise than the copy: Tally renumbered it
  -- (no AlterID moves for that: tally-versions P9r, runs 37734533866 and 37754251128). Never 'duplicate': applied, the copy
  -- taking Tally's number
  renum := ev = 'altered' and hb and not mm and coalesce(cx_found, false) and alt is not null and alt = cx_a and b_n is not null and cx_n is not null and b_n <> cx_n;     -- 67
  -- 196: Tally's entry at the AlterID the copy holds that differs from the copy in number, date or type, for a created or
  -- imported line too: the copy takes Tally's entry (the same row, by its GUID)
  renum := renum or (ev in ('created', 'altered', 'imported') and hb and not mm and not sh and coalesce(cx_found, false) and alt is not null and alt = cx_a     -- 196
            and ((b_n is not null and cx_n is not null and b_n <> cx_n) or (b_d is not null and cx_d is not null and b_d <> cx_d) or (b_t is not null and cx_t is not null and lower(b_t) <> lower(cx_t))));     -- 196
  cand := coalesce(lid, '') ~ '\.p[1-3]c[1-5]:resolved$';     -- 196
  if cand then     -- 196
    select o.id, nullif(btrim(o.vch_type), ''), nullif(left(btrim(o.vch_no), 60), ''), o.vch_date, nullif(o.company_guid, ''),     -- 196
           case when coalesce(o.master_id, '') ~ '^[0-9]{1,10}$' then o.master_id::bigint end     -- 196
      into o_id, o_t, o_n, o_d, o_cg, o_mid from tally_recorder_lines o     -- 196
     where o.book_id = p_book and o.line_id = regexp_replace(lid, '\.p[1-3]c[1-5]:resolved$', '') and o.event in ('created', 'altered', 'imported') order by o.id desc limit 1;     -- 196
    cand_ok := hb and not mm and o_id is not null and o_t is not null and o_n is not null and o_d is not null and o_cg is not null and o_mid is not null     -- 196
               and b_t is not null and lower(btrim(b_t)) = lower(o_t) and b_n is not null and b_n = o_n and b_d is not null and b_d = o_d     -- 196
               and lower(left(og, length(o_cg) + 1)) = lower(o_cg) || '-' and right(og, 8) ~ '^[0-9A-Fa-f]{8}$'     -- 196
               and ('x' || lpad(right(og, 8), 16, '0'))::bit(64)::bigint - o_mid between 1 and 5;     -- 196
  end if;     -- 196
  -- 50 (review M1): the company's GUID prefix (the placeholder's, else the line's company GUID; never guessed) and, for a line
  -- without its entry's real GUID, the GUID its MasterID makes: "<company GUID>-<MasterID in 8 hex digits>"
  pref := coalesce(substring(og from '^(.+)-0{8}$'), nullif(lcg, ''));
  dg := case when (og is null or ph) and pref is not null and (case when coalesce(mid, '') ~ '^[0-9]{1,10}$' then mid::bigint else 0 end) between 1 and 4294967295
             then pref || '-' || lpad(to_hex(mid::bigint), 8, '0') end;
  -- a short line: FinCom's own entry, its FinCom id and no body of its own (tally-ingest marks it short when it built the body
  -- from the posting)
  is_short := lf is not null and (coalesce(p_line->>'short', '') = 'true' or jsonb_typeof(p_line->'vouchers') is distinct from 'array' or jsonb_array_length(p_line->'vouchers') = 0);
  if rid is null then
    begin sa := (p_line->>'saved_at')::timestamptz; exception when others then sa := null; end;
    pl := coalesce(p_line->'payload', p_line - 'vouchers' - 'lines'); pltxt := pl::text;
    if length(pltxt) > 8000 then pl := jsonb_build_object('cut', true, 'bytes', length(pltxt), 'head', left(pltxt, 8000), 'again', pl->'again'); end if;     -- 63: the marker kept on a cut payload
    -- the body: the line's own voucher (its GUID) and that voucher's lines alone, never the rest of the add-on's XML (review L1)
    bd := jsonb_strip_nulls(jsonb_build_object(
            'vouchers', (select jsonb_agg(x) from jsonb_array_elements(case when jsonb_typeof(p_line->'vouchers') = 'array' then p_line->'vouchers' else '[]'::jsonb end) x where og is not null and x->>'guid' = og),
            'lines', (select jsonb_agg(x) from jsonb_array_elements(case when jsonb_typeof(p_line->'lines') = 'array' then p_line->'lines' else '[]'::jsonb end) x where og is not null and x->>0 = og),
            'name', left(p_line->>'name', 300), 'from', left(p_line->>'from', 300), 'to', left(p_line->>'to', 300)));
    insert into tally_recorder_lines (firm_id, client_id, book_id, device_id, bridge, pc, tally_user, company_guid, company, line_id, event, object_guid, master_id, alter_id,
                                      vch_type, vch_no, vch_date, saved_at, state, ledgers, payload, body, save_ms)
    values (b.firm_id, b.client_id, p_book, p_device, left(p_line->>'bridge', 80), left(p_line->>'pc', 60), left(p_line->>'user', 60), left(p_line->>'company_guid', 100), left(p_line->>'company', 200),
            left(p_line->>'line_id', 80), ev, og, left(p_line->>'master_id', 40), alt, left(p_line->>'vch_type', 60), left(p_line->>'vch_no', 60), vd, sa, 'received',
            case when jsonb_typeof(p_line->'ledgers') = 'array' then (select jsonb_agg(e) from (select e from jsonb_array_elements(p_line->'ledgers') e limit 50) s) end,
            pl, bd, case when coalesce(p_line->>'save_ms', '') ~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' then (p_line->>'save_ms')::numeric end)
    returning id into rid;
  end if;
  perform set_config('fincom.lock_pass', 'on', true);     -- 196: the owner's decision: a filed month never holds a line (an alert says so)
  begin
    if not (ev = any(known)) then
      stt := 'failed'; wy := 'unknown event: ' || ev;
    elsif cand and not cand_ok then     -- 196: never applied: Tally's answer for that MasterID is not the held line's entry (or came without it)
      stt := 'stale'; wy := format('a candidate asked for held line %s: %s; not applied (the held line stays as it is)', coalesce(o_id::text, 'unknown'),     -- 196
        case when not hb then coalesce('ended without Tally''s entry: ' || hw, 'came without Tally''s entry')     -- 196
             else format('Tally''s entry under GUID %s is %s, not %s', og, concat_ws(' ', b_t, b_n, 'of ' || to_char(b_d, 'DD-Mon-YYYY')), concat_ws(' ', o_t, o_n, 'of ' || to_char(o_d, 'DD-Mon-YYYY'))) end);     -- 196
    elsif mm and not hb then
      -- 51: the ids did not belong together and the line has no entry of Tally's: never looked up by its GUID, MasterID, or type,
      -- number and date (each could name another entry); held, in the bridge's words when it gave them. A row 51 held again
      -- keeps its own words
      stt := 'held'; wy := coalesce(case when r_why like 'marked duplicate on %' then r_why end, hw,
        format('the add-on''s ids did not belong together (GUID %s is another entry''s); held until FinCom Bridge 2.2.2 sends the entry as Tally gives it', coalesce(lg, og, 'unknown')));
    elsif ev in ('created', 'altered', 'imported', 'deleted', 'cancelled') and (dif_c or dif_b) then
      -- 52: the GUID is another entry's (in the copy, or in the body sent): held, never looked up further; the bridge's words after
      stt := 'held';
      wy := format('the add-on named entry %s, but GUID %s is %s %s; held until FinCom Bridge sends this entry as Tally gives it', lw, og,
                   case when dif_c then concat_ws(' ', cx_t, cx_n, 'of ' || to_char(cx_d, 'DD-Mon-YYYY')) else concat_ws(' ', b_t, b_n, 'of ' || to_char(b_d, 'DD-Mon-YYYY')) end,
                   case when dif_c then 'in the copy' else 'in the entry sent with the line' end) || coalesce('; ' || hw, '');
    -- 196: a delete / cancel without the entry's GUID that NOTHING in FinCom's copy can be: the GUID its MasterID makes is not a live
    -- entry, and no live entry of its type on its date has its number (an unnumbered line: no live entry of its type that day at
    -- all). Nothing to delete: applied, no row changed. Anything that could be it keeps the line held (never deleted on a guess)
    elsif ev in ('deleted', 'cancelled') and (og is null or ph) and not mm and dg is not null and vd is not null and lt is not null     -- 196
          and not exists (select 1 from tally_vouchers v where v.book_id = p_book and lower(v.guid) = lower(dg) and v.deleted_at is null)     -- 196
          and not exists (select 1 from tally_vouchers v where v.book_id = p_book and v.day = vd and lower(btrim(v.vtype)) = lower(lt) and v.deleted_at is null     -- 196
                           and (lno is null or left(btrim(v.vno), 60) = lno)) then     -- 196
      stt := 'applied'; wy := format('nothing to %s: FinCom''s copy holds no entry this line could be (no live GUID %s, no live %s on %s)', case when ev = 'deleted' then 'delete' else 'cancel' end,     -- 196
                                     dg, concat_ws(' ', lt, lno), to_char(vd, 'DD-Mon-YYYY'));     -- 196
    elsif ph and ev in ('deleted', 'cancelled') then
      -- 60 (migration-50 review R3-L1): a delete / cancel under the add-on's placeholder GUID names no entry: held as a GUID-less
      -- one is (before 60 it went on to tally_ingest_delete as an entry not in the copy - since 57 "nothing to remove", applied -
      -- and a second arrival, never the same change by the placeholder, broke the line's call on applied_once)
      stt := 'held'; wy := format('no entry GUID on the line (only the add-on''s placeholder): FinCom cannot tell which entry was %s, so this line is never applied by itself; %s', ev,
                                  case when vd is null then 'no date on the line either: it stays held, and nothing in FinCom''s books changes for it' else format('uploading the Day Book for %s brings that day up to date', to_char(vd, 'DD-Mon-YYYY')) end);
    -- 196: a ledger line without a GUID whose ledger the list holds (live, the same name): the copy has it, no row added
    elsif og is null and ev in ('ledger_created', 'ledger_altered') and nullif(left(btrim(coalesce(p_line->>'name', '')), 300), '') is not null     -- 196
          and exists (select 1 from tally_ledgers l where l.book_id = p_book and l.name = left(btrim(p_line->>'name'), 300) and l.deleted_at is null) then     -- 196
      stt := 'duplicate'; wy := format('the ledger list holds %s already (a ledger line without a GUID adds no row)', left(btrim(p_line->>'name'), 300));     -- 196
    elsif og is null and ev <> 'ledger_renamed' then
      -- 50: what releases it, in words (a later line with the entry's GUID replaces it; a Day Book holding it makes it a duplicate)
      stt := 'held'; wy := case when ev in ('created', 'altered', 'imported') then coalesce(hw, 'waiting for the entry''s details from FinCom Bridge (it asks Tally again on its next run); or upload this day''s Day Book')     -- 51: the bridge's words when given
                                when ev in ('deleted', 'cancelled') then format('no entry GUID on the line: FinCom cannot tell which entry was %s, so this line is never applied by itself; %s', ev, case when vd is null then 'no date on the line either: it stays held, and nothing in FinCom''s books changes for it' else format('uploading the Day Book for %s brings that day up to date', to_char(vd, 'DD-Mon-YYYY')) end)     -- 60 (R3-L3 i): no date, no Day Book promised
                                else 'no GUID on the line: held, never a new row' end;
    end if;
    -- the same change already here: another arrival applied or held (owner items 26, 102)
    if stt is null and og is not null and not ph and not mm then     -- 50: the placeholder GUID is no entry's: never the same change by it; 51: nor a line whose ids did not belong together
      select 'line ' || r.id || ' (' || r.state || coalesce(', from ' || nullif(r.pc, ''), '') || ')' into t from tally_recorder_lines r
       where r.book_id = p_book and r.object_guid = og and r.alter_id is not distinct from alt and r.event = ev and r.id <> rid
         -- a held arrival is the original only when a release can apply it (review M1): an entry line with its body, a
         -- delete / cancel held for a locked month; a held line without a body never swallows the same change sent with one
         and (r.state = 'applied' or (r.state in ('held', 'fetching') and case when ev in ('created', 'altered', 'imported') then coalesce(r.body ? 'vouchers', false)     -- 196
                                                                when ev in ('deleted', 'cancelled') then coalesce(r.held_why, '') like 'month locked%'
                                                                else true end))
       order by r.id limit 1;
      if t is not null and not renum then stt := 'duplicate'; wy := 'the same change already came as ' || t; end if;     -- 67: not a renumbering
    end if;
    if stt is null and ev in ('created', 'altered', 'imported', 'deleted', 'cancelled') then
      select true, coalesce(v.alter_id, 0), v.day, v.deleted_at into c_found, c_alter, c_day, c_del from tally_vouchers v where v.book_id = p_book and v.guid = og;
      c_found := coalesce(c_found, false);
      if ev in ('deleted', 'cancelled') then
        res := tally_ingest_delete(p_book, og, alt, ev = 'cancelled', 'recorder ' || coalesce(left(p_line->>'pc', 60), ''));
        stt := res->>'state'; wy := res->>'why';
        -- 50: an entry not in the copy: what releases it, by the line's date. Review H1 and round 2 (N1): a COMPLETE Day Book of
        -- that day (tally_days.n, the count the bridge or the upload vouched for, equals the entries the copy holds live for the
        -- day: never a short, unconfirmed empty or capped read) stored AFTER this line came, not holding the entry, proves it gone
        -- from Tally: a delete or a cancel has nothing left to do. An older kept file read again later cannot bring the entry back:
        -- tally_recorder_release_day deletes (cancels) again an entry whose applied delete (cancel) is above its version
        if stt = 'held' and coalesce((res->>'unknown')::boolean, false) then
          dt := coalesce(to_char(vd, 'DD-Mon-YYYY'), 'its date');
          select d.at, d.n, (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = vd and v.deleted_at is null) into d_at, d_n, d_live
            from tally_days d where d.book_id = p_book and d.day = vd and d.at > r_at;
          if d_at is not null and d_n = d_live then
            stt := 'applied'; wy := format('nothing to %s: the Day Book for %s, complete and stored after this change arrived, does not hold the entry', case when ev = 'deleted' then 'delete' else 'cancel' end, dt);
          elsif d_at is not null then
            wy := format('the Day Book for %s stored after this change was not complete (%s of %s entries); the entry is not in FinCom''s copy, and this line is applied by itself once a complete Day Book for that day is uploaded', dt, d_live, d_n);
          else wy := format('the entry is not in FinCom''s copy yet; it is applied by itself once a complete Day Book for %s is uploaded', dt);
          end if;
        end if;
        -- 196: by its GUID: the copy does not hold it, so there is nothing to remove; applied (an entry body of this GUID that comes
        -- later, below this AlterID, is deleted / cancelled again: 57's rule in tally_ingest_entries)
        if stt = 'held' and coalesce((res->>'unknown')::boolean, false) then     -- 196
          stt := 'applied'; wy := format('nothing to %s: FinCom''s copy does not hold GUID %s (a later copy of it is %s again)', case when ev = 'deleted' then 'delete' else 'cancel' end, og,     -- 196
                                         case when ev = 'deleted' then 'deleted' else 'cancelled' end);     -- 196
        end if;     -- 196
      else
        -- the entry's body: the voucher of this GUID alone, dated by the line when it has no date of its own
        select coalesce(jsonb_agg(case when tally_d8(replace(coalesce(x->>'day', ''), '-', '')) is null then x || jsonb_build_object('day', vd) else x end), '[]'::jsonb) into vs
          from jsonb_array_elements(case when jsonb_typeof(p_line->'vouchers') = 'array' then p_line->'vouchers' else '[]'::jsonb end) x where x->>'guid' = og;
        -- review H2: a short line builds the entry from FinCom's posted XML only when it is FinCom's creation: never for an
        -- 'altered' line, never for an entry the copy holds (a person changed it in Tally after the posting: the posted
        -- content is not Tally's now). Such a line is matched, held, and its AlterID is not received (the gap check shows it)
        -- 196: the FinCom id names no live posting of this firm, or one matched to another Tally entry: the line is a plain Tally
        -- entry, applied by its own GUID with Tally's body (never matched to a posting, never a second entry of one)
        if is_short then     -- 196
          select r.post_job, r.post_guid into m_job, m_guid from tally_post_live_for(b.firm_id, p_book, lf) r;     -- 196
          -- a posting of this firm with that id not accepted yet: the line waits for it (tally_recorder_short_held re-runs it on the
          -- acceptance); none at all, or one matched to another Tally entry: a plain entry. A body FinCom built from its posting's XML
          -- (short) is never taken as Tally's: Tally's own version is asked by the GUID first ('fetching')
          if (m_job is null and not exists (select 1 from tally_post_ids pi where pi.firm_id = b.firm_id and pi.live and pi.released_at is null and (pi.fincom_id = lf or pi.entry_id = lf)))     -- 196
             or (m_guid is not null and m_guid <> og) then     -- 196
            is_short := false; plain := true;     -- 196
            if coalesce(p_line->>'short', rp->>'short', '') = 'true' then vs := '[]'::jsonb; end if;     -- 196
          end if;     -- 196
          m_job := null; m_guid := null;     -- 196
        end if;     -- 196
        sh_changed := is_short and (ev = 'altered' or c_found);
        if sh_changed then vs := '[]'::jsonb; end if;
        if ph then vs := '[]'::jsonb; end if;     -- 50: never an entry under the placeholder GUID
        -- 45: a short line lands on FinCom's posting (the live, accepted one of this firm for this book) or is held
        if is_short then
          select r.post_job, r.post_fid, r.post_guid into m_job, m_fid, m_guid from tally_post_live_for(b.firm_id, p_book, lf) r;
          if m_job is null then
            stt := 'held'; wy := format('FinCom id %s matches no posting of this firm', lf);
          elsif m_guid is not null and m_guid <> og then
            stt := 'held'; wy := format('FinCom id %s is matched to another Tally entry (GUID %s) already: held, never a second entry', lf, m_guid);
          else
            update tally_post_ids p set matched_at = coalesce(p.matched_at, now()),
                   matched_vch = coalesce(vno, nullif(left(btrim(coalesce(vs->0->>'no', '')), 60), ''), p.matched_vch),
                   matched_guid = og, matched_mid = coalesce(mid, p.matched_mid),
                   matched_alter = case when alt is null then p.matched_alter else greatest(coalesce(p.matched_alter, alt), alt) end
             where p.job_id = m_job and p.fincom_id = m_fid;
            m_done := true;
          end if;
        end if;
        -- 50 (review H1; round 2: a cancel too, "nothing to cancel" leaves the entry out of the copy): the highest AlterID at which
        -- a delete or cancel of this GUID was applied
        select r.alter_id, r.event into del_alt, del_ev from tally_recorder_lines r where r.book_id = p_book and r.object_guid = og and r.event in ('deleted', 'cancelled') and r.state = 'applied'
         order by r.alter_id desc nulls last limit 1;
        then_cancel := alt is not null and del_alt > alt and del_ev = 'cancelled';     -- 60 (R3-L2)
        if stt is null then
          lk := tally_month_locked(p_book, array(select tally_d8(replace(coalesce(x->>'day', ''), '-', '')) from jsonb_array_elements(vs) x) || array[c_day, vd]);
          if lk is not null then
            stt := 'held'; wy := format('month locked: %s', to_char(lk, 'YYYY-MM'));
          elsif c_found and alt is not null and alt < c_alter then
            stt := 'stale'; wy := format('AlterID %s is older than the %s held', alt, c_alter);
          -- 50 (review H1): a delete of this entry applied at a higher AlterID (gone from Tally, perhaps never in the copy): an older
          -- line of it, late from another computer, never revives it
          elsif alt is not null and del_alt > alt and not then_cancel then     -- 60 (R3-L2): a delete only; below a cancel, see below
            stt := 'stale'; wy := format('AlterID %s is older than the %s applied at AlterID %s: an older change, not applied', alt, case when del_ev = 'deleted' then 'delete' else 'cancel' end, del_alt);
          elsif c_found and alt is not null and alt = c_alter and c_del is null and not mm and not renum then     -- 51: a line whose ids did not belong together is applied by Tally's entry, never 'duplicate'; 67: nor a renumbered one
            stt := 'duplicate'; wy := format('the copy holds this entry at AlterID %s already (from a Day Book or another line)', alt);
          elsif jsonb_array_length(vs) = 0 then
            stt := 'held'; wy := case when m_done and sh_changed then format('FinCom posting %s matched; changed in Tally after posting: the next full line or Day Book upload applies it', m_fid)
                                      when m_done then format('FinCom posting %s matched; no entry body (its posted XML could not be read): waiting for the entry''s details from FinCom Bridge (it asks Tally again on its next run); or upload this day''s Day Book', m_fid)
                                      else 'waiting for the entry''s details from FinCom Bridge (it asks Tally again on its next run); or upload this day''s Day Book' end;     -- 50: what releases it
            -- 51: the bridge's plain reason when it gave one (the release rules stay 50's); review L4: after 50's words of a matched
            -- short line, never instead of them
            if hw is not null then wy := case when m_done then wy || '; ' || hw else hw end; end if;
          else
            res := tally_ingest_entries(p_book, vs, p_line->'lines', not once, true);     -- 56: the recorder keeps what its request does not fetch
            if coalesce((res->>'locked')::boolean, false) then stt := 'held'; wy := res->>'refused';
            else
              stt := 'applied';
              if once then tch := res->'touched'; end if;
              if m_done then wy := format('FinCom posting %s matched', m_fid);
              else
                -- a FinCom posting coming back in a full line: matched by its FinCom id (43's columns, 45's GUID, MasterID, AlterID);
                -- review L4: only the firm's LIVE row of that id whose posting's company is this book's (never an old failed
                -- posting's or another company's row of the same id)
                select v.fincom_id into c_fid from tally_vouchers v where v.book_id = p_book and v.guid = og;
                if c_fid is not null then
                  update tally_post_ids p set matched_at = coalesce(p.matched_at, now()), matched_vch = coalesce(vno, p.matched_vch),
                         matched_guid = coalesce(p.matched_guid, og), matched_mid = coalesce(mid, p.matched_mid),
                         matched_alter = case when alt is null then p.matched_alter else greatest(coalesce(p.matched_alter, alt), alt) end
                   where p.firm_id = b.firm_id and p.fincom_id = c_fid and p.live
                     and exists (select 1 from tally_post_jobs j where j.id = p.job_id and j.firm_id = b.firm_id and j.company = b.company);
                  wy := format('FinCom posting %s matched', c_fid);
                end if;
              end if;
            end if;
          end if;
        end if;
      end if;
    elsif stt is null and ev = 'ledger_renamed' then
      frm := left(btrim(coalesce(p_line->>'from', '')), 300); dst := left(btrim(coalesce(p_line->>'to', '')), 300);
      if dst = '' then stt := 'failed'; wy := 'a rename without the new name';
      elsif coalesce(current_setting('fincom.recorder_release', true), '') ~ '^[0-9]+$' then stt := 'held'; wy := 'a rename is applied by the bridge (tally_ledger_rename), not by a release: the next ledger list makes it';
      else
        begin
          res := tally_ledger_rename(p_book, og, frm, dst);
          if coalesce((res->>'renamed')::boolean, false) or coalesce((res->>'merged')::boolean, false) then stt := 'applied'; wy := res->>'note';
          elsif res->>'note' = 'already named so' then stt := 'applied'; wy := 'already named so';
          else stt := 'held'; wy := coalesce(res->>'note', 'not renamed');
          end if;
          -- round 21 (review M8): the ledger's AlterID seen, so an older ledger_altered never undoes this rename
          if stt = 'applied' and alt is not null and og is not null then
            update tally_ledgers set alter_id = greatest(coalesce(alter_id, 0), alt) where book_id = p_book and tally_guid = og and deleted_at is null;
          end if;
        exception when others then stt := 'held'; wy := left('rename not made: ' || sqlerrm, 300);
        end;
      end if;
    elsif stt is null and ev = 'ledger_altered' and og is not null and left(btrim(coalesce(p_line->>'name', '')), 300) <> ''
          and exists (select 1 from tally_ledgers l where l.book_id = p_book and l.tally_guid = og and l.deleted_at is null and l.name <> left(btrim(p_line->>'name'), 300)) then
      -- 47: a ledger_altered line whose GUID the copy holds (live) under another name is a rename: tally_ledger_rename, as
      -- ledger_renamed. Round 21 (review M8): only with an AlterID above the last one seen for that ledger (an older line
      -- arriving late never undoes a newer rename: 'stale'), and never a merge (a name another ledger holds is left to the
      -- next ledger list); a line without an AlterID is held for the ledger list
      select l.name, l.alter_id into frm, l_alt from tally_ledgers l where l.book_id = p_book and l.tally_guid = og and l.deleted_at is null order by l.name limit 1;
      dst := left(btrim(p_line->>'name'), 300);
      if alt is null then stt := 'held'; wy := 'a ledger change without its AlterID: the next ledger list applies it';
      elsif l_alt is not null and alt <= l_alt then stt := 'stale'; wy := format('ledger AlterID %s is not above the %s seen: an older change, not applied', alt, l_alt);
      elsif exists (select 1 from tally_ledgers l where l.book_id = p_book and l.name = dst) then
        stt := 'held'; wy := format('a ledger named %s is in the copy already: a merge is left to the next ledger list', dst);
      elsif coalesce(current_setting('fincom.recorder_release', true), '') ~ '^[0-9]+$' then stt := 'held'; wy := 'a rename is applied by the bridge (tally_ledger_rename), not by a release: the next ledger list makes it';
      else
        begin
          res := tally_ledger_rename(p_book, og, frm, dst);
          if coalesce((res->>'renamed')::boolean, false) or coalesce((res->>'merged')::boolean, false) then stt := 'applied'; wy := res->>'note';
          elsif res->>'note' = 'already named so' then stt := 'applied'; wy := 'already named so';
          else stt := 'held'; wy := coalesce(res->>'note', 'not renamed');
          end if;
          if stt = 'applied' then
            update tally_ledgers set alter_id = greatest(coalesce(alter_id, 0), alt) where book_id = p_book and tally_guid = og and deleted_at is null;
          end if;
        exception when others then stt := 'held'; wy := left('rename not made: ' || sqlerrm, 300);
        end;
      end if;
    -- 196: the ledger list holds this ledger (its GUID, live) at the line's AlterID ('duplicate') or above it ('stale')
    elsif stt is null and ev in ('ledger_created', 'ledger_altered') and alt is not null     -- 196
          and exists (select 1 from tally_ledgers l where l.book_id = p_book and l.tally_guid = og and l.deleted_at is null and l.alter_id >= alt) then     -- 196
      select max(l.alter_id) into l_alt from tally_ledgers l where l.book_id = p_book and l.tally_guid = og and l.deleted_at is null;     -- 196
      stt := case when l_alt > alt then 'stale' else 'duplicate' end;     -- 196
      wy := format('the ledger list holds this ledger at AlterID %s already (the line''s %s)', l_alt, alt);     -- 196
    elsif stt is null and ev in ('ledger_created', 'ledger_altered') then
      stt := 'held'; wy := 'ledger lines applied by the next ledger list';
    elsif stt is null and ev = 'ledger_deleted' and rid is not null and b.ledgers_at > r_at then     -- 196
      stt := 'held'; wy := 'Tally''s ledger list, read after this line, decides';     -- 196
    elsif stt is null and ev = 'ledger_deleted' then
      select l.name, l.deleted_at into l_name, l_del from tally_ledgers l where l.book_id = p_book and l.tally_guid = og order by (l.deleted_at is null) desc limit 1;
      if l_name is null then stt := 'held'; wy := 'unknown ledger: not in the copy, so nothing to mark deleted; the next ledger list from FinCom Bridge brings the ledgers up to date';
        stt := 'applied'; wy := 'nothing to mark deleted: the ledger is not in FinCom''s ledger list';     -- 196
      elsif l_del is not null then stt := 'applied'; wy := 'already marked deleted';
      else
        perform set_config('fincom.ledger_list', jsonb_build_object('reason', format('deleted in Tally (recorder line %s)', rid),
          'list', jsonb_build_object('source', 'recorder', 'at', now(), 'device', p_device, 'bridge', left(p_line->>'bridge', 80), 'line', rid))::text, true);
        update tally_ledgers set deleted_at = now() where book_id = p_book and name = l_name;
        perform set_config('fincom.ledger_list', '', true);
        if exists (select 1 from tally_ledgers where book_id = p_book and name = l_name and deleted_at is null) then
          select 'kept by the guard: ' || coalesce(tally_ledger_hold_reason(l), 'unknown reason') into wy from tally_ledgers l where l.book_id = p_book and l.name = l_name;
          stt := 'held';
        else stt := 'applied'; end if;
      end if;
    end if;
    -- 50 (review M1): a line without its entry's real GUID whose entry the copy holds now: by the GUID its MasterID makes; with
    -- no MasterID, by type, number and date only when exactly ONE live entry of its company fits (the prefix known: never null =
    -- null). An 'altered' line only when the copy shows the change: an AlterID above the line's, a Day Book of that day stored
    -- after the line came, or a later line of that entry applied
    if stt = 'held' and ev in ('created', 'altered', 'imported') and (og is null or ph) and not mm then     -- 51: never for a line whose ids did not belong together
      if dg is not null then
        select v.guid, coalesce(v.alter_id, 0), v.day, nullif(btrim(v.vtype), ''), nullif(left(btrim(v.vno), 60), '') into d_hit, d_alt, d_day, cx_t, cx_n from tally_vouchers v where v.book_id = p_book and v.guid = dg and v.deleted_at is null;
        -- 52: the entry its MasterID makes is another entry (type, date or number differ): never a duplicate of it
        if d_hit is not null and ((lt is not null and cx_t is not null and lower(lt) <> lower(cx_t)) or (vd is not null and d_day is not null and vd <> d_day) or (lno is not null and cx_n is not null and lno <> cx_n)) then
          wy := format('the add-on named entry %s, but GUID %s is %s in the copy; held until FinCom Bridge sends this entry as Tally gives it', lw, d_hit,
                       concat_ws(' ', cx_t, cx_n, 'of ' || to_char(d_day, 'DD-Mon-YYYY'))) || coalesce('; ' || hw, '');
          d_hit := null;
        end if;
      elsif pref is not null and lt is not null and lno is not null and vd is not null then
        select count(*), min(v.guid) into nfit, d_hit from tally_vouchers v
         where v.book_id = p_book and v.day = vd and v.vtype = lt and v.vno = lno and v.deleted_at is null and v.guid like pref || '-%' and v.guid !~ '-0{8}$';
        if nfit = 1 then select coalesce(v.alter_id, 0), v.day into d_alt, d_day from tally_vouchers v where v.book_id = p_book and v.guid = d_hit;
        else d_hit := null; end if;
      end if;
      if d_hit is not null and (ev <> 'altered' or (coalesce(alt, 0) > 0 and d_alt > alt)
           or exists (select 1 from tally_days d where d.book_id = p_book and d.day = d_day and d.at > r_at and coalesce(d.alter_max, 0) > 0)
           or exists (select 1 from tally_recorder_lines a where a.book_id = p_book and a.object_guid = d_hit and a.state = 'applied' and a.received_at > r_at)) then
        stt := 'duplicate'; wy := format('the copy holds %s %s of %s already (GUID %s, AlterID %s: from a Day Book or a later line)', lt, lno, to_char(d_day, 'DD-Mon-YYYY'), d_hit, d_alt);
      end if;
    end if;
    -- 53: a held entry line WITHOUT a body whose GUID is the placeholder or none, with a type, a number and a date (the owner's
    -- finding of 05-Oct-2026, staging's line 1: an altered line, MasterID 0, AlterID 0, which 50's rule above never takes as the
    -- change): 'duplicate' when the copy holds EXACTLY ONE live entry of the book under its company with the same type (any case,
    -- trimmed), number (trimmed, cut to 60) and date, at an AlterID above the book's starting point (tally_sync_cursor's
    -- last_voucher_alterid, recorded at start_at: the entry was saved after the bridge started recording, so the copy holds that
    -- change). No starting point recorded: never. Never an unnumbered line, a line whose ids did not belong together, a line
    -- carrying a FinCom id (its posting's own rules, 45), or a line whose MasterID makes another GUID than that entry's
    if stt = 'held' and ev in ('created', 'altered', 'imported') and (og is null or ph) and not mm and not hb     -- 53
       and jsonb_array_length(case when jsonb_typeof(p_line->'vouchers') = 'array' then p_line->'vouchers' else '[]'::jsonb end) = 0     -- 53: no body
       and pref is not null and lt is not null and lno is not null and vd is not null then     -- 53
      fc := coalesce(lf, case when coalesce(rp->>'fid', '') ~ '^[A-Za-z0-9._-]{1,80}$' then rp->>'fid' end, substring(coalesce(rp->>'narration', '') from 'TDSDesk:([A-Za-z0-9._-]{1,80})')) is not null;     -- 53
      select c.last_voucher_alterid into sp from tally_sync_cursor c where c.book_id = p_book and c.start_at is not null;     -- 53
      if not fc and sp is not null then     -- 53
        select count(*), min(v.guid) into s_n, s_g from tally_vouchers v     -- 53
         where v.book_id = p_book and v.day = vd and lower(btrim(v.vtype)) = lower(lt) and left(btrim(v.vno), 60) = lno and v.deleted_at is null     -- 53
           and lower(v.guid) like lower(pref) || '-%' and v.guid !~ '-0{8}$';     -- 53
        if s_n = 1 then     -- 53
          select coalesce(v.alter_id, 0), btrim(v.vtype), left(btrim(v.vno), 60), v.day into s_a, s_t, s_no, s_d from tally_vouchers v where v.book_id = p_book and v.guid = s_g;     -- 53
          -- 53 (review M1): an 'altered' line only when the entry is ABOVE the highest AlterID of any line of the book that settled
          -- (applied / duplicate / stale) and came before this one: else the copy may hold an older version of the entry (an
          -- alteration applied with its body, then altered again with the add-on's placeholder line). None such: as for created
          if ev = 'altered' then     -- 53
            select max(z.alter_id) into s_m from tally_recorder_lines z     -- 53
             where z.book_id = p_book and z.state in ('applied', 'duplicate', 'stale') and z.received_at < r_at and z.id <> rid     -- 53
               and z.event in ('created', 'altered', 'deleted', 'cancelled', 'imported') and z.alter_id < 1000000000000000;     -- 53
          end if;     -- 53
          if s_a > sp and (dg is null or lower(dg) = lower(s_g)) and (ev <> 'altered' or s_m is null or s_a > s_m) then     -- 53
            stt := 'duplicate'; wy := format('the copy holds %s %s of %s already (GUID %s, AlterID %s, from a Day Book or another line)', s_t, s_no, to_char(s_d, 'DD-Mon-YYYY'), s_g, s_a);     -- 53
          end if;     -- 53
          -- 196: the bridge proved the line's MasterID is not this entry's (Tally's voucher with it was not saved after the line, or
          -- is an older entry): the add-on's line of a NEW entry carrying the entry before it's ids. Its MasterID's GUID no longer
          -- blocks the match: the ONE live entry of its company with its type, number and date, saved after the starting point, is
          -- that new entry (the copy holds it: no row added). An altered line is a creation here (the bridge's own rule)
          if stt = 'held' and pv and s_a > sp then     -- 196
            stt := 'duplicate'; wy := format('the copy holds %s %s of %s already (GUID %s, AlterID %s); the line carried the MasterID of another entry, which Tally did not save after it', s_t, s_no, to_char(s_d, 'DD-Mon-YYYY'), s_g, s_a);     -- 196
          end if;     -- 196
        end if;     -- 53
      end if;     -- 53
    end if;     -- 53
    if stt = 'applied' and ev in ('created', 'altered', 'imported') and og is not null and not ph then
      -- 52: the entry this line brought
      a_t := coalesce(nullif(btrim(coalesce(vs->0->>'type', '')), ''), lt); a_n := coalesce(nullif(left(btrim(coalesce(vs->0->>'no', '')), 60), ''), lno);
      a_d := coalesce(tally_d8(replace(coalesce(vs->0->>'day', ''), '-', '')), vd);
      -- 50: a line that entered its entry replaces the held lines it stands for: the same GUID at an AlterID not above its own;
      -- the placeholder / no GUID by the GUID its MasterID makes; with no MasterID, the same type, number and date under the same
      -- company GUID (known on both sides) when this entry is the ONE live entry of the company that fits (review M1)
      update tally_recorder_lines r set state = 'replaced', held_why = format('replaced by line %s (the entry''s details arrived)', rid)
       where r.book_id = p_book and r.state in ('held', 'fetching') and r.id <> rid and r.event in ('created', 'altered', 'imported')     -- 196
         -- 51: the line that carries the held line's entry (2.2.2: its line_id + ":resolved")
         and (r.line_id || ':resolved' = p_line->>'line_id'
         -- 51: a held line whose ids did not belong together (the bridge said so, or its stored GUID is not its MasterID's) is
         -- replaced by its ":resolved" line only, never by its GUID, MasterID, or type, number and date
         or (lower(coalesce(r.payload->>'idsMismatch', '')) <> 'true'     -- review L3: in any case
             and not coalesce(r.object_guid ~ '-[0-9A-Fa-f]{8}$' and r.object_guid !~ '-0{8}$'
                              and nullif(r.company_guid, '') is not null and lower(left(r.object_guid, length(r.company_guid) + 1)) = lower(r.company_guid) || '-'     -- review M
                              and (case when coalesce(r.master_id, '') ~ '^[0-9]{1,10}$' then r.master_id::bigint else 0 end) between 1 and 4294967295
                              and lower(right(r.object_guid, 8)) <> lpad(to_hex(case when coalesce(r.master_id, '') ~ '^[0-9]{1,10}$' then r.master_id::bigint else 0 end), 8, '0'), false)
         -- 52: by GUID or MasterID only a held line naming this same entry (type, date, number where both have one)
         -- review of 52 (M1): except a held intermediate change of this entry (its AlterID above the copy's before this line and
         -- below this line's): the later version replaces it
         and ((not (((nullif(btrim(r.vch_type), '') is not null and a_t is not null and lower(btrim(r.vch_type)) <> lower(a_t)) or (r.vch_date is not null and a_d is not null and r.vch_date <> a_d) or (nullif(btrim(r.vch_no), '') is not null and a_n is not null and left(btrim(r.vch_no), 60) <> a_n)) and not (coalesce(r.alter_id, 0) > coalesce(c_alter, 0) and coalesce(r.alter_id, 0) < coalesce(alt, 0)))
               and ((r.object_guid = og and coalesce(r.alter_id, 0) <= coalesce(alt, 0))
           or ((r.object_guid is null or r.object_guid ~ '-0{8}$')
               and case when (case when coalesce(r.master_id, '') ~ '^[0-9]{1,10}$' then r.master_id::bigint else 0 end) between 1 and 4294967295
                        then coalesce(substring(r.object_guid from '^(.+)-0{8}$'), nullif(r.company_guid, '')) || '-' || lpad(to_hex(r.master_id::bigint), 8, '0') = og
                        else coalesce(substring(r.object_guid from '^(.+)-0{8}$'), nullif(r.company_guid, '')) = substring(og from '^(.+)-[0-9A-Fa-f]{8}$')
                             and r.vch_type = coalesce(lt, vs->0->>'type') and r.vch_no = coalesce(lno, vs->0->>'no')
                             and r.vch_date = coalesce(vd, tally_d8(replace(coalesce(vs->0->>'day', ''), '-', '')))
                             and (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = r.vch_date and v.vtype = r.vch_type and v.vno = r.vch_no
                                    and v.deleted_at is null and v.guid like substring(og from '^(.+)-[0-9A-Fa-f]{8}$') || '-%' and v.guid !~ '-0{8}$') = 1 end)))
           -- 52: a numbered held line whose stored GUID is another entry in the copy (another type, date or number): by its own type,
           -- number and date under the same company, when this entry is the ONE live entry of the company that fits (50's rule)
           or (r.object_guid is not null and r.object_guid !~ '-0{8}$' and r.object_guid <> og and nullif(btrim(r.vch_no), '') is not null
               and lower(btrim(r.vch_type)) = lower(a_t) and left(btrim(r.vch_no), 60) = a_n and r.vch_date = a_d
               and exists (select 1 from tally_vouchers c where c.book_id = p_book and c.guid = r.object_guid
                            and ((nullif(btrim(c.vtype), '') is not null and lower(btrim(c.vtype)) <> lower(btrim(r.vch_type))) or (c.day is not null and c.day <> r.vch_date)
                                 or (nullif(btrim(c.vno), '') is not null and left(btrim(c.vno), 60) <> left(btrim(r.vch_no), 60))))
               and lower(coalesce(nullif(r.company_guid, ''), substring(r.object_guid from '^(.+)-[0-9A-Fa-f]{8}$'))) = lower(substring(og from '^(.+)-[0-9A-Fa-f]{8}$'))
               and (select count(*) from tally_vouchers v where v.book_id = p_book and v.day = a_d and lower(btrim(v.vtype)) = lower(a_t) and left(btrim(v.vno), 60) = a_n
                      and v.deleted_at is null and v.guid like substring(og from '^(.+)-[0-9A-Fa-f]{8}$') || '-%' and v.guid !~ '-0{8}$') = 1)
           -- 52: an unnumbered one (no number to find it by): besides its ":resolved" line, only by the GUID its MasterID makes under its
           -- company, naming this same entry
           or (r.object_guid is not null and r.object_guid !~ '-0{8}$' and nullif(btrim(r.vch_no), '') is null and nullif(r.company_guid, '') is not null
               and (case when coalesce(r.master_id, '') ~ '^[0-9]{1,10}$' then r.master_id::bigint else 0 end) between 1 and 4294967295
               and lower(r.company_guid) || '-' || lpad(to_hex(case when coalesce(r.master_id, '') ~ '^[0-9]{1,10}$' then r.master_id::bigint else 0 end), 8, '0') = lower(og)
               and not ((nullif(btrim(r.vch_type), '') is not null and a_t is not null and lower(btrim(r.vch_type)) <> lower(a_t)) or (r.vch_date is not null and a_d is not null and r.vch_date <> a_d) or (nullif(btrim(r.vch_no), '') is not null and a_n is not null and left(btrim(r.vch_no), 60) <> a_n))))));
      -- 50 (review H1): the entry is in the copy now: a delete or cancel of it held "not in FinCom's copy yet" at a higher AlterID
      -- (it came first, from another computer) is applied with it, so the entry is never live while Tally has it gone
      for hd in select r.id, r.event, r.alter_id, r.pc from tally_recorder_lines r
                 where r.book_id = p_book and r.state in ('held', 'fetching') and r.object_guid = og and r.event in ('deleted', 'cancelled')     -- 196
                   and r.alter_id > coalesce(alt, 0) and coalesce(r.held_why, '') not like 'month locked%' order by r.alter_id, r.id loop
        res2 := tally_ingest_delete(p_book, og, hd.alter_id, hd.event = 'cancelled', 'recorder ' || coalesce(hd.pc, ''));
        twin := null;
        select a.id into twin from tally_recorder_lines a where a.book_id = p_book and a.object_guid = og and a.alter_id = hd.alter_id and a.event = hd.event and a.state = 'applied' order by a.id limit 1;
        if res2->>'state' = 'applied' and twin is null then
          update tally_recorder_lines set state = 'applied', held_why = format('applied when line %s brought the entry', rid), applied_at = now() where id = hd.id;
          if tally_recorder_ids_together(hd.id) then     -- 53: only a line whose ids belong together raises the AlterID received
          insert into tally_sync_cursor (book_id, firm_id) values (p_book, b.firm_id) on conflict (book_id) do nothing;
          update tally_sync_cursor set recorder_max_alter = greatest(coalesce(recorder_max_alter, 0), hd.alter_id), recorder_last_at = now(), updated_at = now() where book_id = p_book;
          end if;     -- 53
        elsif res2->>'state' = 'applied' then     -- round 2 (L8): the same change from another computer, applied already
          update tally_recorder_lines set state = 'duplicate', held_why = format('the same change already came as line %s (applied)', twin), body = null where id = hd.id;
        end if;
      end loop;
    end if;
    -- 60 (migration-50 review R3-L2): a create (alter, import) late from another computer below a cancel applied for its GUID
    -- ("nothing to remove" when the cancel came first, 57): the entry is applied, then cancelled again at the cancel's AlterID, as
    -- Tally holds it (cancelled), instead of 'stale' and left out of the copy until its Day Book. 57's entry path re-applies
    -- the cancel itself when the body is stored; this call makes it sure whatever ran before (then "already cancelled")
    if stt = 'applied' and renum then     -- 67
      wy := concat_ws('; ', wy, format('renumbered in Tally: %s %s is %s %s now (the same AlterID %s)', coalesce(cx_t, lt, 'entry'), cx_n, coalesce(b_t, lt, 'entry'), b_n, alt));     -- 67
    end if;     -- 67
    if stt = 'applied' and renum and b_d is distinct from cx_d then     -- 196
      wy := concat_ws('; ', wy, format('dated %s in Tally (%s in the copy before)', to_char(b_d, 'DD-Mon-YYYY'), to_char(cx_d, 'DD-Mon-YYYY')));     -- 196
    end if;     -- 196
    if stt = 'applied' and nb then     -- 196
      wy := concat_ws('; ', wy, format('the add-on named entry %s; Tally''s entry under GUID %s is %s: Tally''s entry applied', lw, og, concat_ws(' ', b_t, b_n, 'of ' || to_char(b_d, 'DD-Mon-YYYY'))));     -- 196
    end if;     -- 196
    if stt = 'applied' and then_cancel then
      res3 := tally_ingest_delete(p_book, og, del_alt, true, 'recorder ' || coalesce(left(p_line->>'pc', 60), ''));
      wy := concat_ws('; ', wy, format('then cancelled, as the cancel applied at AlterID %s says (%s)', del_alt, coalesce(res3->>'state', 'not done')));
    end if;
    -- 51: the line carrying the held line's entry (its line_id + ":resolved") that ends 'duplicate' (the copy holds Tally's entry
    -- already) or, review L1, 'stale' (the copy holds a newer version): the entry is in, so the held line is replaced as by an
    -- applied one
    if stt in ('duplicate', 'stale') and ev in ('created', 'altered', 'imported') and og is not null and not ph and coalesce(p_line->>'line_id', '') like '%:resolved' then
      update tally_recorder_lines r set state = 'replaced', held_why = format('replaced by line %s (the entry''s details arrived)', rid)
       where r.book_id = p_book and r.state in ('held', 'fetching') and r.id <> rid and r.event in ('created', 'altered', 'imported') and r.line_id || ':resolved' = p_line->>'line_id';     -- 196
    end if;
    -- 51 (review L2): a held delete / cancel whose ids did not belong together (no GUID of its own) is never applied by a guess (no
    -- Day Book release: which entry it meant is not known for sure). It is replaced once the same change is applied under Tally's
    -- own GUID: its ":resolved" line, or a delete (cancel) of the GUID its MasterID makes under its company GUID; that line did
    -- the deletion (cancellation) itself
    if stt = 'applied' and ev in ('deleted', 'cancelled') and og is not null and not ph then
      update tally_recorder_lines r set state = 'replaced',
             held_why = format('replaced by line %s (the %s came with the entry''s own GUID)', rid, case when ev = 'deleted' then 'deletion' else 'cancellation' end)
       where r.book_id = p_book and r.state in ('held', 'fetching') and r.id <> rid and r.event = ev     -- 196
         and (r.line_id || ':resolved' = p_line->>'line_id'
              or (lower(coalesce(r.payload->>'idsMismatch', '')) = 'true' and r.object_guid is null and nullif(r.company_guid, '') is not null
                  and (case when coalesce(r.master_id, '') ~ '^[0-9]{1,10}$' then r.master_id::bigint else 0 end) between 1 and 4294967295
                  and lower(r.company_guid) || '-' || lpad(to_hex(case when coalesce(r.master_id, '') ~ '^[0-9]{1,10}$' then r.master_id::bigint else 0 end), 8, '0') = lower(og)));
    end if;
  exception when others then
    stt := 'failed'; wy := left(sqlerrm, 300);
  end;
  perform set_config('fincom.lock_pass', '', true);     -- 196
  -- 225 (FINCOM-CLOUD-STAGING-J): one applied row a GUID, AlterID and event (applied_once). A line whose ids did not belong
  -- together (51) skips the "same change already here" check above, so the ":resolved" line of the add-on's line of a new entry
  -- (which carried the entry before it's ids) could end 'applied' at the AlterID the entry's own line applied a moment before: the
  -- last UPDATE below then broke applied_once and rolled back the whole request, every retry. Such a line is that change again:
  -- 'duplicate' (its entry is in the copy; what it replaced above stays replaced). A renumbering (67 / 196) replaces the earlier
  -- applied line itself below, so it is not one
  if stt = 'applied' and not renum then     -- 225
    twin := null;     -- 225
    select a.id into twin from tally_recorder_lines me join tally_recorder_lines a on a.book_id = me.book_id and a.object_guid = me.object_guid and a.alter_id = me.alter_id and a.event = me.event     -- 225
     where me.id = rid and me.object_guid is not null and a.state = 'applied' and a.id <> rid order by a.id limit 1;     -- 225
    if twin is not null then     -- 225
      dup225 := true; stt := 'duplicate'; wy := concat_ws('; ', format('the same change already came as line %s (applied)', twin), wy);     -- 225
    end if;     -- 225
  end if;     -- 225
  -- 196: Tally renumbered the entry again at the same AlterID: the earlier applied line of that same change (one applied row a
  -- GUID, AlterID and event: applied_once) is replaced by this one, which carries Tally's entry now
  -- 196: a candidate whose entry is now in the copy (applied, or there already) replaces the held line it was asked for
  if cand and cand_ok and stt in ('applied', 'duplicate', 'stale') then     -- 196
    update tally_recorder_lines set state = 'replaced', held_why = format('replaced by line %s (Tally''s entry found under GUID %s, MasterID %s above the line''s)', rid, og,     -- 196
           ('x' || lpad(right(og, 8), 16, '0'))::bit(64)::bigint - o_mid) where id = o_id and state in ('held', 'fetching');     -- 196
  end if;     -- 196
  -- 196: a held line being searched for: what the search did, in plain words (tally_recorder_probe_words)
  if stt = 'held' and rid is not null then wy := concat_ws('; ', wy, tally_recorder_probe_words(rid)); end if;     -- 196
  if stt = 'applied' and plain then wy := concat_ws('; ', wy, format('FinCom id %s names no posting of this firm (or another entry has it): applied as a plain Tally entry', lf)); end if;     -- 196
  if stt = 'applied' and ev in ('created', 'altered', 'imported', 'deleted', 'cancelled') then     -- 196
    filed := tally_month_locked(p_book, array[vd, c_day, a_d]);     -- 196: the lock passed above is reset: the real lock
    if filed is not null then     -- 196
      wy := concat_ws('; ', wy, format('in a filed month (%s): applied, and an alert raised', to_char(filed, 'YYYY-MM')));     -- 196
      insert into tally_alerts (firm_id, client_id, book_id, device_id, kind, day, words, data)     -- 196
      values (b.firm_id, b.client_id, p_book, md5('tally_filed_month:' || p_book || ':' || rid)::uuid, 'summary', (now() at time zone 'Asia/Kolkata')::date,     -- 196
              format('Entry changed in Tally in a filed month: %s %s %s', coalesce(a_t, lt, 'entry'), coalesce(a_n, lno, ''), to_char(coalesce(a_d, vd, c_day), 'DD-Mon-YYYY')),     -- 196
              jsonb_build_object('what', 'filed_month', 'line', rid, 'month', to_char(filed, 'YYYY-MM'), 'guid', og, 'event', ev))     -- 196
      on conflict do nothing;     -- 196
    end if;     -- 196
  end if;     -- 196
  -- 196: every line being fetched has an end. (1) Its date's day check done after the line came (133 / 136: Tally listed that day
  -- whole and FinCom took every entry it lacked, by GUID): FinCom holds that day as Tally has it, so the line is settled by the copy
  if stt = 'held' and rid is not null and vd is not null and ev in ('created', 'altered', 'imported') and not (lf is not null and not plain)     -- 196
     and exists (select 1 from tally_check_days k where k.book_id = p_book and k.day = vd and k.done_at is not null and k.upload_at is null and k.via is not null and k.listed_at > r_at) then     -- 196
    select to_char(max(k.listed_at) at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI') into dt from tally_check_days k where k.book_id = p_book and k.day = vd;     -- 196
    if og is not null and not ph then     -- 196
      if exists (select 1 from tally_vouchers v where v.book_id = p_book and v.guid = og and v.deleted_at is null) then     -- 196
        stt := 'duplicate'; wy := format('FinCom holds this entry as Tally has it (checked %s)', dt);     -- 196
      else stt := 'stale'; wy := format('No such entry in Tally for %s (checked %s)', to_char(vd, 'DD-Mon-YYYY'), dt); end if;     -- 196
    elsif lt is null or lno is null then     -- 196
      stt := 'stale'; wy := format('FinCom holds %s as Tally has it (checked %s); this line named no %s to bring', to_char(vd, 'DD-Mon-YYYY'), dt, case when lt is null then 'voucher type' else 'voucher number' end);     -- 196
    elsif exists (select 1 from tally_vouchers v where v.book_id = p_book and v.day = vd and lower(btrim(v.vtype)) = lower(lt) and left(btrim(v.vno), 60) = lno and v.deleted_at is null) then     -- 196
      stt := 'duplicate'; wy := format('the copy holds %s already (checked against Tally %s)', lw, dt);     -- 196
    else stt := 'stale'; wy := format('No such entry in Tally for %s (checked %s)', to_char(vd, 'DD-Mon-YYYY'), dt);     -- 196
    end if;     -- 196
  end if;     -- 196
  -- (2) a ledger line once Tally's whole ledger list was stored after it (tally_books.ledgers_at): settled to the list's names
  if stt = 'held' and rid is not null and ev in ('ledger_created', 'ledger_altered', 'ledger_renamed', 'ledger_deleted') and b.ledgers_at > r_at then     -- 196
    dt := to_char(b.ledgers_at at time zone 'Asia/Kolkata', 'DD-Mon-YYYY HH24:MI');     -- 196
    l_name := null;     -- 196
    if og is not null then select l.name into l_name from tally_ledgers l where l.book_id = p_book and l.tally_guid = og and l.deleted_at is null order by l.name limit 1; end if;     -- 196
    if l_name is null then     -- 196
      select l.name into l_name from tally_ledgers l where l.book_id = p_book and l.deleted_at is null     -- 196
         and l.name in (left(btrim(coalesce(p_line->>'to', '')), 300), left(btrim(coalesce(p_line->>'name', '')), 300)) order by (l.name = left(btrim(coalesce(p_line->>'to', '')), 300)) desc limit 1;     -- 196
    end if;     -- 196
    if ev = 'ledger_deleted' then     -- 196
      if l_name is not null then stt := 'stale'; wy := format('Tally kept the ledger: its ledger list (read %s) still has %s', dt, l_name);     -- 196
      else stt := 'applied'; wy := format('the ledger is gone from Tally''s ledger list (read %s)', dt); end if;     -- 196
    elsif l_name is not null then stt := 'duplicate'; wy := format('settled to Tally''s ledger list (read %s): %s', dt, l_name);     -- 196
    else stt := 'stale'; wy := format('Tally''s ledger list (read %s) has no such ledger (%s)', dt, coalesce(nullif(btrim(coalesce(p_line->>'to', p_line->>'name', '')), ''), og, 'no name'));     -- 196
    end if;     -- 196
  end if;     -- 196
  -- (3) the ceiling: 7 days of tries (from its first re-run; the day check could not run: a date before the books, the company
  -- never opened...)
  if stt = 'held' and rid is not null and exists (select 1 from tally_recorder_tries t where t.line_row = rid and t.first_at < now() - interval '7 days') then     -- 196
    stt := 'stale'; wy := left(format('FinCom could not bring this from Tally in 7 days (%s); closed, nothing in the books changed for it', coalesce(nullif(wy, ''), 'no answer')), 600);     -- 196
  end if;     -- 196
  if stt = 'held' then stt := 'fetching'; end if;     -- 196: never 'held': being fetched, retried by the cloud and the bridge by themselves
  if stt = 'applied' and renum and og is not null then     -- 196
    update tally_recorder_lines r set state = 'replaced', held_why = format('replaced by line %s (Tally renumbered the entry at the same AlterID %s)', rid, alt)     -- 196
     where r.book_id = p_book and r.object_guid = og and r.alter_id is not distinct from alt and r.event = ev and r.state = 'applied' and r.id <> rid;     -- 196
  end if;     -- 196
  update tally_recorder_lines set state = stt, held_why = wy,
         applied_at = case when stt = 'applied' then now() else applied_at end,
         body = case when stt = 'duplicate' then null else body end
   where id = rid and (state is distinct from stt or held_why is distinct from wy);     -- 50 (review M2): a line whose state and words stay is not rewritten
  return jsonb_build_object('id', rid, 'line_id', p_line->>'line_id', 'state', stt, 'why', wy)
      || case when once and (stt = 'applied' or dup225) and jsonb_typeof(tch) = 'array' then jsonb_build_object('touched', tch) else '{}'::jsonb end;     -- 225: the days its entry was written to are rebuilt
end $function$;
revoke all on function public.tally_recorder_line(uuid, uuid, jsonb, bigint) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 225 b: 53's tally_recorder_apply, lines marked "225"
create or replace function public.tally_recorder_apply(p_firm uuid, p_book uuid, p_device uuid, p_lines jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare x jsonb; res jsonb := '[]'::jsonb; one jsonb; mx bigint; pend date[] := '{}';
  e225 text; s225 text; c225 text; w225 text; r225 bigint;     -- 225
begin
  if not tally_service_or_owner() then raise exception 'not allowed' using errcode = '42501'; end if;
  if not exists (select 1 from tally_books where book_id = p_book and firm_id = p_firm) then raise exception 'no such book'; end if;
  if p_device is not null and not exists (select 1 from tally_devices d where d.id = p_device and d.firm_id = p_firm) then raise exception 'not a computer of this firm'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'the lines must be a list'; end if;
  if jsonb_array_length(p_lines) > 1000 then raise exception 'at most 1000 lines a call (% given)', jsonb_array_length(p_lines); end if;
  perform pg_advisory_xact_lock(hashtext(p_book::text));
  -- 48: the entry lines' days are rebuilt once, after the loop (tally_recorder_line returns them in 'touched')
  perform set_config('fincom.day_rebuild_once', 'on', true);
  for x in select e from jsonb_array_elements(p_lines) with ordinality as t(e, o) order by o loop
    if jsonb_typeof(x) is distinct from 'object' then
      res := res || jsonb_build_array(jsonb_build_object('line_id', null, 'state', 'failed', 'why', 'not a line'));
      continue;
    end if;
    -- a ledger line reads the balances (a rename's trial-balance check, the guard): the days collected so far are rebuilt first
    if left(btrim(coalesce(x->>'event', '')), 7) = 'ledger_' and cardinality(pend) > 0 then     -- review L9: trimmed, as the line trims it
      perform tally_ledger_day_rebuild(p_book, array(select distinct d from unnest(pend) d));
      pend := '{}';
    end if;
    -- 225: each line in a sub-transaction of its own. On the direct path (tally_recorder_send now, tally-ingest's fallback) a
    -- line that raises (its own work rolled back) is answered 'failed' in plain words with its SQLSTATE and constraint (for
    -- tally-ingest's error report only) and kept as ONE 'failed' row (sent again while it still fails: that row, its words
    -- updated); the rest of the request and later requests go in, and FinCom Bridge sends a 'failed' line again by itself.
    -- Re-raised as before (the whole request, or the queued message, tried again): an error that passes by itself (a lock not
    -- free in time, two changes crossed, a cancel or timeout, a lost connection, the server short of resources or shutting
    -- down), and ANY error on the queue's path (tally_recorder_settle marks it): the drain retries that message and, after its
    -- tries, tally_recorder_fail keeps its lines 'failed' for the gap check and raises the book's 'gap' alert (47)
    begin     -- 225
      one := tally_recorder_line(p_book, p_device, x, null);     -- 225
    exception when others then     -- 225
      get stacked diagnostics e225 = message_text, s225 = returned_sqlstate, c225 = constraint_name;     -- 225
      if s225 in ('40001', '40P01', '55P03', '57014') or left(s225, 2) in ('08', '53', '57', '58')     -- 225
         or coalesce(current_setting('fincom.recorder_queued', true), '') = 'on' then     -- 225
        raise;     -- 225
      end if;     -- 225
      w225 := left(format('FinCom could not store this line (%s); FinCom Bridge sends it again by itself', tally_recorder_why(s225, e225)), 400);     -- 225
      begin     -- 225
        r225 := null;     -- 225
        select r.id into r225 from tally_recorder_lines r where r.book_id = p_book and r.line_id = left(x->>'line_id', 80) and r.device_id is not distinct from p_device     -- 225
         order by r.id desc limit 1;     -- 225
        if r225 is not null and exists (select 1 from tally_recorder_lines r where r.id = r225 and r.state = 'failed') then     -- 225
          update tally_recorder_lines set held_why = w225 where id = r225 and held_why is distinct from w225;     -- 225
        else     -- 225
          insert into tally_recorder_lines (firm_id, client_id, book_id, device_id, bridge, pc, tally_user, company_guid, company, line_id, event, object_guid, master_id, alter_id,     -- 225
                                            vch_type, vch_no, vch_date, state, held_why, payload)     -- 225
          select b.firm_id, b.client_id, p_book, p_device, left(x->>'bridge', 80), left(x->>'pc', 60), left(x->>'user', 60), left(x->>'company_guid', 100), left(x->>'company', 200),     -- 225
                 left(x->>'line_id', 80), left(btrim(coalesce(x->>'event', '')), 40), nullif(left(btrim(coalesce(x->>'object_guid', '')), 100), ''), left(x->>'master_id', 40),     -- 225
                 case when coalesce(x->>'alter_id', '') ~ '^[0-9]{1,15}$' then (x->>'alter_id')::bigint end, left(x->>'vch_type', 60), left(x->>'vch_no', 60),     -- 225
                 tally_d8(replace(coalesce(x->>'vch_date', ''), '-', '')), 'failed', w225,     -- 225
                 case when length((x - 'vouchers' - 'lines')::text) > 8000 then jsonb_build_object('cut', true, 'again', x->'again') else x - 'vouchers' - 'lines' end     -- 225
            from tally_books b where b.book_id = p_book;     -- 225
        end if;     -- 225
      exception when others then null;     -- 225: the answer says 'failed' even when the row cannot be kept
      end;     -- 225
      one := jsonb_build_object('line_id', x->>'line_id', 'state', 'failed', 'why', w225, 'code', s225, 'constraint', nullif(c225, ''));     -- 225
    end;     -- 225
    -- 225: a line kept 'failed' above, sent again and stored now: that 'failed' row is settled (Sync activity shows no failure
    -- that is no longer real)
    if one->>'state' is distinct from 'failed' and coalesce(one->>'id', '') ~ '^[0-9]+$' then     -- 225
      update tally_recorder_lines r set state = 'replaced', held_why = format('replaced by line %s (sent again and stored: %s)', one->>'id', one->>'state')     -- 225
       where r.book_id = p_book and r.line_id = left(x->>'line_id', 80) and r.device_id is not distinct from p_device and r.state = 'failed'     -- 225
         and r.held_why like 'FinCom could not store this line%' and r.id <> (one->>'id')::bigint;     -- 225
    end if;     -- 225
    if jsonb_typeof(one->'touched') = 'array' then
      pend := pend || array(select e::date from jsonb_array_elements_text(one->'touched') e);
    end if;
    res := res || jsonb_build_array(one - 'id' - 'touched');
    -- 9. the highest change number received from every PC's lines (entry events with an AlterID, below 10^15), never
    -- lowered; only from a line that ended applied, duplicate or stale: a held or failed line never raises it (review L2)
    if one->>'state' in ('applied', 'duplicate', 'stale') and x->>'event' in ('created', 'altered', 'deleted', 'cancelled', 'imported')
       and coalesce(x->>'object_guid', '') <> '' and coalesce(x->>'alter_id', '') ~ '^[0-9]{1,15}$'
       and left(btrim(x->>'object_guid'), 100) !~ '-0{8}$'     -- 50 (review L4): the add-on's placeholder GUID is no entry's: its AlterID is never received
       -- 53: and only a line whose ids belong together (its GUID's last 8 hex digits are its MasterID, or its body is Tally's entry
       -- under its GUID): a line 51 / 52 would hold today never leaves the number raised
       and tally_recorder_ids_together((one->>'id')::bigint) then
      mx := greatest(mx, (x->>'alter_id')::bigint);
    end if;
  end loop;
  perform set_config('fincom.day_rebuild_once', '', true);
  if cardinality(pend) > 0 then
    perform tally_ledger_day_rebuild(p_book, array(select distinct d from unnest(pend) d));
  end if;
  if mx is not null then
    insert into tally_sync_cursor (book_id, firm_id) values (p_book, p_firm) on conflict (book_id) do nothing;
    update tally_sync_cursor set recorder_max_alter = greatest(coalesce(recorder_max_alter, 0), mx), recorder_last_at = now(), updated_at = now() where book_id = p_book;
  end if;
  return jsonb_build_object('ok', true, 'results', res,
    'applied', (select count(*) from jsonb_array_elements(res) r where r->>'state' = 'applied'),
    'held', (select count(*) from jsonb_array_elements(res) r where r->>'state' = 'held'),
    'duplicate', (select count(*) from jsonb_array_elements(res) r where r->>'state' = 'duplicate'),
    'stale', (select count(*) from jsonb_array_elements(res) r where r->>'state' = 'stale'),
    'failed', (select count(*) from jsonb_array_elements(res) r where r->>'state' = 'failed'));
end $function$;
revoke all on function public.tally_recorder_apply(uuid, uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.tally_recorder_apply(uuid, uuid, uuid, jsonb) to service_role;

-- ---------------------------------------------------------------- 225 c: 47's tally_recorder_settle, lines marked "225"
create or replace function public.tally_recorder_settle(p_msg bigint, p_message jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $function$
declare r jsonb; b uuid := tally_try_uuid(p_message->>'book');
begin
  perform set_config('fincom.recorder_queued', 'on', true);     -- 225: a line that raises fails the message as before (retried, then 47's 'failed' rows and alert)
  r := tally_recorder_apply((p_message->>'firm')::uuid, (p_message->>'book')::uuid, nullif(p_message->>'device', '')::uuid, p_message->'lines');
  perform set_config('fincom.recorder_queued', '', true);     -- 225
  perform pgmq.archive('tally_recorder', p_msg);
  update tally_recorder_pending set state = 'done', done_at = now(), why = null where msg_id = p_msg;
  perform pgmq.set_vt('tally_recorder', o.msg_id, 0) from (select x.msg_id from tally_recorder_pending x where x.book_id = b and x.state = 'pending' order by x.msg_id limit 1) o;
  return r;
end $function$;
revoke all on function public.tally_recorder_settle(bigint, jsonb) from public, anon, authenticated, service_role;

commit;
