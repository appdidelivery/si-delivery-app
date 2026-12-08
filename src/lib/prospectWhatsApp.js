export const BRASILIA = 'America/Sao_Paulo';
export const WINDOW_START = '15:00';
export const WINDOW_END = '17:00';
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: BRASILIA, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23' });
export function localNow(now = new Date()) {
  const parts = Object.fromEntries(fmt.formatToParts(now).map(x=>[x.type,x.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
function calendarDate(value) {
  const date = new Date(value+'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10)===value ? date : null;
}
export function eligibleSlot(slot) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(slot || '')) return false;
  const [day,time]=slot.split('T'), date=calendarDate(day);
  return Boolean(date && [1,2,3].includes(date.getUTCDay()) && /^\d{2}:[0-5]\d$/.test(time) && time>=WINDOW_START && time<WINDOW_END);
}
export function nextSlot(now=new Date()) {
  const local=localNow(now);
  if(eligibleSlot(local))return local;
  const [day]=local.split('T'), date=calendarDate(day);
  for(let i=0;i<7;i++){
    const slot=date.toISOString().slice(0,10)+'T'+WINDOW_START;
    if(slot>local&&eligibleSlot(slot))return slot;
    date.setUTCDate(date.getUTCDate()+1);
  }
  return '';
}
export function normalizePhone(raw) {
  const value=String(raw??'').trim();
  if(!/^[+\d().\-\s]+$/.test(value))return '';
  let n=value.replace(/\D/g,'');
  if(!value.startsWith('+')&&n.length>=10&&n.length<=11)n='55'+n;
  return /^55[1-9][0-9](?:[2-5]\d{7}|9\d{8})$/.test(n)?n:'';
}
export function whatsappLink(phone, text) {
  const n=normalizePhone(phone), draft=String(text??'').trim();
  return n&&draft&&draft.length<=1200?`https://wa.me/${n}?text=${encodeURIComponent(draft)}`:'';
}
export function offerMessage(name, angle='general'){
  const who=String(name||'equipe').trim().slice(0,120);
  const intro=`Oi, pessoal da ${who}! Aqui é o Diego, da Velo Delivery.`;
  const offer=angle==='conversation'
    ? 'Vi que o site leva os pedidos para o WhatsApp. Posso mostrar como ficaria um link em que o cliente monta o pedido e vocês já recebem tudo organizado?'
    : angle==='marketplace'
    ? 'Posso mostrar como ficaria um link próprio para clientes recorrentes pedirem direto, sem vocês precisarem deixar o iFood?'
    : 'Hoje, como os clientes fazem pedidos fora dos apps? Se fizer sentido, posso mostrar uma demo de um link próprio de pedidos para delivery e retirada.';
  return intro+' '+offer+' Se não quiserem receber novos contatos, é só me avisar.';
}
export function disposition(lead, now=new Date()){
  const plan=lead?.whatsappPlan;
  if(lead?.doNotContact||lead?.contactOptOut||lead?.status!=='extracted'||lead?.manualWhatsappSentAt)return 'blocked';
  if(!plan||normalizePhone(plan.phone)!==normalizePhone(lead.phone)||!whatsappLink(lead.phone,plan.message)||!eligibleSlot(plan.scheduledFor))return 'unprepared';
  if(!plan.consent?.at||!plan.consent?.source)return 'no-consent';
  const local=localNow(now);
  return local>=plan.scheduledFor&&eligibleSlot(local)?'ready':'scheduled';
}
