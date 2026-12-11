do $$
declare a uuid:='00000000-0000-4000-8000-000000000000'; b uuid:='11111111-1111-4111-8111-111111111111'; fresh uuid;
begin
 if not exists(select 1 from public.af_client_governance where client_id=a and lifecycle='pilot') then raise exception 'Missing founder governance';end if;
 update public.af_client_governance set daily_ai_calls=1 where client_id=a;
 if not public.af_reserve_client_call(a,30) then raise exception 'First admission failed';end if;
 if public.af_reserve_client_call(a,30) then raise exception 'Tenant quota bypassed';end if;
 if not public.af_reserve_client_call(b,30) then raise exception 'Independent tenant quota failed';end if;
 update public.af_corporate_control set ai_paused=true where id=true;
 if public.af_reserve_client_call(b,30) then raise exception 'Corporate pause bypassed';end if;
 update public.af_corporate_control set ai_paused=false where id=true;
 update public.af_client_governance set lifecycle='offboarding' where client_id=b;
 if public.af_reserve_client_call(b,30) then raise exception 'Offboarding bypassed';end if;
 insert into public.af_client_operating_records(client_id,category,title,evidence) values(a,'handover','Fixture','{"status":"proposed"}');
 if not exists(select 1 from public.af_governance_events where client_id=a and kind='af_client_operating_records:insert') then raise exception 'Missing audit event';end if;
 if has_table_privilege('authenticated','public.af_client_operating_records','SELECT') or has_table_privilege('service_role','public.af_governance_events','UPDATE') then raise exception 'Governance privilege leak';end if;
 fresh:=public.af_client_create('Governance fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 if not exists(select 1 from public.af_client_governance where client_id=fresh) then raise exception 'Missing new client settings';end if;
end $$;
