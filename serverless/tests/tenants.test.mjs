import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, deleteField, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { changeNotificationState } from '../public/notifications.js';
import { discoverHouseholds } from '../public/household-directory.js';
import { saveDisplayName } from '../public/profiles.js';
import { reconcilePurchase, saveShoppingItem, transitionShoppingItem } from '../public/purchases.js';
import { commitReceipt, readMonth } from '../public/receipt-store.js';
import { favoriteStorageKey, readHouseholdRoute } from '../public/tenant-context.js';

const east='households/east';
const west='households/west';
const home='households/home';
const inviteId='abcdefghij0123456789';
const barcode='04006381333931';
const product={name:'حليب',category:'ألبان'};
const selection={quantity:1,unit:'حبة'};
const actor=(name,role)=>({name,role,invitationId:null});
const roster=(ownerUid,members)=>({schema:1,ownerUid,members,lastChangedUid:ownerUid,updatedAt:serverTimestamp()});
let environment;
const account=(uid,claims)=>environment.authenticatedContext(uid,claims).firestore();

before(async()=>{
  environment=await initializeTestEnvironment({projectId:'demo-manzil-tenants',firestore:{rules:readFileSync('firestore.rules','utf8')}});
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    await Promise.all([
      setDoc(doc(db,home),{memberUids:['original-owner','original-member']}),
      setDoc(doc(db,east,'access','roster'),roster('east-owner',{'east-owner':actor('East','owner'),shared:actor('Shared east','member')})),
      setDoc(doc(db,west,'access','roster'),roster('west-owner',{'west-owner':actor('West','owner'),shared:actor('Shared west','member')})),
      setDoc(doc(db,east,'settings','profile'),{name:'East test household'}),
      setDoc(doc(db,west,'settings','profile'),{name:'West test household'}),
    ]);
  });
});
after(async()=>environment?.cleanup());

test('route selection rejects ambiguous paths and isolates favorites while preserving legacy home data',()=>{
  assert.equal(readHouseholdRoute(''),'home');
  assert.equal(readHouseholdRoute('?household=east&item=milk'),'east');
  for(const input of ['?household=','?household=east%2Fwest','?household=..','?household=east&household=west','?household=_invalid']) {
    assert.equal(readHouseholdRoute(input),null);
  }
  assert.equal(favoriteStorageKey('home','shared'),'manzil-favorites-shared');
  assert.notEqual(favoriteStorageKey('east','shared'),favoriteStorageKey('west','shared'));
});

test('one UID has independent tenant profiles and activity while outsiders cannot read or query private areas',async()=>{
  const common=account('shared'), eastOwner=account('east-owner'), westOwner=account('west-owner');
  const platform=account('platform-operator',{platformAdmin:true});
  await saveDisplayName(common,'shared','عضو الشرق',undefined,east);
  await saveDisplayName(common,'shared','عضو الغرب',undefined,west);
  for(const [path,name,viewer] of [[east,'عضو الشرق',eastOwner],[west,'عضو الغرب',westOwner]]){
    const item=doc(common,path,'items','milk');
    assert.equal(await saveShoppingItem(common,item,product,selection,'shared'),'added');
    const data=(await getDoc(item)).data();
    const event=(await getDoc(doc(viewer,path,'activity',data.eventId))).data();
    assert.equal(event.actorUid,'shared');
    assert.equal(event.actorName,name);
    await assertSucceeds(getDoc(doc(viewer,path,'settings','profile')));
    await assertSucceeds(getDocs(query(collection(viewer,path,'activity'),limit(20))));
  }
  for(const user of [eastOwner,platform,environment.unauthenticatedContext().firestore()]){
    for(const path of ['items/milk','access/roster','settings/profile','profiles/shared','receipts/fixture','budgets/2026-12',
      'barcodes/'+barcode+'/history/fixture','items/milk/purchases/fixture','spendingLinks/milk/cycles/legacy',
      'notifications/inbox','notificationPreferences/shared']){
      await assertFails(getDoc(doc(user,west,path)));
    }
    for(const name of ['items','profiles','activity','receipts','barcodes','invitations','notifications']){
      await assertFails(getDocs(query(collection(user,west,name),limit(20))));
    }
  }
  await assertFails(getDocs(query(collectionGroup(common,'items'),limit(20))));
  await assert.rejects(saveDisplayName(eastOwner,'east-owner','اسم دخيل',undefined,west));
  await assert.rejects(saveShoppingItem(eastOwner,doc(eastOwner,west,'items','new'),product,selection,'east-owner'));
  await assertFails(setDoc(doc(platform,'households/north/access/roster'),roster('platform-operator',{'platform-operator':actor('Platform','owner')})));
});

