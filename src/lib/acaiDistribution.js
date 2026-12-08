export const ACAI_DISTRIBUTIONS=Object.freeze([
 Object.freeze({id:'balanced',label:'Equilibrado',subtitle:'Padrão da casa',acai:50,complements:50}),
 Object.freeze({id:'more_acai',label:'Mais açaí',subtitle:'',acai:70,complements:30}),
 Object.freeze({id:'more_filling',label:'Mais recheio',subtitle:'',acai:30,complements:70})
]);
export const DEFAULT_ACAI_DISTRIBUTION='balanced';
export function acaiDistributionEnabled(store,product){return store?.storeNiche==='sweet' && product?.acaiDistributionEnabled===true;}
export function getAcaiDistribution(id){return ACAI_DISTRIBUTIONS.find(x=>x.id===id)||null;}
export function acaiDistributionName(name,id){const choice=getAcaiDistribution(id);return choice?name+' — Montagem: '+choice.label:name;}
export function cartLineKey(item){return getAcaiDistribution(item?.acaiDistribution)?(item.cartItemId||item.id):item.id;}
export function sameProductQuantity(items,id){return items.reduce((total,item)=>total+(item.id===id?Number(item.quantity)||0:0),0);}
