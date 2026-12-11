import test from 'node:test';
import assert from 'node:assert/strict';
import {profitability,recommendRoute,operatingRecord,governanceAction} from '../lib/governance.mjs';
const a='00000000-0000-4000-8000-000000000000';
test('contribution and advisory routing distinguish founder time, cost and uncertainty',()=>{
 const p=profitability([{revenue_eur:'449',cost_eur:'70',hours:'5'}]);assert.equal(p.cashContribution,379);assert.equal(p.economicContribution,229);assert.equal(profitability([]).margin,null);
 assert.throws(()=>profitability([{revenue_eur:-1,cost_eur:0,hours:0}]));
 assert.equal(recommendRoute({task:'arithmetic'}),'deterministic');assert.equal(recommendRoute({task:'compliance'}),'independent_review_required');
});
test('records require evidence and are bound to selected tenant',()=>{
 const input={category:'handover',title:'Manual continuity',objective:'Repeat workflow',evidence:'Test pending',next:'Founder to test',status:'proposed',client_id:'foreign'};
 assert.equal(operatingRecord(input,a).client_id,a);
 assert.throws(()=>operatingRecord({...input,status:'verified'},a));
});
test('governance mutation needs founder confirmation; settings and records scoped',async()=>{
 const calls=[];const ctx={client:{id:a},db:async(...args)=>{calls.push(args);return [{}]},respond:(data,status=200)=>({data,status})};
 assert.equal((await governanceAction({action:'governance_settings'},ctx)).status,409);assert.equal(calls.length,0);
 await governanceAction({action:'governance_settings',confirm:true,lifecycle:'pilot',paused:true,dailyCalls:1,budget:40,hourRate:30},ctx);
 assert.equal(calls[0][0],'af_client_governance?client_id=eq.'+a);
 assert.equal(calls[0][2].ai_paused,true);
});
