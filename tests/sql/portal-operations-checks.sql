do $$
declare c uuid; u uuid:=gen_random_uuid(); k uuid; newk uuid; f uuid; a uuid:='00000000-0000-4000-8000-000000000000'; n int;
begin
 c:=public.af_client_create('Portal operations fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 insert into auth.users(id) values(u);
 insert into public.af_portal_members(client_id,user_id,role) values(c,u,'client_admin');
 if public.af_service_entitled(c,'director') then raise exception 'Uncontracted service accepted';end if;
 if not public.af_service_entitled(a,'advertising') then raise exception 'Internal client blocked';end if;
 k:=public.af_portal_contract_create(c,'GROW',now()-interval '10 days',now()+interval '20 days',now()+interval '6 days',now()+interval '10 days','confirmed_paid','Signed fixture',array['social','creative']);
 if not public.af_service_entitled(c,'social') or public.af_service_entitled(c,'advertising') then raise exception 'Module gate failed';end if;
 if public.af_reserve_entitled_call(c,'advertising',30) then raise exception 'Unpaid module AI admitted';end if;
 if not public.af_reserve_entitled_call(c,'social',30) then raise exception 'Paid module AI denied';end if;
 perform public.af_portal_generate_notices();
 if jsonb_array_length(public.af_portal_visible_notices(u,c))<>1 or public.af_portal_visible_notices(u,c)->0->>'threshold_days'<>'7' then raise exception 'Reminder missing';end if;
 if public.af_portal_generate_notices()<>0 then raise exception 'Duplicate notice';end if;
 if jsonb_array_length(public.af_portal_visible_notices(u,a))<>0 then raise exception 'Foreign notice leaked';end if;
 begin
  perform public.af_portal_amend_now(c,k,'RUN',now()-interval '1 day',now()+interval '2 days',now()+interval '2 days','confirmed_paid','Invalid signed amendment',array['advertising'],'Fixture');
  raise exception 'Invalid amendment accepted';
 exception when others then if sqlerrm='Invalid amendment accepted' then raise;end if;end;
 if not public.af_service_entitled(c,'social') then raise exception 'Failed amendment lost existing access';end if;
 newk:=public.af_portal_amend_now(c,k,'RUN',now()+interval '30 days',now()+interval '25 days',now()+interval '15 days','confirmed_paid','New signed amendment',array['social','advertising'],'Fixture upgrade');
 if not public.af_service_entitled(c,'advertising') or not exists(select 1 from public.af_portal_amendments where client_id=c and prior_contract=k and replacement_contract=newk) then raise exception 'Upgrade missing';end if;
 if jsonb_array_length(public.af_portal_visible_notices(u,c))<>0 then raise exception 'Old notice still shown';end if;
 if not public.af_portal_contract_update(c,newk,now(),'active') then raise exception 'Paid-through update failed';end if;
 if public.af_service_entitled(c,'social') or public.af_reserve_entitled_call(c,'social',30) then raise exception 'Expired AI admitted';end if;
 if has_function_privilege('authenticated','public.af_reserve_entitled_call(uuid,text,integer)','EXECUTE') or has_table_privilege('authenticated','public.af_portal_notices','SELECT') then raise exception 'Privilege leak';end if;
end $$;
