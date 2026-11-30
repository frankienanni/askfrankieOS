import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionRetention} from '../lib/subscription-retention.mjs';
const e={complete_attested:true,source_verified:true,opening:100,retained:90,churned:10,unresolved:0,opening_mrr_cents:100000,retained_mrr_cents:85000,expansion_cents:20000};
test('opening cohort retention and recurring revenue metrics',()=>{const r=subscriptionRetention(e);assert.equal(r.retention_rate,.9);assert.equal(r.churn_rate,.1);assert.equal(r.gross_revenue_retention,.85);assert.equal(r.net_revenue_retention,1.05)});
test('unreconciled or unverified evidence fails closed',()=>{assert.throws(()=>subscriptionRetention({...e,churned:9}));assert.throws(()=>subscriptionRetention({...e,source_verified:false}));assert.throws(()=>subscriptionRetention({...e,retained_mrr_cents:100001}));assert.throws(()=>subscriptionRetention({...e,opening:100.5}))});
test('unresolved cohorts and small cohorts suppress rates',()=>{assert.equal(subscriptionRetention({...e,churned:9,unresolved:1}).churn_rate,null);const r=subscriptionRetention({...e,opening:5,retained:4,churned:1});assert.equal(r.opening,null);assert.equal(r.retention_rate,null)});
test('zero recurring revenue never produces infinite ratios',()=>{const r=subscriptionRetention({...e,opening_mrr_cents:0,retained_mrr_cents:0,expansion_cents:0});assert.equal(r.net_revenue_retention,null);assert.equal(r.gross_revenue_retention,null)});
