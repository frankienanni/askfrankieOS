do $$
declare c uuid; f constant uuid:='00000000-0000-4000-8000-000000000000'; a text:=repeat('a',64); tok text:=repeat('b',64); customer uuid; visitor uuid; lead uuid; d jsonb; today date:=(now() at time zone 'UTC')::date; ts timestamptz:=now()-interval '100 days';
begin
 c:=public.af_client_create('Phase 30 fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 insert into public.af_cdp_customers(client_id,account_key,marketing_suppressed) values(c,a,false) returning id into customer;
 insert into public.af_cdp_visitors(client_id,token_hash,customer_id,linked_at,analytics,personalization,policy_version,consent_ref,expires_at) values(c,tok,customer,now(),true,true,'v1','Fixture',now()+interval '30 days') returning id into visitor;
 if public.af_cdp_save_needs(f,tok,a,'home','quality','mid','price','v1',repeat('c',64)) then raise exception 'Cross-tenant needs accepted';end if;
 if not public.af_cdp_save_needs(c,tok,a,'home','quality','mid','price','v1',repeat('c',64)) then raise exception 'Needs rejected';end if;
 if public.af_cdp_customer_needs(f,customer) is not null or public.af_cdp_customer_needs(c,customer)->>'goal' is distinct from 'quality' then raise exception 'Individual service view scope failed';end if;
 if public.af_cdp_research_workflow(c,1) is not null then raise exception 'Small aggregate workflow allowed';end if;
 if jsonb_array_length(public.af_cdp_needs_report(c))<>0 then raise exception 'Small group exposed';end if;
 insert into public.af_social_leads(client_id,client,source,campaign,contact) values(c,'Phase 30 fixture','fixture','fixture','synthetic') returning id into lead;
 if public.af_cdp_crm_link(f,lead,a,repeat('d',64)) or not public.af_cdp_crm_link(c,lead,a,repeat('d',64)) then raise exception 'CRM isolation error';end if;
 insert into public.af_market_research_aggregates(client_id,study_key,dimension,category,period_start,period_end,respondents,sample_size,methodology,evidence_ref) values(c,'study','adult_age_band','25_34',today-2,today-1,20,50,'voluntary_survey','fixture');
 if jsonb_array_length(public.af_market_research_report(c))<>1 or jsonb_array_length(public.af_market_research_report(f))<>0 then raise exception 'Aggregate scope failed';end if;
 begin
 insert into public.af_market_research_aggregates(client_id,study_key,dimension,category,period_start,period_end,respondents,sample_size,methodology,evidence_ref) values(c,'small','adult_age_band','25_34',today-2,today-1,19,50,'voluntary_survey','fixture');
 raise exception 'Small research cell accepted';
 exception when check_violation then null;end;
 if not public.af_cdp_conversion(c,a,repeat('1',64),'first_payment',ts,100,100,'fixture') or not public.af_cdp_conversion(c,a,repeat('2',64),'repeat_payment',ts+interval '20 days',50,50,'fixture') or not public.af_cdp_conversion(c,a,repeat('3',64),'refund',ts+interval '21 days',10,0,'fixture') or not public.af_cdp_conversion(c,a,repeat('4',64),'reactivation',now()-interval '2 days',40,40,'fixture') then raise exception 'Economic fixture failed';end if;
 d:=public.af_cdp_value_cohort(c,today-101,today-99,90);
 if (d->>'mature_accounts')::int<>1 or (d->>'recorded_gross_eur')::numeric<>150 or (d->>'recorded_refund_eur')::numeric<>10 then raise exception 'Value cohort failed';end if;
 insert into public.af_cdp_reactivation_cost_evidence values(c,today-3,today-1,12,'fixture');
 d:=public.af_cdp_reactivation_report(c,today-3,today-1);
 if (d->>'period_cost_per_reactivation_eur')::numeric<>12 then raise exception 'Reactivation cost failed';end if;
 if public.af_cdp_prepare_portal(c,today-101,today-99)<>0 then raise exception 'Small portal cohort exposed';end if;
 perform public.af_cdp_withdraw(c,tok);
 if exists(select 1 from public.af_cdp_declared_needs where client_id=c) then raise exception 'Revocation did not cascade';end if;
 if not public.af_cdp_fx_cost(c,repeat('5',64),today-1,'search','fixture','media','USD',100,0.9,today-1,repeat('6',64),repeat('7',64)) then raise exception 'FX cost failed';end if;
 if not public.af_cdp_fx_cost(c,repeat('5',64),today-1,'search','fixture','media','USD',100,0.9,today-1,repeat('6',64),repeat('7',64)) or public.af_cdp_fx_cost(c,repeat('5',64),today-1,'search','fixture','media','USD',100,0.8,today-1,repeat('6',64),repeat('7',64)) then raise exception 'FX replay failure';end if;
 if (select amount_eur from public.af_cdp_costs where client_id=c and event_key=repeat('5',64)) is distinct from 90::numeric then raise exception 'FX normalization failed';end if;
 if has_table_privilege('authenticated','public.af_cdp_declared_needs','SELECT') or has_function_privilege('anon','public.af_cdp_crm_link(uuid,uuid,text,text)','EXECUTE') then raise exception 'Privilege leak';end if;
end $$;
