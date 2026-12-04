begin;
create table public.af_subscription_evidence (
 client_id uuid not null references public.af_clients(id),
 period_start date not null, period_end date not null,
 revision integer not null check(revision between 1 and 1000),
 currency text not null check(currency='EUR'),
 opening integer not null check(opening between 0 and 10000000),
 retained integer not null check(retained between 0 and 10000000),
 churned integer not null check(churned between 0 and 10000000),
 unresolved integer not null check(unresolved between 0 and 10000000),
 opening_mrr_cents bigint not null check(opening_mrr_cents between 0 and 1000000000000),
 retained_mrr_cents bigint not null check(retained_mrr_cents between 0 and opening_mrr_cents),
 expansion_cents bigint not null check(expansion_cents between 0 and 1000000000000),
 evidence_ref text not null check(evidence_ref ~ '^[A-Za-z0-9._:-]{1,160}$'),
 complete_attested boolean not null check(complete_attested),
 source_verified boolean not null check(source_verified),
 recorded_at timestamptz not null default now(),
 primary key(client_id,period_start,period_end,revision),
 check(period_end>=period_start and period_end-period_start<=365),
 check(period_end<(recorded_at at time zone 'UTC')::date),
 check(opening=retained+churned+unresolved),
 check(opening<>0 or opening_mrr_cents=0),
 check(retained<>0 or (retained_mrr_cents=0 and expansion_cents=0))
);
alter table public.af_subscription_evidence enable row level security;
revoke all on public.af_subscription_evidence from public,anon,authenticated,service_role;
grant select,insert on public.af_subscription_evidence to service_role;
commit;
