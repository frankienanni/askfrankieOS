begin;
create table if not exists public.af_website_proof(
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null references public.af_clients(id) check(client_id='00000000-0000-4000-8000-000000000000'),
 kind text not null check(kind in ('testimonial','case_study','milestone')),
 title text not null check(length(title) between 1 and 160),
 body text not null check(length(body) between 1 and 2000),
 display_name text check(length(display_name)<=160),
 metric text check(length(metric)<=100),
 period text check(length(period)<=100),
 evidence_ref text not null check(length(evidence_ref) between 1 and 500),
 permission_ref text not null check(length(permission_ref) between 1 and 500),
 state text not null default 'draft' check(state='draft'),
 created_at timestamptz not null default now(),
 check(kind='testimonial' or (metric is not null and period is not null))
);
alter table public.af_website_proof enable row level security;
revoke all on public.af_website_proof from public,anon,authenticated,service_role;
grant select,insert on public.af_website_proof to service_role;
-- Draft is not approval; no external publishing grant or executor in this release.
create trigger af_governance_audit after insert on public.af_website_proof for each row execute function public.af_governance_audit();
commit;
