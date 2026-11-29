// Deterministic founder planning tools; assumptions are not booked revenue or actual tax rates.
const n=(x,max=1e9)=>{if(x===''||x===null||x===undefined||typeof x==='boolean'||!Number.isFinite(Number(x))||Number(x)<0||Number(x)>max)throw Error('Invalid financial assumption');return Number(x)};
export function forecast(b){const cash=n(b.cash),revenue=n(b.revenue),fixed=n(b.fixed),variable=n(b.variable),hours=n(b.hours,744),hourRate=n(b.hourRate),salary=n(b.salary),loading=n(b.loading,100)/100,churn=n(b.churn,100)/100,reserveMonths=n(b.reserveMonths,60),reserveOther=n(b.reserveOther),months=n(b.months,36);
 if(!Number.isInteger(months)||months<1)throw Error('Invalid forecast period');
 const payroll=salary*(1+loading),base=revenue-fixed-variable-payroll,downside=revenue*(1-churn)-fixed-variable-payroll,required=payroll*reserveMonths+reserveOther;
 return {payroll,base,downside,economicContribution:base-hours*hourRate,requiredReserve:required,breakEvenRevenue:fixed+variable+payroll,reserveGap:Math.max(0,required-cash),runway:downside<0?cash/-downside:null,affordabilityIndicator:cash>=required&&downside>=0,projection:Array.from({length:months},(_,i)=>({month:i+1,baseCash:cash+base*(i+1),downsideCash:cash+downside*(i+1)}))}}
export const ACTIONS=Object.freeze([
{key:'founder_identity',title:'Pin founder Auth identity',owner:'founder / deployment administrator',how:'Set OWNER_USER_ID to verified Supabase Auth user UUID in server-only Netlify configuration. Never post credentials in chat.'},
{key:'site_origin',title:'Verify canonical public domain',owner:'domain administrator',how:'Set AF_PUBLIC_SITE_ORIGIN to actual production HTTPS website origin; validate sitemap and canonical.'},
{key:'social',title:'Authorize external platform accounts',owner:'account owner',how:'Use official account consent and verified OAuth callbacks; do not share passwords or tokens.'},
{key:'workflow_budget',title:'Approve AI cost ceiling',owner:'founder',how:'Validate model pricing, conservative per-call reserve, monthly workflow allocation and actual billing reconciliation before enabling worker.'},
{key:'backup',title:'Authorize Drive archive and local recovery',owner:'founder',how:'Configure business Drive OAuth, archive verification, encrypted key custody and local mirror; perform full restore drill.'},
{key:'legal',title:'Review legal, privacy and tax setup',owner:'founder / qualified adviser',how:'Confirm actual registration, contracts, retention, privacy and invoice requirements before commercial launch.'},
{key:'billing',title:'Authorize billing and payment reconciliation',owner:'founder',how:'Choose provider, verify business, set tax and invoice rules, and test payment webhooks.'},
{key:'deployment',title:'Coordinate production cutover',owner:'founder / deployment administrator',how:'Verify staging, database recovery, migrations and rollback before publishing compatible code.'}
]);
