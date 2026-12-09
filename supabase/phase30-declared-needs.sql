begin;
-- Customer-stated service needs, not inferred personal attributes. Separate purpose and short expiry.
create table public.af_cdp_declared_needs(
 client_id uuid not null,visitor_id uuid not null,
 interest text not null check(interest in ('technology','food','home','travel','arts','sports','education','business','fashion','other','unknown')),
 goal text not null check(goal in ('quality','convenience','value','reliability','design','service','other','unknown')),
 budget_band text not null check(budget_band in ('entry','mid','premium','undecided','unknown')),
 barrier text not null check(barrier in ('price','availability','trust','timing','complexity','other','unknown')),
 notice_version text not null check(notice_version ~ '^[A-Za-z0-9._:-]{1,100}$'),
 consent_ref text not null check(consent_ref ~ '^[a-f0-9]{64}$'),
 recorded_at timestamptz not null default now(),expires_at timestamptz not null,
 primary key(client_id,visitor_id),foreign key(client_id,visitor_id) references public.af_cdp_visitors(client_id,id) on delete cascade,
 check(expires_at>recorded_at and expires_at<=recorded_at+interval '90 days')
);
alter table public.af_cdp_declared_needs enable row level security;
revoke all on public.af_cdp_declared_needs from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.af_cdp_declared_needs to service_role;
create or replace function public.af_cdp_save_needs(p_client uuid,p_token text,p_account text,p_interest text,p_goal text,p_budget text,p_barrier text,p_notice text,p_ref text) returns boolean language plpgsql security invoker set search_path=public as $$
declare v public.af_cdp_visitors%rowtype;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 select x.* into v from public.af_cdp_visitors x join public.af_cdp_customers c on c.client_id=x.client_id and c.id=x.customer_id where x.client_id=p_client and x.token_hash=p_token and c.account_key=p_account and not c.marketing_suppressed and x.personalization and x.expires_at>now() for update of x;
 if not found then return false;end if;
 insert into public.af_cdp_declared_needs(client_id,visitor_id,interest,goal,budget_band,barrier,notice_version,consent_ref,recorded_at,expires_at)
 values(p_client,v.id,p_interest,p_goal,p_budget,p_barrier,p_notice,p_ref,now(),least(v.expires_at,now()+interval '90 days'))
 on conflict(client_id,visitor_id) do update set interest=excluded.interest,goal=excluded.goal,budget_band=excluded.budget_band,barrier=excluded.barrier,notice_version=excluded.notice_version,consent_ref=excluded.consent_ref,recorded_at=excluded.recorded_at,expires_at=excluded.expires_at;
 return true;
end $$;
create or replace function public.af_cdp_delete_needs(p_client uuid,p_token text) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid;
begin
 perform 1 from public.af_clients where id=p_client for update;
 select customer_id into c from public.af_cdp_visitors where client_id=p_client and token_hash=p_token;
 if found and c is not null then
 delete from public.af_cdp_declared_needs n using public.af_cdp_visitors v where n.client_id=p_client and v.client_id=n.client_id and v.id=n.visitor_id and v.customer_id=c;
 end if;
 return true;
end $$;
-- One latest valid declaration per verified customer, each report dimension independently.
create or replace function public.af_cdp_needs_report(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 with latest as (select distinct on(v.customer_id) v.customer_id,n.interest,n.goal,n.budget_band,n.barrier from public.af_cdp_declared_needs n join public.af_cdp_visitors v on v.client_id=n.client_id and v.id=n.visitor_id join public.af_cdp_customers c on c.client_id=v.client_id and c.id=v.customer_id
 where n.client_id=p_client and v.personalization and v.expires_at>now() and n.expires_at>now() and not c.marketing_suppressed order by v.customer_id,n.recorded_at desc,v.id),
 counts as (select k.dimension,k.category,count(*) respondents from latest l cross join lateral(values('interest',l.interest),('purchase_goal',l.goal),('purchase_budget',l.budget_band),('purchase_barrier',l.barrier)) k(dimension,category) group by 1,2 having count(*)>=20)
 select coalesce(jsonb_agg(to_jsonb(c) order by dimension,category),'[]'::jsonb) from counts c;
$$;
-- Delete old declarations even if visitor cookie has a later expiry.
create or replace function public.af_cdp_expire_needs() returns integer language plpgsql security invoker set search_path=public as $$
declare n int;
begin
 delete from public.af_cdp_declared_needs d where d.expires_at<=now() or not exists(select 1 from public.af_cdp_visitors v join public.af_cdp_customers c on c.client_id=v.client_id and c.id=v.customer_id where v.client_id=d.client_id and v.id=d.visitor_id and v.personalization and v.expires_at>now() and not c.marketing_suppressed);get diagnostics n=row_count;return n;
end $$;
revoke execute on function public.af_cdp_save_needs(uuid,text,text,text,text,text,text,text,text),public.af_cdp_delete_needs(uuid,text),public.af_cdp_needs_report(uuid),public.af_cdp_expire_needs() from public,anon,authenticated;
grant execute on function public.af_cdp_save_needs(uuid,text,text,text,text,text,text,text,text),public.af_cdp_delete_needs(uuid,text),public.af_cdp_needs_report(uuid),public.af_cdp_expire_needs() to service_role;
-- One account at a time for authorized human service review; no bulk export or identifiers in the response.
create or replace function public.af_cdp_customer_needs(p_client uuid,p_customer uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select to_jsonb(x) from (
 select d.interest,d.goal,d.budget_band,d.barrier,d.recorded_at,d.expires_at,'customer_declared'::text as source
 from public.af_cdp_declared_needs d join public.af_cdp_visitors v on v.client_id=d.client_id and v.id=d.visitor_id
 join public.af_cdp_customers c on c.client_id=v.client_id and c.id=v.customer_id
 where c.client_id=p_client and c.id=p_customer and v.personalization and v.expires_at>now() and d.expires_at>now() and not c.marketing_suppressed
 order by d.recorded_at desc,v.id limit 1) x;
$$;
revoke execute on function public.af_cdp_customer_needs(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_cdp_customer_needs(uuid,uuid) to service_role;
commit;
