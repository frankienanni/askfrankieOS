begin;
-- Campaign-language labels describe the intended creative language, NOT a person's origin.
create table public.af_cdp_campaign_languages(
 client_id uuid not null references public.af_clients(id),channel text not null check(length(channel) between 1 and 60),campaign text not null check(length(campaign) between 1 and 100),
 locale text not null check(locale ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$'),
 evidence_ref text not null check(length(evidence_ref) between 1 and 200),created_at timestamptz not null default now(),primary key(client_id,channel,campaign)
);
-- Founder-reviewed, aggregate trial evidence; this is not an experiment assignment engine.
create table public.af_cdp_experiment_evidence(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 experiment_key text not null check(length(experiment_key) between 1 and 100),objective text not null check(length(objective) between 1 and 200),
 period_start date not null,period_end date not null check(period_end>=period_start),
 treatment_n int not null check(treatment_n between 10 and 10000000),control_n int not null check(control_n between 10 and 10000000),
 treatment_conversions int not null check(treatment_conversions between 0 and treatment_n),control_conversions int not null check(control_conversions between 0 and control_n),
 randomized_attested boolean not null,complete_attested boolean not null,method_ref text not null check(length(method_ref) between 1 and 200),
 created_at timestamptz not null default now(),unique(client_id,experiment_key)
);
do $$ declare t text;begin
 foreach t in array array['af_cdp_campaign_languages','af_cdp_experiment_evidence'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
create or replace function public.af_cdp_campaign_language_report(p_client uuid,p_start date,p_end date,p_model text,p_window int) returns jsonb language sql stable security invoker set search_path=public as $$
 with report as (select public.af_cdp_attribution(p_client,p_start,p_end,p_model,p_window) data),
 rows as (select x from report cross join lateral jsonb_array_elements(data->'rows') x),
 grouped as (select coalesce(l.locale,'unknown') locale,sum((x->>'acquisitions')::numeric) acquisition_credit,sum((x->>'ftd')::numeric) ftd_credit,sum((x->>'media')::numeric) media,sum((x->>'total_cost')::numeric) total_cost,bool_and(x->>'media' is not null) all_spend_present
 from rows left join public.af_cdp_campaign_languages l on l.client_id=p_client and l.channel=x->>'channel' and l.campaign=x->>'campaign' group by 1)
 select coalesce(jsonb_agg(jsonb_build_object('locale',locale,'acquisition_credit',acquisition_credit,'ftd_credit',ftd_credit,'media',media,'total_cost',total_cost,
 'cpa',case when (select (data->>'cost_coverage_attested')::boolean from report) and all_spend_present and acquisition_credit>0 then media/acquisition_credit end,
 'cpftd',case when (select (data->>'cost_coverage_attested')::boolean from report) and all_spend_present and ftd_credit>0 then media/ftd_credit end,
 'scope','campaign creative language, not customer native language') order by locale),'[]'::jsonb) from grouped;
$$;
-- Mature cohorts: count distinct first paying accounts with a recorded repeat payment
-- within a fixed follow-up window. Coverage remains an explicit limitation.
create or replace function public.af_cdp_repeat_cohort(p_client uuid,p_start date,p_end date,p_days int) returns jsonb language sql stable security invoker set search_path=public as $$
 with firsts as (select customer_id,occurred_at from public.af_cdp_conversions where client_id=p_client and kind in ('first_payment','ftd') and occurred_at>=p_start::timestamp at time zone 'UTC' and occurred_at<(p_end+1)::timestamp at time zone 'UTC' and p_days between 7 and 365 and occurred_at+make_interval(days=>p_days)<=now()),
 outcomes as (select f.customer_id,exists(select 1 from public.af_cdp_conversions e where e.client_id=p_client and e.customer_id=f.customer_id and e.kind in ('repeat_payment','reactivation') and e.occurred_at>f.occurred_at and e.occurred_at<=f.occurred_at+make_interval(days=>p_days)) repeated from firsts f)
 select jsonb_build_object('mature_acquisitions',count(*),'recorded_repeat_customers',count(*) filter(where repeated),'observed_repeat_rate',case when count(*)>0 then count(*) filter(where repeated)::numeric/count(*) end,'followup_days',p_days,'scope','Observed repeat economic events in mature cohorts; not subscription retention, churn, or a completeness-verified rate') from outcomes;
$$;
revoke execute on function public.af_cdp_campaign_language_report(uuid,date,date,text,int),public.af_cdp_repeat_cohort(uuid,date,date,int) from public,anon,authenticated;
grant execute on function public.af_cdp_campaign_language_report(uuid,date,date,text,int),public.af_cdp_repeat_cohort(uuid,date,date,int) to service_role;
commit;
