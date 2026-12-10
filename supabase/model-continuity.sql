begin;
-- Evidence-based model routing; estimates are not provider invoices.
create table public.af_model_evaluations(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 model text not null check(length(model) between 1 and 100),role text not null check(length(role) between 1 and 40),
 sample_count int not null check(sample_count between 1 and 100000),passed int not null check(passed between 0 and sample_count),
 max_call_eur numeric(12,4) not null check(max_call_eur>0 and max_call_eur<=100),
 evidence_ref text not null check(length(evidence_ref) between 1 and 500),
 valid_until timestamptz not null,approved boolean not null default false,created_at timestamptz not null default now()
);
create table public.af_model_route_receipts(
 client_id uuid not null,job_id uuid not null,model text not null,evaluation_id uuid references public.af_model_evaluations(id),
 mode text not null check(mode in ('configured_default','evaluated')),created_at timestamptz not null default now(),
 primary key(client_id,job_id),foreign key(client_id,job_id) references public.af_os_jobs(client_id,id)
);
create table public.af_continuity_events(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 target_type text not null check(target_type in ('workflow','qa','archive')),target_id uuid not null,
 reason text not null,created_at timestamptz not null default now()
);
do $$ declare t text;begin
 foreach t in array array['af_model_evaluations','af_model_route_receipts','af_continuity_events'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update(approved) on public.af_model_evaluations to service_role;
create or replace function public.af_model_route(p_client uuid,p_job uuid,p_default text,p_models text[],p_optimise boolean) returns jsonb language plpgsql security invoker set search_path=public as $$
declare j public.af_os_jobs%rowtype;e public.af_model_evaluations%rowtype;v public.af_model_route_receipts%rowtype;cap numeric;
begin
 select * into j from public.af_os_jobs where client_id=p_client and id=p_job and status='running' for update;
 if not found or length(coalesce(p_default,'')) not between 1 and 100 then return null;end if;
 select * into v from public.af_model_route_receipts where client_id=p_client and job_id=p_job;
 if found then return to_jsonb(v);end if;
 select ceiling_eur into cap from public.af_workflow_reservations where client_id=p_client and job_id=p_job;
 if cap is null then return null;end if;
 if p_optimise and j.role not in ('quality','finance','developer','operations','advertising') then
 select x.* into e from public.af_model_evaluations x where x.client_id=p_client and x.role=j.role and x.approved and x.valid_until>now() and x.model=any(p_models)
 and x.sample_count>=20 and x.passed*100>=95*x.sample_count and x.max_call_eur<=cap
 and not exists(select 1 from public.af_model_evaluations newer where newer.client_id=x.client_id and newer.role=x.role and newer.model=x.model and newer.created_at>x.created_at)
 order by x.max_call_eur,x.passed::numeric/x.sample_count desc,x.id limit 1;
 end if;
 insert into public.af_model_route_receipts(client_id,job_id,model,evaluation_id,mode) values(p_client,p_job,coalesce(e.model,p_default),e.id,case when e.id is null then 'configured_default' else 'evaluated' end) returning * into v;
 return to_jsonb(v);
end $$;
-- Expired leases are quarantined. No repeat provider calls, no budget release or duplicate uploads.
create or replace function public.af_continuity_sweep() returns jsonb language plpgsql security invoker set search_path=public as $$
declare n1 int;n2 int;n3 int;
begin
 with changed as (update public.af_os_jobs j set status='failed',error='Interrupted workflow; provider outcome unknown. Review before replacement.',updated_at=now() where j.status='running' and j.updated_at<now()-interval '30 minutes' and exists(select 1 from public.af_workflow_steps s where s.client_id=j.client_id and s.job_id=j.id) returning j.client_id,j.id)
 insert into public.af_continuity_events(client_id,target_type,target_id,reason) select client_id,'workflow',id,'expired_running_lease' from changed;
 get diagnostics n1=row_count;
 with changed as (update public.af_ai_qa_runs set state='uncertain',updated_at=now() where state='running' and updated_at<now()-interval '30 minutes' returning client_id,revision_id)
 insert into public.af_continuity_events(client_id,target_type,target_id,reason) select client_id,'qa',revision_id,'expired_running_lease' from changed;
 get diagnostics n2=row_count;
 with changed as (update public.af_release_archive_queue set state='uncertain',error_code='expired_running_lease',updated_at=now() where state='running' and updated_at<now()-interval '30 minutes' returning client_id,revision_id)
 insert into public.af_continuity_events(client_id,target_type,target_id,reason) select client_id,'archive',revision_id,'expired_running_lease' from changed;
 get diagnostics n3=row_count;
 return jsonb_build_object('workflow',n1,'qa',n2,'archive',n3);
end $$;
revoke execute on function public.af_model_route(uuid,uuid,text,text[],boolean),public.af_continuity_sweep() from public,anon,authenticated;
grant execute on function public.af_model_route(uuid,uuid,text,text[],boolean),public.af_continuity_sweep() to service_role;
-- Observed operational outcomes, not a causal measure of agent quality.
create or replace function public.af_agent_performance(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.role,x.model),'[]'::jsonb) from (
 select j.role,coalesce(r.model,'unrecorded') model,count(*) jobs,
 count(*) filter(where j.status='approved') approved,
 count(*) filter(where j.status='rejected') rejected,
 count(*) filter(where j.status='failed') failed,
 count(*) filter(where j.status in ('pending','running','review')) open,
 count(*) filter(where j.status in ('approved','rejected')) reviewed,
 coalesce(sum(case when jsonb_typeof(j.usage->'total_tokens')='number' then (j.usage->>'total_tokens')::numeric else 0 end),0) recorded_tokens,
 count(*) filter(where jsonb_typeof(j.usage->'total_tokens')='number') jobs_with_token_evidence
 from public.af_os_jobs j left join public.af_model_route_receipts r on r.client_id=j.client_id and r.job_id=j.id
 where j.client_id=p_client and j.created_at>=now()-interval '30 days' group by j.role,coalesce(r.model,'unrecorded')) x;
$$;
revoke execute on function public.af_agent_performance(uuid) from public,anon,authenticated;
grant execute on function public.af_agent_performance(uuid) to service_role;
commit;
