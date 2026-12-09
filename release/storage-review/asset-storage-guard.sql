-- REVIEW ONLY. No managed Storage DDL/DML, privilege escalation or new grants on managed schemas.
-- SECURITY INVOKER: existing service_role metadata visibility is required.
create function public.af_asset_storage_mode()
returns text language sql stable security invoker set search_path='' as $$
 select case when not coalesce((exists(select 1 from storage.buckets where id='af-client-assets' and name='af-client-assets' and not public)
 and (select count(*)=2 from pg_catalog.pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass) and relrowsecurity)
 and (select count(*)=2 from pg_catalog.pg_roles where rolname in ('anon','authenticated'))
 and not exists(select 1 from pg_catalog.pg_roles u cross join pg_catalog.pg_roles privileged
  where u.rolname in ('anon','authenticated') and (privileged.rolsuper or privileged.rolbypassrls or privileged.oid in
   (select relowner from pg_catalog.pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass)))
   and (pg_catalog.pg_has_role(u.oid,privileged.oid,'USAGE') or pg_catalog.pg_has_role(u.oid,privileged.oid,'SET')))
 and not exists(select 1 from pg_catalog.pg_roles u where u.rolname in ('anon','authenticated') and
  (pg_catalog.has_schema_privilege(u.oid,'storage','CREATE') or
   pg_catalog.has_table_privilege(u.oid,'storage.objects','TRUNCATE') or pg_catalog.has_table_privilege(u.oid,'storage.buckets','TRUNCATE')))),false) then 'unsafe'
 when (select count(*)=1 from pg_catalog.pg_policies where schemaname='storage')
 and exists(select 1 from pg_catalog.pg_policies where schemaname='storage' and tablename='objects'
 and policyname='af_assets_no_direct_user' and permissive='RESTRICTIVE' and cmd='ALL'
 and cardinality(roles)=2 and roles @> array['anon','authenticated']::name[]
 and qual='(bucket_id <> ''af-client-assets''::text)' and with_check='(bucket_id <> ''af-client-assets''::text)') then 'restrictive'
 when not exists(select 1 from pg_catalog.pg_policies where schemaname='storage') then 'default-deny'
 else 'unsafe' end;
$$;
revoke all on function public.af_asset_storage_mode() from public,anon,authenticated;
grant execute on function public.af_asset_storage_mode() to service_role;
