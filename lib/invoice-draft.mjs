// Internal draft calculator. Explicit rates only; never infer tax liability or issue an invoice.
export function invoiceDraft(input){
 if(!input||!Array.isArray(input.lines)||input.lines.length<1||input.lines.length>50)throw Error('One to fifty lines required');
 const lines=input.lines.map(l=>{
 if(typeof l.description!=='string'||!l.description.trim()||l.description.length>200||!Number.isSafeInteger(l.quantity)||l.quantity<1||l.quantity>10000||!Number.isSafeInteger(l.unit_cents)||l.unit_cents<0||l.unit_cents>100000000||!Number.isInteger(l.tax_basis_points)||l.tax_basis_points<0||l.tax_basis_points>10000||typeof l.tax_ref!=='string'||!l.tax_ref.trim()||l.tax_ref.length>200)throw Error('Invalid invoice line');
 const net=BigInt(l.quantity)*BigInt(l.unit_cents),tax=(net*BigInt(l.tax_basis_points)+5000n)/10000n;
 if(net+tax>100000000000n)throw Error('Line exceeds draft limit');
 return {description:l.description.trim(),quantity:l.quantity,unit_cents:l.unit_cents,tax_basis_points:l.tax_basis_points,tax_ref:l.tax_ref.trim(),net_cents:Number(net),tax_cents:Number(tax),gross_cents:Number(net+tax)}
 });
 const totals=lines.reduce((a,l)=>({net_cents:a.net_cents+l.net_cents,tax_cents:a.tax_cents+l.tax_cents,gross_cents:a.gross_cents+l.gross_cents}),{net_cents:0,tax_cents:0,gross_cents:0});
 if(totals.gross_cents>100000000000)throw Error('Draft exceeds limit');
 return {currency:'EUR',status:'draft',fiscal_invoice:false,rounding:'per line, half up',lines,totals};
}
