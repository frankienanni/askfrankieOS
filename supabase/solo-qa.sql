begin;
-- Automated QA is an advisory model opinion, never a human review or provider proof.
create table public.af_ai_qa_policy(
 client_id uuid primary key references public.af_clients(id),enabled boolean not null default false,
 monthly_cap_eur numeric(12,2) not null check(monthly_cap_eur>=0 and monthly_cap_eur<=10000),
 expires_at timestamptz not null,authority_ref text not null check(length(authority_ref) between 1 and 500)
);
create table public.af_ai_qa_runs(
 client_id uuid not null,revision_id uuid not null,state text not null default 'queued' check(state in ('queued','running','reviewed','blocked','uncertain')),
 model text,month date,reserved_eur numeric(12,4),assessment jsonb,usage jsonb,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(client_id,revision_id),foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id)
);
create table public.af_solo_release_attestations(
 client_id uuid not null,revision_id uuid not null,evidence_ref text not null check(length(evidence_ref) between 1 and 500),
 created_at timestamptz not null default now(),primary key(client_id,revision_id),
 foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id)
);
do $$ declare t text;begin
 foreach t in array array['af_ai_qa_policy','af_ai_qa_runs','af_solo_release_attestations'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 execute format('grant select,insert on public.%I to service_role',t);
 end loop;
end $$;
grant update on public.af_ai_qa_policy,public.af_ai_qa_runs to service_role;
create trigger af_governance_audit after insert or update on public.af_ai_qa_policy for each row execute function public.af_governance_audit();
create trigger af_governance_audit after insert or update on public.af_ai_qa_runs for each row execute function public.af_governance_audit();
create trigger af_governance_audit after insert on public.af_solo_release_attestations for each row execute function public.af_governance_audit();
create or replace function public.af_ai_qa_claim(p_model text,p_ceiling numeric,p_global_limit int) returns jsonb language plpgsql security invoker set search_path=public as $$
declare q public.af_ai_qa_runs%rowtype; r public.af_release_revisions%rowtype; j public.af_os_jobs%rowtype; p public.af_ai_qa_policy%rowtype; m date:=date_trunc('month',now() at time zone 'UTC')::date;
begin
 if length(coalesce(p_model,'')) not between 1 and 100 or p_ceiling is null or p_ceiling<=0 or p_ceiling>100 then return null;end if;
 perform 1 from public.af_corporate_control where id=true and not ai_paused for update;
 if not found then return null;end if;
 for q in select x.* from public.af_ai_qa_runs x where x.state='queued' order by x.created_at limit 50 loop
 perform 1 from public.af_clients where id=q.client_id and status='active' for update;
 if not found then continue;end if;
 select * into p from public.af_ai_qa_policy where client_id=q.client_id for update;
 if not found or not p.enabled or p.expires_at<=now() or coalesce((select sum(reserved_eur) from public.af_ai_qa_runs where client_id=q.client_id and month=m),0)+p_ceiling>p.monthly_cap_eur then continue;end if;
 select * into r from public.af_release_revisions where client_id=q.client_id and id=q.revision_id;
 select * into j from public.af_os_jobs where client_id=q.client_id and id=r.job_id;
 if j.output is distinct from r.output or j.status not in ('review','approved') or j.profile_version is distinct from (select max(version) from public.af_director_profiles where client_id=q.client_id) or not public.af_service_entitled(q.client_id,j.role) then continue;end if;
 if not public.af_reserve_entitled_call(q.client_id,'quality',p_global_limit) then continue;end if;
 update public.af_ai_qa_runs set state='running',model=p_model,month=m,reserved_eur=p_ceiling,updated_at=now() where client_id=q.client_id and revision_id=q.revision_id and state='queued';
 if found then return jsonb_build_object('revision',to_jsonb(r),'job',to_jsonb(j));end if;
 end loop;
 return null;
end $$;
-- Solo release is confined to low-risk, client-facing text in creative/strategy modules.
-- Existing independent-human release function is unchanged.
create or replace function public.af_solo_release_ready(p_client uuid,p_revision uuid) returns boolean language sql stable security invoker set search_path=public as $$
 select exists(select 1 from public.af_release_revisions r join public.af_os_jobs j on j.client_id=r.client_id and j.id=r.job_id
 join public.af_ai_qa_runs q on q.client_id=r.client_id and q.revision_id=r.id
 join public.af_ai_qa_policy p on p.client_id=r.client_id
 where r.client_id=p_client and r.id=p_revision and j.status='approved' and j.output=r.output and length(r.output)<=10000
 and j.role in ('creative','marketing') and j.profile_version=(select max(version) from public.af_director_profiles where client_id=p_client)
 and public.af_service_entitled(p_client,j.role) and p.enabled and p.expires_at>now() and q.state='reviewed'
 and q.assessment->>'decision'='candidate' and q.assessment->>'risk'='low' and q.assessment->'checks' @> '{"evidence":true,"accuracy":true,"brand":true,"humanisation":true,"rights":true,"privacy":true,"platform_fit":true,"accessibility":true,"scope":true,"measurement":true}'::jsonb
 and exists(select 1 from public.af_solo_release_attestations a where a.client_id=p_client and a.revision_id=r.id)
 and exists(select 1 from public.af_release_approvals a where a.client_id=p_client and a.revision_id=r.id)
 and exists(select 1 from public.af_release_archives a where a.client_id=p_client and a.revision_id=r.id and a.readback_digest=r.digest)
 and not exists(select 1 from public.af_release_reviews a where a.client_id=p_client and a.revision_id=r.id and a.decision='fail'));
$$;
create or replace function public.af_solo_release_to_portal(p_client uuid,p_revision uuid,p_module text,p_title text) returns uuid language plpgsql security invoker set search_path=public as $$
declare r public.af_release_revisions%rowtype; role_name text; item uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found or not public.af_solo_release_ready(p_client,p_revision) then raise exception 'Solo release not eligible';end if;
 select * into r from public.af_release_revisions where client_id=p_client and id=p_revision;
 select role into role_name from public.af_os_jobs where client_id=p_client and id=r.job_id;
 if not ((role_name='creative' and p_module='creative') or (role_name='marketing' and p_module='strategy')) then raise exception 'Solo release limited to creative and strategy text';end if;
 if not exists(select 1 from public.af_portal_contracts k where k.client_id=p_client and k.state='active' and now()>=k.starts_at and now()<k.ends_at and now()<k.paid_until and p_module=any(k.modules)) then raise exception 'Module not active';end if;
 select item_id into item from public.af_release_portal_links where client_id=p_client and revision_id=p_revision;
 if found then return item;end if;
 insert into public.af_portal_items(client_id,module,kind,title,body,release_ref) values(p_client,p_module,'deliverable',p_title,r.output,'solo-release:'||r.id::text) returning id into item;
 insert into public.af_release_portal_links values(p_client,p_revision,item);
 return item;
end $$;
revoke execute on function public.af_ai_qa_claim(text,numeric,int),public.af_solo_release_ready(uuid,uuid),public.af_solo_release_to_portal(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.af_ai_qa_claim(text,numeric,int),public.af_solo_release_ready(uuid,uuid),public.af_solo_release_to_portal(uuid,uuid,text,text) to service_role;
commit;
