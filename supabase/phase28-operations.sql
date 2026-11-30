begin;
-- Replacement is explicit, paused and immutable in lineage; old claims are never retried.
create table public.af_workflow_replacements(
 client_id uuid not null,old_id uuid not null,new_id uuid not null,reason text not null check(length(reason) between 1 and 2000),
 created_at timestamptz not null default now(),primary key(client_id,old_id),unique(client_id,new_id),
 foreign key(client_id,old_id) references public.af_workflows(client_id,id),foreign key(client_id,new_id) references public.af_workflows(client_id,id),check(old_id<>new_id)
);
alter table public.af_workflow_replacements enable row level security;
revoke all on public.af_workflow_replacements from public,anon,authenticated,service_role;
grant select,insert on public.af_workflow_replacements to service_role;
create trigger af_governance_audit after insert on public.af_workflow_replacements for each row execute function public.af_governance_audit();
create or replace function public.af_workflow_replace(p_client uuid,p_old uuid,p_reason text) returns uuid language plpgsql security invoker set search_path=public as $$
declare w public.af_workflows%rowtype; replacement uuid; steps jsonb;
begin
 perform 1 from public.af_corporate_control where id=true for update;
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found or p_reason is null or length(trim(p_reason)) not between 1 and 2000 then return null;end if;
 select new_id into replacement from public.af_workflow_replacements where client_id=p_client and old_id=p_old;
 if found then return replacement;end if;
 select * into w from public.af_workflows where client_id=p_client and id=p_old for update;
 if not found or w.profile_version is distinct from (select max(version) from public.af_director_profiles where client_id=p_client) then return null;end if;
 if exists(select 1 from public.af_workflow_steps s join public.af_os_jobs j on j.client_id=s.client_id and j.id=s.job_id where s.client_id=p_client and s.workflow_id=p_old and j.status='running') or not exists(select 1 from public.af_workflow_steps s join public.af_os_jobs j on j.client_id=s.client_id and j.id=s.job_id where s.client_id=p_client and s.workflow_id=p_old and j.status='failed') then return null;end if;
 select jsonb_agg(jsonb_build_object('role',j.role,'brief',j.brief::jsonb->>'brief','depends_on',coalesce((select jsonb_agg(d.requires_position order by d.requires_position) from public.af_workflow_dependencies d where d.client_id=p_client and d.workflow_id=p_old and d.position=s.position),'[]'::jsonb)) order by s.position) into steps
 from public.af_workflow_steps s join public.af_os_jobs j on j.client_id=s.client_id and j.id=s.job_id where s.client_id=p_client and s.workflow_id=p_old and s.position<(select max(position) from public.af_workflow_steps where client_id=p_client and workflow_id=p_old);
 replacement:=public.af_workflow_create(p_client,w.profile_version,w.objective,w.source_turn_id,steps);
 update public.af_workflows set state='paused' where client_id=p_client and id=replacement;
 update public.af_workflows set state='cancelled' where client_id=p_client and id=p_old;
 insert into public.af_workflow_replacements values(p_client,p_old,replacement,trim(p_reason),now());
 return replacement;
