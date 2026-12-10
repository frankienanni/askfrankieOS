begin;
-- Only founder-approved public brand search terms, no private customer identifiers.
create table public.af_competitor_watches(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 public_term text not null check(length(public_term) between 3 and 80),language text not null check(language in ('english','italian','spanish','french','arabic','chinese','german','portuguese','turkish','greek','hindi')),
 authority_ref text not null check(length(authority_ref) between 1 and 500),enabled boolean not null default true,
 last_attempt timestamptz,unique(client_id,public_term,language),unique(client_id,id)
);
create table public.af_competitor_candidates(
 client_id uuid not null,watch_id uuid not null,fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 title text not null check(length(title) between 1 and 200),url text not null check(length(url) between 8 and 1000),
 source_language text not null check(length(source_language) between 1 and 80),seen_at timestamptz not null,
 created_at timestamptz not null default now(),primary key(client_id,watch_id,fingerprint),
 foreign key(client_id,watch_id) references public.af_competitor_watches(client_id,id)
);
do $$ declare t text;begin
 foreach t in array array['af_competitor_watches','af_competitor_candidates'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update(enabled,last_attempt) on public.af_competitor_watches to service_role;
create or replace function public.af_competitor_claim() returns jsonb language plpgsql security invoker set search_path=public as $$
declare w public.af_competitor_watches%rowtype;
begin
 select x.* into w from public.af_competitor_watches x join public.af_clients c on c.id=x.client_id where c.status='active' and x.enabled and (x.last_attempt is null or x.last_attempt<now()-interval '23 hours') order by x.last_attempt nulls first,x.id limit 1 for update of x skip locked;
 if not found then return null;end if;
 update public.af_competitor_watches set last_attempt=now() where id=w.id and client_id=w.client_id;
 return to_jsonb(w);
end $$;
revoke execute on function public.af_competitor_claim() from public,anon,authenticated;
grant execute on function public.af_competitor_claim() to service_role;
commit;
