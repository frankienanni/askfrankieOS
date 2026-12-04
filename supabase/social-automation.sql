-- Additive migration. Run in Supabase SQL editor before deploying.
create table if not exists public.af_social_work (
 id uuid primary key default gen_random_uuid(),
 client text not null check(length(client) between 1 and 100),
 kind text not null check(kind in ('render','publish','reply')),
 state text not null default 'draft' check(state in ('draft','queued','running','waiting','done','failed','uncertain','cancelled')),
 payload jsonb not null,
 result jsonb not null default '{}'::jsonb,
 scheduled_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 approved_at timestamptz,
 error text,
 check(state in ('draft','cancelled') or approved_at is not null)
);
create index if not exists af_social_work_due on public.af_social_work(state,scheduled_at);
create table if not exists public.af_social_leads (
 id uuid primary key default gen_random_uuid(),
 client text not null,
 source text not null,
 campaign text not null,
 contact text not null,
 status text not null default 'new' check(status in ('new','qualified','booked','won','lost')),
 revenue_eur numeric(12,2) not null default 0 check(revenue_eur>=0),
 created_at timestamptz not null default now()
);
create table if not exists public.af_social_events (
 id uuid primary key default gen_random_uuid(),
 client text not null, campaign text not null, channel text not null,
 event text not null check(event in ('impression','click','lead','qualified','booking','sale','cost')),
 amount numeric(12,2) not null check(amount>=0),
 observed_at timestamptz not null default now(),
 source_ref text not null,
 unique(client,channel,source_ref,event)
);
alter table public.af_social_work enable row level security;
alter table public.af_social_leads enable row level security;
alter table public.af_social_events enable row level security;
revoke all on public.af_social_work,public.af_social_leads,public.af_social_events from anon,authenticated;
grant select,insert,update on public.af_social_work,public.af_social_leads,public.af_social_events to service_role;
-- Atomic claim prevents duplicate workers. Do not retry unknown external submissions.
create or replace function public.af_social_claim()
returns setof public.af_social_work
language sql security invoker set search_path=public as $$
 update public.af_social_work set state='running',updated_at=now()
 where id=(select id from public.af_social_work
 where state in ('queued','waiting') and scheduled_at<=now()
 order by scheduled_at,id for update skip locked limit 1)
 returning *;
$$;
revoke execute on function public.af_social_claim() from public,anon,authenticated;
grant execute on function public.af_social_claim() to service_role;
