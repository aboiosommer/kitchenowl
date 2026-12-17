import {createBarcodeMappings} from '../public/barcode-mappings.js';
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,deleteDoc,serverTimestamp,collection,getDocs,onSnapshot,writeBatch} from 'firebase/firestore';
import {actOnShoppingItem,dueDate,isDue,kuwaitDate,parseFils,saveShoppingItem,transitionShoppingItem} from '../public/purchases.js';
let env;
const path='households/home/items/milk';
const item=()=>({name:'حليب',category:'الألبان',quantity:2,unit:'لتر',status:'pending',addedBy:'alpha',updatedAt:serverTimestamp(),completedBy:null});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-manzil',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  await setDoc(doc(ctx.firestore(),'households/home'),{memberUids:['alpha','bravo']});
 });
});
after(async()=>{await env?.cleanup()});
test('private shared list, attribution, undo and denial',async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const c=env.authenticatedContext('charlie').firestore();
 const guest=env.unauthenticatedContext().firestore();
 await assertFails(setDoc(doc(c,'approvedUsers','charlie'),{approved:true}));
 await assertFails(updateDoc(doc(c,'households/home'),{memberUids:['alpha','charlie']}));
 await assertFails(updateDoc(doc(a,'households/home'),{memberUids:['alpha','bravo','charlie']}));
 await assertFails(getDoc(doc(a,'households/home')));
 await assertFails(setDoc(doc(c,path),item()));
 await assertFails(getDoc(doc(guest,path)));
 await assertFails(setDoc(doc(a,path),{...item(),quantity:-1}));
 await assertFails(setDoc(doc(a,path),{...item(),addedBy:'bravo'}));
 assert.equal(await saveShoppingItem(a,doc(a,path),item(),{quantity:2,unit:'لتر'},'alpha'),'added');
 await assertSucceeds(getDoc(doc(b,path)));
 await assertSucceeds(getDocs(collection(b,'households/home/items')));
 await assertFails(getDoc(doc(c,path)));
 await assertFails(getDocs(collection(c,'households/home/items')));
 await assertFails(updateDoc(doc(b,path),{status:'completed',completedBy:'alpha',updatedAt:serverTimestamp()}));
 assert.equal(await transitionShoppingItem(b,doc(b,path),'bravo',(await getDoc(doc(b,path))).data()),'completed');
 await assertFails(updateDoc(doc(a,path),{completedBy:'alpha',updatedAt:serverTimestamp()}));
 const completed = (await getDoc(doc(a,path))).data();
 assert.equal(await transitionShoppingItem(a,doc(a,path),'alpha',completed),'undone');
 assert.equal((await getDocs(collection(doc(a,path),'purchases'))).size,0);
 assert.equal(await transitionShoppingItem(a,doc(a,path),'alpha',completed),'conflict');
 await assertFails(deleteDoc(doc(a,path)));
 await assertFails(setDoc(doc(a,'households/other/items/milk'),item()));
});

test('archive previous purchase and reopen atomically',async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const target=doc(a,'households/home/items/bread');
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),target.path),{...item(),name:'خبز',status:'completed',completedBy:'bravo'}));
 const old=(await getDoc(target)).data();
 const archive=doc(target,'purchases','legacy');
 await assertFails(setDoc(archive,old));
 await assertFails(updateDoc(target,{status:'pending',completedBy:null,quantity:5,unit:'كغ',updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(target,{status:'pending',completedBy:null,cycle:'ABCDEFGHIJKLMNOPQRST',updatedAt:serverTimestamp()}));
 const mismatchedArchive=writeBatch(a);
 mismatchedArchive.set(archive,{...old,completedBy:'alpha'});
 mismatchedArchive.update(target,{status:'pending',completedBy:null,cycle:'ABCDEFGHIJKLMNOPQRST',updatedAt:serverTimestamp()});
 await assertFails(mismatchedArchive.commit());
 assert.equal(await saveShoppingItem(a,target,old,{quantity:5,unit:'كغ'},'alpha',old),'repeated');
 const pending=(await getDoc(target)).data();
 assert.equal(pending.quantity,5);
 assert.equal(pending.unit,'كغ');
 assert.equal(await transitionShoppingItem(a,target,'alpha',pending),'completed');
 const latest=(await getDoc(target)).data();
 assert.equal(await saveShoppingItem(a,target,latest,{quantity:3,unit:'علبة'},'alpha',latest),'repeated');
 const saved=(await getDoc(archive)).data();
 assert.equal(saved.completedBy,'bravo');
 assert.equal(saved.quantity,2);
 assert.equal(saved.unit,'لتر');
 assert.equal((await getDoc(doc(target,'purchases',latest.cycle))).data().quantity,5);
 assert.equal((await getDocs(collection(target,'purchases'))).size,2);
 await assertFails(updateDoc(archive,{completedBy:'alpha'}));
 await assertFails(deleteDoc(archive));
 await assertFails(getDoc(doc(env.authenticatedContext('charlie').firestore(),archive.path)));
});

