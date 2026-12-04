-- Run after migration with approved legacy map.
do $$
declare b uuid:='11111111-1111-4111-8111-111111111111'; a uuid:='00000000-0000-4000-8000-000000000000'; tid uuid;
begin
 if (select count(*) from public.af_os_jobs)<>2 or (select count(*) from public.af_os_jobs where client_id=b)<>1 then raise exception 'Job ownership mismatch'; end if;
 if (select sum(revenue_eur) from public.af_os_ledger where client_id=b)<>20 then raise exception 'Ledger mismatch'; end if;
 if (select count(*) from public.af_os_metrics where client_id=b)<>1 then raise exception 'Metric mismatch'; end if;
 if (select count(*) from public.af_social_leads where client_id=b)<>1 then raise exception 'CRM mismatch'; end if;
 if (select count(*) from public.af_social_events where client_id=b)<>1 then raise exception 'Attribution mismatch'; end if;
 if (select count(*) from public.af_asset_import_inventory where client_id=b and state='pending')<>1 then raise exception 'Asset inventory mismatch'; end if;
 if not public.af_campaign_register_v2(b,'launch','{"objective":"B"}') or public.af_campaign_register_v2(b,'launch','{"objective":"A"}') then raise exception 'Campaign immutability failed'; end if;
 if not public.af_campaign_register_v2(a,'new','{"objective":"A"}') or not public.af_campaign_register_v2(b,'new','{"objective":"B"}') then raise exception 'UUID campaign uniqueness failed'; end if;
 insert into public.af_os_metrics(client,client_id,day,channel) values('AskFrankie',a,'2026-01-02','instagram'),('AskFrankie',b,'2026-01-02','instagram');
 tid:=public.af_client_task_create(b,1,'marketing','Fixture goal','Fixture brief',null,null);
 if not exists(select 1 from public.af_client_tasks where id=tid and client_id=b) then raise exception 'Scoped task creation failed'; end if;
 if has_table_privilege('authenticated','public.af_client_assets','SELECT') or has_table_privilege('anon','public.af_os_jobs','SELECT') then raise exception 'Direct access leaked'; end if;
 if has_function_privilege('service_role','public.af_social_claim()','EXECUTE') then raise exception 'External publication gate failed'; end if;
 begin
 insert into public.af_client_assets(id,client_id,filename,mime,byte_length,sha256,object_path)
 values(tid,b,'test.txt','application/octet-stream',1,repeat('a',64),a::text||'/'||tid::text);
 raise exception 'Cross-tenant path accepted';
 exception when check_violation then null; end;
end $$;
insert into storage.objects(bucket_id,name) values('af-client-assets','fixture');
set role authenticated;
do $$ begin
 if exists(select 1 from storage.objects where bucket_id='af-client-assets') then raise exception 'Private asset visible via broad storage policy'; end if;
end $$;
reset role;
