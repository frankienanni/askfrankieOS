// Synthetic, non-personal, multilingual service-feedback benchmark. No live model calls or production classification.
export const labels=Object.freeze(['positive','neutral','negative','mixed','unknown']);
const fixture=[
 ['en','The service was excellent.','positive'],['en','The price was high but delivery was fast.','mixed'],['en','The shop opens at nine.','neutral'],['en','The order never arrived.','negative'],
 ['it','Il servizio è stato ottimo.','positive'],['it','Il prezzo era alto ma la consegna rapida.','mixed'],['it','Il negozio apre alle nove.','neutral'],['it','L’ordine non è mai arrivato.','negative'],
 ['fr','Le service était excellent.','positive'],['fr','Prix élevé mais livraison rapide.','mixed'],['fr','Le magasin ouvre à neuf heures.','neutral'],['fr','La commande n’est jamais arrivée.','negative'],
 ['es','El servicio fue excelente.','positive'],['es','Precio alto pero entrega rápida.','mixed'],['es','La tienda abre a las nueve.','neutral'],['es','El pedido nunca llegó.','negative'],
 ['ar','كانت الخدمة ممتازة.','positive'],['ar','السعر مرتفع لكن التوصيل سريع.','mixed'],['ar','يفتح المتجر في التاسعة.','neutral'],['ar','لم يصل الطلب أبداً.','negative'],
 ['zh','服务非常好。','positive'],['zh','价格高，但配送很快。','mixed'],['zh','商店九点开门。','neutral'],['zh','订单一直没有收到。','negative'],
 ['en','…','unknown'],['it','…','unknown'],['fr','…','unknown'],['es','…','unknown'],['ar','…','unknown'],['zh','…','unknown']
];
export const cases=Object.freeze(fixture.map(([language,text,expected],i)=>Object.freeze({id:'feedback-'+(i+1),language,text,expected})));
export function evaluateSentiment(predictions){
 if(!Array.isArray(predictions)||predictions.length!==cases.length)throw Error('Exactly one result per synthetic case required');
 const map=new Map();for(const p of predictions){if(!p||typeof p.id!=='string'||!labels.includes(p.label)||map.has(p.id))throw Error('Invalid or duplicate label');map.set(p.id,p.label)}
 const out={sample_count:cases.length,passed:0,languages:{},confusion:{},production_qualified:false,scope:'Synthetic service-feedback labels only; not validated real-world multilingual classification'};
 for(const c of cases){const p=map.get(c.id);if(!p)throw Error('Missing fixture');const l=out.languages[c.language]??={sample_count:0,passed:0};l.sample_count++;if(p===c.expected){l.passed++;out.passed++}const k=c.expected+'->'+p;out.confusion[k]=(out.confusion[k]||0)+1}
 out.accuracy=out.passed/out.sample_count;return out
}
