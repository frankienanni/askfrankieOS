import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionRetention} from '../lib/subscription-retention.mjs';
const e={complete_attested:true,source_verified:true,opening:100,retained:90,churned:10,unresolved:0,opening_mrr_cents:100000,retained_mrr_cents:85000,expansion_cents:20000};
test('opening cohort retention and recurring revenue metrics',()=>{const r=subscriptionRetention(e);assert.equal(r.retention_rate,.9);assert.equal(r.churn_rate,.1);assert.equal(r.gross_revenue_retention,.85);assert.equal(r.net_revenue_retention,1.05)});
test('unreconciled or unverified evidence fails closed',()=>{assert.throws(()=>subscriptionRetention({...e,churned:9}));assert.throws(()=>subscriptionRetention({...e,source_verified:false}));assert.throws(()=>subscriptionRetention({...e,retained_mrr_cents:100001}));assert.throws(()=>subscriptionRetention({...e,opening:100.5}))});
test('unresolved cohorts and small cohorts suppress rates',()=>{assert.equal(subscriptionRetention({...e,churned:9,unresolved:1}).churn_rate,null);const r=subscriptionRetention({...e,opening:5,retained:4,churned:1});assert.equal(r.opening,null);assert.equal(r.retention_rate,null)});
test('zero recurring revenue never produces infinite ratios',()=>{const r=subscriptionRetention({...e,opening_mrr_cents:0,retained_mrr_cents:0,expansion_cents:0});assert.equal(r.net_revenue_retention,null);assert.equal(r.gross_revenue_retention,null)});

import {retentionAction} from '../lib/subscription-retention.mjs';
const client={id:'11111111-1111-4111-8111-111111111111'};
const period={period_start:'2025-01-01',period_end:'2025-01-31'};
const respond=(body,status=200)=>({body,status});
test('retention read is scoped to selected client and period',async()=>{const r=await retentionAction({action:'retention_load',...period,client_id:'other'},{client,respond,db:async path=>{assert.match(path,/client_id=eq\.11111111-1111-4111-8111-111111111111/);assert.match(path,/period_start=eq\.2025-01-01/);return [{...e,revision:1,currency:'EUR'}]}});assert.equal(r.body.report.retention_rate,.9)});
test('retention write requires current revision and uses server tenant',async()=>{const calls=[];const args={client,respond,db:async(...a)=>{calls.push(a);return a[1]==='POST'?[]:[{revision:2}]}};
const b={...e,...period,action:'retention_record',confirm:true,currency:'EUR',evidence_ref:'fixture',expected_revision:1,client_id:'other'};
assert.equal((await retentionAction(b,args)).status,409);assert.equal(calls.length,1);
assert.equal((await retentionAction({...b,expected_revision:2},args)).status,201);assert.equal(calls[2][2].client_id,client.id);assert.equal(calls[2][2].revision,3)});
test('retention rejects unconfirmed evidence and open periods before DB access',async()=>{const args={client,respond,db:async()=>{throw Error('Unexpected database call')}};await assert.rejects(retentionAction({action:'retention_record',...period},args),/Confirmed EUR/);await assert.rejects(retentionAction({action:'retention_load',period_start:'2099-01-01',period_end:'2099-01-31'},args),/Closed UTC/)});
