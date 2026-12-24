-- seed-280-tax-rates-probe2: what the second Mumbai probe (24-Dec-2026, sources 1602-1614 of seed-279) confirmed. Data
-- only, add-only, safe to run twice.
--   1. Telangana professional tax (payroll, pt:TG): the Commercial Taxes Department's own page of the First Schedule to
--      the Telangana Tax on Professions, Trades, Callings and Employments Act, 1987, "(As amended upto date)"
--      (www.tgct.gov.in/tgportal/AllActs/APPT/APPTSchedule.aspx), entry 1, salary and wage earners: up to Rs 15,000 a
--      month nil, Rs 15,001 to 20,000 Rs 150 a month, above Rs 20,000 Rs 200 a month: the row's value, unchanged. Only
--      value.verified changes; the row stays dated from its checked day (start_date_unknown: the page gives no date).
--   Not confirmed, and left as they are:
--      - Andhra Pradesh (pt:AP): apct.gov.in's page is a shell its script fills; the schedule is not in what loaded.
--      - incometaxindia.gov.in/all-acts lists the Acts only (no rate). Its link to the Income-tax Act, 1961 page is
--        stored below for the next probe (the 1961 TDS / TCS and income tax rows).
--      - The PDFs (TDS/TCS reforms, Maharashtra and West Bengal PT) came back broken (decoded as text): re-probed once
--        the probe returns files as base64. ITD's /w/ pages moved to wm.incometaxindia.gov.in (now in hosts.js).
begin;
set local lock_timeout = '10s';

update public.tax_rates set value = jsonb_set(value, '{verified}', 'true'::jsonb)
 where area = 'payroll' and code = 'pt:TG' and effective_from = '2026-12-23' and value ->> 'verified' = 'false'
   and value ->> 'value_text' = 'Up to 15,000 nil; 15,001-20,000 Rs 150; >20,000 Rs 200'
   and source_url = 'https://www.tgct.gov.in/tgportal/AllActs/APPT/APPTSchedule.aspx';

insert into public.tax_sources (name, area, kind, list_url, active) values
  ('probe only: ITD Income-tax Act 1961', 'income_tax', 'notification', 'https://www.incometaxindia.gov.in/income-tax-act', false)
on conflict (name) do nothing;

commit;
