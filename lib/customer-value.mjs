// Finite-horizon planning scenarios, not calibrated predictions or individual scores.
export function customerValueScenarios(b){
 if(!b||b.complete_attested!==true||b.assumptions_confirmed!==true||b.currency!=='EUR')throw Error('Confirmed aggregate EUR assumptions required');
 const {opening_accounts:n,retained_accounts:k,monthly_revenue_per_account_cents:revenue,monthly_variable_cost_per_account_cents:cost,cac_cents:cac,horizon_months:h,annual_discount_rate:d}=b;
 if(!Number.isSafeInteger(n)||n<30||n>10000000||!Number.isSafeInteger(k)||k<0||k>n)throw Error('At least 30 reconciled opening accounts required');
 if(![revenue,cost,cac].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000000)||!Number.isInteger(h)||h<1||h>36||typeof d!=='number'||!Number.isFinite(d)||d<0||d>1)throw Error('Invalid economic assumptions');
 const p=k/n,z=1.96,den=1+z*z/n,center=(p+z*z/(2*n))/den,half=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/den;
 const discount=(1+d)**(1/12),margin=revenue-cost;
 const scenario=retention=>{
  let pv=0,gross=0,months=null;
  for(let m=1;m<=h;m++){
   const survival=retention**(m-1);
   gross+=survival*revenue;
   pv+=survival*margin/discount**m;
   if(months===null&&pv>=cac)months=m;
  }
  return {monthly_retention:retention,expected_revenue_eur:gross/100,discounted_contribution_eur:pv/100,net_after_cac_eur:(pv-cac)/100,clv_cac_ratio:cac>0?pv/cac:null,discounted_payback_month:months};
 };
 return {model:'constant-monthly-retention-v1',horizon_months:h,opening_accounts:n,monthly_contribution_eur:margin/100,observed_monthly_retention:p,scenarios:{lower_retention:scenario(Math.max(0,center-half)),observed_retention:scenario(p),upper_retention:scenario(Math.min(1,center+half))},production_qualified:false,scope:'Illustrative aggregate subscription scenarios. Wilson bounds vary retention only, not a forecast confidence interval. Assumes stable monthly economics, first month active, constant retention, no expansion or reactivation. Requires representative monthly cohort, independent evidence review and backtesting.'};
}
