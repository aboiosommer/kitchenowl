import {initializeApp} from 'firebase/app';
import {getAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged} from 'firebase/auth';
import {initializeFirestore,persistentLocalCache,persistentMultipleTabManager,collection,doc,onSnapshot,runTransaction,serverTimestamp,updateDoc} from 'firebase/firestore';
import {firebaseConfig} from './firebase-config.js';
const $=id=>document.getElementById(id);
const notice=t=>{$('notice').textContent=t};
const app=initializeApp(firebaseConfig),auth=getAuth(app);
const db=initializeFirestore(app,{localCache:persistentLocalCache({tabManager:persistentMultipleTabManager()})});
const ref=collection(db,'households/home/items');
let current=null, rows=[], stop=null, allowed=false, catalog=[], busy=new Set();
let chosen=null, quantity=1;
const setQty=n=>{quantity=Math.max(.5,Math.min(10000,n));$('qty').textContent=quantity;};
$('minus').onclick=()=>setQty(quantity-1);$('plus').onclick=()=>setQty(quantity+1);
for(const n of [.5,1,2,5,10]){const b=button(String(n),()=>setQty(n));b.type='button';$('presets').append(b);}
$('cancelQty').onclick=()=>$('quantityDialog').close();
$('quantityForm').onsubmit=e=>{e.preventDefault();const item=chosen;const unit=$('unit').value;$('quantityDialog').close();if(item)add(item,quantity,unit);};
function choose(item){chosen=item;$('chosenName').textContent=item.name;const old=rows.find(r=>r.id===item.key);setQty(old?.quantity||1);$('unit').value=old?.unit||'حبة';$('quantityDialog').showModal();}
function button(text,action){const b=document.createElement('button');b.textContent=text;b.onclick=action;return b;}
function tab(id){for(const key of ['shopping','catalog','history'])$(key).hidden=key!==id;}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('login').onsubmit=async e=>{e.preventDefault();try{await signInWithEmailAndPassword(auth,$('email').value,$('password').value);$('password').value='';}catch{notice('تعذر تسجيل الدخول. تحقق من بيانات الحساب.');}};
$('logout').onclick=()=>signOut(auth);
function render(){
 for(const [status,target] of [['pending','pending'],['completed','completed']]){
  const root=$(target);root.replaceChildren();
  const filtered=rows.filter(r=>r.status===status).sort((a,b)=>a.category.localeCompare(b.category,'ar')||a.name.localeCompare(b.name,'ar'));
  for(const r of filtered){
   const el=document.createElement('article'), details=document.createElement('div'), title=document.createElement('strong'), sub=document.createElement('small');
   title.textContent=r.name;sub.textContent=r.category+' · '+r.quantity+' '+r.unit+(r.completedBy?' · '+(r.completedBy===current.uid?'اشتريته أنت':'اشتراه الطرف الآخر'):'');
   details.append(title,sub);const action=button(status==='pending'?'تم الشراء':'تراجع',()=>transition(r));action.disabled=busy.has(r.id);el.append(details,action);root.append(el);
  }
  if(!filtered.length)root.textContent=status==='pending'?'لا توجد أغراض متبقية':'لا توجد مشتريات مكتملة';
 }
 $('count').textContent=rows.filter(r=>r.status==='pending').length;
 renderCatalog();
}
function renderCatalog(){
 const root=$('cards');root.replaceChildren();
 const term=$('search').value.trim(),category=$('category').value;
 for(const item of catalog.filter(i=>(!category||i.category===category)&&(!term||i.name.includes(term)))){
  const exists=rows.some(r=>r.id===item.key&&r.status==='pending');
  const b=button((exists?'✓ ':'＋ ')+item.name,()=>choose(item));b.disabled=exists||busy.has(item.key)||!allowed;root.append(b);
 }
}
async function add(item,quantity,unit){
 if(!allowed||!current||busy.has(item.key))return;
 if(!Number.isFinite(quantity)||quantity<=0||quantity>10000||unit.length>32)return;
 busy.add(item.key);render();
 try{await runTransaction(db,async tx=>{
  const target=doc(ref,item.key),snap=await tx.get(target);
  if(snap.exists()){if(snap.data().status==='pending')return;
   const old=snap.data();
   if(old.quantity!==quantity||old.unit!==unit)throw Error('repeat-quantity');
   tx.set(doc(collection(target,'purchases')),old);
   tx.update(target,{status:'pending',completedBy:null,updatedAt:serverTimestamp()});
   return;
  }
  tx.set(target,{name:item.name,category:item.category,quantity,unit,status:'pending',addedBy:current.uid,completedBy:null,updatedAt:serverTimestamp()});
 });
 notice('تمت الإضافة');}catch{notice('تعذرت الإضافة. تحقق من اتصال الإنترنت.');}finally{busy.delete(item.key);render();}
}
async function transition(r){
 if(!allowed||!current||busy.has(r.id))return;
 busy.add(r.id);render();
 try{await runTransaction(db,async tx=>{
  const target=doc(ref,r.id),snap=await tx.get(target);
  if(!snap.exists()||snap.data().status!==r.status)return;
  tx.update(target,{status:r.status==='pending'?'completed':'pending',completedBy:r.status==='pending'?current.uid:null,updatedAt:serverTimestamp()});
 });notice('تم تحديث القائمة');}catch{notice('تعذر تحديث القائمة. تحقق من اتصال الإنترنت.');}finally{busy.delete(r.id);render();}
}
$('category').onchange=renderCatalog;$('search').oninput=renderCatalog;
fetch('./catalog.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{catalog=data;for(const c of ['',...new Set(data.map(i=>i.category))]){const o=document.createElement('option');o.value=c;o.textContent=c||'الكل';$('category').append(o);}renderCatalog();}).catch(()=>notice('تعذر تحميل دليل الأغراض'));
onAuthStateChanged(auth,user=>{
 stop?.();stop=null;current=user;rows=[];allowed=false;$('home').hidden=true;$('login').hidden=!!user;$('logout').hidden=!user;$('pending').replaceChildren();$('completed').replaceChildren();
 if(!user){notice('');return;}
 notice('جارٍ التحقق من صلاحية الحساب...');
 stop=onSnapshot(ref,{includeMetadataChanges:true},snapshot=>{
  if(snapshot.metadata.fromCache&&!allowed){notice('يلزم الاتصال للتحقق من الحساب أولاً');return;}
  allowed=true;$('home').hidden=false;rows=snapshot.docs.map(d=>({id:d.id,...d.data()}));render();notice(snapshot.metadata.fromCache?'عرض البيانات المحفوظة محلياً':'متصل — القائمة محدثة');
 },()=>{allowed=false;rows=[];$('home').hidden=true;notice('هذا الحساب غير مصرح له أو تعذر الاتصال بالخادم.');});
});
