begin;
-- Staff authority is deliberately separate from customer membership and founder access.
create table public.af_staff_members(
 user_id uuid primary key references auth.users(id),role text not null check(role in ('quality_reviewer','account_manager','finance_reviewer','operations_manager')),
 enabled boolean not null default false,authority_ref text not null check(length(authority_ref) between 1 and 500)
);
create table public.af_staff_clients(
 user_id uuid not null references public.af_staff_members(user_id),client_id uuid not null references public.af_clients(id),primary key(user_id,client_id)
);
create table public.af_release_revisions(
 id uuid primary key default gen_random_uuid(),client_id uuid not null,job_id uuid not null,
 digest text not null check(digest ~ '^[0-9a-f]{64}$'),output text not null,created_at timestamptz not null default now(),
 unique(client_id,id),unique(client_id,job_id,digest),foreign key(client_id,job_id) references public.af_os_jobs(client_id,id)
);
create table public.af_release_reviews(
 client_id uuid not null,revision_id uuid not null,reviewer uuid not null references public.af_staff_members(user_id),
 decision text not null check(decision in ('pass','fail')),checks jsonb not null check(jsonb_typeof(checks)='object'),
 evidence text not null check(length(evidence) between 1 and 4000),created_at timestamptz not null default now(),
 primary key(client_id,revision_id,reviewer),foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id)
);
create table public.af_release_archives(
 client_id uuid not null,revision_id uuid not null,receipt_ref text not null,readback_digest text not null check(readback_digest ~ '^[0-9a-f]{64}$'),
 created_at timestamptz not null default now(),primary key(client_id,revision_id),foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id)
);
create table public.af_release_approvals(
 client_id uuid not null,revision_id uuid not null,approval_ref text not null check(length(approval_ref) between 1 and 500),
 created_at timestamptz not null default now(),primary key(client_id,revision_id),foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id)
);
do $$ declare t text;begin
 foreach t in array array['af_staff_members','af_staff_clients','af_release_revisions','af_release_reviews','af_release_archives','af_release_approvals'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update(enabled,role,authority_ref) on public.af_staff_members to service_role;
grant delete on public.af_staff_clients to service_role;
-- Archive rows intentionally have no public or browser write endpoint; trusted readback integration required.
create or replace function public.af_release_ready(p_client uuid,p_revision uuid) returns boolean language sql stable security invoker set search_path=public as $$
 select exists(select 1 from public.af_release_revisions r join public.af_os_jobs j on j.client_id=r.client_id and j.id=r.job_id
 where r.client_id=p_client and r.id=p_revision and j.status='approved' and j.output=r.output
 and j.profile_version=(select max(version) from public.af_director_profiles where client_id=p_client)
 and public.af_service_entitled(p_client,j.role)
 and exists(select 1 from public.af_release_approvals a where a.client_id=p_client and a.revision_id=r.id)
 and exists(select 1 from public.af_release_archives a where a.client_id=p_client and a.revision_id=r.id and a.readback_digest=r.digest)
 and exists(select 1 from public.af_release_reviews q join public.af_staff_members m on m.user_id=q.reviewer join public.af_staff_clients s on s.user_id=m.user_id and s.client_id=p_client
 where q.client_id=p_client and q.revision_id=r.id and q.decision='pass' and m.enabled and m.role='quality_reviewer' and q.checks @> '{"evidence":true,"accuracy":true,"brand":true,"humanisation":true,"rights":true,"privacy":true,"platform_fit":true,"accessibility":true,"scope":true,"measurement":true}'::jsonb)
 and not exists(select 1 from public.af_release_reviews q where q.client_id=p_client and q.revision_id=r.id and q.decision='fail'));
$$;
revoke execute on function public.af_release_ready(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_release_ready(uuid,uuid) to service_role;
commit;
