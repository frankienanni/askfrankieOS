import test from 'node:test';
import assert from 'node:assert/strict';
import {forecast} from '../public/business-planning.js';
import {number} from '../lib/logic.mjs';
import {cdpAction} from '../lib/customer-360.mjs';

const assumptions={cash:20000,revenue:10000,fixed:1000,variable:2000,hours:10,hourRate:30,salary:3000,loading:25,churn:20,reserveMonths:6,reserveOther:1000,months:12};
test('planning and ledger inputs reject collections and whitespace before arithmetic',()=>{
 for(const value of [true,false,[],[100],{},'   ']){
  assert.throws(()=>forecast({...assumptions,variable:value}));
  assert.throws(()=>number(value));
 }
 assert.equal(number('12.5'),12.5);
 assert.equal(number('',true),null);
 assert.equal(forecast({...assumptions,variable:'2000'}).base,3250);
});

test('experiment evidence rejects coercible counts before any database write',async()=>{
 const request={action:'cdp_experiment_record',confirm:true,randomized_attested:true,complete_attested:true,period_start:'2025-01-01',period_end:'2025-01-31',treatment_n:10,control_n:10,treatment_conversions:0,control_conversions:0,experiment_key:'fixture',objective:'Fixture',method_ref:'fixture'};
 let writes=0;const context={client:{id:'00000000-0000-4000-8000-000000000000'},respond:(body,status=200)=>({body,status}),db:async(path,method,body)=>{writes++;return [body]}};
 for(const field of ['treatment_n','control_n','treatment_conversions','control_conversions']){
  for(const value of [[],[10],true,false,null,'   '])await assert.rejects(cdpAction({...request,[field]:value},context));
 }
 assert.equal(writes,0);
 assert.equal((await cdpAction({...request,treatment_n:'10',control_n:'10',treatment_conversions:'0',control_conversions:'0'},context)).status,201);
 assert.equal(writes,1);
});
