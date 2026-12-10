import test from 'node:test';
import assert from 'node:assert/strict';
import {dailyCallLimit,validCallLimit,directReserve,captureAiUsage} from '../lib/ai-expenses.mjs';
test('unlimited default ignores obsolete daily cap; optional explicit cap validated',()=>{
 assert.equal(dailyCallLimit({AI_DAILY_LIMIT:'3'}),-1);
 assert.equal(dailyCallLimit({AF_AI_CALL_LIMIT:'3'}),3);
 assert.equal(dailyCallLimit({AF_AI_CALL_LIMIT:'-1'}),-1);
 for(const x of ['0','31','1.5','-2','garbage'])assert.ok(!validCallLimit(dailyCallLimit({AF_AI_CALL_LIMIT:x})));
 assert.equal(directReserve({AF_WORKFLOW_RESERVE_EUR:'0.1'}),0.1);
 assert.ok(Number.isNaN(directReserve({})));
});
const env={AF_AI_EUR_RATES_JSON:JSON.stringify({fixture:{input:2,output:8,cached_input:0.5,evidence_ref:'synthetic rate only'},'anthropic:fixture':{input:3,output:15,cached_input:0.3,cache_write:3.75,evidence_ref:'synthetic rate only'}})};
test('cost estimate uses noncached, cached, output and write tokens without double counting',()=>{
 const a=captureAiUsage({usage:{input_tokens:1000,output_tokens:500,input_tokens_details:{cached_tokens:200}},model:'fixture',env});
 assert.equal(a.af_cost.estimated_eur,0.0057);assert.equal(a.af_cost.rate_snapshot.input,2);
 const b=captureAiUsage({usage:{input_tokens:1000,output_tokens:500,cache_read_input_tokens:200,cache_creation_input_tokens:100},model:'anthropic:fixture',env});
 assert.equal(b.af_cost.estimated_eur,0.010935);
 assert.equal(a.input_tokens,1000);
});
test('unknown or invalid costs remain unknown, not zero',()=>{
 for(const usage of [null,{input_tokens:-1,output_tokens:2},{input_tokens:1,output_tokens:2,input_tokens_details:{cached_tokens:3}},{input_tokens:'1',output_tokens:2}]){
  assert.equal(captureAiUsage({usage,model:'fixture',env}).af_cost.estimated_eur,null);
 }
 assert.equal(captureAiUsage({usage:{input_tokens:1,output_tokens:2},model:'unpriced',env}).af_cost.estimated_eur,null);
 assert.equal(captureAiUsage({usage:{input_tokens:1,output_tokens:2},model:'fixture',env:{AF_AI_EUR_RATES_JSON:'broken'}}).af_cost.status,'unpriced_or_uncertain');
});
