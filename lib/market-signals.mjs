import {scope} from './tenant.mjs';
import {clientId} from './director.mjs';
const t=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid text');return v.trim()};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('Invalid date');return v};
export function cleanSignal(b){if(!['competitor','market_demand','channel','pricing','partnership','retention'].includes(b.category))throw Error('Invalid category');const u=new URL(t(b.source_url,1000));if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash)throw Error('Use a clean public HTTPS source URL without query or fragment');const observed=date(b.observed_on),review=date(b.review_by);if(review<observed||observed>new Date().toISOString().slice(0,10))throw Error('Invalid dates');return {category:b.category,title:t(b.title,200),source_url:u.href,observed_on:observed,review_by:review,evidence:t(b.evidence,3000),hypothesis:t(b.hypothesis,1500)}}
export async function marketAction(b,{db,respond,client}){const tenant=scope(client.id);
 if(b.action==='market_load')return respond({signals:await db('af_market_signals?'+tenant+'&order=review_by.asc&limit=200')});
 if(b.confirm!==true)return respond({error:'Confirmation required'},409);
 if(b.action==='market_record')return respond((await db('af_market_signals','POST',{...cleanSignal(b),client_id:client.id}))[0],201);
 if(b.action==='market_review'&&['reviewed','dismissed'].includes(b.state)){const rows=await db('af_market_signals?'+tenant+'&id=eq.'+clientId(b.id)+'&state=eq.candidate','PATCH',{state:b.state});return rows.length?respond({updated:true}):respond({error:'Candidate unavailable'},404)}
 return respond({error:'Invalid market action'},400)}
