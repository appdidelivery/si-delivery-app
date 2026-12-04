// Candidate delivery service; not wired to production routes.
// All operations run in Firestore transactions, so finalization and GPS revocation are atomic.
// Callers MUST verify Firebase ID tokens (including revocation) before calling.
const idOk=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);
function fail(statusCode,message){throw Object.assign(new Error(message),{statusCode})}
const verified=u=>u&&idOk(u.uid)&&u.email_verified===true;
const ownerOrOperator=m=>m?.active===true&&(m.role==='owner'||(m.role==='operator'&&m.permissions?.orders===true));
const coordsOk=(lat,lng)=>typeof lat==='number'&&Number.isFinite(lat)&&Math.abs(lat)<=90&&typeof lng==='number'&&Number.isFinite(lng)&&Math.abs(lng)<=180;
export async function deliveryOperation(db,user,body,clock=()=>Date.now()){
 if(!verified(user))fail(401,'Sessão verificada necessária.');
 if(!body||!idOk(body.storeId)||!idOk(body.orderId))fail(400,'Identificador inválido.');
 const {storeId,orderId,action}=body,now=clock();
 const orderRef=db.doc('orders/'+orderId);
 const accessRef=db.doc('velo_access/'+user.uid+'/stores/'+storeId);
 const trackingRef=db.doc('velo_delivery_positions/'+orderId);
 const assignmentRef=db.doc('velo_delivery_assignments/'+orderId);
 return db.runTransaction(async tx=>{
  const [orderSnap,accessSnap,assignmentSnap]=await Promise.all([tx.get(orderRef),tx.get(accessRef),tx.get(assignmentRef)]);
  const order=orderSnap.data(),assignment=assignmentSnap.data(),manager=ownerOrOperator(accessSnap.data());
  // No information about another tenant or nonexistent order is returned.
  if(!order||order.storeId!==storeId)fail(403,'Pedido não autorizado.');
  const assigned=assignment?.storeId===storeId&&assignment.driverUid===user.uid&&assignment.active===true&&Number.isFinite(assignment.expiresAtMs)&&assignment.expiresAtMs>now;
  const buyer=order.customerUid===user.uid;
  if(action==='assign'){
   if(!manager)fail(403,'Operação não autorizada.');
   if(!idOk(body.driverUid)||order.status!=='preparing')fail(409,'Entregador ou etapa inválida.');
   // Only a separately provisioned active driver membership can receive the assignment.
   const driver=(await tx.get(db.doc('velo_access/'+body.driverUid+'/stores/'+storeId))).data();
   if(driver?.active!==true||driver.role!=='driver')fail(403,'Entregador não autorizado.');
   tx.set(assignmentRef,{storeId,driverUid:body.driverUid,active:true,expiresAtMs:now+4*3600000});
   tx.delete(trackingRef);
   return {ok:true};
  }
  if(action==='read'){
   if(!manager&&!buyer&&!assigned)fail(403,'Pedido não autorizado.');
   const position=(await tx.get(trackingRef)).data();
   const fresh=order.status==='delivery'&&assignment?.active===true&&assignment.expiresAtMs>now&&position?.storeId===storeId&&position?.driverUid===assignment.driverUid&&Number.isFinite(position.updatedAtMs)&&now-position.updatedAtMs>=0&&now-position.updatedAtMs<=120000&&coordsOk(position.lat,position.lng);
   return {status:order.status,position:fresh?{lat:position.lat,lng:position.lng,updatedAtMs:position.updatedAtMs}:null};
  }
  if(action==='revoke'){
   if(!manager)fail(403,'Operação não autorizada.');
   if(assignment?.storeId===storeId)tx.update(assignmentRef,{active:false});
   tx.delete(trackingRef);return {ok:true};
  }
  if(!assigned)fail(403,'Entregador não autorizado.');
  const driver=accessSnap.data();
  if(driver?.active!==true||driver.role!=='driver')fail(403,'Entregador revogado.');
  if(action==='start'){
   if(order.status==='delivery')return {status:'delivery',replayed:true};
   if(order.status!=='preparing')fail(409,'Etapa inválida.');
   // Actual payment policy must be integrated and tested before production activation.
   tx.update(orderRef,{status:'delivery',deliveryStartedAt:new Date(now)});
   return {status:'delivery'};
  }
  if(action==='position'){
   if(order.status!=='delivery')fail(409,'Entrega não está ativa.');
   if(!coordsOk(body.lat,body.lng))fail(400,'Localização inválida.');
   const previous=(await tx.get(trackingRef)).data();
   if(previous?.storeId===storeId&&previous.driverUid===user.uid&&now-previous.updatedAtMs<3000)fail(429,'Atualização muito frequente.');
   tx.set(trackingRef,{storeId,driverUid:user.uid,lat:body.lat,lng:body.lng,updatedAtMs:now});
   return {ok:true};
  }
  if(action==='finish'){
   if(order.status!=='delivery')fail(409,'Etapa inválida.');
   // No wallet credit here: finance must be handled by an idempotent settlement service.
   tx.update(orderRef,{status:'completed',completedAt:new Date(now)});
   tx.update(assignmentRef,{active:false});
   tx.delete(trackingRef);
   return {status:'completed'};
  }
  fail(400,'Operação desconhecida.');
 });
}
