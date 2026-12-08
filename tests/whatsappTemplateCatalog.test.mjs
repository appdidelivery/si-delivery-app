import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {canSendCatalogTemplate,validCatalogVariables,renderCatalogBody,catalogChatKey} from '../lib/whatsappCatalogPolicy.js';
import { normalizeMetaTemplate, readStoreTemplates, verifyWabaPhone } from '../server/whatsappTemplateCatalog.js';

const wa = {wabaId:'123456789', phoneNumberId:'987654321', apiToken:'test-only'};
const template = (name, category='MARKETING', status='APPROVED', components=[{type:'BODY',text:'Olá!'}]) => ({
  id:name, name, category, status, language:'pt_BR', components
});
const response = data => ({ok:true,json:async()=>data});

test('lista exclusivamente modelos da WABA que contém o número da loja, sem devolver credenciais', async () => {
  const calls=[];
  const result=await readStoreTemplates(wa,async (url,options)=>{
    calls.push(new URL(url));
    assert.equal(options.headers.Authorization,'Bearer test-only');
    return url.includes('/phone_numbers') ? response({data:[{id:wa.phoneNumberId}]}) :
      response({data:[template('velo_oferta_acai'),template('pendente','MARKETING','PENDING')]});
  });
  assert.equal(result.wabaId,wa.wabaId);
  assert.deepEqual(result.templates.map(t=>[t.name,t.status]),[['velo_oferta_acai','APPROVED'],['pendente','PENDING']]);
  assert.ok(calls.every(url=>url.pathname.includes('/'+wa.wabaId+'/')));
  assert.equal(JSON.stringify(result).includes(wa.apiToken),false);
});

test('WABA de outra loja é rejeitada antes de buscar modelos',async()=>{
  const calls=[];
  await assert.rejects(readStoreTemplates(wa,async url=>{calls.push(url);return response({data:[{id:'111111111'}]});}),/não contém o número ativo/);
  assert.equal(calls.length,1);
  assert.ok(calls[0].includes('/phone_numbers'));
});

test('não consulta conta de outra loja como fallback quando WABA ausente',async()=>{
  const result=await readStoreTemplates({...wa,wabaId:''},async()=>{assert.fail('Não deveria chamar Meta');});
  assert.equal(result.needsWaba,true);
  assert.deepEqual(result.templates,[]);
});

test('paginação reconstrói a URL da própria Meta e não usa URL externa de next',async()=>{
  const calls=[];
  await verifyWabaPhone(wa.wabaId,wa,async url=>{
    calls.push(new URL(url));
    return calls.length===1?response({data:[{id:'111111111'}],paging:{next:'https://example.invalid',cursors:{after:'next'}}}):response({data:[{id:wa.phoneNumberId}]});
  });
  assert.equal(calls.length,2);
  assert.ok(calls.every(u=>u.hostname==='graph.facebook.com'));
  assert.equal(calls[1].searchParams.get('after'),'next');
});

test('modelos de formato não suportado não são anunciados como prontos',()=>{
  assert.equal(normalizeMetaTemplate(template('acai')).staticSend,true);
  assert.equal(normalizeMetaTemplate(template('variavel','MARKETING','APPROVED',[{type:'BODY',text:'Oi {{1}}'}])).staticSend,false);
  assert.equal(normalizeMetaTemplate(template('imagem','MARKETING','APPROVED',[{type:'HEADER',format:'IMAGE'},{type:'BODY',text:'Olá'}])).unsupported,true);
  assert.equal(normalizeMetaTemplate(template('url','MARKETING','APPROVED',[{type:'BODY',text:'Olá'},{type:'BUTTONS',buttons:[{type:'URL',url:'https://example.com/{{1}}'}]}])).unsupported,true);
});

