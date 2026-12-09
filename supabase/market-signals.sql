begin;
create table public.af_market_signals(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 category text not null check(category in ('competitor','market_demand','channel','pricing','partnership','retention')),
 title text not null check(length(title) between 1 and 200),source_url text not null check(length(source_url) between 8 and 1000),
 observed_on date not null,review_by date not null check(review_by>=observed_on),
 evidence text not null check(length(evidence) between 1 and 3000),hypothesis text not null check(length(hypothesis) between 1 and 1500),
 state text not null default 'candidate' check(state in ('candidate','reviewed','dismissed')),
 created_at timestamptz not null default now(),unique(client_id,id)
);
alter table public.af_market_signals enable row level security;
revoke all on public.af_market_signals from public,anon,authenticated,service_role;
grant select,insert,update(state) on public.af_market_signals to service_role;
create trigger af_governance_audit after insert or update on public.af_market_signals for each row execute function public.af_governance_audit();
commit;
