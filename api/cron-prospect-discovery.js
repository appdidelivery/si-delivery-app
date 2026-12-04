import admin from 'firebase-admin';
import {timingSafeEqual} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {BlockList,isIPv4} from 'node:net';
import {request} from 'node:https';
import {APIFY_ENDPOINT,DISCOVERY_LIMIT,safeHttps,inspectHomepage} from '../src/lib/veloSdrDiscovery.js';
import {runVeloSdr} from '../src/lib/veloSdrRun.js';

const excluded=new BlockList();
for(const [net,prefix] of [['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]])excluded.addSubnet(net,prefix,'ipv4');

function allowed(req,secret){
 const value=req.headers.authorization;
 if(typeof value!=='string'||value.length>2048)return false;
 const a=Buffer.from(value),b=Buffer.from('Bearer '+secret);
 return a.length===b.length&&timingSafeEqual(a,b);
}
export async function inspectPublicHome(raw,name){
 const site=safeHttps(raw);
 if(!site||site.pathname!=='/'||site.search||site.hash||/\.(?:local|internal|localhost|test|invalid|example|lan|onion)$/.test(site.hostname))return null;
 const signal=AbortSignal.timeout(3800);
 try{
  let dnsAbort;
  const abort=new Promise((_,reject)=>{dnsAbort=()=>reject(new Error('dns_timeout'));signal.addEventListener('abort',dnsAbort,{once:true})});
  let answers;
  try{answers=await Promise.race([lookup(site.hostname,{family:4,all:true,verbatim:true}),abort])}finally{signal.removeEventListener('abort',dnsAbort)}
  if(!answers.length||answers.some(a=>!isIPv4(a.address)||excluded.check(a.address,'ipv4')))return null;
  const pinned=answers[0].address;
  const html=await new Promise((resolve,reject)=>{
   const req=request(site,{
    method:'GET',signal,agent:false,family:4,autoSelectFamily:false,
    lookup:(_h, opts, callback)=>opts?.all?callback(null,[{address:pinned,family:4}]):callback(null,pinned,4),
    headers:{Accept:'text/html,application/xhtml+xml','Accept-Encoding':'identity','User-Agent':'VeloDelivery public homepage check/1.0'}
   },res=>{
    // No redirects, challenge attempts, JavaScript or user-supplied headers.
    if(res.statusCode!==200||!/^text\/html|^application\/xhtml\+xml/i.test(res.headers['content-type']||'')||!['','identity'].includes(String(res.headers['content-encoding']||''))){
     res.destroy(); resolve(null); return;
    }
    let bytes=0;const out=[];
    res.on('data',chunk=>{bytes+=chunk.length;if(bytes>256000){res.destroy();resolve(null)}else out.push(chunk)});
    res.on('error',reject);
    res.on('end',()=>resolve(Buffer.concat(out).toString('utf8')));
   });
   req.on('error',reject);req.end();
  });
  return inspectHomepage(html,site.href,name);
 }catch{return null}
}
async function discover(term, token){
 const result=await fetch(APIFY_ENDPOINT,{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(45000),
  headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
  body:JSON.stringify({searchStringsArray:[term],maxCrawledPlacesPerSearch:DISCOVERY_LIMIT,language:'pt-BR',countryCode:'br',skipClosedPlaces:true,maxReviews:0,maxImages:0,maximumLeadsEnrichmentRecords:0,scrapeContacts:false,scrapeSocialMediaProfiles:{},scrapePlaceDetailPage:false})
 });
 if(!result.ok)throw Error('discovery_http_'+result.status);
 const data=await result.json();
 if(!Array.isArray(data)||data.length>DISCOVERY_LIMIT)throw Error('unexpected_discovery_output');
 return data;
}
function bootstrap(){
 if(!admin.apps.length){
  const {FIREBASE_PROJECT_ID:projectId,FIREBASE_CLIENT_EMAIL:clientEmail,FIREBASE_PRIVATE_KEY:key}=process.env;
  if(!projectId||!clientEmail||!key)throw Error('firebase_config_missing');
  admin.initializeApp({credential:admin.credential.cert({projectId,clientEmail,privateKey:key.replace(/\\n/g,'\n').replace(/"/g,'')})});
 }
 return admin.firestore();
}
export default async function handler(req,res){
 const secret=process.env.CRON_SECRET;
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){res.setHeader('Allow','GET');return res.status(405).json({error:'method_not_allowed'})}
 if(!secret)return res.status(503).json({error:'cron_not_configured'});
 if(!allowed(req,secret))return res.status(401).json({error:'unauthorized'});
 if(process.env.VERCEL_ENV!=='production')return res.status(200).json({skipped:'preview_no_write',outbound:0});
 if(process.env.VELO_SDR_DISCOVERY_DISABLED==='1')return res.status(200).json({skipped:'paused',outbound:0});
 if(!process.env.APIFY_API_TOKEN)return res.status(503).json({error:'discovery_not_configured'});
 try{
  const result=await runVeloSdr({db:bootstrap(),search:term=>discover(term,process.env.APIFY_API_TOKEN),inspect:inspectPublicHome,timestamp:()=>admin.firestore.FieldValue.serverTimestamp()});
  console.info('[velo-sdr-discovery]',JSON.stringify(result));
  return res.status(result.state==='failed'?502:200).json(result);
 }catch{
  console.error('[velo-sdr-discovery] unhandled');
  return res.status(500).json({error:'discovery_failed',outbound:0});
 }
}
