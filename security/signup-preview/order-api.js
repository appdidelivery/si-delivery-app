import {initializeApp,cert,getApps} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {pilotOrder} from '../server/orderPilot.js';
const projectId='velo-homologacao';
const clientEmail='firebase-adminsdk-fbsvc@velo-homologacao.iam.gserviceaccount.com';
const host='velo-cadastro-homologacao-velo-delivery.vercel.app';
const origin='https://'+host;
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store, private');
 res.setHeader('X-Content-Type-Options','nosniff');
 if(req.method!=='POST')return res.status(405).end();
 const env=process.env;
 if(env.VERCEL_ENV!=='preview'||env.FIREBASE_PROJECT_ID!==projectId||env.FIREBASE_CLIENT_EMAIL!==clientEmail||env.VELO_SIGNUP_STAGING_PROJECT_ID!==projectId||env.VITE_VELO_STAGING_FIREBASE_PROJECT_ID!==projectId||env.VITE_VELO_STAGING_FIREBASE!=='true'||env.VELO_SIGNUP_ORIGIN!==origin||!env.FIREBASE_PRIVATE_KEY||env.FIRESTORE_EMULATOR_HOST||env.FIREBASE_AUTH_EMULATOR_HOST)return res.status(503).json({error:'Ambiente de teste indisponível.'});
 if(req.headers.host!==host||req.headers.origin!==origin)return res.status(403).json({error:'Origem não autorizada.'});
 const token=String(req.headers.authorization||'').match(/^Bearer (.+)$/)?.[1];
 if(!token)return res.status(401).json({error:'Entre no painel.'});
 if(!req.body||typeof req.body!=='object'||Array.isArray(req.body)||JSON.stringify(req.body).length>4096)return res.status(400).json({error:'Dados inválidos.'});
 try{
  const app=getApps().find(a=>a.name==='velo-order-pilot')||initializeApp({projectId,credential:cert({projectId,clientEmail,privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n').replace(/"/g,'')})},'velo-order-pilot');
  let user;try{user=await getAuth(app).verifyIdToken(token,true)}catch{return res.status(401).json({error:'Sessão inválida.'})}
  const result=await pilotOrder(getFirestore(app),user,req.body);
  return res.status(200).json(result);
 }catch(e){console.error('VELO_ORDER_PILOT',e.status||e.code||'internal');return res.status(e.status||500).json({error:e.status?e.message:'Não foi possível concluir o teste.'});}
}
