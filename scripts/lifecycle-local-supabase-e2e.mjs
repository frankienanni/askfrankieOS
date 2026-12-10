// Isolated Supabase Auth + PostgREST + OS handler integration. Never target a hosted project.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const status=JSON.parse(await readFile(process.argv[2],'utf8'));
const api=new URL(status.API_URL),dbUrl=new URL(status.DB_URL);
const loopback=u=>['127.0.0.1','localhost','[::1]'].includes(u.hostname);
assert.ok(loopback(api)&&loopback(dbUrl)&&api.protocol==='http:'&&['postgres:','postgresql:'].includes(dbUrl.protocol),'Local stack only');
const keyMode=process.env.AF_TEST_KEY_MODE??'legacy';
assert.ok(['legacy','modern'].includes(keyMode),'Unknown test key mode');
const anon=keyMode==='modern'?status.PUBLISHABLE_KEY:status.ANON_KEY;
const svc=keyMode==='modern'?status.SECRET_KEY:status.SERVICE_ROLE_KEY;
assert.ok(typeof anon==='string'&&typeof svc==='string'&&anon&&svc,'Requested local test keys missing; no fallback');
if(keyMode==='modern'){assert.ok(anon.startsWith('sb_publishable_')&&svc.startsWith('sb_secret_'),'Expected modern local API keys');}
const psql=(args)=>execFileSync('psql',[status.DB_URL,'-v','ON_ERROR_STOP=1',...args],{stdio:['ignore','pipe','pipe']}).toString().trim();
assert.match(psql(['-Atc',"show server_version"]),/^17\./);
const plan=JSON.parse(await readFile(new URL('../database-plan.json',import.meta.url),'utf8'));
assert.equal(plan.migrations.length,46);
assert.equal(psql(['-Atc',"select count(*) from information_schema.tables where table_schema='public' and table_name like 'af_%'"]),'0','Expected disposable clean database');
for(const m of plan.migrations){
  if(m.path==='supabase/tenant-isolation.sql'){
    psql(['-c',"insert into storage.buckets(id,name,public) values('af-client-assets','af-client-assets',false) on conflict(id) do nothing"]);
    psql(['-c',"create policy af_assets_no_direct_user on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'af-client-assets') with check(bucket_id<>'af-client-assets')"]);
  }
  try{psql(['-f',new URL('../'+m.path,import.meta.url).pathname]);}catch(e){console.error('Migration failed: '+m.path+' '+String(e.stderr).slice(-2000));throw Error('Local migration failed');}
}
psql(['-c',"notify pgrst, 'reload schema'"]);
const original=globalThis.fetch;
globalThis.fetch=(input,init)=>{const u=new URL(input instanceof Request?input.url:input);assert.equal(u.origin,api.origin,'External requests prohibited in this test');return original(input,{...init,redirect:'error'});};
const request=async(path,{method='GET',key=svc,token,body}={})=>{
 const bearer=token??(key.startsWith('sb_')?null:key);
 const r=await fetch(api.origin+path,{method,headers:{apikey:key,...(bearer?{Authorization:'Bearer '+bearer}:{}),'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 const s=await r.text();let data=null;try{data=JSON.parse(s)}catch{}return {status:r.status,ok:r.ok,data};
};
const success=async(path,opts)=>{const r=await request(path,opts);assert.ok(r.ok,path+' HTTP '+r.status+' '+JSON.stringify(r.data).slice(0,250));return r.data};
const rpc=(name,body)=>success('/rest/v1/rpc/'+name,{method:'POST',body});
const password=randomBytes(24).toString('hex')+'aA1!';
const createUser=email=>success('/auth/v1/admin/users',{method:'POST',body:{email,password,email_confirm:true}});
const email='owner@af-test.example',owner=await createUser(email),stranger=await createUser('other@af-test.example');
assert.ok(owner.id&&stranger.id);
Object.assign(process.env,{SUPABASE_URL:api.origin,SUPABASE_ANON_KEY:anon,SUPABASE_SERVICE_ROLE_KEY:svc,OWNER_EMAIL:email,OWNER_USER_ID:owner.id,AF_STRICT_SESSION_CHECK:'true',AF_PRIVILEGED_MFA_REQUIRED:'false',AF_CONTEXTUAL_NEWS_ENABLED:'false',AF_WORKFLOW_ENABLED:'false',AF_LIFECYCLE_CRM_ENABLED:'false',OPENAI_API_KEY:'',OPENAI_MODEL:''});
const {default:handler}=await import('../netlify/functions/os.mjs');
const {marketingPreset}=await import('../public/marketing-presets.js');
const A='00000000-0000-4000-8000-000000000000';
const call=async(body,token)=>{const r=await handler(new Request('http://127.0.0.1/.netlify/functions/os',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}));return {status:r.status,data:await r.json()}};
const login=await call({action:'login',email,password});
assert.equal(login.status,200);assert.ok(login.data.token);
const token=login.data.token;
const otherLogin=await success('/auth/v1/token?grant_type=password',{method:'POST',key:anon,body:{email:'other@af-test.example',password}});
assert.equal((await call({action:'workflow_load',client_id:A})).status,401);
assert.equal((await call({action:'workflow_load',client_id:A},otherLogin.access_token)).status,401);
const authed=(body,id=A)=>call({...body,client_id:id},token);
let clients=await authed({action:'director_clients'});
assert.equal(clients.status,200);assert.equal(clients.data.clients.length,1);assert.equal(clients.data.clients[0].id,A);
const profile={identity:'Synthetic tenant',audience:'Test SMEs',voice:'Plain',objectives:'Evidence test',constraints:'Draft only'};
const other=await authed({action:'director_create',name:'Isolated tenant fixture',profile});
assert.equal(other.status,201);const B=other.data.client_id;
const today=new Date().toISOString().slice(0,10),yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10),tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
// Verify privileged Storage access and ordinary key isolation on the disposable stack.
const privateBucket=await success('/storage/v1/bucket/af-client-assets');assert.equal(privateBucket.public,false);
assert.ok(!(await request('/storage/v1/bucket/af-client-assets',{key:anon})).ok,'Public key accessed private bucket');
const caseId='22222222-2222-4222-8222-222222222222',evidenceRef='33333333-3333-4333-8333-333333333333',receiptId='44444444-4444-4444-8444-444444444444';
const caseBody={action:'privacy_open',confirm:true,case_id:caseId,request_type:'erasure',received_on:today,evidence_ref:evidenceRef};
assert.equal((await call({...caseBody,client_id:A},otherLogin.access_token)).status,401);
assert.equal((await authed(caseBody)).status,201);
assert.equal((await authed(caseBody)).data.already_recorded,true);
const receipt={action:'privacy_receipt',confirm:true,case_id:caseId,receipt_id:receiptId,step:'backup_reconciliation',outcome:'pending',evidence_ref:evidenceRef};
assert.equal((await authed(receipt,B)).status,404);
const recorded=await authed(receipt);assert.equal(recorded.status,201);assert.equal(recorded.data.erasure_performed,false);
assert.equal((await authed({action:'privacy_cases'},B)).data.rows.length,0);
assert.equal((await authed({action:'privacy_cases'})).data.rows.length,2);
const signal=await authed({action:'market_record',confirm:true,category:'market_demand',title:'Synthetic Malta event',source_url:'https://example.test/event',observed_on:today,review_by:tomorrow,evidence:'Synthetic evidence fixture only',hypothesis:'Synthetic opportunity'});
assert.equal(signal.status,201);
assert.equal((await authed({action:'market_review',confirm:true,id:signal.data.id,state:'reviewed'},B)).status,404);
assert.equal((await authed({action:'market_review',confirm:true,id:signal.data.id,state:'reviewed'})).status,200);
const obs=await authed({action:'audience_observation',confirm:true,stage:'problem_aware',source_type:'consented_survey',country:'MT',locale:'en-MT',period_start:yesterday,period_end:today,channel:'fixture',source_ref:'synthetic-survey',sample_unit:'responses',summary:'Synthetic aggregate needs',limitations:'Test only, not population evidence',positive:4,neutral:4,negative:4,mixed:0,unknown:0,aggregate_attested:true});
assert.equal(obs.status,201);
const ev=await authed({action:'contextual_evidence'});assert.equal(ev.status,200);assert.equal(ev.data.evidence.signals.length,1);assert.equal(ev.data.evidence.sentiment.length,1);assert.ok(ev.data.brief);
const foreign=await authed({action:'contextual_evidence'},B);assert.equal(foreign.status,200);assert.deepEqual(foreign.data.evidence,{signals:[],sentiment:[]});
const preset=marketingPreset('contextual-lifecycle-acquisition'),body={action:'workflow_create',objective:'Synthetic acquisition',steps:preset.steps};
body.steps[0].brief=ev.data.brief;
assert.equal((await authed(body)).status,409);
const wf=await authed({...body,confirm:true});assert.equal(wf.status,201);assert.ok(wf.data.workflow_id);
const loaded=await authed({action:'workflow_load'});assert.equal(loaded.status,200);assert.equal(loaded.data.steps.length,8);assert.ok(loaded.data.jobs.every(j=>j.status==='pending'));
assert.equal((await authed({action:'workflow_load'},B)).data.steps.length,0);
assert.equal((await authed({action:'workflow_state',confirm:true,workflow_id:wf.data.workflow_id,state:'paused'})).status,200);
for(const credentials of [{key:anon},{key:anon,token:otherLogin.access_token}]){
 const direct=await request('/rest/v1/af_workflows?select=id',credentials);
 assert.ok(!direct.ok||direct.data?.length===0,'Direct workflow data leaked');
 const privileged=await request('/rest/v1/rpc/af_lifecycle_prepare',{...credentials,method:'POST',body:{p_client:A}});
 assert.ok(!privileged.ok,'Direct lifecycle execution leaked');
}
// Run the existing full CRM fixture via real local PostgreSQL; then check RPC through PostgREST.
psql(['-f',new URL('../tests/sql/lifecycle-handoff-checks.sql',import.meta.url).pathname]);
psql(['-f',new URL('../tests/sql/website-lifecycle-checks.sql',import.meta.url).pathname]);
// Proposed additive reconciliation on disposable databases only.
psql(['-f',new URL('../docs/recovery/af-dec10-reconciled-acl-lifecycle-review.sql',import.meta.url).pathname]);
psql(['-f',new URL('../tests/sql/reconciled-acl-lifecycle-checks.sql',import.meta.url).pathname]);
psql(['-f',new URL('../tests/sql/lifecycle-handoff-checks.sql',import.meta.url).pathname]);
psql(['-c',"notify pgrst, 'reload schema'"]);
const prep=await rpc('af_lifecycle_prepare',{p_client:A});assert.equal(prep.state,'prepared');assert.equal(prep.internal_tasks,0);
const {collectLifecycleHandoffs}=await import('../lib/lifecycle-handoff.mjs');
assert.equal((await collectLifecycleHandoffs({db:()=>{throw Error('Unexpected call')},env:{}})).state,'disabled');
assert.equal((await authed({action:'contextual_news',confirm:true,topic:'business',region:'MT'})).data.state,'disabled');
console.log(JSON.stringify({state:'PASS',key_mode:keyMode,review_reconciliation:true,privacy_register:true,storage_access:true,migrations:plan.migrations.length,auth:'real_local',postgrest:'real_local',strict_session:true,client000:true,tenant_isolation:true,workflow_jobs:8,crm_regression:true,external_calls:0,paid_ai_calls:0,production_writes:0}));
