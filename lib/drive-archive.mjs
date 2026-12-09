import {randomUUID,createHash} from 'node:crypto';
import {packFiles,verifyBundle} from './backup-bundle.mjs';
import {contentDigest} from './release-checks.mjs';
const safeId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{10,200}$/.test(x);
export async function runArchiveOnce({db,env,fetcher=fetch}){
 if(env.AF_DRIVE_ARCHIVE_ENABLED!=='true')return {state:'disabled'};
 if(!env.AF_DRIVE_CLIENT_ID||!env.AF_DRIVE_CLIENT_SECRET||!env.AF_DRIVE_REFRESH_TOKEN||!safeId(env.AF_DRIVE_ROOT_ID)||typeof env.AF_BACKUP_PASSPHRASE!=='string'||env.AF_BACKUP_PASSPHRASE.length<20)return {state:'configuration_missing'};
 const auth=await fetcher('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.AF_DRIVE_CLIENT_ID,client_secret:env.AF_DRIVE_CLIENT_SECRET,refresh_token:env.AF_DRIVE_REFRESH_TOKEN,grant_type:'refresh_token'}),redirect:'error',signal:AbortSignal.timeout(6000)});
 if(!auth.ok)throw Error('Archive authentication failed');const {access_token:token}=await auth.json();if(!token)throw Error('Archive authentication failed');
 const claim=await db('rpc/af_archive_claim','POST',{});if(!claim)return {state:'idle'};
 const q=claim.queue,r=claim.revision,filter='af_release_archive_queue?client_id=eq.'+q.client_id+'&revision_id=eq.'+q.revision_id+'&state=eq.running';
 const drive=async(path,options={})=>fetcher('https://www.googleapis.com'+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers},redirect:'error',signal:AbortSignal.timeout(8000)});
 try{
 if(!safeId(q.drive_folder_id)||r.id!==q.revision_id||r.client_id!==q.client_id||contentDigest(r.output)!==r.digest)throw Error('Invalid archive scope');
 // Confirm folder ancestry reaches configured root; reject ambiguous parents or public/domain sharing.
 let folder=q.drive_folder_id,rootReached=false;
 for(let depth=0;depth<8;depth++){
  const m=await drive('/drive/v3/files/'+folder+'?fields=id,mimeType,parents,trashed&supportsAllDrives=true');
  if(!m.ok)throw Error('Folder unavailable');const d=await m.json();if(d.id!==folder||d.trashed||d.mimeType!=='application/vnd.google-apps.folder')throw Error('Folder unavailable');
  const perm=await drive('/drive/v3/files/'+folder+'/permissions?fields=nextPageToken,permissions(type,role)&pageSize=100&supportsAllDrives=true');if(!perm.ok)throw Error('Folder permissions unavailable');const p=await perm.json();if(!Array.isArray(p.permissions)||p.nextPageToken||p.permissions.some(x=>['anyone','domain'].includes(x.type)))throw Error('Folder sharing not approved');
  if(folder===env.AF_DRIVE_ROOT_ID){rootReached=true;break}if(d.parents?.length!==1||!safeId(d.parents[0]))throw Error('Unapproved folder ancestry');folder=d.parents[0];
 }
 if(!rootReached)throw Error('Folder outside archive root');
 let file,archive;
 if(q.state==='uncertain'){
 file=q.drive_file_id;if(!safeId(file))throw Error('Missing reconciliation file');
 const info=await drive('/drive/v3/files/'+file+'?fields=id,mimeType,parents,trashed,size&supportsAllDrives=true');if(!info.ok)throw Error('Reconciliation file unavailable');const m=await info.json();if(m.id!==file||m.trashed||m.mimeType!=='application/octet-stream'||m.parents?.length!==1||m.parents[0]!==q.drive_folder_id||!Number.isFinite(Number(m.size))||Number(m.size)>1000000)throw Error('Reconciliation file mismatch');
 }else{
 const ids=await drive('/drive/v3/files/generateIds?count=1&space=drive&type=files');if(!ids.ok)throw Error('Drive ID generation failed');file=(await ids.json()).ids?.[0];if(!safeId(file))throw Error('Invalid Drive ID');
 const saved=await db(filter,'PATCH',{drive_file_id:file,updated_at:new Date().toISOString()});if(saved?.length!==1)throw Error('Archive claim changed');
 const bytes=Buffer.from(r.output,'utf8');archive=JSON.stringify(packFiles([{path:'output.txt',bytes},{path:'revision.json',bytes:Buffer.from(JSON.stringify({client_id:r.client_id,revision_id:r.id,job_id:r.job_id,digest:r.digest}))}],env.AF_BACKUP_PASSPHRASE));
 const boundary='af_'+randomUUID(),meta={id:file,name:'revision-'+r.id+'.afbackup',parents:[q.drive_folder_id],mimeType:'application/octet-stream'};
 const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(meta)+'\r\n--'+boundary+'\r\nContent-Type: application/octet-stream\r\n\r\n'+archive+'\r\n--'+boundary+'--\r\n';
 const upload=await drive('/upload/drive/v3/files?uploadType=multipart&fields=id,parents&supportsAllDrives=true',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body});
 if(!upload.ok)throw Error('Archive upload uncertain');const u=await upload.json();if(u.id!==file||!u.parents?.includes(q.drive_folder_id))throw Error('Archive location mismatch');}
 const read=await drive('/drive/v3/files/'+file+'?alt=media&supportsAllDrives=true');if(!read.ok)throw Error('Archive readback unavailable');const raw=await read.text();if(raw.length>1000000||(archive!==undefined&&raw!==archive))throw Error('Archive bytes mismatch');
 const verified=verifyBundle(JSON.parse(raw),env.AF_BACKUP_PASSPHRASE),output=verified.find(x=>x.path==='output.txt');
 const meta=verified.find(x=>x.path==='revision.json');if(!meta||verified.length!==2)throw Error('Archive inventory mismatch');const binding=JSON.parse(meta.bytes.toString('utf8'));if(binding.client_id!==r.client_id||binding.revision_id!==r.id||binding.job_id!==r.job_id||binding.digest!==r.digest)throw Error('Archive binding mismatch');
 if(!output||createHash('sha256').update(output.bytes).digest('hex')!==r.digest)throw Error('Archive digest mismatch');
 if(await db('rpc/af_archive_finish','POST',{p_client:r.client_id,p_revision:r.id,p_file:file,p_digest:r.digest})!==true)throw Error('Archive receipt unavailable');
 return {state:'verified',revision_id:r.id}
 }catch{await db(filter,'PATCH',{state:'uncertain',error_code:'archive_requires_reconciliation',updated_at:new Date().toISOString()});return {state:'uncertain',revision_id:r.id}}
}
