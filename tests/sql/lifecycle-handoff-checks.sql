begin;
do $$
declare c uuid; other uuid; lead uuid; customer uuid; k text; a text; i int; r jsonb; m date:=(date_trunc('week',now() at time zone 'UTC'))::date; wid uuid;
begin
 c:=public.af_client_create('Lifecycle handoff fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 other:=public.af_client_create('Lifecycle unrelated fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 perform public.af_portal_contract_create(c,'CUSTOM',now()-interval '1 day',now()+interval '20 days',now()+interval '10 days',now()+interval '10 days','approved_trial','Fixture',array['crm','retention','social','analytics','strategy']);
 insert into public.af_client_agents(client_id,role,enabled) values(c,'operations',true) on conflict(client_id,role) do update set enabled=true;
 update public.af_corporate_control set ai_paused=false where id=true;
 update public.af_client_governance set daily_ai_calls=-1,ai_paused=false where client_id=c;
 -- One recent, explicitly linked and won conversion. Suppressed/refunded cases are excluded below.
 for i in 1..3 loop
  a:=lpad(to_hex(i),64,'a');k:=lpad(to_hex(i),64,'b');
  insert into public.af_cdp_customers(client_id,account_key,marketing_suppressed) values(c,a,i=2) returning id into customer;
  insert into public.af_social_leads(client_id,client,source,campaign,contact,status) values(c,'Lifecycle handoff fixture','fixture','fixture','synthetic','won') returning id into lead;
  if not public.af_cdp_crm_link(c,lead,a,repeat('c',64)) then raise exception 'Link fixture failed';end if;
  if not public.af_cdp_conversion(c,a,k,'first_payment',now()-interval '1 minute',10,10,'fixture') then raise exception 'Payment fixture failed';end if;
  if i=3 then
   if not public.af_cdp_conversion(c,a,repeat('e',64),'refund',now()-interval '30 seconds',10,0,'fixture') then raise exception 'Refund fixture failed';end if;
  end if;
 end loop;
 r:=public.af_lifecycle_prepare(c);
 if r->>'internal_tasks'<>'1' or r->>'workflow'<>'insufficient_aggregate' then raise exception 'Expected one safe task, no cohort: %',r;end if;
 r:=public.af_lifecycle_prepare(c);
 if r->>'internal_tasks'<>'0' or (select count(*) from public.af_lifecycle_receipts where client_id=c)<>1 then raise exception 'Duplicate task admitted: %',r;end if;
 if exists(select 1 from public.af_crm_followups where client_id=other) then raise exception 'Tenant leakage';end if;
 update public.af_client_governance set daily_ai_calls=0 where client_id=c;
 if public.af_lifecycle_prepare(c)->>'state'<>'unavailable' then raise exception 'Client stop bypassed';end if;
 update public.af_client_governance set daily_ai_calls=-1 where client_id=c;
 update public.af_corporate_control set ai_paused=true where id=true;
 if public.af_lifecycle_prepare(c)->>'state'<>'paused' then raise exception 'Corporate stop bypassed';end if;
 update public.af_corporate_control set ai_paused=false where id=true;
 -- Ten prior-week first payments with independently linked won leads. No identities enter AI drafts.
 for i in 10..19 loop
  a:=lpad(to_hex(i),64,'a');k:=lpad(to_hex(i),64,'b');
  insert into public.af_cdp_customers(client_id,account_key,marketing_suppressed) values(c,a,false);
  insert into public.af_social_leads(client_id,client,source,campaign,contact,status) values(c,'Lifecycle handoff fixture','fixture','fixture','synthetic','won') returning id into lead;
  if not public.af_cdp_crm_link(c,lead,a,repeat('c',64)) then raise exception 'Cohort link fixture failed';end if;
  if not public.af_cdp_conversion(c,a,k,'first_payment',(m-1)::timestamp at time zone 'UTC',10,10,'fixture') then raise exception 'Cohort payment fixture failed';end if;
 end loop;
 r:=public.af_lifecycle_prepare(c);
 if r->>'workflow'<>'paused' then raise exception 'Missing paused workflow: %',r;end if;
 select id into wid from public.af_workflows where client_id=c and objective='Lifecycle post-acquisition / closed UTC week '||(m-7)::text and state='paused';
 if wid is null or (select count(*) from public.af_workflow_steps where client_id=c and workflow_id=wid)<>6 then raise exception 'Workflow not paused or incomplete';end if;
 if exists(select 1 from public.af_workflow_steps s join public.af_os_jobs j on j.client_id=s.client_id and j.id=s.job_id where s.client_id=c and s.workflow_id=wid and (j.status<>'pending' or j.brief like '%synthetic%')) then raise exception 'Unexpected execution or CRM detail';end if;
 if public.af_lifecycle_prepare(c)->>'workflow'<>'already_exists' then raise exception 'Duplicate weekly workflow';end if;
 if has_function_privilege('authenticated','public.af_lifecycle_prepare(uuid)','EXECUTE') or has_table_privilege('authenticated','public.af_lifecycle_receipts','SELECT') then raise exception 'Privilege leak';end if;
end $$;
rollback;
