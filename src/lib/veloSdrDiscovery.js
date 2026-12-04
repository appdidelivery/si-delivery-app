import {normalizePhone,eligibleSlot,localNow,nextSlot,BRASILIA} from './prospectWhatsApp.js';

export const SDR_SOURCE='velo-sdr-discovery';
export const DISCOVERY_LIMIT=15, QUEUE_LIMIT=5;
export const APIFY_ENDPOINT='https://api.apify.com/v2/actors/compass~crawler-google-places/run-sync-get-dataset-items?timeout=42&limit=15&maxTotalChargeUsd=0.15';
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
const text=(x,n=160)=>typeof x==='string'?x.replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,n):'';
const domains=(host,list)=>list.some(d=>host===d||host.endsWith('.'+d));
const chat=['wa.me','whatsapp.com'];
const marketplaces=['ifood.com.br','rappi.com.br','aiqfome.com','keeta.com','99app.com','ubereats.com','deliverymuch.com.br'];
const ordering=['velodelivery.com.br','anota.ai','anotaai.com.br','menudino.com','goomer.app','goomer.com.br','ola.click','cardapioweb.com','deliverydireto.com.br','pedido.ai','pedidook.com.br','pedidozap.com.br','uaitop.com.br'];
const social=['instagram.com','facebook.com','linktr.ee','beacons.ai','tiktok.com','google.com','google.com.br','maps.app.goo.gl','bit.ly','shorturl.at'];
export function safeHttps(raw){
 if(typeof raw!=='string'||raw.length>1000)return null;
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/^[a-z0-9.-]+\.[a-z]{2,63}$/i.test(u.hostname)&&!u.hostname.endsWith('.')?u:null}catch{return null}
}
function sourceUrl(p){
 const u=safeHttps(p.url||p.googleMapsUrl||p.mapsUrl);
 if(u&&domains(u.hostname,['google.com','google.com.br','maps.app.goo.gl']))return u.href;
 const id=text(p.placeId,150);
 return /^[A-Za-z0-9_-]{12,150}$/.test(id)?'https://www.google.com/maps/search/?api=1&query=restaurante&query_place_id='+encodeURIComponent(id):'';
}
function opportunitySource(link){
 const u=safeHttps(link); if(!u)return '';
 if(domains(u.hostname,chat))return 'whatsapp';
 if(domains(u.hostname,marketplaces))return 'marketplace';
 if(domains(u.hostname,ordering))return 'digital';
 return '';
}
function actionable(href,label){
 return /\b(?:cardapio|menu digital|pedir(?: agora| online)?|pedidos?(?: online)?|faca seu pedido|peca(?: agora)?|checkout|order online|delivery)\b/.test(norm([href,label].join(' ')).replace(/[-_/%=]+/g,' '));
}
const noTags=x=>x.replace(/<[^>]*>/g,' ').replace(/&nbsp;/ig,' ').replace(/&amp;/ig,'&').replace(/\s+/g,' ').trim();
export function inspectHomepage(html,home,name){
 if(typeof html!=='string'||html.length<1100||html.length>256000||!/<title\b/i.test(html)||!/<body\b/i.test(html))return null;
 const main=html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ');
 const plain=norm(noTags(main));
 if(/just a moment|checking your browser|verify you are human|access denied|captcha|dominio (?:a venda|estacionado)|domain for sale/.test(plain))return null;
 const terms=norm(name).match(/[a-z0-9]{4,}/g)?.filter(t=>!['restaurante','hamburgueria','pizzaria','delivery','lanches','pizza','burger','hamburguer','artesanal','gourmet'].includes(t))??[];
 if(!terms.length||!terms.some(t=>new RegExp('\\b'+t+'\\b').test(plain)))return null;
 const links=[];const opt=/<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))[^>]*>([\s\S]*?)<\/a\s*>/gi;
 let m;while((m=opt.exec(main))&&links.length<280){
  const raw=(m[1]||m[2]||m[3]||'').trim();
  if(raw.startsWith('#')||/^(?:javascript|mailto|tel):/i.test(raw))continue;
  let u;try{u=safeHttps(new URL(raw.replace(/&amp;/ig,'&'),home).href)}catch{}
  if(u)links.push({url:u,label:noTags(m[4]).slice(0,180)});
 }
 if(links.length<3)return null;
 let whatsapp=null,marketplace=null;
 for(const {url,label} of links){
  const type=opportunitySource(url.href);
  const orderingIntent=actionable(url.pathname,label);
  if(type==='digital'||(!type&&orderingIntent))return {existingOrder:true};
  if(type==='marketplace')marketplace??=url.href;
  if(type==='whatsapp'&&orderingIntent)whatsapp??=url.href;
 }
 const hasDelivery=/\b(?:fazemos delivery|delivery e retirada|entrega a domicilio|oferecemos delivery|servico de entrega)\b/.test(plain);
 const ambiguous=/\b(?:cardapio|menu digital|faca seu pedido|pedir online|pedido online|order online|checkout)\b/.test(plain);
 return {existingOrder:false,whatsapp,marketplace,ambiguous,hasDelivery};
}
export function pilotTerm(now=new Date()){
 const day=localNow(now).slice(0,10);
 const days=Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
 return days%2?'pizzarias com delivery em São José Santa Catarina Brasil':'hamburguerias com delivery em São José Santa Catarina Brasil';
}
function confirmedCity(p){
 if(p.countryCode&&norm(p.countryCode)!=='br')return false;
 if(p.state&&!/^(?:sc|santa catarina|state of santa catarina)$/.test(norm(p.state)))return false;
 const city=norm(p.city);
 const src=norm(p.address||p.formatted_address);
 if(city&&city!=='sao jose'&&!/^sao jose(?:[, -]+(?:sc|santa catarina))$/.test(city))return false;
 return /\bsao jose\s*(?:[-,]\s*(?:sc|santa catarina)\b|,\s*88\d)/.test(src)||(city==='sao jose'&&/^(?:sc|santa catarina|state of santa catarina)$/.test(norm(p.state)));
}
const phoneVariants=p=>[p,'+'+p,p.slice(2)];
export {phoneVariants};
export function dedupKey(p){
 const name=norm(p.name).replace(/[^a-z0-9]+/g,' ').trim();
 const addr=norm(p.address).replace(/[^a-z0-9]+/g,' ').trim();
 return name&&addr?name+'|'+addr:'';
}
export function buildIndex(rows){
 const phones=new Set(), places=new Set(), keys=new Set();
 for(const r of rows){
  const p=normalizePhone(r.phone), id=text(r.placeId,150), key=dedupKey(r);
  if(p)phones.add(p);if(id)places.add(id);if(key)keys.add(key);
 }
 return {phones,places,keys};
}
export const isDuplicate=(index,p)=>index.phones.has(p.phone)||(p.placeId&&index.places.has(p.placeId))||(dedupKey(p)&&index.keys.has(dedupKey(p)));
function candidate(p){
 if(!p||typeof p!=='object'||p.permanentlyClosed||p.temporarilyClosed||p.isPermanentlyClosed||/CLOSED|FECHADO/.test(String(p.businessStatus||'').toUpperCase())||p.doNotContact||p.contactOptOut||!confirmedCity(p))return null;
 const name=text(p.title||p.name,110), phone=normalizePhone(p.phone||p.phoneUnformatted||p.phoneNumber);
 const category=text(p.categoryName||p.category,80);
 if(!name||!phone||!/(pizza|hamb[uú]rg|burger|restaur|lanchonete|sushi)/i.test([category,...(Array.isArray(p.categories)?p.categories:[])].join(' ')))return null;
 const source=sourceUrl(p);
 if(!source)return null;
 const site=safeHttps(p.website);
 const featured=[p.menu,p.orderUrl,p.orderBy,p.orderLinks].flat().map(x=>typeof x==='string'?x:x?.url??x?.link).filter(Boolean).slice(0,12);
 const websiteType=opportunitySource(site?.href);
 if(websiteType==='digital'||featured.some(x=>safeHttps(x)&&!['marketplace','whatsapp'].includes(opportunitySource(x))))return null;
 if(p.delivery===false||p.additionalInfo?.['Service options']?.some?.(x=>x?.Delivery===false||x?.Entrega===false))return null;
 const website=site&&!websiteType&&!domains(site.hostname,social)?site.origin+'/':'';
 const whatsapp=featured.find(x=>opportunitySource(x)==='whatsapp')||(websiteType==='whatsapp'?site.href:'');
 const marketplace=featured.find(x=>opportunitySource(x)==='marketplace')||(websiteType==='marketplace'?site.href:'');
 return {name,phone,category,address:text(p.address||p.formatted_address,220),placeId:text(p.placeId,150),source,website,whatsapp,marketplace,delivery:p.delivery===true||p.additionalInfo?.['Service options']?.some?.(x=>x?.Delivery===true||x?.Entrega===true),reviews:Number(p.reviewsCount)||0};
}
function draftMessage(p,angle){
 const offer=angle==='whatsapp'?'Vi que vocês têm um caminho para pedidos pelo WhatsApp. Posso mostrar como receber os pedidos já organizados por um link próprio?':angle==='marketplace'?'Vi que vocês têm pedidos por aplicativo. Posso mostrar um link próprio para pedidos diretos de clientes recorrentes, sem abandonar o marketplace?':'Vi o site de vocês e queria confirmar: vocês já têm um link próprio para pedidos de entrega ou retirada? Se ainda não, posso mostrar como ficaria.';
 return 'Oi, pessoal de '+p.name+'! Aqui é o Diego, da Velo Delivery. '+offer+' Se não quiserem receber novos contatos, é só me avisar.';
}
const priority=p=>(p.whatsapp?6:p.marketplace?5:0)+(p.website?3:0)+(p.delivery?2:0)+(p.reviews>=10?1:0);
export async function qualifyPlaces(raw,rows,{inspect,now=new Date()}={}){
 const index=buildIndex(rows), seen=new Set();
 const candidates=(Array.isArray(raw)?raw.slice(0,DISCOVERY_LIMIT):[]).map(candidate).filter(Boolean)
  .filter(p=>{if(isDuplicate(index,p)||seen.has(p.phone))return false;seen.add(p.phone);return true}).sort((a,b)=>priority(b)-priority(a));
 const eligible=await Promise.all(candidates.slice(0,8).map(async p=>{
  if(p.website){
   const result=await inspect(p.website,p.name).catch(()=>null);
   if(!result||result.existingOrder)return null;
   const wa=result.whatsapp||p.whatsapp, market=result.marketplace||p.marketplace;
   if(wa)return {p,angle:'whatsapp',note:'Encontrei um caminho de pedidos pelo WhatsApp no perfil ou site.',evidence:wa};
   if(market)return {p,angle:'marketplace',note:'Encontrei um link de pedidos por marketplace; vale oferecer um canal próprio complementar.',evidence:market};
   if(result.ambiguous||!(p.delivery||result.hasDelivery))return null;
   return {p,angle:'site',note:'A entrega aparece no perfil ou site. Na página inicial não encontrei um link claro de pedidos; validar na conversa.',evidence:p.website};
  }
  if(p.whatsapp)return {p,angle:'whatsapp',note:'O perfil público aponta pedidos para o WhatsApp; sem site próprio confirmado.',evidence:p.whatsapp};
  if(p.marketplace)return {p,angle:'marketplace',note:'O perfil público aponta para marketplace; sem site próprio confirmado.',evidence:p.marketplace};
  return null;
 }));
 const slot=nextSlot(now);
 if(!eligibleSlot(slot))return [];
 return eligible.filter(Boolean).sort((a,b)=>(a.angle==='site')-(b.angle==='site')).slice(0,QUEUE_LIMIT).map(({p,angle,note,evidence},i)=>{
  const date=slot.slice(0,10);
  // Jobs at midday; if called later, never suggest a slot in the past or outside the allowed window.
  const suggested=date+'T'+['15:00','15:15','15:30','15:45','16:00'][i];
  return {name:p.name,phone:p.phone,category:p.category,address:p.address,website:p.website,placeId:p.placeId,sourceUrl:p.source,
   source:SDR_SOURCE,status:'extracted',wppCloudStatus:'manual_only',
   sdrEvidence:{angle,note,url:evidence},
   whatsappPlan:{phone:p.phone,message:draftMessage(p,angle),scheduledFor:suggested>=slot?suggested:slot,timezone:BRASILIA,consent:null}};
 });
}
