import {serverKeyHeaders,validServerKey} from '../../lib/supabase-server-key.mjs';
import {isFounder} from '../../lib/founder-auth.mjs';
import {sessionAllowed,verifiedClaims} from '../../lib/session-controls.mjs';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(v);
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export async function privilegedAuth(req,{env=process.env,fetcher=fetch}={}){
 try{
 if(env.AF_PRIVILEGED_AUTH_ENABLED!=='true'||!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY||!validServerKey(env.SUPABASE_SERVICE_ROLE_KEY)||!env.OWNER_USER_ID)return reply({error:'Advanced login unavailable'},503);
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const raw=await req.text();if(raw.length>5000)return reply({error:'Request refused'},413);const b=JSON.parse(raw);
 if(!['founder','staff'].includes(b.workspace))return reply({error:'Request refused'},400);
 const auth=async(path,token,body,method='POST')=>fetcher(env.SUPABASE_URL+'/auth/v1/'+path,{method,headers:{apikey:env.SUPABASE_ANON_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});
 const db=async(path,body)=>{const a=await fetcher(env.SUPABASE_URL+'/rest/v1/'+path,{method:body?'POST':'GET',headers:{...serverKeyHeaders(env.SUPABASE_SERVICE_ROLE_KEY),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(6000)});if(!a.ok)throw Error('Request refused');return a.json()};
 let token=req.headers.get('authorization')?.replace(/^Bearer /,'');
 if(b.action==='login'){if(typeof b.email!=='string'||typeof b.password!=='string'||b.email.length>254||b.password.length>1024)return reply({error:'Sign-in failed'},401);if(b.workspace==='founder'&&b.email.toLowerCase()!==env.OWNER_EMAIL?.toLowerCase())return reply({error:'Sign-in failed'},401);
 const a=await auth('token?grant_type=password',null,{email:b.email,password:b.password});if(!a.ok)return reply({error:'Sign-in failed'},401);token=(await a.json()).access_token}
 if(typeof token!=='string'||token.length>16000)return reply({error:'Unauthorized'},401);
 const a=await auth('user',token,undefined,'GET');if(!a.ok)return reply({error:'Unauthorized'},401);const user=await a.json();
 if(!uuid(user.id)||!user.email_confirmed_at||user.is_anonymous||!await sessionAllowed('Bearer '+token,user,env,fetcher))return reply({error:'Unauthorized'},401);
 if(b.workspace==='founder'?!isFounder(user,env):user.id===env.OWNER_USER_ID||env.AF_STAFF_REVIEW_ENABLED!=='true'||!(await db('af_staff_members?user_id=eq.'+user.id+'&enabled=eq.true&select=user_id')).length)return reply({error:'Unauthorized'},401);
 if(!await db('rpc/af_portal_admit',{p_user:user.id}))return reply({error:'Too many requests'},429);
 const claims=verifiedClaims('Bearer '+token,user);if(!claims)return reply({error:'Invalid session'},401);
 const factors=(user.factors||[]).filter(f=>uuid(f.id)&&f.factor_type==='totp');
 if(b.action==='login'||b.action==='status')return reply({token,aal:claims.aal,required:env.AF_PRIVILEGED_MFA_REQUIRED==='true',factors:factors.filter(f=>f.status==='verified').map(f=>({id:f.id,label:String(f.friendly_name||'Authenticator').slice(0,100)}))});
 if(b.action==='enroll'){
 if(b.confirm!==true||factors.some(f=>f.status==='verified')&&claims.aal!=='aal2')return reply({error:'Existing factor must be verified before adding another'},403);
 const a=await auth('factors',token,{factor_type:'totp',friendly_name:'AskFrankie authenticator'});if(!a.ok)return reply({error:'Enrollment unavailable'},409);const f=await a.json();if(!uuid(f.id)||typeof f.totp?.secret!=='string'||!(/^[A-Z2-7]{16,128}$/i.test(f.totp.secret)))throw Error('Invalid factor response');return reply({id:f.id,secret:f.totp.secret});
 }
 if(b.action==='verify'){
 if(!uuid(b.factor_id)||!factors.some(f=>f.id===b.factor_id)||typeof b.code!=='string'||!/^\d{6}$/.test(b.code))return reply({error:'Invalid factor or code'},400);
 const ch=await auth('factors/'+b.factor_id+'/challenge',token,{});if(!ch.ok)return reply({error:'Challenge unavailable'},409);const id=(await ch.json()).id;if(!uuid(id))throw Error('Invalid challenge');
 const v=await auth('factors/'+b.factor_id+'/verify',token,{challenge_id:id,code:b.code});if(!v.ok)return reply({error:'Verification failed'},401);const next=(await v.json()).access_token;
 if(typeof next!=='string')throw Error('Verification incomplete');const check=await auth('user',next,undefined,'GET');if(!check.ok)throw Error('Verification incomplete');const confirmed=await check.json();if(confirmed.id!==user.id||verifiedClaims('Bearer '+next,confirmed)?.aal!=='aal2')throw Error('Verification incomplete');
 return reply({token:next,aal:'aal2'});
 }
 if(b.action==='logout'){const a=await auth('logout?scope=local',token,undefined);return reply({revoked:a.ok},a.ok?200:502)}
 return reply({error:'Unknown action'},400);
 }catch{return reply({error:'Authentication operation refused'},400)}
}
export default privilegedAuth;
