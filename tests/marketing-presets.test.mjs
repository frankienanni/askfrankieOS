import test from 'node:test';
import assert from 'node:assert/strict';
import {MARKETING_PRESETS,marketingPreset} from '../public/marketing-presets.js';
import {workflowPlan,workflowAction} from '../lib/workflow.mjs';
test('all nine marketing presets satisfy existing workflow contract',()=>{
 assert.equal(MARKETING_PRESETS.length,9);
 for(const {id} of MARKETING_PRESETS){
  const p=marketingPreset(id);
  const plan=workflowPlan({objective:'Synthetic client 000 evidence review',steps:p.steps});
  assert.deepEqual(plan.steps,p.steps);
  assert.ok(p.steps.length+1<=8);
  assert.ok(p.steps.every(s=>!['publish','send','spend'].includes(s.role)));
 }
});
test('marketing council collects distinct perspectives and preserves dissent',()=>{
 const p=marketingPreset('marketing-council');
 assert.equal(new Set(p.steps.slice(0,4).map(s=>s.role)).size,4);
 assert.ok(p.steps.slice(0,4).every(s=>s.depends_on.length===0));
 assert.deepEqual(p.steps[4].depends_on,[1,2,3,4]);
 assert.match(p.steps[4].brief,/preserving disagreement/);
});
test('presets do not share mutable state and reject unknown IDs',()=>{
 const a=marketingPreset('campaign-launch');a.steps[0].brief='changed';a.steps[1].depends_on.push(99);
 const b=marketingPreset('campaign-launch');assert.notEqual(b.steps[0].brief,'changed');assert.deepEqual(b.steps[1].depends_on,[1]);
 for(const id of ['constructor','__proto__','unknown',null])assert.throws(()=>marketingPreset(id));
});
test('preset submission cannot bypass existing founder confirmation',async()=>{
 const p=marketingPreset('marketing-council');
 const db=()=>{throw Error('unexpected DB access')};
 const r=await workflowAction({action:'workflow_create',objective:'Fixture',steps:p.steps},{db,respond:(body,status)=>({body,status}),client:{id:'00000000-0000-4000-8000-000000000000'}});
 assert.equal(r.status,409);
});

test('contextual lifecycle presets use evidence, benefit and confirmed post-sale milestones',()=>{
 const a=marketingPreset('contextual-lifecycle-acquisition'),p=marketingPreset('lifecycle-post-acquisition');
 assert.equal(a.steps.length,7);assert.equal(p.steps.length,5);
 assert.match(a.steps[0].brief,/observed sentiment/);
 assert.match(a.steps[0].brief,/no individual or sensitive profiling/i);
 assert.match(a.steps[1].brief,/genuine benefit/);
 assert.match(a.steps[6].brief,/confirmed CRM event/);
 assert.match(p.steps[0].brief,/without evidence/);
 assert.match(p.steps[1].brief,/without review gating/);
 assert.match(p.steps[4].brief,/Do not activate/);
});
