import {createHmac,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {scope,activeClient} from './tenant.mjs';
import {clientId} from './director.mjs';
const hash=x=>createHash('sha256').update(x).digest('hex');
const hmac=(key,x)=>createHmac('sha256',key).update(x).digest('hex');
const txt=(x,n=100)=>{if(typeof x!=='string'||!x.trim()||x.length>n||/[\u0000-\u001f]/.test(x))throw Error('Invalid field');return x.trim()};
const keyPart=x=>{x=txt(x,160);if(!/^[A-Za-z0-9._:-]+$/.test(x))throw Error('Use an opaque source identifier, not personal data');return x};
const locale=x=>{if(x===null||x===undefined||x==='')return null;if(typeof x!=='string'||x.length>35||!(/^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/).test(x))throw Error('Invalid locale');return Intl.getCanonicalLocales(x)[0]};
const date=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x)throw Error('Invalid date');return x};
const at=x=>{if(typeof x!=='string'||!/(Z|[+-]\d{2}:\d{2})$/.test(x)||!Number.isFinite(Date.parse(x))||Date.parse(x)>Date.now()+60000)throw Error('Invalid timestamp');return new Date(x).toISOString()};
const money=x=>{if(typeof x!=='number'||!Number.isFinite(x)||x<0||x>1e10||Math.abs(x*100-Math.round(x*100))>1e-5)throw Error('Invalid EUR amount');return x};
const token=x=>{if(typeof x!=='string'||!(/^[A-Za-z0-9_-]{43}$/).test(x))throw Error('Invalid visitor token');return hash(x)};
const one=(xs)=>Array.isArray(xs)&&xs.length===1?xs[0]:null;
export function getSource(env,cid,header){
 if(env.AF_CDP_INGEST_ENABLED!=='true')return null;
 try{const cfg=JSON.parse(env.AF_CDP_SOURCES_JSON||'{}'),c=Object.hasOwn(cfg,cid)?cfg[cid]:null;if(!c||typeof c.api_key!=='string'||c.api_key.length<43||typeof c.identity_key!=='string'||c.identity_key.length<43||c.api_key===c.identity_key||typeof header!=='string'||header.length>512||!timingSafeEqual(Buffer.from(hash(header),'hex'),Buffer.from(hash('Bearer '+c.api_key),'hex')))return null;
 return {key:c.identity_key,measurement_only:c.measurement_only!==false};
 }catch{return null}
}
export async function ingestCDP(b,{client,source,db,respond}){
 const cid=client.id,tenant=scope(cid),derive=(type,x)=>hmac(source.key,cid+':'+type+':'+keyPart(x));
 const account=()=>derive('account',b.account_ref),event=()=>derive('event',b.event_ref),ref=()=>derive('evidence',b.source_ref);
 const visitor=async()=>one(await db('af_cdp_visitors?'+tenant+'&token_hash=eq.'+token(b.visitor_token)+'&limit=1'));
 const customer=async()=>one(await db('af_cdp_customers?'+tenant+'&account_key=eq.'+account()+'&limit=1'));
 const ok=x=>x===true?respond({recorded:true}):respond({error:'Event refused or conflicting replay'},409);
 if(b.action==='consent'){
 if(b.confirmed!==true||typeof b.analytics!=='boolean'||typeof b.personalization!=='boolean'||(!b.analytics&&!b.personalization)||source.measurement_only&&b.personalization)return respond({error:'Explicit purpose-specific consent required'},409);
 const days=Number(b.days);if(!Number.isInteger(days)||days<1||days>180)throw Error('Invalid retention');
 const raw=randomBytes(32).toString('base64url'),now=new Date(),expiry=new Date(+now+days*86400000);
 await db('af_cdp_visitors','POST',{client_id:cid,token_hash:hash(raw),analytics:b.analytics,personalization:b.personalization,policy_version:keyPart(b.policy_version),consent_ref:ref(),consented_at:now.toISOString(),expires_at:expiry.toISOString(),browser_locale:b.personalization?locale(b.browser_locale):null,selected_locale:b.personalization?locale(b.selected_locale):null});
 return respond({visitor_token:raw,expires_at:expiry.toISOString()},201)
 }
 if(b.action==='withdraw')return ok(await db('rpc/af_cdp_withdraw','POST',{p_client:cid,p_token:token(b.visitor_token)}));
 if(b.action==='touch')return ok(await db('rpc/af_cdp_touch','POST',{p_client:cid,p_token:token(b.visitor_token),p_event:event(),p_session:derive('session',b.session_ref),p_channel:keyPart(b.channel).slice(0,60),p_campaign:keyPart(b.campaign).slice(0,100),p_creative:b.creative?keyPart(b.creative).slice(0,100):null,p_at:at(b.occurred_at)}));
 if(b.action==='link'){if(b.identity_verified!==true)return respond({error:'Verified account link required'},409);const id=await db('rpc/af_cdp_link','POST',{p_client:cid,p_token:token(b.visitor_token),p_account:account()});return id?respond({linked:true}):respond({error:'Identity link refused'},409)}
 if(b.action==='account'){if(b.identity_verified!==true||b.lawful_basis_verified!==true)throw Error('Verified customer record authority required');const k=account();let row=await customer();if(!row){await db('af_cdp_customers','POST',{client_id:cid,account_key:k});row=await customer()}return respond({recorded:!!row})}
 if(b.action==='conversion'){if(b.verified!==true||b.identity_verified!==true||!['first_payment','ftd','repeat_payment','reactivation','refund'].includes(b.kind)||(['first_payment','ftd'].includes(b.kind)&&b.first_ever_verified!==true))throw Error('Verified backend conversion and first-ever assertion required');if(source.measurement_only&&b.kind==='reactivation')throw Error('Reactivation disabled for measurement-only clients');return ok(await db('rpc/af_cdp_conversion','POST',{p_client:cid,p_account:account(),p_event:event(),p_kind:b.kind,p_at:at(b.occurred_at),p_amount:money(b.amount_eur),p_revenue:money(b.revenue_eur),p_ref:ref()}))}
 if(b.action==='language'){if(source.measurement_only)return respond({error:'Personalization disabled'},409);const v=await visitor();if(!v||!v.personalization||Date.parse(v.expires_at)<=Date.now())return respond({error:'Consent unavailable'},409);const patch={browser_locale:locale(b.browser_locale),selected_locale:locale(b.selected_locale)};await db('af_cdp_visitors?'+tenant+'&id=eq.'+v.id+'&expires_at=gt.'+encodeURIComponent(new Date().toISOString()),'PATCH',patch);return respond({recorded:true})}
 if(b.action==='preference'){if(source.measurement_only||b.identity_verified!==true||b.declared!==true)throw Error('Declared preference required');const c=await customer();if(!c)return respond({error:'Account unavailable'},404);const v=await db('af_cdp_visitors?'+tenant+'&customer_id=eq.'+c.id+'&personalization=eq.true&expires_at=gt.'+encodeURIComponent(new Date().toISOString())+'&limit=1');if(!v.length)return respond({error:'Consent unavailable'},409);await db('af_cdp_customers?'+tenant+'&id=eq.'+c.id,'PATCH',{preferred_locale:locale(b.locale)});return respond({recorded:true})}
 if(b.action==='sentiment'){if(source.measurement_only||b.identity_verified!==true||b.reviewed!==true||!['positive','neutral','negative','mixed','unknown'].includes(b.label)||!['declared_feedback','consented_survey','reviewed_support'].includes(b.source_kind))throw Error('Reviewed consented feedback required');return ok(await db('rpc/af_cdp_feedback','POST',{p_client:cid,p_account:account(),p_event:event(),p_label:b.label,p_source:b.source_kind,p_locale:locale(b.locale),p_ref:ref(),p_at:at(b.occurred_at)}))}
 if(b.action==='status'){if(b.identity_verified!==true||typeof b.suppressed!=='boolean'||!['prospect','lead','qualified','active','at_risk','inactive','lost','reactivated','loyal'].includes(b.status))throw Error('Verified lifecycle evidence required');const c=await customer();if(!c)return respond({error:'Account unavailable'},404);return ok(await db('rpc/af_cdp_status','POST',{p_client:cid,p_customer:c.id,p_status:b.status,p_suppressed:source.measurement_only||b.suppressed||b.eligibility_verified!==true,p_ref:ref()}))}
 if(b.action==='erase'){if(b.identity_verified!==true||b.erasure_authorized!==true)throw Error('Verified erasure request required');await db('af_cdp_customers?'+tenant+'&account_key=eq.'+account(),'DELETE');return respond({erased_from_cdp:true,external_systems_and_backups_not_erased:true})}
 if(b.action==='cost'){if(b.verified!==true||!['media','service','other'].includes(b.category))throw Error('Documented cost required');const row={client_id:cid,event_key:event(),day:date(b.day),channel:keyPart(b.channel).slice(0,60),campaign:keyPart(b.campaign).slice(0,100),category:b.category,amount_eur:money(b.amount_eur),source_ref:ref()};if(row.day>new Date().toISOString().slice(0,10))throw Error('Future cost');const prior=one(await db('af_cdp_costs?'+tenant+'&event_key=eq.'+row.event_key));if(prior)return ok(Object.keys(row).every(k=>k==='amount_eur'?Number(prior[k])===row[k]:prior[k]===row[k]));await db('af_cdp_costs','POST',row);return respond({recorded:true},201)}
 return respond({error:'Unknown event'},400)
}
export async function cdpEndpoint(req,{env=process.env,fetcher=fetch}={}){
 const respond=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 try{if(env.AF_CDP_INGEST_ENABLED!=='true'||!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return respond({error:'Unavailable'},503);if(req.method!=='POST')return respond({error:'Method not allowed'},405);
 const raw=await req.text();if(raw.length>8000)return respond({error:'Too large'},413);const b=JSON.parse(raw),cid=clientId(b.client_id),source=getSource(env,cid,req.headers.get('authorization'));if(!source)return respond({error:'Unauthorized'},401);
 const db=async(path,method='GET',body)=>{const res=await fetcher(env.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});if(!res.ok)throw Error('Database refused');return res.status===204?null:res.json()};
 const client=await activeClient(db,cid,{allowInactive:['withdraw','erase'].includes(b.action)});
 return await ingestCDP(b,{client,source,db,respond})
 }catch{return respond({error:'Request refused'},400)}
}
export async function cdpAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='cdp_report'){const start=date(b.period_start),end=date(b.period_end),win=Number(b.window_days);if(end<start||Date.parse(end)-Date.parse(start)>365*86400000||end>new Date().toISOString().slice(0,10)||!['first','last','linear','position'].includes(b.model)||!Number.isInteger(win)||win<1||win>90)throw Error('Invalid reporting period');return respond({report:await db('rpc/af_cdp_attribution','POST',{p_client:client.id,p_start:start,p_end:end,p_model:b.model,p_window:win}),languages:await db('rpc/af_cdp_language_cohorts','POST',{p_client:client.id}),lifecycle:await db('rpc/af_cdp_lifecycle_summary','POST',{p_client:client.id,p_start:start,p_end:end})})}
 if(b.action==='cdp_coverage'){if(b.confirm!==true)throw Error('Confirm documented cost coverage');const start=date(b.period_start),end=date(b.period_end);if(end<start||end>=new Date().toISOString().slice(0,10)||Date.parse(end)-Date.parse(start)>365*86400000)throw Error('Invalid closed period');const rows=await db('af_cdp_costs?'+tenant+'&day=gte.'+start+'&day=lte.'+end+'&limit=1');if(!rows.length)throw Error('No recorded spend evidence');await db('af_cdp_cost_coverage','POST',{client_id:client.id,period_start:start,period_end:end,evidence_ref:keyPart(b.evidence_ref)});return respond({recorded:true})}
 return respond({error:'Unknown CDP action'},400)
}
