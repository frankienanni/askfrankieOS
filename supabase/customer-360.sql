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
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return null;end if;
 select * into v from public.af_cdp_visitors where client_id=p_client and token_hash=p_token and expires_at>now() and (analytics or personalization) for update;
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
-- Only source systems with verified server identity may assert economic events.
create or replace function public.af_cdp_conversion(p_client uuid,p_account text,p_event text,p_kind text,p_at timestamptz,p_amount numeric,p_revenue numeric,p_ref text) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid;
begin
 if p_at is null or p_at>now() or p_amount is null or p_revenue is null or p_amount<0 or p_revenue<0 or p_amount<>round(p_amount,2) or p_revenue<>round(p_revenue,2) or (p_kind in ('first_payment','ftd','repeat_payment','reactivation') and p_amount<=0) or (p_kind in ('ftd','refund') and p_revenue<>0) then return false;end if;
 select id into c from public.af_cdp_customers where client_id=p_client and account_key=p_account for update;
 if not found then return false;end if;
 insert into public.af_cdp_conversions(client_id,customer_id,event_key,kind,occurred_at,amount_eur,revenue_eur,source_ref) values(p_client,c,p_event,p_kind,p_at,p_amount,p_revenue,p_ref) on conflict do nothing;
 return exists(select 1 from public.af_cdp_conversions where client_id=p_client and event_key=p_event and customer_id=c and kind=p_kind and occurred_at=p_at and amount_eur=p_amount and revenue_eur=p_revenue and source_ref=p_ref);
end $$;
create or replace function public.af_cdp_feedback(p_client uuid,p_account text,p_event text,p_label text,p_source text,p_locale text,p_ref text,p_at timestamptz) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 select id into c from public.af_cdp_customers where client_id=p_client and account_key=p_account for update;
 if not found or p_at is null or p_at>now() or p_at<now()-interval '180 days' or not exists(select 1 from public.af_cdp_visitors where client_id=p_client and customer_id=c and personalization and expires_at>now() and consented_at<=p_at) then return false;end if;
 insert into public.af_cdp_sentiment(client_id,customer_id,event_key,label,source_kind,locale,source_ref,occurred_at) values(p_client,c,p_event,p_label,p_source,p_locale,p_ref,p_at) on conflict do nothing;
 return exists(select 1 from public.af_cdp_sentiment where client_id=p_client and customer_id=c and event_key=p_event and label=p_label and source_kind=p_source and locale is not distinct from p_locale and source_ref=p_ref and occurred_at=p_at);
end $$;
-- Withdrawal is account-wide for the authenticated account associated with this token.
-- Delete every linked browser identifier; do not silently regenerate it.
create or replace function public.af_cdp_withdraw(p_client uuid,p_token text) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid;
begin
 perform 1 from public.af_clients where id=p_client for update;
 select customer_id into c from public.af_cdp_visitors where client_id=p_client and token_hash=p_token;
 if not found then return true;end if;
 if c is null then delete from public.af_cdp_visitors where client_id=p_client and token_hash=p_token;
 else
 perform 1 from public.af_cdp_customers where client_id=p_client and id=c for update;
 delete from public.af_cdp_visitors where client_id=p_client and customer_id=c;
 delete from public.af_cdp_sentiment where client_id=p_client and customer_id=c;
 update public.af_cdp_customers set marketing_suppressed=true,preferred_locale=null where client_id=p_client and id=c;
 end if;
 return true;
