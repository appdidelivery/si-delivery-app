import test from 'node:test';import assert from 'node:assert/strict';import {normalizeSlug,validSlug,parseSignup} from '../src/lib/storeSignupPolicy.js';
const valid={owner:'Maria Silva',name:'Burger do Zé',slug:'burger-do-ze',email:'MARIA@example.com',phone:'(48) 99999-9999',password:'senha-exemplo-123',acceptTerms:true};
test('normalização e reservas',()=>{assert.equal(normalizeSlug('Burger do Zé'),'burger-do-ze');for(const slug of ['app','www','admin','api','a','a--b','../a','a.b','-loja','loja-'])assert.equal(validSlug(slug),false);assert.equal(validSlug('burger-do-ze'),true)});
test('dados válidos e normalização de e-mail e telefone',()=>{assert.equal(parseSignup(valid).email,'maria@example.com');assert.equal(parseSignup(valid).phone,'48999999999')});
test('honeypot, senha, termos e telefone inválidos',()=>{for(const patch of [{website:'bot'},{password:'123456'},{acceptTerms:false},{phone:'123'},{slug:'app'},{owner:''}])assert.throws(()=>parseSignup({...valid,...patch}))});
