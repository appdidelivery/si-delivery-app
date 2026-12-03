import {QUEUE_LIMIT,buildIndex,dedupKey,isDuplicate,pilotTerm,phoneVariants,qualifyPlaces} from './veloSdrDiscovery.js';
import {localNow} from './prospectWhatsApp.js';

export async function runVeloSdr({db,now=new Date(),search,inspect=async()=>null,timestamp=()=>new Date()}){
 const day=localNow(now).slice(0,10), weekday=new Date(day+'T00:00:00Z').getUTCDay();
 if(![1,2,3,4,5].includes(weekday))return {skipped:'non_business_day',saved:0,outbound:0};
 const leads=db.collection('leads_prospeccao');
 const ledger=db.collection('velo_sdr_discovery_runs').doc(day);
 const term=pilotTerm(now);
 const maxScan=4000;
 const stamp=timestamp();
 // Claim a weekday exactly once before any metered or external call, including retries.
 try{await ledger.create({state:'claimed',date:day,term,startedAt:stamp,outbound:0})}
 catch(e){if([6,'6','already-exists'].includes(e?.code))return {date:day,skipped:'already_claimed',saved:0,outbound:0};throw e}
 let saved=0;
 try{
  const snapshot=await leads.select('phone','name','address','placeId').limit(maxScan+1).get();
  if(snapshot.size>maxScan)throw Error('dedup_scan_limit');
  const previous=snapshot.docs.map(d=>d.data());
  const index=buildIndex(previous);
  const found=await search(term);
  const drafts=await qualifyPlaces(found,previous,{inspect,now});
  const verified=[];
  for(const item of drafts.slice(0,QUEUE_LIMIT)){
   if(isDuplicate(index,item))continue;
   const ref=leads.doc('manual-'+item.phone);
   const added=await db.runTransaction(async tx=>{
    const [sameRef,byPhone]=await Promise.all([tx.get(ref),tx.get(leads.where('phone','in',phoneVariants(item.phone)).limit(1))]);
    if(sameRef.exists||!byPhone.empty)return false;
    if(item.placeId){
      const byPlace=await tx.get(leads.where('placeId','==',item.placeId).limit(1));
      if(!byPlace.empty)return false;
    }
    tx.create(ref,{...item,createdAt:timestamp(),updatedAt:timestamp(),sdrRunDate:day});
    return true;
   });
   if(!added)continue;
   saved++;
   index.phones.add(item.phone);if(item.placeId)index.places.add(item.placeId);
   const key=dedupKey(item);if(key)index.keys.add(key);
   verified.push(ref);
  }
  let confirmed=0;
  for(const ref of verified){
   const result=await ref.get(), row=result.data();
   if(row?.sdrRunDate===day&&row?.source==='velo-sdr-discovery'&&row?.status==='extracted'&&row?.wppCloudStatus==='manual_only'&&row?.whatsappPlan?.consent===null)confirmed++;
  }
  if(confirmed!==saved)throw Error('draft_readback_mismatch');
  const report={date:day,state:'completed',term,discovered:found.length,qualified:drafts.length,saved,confirmed,outbound:0};
  await ledger.update({...report,finishedAt:timestamp()});
  return report;
 }catch(error){
  const e=String(error?.message||'');
  const reason=/^(?:discovery_http_\d{3}|unexpected_discovery_output|dedup_scan_limit|draft_readback_mismatch)$/.test(e)?e:'discovery_or_storage_failed';
  await ledger.update({state:'failed',reason,saved,outbound:0,finishedAt:timestamp()}).catch(()=>{});
  return {date:day,state:'failed',reason,saved,outbound:0};
 }
}
