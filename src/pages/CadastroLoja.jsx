import React,{useEffect,useRef,useState} from 'react';
import {onAuthStateChanged,signInWithEmailAndPassword,sendEmailVerification,signOut,reload} from 'firebase/auth';
import {auth} from '../services/firebase';
import {normalizeSlug} from '../lib/storeSignupPolicy.js';
import {Store,ShieldCheck,Loader2} from 'lucide-react';

const staging=import.meta.env.VITE_VELO_STAGING_FIREBASE==='true';
const central=staging?location.origin:'https://app.velodelivery.com.br';
const support='https://wa.me/554832200260';
const initial={owner:'',name:'',slug:'',phone:'',email:'',password:'',acceptTerms:false,website:''};
async function call(body,token){
  const r=await fetch('/api/onboarding',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),cache:'no-store'});
  const result=await r.json();
  if(!r.ok)throw new Error(result.error||'Não foi possível concluir.');
  return result;
}

export default function CadastroLoja(){
  const [form,setForm]=useState(()=>({...initial,slug:normalizeSlug(new URLSearchParams(location.search).get('store')||'')}));
  const [cfg,setCfg]=useState(null),[user,setUser]=useState(null),[authReady,setAuthReady]=useState(false),[captcha,setCaptcha]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[resume,setResume]=useState(false),[done,setDone]=useState(null),[lastEmail,setLastEmail]=useState(0);
  const widget=useRef(null),box=useRef(null),slugEdited=useRef(!!form.slug);
  useEffect(()=>onAuthStateChanged(auth,u=>{setUser(u);setAuthReady(true)}),[]);
  useEffect(()=>{let live=true;fetch('/api/onboarding',{cache:'no-store'}).then(r=>r.json()).then(c=>{if(live)setCfg(c)}).catch(()=>{if(live)setCfg({enabled:false})});return()=>{live=false}},[]);
  useEffect(()=>{
    if(!cfg?.enabled||user||resume||!authReady||!box.current)return;
    let active=true;let timer;
    const render=()=>{if(!active||!box.current)return;if(!window.turnstile){timer=setTimeout(render,100);return}widget.current=window.turnstile.render(box.current,{sitekey:cfg.siteKey,action:'velo_signup',callback:setCaptcha,'expired-callback':()=>setCaptcha(''),'error-callback':()=>{setCaptcha('');setError('Verificação indisponível. Recarregue a página.')}})};
    let script=document.getElementById('velo-turnstile');
    if(!script){script=document.createElement('script');script.id='velo-turnstile';script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.async=true;script.defer=true;document.head.appendChild(script)}
    render();
    return()=>{active=false;clearTimeout(timer);if(widget.current!==null)window.turnstile?.remove(widget.current);widget.current=null;setCaptcha('')};
  },[cfg,user,resume,authReady]);
  const field=(name,value)=>setForm(prev=>({...prev,[name]:value,...(name==='name'&&!slugEdited.current?{slug:normalizeSlug(value)}:{})}));
  const send=async u=>{auth.languageCode='pt-BR';await sendEmailVerification(u,{url:location.origin+'/cadastro'});setLastEmail(Date.now());setNotice('Enviamos um link de confirmação. Abra seu e-mail, confirme e volte aqui.');};
  async function submit(e){
    e.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
    try{
      if(resume){await signInWithEmailAndPassword(auth,form.email.trim(),form.password);return;}
      await call({...form,action:'begin',captcha});
      const result=await signInWithEmailAndPassword(auth,form.email.trim(),form.password);
      setForm(p=>({...p,password:''}));
      try{await send(result.user)}catch{setNotice('Conta criada. Use o botão de reenviar para receber a confirmação.')}
    }catch(e){setError(['auth/invalid-credential','auth/wrong-password','auth/user-not-found'].includes(e.code)?'E-mail ou senha incorretos. Confira os dados ou recupere sua senha.':e.message||'Não foi possível concluir.');if(widget.current!==null)window.turnstile?.reset(widget.current);setCaptcha('')}
    finally{setBusy(false)}
  }
  async function finish(){
    if(!auth.currentUser||busy)return;setBusy(true);setError('');
    try{await reload(auth.currentUser);const token=await auth.currentUser.getIdToken(true);const result=await call({action:'complete'},token);setDone(result);setNotice('')}
    catch(e){setError(e.message)}finally{setBusy(false)}
  }
  async function resend(){
    if(!auth.currentUser||busy||Date.now()-lastEmail<60000){setNotice('Aguarde um minuto antes de reenviar.');return}
    setBusy(true);setError('');try{await send(auth.currentUser)}catch{setError('Não foi possível enviar. Tente mais tarde.')}finally{setBusy(false)}
  }
  const input='w-full rounded-xl bg-slate-50 border border-slate-200 p-3 text-slate-800 font-semibold';
  const button='w-full rounded-xl p-4 font-black bg-blue-600 text-white disabled:opacity-50';
  const label='block text-sm font-bold text-slate-700 space-y-1';
  if(!cfg||!authReady)return <div className="min-h-screen grid place-items-center"><Loader2 className="animate-spin"/></div>;
  return <main className="min-h-screen bg-slate-50 p-4 flex items-center justify-center"><section className="w-full max-w-lg bg-white p-6 sm:p-8 rounded-3xl shadow-xl border border-slate-100 space-y-5">
    <div className="flex items-center gap-3"><div className="p-3 rounded-2xl bg-blue-50 text-blue-600"><Store size={30}/></div><div><h1 className="text-2xl font-black text-slate-900">Crie sua loja Velo</h1><p className="text-sm text-slate-500">Sua loja, seu acesso, seu endereço.</p></div></div>
    {!cfg.enabled?<><p className="text-sm text-slate-600">O cadastro automático ainda está em homologação. Nossa equipe pode ajudar a criar sua loja.</p>{!staging&&<><a className={button+' block text-center'} href={support}>Falar com a equipe</a><a className="block text-center text-blue-600 font-bold" href={central+'/login'}>Já tenho uma loja</a></>}</>:done?<><h2 className="font-black text-xl text-green-700">Loja criada!</h2><p className="break-all text-sm">Seu endereço: <a className="text-blue-600 underline" href={done.publicUrl}>{done.publicUrl}</a></p><a className={button+' block text-center'} href={done.panelUrl}>Abrir meu painel</a><p className="text-xs text-slate-500">A loja começa fechada para você configurar cardápio, horários e pagamentos antes de vender.</p></>:user?<div className="space-y-4"><p className="text-sm text-slate-600">Conta: {user.email}</p><h2 className="font-bold">Confirme seu e-mail para liberar a loja</h2><button className={button} disabled={busy} onClick={finish}>Já confirmei, criar minha loja</button><button type="button" className="w-full p-3 font-bold text-blue-600" disabled={busy} onClick={resend}>Reenviar e-mail</button><button type="button" className="w-full p-3 text-slate-600" onClick={async()=>{await signOut(auth);if(staging)location.replace('/admin/login')}}>Usar outra conta</button></div>:<form className="space-y-3" onSubmit={submit}>
      {!resume&&<><label className={label}>Seu nome<input required autoComplete="name" className={input} value={form.owner} maxLength={100} onChange={e=>field('owner',e.target.value)}/></label><label className={label}>Nome do negócio<input required className={input} value={form.name} maxLength={100} onChange={e=>field('name',e.target.value)}/></label><label className={label}>Endereço da sua loja<input required className={input} value={form.slug} minLength={3} maxLength={48} pattern="[a-z0-9][a-z0-9-]{1,46}[a-z0-9]" onChange={e=>{slugEdited.current=true;field('slug',normalizeSlug(e.target.value))}}/><span className="text-xs text-blue-600 break-all">{staging?location.origin+'/loja/'+(form.slug||'minhaloja'):(form.slug||'minhaloja')+'.velodelivery.com.br'}</span></label><label className={label}>WhatsApp<input required type="tel" autoComplete="tel" className={input} value={form.phone} maxLength={30} onChange={e=>field('phone',e.target.value)}/></label></>}
      <label className={label}>E-mail<input required type="email" autoComplete="email" className={input} maxLength={180} value={form.email} onChange={e=>field('email',e.target.value)}/></label>
      <label className={label}>Senha<input required type="password" autoComplete={resume?'current-password':'new-password'} minLength={resume?6:10} maxLength={128} className={input} value={form.password} onChange={e=>field('password',e.target.value)}/></label>
      {!resume&&<><label aria-hidden="true" className="absolute -left-[9999px]">Website<input tabIndex={-1} autoComplete="off" value={form.website} onChange={e=>field('website',e.target.value)}/></label><label className="flex items-start gap-2 text-xs text-slate-600"><input required type="checkbox" checked={form.acceptTerms} onChange={e=>field('acceptTerms',e.target.checked)}/><span>Li e aceito os <a className="underline" href="https://velodelivery.com.br/termos/" target="_blank" rel="noreferrer">termos de uso</a> e a <a className="underline" href="https://velodelivery.com.br/privacidade/" target="_blank" rel="noreferrer">política de privacidade</a>.</span></label><div ref={box}/></>}
      <button className={button} disabled={busy||(!resume&&!captcha)}>{busy?'Processando...':resume?'Entrar para continuar':'Criar minha conta'}</button>{staging?<a className="block text-center text-blue-600 text-sm font-bold" href="/admin/login">Já tenho conta — entrar no painel</a>:<button type="button" className="w-full text-blue-600 text-sm font-bold" onClick={()=>{setResume(v=>!v);setError('')}}>{resume?'Criar nova conta':'Já iniciei o cadastro'}</button>}
    </form>}
    {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{!done&&notice&&<p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-700">{notice}</p>}
    {staging&&<p className="rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800">Homologação interna. Não use dados de clientes nem faça pagamentos.</p>}
    <p className="flex items-center gap-2 text-xs text-slate-500"><ShieldCheck size={16}/> Cadastro protegido · Sem cobrança automática neste fluxo</p>
  </section></main>
}
