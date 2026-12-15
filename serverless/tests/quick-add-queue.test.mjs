import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createQuickAddQueue } from '../public/quick-add-queue.js';

function deferred() {
  let resolve,reject;
  const promise=new Promise((accept,deny)=>{resolve=accept;reject=deny;});
  return {promise,resolve,reject};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function setup() {
  let online=true,session=1,counter=0;
  const requests=[],updates=[];
  const queue=createQuickAddQueue({
    submit:(entry,replay)=>{
      const request=deferred();
      requests.push({entry,replay,request});
      return request.promise;
    },
    identifier:()=>String(++counter),
    online:()=>online,
    active:identity=>identity===session,
    changed:entry=>updates.push([entry.id,entry.state]),
  });
  const command=id=>({ id,session,uid:'synthetic',product:{name:id},selection:{quantity:1,unit:'حبة'} });
  return {queue,requests,updates,command,setOnline:value=>{online=value;queue.connectionChanged();},
    clearSession:()=>{session++;queue.reset();}};
}

test('an immediate pending state admits different products and coalesces repeated taps',async()=>{
  const h=setup();
  try {
    const first=h.queue.add(h.command('milk'));
    assert.equal(h.queue.add(h.command('milk')),undefined);
    h.queue.add(h.command('bread'));
    assert.equal(h.requests.length,2);
    assert.deepEqual(h.updates,[['milk','saving'],['bread','saving']]);
    h.queue.confirm([{id:'milk',eventId:first}]);
    assert.equal(h.queue.values()[0].state,'synced');
    h.requests[0].request.reject(new Error('ack loss'));
    h.requests[1].request.resolve('added');
    await flush();
    assert.deepEqual(h.queue.values().map(item=>item.state),['synced','synced']);
  } finally {h.queue.reset();}
});

test('reconnection and retry preserve a single operation identity and never mark an unconfirmed write saved',async()=>{
  const h=setup();
  try {
    const operation=h.queue.add(h.command('rice'));
    h.setOnline(false);
    assert.equal(h.queue.values()[0].state,'waiting');
    h.requests[0].request.reject(Object.assign(new Error('network lost'),{code:'unavailable'}));
    await flush();
    h.queue.retry('rice');
    assert.equal(h.requests.length,1);
    h.setOnline(true);
    h.queue.retry('rice');
    assert.equal(h.requests.length,2);
    assert.equal(h.requests[1].entry.operationId,operation);
    assert.equal(h.requests[1].replay,true);
    h.requests[1].request.resolve('already-applied');
    await flush();
    assert.equal(h.queue.values()[0].state,'synced');
  } finally {h.queue.reset();}
});

test('a late result from a previous account cannot populate a new session',async()=>{
  const h=setup();
  try {
    h.queue.add(h.command('sensitive'));
    const before=h.updates.length;
    h.clearSession();
    h.requests[0].request.resolve('added');
    await flush();
    assert.equal(h.updates.length,before);
    assert.deepEqual(h.queue.values(),[]);
  } finally {h.queue.reset();}
});