test('two sessions observe a single concurrent completion', {timeout:30000}, async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const pa=doc(a,'households/home/items/concurrent');
 const pb=doc(b,pa.path);
 assert.equal(await saveShoppingItem(a,pa,item(),{quantity:2,unit:'لتر'},'alpha'),'added');
 const [expectedA,expectedB] = await Promise.all([getDoc(pa),getDoc(pb)]);
 let unsubscribe;
 const observed=new Promise((resolve,reject)=>{
  unsubscribe=onSnapshot(pb,{includeMetadataChanges:true},s=>{
   if(!s.metadata.fromCache&&!s.metadata.hasPendingWrites&&s.data()?.status==='completed')resolve(s.data());
  },reject);
 });
 try{
  const results=await Promise.all([
   transitionShoppingItem(a,pa,'alpha',expectedA.data()),
   transitionShoppingItem(b,pb,'bravo',expectedB.data()),
  ]);
  assert.deepEqual([...results].sort(),['completed','conflict']);
  const seen=await observed;
  assert.equal(seen.completedBy,results[0]==='completed'?'alpha':'bravo');
  assert.equal((await getDoc(pa)).data().completedBy,seen.completedBy);
 }finally{unsubscribe?.();}
});

test('lifecycle, editable details, immutable activity and actor attribution', async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const c=env.authenticatedContext('charlie').firestore();
 const target=doc(a,'households/home/items/lifecycle');
 const read=async()=> (await getDoc(target)).data();
 assert.equal(await saveShoppingItem(a,target,item(),{quantity:2,unit:'لتر'},'alpha'),'added');
 assert.equal(await actOnShoppingItem(a,target,'alpha',await read(),'edited',{quantity:3,unit:'عبوة',priority:'urgent',notes:'ملاحظة'}),'edited');
 assert.equal(await actOnShoppingItem(b,doc(b,target.path),'bravo',await read(),'postponed',{due:null}),'postponed');
 const undated=await read();
 assert.equal(undated.postponement.actorUid,'bravo');
 assert.equal(isDue(undated),false);
 const due=dueDate('tomorrow');
 assert.equal(await actOnShoppingItem(a,target,'alpha',undated,'postponed',{due,reason:'في المرة القادمة'}),'postponed');
 const dated=await read();
 assert.equal(isDue(dated,+due-1),false);
 assert.equal(isDue(dated,+due),true);
 assert.equal(await actOnShoppingItem(a,target,'alpha',dated,'restored'),'restored');
 assert.equal(await actOnShoppingItem(a,target,'alpha',await read(),'cancelled'),'cancelled');
 assert.equal((await read()).cancellation.reason,null);
 assert.equal(await actOnShoppingItem(a,target,'alpha',await read(),'restored'),'restored');
 assert.equal(await actOnShoppingItem(b,doc(b,target.path),'bravo',await read(),'cancelled',{reason:'at_home',explanation:'متوفر'}),'cancelled');
 const cancelled=await read();
 assert.equal(cancelled.cancellation.actorUid,'bravo');
 assert.equal(cancelled.cancellation.reason,'at_home');
 assert.equal(await actOnShoppingItem(a,target,'alpha',cancelled,'completed'),'conflict');
 assert.equal(await saveShoppingItem(a,target,item(),{quantity:1,unit:'حبة'},'alpha',cancelled),'restore-required');
 assert.equal(await actOnShoppingItem(a,target,'alpha',cancelled,'restored'),'restored');
 assert.equal(await actOnShoppingItem(a,target,'alpha',await read(),'completed',{spending:{totalFils:1234,retailer:'متجر',date:null}}),'completed');
 const completed=await read();
 assert.equal(completed.quantity,3);
 assert.equal(completed.priority,'urgent');
 assert.equal(completed.notes,'ملاحظة');
 assert.equal(completed.spending.totalFils,1234);
 const log=doc(a,'households/home/activity',completed.eventId);
 const event=(await getDoc(log)).data();
 assert.equal(event.actorUid,'alpha');
 assert.equal(event.kind,'completed');
 assert.equal(event.revision,completed.revision);
 assert.ok(event.at.isEqual(completed.updatedAt));
 await assertFails(setDoc(doc(a,'households/home/activity','ABCDEFGHIJKLMNOPQRST'),{...event,actorUid:'bravo'}));
 await assertFails(updateDoc(log,{actorUid:'bravo'}));
 await assertFails(deleteDoc(log));
 await assertFails(getDoc(doc(c,log.path)));
 await assertFails(getDocs(collection(c,'households/home/activity')));
 await assertFails(getDocs(collection(a,'households/other/activity')));
 await assertFails(updateDoc(target,{status:'cancelled',updatedAt:serverTimestamp(),revision:completed.revision+1}));
 await assert.rejects(actOnShoppingItem(a,target,'bravo',completed,'undone'),{code:'permission-denied'});
});

