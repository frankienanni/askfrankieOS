import test from 'node:test';
import assert from 'node:assert/strict';
import {getSource,ingestCDP,cdpEndpoint} from '../lib/customer-360.mjs';
const a='00000000-0000-4000-8000-000000000000',b='11111111-1111-4111-8111-111111111111',key='test-key-'.padEnd(60,'a'),other='test-key-'.padEnd(60,'b'),identity='identity-'.padEnd(60,'c');
const env={AF_CDP_INGEST_ENABLED:'true',AF_CDP_SOURCES_JSON:JSON.stringify({[a]:{identity_key:identity,measurement_only:false,sources:[{api_key:key,measurement_only:false,actions:['consent','touch','withdraw','language']},{api_key:other,actions:['account','conversion']}]}})};
const respond=(body,status=200)=>({body,status});
test('source credentials scoped by tenant and capability, no implicit personalized tracking',async()=>{const s=getSource(env,a,'Bearer '+key);assert.equal(s.measurement_only,false);assert.equal(getSource(env,b,'Bearer '+key),null);assert.equal(getSource(env,a,'Bearer '+other).measurement_only,true);const d=await ingestCDP({action:'conversion'},{client:{id:a},source:s,respond,db:async()=>{throw Error('Unexpected database call')}});assert.equal(d.status,403)});
test('consent creates an opaque random token; no raw token or locale without purpose is stored',async()=>{const source=getSource(env,a,'Bearer '+key);let row;const d=await ingestCDP({action:'consent',confirmed:true,analytics:true,personalization:false,days:30,policy_version:'v1',source_ref:'receipt-1',browser_locale:'it-IT'},{client:{id:a},source,respond,db:async(path,method,p)=>{assert.equal(path,'af_cdp_visitors');row=p;return []}});assert.equal(d.status,201);assert.match(d.body.visitor_token,/^[A-Za-z0-9_-]{43}$/);assert.notEqual(row.token_hash,d.body.visitor_token);assert.equal(row.browser_locale,null);assert.equal(row.client_id,a)});
test('no account matching without verified identity and no first payment without first-ever assertion',async()=>{const source=getSource(env,a,'Bearer '+other);await assert.rejects(ingestCDP({action:'account',identity_verified:false},{client:{id:a},source,respond,db:async()=>{throw Error('Unexpected')}}));await assert.rejects(ingestCDP({action:'conversion',kind:'ftd',verified:true,identity_verified:true},{client:{id:a},source,respond,db:async()=>{throw Error('Unexpected')}}));assert.equal((await cdpEndpoint(new Request('https://fixture.invalid',{method:'POST',body:'{}'}),{env:{},fetcher:async()=>{throw Error('Unexpected')}})).status,503)});

test('locale write rechecks active personalization at mutation time',async()=>{
 const source=getSource(env,a,'Bearer '+key);
 const visitor={id:'fixture-visitor',personalization:true,expires_at:new Date(Date.now()+60000).toISOString()};
 const calls=[];
 const result=await ingestCDP({action:'language',visitor_token:'a'.repeat(43),browser_locale:'it-IT'},{client:{id:a},source,respond,db:async(path,method,p)=>{
   calls.push({path,method,p});
   if(method==='PATCH'){assert.match(path,/personalization=eq\.true/);assert.match(path,/expires_at=gt\./);return []}
   return [visitor]
 }});
 assert.equal(calls.length,2);
 assert.equal(result.status,409);
});
test('privacy-only mode does not authorize ordinary ingestion',()=>{
 const privacyEnv={...env,AF_CDP_INGEST_ENABLED:'false',AF_CDP_PRIVACY_ENABLED:'true'};
 assert.equal(getSource(privacyEnv,a,'Bearer '+key),null);
 assert.ok(getSource(privacyEnv,a,'Bearer '+key,{privacy:true}));
 assert.equal(getSource(privacyEnv,b,'Bearer '+key,{privacy:true}),null);
});

test('source erasure is held before database mutation even if every source attestation is true',async()=>{
 const source={...getSource(env,a,'Bearer '+key),actions:['erase']};
 for(const body of [{action:'erase'},{action:'erase',account_ref:'opaque-fixture',identity_verified:true,erasure_authorized:true,financial_retention_reviewed:true}]){
  const r=await ingestCDP(body,{client:{id:a},source,respond,db:async()=>{throw Error('No database operation permitted')}});
  assert.equal(r.status,409);assert.equal(r.body.manual_privacy_review_required,true);assert.equal(r.body.erased_from_cdp,false);
 }
});
test('withdrawal and declared-needs removal remain available to an authorized privacy source',async()=>{
 const source={...getSource(env,a,'Bearer '+key),actions:['withdraw','withdraw_needs']};
 for(const [action,rpc] of [['withdraw','af_cdp_withdraw'],['withdraw_needs','af_cdp_delete_needs']]){
  let count=0;const r=await ingestCDP({action,visitor_token:'a'.repeat(43)},{client:{id:a},source,respond,db:async(path,method,p)=>{count++;assert.equal(path,'rpc/'+rpc);assert.equal(method,'POST');assert.equal(p.p_client,a);assert.match(p.p_token,/^[a-f0-9]{64}$/);assert.notEqual(p.p_token,'a'.repeat(43));return true;}});
  assert.equal(count,1);assert.equal(r.body.recorded,true);
 }
});
