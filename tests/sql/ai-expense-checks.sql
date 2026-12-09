begin;
do $$
declare c uuid; j uuid; d uuid; a jsonb; i int; other uuid:='00000000-0000-4000-8000-000000000000';
begin
 c:=public.af_client_create('Unlimited AI fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 perform public.af_portal_contract_create(c,'CUSTOM',now()-interval '1 day',now()+interval '20 days',now()+interval '10 days',now()+interval '10 days','approved_trial','Fixture',array['creative','strategy']);
 if (select daily_ai_calls from public.af_client_governance where client_id=c)<>-1 then raise exception 'Unlimited default missing';end if;
 for i in 1..35 loop if not public.af_reserve_client_call(c,-1) then raise exception 'Unlimited admission failed at %',i;end if;end loop;
 update public.af_client_governance set daily_ai_calls=0 where client_id=c;
 if public.af_reserve_client_call(c,-1) then raise exception 'Client stop bypassed';end if;
 update public.af_client_governance set daily_ai_calls=-1,monthly_budget_eur=0.1 where client_id=c;
 update public.af_corporate_control set ai_paused=true where id=true;
 if public.af_reserve_client_call(c,-1) then raise exception 'Corporate stop bypassed';end if;
 update public.af_corporate_control set ai_paused=false where id=true;
 insert into public.af_os_jobs(client_id,client,profile_version,role,brief,status) values(c,'Unlimited AI fixture',1,'creative','Fixture','running') returning id into j;
 if public.af_reserve_direct_ai(other,'creative','job',j,0.1,-1) then raise exception 'Foreign job admitted';end if;
 if not public.af_reserve_direct_ai(c,'creative','job',j,0.1,-1) then raise exception 'Direct reserve failed';end if;
 if public.af_reserve_direct_ai(c,'creative','job',j,0.1,-1) then raise exception 'Duplicate reserve';end if;
 insert into public.af_os_jobs(client_id,client,profile_version,role,brief,status) values(c,'Unlimited AI fixture',1,'creative','Fixture 2','running') returning id into d;
 if public.af_reserve_direct_ai(c,'creative','job',d,0.1,-1) then raise exception 'Budget bypassed';end if;
 a:=public.af_ai_expense_month(c,date_trunc('month',now() at time zone 'UTC')::date);
 if a->>'unpriced_calls'<>'1' or (a->>'reserved_eur')::numeric<>0.1 then raise exception 'Unknown expense not tracked: %',a;end if;
 update public.af_os_jobs set usage='{"af_cost":{"estimated_eur":0.0057}}' where id=j and client_id=c;
 a:=public.af_ai_expense_month(c,date_trunc('month',now() at time zone 'UTC')::date);
 if (a->>'expense_known_eur')::numeric<>0.0057 or a->>'unpriced_calls'<>'0' then raise exception 'Expense not attributed: %',a;end if;
 if (public.af_ai_expense_month(other,date_trunc('month',now() at time zone 'UTC')::date)->>'expense_known_eur')::numeric=0.0057 then raise exception 'Cross-client expense';end if;
 if has_function_privilege('authenticated','public.af_ai_expense_month(uuid,date)','EXECUTE') or has_table_privilege('authenticated','public.af_direct_ai_reservations','SELECT') then raise exception 'Expense privilege leak';end if;
end $$;
rollback;
