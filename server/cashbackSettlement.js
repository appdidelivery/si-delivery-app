// Candidate cashback settlement. Internal server operation only, no public endpoint.
// Canonical receipts must be created by a separately verified payment integration.
// Never infer settlement from legacy client-writable paymentStatus or customerPhone.
import {createHash} from 'node:crypto';
const key=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
const cents=v=>Number.isSafeInteger(v)&&v>=0&&v<=100000000;
const id=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
function deny(status,message){throw Object.assign(Error(message),{status})}
export async function settleCashback(db,{storeId,orderId}={}){
 if(!key(storeId)||!key(orderId))deny(400,'Identificadores inválidos.');
 const orderRef=db.doc('orders/'+orderId),receiptRef=db.doc('velo_verified_settlements/'+orderId);
 const ledgerRef=db.doc('velo_cashback_awards/'+id(storeId,orderId));
 return db.runTransaction(async tx=>{
  const [order,receipt,ledger]=await Promise.all([tx.get(orderRef),tx.get(receiptRef),tx.get(ledgerRef)]);
  const o=order.data(),r=receipt.data();
  if(!o||o.storeId!==storeId||!key(o.customerUid))deny(403,'Pedido sem identidade canônica.');
  if(o.status!=='completed')deny(409,'Pedido não concluído.');
  if(!r||r.storeId!==storeId||r.orderId!==orderId||r.customerUid!==o.customerUid||r.status!=='settled'||!cents(r.eligiblePaidCents)||!cents(o.totalCents)||r.eligiblePaidCents>o.totalCents||!Number.isInteger(r.cashbackBasisPoints)||r.cashbackBasisPoints<0||r.cashbackBasisPoints>10000)deny(409,'Liquidação canônica ausente ou inválida.');
  const amountCents=Math.floor(r.eligiblePaidCents*r.cashbackBasisPoints/10000);
  if(ledger.exists){
   const previous=ledger.data();
   if(previous.storeId!==storeId||previous.orderId!==orderId||previous.customerUid!==o.customerUid||previous.amountCents!==amountCents)deny(409,'Liquidação divergente.');
   return {amountCents,replayed:true};
  }
  // Legacy awards cannot be imported automatically: reconcile before migration.
  if(o.cashbackAwarded===true)deny(409,'Pedido legado requer reconciliação.');
  const walletRef=db.doc('velo_canonical_wallets/'+id(storeId,o.customerUid));
  const wallet=await tx.get(walletRef),w=wallet.data();
  if(wallet.exists&&(w.storeId!==storeId||w.customerUid!==o.customerUid||!cents(w.balanceCents)))deny(409,'Carteira inconsistente.');
  const balanceCents=(w?.balanceCents||0)+amountCents;
  if(!cents(balanceCents))deny(409,'Limite de saldo excedido.');
  tx.set(walletRef,{storeId,customerUid:o.customerUid,balanceCents,updatedAt:new Date()});
  tx.create(ledgerRef,{storeId,orderId,customerUid:o.customerUid,amountCents,createdAt:new Date()});
  tx.update(orderRef,{cashbackAwarded:true,cashbackAwardCents:amountCents});
  return {amountCents,replayed:false};
 });
}
