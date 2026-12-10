begin;
-- Opt-in worker only. Existing CRM and workflow are authoritative; no outbound actions.
create table public.af_lifecycle_receipts(
 client_id uuid not null,event_key text not null,created_at timestamptz not null default now(),
 primary key(client_id,event_key),
 foreign key(client_id,event_key) references public.af_cdp_conversions(client_id,event_key) on delete cascade
);
alter table public.af_lifecycle_receipts enable row level security;
revoke all on public.af_lifecycle_receipts from public,anon,authenticated,service_role;
grant select,insert on public.af_lifecycle_receipts to service_role;
create or replace function public.af_lifecycle_prepare(p_client uuid) returns jsonb language plpgsql security invoker set search_path=public as $$
declare rec record; tasks int:=0; inserted int; cohort int; ver int; wid uuid; obj text; monday date:=(date_trunc('week',now() at time zone 'UTC'))::date;
begin
 -- Lock in corporate -> client order, consistent with existing admission controls.
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return jsonb_build_object('state','paused');end if;
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return jsonb_build_object('state','unavailable');end if;
 perform 1 from public.af_client_governance where client_id=p_client and not ai_paused and lifecycle not in ('offboarding','closed') and daily_ai_calls<>0;
 if not found or not public.af_service_entitled(p_client,'sales') then return jsonb_build_object('state','unavailable');end if;
 -- Only confirmed first payments linked explicitly to a won lead, no identity inferred from browsing.
 -- One internal service-review task per conversion; never create a contact or send a message.
 for rec in
 select distinct on (e.event_key) e.event_key,l.lead_id
 from public.af_cdp_conversions e
 join public.af_cdp_customers c on c.client_id=e.client_id and c.id=e.customer_id and not c.marketing_suppressed
 join public.af_cdp_crm_links l on l.client_id=e.client_id and l.customer_id=e.customer_id
 join public.af_social_leads s on s.client_id=l.client_id and s.id=l.lead_id and s.status='won'
 and (s.source is distinct from 'website' or exists(select 1 from public.af_website_enquiries w where w.client_id=e.client_id and w.crm_id=s.id and w.marketing_opt_in))
 and not exists(select 1 from public.af_website_privacy_reviews v where v.client_id=e.client_id and (v.crm_id=s.id or v.linked_customer_id=e.customer_id))
 where e.client_id=p_client and e.kind='first_payment' and e.amount_eur>0 and e.occurred_at<=now() and e.occurred_at>=now()-interval '7 days'
 and not exists(select 1 from public.af_cdp_conversions r where r.client_id=e.client_id and r.customer_id=e.customer_id and r.kind='refund' and r.occurred_at>=e.occurred_at)
 and not exists(select 1 from public.af_lifecycle_receipts r where r.client_id=e.client_id and r.event_key=e.event_key)
 order by e.event_key,l.created_at,l.lead_id limit 50
 loop
 insert into public.af_lifecycle_receipts(client_id,event_key) values(p_client,rec.event_key) on conflict do nothing;
 get diagnostics inserted=row_count;
 if inserted=1 then
 insert into public.af_crm_followups(client_id,lead_id,title,due_at)
 values(p_client,rec.lead_id,'Lifecycle: review confirmed acquisition and service follow-up permissions',now()+interval '1 day');
 tasks:=tasks+1;
 end if;
 end loop;
 -- Closed UTC week only. AI receives aggregate count, never account IDs, contact data or payment refs.
 select count(distinct e.customer_id) into cohort from public.af_cdp_conversions e
 join public.af_cdp_customers c on c.client_id=e.client_id and c.id=e.customer_id and not c.marketing_suppressed
 where e.client_id=p_client and e.kind='first_payment' and e.amount_eur>0 and e.occurred_at>=(monday-7)::timestamp at time zone 'UTC' and e.occurred_at<monday::timestamp at time zone 'UTC'
 and exists(select 1 from public.af_cdp_crm_links l join public.af_social_leads s on s.client_id=l.client_id and s.id=l.lead_id and s.status='won' where l.client_id=e.client_id and l.customer_id=e.customer_id
 and (s.source is distinct from 'website' or exists(select 1 from public.af_website_enquiries w where w.client_id=e.client_id and w.crm_id=s.id and w.marketing_opt_in))
 and not exists(select 1 from public.af_website_privacy_reviews v where v.client_id=e.client_id and (v.crm_id=s.id or v.linked_customer_id=e.customer_id)))
 and not exists(select 1 from public.af_cdp_conversions r where r.client_id=e.client_id and r.customer_id=e.customer_id and r.kind='refund' and r.occurred_at>=e.occurred_at);
 if cohort<10 then return jsonb_build_object('state','prepared','internal_tasks',tasks,'workflow','insufficient_aggregate');end if;
 obj:='Lifecycle post-acquisition / closed UTC week '||(monday-7)::text;
 if exists(select 1 from public.af_workflows where client_id=p_client and objective=obj) then return jsonb_build_object('state','prepared','internal_tasks',tasks,'workflow','already_exists');end if;
 select max(version) into ver from public.af_director_profiles where client_id=p_client;
 if ver is null or exists(select 1 from unnest(array['sales','marketing','social','analytics','operations','quality']) r(role) where not public.af_service_entitled(p_client,r.role) or not exists(select 1 from public.af_client_agents a where a.client_id=p_client and a.role=r.role and a.enabled)) then return jsonb_build_object('state','prepared','internal_tasks',tasks,'workflow','specialist_unavailable');end if;
 wid:=public.af_workflow_create(p_client,ver,obj,null,jsonb_build_array(
 jsonb_build_object('role','sales','brief','Recorded aggregate: '||cohort::text||' first payments linked to won CRM leads in the closed UTC week. No individual data. Review current eligibility, consent, service milestones and source completeness; payment does not prove service completion.','depends_on','[]'::jsonb),
 jsonb_build_object('role','marketing','brief','Propose consent-aware post-acquisition, satisfaction, renewal, retention, upsell and referral strategy; no contact or review gating. Hold if current evidence unavailable.','depends_on','[1]'::jsonb),
 jsonb_build_object('role','social','brief','Draft consented case study, neutral review and useful SEO content concepts; no identifiable customer assets or publication.','depends_on','[1,2]'::jsonb),
 jsonb_build_object('role','analytics','brief','Propose retention, repeat purchase, LTV and referral measures; no invented metrics or causal claims.','depends_on','[1,2,3]'::jsonb),
 jsonb_build_object('role','operations','brief','Summarise approval, current eligibility, consent, budget, expiry and stop rules. No activation or spending.','depends_on','[1,2,3,4]'::jsonb)
 ));
 update public.af_workflows set state='paused' where client_id=p_client and id=wid;
 return jsonb_build_object('state','prepared','internal_tasks',tasks,'workflow','paused');
end $$;
revoke execute on function public.af_lifecycle_prepare(uuid) from public,anon,authenticated;
grant execute on function public.af_lifecycle_prepare(uuid) to service_role;
commit;
