-- EXPERIMENTAL DEFAULT-DENY REVIEW DERIVATIVE. NOT AUTHORIZED FOR PRODUCTION.
-- Alternative to the reviewed restrictive prerequisite, not equivalent to it.
-- Denies all ordinary access today only while the managed configuration stays unchanged.
do $$ begin
 if not coalesce((exists(select 1 from storage.buckets where id='af-client-assets' and name='af-client-assets' and not public)
 and (select count(*)=2 from pg_catalog.pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass) and relrowsecurity)
 and (select count(*)=2 from pg_catalog.pg_roles where rolname in ('anon','authenticated'))
 and not exists(select 1 from pg_catalog.pg_roles u cross join pg_catalog.pg_roles privileged
  where u.rolname in ('anon','authenticated') and (privileged.rolsuper or privileged.rolbypassrls or privileged.oid in
   (select relowner from pg_catalog.pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass)))
   and (pg_catalog.pg_has_role(u.oid,privileged.oid,'USAGE') or pg_catalog.pg_has_role(u.oid,privileged.oid,'SET')))
 and not exists(select 1 from pg_catalog.pg_roles u where u.rolname in ('anon','authenticated') and
  (pg_catalog.has_schema_privilege(u.oid,'storage','CREATE') or
   pg_catalog.has_table_privilege(u.oid,'storage.objects','TRUNCATE') or pg_catalog.has_table_privilege(u.oid,'storage.buckets','TRUNCATE')))),false) or not (not exists(select 1 from pg_catalog.pg_policies where schemaname='storage')) then
  raise exception 'AF storage review: unsafe or nonempty policy configuration';
 end if;
end $$;
-- Run after all preceding migrations, in staging first, with workers paused.
-- Explicit mapping for existing legacy rows. Never infer ownership from fuzzy names.
create table if not exists public.af_legacy_client_map(
 legacy_name text primary key,
 client_id uuid not null references public.af_clients(id)
);
alter table public.af_legacy_client_map enable row level security;
revoke all on public.af_legacy_client_map from public,anon,authenticated;
grant select,insert,update on public.af_legacy_client_map to service_role;
insert into public.af_legacy_client_map values('AskFrankie','00000000-0000-4000-8000-000000000000') on conflict do nothing;
-- Inspect names; manually insert approved mappings for every other legacy name before running transaction below.
-- No data is deleted or reassigned on missing mappings.
begin;
do $$
declare t text; missing bigint;
begin
 foreach t in array array['af_os_jobs','af_os_ledger','af_os_metrics','af_campaign_versions','af_social_work','af_social_leads','af_social_events'] loop
 execute format('alter table public.%I add column if not exists client_id uuid references public.af_clients(id)',t);
 execute format('update public.%I a set client_id=m.client_id from public.af_legacy_client_map m where a.client_id is null and a.client=m.legacy_name',t);
 execute format('select count(*) from public.%I where client_id is null',t) into missing;
 if missing>0 then raise exception 'Unmapped client records in %: %. Supply approved mapping.',t,missing; end if;
 execute format('alter table public.%I alter column client_id set not null',t);
 execute format('create index if not exists %I on public.%I(client_id)',t||'_tenant_idx',t);
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
 end loop;
end $$;
-- Replace legacy identity keys with tenant keys. Fail rather than merge collisions.
alter table public.af_campaign_versions drop constraint if exists af_campaign_versions_pkey;
alter table public.af_campaign_versions add primary key(client_id,campaign);
alter table public.af_os_metrics drop constraint if exists af_os_metrics_client_day_channel_key;
create unique index if not exists af_os_metrics_tenant_day_channel on public.af_os_metrics(client_id,day,channel);
alter table public.af_social_events drop constraint if exists af_social_events_client_channel_source_ref_event_key;
create unique index if not exists af_social_events_tenant_source on public.af_social_events(client_id,channel,source_ref,event);
alter table public.af_os_jobs add column if not exists profile_version int;
-- Historical jobs retain unknown profile provenance; never assign an invented version.
do $$ begin
 if not exists(select 1 from pg_constraint where conname='af_os_jobs_profile_fk' and conrelid='public.af_os_jobs'::regclass) then
 alter table public.af_os_jobs add constraint af_os_jobs_profile_fk foreign key(client_id,profile_version) references public.af_director_profiles(client_id,version);
 end if;
