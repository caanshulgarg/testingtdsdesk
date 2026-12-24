-- seed-282-tax-rates-tds-chart: the Income Tax Department's TDS rates chart (https://wm.incometaxindia.gov.in/w/tds-rates-1,
-- fetched from Mumbai 24-Dec-2026, HTTP 200; the rates are in the page itself). Its table is "Rates for tax deduction at
-- source [For Assessment year 2026-27]" under the Income-tax Act, 1961, i.e. FY 2025-26 only. Data only, add-only (nothing
-- deleted), safe to run twice.
-- The 1961-Act TDS rows loaded 01-04-2024 to 31-03-2026 from a non-government chart (19 rows): for the 18 the chart covers,
-- a verified row for FY 2025-26 (source_quality 'official') is added, and the loaded row is cut at 31-03-2025 and stays
-- unverified for FY 2024-25 (the chart says nothing of that year). Only what the chart prints is taken as verified: its
-- rate, and a threshold where it prints one (194N Rs 1 crore, 194Q Rs 50 lakh, 194R Rs 20,000, 194S Rs 10,000). The
-- loaded fields it does not print (other thresholds, the 206AA no-PAN rates, earlier notes) are kept under
-- value.unconfirmed, never read as a rule. Entries cited (part of the chart: rate):
--   192A  1.1 resident / 1.2 non-resident: 10        194C  1.1: a) HUF/Individuals 1, b) Others 2
--   194E  1.2 non-resident sportsmen / sports association: 20        194EE 1.1: 10        194-IC 1.1: 10
--   194LB 1.2: 5        194LBA(1) 1.1: 10        194LBB 1.1: 10        194LC 1.2: 5 (4 / 9 for IFSC-listed bonds)
--   194LD 1.2: 5        194N 1.1: 2 above Rs 1 crore (Rs 3 crore for a co-operative society); non-filers 2 above Rs 20
--   lakh, 5 above Rs 1 crore        194P 1.1: tax on total income at the rates in force        194Q 1.1: 0.1 on the sum
--   above Rs 50 lakh        194R 1.1: 10, benefit above Rs 20,000        194S 1.1: 1; nil up to Rs 10,000 (Rs 50,000 for a
--   specified person)        196A 1.2: 20        196D 1.2: 20 (DTAA rate if lower)
-- Not confirmed: 194J director fees (the chart has "any other sum" 10 under 194J but does not name directors): left as it is.
-- The Act wins over the chart. Each of the 18 was cross-checked against the Gazette Acts held (thc.nic.in copies):
-- the Finance Act, 2025 (CG-DL-E-29032025-262125: ss.56-72 amending ss.193-206C, First Schedule Part II, the rates in
-- force for FY 2025-26) and the Finance (No. 2) Act, 2024 (CG-DL-E-16082024-256436: ss.50-70). Neither changes any of the
-- 18 rates or the thresholds taken; the only touches are 194C's definition of "work" (FA(2)2024 s.53), 194Q(5)(b) (FA 2025
-- s.69, the 206C(1H) carve-out) and 194S(2) (FA 2025 s.70, 206AB reference). Each row says so in value.note.
-- The one disagreement found: the chart prints 194D (insurance commission, person other than a company) at 5 for AY
-- 2026-27; the Finance Act, 2025, First Schedule Part II, item 1(a)(v), gives 2 per cent. for FY 2025-26. 194D is not one
-- of these rows: the loaded FY 2025-26 rule is already 2% and verified on the Finance Act, 2025 (seed-272), and the
-- chart's 5 is not used anywhere.
begin;
set local lock_timeout = '10s';

insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select o.area, o.code, o.item,
       jsonb_strip_nulls((o.value - 'verified' - 'source_quality' - 'checked_on' - 'rate_pct' - 'rate_no_pan_pct' - 'threshold_single_inr'
                          - 'threshold_aggregate_inr' - 'conditions')
         || c.conf::jsonb
         || jsonb_build_object('conditions', c.cond, 'verified', true, 'source_quality', 'official', 'checked_on', '2026-12-24',
              'chart', 'ITD TDS rates, AY 2026-27',
              'note', 'Chart and Act agree: neither the Finance Act 2025 (ss.56-72, First Schedule Part II) nor the Finance (No. 2) Act 2024 (ss.50-70), Gazette copies on thc.nic.in, changes this rate' || coalesce('; ' || c.actnote, ''),
              'unconfirmed', nullif((o.value - 'act' - 'kind' - 'payee_type' - 'section_old' - 'verified' - 'source_quality' - 'checked_on')
                                    - array(select jsonb_object_keys(c.conf::jsonb)), '{}'::jsonb))),
       '2025-04-01', '2026-03-31', 'https://wm.incometaxindia.gov.in/w/tds-rates-1', 'active', 'seed'
  from public.tax_rates o
  join (values
    ('192A',   'Premature EPF withdrawal — resident individual/HUF', '{"rate_pct": 10}', null, null),
    ('194C',   'Payment to contractor — resident individual/HUF', '{"rate_pct": 1}', null, 'FA(2)2024 s.53 amends only the definition of work in 194C'),
    ('194C',   'Payment to contractor — resident other', '{"rate_pct": 2}', null, 'FA(2)2024 s.53 amends only the definition of work in 194C'),
    ('194E',   'NR sportsman/entertainer/sports association — non-resident', '{"rate_pct": 20}', null, null),
    ('194EE',  'NSS deposit payments', '{"rate_pct": 10}', null, null),
    ('194-IC', 'Consideration under joint development agreement — resident (any)', '{"rate_pct": 10}', null, null),
    ('194LB',  'Interest from infrastructure debt fund — non-resident', '{"rate_pct": 5}', null, null),
    ('194LBA', 'Business trust distribution — resident (any)', '{"rate_pct": 10}', 'Chart: 194LBA(1), interest from an SPV or rent from a real estate asset distributed to unit holders', null),
    ('194LBB', 'Income from investment fund units — resident (any)', '{"rate_pct": 10}', null, null),
    ('194LC',  'Interest on specified foreign-currency borrowings/bonds — non-resident', '{"rate_pct": 5}', 'Chart: 4% for long-term or rupee-denominated bonds listed on an IFSC exchange; 9% for such bonds issued on or after 01-04-2023 listed only on an IFSC exchange', null),
    ('194LD',  'Interest on rupee bonds/govt securities to FII/QFI (payable before 1-7-2023) — non-resident', '{"rate_pct": 5}', null, null),
    ('194N',   'Cash withdrawal', '{"rate_pct": 2, "threshold_aggregate_inr": 10000000}', 'Chart: Rs 3 crore for a co-operative society; a person who has not filed returns for the three previous years: 2% above Rs 20 lakh, 5% above Rs 1 crore', null),
    ('194P',   'Specified senior citizen (75+) via bank — resident individual/HUF', '{"rate_pct": "rates in force (slab)"}', 'Chart: tax on total income as per rate in force', null),
    ('194Q',   'Purchase of goods — resident (any)', '{"rate_pct": 0.1, "threshold_aggregate_inr": 5000000}', 'Chart: TDS on the sum exceeding Rs 50 lakh', 'FA 2025 s.69 amends only 194Q(5)(b)'),
    ('194R',   'Business perquisite — resident (any)', '{"rate_pct": 10, "threshold_aggregate_inr": 20000}', 'Chart: benefit or perquisite arising from business or profession, aggregate above Rs 20,000', null),
    ('194S',   'Transfer of virtual digital asset — resident (any)', '{"rate_pct": 1, "threshold_aggregate_inr": 10000}', 'Chart: nil up to Rs 10,000 in the year; up to Rs 50,000 where the payer is a specified person', 'FA 2025 s.70 amends only the 206AB reference in 194S(2)'),
    ('196A',   'MF units income to non-resident — non-resident', '{"rate_pct": 20}', null, null),
    ('196D',   'FII income from securities — non-resident', '{"rate_pct": 20}', 'Chart: the DTAA rate if lower than 20%', null)
  ) c(code, item, conf, cond, actnote) on c.code = o.code and c.item = o.item
 where o.area = 'tds_tcs' and o.effective_from = '2024-04-01' and o.value ->> 'verified' = 'false' and o.status = 'active'
   and o.value ->> 'rate_pct' = c.conf::jsonb ->> 'rate_pct'
   and not exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.item = o.item
                     and x.effective_from = '2025-04-01' and x.source_url = 'https://wm.incometaxindia.gov.in/w/tds-rates-1');

update public.tax_rates o set effective_to = '2025-03-31'
 where o.area = 'tds_tcs' and o.effective_from = '2024-04-01' and o.effective_to = '2026-03-31' and o.value ->> 'verified' = 'false'
   and exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.item = o.item
                 and x.effective_from = '2025-04-01' and x.source_url = 'https://wm.incometaxindia.gov.in/w/tds-rates-1');

commit;
