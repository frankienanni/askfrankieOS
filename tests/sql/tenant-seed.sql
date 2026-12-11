-- Synthetic data only. Two distinct tenants eventually share a display name.
insert into public.af_os_jobs(client,role,brief) values ('AskFrankie','marketing','founder fixture'),('Legacy B','marketing','tenant B fixture');
insert into public.af_os_ledger(client,day,revenue_eur,cost_eur,hours) values ('AskFrankie','2026-01-01',10,0,1),('Legacy B','2026-01-01',20,0,2);
insert into public.af_os_metrics(client,day,channel) values('AskFrankie','2026-01-01','instagram'),('Legacy B','2026-01-01','instagram');
insert into public.af_social_leads(client,source,campaign,contact) values('Legacy B','fixture','launch','synthetic contact');
insert into public.af_social_work(client,kind,payload) values('Legacy B','publish','{"media_url":"https://example.invalid/fixture.mp4"}');
insert into public.af_social_events(client,campaign,channel,event,amount,source_ref) values('Legacy B','launch','instagram','lead',1,'fixture');
insert into public.af_campaign_versions(client,campaign,brief) values('AskFrankie','launch','{"objective":"A"}'),('Legacy B','launch','{"objective":"B"}');
insert into public.af_clients(id,name) values('11111111-1111-4111-8111-111111111111','AskFrankie');
insert into public.af_director_profiles(client_id,version,profile) values('11111111-1111-4111-8111-111111111111',1,'{"identity":"Fixture B","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
select public.af_client_init_team('11111111-1111-4111-8111-111111111111');
