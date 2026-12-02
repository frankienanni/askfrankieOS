import {FOUNDER_ID} from '../../lib/tenant.mjs';
import {db,configured,instagramReady} from './social.mjs';
const E=process.env;
export const config={schedule:'*/5 * * * *'};
function id(v){if(!/^\d+$/.test(String(v||'')))throw Error('Invalid provider ID');return String(v)}
async function graph(path,params,method='POST'){const url=new URL('https://graph.instagram.com/'+E.AF_IG_API_VERSION+'/'+path);const opt={method,headers:{Authorization:'Bearer '+E.AF_IG_TOKEN},signal:AbortSignal.timeout(6500)};if(method==='GET'){for(const [k,v] of Object.entries(params))url.searchParams.set(k,v)}else{opt.body=new URLSearchParams(params)}const r=await fetch(url,opt);if(!r.ok)throw Error('Instagram request failed: HTTP '+r.status);return r.json()}
async function update(j,patch){const changed=await db('af_social_work?id=eq.'+j.id+'&state=eq.running','PATCH',{...patch,updated_at:new Date().toISOString()});if(changed.length!==1)throw Error('Task state changed')}
const later=()=>new Date(Date.now()+300000).toISOString();
export async function processOne({database=db,provider=graph}={}){const j=(await database('rpc/af_social_claim','POST',{}))[0];if(!j)return 'idle';
 const save=async patch=>{const changed=await database('af_social_work?id=eq.'+j.id+'&state=eq.running','PATCH',{...patch,updated_at:new Date().toISOString()});if(changed.length!==1)throw Error('Task state changed')};
 let externalWrite=false;
 try{
 if(j.kind!=='publish'||j.client_id!==FOUNDER_ID||j.client!=='AskFrankie'||j.payload.channel!=='instagram'||!j.approved_at){await save({state:'failed',error:'Unsupported or unapproved task'});return 'failed'}
 const user=id(E.AF_IG_USER_ID);const p=j.payload;const old=j.result||{};
 if(!old.container_id){externalWrite=true;const c=await provider(user+'/media',p.format==='reel'?{media_type:'REELS',video_url:p.media_url,caption:p.caption}:{image_url:p.media_url,caption:p.caption});await save({state:'waiting',result:{container_id:id(c.id),polls:0},scheduled_at:later()});return 'waiting'}
 const c=id(old.container_id);const s=await provider(c,{fields:'status_code'},'GET');
 if(s.status_code==='PUBLISHED'){await save({state:'uncertain',error:'Container already published; reconcile media ID manually'});return 'uncertain'}
 if(['ERROR','EXPIRED'].includes(s.status_code)){await save({state:'failed',error:'Instagram container '+s.status_code});return 'failed'}
 if(s.status_code!=='FINISHED'){const polls=Number(old.polls||0)+1;await save(polls>=24?{state:'failed',error:'Container polling limit reached'}:{state:'waiting',result:{...old,polls},scheduled_at:later()});return 'waiting'}
 externalWrite=true;const published=await provider(user+'/media_publish',{creation_id:c});await save({state:'done',result:{...old,media_id:id(published.id)}});return 'done'
 }catch(e){try{await save({state:externalWrite?'uncertain':'failed',error:externalWrite?'External write may have succeeded; reconcile before retrying':String(e.message).slice(0,120)})}catch{}return 'error'}
}
export default async function(){if(!configured()||!instagramReady())return new Response('disabled');await processOne();return new Response('ok')}
