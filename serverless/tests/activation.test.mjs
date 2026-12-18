import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { saveDisplayName } from '../public/profiles.js';
import { changeNotificationState } from '../public/notifications.js';
import { discoverHouseholds } from '../public/household-directory.js';
import { saveShoppingItem } from '../public/purchases.js';

const home='households/home', east='households/east', west='households/west';
const inviteId='ABCDEFGHIJKLMNOPQRST';
const actor=(name,role,invitationId=null)=>({name,role,invitationId});
const roster=(ownerUid,members)=>({schema:1,ownerUid,members,lastChangedUid:ownerUid,updatedAt:serverTimestamp()});
let env;
const user=(uid,claims)=>env.authenticatedContext(uid,claims).firestore();
const path=(db,root,relative)=>doc(db,root,relative);
const feed=(db,root)=>query(collection(db,root,'activity'),limit(21));

before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-manzil',firestore:{rules:await readFile('firestore.rules','utf8')}});
});
after(async()=>env?.cleanup());

test('a staged roster is private, the cutover preserves both accounts, and recovery never revives a removed member',async()=>{
  await env.clearFirestore();
  const primary=user('primary'), partner=user('partner'), stranger=user('stranger');
  const rosterRef=db=>path(db,home,'access/roster');
  const item=db=>path(db,home,'items/milk');
  const state=db=>path(db,home,'notificationState/partner');
  const original={primary:actor('Owner','owner'),partner:actor('Member','member')};
  const seededArchive={status:'completed',completedBy:'partner',quantity:2,unit:'عبوة'};
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore(),batch=writeBatch(db);
    batch.set(doc(db,home),{memberUids:['primary','partner']});
    batch.set(rosterRef(db),roster('stranger',{stranger:actor('Wrong owner','owner')}));
    batch.set(path(db,home,'items/milk/purchases/seeded'),seededArchive);
    await batch.commit();
  });
  await assertFails(getDoc(rosterRef(primary)));
  await assertFails(getDoc(item(stranger)));
  await assertFails(updateDoc(doc(primary,home),{accessMode:'roster-required'}));
  await assertFails(setDoc(path(stranger,home,'settings/profile'),{name:'Denied',updatedAt:serverTimestamp()}));
  await saveDisplayName(partner,'partner','عضو الاختبار');
  await changeNotificationState(partner,state(partner),{preferences:{shopping:false}});
  assert.equal(await saveShoppingItem(partner,item(partner),{name:'حليب',category:'ألبان'},{quantity:1,unit:'عبوة'},'partner'),'added');
  const expected=(await getDoc(item(primary))).data();
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore(),batch=writeBatch(db);
    batch.set(rosterRef(db),roster('primary',original));
    batch.update(doc(db,home),{accessMode:'roster-required'});
    await batch.commit();
  });
  assert.equal((await getDoc(rosterRef(primary))).data().members.primary.role,'owner');
  assert.equal((await getDoc(rosterRef(partner))).data().members.partner.role,'member');
  assert.deepEqual((await getDoc(item(partner))).data(),expected);
  assert.deepEqual((await getDoc(path(primary,home,'items/milk/purchases/seeded'))).data(),seededArchive);
  assert.equal((await getDoc(path(primary,home,'activity/'+expected.eventId))).data().actorName,'عضو الاختبار');
  assert.equal((await getDoc(state(partner))).data().preferences.shopping,false);
  await assertFails(getDoc(state(primary)));
  await assertFails(getDocs(feed(stranger,home)));
  await assertFails(getDoc(item(env.unauthenticatedContext().firestore())));
  await assertFails(updateDoc(rosterRef(partner),'members.partner.role','admin','lastChangedUid','partner','updatedAt',serverTimestamp()));
  await updateDoc(rosterRef(primary),'members.partner',deleteField(),'lastChangedUid','partner','updatedAt',serverTimestamp());
  await assertFails(getDoc(item(partner)));
  await env.withSecurityRulesDisabled(c=>deleteDoc(rosterRef(c.firestore())));
  await assertFails(getDoc(item(primary)));
  await assertFails(getDoc(item(partner)));
  await env.withSecurityRulesDisabled(c=>setDoc(rosterRef(c.firestore()),roster('primary',{primary:original.primary})));
  await assertSucceeds(getDoc(item(primary)));
  await assertFails(getDoc(item(partner)));
});

