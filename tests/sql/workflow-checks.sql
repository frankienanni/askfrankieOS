do $$
declare c uuid; w uuid; j1 uuid; j2 uuid; q uuid; claim jsonb; b uuid:='00000000-0000-4000-8000-000000000000';
begin
 c:=public.af_client_create('Workflow fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 perform public.af_portal_contract_create(c,'CUSTOM',now()-interval '1 day',now()+interval '20 days',now()+interval '10 days',now()+interval '10 days','approved_trial','Fixture',array['social','creative']);
 w:=public.af_workflow_create(c,1,'Fixture objective',null,'[{"role":"creative","brief":"Draft"},{"role":"social","brief":"Adapt"}]');
 select job_id into j1 from public.af_workflow_steps where workflow_id=w and position=1;
 select job_id into j2 from public.af_workflow_steps where workflow_id=w and position=2;
 select job_id into q from public.af_workflow_steps where workflow_id=w and position=3;
 if public.af_workflow_context(c,j1)->>'ready'<>'true' or public.af_workflow_context(c,j2)->>'ready'<>'false' or public.af_workflow_context(b,j1) is not null then raise exception 'Workflow dependency or scope error';end if;
 if public.af_workflow_claim(0.1,30) is not null then raise exception 'Zero budget bypass';end if;
 update public.af_client_governance set monthly_budget_eur=0.1 where client_id=c;
 claim:=public.af_workflow_claim(0.1,30);
 if claim->'job'->>'id' is distinct from j1::text then raise exception 'First workflow claim failed';end if;
 if public.af_workflow_claim(0.1,30) is not null then raise exception 'Duplicate or dependent claim';end if;
 update public.af_os_jobs set status='review',output='Fixture draft' where id=j1;
 if public.af_workflow_context(c,j2)->>'ready'<>'true' then raise exception 'Dependency did not advance';end if;
 if public.af_workflow_claim(0.1,30) is not null then raise exception 'Budget bypass';end if;
 update public.af_client_governance set monthly_budget_eur=0.3 where client_id=c;
 claim:=public.af_workflow_claim(0.1,30);
 if claim->'job'->>'id' is distinct from j2::text or claim->'context'->'prior_drafts'->0->>'output'<>'Fixture draft' then raise exception 'Handoff failed';end if;
 update public.af_os_jobs set status='review',output='Second draft' where id=j2;
 claim:=public.af_workflow_claim(0.1,30);
 if claim->'job'->>'id' is distinct from q::text then raise exception 'QA stage missing';end if;
 if has_table_privilege('authenticated','public.af_workflow_steps','SELECT') or has_function_privilege('authenticated','public.af_workflow_claim(numeric,int)','EXECUTE') then raise exception 'Workflow privilege leak';end if;
end $$;
