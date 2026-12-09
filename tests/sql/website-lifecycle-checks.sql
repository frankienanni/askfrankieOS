-- OS fixture only; rollback all synthetic data. Execute after the 44-entry plan.
begin;
set local role service_role;
do $$ declare c constant uuid:='00000000-0000-4000-8000-000000000000';
 s constant uuid:='77777777-7777-4777-8777-777777777777';
 l jsonb:='{"id":987,"created_at":"2026-11-29T00:00:00Z","name":"Fixture","email":"fixture@example.invalid","problem":"Test","source":"askfrankie-website","privacy_acknowledged":true,"marketing_opt_in":true}';
 lid uuid; r jsonb;
begin
 r:=public.af_apply_website_lifecycle(s,0,1,jsonb_build_array(jsonb_build_object('revision',1,'source_id',987,'operation','upsert','lead',l)));
 if r->>'inserted'<>'1' then raise exception 'Lifecycle import failed';end if;
 select crm_id into strict lid from public.af_website_enquiries where client_id=c and source_id=987;
 insert into public.af_crm_followups(client_id,lead_id,title,due_at) values(c,lid,'Fixture follow-up',now());
 r:=public.af_apply_website_lifecycle(s,1,2,jsonb_build_array(jsonb_build_object('revision',2,'source_id',987,'operation','upsert','lead',l||'{"marketing_opt_in":false,"email":"corrected@example.invalid"}'::jsonb)));
 if r->>'changed'<>'1' or exists(select 1 from public.af_website_enquiries where client_id=c and source_id=987 and (marketing_opt_in or email<>'corrected@example.invalid')) or exists(select 1 from public.af_crm_followups where client_id=c and lead_id=lid and state='open') then raise exception 'Consent/correction failed';end if;
 r:=public.af_apply_website_lifecycle(s,2,3,jsonb_build_array(jsonb_build_object('revision',3,'source_id',987,'operation','remove','lead',null)));
 if r->>'removed'<>'1' or exists(select 1 from public.af_website_enquiries where client_id=c and source_id=987) or exists(select 1 from public.af_social_leads where client_id=c and id=lid) or exists(select 1 from public.af_crm_followups where client_id=c and lead_id=lid) then raise exception 'Source removal failed';end if;
 begin perform public.af_apply_website_lifecycle(s,0,1,jsonb_build_array(jsonb_build_object('revision',1,'source_id',987,'operation','upsert','lead',l)));raise exception 'Stale replay allowed';exception when raise_exception then if sqlerrm<>'Lifecycle cursor or stream mismatch' then raise;end if;end;
 begin perform public.af_apply_website_lifecycle(s,3,4,jsonb_build_array(jsonb_build_object('revision',4,'source_id',987,'operation','upsert','lead',l)));raise exception 'Removed identity reimported';exception when raise_exception then if sqlerrm<>'Removed source identity requires reviewed re-enrolment' then raise;end if;end;
 if (select revision from public.af_website_sync_state where client_id=c)<>3 or (select count(*) from public.af_website_privacy_reviews where client_id=c)<>2 then raise exception 'Durable lifecycle evidence missing';end if;
 if has_function_privilege('service_role','public.af_import_website_page(jsonb)','EXECUTE') or has_function_privilege('anon','public.af_apply_website_lifecycle(uuid,bigint,bigint,jsonb)','EXECUTE') or has_function_privilege('authenticated','af_privacy_internal.apply_website_page(uuid,bigint,bigint,jsonb)','EXECUTE') then raise exception 'Unsafe legacy/public access';end if;
end $$;
rollback;
