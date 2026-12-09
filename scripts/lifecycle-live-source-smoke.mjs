import {collectNews} from '../lib/contextual-opportunity.mjs';
let http=null;
try{
 const result=await collectNews({topic:'tourism',region:'international',env:{AF_CONTEXTUAL_NEWS_ENABLED:'true'},fetcher:async(...args)=>{const r=await fetch(...args);http=r.status;return r;}});
 if(result.state!=='observed'||!result.articles.length)throw Error('No current valid article metadata; provider not yet verified');
 console.log(JSON.stringify({state:'live_read_verified',http,valid_candidates:result.articles.length,commercial_opportunities_verified:0,population_sentiment_verified:false,database_writes:0,paid_ai_calls:0}));
}catch(e){console.error(JSON.stringify({state:'provider_not_verified',http,reason:String(e.message).slice(0,200)}));process.exitCode=1;}
