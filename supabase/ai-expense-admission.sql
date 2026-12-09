begin;
-- Count policy: -1 unlimited, 0 client stop, positive optional finite limit.
alter table public.af_client_governance drop constraint af_client_governance_daily_ai_calls_check;
alter table public.af_client_governance add constraint af_client_governance_daily_ai_calls_check check(daily_ai_calls between -1 and 30);
alter table public.af_client_governance alter column daily_ai_calls set default -1;
update public.af_client_governance set daily_ai_calls=-1 where daily_ai_calls>0;
create or replace function public.af_os_reserve_call(p_limit integer) returns boolean language plpgsql security invoker set search_path=public as $$
declare n integer;
begin
 if p_limit is null or (p_limit<>-1 and (p_limit<1 or p_limit>30)) then return false; end if;
 insert into public.af_os_daily(day,calls) values ((now() at time zone 'UTC')::date,1)
 on conflict(day) do update set calls=af_os_daily.calls+1 where p_limit=-1 or af_os_daily.calls < p_limit returning calls into n;
 return n is not null;
end; $$;
create or replace function public.af_reserve_client_call(p_client uuid,p_global_limit integer)
returns boolean language plpgsql security invoker set search_path=public as $$
declare g public.af_client_governance%rowtype; d date:=(now() at time zone 'UTC')::date; n integer;
begin
 if p_global_limit is null or (p_global_limit<>-1 and (p_global_limit<1 or p_global_limit>30)) then return false;end if;
 -- Lock corporate first, then client consistently; serializes admission and pause updates.
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return false;end if;
 select * into g from public.af_client_governance where client_id=p_client for update;
 if not found or g.ai_paused or g.lifecycle in ('offboarding','closed') or g.daily_ai_calls=0 then return false;end if;
 if not exists(select 1 from public.af_clients where id=p_client and status='active') then return false;end if;
 if g.daily_ai_calls<>-1 and coalesce((select calls from public.af_client_daily_calls where client_id=p_client and day=d),0)>=g.daily_ai_calls then return false;end if;
 if not public.af_os_reserve_call(p_global_limit) then return false;end if;
 insert into public.af_client_daily_calls(client_id,day,calls) values(p_client,d,1) on conflict(client_id,day) do update set calls=af_client_daily_calls.calls+1;
 return true;
end $$;
create table public.af_direct_ai_reservations(
 client_id uuid not null references public.af_clients(id),kind text not null check(kind in ('job','director')),
 call_id uuid not null,month date not null,ceiling_eur numeric(12,4) not null check(ceiling_eur>0 and ceiling_eur<=100),
 created_at timestamptz not null default now(),primary key(client_id,kind,call_id)
);
alter table public.af_direct_ai_reservations enable row level security;
revoke all on public.af_direct_ai_reservations from public,anon,authenticated,service_role;
grant select,insert on public.af_direct_ai_reservations to service_role;
create or replace function public.af_reserve_direct_ai(p_client uuid,p_role text,p_kind text,p_call uuid,p_ceiling numeric,p_global_limit integer) returns boolean language plpgsql security invoker set search_path=public as $$
declare m date:=date_trunc('month',now() at time zone 'UTC')::date; cap numeric;
begin
 if p_ceiling is null or p_ceiling<=0 or p_ceiling>100 or p_ceiling<>round(p_ceiling,4) or p_kind is null or p_kind not in ('job','director') then return false;end if;
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return false;end if;
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 if p_kind='job' then
 if not exists(select 1 from public.af_os_jobs j where j.client_id=p_client and j.id=p_call and j.role=p_role and j.status='running') or exists(select 1 from public.af_workflow_steps where client_id=p_client and job_id=p_call) then return false;end if;
 else
 if p_role<>'director' or not exists(select 1 from public.af_director_turns where client_id=p_client and id=p_call and state='running') then return false;end if;
 end if;
 if exists(select 1 from public.af_direct_ai_reservations where client_id=p_client and kind=p_kind and call_id=p_call) then return false;end if;
 select monthly_budget_eur into cap from public.af_client_governance where client_id=p_client for update;
 if cap is null or cap<=0 or coalesce((select sum(ceiling_eur) from public.af_workflow_reservations where client_id=p_client and month=m),0)+coalesce((select sum(ceiling_eur) from public.af_direct_ai_reservations where client_id=p_client and month=m),0)+p_ceiling>cap then return false;end if;
 if not public.af_reserve_entitled_call(p_client,p_role,p_global_limit) then return false;end if;
 insert into public.af_direct_ai_reservations(client_id,kind,call_id,month,ceiling_eur) values(p_client,p_kind,p_call,m,p_ceiling);
 return true;
