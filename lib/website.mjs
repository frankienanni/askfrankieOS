import {FOUNDER_ID,scope} from './tenant.mjs';
import {websiteBridgeChecks} from './bridge-runtime-diagnostics.mjs';
export function bridgeConfig(env){try{const u=new URL(env.AF_WEBSITE_EXPORT_URL);if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/.netlify/functions/os-leads'||!u.hostname.includes('.')||typeof env.AF_WEBSITE_BRIDGE_SECRET!=='string'||env.AF_WEBSITE_BRIDGE_SECRET.length<43||env.AF_WEBSITE_IMPORT_ENABLED!=='true'||env.AF_WEBSITE_LIFECYCLE_ENABLED!=='true')return null;return u}catch{return null}}
export function cleanEnquiry(r){if(!r||!Number.isSafeInteger(r.id)||r.id<=0||r.source!=='askfrankie-website'||r.privacy_acknowledged!==true||typeof r.marketing_opt_in!=='boolean'||typeof r.created_at!=='string'||!Number.isFinite(Date.parse(r.created_at)))throw Error('Invalid website enquiry');
 const field=(k,max,required=false)=>{const v=r[k];if(!required&&(v==null||v===''))return null;if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Invalid website field');return v};
 const email=field('email',254,true);if(!email.includes('@')||email.length<3)throw Error('Invalid email');
 const attribution=Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content'].map(k=>[k,r[k]==null?null:typeof r[k]==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(r[k])?r[k]:null]));
 return {...attribution,id:r.id,created_at:r.created_at,name:field('name',120,true),business:field('business',200),email,phone:field('phone',40),problem:field('problem',120,true),message:field('message',4000),privacy_acknowledged:true,marketing_opt_in:r.marketing_opt_in,source:'askfrankie-website'};
}
export async function websiteAction(b,{db,respond,client,E,fetcher=fetch}){
 if(client.id!==FOUNDER_ID)return respond({error:'Website belongs to Client 000 only'},404);
 const url=bridgeConfig(E);
 if(b.action==='website_status'){const rows=await db('af_website_enquiries?'+scope(client.id)+'&select=source_id,crm_id,received_at,name,business,email,phone,problem,message,privacy_acknowledged,marketing_opt_in,utm_source,utm_medium,utm_campaign,utm_content&order=received_at.desc&limit=100');return respond({configured:!!url,runtime_checks:websiteBridgeChecks(E),rows,limit:100})}
 if(b.action==='website_proof_list')return respond({drafts:await db('af_website_proof?'+scope(client.id)+'&order=created_at.desc&limit=100')});
 if(b.action==='website_proof_draft'){if(b.confirm!==true)return respond({error:'Confirm draft creation'},409);return respond((await db('af_website_proof','POST',{...proofDraft(b),client_id:FOUNDER_ID}))[0],201)}
 if(b.action!=='website_import')return respond({error:'Unknown website action'},400);
 if(!url||b.confirm!==true)return respond({error:'Bridge disabled or founder confirmation missing'},409);
 // The browser cannot rewind the cursor; the database owns it.
 if(b.after!==undefined)return respond({error:'Legacy cursor refused'},409);
 const states=await db('af_website_sync_state?'+scope(client.id)+'&select=stream,revision');
 if(!Array.isArray(states)||states.length!==1||!Number.isSafeInteger(states[0].revision)||states[0].revision<0)throw Error('Lifecycle state unavailable');
 const state=states[0],after=state.revision;
 url.searchParams.set('protocol','2');url.searchParams.set('after',String(after));
 const response=await fetcher(url,{headers:{Authorization:'Bearer '+E.AF_WEBSITE_BRIDGE_SECRET},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok)return respond({error:'Website lifecycle export unavailable'},502);
 const page=await response.json();
 if(page.protocol!==2||page.source!=='askfrankie-website'||typeof page.stream!=='string'||!/^([a-f0-9]{8})(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(page.stream)||(state.stream!==null&&state.stream!==page.stream)||!Number.isSafeInteger(page.head)||page.head<after||!Array.isArray(page.rows)||page.rows.length>50)throw Error('Invalid lifecycle export');
 const ids=new Set(),rows=page.rows.map((r,i)=>{
  if(!Number.isSafeInteger(r.revision)||r.revision<=(i?page.rows[i-1].revision:after)||r.revision>page.head||!Number.isSafeInteger(r.source_id)||r.source_id<1||ids.has(r.source_id))throw Error('Invalid lifecycle change');ids.add(r.source_id);
  if(r.operation==='remove'&&r.lead===null)return {revision:r.revision,source_id:r.source_id,operation:'remove',lead:null};
  if(r.operation!=='upsert'||r.lead?.id!==r.source_id)throw Error('Invalid lifecycle operation');
  return {revision:r.revision,source_id:r.source_id,operation:'upsert',lead:cleanEnquiry(r.lead)};
 });
 const last=rows.at(-1)?.revision??after;
 if(rows.length<50&&last!==page.head)throw Error('Incomplete lifecycle page');
 const result=await db('rpc/af_apply_website_lifecycle','POST',{p_stream:page.stream,p_after:after,p_head:page.head,p_rows:rows});
 if(!result||result.revision!==last||['inserted','changed','removed'].some(k=>!Number.isSafeInteger(result[k])||result[k]<0)||result.inserted+result.changed+result.removed>rows.length)throw Error('Lifecycle receipt unavailable; reconcile cursor before retry');
 return respond({...result,imported:result.inserted,remaining:last<page.head,source:'askfrankie-website'});
}

export function proofDraft(b){
 const t=(v,n,required=true)=>{if(!required&&(v===null||v===undefined||v===''))return null;if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid public proof field');return v.trim()};
 if(!['testimonial','case_study','milestone'].includes(b.kind))throw Error('Invalid proof type');
 return {kind:b.kind,title:t(b.title,160),body:t(b.body,2000),display_name:t(b.display_name,160,false),metric:t(b.metric,100,b.kind!=='testimonial'),period:t(b.period,100,b.kind!=='testimonial'),evidence_ref:t(b.evidence_ref,500),permission_ref:t(b.permission_ref,500),state:'draft'};
}
