import {contentDigest} from './release-checks.mjs';
import {articleBridgeChecks} from './bridge-runtime-diagnostics.mjs';
import {FOUNDER_ID,scope} from './tenant.mjs';
import {clientId} from './director.mjs';
const locales=['en','it','mt','es','fr','fil','hi','tr','el','ar','zh'];
export function parseArticle(output){
 const a=JSON.parse(output);
 if(!a||Array.isArray(a)||Object.keys(a).sort().join(',')!=='body,locale,slug,summary,title'||typeof a.slug!=='string'||!(/^[a-z0-9][a-z0-9-]{0,119}$/).test(a.slug)||!locales.includes(a.locale))throw Error('Invalid article structure');
 for(const [k,n] of [['title',180],['summary',500],['body',20000]])if(typeof a[k]!=='string'||!a[k].trim()||a[k].length>n)throw Error('Invalid article field');
 return {slug:a.slug,locale:a.locale,title:a.title,summary:a.summary,body:a.body};
}
export function articleBridgeConfig(e){try{const u=new URL(e.AF_ARTICLE_STAGE_URL);return e.AF_ARTICLE_BRIDGE_ENABLED==='true'&&typeof e.AF_ARTICLE_BRIDGE_SECRET==='string'&&e.AF_ARTICLE_BRIDGE_SECRET.length>=43&&u.protocol==='https:'&&u.pathname==='/.netlify/functions/os-article-stage'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash?u:null}catch{return null}}
export async function articleAction(b,{db,respond,client,E,fetcher=fetch}){
 if(client.id!==FOUNDER_ID)return respond({error:'Website belongs to Client 000 only'},404);
 const url=articleBridgeConfig(E),tenant=scope(client.id);
 if(b.action==='article_load')return respond({configured:!!url,runtime_checks:articleBridgeChecks(E),transfers:await db('af_website_article_transfers?'+tenant+'&order=created_at.desc&limit=100'),commands:await db('af_article_publication_commands?'+tenant+'&order=created_at.desc&limit=100')});
 if(b.action==='article_publish'||b.action==='article_withdraw'){
 const command=b.action==='article_publish'?'publish':'withdraw';
 if(b.confirm!==true||!url||E.AF_ARTICLE_PUBLICATION_ENABLED!=='true'||typeof E.AF_ARTICLE_PUBLICATION_SECRET!=='string'||E.AF_ARTICLE_PUBLICATION_SECRET.length<43||E.AF_ARTICLE_PUBLICATION_SECRET===E.AF_ARTICLE_BRIDGE_SECRET||typeof b.permission_ref!=='string'||!b.permission_ref.trim()||b.permission_ref.length>500)return respond({error:'Publication bridge disabled or authority missing'},409);
 const id=clientId(b.revision_id),r=(await db('af_release_revisions?'+tenant+'&id=eq.'+id))[0];if(!r||r.client_id!==client.id||contentDigest(r.output)!==r.digest)return respond({error:'Revision unavailable'},404);
 const article=parseArticle(r.output),digest=contentDigest(JSON.stringify(article)),filter='af_article_publication_commands?'+tenant+'&revision_id=eq.'+id+'&command=eq.'+command;
 const previous=(await db(filter))[0];if(previous)return respond({state:previous.state,receipt:previous.receipt||null});
 if(await db('rpc/af_article_publication_claim','POST',{p_revision:id,p_command:command,p_authority:b.permission_ref.trim()})!==true)return respond({error:'Release authority or staged revision unavailable'},409);
 try{const endpoint=new URL('/.netlify/functions/os-article-publication',url.origin);const res=await fetcher(endpoint,{method:'POST',headers:{Authorization:'Bearer '+E.AF_ARTICLE_PUBLICATION_SECRET,'Content-Type':'application/json'},body:JSON.stringify({revision_id:id,command,article_digest:digest}),redirect:'error',signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('Outcome unconfirmed');const data=await res.json();if(data.revision_id!==id||data.article_digest!==digest||data.command!==command||data.published!==(command==='publish')||data.readback_verified!==true)throw Error('Invalid receipt');const rows=await db(filter+'&state=eq.running','PATCH',{state:'confirmed',receipt:data,updated_at:new Date().toISOString()});if(rows.length!==1)throw Error('Claim changed');return respond({state:'confirmed',receipt:data},201)}
 catch{await db(filter+'&state=eq.running','PATCH',{state:'uncertain',updated_at:new Date().toISOString()});return respond({state:'uncertain',message:'Reconcile remotely; no automatic retry'},502)}
 }
 if(b.action!=='article_stage'||b.confirm!==true||!url||typeof b.permission_ref!=='string'||!b.permission_ref.trim()||b.permission_ref.length>500)return respond({error:'Transfer disabled or explicit permission missing'},409);
 const id=clientId(b.revision_id),r=(await db('af_release_revisions?'+tenant+'&id=eq.'+id))[0];
 if(!r||r.client_id!==client.id||contentDigest(r.output)!==r.digest)return respond({error:'Revision unavailable'},404);
 const article=parseArticle(r.output);
 const old=(await db('af_website_article_transfers?'+tenant+'&revision_id=eq.'+id))[0];if(old)return respond({state:old.state,published:false});
 if(await db('rpc/af_article_transfer_claim','POST',{p_revision:id,p_permission:b.permission_ref.trim()})!==true)return respond({error:'Independent release evidence required'},409);
 const filter='af_website_article_transfers?'+tenant+'&revision_id=eq.'+id+'&state=eq.running';
 try{const res=await fetcher(url,{method:'POST',headers:{Authorization:'Bearer '+E.AF_ARTICLE_BRIDGE_SECRET,'Content-Type':'application/json'},body:JSON.stringify({revision_id:id,article}),redirect:'error',signal:AbortSignal.timeout(10000)});if(!res.ok)throw Error('Transfer unconfirmed');const data=await res.json();
 const expected=contentDigest(JSON.stringify(article));if(data.revision_id!==id||data.article_digest!==expected||data.published!==false||data.readback_verified!==true)throw Error('Invalid receipt');
 const saved=await db(filter,'PATCH',{state:'staged',receipt:data,updated_at:new Date().toISOString()});if(saved.length!==1)throw Error('Claim changed');
 return respond({state:'staged',published:false,receipt:data},201);
 }catch{await db(filter,'PATCH',{state:'uncertain',updated_at:new Date().toISOString()});return respond({state:'uncertain',published:false},502)}
}
