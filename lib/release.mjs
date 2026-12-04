import {clientId} from './director.mjs';
import {scope} from './tenant.mjs';
import {contentDigest,REVIEW_FIELDS} from './release-checks.mjs';
const txt=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid text');return v.trim()};
export async function releaseAction(b,{db,respond,client,E}){
 const tenant=scope(client.id);
 if(b.action==='release_load')return respond({revisions:await db('af_release_revisions?'+tenant+'&order=created_at.desc&limit=100'),reviews:await db('af_release_reviews?'+tenant+'&limit=100'),staff:await db('af_staff_clients?'+tenant+'&limit=100'),archives:await db('af_release_archive_queue?'+tenant+'&limit=100'),folder:(await db('af_report_archives?'+tenant+'&limit=1'))[0]||null});
 if(b.confirm!==true)return respond({error:'Confirmation required'},409);
 if(b.action==='release_folder'){const folder=txt(b.folder_id,200);if(!/^[A-Za-z0-9_-]{10,200}$/.test(folder))throw Error('Invalid Drive folder ID');await db('af_report_archives?'+tenant,'PATCH',{drive_folder_id:folder});return respond({registered:true,verified:false})}
 if(b.action==='release_staff'){const uid=clientId(b.user_id);if(uid===E.OWNER_USER_ID||typeof b.enabled!=='boolean'||!['quality_reviewer','account_manager','finance_reviewer','operations_manager'].includes(b.role))throw Error('Invalid independent staff');const rows=await db('af_staff_members?user_id=eq.'+uid);const row={role:b.role,enabled:b.enabled,authority_ref:txt(b.authority_ref,500)};if(rows.length){if(rows[0].role!==row.role||rows[0].enabled!==row.enabled||rows[0].authority_ref!==row.authority_ref)return respond({error:'Existing staff authority differs; review centrally before assignment'},409)}else await db('af_staff_members','POST',{user_id:uid,...row});const existing=await db('af_staff_clients?'+tenant+'&user_id=eq.'+uid);if(!existing.length)await db('af_staff_clients','POST',{client_id:client.id,user_id:uid});return respond({assigned:true})}
 if(b.action==='release_revoke_staff'){const revoked=await db('rpc/af_staff_revoke','POST',{p_client:client.id,p_user:clientId(b.user_id)});return respond({revoked:revoked===true})}
 if(b.action==='release_revision'){const j=(await db('af_os_jobs?'+tenant+'&id=eq.'+clientId(b.job_id)+'&limit=1'))[0];if(!j||!['review','approved'].includes(j.status)||!j.output)throw Error('Job unavailable');const digest=contentDigest(j.output);const old=(await db('af_release_revisions?'+tenant+'&job_id=eq.'+j.id+'&digest=eq.'+digest))[0];return respond(old||(await db('af_release_revisions','POST',{client_id:client.id,job_id:j.id,digest,output:j.output}))[0],201)}
 const id=clientId(b.revision_id);const row=(await db('af_release_revisions?'+tenant+'&id=eq.'+id))[0];if(!row)return respond({error:'Revision unavailable'},404);
 if(b.action==='release_archive'){const folder=(await db('af_report_archives?'+tenant+'&limit=1'))[0]?.drive_folder_id;if(!folder)return respond({error:'Archive folder missing'},409);const old=(await db('af_release_archive_queue?'+tenant+'&revision_id=eq.'+id))[0];if(old)return respond({state:old.state});await db('af_release_archive_queue','POST',{client_id:client.id,revision_id:id,drive_folder_id:folder});return respond({state:'queued'},201)}
 if(b.action==='release_portal'){const item=await db('rpc/af_release_to_portal','POST',{p_client:client.id,p_revision:id,p_module:txt(b.module,40),p_title:txt(b.title,160)});return respond({item_id:item,external_execution:false},201)}
 if(b.action==='release_approve'){await db('af_release_approvals','POST',{client_id:client.id,revision_id:id,approval_ref:txt(b.approval_ref,500)});return respond({approved:true,external_execution:false})}
 if(b.action==='release_check')return respond({eligible:await db('rpc/af_release_ready','POST',{p_client:client.id,p_revision:id}),external_execution:false});
 return respond({error:'Unknown action'},400)
}
export async function reviewerAction(b,{db,respond,user,env}){
 const uid=clientId(user.id),cid=clientId(b.client_id),tenant=scope(cid);
 if(uid===env.OWNER_USER_ID)return respond({error:'Independent reviewer required'},403);
 const m=(await db('af_staff_members?user_id=eq.'+uid+'&enabled=eq.true&role=eq.quality_reviewer'))[0];const assignment=(await db('af_staff_clients?'+tenant+'&user_id=eq.'+uid))[0];if(!m||!assignment)return respond({error:'Review unavailable'},404);
 if(b.action==='list')return respond({revisions:await db('af_release_revisions?'+tenant+'&select=id,job_id,digest,created_at&order=created_at.desc&limit=100')});
 const id=clientId(b.revision_id),r=(await db('af_release_revisions?'+tenant+'&id=eq.'+id))[0];if(!r||contentDigest(r.output)!==r.digest)return respond({error:'Revision unavailable'},404);
 if(b.action==='read')return respond({revision:r});
 if(b.action!=='review'||b.confirm!==true||!['pass','fail'].includes(b.decision))throw Error('Invalid review');
 const checks=Object.fromEntries(REVIEW_FIELDS.map(k=>[k,b.checks?.[k]===true]));if(b.decision==='pass'&&Object.values(checks).some(v=>!v))throw Error('Incomplete review');
 await db('af_release_reviews','POST',{client_id:cid,revision_id:id,reviewer:uid,decision:b.decision,checks,evidence:txt(b.evidence,4000)});
 return respond({recorded:true,external_execution:false},201)
}
