import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDeliveryLedger } from './delivery-ledger.mjs';

test('durable claims survive a process restart, ignore stale completions and bound delivery retries', async () => {
  const base = await mkdtemp(join(tmpdir(),'manzil-push-qa-'));
  const file = join(base,'claims.sqlite');
  const key = 'a'.repeat(64);
  const expiredKey = 'b'.repeat(64);
  const options = now => ({now, expiresAt:300, maxAttempts:2});
  let first, second;
  try {
    first = openDeliveryLedger(file);
    second = openDeliveryLedger(file);
    const attempt = first.claim(key,options(10));
    assert.equal(attempt.attempt,1);
    assert.equal(second.claim(key,options(10)),null);
    assert.equal(first.settle(key,attempt,{status:'deferred',nextAttemptAt:60}),true);
    first.close();
    first = openDeliveryLedger(file);
    assert.equal(first.claim(key,options(59)),null);
    const resumed = second.claim(key,options(60));
    assert.equal(resumed.attempt,1);
    assert.equal(first.settle(key,attempt,{status:'provider-accepted'}),false);
    assert.equal(second.settle(key,resumed,{status:'retry',nextAttemptAt:100}),true);
    const last = first.claim(key,options(100));
    assert.equal(last.attempt,2);
    assert.equal(first.settle(key,last,{status:'provider-accepted'}),true);
    assert.equal(second.claim(key,options(150)),null);
    assert.equal(first.claim(expiredKey,options(301)),null);
    assert.equal(second.prune(300),1);
  } finally {
    first?.close();
    second?.close();
    for (const name of ['claims.sqlite','claims.sqlite-wal','claims.sqlite-shm','claims.sqlite-journal']) {
      await rm(join(base,name),{force:true});
    }
    await rmdir(base);
  }
});
