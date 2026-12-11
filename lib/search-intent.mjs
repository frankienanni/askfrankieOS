// Read-only Search Console intent candidates. No raw search strings, tracking, writes or AI calls.
const RULES=Object.freeze({
  pricing:'(?i)\\b(price|prices|pricing|cost|quote|preventivo|prezzo|prezzi|costo|tarif|prix|devis|precio|presupuesto|preis|kosten|angebot|prezz|prezzijiet)\\b',
  comparison:'(?i)\\b(best|top|vs|versus|compare|comparison|alternative|miglior[ei]?|confronto|alternativ[ae]|meilleur[es]?|comparatif|comparar|mejor|vergleich|beste[nsr]?|alternativa|l-aħjar)\\b',
  evaluation:'(?i)\\b(review[s]?|rating[s]?|recommended|recension[ei]|opinioni|avis|reseñas|opiniones|bewertung(en)?|empfehlung|rakkomandazzjoni)\\b',
  hire:'(?i)\\b(hire|book|consultation|near me|assumere|prenota|consulenza|vicino a me|réserver|consultation|près de moi|contratar|reservar|cerca de mí|buchen|beratung|in meiner nähe|ibbukkja)\\b'
});
export const intentRules=RULES;
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function pageURL(value){
 if(typeof value!=='string'||value.length>1000)throw Error('Invalid public page');
 const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Invalid public page');return u.href;
}
function authorized(client,config){
 if(!client||!uuid.test(client.id)||client.status!=='active'||!config||config.client_id!==client.id||config.approved!==true)throw Error('Search Console binding unavailable');
 if(typeof config.property!=='string'||config.property.length>500||!Array.isArray(config.pages)||!config.pages.length||config.pages.length>100)throw Error('Invalid property binding');
 const property=config.property,domain=property.startsWith('sc-domain:')?property.slice(10):null;
 if(domain!==null&&!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain))throw Error('Invalid domain');
 const prefix=domain===null?pageURL(property):null;if(prefix&&!prefix.endsWith('/'))throw Error('Expected canonical URL-prefix property');
 const pages=new Set(config.pages.map(pageURL));for(const page of pages){const h=new URL(page).hostname;if(domain!==null?!(h===domain||h.endsWith('.'+domain)):!page.startsWith(prefix))throw Error('Page outside property')}
 return {property,pages};
}
export function searchIntentPlan({client,config,start,end,now=new Date()}){
 const {property}=authorized(client,config);
 if(!date(start)||!date(end)||start>end||end>=now.toISOString().slice(0,10)||Date.parse(end)-Date.parse(start)>30*86400000)throw Error('Closed reporting period of at most 31 days required');
 const url='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(property)+'/searchAnalytics/query';
 return Object.entries(RULES).map(([intent,expression])=>({intent,url,body:{startDate:start,endDate:end,type:'web',dataState:'final',dimensions:['page'],rowLimit:1000,dimensionFilterGroups:[{filters:[{dimension:'query',operator:'includingRegex',expression}]}]}}));
}
export function scoreSearchIntent({client,config,intent,rows,benchmarks=[]}){
 const {pages}=authorized(client,config);if(!Object.hasOwn(RULES,intent)||!Array.isArray(rows)||rows.length>1000||!Array.isArray(benchmarks)||benchmarks.length>20)throw Error('Invalid search evidence');
 // Benchmarks must be caller-supplied same-property, comparable-period position bands; no generic industry CTR claim.
 let previous=0;for(const b of benchmarks){if(!finite(b.max_position)||b.max_position<=previous||!finite(b.ctr)||b.ctr<0||b.ctr>1)throw Error('Invalid CTR benchmark');previous=b.max_position}
 const candidates=[],seen=new Set();for(const r of rows){
 if(!Array.isArray(r?.keys)||r.keys.length!==1||typeof r.keys[0]!=='string')throw Error('Unexpected Search Console dimensions');
 const page=r.keys[0];if(!pages.has(page))continue;if(seen.has(page))throw Error('Duplicate page');seen.add(page);
 const {clicks,impressions,position}=r;if(!Number.isSafeInteger(clicks)||!Number.isSafeInteger(impressions)||clicks<0||impressions<clicks||!finite(position)||position<1)throw Error('Invalid Search Console metrics');
 if(impressions<100)continue;
 const ctr=clicks/impressions,benchmark=benchmarks.find(b=>position<=b.max_position),gap=benchmark?Math.max(0,Math.floor(impressions*benchmark.ctr-clicks)):null;
 candidates.push({page,intent,clicks,impressions,position,ctr,benchmark_ctr:benchmark?.ctr??null,illustrative_click_gap:gap,recommendation:position>10?'ranking_review':gap===null?'benchmark_required':gap>0?'snippet_and_landing_page_review':'monitor'});
 }
 return candidates.sort((a,b)=>(b.illustrative_click_gap??-1)-(a.illustrative_click_gap??-1)||b.impressions-a.impressions||a.page.localeCompare(b.page));
}
export async function collectSearchIntent({client,config,start,end,now,benchmarks=[],env={},getAccessToken,fetcher=fetch}){
 if(env.AF_SEARCH_INTENT_ENABLED!=='true')return {state:'disabled'};
 const plan=searchIntentPlan({client,config,start,end,now});
 if(typeof getAccessToken!=='function')throw Error('Read-only OAuth not configured');
 const token=await getAccessToken({client_id:client.id,property:config.property,scope:'https://www.googleapis.com/auth/webmasters.readonly'});
 if(typeof token!=='string'||!token||/\s/.test(token))throw Error('Read-only OAuth unavailable');
 const groups=[];for(const p of plan){
 const res=await fetcher(p.url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(p.body),signal:AbortSignal.timeout(10000)});
 if(!res.ok)throw Error('Search Console request failed');
 const data=await res.json();if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Invalid Search Console response');
 const rows=data.rows===undefined?[]:data.rows;
 groups.push({intent:p.intent,possibly_truncated:rows.length===p.body.rowLimit,candidates:scoreSearchIntent({client,config,intent:p.intent,rows,benchmarks})});
 }
 return {state:'observed',client_id:client.id,period_start:start,period_end:end,groups,overlapping_intent_groups:true,complete_coverage:false,conversion_attribution_verified:false,external_actions_taken:false};
}