end $$;
-- Old function may no longer be used, even by service_role.
revoke execute on function public.af_campaign_register(text,text,jsonb) from service_role;
create or replace function public.af_campaign_register_v2(p_client uuid,p_campaign text,p_brief jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 insert into public.af_campaign_versions(client_id,client,campaign,brief)
 select id,name,p_campaign,p_brief from public.af_clients where id=p_client and status='active'
 on conflict(client_id,campaign) do nothing;
 return exists(select 1 from public.af_campaign_versions where client_id=p_client and campaign=p_campaign and brief=p_brief);
end $$;
revoke execute on function public.af_campaign_register_v2(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.af_campaign_register_v2(uuid,text,jsonb) to service_role;
-- Do not run external publication before independent QA and verified backup are implemented.
revoke execute on function public.af_social_claim() from service_role;
-- Inventory existing external asset references without claiming bytes have been copied.
create table if not exists public.af_asset_import_inventory(
 client_id uuid not null references public.af_clients(id),
 source_work_id uuid not null references public.af_social_work(id),
 source_url text not null,
 state text not null default 'pending' check(state in ('pending','imported','unavailable')),
 primary key(client_id,source_work_id)
);
alter table public.af_asset_import_inventory enable row level security;
revoke all on public.af_asset_import_inventory from public,anon,authenticated;
grant select,insert,update on public.af_asset_import_inventory to service_role;
insert into public.af_asset_import_inventory(client_id,source_work_id,source_url)
 select client_id,id,payload->>'media_url' from public.af_social_work where coalesce(payload->>'media_url','')<>'' on conflict do nothing;
-- Private asset storage. Object names are derived from tenant and asset UUID, never supplied by browser.
do $$ begin
 if not coalesce((exists(select 1 from storage.buckets where id='af-client-assets' and name='af-client-assets' and not public)
 and (select count(*)=2 from pg_catalog.pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass) and relrowsecurity)
 and (select count(*)=2 from pg_catalog.pg_roles where rolname in ('anon','authenticated'))
 and not exists(select 1 from pg_catalog.pg_roles u cross join pg_catalog.pg_roles privileged
  where u.rolname in ('anon','authenticated') and (privileged.rolsuper or privileged.rolbypassrls or privileged.oid in
   (select relowner from pg_catalog.pg_class where oid in ('storage.objects'::regclass,'storage.buckets'::regclass)))
   and (pg_catalog.pg_has_role(u.oid,privileged.oid,'USAGE') or pg_catalog.pg_has_role(u.oid,privileged.oid,'SET')))
 and not exists(select 1 from pg_catalog.pg_roles u where u.rolname in ('anon','authenticated') and
  (pg_catalog.has_schema_privilege(u.oid,'storage','CREATE') or
   pg_catalog.has_table_privilege(u.oid,'storage.objects','TRUNCATE') or pg_catalog.has_table_privilege(u.oid,'storage.buckets','TRUNCATE')))),false) or not (not exists(select 1 from pg_catalog.pg_policies where schemaname='storage')) then
  raise exception 'AF storage review: unsafe or nonempty policy configuration';
 end if;
end $$;
create table if not exists public.af_client_assets(
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.af_clients(id),
 filename text not null,
 mime text not null,
 byte_length bigint not null check(byte_length>0),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 object_path text not null unique,
 state text not null default 'pending' check(state in ('pending','stored','failed')),
 created_at timestamptz not null default now(),
 check(object_path=client_id::text||'/'||id::text)
);
alter table public.af_client_assets enable row level security;
revoke all on public.af_client_assets from public,anon,authenticated;
grant select,insert,update on public.af_client_assets to service_role;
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
commit;
