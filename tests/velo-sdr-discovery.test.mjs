import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs/promises';
import {qualifyPlaces,pilotTerm,inspectHomepage,buildIndex,isDuplicate,SDR_SOURCE,APIFY_ENDPOINT,safeHttps} from '../src/lib/veloSdrDiscovery.js';
import {runVeloSdr} from '../src/lib/veloSdrRun.js';
const now=new Date('2026-12-04T15:05:00Z');
const make=(i,opts={})=>({
 title:'Pizzaria Bela Nuvem '+i,categoryName:'Pizzaria',phone:'(48) 99655-'+String(1200+i),
 city:'São José',state:'Santa Catarina',address:'Bairro Centro, São José - SC',placeId:'ChIJ_TESTE_VELO_'+i,
 url:'https://www.google.com/maps/place/Pizzaria',delivery:true,...opts,
});
const flags=(extra={})=>({existingOrder:false,whatsapp:null,marketplace:null,ambiguous:false,...extra});

test('ROTINA: weekday schedule, authorization, source cap and outbound isolation', async()=>{
 const v=JSON.parse(await fs.readFile(new URL('../vercel.json',import.meta.url),'utf8'));
 assert.equal(v.git.deploymentEnabled,false);
 assert.equal(v.crons.find(x=>x.path==='/api/cron-prospect-discovery').schedule,'5 15 * * 1-5');
 const specific=v.rewrites.findIndex(x=>x.source==='/api/cron-prospect-discovery');
 assert.ok(specific>=0&&specific<v.rewrites.findIndex(x=>x.source==='/api/(.*)'));
 const api=await fs.readFile(new URL('../api/cron-prospect-discovery.js',import.meta.url),'utf8');
 assert.match(api,/req\.method!=='GET'/);
 assert.match(api,/if\(!allowed\(req,secret\)\)/);
 assert.match(api,/VERCEL_ENV!=='production'/);
 assert.match(api,/VELO_SDR_DISCOVERY_DISABLED/);
 const job=await fs.readFile(new URL('../src/lib/veloSdrRun.js',import.meta.url),'utf8');
 assert.match(job,/await ledger\.create/);
 assert.match(job,/tx\.create\(ref/);
 assert.match(job,/consent===null/);
 assert.doesNotMatch(api+job,/whatsapp-send|graph\.facebook|sendFirstContact|whatsapp_inbound|pending_trigger|smtp/i);
 assert.equal(new URL(APIFY_ENDPOINT).hostname,'api.apify.com');
 assert.equal(new URL(APIFY_ENDPOINT).searchParams.get('maxTotalChargeUsd'),'0.15');
 assert.match(pilotTerm(now),/São José/);
});

test('qualified drafts require evidence, canonical commercial phone, city and no existing own ordering',async()=>{
 const input=[
  make(1,{orderUrl:'https://www.ifood.com.br/delivery/example'}),
  make(2,{website:'https://belanuvem.com.br',orderUrl:'https://belanuvem.com.br/cardapio'}),
  make(3,{website:'https://belanuvem.com.br'}),
  make(4,{website:'https://ferrugem.com.br',delivery:false}),
  make(5,{city:'Palhoça',address:'Palhoça - SC',orderUrl:'https://wa.me/5548999999999'}),
  make(6,{phone:'0000',orderUrl:'https://wa.me/5548999999999'}),
  make(7,{permanentlyClosed:true,orderUrl:'https://www.ifood.com.br/delivery/example'}),
  make(8,{website:'https://www.anota.ai/store/exemplo'}),
  make(9,{website:'https://example.com.br',delivery:true}),
  make(10,{website:'https://voltoufora.com.br',delivery:true}),
 ];
 const rows=await qualifyPlaces(input,[],{now,inspect:async(site)=>site.includes('example')?flags({existingOrder:true}):site.includes('voltoufora')?null:flags()});
 assert.deepEqual(rows.map(r=>r.name),['Pizzaria Bela Nuvem 1','Pizzaria Bela Nuvem 3']);
 assert.equal(rows[0].sdrEvidence.angle,'marketplace');
 assert.equal(rows[1].sdrEvidence.angle,'site');
 assert.match(rows[1].sdrEvidence.note,/não encontrei.*validar/);
 assert.match(rows[1].whatsappPlan.message,/vocês já têm/);
 for(const r of rows){
  assert.equal(r.source,SDR_SOURCE); assert.equal(r.status,'extracted');assert.equal(r.wppCloudStatus,'manual_only');assert.equal(r.whatsappPlan.consent,null);
  assert.match(r.whatsappPlan.scheduledFor,/2026-12-07T15:/);
 }
});

test('caps, archived blocks and Brazil-phone dedup apply across all stages',async()=>{
 const input=Array.from({length:15},(_,i)=>make(i,{orderUrl:'https://wa.me/5548999999999'}));
 const existing=[{phone:'+55 (48) 99655-1200',status:'discarded',contactOptOut:true},{name:input[1].title,address:input[1].address,status:'contacted'},{placeId:input[2].placeId}];
 assert.ok(isDuplicate(buildIndex(existing),{phone:'5548996551200'}));
 const rows=await qualifyPlaces(input,existing,{now,inspect:async()=>flags()});
 assert.equal(rows.length,5);
 for(const row of rows)assert.ok(![0,1,2].some(i=>row.name===input[i].title));
 assert.equal(new Set(rows.map(x=>x.whatsappPlan.scheduledFor)).size,5);
});

test('homepage inspection uses concrete links and rejects uncertainty',()=>{
 const home='https://belanuvem.com.br/';
 const stub=(links)=>'<html><head><title>Pizzaria Bela Nuvem</title></head><body><h1>Bela Nuvem</h1>'+('<p>Assamos nossas massas no forno.</p>'.repeat(40))+
 '<nav><a href="/">Início</a><a href="/sobre">Sobre</a><a href="/contato">Contato</a></nav>'+links+'</body></html>';
 const result=inspectHomepage(stub('<a href="https://wa.me/5548999999999">Faça seu pedido</a>'),home,'Pizzaria Bela Nuvem');
 assert.equal(result.whatsapp,'https://wa.me/5548999999999');
 assert.equal(inspectHomepage(stub('<a href="/cardapio">Cardápio</a>'),home,'Pizzaria Bela Nuvem').existingOrder,true);
 assert.equal(inspectHomepage(stub('<a href="#menu">Cardápio digital</a>'),home,'Pizzaria Bela Nuvem').ambiguous,true);
 const clear=inspectHomepage(stub('<p>Fazemos delivery na região.</p>'),home,'Pizzaria Bela Nuvem');
 assert.equal(clear.hasDelivery,true); assert.equal(clear.ambiguous,false);
 assert.equal(inspectHomepage(stub('<a href="/horario">Horários</a>'),home,'Outro Restaurante Bauru'),null);
 assert.equal(inspectHomepage(stub('Verify you are human'),home,'Pizzaria Bela Nuvem'),null);
 assert.equal(safeHttps('https://127.0.0.1'),null);
 assert.equal(safeHttps('https://user@example.com.br/'),null);
});

function fakeFirestore(seed={}) {
 const records=new Map(Object.entries(seed));
 const snapshot=path=>({exists:records.has(path),data:()=>records.get(path),ref:{path}});
 const docs=(prefix)=>[...records.keys()].filter(k=>k.startsWith(prefix+'/')).map(snapshot);
 function collection(prefix){
  const query=(entries)=>({limit:(n)=>({get:async()=>{const d=entries().slice(0,n);return {docs:d,size:d.length,empty:!d.length}}})});
  return {
   select:()=>query(()=>docs(prefix)),
   where:(key,op,value)=>query(()=>docs(prefix).filter(d=>op==='in'?value.includes(d.data()[key]):d.data()[key]===value)),
   doc:(id)=>{const path=prefix+'/'+id;return {path,get:async()=>snapshot(path),create:async d=>{if(records.has(path)){const e=Error('already exists');e.code=6;throw e}records.set(path,d)},update:async d=>records.set(path,{...records.get(path),...d})}},
  };
 }
 return {records,collection,runTransaction:async fn=>{
  const writes=[];
  const out=await fn({get:q=>q.get(),create:(ref,value)=>writes.push([ref.path,value])});
  for(const [key,value] of writes){if(records.has(key))throw Error('must not overwrite');records.set(key,value)}
  return out;
 }};
}
test('one full run writes and rereads drafts only; reruns skip discovery',async()=>{
 const p=make(4,{orderUrl:'https://www.ifood.com.br/delivery/a'});
 const historic={name:'Contato já recusado',phone:'+55 (48) 99655-1201',status:'discarded',contactOptOut:true};
 const db=fakeFirestore({'leads_prospeccao/old':historic});
 let searches=0;const search=async()=>{searches++;return [make(1,{orderUrl:'https://www.ifood.com.br/delivery/a'}),p]};
 const results=await runVeloSdr({db,now,search});
 assert.equal(results.confirmed,1);assert.equal(results.saved,1);assert.equal(results.outbound,0);
 const row=db.records.get('leads_prospeccao/manual-5548996551204');
 assert.equal(row.whatsappPlan.consent,null);
 assert.equal(row.wppCloudStatus,'manual_only');
 assert.deepEqual(db.records.get('leads_prospeccao/old'),historic);
 assert.equal((await runVeloSdr({db,now,search})).skipped,'already_claimed');
 assert.equal((await runVeloSdr({db,now:new Date('2026-12-05T15:05:00Z'),search})).skipped,'non_business_day');
 assert.equal(searches,1);assert.equal(db.records.get('velo_sdr_discovery_runs/2026-12-04').confirmed,1);
});
