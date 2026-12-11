do $$
declare a uuid:='00000000-0000-4000-8000-000000000000'; b uuid:='11111111-1111-4111-8111-111111111111'; job uuid; turn uuid; n int; fresh uuid;
begin
 insert into public.af_director_turns(client_id,profile_version,request) values(a,1,'Fixture objective') returning id into turn;
 update public.af_director_turns set state='completed',reply='Fixture rationale' where id=turn;
 insert into public.af_os_jobs(client_id,client,role,brief,profile_version) values(b,'Same name','marketing','Fixture brief',1) returning id into job;
 update public.af_os_jobs set status='review',output='Fixture output' where id=job;
 if (select count(*) from public.af_client_reports where client_id=a and source_key=turn::text)<>2 then raise exception 'Missing Director event history'; end if;
 if (select count(*) from public.af_client_reports where client_id=b and source_key=job::text)<>2 then raise exception 'Missing task event history'; end if;
 if exists(select 1 from public.af_client_reports where client_id=a and source_key=job::text) then raise exception 'Cross-client report leak'; end if;
 if not exists(select 1 from public.af_client_reports where client_id=a and source_key=turn::text and evidence->'record'->>'reply'='Fixture rationale') then raise exception 'Missing report evidence'; end if;
 if has_table_privilege('service_role','public.af_client_reports','UPDATE') or has_table_privilege('service_role','public.af_client_reports','DELETE') or has_table_privilege('authenticated','public.af_client_reports','SELECT') then raise exception 'Report privileges too broad'; end if;
 fresh:=public.af_client_create('Synthetic onboarding','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 if not exists(select 1 from public.af_report_archives where client_id=fresh) then raise exception 'Missing archive registration'; end if;
end $$;
