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
