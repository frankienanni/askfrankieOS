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
commit;
