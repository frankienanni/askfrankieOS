begin;
-- Customer-facing asset metadata never exposes internal storage paths.
create unique index af_client_assets_tenant_id on public.af_client_assets(client_id,id);
create table public.af_portal_asset_shares(
 client_id uuid not null,item_id uuid not null,asset_id uuid not null,sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 approval_ref text not null check(length(approval_ref) between 1 and 500),visible boolean not null default true,
 primary key(client_id,item_id,asset_id),foreign key(client_id,item_id) references public.af_portal_items(client_id,id),
 foreign key(client_id,asset_id) references public.af_client_assets(client_id,id)
);
-- Authenticated request throttling, fixed-minute bucket (not a perimeter DDoS solution).
create table public.af_portal_rate(
 user_id uuid not null references auth.users(id),bucket timestamptz not null,calls int not null check(calls>0),primary key(user_id,bucket)
);
create table public.af_financial_evidence(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 kind text not null check(kind in ('provider_cost','customer_receipt','supplier_cost','invoice_draft')),
 reference text not null check(length(reference) between 1 and 500),
 amount_eur numeric(12,2) not null check(amount_eur>=0),period date not null,
 evidence_ref text not null check(length(evidence_ref) between 1 and 500),created_at timestamptz not null default now(),
 unique(client_id,kind,reference)
);
do $$ declare t text;begin
 foreach t in array array['af_portal_asset_shares','af_portal_rate','af_financial_evidence'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update(visible) on public.af_portal_asset_shares to service_role;
grant update(calls),delete on public.af_portal_rate to service_role;
create trigger af_governance_audit after insert on public.af_financial_evidence for each row execute function public.af_governance_audit();
create or replace function public.af_portal_admit(p_user uuid) returns boolean language plpgsql security invoker set search_path=public as $$
declare n int;
begin
 insert into public.af_portal_rate(user_id,bucket,calls) values(p_user,date_trunc('minute',now()),1)
 on conflict(user_id,bucket) do update set calls=af_portal_rate.calls+1 where af_portal_rate.calls<30 returning calls into n;
 return n is not null;
end $$;
create or replace function public.af_portal_shared_assets(p_user uuid,p_client uuid) returns table(item_id uuid,asset_id uuid,filename text,byte_length bigint,sha256 text) language sql stable security invoker set search_path=public as $$
 select s.item_id,s.asset_id,a.filename,a.byte_length,s.sha256 from public.af_portal_asset_shares s
 join public.af_client_assets a on a.client_id=s.client_id and a.id=s.asset_id and a.sha256=s.sha256 and a.state='stored'
 join public.af_portal_items i on i.client_id=s.client_id and i.id=s.item_id and i.visible
 join public.af_clients c on c.id=s.client_id and c.status='active'
 where s.client_id=p_client and s.visible
 and exists(select 1 from public.af_portal_members m where m.user_id=p_user and m.client_id=p_client and m.enabled)
 and exists(select 1 from public.af_portal_contracts k where k.client_id=p_client and k.state='active' and now()>=k.starts_at and now()<k.ends_at and now()<k.paid_until and i.module=any(k.modules))
 limit 200;
$$;
revoke execute on function public.af_portal_admit(uuid),public.af_portal_shared_assets(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_portal_admit(uuid),public.af_portal_shared_assets(uuid,uuid) to service_role;
commit;
