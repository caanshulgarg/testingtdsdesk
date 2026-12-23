-- migration-274-tax-source-urls: Income Tax Department moved its lists (old .aspx pages redirect to the home page, 23-Dec-2026);
-- EPFO candidate list address. Data only, safe twice.
set local lock_timeout = '10s';
update public.tax_sources set list_url = 'https://www.incometaxindia.gov.in/notifications', last_status = null, last_error = null
 where name = 'Income Tax Department: notifications' and list_url <> 'https://www.incometaxindia.gov.in/notifications';
update public.tax_sources set list_url = 'https://www.incometaxindia.gov.in/circulars', last_status = null, last_error = null
 where name = 'Income Tax Department: circulars' and list_url <> 'https://www.incometaxindia.gov.in/circulars';
update public.tax_sources set list_url = 'https://www.epfo.gov.in/circulars/'
 where name = 'EPFO: circulars (candidate: epfo.gov.in notices)' and list_url <> 'https://www.epfo.gov.in/circulars/';
