import {test} from 'node:test';
import assert from 'node:assert/strict';
import {disposition, eligibleSlot, nextSlot, normalizePhone, offerMessage, whatsappLink} from '../src/lib/prospectWhatsApp.js';
test('normalizes Brazilian business numbers without guessing unsafe ones',()=>{
  assert.equal(normalizePhone('(48) 99603-0835'),'5548996030835');
  assert.equal(normalizePhone('55 48 3346-2692'),'554833462692');
  assert.equal(normalizePhone('(55) 99999-4321'),'5555999994321');
  for(const bad of ['+1 650 123 0000','0800 000 0000','https://wa.me/5548996030835','(48) 0000-0000'])assert.equal(normalizePhone(bad),'');
});
test('calendar follows off-peak window in Brasília, not device time',()=>{
  assert.equal(nextSlot(new Date('2026-12-03T15:00:00Z')),'2026-12-07T15:00');
  assert.equal(nextSlot(new Date('2026-12-07T17:59:00Z')),'2026-12-07T15:00');
  assert.equal(nextSlot(new Date('2026-12-07T18:12:00Z')),'2026-12-07T15:12');
  assert.equal(nextSlot(new Date('2026-12-09T20:00:00Z')),'2026-12-14T15:00');
  assert.equal(eligibleSlot('2026-12-07T17:00'),false);
  assert.equal(eligibleSlot('2026-12-07T15:99'),false);
  assert.equal(eligibleSlot('2026-11-31T15:00'),false);
});
test('requires saved matching phone, eligible slot, consent and no opt-out',()=>{
  const now=new Date('2026-12-07T18:00:00Z'), plan={phone:'5548996030835',message:'Oi',scheduledFor:'2026-12-07T15:00',consent:{source:'ligação',at:1}};
  const lead={status:'extracted',phone:'(48) 99603-0835',whatsappPlan:plan};
  assert.equal(disposition(lead,now),'ready');
  assert.equal(disposition(lead,new Date('2026-12-07T17:59:00Z')),'scheduled');
  assert.equal(disposition(lead,new Date('2026-12-07T21:00:00Z')),'scheduled');
  assert.equal(disposition({...lead,doNotContact:true},now),'blocked');
  assert.equal(disposition({...lead,status:'contacted'},now),'blocked');
  assert.equal(disposition({...lead,whatsappPlan:{...plan,consent:null}},now),'no-consent');
  assert.equal(disposition({...lead,phone:'(48) 98808-6145'},now),'unprepared');
});
test('prefills only a wa.me link; special characters are preserved as text',()=>{
  const m=offerMessage('Pico das Ostras','conversation')+' & \n#?';
  const link=new URL(whatsappLink('(48) 99603-0835',m));
  assert.equal(link.origin,'https://wa.me');
  assert.equal(link.pathname,'/5548996030835');
  assert.equal(link.searchParams.get('text'),m);
});

test('CRM buttons use manual links and never call a send endpoint',async()=>{
  const {readFileSync}=await import('node:fs');
  const page=readFileSync(new URL('../src/pages/ProspeccaoKanban.jsx',import.meta.url),'utf8');
  const form=readFileSync(new URL('../src/components/ProspectWhatsApp.jsx',import.meta.url),'utf8');
  assert.doesNotMatch(page+form,/whatsapp-send|send_template/);
  assert.match(page,/disposition\(lead,new Date\(\)\) !== 'ready'/);
  assert.match(form,/Marcar como enviado/);
  assert.match(form,/phone===normalizePhone\(lead.phone\)/);
});