end $$;
-- Consented touch attribution is recalculated, not an immutable causal claim.
-- Spend must be explicitly complete for the selected period before CPA is displayed.
create table public.af_cdp_cost_coverage(
 client_id uuid not null references public.af_clients(id),period_start date not null,period_end date not null,
 evidence_ref text not null check(length(evidence_ref) between 1 and 200),primary key(client_id,period_start,period_end),
 check(period_end>=period_start and period_end-period_start<=365)
);
alter table public.af_cdp_cost_coverage enable row level security;
revoke all on public.af_cdp_cost_coverage from public,anon,authenticated,service_role;
grant select,insert,delete on public.af_cdp_cost_coverage to service_role;
create or replace function public.af_cdp_attribution(p_client uuid,p_start date,p_end date,p_model text,p_window integer) returns jsonb language sql stable security invoker set search_path=public as $$
 with params as (select p_start::timestamp at time zone 'UTC' as lo,(p_end+1)::timestamp at time zone 'UTC' as hi where p_end>=p_start and p_end-p_start<=365 and p_window between 1 and 90 and p_model in ('first','last','linear','position')),
 conv as (select c.* from public.af_cdp_conversions c,params where c.client_id=p_client and c.occurred_at>=lo and c.occurred_at<hi and c.kind in ('first_payment','ftd')),
 ranked as (select c.event_key,c.kind,c.revenue_eur,t.channel,t.campaign,
 row_number() over(partition by c.event_key order by t.occurred_at,t.event_key) rn,count(t.event_key) over(partition by c.event_key) n
 from conv c left join lateral (select t.* from public.af_cdp_touches t join public.af_cdp_visitors v on v.client_id=t.client_id and v.id=t.visitor_id where t.client_id=c.client_id and v.customer_id=c.customer_id and v.analytics and v.expires_at>now() and v.linked_at<=c.recorded_at and t.occurred_at<=c.occurred_at and t.occurred_at>=c.occurred_at-make_interval(days=>p_window)) t on true),
 weighted as (select *,case when n<=1 then 1::numeric when p_model='first' then case when rn=1 then 1 else 0 end when p_model='last' then case when rn=n then 1 else 0 end when p_model='linear' then 1::numeric/n when n=2 then 0.5 when rn=1 or rn=n then 0.4 else 0.2/(n-2) end weight from ranked),
 credits as (select coalesce(channel,'unattributed') channel,coalesce(campaign,'unattributed') campaign,sum(weight) acquisitions,sum(weight) filter(where kind='ftd') ftd,sum(weight*revenue_eur) revenue from weighted where weight>0 group by 1,2),
 costs as (select c.channel,c.campaign,sum(c.amount_eur) total_cost,sum(c.amount_eur) filter(where category='media') media from public.af_cdp_costs c,params where c.client_id=p_client and c.day between p_start and p_end group by 1,2),
 coverage as (select exists(select 1 from public.af_cdp_cost_coverage where client_id=p_client and period_start=p_start and period_end=p_end) complete),
 groups as (select coalesce(a.channel,b.channel) channel,coalesce(a.campaign,b.campaign) campaign,coalesce(a.acquisitions,0) acquisitions,coalesce(a.ftd,0) ftd,coalesce(a.revenue,0) attributed_first_revenue,b.media,b.total_cost,
 case when (select complete from coverage) and b.media is not null and a.acquisitions>0 then b.media/a.acquisitions end cpa,
 case when (select complete from coverage) and b.media is not null and a.ftd>0 then b.media/a.ftd end cpftd,
 case when (select complete from coverage) and b.total_cost is not null and a.acquisitions>0 then b.total_cost/a.acquisitions end cac,
 case when (select complete from coverage) and b.media>0 then a.revenue/b.media end first_revenue_roas
 from credits a full join costs b using(channel,campaign))
 select jsonb_build_object('model',p_model,'window_days',p_window,'cost_coverage_attested',(select complete from coverage),'first_acquisitions',(select count(*) from conv),'ftd',(select count(*) from conv where kind='ftd'),'rows',coalesce((select jsonb_agg(to_jsonb(g) order by channel,campaign) from groups g),'[]'::jsonb),'scope','UTC period conversion counts vs spend in same period; consent-limited attribution, not incremental lift; deposits excluded from revenue');
