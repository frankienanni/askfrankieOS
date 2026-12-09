begin;
-- Only Client 000 can use its own website editorial bridge.
create table public.af_website_article_transfers(
 client_id uuid not null check(client_id='00000000-0000-4000-8000-000000000000'),revision_id uuid not null,
 state text not null default 'running' check(state in ('running','staged','uncertain')),
 permission_ref text not null check(length(permission_ref) between 1 and 500),receipt jsonb,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(client_id,revision_id),foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id)
);
alter table public.af_website_article_transfers enable row level security;
revoke all on public.af_website_article_transfers from public,anon,authenticated,service_role;
grant select,insert,update(state,receipt,updated_at) on public.af_website_article_transfers to service_role;
create trigger af_governance_audit after insert or update on public.af_website_article_transfers for each row execute function public.af_governance_audit();
create or replace function public.af_article_transfer_claim(p_revision uuid,p_permission text) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid:='00000000-0000-4000-8000-000000000000';
begin
 perform 1 from public.af_clients where id=c and status='active' for update;
 if not found or not public.af_release_ready(c,p_revision) then return false;end if;
 if not exists(select 1 from public.af_release_revisions r join public.af_os_jobs j on j.client_id=r.client_id and j.id=r.job_id where r.client_id=c and r.id=p_revision and j.role in ('creative','marketing')) then return false;end if;
 insert into public.af_website_article_transfers(client_id,revision_id,permission_ref) values(c,p_revision,p_permission) on conflict do nothing;
 return found;
end $$;
revoke execute on function public.af_article_transfer_claim(uuid,text) from public,anon,authenticated;
grant execute on function public.af_article_transfer_claim(uuid,text) to service_role;
commit;
