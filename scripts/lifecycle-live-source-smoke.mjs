import {collectMarketFeed} from '../lib/market-feed.mjs';
import {collectCountryData} from '../lib/country-intelligence.mjs';
// GDELT was attempted twice in prior verified CI runs; do not hammer its endpoint.
const attempt=async(source,run)=>{
 let http=null;
 try{
  const result=await run(async(...args)=>{const r=await fetch(...args);http=r.status;return r});
  if(!result.valid_candidates)throw Error('No current valid candidate metadata');
  console.log(JSON.stringify({source,state:'live_read_verified',http,...result,commercial_opportunities_verified:0,population_sentiment_verified:false,database_writes:0,paid_ai_calls:0}));return true;
 }catch(e){console.error(JSON.stringify({source,state:'provider_not_verified',http,reason:String(e.message).slice(0,200)}));return false;}
};
const [eurostat,worldbank]=await Promise.all([
 attempt('Eurostat',async fetcher=>{let captured=0;const r=await collectMarketFeed({env:{AF_MARKET_FEED_ENABLED:'true'},fetcher,db:async(path,method,payload)=>{if(path!=='rpc/af_market_feed_ingest'||method!=='POST'||!payload.p_url)throw Error('Unexpected mocked receipt');captured++;return false;}});return {valid_candidates:r.candidates,simulated_receipts:captured}}),
 attempt('World Bank',async fetcher=>{let captured=0;const r=await collectCountryData({env:{AF_COUNTRY_INTELLIGENCE_ENABLED:'true'},fetcher,db:async(path,method,payload)=>{if(path.startsWith('af_country_watch?'))return [{client_id:'00000000-0000-4000-8000-000000000000',country_code:'MLT'}];if(path!=='rpc/af_country_ingest'||method!=='POST'||payload.p_country!=='MLT')throw Error('Unexpected mocked receipt');captured++;return false;}});return {valid_candidates:captured,unavailable:r.unavailable}})
]);
if(!eurostat||!worldbank)process.exitCode=1;
