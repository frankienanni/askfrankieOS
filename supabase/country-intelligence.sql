begin;
-- Country-level public statistics are contextual evidence, never personal audience profiles.
create table public.af_country_watch(
 client_id uuid not null references public.af_clients(id),country_code text not null check(country_code ~ '^[A-Z]{3}$'),
 enabled boolean not null default true,primary key(client_id,country_code)
);
create table public.af_country_observations(
 client_id uuid not null,country_code text not null,indicator text not null check(indicator in ('IT.NET.USER.ZS','SP.POP.TOTL')),
 period_year int not null check(period_year between 1960 and 2100),value numeric not null check(value>=0),
 source_updated date,observed_at timestamptz not null default now(),fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),
 primary key(client_id,country_code,indicator,fingerprint),foreign key(client_id,country_code) references public.af_country_watch(client_id,country_code),
 check(indicator<>'IT.NET.USER.ZS' or value<=100)
);
do $$ declare t text;begin
 foreach t in array array['af_country_watch','af_country_observations'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update(enabled) on public.af_country_watch to service_role;
create or replace function public.af_country_ingest(p_client uuid,p_country text,p_indicator text,p_year int,p_value numeric,p_updated date,p_fingerprint text) returns boolean language plpgsql security invoker set search_path=public as $$
begin
 perform 1 from public.af_country_watch w join public.af_clients c on c.id=w.client_id where w.client_id=p_client and w.country_code=p_country and w.enabled and c.status='active';
 if not found or p_year>extract(year from current_date) or p_value is null or p_value<0 or (p_indicator='IT.NET.USER.ZS' and p_value>100) then return false;end if;
 insert into public.af_country_observations(client_id,country_code,indicator,period_year,value,source_updated,fingerprint) values(p_client,p_country,p_indicator,p_year,p_value,p_updated,p_fingerprint) on conflict do nothing;
 return found;
end $$;
revoke execute on function public.af_country_ingest(uuid,text,text,int,numeric,date,text) from public,anon,authenticated;
grant execute on function public.af_country_ingest(uuid,text,text,int,numeric,date,text) to service_role;
commit;
