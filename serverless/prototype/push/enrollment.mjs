import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest();
const maxPending = 5;
const keyLength = (value, length) => typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value) &&
  Buffer.from(value,'base64url').length === length;

// This adapter is for synthetic, isolated use. It never returns a destination
// to the signed-in client. The independent transport receives the challenge.
export function createEnrollment({ verifySession, sendChallenge, providerOrigins, clock=Date.now }) {
  const pending = new Map(), active = new Map();

  async function identity(token) {
    const session = await verifySession(token);
    if (!session?.uid || !session.id) throw Error('Unauthorized device session');
    return session;
  }
  function validate(subscription) {
    const url = new URL(subscription.endpoint);
    const keys = subscription.keys;
    if (url.protocol !== 'https:' || url.username || url.password || url.hash || !providerOrigins.has(url.origin) ||
        !keyLength(keys?.auth,16) || !keyLength(keys?.p256dh,65) || Buffer.from(keys.p256dh,'base64url')[0]!==4) {
      throw Error('Invalid subscription');
    }
    return {endpoint:url.href,keys:{p256dh:keys.p256dh,auth:keys.auth}};
  }
  function matching(record, session) {
    return record?.uid===session.uid && record.sessionId===session.id;
  }

  return {
    async begin(token, subscription, deviceId) {
      const session = await identity(token);
      const destination = validate(subscription);
      const current = deviceId ? active.get(deviceId) : null;
      if (deviceId && !matching(current,session)) throw Error('Unknown device');
      const now = clock();
      for (const [id,record] of pending) if (record.expiresAt <= now) pending.delete(id);
      if ([...pending.values()].filter(record=>matching(record,session)).length>=maxPending) throw Error('Too many pending devices');
      const id = randomUUID(), secret = randomBytes(24).toString('base64url');
      pending.set(id,{uid:session.uid,sessionId:session.id,id:deviceId??randomUUID(),
        generation:current?.generation??0,destination,challenge:digest(secret),expiresAt:now+300000});
      try {
        await sendChallenge(destination,{id,secret});
      } catch (error) {
        pending.delete(id);
        throw error;
      }
      return {challengeId:id};
    },
    async confirm(token, id, proof) {
      const session = await identity(token);
      const entry = pending.get(id);
      if (!matching(entry,session) || entry.expiresAt<=clock() || !keyLength(proof,24) ||
          !timingSafeEqual(digest(proof),entry.challenge) ||
          (active.get(entry.id)?.generation??0)!==entry.generation) throw Error('Invalid device confirmation');
      pending.delete(id);
      const { uid,sessionId,destination } = entry;
      const device = {id:entry.id,generation:entry.generation+1};
      active.set(device.id,{...device,uid,sessionId,destination});
      return device;
    },
    async remove(token,id) {
      const user = await identity(token);
      if (!matching(active.get(id),user)) return false;
      active.delete(id);
      for(const [key,record] of pending) if(record.id===id) pending.delete(key);
      return true;
    },
    async signOut(token) {
      const user = await identity(token);
      for(const [id,record] of pending) if (matching(record,user)) pending.delete(id);
      for(const [id,record] of active) if (matching(record,user)) active.delete(id);
    },
    // Trusted dispatch use only. Missing or renewed generations deny sends.
    resolve(uid, { id,generation }) {
      const record = active.get(id);
      return record?.uid===uid && record.generation===generation
        ? structuredClone(record.destination) : null;
    },
  };
}
