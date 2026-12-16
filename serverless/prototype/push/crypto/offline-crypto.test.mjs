import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createECDH, createPublicKey, hkdfSync, randomBytes, verify } from 'node:crypto';
import webPush from 'web-push';

test('signs a scoped VAPID request and decrypts the generic RFC 8291 payload offline', () => {
  const endpoint = 'https://push.example.test/synthetic-recipient';
  const user = createECDH('prime256v1');
  const userKey = user.generateKeys(), auth = randomBytes(16);
  const vapid = webPush.generateVAPIDKeys();
  const payload = JSON.stringify({version:1,id:'a'.repeat(64),title:'منزل',body:'لديك تحديث جديد.'});
  const request = webPush.generateRequestDetails({
    endpoint, keys:{p256dh:userKey.toString('base64url'),auth:auth.toString('base64url')},
  },payload,{vapidDetails:{...vapid,subject:'mailto:push@example.test'},
    contentEncoding:'aes128gcm',TTL:90,topic:'a'.repeat(32)});
  assert.equal(request.endpoint,endpoint);
  assert.equal(request.headers['Content-Encoding'],'aes128gcm');
  assert.equal(Number(request.headers.TTL),90);
  assert.equal(request.headers.Topic,'a'.repeat(32));
  assert.equal(request.body.includes(Buffer.from(payload)),false);

  const [, jwt, encodedPublic] = /^vapid t=([^,]+), k=([^ ]+)$/.exec(request.headers.Authorization);
  assert.equal(encodedPublic,vapid.publicKey);
  const [header,claims,signature] = jwt.split('.');
  const publicBytes = Buffer.from(encodedPublic,'base64url');
  const verifier = createPublicKey({format:'jwk',key:{kty:'EC',crv:'P-256',
    x:publicBytes.subarray(1,33).toString('base64url'),y:publicBytes.subarray(33).toString('base64url')}});
  assert.equal(verify('sha256',Buffer.from(header+'.'+claims),{key:verifier,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64url')),true);
  const token = JSON.parse(Buffer.from(claims,'base64url'));
  assert.equal(token.aud,'https://push.example.test');
  assert.ok(token.exp > Date.now()/1000 && token.exp <= Date.now()/1000+86400);

  const record = request.body;
  const salt = record.subarray(0,16), keyEnd = 21 + record[20];
  const sender = record.subarray(21,keyEnd);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'),userKey,sender]);
  const ikm = hkdfSync('sha256',user.computeSecret(sender),auth,keyInfo,32);
  const key = hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\0'),16);
  const nonce = hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\0'),12);
  const decipher = createDecipheriv('aes-128-gcm',key,nonce);
  decipher.setAuthTag(record.subarray(-16));
  const clear = Buffer.concat([decipher.update(record.subarray(keyEnd,-16)),decipher.final()]);
  assert.equal(clear.at(-1),2);
  assert.equal(clear.subarray(0,-1).toString(),payload);
});
