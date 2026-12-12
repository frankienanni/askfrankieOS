import test from 'node:test';
import assert from 'node:assert/strict';
import {STRATEGIC_INTELLIGENCE_POLICY as policy} from '../lib/strategic-intelligence.mjs';
import {DIRECTOR_INSTRUCTIONS} from '../lib/director.mjs';
import {instructions,roles} from '../lib/logic.mjs';
const cid='11111111-1111-4111-8111-111111111111';
test('director and every ordinary specialist inherit the shared methodology',()=>{
 assert.ok(DIRECTOR_INSTRUCTIONS.includes(policy));
 for(const role of Object.keys(roles)){
  const prompt=instructions(role,'Draft brief','Synthetic client',cid);
  assert.ok(prompt.endsWith(policy),role);
  assert.ok(!prompt.includes('EUR690'),role);
 }
});
test('structured advertising handoffs retain policy and original controls',()=>{
 for(const schema of ['af-workflow-v1','af-persona-handoff-v1']){
  const prompt=instructions('advertising',JSON.stringify({schema}),'Synthetic client',cid);
  assert.ok(prompt.endsWith(policy));
  assert.match(prompt,/No external actions|Do not execute/);
 }
});
test('policy requires founder-first exact-revision client acceptance and does not grant execution',()=>{
 assert.match(policy,/Only the founder may decide what to submit/);
 assert.match(policy,/Client acceptance of the exact approved revision/);
 assert.match(policy,/No automatic external contact, publication, spend, deployment or implementation/);
 assert.match(policy,/no draft or mandate is execution authority/);
 assert.throws(()=>instructions('unknown','brief','Synthetic client',cid));
});
