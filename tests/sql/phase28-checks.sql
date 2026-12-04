do $$
declare c uuid; f constant uuid:='00000000-0000-4000-8000-000000000000'; k uuid; w uuid; j uuid; replacement uuid; e uuid; entry uuid; watch uuid; data jsonb;
begin
 c:=public.af_client_create('Phase 28 fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 k:=public.af_portal_contract_create(c,'CUSTOM',now()-interval '1 day',now()+interval '20 days',now()+interval '10 days',now()+interval '10 days','approved_trial','Fixture',array['creative','analytics']);
 w:=public.af_workflow_create(c,1,'Fixture objective',null,'[{"role":"creative","brief":"First"},{"role":"creative","brief":"Second","depends_on":[1]}]');
 select job_id into j from public.af_workflow_steps where client_id=c and workflow_id=w and position=1;
 update public.af_os_jobs set status='running',updated_at=now()-interval '31 minutes' where id=j;
 insert into public.af_workflow_reservations(client_id,job_id,month,ceiling_eur) values(c,j,date_trunc('month',now())::date,0.2);
 if public.af_workflow_replace(c,w,'Still running') is not null then raise exception 'Running job replacement allowed';end if;
 perform public.af_model_route(c,j,'fixture',array[]::text[],false);
 perform public.af_continuity_sweep();
 if public.af_workflow_replace(f,w,'Cross client') is not null then raise exception 'Foreign replacement allowed';end if;
 replacement:=public.af_workflow_replace(c,w,'Reviewed interrupted provider call');
 if replacement is null or (select state from public.af_workflows where id=replacement)<>'paused' or (select state from public.af_workflows where id=w)<>'cancelled' then raise exception 'Replacement state error';end if;
 if public.af_workflow_replace(c,w,'Replay')<>replacement or (select count(*) from public.af_workflow_steps where workflow_id=replacement)<>3 or not exists(select 1 from public.af_workflow_dependencies where workflow_id=replacement and position=2 and requires_position=1) or not exists(select 1 from public.af_workflow_reservations where job_id=j) then raise exception 'Replacement lineage, DAG or reserve error';end if;
 insert into public.af_financial_evidence(client_id,kind,reference,amount_eur,period,evidence_ref) values(c,'customer_receipt','Fixture receipt',50,current_date,'Fixture') returning id into e;
 entry:=public.af_journal_post_evidence(c,e);
 if public.af_journal_reverse(f,entry,current_date,'Foreign') or not public.af_journal_reverse(c,entry,current_date,'Fixture correction') or not public.af_journal_reverse(c,entry,current_date,'Fixture correction') or public.af_journal_reverse(c,entry,current_date,'Conflicting correction') then raise exception 'Reversal scope/replay error';end if;
 data:=public.af_journal_trial_balance(c);
 if (data->>'total_debit')::numeric<>100 or (data->>'total_credit')::numeric<>100 or exists(select 1 from jsonb_array_elements(data->'accounts') a where (a->>'balance')::numeric<>0) then raise exception 'Reversal balance wrong';end if;
 insert into public.af_ai_cost_receipts(client_id,job_id,amount_eur,billing_ref) values(c,j,0.12,'Synthetic billing evidence');
 data:=public.af_ai_cost_summary(c);
 if (data->>'documented_eur')::numeric<>0.12 or (data->>'matched_reserve_eur')::numeric<>0.2 or (public.af_ai_cost_summary(f)->>'documented_eur')::numeric<>0 then raise exception 'Cost reconciliation wrong';end if;
 update public.af_os_jobs set usage='{"input_tokens_details":{"cached_tokens":128,"cache_write_tokens":256}}' where id=j;
 if (public.af_cache_usage_summary(c)->>'recorded_cached_tokens')::int<>128 then raise exception 'Cache summary wrong';end if;
 insert into public.af_listening_observations(client_id,source_kind,language,period_start,period_end,topic,source_ref,sample_count,positive,neutral,negative,unknown,method,limitations) values(c,'owned_feedback','it',current_date,current_date,'Fixture','Fixture aggregate',5,1,1,1,2,'Human labelled','Synthetic only');
 begin
 insert into public.af_listening_observations(client_id,source_kind,language,period_start,period_end,topic,source_ref,sample_count,positive,neutral,negative,unknown,method,limitations) values(c,'owned_feedback','en',current_date,current_date,'Fixture','Bad aggregate',5,1,1,1,1,'Human labelled','Synthetic only');
 raise exception 'Bad sentiment accepted';
 exception when check_violation then null;end;
 insert into public.af_competitor_watches(client_id,public_term,language,authority_ref) values(c,'Fixture Brand','italian','Synthetic authority') returning id into watch;
 data:=public.af_competitor_claim();if data->>'id' is distinct from watch::text or public.af_competitor_claim() is not null then raise exception 'Watch rotation failed';end if;
 if public.af_article_publication_claim(gen_random_uuid(),'publish','Fixture') then raise exception 'Unstaged article published';end if;
 if has_table_privilege('authenticated','public.af_listening_observations','SELECT') or has_function_privilege('authenticated','public.af_workflow_replace(uuid,uuid,text)','EXECUTE') or has_function_privilege('anon','public.af_article_publication_claim(uuid,text,text)','EXECUTE') then raise exception 'Privilege leak';end if;
end $$;
