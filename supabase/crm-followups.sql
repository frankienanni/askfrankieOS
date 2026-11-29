begin;
-- Internal follow-up tasks: no automatic outbound messaging.
create table public.af_crm_followups(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),lead_id uuid not null,
 title text not null check(length(title) between 1 and 200),due_at timestamptz not null,
 state text not null default 'open' check(state in ('open','done','cancelled')),
 outcome text check(length(outcome)<=1500),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 foreign key(client_id,lead_id) references public.af_social_leads(client_id,id)
);
create index af_crm_followups_due on public.af_crm_followups(client_id,state,due_at);
alter table public.af_crm_followups enable row level security;
revoke all on public.af_crm_followups from public,anon,authenticated,service_role;
grant select,insert,update(state,outcome,updated_at) on public.af_crm_followups to service_role;
-- Do not duplicate raw contact details in audit records; record action metadata only.
create or replace function public.af_crm_followup_audit() returns trigger language plpgsql security invoker set search_path=public as $$
begin insert into public.af_governance_events(client_id,kind,evidence) values(new.client_id,'crm_followup:'||lower(tg_op),jsonb_build_object('id',new.id,'lead_id',new.lead_id,'state',new.state,'due_at',new.due_at));return new;end $$;
revoke execute on function public.af_crm_followup_audit() from public,anon,authenticated;
grant execute on function public.af_crm_followup_audit() to service_role;
create trigger af_crm_followup_audit after insert or update on public.af_crm_followups for each row execute function public.af_crm_followup_audit();
commit;
