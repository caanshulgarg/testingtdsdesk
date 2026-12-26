-- seed-284-tax-rates-tds-audit: the tax_rates gaps the TDS area audit of 26-Dec-2026 found (TDS-04, TDS-09). Data only,
-- add-only (nothing deleted: a row replaced is kept, superseded and no longer verified), safe to run twice. Written, NOT
-- run: the owner reads it and runs it after his own review. Runs after seed-272 and seeds 279-282.
-- Each row it changes or copies is taken only while its value is exactly what those seeds left (md5 of value::text, as
-- printed below): a row someone has changed since is left alone, and the seed then does nothing for it.
-- Government sources only, each read for this seed (pdftotext of the Gazette PDFs on egazette.gov.in):
--   [FA25]  The Finance Act, 2025 (No. 7 of 2025), Gazette of India Extraordinary Part II s.1, CG-DL-E-29032025-262125,
--           https://egazette.gov.in/WriteReadData/2025/262125.pdf. s.58 (194A(3)): in clause (i) "forty thousand rupees"
--           -> "fifty thousand rupees" (a banking company, co-operative bank or post office); in sub-clause (d) "five
--           thousand rupees" -> "ten thousand rupees" (any other payer). s.72(b)(i) (206C(1G)): in the first, second and
--           fourth provisos "seven lakh rupees" -> "ten lakh rupees".
--   [ITA25] The Income-tax Act, 2025 (No. 30 of 2025), Gazette of India Extraordinary Part II s.1,
--           https://egazette.gov.in/WriteReadData/2025/265620.pdf. s.393(1) Table Sl. No. 5(ii): payer (a) a banking
--           company, (b) a co-operative society carrying on banking or (c) a post office, threshold (a) Rs 1,00,000 for a
--           senior citizen, (b) Rs 50,000 for others; Sl. No. 5(iii): a specified person other than those in Sl. 5(ii).C,
--           Rs 10,000. s.393(4) Table Sl. No. 11: no deduction under 393(1) Sl. 8(v) where the e-commerce participant is an
--           individual or HUF, its gross sales or services in the tax year do not exceed Rs 5,00,000 and it has given its
--           PAN or Aadhaar. s.393(1) Sl. No. 6(iii): column B, the nature: (a) fees for professional services, (b) fees
--           for technical services, (c) a director's remuneration, (d) royalty, (e) a sum under 26(2)(h); column D, the
--           rate: (a) 2% for (i) technical services, (ii) film royalty, (iii) a call centre, (b) 10% otherwise.
-- What it does:
--   1. 194A (TDS-09): the bank row and the other payers' row had the same payee ("resident (any)"), so a rule for 194A
--      could only answer "several". Each is copied with its payer in the payee (payee_type "resident (any), paid by a
--      bank, co-operative bank or post office" / "resident (any), paid by others") and the copied row superseded: FY
--      2024-25 (Rs 40,000 / Rs 5,000, the words FA25 s.58 replaces), FY 2025-26 (Rs 50,000 / Rs 10,000, FA25 s.58) and
--      from 2026-27 (393(1) Sl. 5(ii) / 5(iii), ITA25). The senior citizen's rows keep their own payee and are not touched.
--   2. 194-O from 2026-27 (TDS-09): a row for an individual or HUF participant, Rs 5,00,000 a year (ITA25 393(4) Sl. 11);
--      the row in force stays for the others.
--   3. Overseas tour packages, FY 2025-26 (TDS-09): the verified row (seed-281, ITD's TCS rates page, Category-5) kept its
--      rate as text, "5 (20 above Rs 10,00,000)". Copied with the figures as numbers: rate_pct 5, rate_above_pct 20 above
--      threshold_above_inr 10,00,000 (the Rs 10 lakh: FA25 s.72(b)(i), the row's source_url; the 5% and 20%: the ITD page
--      seed-281 read, kept as value.rate_source, NOT read from the Gazette, as value.rate_note says), and the text row superseded.
--   4. 393(1) Sl. 6(iii) (TDS-04): seed-272 keys the technical row "(a)" and the professional row "(b)" by column D's
--      letters (the rate); the app's RULE_DEFAULTS and the Act's own cross-references name the entry by column B,
--      professional (a) and technical (b). The rows' code is the key FinCom Assistant reads (migration 276), so it is
--      not changed: each row is given value.nature_ref (column B) and value.ref_note saying so.
-- Not here, no government source opened for it: 194C's FY 2025-26 thresholds (Rs 30,000 a payment, Rs 1,00,000 a year,
-- section 194C(5) of the 1961 Act; seed-282 keeps them in value.unconfirmed), and the Rs 5 lakh limit of 194-O(4) for FY
-- 2024-25 and 2025-26 (the loaded rows say it in conditions). incometaxindia.gov.in refused this sandbox (HTTP 403), and
-- no Gazette copy of section 194C(5) or 194-O(4) as in force was found.
begin;
set local lock_timeout = '10s';

-- 1. 194A, by payer
insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select o.area, o.code, o.item || ' — ' || c.payer,
       (o.value - 'source_quality' - 'checked_on' - 'conditions')
         || jsonb_build_object('payee_type', 'resident (any), paid by ' || c.payer, 'payer', c.payer, 'threshold_aggregate_inr', c.lim,
              'conditions', c.cond, 'verified', true, 'source_quality', 'official', 'checked_on', '2026-12-26', 'seed', 284),
       o.effective_from, o.effective_to, c.url, 'active', 'seed'
  from public.tax_rates o
  join (values
    ('b24771c1506e3a2073feda2c1f2a7e50', 'a bank, co-operative bank or post office', 40000, 'Payee other than a senior citizen. Rs 40,000: the words FA25 s.58(a)(i) replaces from 1-4-2025', 'https://egazette.gov.in/WriteReadData/2025/262125.pdf'),
    ('418ed8eb650cd3e26c4cf9e71b14e732', 'others', 5000, 'Payer other than a bank, co-operative bank or post office; not an individual/HUF unless audited. Rs 5,000: the words FA25 s.58(a)(ii) replaces from 1-4-2025', 'https://egazette.gov.in/WriteReadData/2025/262125.pdf'),
    ('e5e069744fddd9f208cbaad00486b27f', 'a bank, co-operative bank or post office', 50000, 'Payee other than a senior citizen. Finance Act 2025 s.58(a)(i): Rs 50,000', 'https://egazette.gov.in/WriteReadData/2025/262125.pdf'),
    ('221a708cf2af73c49fb55f09aa8083d7', 'others', 10000, 'Payer other than a bank, co-operative bank or post office; not an individual/HUF unless audited. Finance Act 2025 s.58(a)(ii): Rs 10,000', 'https://egazette.gov.in/WriteReadData/2025/262125.pdf'),
    ('1818fe859d17eb089eeacdf9968793c1', 'a bank, co-operative bank or post office', 50000, 'Payee other than a senior citizen. Income-tax Act 2025 s.393(1) Table Sl. 5(ii): Rs 50,000; rates in force 10% (Finance Act 2026 Part II)', 'https://egazette.gov.in/WriteReadData/2025/265620.pdf'),
    ('0f2c5e2c62d48b346b8e694662070189', 'others', 10000, 'Payer: a specified person other than a bank, co-operative bank or post office (393(1) Sl. 5(iii)): Rs 10,000. Not on interest by a firm to a partner (393(3) Sl. 7), to banks/insurers etc. (393(4) Sl. 7). MACT interest: no TDS to individuals (Finance Act 2026)', 'https://egazette.gov.in/WriteReadData/2025/265620.pdf')
  ) c(m, payer, lim, cond, url) on md5(o.value::text) = c.m
 where o.area = 'tds_tcs' and o.code in ('194A', '393(1) Sl.5(ii)', '393(1) Sl.5(iii)') and o.status = 'active'
   and not exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.effective_from = o.effective_from
                     and x.item = o.item || ' — ' || c.payer);
