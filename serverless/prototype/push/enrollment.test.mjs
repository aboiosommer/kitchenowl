import test from 'node:test';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { createEnrollment } from './enrollment.mjs';

test('enrollment validates the destination and proof, scopes renewal and revokes on session sign-out', async () => {
  let now = 120;
  const delivered = new Map();
  const identities = new Map([['a',{uid:'alice',id:'session-a'}],['b',{uid:'bob',id:'session-b'}]]);
  const vault = createEnrollment({
    verifySession:async token=>identities.get(token), clock:()=>now,
    providerOrigins:new Set(['https://push.example.test']),
    sendChallenge:async (_destination, challenge)=>delivered.set(challenge.id,challenge.secret),
  });
  const device = createECDH('prime256v1'); device.generateKeys();
  const testSubscription = {endpoint:'https://push.example.test/one',
    keys:{auth:randomBytes(16).toString('base64url'),p256dh:device.getPublicKey().toString('base64url')}};
  await assert.rejects(vault.begin('unknown',testSubscription));
  await assert.rejects(vault.begin('a',{...testSubscription,endpoint:'https://unapproved.example.test/one'}));
  const {challengeId:id} = await vault.begin('a',testSubscription);
  await assert.rejects(vault.confirm('b',id,delivered.get(id)));
  await assert.rejects(vault.confirm('a',id,'bad'));
  const active = await vault.confirm('a',id,delivered.get(id));
  await assert.rejects(vault.confirm('a',id,delivered.get(id)));
  assert.deepEqual(vault.resolve('alice',active),testSubscription);
  assert.equal(vault.resolve('bob',active),null);
  assert.equal(await vault.remove('b',active.id),false);
  const renewed = await vault.begin('a',{...testSubscription,endpoint:'https://push.example.test/two'},active.id);
  const next = await vault.confirm('a',renewed.challengeId,delivered.get(renewed.challengeId));
  assert.equal(next.generation,active.generation+1);
  assert.equal(vault.resolve('alice',active),null);
  await vault.signOut('a');
  assert.equal(vault.resolve('alice',next),null);
  const expired = await vault.begin('a',testSubscription);
  now += 300001;
  await assert.rejects(vault.confirm('a',expired.challengeId,delivered.get(expired.challengeId)));
});
