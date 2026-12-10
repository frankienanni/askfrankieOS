import test from 'node:test';
import assert from 'node:assert/strict';
import os from '../netlify/functions/os.mjs';
import netlifyWorker from '../netlify/functions/workflow-worker.mjs';
import {db,configured} from '../netlify/functions/social.mjs';
import {executionTick} from '../lib/execution-runtime.mjs';
import {runWorkflowOnce} from '../lib/workflow.mjs';
import {FOUNDER_ID as A} from '../lib/tenant.mjs';
const B='11111111-1111-4111-8111-111111111111';
const W='22222222-2222-4222-8222-222222222222';
const ids=['33333333-3333-4333-8333-333333333331','33333333-3333-4333-8333-333333333332','33333333-3333-4333-8333-333333333333'];
const profile={identity:'AskFrankie synthetic fixture',audience:'SMEs',voice:'Practical',objectives:'Test draft only',constraints:'No live actions'};
test('Client 000 synthetic API -> worker -> provider -> review -> founder approval',async()=>{
 const originalFetch=globalThis.fetch, saved={...process.env};
 Object.assign(process.env,{SUPABASE_URL:'https://mock.invalid',SUPABASE_ANON_KEY:'test-anon',SUPABASE_SERVICE_ROLE_KEY:'test-server',OWNER_EMAIL:'owner@example.test',OWNER_USER_ID:A,OPENAI_API_KEY:'test-key',OPENAI_MODEL:'test-model',AF_WORKFLOW_ENABLED:'true',AF_WORKFLOW_RESERVE_EUR:'0.1',AF_AI_CALL_LIMIT:'3',AF_EXECUTION_RUNTIME:'netlify',AF_EXTERNAL_WORKER_ENABLED:'false',AF_STRICT_SESSION_CHECK:'false',AF_PRIVILEGED_MFA_REQUIRED:'false',AF_ROUTING_MODELS:'',AF_MODEL_ROUTING_ENABLED:'false',AF_PROMPT_CACHE_ACCOUNTING_ENABLED:'false'});
 let jobs=[], reserved=0, cap=0, providerCalls=0, badProvider=false, version=1, mismatch=false;
 const requests=[];
 globalThis.fetch=async(input,opts={})=>{
  const u=new URL(input), method=opts.method||'GET', body=opts.body?JSON.parse(opts.body):null;
  requests.push({host:u.hostname,path:u.pathname,method});
  if(u.hostname==='api.openai.com'){
   providerCalls++;
   const ctx=JSON.parse(body.input);
   assert.equal(ctx.job.client_id,A);
   assert.equal(ctx.job.approved_profile_version,1);
   assert.deepEqual(ctx.job.approved_profile,profile);
   assert.equal(body.store,false);
   assert.equal(body.model,'test-model');
   assert.match(body.instructions,/No external actions/);
   assert.equal(ctx.workflow.prior_drafts.length,providerCalls===1?0:providerCalls===2?1:2);
   if(badProvider)return new Response('fixture failure',{status:503});
   return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'Synthetic draft '+providerCalls}]}],usage:{input_tokens:100,output_tokens:20}});
  }
  assert.equal(u.hostname,'mock.invalid','No real service may be reached');
  if(u.pathname==='/auth/v1/user')return Response.json({id:A,email:'owner@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',is_anonymous:false});
  const table=u.pathname.split('/').at(-1),q=u.searchParams;
  if(table==='af_clients')return Response.json([A,B].filter(x=>q.get('id')==='eq.'+x).map(id=>({id,name:id===A?'AskFrankie':'Other client',status:'active'})));
  if(table==='af_director_profiles'){
   const cid=q.get('client_id')?.slice(3);
   return Response.json([{client_id:mismatch?B:cid,version:q.has('version')?Number(q.get('version').slice(3)):version,profile}]);
  }
  if(table==='af_workflow_create'){
   assert.equal(body.p_client,A);assert.equal(body.p_version,1);
   assert.deepEqual(body.p_steps.map(x=>x.role),['marketing','social']);
   jobs=[...body.p_steps,{role:'quality',brief:'QA'}].map((s,i)=>({id:ids[i],client_id:A,client:'AskFrankie',profile_version:1,status:'pending',role:s.role,brief:s.brief}));
   return Response.json(W);
  }
  const context=j=>({workflow_id:W,ready:jobs.slice(0,jobs.indexOf(j)).every(p=>['review','approved'].includes(p.status)),prior_drafts:jobs.slice(0,jobs.indexOf(j)).map(p=>({output:p.output}))});
  if(table==='af_workflow_claim'){
   assert.equal(body.p_ceiling,0.1);assert.equal(body.p_global_limit,3);
   const j=jobs.find(j=>j.status==='pending'&&context(j).ready);
   if(!j||reserved>=cap)return Response.json(null);
   reserved++;j.status='running';return Response.json({job:j,context:context(j)});
  }
  if(table==='af_workflow_context'){assert.equal(body.p_client,A);return Response.json(context(jobs.find(j=>j.id===body.p_job)));}
  if(table==='af_service_entitled'){assert.equal(body.p_client,A);return Response.json(true);}
  if(table==='af_provider_permissions'||table==='af_audience_handoffs')return Response.json([]);
  if(table==='af_model_route')return Response.json({client_id:A,job_id:body.p_job,model:'test-model'});
  if(table==='af_os_jobs'){
   const found=jobs.filter(j=>q.get('client_id')==='eq.'+j.client_id&&(!q.has('id')||q.get('id')==='eq.'+j.id)&&(!q.has('status')||q.get('status')==='eq.'+j.status));
   if(method==='PATCH')found.forEach(j=>Object.assign(j,body));
   return Response.json(found);
  }
  throw Error('Unexpected mocked route '+table);
 };
 const request=(body,cid=A,auth=true)=>new Request('https://os.invalid/.netlify/functions/os',{method:'POST',headers:auth?{Authorization:'Bearer fixture'}:{},body:JSON.stringify({...body,client_id:cid})});
 const payload={action:'workflow_create',objective:'Synthetic SME content campaign',steps:[{role:'marketing',brief:'Plan content'},{role:'social',brief:'Adapt content'}]};
 const tick=async()=>await (await netlifyWorker()).json();
 const external=()=>executionTick({target:'external',env:process.env,configured,run:()=>runWorkflowOnce({db,env:process.env})});
 try{
  assert.equal((await os(request({...payload,confirm:true},A,false))).status,401);
  assert.equal((await os(request(payload))).status,409);
  assert.equal(jobs.length,0);
  assert.equal((await os(request({...payload,confirm:true}))).status,201);
  assert.equal((await tick()).state,'idle');assert.equal(providerCalls,0);
  cap=3;
  assert.equal((await external()).state,'disabled');
  assert.equal((await tick()).state,'review');assert.equal(jobs[0].status,'review');
  assert.equal((await os(request({action:'approve',id:ids[0]},B))).status,404);
  assert.equal((await os(request({action:'approve',id:ids[0]},A,false))).status,401);
  assert.equal((await os(request({action:'approve',id:ids[0]}))).status,200);
  assert.equal(jobs[0].status,'approved');
  assert.equal((await os(request({action:'approve',id:ids[0]}))).status,409);
  process.env.AF_EXECUTION_RUNTIME='external';process.env.AF_EXTERNAL_WORKER_ENABLED='true';
  assert.equal((await tick()).state,'disabled');
  assert.equal((await external()).state,'review');
  assert.equal((await external()).state,'review');
  assert.equal(jobs[2].role,'quality');
  assert.equal((await external()).state,'idle');assert.equal(providerCalls,3);
  assert.equal(jobs[2].status,'review');
  assert.equal((await os(request({action:'reject',id:ids[2]}))).status,200);
  assert.equal(jobs[2].status,'rejected');
  // New synthetic workflow: stale profile denies before provider access.
  reserved=0;assert.equal((await os(request({...payload,confirm:true}))).status,201);
  version=2;assert.equal((await external()).state,'failed');assert.equal(providerCalls,3);
  assert.equal(jobs[0].status,'failed');
  assert.equal((await external()).state,'idle');assert.equal(providerCalls,3);
  assert.equal(requests.filter(r=>r.host==='api.openai.com').length,3);
 }finally{
  globalThis.fetch=originalFetch;
  for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];
  Object.assign(process.env,saved);
 }
});
