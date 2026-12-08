import {createHmac,timingSafeEqual} from 'node:crypto';
export const PILOT_STORES=Object.freeze(['lovepicados','xisdale']);
export const NAMES=Object.freeze({lovepicados:'Love Picados',xisdale:'Xis da Lê'});
export const SESSION_MS=15*60*1000;
const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function pilotPhone(value){
 const digits=String(value||'').replace(/\D/g,'');
 const local=digits.startsWith('55')&&digits.length>=12?digits.slice(2):digits;
 if(local.length===10)return local.slice(0,2)+'9'+local.slice(2);
 return /^\d{11}$/.test(local)?local:'';
}
export function classifyConnection(docs, enabled){
 if(docs.length===0)return {kind:'missing'};
 if(docs.length===1)return {kind:'single',storeId:docs[0].id};
 const ids=docs.map(d=>d.id).sort();
 if(ids.length!==2||ids.join(',')!==[...PILOT_STORES].sort().join(','))return {kind:'blocked'};
 const [a,b]=docs.map(d=>d.data()?.integrations?.whatsapp||{});
 if(!enabled||!a.apiToken||a.apiToken!==b.apiToken||!a.phoneNumberId||String(a.phoneNumberId)!==String(b.phoneNumberId)||!a.wabaId||String(a.wabaId)!==String(b.wabaId))return {kind:'blocked'};
 return {kind:'shared',stores:PILOT_STORES,apiToken:a.apiToken};
}
export function signedWebhook(raw,signature,secret){
 if(!secret||typeof raw!=='string'||!/^sha256=[a-f0-9]{64}$/i.test(String(signature||'')))return false;
 const expected=createHmac('sha256',secret).update(raw).digest();
 const actual=Buffer.from(signature.slice(7),'hex');
 return actual.length===expected.length&&timingSafeEqual(actual,expected);
}
export function selection(text,payload){
 if(payload==='velo_ms_lovepicados')return 'lovepicados';
 if(payload==='velo_ms_xisdale')return 'xisdale';
 if(payload)return null;
 const t=normalize(text);
 if(['love picados','atendimento love picados','quero atendimento love picados'].includes(t))return 'lovepicados';
 if(['xis da le','atendimento xis da le','quero atendimento xis da le'].includes(t))return 'xisdale';
 return null;
}
export function isOptOut(text){return ['parar','stop','sair da lista','remover da lista','nao quero receber ofertas','cancelar mensagens'].includes(normalize(text));}
export function chooseStore({text,payload,contextId,contextRecord,session,phone,now=Date.now()}){
 if(isOptOut(text))return {kind:'optout'};
 const explicit=selection(text,payload);
 if(explicit)return {kind:'selected',storeId:explicit};
 if(['trocar loja','outra loja','escolher loja','menu de lojas'].includes(normalize(text)))return {kind:'ask'};
 if(contextId){
  if(contextRecord&&PILOT_STORES.includes(contextRecord.storeId)&&contextRecord.direction==='outbound'&&pilotPhone(contextRecord.to||contextRecord.phone)===phone)return {kind:'route',storeId:contextRecord.storeId};
  return {kind:'ask'};
 }
 // Old interactive buttons without a verified reference are never routed across stores.
 if(payload)return {kind:'ask'};
 if(session&&PILOT_STORES.includes(session.storeId)&&Number.isFinite(session.expiresAtMs)&&session.expiresAtMs>now)return {kind:'route',storeId:session.storeId};
 return {kind:'ask'};
}
export function selectorPayload(to){
 return {messaging_product:'whatsapp',recipient_type:'individual',to,type:'interactive',interactive:{type:'button',body:{text:'Olá! Qual loja você deseja atender? Escolha abaixo. Para mudar de loja, escreva TROCAR LOJA.'},action:{buttons:PILOT_STORES.map(id=>({type:'reply',reply:{id:'velo_ms_'+id,title:NAMES[id]}}))}}};
}
