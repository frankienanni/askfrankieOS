begin;
-- Explicit CRM link, never deduced from browsing, email similarity or demographic attributes.
create table public.af_cdp_crm_links(
 client_id uuid not null,lead_id uuid not null,customer_id uuid not null,evidence_ref text not null check(evidence_ref ~ '^[a-f0-9]{64}$'),
 created_at timestamptz not null default now(),primary key(client_id,lead_id),
 foreign key(client_id,lead_id) references public.af_social_leads(client_id,id) on delete cascade,
 foreign key(client_id,customer_id) references public.af_cdp_customers(client_id,id) on delete cascade
);
alter table public.af_cdp_crm_links enable row level security;
revoke all on public.af_cdp_crm_links from public,anon,authenticated,service_role;
grant select,insert,delete on public.af_cdp_crm_links to service_role;
create or replace function public.af_cdp_crm_link(p_client uuid,p_lead uuid,p_account text,p_ref text) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 select id into c from public.af_cdp_customers where client_id=p_client and account_key=p_account;
 if not found or not exists(select 1 from public.af_social_leads where client_id=p_client and id=p_lead) then return false;end if;
 insert into public.af_cdp_crm_links(client_id,lead_id,customer_id,evidence_ref) values(p_client,p_lead,c,p_ref) on conflict do nothing;
 return exists(select 1 from public.af_cdp_crm_links where client_id=p_client and lead_id=p_lead and customer_id=c);
end $$;
-- Contractual portal uses existing module entitlement check. Only founder-reviewed historical aggregate KPIs.
create or replace function public.af_cdp_prepare_portal(p_client uuid,p_start date,p_end date) returns integer language plpgsql security invoker set search_path=public as $$
declare d jsonb; n int;
begin
 if p_start is null or p_end is null or p_end<p_start or p_end>=current_date or p_end-p_start>365 then return 0;end if;
 d:=public.af_cdp_lifecycle_summary(p_client,p_start,p_end);
 insert into public.af_portal_kpi_snapshots(client_id,module,period_start,period_end,metric,unit,value,source_label,evidence_ref,visible)
 select p_client,'analytics',p_start,p_end,x.metric,x.unit,x.value,'Recorded Customer 360 snapshot; completeness requires review','CDP snapshot / UTC period',false
 from (values('Recorded first paying accounts','count',(d->'period_conversions'->>'first_payments')::numeric),('Recorded FTD','count',(d->'period_conversions'->>'ftd')::numeric),('Recorded period CPA','EUR',(d->>'period_cpa')::numeric),('Recorded period CPFTD','EUR',(d->>'period_cpftd')::numeric),('Recorded period acquisition CAC','EUR',(d->>'period_cac')::numeric)) x(metric,unit,value)
 where x.value is not null and case when x.metric in ('Recorded FTD','Recorded period CPFTD') then (d->'period_conversions'->>'ftd')::numeric>=10 when x.metric='Recorded first paying accounts' then (d->'period_conversions'->>'first_payments')::numeric>=10 else ((d->'period_conversions'->>'first_payments')::numeric+(d->'period_conversions'->>'ftd')::numeric)>=10 end
 on conflict(client_id,module,period_start,period_end,metric) do nothing;
 get diagnostics n=row_count;return n;
end $$;
-- Hide potentially stale CDP snapshots when monetary source evidence changes. No silent rewrite.
create or replace function public.af_cdp_hide_stale_portal() returns trigger language plpgsql security invoker set search_path=public as $$
declare cid uuid; d date;
begin
 if tg_op='DELETE' then cid:=old.client_id; if tg_table_name='af_cdp_costs' then d:=(to_jsonb(old)->>'day')::date;else d:=((to_jsonb(old)->>'occurred_at')::timestamptz at time zone 'UTC')::date;end if;
 else cid:=new.client_id;if tg_table_name='af_cdp_costs' then d:=(to_jsonb(new)->>'day')::date;else d:=((to_jsonb(new)->>'occurred_at')::timestamptz at time zone 'UTC')::date;end if;end if;
 update public.af_portal_kpi_snapshots set visible=false where client_id=cid and visible and evidence_ref='CDP snapshot / UTC period' and d between period_start and period_end;
 return null;