test('concurrent completion and postponement preserve the winning operation', {timeout:30000}, async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const target=doc(a,'households/home/items/mixed-race');
 assert.equal(await saveShoppingItem(a,target,item(),{quantity:2,unit:'لتر'},'alpha'),'added');
 const expected=(await getDoc(target)).data();
 await assert.rejects(actOnShoppingItem(a,target,'alpha',expected,'postponed',{due:new Date('2020-01-01')}),{code:'permission-denied'});
 const results=await Promise.all([actOnShoppingItem(a,target,'alpha',expected,'completed'),
  actOnShoppingItem(b,doc(b,target.path),'bravo',expected,'postponed',{due:dueDate('three')})]);
 assert.equal(results.filter(result=>result==='conflict').length,1);
 const saved=(await getDoc(target)).data();
 assert.equal(saved.revision,2);
 assert.equal(saved.status,results.find(result=>result!=='conflict'));
});

test('completion versus cancellation, postponement versus edit, and double restore each commit once', {timeout:45000}, async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const selection={quantity:2,unit:'لتر'};
 for (const {name,actions,details,prepare} of [
  {name:'cancel-race',actions:['completed','cancelled'],details:[{},{}]},
  {name:'edit-race',actions:['postponed','edited'],details:[{due:null},{quantity:5,unit:'عبوة',priority:'low',notes:''}]},
  {name:'restore-race',actions:['restored','restored'],details:[{},{}],prepare:'cancelled'},
 ]) {
  const first=doc(a,'households/home/items',name);
  const second=doc(b,first.path);
  assert.equal(await saveShoppingItem(a,first,item(),selection,'alpha'),'added');
  if (prepare) assert.equal(await actOnShoppingItem(a,first,'alpha',(await getDoc(first)).data(),prepare),prepare);
  const expected=(await getDoc(first)).data();
  const outcomes=await Promise.all([
   actOnShoppingItem(a,first,'alpha',expected,actions[0],details[0]),
   actOnShoppingItem(b,second,'bravo',expected,actions[1],details[1]),
  ]);
  const winner=outcomes.findIndex(value=>value!=='conflict');
  assert.ok(winner>=0);
  assert.equal(outcomes[1-winner],'conflict');
  assert.equal(outcomes[winner],actions[winner]);
  const saved=(await getDoc(first)).data();
  const event=(await getDoc(doc(a,'households/home/activity',saved.eventId))).data();
  assert.equal(saved.revision,expected.revision+1);
  assert.equal(event.kind,actions[winner]);
  assert.equal(event.actorUid,winner===0?'alpha':'bravo');
  assert.equal(saved.quantity,event.kind==='edited'?5:2);
 }
});

test('a stale client cannot write to a replacement purchase cycle',async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const first=doc(a,'households/home/items/stale-cycle');
 const second=doc(b,first.path);
 const selection={quantity:2,unit:'لتر'};
 assert.equal(await saveShoppingItem(a,first,item(),selection,'alpha'),'added');
 const stale=(await getDoc(second)).data();
 assert.equal(await transitionShoppingItem(a,first,'alpha',stale),'completed');
 const bought=(await getDoc(first)).data();
 assert.equal(await saveShoppingItem(a,first,item(),{quantity:3,unit:'عبوة'},'alpha',bought),'repeated');
 assert.equal(await actOnShoppingItem(b,second,'bravo',stale,'cancelled'),'conflict');
 assert.equal((await getDoc(first)).data().status,'pending');
 assert.equal((await getDoc(doc(first,'purchases',bought.cycle))).data().completedBy,'alpha');
});