end $$;
revoke execute on function public.af_workflow_replace(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.af_workflow_replace(uuid,uuid,text) to service_role;
-- Provider permission is client-specific, expiring, and independent from model quality.
create table public.af_provider_permissions(
 client_id uuid primary key references public.af_clients(id),anthropic_enabled boolean not null default false,
 expires_at timestamptz not null,authority_ref text not null check(length(authority_ref) between 1 and 500)
);
alter table public.af_provider_permissions enable row level security;
revoke all on public.af_provider_permissions from public,anon,authenticated,service_role;
grant select,insert,update on public.af_provider_permissions to service_role;
create trigger af_governance_audit after insert or update on public.af_provider_permissions for each row execute function public.af_governance_audit();
-- Reversible accounting entries are separate from immutable original evidence.
create unique index af_journal_tenant_id on public.af_journal_entries(client_id,id);
create table public.af_journal_reversals(
 client_id uuid not null,entry_id uuid not null,posting_date date not null,reason text not null check(length(reason) between 1 and 1000),
 created_at timestamptz not null default now(),primary key(client_id,entry_id),foreign key(client_id,entry_id) references public.af_journal_entries(client_id,id)
);
alter table public.af_journal_reversals enable row level security;
revoke all on public.af_journal_reversals from public,anon,authenticated,service_role;
grant select,insert on public.af_journal_reversals to service_role;
create trigger af_governance_audit after insert on public.af_journal_reversals for each row execute function public.af_governance_audit();
create or replace function public.af_journal_reverse(p_client uuid,p_entry uuid,p_date date,p_reason text) returns boolean language plpgsql security invoker set search_path=public as $$
declare old public.af_journal_reversals%rowtype; original date;
begin
 perform 1 from public.af_clients where id=p_client for update;
 if not found then return false;end if;
 select posting_date into original from public.af_journal_entries where client_id=p_client and id=p_entry;
 if not found or p_date is null or p_date<original or p_date>current_date or p_reason is null or length(trim(p_reason)) not between 1 and 1000 then return false;end if;
 select * into old from public.af_journal_reversals where client_id=p_client and entry_id=p_entry;
 if found then return old.posting_date=p_date and old.reason=trim(p_reason);end if;
 insert into public.af_journal_reversals values(p_client,p_entry,p_date,trim(p_reason),now());return true;
end $$;
create or replace function public.af_journal_trial_balance(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 with lines as (
 select debit_account account,amount_eur debit,0::numeric credit from public.af_journal_entries where client_id=p_client
 union all select credit_account,0::numeric,amount_eur from public.af_journal_entries where client_id=p_client
 union all select j.credit_account,j.amount_eur,0::numeric from public.af_journal_reversals r join public.af_journal_entries j on j.client_id=r.client_id and j.id=r.entry_id where r.client_id=p_client
 union all select j.debit_account,0::numeric,j.amount_eur from public.af_journal_reversals r join public.af_journal_entries j on j.client_id=r.client_id and j.id=r.entry_id where r.client_id=p_client),
 totals as (select account,sum(debit) debit,sum(credit) credit,sum(debit-credit) balance from lines group by account)
 select jsonb_build_object('accounts',coalesce((select jsonb_agg(to_jsonb(t) order by account) from totals t),'[]'::jsonb),'total_debit',coalesce((select sum(debit) from totals),0),'total_credit',coalesce((select sum(credit) from totals),0),'scope','internal documented evidence and reversals only; not statutory accounts');
$$;
revoke execute on function public.af_journal_reverse(uuid,uuid,date,text) from public,anon,authenticated;
grant execute on function public.af_journal_reverse(uuid,uuid,date,text) to service_role;
-- Automatic projection of imported website enquiries only. No attribution, no invented conversions.
create or replace function public.af_website_monthly_kpi(p_start date) returns boolean language plpgsql security invoker set search_path=public as $$
declare cid constant uuid:='00000000-0000-4000-8000-000000000000'; finish date; n bigint;
begin
 if p_start is null or p_start<>date_trunc('month',p_start)::date or p_start>=date_trunc('month',now() at time zone 'UTC')::date then return false;end if;
 finish:=(p_start+interval '1 month')::date;
 select count(*) into n from public.af_website_enquiries where client_id=cid and received_at>=p_start::timestamp at time zone 'UTC' and received_at<finish::timestamp at time zone 'UTC';
 if n=0 then return false;end if; -- absence of imported rows is not evidence of zero enquiries
 insert into public.af_portal_kpi_snapshots(client_id,module,period_start,period_end,metric,unit,value,source_label,evidence_ref,visible)
 values(cid,'website',p_start,finish-1,'Imported website enquiries','count',n,'Imported website records only; coverage may be incomplete','af_website_enquiries / UTC month',false)
 on conflict(client_id,module,period_start,period_end,metric) do nothing;
 return found;
end $$;
revoke execute on function public.af_website_monthly_kpi(date) from public,anon,authenticated;
grant execute on function public.af_website_monthly_kpi(date) to service_role;
commit;
