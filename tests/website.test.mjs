import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanEnquiry,websiteAction,proofDraft} from '../lib/website.mjs';
const a='00000000-0000-4000-8000-000000000000',b='11111111-1111-4111-8111-111111111111';
const row={id:1,created_at:'2026-11-29T00:00:00Z',name:'Test',email:'test@example.invalid',problem:'Website',privacy_acknowledged:true,marketing_opt_in:false,source:'askfrankie-website',utm_campaign:'launch',utm_content:'bad content'};
test('website lead preserves consent and labels, rejects invalid provenance',()=>{assert.equal(cleanEnquiry(row).marketing_opt_in,false);assert.equal(cleanEnquiry(row).utm_content,null);assert.throws(()=>cleanEnquiry({...row,privacy_acknowledged:false}));});
test('website scope and confirmation block external reads',async()=>{const ctx={client:{id:b},E:{},db:async()=>{throw Error('unexpected DB')},respond:(body,status=200)=>({body,status})};assert.equal((await websiteAction({action:'website_status'},ctx)).status,404);assert.equal((await websiteAction({action:'website_import'}, {...ctx,client:{id:a}})).status,409)});
test('proof drafts require evidence and permission; no external publish state',()=>{const p={kind:'case_study',title:'Result',body:'Measured outcome',metric:'10 enquiries',period:'November',evidence_ref:'report-1',permission_ref:'permission-1',state:'published'};assert.equal(proofDraft(p).state,'draft');assert.throws(()=>proofDraft({...p,period:''}));assert.throws(()=>proofDraft({...p,permission_ref:''}));});