test('three household shapes isolate discovery, invitations, role changes and private notification settings',async()=>{
  await env.clearFirestore();
  const shared=user('shared'), owner=user('west-owner'), admin=user('west-admin');
  const guest=user('invitee',{email:'invitee@example.test',email_verified:true});
  const wrong=user('bad',{email:'invitee@example.test',email_verified:false});
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore(),batch=writeBatch(db);
    batch.set(doc(db,home),{memberUids:['legacy-a','legacy-b']});
    batch.set(path(db,east,'access/roster'),roster('shared',{shared:actor('East owner','owner'),partner:actor('East member','member')}));
    batch.set(path(db,west,'access/roster'),roster('west-owner',{'west-owner':actor('Parent','owner'),'west-admin':actor('Guardian','admin'),child:actor('Child','member')}));
    batch.set(path(db,'households/other','access/roster'),roster('other-owner',{'other-owner':actor('Other','owner'),shared:actor('Shared member','member')}));
    for(const root of [east,west,'households/other']){
      batch.set(path(db,root,'settings/profile'),{name:root,updatedAt:serverTimestamp()});
      batch.set(path(db,root,'items/only'),{name:'Fixture',status:'pending'});
    }
    batch.set(doc(db,'householdDirectories/shared'),{householdIds:['east','west','other']});
    await batch.commit();
  });
  assert.deepEqual((await discoverHouseholds(shared,'shared')).map(x=>x.id),['east','other']);
  await assertFails(getDoc(doc(owner,'householdDirectories/shared')));
  await assertFails(setDoc(doc(shared,'householdDirectories/shared'),{householdIds:['west']}));
  for(const pathName of ['items/only','activity/test','profiles/west-owner','notificationState/shared','receipts/test','budgets/test','barcodes/test']){
    await assertFails(getDoc(path(shared,west,pathName)));
  }
  await assertFails(getDocs(query(collection(shared,west,'items'),limit(10))));
  await assertFails(setDoc(path(shared,west,'items/test'),{name:'Denied'}));
  await assertFails(updateDoc(path(admin,west,'access/roster'),'members.west-owner',deleteField(),'lastChangedUid','west-owner','updatedAt',serverTimestamp()));
  await assertFails(updateDoc(path(admin,west,'access/roster'),'members.child.role','admin','lastChangedUid','child','updatedAt',serverTimestamp()));
  const invitation=db=>path(db,west,'invitations/'+inviteId);
  await setDoc(invitation(owner),{schema:1,email:'invitee@example.test',displayName:'Invitee',state:'pending',
    recipientUid:null,createdBy:'west-owner',createdAt:serverTimestamp(),updatedAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+60000)});
  await assertFails(updateDoc(invitation(wrong),{state:'requested',recipientUid:'bad',updatedAt:serverTimestamp()}));
  await updateDoc(invitation(guest),{state:'requested',recipientUid:'invitee',updatedAt:serverTimestamp()});
  await assertFails(getDoc(path(guest,west,'items/only')));
  const approve=writeBatch(admin);
  approve.update(path(admin,west,'access/roster'),'members.invitee',actor('Invitee','member',inviteId),'lastChangedUid','invitee','updatedAt',serverTimestamp());
  approve.update(invitation(admin),{state:'approved',updatedAt:serverTimestamp()});
  await approve.commit();
  await assertSucceeds(getDoc(path(guest,west,'items/only')));
  await changeNotificationState(shared,path(shared,east,'notificationState/shared'),{preferences:{shopping:false}});
  await changeNotificationState(shared,path(shared,'households/other','notificationState/shared'),{preferences:{shopping:true}});
  assert.equal((await getDoc(path(shared,east,'notificationState/shared'))).data().preferences.shopping,false);
  assert.equal((await getDoc(path(shared,'households/other','notificationState/shared'))).data().preferences.shopping,true);
});

