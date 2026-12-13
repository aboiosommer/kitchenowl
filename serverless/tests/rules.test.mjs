import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,deleteDoc,serverTimestamp,collection,getDocs,onSnapshot,writeBatch} from 'firebase/firestore';
import {saveShoppingItem,transitionShoppingItem} from '../public/purchases.js';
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
 await assertSucceeds(setDoc(doc(a,path),item()));
 await assertSucceeds(getDoc(doc(b,path)));
 await assertSucceeds(getDocs(collection(b,'households/home/items')));
 await assertFails(getDoc(doc(c,path)));
 await assertFails(getDocs(collection(c,'households/home/items')));
 await assertFails(updateDoc(doc(b,path),{status:'completed',completedBy:'alpha',updatedAt:serverTimestamp()}));
 await assertSucceeds(updateDoc(doc(b,path),{status:'completed',completedBy:'bravo',updatedAt:serverTimestamp()}));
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
 await assertSucceeds(setDoc(target,{...item(),name:'خبز'}));
 await assertSucceeds(updateDoc(doc(b,target.path),{status:'completed',completedBy:'bravo',updatedAt:serverTimestamp()}));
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
 await assertSucceeds(setDoc(pa,item()));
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
