import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { changeNotificationState, changeReleaseReadState, maximumReadIds, maximumReleaseReadIds,
  notificationFor, notificationIsRead, notificationReadState, notificationsForUser,
  releaseIsRead, releaseNotificationFor, releaseReadState } from '../public/notifications.js';
import { publishRelease, validateReleasePayload } from '../ops/publish-release.mjs';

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

test('release notifications enforce admin-only publication, per-user privacy, and idempotent read state', async () => {
  const alpha = user('alpha'), bravo = user('bravo'), anon = env.unauthenticatedContext().firestore();
  const relRef = doc(alpha, 'appReleases', 'v2-7-1');
  const publishedAt = Timestamp.fromMillis(Date.now() - 60000);
  const relDoc = {
    version: '2.7.1', publishedAt, active: true,
    titleAr: 'تحسين استقرار تسجيل الدخول',
    summaryAr: 'تم منع إرسال نموذج الدخول قبل اكتمال تهيئة الجلسة.',
  };
  await assertFails(setDoc(relRef, relDoc));
  await assertFails(setDoc(doc(anon, 'appReleases', 'v2-7-1'), relDoc));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), 'appReleases', 'v2-7-1'), relDoc));

  await assertFails(getDoc(doc(anon, 'appReleases', 'v2-7-1')));
  await assertSucceeds(getDoc(relRef));
  await assertSucceeds(getDocs(query(collection(alpha, 'appReleases'), limit(5))));
  await assertFails(deleteDoc(relRef));

  const parsed = releaseNotificationFor('v2-7-1', (await getDoc(relRef)).data());
  assert.equal(parsed?.version, '2.7.1');
  assert.equal(releaseNotificationFor('bad/id', relDoc), null);
  assert.equal(releaseNotificationFor('v2-7-1', { ...relDoc, active: false }), null);

  const alphaRelState = doc(alpha, 'users', 'alpha', 'appReleaseState', 'default');
  await assertFails(getDoc(doc(bravo, 'users', 'alpha', 'appReleaseState', 'default')));
  await assertFails(setDoc(doc(bravo, 'users', 'alpha', 'appReleaseState', 'default'), { through: null, readIds: 'v2-7-1' }));
  await assertFails(setDoc(alphaRelState, { through: Timestamp.fromMillis(Date.now() + 3600000), readIds: '' }));
  await assertFails(setDoc(alphaRelState, { through: null, readIds: Array(maximumReleaseReadIds + 1).fill('v2-7-1').join(',') }));

  await changeReleaseReadState(alpha, alphaRelState, { entry: parsed });
  await changeReleaseReadState(alpha, alphaRelState, { entry: parsed });
  const saved = releaseReadState((await getDoc(alphaRelState)).data());
  assert.deepEqual(saved.readIds, ['v2-7-1']);
  assert.equal(releaseIsRead(parsed, saved), true);

  await changeReleaseReadState(alpha, alphaRelState, { all: true });
  const markedAll = releaseReadState((await getDoc(alphaRelState)).data());
  assert.deepEqual(markedAll.readIds, []);
  assert.equal(releaseIsRead(parsed, markedAll), true);
  await assertFails(deleteDoc(alphaRelState));
});

test('publishRelease supports dry-run validation, idempotent retry, and rejects sensitive strings', async () => {
  const sample = {
    releaseId: 'v2-7-2-rel',
    version: '2.7.2',
    publishedAt: '2026-12-18T18:00:00Z',
    titleAr: 'إعلان اختباري للإصدار',
    summaryAr: 'تحسينات عامة في تجربة الاستخدام.',
    featuresAr: ['إشعارات الإصدارات الجديدة'],
    improvementsAr: ['تحسين استقرار الدخول'],
    fixesAr: ['إصلاح عرض البطاقات'],
  };
  const dry = await publishRelease(sample, { dryRun: true, emulator: true, project: 'demo-manzil' });
  assert.equal(dry.status, 'dry-run-valid');
  assert.throws(() => validateReleasePayload({ ...sample, summaryAr: 'leak households/home/items' }));
  assert.throws(() => validateReleasePayload({ ...sample, releaseId: 'INVALID/ID' }));

  const first = await publishRelease(sample, { emulator: true, project: 'demo-manzil' });
  assert.equal(first.status, 'published');
  const retry = await publishRelease(sample, { emulator: true, project: 'demo-manzil' });
  assert.equal(retry.status, 'already-published');
  await assert.rejects(() => publishRelease({ ...sample, summaryAr: 'changed' }, { emulator: true, project: 'demo-manzil' }));
});
