begin;
-- Customer 360: separate tenant namespaces, no fingerprinting or cross-business identity graph.
create table public.af_cdp_customers(
 client_id uuid not null references public.af_clients(id),id uuid not null default gen_random_uuid(),
 account_key text not null check(account_key ~ '^[a-f0-9]{64}$'),created_at timestamptz not null default now(),
 status text not null default 'prospect' check(status in ('prospect','lead','qualified','active','at_risk','inactive','lost','reactivated','loyal')),
 marketing_suppressed boolean not null default true,status_evidence text,
 preferred_locale text check(preferred_locale ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$'),
 primary key(client_id,id),unique(client_id,account_key)
);
create table public.af_cdp_visitors(
 client_id uuid not null references public.af_clients(id),id uuid not null default gen_random_uuid(),
 token_hash text not null check(token_hash ~ '^[a-f0-9]{64}$'),customer_id uuid,
 analytics boolean not null default false,personalization boolean not null default false,
 policy_version text not null check(length(policy_version) between 1 and 100),
 consent_ref text not null check(length(consent_ref) between 1 and 200),
 consented_at timestamptz not null default now(),expires_at timestamptz not null,
 linked_at timestamptz,browser_locale text check(browser_locale ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$'),
 selected_locale text check(selected_locale ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$'),
 primary key(client_id,id),unique(client_id,token_hash),
 foreign key(client_id,customer_id) references public.af_cdp_customers(client_id,id) on delete cascade,
 check(expires_at>consented_at and expires_at<=consented_at+interval '180 days'),
 check(analytics or personalization),check((customer_id is null)=(linked_at is null))
);
create table public.af_cdp_touches(
 client_id uuid not null,visitor_id uuid not null,event_key text not null check(event_key ~ '^[a-f0-9]{64}$'),
 session_key text not null check(session_key ~ '^[a-f0-9]{64}$'),
 channel text not null check(length(channel) between 1 and 60),campaign text not null check(length(campaign) between 1 and 100),
 creative text check(length(creative)<=100),occurred_at timestamptz not null,created_at timestamptz not null default now(),
 primary key(client_id,event_key),foreign key(client_id,visitor_id) references public.af_cdp_visitors(client_id,id) on delete cascade
);
create index af_cdp_touch_lookup on public.af_cdp_touches(client_id,visitor_id,occurred_at);
create table public.af_cdp_conversions(
 client_id uuid not null,customer_id uuid not null,event_key text not null check(event_key ~ '^[a-f0-9]{64}$'),
 kind text not null check(kind in ('first_payment','ftd','repeat_payment','reactivation','refund')),
 occurred_at timestamptz not null,recorded_at timestamptz not null default now(),
 amount_eur numeric(14,2) not null check(amount_eur>=0),revenue_eur numeric(14,2) not null check(revenue_eur>=0),
 source_ref text not null check(length(source_ref) between 1 and 200),
 primary key(client_id,event_key),foreign key(client_id,customer_id) references public.af_cdp_customers(client_id,id) on delete cascade,
 check(kind<>'ftd' or revenue_eur=0),check(kind<>'refund' or revenue_eur=0)
);
-- One first economic acquisition per account, not per device or channel.
create unique index af_cdp_one_first on public.af_cdp_conversions(client_id,customer_id) where kind in ('first_payment','ftd');
create table public.af_cdp_sentiment(
 client_id uuid not null,customer_id uuid not null,event_key text not null check(event_key ~ '^[a-f0-9]{64}$'),
 label text not null check(label in ('positive','neutral','negative','mixed','unknown')),
 source_kind text not null check(source_kind in ('declared_feedback','consented_survey','reviewed_support')),
 locale text check(locale ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$'),
 source_ref text not null check(length(source_ref) between 1 and 200),occurred_at timestamptz not null,
 primary key(client_id,event_key),foreign key(client_id,customer_id) references public.af_cdp_customers(client_id,id) on delete cascade
);
create table public.af_cdp_status_history(
 id uuid primary key default gen_random_uuid(),client_id uuid not null,customer_id uuid not null,
 status text not null check(status in ('prospect','lead','qualified','active','at_risk','inactive','lost','reactivated','loyal')),
 suppressed boolean not null,evidence_ref text not null check(length(evidence_ref) between 1 and 200),
 recorded_at timestamptz not null default now(),foreign key(client_id,customer_id) references public.af_cdp_customers(client_id,id) on delete cascade
);
create table public.af_cdp_costs(
 client_id uuid not null references public.af_clients(id),event_key text not null check(event_key ~ '^[a-f0-9]{64}$'),
 day date not null,channel text not null check(length(channel) between 1 and 60),campaign text not null check(length(campaign) between 1 and 100),
 category text not null check(category in ('media','service','other')),amount_eur numeric(14,2) not null check(amount_eur>=0),
 source_ref text not null check(length(source_ref) between 1 and 200),primary key(client_id,event_key)
);
-- No generic audit trigger copying pseudonymous data into permanent reports.
do $$ declare t text;begin
 foreach t in array array['af_cdp_customers','af_cdp_visitors','af_cdp_touches','af_cdp_conversions','af_cdp_sentiment','af_cdp_status_history','af_cdp_costs'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert,delete on public.%I to service_role',t);
 end loop;
end $$;
grant update(status,marketing_suppressed,status_evidence,preferred_locale) on public.af_cdp_customers to service_role;
grant update(customer_id,linked_at,browser_locale,selected_locale) on public.af_cdp_visitors to service_role;
create or replace function public.af_cdp_link(p_client uuid,p_token text,p_account text) returns uuid language plpgsql security invoker set search_path=public as $$
declare v public.af_cdp_visitors%rowtype; c uuid;
begin
 select * into v from public.af_cdp_visitors where client_id=p_client and token_hash=p_token and expires_at>now() and analytics for update;
 if not found then return null;end if;
 select id into c from public.af_cdp_customers where client_id=p_client and account_key=p_account;
 if v.customer_id is not null then return case when v.customer_id=c then c else null end;end if;
 if c is null then insert into public.af_cdp_customers(client_id,account_key) values(p_client,p_account) on conflict do nothing; select id into c from public.af_cdp_customers where client_id=p_client and account_key=p_account;end if;
 update public.af_cdp_visitors set customer_id=c,linked_at=now() where client_id=p_client and id=v.id;
 return c;
end $$;
create or replace function public.af_cdp_touch(p_client uuid,p_token text,p_event text,p_session text,p_channel text,p_campaign text,p_creative text,p_at timestamptz) returns boolean language plpgsql security invoker set search_path=public as $$
declare v public.af_cdp_visitors%rowtype;
begin
 select * into v from public.af_cdp_visitors where client_id=p_client and token_hash=p_token and expires_at>now() and analytics for update;
 if not found or p_at is null or p_at<v.consented_at or p_at>now()+interval '1 minute' or p_at<now()-interval '1 day' then return false;end if;
 insert into public.af_cdp_touches(client_id,visitor_id,event_key,session_key,channel,campaign,creative,occurred_at) values(p_client,v.id,p_event,p_session,p_channel,p_campaign,p_creative,p_at) on conflict do nothing;
 return exists(select 1 from public.af_cdp_touches where client_id=p_client and event_key=p_event and visitor_id=v.id and session_key=p_session and channel=p_channel and campaign=p_campaign and creative is not distinct from p_creative and occurred_at=p_at);
end $$;
create or replace function public.af_cdp_status(p_client uuid,p_customer uuid,p_status text,p_suppressed boolean,p_ref text) returns boolean language plpgsql security invoker set search_path=public as $$
begin
 update public.af_cdp_customers set status=p_status,marketing_suppressed=p_suppressed,status_evidence=p_ref where client_id=p_client and id=p_customer;
 if not found then return false;end if;
 insert into public.af_cdp_status_history(client_id,customer_id,status,suppressed,evidence_ref) values(p_client,p_customer,p_status,p_suppressed,p_ref);return true;
end $$;
-- Expired browser permissions and their linked activity are removed; commercial records follow separate retention.
create or replace function public.af_cdp_expire() returns integer language plpgsql security invoker set search_path=public as $$
declare n integer;
begin
 delete from public.af_cdp_visitors where expires_at<=now();get diagnostics n=row_count;
 delete from public.af_cdp_sentiment s where s.occurred_at<now()-interval '180 days' or not exists(select 1 from public.af_cdp_visitors v where v.client_id=s.client_id and v.customer_id=s.customer_id and v.personalization and v.expires_at>now());
 return n;
end $$;
revoke execute on function public.af_cdp_link(uuid,text,text),public.af_cdp_touch(uuid,text,text,text,text,text,text,timestamptz),public.af_cdp_status(uuid,uuid,text,boolean,text),public.af_cdp_expire() from public,anon,authenticated;
grant execute on function public.af_cdp_link(uuid,text,text),public.af_cdp_touch(uuid,text,text,text,text,text,text,timestamptz),public.af_cdp_status(uuid,uuid,text,boolean,text),public.af_cdp_expire() to service_role;
commit;
