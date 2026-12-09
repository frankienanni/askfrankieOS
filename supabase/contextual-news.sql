begin;
-- Scheduled discovery of unverified public news metadata, not sentiment or an approved campaign.
create table public.af_contextual_news_receipts(
 client_id uuid not null references public.af_clients(id),source_url text not null check(length(source_url) between 8 and 1000),
 signal_id uuid not null,created_at timestamptz not null default now(),primary key(client_id,source_url),
 foreign key(client_id,signal_id) references public.af_market_signals(client_id,id)
);
alter table public.af_contextual_news_receipts enable row level security;
revoke all on public.af_contextual_news_receipts from public,anon,authenticated,service_role;
grant select,insert on public.af_contextual_news_receipts to service_role;
create or replace function public.af_contextual_news_ingest(p_client uuid,p_title text,p_url text,p_seen date,p_country text,p_language text,p_topic text,p_region text)
returns boolean language plpgsql security invoker set search_path=public as $$
declare today date:=(now() at time zone 'UTC')::date; sid uuid;
begin
 if p_title is null or length(trim(p_title)) not between 1 and 200 or p_url is null or length(p_url) not between 8 and 1000 or p_url !~ '^https://[^/?#[:space:]@]+(/[^?#[:space:]]*)?$'
 or p_seen is null or p_seen>today or p_seen<today-7 or p_country is null or length(p_country)>80 or p_language is null or length(p_language)>40
 or p_topic is null or p_topic not in ('energy','tourism','retail','technology','transport','weather','business','housing','food','education','healthcare','employment','environment','culture','commerce')
 or p_region is null or p_region !~ '^(malta|international|[A-Z]{2})$' then return false;end if;
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return false;end if;
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found or not public.af_service_entitled(p_client,'marketing') or not exists(select 1 from public.af_client_governance where client_id=p_client and not ai_paused and lifecycle not in ('offboarding','closed') and daily_ai_calls<>0) then return false;end if;
 if exists(select 1 from public.af_contextual_news_receipts where client_id=p_client and source_url=p_url)
 or exists(select 1 from public.af_market_signals where client_id=p_client and source_url=p_url) then return false;end if;
 insert into public.af_market_signals(client_id,category,title,source_url,observed_on,review_by,evidence,hypothesis)
 values(p_client,'market_demand',trim(p_title),p_url,p_seen,p_seen+7,
 'GDELT news discovery metadata; indexed UTC date '||p_seen::text||'; publisher country '||p_country||'; language '||p_language||'; watch topic '||p_topic||'; requested geography '||p_region||'. Event date unknown. Source, local relevance, and sentiment NOT verified.',
 'Verify source, actual event date and local relevance, then independently obtain aggregate sentiment and assess approved client offering. No campaign or commercial claim is authorised.')
 returning id into sid;
 insert into public.af_contextual_news_receipts(client_id,source_url,signal_id) values(p_client,p_url,sid);
 return true;
end $$;
revoke execute on function public.af_contextual_news_ingest(uuid,text,text,date,text,text,text,text) from public,anon,authenticated;
grant execute on function public.af_contextual_news_ingest(uuid,text,text,date,text,text,text,text) to service_role;
-- One bounded, atomic database call per tenant and public query.
create or replace function public.af_contextual_news_ingest_batch(p_client uuid,p_topic text,p_region text,p_items jsonb)
returns integer language plpgsql security invoker set search_path=public as $$
declare item jsonb; inserted int:=0;
begin
 if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)>10 then return 0;end if;
 for item in select value from jsonb_array_elements(p_items) loop
 if jsonb_typeof(item) is distinct from 'object' or coalesce(item->>'seen_on','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then continue;end if;
 if public.af_contextual_news_ingest(p_client,item->>'title',item->>'url',(item->>'seen_on')::date,item->>'country',item->>'language',p_topic,p_region) then inserted:=inserted+1;end if;
 end loop;
 return inserted;
end $$;
revoke execute on function public.af_contextual_news_ingest_batch(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.af_contextual_news_ingest_batch(uuid,text,text,jsonb) to service_role;
commit;
