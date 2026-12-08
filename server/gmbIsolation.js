import crypto from 'node:crypto';
import { readGooglePrivate, createGooglePrivate } from './googleConnectPrivate.js';

export const failGmb = (message,statusCode=403) => Object.assign(new Error(message),{statusCode});
const admins = new Set(['appdedelivery@gmail.com','appdidelivery@gmail.com','projetosdiego.l@gmail.com']);
export function isGmbSuperadmin(user) {
  return Boolean(user && (user.superAdmin === true || (user.email_verified === true && admins.has(String(user.email||'').trim().toLowerCase()))));
}
export async function gmbRole(db,user,storeId) {
  if (!user?.uid || typeof storeId!=='string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(storeId)) throw failGmb('Acesso à loja negado.');
  const store = await db.collection('stores').doc(storeId).get();
  if (!store.exists) throw failGmb('Acesso à loja negado.');
  if (isGmbSuperadmin(user)) return 'superadmin';
  const owner=store.data()||{};
  const email=String(user.email||'').trim().toLowerCase();
  if (owner.ownerUid===user.uid || (user.email_verified===true && email && email===String(owner.ownerEmail||owner.email||'').trim().toLowerCase())) return 'merchant';
  // Only signed Firebase claims may delegate store administration. A users document
  // potentially writable by the client is not a source of authorization.
  if (user.storeId===storeId && ['admin','owner'].includes(user.role)) return 'merchant';
  throw failGmb('Acesso à loja negado.');
}
export function requireGmbSuperadmin(role) {
  if(role!=='superadmin') throw failGmb('Somente a administração Velo pode selecionar, trocar ou desconectar estabelecimentos.');
}
export function normalizeGmbLocation(value) {
  const match=String(value||'').match(/^(?:locations\/|accounts\/(?:\d+|-)\/locations\/)?(\d+)$/);
  return match?.[1]||null;
}
export function assertGmbLocation(active,requested) {
  const expected=normalizeGmbLocation(active?.locationId);
  if(!expected||normalizeGmbLocation(requested)!==expected) throw failGmb('Estabelecimento não autorizado para esta loja.');
  return expected;
}
export function assertGmbReview(active,name) {
  const match=String(name||'').match(/^accounts\/(\d+|-)\/locations\/(\d+)\/reviews\/([A-Za-z0-9_-]+)$/);
  if(!match||match[2]!==normalizeGmbLocation(active?.locationId)||match[1]!==String(active?.accountId||'-')) throw failGmb('Avaliação não autorizada para esta loja.');
  return name;
}
const key=()=>{const s=process.env.GOOGLE_CONNECT_ENCRYPTION_KEY;if(!/^[a-f0-9]{64}$/i.test(s||''))throw failGmb('Armazenamento seguro Google indisponível.',503);return Buffer.from(s,'hex');};
const storePath=id=>'gmb/store/'+crypto.createHash('sha256').update(id).digest('hex')+'.json';
function seal(data,path){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key(),iv);c.setAAD(Buffer.from(path));return [iv,Buffer.concat([c.update(JSON.stringify(data)),c.final()]),c.getAuthTag()].map(x=>x.toString('base64url')).join('.');}
function unseal(value,path){const [iv,body,tag]=String(value).split('.').map(x=>Buffer.from(x,'base64url'));const d=crypto.createDecipheriv('aes-256-gcm',key(),iv);d.setAAD(Buffer.from(path));d.setAuthTag(tag);return JSON.parse(Buffer.concat([d.update(body),d.final()]).toString());}
async function read(path){const data=await readGooglePrivate(path);return data===null?null:unseal(data,path);}
async function write(path,data,options={}){await createGooglePrivate(path,seal(data,path),options);}
export async function readGmbRecord(storeId){return await read(storePath(storeId));}
export async function saveGmbRecord(db,storeId,record,{overwrite=true}={}){
  await write(storePath(storeId),record,{overwrite});
  const a=record.active;
  const metadata={authorized:Boolean(a||record.pending),connected:Boolean(a?.locationId),locationId:a?.locationId||null,accountId:a?.accountId||null,locationTitle:a?.locationTitle||null,secureBinding:true};
  await db.collection('settings').doc(storeId).set({integrations:{google_my_business:metadata}},{mergeFields:['integrations.google_my_business']});
  return record;
}
export async function gmbToken(config){
  if(!config?.accessToken)throw failGmb('A loja não possui autorização Google ativa.',409);
  if(Number(config.expiresAt)>Date.now()+60000)return config.accessToken;
  if(!config.refreshToken)throw failGmb('Autorização Google expirada. Solicite reconexão à Velo.',409);
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,refresh_token:config.refreshToken,grant_type:'refresh_token'}),signal:AbortSignal.timeout(12000)});
  const data=await r.json();
  if(!r.ok||!data.access_token)throw failGmb('Não foi possível renovar autorização Google.',502);
  return data.access_token;
}
export async function googleBusinessPages(url,key,token){
  const results=[],seen=new Set();let next;
  do{const p=new URL(url);if(next)p.searchParams.set('pageToken',next);
    const r=await fetch(p,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
    const data=await r.json();if(!r.ok)throw failGmb('Não foi possível consultar os estabelecimentos no Google.',502);
    results.push(...(data[key]||[]));next=data.nextPageToken;
    if(next&&seen.has(next))throw failGmb('Paginação Google inválida.',502);if(next)seen.add(next);
  }while(next);return results;
}
export async function listGmbLocations(token){
  const accounts=await googleBusinessPages('https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20','accounts',token);
  const locations=[];
  for(const account of accounts){
    if(!/^accounts\/\d+$/.test(account.name||''))continue;
    const rows=await googleBusinessPages('https://mybusinessbusinessinformation.googleapis.com/v1/'+account.name+'/locations?readMask=name,title,storefrontAddress&pageSize=100','locations',token);
    for(const item of rows){if(!/^locations\/\d+$/.test(item.name||''))continue;
      locations.push({accountId:account.name.split('/')[1],locationId:item.name.split('/')[1],title:item.title||item.name,address:[...(item.storefrontAddress?.addressLines||[]),item.storefrontAddress?.locality,item.storefrontAddress?.administrativeArea].filter(Boolean).join(', ')});
    }
  }return locations;
}
export async function getGmbRecord(db,storeId,role){
  const existing=await readGmbRecord(storeId);
  if(existing)return existing;
  const old=(await db.collection('settings').doc(storeId).get()).data()?.integrations?.google_my_business;
  if(!old?.accessToken)return {active:null,pending:null,legacy:Boolean(old?.locationId)};
  // Never trust an old client-writable location for a merchant. An authorized
  // platform administrator initiates migration; the existing location is verified
  // against Google before preserving it. No credentials are returned to the client.
  if(role!=='superadmin')return {active:null,pending:null,legacy:true};
  const candidate={accessToken:old.accessToken,refreshToken:old.refreshToken||null,expiresAt:(old.connectedAt?.toMillis?.()||0)+Number(old.expiresIn||3600)*1000};
  let locations;
  try{locations=await listGmbLocations(await gmbToken(candidate));}catch{return {active:null,pending:null,legacy:true};}
  const matches=locations.filter(x=>x.locationId===normalizeGmbLocation(old.locationId)&&(!old.accountId||String(old.accountId)===x.accountId));
  const chosen=matches.length===1?matches[0]:null;
  return saveGmbRecord(db,storeId,chosen?{active:{...candidate,locationId:chosen.locationId,accountId:chosen.accountId,locationTitle:chosen.title},pending:null}:{active:null,pending:candidate});
}
export async function requireGmbActive(db,storeId,user,requested){
  const role=await gmbRole(db,user,storeId),record=await getGmbRecord(db,storeId,role);
  if(!record.active?.locationId||!/^\d+$/.test(String(record.active.accountId||'')))throw failGmb('Vínculo Google pendente de validação pela Velo.',409);
  if(requested!==undefined)assertGmbLocation(record.active,requested);
  return record.active;
}
const redirectUri='https://app.velodelivery.com.br/api/google-callback';
const sessionPath=s=>'gmb/session/'+s+'.json';
export async function beginGmbOAuth(db,user,storeId){
  const role=await gmbRole(db,user,storeId);
  const record=role==='superadmin'?(await readGmbRecord(storeId)||{}):await getGmbRecord(db,storeId,role);
  if(role!=='superadmin'&&(record.active||record.pending||record.legacy))throw failGmb('Solicite a reconexão à administração Velo.');
  if(!process.env.GOOGLE_CLIENT_ID||!process.env.GOOGLE_CLIENT_SECRET)throw failGmb('Google OAuth indisponível.',503);
  const state='velo_gmb_'+crypto.randomBytes(32).toString('hex'),verifier=crypto.randomBytes(32).toString('base64url');
  await write(sessionPath(state),{uid:user.uid,storeId,role,verifier,expiresAt:Date.now()+600000},{temporary:true});
  const q=new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,redirect_uri:redirectUri,response_type:'code',scope:'https://www.googleapis.com/auth/business.manage https://www.googleapis.com/auth/analytics.readonly',access_type:'offline',prompt:'consent select_account',state,code_challenge:crypto.createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
  return 'https://accounts.google.com/o/oauth2/v2/auth?'+q;
}
export async function finishGmbOAuth(db,auth,code,state){
  if(typeof state!=='string'||!/^velo_gmb_[a-f0-9]{64}$/.test(state)||typeof code!=='string'||!code)throw failGmb('Autorização Google inválida.',400);
  const session=await read(sessionPath(state));
  if(!session||session.expiresAt<Date.now())throw failGmb('Autorização Google expirada.',400);
  const u=await auth.getUser(session.uid);
  if(u.disabled)throw failGmb('Acesso negado.');
  const user={...(u.customClaims||{}),uid:u.uid,email:u.email,email_verified:u.emailVerified};
  const role=await gmbRole(db,user,session.storeId);
  if(role!==session.role)throw failGmb('Permissão alterada.');
  const record=role==='superadmin'?(await readGmbRecord(session.storeId)||{}):await getGmbRecord(db,session.storeId,role);
  if(role!=='superadmin'&&(record.active||record.pending||record.legacy))throw failGmb('Solicite reconexão à Velo.');
  await write('gmb/used/'+state+'.json',{used:true},{temporary:true});
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:process.env.GOOGLE_CLIENT_ID,client_secret:process.env.GOOGLE_CLIENT_SECRET,redirect_uri:redirectUri,code,code_verifier:session.verifier,grant_type:'authorization_code'}),signal:AbortSignal.timeout(12000)});
  const token=await r.json();if(!r.ok||!token.access_token||!String(token.scope||'').split(' ').includes('https://www.googleapis.com/auth/business.manage'))throw failGmb('Autorização Google não concluída.',400);
  const pending={accessToken:token.access_token,refreshToken:token.refresh_token||null,expiresAt:Date.now()+Number(token.expires_in||3600)*1000};
  // Re-read before applying authorization. An existing active binding remains active
  // until a platform administrator explicitly chooses a new location.
  const latest=await readGmbRecord(session.storeId);
  if(role!=='superadmin'&&(latest?.active||latest?.pending))throw failGmb('Já existe autorização para esta loja.');
  await saveGmbRecord(db,session.storeId,{active:latest?.active||record.active||null,pending},{overwrite:role==='superadmin'});
  return /^[a-z0-9-]+$/.test(session.storeId)?'https://'+session.storeId+'.velodelivery.com.br/admin?google_connected=true':'https://app.velodelivery.com.br/admin?google_connected=true';
}
