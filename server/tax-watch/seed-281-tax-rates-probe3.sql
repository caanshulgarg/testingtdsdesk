-- seed-281-tax-rates-probe3: what the third Mumbai probe (24-Dec-2026, probe-only sources of seed-279 / 280) confirmed.
-- Data only, add-only (nothing deleted), safe to run twice. Every row verified here is source_quality 'official'.
-- Pages (each read in full; the rows cite them):
--   [TCS]  https://wm.incometaxindia.gov.in/w/tcs-rates (ITD "TCS Rates", upload date 30/04/2026; the 1961 Act as in
--          FY 2025-26: 206C(1H) "not applicable w.e.f. 01-04-2025", 206CCA "omitted w.e.f. 01-04-2025")
--   [ADV]  https://wm.incometaxindia.gov.in/w/what-are-the-due-dates-for-payment-of-advance-tax- (ITD FAQ on 234A-234D)
--   [ESIC] https://esic.gov.in/contribution
--   [WB]   https://comtax.wb.gov.in/Ptax-Schedule-New_(w.e.f._1-4-2014).pdf (Schedule, entry 1, and its * note)
--   [MH]   https://www.mahagst.gov.in/public/uploads/menufiles/PT%20Rate%20Schedule%20updated%20upto%2031.03.2025%20(1)%20(1).pdf
--          (Schedule I, entry 1, "1/4/2023 onwards"; the schedule is "As on 31.03.2025")
-- Read but confirming nothing: the ITD TDS FAQ only links to a chart (/w/tds-rates-1, stored below for the next probe);
-- the TDS/TCS reforms PDF is the 2025 Act (from 01-04-2026) only; the Income-tax Act 1961 page is a menu; the MP PT
-- "Act & Rules" PDF is a 2003 compilation (amendments to 2001), so it cannot confirm today's MP slabs.
--
-- 1. tds_tcs, 1961 Act TCS (6 rows, loaded 01-04-2024 to 31-03-2026 from a non-government chart): [TCS] gives the FY
--    2025-26 rates: Category-1 liquor 1%, tendu leaves 5%, scrap 1%, coal / lignite / iron ore 1%; Category-2 parking
--    lot, toll plaza, mining and quarrying 2% (206C(1C)); Category-5 overseas tour package 5% up to Rs 10 lakh, 20% above.
--    It says nothing of FY 2024-25 (the tour threshold was then Rs 7 lakh): each row is cut at 31-03-2025 and stays
--    unverified for FY 2024-25; a verified row for FY 2025-26 is added. The no-PAN rate (206CC) is not on the page, so
--    the verified rows do not carry it.
-- 2. income_tax, advance tax instalments FY 2025-26 (s.211): [ADV] 15 June 15%, 15 September 45%, 15 December 75%,
--    15 March 100%; tax paid by 31 March is advance tax. The loaded row also says "1% interest ... per ITR instructions",
--    which the page does not: that row is superseded (kept) and a verified row with what the page says is added.
-- 3. payroll:
--    - ESI employee share exemption: [ESIC] "daily average wage upto Rs.176/- are exempted from payment of contribution.
--      Employers will however contribute their own share": the row's value; verified (it stays dated from its checked
--      day: the page gives no date for the exemption).
--    - pt:WB: [WB] entry 1 from 1-4-2014: up to Rs 8,500 nil; 8,501-10,000 nil* (Rs 90 a month until 31-07-2016, nil
--      from 1-8-2016, Notification 682-L of 28-07-2016 with 1197-FT of 16-08-2016); 10,001-15,000 Rs 110; 15,001-25,000
--      Rs 130; 25,001-40,000 Rs 150; above 40,000 Rs 200 a month. The loaded row (nil to Rs 10,000 from 1-4-2014) was
--      wrong before 1-8-2016: closed at 31-07-2016 (superseded) and two verified rows added.
--    - pt:MH: [MH] "1/4/2023 onwards": men up to Rs 7,500 nil, 7,501-10,000 Rs 175 a month, above Rs 10,000 Rs 2,500 a
--      year (Rs 200 a month, Rs 300 in February); women up to Rs 25,000 nil, above Rs 2,500 a year (200 / 300 in Feb):
--      the loaded value. The schedule is as on 31.03.2025, so a verified row 01-04-2023 to 31-03-2025 is added; the
--      loaded row (from 23-12-2026) stays unverified.
--    - pt:TG (seed-280): source_quality 'official'.
begin;
set local lock_timeout = '10s';

