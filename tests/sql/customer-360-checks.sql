do $$
declare c uuid; f constant uuid:='00000000-0000-4000-8000-000000000000'; customer uuid; visitor uuid; a text:=repeat('a',64); t text:=repeat('b',64); e text:=repeat('c',64); ts timestamptz:=now()-interval '10 minutes'; today date:=(now() at time zone 'UTC')::date; d jsonb;
begin
 c:=public.af_client_create('CDP fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 insert into public.af_cdp_customers(client_id,account_key) values(c,a) returning id into customer;
 insert into public.af_cdp_visitors(client_id,token_hash,analytics,personalization,policy_version,consent_ref,consented_at,expires_at,browser_locale) values(c,t,true,true,'v1','Fixture consent',now()-interval '1 hour',now()+interval '30 days','it-IT') returning id into visitor;
 if public.af_cdp_link(f,t,a) is not null or public.af_cdp_link(c,t,a)<>customer then raise exception 'Link isolation failed';end if;
 if not public.af_cdp_touch(c,t,repeat('d',64),repeat('1',64),'search','fixture',null,ts) then raise exception 'Touch rejected';end if;
 if not public.af_cdp_touch(c,t,repeat('e',64),repeat('2',64),'email','fixture',null,ts+interval '1 minute') then raise exception 'Second touch rejected';end if;
 if not public.af_cdp_conversion(c,a,e,'ftd',ts+interval '2 minutes',20,0,'Fixture conversion') then raise exception 'FTD rejected';end if;
 if not public.af_cdp_conversion(c,a,e,'ftd',ts+interval '2 minutes',20,0,'Fixture conversion') or public.af_cdp_conversion(c,a,repeat('f',64),'ftd',ts+interval '3 minutes',20,0,'Duplicate first') or public.af_cdp_conversion(c,a,repeat('9',64),'repeat_payment',ts+interval '3 minutes',20,20,'Fixture repeat') is distinct from true then raise exception 'Conversion deduplication failed';end if;
 if public.af_cdp_conversion(f,a,e,'ftd',ts,20,0,'Fixture') then raise exception 'Foreign conversion accepted';end if;
 if not public.af_cdp_preference(c,a,'en-GB') then raise exception 'Declared locale rejected';end if;
 if jsonb_array_length(public.af_cdp_language_cohorts(c))<>0 then raise exception 'Small cohort exposed';end if;
 if not public.af_cdp_feedback(c,a,repeat('7',64),'positive','consented_survey','it-IT','Fixture',ts) then raise exception 'Feedback refused';end if;
 insert into public.af_cdp_costs values(c,repeat('8',64),today,'search','fixture','media',100,'Fixture');
 d:=public.af_cdp_attribution(c,today-1,today,'linear',30);
 if (d->>'ftd')::int<>1 or abs((select sum((x->>'acquisitions')::numeric) from jsonb_array_elements(d->'rows') x)-1)>0.00001 or exists(select 1 from jsonb_array_elements(d->'rows') x where x->>'cpa' is not null) then raise exception 'Attribution or missing coverage error';end if;
 insert into public.af_cdp_cost_coverage values(c,today-1,today,'Fixture coverage');
 d:=public.af_cdp_attribution(c,today-1,today,'first',30);
 if (select (x->>'cpftd')::numeric from jsonb_array_elements(d->'rows') x where x->>'channel'='search') is distinct from 100::numeric then raise exception 'CPFTD calculation failed';end if;
 insert into public.af_cdp_costs values(c,repeat('6',64),today,'search','fixture','service',50,'Fixture');
 if exists(select 1 from public.af_cdp_cost_coverage where client_id=c) then raise exception 'Stale coverage retained';end if;
 if not public.af_cdp_withdraw(c,t) then raise exception 'Withdrawal failed';end if;
 if exists(select 1 from public.af_cdp_visitors where client_id=c) or exists(select 1 from public.af_cdp_touches where client_id=c) or exists(select 1 from public.af_cdp_sentiment where client_id=c) or public.af_cdp_preference(c,a,'it') then raise exception 'Withdrawal failed to suppress profiling';end if;
 d:=public.af_cdp_attribution(c,today-1,today,'last',30);
 if (d->>'ftd')::int<>1 or not exists(select 1 from jsonb_array_elements(d->'rows') x where x->>'channel'='unattributed' and (x->>'acquisitions')::numeric=1) then raise exception 'Withdrawal altered economic conversion or attributed without consent';end if;
 if has_table_privilege('anon','public.af_cdp_customers','SELECT') or has_function_privilege('authenticated','public.af_cdp_attribution(uuid,date,date,text,integer)','EXECUTE') then raise exception 'Privilege leak';end if;
end $$;
