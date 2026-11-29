do $$
declare a uuid:='00000000-0000-4000-8000-000000000000'; b uuid:='11111111-1111-4111-8111-111111111111'; u uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); k uuid; item uuid; q uuid; key uuid:=gen_random_uuid(); snap jsonb; expired uuid; future uuid;
begin
 insert into auth.users(id) values(u),(v);
 insert into public.af_portal_members(client_id,user_id,role) values(a,u,'client_admin'),(a,v,'viewer');
 k:=public.af_portal_contract_create(a,'GROW',now()-interval '10 days',now()+interval '10 days',now()+interval '5 days',now()+interval '2 days','confirmed_paid','Fixture contract',array['social','analytics']);
 if not public.af_portal_access(u,a,'social') or public.af_portal_access(u,a,'advertising') or public.af_portal_access(v,a,'social') or public.af_portal_access(u,b,'social') then raise exception 'Incorrect module entitlement';end if;
 begin
  perform public.af_portal_contract_create(a,'RUN',now(),now()+interval '20 days',now()+interval '10 days',now()+interval '10 days','confirmed_paid','Overlap',array['crm']);
  raise exception 'Overlap accepted';
 exception when others then if sqlerrm='Overlap accepted' then raise;end if;end;
 insert into public.af_portal_items(client_id,module,kind,title,body,release_ref) values(a,'social','review','Review','Safe creative','Fixture review') returning id into item;
 insert into public.af_portal_items(client_id,module,kind,title,body,release_ref) values(a,'advertising','report','Locked','Not entitled','Fixture'),(b,'social','report','Foreign','Other client','Fixture');
 snap:=public.af_portal_snapshot(u,a);
 if jsonb_array_length(snap->'items')<>1 or snap->'items'->0->>'id'<>item::text or snap->'contract' ? 'contract_ref' then raise exception 'Projection leak';end if;
 if public.af_portal_snapshot(u,b) is not null then raise exception 'Cross-tenant read';end if;
 if jsonb_array_length(public.af_portal_snapshot(v,a)->'items')<>1 then raise exception 'Viewer read failed';end if;
 q:=public.af_portal_submit(u,a,key,'feedback','social',item,'Fixture feedback');
 if public.af_portal_submit(u,a,key,'feedback','social',item,'Fixture feedback')<>q then raise exception 'Idempotence failed';end if;
 begin
  perform public.af_portal_submit(u,a,gen_random_uuid(),'service','advertising',null,'Locked action');
  raise exception 'Locked write accepted';
 exception when others then if sqlerrm='Locked write accepted' then raise;end if;end;
 begin
  perform public.af_portal_submit(v,a,gen_random_uuid(),'service','social',null,'Viewer action');
  raise exception 'Viewer write accepted';
 exception when others then if sqlerrm='Viewer write accepted' then raise;end if;end;
 if not public.af_portal_contract_update(a,k,now()-interval '1 second','active') then raise exception 'Payment update failed';end if;
 if public.af_portal_access(u,a,'social') or jsonb_array_length(public.af_portal_snapshot(u,a)->'items')<>0 then raise exception 'Expired paid access accepted';end if;
 perform public.af_portal_submit(u,a,gen_random_uuid(),'renewal',null,null,'Discuss renewal');
 perform public.af_portal_submit(u,a,gen_random_uuid(),'upgrade','advertising',null,'Discuss upgrade');
 if not public.af_portal_contract_update(a,k,now()+interval '2 days','suspended') or public.af_portal_access(u,a,'social') then raise exception 'Suspension failed';end if;
 update public.af_portal_members set enabled=false where client_id=a and user_id=u;
 if public.af_portal_snapshot(u,a) is not null then raise exception 'Revocation failed';end if;
 if has_table_privilege('authenticated','public.af_portal_items','SELECT') or has_function_privilege('authenticated','public.af_portal_snapshot(uuid,uuid)','EXECUTE') then raise exception 'Direct access leaked';end if;
 if not exists(select 1 from jsonb_array_elements(public.af_portal_overview()) x where x->>'client_id'=a::text and x->>'access_state'='suspended' and (x->>'commercial_requests')::int=2) then raise exception 'Founder overview incorrect';end if;
 if has_function_privilege('authenticated','public.af_portal_overview()','EXECUTE') then raise exception 'Corporate overview leaked';end if;
end $$;
