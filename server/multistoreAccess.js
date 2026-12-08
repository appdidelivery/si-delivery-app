const inactiveStatuses=new Set(['inactive','inativo','disabled','bloqueado','blocked','revoked','revogado','removed','removido','pending','pendente']);
const permissionKeys=['orders','products','customers','store_settings','integrations','marketing','finance','team'];
export const normalizeEmail=value=>String(value||'').trim().toLowerCase();
export function isActiveTeamMember(member){
  return Boolean(member && member.active!==false && member.disabled!==true && member.revoked!==true && !inactiveStatuses.has(String(member.status||'').trim().toLowerCase()));
}
export function teamGrant(member,claims,storeId){
  if(!member||member.storeId!==storeId||!claims?.uid)return false;
  const boundUid=member.uid||member.userUid||member.authUid;
  const identity=boundUid?boundUid===claims.uid:(claims.email_verified===true&&Boolean(normalizeEmail(claims.email))&&normalizeEmail(member.email)===normalizeEmail(claims.email));
  return Boolean(identity&&isActiveTeamMember(member)&&permissionKeys.some(key=>member.permissions?.[key]===true));
}
export async function hasTeamStoreAccess(db,claims,storeId){
  if(!claims?.uid)return false;
  // Existing team records are keyed by store; the email comparison is normalized for legacy entries.
  const snap=await db.collection('team').where('storeId','==',storeId).get();
  const records=snap.docs.map(doc=>doc.data());
  const email=normalizeEmail(claims.email);
  const related=records.filter(m=>(m.uid||m.userUid||m.authUid)===claims.uid||(email&&normalizeEmail(m.email)===email));
  // Ambiguous duplicate records fail closed when they contain a revocation.
  if(related.some(m=>!isActiveTeamMember(m)))return false;
  return related.some(m=>teamGrant(m,claims,storeId));
}
export async function canRedeemAccess({source,target,claims,groupStores,permitted}){
  if(!source||!target||source===target||!claims?.uid||!groupStores(source).includes(target))return false;
  const [from,to]=await Promise.all([permitted(claims.uid,claims,source),permitted(claims.uid,claims,target)]);
  return from&&to;
}

const APPROVED_GROUP=['lovepicados','xisdale'];
// One explicitly approved existing account only. Never trust an email supplied in the request body.
export async function bindApprovedMultistoreAccount({db,auth,claims,storeId,approval,now=Date.now()}){
  if(!APPROVED_GROUP.includes(storeId)||!claims?.uid||!approval)return false;
  let config;try{config=JSON.parse(approval);}catch{return false;}
  const email=normalizeEmail(config.email);
  const cutoff=Date.parse(config.existingBefore);
  const expiry=Date.parse(config.expiresAt);
  if(!email||normalizeEmail(claims.email)!==email||!Number.isFinite(cutoff)||!Number.isFinite(expiry)||now>expiry)return false;
  const account=await auth.getUserByEmail(email);
  const created=Date.parse(account.metadata?.creationTime);
  if(account.disabled||account.uid!==claims.uid||normalizeEmail(account.email)!==email||!Number.isFinite(created)||created>cutoff)return false;
  // A server-authenticated UID is the only identity bound. Existing permissions remain unchanged.
  const marker=db.collection('multistore_uid_approvals').doc('love-xis-existing-account-20261208');
  return db.runTransaction(async tx=>{
    const prior=await tx.get(marker);
    if(prior.exists)return prior.data()?.uid===account.uid;
    const queries=APPROVED_GROUP.map(id=>db.collection('team').where('storeId','==',id));
    const snapshots=await Promise.all(queries.map(query=>tx.get(query)));
    const stores=await Promise.all(APPROVED_GROUP.map(id=>tx.get(db.collection('stores').doc(id))));
    if(stores.some(s=>!s.exists))return false;
    const targets=[];
    for(let i=0;i<snapshots.length;i++){
      const records=snapshots[i].docs.filter(doc=>normalizeEmail(doc.data().email)===email);
      if(records.length!==1)return false;
      const record=records[0],m=record.data();
      if(!isActiveTeamMember(m)||!permissionKeys.some(k=>m.permissions?.[k]===true))return false;
      if([m.uid,m.userUid,m.authUid].some(uid=>uid&&uid!==account.uid))return false;
      targets.push(record.ref);
    }
    for(const target of targets)tx.update(target,{authUid:account.uid});
    tx.create(marker,{uid:account.uid,stores:APPROVED_GROUP,approvedAtMs:now});
    return true;
  });
}
