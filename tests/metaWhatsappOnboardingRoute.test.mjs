import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handleMetaWhatsAppSignup } from '../server/metaWhatsAppEmbeddedSignup.js';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const panel = read('../src/pages/AdminLegacy.jsx');
const api = read('../api/index.js');
test('painel oferece apenas a configuração oficial manual de WhatsApp', () => {
  assert.doesNotMatch(panel, /WhatsAppConnectionChoice/);
  assert.match(panel, /name: 'WhatsApp Oficial \(Cloud API\)'/);
  assert.match(panel, /key: 'phoneNumberId'/);
  assert.match(panel, /key: 'apiToken'/);
  assert.match(panel, /selectedIntegration.id === 'whatsapp' && integrationForm.phoneNumberId && integrationForm.apiToken/);
});
test('rota antiga encaminha de volta ao painel sem abrir autenticador', () => {
  assert.match(app, /path="\/admin\/whatsapp-meta" element=\{<Navigate to="\/admin" replace \/>\}/);
  assert.doesNotMatch(app, /WhatsAppMetaConnect/);
});
test('endpoint desativado não executa cadastro nem acessa o banco', async () => {
  for (const action of ['status','complete','register']) {
    let status, payload;
    const res={setHeader(){},status(n){status=n;return this},json(v){payload=v;return this}};
    await handleMetaWhatsAppSignup({method:'POST',body:{action,storeId:'acailuisa'}},res);
    assert.equal(status,410);
    assert.equal(payload.code,'embedded_signup_disabled');
  }
});
test('rotas existentes de WhatsApp permanecem no backend', () => {
  assert.match(api, /\/api\/whatsapp-webhook/);
  assert.match(api, /\/api\/whatsapp-send/);
  assert.match(api, /await findWhatsAppConnection\(db,phoneNumberId,/);
  const router = read('../server/whatsappMultistore.js');
  assert.match(router, /integrations\.whatsapp\.phoneNumberId/);
});
