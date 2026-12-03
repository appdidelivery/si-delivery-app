// Política compartilhada do cadastro autônomo.
const reserved = new Set(['www','app','api','admin','login','cadastro','main-app','default','blog','mail','smtp','ftp','support','suporte','ajuda','status','crm','staging','preview','dev','test','teste','loja-teste','velo','velodelivery','painel','checkout','auth','firebase','google','vercel','csi']);
export function normalizeSlug(name) {
  return String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,48).replace(/-+$/,'');
}
export function validSlug(slug) {
  return typeof slug==='string'&&/^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$/.test(slug)&&!slug.includes('--')&&!reserved.has(slug);
}
export function parseSignup(body) {
  const text=(v,max)=>typeof v==='string'&&v.trim().length<=max?v.trim():'';
  const owner=text(body.owner,100),name=text(body.name,100),slug=text(body.slug,48),email=text(body.email,180).toLowerCase(),phone=text(body.phone,30).replace(/\D/g,'');
  const password=typeof body.password==='string'?body.password:'';
  if(owner.length<3||name.length<3||!validSlug(slug)||!/^\S+@\S+\.\S+$/.test(email)||!/^\d{10,11}$|^55\d{10,11}$/.test(phone)||password.length<10||password.length>128||body.acceptTerms!==true||body.website)throw new Error('Confira os dados, a senha de pelo menos 10 caracteres e os termos.');
  return {owner,name,slug,email,phone,password};
}
export const limits = Object.freeze({ipPerHour:5,phonePerDay:3,globalPerDay:25,pendingHours:48});
