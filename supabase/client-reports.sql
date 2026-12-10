-- Run after tenant-isolation.sql. Append-only evidence snapshots, not hidden model reasoning.
begin;
create table if not exists public.af_client_reports(
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.af_clients(id),
 source_table text not null check(source_table in ('af_director_turns','af_os_jobs','af_client_tasks','af_client_assets','af_campaign_versions','af_social_work')),
 source_key text not null,
 event_type text not null,
 profile_version int,
 recorded_at timestamptz not null default clock_timestamp(),
 evidence jsonb not null check(jsonb_typeof(evidence)='object'),
 foreign key(client_id,profile_version) references public.af_director_profiles(client_id,version)
);
create index if not exists af_client_reports_timeline on public.af_client_reports(client_id,recorded_at desc,id);
alter table public.af_client_reports enable row level security;
revoke all on public.af_client_reports from public,anon,authenticated,service_role;
grant select,insert on public.af_client_reports to service_role;
-- Logical archive registration. Drive IDs must be provisioned and verified separately.
create table if not exists public.af_report_archives(
 client_id uuid primary key references public.af_clients(id),
 drive_folder_id text unique,
 created_at timestamptz not null default now(),
 check(drive_folder_id is null or length(drive_folder_id) between 10 and 200)
);
alter table public.af_report_archives enable row level security;
revoke all on public.af_report_archives from public,anon,authenticated,service_role;
grant select,insert,update on public.af_report_archives to service_role;
insert into public.af_report_archives(client_id) select id from public.af_clients on conflict do nothing;
create or replace function public.af_report_archive_onboard() returns trigger
 language plpgsql security invoker set search_path=public as $$
begin
 insert into public.af_report_archives(client_id) values(new.id) on conflict do nothing;
 return new;
end $$;
revoke execute on function public.af_report_archive_onboard() from public,anon,authenticated;
grant execute on function public.af_report_archive_onboard() to service_role;
drop trigger if exists af_report_archive_onboard on public.af_clients;
create trigger af_report_archive_onboard after insert on public.af_clients for each row execute function public.af_report_archive_onboard();
create or replace function public.af_capture_report_event() returns trigger
 language plpgsql security invoker set search_path=public as $$
declare j jsonb:=to_jsonb(new); prev jsonb; cid uuid; ver int; sk text; ev text; safe jsonb; approved jsonb;
begin
 cid:=(j->>'client_id')::uuid;
 if cid is null then raise exception 'Missing report client'; end if;
 if tg_op='UPDATE' then
   prev:=to_jsonb(old);
   if (prev->>'client_id') is distinct from (j->>'client_id') then raise exception 'Client reassignment refused'; end if;
   if j=prev then return new; end if;
 end if;
 ver:=(j->>'profile_version')::int;
 if ver is not null then
   select profile into approved from public.af_director_profiles where client_id=cid and version=ver;
 end if;
 sk:=coalesce(j->>'id',j->>'campaign');
 if sk is null then raise exception 'Missing report source key'; end if;
 ev:=lower(tg_op)||':'||coalesce(j->>'status',j->>'state','recorded');
 -- Capture relevant evidence; do not copy credentials, arbitrary provider payloads or customer contact data.
 safe:=case tg_table_name
 when 'af_director_turns' then j
 when 'af_os_jobs' then j
 when 'af_client_tasks' then j
 when 'af_campaign_versions' then j
 when 'af_client_assets' then j
 when 'af_social_work' then jsonb_build_object('id',j->'id','client_id',j->'client_id','kind',j->'kind','state',j->'state','scheduled_at',j->'scheduled_at','approved_at',j->'approved_at','channel',j->'payload'->'channel','campaign',j->'payload'->'campaign','format',j->'payload'->'format','caption',j->'payload'->'caption','media_id',j->'result'->'media_id','error',j->'error')
 else '{}'::jsonb end;
 insert into public.af_client_reports(client_id,source_table,source_key,event_type,profile_version,evidence)
 values(cid,tg_table_name,sk,ev,ver,jsonb_build_object('record',safe,'approved_profile',approved,'previous_status',coalesce(prev->>'status',prev->>'state'),'record_type','observed_database_event','external_execution_verified',false));
 return new;
end $$;
revoke execute on function public.af_capture_report_event() from public,anon,authenticated;
grant execute on function public.af_capture_report_event() to service_role;
do $$
declare t text;
begin
 foreach t in array array['af_director_turns','af_os_jobs','af_client_tasks','af_client_assets','af_campaign_versions','af_social_work'] loop
 execute format('drop trigger if exists af_capture_report_event on public.%I',t);
 execute format('create trigger af_capture_report_event after insert or update on public.%I for each row execute function public.af_capture_report_event()',t);
 end loop;
end $$;
commit;
