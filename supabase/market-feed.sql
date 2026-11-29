begin;
-- Official public-source intake, separate from verified commercial conclusions.
create table public.af_market_feed_receipts(
 source_key text not null check(source_key='eurostat_catalogue'),fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 client_id uuid not null references public.af_clients(id) check(client_id='00000000-0000-4000-8000-000000000000'),
 signal_id uuid not null,created_at timestamptz not null default now(),primary key(source_key,fingerprint),
 foreign key(client_id,signal_id) references public.af_market_signals(client_id,id)
);
alter table public.af_market_feed_receipts enable row level security;
revoke all on public.af_market_feed_receipts from public,anon,authenticated,service_role;
grant select,insert on public.af_market_feed_receipts to service_role;
create or replace function public.af_market_feed_ingest(p_source text,p_fingerprint text,p_title text,p_url text,p_published date) returns boolean language plpgsql security invoker set search_path=public as $$
declare c uuid:='00000000-0000-4000-8000-000000000000'; sid uuid; today date:=(now() at time zone 'UTC')::date;
begin
 if p_source is distinct from 'eurostat_catalogue' or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$' or p_title is null or length(p_title) not between 1 and 200 or p_url is null or p_url !~ '^https://ec\.europa\.eu/eurostat/' or p_published is null or p_published>today or p_published<today-14 then return false;end if;
 perform 1 from public.af_clients where id=c and status='active' for update;
 if not found or exists(select 1 from public.af_market_feed_receipts where source_key=p_source and fingerprint=p_fingerprint) then return false;end if;
 insert into public.af_market_signals(client_id,category,title,source_url,observed_on,review_by,evidence,hypothesis)
 values(c,'market_demand',p_title,p_url,today,today+7,'Official Eurostat catalogue update dated '||p_published::text||'. Metadata only; underlying data and applicability not yet verified.','Inspect the released dataset, segment, coverage and period before proposing a commercial test.') returning id into sid;
 insert into public.af_market_feed_receipts values(p_source,p_fingerprint,c,sid,now());
 return true;
end $$;
revoke execute on function public.af_market_feed_ingest(text,text,text,text,date) from public,anon,authenticated;
grant execute on function public.af_market_feed_ingest(text,text,text,text,date) to service_role;
commit;