$$;
-- Language cohort output is aggregate only and minimum ten distinct customers.
create or replace function public.af_cdp_language_cohorts(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 with eligible as (select c.id,c.status,coalesce(c.preferred_locale,v.selected_locale,v.browser_locale,'unknown') locale
 from public.af_cdp_customers c join lateral(select selected_locale,browser_locale from public.af_cdp_visitors v where v.client_id=c.client_id and v.customer_id=c.id and v.personalization and v.expires_at>now() order by v.consented_at desc,v.id limit 1) v on true
 where c.client_id=p_client and not c.marketing_suppressed),
 g as (select locale,count(*) customers,count(*) filter(where status in ('active','reactivated','loyal')) active from eligible group by locale having count(*)>=10)
 select coalesce(jsonb_agg(to_jsonb(g) order by locale),'[]'::jsonb) from g;
$$;
revoke execute on function public.af_cdp_conversion(uuid,text,text,text,timestamptz,numeric,numeric,text),public.af_cdp_feedback(uuid,text,text,text,text,text,text,timestamptz),public.af_cdp_withdraw(uuid,text),public.af_cdp_attribution(uuid,date,date,text,integer),public.af_cdp_language_cohorts(uuid) from public,anon,authenticated;
grant execute on function public.af_cdp_conversion(uuid,text,text,text,timestamptz,numeric,numeric,text),public.af_cdp_feedback(uuid,text,text,text,text,text,text,timestamptz),public.af_cdp_withdraw(uuid,text),public.af_cdp_attribution(uuid,date,date,text,integer),public.af_cdp_language_cohorts(uuid) to service_role;
-- Aggregate only: status is a documented commercial state, not inferred emotion.
create or replace function public.af_cdp_lifecycle_summary(p_client uuid,p_start date,p_end date) returns jsonb language sql stable security invoker set search_path=public as $$
 with c as (select * from public.af_cdp_customers where client_id=p_client),
 status_counts as (select status,count(*) customers from c group by status),
 money as (select count(*) filter(where kind='first_payment') first_payments,count(*) filter(where kind='ftd') ftd,count(*) filter(where kind='reactivation') reactivation_events,count(distinct customer_id) filter(where kind='reactivation') reactivated_customers,count(distinct customer_id) filter(where kind='repeat_payment') repeat_customers,coalesce(sum(revenue_eur),0) recorded_gross_revenue,coalesce(sum(amount_eur) filter(where kind='refund'),0) recorded_refund_amount from public.af_cdp_conversions where client_id=p_client and occurred_at>=p_start::timestamp at time zone 'UTC' and occurred_at<(p_end+1)::timestamp at time zone 'UTC'),
 latest as (select distinct on(s.customer_id) s.customer_id,s.label from public.af_cdp_sentiment s where s.client_id=p_client and s.occurred_at>=now()-interval '90 days' and exists(select 1 from public.af_cdp_visitors v where v.client_id=s.client_id and v.customer_id=s.customer_id and v.personalization and v.expires_at>now()) order by s.customer_id,s.occurred_at desc,s.event_key),
 sentiment as (select label,count(*) customers from latest group by label having count(*)>=10),
 spend as (select sum(amount_eur) total,sum(amount_eur) filter(where category='media') media from public.af_cdp_costs where client_id=p_client and day between p_start and p_end),
 cov as (select exists(select 1 from public.af_cdp_cost_coverage where client_id=p_client and period_start=p_start and period_end=p_end) complete)
 select jsonb_build_object('status_current',coalesce((select jsonb_agg(to_jsonb(s)) from status_counts s),'[]'::jsonb),'period_conversions',(select to_jsonb(m) from money m),'sentiment_last_90_days_min_10',coalesce((select jsonb_agg(to_jsonb(s)) from sentiment s),'[]'::jsonb),'cost_coverage_attested',(select complete from cov),'media_spend',(select media from spend),'total_acquisition_spend',(select total from spend),
 'period_cpa',(select case when cov.complete and money.first_payments+money.ftd>0 and spend.total is not null then spend.media/(money.first_payments+money.ftd) end from cov,money,spend),
 'period_cpftd',(select case when cov.complete and money.ftd>0 and spend.total is not null then spend.media/money.ftd end from cov,money,spend),
 'period_cac',(select case when cov.complete and money.first_payments+money.ftd>0 and spend.total is not null then spend.total/(money.first_payments+money.ftd) end from cov,money,spend),
 'scope','Recorded customer state and EUR event totals only. Spend must be acquisition-specific; not a churn denominator, net profit or causal attribution. Sentiment suppressed for small groups.');
$$;
revoke execute on function public.af_cdp_lifecycle_summary(uuid,date,date) from public,anon,authenticated;
grant execute on function public.af_cdp_lifecycle_summary(uuid,date,date) to service_role;
-- Private founder view; no credential hashes, browser tokens or raw feedback text.
create or replace function public.af_cdp_customer_overview(p_client uuid,p_offset integer) returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id),'[]'::jsonb) from (
 select c.id,c.created_at,c.status,c.marketing_suppressed,
 case when v.id is not null then coalesce(c.preferred_locale,v.selected_locale,v.browser_locale) end locale,
 case when v.id is null then 'no_current_permission' when c.preferred_locale is not null then 'declared' when v.selected_locale is not null then 'site_selection' when v.browser_locale is not null then 'browser_preference' else 'unknown' end locale_source,
 coalesce(s.label,'unknown') recent_sentiment,s.occurred_at sentiment_observed_at,
 (select min(occurred_at) from public.af_cdp_conversions e where e.client_id=c.client_id and e.customer_id=c.id and e.kind in ('ftd','first_payment')) first_acquisition_at,
 (select count(*) from public.af_cdp_conversions e where e.client_id=c.client_id and e.customer_id=c.id and e.kind in ('repeat_payment','reactivation')) subsequent_payment_events
 from public.af_cdp_customers c left join lateral(select id,selected_locale,browser_locale from public.af_cdp_visitors v where v.client_id=c.client_id and v.customer_id=c.id and v.personalization and v.expires_at>now() order by v.consented_at desc,v.id limit 1) v on true
 left join lateral(select label,occurred_at from public.af_cdp_sentiment s where s.client_id=c.client_id and s.customer_id=c.id and v.id is not null and s.occurred_at>=now()-interval '90 days' order by occurred_at desc,event_key limit 1) s on true
 where c.client_id=p_client order by c.created_at desc,c.id limit 100 offset greatest(0,least(p_offset,100000))) x;
