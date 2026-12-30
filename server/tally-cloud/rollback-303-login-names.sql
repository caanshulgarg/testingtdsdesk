-- rollback of migration 303 (branch bridgeup-build-1230): drops 303's two functions and its table (the names given to
-- logins are lost; the app shows "Windows login <code>" again). Runs only over 303's own texts (md5 of prosrc). One
-- transaction, lock_timeout 3 s, safe twice.
begin;
set local lock_timeout = '3s';
do $guard$
declare g record; src text;
begin
  for g in select * from (values
      ('public.tally_login_names()', '637d3959de4849ca038da23809d3652e'),
      ('public.tally_login_name_set(text,text)', '45427a72d88ca6b807f1aecd6b5e1019')) v(sig, cur) loop
    select p.prosrc into src from pg_proc p where p.oid = to_regprocedure(g.sig);
    if src is not null and md5(src) <> g.cur then raise exception 'rollback 303: % is not 303''s text. Nothing was changed.', g.sig; end if;
  end loop;
end $guard$;
drop function if exists public.tally_login_name_set(text, text);
drop function if exists public.tally_login_names();
drop table if exists public.tally_login_names;
commit;
