import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluate, runOnce } from '../engine/execution.mjs';
const job = {id:'job-1',clientId:'000',action:'content-plan',mode:'dry-run'};
test('safe action is simulated, never executed', () => {
  assert.deepEqual(evaluate(job,'000'),{status:'simulated',reason:'no-external-action-performed',estimatedExternalCostCents:0});
});
test('tenant isolation and unknown fields', () => {
  assert.equal(evaluate(job,'001').status,'rejected');
  assert.equal(evaluate({...job, payload:'secret'},'000').status,'rejected');
  assert.equal(evaluate({...job,id:'../escape'},'000').status,'rejected');
});
test('founder-gated actions blocked even when a caller requests execution', () => {
  for (const action of ['publish','outreach','ad-spend','production-change','credential-change'])
    assert.equal(evaluate({...job,action,mode:'live'},'000').status,'blocked');
  assert.equal(evaluate({...job,mode:'live'},'000').status,'rejected');
  assert.equal(evaluate({...job,action:'shell'},'000').status,'rejected');
});
test('durable outcomes, duplicate protection, tenant and filename checks', async () => {
  const root=await mkdtemp(join(tmpdir(),'af-engine-'));
  try {
    const inbox=join(root,'000','inbox');
    await mkdir(inbox,{recursive:true});
    await writeFile(join(inbox,'job-1.json'),JSON.stringify(job));
    await writeFile(join(inbox,'job-2.json'),JSON.stringify({...job,id:'job-2',clientId:'001'}));
    await writeFile(join(inbox,'job-3.json'),'{bad');
    await writeFile(join(inbox,'job-4.json'),JSON.stringify(job));
    assert.equal(await runOnce(root,'000'),4);
    assert.equal(await runOnce(root,'000'),0);
    for(const [id,status] of [['job-1','simulated'],['job-2','rejected'],['job-3','rejected'],['job-4','rejected']]) {
      const result=JSON.parse(await readFile(join(root,'000','results',id+'.json'),'utf8'));
      assert.equal(result.status,status);
      assert.equal(result.clientId,'000');
    }
    await assert.rejects(runOnce(root,'../outside'));
    await mkdir(join(root,'000','worker.lock'));
    await assert.rejects(runOnce(root,'000'),{code:'EEXIST'});
  } finally { await rm(root,{recursive:true,force:true}); }
});
