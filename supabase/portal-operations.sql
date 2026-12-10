-- Apply after client-portal.sql. Controls apply to new AI admissions, not in-flight external calls.
begin;
create or replace function public.af_service_entitled(p_client uuid,p_role text) returns boolean language sql stable security invoker set search_path=public as $$
 select exists(select 1 from public.af_clients c where c.id=p_client and c.status='active'
 and exists(select 1 from public.af_client_governance g where g.client_id=c.id and g.lifecycle not in ('offboarding','closed'))
 and p_role in ('director','operations','marketing','creative','social','sales','developer','finance','analytics','quality','advertising','audience')
 and (c.client_no=0 or exists(select 1 from public.af_portal_contracts k where k.client_id=c.id and k.state='active' and now()>=k.starts_at and now()<k.ends_at and now()<k.paid_until
 and case p_role
 when 'director' then true when 'operations' then true when 'finance' then true when 'quality' then true
 when 'marketing' then k.modules && array['seo','social','advertising','strategy']::text[]
 when 'creative' then 'creative'=any(k.modules)
 when 'social' then 'social'=any(k.modules)
 when 'sales' then k.modules && array['crm','retention']::text[]
 when 'developer' then k.modules && array['website','commerce','integrations']::text[]
 when 'analytics' then 'analytics'=any(k.modules)
 when 'advertising' then 'advertising'=any(k.modules)
 when 'audience' then 'audience'=any(k.modules)
 else false end)));
$$;
create or replace function public.af_reserve_entitled_call(p_client uuid,p_role text,p_global_limit integer)
returns boolean language plpgsql security invoker set search_path=public as $$
begin
 -- Serialize with corporate pause and contract changes; lock in corporate->client order.
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return false;end if;
 perform 1 from public.af_clients where id=p_client for update;
 if not found or not public.af_service_entitled(p_client,p_role) then return false;end if;
 return public.af_reserve_client_call(p_client,p_global_limit);
end $$;
revoke execute on function public.af_service_entitled(uuid,text),public.af_reserve_entitled_call(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.af_service_entitled(uuid,text),public.af_reserve_entitled_call(uuid,text,integer) to service_role;
-- Do not remove the old RPC grant: the new invoker function needs it internally.
-- Contract amendments are atomic; the historical agreement remains available.
create table if not exists public.af_portal_amendments(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 prior_contract uuid not null references public.af_portal_contracts(id),replacement_contract uuid not null references public.af_portal_contracts(id),
 reason text not null check(length(reason) between 1 and 1500),created_at timestamptz not null default now(),
 unique(prior_contract),unique(replacement_contract)
);
alter table public.af_portal_amendments enable row level security;
revoke all on public.af_portal_amendments from public,anon,authenticated,service_role;
grant select,insert on public.af_portal_amendments to service_role;
create or replace function public.af_portal_amend_now(p_client uuid,p_old uuid,p_plan text,p_end timestamptz,p_renew timestamptz,p_paid timestamptz,p_basis text,p_ref text,p_modules text[],p_reason text) returns uuid language plpgsql security invoker set search_path=public as $$
declare old public.af_portal_contracts%rowtype; replacement uuid; effective timestamptz:=now();
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then raise exception 'Client unavailable';end if;
 select * into old from public.af_portal_contracts where client_id=p_client and id=p_old and state='active' and starts_at<=effective and ends_at>effective for update;
 if not found then raise exception 'Current agreement unavailable';end if;
 if p_ref=old.contract_ref then raise exception 'New signed amendment reference required';end if;
 update public.af_portal_contracts set state='cancelled' where id=old.id and client_id=p_client;
 replacement:=public.af_portal_contract_create(p_client,p_plan,effective,p_end,p_renew,p_paid,p_basis,p_ref,p_modules);
 insert into public.af_portal_amendments(client_id,prior_contract,replacement_contract,reason) values(p_client,old.id,replacement,p_reason);
 return replacement;
end $$;
revoke execute on function public.af_portal_amend_now(uuid,uuid,text,timestamptz,timestamptz,timestamptz,text,text,text[],text) from public,anon,authenticated;
grant execute on function public.af_portal_amend_now(uuid,uuid,text,timestamptz,timestamptz,timestamptz,text,text,text[],text) to service_role;
create trigger af_governance_audit after insert on public.af_portal_amendments for each row execute function public.af_governance_audit();
-- Durable in-portal renewal notices. No email delivery claim.
create table if not exists public.af_portal_notices(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 contract_id uuid not null references public.af_portal_contracts(id),deadline timestamptz not null,
 threshold_days int not null check(threshold_days in (30,14,7,1,0)),created_at timestamptz not null default now(),
 unique(contract_id,deadline,threshold_days)
);
alter table public.af_portal_notices enable row level security;
revoke all on public.af_portal_notices from public,anon,authenticated,service_role;
grant select,insert on public.af_portal_notices to service_role;
create or replace function public.af_portal_generate_notices() returns integer language plpgsql security invoker set search_path=public as $$
declare n integer;
begin
 insert into public.af_portal_notices(client_id,contract_id,deadline,threshold_days)
 select k.client_id,k.id,k.renew_by,t.days
 from public.af_portal_contracts k join public.af_clients c on c.id=k.client_id
 cross join lateral (select min(d) as days from unnest(array[30,14,7,1,0]) d where k.renew_by<=now()+d*interval '1 day') t
 where c.status='active' and k.state='active' and k.payment_basis<>'internal' and k.starts_at<=now() and k.ends_at>now() and t.days is not null
 and not exists(select 1 from public.af_portal_contracts next where next.client_id=k.client_id and next.state='active' and next.starts_at>=k.ends_at and next.paid_until>next.starts_at)
 on conflict(contract_id,deadline,threshold_days) do nothing;
 get diagnostics n=row_count;return n;
end $$;
create or replace function public.af_portal_visible_notices(p_user uuid,p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.deadline,x.created_at desc),'[]') from (
 select distinct on (n.contract_id) n.deadline,n.threshold_days,n.created_at,n.contract_id
 from public.af_portal_notices n join public.af_portal_contracts k on k.id=n.contract_id and k.client_id=n.client_id
 join public.af_clients c on c.id=n.client_id
 where n.client_id=p_client and c.status='active' and k.state='active' and k.ends_at>now()
 and exists(select 1 from public.af_portal_members m where m.client_id=p_client and m.user_id=p_user and m.enabled)
 and not exists(select 1 from public.af_portal_contracts next where next.client_id=k.client_id and next.state='active' and next.starts_at>=k.ends_at and next.paid_until>next.starts_at)
 order by n.contract_id,n.created_at desc,n.threshold_days asc limit 20) x;
$$;
revoke execute on function public.af_portal_generate_notices(),public.af_portal_visible_notices(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_portal_generate_notices(),public.af_portal_visible_notices(uuid,uuid) to service_role;

commit;
