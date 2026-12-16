import { createHash } from 'node:crypto';

const categories = new Map(Object.entries({
  added: 'shopping', edited: 'edits', cancelled: 'edits', postponed: 'edits',
  restored: 'edits', repeated: 'shopping', completed: 'purchases', undone: 'purchases',
  due: 'reminders', invitation: 'invitations', membership: 'membership',
  receipt: 'receipts', budget: 'budgets',
}));
const expiration = 15 * 60_000;
const maxAttempts = 3;

function claimKey(event, recipient, device) {
  return createHash('sha256').update(JSON.stringify([
    event.household, event.id, recipient, device.id, device.generation,
  ])).digest('hex');
}

function quietHoursEnd(quiet, minute, now) {
  if (!quiet || quiet.start === quiet.end) return now;
  const duration = (quiet.end - quiet.start + 1440) % 1440;
  const elapsed = (minute - quiet.start + 1440) % 1440;
  if (elapsed >= duration) return now;
  return Math.floor(now / 60_000) * 60_000 + (duration - elapsed) * 60_000;
}

// Staging contract. Only the trusted source enumerates events, eligible members
// and devices. claim/settle must be atomic in an eventual durable implementation.
export async function dispatchCommittedEvent({ source, ledger, transport, now, eventRef }) {
  const event = await source.getCommitted(eventRef);
  const category = categories.get(event?.kind);
  if (!category || !Number.isSafeInteger(event.committedAt) || event.committedAt > now) return [];
  const expiresAt = event.committedAt + expiration;
  if (now >= expiresAt) return [];
  const results = [];
  for (const recipient of new Set(await source.getRecipients(event))) {
    for (const device of await source.getDevices(recipient)) {
      const key = claimKey(event, recipient, device);
      const claim = await ledger.claim(key, { now, expiresAt, maxAttempts });
      if (!claim) continue;
      let result = { status: 'suppressed' };
      const eligibility = await source.getDeliveryAuthorization(event, recipient, device);
      if (eligibility?.active && eligibility.preferences?.[category] === true &&
          (event.actor !== recipient || eligibility.preferences.self === true)) {
        const nextAttemptAt = quietHoursEnd(eligibility.quiet, eligibility.minute, now);
        if (nextAttemptAt > now) {
          if (nextAttemptAt < expiresAt) result = { status: 'deferred', nextAttemptAt };
        } else {
          // Provider responses are observations, never evidence of OS display.
          // Unknown outcome is terminal to avoid duplicating a delivered alert.
          result = { status: 'unknown' };
          let response;
          try {
            response = await transport.send(eligibility.destination, {
              version: 1, id: key, route: '/', title: 'منزل', body: 'لديك تحديث جديد.',
            }, { ttlSeconds: Math.floor((expiresAt - now) / 1000), topic: key.slice(0, 32) });
          } catch {
            response = null;
          }
          if (response?.accepted) result = { status: 'provider-accepted' };
          if (response?.gone) {
            await source.revokeDevice(recipient, device);
            result = { status: 'subscription-revoked' };
          }
          if (response?.retryAfterMs >= 0 && claim.attempt < maxAttempts) {
            const retryAt = now + Math.max(30_000 * claim.attempt, response.retryAfterMs);
            if (retryAt < expiresAt) result = { status: 'retry', nextAttemptAt: retryAt };
          }
        }
      }
      await ledger.settle(key, claim, result);
      results.push(result.status);
    }
  }
  return results;
}
