begin;
do $$
declare cid uuid:='00000000-0000-4000-8000-000000000000'; j jsonb:='{"id":999,"created_at":"2026-11-29T00:00:00Z","name":"Fixture","email":"test@example.invalid","problem":"Website","source":"askfrankie-website","privacy_acknowledged":true,"marketing_opt_in":true,"utm_campaign":"launch"}';
begin
 if public.af_import_website_page(jsonb_build_array(j))<>1 then raise exception 'Import failed';end if;
 if public.af_import_website_page(jsonb_build_array(j))<>0 then raise exception 'Duplicate import';end if;
 if (select count(*) from public.af_social_events where client_id=cid and source_ref='website:999')<>1 then raise exception 'Duplicate attribution';end if;
 perform public.af_import_website_page(jsonb_build_array(j||'{"marketing_opt_in":false}'::jsonb));
 if exists(select 1 from public.af_website_enquiries where source_id=999 and marketing_opt_in) then raise exception 'Consent withdrawal failed';end if;
 if has_table_privilege('anon','public.af_website_enquiries','SELECT') or has_table_privilege('authenticated','public.af_website_proof','SELECT') or has_table_privilege('service_role','public.af_website_proof','UPDATE') then raise exception 'Website access too broad';end if;
 insert into public.af_website_proof(client_id,kind,title,body,evidence_ref,permission_ref) values(cid,'testimonial','Fixture','Actual quote fixture','evidence','permission');
end $$;

rollback;
