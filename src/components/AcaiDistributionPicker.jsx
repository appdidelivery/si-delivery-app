import React, {useId} from 'react';
import {ACAI_DISTRIBUTIONS,DEFAULT_ACAI_DISTRIBUTION} from '../lib/acaiDistribution.js';

function Cup({choice}){
 const uid=useId().replace(/:/g,'');
 const cup='M 19 26 L 31 111 Q 60 119 89 111 L 101 26 Z';
 const boundary=28+(1-choice.acai/100)*84;
 return <svg viewBox="0 0 120 126" className="w-full max-w-[112px] h-auto mx-auto" aria-hidden="true">
  <defs>
   <clipPath id={uid+'cup'}><path d={cup}/></clipPath>
   <linearGradient id={uid+'purple'} x1="0" x2="1"><stop stopColor="#38104e"/><stop offset=".52" stopColor="#702784"/><stop offset="1" stopColor="#4a145b"/></linearGradient>
   <linearGradient id={uid+'cream'} x1="0" x2="1"><stop stopColor="#f0c69a"/><stop offset=".5" stopColor="#fff2c4"/><stop offset="1" stopColor="#dba778"/></linearGradient>
  </defs>
  <ellipse cx="60" cy="115" rx="35" ry="5" fill="#3b0e5319"/>
  <g clipPath={'url(#'+uid+'cup)'}>
   <rect x="18" y="26" width="84" height="90" fill={'url(#'+uid+'cream)'}/>
   {Array.from({length:12},(_,i)=><g key={i} transform={'translate('+(26+(i%4)*20)+' '+(31+Math.floor(i/4)*Math.max(7,(boundary-30)/3))+')'}>
      {i%3===0?<g><path d="M-6 -4 Q 0 -9 6 -4 L 0 6Z" fill="#e95059"/><path d="M-2 -5 L2 -5 L0 -8Z" fill="#43804c"/></g>:i%3===1?<g><circle r="6" fill="#ffe8a3" stroke="#d0a66a"/><circle r="1.2" fill="#b78a56"/></g>:<ellipse rx="5" ry="2.5" fill="#a66c38" transform="rotate(-25)"/>}
   </g>)}
   <path d={'M 18 '+boundary+' Q 42 '+(boundary-3)+' 60 '+boundary+' T 103 '+boundary+' V 117 H 18Z'} fill={'url(#'+uid+'purple)'}/>
   <path d="M27 32 L38 109" stroke="#ffffff" strokeOpacity=".32" strokeWidth="4" strokeLinecap="round"/>
  </g>
  <path d={cup} fill="none" stroke="#a48baa" strokeWidth="1.5"/>
  <ellipse cx="60" cy="26" rx="43" ry="8" fill="#efe0f5" stroke="#a48baa" strokeWidth="1.5"/>
  <ellipse cx="60" cy="26" rx="38" ry="5.5" fill={choice.id==='more_filling'?'#e6b776':'#69207c'}/>
  <g fill="#bd8a50"><ellipse cx="46" cy="24" rx="5" ry="2"/><ellipse cx="72" cy="26" rx="5" ry="2"/><ellipse cx="61" cy="22" rx="4" ry="2"/></g>
 </svg>;
}
export default function AcaiDistributionPicker({value=DEFAULT_ACAI_DISTRIBUTION,onChange,preview=false}){
 const group=useId();
 return <section className="border-t border-slate-100 pt-4 mt-4 space-y-3" aria-label="Distribuição do açaí">
  <div><h4 className="font-black text-slate-800 text-sm">Escolha como prefere a distribuição do açaí e complementos</h4><p className="text-xs text-slate-500 mt-1">Mesmo tamanho de copo. Proporções ilustrativas.</p></div>
  <div className="grid grid-cols-3 gap-1.5 sm:gap-3" role={preview?undefined:'radiogroup'} aria-label="Opções de montagem">
   {ACAI_DISTRIBUTIONS.map(choice=>{
    const selected=value===choice.id;
    return <label key={choice.id} className={'relative min-w-0 flex flex-col items-center text-center rounded-2xl border-2 px-1 py-2 sm:p-3 '+(selected?'border-purple-600 bg-purple-50':'border-slate-200 bg-white')+(preview?'':' cursor-pointer focus-within:ring-2 focus-within:ring-purple-500')}>
     {!preview&&<input className="sr-only" type="radio" name={group} value={choice.id} checked={selected} onChange={()=>onChange?.(choice.id)}/>}
     {selected&&<span aria-hidden="true" className="absolute right-1 top-1 text-[10px] w-4 h-4 rounded-full bg-purple-600 text-white font-bold">✓</span>}
     <span className="text-[11px] sm:text-sm font-black text-slate-800 mt-2">{choice.label}</span>
     <span className="text-[10px] text-purple-700 min-h-4">{choice.subtitle}</span>
     <Cup choice={choice}/>
     <span className="text-[10px] sm:text-xs font-bold text-purple-800">≈ {choice.acai}% açaí</span>
     <span className="text-[10px] sm:text-xs text-slate-600 leading-tight">≈ {choice.complements}% complementos</span>
    </label>;
   })}
  </div>
 </section>;
}
