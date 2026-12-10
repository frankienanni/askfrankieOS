import {db} from './social.mjs';
export default async function(){try{if(process.env.AF_KPI_PROJECTION_ENABLED!=='true')return Response.json({state:'disabled'});const d=new Date();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-1);const inserted=await db('rpc/af_website_monthly_kpi','POST',{p_start:d.toISOString().slice(0,10)});return Response.json({state:'observed',inserted,published:false})}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'0 8 * * *'};
