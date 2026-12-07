import test from 'node:test';
import assert from 'node:assert/strict';
import {brandBrief,mediaPlan,compareBenchmark} from '../lib/creative-capabilities.mjs';
import {geminiDraft} from '../lib/gemini-draft.mjs';
const c='00000000-0000-4000-8000-000000000000',j='11111111-1111-4111-8111-111111111111';
const profile={clientId:c,approved:true,version:'v1',name:'Fixture',voice:'Practical',positioning:'Fixture business',visualRules:'Fixture palette',claims:[]};
const campaign={clientId:c,approved:true,version:'c1',brandVersion:'v1',goal:'Bookings',audience:'Businesses',language:'en'};
test('brand brief is tenant and approved version bound',()=>{
 const opts={clientId:c,profile,campaign,channel:'instagram'};
 assert.equal(brandBrief(opts).clientId,c);
 assert.equal(brandBrief({...opts,channel:'linkedin'}).channel,'linkedin');
 assert.throws(()=>brandBrief({...opts,profile:{...profile,clientId:j}}));
 assert.throws(()=>brandBrief({...opts,campaign:{...campaign,brandVersion:'old'}}));
 assert.throws(()=>brandBrief({...opts,profile:{...profile,approved:false}}));
});
test('media remains draft only, validates quotes and scene duration',()=>{
 const brief=brandBrief({clientId:c,profile,campaign,channel:'instagram'});
 const opts={brief,seconds:8,aspect:'9:16',scenes:[{seconds:8,visual:'Fixture',copy:'Fixture'}],quoteCents:100,remainingCents:200,rightsConfirmed:true};
 assert.equal(mediaPlan(opts).dispatchAllowed,false);
 assert.equal(mediaPlan({...opts,rightsConfirmed:false}).state,'rights_review_required');
 assert.throws(()=>mediaPlan({...opts,quoteCents:201}));
 assert.throws(()=>mediaPlan({...opts,seconds:7}));
});
test('benchmark rejects incomparable briefs and does not invent savings',()=>{
 const a={costCents:100,founderMinutes:10,elapsedMinutes:20,accepted:true,briefDigest:'fixture'};
 assert.equal(compareBenchmark(a,{...a,costCents:50}).costSavingsPct,50);
 assert.throws(()=>compareBenchmark(a,{...a,briefDigest:'other'}));
 assert.equal(compareBenchmark({...a,costCents:0},a).costSavingsPct,null);
});
test('Gemini explicit permission and reservation before a single mocked request',async()=>{
 const model='gemini-fixture',now=Date.parse('2026-12-07'),env={AF_GEMINI_ENABLED:'true',GEMINI_API_KEY:'fixture',AF_GEMINI_MODELS:model},permission={client_id:c,gemini_enabled:true,expires_at:'2026-12-08'};
 let requests=0,reservations=0;
 const opts={clientId:c,jobId:j,model,now,env,permission,instructions:'Fixture',input:'Fixture',reserve:async()=>{reservations++;return true},fetcher:async(url,o)=>{requests++;assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-fixture:generateContent');assert.equal(o.headers['x-goog-api-key'],'fixture');assert.equal(o.redirect,'error');return {ok:true,json:async()=>({candidates:[{finishReason:'STOP',content:{parts:[{text:'internal',thought:true},{text:'fixture result'}]}}],usageMetadata:{totalTokenCount:2}})}}};
 assert.equal((await geminiDraft(opts)).output,'fixture result');
 await assert.rejects(()=>geminiDraft({...opts,env:{}}));
 await assert.rejects(()=>geminiDraft({...opts,permission:{...permission,client_id:j}}));
 await assert.rejects(()=>geminiDraft({...opts,permission:{...permission,expires_at:'2026-12-01'}}));
 await assert.rejects(()=>geminiDraft({...opts,model:'gemini-other'}));
 await assert.rejects(()=>geminiDraft({...opts,reserve:async()=>false}));
 assert.equal(requests,1);assert.equal(reservations,1);
 await assert.rejects(()=>geminiDraft({...opts,fetcher:async()=>{requests++;return {ok:false}}}));
 assert.equal(requests,2);
});
