import {createHash} from 'node:crypto';
export const FEED='https://ec.europa.eu/eurostat/api/dissemination/catalogue/rss/en/statistics-update.rss';
// Deliberately narrow RSS metadata parser; no XML entities, embedded markup, arbitrary fetches or HTML execution.
const field=(s,k)=>s.match(new RegExp('<'+k+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+k+'>','i'))?.[1]||'';
function clean(s){return s.replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/,'$1').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()}
export function parseMarketFeed(xml,now=new Date()){
 if(typeof xml!=='string'||xml.length>2000000||/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<rss\b/i.test(xml))throw Error('Unsupported or excessive RSS');
 const results=[],seen=new Set();for(const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
 const title=clean(field(m[1],'title')).slice(0,200),date=Date.parse(clean(field(m[1],'pubDate')||field(m[1],'dc:date')));if(!title||!Number.isFinite(date)||date>now.getTime()+60000||date<now.getTime()-14*86400000)continue;
 // Only economic/business/digital candidates, not general news or a prediction.
 if(!/touris|retail|enterprise|business|e-commerce|digital|internet|ict|trade|accommodation|services|consumer|inflation|labour|employment|price|sme/i.test(title))continue;
 let u;try{u=new URL(clean(field(m[1],'link')))}catch{continue}
 if(u.origin!=='https://ec.europa.eu'||!u.pathname.startsWith('/eurostat/')||u.username||u.password||u.href.length>1000)continue;
 u.hash='';const published=new Date(date).toISOString().slice(0,10),fingerprint=createHash('sha256').update(title+'\n'+u.href+'\n'+published).digest('hex');
 if(seen.has(fingerprint))continue;seen.add(fingerprint);results.push({p_source:'eurostat_catalogue',p_fingerprint:fingerprint,p_title:title,p_url:u.href,p_published:published});if(results.length===30)break
 }return results
}
export async function collectMarketFeed({db,env,fetcher=fetch,now=new Date()}){
 if(env.AF_MARKET_FEED_ENABLED!=='true')return {state:'disabled'};
 const r=await fetcher(FEED,{redirect:'error',headers:{Accept:'application/rss+xml, application/xml, text/xml'},signal:AbortSignal.timeout(10000)});if(!r.ok||!r.body)throw Error('Feed unavailable');
 const reader=r.body.getReader(),chunks=[];let size=0;try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2000000)throw Error('Feed exceeds size');chunks.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
 const candidates=parseMarketFeed(Buffer.concat(chunks).toString('utf8'),now);let inserted=0;for(const c of candidates)if(await db('rpc/af_market_feed_ingest','POST',c)===true)inserted++;
 return {state:'observed',candidates:candidates.length,inserted,commercial_findings_verified:false}
}
