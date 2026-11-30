begin;
-- Only aggregated, de-identified feedback observations; no individual profiles or scraped identities.
create table public.af_listening_observations(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 source_kind text not null check(source_kind in ('owned_feedback','consented_survey','public_competitor','public_review_aggregate')),
 language text not null check(language ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
 period_start date not null,period_end date not null check(period_end>=period_start),
 topic text not null check(length(topic) between 1 and 100),source_ref text not null check(length(source_ref) between 1 and 500),
 sample_count int not null check(sample_count between 5 and 1000000),positive int not null check(positive>=0),neutral int not null check(neutral>=0),negative int not null check(negative>=0),unknown int not null check(unknown>=0),
 method text not null check(length(method) between 1 and 500),limitations text not null check(length(limitations) between 1 and 1000),
 created_at timestamptz not null default now(),check(positive+neutral+negative+unknown=sample_count),
 unique(client_id,source_kind,source_ref,language,topic,period_start,period_end)
);
alter table public.af_listening_observations enable row level security;
revoke all on public.af_listening_observations from public,anon,authenticated,service_role;
grant select,insert on public.af_listening_observations to service_role;
create trigger af_governance_audit after insert on public.af_listening_observations for each row execute function public.af_governance_audit();
-- Provider-reported invoice reconciliation is not estimated billing.
create table public.af_ai_cost_receipts(
 client_id uuid not null,job_id uuid not null,amount_eur numeric(12,4) not null check(amount_eur>=0),
 billing_ref text not null check(length(billing_ref) between 1 and 500),created_at timestamptz not null default now(),
 primary key(client_id,job_id),foreign key(client_id,job_id) references public.af_model_route_receipts(client_id,job_id)
);
alter table public.af_ai_cost_receipts enable row level security;
revoke all on public.af_ai_cost_receipts from public,anon,authenticated,service_role;
grant select,insert on public.af_ai_cost_receipts to service_role;
create trigger af_governance_audit after insert on public.af_ai_cost_receipts for each row execute function public.af_governance_audit();
create or replace function public.af_ai_cost_summary(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select jsonb_build_object('routed_jobs',count(*),'jobs_with_billing_evidence',count(c.job_id),'documented_eur',coalesce(sum(c.amount_eur),0),'matched_reserve_eur',coalesce(sum(w.ceiling_eur) filter(where c.job_id is not null),0),'scope','founder-attested job-level billing evidence; not additional financial journal entries')
 from public.af_model_route_receipts r left join public.af_ai_cost_receipts c on c.client_id=r.client_id and c.job_id=r.job_id left join public.af_workflow_reservations w on w.client_id=r.client_id and w.job_id=r.job_id where r.client_id=p_client;
$$;
revoke execute on function public.af_ai_cost_summary(uuid) from public,anon,authenticated;
grant execute on function public.af_ai_cost_summary(uuid) to service_role;
create or replace function public.af_cache_usage_summary(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select jsonb_build_object('jobs_with_cache_evidence',count(*) filter(where jsonb_typeof(j.usage->'input_tokens_details'->'cached_tokens')='number'),'recorded_cached_tokens',coalesce(sum(case when jsonb_typeof(j.usage->'input_tokens_details'->'cached_tokens')='number' then (j.usage->'input_tokens_details'->>'cached_tokens')::numeric else 0 end),0),'recorded_cache_write_tokens',coalesce(sum(case when jsonb_typeof(j.usage->'input_tokens_details'->'cache_write_tokens')='number' then (j.usage->'input_tokens_details'->>'cache_write_tokens')::numeric else 0 end),0),'scope','OpenAI usage evidence only; no inferred savings')
 from public.af_os_jobs j join public.af_model_route_receipts r on r.client_id=j.client_id and r.job_id=j.id where j.client_id=p_client and r.model not like 'anthropic:%';
$$;
revoke execute on function public.af_cache_usage_summary(uuid) from public,anon,authenticated;
grant execute on function public.af_cache_usage_summary(uuid) to service_role;
commit;
