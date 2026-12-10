-- Disposable fixture. No real contact, customer or provider data.
begin;
-- Assert actual privilege reduction before any synthetic data is added.
do $$ declare t text; p text; begin
 foreach t in array array['af_os_daily','af_os_jobs','af_os_ledger','af_os_metrics'] loop
  foreach p in array array['DELETE','TRUNCATE','REFERENCES','TRIGGER'] loop
   if has_table_privilege('service_role','public.'||t,p) then raise exception 'Excess privilege: % %',t,p; end if;
  end loop;
  foreach p in array array['SELECT','INSERT','UPDATE'] loop
   if not has_table_privilege('service_role','public.'||t,p) then raise exception 'Missing privilege: % %',t,p; end if;
  end loop;
 end loop;
end $$;
do $$ declare c constant uuid:='00000000-0000-4000-8000-000000000000'; stream constant uuid:='77777777-7777-4777-8777-777777777779'; l jsonb; lid uuid; a text; k text; r jsonb; i int; opted uuid; removed uuid; eligible uuid;
begin
 update public.af_corporate_control set ai_paused=false where id=true;
 update public.af_client_governance set daily_ai_calls=-1,ai_paused=false where client_id=c;
 for i in 1..3 loop
  l:=jsonb_build_object('id',9000+i,'created_at',now(),'name','Synthetic fixture','email','fixture@example.invalid','problem','Test','source','askfrankie-website','privacy_acknowledged',true,'marketing_opt_in',i<>1);
  perform public.af_apply_website_lifecycle(stream,i-1,i,jsonb_build_array(jsonb_build_object('revision',i,'source_id',9000+i,'operation','upsert','lead',l)));
  select crm_id into strict lid from public.af_website_enquiries where client_id=c and source_id=9000+i;
  update public.af_social_leads set status='won' where client_id=c and id=lid;
  a:=lpad(to_hex(i),64,'f');k:=lpad(to_hex(i),64,'d');
  insert into public.af_cdp_customers(client_id,account_key,marketing_suppressed) values(c,a,false);
  if not public.af_cdp_crm_link(c,lid,a,repeat('c',64)) then raise exception 'Link fixture failed';end if;
  if not public.af_cdp_conversion(c,a,k,'first_payment',now()-interval '1 minute',10,10,'fixture') then raise exception 'Payment fixture failed';end if;
  if i=1 then opted:=lid;elsif i=2 then removed:=lid;else eligible:=lid;end if;
 end loop;
 l:=jsonb_build_object('id',9002,'created_at',now(),'name','Synthetic fixture','email','fixture@example.invalid','problem','Test','source','askfrankie-website','privacy_acknowledged',true,'marketing_opt_in',false);
 perform public.af_apply_website_lifecycle(stream,3,4,jsonb_build_array(jsonb_build_object('revision',4,'source_id',9002,'operation','upsert','lead',l)));
 r:=public.af_lifecycle_prepare(c);
 if r->>'internal_tasks'<>'1' or exists(select 1 from public.af_crm_followups where client_id=c and lead_id in (opted,removed)) or not exists(select 1 from public.af_crm_followups where client_id=c and lead_id=eligible) then raise exception 'Website consent not respected: %',r;end if;
 perform public.af_apply_website_lifecycle(stream,4,5,jsonb_build_array(jsonb_build_object('revision',5,'source_id',9002,'operation','remove','lead',null)));
 if not public.af_cdp_crm_link(c,removed,lpad(to_hex(2),64,'f'),repeat('c',64)) then raise exception 'Relink fixture failed';end if;
 r:=public.af_lifecycle_prepare(c);
 if r->>'internal_tasks'<>'0' or exists(select 1 from public.af_crm_followups where client_id=c and lead_id=removed) then raise exception 'Removed source resurrected';end if;
end $$;
rollback;
