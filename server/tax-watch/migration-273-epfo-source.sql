-- migration-273-epfo-source.sql (23-Dec-2026, branch next-tax-watch). Written, NOT run: the owner runs it (staging first).
-- Needs 271 (tax_sources) and the seed (272: the row "EPFO: circulars").
-- Why: from Mumbai, www.epfindia.gov.in/site_en/circulars.php now redirects to www.epfo.gov.in, which answers 404
-- (staging's first run, 23-Dec-2026). The EPFO circulars list is also published as EPFO || Circulars on the NIC host
-- www.epfindia.nic.in/site_en/circulars.php (found by web search; it could not be loaded from the sandbox, so it is not
-- yet checked from Mumbai either). The row is pointed there; one more address is kept as an inactive candidate, so
-- tax-watch's probe ({"probe": <id>}, stored sources only) can show from Mumbai which one lists the circulars:
--   EPFO: circulars (candidate: epfo.gov.in notices)   https://www.epfo.gov.in/notices/   (the new EPFO site posts circulars
--                                                     under /notices/<name>/; the list address itself is a guess)
-- Turn on the one that works (update tax_sources set active = true where name = ...) and switch off the other.
-- Add-only data change: one row updated (only while it still holds the old address), one row added (by name, once).
begin;
set local lock_timeout = '10s';

update public.tax_sources
   set list_url = 'https://www.epfindia.nic.in/site_en/circulars.php', last_error = null, last_status = null
 where name = 'EPFO: circulars' and list_url = 'https://www.epfindia.gov.in/site_en/circulars.php';

insert into public.tax_sources (name, area, kind, list_url, active)
values ('EPFO: circulars (candidate: epfo.gov.in notices)', 'payroll', 'circular', 'https://www.epfo.gov.in/notices/', false)
on conflict (name) do nothing;

commit;
