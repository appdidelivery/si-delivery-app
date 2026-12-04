// Internal candidate. Call only after authenticated provider retrieval or verified webhook.
// Never build the expected intent from client-writable legacy order data.
import {createHash} from 'node:crypto';
const key=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const validText=v=>typeof v==='string'&&v.length>0&&v.length<=200;
const cents=v=>Number.isSafeInteger(v)&&v>0&&v<=100000000;
const providers=new Set(['efi_pix','mercado_pago','stripe','binance_pay']);
const hash=(...args)=>createHash('sha256').update(JSON.stringify(args)).digest('hex');
function deny(status,message){throw Object.assign(Error(message),{status})}
export async function recordVerifiedPayment(db,{orderId,provider,providerAccount,paymentId,currency,paidCents,status}={}){
 if(!key(orderId)||!providers.has(provider)||!validText(providerAccount)||!validText(paymentId)||currency!=='BRL'||status!=='settled'||!cents(paidCents))deny(400,'Confirmação de pagamento inválida.');
 const orderRef=db.doc('orders/'+orderId),intentRef=db.doc('velo_payment_intents/'+orderId),receiptRef=db.doc('velo_verified_settlements/'+orderId);
 // Provider account + ID uniqueness prevents the same charge settling multiple orders.
 const claimRef=db.doc('velo_payment_claims/'+hash(provider,providerAccount,paymentId));
 return db.runTransaction(async tx=>{
  const [order,intent,receipt,claim]=await Promise.all([tx.get(orderRef),tx.get(intentRef),tx.get(receiptRef),tx.get(claimRef)]);
  const o=order.data(),i=intent.data();
  if(!o||!i||!key(i.storeId)||!key(i.customerUid)||o.storeId!==i.storeId||o.customerUid!==i.customerUid||i.orderId!==orderId)deny(409,'Pedido sem vínculo financeiro canônico.');
  if(i.provider!==provider||i.providerAccount!==providerAccount||i.paymentId!==paymentId||i.currency!==currency||i.expectedCents!==paidCents||o.totalCents!==i.expectedCents||!Number.isInteger(i.cashbackBasisPoints)||i.cashbackBasisPoints<0||i.cashbackBasisPoints>10000)deny(409,'Confirmação divergente da cobrança registrada.');
  const canonical={storeId:i.storeId,customerUid:i.customerUid,orderId,provider,providerAccount,paymentId,currency,status:'settled',eligiblePaidCents:paidCents,cashbackBasisPoints:i.cashbackBasisPoints};
  if(receipt.exists||claim.exists){
   const r=receipt.data(),c=claim.data();
   if(!r||!c||c.orderId!==orderId||Object.entries(canonical).some(([k,v])=>r[k]!==v))deny(409,'Pagamento já utilizado ou liquidação divergente.');
   return {orderId,replayed:true};
  }
  if(i.status!=='pending'||o.paymentStatus!=='pending'||o.status!=='pending')deny(409,'Pedido não elegível; requer reconciliação.');
  tx.create(claimRef,{orderId,storeId:i.storeId,createdAt:new Date()});
  tx.create(receiptRef,{...canonical,createdAt:new Date()});
  tx.update(intentRef,{status:'settled',settledAt:new Date()});
  tx.update(orderRef,{paymentStatus:'paid',status:'preparing',paidAt:new Date()});
  return {orderId,replayed:false};
 });
}
