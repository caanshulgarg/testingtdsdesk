-- migration-275-it-probe-candidates.sql (23-Dec-2026, branch next-tax-watch). Written, NOT run: the owner runs it.
-- Needs 271 and 274. Why: the Income Tax Department's new list pages (www.incometaxindia.gov.in/notifications and
-- /circulars, as fetched from Mumbai through the probe, 23-Dec-2026) hold no list: it is drawn in the browser by the
-- site's own client extension <etds-circular-notification structureid="36050" structurekey="NOTIFICATION_KEY" |
-- "CIRCULAR_KEY">, script /o/etds-circular-notification/assets/index-BCGeMqAH.js, on the Liferay site 20117. That script
-- holds the address it reads the list from; it cannot be fetched from the sandbox (403), and the probe reads only stored
-- sources. So three addresses are stored, switched OFF, only to be probed ({"probe": <id>}); none is ever read by a run:
--   1. the script itself (to find the call it makes);
--   2. Liferay's standard list of a structure's contents (a guess at that call);
--   3. the same through the site (another guess).
-- Once the real call is known, the two Income Tax sources get their reader and these rows are deleted by a later migration.
-- Data only, by name; safe twice.
begin;
set local lock_timeout = '10s';

insert into public.tax_sources (name, area, kind, list_url, active) values
  ('probe only: Income Tax list script', 'income_tax', 'notification',
   'https://www.incometaxindia.gov.in/o/etds-circular-notification/assets/index-BCGeMqAH.js', false),
  ('probe only: Income Tax structure 36050 contents', 'income_tax', 'notification',
   'https://www.incometaxindia.gov.in/o/headless-delivery/v1.0/content-structures/36050/structured-contents?pageSize=20&sort=datePublished:desc', false),
  ('probe only: Income Tax site 20117 structure 36050', 'income_tax', 'notification',
   'https://www.incometaxindia.gov.in/o/headless-delivery/v1.0/sites/20117/structured-contents?filter=contentStructureId%20eq%2036050&pageSize=20&sort=datePublished:desc', false)
on conflict (name) do nothing;

commit;
