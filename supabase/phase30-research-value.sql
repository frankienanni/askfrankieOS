begin;
-- Voluntary market research is aggregated at source. Never join these demographics to a person or visitor ID.
create table public.af_market_research_aggregates(
 client_id uuid not null references public.af_clients(id),study_key text not null check(study_key ~ '^[A-Za-z0-9._:-]{1,100}$'),
 dimension text not null check(dimension in ('adult_age_band','service_market','occupation_group','purchase_budget','interest','purchase_goal','purchase_barrier')),
 category text not null check(category ~ '^[A-Za-z0-9_-]{1,60}$'),
 period_start date not null,period_end date not null check(period_end>=period_start),
 respondents int not null check(respondents between 20 and 10000000),sample_size int not null check(sample_size between respondents and 10000000),
 methodology text not null check(methodology in ('voluntary_survey','published_statistics','aggregate_customer_research')),
 evidence_ref text not null check(evidence_ref ~ '^[A-Za-z0-9._:-]{1,160}$'),
 created_at timestamptz not null default now(),primary key(client_id,study_key,dimension,category),
 check(case dimension
 when 'adult_age_band' then category in ('18_24','25_34','35_44','45_54','55_64','65_plus','unknown')
 when 'service_market' then category ~ '^[A-Z]{2}$' or category='unknown'
 when 'occupation_group' then category in ('business_owner','employee','self_employed','student_adult','retired','other','unknown')
 when 'purchase_budget' then category in ('entry','mid','premium','undecided','unknown')
 when 'interest' then category in ('technology','food','home','travel','arts','sports','education','business','fashion','other','unknown')
 when 'purchase_goal' then category in ('quality','convenience','value','reliability','design','service','other','unknown')
 when 'purchase_barrier' then category in ('price','availability','trust','timing','complexity','other','unknown')
 else false end)
);
alter table public.af_market_research_aggregates enable row level security;
revoke all on public.af_market_research_aggregates from public,anon,authenticated,service_role;
grant select,insert,delete on public.af_market_research_aggregates to service_role;
-- Single-dimension aggregate studies only, no combination of quasi-identifiers.
create or replace function public.af_market_research_report(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.period_end desc,x.study_key,x.dimension,x.category),'[]'::jsonb) from (
 select study_key,dimension,category,period_start,period_end,respondents,sample_size,methodology,round(100.0*respondents/sample_size,2) share_percent
 from public.af_market_research_aggregates where client_id=p_client order by period_end desc,study_key,dimension,category limit 200) x;
$$;
-- Historic realized gross revenue per mature first-paying cohort, not predicted lifetime value.
create or replace function public.af_cdp_value_cohort(p_client uuid,p_start date,p_end date,p_days int) returns jsonb language sql stable security invoker set search_path=public as $$
 with firsts as (select customer_id,occurred_at from public.af_cdp_conversions where client_id=p_client and kind='first_payment' and occurred_at>=p_start::timestamp at time zone 'UTC' and occurred_at<(p_end+1)::timestamp at time zone 'UTC' and p_days in (30,90,180,365) and occurred_at+make_interval(days=>p_days)<=now()),
 totals as (select f.customer_id,coalesce(sum(e.revenue_eur) filter(where e.kind in ('first_payment','repeat_payment','reactivation')),0) gross,coalesce(sum(e.amount_eur) filter(where e.kind='refund'),0) refunds
 from firsts f left join public.af_cdp_conversions e on e.client_id=p_client and e.customer_id=f.customer_id and e.occurred_at>=f.occurred_at and e.occurred_at<=f.occurred_at+make_interval(days=>p_days) group by f.customer_id)
 select jsonb_build_object('mature_accounts',count(*),'days',p_days,'recorded_gross_eur',coalesce(sum(gross),0),'recorded_refund_eur',coalesce(sum(refunds),0),'mean_recorded_gross_eur',avg(gross),'scope','Observed fixed-window gross revenue, not lifetime prediction, margin or net revenue; missing source events possible; FTD accounts excluded') from totals;
$$;
-- Separate campaign-purpose costs; acquisition spend must not be used for reacquisition.
create table public.af_cdp_reactivation_cost_evidence(
 client_id uuid not null references public.af_clients(id),period_start date not null,period_end date not null check(period_end>=period_start and period_end-period_start<=365),
 amount_eur numeric(14,2) not null check(amount_eur>=0),evidence_ref text not null check(evidence_ref ~ '^[A-Za-z0-9._:-]{1,160}$'),
 primary key(client_id,period_start,period_end)
);
alter table public.af_cdp_reactivation_cost_evidence enable row level security;
revoke all on public.af_cdp_reactivation_cost_evidence from public,anon,authenticated,service_role;
grant select,insert,delete on public.af_cdp_reactivation_cost_evidence to service_role;
create or replace function public.af_cdp_reactivation_report(p_client uuid,p_start date,p_end date) returns jsonb language sql stable security invoker set search_path=public as $$
 with e as (select count(distinct customer_id) accounts from public.af_cdp_conversions where client_id=p_client and kind='reactivation' and occurred_at>=p_start::timestamp at time zone 'UTC' and occurred_at<(p_end+1)::timestamp at time zone 'UTC'),
 cost as (select amount_eur from public.af_cdp_reactivation_cost_evidence where client_id=p_client and period_start=p_start and period_end=p_end)
 select jsonb_build_object('observed_reactivated_accounts',accounts,'attested_cost_eur',(select amount_eur from cost),'period_cost_per_reactivation_eur',case when accounts>0 then (select amount_eur from cost)/accounts end,'scope','Same-period documented cost divided by observed distinct reactivated accounts; not attribution or causal lift') from e;
$$;
revoke execute on function public.af_market_research_report(uuid),public.af_cdp_value_cohort(uuid,date,date,int),public.af_cdp_reactivation_report(uuid,date,date) from public,anon,authenticated;
grant execute on function public.af_market_research_report(uuid),public.af_cdp_value_cohort(uuid,date,date,int),public.af_cdp_reactivation_report(uuid,date,date) to service_role;
commit;
