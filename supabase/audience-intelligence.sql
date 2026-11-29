-- Tenant-scoped aggregate evidence and immutable persona revisions.
begin;
create table if not exists public.af_audience_observations(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 stage text not null check(stage in ('unaware','problem_aware','consideration','qualified_lead','unconverted_lead','customer','inactive','lost','loyal')),
 source_type text not null check(source_type in ('public_reviews','public_discussion','search_aggregate','consented_survey','crm_aggregate','support_aggregate','web_aggregate','ad_aggregate','sales_aggregate','market_research')),
 country text not null check(country ~ '^[A-Z]{2}$'),locale text not null,channel text not null,source_ref text not null,sample_unit text not null,
 period_start date not null,period_end date not null check(period_end>=period_start),
 summary text not null,limitations text not null,
 positive integer not null check(positive>=0),neutral integer not null check(neutral>=0),negative integer not null check(negative>=0),mixed integer not null check(mixed>=0),unknown integer not null check(unknown>=0),
 sample_size bigint not null check(sample_size>=10),aggregate_attested boolean not null check(aggregate_attested),
 created_at timestamptz not null default now(),unique(client_id,id),
 check(sample_size=positive::bigint+neutral+negative+mixed+unknown)
);
create table if not exists public.af_audience_personas(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 persona_key text not null check(persona_key ~ '^[a-z0-9][a-z0-9_-]*$'),version integer not null check(version>0),profile_version integer not null,
 stage text not null,label text not null,definition jsonb not null check(jsonb_typeof(definition)='object'),
 state text not null default 'draft' check(state in ('draft','approved','revoked')),
 created_at timestamptz not null default now(),approved_at timestamptz,
 unique(client_id,id),unique(client_id,persona_key,version),
 foreign key(client_id,profile_version) references public.af_director_profiles(client_id,version)
);
create table if not exists public.af_persona_evidence(
 client_id uuid not null,persona_id uuid not null,observation_id uuid not null,
 primary key(client_id,persona_id,observation_id),
 foreign key(client_id,persona_id) references public.af_audience_personas(client_id,id),
 foreign key(client_id,observation_id) references public.af_audience_observations(client_id,id)
);
create unique index if not exists af_os_jobs_tenant_id on public.af_os_jobs(client_id,id);
create table if not exists public.af_audience_handoffs(
 client_id uuid not null,persona_id uuid not null,job_id uuid not null,
 created_at timestamptz not null default now(),
 primary key(client_id,job_id),
 foreign key(client_id,persona_id) references public.af_audience_personas(client_id,id),
 foreign key(client_id,job_id) references public.af_os_jobs(client_id,id)
);
do $$ declare t text;begin
 foreach t in array array['af_audience_observations','af_audience_personas','af_persona_evidence','af_audience_handoffs'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;
grant select,insert on public.af_audience_observations,public.af_audience_personas,public.af_persona_evidence,public.af_audience_handoffs to service_role;
grant update(state,approved_at) on public.af_audience_personas to service_role;
create or replace function public.af_persona_create(p_client uuid,p_definition jsonb,p_evidence uuid[]) returns uuid language plpgsql security invoker set search_path=public as $$
declare pid uuid; v integer; pv integer; k text:=p_definition->>'persona_key'; s text:=p_definition->>'stage';
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then raise exception 'Client unavailable';end if;
 if cardinality(p_evidence) is null or cardinality(p_evidence)<1 or cardinality(p_evidence)>12 or (select count(distinct id) from unnest(p_evidence) id)<>cardinality(p_evidence) then raise exception 'Invalid evidence list';end if;
 if (select count(*) from public.af_audience_observations where client_id=p_client and id=any(p_evidence) and stage=s)<>cardinality(p_evidence) then raise exception 'Evidence client or lifecycle mismatch';end if;
 select max(version) into pv from public.af_director_profiles where client_id=p_client;
 select coalesce(max(version),0)+1 into v from public.af_audience_personas where client_id=p_client and persona_key=k;
 insert into public.af_audience_personas(client_id,persona_key,version,profile_version,stage,label,definition)
 values(p_client,k,v,pv,s,p_definition->>'label',p_definition-'evidence_ids') returning id into pid;
 insert into public.af_persona_evidence(client_id,persona_id,observation_id) select p_client,pid,id from unnest(p_evidence) id;
 return pid;
end $$;
create or replace function public.af_persona_current(p_client uuid,p_persona uuid) returns boolean language sql security invoker set search_path=public as $$
 select exists(select 1 from public.af_audience_personas p join public.af_clients c on c.id=p.client_id
 where p.client_id=p_client and p.id=p_persona and p.state='approved' and c.status='active'
 and p.profile_version=(select max(version) from public.af_director_profiles where client_id=p_client)
 and p.version=(select max(version) from public.af_audience_personas where client_id=p_client and persona_key=p.persona_key)
 and exists(select 1 from public.af_persona_evidence e where e.client_id=p_client and e.persona_id=p_persona)
 and not exists(select 1 from public.af_persona_evidence e join public.af_audience_observations o on o.client_id=e.client_id and o.id=e.observation_id where e.client_id=p_client and e.persona_id=p_persona and (o.period_end<current_date-90 or o.period_end>current_date)));
$$;
create or replace function public.af_persona_decide(p_client uuid,p_persona uuid,p_action text) returns boolean language plpgsql security invoker set search_path=public as $$
declare n integer;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 if p_action='approve' then
 update public.af_audience_personas p set state='approved',approved_at=now() where client_id=p_client and id=p_persona and state='draft'
 and profile_version=(select max(version) from public.af_director_profiles where client_id=p_client)
 and version=(select max(version) from public.af_audience_personas where client_id=p_client and persona_key=p.persona_key)
 and exists(select 1 from public.af_persona_evidence e where e.client_id=p_client and e.persona_id=p_persona)
 and not exists(select 1 from public.af_persona_evidence e join public.af_audience_observations o on o.client_id=e.client_id and o.id=e.observation_id where e.client_id=p_client and e.persona_id=p_persona and (o.period_end<current_date-90 or o.period_end>current_date));
 elsif p_action='revoke' then
 update public.af_audience_personas set state='revoked' where client_id=p_client and id=p_persona and state in ('draft','approved');
 else return false;end if;
 get diagnostics n=row_count;return n=1;
end $$;
create or replace function public.af_persona_handoff(p_client uuid,p_persona uuid,p_role text,p_objective text) returns uuid language plpgsql security invoker set search_path=public as $$
declare jid uuid; p public.af_audience_personas%rowtype; snapshot jsonb; cname text;
begin
 select name into cname from public.af_clients where id=p_client and status='active' for update;
 if not found or p_role not in ('creative','marketing','social','sales','analytics','advertising') or length(trim(p_objective)) not between 1 and 1000 or not public.af_persona_current(p_client,p_persona) then raise exception 'Invalid or stale persona handoff';end if;
 if not exists(select 1 from public.af_client_agents where client_id=p_client and role=p_role and enabled) then raise exception 'Agent unavailable';end if;
 select * into p from public.af_audience_personas where client_id=p_client and id=p_persona;
 select jsonb_agg(jsonb_build_object('id',o.id,'source_type',o.source_type,'source_ref',o.source_ref,'sample_unit',o.sample_unit,'period_start',o.period_start,'channel',o.channel,'country',o.country,'locale',o.locale,'period_end',o.period_end,'sample_size',o.sample_size,'summary',o.summary,'limitations',o.limitations,'positive',o.positive,'neutral',o.neutral,'negative',o.negative,'mixed',o.mixed,'unknown',o.unknown) order by o.id) into snapshot
 from public.af_persona_evidence e join public.af_audience_observations o on o.client_id=e.client_id and o.id=e.observation_id where e.client_id=p_client and e.persona_id=p_persona;
 insert into public.af_os_jobs(client_id,client,profile_version,role,brief) values(p_client,cname,p.profile_version,p_role,jsonb_build_object('schema','af-persona-handoff-v1','persona_id',p.id,'persona_version',p.version,'objective',p_objective,'approved_persona',p.definition,'aggregate_evidence',snapshot,'instruction','Draft only; validate targeting eligibility, evidence and budget; no external action')::text) returning id into jid;
 insert into public.af_audience_handoffs(client_id,persona_id,job_id) values(p_client,p_persona,jid);
 return jid;
end $$;
revoke execute on function public.af_persona_create(uuid,jsonb,uuid[]),public.af_persona_current(uuid,uuid),public.af_persona_decide(uuid,uuid,text),public.af_persona_handoff(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.af_persona_create(uuid,jsonb,uuid[]),public.af_persona_current(uuid,uuid),public.af_persona_decide(uuid,uuid,text),public.af_persona_handoff(uuid,uuid,text,text) to service_role;
-- Register independent logical roles for every current/future client.
create or replace function public.af_client_init_team(p_client uuid) returns void language sql security invoker set search_path=public as $$
 insert into public.af_client_agents(client_id,role)
 select p_client,role from unnest(array['director','operations','strategy','market_research','marketing','creative','copywriter','media','social','instagram','facebook','tiktok','youtube','linkedin','threads','x','pinterest','advertising','business_development','sales','crm','developer','seo','analytics','finance','quality','compliance','humanisation','backup','audience','audience_director','social_listening','customer_listening','sentiment_analysis','search_intent','behavioural_analytics','persona_research','channel_intelligence','customer_retention','competitor_intelligence','audience_qa']) as roles(role) on conflict do nothing;
$$;
select public.af_client_init_team(id) from public.af_clients;
-- Reuse append-only report timeline for aggregate research and persona decisions.
alter table public.af_client_reports drop constraint if exists af_client_reports_source_table_check;
alter table public.af_client_reports add constraint af_client_reports_source_table_check check(source_table in ('af_director_turns','af_os_jobs','af_client_tasks','af_client_assets','af_campaign_versions','af_social_work','af_audience_observations','af_audience_personas','af_audience_handoffs'));
create or replace function public.af_capture_audience_report() returns trigger language plpgsql security invoker set search_path=public as $$
declare j jsonb:=to_jsonb(new);
begin
 insert into public.af_client_reports(client_id,source_table,source_key,event_type,profile_version,evidence)
 values((j->>'client_id')::uuid,tg_table_name,coalesce(j->>'id',j->>'job_id'),lower(tg_op)||':'||coalesce(j->>'state','recorded'),(j->>'profile_version')::int,jsonb_build_object('record',j,'record_type','founder_attested_aggregate_research','external_execution_verified',false));
 return new;
end $$;
revoke execute on function public.af_capture_audience_report() from public,anon,authenticated;
grant execute on function public.af_capture_audience_report() to service_role;
do $$ declare t text;begin
 foreach t in array array['af_audience_observations','af_audience_personas','af_audience_handoffs'] loop
 execute format('drop trigger if exists af_capture_audience_report on public.%I',t);
 execute format('create trigger af_capture_audience_report after insert or update on public.%I for each row execute function public.af_capture_audience_report()',t);
 end loop;
end $$;
commit;
