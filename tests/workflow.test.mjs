import test from 'node:test';
import assert from 'node:assert/strict';
import {workflowPlan,runWorkflowOnce} from '../lib/workflow.mjs';
test('workflow is bounded and excludes spending/external operations',()=>{assert.equal(workflowPlan({objective:'Test',steps:[{role:'marketing',brief:'Research'}]}).steps.length,1);assert.throws(()=>workflowPlan({objective:'Test',steps:[{role:'publish',brief:'Send'}]}));assert.throws(()=>workflowPlan({objective:'Test',steps:[]}))});
test('worker does nothing unless explicitly enabled and configured',async()=>{const db=async()=>{throw Error('unexpected DB')};assert.deepEqual(await runWorkflowOnce({db,env:{}}),{state:'disabled'});assert.deepEqual(await runWorkflowOnce({db,env:{AF_WORKFLOW_ENABLED:'true'}}),{state:'configuration_missing'})});
