import {FOUNDER_ID,scope} from './tenant.mjs';
export function bridgeConfig(env){try{const u=new URL(env.AF_WEBSITE_EXPORT_URL);if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/.netlify/functions/os-leads'||!u.hostname.includes('.')||typeof env.AF_WEBSITE_BRIDGE_SECRET!=='string'||env.AF_WEBSITE_BRIDGE_SECRET.length<43||env.AF_WEBSITE_IMPORT_ENABLED!=='true')return null;return u}catch{return null}}
export function cleanEnquiry(r){if(!r||!Number.isSafeInteger(r.id)||r.id<=0||r.source!=='askfrankie-website'||r.privacy_acknowledged!==true||typeof r.marketing_opt_in!=='boolean'||typeof r.created_at!=='string'||!Number.isFinite(Date.parse(r.created_at)))throw Error('Invalid website enquiry');
 const field=(k,max,required=false)=>{const v=r[k];if(!required&&(v==null||v===''))return null;if(typeof v!=='string'||v.length>max||(required&&!v.trim()))throw Error('Invalid website field');return v};
 const email=field('email',254,true);if(!email.includes('@')||email.length<3)throw Error('Invalid email');
 const attribution=Object.fromEntries(['utm_source','utm_medium','utm_campaign','utm_content'].map(k=>[k,r[k]==null?null:typeof r[k]==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(r[k])?r[k]:null]));
 return {...attribution,id:r.id,created_at:r.created_at,name:field('name',120,true),business:field('business',200),email,phone:field('phone',40),problem:field('problem',120,true),message:field('message',4000),privacy_acknowledged:true,marketing_opt_in:r.marketing_opt_in,source:'askfrankie-website'};
}
export async function websiteAction(b,{db,respond,client,E,fetcher=fetch}){
 if(client.id!==FOUNDER_ID)return respond({error:'Website belongs to Client 000 only'},404);
 const url=bridgeConfig(E);
 if(b.action==='website_status'){const rows=await db('af_website_enquiries?'+scope(client.id)+'&select=source_id,crm_id,received_at,name,business,email,phone,problem,message,privacy_acknowledged,marketing_opt_in,utm_source,utm_medium,utm_campaign,utm_content&order=received_at.desc&limit=100');return respond({configured:!!url,rows,limit:100})}
 if(b.action==='website_proof_list')return respond({drafts:await db('af_website_proof?'+scope(client.id)+'&order=created_at.desc&limit=100')});
 if(b.action==='website_proof_draft'){if(b.confirm!==true)return respond({error:'Confirm draft creation'},409);return respond((await db('af_website_proof','POST',{...proofDraft(b),client_id:FOUNDER_ID}))[0],201)}
 if(b.action!=='website_import')return respond({error:'Unknown website action'},400);
 if(!url||b.confirm!==true)return respond({error:'Bridge disabled or founder confirmation missing'},409);
 const after=b.after??0;if(!Number.isSafeInteger(after)||after<0)return respond({error:'Invalid cursor'},400);
 url.searchParams.set('after',String(after));
 const response=await fetcher(url,{headers:{Authorization:'Bearer '+E.AF_WEBSITE_BRIDGE_SECRET},redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!response.ok)return respond({error:'Website export unavailable'},502);
 const page=await response.json();if(page.source!=='askfrankie-website'||!Array.isArray(page.rows)||page.rows.length>50)throw Error('Invalid export');
 const rows=page.rows.map(cleanEnquiry);if(rows.some((r,i)=>r.id<=(i?rows[i-1].id:after))||page.next_after!==(rows.length===50?rows.at(-1).id:null))throw Error('Invalid export cursor');
 const imported=rows.length?await db('rpc/af_import_website_page','POST',{p_rows:rows}):0;if(!Number.isInteger(imported)||imported<0||imported>rows.length)throw Error('Import result unavailable');
 return respond({imported,alreadyImported:rows.length-imported,next_after:page.next_after,source:'askfrankie-website'});
}

export function proofDraft(b){
 const t=(v,n,required=true)=>{if(!required&&(v===null||v===undefined||v===''))return null;if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid public proof field');return v.trim()};
 if(!['testimonial','case_study','milestone'].includes(b.kind))throw Error('Invalid proof type');
 return {kind:b.kind,title:t(b.title,160),body:t(b.body,2000),display_name:t(b.display_name,160,false),metric:t(b.metric,100,b.kind!=='testimonial'),period:t(b.period,100,b.kind!=='testimonial'),evidence_ref:t(b.evidence_ref,500),permission_ref:t(b.permission_ref,500),state:'draft'};
}
