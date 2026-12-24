-- migration-276-ml-tax-rates.sql (24-Dec-2026, branch next-ml-tax). Written, NOT run: the owner reads it and runs it
-- after his own review (staging first, after 249 and 271).
-- Why (the owner, 24-Dec-2026: "it should be implemented as well in our system rather than just showing up only"): the
-- nightly learning job (server/ml-nightly/train.py, role ml_worker) uses the government's rates in tax_rates: the GST slabs
-- in force, GST rate labels against the law left out, a client's GST rate overruled where the law gives one answer, and
-- the law's answer for a client with too few examples. 271 lets only signed-in users and service_role read tax_rates.
-- What 276 does (add-only; nothing existing is changed): ml_worker may read tax_rates, and only its verified, active rules
-- (an RLS policy of its own; it writes nothing). Without 276 the job reads nothing there and runs as before.
-- Safe twice; lock_timeout 5 s. Without tax_rates (271 not run) or ml_worker (249 not run): a notice, nothing changed.
begin;
set local lock_timeout = '5s';

do $m276$
begin
  if to_regclass('public.tax_rates') is null or not exists (select 1 from pg_roles where rolname = 'ml_worker') then
    raise notice 'migration 276: tax_rates (271) or the role ml_worker (249) is not here: nothing changed';
    return;
  end if;
  execute 'grant select on public.tax_rates to ml_worker';
  execute 'drop policy if exists tax_rates_ml_worker on public.tax_rates';
  execute $p$create policy tax_rates_ml_worker on public.tax_rates for select to ml_worker
            using (status = 'active' and value ->> 'verified' = 'true')$p$;
end $m276$;

commit;
