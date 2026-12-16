import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, deleteField, doc, getDoc, getDocs, limit, orderBy, query, serverTimestamp, setDoc, startAfter, updateDoc, where, writeBatch } from 'firebase/firestore';
import { actOnShoppingItem, saveShoppingItem } from '../public/purchases.js';
import { cleanDisplayName, cleanHouseholdUsername, profileTone, saveDisplayName } from '../public/profiles.js';

const home='households/home';
let env;
const person = uid => env.authenticatedContext(uid).firestore();
const profile = (db,uid,household='home') => doc(db,'households',household,'profiles',uid);
const activity = (db,itemId) => doc(db,home,'activity',itemId);

before(async()=>{
  const rules=await readFile(new URL('../firestore.rules',import.meta.url),'utf8');
  env=await initializeTestEnvironment({projectId:'demo-manzil', firestore:{rules}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context=>{
    await setDoc(doc(context.firestore(),home),{memberUids:['owner','partner']});
  });
});
after(async()=>{ await env?.cleanup(); });

test('display names support Arabic, remain private, and cannot modify role or ownership', async()=>{
  assert.equal(cleanDisplayName('  نُور  الهدى  '),'نُور الهدى');
  assert.equal(cleanDisplayName('أكرم\u202e'),'');
  assert.equal(cleanDisplayName('account@example.test'),'');
  assert.equal(profileTone('owner'),profileTone('owner'));
  const owner=person('owner'), partner=person('partner'), outsider=person('visitor');
  const anonymous=env.unauthenticatedContext().firestore();
  assert.equal(cleanHouseholdUsername(' Noor_12 '),'noor_12');
  assert.equal(cleanHouseholdUsername('name@example.test'),'');
  await saveDisplayName(owner,'owner','نُور الهدى','noor_12');
  await saveDisplayName(partner,'partner','راشد');
  const original=(await getDoc(profile(owner,'owner'))).data();
  assert.equal(original.displayName,'نُور الهدى');
  assert.equal(original.username,'noor_12');
  assert.equal((await getDoc(profile(owner,'partner'))).data().displayName,'راشد');
  await assertFails(getDoc(profile(outsider,'owner')));
  await assertFails(getDoc(profile(anonymous,'owner')));
  await assertFails(getDoc(profile(owner,'owner','other')));
  await assertFails(getDocs(collection(owner,home,'profiles')));
  await assertSucceeds(getDocs(query(collection(owner,home,'profiles'),limit(50))));
  await assertFails(updateDoc(profile(partner,'owner'),{displayName:'راشد',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(profile(owner,'owner'),{role:'owner',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(profile(owner,'owner'),{displayName:'a\u202e',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(profile(owner,'owner'),{displayName:'أحمد '.repeat(20),updatedAt:serverTimestamp()}));
  await saveDisplayName(owner,'owner','نور');
  const edited=(await getDoc(profile(owner,'owner'))).data();
  assert.equal(edited.displayName,'نور');
  assert.equal(edited.username,'noor_12');
  await assertFails(updateDoc(profile(owner,'owner'),{username:'owner@example.test',updatedAt:serverTimestamp()}));
  await saveDisplayName(owner,'owner','نور',null);
  assert.equal((await getDoc(profile(owner,'owner'))).data().username,null);
  assert.ok(edited.createdAt.isEqual(original.createdAt));
  assert.ok(edited.updatedAt.toMillis()>=original.updatedAt.toMillis());
});

test('actor snapshots, edit details, and attribution remain immutable across profile updates',async()=>{
  const owner=person('owner'), partner=person('partner');
  const rice=doc(owner,home,'items','profile-rice');
  await saveDisplayName(owner,'owner','هدى');
  await saveDisplayName(partner,'partner','راشد');
  assert.equal(await saveShoppingItem(owner,rice,{name:'أرز',category:'أساسيات'},{quantity:1,unit:'كغ'},'owner'),'added');
  const added=(await getDoc(rice)).data();
  const addedRef=activity(owner,added.eventId);
  assert.equal((await getDoc(addedRef)).data().actorName,'هدى');
  assert.deepEqual(added.lastChange,{uid:'owner',name:'هدى',kind:'added',revision:1});
  await saveDisplayName(owner,'owner','نور');
  assert.equal((await getDoc(addedRef)).data().actorName,'هدى');
  assert.equal(await actOnShoppingItem(partner,doc(partner,rice.path),'partner',added,'edited',{
    quantity:2,unit:'عبوة',priority:'urgent',notes:'عند الحاجة',
  }),'edited');
  const edited=(await getDoc(rice)).data();
  const editedRef=activity(owner,edited.eventId);
  const event=(await getDoc(editedRef)).data();
  assert.equal(event.actorUid,'partner');
  assert.equal(event.actorName,'راشد');
  assert.deepEqual(event.changes,{previousPriority:'normal',priority:'urgent',previousNote:'',note:'عند الحاجة'});
  await assertFails(updateDoc(editedRef,{actorName:'هدى'}));
  await assertFails(updateDoc(rice,{lastChange:{...edited.lastChange,name:'هدى'}}));
  const forgedItem=doc(owner,home,'items','forged-snapshot-check');
  const eventId='10000000000000000000';
  const stamp=serverTimestamp();
  const item={name:'تمرين',category:'أساسيات',quantity:1,unit:'عبوة',addedBy:'owner',status:'pending',
    completedBy:null,priority:'normal',notes:'',postponement:null,cancellation:null,spending:null,
    updatedAt:stamp,eventId,cycle:'20000000000000000000',revision:1,
    lastChange:{uid:'owner',name:'راشد',kind:'added',revision:1}};
  const wrongSnapshot=writeBatch(owner);
  wrongSnapshot.set(forgedItem,item);
  wrongSnapshot.set(activity(owner,eventId),{itemId:forgedItem.id,itemName:item.name,cycle:item.cycle,revision:1,
    actorUid:'owner',actorName:'راشد',at:stamp,kind:'added',from:null,to:'pending',
    previousQuantity:null,quantity:1,previousUnit:null,unit:'عبوة',priority:'normal',
    postponement:null,cancellation:null,spending:null});
  await assertFails(wrongSnapshot.commit());
  const riceForPartner=doc(partner,rice.path);
  await actOnShoppingItem(partner,riceForPartner,'partner',edited,'postponed',{reason:'في الأسبوع القادم'});
  const postponed=(await getDoc(rice)).data();
  assert.equal((await getDoc(activity(owner,postponed.eventId))).data().actorName,'راشد');
  await actOnShoppingItem(owner,rice,'owner',postponed,'restored');
  const restored=(await getDoc(rice)).data();
  assert.equal((await getDoc(activity(owner,restored.eventId))).data().actorName,'نور');
  await actOnShoppingItem(partner,riceForPartner,'partner',restored,'completed');
  const completed=(await getDoc(rice)).data();
  assert.equal(completed.completedBy,'partner');
  assert.equal((await getDoc(activity(owner,completed.eventId))).data().actorName,'راشد');
  await actOnShoppingItem(owner,rice,'owner',completed,'undone');
  const undone=(await getDoc(rice)).data();
  assert.equal((await getDoc(activity(owner,undone.eventId))).data().actorName,'نور');
  await actOnShoppingItem(owner,rice,'owner',undone,'cancelled',{reason:'unneeded'});
  const cancelled=(await getDoc(rice)).data();
  assert.equal((await getDoc(activity(owner,cancelled.eventId))).data().actorName,'نور');
});

test('scope pagination returns item history behind more recent unrelated activity', async()=>{
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    const batch=writeBatch(db);
    for (let index=0;index<45;index++) {
      batch.set(activity(db,'seed-'+index),{
        itemId:index<21?'older-item':'other-item',
        at:new Date(2026,0,index+1),
      });
    }
    await batch.commit();
  });
  const feed=collection(person('owner'),home,'activity');
  const scope=[where('itemId','==','older-item'),orderBy('at','desc')];
  const first=await getDocs(query(feed,...scope,limit(20)));
  assert.equal(first.size,20);
  assert.ok(first.docs.every(row=>row.data().itemId==='older-item'));
  const next=await getDocs(query(feed,...scope,startAfter(first.docs.at(-1)),limit(20)));
  assert.equal(next.size,1);
  assert.equal(next.docs[0].id,'seed-0');
});

test('removed members lose live access and historical snapshots remain visible in the household',async()=>{
  await env.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    await updateDoc(doc(db,home),{accessMode:'roster-required'});
    await setDoc(doc(db,home,'access','roster'),{
      schema:1,ownerUid:'owner',lastChangedUid:'owner',updatedAt:serverTimestamp(),
      members:{owner:{name:'Owner',role:'owner',invitationId:null},partner:{name:'Partner',role:'member',invitationId:null}},
    });
  });
  const owner=person('owner'), partner=person('partner');
  const item=doc(partner,home,'items','former-member-item');
  await saveDisplayName(partner,'partner','راشد');
  assert.equal(await saveShoppingItem(partner,item,{name:'قهوة',category:'أساسيات'},{quantity:1,unit:'عبوة'},'partner'),'added');
  const record=(await getDoc(item)).data();
  const oldEvent=activity(owner,record.eventId);
  await updateDoc(doc(owner,home,'access','roster'),'members.partner',deleteField(),
    'lastChangedUid','partner','updatedAt',serverTimestamp());
  await assertFails(getDoc(profile(partner,'partner')));
  await assertFails(updateDoc(profile(partner,'partner'),{displayName:'اسم آخر',updatedAt:serverTimestamp()}));
  assert.equal((await getDoc(oldEvent)).data().actorName,'راشد');
  assert.equal((await getDoc(oldEvent)).data().actorUid,'partner');
});

test('cached clients can still complete existing profile-attributed items with sealed legacy events',async()=>{
  const owner=person('owner');
  const item=doc(owner,home,'items','legacy-client-update');
  await saveDisplayName(owner,'owner','نور');
  assert.equal(await saveShoppingItem(owner,item,{name:'شاي',category:'أساسيات'},{quantity:1,unit:'عبوة'},'owner'),'added');
  const before=(await getDoc(item)).data();
  const eventId='70000000000000000000';
  const stamp=serverTimestamp();
  const next={...before, status:'completed',completedBy:'owner',revision:before.revision+1,eventId,updatedAt:stamp};
  const previousClient=writeBatch(owner);
  previousClient.set(item,next);
  previousClient.set(activity(owner,eventId),{
    itemId:item.id,itemName:next.name,cycle:next.cycle,revision:next.revision,
    actorUid:'owner',at:stamp,kind:'completed',from:'pending',to:'completed',
    previousQuantity:before.quantity,quantity:next.quantity,previousUnit:before.unit,unit:next.unit,
    priority:next.priority,postponement:null,cancellation:null,spending:null,
  });
  await assertSucceeds(previousClient.commit());
  const saved=(await getDoc(item)).data();
  assert.equal(saved.completedBy,'owner');
  assert.equal(saved.lastChange.revision,1);
  assert.equal((await getDoc(activity(owner,eventId))).data().actorUid,'owner');
});
