import test from 'node:test';
import assert from 'node:assert/strict';
import {financeAction,financialSummary} from '../lib/finance-evidence.mjs';
import {listeningAction,listeningRecord} from '../lib/listening-costs.mjs';
import {qaAction} from '../lib/solo-qa.mjs';
import {improvementAction} from '../lib/improvement.mjs';
import {portalAdminAction} from '../lib/portal.mjs';
import {researchAction,aggregateEvidence} from '../lib/market-research.mjs';
import {governanceAction} from '../lib/governance.mjs';

const id='11111111-1111-4111-8111-111111111111';
const period={period_start:'2025-01-01',period_end:'2025-01-31'};
const cases=[
 ['finance receipt',financeAction,{action:'finance_record',confirm:true,kind:'customer_receipt',period:'2025-01-01',reference:'fixture',evidence_ref:'fixture',amount_eur:10},['amount_eur']],
 ['finance allocation',financeAction,{action:'finance_match',confirm:true,receipt_id:id,invoice_draft_id:id,match_ref:'fixture',amount_eur:10},['amount_eur']],
 ['provider cost',listeningAction,{action:'listening_cost',confirm:true,job_id:id,billing_ref:'fixture',amount_eur:10},['amount_eur']],
 ['QA cap',qaAction,{action:'qa_policy',confirm:true,enabled:false,monthly_cap_eur:10,expires_at:'2099-01-01',authority_ref:'fixture'},['monthly_cap_eur']],
 ['model evaluation',improvementAction,{action:'improvement_evaluate',confirm:true,model:'fixture',role:'developer',sample_count:30,passed:20,max_call_eur:10,valid_until:'2099-01-01',approved:false,evidence_ref:'fixture'},['sample_count','passed','max_call_eur']],
 ['portal KPI',portalAdminAction,{action:'portal_admin_kpi',confirm:true,module:'analytics',...period,metric:'fixture',unit:'EUR',value:10,source_label:'fixture',evidence_ref:'fixture'},['value']],
 ['reactivation cost',researchAction,{action:'research_reactivation_cost',confirm:true,complete_attested:true,...period,amount_eur:10,evidence_ref:'fixture'},['amount_eur']],
 ['research window',researchAction,{action:'research_value',...period,days:30},['days']],
 ['governance budget',governanceAction,{action:'governance_settings',confirm:true,lifecycle:'pilot',paused:true,dailyCalls:3,budget:10,hourRate:30},['dailyCalls','budget','hourRate']]
];

for(const [name,handler,body,fields] of cases)test(name+' rejects coerced values before database access',async()=>{
 let calls=0;
 const context={client:{id},respond:(body,status=200)=>({body,status}),E:{},db:async()=>{calls++;return []}};
 for(const field of fields){
  for(const value of [true,false,[],[body[field]],{},'   ',null]){
   await assert.rejects(()=>handler({...body,[field]:value},context),/Invalid|Complete|At least/);
   assert.equal(calls,0,'Database called for '+field);
  }
 }
});

test('aggregate listening and research do not turn arrays into evidence counts',()=>{
 const listening={source_kind:'owned_feedback',language:'en',...period,topic:'fixture',source_ref:'fixture',sample_count:25,positive:25,neutral:0,negative:0,unknown:0,method:'fixture',limitations:'fixture'};
 for(const field of ['sample_count','positive','neutral','negative','unknown'])assert.throws(()=>listeningRecord({...listening,[field]:[listening[field]]}));
 const research={aggregate_attested:true,no_personal_identifiers:true,adult_only:true,...period,dimension:'interest',category:'technology',respondents:25,sample_size:30,methodology:'voluntary_survey',study_key:'fixture',evidence_ref:'fixture'};
 for(const field of ['respondents','sample_size'])assert.throws(()=>aggregateEvidence({...research,[field]:[research[field]]}));
});

test('valid form amounts keep precision, tenant scope and existing range limits',async()=>{
 let saved;
 const context={client:{id},respond:(body,status=200)=>({body,status}),db:async(path,method,row)=>{saved=row;return [row]}};
 const request={...cases[0][2],amount_eur:'12.34',client_id:'other'};
 assert.equal((await financeAction(request,context)).status,201);
 assert.equal(saved.amount_eur,12.34);
 assert.equal(saved.client_id,id);
 await assert.rejects(()=>financeAction({...request,amount_eur:'12.345'},context),/Invalid/);
 assert.deepEqual(financialSummary([{kind:'customer_receipt',amount_eur:'10.00'}],[{ceiling_eur:'2.50'}]).workflowReservations,2.5);
 assert.throws(()=>financialSummary([{kind:'customer_receipt',amount_eur:[]}],[]));
 assert.throws(()=>financialSummary([],[{ceiling_eur:-1}]));
});
