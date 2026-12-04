import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {onAuthStateChanged,signOut,signInWithEmailAndPassword,sendPasswordResetEmail,reload} from 'firebase/auth';
import {doc,getDocFromServer} from 'firebase/firestore';
import {auth,db} from './services/firebase';
import CadastroLoja from './pages/CadastroLoja';
import './style.css';
function IsolationCheck({storeId,user}){
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false);
 const targets=['hamburgueria-homologacao','pizzaria-homologacao'];
 if(!targets.includes(storeId))return null;
 async function run(){
  setBusy(true);setResult(null);
  const other=targets.find(x=>x!==storeId);
  try{
   if(auth.currentUser?.uid!==user.uid)throw Error('session-changed');
   const own=await getDocFromServer(doc(db,'stores',storeId));
   const publicOther=await getDocFromServer(doc(db,'public_stores',other));
   const checks=[];
   for(const collection of ['stores','settings']){
    try{await getDocFromServer(doc(db,collection,other));checks.push({name:collection,ok:false,label:'Acesso permitido — FALHA'});}
    catch(e){checks.push({name:collection,ok:e.code==='permission-denied',label:e.code==='permission-denied'?'Bloqueado pelo Firebase':'Inconclusivo — erro de conexão ou sessão'});}
   }
   if(auth.currentUser?.uid!==user.uid)throw Error('session-changed');
   setResult({own:own.exists(),publicOther:publicOther.exists(),checks});
  }catch{setResult({error:true})}finally{setBusy(false)}
 }
 return <div className="rounded-xl border p-4 space-y-2"><h2 className="font-bold">Teste de isolamento entre lojas</h2><button disabled={busy} className="rounded bg-blue-600 text-white px-4 py-2 disabled:opacity-50" onClick={run}>{busy?'Verificando...':'Testar segurança entre lojas'}</button>
 {result?.error&&<p role="alert">Teste inconclusivo. Confira a sessão e a conexão.</p>}
 {result&&!result.error&&<div role="status" className="text-sm space-y-1"><p>Minha loja: {result.own?'ACESSO OK':'FALHA'}</p><p>Vitrine da outra loja: {result.publicOther?'ACESSO PÚBLICO OK':'INCONCLUSIVO'}</p>{result.checks.map(c=><p key={c.name}>Dados privados ({c.name}): {c.label}</p>)}<p className="font-bold">{result.own&&result.publicOther&&result.checks.every(c=>c.ok)?'ISOLAMENTO APROVADO':'ISOLAMENTO NÃO VALIDADO'}</p></div>}
 </div>
}
function OrderPilot({storeId,user}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[order,setOrder]=useState(null),[quantity,setQuantity]=useState(1),[prepared,setPrepared]=useState(false),[retryKey,setRetryKey]=useState(''),[replay,setReplay]=useState(false);
 if(!['hamburgueria-homologacao','pizzaria-homologacao'].includes(storeId))return null;
 async function call(action,extra={}){
  if(auth.currentUser?.uid!==user.uid)throw Error('Sessão alterada.');
  const token=await user.getIdToken();
  const response=await fetch('/api/order-pilot',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,storeId,...extra})});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Falha no teste.');return result;
 }
 async function run(task){if(busy)return;setBusy(true);setError('');try{await task()}catch(e){setError(e.message)}finally{setBusy(false)}}
 async function create(){
  const id=retryKey||crypto.randomUUID();setRetryKey(id);
  const value=await call('create',{quantity,requestId:id});setOrder(value);setReplay(false);
 }
 const stages={pending:['preparing','Aceitar pedido / preparar'],preparing:['delivery','Simular saída para entrega'],delivery:['completed','Simular entrega concluída']};
 return <div className="rounded-xl border p-4 space-y-3"><h2 className="font-bold">Pedido de homologação</h2><p className="text-xs text-slate-600">Simulação pelo proprietário: produto fictício, estoque real de teste e nenhuma cobrança, mensagem ou localização GPS.</p>
 <button disabled={busy||prepared} className="rounded bg-blue-600 text-white px-4 py-2 disabled:opacity-50" onClick={()=>run(async()=>{await call('prepare');setPrepared(true)})}>{prepared?'Produto fictício preparado':'1. Preparar produto de teste'}</button>
 {prepared&&!order&&<div className="space-y-2"><label className="block text-sm">Quantidade <select disabled={busy||!!retryKey} value={quantity} onChange={e=>setQuantity(Number(e.target.value))}>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></label><button disabled={busy} className="rounded bg-blue-600 text-white p-2" onClick={()=>run(create)}>2. Criar pedido fictício</button></div>}
 {order&&<div className="space-y-2 text-sm"><p>Pedido: {order.id.slice(0,15)}…</p><p>Total: {(order.totalCents/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</p><p>Etapa: {({pending:'Recebido',preparing:'Em preparo',delivery:'Em entrega simulada',completed:'Concluído'})[order.status]}</p>
 <button disabled={busy||replay} className="block rounded border p-2" onClick={()=>run(async()=>{const v=await call('create',{quantity,requestId:retryKey});if(v.id!==order.id||!v.replayed)throw Error('Duplicidade não validada.');setReplay(true)})}>{replay?'Reenvio sem duplicidade confirmado':'3. Testar reenvio sem duplicar'}</button>
 {stages[order.status]&&<button disabled={busy} className="rounded bg-blue-600 text-white p-2" onClick={()=>run(async()=>{const v=await call('advance',{orderId:order.id,status:stages[order.status][0]});setOrder(o=>({...o,status:v.status}))})}>{stages[order.status][1]}</button>}
 </div>}{error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}</div>
}
function Login(){
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[ready,setReady]=useState(false);
 useEffect(()=>onAuthStateChanged(auth,u=>{if(u)location.replace('/admin');else setReady(true)}),[]);
 async function submit(e){
  e.preventDefault();if(busy)return;setBusy(true);setError('');setNotice('');
  try{await signInWithEmailAndPassword(auth,email.trim(),password);setPassword('');location.replace('/admin')}
  catch(e){setError(['auth/invalid-credential','auth/wrong-password','auth/user-not-found','auth/invalid-login-credentials'].includes(e.code)?'E-mail ou senha incorretos. Confira os dados ou recupere sua senha.':e.code==='auth/too-many-requests'?'Muitas tentativas. Tente novamente mais tarde.':'Não foi possível entrar. Verifique sua conexão.')}
  finally{setBusy(false)}
 }
 async function reset(){
  if(busy)return;setError('');setNotice('');
  if(!email.trim().includes('@')){setError('Informe seu e-mail para recuperar a senha.');return}
  setBusy(true);auth.languageCode='pt-BR';
  try{await sendPasswordResetEmail(auth,email.trim(),{url:location.origin+'/admin/login'});setNotice('Se houver uma conta com esse e-mail, você receberá um link para redefinir a senha.')}
  catch(e){if(e.code==='auth/user-not-found')setNotice('Se houver uma conta com esse e-mail, você receberá um link para redefinir a senha.');else setError(e.code==='auth/too-many-requests'?'Muitas tentativas. Tente novamente mais tarde.':'Não foi possível solicitar a recuperação. Tente novamente.')}
  finally{setBusy(false)}
 }
 return <main className="min-h-screen bg-slate-50 p-4 flex items-center justify-center"><section className="w-full max-w-lg rounded-3xl bg-white border p-8 space-y-5 shadow">
 <p className="text-xs font-bold text-amber-700">VELO · HOMOLOGAÇÃO INTERNA</p><h1 className="text-2xl font-black">Entrar no painel</h1>
 {!ready?<p>Verificando sessão...</p>:<form className="space-y-4" onSubmit={submit}>
 <label className="block font-bold text-sm">E-mail<input className="block w-full rounded-xl border p-3 mt-1" type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <label className="block font-bold text-sm">Senha<input className="block w-full rounded-xl border p-3 mt-1" type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <button disabled={busy} className="w-full rounded-xl bg-blue-600 text-white font-bold p-4 disabled:opacity-50">{busy?'Processando...':'Entrar'}</button>
 <button type="button" disabled={busy} className="block w-full text-blue-700 font-bold" onClick={reset}>Esqueci minha senha</button>
 </form>}
 {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700 text-sm">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-blue-50 p-3 text-blue-700 text-sm">{notice}</p>}
 <a className="block text-blue-700 underline" href="/cadastro">Criar nova loja</a><p className="text-xs text-slate-500">Use apenas a conta de homologação. Não utilize dados de produção.</p>
 </section></main>
}
function Panel(){
 const [state,setState]=useState({loading:true});
 useEffect(()=>{let version=0;let mounted=true;const unsub=onAuthStateChanged(auth,async user=>{
  const turn=++version;const current=()=>mounted&&turn===version&&auth.currentUser?.uid===user?.uid;
  if(!user){setState({loading:true});location.replace('/admin/login');return}
  setState({loading:true});
  try{await reload(user);if(!current())return;await user.getIdToken(true);if(!current())return;}catch{if(current())setState({loading:false,user,error:'Não foi possível validar a sessão.'});return}
  if(!user.emailVerified){location.replace('/cadastro');return}
  try{
    const p=await getDocFromServer(doc(db,'users',user.uid));
    const id=p.data()?.storeId;
    if(!current())return;
    if(!id){location.replace('/cadastro');return}
    const member=await getDocFromServer(doc(db,'velo_access',user.uid,'stores',id));
    const store=await getDocFromServer(doc(db,'stores',id));
    if(!member.exists()||!member.data().active||!store.exists())throw new Error();
    if(current())setState({loading:false,user,id,store:store.data(),member:member.data()});
  }catch{if(current())setState({loading:false,user,error:'Acesso à loja não autorizado.'})}
 });return()=>{mounted=false;unsub()};},[]);
 return <main className="min-h-screen bg-slate-50 p-6"><section className="mx-auto max-w-lg space-y-4 rounded-3xl bg-white border p-8 shadow">
 <p className="text-xs font-bold text-amber-700">VELO · HOMOLOGAÇÃO INTERNA</p><h1 className="text-2xl font-black">Painel de validação do lojista</h1>
 {state.loading?<p>Carregando...</p>:state.store?<><h2 className="text-xl font-bold">{state.store.name}</h2><p>Perfil: {state.member.role}</p><p>Loja: {state.store.isOpen?'Aberta':'Fechada'}</p><p>Plano: {state.store.plan}</p><p>Faturamento: {state.store.billingStatus}</p><a className="text-blue-700 underline" href={'/loja/'+state.id}>Ver projeção pública de teste</a></>:<p>{state.error||'Entre para continuar.'}</p>}
 {state.store&&<IsolationCheck key={state.user.uid} storeId={state.id} user={state.user}/>}
 {state.store&&<OrderPilot key={"order-"+state.user.uid} storeId={state.id} user={state.user}/>}
 <p className="text-xs text-slate-500">Painel de homologação: somente pedidos fictícios, sem cobranças ou mensagens.</p>
 {state.user&&<button className="rounded bg-slate-100 p-2" onClick={async()=>{try{await signOut(auth);location.replace('/admin/login')}catch{setState({loading:false,user:auth.currentUser,error:'Não foi possível sair. Tente novamente.'})}}}>Sair / trocar de conta</button>}
 </section></main>
}
function PublicStore({slug}){
 const [state,setState]=useState({loading:true});
 useEffect(()=>{let active=true;getDocFromServer(doc(db,'public_stores',slug)).then(s=>{if(active)setState({data:s.data(),loading:false})}).catch(()=>{if(active)setState({loading:false})});return()=>{active=false}},[slug]);
 return <main className="min-h-screen bg-slate-50 p-6"><section className="mx-auto max-w-lg rounded-3xl bg-white border p-8"><p className="text-xs font-bold text-amber-700">VITRINE DE TESTE</p><h1 className="text-2xl font-black">{state.loading?'Carregando...':state.data?.name||'Loja não encontrada'}</h1>{state.data&&<p>Loja {state.data.isOpen?'aberta':'fechada'} · Sem pedidos nesta homologação.</p>}<a className="text-blue-700 underline" href="/cadastro">Voltar</a></section></main>
}
const p=location.pathname;const match=p.match(/^\/loja\/([a-z0-9-]{3,48})$/);
createRoot(document.getElementById('root')).render(p==='/admin/login'||p==='/login'?<Login/>:p==='/admin'?<Panel/>:match?<PublicStore slug={match[1]}/>:<CadastroLoja/>);