end $$;
revoke execute on function public.af_reserve_direct_ai(uuid,text,text,uuid,numeric,integer) from public,anon,authenticated;
grant execute on function public.af_reserve_direct_ai(uuid,text,text,uuid,numeric,integer) to service_role;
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
 if cap is null or cap<=0 or coalesce((select sum(ceiling_eur) from public.af_workflow_reservations where client_id=j.client_id and month=m),0)+coalesce((select sum(ceiling_eur) from public.af_direct_ai_reservations where client_id=j.client_id and month=m),0)+p_ceiling>cap then continue;end if;
 if not public.af_reserve_entitled_call(j.client_id,j.role,p_global_limit) then continue;end if;
 insert into public.af_workflow_reservations(client_id,job_id,month,ceiling_eur) values(j.client_id,j.id,m,p_ceiling);
 update public.af_os_jobs set status='running',updated_at=now() where id=j.id and client_id=j.client_id and status='pending' returning * into j;
 return jsonb_build_object('job',to_jsonb(j),'context',ctx);
 end loop;
 return null;
end $$;
-- Expense view is separate from cash entries and invoices. Prefer reconciled job-level billing over token estimate.
create or replace function public.af_ai_expense_month(p_client uuid,p_month date) returns jsonb language sql stable security invoker set search_path=public as $$
 with attempts as (
 select 'workflow'::text kind,j.id call_id,j.usage,c.amount_eur documented,w.ceiling_eur reserved
 from public.af_workflow_reservations w join public.af_os_jobs j on j.client_id=w.client_id and j.id=w.job_id
 left join public.af_ai_cost_receipts c on c.client_id=j.client_id and c.job_id=j.id
 where w.client_id=p_client and w.month=p_month
 union all
 select 'manual',j.id,j.usage,null::numeric,r.ceiling_eur from public.af_direct_ai_reservations r join public.af_os_jobs j on j.client_id=r.client_id and j.id=r.call_id
 where r.client_id=p_client and r.month=p_month and r.kind='job'
 union all
 select 'director',j.id,j.usage,null::numeric,r.ceiling_eur from public.af_direct_ai_reservations r join public.af_director_turns j on j.client_id=r.client_id and j.id=r.call_id
 where r.client_id=p_client and r.month=p_month and r.kind='director'
 union all
 select 'qa',revision_id,usage,null::numeric,reserved_eur from public.af_ai_qa_runs where client_id=p_client and month=p_month and reserved_eur is not null
 ), priced as (
 select *,case when jsonb_typeof(usage->'af_cost'->'estimated_eur')='number' and (usage->'af_cost'->>'estimated_eur')::numeric between 0 and 1000000000 then (usage->'af_cost'->>'estimated_eur')::numeric end estimated from attempts
 )
 select jsonb_build_object('month',p_month,'calls',count(*),'documented_eur',coalesce(sum(documented),0),'estimated_unreconciled_eur',coalesce(sum(estimated) filter(where documented is null),0),'expense_known_eur',coalesce(sum(coalesce(documented,estimated)),0),'unpriced_calls',count(*) filter(where documented is null and estimated is null),'reserved_eur',coalesce(sum(reserved),0),'by_kind',coalesce((select jsonb_agg(to_jsonb(k) order by k.kind) from (select kind,count(*) calls,coalesce(sum(coalesce(documented,estimated)),0) expense_known_eur,count(*) filter(where documented is null and estimated is null) unpriced_calls from priced group by kind) k),'[]'::jsonb)) from priced;
$$;
revoke execute on function public.af_ai_expense_month(uuid,date) from public,anon,authenticated;
grant execute on function public.af_ai_expense_month(uuid,date) to service_role;
commit;
