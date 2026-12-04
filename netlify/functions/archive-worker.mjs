import {runArchiveOnce} from '../../lib/drive-archive.mjs';
import {db} from './social.mjs';
export default async function(){try{const result=await runArchiveOnce({db,env:process.env});return Response.json(result,{status:['configuration_missing','uncertain'].includes(result.state)?503:200})}catch{return Response.json({state:'failed',message:'Archive worker failed; reconcile any running claim before retry.'},{status:502})}}
export const config={schedule:'*/15 * * * *'};
