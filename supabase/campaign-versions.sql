-- Run after social-automation.sql. Immutable campaign versions shared by all editorial jobs.
create table if not exists public.af_campaign_versions(
 client text not null check(length(client) between 1 and 100),
 campaign text not null check(length(campaign) between 1 and 100),
 brief jsonb not null check(jsonb_typeof(brief)='object'),
 created_at timestamptz not null default now(),
 primary key(client,campaign)
);
alter table public.af_campaign_versions enable row level security;
revoke all on public.af_campaign_versions from public,anon,authenticated;
grant select,insert on public.af_campaign_versions to service_role;
create or replace function public.af_campaign_register(p_client text,p_campaign text,p_brief jsonb)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 insert into public.af_campaign_versions(client,campaign,brief) values(p_client,p_campaign,p_brief)
 on conflict(client,campaign) do nothing;
 return exists(select 1 from public.af_campaign_versions where client=p_client and campaign=p_campaign and brief=p_brief);
end;
$$;
revoke execute on function public.af_campaign_register(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.af_campaign_register(text,text,jsonb) to service_role;
