import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(v).digest('hex');
export const REVIEW_FIELDS=Object.freeze(['evidence','accuracy','brand','humanisation','rights','privacy','platform_fit','accessibility','scope','measurement']);
export function contentDigest(output){if(typeof output!=='string'||!output.trim())throw Error('Missing output');return hash(output)}
export function assessRelease({output,review,archive,approval,entitled}){
 const digest=contentDigest(output),missing=[];
 if(!review||review.digest!==digest||review.independent!==true||review.kind!=='verified_review'||REVIEW_FIELDS.some(k=>review.checks?.[k]!==true))missing.push('independent_QA');
 if(!archive||archive.digest!==digest||archive.readbackVerified!==true||archive.kind!=='verified_external_archive')missing.push('verified_backup');
 if(!approval||approval.digest!==digest||approval.authorised!==true)missing.push('revision_approval');
 if(entitled!==true)missing.push('contract_scope');
 return {digest,missing,eligible:missing.length===0,externalExecutionEnabled:false};
}
