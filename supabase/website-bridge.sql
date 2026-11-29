-- Client 000 inbound website bridge. Apply after corporate-governance.sql.
begin;
create unique index if not exists af_social_lead_tenant_id on public.af_social_leads(client_id,id);
create table if not exists public.af_website_enquiries(
 client_id uuid not null references public.af_clients(id) check(client_id='00000000-0000-4000-8000-000000000000'),
 source_id bigint not null check(source_id>0),
 crm_id uuid not null,
 received_at timestamptz not null,
 imported_at timestamptz not null default now(),
 name text not null check(length(name) between 1 and 120),
 business text check(length(business)<=200),
 email text not null check(length(email) between 3 and 254),
 phone text check(length(phone)<=40),
 problem text not null check(length(problem) between 1 and 120),
 message text check(length(message)<=4000),
 privacy_acknowledged boolean not null check(privacy_acknowledged),
 marketing_opt_in boolean not null default false,
 primary key(client_id,source_id),unique(client_id,crm_id),
 foreign key(client_id,crm_id) references public.af_social_leads(client_id,id)
);
alter table public.af_website_enquiries enable row level security;
revoke all on public.af_website_enquiries from public,anon,authenticated,service_role;
grant select,insert,update on public.af_website_enquiries to service_role;
-- One transactional import; source ID replay does not duplicate CRM leads or metrics.
create or replace function public.af_import_website_enquiry(p_row jsonb) returns boolean language plpgsql security invoker set search_path=public as $$
declare cid constant uuid:='00000000-0000-4000-8000-000000000000'; sid bigint; lid uuid; received timestamptz;
begin
 if p_row->>'source' is distinct from 'askfrankie-website' or p_row->'privacy_acknowledged' is distinct from 'true'::jsonb or jsonb_typeof(p_row->'marketing_opt_in') is distinct from 'boolean' then raise exception 'Invalid enquiry provenance';end if;
 sid:=(p_row->>'id')::bigint;received:=(p_row->>'created_at')::timestamptz;
 if sid is null or sid<1 or received is null then raise exception 'Invalid enquiry identity';end if;
 perform 1 from public.af_clients where id=cid and status='active' for update;
 if not found or not exists(select 1 from public.af_client_governance where client_id=cid and lifecycle not in ('offboarding','closed')) then raise exception 'Client unavailable';end if;
 if exists(select 1 from public.af_website_enquiries where client_id=cid and source_id=sid) then
 -- A withdrawn opt-in must not be re-enabled by replay; affirmative changes require a separately evidenced consent process.
 update public.af_website_enquiries set marketing_opt_in=false where client_id=cid and source_id=sid and marketing_opt_in and (p_row->>'marketing_opt_in')::boolean=false;
 return false;end if;
 insert into public.af_social_leads(client_id,client,source,campaign,contact,created_at)
 values(cid,'AskFrankie','website','unattributed',p_row->>'email',received) returning id into lid;
 insert into public.af_website_enquiries(client_id,source_id,crm_id,received_at,name,business,email,phone,problem,message,privacy_acknowledged,marketing_opt_in)
 values(cid,sid,lid,received,p_row->>'name',p_row->>'business',p_row->>'email',p_row->>'phone',p_row->>'problem',p_row->>'message',true,(p_row->>'marketing_opt_in')::boolean);
 insert into public.af_social_events(client_id,client,campaign,channel,event,amount,source_ref,observed_at) values(cid,'AskFrankie','unattributed','website','lead',1,'website:'+sid,received);
 insert into public.af_governance_events(client_id,kind,evidence) values(cid,'website_enquiry_import',jsonb_build_object('source_id',sid,'crm_id',lid,'received_at',received,'campaign','unattributed','marketing_consent_preserved',true));
 return true;
end $$;
revoke execute on function public.af_import_website_enquiry(jsonb) from public,anon,authenticated;
grant execute on function public.af_import_website_enquiry(jsonb) to service_role;
commit;
