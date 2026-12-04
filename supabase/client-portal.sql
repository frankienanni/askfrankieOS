-- Client portal: separate customer-facing projections; no access to internal agency tables.
begin;
create table if not exists public.af_portal_catalog(
 code text primary key,title text not null,description text not null
);
insert into public.af_portal_catalog values
 ('website','Website & branding','Website, branding and digital presence'),
 ('social','Social media','Editorial calendar and content review'),
 ('advertising','Global advertising','Campaigns, placements and media plans'),
 ('audience','Audience intelligence','Approved persona and market reports'),
 ('crm','CRM & acquisition','Lead and customer acquisition services'),
 ('analytics','Performance analytics','Approved KPI and results reports'),
 ('commerce','E-commerce','Online shops and marketplace development'),
 ('strategy','Business strategy','Agreed objectives and strategic deliverables'),
 ('creative','Creative production','Approved creative drafts and assets'),
 ('seo','Search optimisation','SEO and search discovery services'),
 ('retention','Customer retention','Customer satisfaction and reactivation'),
 ('integrations','Integrations & automation','Approved technical integrations')
 on conflict do nothing;
create table if not exists public.af_portal_members(
 client_id uuid not null references public.af_clients(id),user_id uuid not null references auth.users(id),
 role text not null check(role in ('viewer','client_admin')),enabled boolean not null default true,
 created_at timestamptz not null default now(),primary key(client_id,user_id)
);
create table if not exists public.af_portal_contracts(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 plan text not null check(plan in ('START','GROW','RUN','COMMERCIAL','ENTERPRISE','CUSTOM','INTERNAL')),
 starts_at timestamptz not null,ends_at timestamptz not null,renew_by timestamptz not null,paid_until timestamptz not null,
 payment_basis text not null check(payment_basis in ('confirmed_paid','approved_trial','internal')),
 contract_ref text not null check(length(contract_ref) between 1 and 500),
 modules text[] not null check(cardinality(modules) between 1 and 12),
 state text not null default 'active' check(state in ('active','suspended','cancelled')),
 created_at timestamptz not null default now(),
 check(starts_at<ends_at and renew_by>=starts_at and renew_by<=ends_at and paid_until>=starts_at and paid_until<=ends_at),
 check((plan='INTERNAL')=(payment_basis='internal')),
 check(plan<>'INTERNAL' or client_id='00000000-0000-4000-8000-000000000000')
);
create index if not exists af_portal_contract_client on public.af_portal_contracts(client_id,starts_at,ends_at);
create table if not exists public.af_portal_items(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 module text not null references public.af_portal_catalog(code),title text not null check(length(title) between 1 and 160),
 body text not null check(length(body) between 1 and 10000),kind text not null check(kind in ('report','deliverable','update','review')),
 release_ref text not null check(length(release_ref) between 1 and 500),
 visible boolean not null default true,created_at timestamptz not null default now(),unique(client_id,id)
);
create table if not exists public.af_portal_requests(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 user_id uuid not null,request_key uuid not null,kind text not null check(kind in ('service','feedback','renewal','upgrade','support')),
 module text references public.af_portal_catalog(code),item_id uuid,body text not null check(length(body) between 1 and 3000),
 state text not null default 'open' check(state in ('open','reviewing','answered','closed')),
 reply text check(length(reply)<=5000),created_at timestamptz not null default now(),
 unique(client_id,user_id,request_key),foreign key(client_id,user_id) references public.af_portal_members(client_id,user_id),
 foreign key(client_id,item_id) references public.af_portal_items(client_id,id)
);
do $$ declare t text;begin
 foreach t in array array['af_portal_catalog','af_portal_members','af_portal_contracts','af_portal_items','af_portal_requests'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
grant select on public.af_portal_catalog to service_role;
grant select,insert,update on public.af_portal_members,public.af_portal_contracts,public.af_portal_items,public.af_portal_requests to service_role;
create or replace function public.af_portal_contract_create(p_client uuid,p_plan text,p_start timestamptz,p_end timestamptz,p_renew timestamptz,p_paid timestamptz,p_basis text,p_ref text,p_modules text[]) returns uuid language plpgsql security invoker set search_path=public as $$
declare cid uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then raise exception 'Client unavailable';end if;
 if cardinality(p_modules) is null or cardinality(p_modules)<1 or cardinality(p_modules)>12 or (select count(*) from public.af_portal_catalog where code=any(p_modules))<>cardinality(p_modules) then raise exception 'Invalid modules';end if;
 if exists(select 1 from public.af_portal_contracts where client_id=p_client and state<>'cancelled' and starts_at<p_end and ends_at>p_start) then raise exception 'Overlapping contract periods';end if;
 insert into public.af_portal_contracts(client_id,plan,starts_at,ends_at,renew_by,paid_until,payment_basis,contract_ref,modules) values(p_client,p_plan,p_start,p_end,p_renew,p_paid,p_basis,p_ref,p_modules) returning id into cid;
 return cid;
end $$;
create or replace function public.af_portal_access(p_user uuid,p_client uuid,p_module text) returns boolean language sql stable security invoker set search_path=public as $$
 select exists(select 1 from public.af_portal_members m join public.af_clients c on c.id=m.client_id join public.af_portal_contracts k on k.client_id=m.client_id
 where m.user_id=p_user and m.client_id=p_client and m.enabled and m.role='client_admin' and c.status='active' and k.state='active' and now()>=k.starts_at and now()<k.ends_at and now()<k.paid_until and p_module=any(k.modules));
$$;
create or replace function public.af_portal_submit(p_user uuid,p_client uuid,p_key uuid,p_kind text,p_module text,p_item uuid,p_body text) returns uuid language plpgsql security invoker set search_path=public as $$
declare rid uuid; m public.af_portal_members%rowtype;
begin
 perform 1 from public.af_clients where id=p_client and status<>'archived' for update;
 if not found then raise exception 'Client unavailable';end if;
 select * into m from public.af_portal_members where user_id=p_user and client_id=p_client and enabled for update;
 if not found or m.role<>'client_admin' then raise exception 'Access denied';end if;
 if p_kind in ('service','feedback') then
 if not public.af_portal_access(p_user,p_client,p_module) then raise exception 'Module unavailable';end if;
 if p_kind='feedback' and not exists(select 1 from public.af_portal_items where client_id=p_client and id=p_item and module=p_module and visible) then raise exception 'Item unavailable';end if;
 elsif p_kind in ('renewal','upgrade','support') then
 if p_item is not null then raise exception 'Invalid request';end if;
 else raise exception 'Invalid request';end if;
 insert into public.af_portal_requests(client_id,user_id,request_key,kind,module,item_id,body) values(p_client,p_user,p_key,p_kind,p_module,p_item,p_body)
 on conflict(client_id,user_id,request_key) do nothing returning id into rid;
 if rid is null then select id into rid from public.af_portal_requests where client_id=p_client and user_id=p_user and request_key=p_key;end if;
 return rid;
end $$;
revoke execute on function public.af_portal_contract_create(uuid,text,timestamptz,timestamptz,timestamptz,timestamptz,text,text,text[]),public.af_portal_access(uuid,uuid,text),public.af_portal_submit(uuid,uuid,uuid,text,text,uuid,text) from public,anon,authenticated;
grant execute on function public.af_portal_contract_create(uuid,text,timestamptz,timestamptz,timestamptz,timestamptz,text,text,text[]),public.af_portal_access(uuid,uuid,text),public.af_portal_submit(uuid,uuid,uuid,text,text,uuid,text) to service_role;
do $$ declare t text;begin
 foreach t in array array['af_portal_members','af_portal_contracts','af_portal_items','af_portal_requests'] loop
 execute format('drop trigger if exists af_governance_audit on public.%I',t);
 execute format('create trigger af_governance_audit after insert or update on public.%I for each row execute function public.af_governance_audit()',t);
 end loop;
end $$;
-- Read-only projection, checked against current membership and server time on each request.
create or replace function public.af_portal_snapshot(p_user uuid,p_client uuid) returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare m public.af_portal_members%rowtype; c public.af_clients%rowtype; k public.af_portal_contracts%rowtype; allowed text[]:='{}'; catalog jsonb; items jsonb; requests jsonb;
begin
 select * into m from public.af_portal_members where user_id=p_user and client_id=p_client and enabled;
 if not found then return null;end if;
 select * into c from public.af_clients where id=p_client and status<>'archived';
 if not found then return null;end if;
 select * into k from public.af_portal_contracts where client_id=p_client and state<>'cancelled' order by (now()>=starts_at and now()<ends_at) desc,(starts_at<=now()) desc,case when starts_at<=now() then starts_at end desc,starts_at asc limit 1;
 if c.status='active' and k.state='active' and now()>=k.starts_at and now()<k.ends_at and now()<k.paid_until then allowed:=k.modules;end if;
 select coalesce(jsonb_agg(jsonb_build_object('code',code,'title',title,'description',description,'unlocked',code=any(allowed)) order by code),'[]') into catalog from public.af_portal_catalog;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into items from (select id,module,title,body,kind,created_at from public.af_portal_items where client_id=p_client and visible and module=any(allowed) order by created_at desc limit 100) x;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') into requests from (select id,kind,module,item_id,body,state,reply,created_at from public.af_portal_requests where client_id=p_client and user_id=p_user order by created_at desc limit 100) x;
 return jsonb_build_object('client',jsonb_build_object('id',c.id,'name',c.name),'role',m.role,'server_time',now(),'contract',case when k.id is null then null else jsonb_build_object('plan',k.plan,'starts_at',k.starts_at,'ends_at',k.ends_at,'renew_by',k.renew_by,'paid_until',k.paid_until,'state',k.state,'payment_basis',k.payment_basis,'renewal_deadline_passed',now()>k.renew_by) end,'catalog',catalog,'items',items,'requests',requests);
end $$;
create or replace function public.af_portal_contract_update(p_client uuid,p_contract uuid,p_paid timestamptz,p_state text) returns boolean language plpgsql security invoker set search_path=public as $$
declare n int;
begin
 perform 1 from public.af_clients where id=p_client for update;
 if not found then return false;end if;
 update public.af_portal_contracts set paid_until=p_paid,state=p_state where client_id=p_client and id=p_contract and state<>'cancelled'
 and (p_state='cancelled' or not exists(select 1 from public.af_portal_contracts other where other.client_id=p_client and other.id<>p_contract and other.state<>'cancelled' and other.starts_at<af_portal_contracts.ends_at and other.ends_at>af_portal_contracts.starts_at));
 get diagnostics n=row_count;return n=1;
end $$;
revoke execute on function public.af_portal_snapshot(uuid,uuid),public.af_portal_contract_update(uuid,uuid,timestamptz,text) from public,anon,authenticated;
grant execute on function public.af_portal_snapshot(uuid,uuid),public.af_portal_contract_update(uuid,uuid,timestamptz,text) to service_role;

-- Corporate-only overview; no internal details returned through the client endpoint.
create or replace function public.af_portal_overview() returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.client_no),'[]') from (
 select c.id as client_id,c.client_no,c.name,c.status,k.plan,k.state as contract_state,k.starts_at,k.ends_at,k.renew_by,k.paid_until,
 case when k.id is null then 'no_contract' when c.status<>'active' or k.state<>'active' then 'suspended' when now()<k.starts_at then 'scheduled' when now()>=k.ends_at then 'expired' when now()>=k.paid_until then 'payment_due' else 'active' end as access_state,
 case when k.renew_by is null then null else ceil(extract(epoch from (k.renew_by-now()))/86400)::int end as renewal_days,
 (select count(*) from public.af_portal_requests q where q.client_id=c.id and q.state in ('open','reviewing')) as open_requests,
 (select count(*) from public.af_portal_requests q where q.client_id=c.id and q.kind in ('renewal','upgrade') and q.state in ('open','reviewing')) as commercial_requests
 from public.af_clients c left join lateral (select * from public.af_portal_contracts where client_id=c.id and state<>'cancelled' order by (now()>=starts_at and now()<ends_at) desc,(starts_at<=now()) desc,case when starts_at<=now() then starts_at end desc,starts_at asc limit 1) k on true
 order by c.client_no limit 1000) x;
$$;
revoke execute on function public.af_portal_overview() from public,anon,authenticated;
grant execute on function public.af_portal_overview() to service_role;

commit;
