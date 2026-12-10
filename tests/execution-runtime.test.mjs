import test from 'node:test';
import assert from 'node:assert/strict';
import {executionTick,runtimeMode} from '../lib/execution-runtime.mjs';
import {runWorkflowOnce} from '../lib/workflow.mjs';
const fail=()=>{throw Error('unexpected side effect')};
const enabled={AF_WORKFLOW_ENABLED:'true'};
test('runtime defaults to netlify; unknown selector fails closed',async()=>{
 assert.equal(runtimeMode({}),'netlify');
 for(const [target,env,state] of [
 ['external',enabled,'disabled'],['netlify',{},'disabled'],
 ['netlify',{...enabled,AF_EXECUTION_RUNTIME:'external'},'disabled'],
 ['external',{...enabled,AF_EXECUTION_RUNTIME:'external'},'disabled'],
 ['netlify',{...enabled,AF_EXECUTION_RUNTIME:'typo'},'configuration_missing']]){
 assert.deepEqual(await executionTick({target,env,configured:fail,run:fail}),{state});
 }
});
test('both targets delegate to same existing workflow only when selected',async()=>{
 for(const target of ['netlify','external']){
 const env={...enabled,AF_EXECUTION_RUNTIME:target,AF_EXTERNAL_WORKER_ENABLED:'true'};
 let calls=0;
 const run=()=>{calls++;return runWorkflowOnce({db:fail,env:{}})};
 assert.deepEqual(await executionTick({target,env,configured:()=>true,run}),{state:'disabled'});
 assert.equal(calls,1);
 assert.deepEqual(await executionTick({target,env,configured:()=>false,run:fail}),{state:'configuration_missing'});
 }
});
test('an uncertain execution is surfaced, not replayed',async()=>{
 let calls=0;
 await assert.rejects(executionTick({target:'netlify',env:enabled,configured:()=>true,run:()=>{calls++;throw Error('uncertain')}}),/uncertain/);
 assert.equal(calls,1);
});
