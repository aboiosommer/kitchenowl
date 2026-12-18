import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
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
function issueInvite(db, root, id, email, creator, displayName='Invitee') {
  const batch=writeBatch(db);
  const marker={inviteId:id,updatedAt:serverTimestamp()};
  const hash=createHash('sha256').update(email).digest('hex').toUpperCase();
  batch.set(path(db,root,'invitations/'+id),{schema:1,email,displayName,state:'pending',
    recipientUid:null,createdBy:creator,createdAt:serverTimestamp(),updatedAt:serverTimestamp(),
    expiresAt:Timestamp.fromMillis(Date.now()+60000)});
  batch.set(path(db,root,'invitationLocks/'+hash),marker);
  batch.set(path(db,root,'invitationControls/rate'),marker);
  return batch.commit();
}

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
  await issueInvite(owner,west,inviteId,'invitee@example.test','west-owner');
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

  function create(db, id) {
    const batch=writeBatch(db);
    const target='households/'+id;
    batch.set(path(db,target,'access/roster'),roster('founder',{founder:actor('Founder','owner')}));
    batch.set(path(db,target,'settings/profile'),{name:'بيت المزرعة',updatedAt:serverTimestamp()});
    batch.set(doc(db,'householdDirectories/founder'),{householdIds:[id],updatedAt:serverTimestamp()});
    return batch.commit();
  }
  await assertFails(create(founder,newHouseholdId));
  await assertFails(setDoc(doc(founder,'householdCreationPermits/founder'),{householdId:newHouseholdId}));
  await env.withSecurityRulesDisabled(c=>setDoc(doc(c.firestore(),'householdCreationPermits/founder'),{
    householdId:newHouseholdId,
  }));
  await assertFails(create(founder,'H'.repeat(19)+'2'));
  await assertFails(setDoc(path(founder,newRoot,'access/roster'),roster('founder',{founder:actor('Founder','owner')})));
  await assertSucceeds(create(founder,newHouseholdId));
  assert.deepEqual((await discoverHouseholds(founder, 'founder')).map(h => h.id), [newHouseholdId]);

  // Last owner cannot leave
  await assertFails(updateDoc(path(founder, newRoot, 'access/roster'),
    'members.founder', deleteField(), 'lastChangedUid', 'founder', 'updatedAt', serverTimestamp()));

  // Invitation rejection by verified recipient is terminal
  const rejInviteId = 'R'.repeat(20);
  await issueInvite(founder,newRoot,rejInviteId,'second@example.test','founder','Second');
  await assertSucceeds(updateDoc(path(second, newRoot, 'invitations/' + rejInviteId), {
    state: 'rejected', recipientUid: 'second', updatedAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(path(second, newRoot, 'invitations/' + rejInviteId), {
    state: 'requested', recipientUid: 'second', updatedAt: serverTimestamp(),
  }));

  // Invite + approve second user, then transfer ownership
  const okInviteId = 'K'.repeat(20);
  await assertFails(issueInvite(founder,newRoot,okInviteId,'second@example.test','founder','Second'));
  await env.withSecurityRulesDisabled(c=>updateDoc(path(c.firestore(),newRoot,'invitationControls/rate'),{
    updatedAt:Timestamp.fromMillis(0),
  }));
  await issueInvite(founder,newRoot,okInviteId,'second@example.test','founder','Second');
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

test('roster management requires a manager, and concurrent invitation creation cannot bypass the lock or cooldown', async () => {
  await env.clearFirestore();
  const owner=user('owner'), member=user('member');
  await env.withSecurityRulesDisabled(c=>setDoc(path(c.firestore(),east,'access/roster'),
    roster('owner',{owner:actor('Owner','owner'),member:actor('Member','member'),peer:actor('Peer','member')})));
  await assertFails(updateDoc(path(member,east,'access/roster'),
    'members.peer',deleteField(),'lastChangedUid','peer','updatedAt',serverTimestamp()));
  await assertFails(updateDoc(path(member,east,'access/roster'),
    'members.peer.name','Tampered','lastChangedUid','peer','updatedAt',serverTimestamp()));
  const email='same@example.test';
  const ids=['D'.repeat(20),'E'.repeat(20)];
  const outcomes=await Promise.allSettled(ids.map(id=>issueInvite(owner,east,id,email,'owner')));
  assert.equal(outcomes.filter(outcome=>outcome.status==='fulfilled').length,1);
  await assertFails(issueInvite(owner,east,'F'.repeat(20),'other@example.test','owner'));
  await env.withSecurityRulesDisabled(c=>updateDoc(path(c.firestore(),east,'invitationControls/rate'),{
    updatedAt:Timestamp.fromMillis(0),
  }));
  await assertFails(issueInvite(owner,east,'G'.repeat(20),email,'owner'));
  await assertSucceeds(issueInvite(owner,east,'H'.repeat(20),'other@example.test','owner'));
  const expiredId='I'.repeat(20);
  const fullId='J'.repeat(20);
  const guest=user('guest',{email,email_verified:true});
  await env.withSecurityRulesDisabled(async c=>{
    const db=c.firestore(), batch=writeBatch(db);
    const invite={schema:1,email,displayName:'Guest',state:'pending',recipientUid:null,
      createdBy:'owner',createdAt:serverTimestamp(),updatedAt:serverTimestamp()};
    const activeMembers={owner:actor('Owner','owner')};
    for (let i=1;i<=9;i++) activeMembers['member'+i]=actor('Member '+i,'member');
    batch.set(path(db,east,'access/roster'),roster('owner',activeMembers));
    batch.set(path(db,east,'invitations/'+expiredId),{...invite,expiresAt:Timestamp.fromMillis(0)});
    batch.set(path(db,east,'invitations/'+fullId),{...invite,state:'requested',recipientUid:'guest',
      expiresAt:Timestamp.fromMillis(Date.now()+60000)});
    await batch.commit();
  });
  await assertFails(getDoc(path(guest,east,'invitations/'+expiredId)));
  await assertFails(updateDoc(path(guest,east,'invitations/'+expiredId),
    {state:'requested',recipientUid:'guest',updatedAt:serverTimestamp()}));
  const approval=writeBatch(owner);
  approval.update(path(owner,east,'access/roster'),'members.guest',actor('Guest','member',fullId),
    'lastChangedUid','guest','updatedAt',serverTimestamp());
  approval.update(path(owner,east,'invitations/'+fullId),{state:'approved',updatedAt:serverTimestamp()});
  await assertFails(approval.commit());
  assert.equal((await getDoc(path(owner,east,'invitations/'+fullId))).data().state,'requested');
});
