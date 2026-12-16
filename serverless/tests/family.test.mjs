import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, limit, serverTimestamp, setDoc, Timestamp, updateDoc, writeBatch } from 'firebase/firestore';

import { commitReceipt, indexReceiptPrices, linkManualExpense, outstandingManualExpenses, readMonth, voidReceipt } from '../public/receipt-store.js';
import { receiptFingerprint } from '../public/receipt-data.js';

import { actOnShoppingItem, reconcilePurchase, saveShoppingItem } from '../public/purchases.js';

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
    await setDoc(doc(db,'households/home'),{memberUids:['owner','partner'],accessMode:'roster-required'});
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
  const receipt={schema:1,retailer:'QA',day:'2026-12-01',currency:'KWD',lines:Array.from({length:3},()=>line),subtotalFils:750,
    discountFils:0,feeFils:0,totalFils:750,importedBy:'owner',createdAt:serverTimestamp(),status:'approved'};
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

test('receipt staging validates 1, 10, 25, 50 and 100 lines and resumes interrupted imports', {timeout:150000}, async()=>{
  const owner=db('owner'), other=db('offsite');
  const receipts=collection(owner,prefix+'/receipts');
  await setDoc(doc(owner,prefix+'/profiles/owner'),{displayName:'اسم تجريبي',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  const make=(count)=>({retailer:'QA Retailer',day:'2026-12-01',currency:'KWD',
    lines:Array.from({length:count},(_,index)=>({label:'Fixture '+index,quantityMilli:1000,unit:'حبة',
      unitFils:100,discountFils:0,totalFils:100,genericId:null})),
    subtotalFils:count*100,discountFils:0,feeFils:0,totalFils:count*100});
  for(const count of [1,10,25,50,100]) {
    const receipt=make(count);
    const result=await commitReceipt(owner,receipts,receipt,{importer:'owner'});
    assert.equal(result.status,'approved');
    const ref=doc(receipts,result.id);
    const saved=(await getDoc(ref)).data();
    assert.equal(saved.status,'approved');
    assert.equal(saved.lineCount,count);
    assert.equal(saved.totalFils,count*100);
    assert.deepEqual(saved.approval,{uid:'owner',name:'اسم تجريبي'});
    assert.equal((await getDocs(query(collection(ref,'lines'),limit(112)))).size,count);
    assert.equal((await commitReceipt(owner,receipts,receipt,{importer:'owner'})).status,'duplicate');
    await assertFails(getDoc(doc(other,ref.path)));
  }
  const interrupted=make(25);
  const id=await receiptFingerprint(interrupted,'interrupted');
  let writes=0;
  await assert.rejects(commitReceipt(owner,receipts,interrupted,{importer:'owner',reference:'interrupted',current:()=>++writes<3}));
  const ref=doc(receipts,id);
  assert.equal((await getDoc(ref)).data().status,'draft');
  await assertFails(updateDoc(ref,{status:'approved',approvedAt:serverTimestamp()}));
  await assertFails(setDoc(doc(ref,'blocks','0'),{count:4,subtotalFils:200}));
  await assertFails(setDoc(doc(ref,'lines','99'),interrupted.lines[0]));
  await assertFails(setDoc(doc(ref,'parts','6'),{count:1,subtotalFils:0}));
  await assertFails(setDoc(doc(ref,'lines','24'),{...interrupted.lines[0],totalFils:0}));
  assert.equal((await commitReceipt(owner,receipts,interrupted,{importer:'owner',reference:'interrupted'})).status,'approved');
  await assertFails(updateDoc(doc(ref,'lines','0'),{totalFils:999}));
  assert.equal((await readMonth(receipts,'2026-12')).filter(row=>row.schema===2).length,6);
});

test('receipt approval and correction retain separate verified actors and protect the original accounting',async()=>{
  const owner=db('owner'), manager=db('third'), outsider=db('offsite');
  const receipts=collection(owner,prefix+'/receipts');
  const line={label:'QA correction item',quantityMilli:1000,unit:'حبة',unitFils:200,discountFils:0,totalFils:200,genericId:null};
  const record={retailer:'QA correction',day:'2026-10-01',currency:'KWD',lines:[line],subtotalFils:200,totalFils:200,discountFils:0,feeFils:0};
  const id=await receiptFingerprint(record,'correction');
  const ref=doc(receipts,id);
  const complete={status:'approved',approvedAt:serverTimestamp()};
  let paused=false;
  await assert.rejects(commitReceipt(owner,receipts,record,{importer:'owner',purchaser:'third',reference:'correction',
    current:()=>!paused,progress:stage=>{if(stage==='verify') paused=true;}}));
  const summary={count:1,subtotalFils:200};
  await setDoc(doc(ref,'blocks','0'),summary);
  await setDoc(doc(ref,'parts','0'),summary);
  await assertFails(updateDoc(ref,{...complete,approval:{uid:'third',name:null}}));
  await assertFails(updateDoc(ref,{...complete,approval:{uid:'owner',name:'اسم آخر'}}));
  await assertFails(updateDoc(doc(manager,ref.path),{...complete,approval:{uid:'third',name:null}}));
  assert.equal((await commitReceipt(owner,receipts,record,{importer:'owner',purchaser:'third',reference:'correction'})).status,'approved');
  const approved=(await getDoc(ref)).data();
  assert.deepEqual(approved.approval,{uid:'owner',name:'اسم تجريبي'});
  assert.equal(approved.purchaserUid,'third');
  await assertFails(updateDoc(ref,{approval:{uid:'owner',name:'اسم حديث'}}));
  await updateDoc(doc(owner,prefix+'/profiles/owner'),{displayName:'اسم حديث',updatedAt:serverTimestamp()});
  await setDoc(doc(manager,prefix+'/profiles/third'),{displayName:'مراجع تجريبي',createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
  await assertFails(updateDoc(doc(manager,ref.path),{status:'void',voidedAt:serverTimestamp(),voidedBy:'third',voidedName:'اسم حديث',voidReason:'correction'}));
  await assert.rejects(voidReceipt(outsider,collection(outsider,prefix+'/receipts'),id,'offsite','correction'));
  await voidReceipt(manager,collection(manager,prefix+'/receipts'),id,'third','correction');
  const corrected=(await getDoc(ref)).data();
  assert.deepEqual(corrected.approval,approved.approval);
  assert.equal(corrected.purchaserUid,'third');
  assert.equal(corrected.totalFils,200);
  assert.equal(corrected.voidReason,'correction');
  assert.equal(corrected.voidedBy,'third');
  assert.equal(corrected.voidedName,'مراجع تجريبي');
  await assertFails(updateDoc(ref,{status:'approved'}));
  assert.deepEqual(await readMonth(receipts,'2026-10'),[]);
  assert.equal((await readMonth(receipts,'2026-10',()=>true,{includeVoided:true}))[0].id,id);
  assert.equal((await commitReceipt(owner,receipts,record,{importer:'owner',purchaser:'third',reference:'correction'})).status,'duplicate');
});

test('monthly reports page past the first 100 approved receipts and omit drafts and voids', async()=>{
  const owner=db('owner');
  const context=db('offsite');
  await env.withSecurityRulesDisabled(async admin=>{
    const target=collection(admin.firestore(),prefix+'/receipts');
    const batch=writeBatch(admin.firestore());
    for(let i=0;i<105;i++) batch.set(doc(target,'f'+String(i).padStart(63,'0')),
      {status:i===103?'draft':i===104?'void':'approved',day:'2026-11-15',totalFils:100});
    await batch.commit();
  });
  assert.equal((await readMonth(collection(owner,prefix+'/receipts'),'2026-11')).length,103);
  await assert.rejects(readMonth(collection(context,prefix+'/receipts'),'2026-11'));
});

test('receipt reconciliation is atomic, attributes the purchaser and preserves partial shopping cycles', {timeout:20000}, async()=>{
  const owner=db('owner'), other=db('third');
  const receipts=collection(owner,prefix+'/receipts');
  const target=doc(owner,prefix+'/items/test-rice');
  await saveShoppingItem(owner,target,{name:'أرز',category:'الحبوب'},{quantity:2,unit:'كغ'},'owner');
  const initial=(await getDoc(target)).data();
  const lines=[
    {label:'أرز',quantityMilli:500,unit:'كغ',unitFils:1000,discountFils:0,totalFils:500,genericId:'test-rice'},
    {label:'أرز',quantityMilli:1500000,unit:'غرام',unitFils:1,discountFils:0,totalFils:1500,genericId:'test-rice'},
  ];
  const record={retailer:'QA',day:'2026-12-01',currency:'KWD',subtotalFils:2000,totalFils:2000,discountFils:0,feeFils:0,lines};
  const saved=await commitReceipt(owner,receipts,record,{importer:'owner',purchaser:'third',reference:'reconcile'});
  assert.equal(saved.status,'approved');
  const receipt=doc(receipts,saved.id);
  const stored=(await getDocs(query(collection(receipt,'lines'),limit(112)))).docs;
  const partial=Number(stored.find(row=>row.data().quantityMilli===500).id);
  const full=Number(stored.find(row=>row.data().quantityMilli===1500000).id);
  assert.equal(await reconcilePurchase(other,doc(other,target.path),doc(other,receipt.path),partial,'third',initial),'conflict');
  assert.equal(await reconcilePurchase(owner,target,receipt,partial,'owner',initial),'partial');
  const reduced=(await getDoc(target)).data();
  assert.equal(reduced.quantity,1.5);
  assert.equal(reduced.cycle,initial.cycle);
  assert.equal(await reconcilePurchase(owner,target,receipt,partial,'owner',reduced),'already-applied');
  assert.equal(await reconcilePurchase(owner,target,receipt,full,'owner',initial),'conflict');
  assert.equal(await reconcilePurchase(owner,target,receipt,full,'owner',reduced),'completed');
  const completed=(await getDoc(target)).data();
  assert.equal(completed.completedBy,'third');
  assert.equal(completed.spending,null);
  assert.equal((await getDoc(doc(owner,prefix+'/activity/'+completed.eventId))).data().actorUid,'owner');
  await assertFails(setDoc(doc(owner,receipt.path+'/applied/2'),{itemId:target.id,actorUid:'owner',revision:completed.revision,at:serverTimestamp()}));
});

test('historical barcode prices copy approved receipt amounts and reject forged or duplicate observations', async()=>{
  const owner=db('owner'), outside=db('offsite');
  const code='04006381333931', bar=prefix+'/barcodes/'+code;
  await assertSucceeds(setDoc(doc(owner,bar),{schema:1,genericId:'milk',format:'GTIN',value:'4006381333931',
    nameAr:'حليب',nameEn:'Milk',brand:'QA',variant:'Whole',netQuantity:1,netUnit:'لتر',
    packCount:1,source:'household-manual',createdBy:'owner',createdAt:serverTimestamp()}));
  const receipts=collection(owner,prefix+'/receipts');
  const line={label:'QA milk',quantityMilli:2000,unit:'عبوة',unitFils:1250,discountFils:0,totalFils:2500,
    genericId:'milk',commercialId:code};
  const record={retailer:'QA market',day:'2026-12-01',currency:'KWD',lines:[line],subtotalFils:2500,
    totalFils:2500,discountFils:0,feeFils:0};
  const invalid={...record,lines:[{...line,genericId:'other'}]};
  await assert.rejects(commitReceipt(owner,receipts,invalid,{importer:'owner',reference:'malformed'}));
  const receipt=await commitReceipt(owner,receipts,record,{importer:'owner',reference:'indexed history'});
  assert.equal(receipt.status,'approved');
  const observation=doc(owner,bar+'/history/'+receipt.id+'-0');
  await assertFails(setDoc(observation,{receiptId:receipt.id,index:0,day:record.day,retailer:record.retailer,
    quantityMilli:2000,totalFils:100,discountFils:0}));
  await indexReceiptPrices(owner,receipts,receipt.id);
  await indexReceiptPrices(owner,receipts,receipt.id);
  const evidence=(await getDoc(observation)).data();
  assert.equal(evidence.totalFils,2500);
  assert.equal(evidence.quantityMilli,2000);
  await assertFails(getDoc(doc(outside,observation.path)));
  const discounted=await commitReceipt(owner,receipts,{...record,discountFils:100,totalFils:2400},
    {importer:'owner',reference:'unallocated discount'});
  await indexReceiptPrices(owner,receipts,discounted.id);
  const excluded=await getDoc(doc(owner,bar+'/history/'+discounted.id+'-0'));
  assert.equal(excluded.exists(),false);
});

test('legacy manual expenses can link to one audited receipt line and reappear when its receipt is voided',async()=>{
  const owner=db('owner');
  const target=doc(owner,prefix+'/items/manual-link');
  const receipts=collection(owner,prefix+'/receipts');
  await saveShoppingItem(owner,target,{name:'Manual',category:'QA'},{quantity:1,unit:'حبة'},'owner');
  const pending=(await getDoc(target)).data();
  await actOnShoppingItem(owner,target,'owner',pending,'completed',{spending:{totalFils:400,retailer:'QA',date:Timestamp.fromDate(new Date('2026-12-01T00:00:00Z'))}});
  const completed={id:target.id,...(await getDoc(target)).data()};
  const line={label:'Manual',quantityMilli:1000,unit:'حبة',unitFils:400,discountFils:0,totalFils:400,genericId:null};
  const record={retailer:'QA',day:'2026-12-01',currency:'KWD',lines:[line],subtotalFils:400,totalFils:400,discountFils:0,feeFils:0};
  const receipt=await commitReceipt(owner,receipts,record,{importer:'owner',reference:'manual-link'});
  await assertFails(setDoc(doc(owner,prefix+'/spendingLinks/'+target.id+'/cycles/'+completed.cycle),
    {receiptId:receipt.id,lineIndex:0,totalFils:400,linkedBy:'owner',linkedAt:serverTimestamp()}));
  await linkManualExpense(owner,receipts,receipt.id,0,completed,'owner');
  await linkManualExpense(owner,receipts,receipt.id,0,completed,'owner');
  assert.equal((await outstandingManualExpenses(owner,[completed],'2026-12',()=>record.day)).length,0);
  await updateDoc(doc(receipts,receipt.id),{status:'void',voidedBy:'owner',voidedAt:serverTimestamp()});
  assert.equal((await outstandingManualExpenses(owner,[completed],'2026-12',()=>record.day)).length,1);
});

test('expired invitations cannot activate an account, and only roster managers can write a budget', async()=>{
  const owner=db('owner'), outside=db('offsite'), expiredCode='eeeeeeeeeeeeeeeeeeee';
  const ref=prefix+'/invitations/'+expiredCode;
  await env.withSecurityRulesDisabled(context=>setDoc(doc(context.firestore(),ref),{
    schema:1,email:'expired@example.test',displayName:'Invitee',state:'pending',recipientUid:null,createdBy:'owner',
    expiresAt:Timestamp.fromMillis(Date.now()-60000),createdAt:serverTimestamp(),updatedAt:serverTimestamp(),
  }));
  const candidate=db('expired',{email:'expired@example.test',email_verified:true});
  await assertFails(updateDoc(doc(candidate,ref),{state:'requested',recipientUid:'expired',updatedAt:serverTimestamp()}));
  const budget=prefix+'/budgets/2026-12';
  await assertFails(setDoc(doc(outside,budget),{fils:50000,updatedBy:'offsite',updatedAt:serverTimestamp()}));
  await assertSucceeds(setDoc(doc(owner,budget),{fils:50000,updatedBy:'owner',updatedAt:serverTimestamp()}));
});

test('commercial packages stay household-scoped and remain attached to their original purchase cycle',async()=>{
  const owner=db('owner'), outsider=db('offsite');
  const item=doc(owner,prefix+'/items/package-fixture');
  const packages=collection(owner,prefix+'/barcodes');
  const barcode='00000000000123', otherBarcode='00000000000017';
  const mapping={schema:1,genericId:item.id,format:'GTIN',value:barcode,
    nameAr:'اختبار العبوة',nameEn:'Package fixture',brand:'QA',variant:'Original',
    netQuantity:1,netUnit:'لتر',packCount:1,source:'household-manual',
    createdBy:'owner',createdAt:serverTimestamp()};
  await assertSucceeds(setDoc(doc(packages,barcode),mapping));
  await assertSucceeds(setDoc(doc(packages,otherBarcode),{...mapping,value:otherBarcode,genericId:'different-item'}));
  await assertSucceeds(getDocs(query(packages,limit(25))));
  await assertFails(getDocs(query(packages,limit(26))));
  await assertFails(getDocs(query(collection(outsider,prefix+'/barcodes'),limit(25))));
  const product={name:'Package fixture',category:'QA'};
  const exact={mode:'exact',packageId:barcode,acceptsAlternatives:false};
  const add=commercialPreference=>saveShoppingItem(owner,item,product,{quantity:1,unit:'عبوة',commercialPreference},'owner');
  await assertFails(add({...exact,packageId:otherBarcode}));
  await assertFails(add({...exact,packageId:'00000000000024'}));
  assert.equal(await add(exact),'added');
  let saved=(await getDoc(item)).data();
  assert.deepEqual(saved.commercialPreference,exact);
  assert.equal(await actOnShoppingItem(owner,item,'owner',saved,'completed'),'completed');
  saved=(await getDoc(item)).data();
  const brand={mode:'brand',brand:'QA',acceptsAlternatives:true};
  assert.equal(await saveShoppingItem(owner,item,product,{quantity:2,unit:'عبوة',commercialPreference:brand},'owner',saved),'repeated');
  assert.deepEqual((await getDoc(item)).data().commercialPreference,brand);
  assert.deepEqual((await getDoc(doc(item,'purchases',saved.cycle))).data().commercialPreference,exact);
});