test('exact commercial preference and receipt reconciliation use only evidence in the selected tenant',async()=>{
  const common=account('shared');
  const mapping={schema:1,genericId:'milk',format:'GTIN',value:'4006381333931',nameAr:'حليب',nameEn:'Milk',brand:'QA',
    variant:'Whole',netQuantity:1,netUnit:'لتر',packCount:1,source:'household-manual',createdBy:'shared',createdAt:serverTimestamp()};
  await setDoc(doc(common,east,'barcodes',barcode),mapping);
  const eastItem=doc(common,east,'items','milk');
  const westItem=doc(common,west,'items','milk');
  const exact={...selection,commercialPreference:{mode:'exact',packageId:barcode,acceptsAlternatives:false}};
  assert.equal(await transitionShoppingItem(common,westItem,'shared',(await getDoc(westItem)).data()),'completed');
  await assert.rejects(saveShoppingItem(common,westItem,product,exact,'shared',(await getDoc(westItem)).data()));
  const record={retailer:'Tenant QA',day:'2026-12-03',currency:'KWD',subtotalFils:500,totalFils:500,discountFils:0,feeFils:0,
    lines:[{label:'حليب',quantityMilli:1000,unit:'حبة',unitFils:500,discountFils:0,totalFils:500,genericId:'milk',commercialId:barcode}]};
  await assert.rejects(commitReceipt(common,collection(common,east,'receipts'),record,{importer:'shared',purchaser:'west-owner',reference:'wrong-buyer'}));
  const scoped=collection(common,east,'receipts');
  const saved=await commitReceipt(common,scoped,record,{importer:'shared',purchaser:'east-owner'});
  assert.equal(saved.status,'approved');
  const receipt=doc(scoped,saved.id);
  const crossReceipt=doc(common,west,'items','cross-receipt');
  await saveShoppingItem(common,crossReceipt,product,selection,'shared');
  await assert.rejects(reconcilePurchase(common,crossReceipt,receipt,0,'shared',(await getDoc(crossReceipt)).data(),{genericConfirmed:true}));
  assert.equal((await getDoc(crossReceipt)).data().status,'pending');
  assert.equal(await reconcilePurchase(common,eastItem,receipt,0,'shared',(await getDoc(eastItem)).data()),'completed');
  assert.equal((await getDoc(eastItem)).data().completedBy,'east-owner');
  assert.equal((await readMonth(scoped,'2026-12')).length,1);
  assert.equal((await readMonth(collection(common,west,'receipts'),'2026-12')).length,0);
});

