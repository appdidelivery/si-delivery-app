import test from 'node:test';
import assert from 'node:assert/strict';
import {closedReply,enabledFor,claimTurn} from '../server/closedAgent.js';
const now=Date.parse('2026-12-18T15:00:00Z');
const store={schedule:{5:{open:true,start:'08:00',end:'11:00',splitShift:true,start2:'14:00',end2:'20:00'}}};
const reply=(text,opts={})=>closedReply({now,store,domain:'https://example.org',name:'Ana Silva',wa:{},text,key:'',...opts});
test('pilot and explicit overrides',()=>{
 assert.equal(enabledFor('acailuisa',{}),true);
 assert.equal(enabledFor('acailuisa',{closedAgentEnabled:false}),false);
 assert.equal(enabledFor('other',{}),false);
 assert.equal(enabledFor('other',{closedAgentEnabled:true}),true);
});
test('split shift and follow-up without repeated greeting',async()=>{
 const first=await reply('Que horas abre?');
 assert.match(first.body,/Ana.*hoje às 14:00/);
 const next=await reply('sim',{last:{intent:first.intent,at:now}});
 assert.match(next.body,/example.org/);assert.doesNotMatch(next.body,/Ana/);
});
test('manual closure and vacation',async()=>{
 for(const patch of [{isOpen:false},{vacationMode:{active:true,start:'2026-12-15',end:'2026-12-20'}}]){
 assert.doesNotMatch((await reply('horário',{store:{...store,...patch}})).body,/14:00/)}
});
test('support, order, style and note',async()=>{
 assert.equal((await reply('meu pedido atrasou')).intent,'support');
 assert.match((await reply('quero pedir')).body,/Não consigo registrar/);
 const m=await reply('oi',{wa:{closedUseName:false,closedStyle:'formal',closedNote:'Até logo!'}});
 assert.match(m.body,/Até logo!/);assert.doesNotMatch(m.body,/Ana|😊/);
});
test('only allowed intents from Gemini, fallback if unavailable',async t=>{
 const f=t.mock.method(globalThis,'fetch',async()=>Response.json({candidates:[{content:{parts:[{text:'"menu"'}]}}]}));
 assert.equal((await reply('quais delícias?',{key:'test'})).intent,'menu');
 f.mock.mockImplementation(async()=>Response.json({candidates:[{content:{parts:[{text:'"confirmado"'}]}}]}));
 assert.equal((await reply('???',{key:'test'})).intent,'other');
 f.mock.mockImplementation(async()=>new Response('',{status:403}));
 assert.equal((await reply('???',{key:'test'})).intent,'other');
});
test('duplicate, paused and flood guard',async()=>{
 const s={};const ref={firestore:{runTransaction:fn=>fn({get:()=>({data:()=>s}),set:(_,v)=>Object.assign(s,v)})}};
 assert.equal(await claimTurn(ref,'one',now),true);
 assert.equal(await claimTurn(ref,'one',now),false);
 s.botPaused=true;assert.equal(await claimTurn(ref,'two',now),false);
 s.botPaused=false;for(let i=0;i<9;i++)await claimTurn(ref,'msg'+i,now);
 assert.equal(await claimTurn(ref,'late',now),false);
});
