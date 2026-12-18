// Manual, read-only smoke check. Do not print personal data or API responses.
import admin from 'firebase-admin';
import {closedReply,enabledFor} from '../server/closedAgent.js';
const id='acailuisa';
const env=process.env;
admin.initializeApp({credential:admin.credential.cert({
  projectId:env.FIREBASE_PROJECT_ID,clientEmail:env.FIREBASE_CLIENT_EMAIL,
  privateKey:env.FIREBASE_PRIVATE_KEY.replace(/\\n/g,'\n').replace(/"/g,'')
})});
try {
  const db=admin.firestore();
  const store=(await db.collection('stores').doc(id).get()).data();
  const wa=(await db.collection('settings').doc(id).get()).data()?.integrations?.whatsapp;
  if(!store || !wa) throw Error('pilot missing');
  const options={wa,store,domain:'https://'+(store.customDomain || id+'.velodelivery.com.br')};
  const first=await closedReply({...options,text:'Que horas abre?'});
  const second=await closedReply({...options,text:'sim',last:{at:Date.now(),intent:first.intent}});
  const ai=await closedReply({...options,text:'Me manda a lista do que vocês têm pra comer por aí?',report:status=>console.log('VELO-CLASSIFIER',status)});
  console.log('VELO-CHECK',JSON.stringify({enabled:enabledFor(id,wa),hours:first.intent,followup:second.intent,link:second.body.includes(options.domain),ai:ai.intent,days:Object.values(store.schedule||{}).filter(s=>s.open).length,bot:!!wa.botEnabled,away:!!wa.autoAwayMessage,cart:!!wa.autoAbandonedCart,nps:!!wa.autoNps,vip:!!wa.autoLoyalty,status:!!wa.autoOrderStatus,owner:!!wa.autoOwnerAlert,journey:!!wa.journeyAutomation?.enabled,lifecycle:!!wa.lifecycleAutomation?.enabled,football:!!wa.footballAutomation?.enabled}));
  if(wa.apiToken && /^\d+$/.test(wa.phoneNumberId)){
    const res=await fetch('https://graph.facebook.com/v25.0/'+wa.phoneNumberId+'?fields=id,quality_rating,code_verification_status',{headers:{Authorization:'Bearer '+wa.apiToken},signal:AbortSignal.timeout(8000)});
    const data=await res.json();
    console.log('VELO-META',JSON.stringify({http:res.status,match:String(data.id)===String(wa.phoneNumberId),quality:data.quality_rating,verification:data.code_verification_status,error:data.error?.code}));
  } else console.log('VELO-META missing');
  const campaigns=await db.collection('whatsapp_campaigns').where('storeId','==',id).select('status','sent','failed').limit(200).get();
  console.log('VELO-CAMPAIGNS',JSON.stringify(campaigns.docs.reduce((r,d)=>{
    const c=d.data();r.sent+=Number(c.sent)||0;r.failed+=Number(c.failed)||0;
    if(c.status==='running')r.running++;return r;
  },{total:campaigns.size,sent:0,failed:0,running:0})));
  const rows=await db.collection('whatsapp_inbound').where('storeId','==',id).select('receivedAt','direction','status','isSystemAlert').limit(1500).get();
  const summary={sample:rows.size,inbound:0,outbound:0,failed:0,lastInbound:0,lastOutbound:0};
  for(const row of rows.docs){
    const m=row.data();if(m.isSystemAlert)continue;
    const ts=m.receivedAt?.toMillis?.()||0;
    if(m.direction==='inbound'){summary.inbound++;summary.lastInbound=Math.max(summary.lastInbound,ts)}
    if(m.direction==='outbound'){summary.outbound++;summary.lastOutbound=Math.max(summary.lastOutbound,ts)}
    if(m.status==='failed')summary.failed++;
  }
  console.log('VELO-HISTORY',JSON.stringify(summary));
} catch { console.log('VELO-CHECK incomplete');process.exitCode=1; }
finally {await admin.app().delete()}
