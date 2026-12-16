import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAuthorizedNotice, stageDueReminders } from './projection.mjs';

test('same-origin notices resolve only for the assigned authenticated current member',async()=>{
  const ref='b'.repeat(64);
  let current=true;
  const deps={
    clock:()=>100,verifySession:async token=>({uid:token}),
    readRecord:async()=>({household:'family',item:'milk',expiresAt:120,recipient:'member'}),
    isMember:async(h,uid)=>current && h==='family' && uid==='member',
  };
  assert.equal(await resolveAuthorizedNotice(deps,'member',ref),'/?household=family&item=milk');
  assert.equal(await resolveAuthorizedNotice(deps,'other',ref),'/');
  assert.equal(await resolveAuthorizedNotice(deps,'member','https://example.test'),'/');
  current=false;
  assert.equal(await resolveAuthorizedNotice(deps,'member',ref),'/');
});

test('scheduler stages only bounded committed due reminders and deduplicates the same revision',async()=>{
  const rows=new Map(), now=2_000_000;
  const data={household:'family',item:'milk',revision:4,status:'postponed',dueAt:now-1};
  const adapter={
    readDue:async ({limit})=>{
      assert.equal(limit,50);
      return [data,{...data,status:'completed'},{...data,item:'expired',dueAt:now-900001},
        {...data,item:'future',dueAt:now+1}];
    },
    saveCommitted:async e=>{if(rows.has(e.id))return false;rows.set(e.id,e);return true;},
  };
  assert.equal(await stageDueReminders(adapter,now),1);
  assert.equal(await stageDueReminders(adapter,now),0);
  const [event]=rows.values();
  assert.equal(event.kind,'due');
  assert.equal(event.committedAt,data.dueAt);
});
