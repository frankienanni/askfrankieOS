import {db} from './social.mjs';
export default async function(){try{if(process.env.AF_CONTINUITY_ENABLED!=='true')return Response.json({state:'disabled'});return Response.json({state:'swept',counts:await db('rpc/af_continuity_sweep','POST',{})})}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'*/15 * * * *'};
