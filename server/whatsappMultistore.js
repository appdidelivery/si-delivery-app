import {createHash} from 'node:crypto';
import {classifyConnection,pilotPhone,chooseStore,selectorPayload,signedWebhook,SESSION_MS,PILOT_STORES,NAMES} from './whatsappMultistorePolicy.js';
export async function findWhatsAppConnection(db,phoneNumberId,enabled){
 if(!phoneNumberId)return {kind:'missing',docs:[]};
 const snap=await db.collection('settings').where('integrations.whatsapp.phoneNumberId','in',[String(phoneNumberId),Number(phoneNumberId)]).get();
 return {...classifyConnection(snap.docs,enabled),docs:snap.docs};
}
async function send(fetchImpl,phoneNumberId,token,payload){
 const result=await fetchImpl('https://graph.facebook.com/v25.0/'+phoneNumberId+'/messages',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
 if(!result.ok)throw Error('Meta rejected multistore selector');
}
export async function resolveSharedInbound({db,admin,connection,phoneNumberId,message,text,payload,raw,signature,secret,fetchImpl=fetch}){
 if(connection.kind==='single')return {kind:'route',storeId:connection.storeId};
 if(connection.kind!=='shared'||!signedWebhook(raw,signature,secret))return {kind:'blocked'};
 const phone=pilotPhone(message.from);
 if(!phone||!message.id)return {kind:'blocked'};
 const key=String(phoneNumberId)+'_'+phone;
 const ref=db.collection('whatsapp_multistore_sessions').doc(key);
 const eventRef=db.collection('whatsapp_multistore_events').doc(createHash('sha256').update(String(message.id)).digest('hex'));
 const contextId=message.context?.id;
 let contextRecord=null;
 if(contextId){
  const s=await db.collection('whatsapp_inbound').where('metaMessageId','==',contextId).get();
  const candidates=s.docs.map(d=>d.data()).filter(d=>PILOT_STORES.includes(d.storeId)&&d.direction==='outbound'&&pilotPhone(d.to||d.phone)===phone);
  if(candidates.length===1)contextRecord=candidates[0];
 }
 const current=await ref.get();
 const decision=chooseStore({text,payload,contextId,contextRecord,session:current.data(),phone});
 if(decision.kind==='optout'){
  // A single WhatsApp identity must honor a generic unsubscribe across both stores.
  const batch=db.batch();
  for(const storeId of PILOT_STORES)batch.set(db.collection('whatsapp_marketing_optouts').doc(storeId+'_'+phone),{storeId,phone,source:'multistore_shared_optout',optedOutAt:admin.firestore.FieldValue.serverTimestamp()},{merge:true});
  batch.delete(ref);await batch.commit();return {kind:'handled'};
 }
 // Shared cashback is intentionally held until it has order-level idempotency.
 if(payload==='btn_mission_google_done')return {kind:'handled'};
 const selected=decision.storeId;
 if(selected){
  const blocked=await db.collection('blocked_contacts').doc(selected+'_'+phone).get();
  if(blocked.exists)return {kind:'handled'};
 }
 // Deduplicate selection and prompt events. Ordinary routed messages retain existing handler behavior.
 if(decision.kind==='ask'||decision.kind==='selected'){
  const first=await db.runTransaction(async tx=>{
   const existing=await tx.get(eventRef);if(existing.exists)return false;
   tx.create(eventRef,{createdAt:admin.firestore.FieldValue.serverTimestamp(),expireAt:admin.firestore.Timestamp.fromMillis(Date.now()+86400000)});
   if(decision.kind==='selected')tx.set(ref,{storeId:selected,expiresAtMs:Date.now()+SESSION_MS,expireAt:admin.firestore.Timestamp.fromMillis(Date.now()+SESSION_MS)});
   else tx.delete(ref);
   return true;
  });
  if(!first)return {kind:'handled'};
  if(decision.kind==='ask'){
   await send(fetchImpl,phoneNumberId,connection.apiToken,selectorPayload(message.from));
   return {kind:'handled'};
  }
  // Send confirmation, then pass an ordinary menu intent into the selected store's existing bot.
  await send(fetchImpl,phoneNumberId,connection.apiToken,{messaging_product:'whatsapp',recipient_type:'individual',to:message.from,type:'text',text:{body:'Você escolheu '+NAMES[selected]+'. Para mudar de loja, escreva TROCAR LOJA.'}});
  return {kind:'route',storeId:selected,menu:true};
 }
 return decision;
}
