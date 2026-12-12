import test from 'node:test';
import assert from 'node:assert/strict';
import {websiteBridgeChecks,articleBridgeChecks} from '../lib/bridge-runtime-diagnostics.mjs';
import {bridgeConfig,websiteAction} from '../lib/website.mjs';
import {articleBridgeConfig,articleAction} from '../lib/article-bridge.mjs';
import {FOUNDER_ID} from '../lib/tenant.mjs';
const e={AF_WEBSITE_IMPORT_ENABLED:'true',AF_WEBSITE_LIFECYCLE_ENABLED:'true',AF_WEBSITE_BRIDGE_SECRET:'x'.repeat(64),AF_WEBSITE_EXPORT_URL:'https://example.test/.netlify/functions/os-leads',AF_ARTICLE_BRIDGE_ENABLED:'true',AF_ARTICLE_BRIDGE_SECRET:'y'.repeat(64),AF_ARTICLE_STAGE_URL:'https://example.test/.netlify/functions/os-article-stage'};
test('diagnostic agrees with unchanged bridge gates across invalid configurations',()=>{
 for(const [check,gate,keys] of [[websiteBridgeChecks,bridgeConfig,['AF_WEBSITE_IMPORT_ENABLED','AF_WEBSITE_LIFECYCLE_ENABLED','AF_WEBSITE_BRIDGE_SECRET','AF_WEBSITE_EXPORT_URL']],[articleBridgeChecks,articleBridgeConfig,['AF_ARTICLE_BRIDGE_ENABLED','AF_ARTICLE_BRIDGE_SECRET','AF_ARTICLE_STAGE_URL']]]){
  for(const candidate of [e,{},...keys.flatMap(k=>[undefined,'','TRUE','short','http://example.test','https://user:pass@example.test:444/wrong?query=1#hash'].map(v=>({...e,[k]:v})))])assert.equal(Object.values(check(candidate)).every(Boolean),!!gate(candidate));
 }
});
test('status actions disclose booleans only and refuse other tenants',async()=>{
 for(const [action,handler] of [['website_status',websiteAction],['article_load',articleAction]]){
  const ctx={E:e,db:async()=>[],respond:(body,status=200)=>({body,status}),client:{id:FOUNDER_ID},fetcher:()=>{throw Error('unexpected network')}};
  const r=await handler({action},ctx);
  assert.equal(r.status,200);assert.ok(r.body.configured);
  assert.ok(Object.values(r.body.runtime_checks).every(v=>v===true));
  assert.ok(!JSON.stringify(r.body).includes(e.AF_WEBSITE_BRIDGE_SECRET));
  assert.ok(!JSON.stringify(r.body).includes(e.AF_ARTICLE_BRIDGE_SECRET));
  const denied=await handler({action},{...ctx,client:{id:'other'}});
  assert.equal(denied.status,404);assert.equal(denied.body.runtime_checks,undefined);
 }
});
