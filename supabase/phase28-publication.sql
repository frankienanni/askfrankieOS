begin;
-- Publication commands: one authorised publish and one irreversible withdrawal per revision.
create table public.af_article_publication_commands(
 client_id uuid not null check(client_id='00000000-0000-4000-8000-000000000000'),revision_id uuid not null,
 command text not null check(command in ('publish','withdraw')),authority_ref text not null check(length(authority_ref) between 1 and 500),
 state text not null default 'running' check(state in ('running','confirmed','uncertain')),receipt jsonb,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(client_id,revision_id,command),foreign key(client_id,revision_id) references public.af_website_article_transfers(client_id,revision_id)
);
alter table public.af_article_publication_commands enable row level security;
revoke all on public.af_article_publication_commands from public,anon,authenticated,service_role;
grant select,insert,update(state,receipt,updated_at) on public.af_article_publication_commands to service_role;
create trigger af_governance_audit after insert or update on public.af_article_publication_commands for each row execute function public.af_governance_audit();
create or replace function public.af_article_publication_claim(p_revision uuid,p_command text,p_authority text) returns boolean language plpgsql security invoker set search_path=public as $$
declare c constant uuid:='00000000-0000-4000-8000-000000000000';
begin
 perform 1 from public.af_clients where id=c for update;
 if not found or p_command not in ('publish','withdraw') or p_authority is null or length(trim(p_authority)) not between 1 and 500 then return false;end if;
 if not exists(select 1 from public.af_website_article_transfers where client_id=c and revision_id=p_revision and state='staged') then return false;end if;
 if p_command='publish' and (not public.af_release_ready(c,p_revision) or exists(select 1 from public.af_article_publication_commands where client_id=c and revision_id=p_revision and command='withdraw')) then return false;end if;
 if p_command='withdraw' and not exists(select 1 from public.af_article_publication_commands where client_id=c and revision_id=p_revision and command='publish') then return false;end if;
 insert into public.af_article_publication_commands(client_id,revision_id,command,authority_ref) values(c,p_revision,p_command,trim(p_authority)) on conflict do nothing;
 return found;
end $$;
revoke execute on function public.af_article_publication_claim(uuid,text,text) from public,anon,authenticated;
grant execute on function public.af_article_publication_claim(uuid,text,text) to service_role;
commit;
