-- migration-277-gst-version-filed-keys (24-Dec-2026, next-tax-use2). Written, NOT run: the owner reads it and runs it
-- after his own review. Runs after 159.
-- Why: the GSTR-3B engine (server/_shared/gst3b.js, Books.gstFiledOn / filedLock, as GSTLock.filed in src/js/47) now reads
-- b.portalFiled (the portal's return status list) and b.filed3b (a 3B brought back from the portal) to know a month whose
-- GST return is filed: such a month's GST rates never follow a later change of the government's rules. The version a
-- cloud 3B is kept by (gst_calc_version, 153 then 159) did not count those items, so a return marked filed after the cloud
-- worked a month out left the cloud's 3B looking current. Now it counts them too, as gst3bprint.js's GST3B_KEYS do.
-- What it does: create or replace public.gst_calc_version(uuid, text) from 159's text (checked first: md5 of its body, or
-- this migration's comment), the one change 'filed3b' and 'portalFiled' in its list of keys; the same grants (service role
-- only; SECURITY DEFINER, search_path public, pg_temp, as before). Add-only: no table, no row, no other function touched.
-- One transaction, lock_timeout 10 s; safe to run twice. A client with either item moves to a new version (its months are
-- worked out again); the others keep theirs.
begin;
set local lock_timeout = '10s';

do $guard$ begin
  if to_regprocedure('public.gst_calc_version(uuid, text)') is null then
    raise exception 'migration 277: gst_calc_version(uuid, text) is missing (migration 153); nothing changed';
  end if;
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.gst_calc_version(uuid, text)')
                  and (md5(p.prosrc) = '799698af7ef40cc1d9530a42502ab251' or coalesce(obj_description(p.oid, 'pg_proc'), '') like '%(migration 277)')) then
    raise exception 'migration 277: gst_calc_version is not the text 159 left; nothing changed';
  end if;
end $guard$;

create or replace function public.gst_calc_version(p_book uuid, p_client text)
returns text language sql stable security definer set search_path to 'public', 'pg_temp' as $function$
  with g as (select unnest(gst_calc_gstins(p_book, p_client)) as gstin)
  select md5(concat_ws('|', 'gst-3b',
           tally_calc_version(b.book_id),
           (select concat_ws(':', count(*), max(i.seq), max(i.updated_at), count(*) filter (where i.deleted))
              from client_book_items i where i.firm_id = b.firm_id and i.client_id = p_client
               and i.key = any (array['advFix', 'amendFix', 'assets', 'filed', 'filed1a', 'filed3b', 'gone', 'groups', 'gst3b', 'gstAato', 'gstApi', 'gstCashLedger', 'gstContacts', 'gstFiled', 'gstOpen', 'gstPosFix', 'gstRegs', 'gstSet', 'gstVault', 'gstins', 'itcBasis', 'itcDec', 'itcTrack', 'ledCheck', 'ledInfo', 'ledInfoAt', 'map', 'outRej', 'pans', 'portalFiled', 'reco2b', 'rev', 'rule37On', 'states', 'twoBs', 'under']::text[])),
           (select concat_ws(':', count(*), max(c.updated_at), md5(coalesce(max(c.data::text), '')), bool_or(c.deleted))
              from clients c where c.firm_id = b.firm_id and c.id = p_client),
           (select concat_ws(':', count(*), max(r.updated_at))
              from records r where r.firm_id = b.firm_id and r.client_id = p_client and r.kind = 'sales' and r.deleted is not true),
           (select concat_ws(':', count(*), max(r.id)) from gst_2b_runs r
             where r.firm_id = b.firm_id and r.status = 'done' and r.gstin in (select gstin from g)),
           (select concat_ws(':', count(*), max(d.at), md5(coalesce(string_agg(d.pair_id || '=' || d.decision, ',' order by d.gstin, d.fy, d.pair_id), '')))
              from gst_2b_decisions d where d.firm_id = b.firm_id and d.gstin in (select gstin from g))))
    from tally_books b where b.book_id = p_book and b.client_id = p_client;
$function$;
comment on function public.gst_calc_version(uuid, text) is 'gst calc version, filed3b and portalFiled counted (migration 277)';

revoke all on function public.gst_calc_version(uuid, text) from public, anon, authenticated;
grant execute on function public.gst_calc_version(uuid, text) to service_role;

commit;
