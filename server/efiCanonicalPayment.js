// Adapter for authenticated Efí GET /v2/cob/:txid responses, not webhook payloads.
// Canonical checkout must register its payment intent before enabling this path.
import {recordVerifiedPayment} from './paymentSettlement.js';
const key=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const txkey=v=>typeof v==='string'&&/^[a-zA-Z0-9-]{26,35}$/.test(v);
function deny(status,message){throw Object.assign(new Error(message),{status})}
function toCents(v){
 if(typeof v!=='string'||!/^\d{1,7}\.\d{2}$/.test(v))deny(409,'Valor Pix inválido.');
 const n=Number(v.replace('.',''));if(n<1||n>100000000)deny(409,'Valor Pix inválido.');return n;
}
export async function findCanonicalEfiOrder(db,txid,account){
 if(!txkey(txid))deny(400,'Cobrança inválida.');
 const found=await db.collection('velo_payment_intents').where('paymentId','==',txid).limit(20).get();
 if(found.size===20)deny(409,'Vínculo de cobrança ambíguo.');
 const candidates=found.docs.filter(d=>d.data().provider==='efi_pix');
 if(!candidates.length)return null;
 if(!account)deny(503,'Conta Efí canônica não configurada.');
 const matches=candidates.filter(d=>d.data().providerAccount===account);
 if(matches.length!==1)deny(409,'Conta ou vínculo de cobrança divergente.');
 return matches[0].id;
}
export async function confirmCanonicalEfi(db,{orderId,txid,account,charge}){
 if(!key(orderId)||!txkey(txid))deny(400,'Pedido ou cobrança inválida.');
 const intent=await db.doc('velo_payment_intents/'+orderId).get();
 if(!intent.exists)return null;
 const i=intent.data();
 if(!account||i.provider!=='efi_pix'||i.providerAccount!==account||i.paymentId!==txid)deny(409,'Cobrança não pertence ao pedido.');
 if(!charge||charge.txid!==txid)deny(409,'Resposta bancária divergente.');
 if(charge.status!=='CONCLUIDA')return {paid:false,status:charge.status||'unknown'};
 if(!Array.isArray(charge.pix)||charge.pix.length!==1)deny(409,'Recebimento Pix requer reconciliação.');
 const pix=charge.pix[0];
 if(pix.txid!==txid||typeof pix.endToEndId!=='string'||!pix.endToEndId|| (pix.devolucoes!==undefined&&(!Array.isArray(pix.devolucoes)||pix.devolucoes.length)))deny(409,'Recebimento Pix divergente ou com devolução.');
 const paidCents=toCents(pix.valor);
 if(toCents(charge.valor?.original)!==paidCents)deny(409,'Valor recebido diferente da cobrança.');
 const result=await recordVerifiedPayment(db,{orderId,provider:'efi_pix',providerAccount:account,paymentId:txid,currency:'BRL',paidCents,status:'settled'});
 return {paid:true,canonical:true,replayed:result.replayed};
}
