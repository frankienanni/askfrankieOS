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
 where x.value is not null and (x.unit<>'count' or x.value>=10)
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
commit;
