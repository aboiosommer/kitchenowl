import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { changeNotificationState, maximumReadIds, notificationFor, notificationIsRead,
  notificationReadState, notificationsForUser } from '../public/notifications.js';

const home='households/home';
let env;
const stateRef=(db,uid)=>doc(db,home,'notificationState',uid);
const user=uid=>env.authenticatedContext(uid).firestore();
const itemId='milk';
const at=Timestamp.fromMillis(1);
const events=[
  notificationFor('A'.repeat(20),{kind:'added',itemId,itemName:'حليب',actorUid:'alpha',actorName:'نور',at}),
  notificationFor('B'.repeat(20),{kind:'edited',itemId,itemName:'حليب',actorUid:'bravo',actorName:'راشد',at,quantity:2,previousQuantity:1}),
];
before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-manzil',firestore:{rules:await readFile('firestore.rules','utf8')}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),home),{memberUids:['alpha','bravo']}));
});
after(async()=>env?.cleanup());

test('notification categories retain immutable actor identities and mute self by default',()=>{
  const state=notificationReadState();
  assert.deepEqual(notificationsForUser(events,'alpha',state.preferences).map(row=>row.id),['B'.repeat(20)]);
  assert.equal(events[0].actorName,'نور');
  assert.equal(events[1].label,'تغيير الكمية أو الوحدة');
  assert.equal(notificationFor('A'.repeat(20),{kind:'bad',at}),null);
  assert.equal(notificationFor('A'.repeat(20),{kind:'added',itemId:'elsewhere/path',itemName:'x',at}),null);
  assert.deepEqual(notificationsForUser(events,'alpha',{...state.preferences,edits:false,self:true}).map(row=>row.id),['A'.repeat(20)]);
});

test('read state is private and persistent and merged when two devices mark different entries',async()=>{
  const alpha=user('alpha'), second=user('alpha'), bravo=user('bravo');
  await Promise.all([changeNotificationState(alpha,stateRef(alpha,'alpha'),{entry:events[0]}),
    changeNotificationState(second,stateRef(second,'alpha'),{entry:events[1]})]);
  const saved=notificationReadState((await getDoc(stateRef(alpha,'alpha'))).data());
  assert.deepEqual(new Set(saved.readIds),new Set(events.map(entry=>entry.id)));
  await changeNotificationState(alpha,stateRef(alpha,'alpha'),{entry:events[0]});
  assert.equal(notificationReadState((await getDoc(stateRef(alpha,'alpha'))).data()).readIds.length,2);
  await changeNotificationState(bravo,stateRef(bravo,'bravo'),{preferences:{edits:false}});
  assert.equal(notificationReadState((await getDoc(stateRef(bravo,'bravo'))).data()).preferences.edits,false);
  assert.deepEqual(notificationReadState((await getDoc(stateRef(bravo,'bravo'))).data()).readIds,[]);
  await changeNotificationState(second,stateRef(second,'alpha'),{all:true});
  const marked=notificationReadState((await getDoc(stateRef(alpha,'alpha'))).data());
  assert.ok(events.every(entry=>notificationIsRead(entry,marked)));
  assert.equal(notificationIsRead({...events[0],at:Timestamp.fromMillis(Date.now()+120000)},marked),false);
  assert.deepEqual(marked.readIds,[]);
});

test('rules reject other recipients, listing, forged records, oversized state, and invalid preference values',async()=>{
  const alpha=user('alpha'), outsider=user('visitor');
  const anon=env.unauthenticatedContext().firestore();
  const docData={through:null,readIds:'',preferences:{shopping:true,edits:true,purchases:true,self:false}};
  await assertFails(getDoc(stateRef(alpha,'bravo')));
  await assertFails(getDoc(stateRef(outsider,'alpha')));
  await assertFails(getDoc(stateRef(anon,'alpha')));
  await assertFails(getDocs(query(collection(alpha,home,'notificationState'),limit(2))));
  await assertFails(setDoc(stateRef(outsider,'visitor'),docData));
  await assertFails(setDoc(stateRef(alpha,'bravo'),docData));
  await assertFails(setDoc(doc(alpha,'households/elsewhere/notificationState/alpha'),docData));
  const own=stateRef(alpha,'alpha');
  const future=Timestamp.fromMillis(Date.now()+3600000);
  await assertFails(setDoc(own,{...docData,through:future}));
  await assertFails(setDoc(own,{...docData,through:serverTimestamp(),readIds:Array(maximumReadIds+1).fill('C'.repeat(20)).join(',')}));
  await assertFails(setDoc(own,{...docData,through:serverTimestamp(),readIds:'other/item'}));
  await assertFails(setDoc(own,{...docData,through:serverTimestamp(),preferences:{...docData.preferences,self:'false'}}));
  await assertFails(setDoc(own,{...docData,through:serverTimestamp(),household:'elsewhere'}));
  await assertFails(setDoc(own,docData));
  await assertSucceeds(setDoc(own,{...docData,through:serverTimestamp()}));
  await assertFails(deleteDoc(own));
  await assertFails(setDoc(doc(alpha,home,'notifications','a'),{actorUid:'bravo'}));
});

test('removed recipients cannot read or change their previous notification state',async()=>{
  const bravo=user('bravo');
  await assertSucceeds(getDoc(stateRef(bravo,'bravo')));
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),home),{memberUids:['alpha','replacement']}));
  await assertFails(getDoc(stateRef(bravo,'bravo')));
  await assertFails(changeNotificationState(bravo,stateRef(bravo,'bravo'),{all:true}));
});
