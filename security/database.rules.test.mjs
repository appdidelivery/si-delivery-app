import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { ref, get, set, update, remove } from 'firebase/database';

const projectId = 'demo-velo-security';
let env;
before(async () => {
  // Refuse to run unless explicitly connected to the local emulator.
  assert.match(process.env.FIREBASE_DATABASE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):9000$/);
  env = await initializeTestEnvironment({
    projectId,
    database: { host: '127.0.0.1', port: 9000, rules: readFileSync(new URL('./database.rules.json', import.meta.url), 'utf8') }
  });
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.database();
    await set(ref(db, 'tracking/store-a/order-a'), { lat: -27.5, lng: -48.5 });
    await set(ref(db, 'tracking/store-b/order-b'), { lat: -27.6, lng: -48.6 });
  });
});
after(async () => { if (env) await env.cleanup(); });

test('anonymous users cannot read or change root, tracking, or individual locations', async () => {
  const db = env.unauthenticatedContext().database();
  for (const path of ['', 'tracking', 'tracking/store-a', 'tracking/store-a/order-a']) {
    const node = path === '' ? ref(db) : ref(db, path);
    await assertFails(get(node));
    await assertFails(set(node, { sample: true }));
    await assertFails(remove(node));
  }
});
test('authentication or an administrative claim alone does not grant direct tracking access', async () => {
  for (const [uid, claims] of [['buyer-a', {}], ['owner-a', {email_verified:true}], ['driver-a', {}], ['admin', {admin:true,email_verified:true}]]) {
    const db = env.authenticatedContext(uid, claims).database();
    for (const path of ['tracking/store-a/order-a', 'tracking/store-b/order-b']) {
      await assertFails(get(ref(db, path)));
      await assertFails(update(ref(db, path), { lat: 0 }));
      await assertFails(remove(ref(db, path)));
    }
  }
});
test('trusted server fixture can write and read isolated location paths', async () => {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.database();
    const a = ref(db, 'tracking/store-a/order-a');
    await assertSucceeds(update(a, { lat: -27.51 }));
    assert.equal((await get(a)).val().lat, -27.51);
    assert.equal((await get(ref(db, 'tracking/store-b/order-b'))).val().lat, -27.6);
  });
});
