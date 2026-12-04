import admin from 'firebase-admin';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { parseSignup, limits } from '../src/lib/storeSignupPolicy.js';
import { signupConfig } from '../server/signupConfig.js';

function fail(status,message){throw Object.assign(new Error(message),{status});}
function services(){
  if(!admin.apps.length)admin.initializeApp({credential:admin.credential.cert({projectId:process.env.FIREBASE_PROJECT_ID,clientEmail:process.env.FIREBASE_CLIENT_EMAIL,privateKey:process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g,'\n').replace(/"/g,'')})});
  return {db:admin.firestore(),auth:admin.auth()};
}
function requestIp(req){
  // Vercel-managed forwarded header; no fallback to client-supplied arbitrary identifiers.
  const value=String(req.headers['x-vercel-forwarded-for']||'').split(',')[0].trim();
  if(!isIP(value))fail(503,'Verificação de rede indisponível.');
  return value;
}
const hash=value=>createHmac('sha256',process.env.VELO_SIGNUP_RATE_SECRET).update(value).digest('hex');
async function verifyCaptcha(token,ip,hostname,captchaFetch=fetch){
  if(typeof token!=='string'||!token||token.length>2048)fail(400,'Conclua a verificação de segurança.');
  const response=await captchaFetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:process.env.VELO_SIGNUP_TURNSTILE_SECRET,response:token,remoteip:ip}),signal:AbortSignal.timeout(8000)});
  const data=await response.json();
  if(!response.ok||data.success!==true||data.hostname!==hostname||data.action!=='velo_signup')fail(403,'Verificação de segurança inválida. Tente novamente.');
}
async function quota(db,ip,phone){
  const now=Date.now(),hour=Math.floor(now/3600000),day=Math.floor(now/86400000);
  const buckets=[['ip:'+hash(ip)+':'+hour,limits.ipPerHour],['phone:'+hash(phone.replace(/^55(?=\d{10,11}$)/,''))+':'+day,limits.phonePerDay],['global:'+day,limits.globalPerDay]];
  await db.runTransaction(async tx=>{
    const refs=buckets.map(([id])=>db.collection('velo_signup_limits').doc(id));
    const snaps=await Promise.all(refs.map(ref=>tx.get(ref)));
    if(snaps.some((s,i)=>Number(s.data()?.count||0)>=buckets[i][1]))fail(429,'Limite de cadastros atingido. Tente mais tarde.');
    refs.forEach((ref,i)=>tx.set(ref,{count:Number(snaps[i].data()?.count||0)+1,expireAt:admin.firestore.Timestamp.fromMillis(now+2*86400000)}));
  });
}
// Dependency injection is internal only; deployed handler always uses real Firebase and Turnstile.
export function createOnboardingHandler({getServices=services,captchaFetch=fetch}={}) {
return async function handler(req,res){
  res.setHeader('Cache-Control','no-store, private');
  res.setHeader('X-Content-Type-Options','nosniff');
  const cfg=signupConfig(process.env,req.headers.host);
  if(req.method==='GET')return res.status(200).json({enabled:!!cfg,siteKey:cfg?.siteKey||null});
  if(req.method!=='POST')return res.status(405).end();
  try{
    if(!cfg)fail(503,'Cadastro automático ainda não disponível. Fale com nossa equipe.');
    if(req.headers.origin!==cfg.origin)fail(403,'Origem não autorizada.');
    const body=req.body;
    if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>8192)fail(400,'Dados inválidos.');
    if(body.action==='begin'){
      let input;try{input=parseSignup(body)}catch(error){fail(400,error.message)}
      const ip=requestIp(req);
      await verifyCaptcha(body.captcha,ip,cfg.hostname,captchaFetch);
      const {db,auth}=getServices();
      await quota(db,ip,input.phone);
      const [byId,bySlug]=await Promise.all([db.collection('stores').doc(input.slug).get(),db.collection('stores').where('slug','==',input.slug).limit(1).get()]);
      if(byId.exists||!bySlug.empty)fail(409,'Endereço indisponível. Escolha outro.');
      let user;
      try { user=await auth.createUser({email:input.email,password:input.password,displayName:input.owner,emailVerified:false}); }
      catch(e){if(e.code==='auth/email-already-exists')fail(409,'Não foi possível criar esta conta. Se já possui cadastro, entre ou recupere a senha.');throw e;}
      try{
        await db.collection('velo_signup_intents').doc(user.uid).create({owner:input.owner,name:input.name,slug:input.slug,email:input.email,phone:input.phone,createdAt:admin.firestore.FieldValue.serverTimestamp(),expiresAtMs:Date.now()+limits.pendingHours*3600000,state:'pending',termsAcceptedAt:admin.firestore.FieldValue.serverTimestamp()});
      }catch(e){await auth.deleteUser(user.uid).catch(()=>{});throw e;}
      return res.status(201).json({ok:true});
    }
    if(body.action==='complete'){
      const token=String(req.headers.authorization||'').match(/^Bearer (.+)$/)?.[1];
      if(!token)fail(401,'Entre com sua conta.');
      const {db,auth}=getServices();
      let claims;try{claims=await auth.verifyIdToken(token,true)}catch{fail(401,'Sessão inválida.')}
      if(claims.email_verified!==true)fail(403,'Confirme seu e-mail antes de criar a loja.');
      const user=await auth.getUser(claims.uid);
      if(!user.emailVerified||user.disabled)fail(403,'Confirme seu e-mail.');
      const intentRef=db.collection('velo_signup_intents').doc(user.uid),profileRef=db.collection('users').doc(user.uid);
      const result=await db.runTransaction(async tx=>{
        const [intentSnap,profile]=await Promise.all([tx.get(intentRef),tx.get(profileRef)]);
        const intent=intentSnap.data();
        if(!intent||intent.email!==String(user.email||'').toLowerCase())fail(403,'Cadastro não autorizado.');
        const storeRef=db.collection('stores').doc(intent.slug),accessRef=db.collection('velo_access').doc(user.uid).collection('stores').doc(intent.slug);
        const publicRef=db.collection('public_stores').doc(intent.slug);
        const [storeSnap,accessSnap,publicSnap]=await Promise.all([tx.get(storeRef),tx.get(accessRef),tx.get(publicRef)]);
        if(intent.state==='complete'&&storeSnap.exists&&storeSnap.data().ownerUid===user.uid&&profile.data()?.storeId===intent.slug&&accessSnap.exists&&accessSnap.data().active===true&&accessSnap.data().role==='owner')return {slug:intent.slug};
        if(intent.state!=='pending'||Date.now()>intent.expiresAtMs)fail(410,'Cadastro expirado. Procure o suporte.');
        if(profile.exists||accessSnap.exists)fail(409,'Conta já vinculada. Procure o suporte.');
        const alias=await tx.get(db.collection('stores').where('slug','==',intent.slug).limit(1));
        if(storeSnap.exists||publicSnap.exists||!alias.empty)fail(409,'Endereço não está mais disponível. Procure o suporte.');
        const now=admin.firestore.FieldValue.serverTimestamp();
        tx.create(storeRef,{slug:intent.slug,name:intent.name,ownerUid:user.uid,ownerEmail:intent.email,ownerPhone:intent.phone,active:true,isOpen:false,plan:'start',billingStatus:'teste',billingCycle:'mensal',createdAt:now,updatedAt:now,trialEndsAt:admin.firestore.Timestamp.fromMillis(Date.now()+30*86400000),signupSource:'self_service',schedule:{},faturasHistorico:[]});
        tx.create(publicRef,{name:intent.name,slug:intent.slug,isOpen:false,createdAt:now});
        tx.create(db.collection('settings').doc(intent.slug),{storeId:intent.slug,promoActive:false,promoBannerUrls:[]});
        tx.create(profileRef,{email:intent.email,name:intent.owner,phone:intent.phone,role:'owner',storeId:intent.slug,signupSource:'self_service',createdAt:now,updatedAt:now});
        tx.create(accessRef,{role:'owner',active:true,createdAt:now,source:'verified_self_signup'});
        tx.update(intentRef,{state:'complete',completedAt:now});
        return {slug:intent.slug};
      });
      return res.status(200).json({ok:true,slug:result.slug,publicUrl:process.env.VERCEL_ENV==='preview'?cfg.origin+'/loja/'+result.slug:'https://'+result.slug+'.velodelivery.com.br',panelUrl:'/admin'});
    }
    fail(400,'Operação desconhecida.');
  }catch(error){console.error('[self-signup]',error.status||error.code||'internal');return res.status(error.status||500).json({error:error.status?error.message:'Não foi possível concluir. Tente novamente.'});}
}

}
export default createOnboardingHandler();
