// Isolated order pilot. No production integrations, payments, messages or customer PII.
import {createHash} from 'node:crypto';
const stores=new Set(['hamburgueria-homologacao','pizzaria-homologacao']);
const productId=id=>'qa-item-'+id;
const next={pending:'preparing',preparing:'delivery',delivery:'completed'};
function fail(status,message){throw Object.assign(Error(message),{status})}
export async function pilotOrder(db,user,body){
 if(!user?.uid||user.email_verified!==true)fail(401,'Sessão verificada necessária.');
 if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Dados inválidos.');
 const {storeId,action}=body;
 if(!stores.has(storeId))fail(400,'Loja de teste inválida.');
 const memberRef=db.doc('velo_access/'+user.uid+'/stores/'+storeId);
 const storeRef=db.doc('stores/'+storeId),productRef=db.doc('products/'+productId(storeId));
 const projection=db.doc('public_stores/'+storeId+'/products/'+productId(storeId));
 const authorize=async tx=>{
  const [member,store]=await Promise.all([tx.get(memberRef),tx.get(storeRef)]);
  if(!member.exists||member.data().active!==true||member.data().role!=='owner'||!store.exists||store.data().ownerUid!==user.uid)fail(403,'Acesso à loja não autorizado.');
 };
 if(action==='prepare')return db.runTransaction(async tx=>{
  await authorize(tx);const p=await tx.get(productRef);
  if(!p.exists){tx.create(productRef,{storeId,name:'Item fictício de homologação',priceCents:1990,stock:10,qa:true});tx.set(projection,{name:'Item fictício de homologação',priceCents:1990,available:true});}
  else if(p.data().storeId!==storeId||p.data().qa!==true)fail(409,'Produto incompatível.');
  return {ok:true};
 });
 if(action==='create'){
  const {quantity,requestId}=body;
  if(!Number.isInteger(quantity)||quantity<1||quantity>5||typeof requestId!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(requestId))fail(400,'Quantidade ou identificador inválido.');
  const id='qa-'+createHash('sha256').update(user.uid+'\n'+storeId+'\n'+requestId).digest('hex');
  const orderRef=db.doc('orders/'+id);
  return db.runTransaction(async tx=>{
   await authorize(tx);const [old,p]=await Promise.all([tx.get(orderRef),tx.get(productRef)]);
   if(old.exists){const o=old.data();if(o.qa!==true||o.storeId!==storeId||o.customerUid!==user.uid||o.quantity!==quantity)fail(409,'Identificador já utilizado.');return {id,totalCents:o.totalCents,status:o.status,replayed:true};}
   if(!p.exists)fail(409,'Prepare o produto de teste primeiro.');
   const item=p.data();
   if(item.storeId!==storeId||item.qa!==true||!Number.isSafeInteger(item.priceCents)||item.priceCents<=0||item.priceCents>100000||!Number.isSafeInteger(item.stock)||item.stock<quantity)fail(409,'Produto inválido ou estoque insuficiente.');
   const totalCents=item.priceCents*quantity;
   tx.create(orderRef,{storeId,customerUid:user.uid,qa:true,quantity,items:[{id:productId(storeId),name:item.name,quantity,price:item.priceCents/100}],totalCents,total:totalCents/100,subtotal:totalCents/100,shippingFee:0,status:'pending',paymentMethod:'qa_simulated',paymentStatus:'simulation_only',createdAt:new Date()});
   tx.update(productRef,{stock:item.stock-quantity});tx.set(projection,{name:item.name,priceCents:item.priceCents,available:item.stock>quantity});
   return {id,totalCents,status:'pending',replayed:false};
  });
 }
 if(action==='advance'){
  const {orderId,status}=body;
  if(typeof orderId!=='string'||!/^qa-[a-f0-9]{64}$/.test(orderId)||!Object.values(next).includes(status))fail(400,'Pedido ou etapa inválida.');
  return db.runTransaction(async tx=>{
   await authorize(tx);const ref=db.doc('orders/'+orderId),snap=await tx.get(ref);const o=snap.data();
   if(!o||o.storeId!==storeId||o.qa!==true)fail(403,'Pedido não autorizado.');
   if(o.status===status)return {id:orderId,status,replayed:true};
   if(next[o.status]!==status)fail(409,'Transição de status inválida.');
   tx.update(ref,{status,updatedAt:new Date()});return {id:orderId,status};
  });
 }
 fail(400,'Operação desconhecida.');
}
