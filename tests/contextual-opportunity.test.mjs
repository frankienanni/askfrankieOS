import test from 'node:test';
import assert from 'node:assert/strict';
import {newsUrl,parseNews,collectNews,evidenceSummary,contextualAction,collectContextualNewsWatches} from '../lib/contextual-opportunity.mjs';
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
 const x=evidenceSummary([s,{...s,state:'candidate'},{...s,review_by:'2026-12-01'},{...s,evidence:'GDELT news discovery metadata; NOT verified.'}],[],A,'2026-12-10');assert.equal(x.signals.length,1);assert.deepEqual(x.sentiment,[]);
});

test('scheduled public watches require opt-in and valid tenant configuration before provider access',async()=>{
 const db=()=>{throw Error('unexpected DB')},fetcher=()=>{throw Error('unexpected fetch')};
 assert.equal((await collectContextualNewsWatches({db,env:{},fetcher,now})).state,'disabled');
 const env={AF_CONTEXTUAL_NEWS_ENABLED:'true',AF_CONTEXTUAL_NEWS_WATCH_ENABLED:'true',AF_CONTEXTUAL_NEWS_WATCHES_JSON:JSON.stringify([{client_id:A,topic:'invalid',region:'malta'}])};
 assert.equal((await collectContextualNewsWatches({db,env,fetcher,now})).state,'configuration_missing');
 assert.match(new URL(newsUrl('housing','IT')).searchParams.get('query'),/Italy/);
});
test('scheduled watches reuse source query, isolate tenants and only persist candidates',async()=>{
 const B='11111111-1111-4111-8111-111111111111',writes=[];let calls=0;
 const env={AF_CONTEXTUAL_NEWS_ENABLED:'true',AF_CONTEXTUAL_NEWS_WATCH_ENABLED:'true',AF_CONTEXTUAL_NEWS_WATCHES_JSON:JSON.stringify([A,A,B].map(client_id=>({client_id,topic:'tourism',region:'malta'})))};
 const db=async(path,method,body)=>{if(path.startsWith('af_clients?'))return [{id:path.match(/id=eq\.([a-f0-9-]+)/)[1]}];assert.equal(path,'rpc/af_contextual_news_ingest_batch');writes.push(body);return body.p_items.length};
 const r=await collectContextualNewsWatches({db,env,now,fetcher:async()=>{calls++;return Response.json({articles:[{title:'Synthetic tourism',url:'https://example.test/a',seendate:'20261209T120000Z',sourcecountry:'Malta',language:'English'}]})}});
 assert.equal(calls,1);assert.equal(r.watches,2);assert.equal(r.inserted,2);assert.equal(r.verified_opportunities,0);assert.equal(r.external_actions,0);assert.deepEqual(writes.map(x=>x.p_client),[A,B]);assert.ok(writes.every(x=>x.p_items[0].seen_on==='2026-12-09'&&x.p_topic==='tourism'));
});