-- 1. 1961 TCS: FY 2025-26 verified rows from the loaded ones, then the loaded ones cut at 31-03-2025
insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select o.area, o.code, o.item,
       (o.value - 'rate_no_pan_pct' - 'source_quality' - 'checked_on' - 'verified')
         || jsonb_build_object('verified', true, 'source_quality', 'official', 'checked_on', '2026-12-24')
         || case o.code when '206C(1G) tour' then jsonb_build_object('rate_pct', '5 (20 above Rs 10,00,000)',
              'conditions', 'ITD TCS rates, Category-5: 5% on payments up to Rs 10 lakh, 20% on amounts above') else '{}'::jsonb end,
       '2025-04-01', '2026-03-31', 'https://wm.incometaxindia.gov.in/w/tcs-rates', 'active', 'seed'
  from public.tax_rates o
 where o.area = 'tds_tcs' and o.effective_from = '2024-04-01' and o.value ->> 'verified' = 'false' and o.status = 'active'
   and ((o.code, o.value ->> 'rate_pct') in (('206C(1) liquor', '1'), ('206C(1) tendu', '5'), ('206C(1) scrap', '1'),
                                            ('206C(1) minerals', '1'), ('206C(1C)', '2'), ('206C(1G) tour', '5 (20 above threshold)')))
   and not exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.effective_from = '2025-04-01'
                     and x.source_url = 'https://wm.incometaxindia.gov.in/w/tcs-rates');
update public.tax_rates set effective_to = '2025-03-31'
 where area = 'tds_tcs' and effective_from = '2024-04-01' and effective_to = '2026-03-31' and value ->> 'verified' = 'false'
   and code in ('206C(1) liquor', '206C(1) tendu', '206C(1) scrap', '206C(1) minerals', '206C(1C)', '206C(1G) tour')
   and exists (select 1 from public.tax_rates x where x.area = 'tds_tcs' and x.code = tax_rates.code and x.effective_from = '2025-04-01'
                 and x.source_url = 'https://wm.incometaxindia.gov.in/w/tcs-rates');

-- 2. advance tax instalments FY 2025-26
insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select 'income_tax', 'Advance tax instalments - s.211', 'FY 2025-26 (AY 2026-27; ITA 1961)',
       '{"value_text": "On or before 15 June: at least 15%; 15 September: at least 45%; 15 December: at least 75%; 15 March: 100% of advance tax (cumulative). Tax paid on or before 31 March is treated as advance tax", "applies_to": "FY 2025-26 (AY 2026-27; ITA 1961)", "verified": true, "source_quality": "official", "checked_on": "2026-12-24"}'::jsonb,
       '2025-04-01', '2026-03-31', 'https://wm.incometaxindia.gov.in/w/what-are-the-due-dates-for-payment-of-advance-tax-', 'active', 'seed'
 where not exists (select 1 from public.tax_rates x where x.area = 'income_tax' and x.code = 'Advance tax instalments - s.211'
                     and x.source_url = 'https://wm.incometaxindia.gov.in/w/what-are-the-due-dates-for-payment-of-advance-tax-');
update public.tax_rates set status = 'superseded'
 where area = 'income_tax' and code = 'Advance tax instalments - s.211' and status = 'active' and value ->> 'verified' = 'false'
   and effective_from = '2025-04-01';

