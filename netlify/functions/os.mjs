import {serverKeyHeaders,validServerKey} from '../../lib/supabase-server-key.mjs';
import {contextualAction} from '../../lib/contextual-opportunity.mjs';
import {dailyCallLimit,validCallLimit,directReserve,captureAiUsage} from '../../lib/ai-expenses.mjs';
import {retentionAction} from '../../lib/subscription-retention.mjs';
import {researchAction} from '../../lib/market-research.mjs';
import {cdpAction} from '../../lib/customer-360.mjs';
import {privacyAction} from '../../lib/privacy-register.mjs';
import {competitorAction} from '../../lib/competitor-watch.mjs';
import {listeningAction} from '../../lib/listening-costs.mjs';
import {articleAction} from '../../lib/article-bridge.mjs';
import {countryAction} from '../../lib/country-intelligence.mjs';
import {improvementAction} from '../../lib/improvement.mjs';
import {qaAction} from '../../lib/solo-qa.mjs';
import {marketAction} from '../../lib/market-signals.mjs';
import {financeAction} from '../../lib/finance-evidence.mjs';
import {releaseAction} from '../../lib/release.mjs';
import {workflowAction} from '../../lib/workflow.mjs';
import {founder} from '../../lib/founder-auth.mjs';
import {portalAdminAction} from '../../lib/portal.mjs';
import {audienceAction,validPersonaJob} from '../../lib/audience.mjs';
import {cleanMarketBrief} from '../../public/global-advertising.js';
import {websiteAction} from '../../lib/website.mjs';
import {governanceAction} from '../../lib/governance.mjs';
import {REPORTING_POLICY} from '../../public/reporting-policy.js';
import {scope,activeClient,currentProfile,profileSnapshot,jobInput,attachClient} from '../../lib/tenant.mjs';
import {directorAction} from '../../lib/director.mjs';
import {campaignBrief,sharedCampaign} from '../../public/channel-playbooks.js';
import {roles,instructions,number,day,transition} from '../../lib/logic.mjs';
const E=process.env;
const respond=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const text=(v,max=2000)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw Error('Invalid text');return v.trim()};
const headers=()=>({...serverKeyHeaders(E.SUPABASE_SERVICE_ROLE_KEY),'Content-Type':'application/json',Prefer:'return=representation'});
async function db(path,method='GET',body){const r=await fetch(`${E.SUPABASE_URL}/rest/v1/${path}`,{method,headers:headers(),redirect:'error',body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Database request failed');return r.status===204?null:r.json()}
async function owner(req){return founder(req,E)}
async function signIn(b){if(typeof b.email!=='string'||b.email.toLowerCase()!==E.OWNER_EMAIL.toLowerCase())return respond({error:'Sign-in failed'},401);const r=await fetch(`${E.SUPABASE_URL}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:E.SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({email:b.email,password:b.password}),signal:AbortSignal.timeout(8000)});if(!r.ok)return respond({error:'Sign-in failed'},401);const d=await r.json();return respond({token:d.access_token})}
export default async function(req){try{
 if(!E.SUPABASE_URL||!E.SUPABASE_ANON_KEY||!validServerKey(E.SUPABASE_SERVICE_ROLE_KEY)||!E.OWNER_EMAIL||!E.OWNER_USER_ID)return respond({error:'Server configuration missing'},503);
 if(!['GET','POST'].includes(req.method))return respond({error:'Method not allowed'},405);
 let b={};if(req.method==='POST'){const raw=await req.text();if(raw.length>25000)return respond({error:'Request too large'},413);b=JSON.parse(raw)}
 if(b.action==='login')return signIn(b);
 if(!await owner(req))return respond({error:'Unauthorized'},401);
 if(req.method==='POST'&&typeof b.action==='string'&&b.action.startsWith('director_'))return await directorAction(b,{db,respond,E});
 const client=await activeClient(db,req.method==='GET'?new URL(req.url).searchParams.get('client_id'):b.client_id,{allowInactive:req.method==='GET'||(typeof b.action==='string'&&(b.action.startsWith('portal_admin_')||b.action.startsWith('privacy_')))});const tenant=scope(client.id);
 if(req.method==='GET'){const [jobs,ledger,metrics]=await Promise.all([db('af_os_jobs?'+tenant+'&order=created_at.desc&limit=200'),db('af_os_ledger?'+tenant+'&order=day.desc&limit=1000'),db('af_os_metrics?'+tenant+'&order=day.desc&limit=1000')]);return respond({jobs,ledger,metrics,aiReady:!!(E.OPENAI_API_KEY&&E.OPENAI_MODEL),dailyLimit:dailyCallLimit(E)})}
 if(typeof b.action==='string'&&b.action.startsWith('portal_admin_'))return await portalAdminAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('privacy_'))return await privacyAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('governance_'))return await governanceAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('website_'))return await websiteAction(b,{db,respond,client,E});
 if(typeof b.action==='string'&&b.action.startsWith('contextual_'))return await contextualAction(b,{db,respond,client,env:E});
 if(typeof b.action==='string'&&b.action.startsWith('audience_'))return await audienceAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('workflow_'))return await workflowAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('release_'))return await releaseAction(b,{db,respond,client,E});
 if(typeof b.action==='string'&&b.action.startsWith('finance_'))return await financeAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('market_'))return await marketAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('qa_'))return await qaAction(b,{db,respond,client,E});
 if(typeof b.action==='string'&&b.action.startsWith('improvement_'))return await improvementAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('country_'))return await countryAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('article_'))return await articleAction(b,{db,respond,client,E});
 if(typeof b.action==='string'&&b.action.startsWith('listening_'))return await listeningAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('competitor_'))return await competitorAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('cdp_'))return await cdpAction(b,{db,respond,client,E});
 if(typeof b.action==='string'&&b.action.startsWith('retention_'))return await retentionAction(b,{db,respond,client});
 if(typeof b.action==='string'&&b.action.startsWith('research_'))return await researchAction(b,{db,respond,client,E});
 if(b.action==='reports_list'){const offset=number(b.offset??0,false,true);if(offset>100000)return respond({error:'Invalid report offset'},400);const rows=await db('af_client_reports?'+tenant+'&order=recorded_at.desc,id.desc&limit=100&offset='+offset);return respond({reports:rows,next_offset:rows.length===100?offset+100:null})}
 if(b.action==='job'){if(!Object.hasOwn(roles,b.role))return respond({error:'Invalid role'},400);const profile=await currentProfile(db,client.id);const row=attachClient({role:b.role,brief:text(b.brief,8000),status:'pending',profile_version:profile.version},client);if(row.role==='advertising')row.brief=JSON.stringify(cleanMarketBrief(JSON.parse(row.brief)));if(row.role==='social'&&row.brief.trim().startsWith('{')){let parsed;try{parsed=JSON.parse(row.brief)}catch{}if(parsed?.schema==='af-channel-v1'){const c=campaignBrief(parsed);if(c.client!==row.client)return respond({error:'Campaign client mismatch'},400);const ok=await db('rpc/af_campaign_register_v2','POST',{p_client:client.id,p_campaign:c.campaign,p_brief:sharedCampaign(c)});if(ok!==true)return respond({error:'Shared campaign fields changed; create a new campaign version'},409);row.brief=JSON.stringify(c)}}return respond((await db('af_os_jobs','POST',row))[0],201)}
 if(b.action==='ledger'){return respond((await db('af_os_ledger','POST',{client:client.name,client_id:client.id,day:day(b.day),revenue_eur:number(b.revenue),cost_eur:number(b.cost),hours:number(b.hours),note:String(b.note||'').slice(0,1000)}))[0],201)}
 if(b.action==='metric'){return respond((await db('af_os_metrics','POST',{client:client.name,client_id:client.id,day:day(b.day),channel:text(b.channel,80),visits:number(b.visits,true,true),qualified_leads:number(b.leads,true,true),calls:number(b.calls,true,true),sales:number(b.sales,true,true),note:String(b.note||'').slice(0,1000)}))[0],201)}
 if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(b.id||''))return respond({error:'Invalid job ID'},400);
 const filter=`af_os_jobs?id=eq.${b.id}&${tenant}`;const job=(await db(filter))[0];if(!job)return respond({error:'Not found'},404);
 if(['approve','run','manual'].includes(b.action)&&!await validPersonaJob(db,client.id,job.id))return respond({error:'Audience persona has changed, expired or been revoked; create a new handoff'},409);
 if(b.action==='approve'||b.action==='reject'){const status=transition(job.status,b.action);if(!status)return respond({error:'Not awaiting review'},409);const changed=await db(`${filter}&status=eq.review`,'PATCH',{status,updated_at:new Date().toISOString()});return changed.length?respond(changed[0]):respond({error:'Job changed'},409)}
 if(b.action==='manual'){const workflow=await db('rpc/af_workflow_context','POST',{p_client:client.id,p_job:job.id});if(workflow&&workflow.ready!==true)return respond({error:'Workflow predecessor or strategy unavailable'},409);if(job.status!=='pending')return respond({error:'Not pending'},409);const changed=await db(`${filter}&status=eq.pending`,'PATCH',{output:text(b.output,16000),status:'review',updated_at:new Date().toISOString()});return changed.length?respond(changed[0]):respond({error:'Job changed'},409)}
 if(b.action==='run'){
  const workflow=await db('rpc/af_workflow_context','POST',{p_client:client.id,p_job:job.id});if(workflow)return respond({error:'Workflow jobs use the scheduled draft worker; manual AI run is disabled'},409);
  if(b.confirm!==true||job.status!=='pending')return respond({error:'Explicit confirmation and pending job required'},409);
  if(!E.OPENAI_API_KEY||!E.OPENAI_MODEL)return respond({error:'AI not configured'},503);
  const profile=await profileSnapshot(db,client.id,job.profile_version);const latest=await currentProfile(db,client.id);if(latest.version!==job.profile_version)return respond({error:'Strategy changed; create a new task using the current profile'},409);
  const claimed=await db(`${filter}&status=eq.pending`,'PATCH',{status:'running',updated_at:new Date().toISOString()});if(!claimed.length)return respond({error:'Already claimed'},409);
  let usage=null;try{const limit=dailyCallLimit(E),ceiling=directReserve(E);if(!validCallLimit(limit)||!Number.isFinite(ceiling))throw Error('Invalid daily limit');if(!await db('rpc/af_reserve_direct_ai','POST',{p_client:client.id,p_role:job.role,p_kind:'job',p_call:job.id,p_ceiling:ceiling,p_global_limit:limit}))throw Error('AI paused, service not entitled or request ceiling reached');
   usage=captureAiUsage({usage:null,model:E.OPENAI_MODEL,env:E});const res=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:`Bearer ${E.OPENAI_API_KEY}`,'Content-Type':'application/json'},body:JSON.stringify({model:E.OPENAI_MODEL,instructions:instructions(job.role,job.brief,job.client,client.id)+'\nApproved profile is authoritative; reject contradictory brief facts, do not use other clients.\n'+REPORTING_POLICY,input:jobInput(job,profile),max_output_tokens:4200,store:false}),signal:AbortSignal.timeout(22000)});if(!res.ok)throw Error('OpenAI request failed');const data=await res.json();usage=captureAiUsage({usage:data.usage,model:data.model||E.OPENAI_MODEL,env:E});const output=(data.output||[]).flatMap(o=>o.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('\n');if(!output||data.status!=='completed')throw Error('Incomplete model output');return respond((await db(`${filter}&status=eq.running`,'PATCH',{status:'review',output,usage,updated_at:new Date().toISOString()}))[0]);
  }catch(e){await db(`${filter}&status=eq.running`,'PATCH',{status:'failed',error:e.message.slice(0,120),usage,updated_at:new Date().toISOString()});return respond({error:e.message},502)}
 }
 return respond({error:'Unknown action'},400)
 }catch(e){return respond({error:'Request failed; check inputs, configuration or server logs'},400)}}
