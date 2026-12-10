-- Corporate controls and client governance foundation. Apply after client-reports.sql.
begin;
create table if not exists public.af_corporate_control(
 id boolean primary key default true check(id),
 ai_paused boolean not null default false,
 reason text not null default '',
 updated_at timestamptz not null default now()
);
insert into public.af_corporate_control(id) values(true) on conflict do nothing;
create table if not exists public.af_client_governance(
 client_id uuid primary key references public.af_clients(id),
 lifecycle text not null default 'discovery' check(lifecycle in ('qualification','discovery','onboarding','pilot','active','renewal','offboarding','closed')),
 ai_paused boolean not null default false,
 daily_ai_calls integer not null default 3 check(daily_ai_calls between 0 and 30),
 monthly_budget_eur numeric(12,2) not null default 0 check(monthly_budget_eur>=0),
 founder_hour_eur numeric(10,2) not null default 30 check(founder_hour_eur>=0),
 updated_at timestamptz not null default now()
);
insert into public.af_client_governance(client_id,lifecycle) select id,case when client_no=0 then 'pilot' else 'discovery' end from public.af_clients on conflict do nothing;
create table if not exists public.af_client_daily_calls(
 client_id uuid not null references public.af_clients(id), day date not null, calls integer not null check(calls>=0), primary key(client_id,day)
);
create table if not exists public.af_governance_events(
 id uuid primary key default gen_random_uuid(),client_id uuid references public.af_clients(id), kind text not null, evidence jsonb not null check(jsonb_typeof(evidence)='object'),created_at timestamptz not null default now()
);
create table if not exists public.af_client_operating_records(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 category text not null check(category in ('commercial_intelligence','business_development','client_success','finance','security','compliance','resources','experiment','reputation','innovation','audit','agent_evaluation','continuity','onboarding','offboarding','portal','staffing','handover')),
 title text not null check(length(title) between 1 and 200),
 evidence jsonb not null check(jsonb_typeof(evidence)='object'),
 created_at timestamptz not null default now()
);
create index if not exists af_operating_records_client on public.af_client_operating_records(client_id,created_at desc,id);
do $$ declare t text; begin
 foreach t in array array['af_corporate_control','af_client_governance','af_client_daily_calls','af_governance_events','af_client_operating_records'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
grant select,insert,update on public.af_corporate_control,public.af_client_governance,public.af_client_daily_calls to service_role;
grant select,insert on public.af_governance_events,public.af_client_operating_records to service_role;
create or replace function public.af_governance_onboard() returns trigger language plpgsql security invoker set search_path=public as $$
begin insert into public.af_client_governance(client_id) values(new.id) on conflict do nothing;return new;end $$;
revoke execute on function public.af_governance_onboard() from public,anon,authenticated;
grant execute on function public.af_governance_onboard() to service_role;
drop trigger if exists af_governance_onboard on public.af_clients;
create trigger af_governance_onboard after insert on public.af_clients for each row execute function public.af_governance_onboard();
create or replace function public.af_governance_audit() returns trigger language plpgsql security invoker set search_path=public as $$
declare j jsonb:=to_jsonb(new);
begin
 if tg_op='UPDATE' and to_jsonb(old)=j then return new;end if;
 if tg_op='UPDATE' and (to_jsonb(old)->>'client_id') is distinct from (j->>'client_id') then raise exception 'Client reassignment refused';end if;
 insert into public.af_governance_events(client_id,kind,evidence) values((j->>'client_id')::uuid,tg_table_name||':'||lower(tg_op),jsonb_build_object('record',j));
 return new;
end $$;
revoke execute on function public.af_governance_audit() from public,anon,authenticated;
grant execute on function public.af_governance_audit() to service_role;
do $$ declare t text;begin
 foreach t in array array['af_corporate_control','af_client_governance','af_client_operating_records'] loop
 execute format('drop trigger if exists af_governance_audit on public.%I',t);
 execute format('create trigger af_governance_audit after insert or update on public.%I for each row execute function public.af_governance_audit()',t);
 end loop;
end $$;
-- Atomic count reservation across corporate + tenant ceilings. This is NOT a monetary budget.
create or replace function public.af_reserve_client_call(p_client uuid,p_global_limit integer)
returns boolean language plpgsql security invoker set search_path=public as $$
declare g public.af_client_governance%rowtype; d date:=(now() at time zone 'UTC')::date; n integer;
begin
 if p_global_limit is null or p_global_limit<1 or p_global_limit>30 then return false;end if;
 -- Lock corporate first, then client consistently; serializes admission and pause updates.
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return false;end if;
 select * into g from public.af_client_governance where client_id=p_client for update;
 if not found or g.ai_paused or g.lifecycle in ('offboarding','closed') or g.daily_ai_calls=0 then return false;end if;
 if not exists(select 1 from public.af_clients where id=p_client and status='active') then return false;end if;
 if coalesce((select calls from public.af_client_daily_calls where client_id=p_client and day=d),0)>=g.daily_ai_calls then return false;end if;
 if not public.af_os_reserve_call(p_global_limit) then return false;end if;
 insert into public.af_client_daily_calls(client_id,day,calls) values(p_client,d,1) on conflict(client_id,day) do update set calls=af_client_daily_calls.calls+1;
 return true;
end $$;
revoke execute on function public.af_reserve_client_call(uuid,integer) from public,anon,authenticated;
grant execute on function public.af_reserve_client_call(uuid,integer) to service_role;
commit;
