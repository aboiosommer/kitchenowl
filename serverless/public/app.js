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
  const b=button((exists?'✓ ':'＋ ')+item.name,()=>add(item));b.disabled=exists||busy.has(item.key)||!allowed;root.append(b);
 }
}
async function add(item){
 if(!allowed||!current||busy.has(item.key))return;
 const raw=window.prompt('الكمية المطلوبة','1');if(raw===null)return;
 const quantity=Number(raw);if(!Number.isFinite(quantity)||quantity<=0||quantity>10000){notice('أدخل كمية صحيحة');return;}
 const unit=window.prompt('الوحدة (حبة، كغ، لتر، عبوة...)','حبة');if(unit===null||unit.length>32)return;
 busy.add(item.key);render();
 try{await runTransaction(db,async tx=>{
  const target=doc(ref,item.key),snap=await tx.get(target);
  if(snap.exists()){if(snap.data().status==='pending')return;throw Error('completed');}
  tx.set(target,{name:item.name,category:item.category,quantity,unit,status:'pending',addedBy:current.uid,completedBy:null,updatedAt:serverTimestamp()});
 });notice('تمت الإضافة');}catch{notice('تعذرت الإضافة؛ إن كان الغرض مشتَرى سابقاً استخدم التراجع. الإضافة الجديدة تتطلب اتصالاً.');}finally{busy.delete(item.key);render();}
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
