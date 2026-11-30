import {createHash} from 'node:crypto';
import {scope} from './tenant.mjs';
import {clientId} from './director.mjs';
export const languages=['english','italian','spanish','french','arabic','chinese','german','portuguese','turkish','greek','hindi'];
export function watchTerm(s){if(typeof s!=='string'||s.trim().length<3||s.trim().length>80||!(/^[\p{L}\p{N} .&'-]+$/u).test(s.trim()))throw Error('Use an approved public brand name or English search phrase');return s.trim()}
export function newsCandidates(data,watch,now=Date.now()){
 if(!data||!Array.isArray(data.articles)||data.articles.length>10)throw Error('Unsupported source response');
 const items=[];for(const x of data.articles){if(typeof x.title!=='string'||!x.title.trim()||typeof x.language!=='string'||x.language.toLowerCase()!==watch.language||typeof x.seendate!=='string'||!/^\d{8}T\d{6}Z$/.test(x.seendate))continue;
 const date=x.seendate.replace(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/,'$1-$2-$3T$4:$5:$6Z'),ms=Date.parse(date);if(!Number.isFinite(ms)||ms>now+60000||ms<now-8*86400000)continue;
 let u;try{u=new URL(x.url)}catch{continue}if(u.protocol!=='https:'||u.username||u.password||u.href.length>1000)continue;u.hash='';u.search='';const url=u.href;
 items.push({client_id:watch.client_id,watch_id:watch.id,fingerprint:createHash('sha256').update(url).digest('hex'),title:x.title.trim().slice(0,200),url,source_language:x.language.slice(0,80),seen_at:new Date(ms).toISOString()});
 }return [...new Map(items.map(x=>[x.fingerprint,x])).values()]
}
export async function collectCompetitor({db,env,fetcher=fetch}){
 if(env.AF_COMPETITOR_ENABLED!=='true')return {state:'disabled'};
 const w=await db('rpc/af_competitor_claim','POST',{});if(!w)return {state:'idle'};
 if(!languages.includes(w.language))throw Error('Invalid language');
 const term=watchTerm(w.public_term),url=new URL('https://api.gdeltproject.org/api/v2/doc/doc');url.search=new URLSearchParams({query:'"'+term+'" sourcelang:'+w.language,mode:'artlist',format:'json',maxrecords:'10',timespan:'7d',sort:'datedesc'}).toString();
 const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('Source unavailable');const raw=await res.text();if(raw.length>250000)throw Error('Source too large');
 const candidates=newsCandidates(JSON.parse(raw),w);let inserted=0;for(const item of candidates){const filter=scope(w.client_id)+'&watch_id=eq.'+w.id+'&fingerprint=eq.'+item.fingerprint;const old=await db('af_competitor_candidates?'+filter+'&limit=1');if(!old.length){await db('af_competitor_candidates','POST',item);inserted++}}
 return {state:'observed',inserted,candidates:candidates.length,verified_findings:false};
}
export async function competitorAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='competitor_load')return respond({watches:await db('af_competitor_watches?'+tenant+'&limit=100'),candidates:await db('af_competitor_candidates?'+tenant+'&order=seen_at.desc&limit=200')});
 if(b.confirm!==true)return respond({error:'Confirmation required'},409);
 if(b.action==='competitor_watch'&&b.public_only===true&&languages.includes(b.language)&&typeof b.authority_ref==='string'&&b.authority_ref.trim()&&b.authority_ref.length<=500)return respond((await db('af_competitor_watches','POST',{client_id:client.id,public_term:watchTerm(b.public_term),language:b.language,authority_ref:b.authority_ref.trim()}))[0],201);
 if(b.action==='competitor_disable'){const rows=await db('af_competitor_watches?'+tenant+'&id=eq.'+clientId(b.id),'PATCH',{enabled:false});return respond({disabled:rows.length===1})}
 return respond({error:'Invalid watch'},400)
}
