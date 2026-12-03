// Canonical server authorization. Never trust mutable legacy profile/team fields.
const allowedPermissions=new Set(['catalog','orders','customers','finance','team','marketing','analytics','store_settings','integrations']);
export function hasCanonicalPermission(member,permission=null) {
  if(!member||member.active!==true||!['owner','operator'].includes(member.role))return false;
  if(permission!==null&&!allowedPermissions.has(permission))return false;
  return member.role==='owner'||permission===null||member.permissions?.[permission]===true;
}
function deny(statusCode,message){throw Object.assign(new Error(message),{statusCode});}
export async function assertCanonicalStoreAccess(db,user,storeId,permission=null) {
  if(!user||typeof user.uid!=='string'||!user.uid||user.email_verified!==true)deny(401,'Sessão verificada necessária.');
  if(typeof storeId!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(storeId))deny(400,'Identificador de loja inválido.');
  if(permission!==null&&!allowedPermissions.has(permission))deny(403,'Permissão inválida.');
  if(user.admin===true||user.superAdmin===true)return;
  const snap=await db.collection('velo_access').doc(user.uid).collection('stores').doc(storeId).get();
  if(!snap.exists||!hasCanonicalPermission(snap.data(),permission))deny(403,'Usuário sem permissão para esta loja.');
}
