import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

let env;
const prefix='households/home';
const rosterPath=prefix+'/access/roster';
const inviteId='zzzzzzzzzzzzzzzzzzzz';
const invitePath=prefix+'/invitations/'+inviteId;

before(async()=>{
  env=await initializeTestEnvironment({projectId:'demo-manzil',firestore:{rules:readFileSync('firestore.rules','utf8')}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    const seed=(ownerUid,members)=>({schema:1,ownerUid,members,lastChangedUid:ownerUid,updatedAt:serverTimestamp()});
    await setDoc(doc(db,'households/home'),{memberUids:['owner','partner']});
    await setDoc(doc(db,rosterPath),seed('owner',{owner:{name:'Owner',role:'owner'},partner:{name:'Member',role:'member'}}));
    await setDoc(doc(db,'households/other/access/roster'),seed('offsite',{offsite:{name:'Other',role:'owner'}}));
  });
});
after(async()=>env?.cleanup());
const db=(uid,claims)=>env.authenticatedContext(uid,claims).firestore();

test('verified invitation, explicit activation, roles, removal, and household isolation',async()=>{
  const owner=db('owner'), member=db('partner'), outside=db('offsite');
  const email='invited@example.test';
  const verified=db('third',{email,email_verified:true});
  const unverified=db('before',{email,email_verified:false});
  const unrelated=db('other',{email:'elsewhere@example.test',email_verified:true});
  const change=(context,state,recipientUid)=>updateDoc(doc(context,invitePath),{state,recipientUid,updatedAt:serverTimestamp()});
  const invitation={schema:1,email,displayName:'Third member',createdBy:'owner',state:'pending',recipientUid:null,
    createdAt:serverTimestamp(),updatedAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+600_000)};
  await assertFails(getDoc(doc(outside,rosterPath)));
  await assertFails(getDoc(doc(owner,'households/other/access/roster')));
  await assertFails(setDoc(doc(member,invitePath),invitation));
  await assertSucceeds(setDoc(doc(owner,invitePath),invitation));
  await assertSucceeds(getDoc(doc(verified,invitePath)));
  await assertFails(getDoc(doc(verified,rosterPath)));
  await assertFails(getDoc(doc(unrelated,invitePath)));
  await assertFails(change(unrelated,'requested','other'));
  await assertFails(change(unverified,'requested','before'));
  await assertFails(change(verified,'requested','owner'));
  await assertSucceeds(change(verified,'requested','third'));
  await assertFails(getDoc(doc(verified,rosterPath)));
  const profile={name:'Third member',role:'member',invitationId:inviteId};
  const approve=writeBatch(owner);
  approve.update(doc(owner,rosterPath),{'members.third':profile,lastChangedUid:'third',updatedAt:serverTimestamp()});
  approve.update(doc(owner,invitePath),{state:'approved',updatedAt:serverTimestamp()});
  await assertSucceeds(approve.commit());
  assert.equal((await getDoc(doc(verified,rosterPath))).data().members.third.role,'member');
  await assertFails(change(verified,'requested','third'));
  const modify=(context,uid,key,value)=>updateDoc(doc(context,rosterPath),key,value,'lastChangedUid',uid,'updatedAt',serverTimestamp());
  await assertFails(modify(verified,'third','members.third.role','admin'));
  await assertFails(modify(owner,'owner','members.owner.role','member'));
  await assertFails(modify(owner,'third','ownerUid','third'));
  await assertSucceeds(modify(owner,'third','members.third.role','admin'));
  await assertFails(modify(verified,'owner','members.owner.role','member'));
  await assertFails(modify(verified,'partner','members.partner.role','admin'));
  const remove=(await import('firebase/firestore')).deleteField();
  await assertSucceeds(modify(verified,'partner','members.partner',remove));
  await assertFails(getDoc(doc(member,rosterPath)));
  await assertFails(getDoc(doc(member,prefix+'/items/legacy')));
  await assertFails(modify(verified,'partner','members.partner',{name:'Member',role:'member',invitationId:inviteId}));
});

test('approved receipt amounts, idempotency, void and household boundaries',async()=>{
  const owner=db('owner'), other=db('offsite');
  const line={label:'Milk',quantityMilli:1000,unit:'حبة',unitFils:250,discountFils:0,totalFils:250,genericId:null};
  const receipt={schema:1,retailer:'QA',day:'2026-12-01',currency:'KWD',lines:Array.from({length:10},()=>line),subtotalFils:2500,
    discountFils:0,feeFils:0,totalFils:2500,importedBy:'owner',createdAt:serverTimestamp(),status:'approved'};
  const id='a'.repeat(64), path=prefix+'/receipts/';
  await assertFails(setDoc(doc(owner,path+'b'.repeat(64)),{...receipt,totalFils:999}));
  await assertFails(setDoc(doc(owner,path+'c'.repeat(64)),{...receipt,importedBy:'offsite'}));
  await assertFails(setDoc(doc(owner,path+'d'.repeat(64)),{...receipt,rawPhoto:'synthetic image'}));
  await assertFails(setDoc(doc(other,path+'e'.repeat(64)),{...receipt,importedBy:'offsite'}));
  await assertSucceeds(setDoc(doc(owner,path+id),receipt));
  await assertFails(setDoc(doc(owner,path+id),receipt));
  await assertFails(getDoc(doc(other,path+id)));
  await assertFails(updateDoc(doc(owner,path+id),{totalFils:1}));
  await assertSucceeds(updateDoc(doc(owner,path+id),{status:'void',voidedAt:serverTimestamp(),voidedBy:'owner'}));
  assert.equal((await getDoc(doc(owner,path+id))).data().status,'void');
});