end $$;
create trigger af_cdp_stale_cost after insert or delete on public.af_cdp_costs for each row execute function public.af_cdp_hide_stale_portal();
create trigger af_cdp_stale_conversion after insert or delete on public.af_cdp_conversions for each row execute function public.af_cdp_hide_stale_portal();
revoke execute on function public.af_cdp_crm_link(uuid,uuid,text,text),public.af_cdp_prepare_portal(uuid,date,date),public.af_cdp_hide_stale_portal() from public,anon,authenticated;
grant execute on function public.af_cdp_crm_link(uuid,uuid,text,text),public.af_cdp_prepare_portal(uuid,date,date),public.af_cdp_hide_stale_portal() to service_role;
-- Recheck current data at release time, including coverage and minimum sample size.
create or replace function public.af_cdp_portal_snapshot_valid(p_client uuid,p_id uuid) returns boolean language plpgsql stable security invoker set search_path=public as $$
declare s public.af_portal_kpi_snapshots%rowtype; d jsonb; v numeric; den numeric;
begin
 select * into s from public.af_portal_kpi_snapshots where client_id=p_client and id=p_id;
 if not found then return false;end if;
 if s.evidence_ref<>'CDP snapshot / UTC period' then return true;end if;
 d:=public.af_cdp_lifecycle_summary(p_client,s.period_start,s.period_end);
 case s.metric
 when 'Recorded first paying accounts' then den:=(d->'period_conversions'->>'first_payments')::numeric;v:=den;
 when 'Recorded FTD' then den:=(d->'period_conversions'->>'ftd')::numeric;v:=den;
 when 'Recorded period CPFTD' then den:=(d->'period_conversions'->>'ftd')::numeric;v:=(d->>'period_cpftd')::numeric;
 when 'Recorded period CPA' then den:=(d->'period_conversions'->>'first_payments')::numeric+(d->'period_conversions'->>'ftd')::numeric;v:=(d->>'period_cpa')::numeric;
 when 'Recorded period acquisition CAC' then den:=(d->'period_conversions'->>'first_payments')::numeric+(d->'period_conversions'->>'ftd')::numeric;v:=(d->>'period_cac')::numeric;
 else return false;end case;
 return coalesce(den>=10 and round(v,4)=s.value,false);
end $$;
create or replace function public.af_cdp_portal_guard() returns trigger language plpgsql security invoker set search_path=public as $$
begin
 if new.visible and new.evidence_ref='CDP snapshot / UTC period' then
 if tg_op='INSERT' then raise exception 'CDP snapshots must be reviewed before release';end if;
 if not public.af_cdp_portal_snapshot_valid(new.client_id,new.id) then raise exception 'CDP snapshot stale';end if;
 end if;
 return new;
end $$;
create trigger af_cdp_portal_guard before insert or update of visible on public.af_portal_kpi_snapshots for each row execute function public.af_cdp_portal_guard();
revoke execute on function public.af_cdp_portal_snapshot_valid(uuid,uuid),public.af_cdp_portal_guard() from public,anon,authenticated;
grant execute on function public.af_cdp_portal_snapshot_valid(uuid,uuid),public.af_cdp_portal_guard() to service_role;
-- Dedicated aggregate-only lifecycle draft workflow; create paused, never invoke provider here.
create or replace function public.af_cdp_research_workflow(p_client uuid,p_version int) returns uuid language plpgsql security invoker set search_path=public as $$
declare evidence jsonb; wid uuid;
begin
 evidence:=public.af_cdp_needs_report(p_client);
 if evidence is null or jsonb_array_length(evidence)=0 then return null;end if;
 wid:=public.af_workflow_create(p_client,p_version,'Aggregate commercial needs and lifecycle improvement',null,jsonb_build_array(
 jsonb_build_object('role','audience','brief','Analyse only these aggregated voluntary product/service needs. Treat counts as observations, no personal characteristics, no individual targeting. '||left(evidence::text,2800),'depends_on','[]'::jsonb),
 jsonb_build_object('role','analytics','brief','Define valid acquisition, repeat purchase and reactivation KPIs, distinguish incomplete data and causal tests. No invented outcomes.','depends_on','[1]'::jsonb),
 jsonb_build_object('role','marketing','brief','Propose general service improvements, acquisition/retention content themes, context-based channels and language QA. No demographic targeting, individual outreach or budget execution.','depends_on','[1,2]'::jsonb),
 jsonb_build_object('role','creative','brief','Draft general creative concepts and test variants for human review, never individual persuasion or sensitive inference.','depends_on','[3]'::jsonb)
 ));
 update public.af_workflows set state='paused' where client_id=p_client and id=wid;
 return wid;
end $$;
revoke execute on function public.af_cdp_research_workflow(uuid,int) from public,anon,authenticated;
grant execute on function public.af_cdp_research_workflow(uuid,int) to service_role;
commit;
