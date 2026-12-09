import {collectNews} from '../lib/contextual-opportunity.mjs';
import {collectMarketFeed} from '../lib/market-feed.mjs';
// Two independent official/public source reads; never write to Supabase.
const attempt=async(source,run)=>{
 let http=null;
 try{
  const result=await run(async(...args)=>{const r=await fetch(...args);http=r.status;return r});
  if(!result.valid_candidates)throw Error('No current valid candidate metadata');
  const out={source,state:'live_read_verified',http,...result,commercial_opportunities_verified:0,population_sentiment_verified:false,database_writes:0,paid_ai_calls:0};
  console.log(JSON.stringify(out));return true;
 }catch(e){console.error(JSON.stringify({source,state:'provider_not_verified',http,reason:String(e.message).slice(0,200)}));return false;}
};
const [gdelt,eurostat]=await Promise.all([
 attempt('GDELT',async fetcher=>{const r=await collectNews({topic:'tourism',region:'MT',env:{AF_CONTEXTUAL_NEWS_ENABLED:'true'},fetcher});return {valid_candidates:r.articles.length}}),
 attempt('Eurostat',async fetcher=>{let captured=0;const r=await collectMarketFeed({env:{AF_MARKET_FEED_ENABLED:'true'},fetcher,db:async(path,method,payload)=>{if(path!=='rpc/af_market_feed_ingest'||method!=='POST'||!payload.p_url)throw Error('Unexpected mocked receipt');captured++;return false;}});return {valid_candidates:r.candidates,simulated_receipts:captured}})
]);
if(!gdelt||!eurostat)process.exitCode=1;
