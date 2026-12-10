import test from 'node:test';
import assert from 'node:assert/strict';
import {collectLifecycleHandoffs} from '../lib/lifecycle-handoff.mjs';
const a='00000000-0000-4000-8000-000000000000',b='11111111-1111-4111-8111-111111111111';
test('disabled and malformed allowlist fail closed',async()=>{
 const db=()=>{throw Error('Unexpected database call')};
 assert.equal((await collectLifecycleHandoffs({db,env:{}})).state,'disabled');
 for(const ids of ['',a+',bad'])assert.equal((await collectLifecycleHandoffs({db,env:{AF_LIFECYCLE_CRM_ENABLED:'true',AF_LIFECYCLE_CLIENT_IDS:ids}})).state,'configuration_missing');
});
test('opt-in tenants are distinct, failures isolated, no external actions',async()=>{
 const seen=[];const db=async(path,method,body)=>{assert.equal(path,'rpc/af_lifecycle_prepare');assert.equal(method,'POST');seen.push(body.p_client);if(body.p_client===b)throw Error('fixture');return {state:'prepared',internal_tasks:2,workflow:'paused'}};
 const r=await collectLifecycleHandoffs({db,env:{AF_LIFECYCLE_CRM_ENABLED:'true',AF_LIFECYCLE_CLIENT_IDS:a+','+a+','+b}});
 assert.deepEqual(seen,[a,b]);assert.equal(r.state,'partial_failure');assert.equal(r.internal_tasks,2);assert.equal(r.paused_workflows,1);assert.equal(r.external_actions,0);
});
