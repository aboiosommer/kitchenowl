import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

export function openDeliveryLedger(path) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA busy_timeout=2000;
    CREATE TABLE IF NOT EXISTS delivery_claims (
      delivery_key TEXT PRIMARY KEY,
      claim_token TEXT NOT NULL,
      attempt INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      next_attempt_at INTEGER,
      status TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS delivery_expiry ON delivery_claims(expires_at);
  `);
  const acquire = db.prepare(`
    INSERT INTO delivery_claims(delivery_key,claim_token,attempt,expires_at,next_attempt_at,status)
    VALUES(?, ?, 1, ?, NULL, 'claimed')
    ON CONFLICT(delivery_key) DO UPDATE SET
      claim_token=excluded.claim_token, attempt=delivery_claims.attempt+1,
      next_attempt_at=NULL, status='claimed'
    WHERE delivery_claims.status IN ('deferred','retry')
      AND delivery_claims.next_attempt_at <= ?
      AND delivery_claims.expires_at > ?
      AND delivery_claims.attempt < ?
    RETURNING attempt
  `);
  const complete = db.prepare(`
    UPDATE delivery_claims
    SET status=?, next_attempt_at=?, attempt=attempt-?
    WHERE delivery_key=? AND claim_token=? AND status='claimed'
  `);
  const pruneExpired = db.prepare('DELETE FROM delivery_claims WHERE expires_at <= ?');
  const validStatus = new Set(['deferred','retry','provider-accepted','subscription-revoked','suppressed','unknown']);

  return {
    claim(key, { now, expiresAt, maxAttempts }) {
      if (!/^[a-f\d]{64}$/.test(key) || !Number.isSafeInteger(now) || !Number.isSafeInteger(expiresAt) ||
          expiresAt <= now || !Number.isSafeInteger(maxAttempts) || maxAttempts < 1) return null;
      const token = randomUUID();
      const row = acquire.get(key, token, expiresAt, now, now, maxAttempts);
      return row ? { token, attempt: row.attempt } : null;
    },
    settle(key, claim, result) {
      if (!validStatus.has(result.status)) throw Error('Unknown delivery status');
      const waiting = result.status === 'deferred' || result.status === 'retry';
      if (waiting && !Number.isSafeInteger(result.nextAttemptAt)) throw Error('Missing retry timing');
      return complete.run(result.status, waiting ? result.nextAttemptAt : null,
        result.status === 'deferred' ? 1 : 0, key, claim.token).changes === 1;
    },
    prune(now) {
      if (!Number.isSafeInteger(now)) throw Error('Invalid expiry cutoff');
      return pruneExpired.run(now).changes;
    },
    close() { db.close(); },
  };
}
