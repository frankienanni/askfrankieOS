do $$
declare c uuid; u uuid:=gen_random_uuid(); lead uuid; req uuid; w uuid; a uuid:='00000000-0000-4000-8000-000000000000';
begin
 c:=public.af_client_create('Internal lifecycle fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 perform public.af_portal_contract_create(c,'CUSTOM',now()-interval '1 day',now()+interval '20 days',now()+interval '10 days',now()+interval '10 days','approved_trial','Fixture',array['social','creative']);
 insert into auth.users(id) values(u);
 insert into public.af_portal_members(client_id,user_id,role) values(c,u,'client_admin');
 req:=public.af_portal_submit(u,c,gen_random_uuid(),'service','creative',null,'Request draft');
 w:=public.af_portal_workflow_create(c,req,1,'Reviewed objective','[{"role":"creative","brief":"Draft internal asset"}]');
 if not exists(select 1 from public.af_portal_workflow_links where client_id=c and request_id=req and workflow_id=w) then raise exception 'Missing linked workflow';end if;
 begin perform public.af_portal_workflow_create(c,req,1,'Replay','[{"role":"creative","brief":"Draft"}]');raise exception 'Duplicate request workflow accepted';exception when others then if sqlerrm='Duplicate request workflow accepted' then raise;end if;end;
 insert into public.af_social_leads(client_id,client,source,campaign,contact) values(c,'Internal lifecycle fixture','inbound','fixture','fixture reference') returning id into lead;
 insert into public.af_crm_followups(client_id,lead_id,title,due_at) values(c,lead,'Review qualification',now()+interval '1 day');
 begin insert into public.af_crm_followups(client_id,lead_id,title,due_at) values(a,lead,'Cross tenant',now());raise exception 'Cross-tenant followup accepted';exception when foreign_key_violation then null;end;
 if has_table_privilege('authenticated','public.af_crm_followups','SELECT') or has_function_privilege('authenticated','public.af_portal_workflow_create(uuid,uuid,int,text,jsonb)','EXECUTE') then raise exception 'Lifecycle privilege leak';end if;
end $$;
