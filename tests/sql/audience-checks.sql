do $$
declare a uuid:='00000000-0000-4000-8000-000000000000'; b uuid:='11111111-1111-4111-8111-111111111111'; obs uuid; p uuid; p2 uuid; j uuid;
begin
 insert into public.af_audience_observations(client_id,stage,source_type,country,locale,channel,source_ref,sample_unit,period_start,period_end,summary,limitations,positive,neutral,negative,mixed,unknown,sample_size,aggregate_attested)
 values(a,'consideration','consented_survey','MT','en-MT','survey','fixture','responses',current_date-1,current_date,'Aggregate fixture','Limited sample',4,2,2,1,1,10,true) returning id into obs;
 p:=public.af_persona_create(a,'{"persona_key":"fixture","stage":"consideration","label":"Fixture"}',array[obs]);
 if public.af_persona_current(a,p) then raise exception 'Draft approved implicitly';end if;
 begin
  perform public.af_persona_create(b,'{"persona_key":"fixture","stage":"consideration","label":"Fixture"}',array[obs]);
  raise exception 'Cross-tenant evidence accepted';
 exception when others then if sqlerrm='Cross-tenant evidence accepted' then raise;end if;end;
 if not public.af_persona_decide(a,p,'approve') or not public.af_persona_current(a,p) then raise exception 'Approval failed';end if;
 j:=public.af_persona_handoff(a,p,'advertising','Test commercial objective');
 if not exists(select 1 from public.af_os_jobs where id=j and client_id=a and role='advertising' and (brief::jsonb->>'persona_id')=p::text) then raise exception 'Missing scoped job';end if;
 p2:=public.af_persona_create(a,'{"persona_key":"fixture","stage":"consideration","label":"Revised fixture"}',array[obs]);
 if public.af_persona_current(a,p) then raise exception 'Superseded persona accepted';end if;
 if not public.af_persona_decide(a,p2,'approve') then raise exception 'Revision approval failed';end if;
 if not public.af_persona_decide(a,p2,'revoke') or public.af_persona_current(a,p2) then raise exception 'Revocation failed';end if;
 if not exists(select 1 from public.af_client_reports where client_id=a and source_table='af_audience_handoffs' and source_key=j::text) then raise exception 'Missing handoff report';end if;
 if has_table_privilege('authenticated','public.af_audience_observations','SELECT') or has_table_privilege('service_role','public.af_audience_personas','DELETE') then raise exception 'Audience grants too broad';end if;
end $$;
