// Authorize only the protected staging host for Firebase Auth action links.
import {cert} from 'firebase-admin/app';
const env=process.env;
const target='velo-homologacao',host='velo-cadastro-homologacao-velo-delivery.vercel.app';
const email='firebase-adminsdk-fbsvc@velo-homologacao.iam.gserviceaccount.com';
if(env.VERCEL_ENV!=='preview'||env.FIREBASE_PROJECT_ID!==target||env.FIREBASE_CLIENT_EMAIL!==email||
   env.VELO_SIGNUP_STAGING_PROJECT_ID!==target||env.VELO_SIGNUP_ORIGIN!=='https://'+host||
   !env.FIREBASE_PRIVATE_KEY)throw Error('STAGING_GUARD_REJECTED');
const credential=cert({projectId:target,clientEmail:email,privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n')});
const {access_token}=await credential.getAccessToken();
const url='https://identitytoolkit.googleapis.com/admin/v2/projects/'+target+'/config';
const headers={Authorization:'Bearer '+access_token,'Content-Type':'application/json'};
async function read(){const r=await fetch(url,{headers,signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('AUTH_CONFIG_READ_'+r.status);return r.json()}
const cfg=await read();
if(cfg.name&&!['projects/'+target+'/config','projects/445353925218/config'].includes(cfg.name))throw Error('AUTH_CONFIG_UNEXPECTED');
if(cfg.authorizedDomains!==undefined&&!Array.isArray(cfg.authorizedDomains))throw Error('AUTH_CONFIG_DOMAINS_UNEXPECTED');
const domains=cfg.authorizedDomains||[];
if(!domains.includes(host)){
 const r=await fetch(url+'?updateMask=authorizedDomains',{method:'PATCH',headers,body:JSON.stringify({name:'projects/'+target+'/config',authorizedDomains:[...domains,host]}),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('AUTH_CONFIG_UPDATE_'+r.status);
}
const current=await read();
if(!current.authorizedDomains?.includes(host))throw Error('AUTH_DOMAIN_READBACK_FAILED');
console.log('VELO_AUTH: staging domain authorized and verified');
