import {FOUNDER_ID} from '../lib/tenant.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {publication,eventRow,leadPatch,summarize,amount} from '../lib/social.mjs';
import {processOne} from '../netlify/functions/social-worker.mjs';
const p={client:'AskFrankie',format:'reel',media_url:'https://cdn.example.com/reel.mp4',caption:'Launch',campaign:'launch'};
test('social amounts reject coerced booleans, collections and blank text',()=>{
 for(const value of [true,false,[],[42],{},'   ','',null,undefined,NaN,Infinity,-1,1e10+1])assert.throws(()=>amount(value));
 for(const [input,expected] of [[0,0],['0',0],[10.25,10.25],['10.25',10.25]])assert.equal(amount(input),expected);
 assert.throws(()=>eventRow({client:'AskFrankie',campaign:'launch',channel:'IG',event:'sale',amount:true,source_ref:'fixture'}));
});
test('publication starts as draft; other client and insecure URL rejected',()=>{assert.equal(publication(p).state,'draft');assert.throws(()=>publication({...p,client:'Other'}));assert.throws(()=>publication({...p,media_url:'http://example.com/a'}))});
test('integer counts; revenue requires won stage',()=>{assert.throws(()=>eventRow({client:'AskFrankie',campaign:'launch',channel:'IG',event:'lead',amount:1.2,source_ref:'x'}));assert.throws(()=>leadPatch({status:'new',revenue_eur:10}));assert.deepEqual(leadPatch({status:'won',revenue_eur:10}),{status:'won',revenue_eur:10})});
test('cost per qualified lead and ROAS distinguish missing values',()=>{const rows=[['cost',20],['qualified',5],['sale',100]].map(([event,amount])=>({client:'AskFrankie',campaign:'launch',channel:'IG',event,amount}));const s=summarize(rows)[0];assert.equal(s.qualified_cpl,4);assert.equal(s.roas,5);assert.equal(summarize(rows.slice(1))[0].qualified_cpl,null)});
test('worker creates, waits, then publishes; ambiguous write is never automatically retried',async()=>{const before=process.env.AF_IG_USER_ID;process.env.AF_IG_USER_ID='123';try{let j={id:'test',client_id:FOUNDER_ID,kind:'publish',client:'AskFrankie',payload:publication(p).payload,approved_at:new Date().toISOString(),result:{}};let updates=[];const db=async(path,method,body)=>{if(path.startsWith('rpc/'))return [j];updates.push(body);return [body]};const graph=async(path,params,method)=>{if(path.endsWith('/media'))return {id:'456'};if(method==='GET')return {status_code:'FINISHED'};return {id:'789'}};assert.equal(await processOne({database:db,provider:graph}),'waiting');assert.equal(updates.at(-1).state,'waiting');j={...j,result:updates.at(-1).result};assert.equal(await processOne({database:db,provider:graph}),'done');assert.equal(updates.at(-1).result.media_id,'789');assert.equal(await processOne({database:db,provider:async(path,params,method)=>{if(method==='GET')return {status_code:'FINISHED'};throw Error('timeout')}}),'error');assert.equal(updates.at(-1).state,'uncertain')}finally{if(before===undefined)delete process.env.AF_IG_USER_ID;else process.env.AF_IG_USER_ID=before}});

test('founder social credentials require the Client 000 UUID', async () => {
 for (const client_id of [undefined, null, '00000000-0000-4000-8000-000000000001']) {
  const job = {id: 'test', client_id, client: 'AskFrankie', kind: 'publish',
   payload: publication(p).payload, approved_at: new Date().toISOString()};
  const patches = [];
  let providerCalls = 0;
  const database = async (path, method, body) => {
   if (path.startsWith('rpc/')) return [job];
   patches.push(body);
   return [body];
  };
  const provider = async () => { providerCalls++; };
  assert.equal(await processOne({database, provider}), 'failed');
  assert.equal(providerCalls, 0);
  assert.equal(patches[0].state, 'failed');
 }
});
