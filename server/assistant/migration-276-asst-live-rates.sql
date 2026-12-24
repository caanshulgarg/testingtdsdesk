-- Migration 276 (24-Dec-2026, branch next-tax-use2). Written, NOT run: the owner reads it and runs it after his own
-- review. Runs after 77, 87 (asst_tds_missed as 87 left it) and 271 (tax_rates, tax_rate_at).
--
-- Why: FinCom Assistant's TDS rule (asst_tds_rule) was an undated copy of the app's rates and limits, and its due list
-- (asst_due_list) knew only monthly GST returns and no TCS returns. The government's rules are now kept, dated, in
-- tax_rates (271, the tax-watch job).
--
-- What 276 does (each replaced function's text checked first; every changed line marked "276"):
--   1. asst_tds_pick(rule, pick) (new): of tax_rate_at's answer, the rule's value; of several rules, the one whose payee
--      or item the pick names (exactly one), else none.
--   2. asst_tds_rule(ledger, day) (new) and asst_tds_rule(ledger) (replaced: the day is today, in India): the provision
--      by the ledger's name as before; its rates and limits from the government's rule in force on the day
--      (tax_rate_at: the 1961 Act's section to 31-03-2026, the 2025 Act's 393(1) entry from 01-04-2026), each figure the
--      rule does not give (none in force, not verified, several) from the copy as before. The limits' basis follows
--      the rule: a limit "per month" is monthly, a single and a yearly limit both, a yearly one alone annual. The 1961
--      Act's 194C rules are not verified (271's research): 194C keeps the copy's figures until 31-03-2026.
--   3. asst_tds_missed: as 87 left it, each bill's rule on the bill's own date (one read for each expense ledger and day).
--   4. asst_due_list: a registration filing quarterly (QRMP, GST settings: client_book_items "gstSet", the latest choice
--      whose quarter has begun, as GSTSet.typeOf in server/_shared/gst3b.js) has GSTR-1 on the 13th and GSTR-3B on the
--      22nd or 24th (rule 61: by its state) after the quarter, and its tax (PMT-06) by the 25th after each of the
--      quarter's first two months; monthly as before. TCS returns (27EQ; from tax year 2026-27 Form 143), when the books
--      have a TCS payable ledger with entries in the period: the 15th after the quarter up to FY 2025-26 (15 May for Q4),
--      the 31st from 2026-27 (31 May for Q4).
-- Security: asst_tds_pick and asst_tds_rule read no client's data (tax_rates only, through tax_rate_at): SECURITY DEFINER,
-- search_path public, pg_temp. asst_tds_missed and asst_due_list read the client's books: they stay SECURITY INVOKER and
-- STABLE as 77 made them (as definer they would pass the tables' row-level security: another firm's books).
-- Add-only: no table, column or row; nothing dropped; four functions replaced from their own text, two added. One
-- transaction, lock_timeout 10 s; safe to run twice. Grants explicit: authenticated and service_role, never anon.
begin;
set local lock_timeout = '10s';