test('Kuwait date boundaries and monetary precision',()=>{
 const now=new Date('2026-01-31T20:59:59Z');
 assert.equal(kuwaitDate(now),'2026-01-31');
 assert.equal(kuwaitDate(+now+1000),'2026-02-01');
 assert.equal(dueDate('month',null,now).toISOString(),'2026-02-27T21:00:00.000Z');
 assert.equal(dueDate('custom','2026-02-30',now),null);
 assert.equal(parseFils('١٫٢٣٤'),1234);
 assert.equal(parseFils('۰٫۰۲'),20);
 assert.equal(parseFils('1.2345'),null);
});

test('replaying a quick-add operation after purchase completion does not create another cycle', async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const target=doc(a,'households/home/items/stable-operation');
 const product={name:'Rice',category:'الحبوب'};
 const firstCommand={operationId:'bC234567890123456789',replay:false};
 assert.equal(await saveShoppingItem(a,target,product,{quantity:2,unit:'حبة'},'alpha',undefined,firstCommand),'added');
 const pending=(await getDoc(target)).data();
 assert.equal(pending.eventId,firstCommand.operationId);
 const targetB=doc(b,target.path);
 assert.equal(await transitionShoppingItem(b,targetB,'bravo',pending),'completed');
 assert.equal(await saveShoppingItem(a,target,product,{quantity:2,unit:'حبة'},'alpha',undefined,
   {...firstCommand,replay:true}),'already-applied');
 const after=(await getDoc(target)).data();
 assert.equal(after.status,'completed');
 assert.equal(after.completedBy,'bravo');
 assert.equal(after.cycle,pending.cycle);
 assert.equal((await getDocs(collection(target,'purchases'))).size,0);
 const earlier=(await getDoc(doc(a,'households/home/activity',firstCommand.operationId))).data();
 assert.equal(earlier.actorUid,'alpha');
});

test('canonical barcodes give household members an immutable exact lookup',async()=>{
 const admin=env.authenticatedContext('alpha').firestore();
 const member=env.authenticatedContext('bravo').firestore();
 const outsider=env.authenticatedContext('charlie').firestore();
 const guest=env.unauthenticatedContext().firestore();
 const id='02000000000008';
 const path='households/home/barcodes/';
 const data={schema:1,genericId:'börek_cheese',format:'GTIN',value:id,nameAr:'صنف تجريبي',nameEn:'Test item',
  brand:'Test label',variant:'',netQuantity:300,netUnit:'غرام',packCount:1,source:'household-manual',
  createdBy:'alpha',createdAt:serverTimestamp()};
 await assertSucceeds(setDoc(doc(admin,path+id),data));
 await assertSucceeds(getDoc(doc(member,path+id)));
 await assertFails(getDoc(doc(guest,path+id)));
 await assertFails(getDoc(doc(outsider,path+id)));
 await assertFails(getDocs(collection(member,'households/home/barcodes')));
 await assertFails(updateDoc(doc(member,path+id),{brand:'Second label'}));
 await assertFails(deleteDoc(doc(admin,path+id)));
 const privateCode=doc(member,path+'c128-546573742041');
 await assertSucceeds(setDoc(privateCode,{...data,format:'CODE_128',value:'Test A',createdBy:'bravo'}));
});

test('two members registering the same package retain one original mapping',async()=>{
 const a=createBarcodeMappings(env.authenticatedContext('alpha').firestore(),'home');
 const b=createBarcodeMappings(env.authenticatedContext('bravo').firestore(),'home');
 const product={key:'milk',nameAr:'حليب',nameEn:'Milk'};
 const fields={brand:'Fixture A',netQuantity:1,netUnit:'لتر',packCount:1};
 const results=await Promise.all([
  a.register('2100000000005','EAN_13',product,fields,'alpha'),
  b.register('02100000000005','auto',product,{...fields,brand:'Fixture B'},'bravo'),
 ]);
 assert.deepEqual(results.map(r=>r.state).sort(),['created','known']);
 const winner=results[0].state==='created'?'alpha':'bravo';
 const reading=await a.lookup('٢١٠٠٠٠٠٠٠٠٠٠٥','EAN_13');
 assert.equal(reading.state,'known');
 assert.equal(reading.mapping.createdBy,winner);
 assert.equal(reading.mapping.brand,winner==='alpha'?'Fixture A':'Fixture B');
 assert.equal((await b.lookup('02100000000005','auto')).mapping.createdBy,winner);
});
