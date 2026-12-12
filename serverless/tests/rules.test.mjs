import {before,after,test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment,assertSucceeds,assertFails} from '@firebase/rules-unit-testing';
import {doc,setDoc,getDoc,updateDoc,deleteDoc,serverTimestamp,collection,getDocs,runTransaction,onSnapshot} from 'firebase/firestore';
let env;
const path='households/home/items/milk';
const item=()=>({name:'حليب',category:'الألبان',quantity:2,unit:'لتر',status:'pending',addedBy:'alpha',updatedAt:serverTimestamp(),completedBy:null});
before(async()=>{
 env=await initializeTestEnvironment({projectId:'demo-manzil',firestore:{rules:readFileSync('firestore.rules','utf8')}});
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  for(const uid of ['alpha','bravo']) await setDoc(doc(ctx.firestore(),'approvedUsers',uid),{approved:true});
 });
});
after(async()=>{await env?.cleanup()});
test('private shared list, attribution, undo and denial',async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const c=env.authenticatedContext('charlie').firestore();
 const guest=env.unauthenticatedContext().firestore();
 await assertFails(setDoc(doc(c,'approvedUsers','charlie'),{approved:true}));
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
 await assertSucceeds(updateDoc(doc(a,path),{status:'pending',completedBy:null,updatedAt:serverTimestamp()}));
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
 const archive=doc(collection(target,'purchases'));
 await assertFails(setDoc(archive,old));
 await assertSucceeds(runTransaction(a,async tx=>{
   const snap=await tx.get(target);
   tx.set(archive,snap.data());
   tx.update(target,{status:'pending',completedBy:null,updatedAt:serverTimestamp()});
 }));
 const saved=(await getDoc(archive)).data();
 if(saved.completedBy!=='bravo') throw Error('Attribution lost');
 await assertFails(updateDoc(archive,{completedBy:'alpha'}));
 await assertFails(deleteDoc(archive));
});

test('two sessions observe a single concurrent completion', {timeout:30000}, async()=>{
 const a=env.authenticatedContext('alpha').firestore();
 const b=env.authenticatedContext('bravo').firestore();
 const pa=doc(a,'households/home/items/concurrent');
 const pb=doc(b,pa.path);
 await assertSucceeds(setDoc(pa,item()));
 let unsubscribe;
 const observed=new Promise((resolve,reject)=>{
  unsubscribe=onSnapshot(pb,s=>{if(s.data()?.status==='completed')resolve(s.data());},reject);
 });
 const finish=(db,target,uid)=>runTransaction(db,async tx=>{
  const snap=await tx.get(target);
  if(snap.data().status!=='pending')return false;
  tx.update(target,{status:'completed',completedBy:uid,updatedAt:serverTimestamp()});
  return true;
 });
 try{
  const results=await Promise.all([finish(a,pa,'alpha'),finish(b,pb,'bravo')]);
  if(results.filter(Boolean).length!==1)throw Error('Expected one completion');
  const seen=await observed;
  if(seen.completedBy!==(results[0]?'alpha':'bravo'))throw Error('Listener attribution mismatch');
 }finally{unsubscribe?.();}
});
