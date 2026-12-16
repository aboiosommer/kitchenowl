import test from 'node:test';
import assert from 'node:assert/strict';
import { registerPushHandlers } from './worker.mjs';

test('isolated worker validates synthetic push and opens only its own signed-in application',async()=>{
  const callbacks=new Map(), shown=[], opened=[];
  const scope='http://127.0.0.1:4173/';
  registerPushHandlers({
    addEventListener: (name,callback)=>callbacks.set(name,callback),
    registration: {scope, async showNotification(title,options) {shown.push({title,...options});}},
    clients: {async openWindow(url) {opened.push(url);}},
  });
  const promises=[];
  const waitUntil=promise=>promises.push(promise);
  callbacks.get('push')({waitUntil,data:{json:()=>({version:1,id:'unknown'})}});
  callbacks.get('push')({waitUntil,data:{json:()=>({version:1,id:'a'.repeat(64),body:'private',route:'https://example.test'})}});
  let closed=false;
  callbacks.get('notificationclick')({waitUntil,notification:{tag:shown[0].tag,close(){closed=true;}}});
  await Promise.all(promises);
  assert.equal(shown.length,1);
  assert.equal(shown[0].body,'لديك تحديث جديد.');
  assert.equal(shown[0].renotify,false);
  assert.deepEqual(opened,[scope]);
  assert.equal(closed,true);
});
