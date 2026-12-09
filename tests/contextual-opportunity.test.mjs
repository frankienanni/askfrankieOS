import test from 'node:test';
import assert from 'node:assert/strict';
import {newsUrl,parseNews,collectNews,evidenceSummary,contextualAction} from '../lib/contextual-opportunity.mjs';
const A='00000000-0000-4000-8000-000000000000',now=new Date('2026-12-10T12:00:00Z');
test('fixed source, fixed topic and region, safe metadata deduplication',()=>{
 const u=new URL(newsUrl('tourism','malta'));assert.equal(u.origin,'https://api.gdeltproject.org');assert.equal(u.searchParams.get('query'),'tourism Malta');
 assert.throws(()=>newsUrl('constructor','malta'));assert.throws(()=>newsUrl('tourism','private client'));
 const article={title:'Synthetic tourism item',url:'https://example.test/a?tracking=1',seendate:'20261209T120000Z',sourcecountry:'Malta',language:'English'};
 const p=parseNews({articles:[article,{...article,url:'https://example.test/a#dup'},{...article,url:'http://example.test/b'},{...article,seendate:'20261101T120000Z'}]},now);
 assert.equal(p.length,1);assert.equal(p[0].source_url,'https://example.test/a');assert.equal(p[0].event_date,null);assert.equal(p[0].review_required,true);
});
test('disabled news and missing confirmation do not contact providers',async()=>{
 const fetcher=()=>{throw Error('unexpected network')};
 assert.equal((await collectNews({env:{},fetcher})).state,'disabled');
 const r=await contextualAction({action:'contextual_news'},{db:()=>{},respond:(body,status)=>({body,status}),client:{id:A},env:{},fetcher,now});assert.equal(r.status,409);
});
test('enabled news response is bounded and explicitly unverified',async()=>{
 const r=await collectNews({topic:'energy',region:'malta',env:{AF_CONTEXTUAL_NEWS_ENABLED:'true'},now,fetcher:async(url,opts)=>{assert.equal(new URL(url).origin,'https://api.gdeltproject.org');assert.equal(opts.redirect,'error');return Response.json({articles:[]})}});
 assert.equal(r.state,'observed');assert.match(r.scope,/not verified/);
});
test('evidence rejects cross-tenant rows and excludes stale or unreviewed sources',()=>{
 const s={client_id:A,state:'reviewed',review_by:'2026-12-15',observed_on:'2026-12-09',title:'Fixture',source_url:'https://example.test',evidence:'Fixture'};
 assert.throws(()=>evidenceSummary([{...s,client_id:'other'}],[],A,'2026-12-10'));
 const x=evidenceSummary([s,{...s,state:'candidate'},{...s,review_by:'2026-12-01'}],[],A,'2026-12-10');assert.equal(x.signals.length,1);assert.deepEqual(x.sentiment,[]);
});