test('catálogo e seletores usam a loja autenticada e não listas fixas',()=>{
  const api=readFileSync(new URL('../api/index.js',import.meta.url),'utf8');
  const ui=readFileSync(new URL('../src/components/AdminChat.jsx',import.meta.url),'utf8');
  const admin=readFileSync(new URL('../src/pages/AdminLegacy.jsx',import.meta.url),'utf8');
  assert.match(api,/await assertStoreAccess\(req.user, storeId\);\s*\/\/ Catalog and linking/);
  assert.match(api,/await verifyWabaPhone\(wabaId, wa\)/);
  assert.match(api,/tx.update\(ref, \{'integrations.whatsapp.wabaId':wabaId\}\)/);
  assert.match(api,/t.status === 'APPROVED' && t.category === expectedCategory/);
  assert.match(ui,/marketingTemplates.map\(t => <option/);
  assert.match(ui,/utilityTemplates.map\(t => <option/);
  assert.doesNotMatch(ui,/<option value="velo_/);
  assert.doesNotMatch(ui,/Função de importação em lote será ativada em breve/);
  assert.match(admin,/<WhatsAppTemplateCatalog key=\{storeId\} storeId=\{storeId\}/);
});

test('variáveis posicionais reais de cada loja, sem nomes fixos; inválidos bloqueados',()=>{
 const tpl=normalizeMetaTemplate(template('pedido_luisa','UTILITY','APPROVED',[{type:'BODY',text:'Oi {{1}}, pedido {{2}}.'}]));
 assert.equal(canSendCatalogTemplate(tpl,'UTILITY','acailuisa'),true);
 assert.equal(validCatalogVariables(tpl,['Ana','123']),true);
 assert.equal(renderCatalogBody(tpl,['Ana','123']),'Oi Ana, pedido 123.');
 for(const vars of [[],['Ana'],['Ana',''],['Ana','123\n456'],[1,'123']])assert.equal(validCatalogVariables(tpl,vars),false);
 assert.equal(canSendCatalogTemplate({...tpl,status:'PENDING'},'UTILITY','acailuisa'),false);
 assert.equal(canSendCatalogTemplate({...tpl,category:'MARKETING'},'UTILITY','acailuisa'),false);
 assert.equal(normalizeMetaTemplate(template('gap','UTILITY','APPROVED',[{type:'BODY',text:'{{2}}'}])).unsupported,true);
 assert.equal(normalizeMetaTemplate(template('named','UTILITY','APPROVED',[{type:'BODY',text:'{{nome}}'}])).unsupported,true);
 assert.equal(canSendCatalogTemplate({...tpl,name:'velo_momentos_bebidas',category:'MARKETING',bodyVariableCount:1},'MARKETING','acailuisa'),false);
 assert.equal(catalogChatKey('5551991234567'),'51991234567');
});
test('envio individual valida catálogo e não usa failover; botão direto e atualização de status',()=>{
 const api=readFileSync(new URL('../api/index.js',import.meta.url),'utf8');
 const ui=readFileSync(new URL('../src/components/AdminChat.jsx',import.meta.url),'utf8');
 const catalog=readFileSync(new URL('../src/components/WhatsAppTemplateCatalog.jsx',import.meta.url),'utf8');
 assert.match(api,/\['broadcast', 'broadcast_reactivation', 'send_catalog_template', 'send_template'\]/);
 assert.match(api,/validCatalogVariables\(selected,vars\)/);
 assert.match(api,/sendMessageToMeta\(safePhone, templateName, 'pt_BR', templateVariables, \{ allowFailover: false \}\)/);
 assert.match(ui,/openUtilityModel\(activeChat\)/);
 assert.match(ui,/variables: utilityVariables/);
 assert.match(catalog,/setInterval/);
});

test('seletores de envio oferecem apenas modelos aprovados e suportados; status permanece consultável',()=>{const ui=readFileSync(new URL('../src/components/AdminChat.jsx',import.meta.url),'utf8');assert.match(ui,/utilityTemplates = templateCatalog.templates.filter\(t => canSendCatalogTemplate/);assert.match(ui,/marketingTemplates = templateCatalog.templates.filter\(t => canSendCatalogTemplate/);assert.match(ui,/catalog=\{templateCatalog\} showList/);});
