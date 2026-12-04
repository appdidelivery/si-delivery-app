import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {onAuthStateChanged,signOut} from 'firebase/auth';
import {doc,getDocFromServer} from 'firebase/firestore';
import {auth,db} from './services/firebase';
import CadastroLoja from './pages/CadastroLoja';
import './style.css';
function Panel(){
 const [state,setState]=useState({loading:true});
 useEffect(()=>onAuthStateChanged(auth,async user=>{
  if(!user){setState({loading:false});return}
  if(!user.emailVerified){setState({loading:false,user,error:'Confirme o e-mail primeiro.'});return}
  try{
    const p=await getDocFromServer(doc(db,'users',user.uid));
    const id=p.data()?.storeId;
    if(!id){setState({loading:false,user,error:'Cadastro ainda não concluído.'});return}
    const member=await getDocFromServer(doc(db,'velo_access',user.uid,'stores',id));
    const store=await getDocFromServer(doc(db,'stores',id));
    if(!member.exists()||!member.data().active||!store.exists())throw new Error();
    setState({loading:false,user,id,store:store.data(),member:member.data()});
  }catch{setState({loading:false,user,error:'Acesso à loja não autorizado.'})}
 }),[]);
 return <main className="min-h-screen bg-slate-50 p-6"><section className="mx-auto max-w-lg space-y-4 rounded-3xl bg-white border p-8 shadow">
 <p className="text-xs font-bold text-amber-700">VELO · HOMOLOGAÇÃO INTERNA</p><h1 className="text-2xl font-black">Painel de validação do lojista</h1>
 {state.loading?<p>Carregando...</p>:state.store?<><h2 className="text-xl font-bold">{state.store.name}</h2><p>Perfil: {state.member.role}</p><p>Loja: {state.store.isOpen?'Aberta':'Fechada'}</p><p>Plano: {state.store.plan}</p><p>Faturamento: {state.store.billingStatus}</p><a className="text-blue-700 underline" href={'/loja/'+state.id}>Ver projeção pública de teste</a></>:<p>{state.error||'Entre para continuar.'}</p>}
 <p className="text-xs text-slate-500">Somente leitura. Este painel não processa pedidos, cobranças ou mensagens.</p>
 <a className="block text-blue-700 underline" href="/cadastro">Voltar ao cadastro</a>{state.user&&<button className="rounded bg-slate-100 p-2" onClick={()=>signOut(auth)}>Sair</button>}
 </section></main>
}
function PublicStore({slug}){
 const [state,setState]=useState({loading:true});
 useEffect(()=>{let active=true;getDocFromServer(doc(db,'public_stores',slug)).then(s=>{if(active)setState({data:s.data(),loading:false})}).catch(()=>{if(active)setState({loading:false})});return()=>{active=false}},[slug]);
 return <main className="min-h-screen bg-slate-50 p-6"><section className="mx-auto max-w-lg rounded-3xl bg-white border p-8"><p className="text-xs font-bold text-amber-700">VITRINE DE TESTE</p><h1 className="text-2xl font-black">{state.loading?'Carregando...':state.data?.name||'Loja não encontrada'}</h1>{state.data&&<p>Loja {state.data.isOpen?'aberta':'fechada'} · Sem pedidos nesta homologação.</p>}<a className="text-blue-700 underline" href="/cadastro">Voltar</a></section></main>
}
const p=location.pathname;const match=p.match(/^\/loja\/([a-z0-9-]{3,48})$/);
createRoot(document.getElementById('root')).render(p==='/admin'?<Panel/>:match?<PublicStore slug={match[1]}/>:<CadastroLoja/>);
