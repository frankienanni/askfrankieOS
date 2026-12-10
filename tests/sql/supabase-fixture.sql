-- Test-only PostgreSQL fixture for Supabase roles and Storage schema.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema storage;
create table storage.buckets(id text primary key,name text not null,public boolean not null default false);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated,service_role;
grant select,insert,update,delete on storage.objects to anon,authenticated,service_role;
create policy intentionally_broad_fixture on storage.objects for all to authenticated using(true) with check(true);

-- Auth user identities only; real Supabase authentication is tested separately in staging.
create schema auth;
create table auth.users(id uuid primary key);

create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));

-- Hosted Auth already grants this usage to the server role.
grant usage on schema auth to service_role;
