import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { handoffUnknownEnabled, isDeliveryTimingQuestion } from '../server/whatsappHandoff.js';

test('piloto Luísa: transbordo padrão, com opção de desligar', () => {
    assert.equal(handoffUnknownEnabled('acailuisa', {}), true);
    assert.equal(handoffUnknownEnabled('acailuisa', {handoffOnUnknown:false}), false);
    assert.equal(handoffUnknownEnabled('outra-loja', {}), false);
    assert.equal(handoffUnknownEnabled('outra-loja', {handoffOnUnknown:true}), true);
});

test('solicitação de entrega com hora deve ir para o humano', () => {
    assert.equal(isDeliveryTimingQuestion('Seria possível entregar até umas 18h15 aqui na praia?'), true);
    assert.equal(isDeliveryTimingQuestion('Vocês conseguem entregar amanhã?'), true);
    assert.equal(isDeliveryTimingQuestion('Quero um açaí de morango'), false);
    assert.equal(isDeliveryTimingQuestion('Menu'), false);
    assert.equal(isDeliveryTimingQuestion('Que horas abre?'), false);
});

test('webhook mantém pausa enquanto o transbordo estiver pendente', () => {
    const source = readFileSync(new URL('../api/index.js', import.meta.url), 'utf8');
    assert.match(source, /if \(sessionData\.handoffPending === true\) continue/);
    assert.match(source, /handoffUnknownMessage\(\)/);
    assert.match(source, /triggerInternalAlert = needsHuman/);
    assert.match(source, /isDeliveryTimingQuestionMessage\(incomingIntentText\)/);
});

test('envio de imagem valida configuração, upload e erro da Meta', () => {
    const source = readFileSync(new URL('../src/components/AdminChat.jsx', import.meta.url), 'utf8');
    assert.match(source, /const CLOUDINARY_CLOUD_NAME = import\.meta\.env\.VITE_CLOUDINARY_CLOUD_NAME/);
    assert.match(source, /if \(!res\.ok \|\| !data\.secure_url\)/);
    assert.match(source, /throw new Error\('A janela de atendimento de 24 horas expirou/);
    assert.match(source, /handoffPending: false/);
});
