-- migration-274b-epfo-switch.sql (23-Dec-2026, branch next-tax-watch). Written, NOT run: the owner runs it (staging first).
-- Needs 273 and 274. Why: from Mumbai www.epfindia.nic.in timed out (source 10, "EPFO: circulars"), while
-- www.epfo.gov.in/circulars/ (source 12, "EPFO: circulars (candidate: epfo.gov.in notices)", pointed there by 274) answered
-- with its list of circulars, which tax-watch now reads (WordPress "download-box" items, PDFs on pmvbry-cdn.epfindia.gov.in).
-- So 10 is switched off and 12 on, under a plain name. 12 has never been read, so its first run only notes what is listed.
-- Data only, by name; safe twice.
begin;
set local lock_timeout = '10s';

update public.tax_sources set active = false
 where name = 'EPFO: circulars' and list_url = 'https://www.epfindia.nic.in/site_en/circulars.php' and active;

update public.tax_sources set active = true, name = 'EPFO: circulars (epfo.gov.in)', last_status = null, last_error = null
 where name = 'EPFO: circulars (candidate: epfo.gov.in notices)' and list_url = 'https://www.epfo.gov.in/circulars/';

commit;
