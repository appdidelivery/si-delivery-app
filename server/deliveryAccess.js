// Candidate delivery service. Admin SDK only; not wired to production routes.
// Canonical driver enrollment is server-managed; never infer it from a display name or link.
import {hasCanonicalPermission} from './tenantAccess.js';
const key=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
function deny(status,message){throw Object.assign(new Error(message),{status})}
export async function deliveryOperation(db,user,input){
 if(!key(user?.uid)||user.email_verified!==true)deny(401,'Sessão verificada necessária.');
 const {storeId,orderId,action}=input||{};
 if(!key(storeId)||!key(orderId)||!['assign','start','position','finish','read'].includes(action))deny(400,'Dados inválidos.');
 const orderRef=db.doc('orders/'+orderId),locRef=db.doc('velo_delivery_locations/'+orderId);
 const driverRef=uid=>db.doc('velo_delivery_drivers/'+storeId+'/members/'+uid);
 const memberRef=db.doc('velo_access/'+user.uid+'/stores/'+storeId);
 return db.runTransaction(async tx=>{
  const [snap,member]=await Promise.all([tx.get(orderRef),tx.get(memberRef)]);
  const o=snap.data();
  if(!o||o.storeId!==storeId)deny(403,'Pedido não autorizado.');
  const manager=hasCanonicalPermission(member.data(),'orders');
  const driver=o.deliveryDriverUid===user.uid;
  const driverActive=driver&&(await tx.get(driverRef(user.uid))).data()?.active===true;
  const buyer=o.customerUid===user.uid;
  if(action==='read'){
   if(!manager&&!driverActive&&!buyer)deny(403,'Acesso não autorizado.');
   const position=o.status==='delivery'?(await tx.get(locRef)).data():null;
   const assignedActive=key(o.deliveryDriverUid)&&(await tx.get(driverRef(o.deliveryDriverUid))).data()?.active===true;
   const fresh=assignedActive&&position&&position.storeId===storeId&&position.driverUid===o.deliveryDriverUid&&Date.now()-position.updatedAt.toMillis()<=120000;
   return {orderId,status:o.status,position:fresh?{lat:position.lat,lng:position.lng}:null};
  }
  if(action==='assign'){
   if(!manager)deny(403,'Sem permissão para atribuir entrega.');
   if(!key(input.driverUid))deny(400,'Entregador inválido.');
   if(o.status!=='preparing')deny(409,'Pedido não está em preparo.');
   if((await tx.get(driverRef(input.driverUid))).data()?.active!==true)deny(403,'Entregador não autorizado nesta loja.');
   tx.update(orderRef,{deliveryDriverUid:input.driverUid});tx.delete(locRef);
   return {orderId,status:o.status};
  }
  if(!driverActive)deny(403,'Entregador não autorizado para este pedido.');
  if(action==='start'){
   if(o.status==='delivery')return {orderId,status:o.status,replayed:true};
   if(o.status!=='preparing')deny(409,'Etapa inválida.');
   tx.update(orderRef,{status:'delivery',deliveryStartedAt:new Date()});return {orderId,status:'delivery'};
  }
  if(action==='position'){
   if(o.status!=='delivery')deny(409,'Entrega não está em andamento.');
   const {lat,lng}=input;
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)deny(400,'Coordenadas inválidas.');
   const prior=(await tx.get(locRef)).data();
   if(prior&&Date.now()-prior.updatedAt.toMillis()<3000)return {orderId,accepted:false};
   tx.set(locRef,{storeId,driverUid:user.uid,lat,lng,updatedAt:new Date()});return {orderId,accepted:true};
  }
  if(o.status==='completed')return {orderId,status:'completed',replayed:true};
  if(o.status!=='delivery')deny(409,'Etapa inválida.');
  tx.update(orderRef,{status:'completed',completedAt:new Date()});tx.delete(locRef);
  // No wallet mutations or provider notifications here. They require independently
  // verified customer identity and idempotent settlement/outbox migration.
  return {orderId,status:'completed'};
 });
}
