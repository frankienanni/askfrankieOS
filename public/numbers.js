// Accept JSON numbers and nonblank numeric form strings without coercing collections.
export function finiteNumber(value){
 if(!['number','string'].includes(typeof value)||typeof value==='string'&&!value.trim())throw Error('Invalid number');
 const number=Number(value);
 if(!Number.isFinite(number))throw Error('Invalid number');
 return number;
}
