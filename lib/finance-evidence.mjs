import {scope} from './tenant.mjs';
const txt=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid text');return v.trim()};
export function financialSummary(rows,reservations){let receipts=0,costs=0,provider=0,drafts=0;for(const x of rows){const n=Number(x.amount_eur);if(!Number.isFinite(n)||n<0)throw Error('Invalid amount');if(x.kind==='customer_receipt')receipts+=n;else if(x.kind==='provider_cost'){provider+=n;costs+=n}else if(x.kind==='supplier_cost')costs+=n;else if(x.kind==='invoice_draft')drafts+=n}const reserved=reservations.reduce((a,x)=>a+Number(x.ceiling_eur),0);return {receipts,costs,provider,drafts,cashContribution:receipts-costs,workflowReservations:reserved,providerMinusReservation:provider-reserved,scope:'recorded evidence only; not reconciled accounts or tax invoices'}}
export async function financeAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='finance_load'){const month=new Date().toISOString().slice(0,7)+'-01';const [rows,reservations]=await Promise.all([db('af_financial_evidence?'+tenant+'&period=gte.'+month+'&limit=1000&order=created_at.desc'),db('af_workflow_reservations?'+tenant+'&month=eq.'+month+'&limit=1000')]);return respond({rows,summary:financialSummary(rows,reservations),month,limit:1000})}
 if(b.action!=='finance_record'||b.confirm!==true||!['provider_cost','customer_receipt','supplier_cost','invoice_draft'].includes(b.kind))return respond({error:'Invalid finance action'},400);
 const amount=Number(b.amount_eur);if(b.amount_eur===''||b.amount_eur===null||typeof b.amount_eur==='boolean'||!Number.isFinite(amount)||amount<0||amount>1e9||Math.abs(amount*100-Math.round(amount*100))>1e-6)throw Error('Invalid amount');
 const period=txt(b.period,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(period)||!Number.isFinite(Date.parse(period))||new Date(period).toISOString().slice(0,10)!==period||period>new Date().toISOString().slice(0,10))throw Error('Invalid recorded date');
 return respond((await db('af_financial_evidence','POST',{client_id:client.id,kind:b.kind,reference:txt(b.reference,500),amount_eur:amount,period,evidence_ref:txt(b.evidence_ref,500)}))[0],201)
}
