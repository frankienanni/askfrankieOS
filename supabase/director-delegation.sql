begin;
-- Standing, explicit delegation: only a completed current Director turn, once, within approved roles.
create table public.af_delegation_mandates(
 client_id uuid primary key references public.af_clients(id),enabled boolean not null default false,
 roles text[] not null check(cardinality(roles) between 1 and 10),
 max_steps int not null check(max_steps between 1 and 7),expires_at timestamptz not null,
 evidence_ref text not null check(length(evidence_ref) between 1 and 500)
);
create unique index af_workflows_director_once on public.af_workflows(client_id,source_turn_id) where source_turn_id is not null;
alter table public.af_delegation_mandates enable row level security;
revoke all on public.af_delegation_mandates from public,anon,authenticated,service_role;
grant select,insert,update on public.af_delegation_mandates to service_role;
create trigger af_governance_audit after insert or update on public.af_delegation_mandates for each row execute function public.af_governance_audit();
create or replace function public.af_director_delegate(p_client uuid,p_turn uuid,p_objective text,p_steps jsonb) returns uuid language plpgsql security invoker set search_path=public as $$
declare m public.af_delegation_mandates%rowtype; v int; existing uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return null;end if;
 select id into existing from public.af_workflows where client_id=p_client and source_turn_id=p_turn;
 if found then return existing;end if;
 select * into m from public.af_delegation_mandates where client_id=p_client for update;
 if not found or not m.enabled or m.expires_at<=now() then return null;end if;
 if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) not between 1 and m.max_steps or exists(select 1 from jsonb_array_elements(p_steps) s where (s->>'role'=any(m.roles)) is not true) then return null;end if;
 select profile_version into v from public.af_director_turns where client_id=p_client and id=p_turn and state='completed';
 if not found then return null;end if;
 return public.af_workflow_create(p_client,v,p_objective,p_turn,p_steps);
end $$;
revoke execute on function public.af_director_delegate(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.af_director_delegate(uuid,uuid,text,jsonb) to service_role;
commit;
