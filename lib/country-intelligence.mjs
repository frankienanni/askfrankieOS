import {createHash} from 'node:crypto';
import {scope} from './tenant.mjs';
export const INDICATORS=Object.freeze({'IT.NET.USER.ZS':'Individuals using the internet (%)','SP.POP.TOTL':'Population'});
export function parseCountryData(data,country,indicator,year=new Date().getUTCFullYear()){
 if(!Array.isArray(data)||!Array.isArray(data[1])||data[1].length>5||!Object.hasOwn(INDICATORS,indicator))throw Error('Unsupported World Bank response');
 const rows=data[1].filter(x=>x.countryiso3code===country&&x.indicator?.id===indicator&&/^\d{4}$/.test(x.date)&&Number(x.date)<=year&&Number(x.date)>=1960&&typeof x.value==='number'&&Number.isFinite(x.value)&&x.value>=0&&(indicator!=='IT.NET.USER.ZS'||x.value<=100)).sort((a,b)=>Number(b.date)-Number(a.date));
 if(!rows.length)return null;const x=rows[0],updated=/^\d{4}-\d{2}-\d{2}$/.test(data[0]?.lastupdated||'')?data[0].lastupdated:null;
 return {p_country:country,p_indicator:indicator,p_year:Number(x.date),p_value:x.value,p_updated:updated,p_fingerprint:createHash('sha256').update(JSON.stringify([country,indicator,x.date,x.value,updated])).digest('hex')};
}
export async function collectCountryData({db,env,fetcher=fetch}){
 if(env.AF_COUNTRY_INTELLIGENCE_ENABLED!=='true')return {state:'disabled'};
 const watches=await db('af_country_watch?enabled=eq.true&order=client_id,country_code&limit=20');let inserted=0,unavailable=0;
 const cache=new Map();
 for(const w of watches){if(!/^[A-Z]{3}$/.test(w.country_code))continue;
 for(const indicator of Object.keys(INDICATORS)){const key=w.country_code+'/'+indicator;
 try{if(!cache.has(key)){const url='https://api.worldbank.org/v2/country/'+w.country_code+'/indicator/'+indicator+'?format=json&mrnev=1&per_page=5&source=2';
 const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(6000)});if(!res.ok)throw Error('Source unavailable');const raw=await res.text();if(raw.length>100000)throw Error('Source too large');cache.set(key,parseCountryData(JSON.parse(raw),w.country_code,indicator))}
 const row=cache.get(key);if(!row){unavailable++;continue}if(await db('rpc/af_country_ingest','POST',{p_client:w.client_id,...row})===true)inserted++;
 }catch{unavailable++}}}
 return {state:'observed',watch_count:watches.length,inserted,unavailable,commercial_inference_verified:false};
}
export async function countryAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='country_load')return respond({watches:await db('af_country_watch?'+tenant+'&limit=100'),observations:await db('af_country_observations?'+tenant+'&order=observed_at.desc&limit=200'),indicators:INDICATORS});
 if(b.action!=='country_watch'||b.confirm!==true||typeof b.enabled!=='boolean'||typeof b.country_code!=='string'||!(/^[A-Z]{3}$/).test(b.country_code))return respond({error:'Invalid watch'},400);
 const rows=await db('af_country_watch?'+tenant+'&country_code=eq.'+b.country_code);
 return respond((rows.length?await db('af_country_watch?'+tenant+'&country_code=eq.'+b.country_code,'PATCH',{enabled:b.enabled}):await db('af_country_watch','POST',{client_id:client.id,country_code:b.country_code,enabled:b.enabled}))[0],201);
}
