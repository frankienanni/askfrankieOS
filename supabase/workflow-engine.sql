-- Development-only workflow automation. All outputs are drafts, no publishing or spending on ads.
begin;
create table public.af_workflows(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),profile_version integer not null,
 objective text not null check(length(objective) between 1 and 1500),source_turn_id uuid,
 state text not null default 'active' check(state in ('active','paused','cancelled')),
 created_at timestamptz not null default now(),unique(client_id,id),
 foreign key(client_id,profile_version) references public.af_director_profiles(client_id,version),
 foreign key(client_id,source_turn_id) references public.af_director_turns(client_id,id)
);
create table public.af_workflow_steps(
 client_id uuid not null,workflow_id uuid not null,job_id uuid not null,position int not null check(position between 1 and 8),
 primary key(client_id,workflow_id,position),unique(client_id,job_id),
 foreign key(client_id,workflow_id) references public.af_workflows(client_id,id),
 foreign key(client_id,job_id) references public.af_os_jobs(client_id,id)
);
create table public.af_workflow_dependencies(
 client_id uuid not null,workflow_id uuid not null,position int not null,requires_position int not null,
 primary key(client_id,workflow_id,position,requires_position),check(requires_position<position),
 foreign key(client_id,workflow_id,position) references public.af_workflow_steps(client_id,workflow_id,position),
 foreign key(client_id,workflow_id,requires_position) references public.af_workflow_steps(client_id,workflow_id,position)
);
create table public.af_workflow_reservations(
 client_id uuid not null,job_id uuid not null,month date not null,ceiling_eur numeric(12,4) not null check(ceiling_eur>0),
 created_at timestamptz not null default now(),primary key(client_id,job_id),
 foreign key(client_id,job_id) references public.af_workflow_steps(client_id,job_id)
);
do $$ declare t text;begin
 foreach t in array array['af_workflows','af_workflow_steps','af_workflow_dependencies','af_workflow_reservations'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update(state) on public.af_workflows to service_role;
create trigger af_governance_audit after insert or update on public.af_workflows for each row execute function public.af_governance_audit();
create or replace function public.af_workflow_create(p_client uuid,p_version int,p_objective text,p_source uuid,p_steps jsonb) returns uuid language plpgsql security invoker set search_path=public as $$
declare wid uuid; jid uuid; step jsonb; pos int:=0; cname text; role_name text; dep int; deps jsonb;
begin
 select name into cname from public.af_clients where id=p_client and status='active' for update;
 if not found or p_version is distinct from (select max(version) from public.af_director_profiles where client_id=p_client) then raise exception 'Client or strategy unavailable';end if;
 if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) not between 1 and 7 then raise exception 'Invalid workflow';end if;
 if p_source is not null and not exists(select 1 from public.af_director_turns where client_id=p_client and id=p_source and state='completed' and profile_version=p_version) then raise exception 'Source unavailable';end if;
 insert into public.af_workflows(client_id,profile_version,objective,source_turn_id) values(p_client,p_version,p_objective,p_source) returning id into wid;
 for step in select value from jsonb_array_elements(p_steps||jsonb_build_array(jsonb_build_object('role','quality','brief','Independently audit all prior drafts, evidence, humanisation, scope and risks. Flag unresolved issues; never authorise external release.'))) loop
 role_name:=step->>'role';pos:=pos+1;
 if role_name not in ('operations','marketing','creative','social','sales','developer','finance','analytics','audience','advertising','quality') or role_name is null or length(coalesce(step->>'brief','')) not between 1 and 4000 or not public.af_service_entitled(p_client,role_name) or not exists(select 1 from public.af_client_agents where client_id=p_client and role=role_name and enabled) then raise exception 'Specialist unavailable';end if;
 insert into public.af_os_jobs(client_id,client,profile_version,role,brief) values(p_client,cname,p_version,role_name,jsonb_build_object('schema','af-workflow-v1','workflow_id',wid,'objective',p_objective,'brief',step->>'brief','draft_only',true)::text) returning id into jid;
 insert into public.af_workflow_steps(client_id,workflow_id,job_id,position) values(p_client,wid,jid,pos);
 if role_name='quality' and pos=jsonb_array_length(p_steps)+1 then
  insert into public.af_workflow_dependencies select p_client,wid,pos,n from generate_series(1,pos-1) n;
 else
  deps:=coalesce(step->'depends_on',case when pos=1 then '[]'::jsonb else jsonb_build_array(pos-1) end);
  if jsonb_typeof(deps) is distinct from 'array' or jsonb_array_length(deps)>7 then raise exception 'Invalid dependencies';end if;
  for dep in select value::text::int from jsonb_array_elements(deps) loop
   if dep<1 or dep>=pos then raise exception 'Dependency must precede step';end if;
   insert into public.af_workflow_dependencies values(p_client,wid,pos,dep);
  end loop;
 end if;
 end loop;
 return wid;
