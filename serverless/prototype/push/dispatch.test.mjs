import test from 'node:test';
import assert from 'node:assert/strict';
import { dispatchCommittedEvent } from './dispatch.mjs';

const clock = 1_800_000_000_000;

function fixture() {
  const event = { id: 'committed-event', household: 'north', committedAt: clock - 5_000, kind: 'completed', actor: 'sender' };
  const devices = [{ id: 'phone', generation: 1 }, { id: 'tablet', generation: 1 }];
  const sent = [], revoked = [];
  const entries = new Map();
  const source = {
    async getCommitted(ref) { return ref === 'event-ref' ? event : null; },
    async getRecipients() { return ['recipient', 'recipient', 'revoked', 'sender']; },
    async getDevices() { return devices; },
    async getDeliveryAuthorization(_event, recipient, device) {
      if (recipient === 'revoked') return null;
      return { active: true, preferences: { purchases: true }, destination: recipient + ':' + device.id };
    },
    async revokeDevice(recipient, device) { revoked.push([recipient, device.id]); },
  };
  const ledger = {
    async claim(key, { now, expiresAt, maxAttempts }) {
      const previous = entries.get(key);
      if (previous && (!(previous.nextAttemptAt <= now) || previous.attempt >= maxAttempts)) return null;
      if (now >= expiresAt) return null;
      const attempt = (previous?.attempt ?? 0) + 1;
      entries.set(key, { attempt });
      return { attempt };
    },
    async settle(key, { attempt }, result) {
      entries.set(key, { ...result, attempt: result.status === 'deferred' ? attempt - 1 : attempt });
    },
  };
  const transport = { async send(destination, payload, options) {
    sent.push({ destination, payload, options });
    return { accepted: true };
  } };
  const run = options => dispatchCommittedEvent({ source, ledger, transport, now: clock, eventRef: 'event-ref', ...options });
  return { source, transport, run, sent, revoked, ledger };
}

test('uses committed events, rechecks recipients, sends generic alerts once per device and ignores request metadata', async () => {
  const f = fixture();
  assert.deepEqual(await f.run({ eventRef: 'unknown', recipient: 'intruder' }), []);
  await Promise.all([f.run({ recipient: 'intruder', payload: 'private' }), f.run()]);
  assert.deepEqual(f.sent.map(s => s.destination).sort(), ['recipient:phone', 'recipient:tablet']);
  assert.deepEqual(await f.run(), []);
  for (const delivery of f.sent) {
    assert.equal(delivery.payload.route, '/');
    assert.equal(delivery.payload.body, 'لديك تحديث جديد.');
    assert.equal(delivery.options.topic.length, 32);
    assert.equal(delivery.options.ttlSeconds, 895);
    assert.doesNotMatch(JSON.stringify(delivery.payload), /north|sender|private|committed-event/);
  }
});

test('rechecks revocation before a retry, invalidates gone devices and ignores expired events', async () => {
  const f = fixture();
  f.transport.send = async destination => destination.endsWith('phone') ? { retryAfterMs: 1 } : { gone: true };
  assert.ok((await f.run()).includes('retry'));
  assert.deepEqual(f.revoked, [['recipient', 'tablet']]);
  f.source.getDeliveryAuthorization = async () => null;
  assert.deepEqual(await f.run({ now: clock + 30_000 }), ['suppressed']);
  assert.deepEqual(await f.run({ now: clock + 15 * 60_000 }), []);
});

test('honors quiet hours across midnight and avoids retrying an ambiguous delivery', async () => {
  const f = fixture();
  f.source.getRecipients = async () => ['recipient'];
  f.source.getDevices = async () => [{ id: 'one', generation: 1 }];
  f.source.getDeliveryAuthorization = async () => ({
    active: true, preferences: { purchases: true }, destination: 'mock',
    minute: 2, quiet: { start: 1380, end: 3 },
  });
  assert.deepEqual(await f.run(), ['deferred']);
  assert.equal(f.sent.length, 0);
  f.source.getDeliveryAuthorization = async () => ({ active: true, preferences: { purchases: true }, destination: 'mock' });
  f.transport.send = async () => { throw Error('unknown delivery'); };
  assert.deepEqual(await f.run({ now: clock + 60_000 }), ['unknown']);
  assert.deepEqual(await f.run({ now: clock + 120_000 }), []);
});