test('controlled household creation, ownership transfer, self-leave, last-owner protection, and invitation rejection', async () => {
  await env.clearFirestore();
  const founder = user('founder', { email: 'founder@example.test', email_verified: true });
  const unverified = user('unverified', { email: 'unverified@example.test', email_verified: false });
  const second = user('second', { email: 'second@example.test', email_verified: true });
  const newHouseholdId = 'H'.repeat(20);
  const newRoot = 'households/' + newHouseholdId;

  // Unverified user or hijacking 'home' is denied
  await assertFails(setDoc(path(unverified, newRoot, 'access/roster'), {
    schema: 1, ownerUid: 'unverified', lastChangedUid: 'unverified', updatedAt: serverTimestamp(),
    members: { unverified: actor('Unverified', 'owner', null) },
  }));
  await assertFails(setDoc(path(founder, home, 'access/roster'), {
    schema: 1, ownerUid: 'founder', lastChangedUid: 'founder', updatedAt: serverTimestamp(),
    members: { founder: actor('Founder', 'owner', null) },
  }));

  // Verified founder creates secondary 20-char household and profile
  await assertSucceeds(setDoc(path(founder, newRoot, 'access/roster'), {
    schema: 1, ownerUid: 'founder', lastChangedUid: 'founder', updatedAt: serverTimestamp(),
    members: { founder: actor('Founder', 'owner', null) },
  }));
  await assertSucceeds(setDoc(path(founder, newRoot, 'settings/profile'), {
    name: 'بيت المزرعة', updatedAt: serverTimestamp(),
  }));
  await assertSucceeds(setDoc(doc(founder, 'householdDirectories/founder'), {
    householdIds: [newHouseholdId], updatedAt: serverTimestamp(),
  }));
  assert.deepEqual((await discoverHouseholds(founder, 'founder')).map(h => h.id), [newHouseholdId]);

  // Last owner cannot leave
  await assertFails(updateDoc(path(founder, newRoot, 'access/roster'),
    'members.founder', deleteField(), 'lastChangedUid', 'founder', 'updatedAt', serverTimestamp()));

  // Invitation rejection by verified recipient is terminal
  const rejInviteId = 'R'.repeat(20);
  await setDoc(path(founder, newRoot, 'invitations/' + rejInviteId), {
    schema: 1, email: 'second@example.test', displayName: 'Second', state: 'pending',
    recipientUid: null, createdBy: 'founder', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 60000),
  });
  await assertSucceeds(updateDoc(path(second, newRoot, 'invitations/' + rejInviteId), {
    state: 'rejected', recipientUid: 'second', updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(path(second, newRoot, 'invitations/' + rejInviteId), {
    state: 'requested', recipientUid: 'second', updatedAt: serverTimestamp(),
  }));

  // Invite + approve second user, then transfer ownership
  const okInviteId = 'K'.repeat(20);
  await setDoc(path(founder, newRoot, 'invitations/' + okInviteId), {
    schema: 1, email: 'second@example.test', displayName: 'Second', state: 'pending',
    recipientUid: null, createdBy: 'founder', createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 60000),
  });
  await assertSucceeds(updateDoc(path(second, newRoot, 'invitations/' + okInviteId), {
    state: 'requested', recipientUid: 'second', updatedAt: serverTimestamp(),
  }));
  const batch = writeBatch(founder);
  batch.update(path(founder, newRoot, 'access/roster'),
    'members.second', actor('Second', 'member', okInviteId), 'lastChangedUid', 'second', 'updatedAt', serverTimestamp());
  batch.update(path(founder, newRoot, 'invitations/' + okInviteId), { state: 'approved', updatedAt: serverTimestamp() });
  await assertSucceeds(batch.commit());

  // Non-owner cannot transfer ownership
  await assertFails(updateDoc(path(second, newRoot, 'access/roster'),
    'ownerUid', 'second', 'lastChangedUid', 'second', 'updatedAt', serverTimestamp(),
    'members.second', actor('Second', 'owner', okInviteId),
    'members.founder', actor('Founder', 'admin', null)));

  // Owner transfers ownership to second; founder becomes admin and can then self-leave
  await assertSucceeds(updateDoc(path(founder, newRoot, 'access/roster'),
    'ownerUid', 'second', 'lastChangedUid', 'second', 'updatedAt', serverTimestamp(),
    'members.second', actor('Second', 'owner', okInviteId),
    'members.founder', actor('Founder', 'admin', null)));
  await assertSucceeds(updateDoc(path(founder, newRoot, 'access/roster'),
    'members.founder', deleteField(), 'lastChangedUid', 'founder', 'updatedAt', serverTimestamp()));
  await assertFails(getDoc(path(founder, newRoot, 'settings/profile')));
});