update public.tax_rates o
   set status = 'superseded', value = o.value || '{"verified": false, "superseded_by": "seed-284: the same rule with its payer (bank or others)"}'::jsonb
 where o.area = 'tds_tcs' and o.code in ('194A', '393(1) Sl.5(ii)', '393(1) Sl.5(iii)') and o.status = 'active'
   and md5(o.value::text) in ('b24771c1506e3a2073feda2c1f2a7e50', '418ed8eb650cd3e26c4cf9e71b14e732', 'e5e069744fddd9f208cbaad00486b27f',
                              '221a708cf2af73c49fb55f09aa8083d7', '1818fe859d17eb089eeacdf9968793c1', '0f2c5e2c62d48b346b8e694662070189')
   and exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.effective_from = o.effective_from
                 and x.item like o.item || ' — %' and x.value ->> 'seed' = '284');

-- 2. 194-O from 2026-27: an individual or HUF participant, Rs 5 lakh
insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select o.area, o.code, 'Gross sale of goods/services by e-commerce participant via operator — resident individual/HUF',
       (o.value - 'source_quality' - 'checked_on' - 'conditions')
         || jsonb_build_object('payee_type', 'resident individual/HUF', 'threshold_aggregate_inr', 500000,
              'conditions', 'Payer: e-commerce operator. No TDS where the gross sales or services in the tax year do not exceed Rs 5,00,000 and the participant has given its PAN or Aadhaar (393(4) Table Sl. 11); above it, or without PAN/Aadhaar, TDS from the first rupee',
              'verified', true, 'source_quality', 'official', 'checked_on', '2026-12-26', 'seed', 284),
       o.effective_from, o.effective_to, 'https://egazette.gov.in/WriteReadData/2025/265620.pdf', 'active', 'seed'
  from public.tax_rates o
 where o.area = 'tds_tcs' and o.code = '393(1) Sl.8(v)' and o.status = 'active' and md5(o.value::text) = '29fe9077dde529fede206534a02aca38'
   and not exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.effective_from = o.effective_from
                     and x.value ->> 'payee_type' = 'resident individual/HUF');

