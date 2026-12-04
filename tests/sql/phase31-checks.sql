do $$
declare c uuid; d date:=(now() at time zone 'UTC')::date;
begin
 c:=public.af_client_create('Phase 31 fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 insert into public.af_subscription_evidence(client_id,period_start,period_end,revision,currency,opening,retained,churned,unresolved,opening_mrr_cents,retained_mrr_cents,expansion_cents,evidence_ref,complete_attested,source_verified)
 values(c,d-30,d-1,1,'EUR',100,90,10,0,100000,85000,20000,'fixture',true,true);
 begin
 insert into public.af_subscription_evidence(client_id,period_start,period_end,revision,currency,opening,retained,churned,unresolved,opening_mrr_cents,retained_mrr_cents,expansion_cents,evidence_ref,complete_attested,source_verified)
 values(c,d-30,d-1,2,'EUR',100,90,9,0,100000,85000,20000,'fixture',true,true);
 raise exception 'Unreconciled cohort accepted';
 exception when check_violation then null;end;
 if has_table_privilege('authenticated','public.af_subscription_evidence','SELECT') or has_table_privilege('anon','public.af_subscription_evidence','INSERT') or has_table_privilege('service_role','public.af_subscription_evidence','UPDATE') or has_table_privilege('service_role','public.af_subscription_evidence','DELETE') then raise exception 'Retention evidence privilege leak';end if;
end $$;
