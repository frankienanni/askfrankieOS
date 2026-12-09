begin;
create unique index if not exists af_portal_requests_tenant_id on public.af_portal_requests(client_id,id);
create table public.af_portal_workflow_links(
 client_id uuid not null,request_id uuid not null,workflow_id uuid not null,created_at timestamptz not null default now(),
 primary key(client_id,request_id),unique(client_id,workflow_id),
 foreign key(client_id,request_id) references public.af_portal_requests(client_id,id),
 foreign key(client_id,workflow_id) references public.af_workflows(client_id,id)
);
alter table public.af_portal_workflow_links enable row level security;
revoke all on public.af_portal_workflow_links from public,anon,authenticated,service_role;
grant select,insert on public.af_portal_workflow_links to service_role;
create or replace function public.af_portal_workflow_create(p_client uuid,p_request uuid,p_version int,p_objective text,p_steps jsonb) returns uuid language plpgsql security invoker set search_path=public as $$
declare q public.af_portal_requests%rowtype; wid uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then raise exception 'Client unavailable';end if;
 select * into q from public.af_portal_requests where client_id=p_client and id=p_request and kind='service' and state in ('open','reviewing') for update;
 if not found or not public.af_portal_access(q.user_id,p_client,q.module) then raise exception 'Request unavailable or entitlement expired';end if;
 if exists(select 1 from public.af_portal_workflow_links where client_id=p_client and request_id=p_request) then raise exception 'Request already linked';end if;
 -- Founder supplies reviewed brief, not raw request text; the normal workflow validates every role and entitlement.
 wid:=public.af_workflow_create(p_client,p_version,p_objective,null,p_steps);
 insert into public.af_portal_workflow_links(client_id,request_id,workflow_id) values(p_client,p_request,wid);
 update public.af_portal_requests set state='reviewing' where client_id=p_client and id=p_request;
 return wid;
end $$;
revoke execute on function public.af_portal_workflow_create(uuid,uuid,int,text,jsonb) from public,anon,authenticated;
grant execute on function public.af_portal_workflow_create(uuid,uuid,int,text,jsonb) to service_role;
commit;
