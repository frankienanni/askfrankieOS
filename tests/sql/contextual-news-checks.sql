begin;
do $$
declare c uuid; other uuid; today date:=(now() at time zone 'UTC')::date; signal record; u text:='https://example.test/news';
begin
 c:=public.af_client_create('Contextual news fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 other:=public.af_client_create('Contextual unrelated fixture','{"identity":"Fixture","audience":"Fixture","voice":"Fixture","objectives":"Fixture","constraints":"Fixture"}');
 perform public.af_portal_contract_create(c,'CUSTOM',now()-interval '1 day',now()+interval '20 days',now()+interval '10 days',now()+interval '10 days','approved_trial','Fixture',array['strategy']);
 update public.af_corporate_control set ai_paused=false where id=true;
 update public.af_client_governance set daily_ai_calls=-1,ai_paused=false where client_id=c;
 if not public.af_contextual_news_ingest(c,'Synthetic news',u,today,'Malta','English','tourism','MT') then raise exception 'Candidate rejected';end if;
 select * into signal from public.af_market_signals where client_id=c and source_url=u;
 if signal.state is distinct from 'candidate' or signal.review_by is distinct from today+7 or signal.evidence not like '%NOT verified%' then raise exception 'Unsafe candidate status';end if;
 if public.af_contextual_news_ingest(c,'Duplicate',u,today,'Malta','English','tourism','MT') then raise exception 'Duplicate source accepted';end if;
 if public.af_contextual_news_ingest(other,'No entitlement',u,today,'Malta','English','tourism','MT') then raise exception 'Unauthorized client accepted';end if;
 if public.af_contextual_news_ingest(c,'Stale','https://example.test/stale',today-8,'Malta','English','tourism','MT') or public.af_contextual_news_ingest(c,'Unsafe','http://example.test/a',today,'Malta','English','tourism','MT') then raise exception 'Invalid source accepted';end if;
 if public.af_contextual_news_ingest_batch(c,'tourism','MT',jsonb_build_array(jsonb_build_object('title','Batch fixture','url','https://example.test/batch','seen_on',today::text,'country','Malta','language','English'),jsonb_build_object('title','Duplicate','url',u,'seen_on',today::text,'country','Malta','language','English')))<>1 then raise exception 'Batch dedupe failed';end if;
 update public.af_corporate_control set ai_paused=true where id=true;
 if public.af_contextual_news_ingest(c,'Paused','https://example.test/paused',today,'Malta','English','tourism','MT') then raise exception 'Pause bypassed';end if;
 if has_function_privilege('authenticated','public.af_contextual_news_ingest(uuid,text,text,date,text,text,text,text)','EXECUTE') or has_table_privilege('authenticated','public.af_contextual_news_receipts','SELECT') then raise exception 'Privilege leak';end if;
end $$;
rollback;