test('invitations verify recipient and cannot change another tenant roster',async()=>{
  const eastOwner=account('east-owner'), westOwner=account('west-owner');
  const recipient=account('guest',{email:'Guest@example.test',email_verified:true});
  const state={state:'requested',recipientUid:'guest',updatedAt:serverTimestamp()};
  const base={schema:1,email:'guest@example.test',displayName:'Guest',state:'pending',recipientUid:null,
    createdAt:serverTimestamp(),updatedAt:serverTimestamp(),expiresAt:Timestamp.fromMillis(Date.now()+60_000)};
  await setDoc(doc(eastOwner,east,'invitations',inviteId),{...base,createdBy:'east-owner'});
  await setDoc(doc(westOwner,west,'invitations',inviteId),{...base,email:'someone-else@example.test',createdBy:'west-owner'});
  await assertSucceeds(updateDoc(doc(recipient,east,'invitations',inviteId),state));
  await assertFails(updateDoc(doc(recipient,west,'invitations',inviteId),state));
  await assertFails(getDoc(doc(recipient,east,'items','milk')));
  await assertFails(updateDoc(doc(eastOwner,west,'access','roster'),{'members.east-owner':actor('East','admin'),lastChangedUid:'east-owner',updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(doc(account('shared'),east,'access','roster'),{'members.shared.role':'admin',lastChangedUid:'shared',updatedAt:serverTimestamp()}));
});

test('discovery confirms live membership and notification state stays private in each household',async()=>{
  const common=account('shared'), eastOwner=account('east-owner');
  const directory=doc(common,'householdDirectories','shared');
  const state=(db,path,uid)=>doc(db,path,'notificationState',uid);
  await environment.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),directory.path),{householdIds:['east','west','private','east/west']}));
  await assertFails(getDoc(doc(eastOwner,directory.path)));
  await assertFails(setDoc(directory,{householdIds:['private']}));
  await assertFails(getDocs(query(collection(common,'householdDirectories'),limit(10))));
  assert.deepEqual((await discoverHouseholds(common,'shared')).map(entry=>entry.id),['east','west']);
  await assertFails(setDoc(doc(common,east,'settings','profile'),{name:'My household',updatedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(doc(eastOwner,east,'settings','profile'),{name:'East renamed',updatedAt:serverTimestamp()}));
  await changeNotificationState(common,state(common,east,'shared'),{preferences:{shopping:false}});
  await changeNotificationState(common,state(common,west,'shared'),{preferences:{shopping:true}});
  await assertFails(getDoc(state(eastOwner,east,'shared')));
  assert.equal((await getDoc(state(common,east,'shared'))).data().preferences.shopping,false);
  assert.equal((await getDoc(state(common,west,'shared'))).data().preferences.shopping,true);
  await updateDoc(doc(eastOwner,east,'access','roster'),'members.shared',deleteField(),
    'lastChangedUid','shared','updatedAt',serverTimestamp());
  await assertFails(getDoc(state(common,east,'shared')));
  await assertFails(changeNotificationState(common,state(common,east,'shared'),{all:true}));
  assert.deepEqual((await discoverHouseholds(common,'shared')).map(entry=>entry.id),['west']);
});

test('recording the roster-required marker fails closed on roster loss and preserves tenant behavior elsewhere',async()=>{
  const former=account('original-member'), owner=account('original-owner');
  const legacyItems=collection(former,home,'items');
  await assertSucceeds(getDocs(legacyItems));
  await assertFails(updateDoc(doc(owner,home),{accessMode:'roster-required'}));
  await environment.withSecurityRulesDisabled(async context=>{
    const db=context.firestore();
    await setDoc(doc(db,home,'access','roster'),roster('original-owner',{'original-owner':actor('Original','owner')}));
  });
  await assertSucceeds(getDocs(legacyItems));
  await assertFails(getDoc(doc(owner,home,'access','roster')));
  await environment.withSecurityRulesDisabled(context=>
    updateDoc(doc(context.firestore(),home),{accessMode:'roster-required'}));
  await assertSucceeds(getDocs(collection(owner,home,'items')));
  await assertFails(getDocs(legacyItems));
  await environment.withSecurityRulesDisabled(context=>deleteDoc(doc(context.firestore(),home,'access','roster')));
  await assertFails(getDocs(legacyItems));
  await assertFails(getDocs(collection(owner,home,'items')));
  await assertSucceeds(getDocs(collection(account('east-owner'),east,'items')));
});
