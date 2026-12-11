-- OS migration 46: paired website protocol 2; deployment and bridge activation remain separately gated.
begin;
create table public.af_website_sync_state(
 client_id uuid primary key references public.af_clients(id) check(client_id='00000000-0000-4000-8000-000000000000'),
 stream uuid, revision bigint not null default 0 check(revision>=0),
 checked_at timestamptz, check(stream is not null or revision=0)
);
insert into public.af_website_sync_state(client_id) values('00000000-0000-4000-8000-000000000000');
create table public.af_website_privacy_reviews(
 client_id uuid not null references public.af_clients(id) check(client_id='00000000-0000-4000-8000-000000000000'),
 stream uuid not null, revision bigint not null, source_id bigint not null,
 crm_id uuid not null, linked_customer_id uuid,
 reason text not null check(reason in ('source_removed','source_changed')),
 created_at timestamptz not null default now(),
 primary key(client_id,stream,revision)
);
alter table public.af_website_sync_state enable row level security;
alter table public.af_website_privacy_reviews enable row level security;
revoke all on public.af_website_sync_state,public.af_website_privacy_reviews from public,anon,authenticated,service_role;
grant select on public.af_website_sync_state,public.af_website_privacy_reviews to service_role;
-- Do not grant the service key unrestricted DELETE over CRM tables in every tenant.
-- The narrow fixed-tenant definer is in an unexposed schema; public wrapper is invoker.
create schema af_privacy_internal;
revoke all on schema af_privacy_internal from public,anon,authenticated,service_role;
grant usage on schema af_privacy_internal to service_role;
create function af_privacy_internal.apply_website_page(p_stream uuid,p_after bigint,p_head bigint,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare cid constant uuid:='00000000-0000-4000-8000-000000000000';
 st public.af_website_sync_state%rowtype; prior public.af_website_enquiries%rowtype;
 r jsonb; l jsonb; sid bigint; rev bigint; last_rev bigint; op text; linked uuid;
 inserted int:=0; changed int:=0; removed int:=0; seen bigint[]:='{}';
begin
 if p_stream is null or p_after is null or p_head is null or p_after<0 or p_head<p_after or p_head>9007199254740991 or jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows)>50 then raise exception 'Invalid lifecycle page';end if;
 -- Same lock order as original import, and serialize cursor/CRM changes atomically.
 perform 1 from public.af_clients where id=cid for update;
 if not found then raise exception 'Client 000 missing';end if;
 select * into strict st from public.af_website_sync_state where client_id=cid for update;
 if st.revision<>p_after or (st.stream is not null and st.stream<>p_stream) then raise exception 'Lifecycle cursor or stream mismatch';end if;
 if st.stream is null and (exists(select 1 from public.af_website_enquiries where client_id=cid) or exists(select 1 from public.af_governance_events where client_id=cid and kind='website_enquiry_import')) then raise exception 'Historical imports require explicit reconciliation before stream initialization';end if;
 last_rev:=p_after;
 for r in select value from jsonb_array_elements(p_rows) loop
  if jsonb_typeof(r) is distinct from 'object' or jsonb_typeof(r->'source_id') is distinct from 'number' or jsonb_typeof(r->'revision') is distinct from 'number' or (r->>'source_id')!~'^[1-9][0-9]{0,15}$' or (r->>'revision')!~'^[1-9][0-9]{0,15}$' then raise exception 'Invalid change identity';end if;
  sid:=(r->>'source_id')::bigint;rev:=(r->>'revision')::bigint;op:=r->>'operation';l:=r->'lead';
  if sid>9007199254740991 or rev<=last_rev or rev>p_head or sid=any(seen) or op is null or op not in ('upsert','remove') then raise exception 'Invalid change ordering';end if;
  seen:=array_append(seen,sid);last_rev:=rev;
  select * into prior from public.af_website_enquiries where client_id=cid and source_id=sid;
  if op='remove' then
   if l is distinct from 'null'::jsonb then raise exception 'Removal contains data';end if;
   if prior.crm_id is not null then
    select customer_id into linked from public.af_cdp_crm_links where client_id=cid and lead_id=prior.crm_id;
    insert into public.af_website_privacy_reviews(client_id,stream,revision,source_id,crm_id,linked_customer_id,reason) values(cid,p_stream,rev,sid,prior.crm_id,linked,'source_removed');
    -- Only source-linked records; separate customer data and legally retained records require review.
    delete from public.af_crm_followups where client_id=cid and lead_id=prior.crm_id;
    delete from public.af_cdp_crm_links where client_id=cid and lead_id=prior.crm_id;
    delete from public.af_website_enquiries where client_id=cid and source_id=sid;
    -- Preserve financial/status history in a de-identified CRM row when it has commercial value.
    -- The pseudonymous ID is retained in the review record for downstream/legal reconciliation.
    if exists(select 1 from public.af_social_leads where client_id=cid and id=prior.crm_id and (revenue_eur>0 or status in ('won','booked'))) then
     update public.af_social_leads set contact='[source removed; privacy review required]',campaign='unattributed' where client_id=cid and id=prior.crm_id;
    else
     delete from public.af_social_leads where client_id=cid and id=prior.crm_id;
    end if;
    delete from public.af_social_events where client_id=cid and channel='website' and event='lead' and source_ref='website:'||sid;
    removed:=removed+1;
   end if;
  else
   if jsonb_typeof(l) is distinct from 'object' or l->'id' is distinct from to_jsonb(sid) or l->>'source' is distinct from 'askfrankie-website' or l->'privacy_acknowledged' is distinct from 'true'::jsonb or jsonb_typeof(l->'marketing_opt_in') is distinct from 'boolean' or length(coalesce(l->>'email','')) not between 3 and 254 or strpos(coalesce(l->>'email',''),'@')<2 then raise exception 'Invalid lifecycle lead';end if;
   if prior.crm_id is null then
    if exists(select 1 from public.af_website_privacy_reviews where client_id=cid and source_id=sid and reason='source_removed') then raise exception 'Removed source identity requires reviewed re-enrolment';end if;
    if not public.af_import_website_enquiry(l) then raise exception 'Lifecycle import refused';end if;
    inserted:=inserted+1;
   else
    -- Keep original received timestamp and commercial status; correct only source-owned fields.
    update public.af_website_enquiries set name=l->>'name',business=l->>'business',email=l->>'email',phone=l->>'phone',problem=l->>'problem',message=l->>'message',marketing_opt_in=(l->>'marketing_opt_in')::boolean,utm_source=l->>'utm_source',utm_medium=l->>'utm_medium',utm_campaign=l->>'utm_campaign',utm_content=l->>'utm_content' where client_id=cid and source_id=sid;
    update public.af_social_leads set contact=l->>'email',campaign=coalesce(l->>'utm_campaign','unattributed') where client_id=cid and id=prior.crm_id;
    update public.af_social_events set campaign=coalesce(l->>'utm_campaign','unattributed') where client_id=cid and channel='website' and event='lead' and source_ref='website:'||sid;
    if prior.marketing_opt_in and not (l->>'marketing_opt_in')::boolean then
     -- Conservative pause for follow-up tasks; human review may restore lawful service follow-up.
     update public.af_crm_followups set state='cancelled',updated_at=now() where client_id=cid and lead_id=prior.crm_id and state='open';
    end if;
    select customer_id into linked from public.af_cdp_crm_links where client_id=cid and lead_id=prior.crm_id;
    insert into public.af_website_privacy_reviews(client_id,stream,revision,source_id,crm_id,linked_customer_id,reason) values(cid,p_stream,rev,sid,prior.crm_id,linked,'source_changed');
    changed:=changed+1;
   end if;
  end if;
 end loop;
 if jsonb_array_length(p_rows)<50 and last_rev<>p_head then raise exception 'Incomplete lifecycle page';end if;
 update public.af_website_sync_state set stream=p_stream,revision=last_rev,checked_at=now() where client_id=cid;
 return jsonb_build_object('inserted',inserted,'changed',changed,'removed',removed,'revision',last_rev);
end $$;
revoke all on function af_privacy_internal.apply_website_page(uuid,bigint,bigint,jsonb) from public,anon,authenticated,service_role;
grant execute on function af_privacy_internal.apply_website_page(uuid,bigint,bigint,jsonb) to service_role;
create function public.af_apply_website_lifecycle(p_stream uuid,p_after bigint,p_head bigint,p_rows jsonb) returns jsonb
language sql security invoker set search_path='' as $$
 select af_privacy_internal.apply_website_page(p_stream,p_after,p_head,p_rows);
$$;
revoke execute on function public.af_apply_website_lifecycle(uuid,bigint,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.af_apply_website_lifecycle(uuid,bigint,bigint,jsonb) to service_role;
-- Retire legacy RPC routes, so stale old pages cannot bypass the persisted cursor.
revoke execute on function public.af_import_website_enquiry(jsonb),public.af_import_website_page(jsonb) from public,anon,authenticated,service_role;
commit;