-- 3. overseas tour packages, FY 2025-26, as numbers
insert into public.tax_rates (area, code, item, value, effective_from, effective_to, source_url, status, created_by)
select o.area, o.code, o.item,
       (o.value - 'source_quality' - 'checked_on' - 'conditions' - 'rate_pct')
         || jsonb_build_object('rate_pct', 5, 'rate_above_pct', 20, 'threshold_above_inr', 1000000,
              'conditions', '5% on the amount up to Rs 10,00,000 in the year, 20% on the amount above (206C(1G), fourth proviso; Rs 10 lakh from 1-4-2025, Finance Act 2025 s.72(b)(i))',
              'rate_source', 'https://wm.incometaxindia.gov.in/w/tcs-rates',
              'rate_note', 'Only the Rs 10,00,000 threshold is read from the Gazette (Finance Act 2025 s.72(b)(i), source_url). The 5% and 20% rates are carried over from seed-281''s reading of the ITD TCS-rates page (rate_source); they are not Gazette-read',
              'verified', true, 'source_quality', 'official', 'checked_on', '2026-12-26', 'seed', 284),
       o.effective_from, o.effective_to, 'https://egazette.gov.in/WriteReadData/2025/262125.pdf', 'active', 'seed'
  from public.tax_rates o
 where o.area = 'tds_tcs' and o.code = '206C(1G) tour' and o.status = 'active' and md5(o.value::text) = '844a9e68c3bd886d7e37768273a0de09'
   and not exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.effective_from = o.effective_from
                     and x.value ->> 'seed' = '284');
update public.tax_rates o
   set status = 'superseded', value = o.value || '{"verified": false, "superseded_by": "seed-284: the same rule with its rates as numbers"}'::jsonb
 where o.area = 'tds_tcs' and o.code = '206C(1G) tour' and o.status = 'active' and md5(o.value::text) = '844a9e68c3bd886d7e37768273a0de09'
   and exists (select 1 from public.tax_rates x where x.area = o.area and x.code = o.code and x.effective_from = o.effective_from
                 and x.value ->> 'seed' = '284');

-- 4. 393(1) Sl. 6(iii): the entry's letter in column B beside the code (column D's letter, kept as the key)
update public.tax_rates o
   set value = o.value || jsonb_build_object('nature_ref', c.ref,
         'ref_note', 'The code''s letter is column D''s (the rate: (a) 2%, (b) 10%). The entry in column B (the nature of payment) is ' || c.ref || ' (Income-tax Act 2025, s.393(1) Table Sl. 6(iii), Gazette 265620); FinCom''s return pages use column B')
  from (values ('c1058f8865bb2a2a105c948a5cc127a7', '393(1) Sl.6(iii).B(b) technical services'),
               ('e43639255ae8ab233684cf16e3c989c1', '393(1) Sl.6(iii).B(a) professional services')) c(m, ref)
 where o.area = 'tds_tcs' and o.code in ('393(1) Sl.6(iii)(a)', '393(1) Sl.6(iii)(b)') and md5(o.value::text) = c.m;

commit;
