-- Run after client-directors.sql. Separate UUID-scoped task queue; legacy rows are not silently reassigned.
begin;
create table if not exists public.af_client_tasks(
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.af_clients(id),
 profile_version int not null,
 role text not null,
 source_turn_id uuid,
 brief text not null check(length(brief) between 1 and 8000),
 objective text not null check(length(objective) between 1 and 1000),
 due_at timestamptz,
 state text not null default 'pending' check(state in ('pending','running','review','approved_internal','rejected','failed')),
 output text,
 usage jsonb,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(client_id,profile_version) references public.af_director_profiles(client_id,version),
 foreign key(client_id,role) references public.af_client_agents(client_id,role)
);
-- Composite reference prevents linking another client's conversation.
create unique index if not exists af_director_turn_client_id on public.af_director_turns(client_id,id);
do $$ begin
 if not exists(select 1 from pg_constraint where conname='af_client_tasks_source_turn_fk' and conrelid='public.af_client_tasks'::regclass) then
 alter table public.af_client_tasks add constraint af_client_tasks_source_turn_fk foreign key(client_id,source_turn_id) references public.af_director_turns(client_id,id);
 end if;
end $$;
create index if not exists af_client_tasks_by_client on public.af_client_tasks(client_id,created_at desc);
alter table public.af_client_tasks enable row level security;
revoke all on public.af_client_tasks from public,anon,authenticated;
grant select,insert,update on public.af_client_tasks to service_role;
-- Add native team roles without changing existing enabled flags.
create or replace function public.af_client_init_team(p_client uuid)
returns void language sql security invoker set search_path=public as $$
 insert into public.af_client_agents(client_id,role)
 select p_client,role from unnest(array['director','operations','strategy','market_research','marketing','creative','copywriter','media','social','instagram','facebook','tiktok','youtube','linkedin','threads','x','pinterest','advertising','business_development','sales','crm','developer','seo','analytics','finance','quality','compliance','humanisation','backup']) as roles(role)
 on conflict do nothing;
$$;
select public.af_client_init_team(id) from public.af_clients;
-- Serial profile check, team authorization and task creation in a single transaction.
create or replace function public.af_client_task_create(p_client uuid,p_version int,p_role text,p_objective text,p_brief text,p_due timestamptz,p_source uuid)
returns uuid language plpgsql security invoker set search_path=public as $$
declare tid uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then raise exception 'Inactive client'; end if;
 if p_version is distinct from (select max(version) from public.af_director_profiles where client_id=p_client) then raise exception 'Stale client profile'; end if;
 if not exists(select 1 from public.af_client_agents where client_id=p_client and role=p_role and enabled) then raise exception 'Agent unavailable'; end if;
 if p_source is not null and not exists(select 1 from public.af_director_turns where client_id=p_client and id=p_source and state='completed') then raise exception 'Invalid source conversation'; end if;
 insert into public.af_client_tasks(client_id,profile_version,role,objective,brief,due_at,source_turn_id) values(p_client,p_version,p_role,p_objective,p_brief,p_due,p_source) returning id into tid;
 return tid;
end $$;
revoke execute on function public.af_client_task_create(uuid,int,text,text,text,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.af_client_task_create(uuid,int,text,text,text,timestamptz,uuid) to service_role;
commit;
