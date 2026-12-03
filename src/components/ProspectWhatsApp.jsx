import React, {useState} from 'react';
import { CalendarClock, ExternalLink, Phone, X } from 'lucide-react';
import { disposition, eligibleSlot, localNow, nextSlot, normalizePhone, offerMessage, whatsappLink } from '../lib/prospectWhatsApp.js';

const input='w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900';
const button='rounded-xl bg-blue-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-40';
const subtle='rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40';
const formatSlot=value=>value?.replace(/^(\d{4})-(\d{2})-(\d{2})T/,'$3/$2/$1 às ')||'';
export function ProspectWhatsApp({lead, now, onClose, onSave, onSent, initialOpened=false}){
  const saved=lead.whatsappPlan?.phone===normalizePhone(lead.phone)?lead.whatsappPlan:null;
  const [message,setMessage]=useState(saved?.message||offerMessage(lead.name));
  const [scheduledFor,setScheduled]=useState(saved?.scheduledFor||nextSlot(now));
  const [consent,setConsent]=useState(Boolean(saved?.consent));
  const [consentSource,setSource]=useState(saved?.consent?.source||'');
  const [opened,setOpened]=useState(initialOpened);
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState('');
  const [error,setError]=useState('');
  const changed=saved?.message!==message.trim()||saved?.scheduledFor!==scheduledFor||Boolean(saved?.consent)!==consent||(consent&&saved?.consent?.source!==consentSource.trim());
  const stage=disposition(lead,now);
  const valid=Boolean(whatsappLink(lead.phone,message)&&eligibleSlot(scheduledFor)&&(!consent||consentSource.trim().length>=3));
  const link=!changed&&stage==='ready'&&!opened?whatsappLink(lead.phone,saved?.message):'';
  const disabled=stage==='blocked';
  async function save(){
    setBusy(true);setError('');setNote('');
    try{await onSave({message:message.trim(),scheduledFor,consent:consent?consentSource.trim():null});setNote('Abordagem salva. Nenhuma mensagem foi enviada.');}
    catch(e){setError(e.message||'Não foi possível salvar a abordagem.');}
    finally{setBusy(false);}
  }
  async function sent(){
    setBusy(true);setError('');setNote('');
    try{await onSent();onClose();}
    catch(e){setError(e.message||'Não foi possível registrar o envio.');}
    finally{setBusy(false);}
  }
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-3" onKeyDown={e=>{if(e.key==='Escape'&&!busy)onClose();}}>
    <section role="dialog" aria-modal="true" aria-label="Preparar WhatsApp" className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
      <header className="mb-4 flex items-start justify-between gap-3"><div><h2 className="text-xl font-bold">Preparar WhatsApp</h2><p className="text-sm text-slate-600">{lead.name} · {normalizePhone(lead.phone)||'telefone inválido'}</p></div><button type="button" aria-label="Fechar" onClick={onClose} disabled={busy}><X size={20}/></button></header>
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2"><button type="button" className={subtle} disabled={disabled||opened} onClick={()=>setMessage(offerMessage(lead.name,'conversation'))}>Pedidos pela conversa</button><button type="button" className={subtle} disabled={disabled||opened} onClick={()=>setMessage(offerMessage(lead.name,'marketplace'))}>Canal próprio + iFood</button></div>
        <label className="block space-y-1 text-sm font-semibold">Mensagem pronta<textarea className={input} rows={5} maxLength={1200} value={message} disabled={disabled||opened} onChange={e=>setMessage(e.target.value)}/></label>
        <label className="block space-y-1 text-sm font-semibold">Horário de abordagem (Brasília)<input type="datetime-local" className={input} value={scheduledFor} disabled={disabled||opened} onChange={e=>setScheduled(e.target.value)}/></label>
        <p className="text-xs text-slate-600"><CalendarClock size={13} className="mr-1 inline"/>Sugestão: {formatSlot(nextSlot(now))}. Segunda a quarta, 15h às 17h, fora do pico. O agendamento não envia sozinho.</p>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={consent} disabled={disabled||opened} onChange={e=>setConsent(e.target.checked)}/>O responsável autorizou receber esta abordagem da Velo pelo WhatsApp.</label>
        {consent&&<label className="block space-y-1 text-sm font-semibold">Onde confirmou a autorização?<input className={input} value={consentSource} maxLength={160} disabled={disabled||opened} onChange={e=>setSource(e.target.value)} placeholder="Ex.: ligação com o responsável em 07/12"/></label>}
        {stage==='blocked'&&<p className="text-sm font-semibold text-red-700">Este contato não está elegível para nova abordagem.</p>}
        {!consent&&<p className="text-sm text-slate-600"><Phone size={13} className="mr-1 inline"/>Número publicado não é autorização. Confirme por ligação ou outro canal antes de abrir o WhatsApp.</p>}
        {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{note&&<p role="status" className="text-sm text-emerald-700">{note}</p>}
        <div className="flex flex-wrap gap-2">
          {!opened&&<button type="button" className={subtle} disabled={busy||!changed||!valid||disabled} onClick={save}>Salvar abordagem</button>}
          {link&&!busy&&<a href={link} target="_blank" rel="noopener noreferrer" className={button} onClick={e=>{if(disposition(lead,new Date())!=='ready'){e.preventDefault();return;}setOpened(true);}}>Abrir WhatsApp <ExternalLink size={13} className="inline"/></a>}
          {opened&&<button type="button" className={button} disabled={busy||stage==='blocked'} onClick={sent}>Marcar como enviado</button>}
        </div>
        {opened?<p className="text-xs text-slate-600">Só marque se você apertou Enviar no WhatsApp.</p>:!link&&stage==='scheduled'&&<p className="text-xs text-slate-600">O botão libera na janela de abordagem a partir de {formatSlot(saved?.scheduledFor)}.</p>}
      </div>
    </section>
  </div>;
}
export function NewProspect({onClose,onCreate}){
  const [form,setForm]=useState({name:'',phone:'',category:'',website:''}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  async function submit(e){e.preventDefault();setBusy(true);setError('');try{await onCreate(form);onClose();}catch(e){setError(e.message||'Não foi possível adicionar o contato.');}finally{setBusy(false);}}
  return <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-3" onKeyDown={e=>{if(e.key==='Escape'&&!busy)onClose();}}>
    <form role="dialog" aria-modal="true" aria-label="Adicionar contato comercial" onSubmit={submit} className="w-full max-w-lg space-y-3 rounded-2xl bg-white p-5 shadow-2xl">
      <header className="flex items-center justify-between"><h2 className="text-lg font-bold">Adicionar contato comercial</h2><button type="button" aria-label="Fechar" onClick={onClose} disabled={busy}><X size={20}/></button></header>
      {[['name','Nome do negócio'],['phone','Telefone comercial'],['category','Categoria'],['website','Fonte pública (link HTTPS)']].map(([key,label])=><label key={key} className="block space-y-1 text-sm font-semibold">{label}<input className={input} type={key==='phone'?'tel':key==='website'?'url':'text'} required={key==='name'||key==='phone'} maxLength={key==='website'?250:120} value={form[key]} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/></label>)}
      {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}<button className={button} disabled={busy||!form.name.trim()||!normalizePhone(form.phone)}>Adicionar ao funil</button>
    </form>
  </div>;
}
