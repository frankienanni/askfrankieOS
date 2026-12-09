import test from 'node:test';
import assert from 'node:assert/strict';
import {MARKETING_PRESETS,marketingPreset} from '../public/marketing-presets.js';
import {workflowAction,runWorkflowOnce} from '../lib/workflow.mjs';
import {executionTick} from '../lib/execution-runtime.mjs';
import {FOUNDER_ID as clientId} from '../lib/tenant.mjs';
const uuid=n=>'11111111-1111-4111-8111-'+String(n).padStart(12,'0');
const profile={identity:'AskFrankie synthetic fixture',audience:'SMEs',voice:'Practical',objectives:'Qualified leads',constraints:'Draft only'};
const client={id:clientId,name:'AskFrankie'};
const env={AF_WORKFLOW_ENABLED:'true',AF_WORKFLOW_RESERVE_EUR:'0.1',AF_AI_CALL_LIMIT:'-1',AF_AI_EUR_RATES_JSON:JSON.stringify({fixture:{input:2,output:8,evidence_ref:'synthetic only'}}),OPENAI_API_KEY:'synthetic',OPENAI_MODEL:'fixture',AF_EXECUTION_RUNTIME:'netlify'};
const expected={'content-intelligence':4,'ai-search':4,'brand-review':3,'marketing-council':6,'campaign-launch':7,'lifecycle-email':3,'company-research':3,'contextual-lifecycle-acquisition':8,'lifecycle-post-acquisition':6};
test('all nine Client 000 presets traverse existing workflow and runtime with synthetic dependencies and caps',async()=>{
 let aggregate=0, cents=0;
 for(const {id} of MARKETING_PRESETS){
  const preset=marketingPreset(id);let jobs=[],reserved=0,dayCalls=0,providerCalls=0,days=1,cap=0;
  const context=j=>({workflow_id:uuid(999),ready:j.deps.every(n=>['review','approved'].includes(jobs[n-1].status)),prior_drafts:j.deps.map(n=>({position:n,role:jobs[n-1].role,output:jobs[n-1].output}))});
  const db=async(path,method='GET',body)=>{
   if(path.startsWith('af_director_profiles?')){assert.match(path,new RegExp('client_id=eq.'+clientId));return [{client_id:clientId,version:1,profile}];}
   if(path==='rpc/af_workflow_create'){
    assert.equal(body.p_client,clientId);assert.equal(body.p_version,1);assert.deepEqual(body.p_steps,preset.steps);
    const all=[...body.p_steps,{role:'quality',brief:'Audit prior drafts',depends_on:body.p_steps.map((_,i)=>i+1)}];
    jobs=all.map((s,i)=>({id:uuid(i+1),client_id:clientId,client:'AskFrankie',profile_version:1,role:s.role,brief:JSON.stringify({schema:'af-workflow-v1',brief:s.brief}),deps:s.depends_on,status:'pending'}));
    return uuid(999);
   }
   if(path==='rpc/af_workflow_claim'){
    assert.equal(body.p_ceiling,0.1);assert.equal(body.p_global_limit,-1);
    const j=jobs.find(j=>j.status==='pending'&&context(j).ready);
    if(!j||reserved+10>cap)return null;
    reserved+=10;dayCalls++;j.status='running';return {job:j,context:context(j)};
   }
   if(path==='rpc/af_workflow_context'){assert.equal(body.p_client,clientId);return context(jobs.find(j=>j.id===body.p_job));}
   if(path==='rpc/af_service_entitled'){assert.equal(body.p_client,clientId);return true;}
   if(path.startsWith('af_provider_permissions?'))return [];
   if(path==='rpc/af_model_route')return {client_id:clientId,job_id:body.p_job,model:'fixture'};
   if(path.startsWith('af_os_jobs?')&&method==='PATCH'){
    assert.ok(path.includes('client_id=eq.'+clientId));assert.ok(path.includes('status=eq.running'));
    const j=jobs.find(j=>path.includes('id=eq.'+j.id)&&j.status==='running');
    assert.ok(j);Object.assign(j,body);return [j];
   }
   throw Error('Unexpected mocked DB path '+path);
  };
  const fetcher=async(url,opts)=>{
   assert.equal(url,'https://api.openai.com/v1/responses');
   const body=JSON.parse(opts.body),input=JSON.parse(body.input);
   const j=jobs.find(j=>j.status==='running');assert.ok(j);
   assert.equal(input.job.client_id,clientId);assert.deepEqual(input.job.approved_profile,profile);
   assert.deepEqual(input.workflow.prior_drafts,context(j).prior_drafts);
   assert.equal(body.store,false);providerCalls++;
   return Response.json({status:'completed',output:[{content:[{type:'output_text',text:'Synthetic '+id+' '+j.role+' '+j.id}]}],usage:{input_tokens:100,output_tokens:20}});
  };
  const payload={action:'workflow_create',objective:'Synthetic '+id,steps:preset.steps};
  const respond=(body,status)=>({body,status});
  assert.equal((await workflowAction(payload,{db,respond,client})).status,409);
  assert.equal(jobs.length,0);
  assert.equal((await workflowAction({...payload,confirm:true},{db,respond,client})).status,201);
  const local={...env};
  const tick=target=>executionTick({target,env:local,configured:()=>true,run:()=>runWorkflowOnce({db,env:local,fetcher})});
  assert.equal((await tick('netlify')).state,'idle');assert.equal(providerCalls,0);
  cap=expected[id]*10;
  for(let i=0;i<expected[id];i++){
   if(i===1){local.AF_EXECUTION_RUNTIME='external';local.AF_EXTERNAL_WORKER_ENABLED='true';assert.equal((await tick('netlify')).state,'disabled');}
   const target=local.AF_EXECUTION_RUNTIME;
   assert.equal((await tick(target)).state,'review',id+' step '+i);
  }
  assert.equal((await tick('external')).state,'idle');
  assert.equal(jobs.length,expected[id]);assert.equal(providerCalls,expected[id]);assert.equal(reserved,cap);
  assert.ok(jobs.every(j=>j.status==='review'&&typeof j.output==='string'&&j.usage.af_cost.estimated_eur===0.00036));assert.equal(jobs.at(-1).role,'quality');
  aggregate+=providerCalls;cents+=reserved;
  console.log('AF_BENCHMARK '+JSON.stringify({id,jobs:jobs.length,providerCalls,reservedCents:reserved,simulatedDays:days,syntheticEstimatedEur:providerCalls*0.00036,actualPaidCalls:0}));
 }
 assert.equal(aggregate,44);assert.equal(cents,440);
 console.log('AF_BENCHMARK_TOTAL '+JSON.stringify({presets:9,providerCalls:aggregate,reservedCents:cents,actualPaidCalls:0}));
});