end $$;
-- One pending step at a time; preceding draft outputs are untrusted context, not approval.
create or replace function public.af_workflow_context(p_client uuid,p_job uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select case when not exists(select 1 from public.af_workflow_steps where client_id=p_client and job_id=p_job) then null
 else (select jsonb_build_object('workflow_id',w.id,'objective',w.objective,'ready',w.state='active' and w.profile_version=(select max(version) from public.af_director_profiles where client_id=p_client) and not exists(select 1 from public.af_workflow_dependencies d join public.af_workflow_steps prior on prior.client_id=d.client_id and prior.workflow_id=d.workflow_id and prior.position=d.requires_position join public.af_os_jobs j on j.client_id=prior.client_id and j.id=prior.job_id where d.client_id=p_client and d.workflow_id=w.id and d.position=s.position and (j.status not in ('review','approved') or j.output is null)), 'prior_drafts',coalesce((select jsonb_agg(jsonb_build_object('position',prior.position,'role',j.role,'status',j.status,'output',left(j.output,12000)) order by prior.position) from public.af_workflow_dependencies d join public.af_workflow_steps prior on prior.client_id=d.client_id and prior.workflow_id=d.workflow_id and prior.position=d.requires_position join public.af_os_jobs j on j.client_id=prior.client_id and j.id=prior.job_id where d.client_id=p_client and d.workflow_id=w.id and d.position=s.position),'[]'::jsonb)) from public.af_workflow_steps s join public.af_workflows w on w.client_id=s.client_id and w.id=s.workflow_id where s.client_id=p_client and s.job_id=p_job) end;
$$;
-- Reservation is a conservative configured EUR estimate, NOT provider billing proof.
create or replace function public.af_workflow_claim(p_ceiling numeric,p_global_limit int) returns jsonb language plpgsql security invoker set search_path=public as $$
declare chosen record; j public.af_os_jobs%rowtype; m date:=date_trunc('month',now() at time zone 'UTC')::date; cap numeric; ctx jsonb;
begin
 if p_ceiling is null or p_ceiling<=0 or p_ceiling>100 then return null;end if;
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return null;end if;
 for chosen in select s.client_id,s.job_id from public.af_workflow_steps s join public.af_os_jobs x on x.id=s.job_id and x.client_id=s.client_id join public.af_workflows w on w.id=s.workflow_id and w.client_id=s.client_id where x.status='pending' and w.state='active' order by w.created_at,s.position limit 50 loop
 perform 1 from public.af_clients where id=chosen.client_id for update;
 select * into j from public.af_os_jobs where id=chosen.job_id and client_id=chosen.client_id and status='pending' for update;
 if not found then continue;end if;
 ctx:=public.af_workflow_context(j.client_id,j.id);
 if ctx->>'ready' is distinct from 'true' or not exists(select 1 from public.af_client_agents where client_id=j.client_id and role=j.role and enabled) then continue;end if;
 select monthly_budget_eur into cap from public.af_client_governance where client_id=j.client_id for update;
 if cap is null or cap<=0 or coalesce((select sum(ceiling_eur) from public.af_workflow_reservations where client_id=j.client_id and month=m),0)+p_ceiling>cap then continue;end if;
 if not public.af_reserve_entitled_call(j.client_id,j.role,p_global_limit) then continue;end if;
 insert into public.af_workflow_reservations(client_id,job_id,month,ceiling_eur) values(j.client_id,j.id,m,p_ceiling);
 update public.af_os_jobs set status='running',updated_at=now() where id=j.id and client_id=j.client_id and status='pending' returning * into j;
 return jsonb_build_object('job',to_jsonb(j),'context',ctx);
 end loop;
 return null;
end $$;
revoke execute on function public.af_workflow_create(uuid,int,text,uuid,jsonb),public.af_workflow_context(uuid,uuid),public.af_workflow_claim(numeric,int) from public,anon,authenticated;
grant execute on function public.af_workflow_create(uuid,int,text,uuid,jsonb),public.af_workflow_context(uuid,uuid),public.af_workflow_claim(numeric,int) to service_role;
commit;