do $guard$
declare g record;
begin
  if to_regprocedure('public.tax_rate_at(text,text,date)') is null then
    raise exception 'migration 276: tax_rate_at(text, text, date) is missing (migration 271); nothing changed';
  end if;
  for g in select * from (values
      ('public.asst_tds_rule(text)', array['9c5c1f86a4499663e2677e08c3c2bcc7']),
      -- 87's text as in its file, and as staging runs it (87 applied with its comment lines left out: 8f432d73...)
      ('public.asst_tds_missed(text,date,date,text)', array['8612fa77a321596c4e5b249383b0c7e8', '8f432d733dfc7072340a69de59ce5375']),
      ('public.asst_due_list(text,date,date)', array['290c52d819fbec438549bd4256699412'])) x(sig, m) loop
    if to_regprocedure(g.sig) is null then
      raise exception 'migration 276: % is missing (migration 77); nothing changed', g.sig;
    end if;
    if not exists (select 1 from pg_proc p where p.oid = to_regprocedure(g.sig)
                    and (md5(p.prosrc) = any (g.m) or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 276)')) then
      raise exception 'migration 276: % is not the text 77 / 87 left; nothing changed', g.sig;
    end if;
  end loop;
end $guard$;

-- 1. of tax_rate_at's answer, the rule's value: one rule (its payee or item the pick when one is given), or of several
-- the one whose payee or item the pick names; none otherwise
create or replace function public.asst_tds_pick(p_rule jsonb, p_pick text) returns jsonb
language sql immutable security definer set search_path = public, pg_temp as $$
  select case
    when p_rule is null then null
    when coalesce((p_rule ->> 'several')::boolean, false) then
      (select (array_agg(r -> 'value'))[1] from jsonb_array_elements(p_rule -> 'rules') r
        where p_pick is not null and (coalesce(r -> 'value' ->> 'payee_type', '') ~* p_pick or coalesce(r ->> 'item', '') ~* p_pick)
       having count(*) = 1)
    when p_pick is null or coalesce(p_rule -> 'value' ->> 'payee_type', '') ~* p_pick or coalesce(p_rule ->> 'item', '') ~* p_pick then p_rule -> 'value'
  end
$$;
comment on function public.asst_tds_pick(jsonb, text) is 'asst tds pick (migration 276)';

-- 2. the TDS provision of an expense ledger, by its name (src/js/06-audit.js TDS_KEY), with the government's rates and
-- limits in force on a day; the copy (src/js/00-core.js RULE_DEFAULTS) for whatever the rules do not give
create or replace function public.asst_tds_rule(p_ledger text, p_on date)
returns table (rule text, section text, rate_ind numeric, rate_oth numeric, single numeric, lim numeric, basis text)
language sql stable security definer set search_path = public, pg_temp as $$
  with c as (select * from (values
    ('rent_building', '194-I', 10::numeric, 10::numeric, 0::numeric, 50000::numeric, 'monthly'),
    ('professional', '194J', 10, 10, 0, 50000, 'annual'),
    ('technical', '194J', 2, 2, 0, 50000, 'annual'),
    ('commission', '194H', 2, 2, 0, 20000, 'annual'),
    ('contractor', '194C', 1, 2, 30000, 100000, 'single_or_annual'),
    ('interest', '194A', 10, 10, 0, 10000, 'annual')) r(rule, section, rate_ind, rate_oth, single, lim, basis)
  where r.rule = case
    when p_ledger ~* 'RENT' then 'rent_building'
    when p_ledger ~* 'LEGAL|AUDIT|PROFESSIONAL|PROFF|CONSULT|ADVOCATE|RETAINER' then 'professional'
    when p_ledger ~* 'TECHNICAL' then 'technical'
    when p_ledger ~* 'COMMISSION|BROKERAGE' then 'commission'
    when p_ledger ~* 'CONTRACT|LABOUR|JOB\s*WORK|MANPOWER|TRANSPORT|FREIGHT|CARTAGE|REPAIR|MAINTENANCE|ADVERT|PRINTING|CATERING|SECURITY|HOUSEKEEPING' then 'contractor'
    when p_ledger ~* 'INTEREST' then 'interest' end),
  -- the rule's codes: the 1961 Act's (to 31-03-2026) and the 2025 Act's (from 01-04-2026); never both in force on one day.
  -- The pick: the individual's (and HUF's) rule, the others' rule (contractor), or the rule of interest paid by others
  -- than a bank (the copy's 10,000)
  k as (select c.*, n.old_code, n.new_code, n.pick_ind, n.pick_oth from c join (values
    ('rent_building', '194-I(b)', '393(1) Sl.2(ii)(b)', null::text, null::text),
    ('professional', '194J(b)', '393(1) Sl.6(iii)(b)', null, null),
    ('technical', '194J(a)', '393(1) Sl.6(iii)(a)', null, null),
    ('commission', '194H', '393(1) Sl.1(ii)', null, null),
    ('contractor', '194C', '393(1) Sl.6(i)', 'resident individual/HUF', 'resident other'),
    ('interest', '194A', '393(1) Sl.5(iii)', 'other payers|other specified', 'other payers|other specified')) n(rule, old_code, new_code, pick_ind, pick_oth) on n.rule = c.rule),
  d as (select coalesce(p_on, (now() at time zone 'Asia/Kolkata')::date) as day),
  v as (select k.*,
          coalesce(asst_tds_pick(tax_rate_at('tds_tcs', k.old_code, d.day), k.pick_ind), asst_tds_pick(tax_rate_at('tds_tcs', k.new_code, d.day), k.pick_ind)) vi,
          coalesce(asst_tds_pick(tax_rate_at('tds_tcs', k.old_code, d.day), k.pick_oth), asst_tds_pick(tax_rate_at('tds_tcs', k.new_code, d.day), k.pick_oth)) vo
          from k cross join d),
  -- a figure only when the rule gives it as a number ("50000 per month or part": a monthly limit)
  w as (select v.*,
          case when jsonb_typeof(v.vi -> 'rate_pct') = 'number' then (v.vi ->> 'rate_pct')::numeric end ri,
          case when jsonb_typeof(v.vo -> 'rate_pct') = 'number' then (v.vo ->> 'rate_pct')::numeric end ro,
          case when jsonb_typeof(v.vi -> 'threshold_single_inr') = 'number' then (v.vi ->> 'threshold_single_inr')::numeric end sn,
          case when jsonb_typeof(v.vi -> 'threshold_single_inr') = 'string' and v.vi ->> 'threshold_single_inr' ~* '^\s*[0-9]+\s+per month' then substring(v.vi ->> 'threshold_single_inr' from '^\s*([0-9]+)')::numeric end mn,
          case when jsonb_typeof(v.vi -> 'threshold_aggregate_inr') = 'number' then (v.vi ->> 'threshold_aggregate_inr')::numeric end an
          from v)
  select w.rule, w.section, coalesce(w.ri, w.rate_ind), coalesce(w.ro, w.ri, w.rate_oth),
    case when w.mn is not null then 0::numeric when w.sn is not null and w.an is not null then w.sn when w.an is not null then 0::numeric else w.single end,
    case when w.mn is not null then w.mn when w.an is not null then w.an else w.lim end,
    case when w.mn is not null then 'monthly' when w.sn is not null and w.an is not null then 'single_or_annual' when w.an is not null then 'annual' else w.basis end
    from w
$$;
comment on function public.asst_tds_rule(text, date) is 'asst tds rule on a day (migration 276)';

-- the same, today (India's day): 77's signature kept for every caller
create or replace function public.asst_tds_rule(p_ledger text)
returns table (rule text, section text, rate_ind numeric, rate_oth numeric, single numeric, lim numeric, basis text)
language sql stable security definer set search_path = public, pg_temp as $$
  select * from asst_tds_rule(p_ledger, (now() at time zone 'Asia/Kolkata')::date)   -- 276
$$;
comment on function public.asst_tds_rule(text) is 'asst tds rule today (migration 276)';

-- 3. (15) suppliers past a TDS limit with no TDS in the books: as 87 left it, each bill's rule on its own date
create or replace function public.asst_tds_missed(p_client text, p_from date, p_to date, p_section text)
returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare s record; res jsonb;
begin
  select * into s from asst_span(p_client, p_from, p_to);
  if s.bk is null then return asst_none('tds_missed'); end if;
  with led as materialized (select * from asst_led(p_client, s.bk)), e as materialized (select * from asst_entries(s.bk, s.d_from, s.d_to)),
  tdsl as (select name from led where kind in ('tds_payable', 'tds_clearing') or (kind = '' and name ~* '\mTDS\M' and duties)),
  -- the bills with a TDS line, read once
  tg as materialized (select distinct t.guid from e t join tdsl on tdsl.name = t.ledger),
  done as (select distinct c.ledger from e c join tg on tg.guid = c.guid join led cl on cl.name = c.ledger and cl.creditor
           union select distinct v.party from tally_vouchers v join tg on tg.guid = v.guid where v.book_id = s.bk),
  -- each bill's supplier: its creditor line with the largest credit
  pty as (select distinct on (c.guid) c.guid, c.ledger from e c join led cl on cl.name = c.ledger and cl.creditor where c.amount > 0 order by c.guid, c.amount desc),
  docs as (select e.guid, min(e.day) as day, min(e.vno) vno, min(e.vtype) vtype from e where e.vtype !~* 'sales' group by e.guid),
  -- 276: each expense ledger's rule on each day it was booked (the government's rule in force that day: asst_tds_rule), read once
  rl as materialized (select q.ledger, q.day, r.* from (select distinct e.ledger, e.day from e join led on led.name = e.ledger and led.expense where e.amount < 0) q
          cross join lateral asst_tds_rule(q.ledger, q.day) r),
  x as materialized (select p.ledger party, r.rule, r.section, r.rate_ind, r.rate_oth, r.single, r.lim, r.basis, e.ledger, d.day, d.guid, d.vno, -e.amount a
          from e join docs d on d.guid = e.guid join pty p on p.guid = d.guid join led on led.name = e.ledger and led.expense join rl r on r.ledger = e.ledger and r.day = e.day   -- 276
         where e.amount < 0 and p.ledger not in (select ledger from done where ledger is not null) and p.ledger !~* '\mBANK\M|GOVERNMENT|MUNICIPAL|\mLIC\M'
           and (coalesce(p_section, '') = '' or upper(replace(r.section, '-', '')) = upper(replace(p_section, '-', '')))),
  mm as (select z.party, z.rule, max(z.t) maxm from (select y.party, y.rule, sum(y.a) t from x y group by y.party, y.rule, to_char(y.day, 'YYYYMM')) z group by z.party, z.rule),
  agg as (select x.party, x.rule, min(x.section) as section, min(x.rate_ind) ri, min(x.rate_oth) ro, min(x.single) single, min(x.lim) lim, min(x.basis) basis, string_agg(distinct x.ledger, ', ') ledgers,
            sum(x.a) amt, max(x.a) mx, min(mm.maxm) maxm,
            (array_agg(x.guid order by x.day))[1] guid, min(x.day) as day, (array_agg(x.vno order by x.day))[1] vno, count(distinct x.guid) n
            from x join mm on mm.party = x.party and mm.rule is not distinct from x.rule group by x.party, x.rule),
  hit as (select a.*, l.pan from agg a left join led l on l.name = a.party
           where case a.basis when 'single_or_annual' then a.mx > a.single or a.amt > a.lim when 'monthly' then a.maxm > a.lim else a.amt > a.lim end)
  select jsonb_build_object('tool', 'tds_missed', 'title', 'Suppliers past the TDS limit with no TDS deducted', 'period', jsonb_build_object('from', s.d_from, 'to', s.d_to),
    'basis', 'the TDS provision from the expense ledger''s name, as the audit reads it; rates and limits: the government''s rules in force on each bill''s date (tax_rates), else 194C one bill over 30,000 or 1,00,000 in the year; 194J 50,000; 194H 20,000; 194-I 50,000 a month; 194A 10,000',   -- 276
    'columns', jsonb_build_array(asst_col('party', 'Supplier'), asst_col('section', 'Section'), asst_col('ledgers', 'Booked to'), asst_col('amount', 'Expense', 'amount'), asst_col('largest', 'Largest bill', 'amount'), asst_col('rate', 'Rate %', 'pct'), asst_col('tds', 'TDS due', 'amount'), asst_col('pan', 'PAN')),
    'rows', coalesce(jsonb_agg(jsonb_build_object('guid', h.guid, 'day', h.day, 'vno', h.vno, 'party', h.party, 'section', h.section, 'ledgers', h.ledgers, 'amount', round(h.amt, 2), 'largest', round(h.mx, 2),
        'rate', case when h.pan = '' then 20 when substr(h.pan, 4, 1) in ('P', 'H') then h.ri else h.ro end,
        'tds', round(h.amt * (case when h.pan = '' then 20 when substr(h.pan, 4, 1) in ('P', 'H') then h.ri else h.ro end) / 100, 2), 'pan', h.pan) order by h.amt desc, h.party), '[]'::jsonb),
    'summary', jsonb_build_object('parties', count(*), 'amount', round(coalesce(sum(h.amt), 0), 2), 'disallowance30pct', round(coalesce(sum(h.amt), 0) * 0.3, 2)))
    into res from hit h;
  return res;
end $$;
comment on function public.asst_tds_missed(text, date, date, text) is 'asst tds missed, each bill''s rule on its date (migration 276)';

-- 4. (29) the due list: as 77 made it, with QRMP and the TCS returns
create or replace function public.asst_due_list(p_client text, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare s record; res jsonb; today date := (now() at time zone 'Asia/Kolkata')::date; regs text[]; tcs boolean;
begin
  select * into s from asst_span(p_client, p_from, p_to);
  if s.bk is null then return asst_none('due_list'); end if;
  select array_agg(distinct upper(v.cmp_gstin)) into regs from tally_vouchers v where v.book_id = s.bk and coalesce(v.cmp_gstin, '') <> '';
  -- 276: TCS collected in the period (a TCS payable ledger with entries)
  select exists (select 1 from asst_led(p_client, s.bk) l join tally_lines ln on ln.book_id = s.bk and ln.ledger = l.name
                  where (l.kind = 'tcs_payable' or (l.kind = '' and l.duties and l.name ~* '\mTCS\M' and l.name !~* 'RECEIVABLE')) and ln.day between s.d_from and s.d_to) into tcs;
  with tds as (select t.ym, sum(t.deducted) amt, min(t.due) due, bool_and(t.paid_on is not null) paid, max(t.paid_on) paid_on from asst_tds_paid(p_client, s.bk, s.d_from, s.d_to) t where t.vno <> 'opening' group by t.ym),
  mo as (select gs::date m from generate_series(date_trunc('month', s.d_from), date_trunc('month', s.d_to), interval '1 month') gs),
  -- 276: each registration's filing type for a month: the GST settings (client_book_items "gstSet", by the GSTIN's state
  -- code), the latest choice whose quarter has begun (GSTSet.typeOf, server/_shared/gst3b.js); monthly when none
  gset as (select r.reg, coalesce(
             (select i.data from client_book_items i where i.client_id = p_client and i.key = 'gstSet' and i.item = '.' || left(r.reg, 2) and not i.deleted order by i.updated_at desc limit 1),
             (select i.data -> left(r.reg, 2) from client_book_items i where i.client_id = p_client and i.key = 'gstSet' and i.item = '' and not i.deleted and not (i.data ? '$t') order by i.updated_at desc limit 1)) d
             from unnest(coalesce(regs, '{}')) r(reg)),
  ty as (select g.reg, mo.m, date_trunc('quarter', mo.m)::date qs,
           coalesce((select f.x ->> 'type' from jsonb_array_elements(case when jsonb_typeof(g.d -> 'filing') = 'array' then g.d -> 'filing' else '[]'::jsonb end) with ordinality f(x, o)
                      where f.x ->> 'from' <= to_char(date_trunc('quarter', mo.m), 'YYYYMM') order by f.x ->> 'from' desc, f.o desc limit 1), 'monthly') t
           from gset g cross join mo),
  gst as (select ty.reg, ty.m, f.form, ty.t,
            case when ty.t = 'qrmp' then (ty.m + interval '1 month')::date + case when f.form = 'R1' then 12 when left(ty.reg, 2) in ('22', '23', '24', '25', '26', '27', '29', '30', '31', '32', '33', '34', '35', '36', '37') then 21 else 23 end
                 else (ty.m + interval '1 month')::date + case when f.form = 'R1' then 10 else 19 end end due,
            exists (select 1 from gst_returns g where upper(g.gstin) = ty.reg and g.form = f.form and g.period = to_char(ty.m, 'MMYYYY') and g.status = 'ok') filed,
            ty.qs
            from ty cross join (values ('R1'), ('3B')) f(form)
           where ty.t <> 'qrmp' or ty.m = (ty.qs + interval '2 months')::date),
  -- 276: a QRMP registration's tax for each of the quarter's first two months (PMT-06), by the 25th of the next
  pmt as (select ty.reg, ty.m, (ty.m + interval '1 month')::date + 24 due from ty where ty.t = 'qrmp' and ty.m < (ty.qs + interval '2 months')::date),
  q as (select * from (values (4, 7, 31, 'Q1'), (7, 10, 31, 'Q2'), (10, 1, 31, 'Q3'), (1, 5, 31, 'Q4')) z(qm, dm, dd, qn)),
  tr as (select distinct q.qn, make_date(case when q.dm < extract(month from mo.m)::int or (q.qn = 'Q4') then extract(year from mo.m)::int + case when q.qn = 'Q3' then 1 else 0 end else extract(year from mo.m)::int end, q.dm, q.dd) due
           from mo join q on extract(month from mo.m)::int between q.qm and q.qm + 2 where exists (select 1 from tds)),
  -- 276: TCS returns, a quarter's: the 15th of the month after it up to FY 2025-26 (27EQ; Q4 the 15th of May), the 31st
  -- from tax year 2026-27 (Form 143; Q4 31 May)
  tq as (select distinct date_trunc('quarter', mo.m)::date qs from mo where tcs),
  tc as (select tq.qs, case when extract(month from tq.qs) >= 4 then extract(year from tq.qs)::int else extract(year from tq.qs)::int - 1 end fy from tq),
  tcr as (select tc.fy, case extract(month from tc.qs)::int when 4 then 'Q1' when 7 then 'Q2' when 10 then 'Q3' else 'Q4' end qn,
            (tc.qs + case when extract(month from tc.qs) = 1 then interval '4 months' else interval '3 months' end)::date + case when tc.fy >= 2026 then 30 else 14 end due
            from tc),
  it as (select 'TDS deposit for ' || to_char(to_date(tds.ym, 'YYYYMM'), 'Mon-YYYY') what, tds.due, tds.amt amount, case when tds.paid then 'paid ' || to_char(tds.paid_on, 'DD-Mon-YYYY') when tds.due < today then 'overdue' else 'due' end status from tds
         union all select case when g.form = 'R1' then 'GSTR-1 ' else 'GSTR-3B ' end || case when g.t = 'qrmp' then '(quarterly) ' || to_char(g.qs, 'Mon') || ' to ' else '' end || to_char(g.m, 'Mon-YYYY') || ' (' || g.reg || ')', g.due, null, case when g.filed then 'filed (return on file)' when g.due < today then 'not on file' else 'due' end from gst g
         union all select 'GST payment (PMT-06) ' || to_char(p.m, 'Mon-YYYY') || ' (' || p.reg || ')', p.due, null, case when p.due < today then 'check on the GST page' else 'due' end from pmt p
         union all select 'TDS return ' || tr.qn, tr.due, null, case when tr.due < today then 'check on the TDS page' else 'due' end from tr
         union all select 'TCS return ' || case when t.fy >= 2026 then '(Form 143) ' else '(27EQ) ' end || t.qn || ' ' || t.fy || '-' || right((t.fy + 1)::text, 2), t.due, null, case when t.due < today then 'check on the TDS page' else 'due' end from tcr t
         union all select 'Task: ' || t.title, t.due, null, case when t.done then 'done' when t.due < today then 'overdue' else 'due' end from client_due_tasks t where t.client_id = p_client)
  select jsonb_build_object('tool', 'due_list', 'title', 'Due list', 'period', jsonb_build_object('from', s.d_from, 'to', s.d_to), 'today', today,
    'basis', 'TDS deposits from the books; GST returns monthly, or quarterly (QRMP) as set in GST settings; a GST return is "filed" when FinCom holds it from the portal; TCS returns when the books have TCS collected; the TDS and GST pages have the full status',
    'columns', jsonb_build_array(asst_col('due', 'Due', 'date'), asst_col('what', 'What'), asst_col('amount', 'Amount', 'amount'), asst_col('status', 'Status')),
    'rows', coalesce(jsonb_agg(jsonb_build_object('due', it.due, 'what', it.what, 'amount', round(it.amount, 2), 'status', it.status) order by it.due, it.what), '[]'::jsonb),
    'summary', jsonb_build_object('overdue', count(*) filter (where it.status in ('overdue', 'not on file'))))
    into res from it;
  return res;
end $$;
comment on function public.asst_due_list(text, date, date) is 'asst due list, QRMP and TCS returns (migration 276)';

-- grants, explicit: the signed-in members (as 77's every asst_ function) and the service role; never anon
revoke all on function public.asst_tds_pick(jsonb, text), public.asst_tds_rule(text, date), public.asst_tds_rule(text),
  public.asst_tds_missed(text, date, date, text), public.asst_due_list(text, date, date) from public, anon;
grant execute on function public.asst_tds_pick(jsonb, text), public.asst_tds_rule(text, date), public.asst_tds_rule(text),
  public.asst_tds_missed(text, date, date, text), public.asst_due_list(text, date, date) to authenticated, service_role;

commit;