-- 3a. ESI employee share exemption (Rs 176)
update public.tax_rates
   set value = value || '{"verified": true, "source_quality": "official"}'::jsonb, source_url = 'https://esic.gov.in/contribution'
 where area = 'payroll' and code = 'ESI employee share exemption - low daily wage' and value ->> 'verified' = 'false'
   and value ->> 'value_text' = 'Employees with average daily wage up to Rs 176 pay no employee share; employer share still payable';

-- 3b. West Bengal professional tax
insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select v.area, v.code, v.item, v.value::jsonb, v.f::date, v.t::date, v.u, 'active', 'seed' from (values
  ('payroll', 'pt:WB', 'Salary and wage earners',
   '{"value_text": "Monthly salary or wages: up to Rs 8,500 nil; 8,501-10,000 Rs 90; 10,001-15,000 Rs 110; 15,001-25,000 Rs 130; 25,001-40,000 Rs 150; above 40,000 Rs 200 a month", "applies_to": "Salary and wage earners", "state": "West Bengal", "verified": true, "source_quality": "official", "checked_on": "2026-12-24"}',
   '2014-04-01', '2016-07-31', 'https://comtax.wb.gov.in/Ptax-Schedule-New_(w.e.f._1-4-2014).pdf'),
  ('payroll', 'pt:WB', 'Salary and wage earners',
   '{"value_text": "Monthly salary or wages: up to Rs 10,000 nil (8,501-10,000 nil from 1-8-2016, Notification 682-L dt 28-07-2016); 10,001-15,000 Rs 110; 15,001-25,000 Rs 130; 25,001-40,000 Rs 150; above 40,000 Rs 200 a month", "applies_to": "Salary and wage earners", "state": "West Bengal", "verified": true, "source_quality": "official", "checked_on": "2026-12-24"}',
   '2016-08-01', null, 'https://comtax.wb.gov.in/Ptax-Schedule-New_(w.e.f._1-4-2014).pdf')
) v(area, code, item, value, f, t, u)
where not exists (select 1 from public.tax_rates x where x.area = v.area and x.code = v.code and x.effective_from = v.f::date and x.value ->> 'verified' = 'true');
update public.tax_rates set effective_to = '2016-07-31', status = 'superseded'
 where area = 'payroll' and code = 'pt:WB' and effective_from = '2014-04-01' and effective_to is null and value ->> 'verified' = 'false';

-- 3c. Maharashtra professional tax, 01-04-2023 to 31-03-2025 (the schedule's own date)
insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select 'payroll', 'pt:MH', 'Salary and wage earners',
       '{"value_text": "Men: up to 7,500 nil; 7,501-10,000 Rs 175 a month; above 10,000 Rs 2,500 a year (Rs 200 a month, Rs 300 in February). Women: up to 25,000 nil; above 25,000 Rs 2,500 a year (Rs 200 a month, Rs 300 in February)", "applies_to": "Salary and wage earners", "state": "Maharashtra", "verified": true, "source_quality": "official", "checked_on": "2026-12-24"}'::jsonb,
       '2023-04-01', '2025-03-31', 'https://www.mahagst.gov.in/public/uploads/menufiles/PT%20Rate%20Schedule%20updated%20upto%2031.03.2025%20(1)%20(1).pdf', 'active', 'seed'
 where not exists (select 1 from public.tax_rates x where x.area = 'payroll' and x.code = 'pt:MH' and x.effective_from = '2023-04-01');

-- 3d. pt:TG: verified by seed-280 on the state's own page
update public.tax_rates set value = value || '{"source_quality": "official"}'::jsonb
 where area = 'payroll' and code = 'pt:TG' and value ->> 'verified' = 'true' and value ->> 'source_quality' <> 'official';

-- the TDS chart the ITD FAQ links to, for the next probe (switched off; never read by a run)
insert into public.tax_sources (name, area, kind, list_url, active) values
  ('probe only: ITD TDS rates chart', 'tds_tcs', 'notification', 'https://wm.incometaxindia.gov.in/w/tds-rates-1', false)
on conflict (name) do nothing;

commit;