$$;
-- Any added/deleted cost invalidates a prior attestation covering that day.
create or replace function public.af_cdp_cost_changed() returns trigger language plpgsql security invoker set search_path=public as $$
begin
 if tg_op='DELETE' then delete from public.af_cdp_cost_coverage where client_id=old.client_id and old.day between period_start and period_end;return old;end if;
 delete from public.af_cdp_cost_coverage where client_id=new.client_id and new.day between period_start and period_end;return new;
end $$;
create trigger af_cdp_cost_changed after insert or delete on public.af_cdp_costs for each row execute function public.af_cdp_cost_changed();
revoke execute on function public.af_cdp_customer_overview(uuid,integer),public.af_cdp_cost_changed() from public,anon,authenticated;
grant execute on function public.af_cdp_customer_overview(uuid,integer),public.af_cdp_cost_changed() to service_role;
-- Any later cost change invalidates prior completeness attestations for affected periods.
create or replace function public.af_cdp_cost_changed() returns trigger language plpgsql security invoker set search_path=public as $$
begin
 if tg_op in ('INSERT','UPDATE') then delete from public.af_cdp_cost_coverage where client_id=new.client_id and new.day between period_start and period_end;end if;
 if tg_op in ('DELETE','UPDATE') then delete from public.af_cdp_cost_coverage where client_id=old.client_id and old.day between period_start and period_end;end if;
 return null;
end $$;
create trigger af_cdp_cost_changed after insert or update or delete on public.af_cdp_costs for each row execute function public.af_cdp_cost_changed();
-- Declared language updates are atomic with revocation; no stale permission check in the HTTP layer.
create or replace function public.af_cdp_preference(p_client uuid,p_account text,p_locale text) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 select id into c from public.af_cdp_customers where client_id=p_client and account_key=p_account for update;
 if not found or not exists(select 1 from public.af_cdp_visitors where client_id=p_client and customer_id=c and personalization and expires_at>now()) then return false;end if;
 update public.af_cdp_customers set preferred_locale=p_locale where client_id=p_client and id=c;return true;
end $$;
-- Expire declared preferences when there is no remaining permission.
create or replace function public.af_cdp_expire() returns integer language plpgsql security invoker set search_path=public as $$
declare n integer;
begin
 delete from public.af_cdp_visitors where expires_at<=now();get diagnostics n=row_count;
 delete from public.af_cdp_sentiment s where s.occurred_at<now()-interval '180 days' or not exists(select 1 from public.af_cdp_visitors v where v.client_id=s.client_id and v.customer_id=s.customer_id and v.personalization and v.expires_at>now());
 update public.af_cdp_customers c set preferred_locale=null,marketing_suppressed=true where not exists(select 1 from public.af_cdp_visitors v where v.client_id=c.client_id and v.customer_id=c.id and v.personalization and v.expires_at>now()) and (c.preferred_locale is not null or not c.marketing_suppressed);
 return n;
end $$;
revoke execute on function public.af_cdp_cost_changed(),public.af_cdp_preference(uuid,text,text) from public,anon,authenticated;
grant execute on function public.af_cdp_cost_changed(),public.af_cdp_preference(uuid,text,text) to service_role;
commit;
