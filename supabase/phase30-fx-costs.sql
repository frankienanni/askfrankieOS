begin;
-- Explicit source-provided rate and original currency amount; EUR cost record created atomically.
create table public.af_cdp_fx_cost_evidence(
 client_id uuid not null,event_key text not null,original_currency text not null check(original_currency ~ '^[A-Z]{3}$'),
 original_amount numeric(20,4) not null check(original_amount>=0),eur_per_unit numeric(20,10) not null check(eur_per_unit>0),
 rate_day date not null,rate_ref text not null check(rate_ref ~ '^[a-f0-9]{64}$'),created_at timestamptz not null default now(),
 primary key(client_id,event_key),foreign key(client_id,event_key) references public.af_cdp_costs(client_id,event_key) on delete cascade
);
alter table public.af_cdp_fx_cost_evidence enable row level security;
revoke all on public.af_cdp_fx_cost_evidence from public,anon,authenticated,service_role;
grant select,insert,delete on public.af_cdp_fx_cost_evidence to service_role;
create or replace function public.af_cdp_fx_cost(p_client uuid,p_event text,p_day date,p_channel text,p_campaign text,p_category text,p_currency text,p_amount numeric,p_rate numeric,p_rate_day date,p_rate_ref text,p_ref text) returns boolean language plpgsql security invoker set search_path=public as $$
declare eur numeric;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found or p_day is null or p_day>(now() at time zone 'UTC')::date or p_rate_day is null or p_rate_day>p_day or p_day-p_rate_day>7 or p_amount is null or p_amount<0 or p_amount>10000000000 or p_amount<>round(p_amount,4) or p_rate is null or p_rate<=0 or p_rate>1000000 or p_rate<>round(p_rate,10) or p_currency is null or p_currency!~'^[A-Z]{3}$' or (p_currency='EUR' and p_rate<>1) then return false;end if;
 eur:=round(p_amount*p_rate,2);
 if eur>10000000000 then return false;end if;
 if exists(select 1 from public.af_cdp_costs where client_id=p_client and event_key=p_event) then
 return exists(select 1 from public.af_cdp_costs c join public.af_cdp_fx_cost_evidence x using(client_id,event_key) where c.client_id=p_client and c.event_key=p_event and c.day=p_day and c.channel=p_channel and c.campaign=p_campaign and c.category=p_category and c.amount_eur=eur and c.source_ref=p_ref and x.original_currency=p_currency and x.original_amount=p_amount and x.eur_per_unit=p_rate and x.rate_day=p_rate_day and x.rate_ref=p_rate_ref);
 end if;
 insert into public.af_cdp_costs(client_id,event_key,day,channel,campaign,category,amount_eur,source_ref) values(p_client,p_event,p_day,p_channel,p_campaign,p_category,eur,p_ref);
 insert into public.af_cdp_fx_cost_evidence(client_id,event_key,original_currency,original_amount,eur_per_unit,rate_day,rate_ref) values(p_client,p_event,p_currency,p_amount,p_rate,p_rate_day,p_rate_ref);
 return true;
end $$;
revoke execute on function public.af_cdp_fx_cost(uuid,text,date,text,text,text,text,numeric,numeric,date,text,text) from public,anon,authenticated;
grant execute on function public.af_cdp_fx_cost(uuid,text,date,text,text,text,text,numeric,numeric,date,text,text) to service_role;
commit;
