import {initializeApp} from 'firebase/app';
import {initializeAuth,signInWithEmailAndPassword,signOut,onAuthStateChanged,browserSessionPersistence,connectAuthEmulator,sendPasswordResetEmail} from 'firebase/auth';
import {initializeFirestore,memoryLocalCache,collection,doc,onSnapshot,getDocsFromServer,connectFirestoreEmulator} from 'firebase/firestore';
import {firebaseConfig} from './firebase-config.js';
import {saveShoppingItem,transitionShoppingItem} from './purchases.js';
const $=id=>document.getElementById(id);
const notice=t=>{$('notice').textContent=t};
const app=initializeApp(firebaseConfig),auth=initializeAuth(app,{persistence:browserSessionPersistence});
const db=initializeFirestore(app,{localCache:memoryLocalCache()});
if (MANZIL_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
const ref=collection(db,'households/home/items');
let current=null, rows=[], stop=null, allowed=false, catalog=[], busy=new Set();
let chosen=null, quantity=1, session=0, online=false;
let favorites=new Set();
function toggleFavorite(key){if(favorites.has(key))favorites.delete(key);else favorites.add(key);try{localStorage.setItem('manzil-favorites-'+current.uid,JSON.stringify([...favorites]));}catch{}renderCatalog();}
$('favoritesOnly').onchange=renderCatalog;
const normalizeName = name => name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
$('customForm').onsubmit = async event => {
  event.preventDefault();
  if (!allowed || !online) return;
  const activeSession = session;
  const name = $('customName').value.trim();
  if (!name) return;
  const normalized = normalizeName(name);
  const existing = catalog.find(item => normalizeName(item.name) === normalized);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  if (activeSession !== session || !allowed || !online) return;
  const key = 'custom-' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2,'0')).join('');
  const existingCustom = rows.find(item => item.id === key);
  choose(existing || {key, name: existingCustom?.name ?? name, category:'أخرى'});
};
$('loadArchive').onclick=async()=>{if(!allowed||!online||!current)return;const user=current.uid,activeSession=session;const root=$('archive');root.textContent='جارٍ التحميل';try{const results=await Promise.all(rows.map(r=>getDocsFromServer(collection(doc(ref,r.id),'purchases'))));if(session!==activeSession||!allowed)return;root.replaceChildren();const all=results.flatMap(x=>x.docs.map(d=>d.data())).sort((a,b)=>(b.updatedAt?.toMillis()||0)-(a.updatedAt?.toMillis()||0));for(const r of all){const el=document.createElement('article');el.textContent=r.name+' · '+r.quantity+' '+r.unit+' · '+(r.completedBy===user?'اشتريته أنت':'اشتراه الطرف الآخر')+' · '+(r.updatedAt?.toDate().toLocaleDateString('ar-KW')||'');root.append(el);}if(!all.length)root.textContent='لا توجد سجلات سابقة';}catch{if(session===activeSession&&allowed)root.textContent='تعذر تحميل السجل';}};
const setQty=n=>{quantity=Math.max(.5,Math.min(10000,n));$('qty').textContent=quantity;};
$('minus').onclick=()=>setQty(quantity-1);$('plus').onclick=()=>setQty(quantity+1);
for(const n of [.5,1,2,5,10]){const b=button(String(n),()=>setQty(n));b.type='button';$('presets').append(b);}
$('cancelQty').onclick=()=>$('quantityDialog').close();
$('quantityForm').onsubmit=e=>{e.preventDefault();const selection=chosen;const unit=$('unit').value;$('quantityDialog').close();if(selection)add(selection.item,quantity,unit,selection.expected);};
function choose(item){if(!allowed||!online)return;const old=rows.find(r=>r.id===item.key);if(old?.status==='pending'){notice('الغرض موجود في قائمة المشتريات');return;}chosen={item,expected:old};$('chosenName').textContent=item.name;setQty(old?.quantity||1);$('unit').value=old?.unit||'حبة';$('quantityDialog').showModal();}
function button(text,action){const b=document.createElement('button');b.textContent=text;b.onclick=action;return b;}
function tab(id){for(const key of ['shopping','catalog','history'])$(key).hidden=key!==id;document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-current',b.dataset.tab===id?'page':'false'));}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('login').onsubmit=async e=>{e.preventDefault();const submit=e.currentTarget.querySelector('button');submit.disabled=true;try{await signInWithEmailAndPassword(auth,$('email').value.trim(),$('password').value);}catch{notice('تعذر تسجيل الدخول. تحقق من بيانات الحساب.');}finally{$('password').value='';submit.disabled=false;}};
$('resetPassword').onclick=async()=>{
  const email=$('email');
  if(!email.reportValidity())return;
  const activeSession=session;
  $('resetPassword').disabled=true;
  try{await sendPasswordResetEmail(auth,email.value.trim());}catch{}
  finally{
    $('resetPassword').disabled=false;
    if(activeSession===session)notice('إذا كان البريد مرتبطاً بحساب، سيصلك رابط تعيين كلمة المرور.');
  }
};
$('logout').onclick=()=>signOut(auth);
window.addEventListener('offline',()=>{
  if(!allowed)return;
  online=false;
  $('connection').textContent='انقطع الاتصال — القائمة للعرض فقط';
  render();
});
function render(){
 for(const [status,target] of [['pending','pending'],['completed','completed']]){
  const root=$(target);root.replaceChildren();
  const filtered=rows.filter(r=>r.status===status).sort((a,b)=>a.category.localeCompare(b.category,'ar')||a.name.localeCompare(b.name,'ar'));
  for(const r of filtered){
   const el=document.createElement('article'), details=document.createElement('div'), title=document.createElement('strong'), sub=document.createElement('small');
   title.textContent=r.name;sub.textContent=r.category+' · '+r.quantity+' '+r.unit+(r.completedBy?' · '+(r.completedBy===current.uid?'اشتريته أنت':'اشتراه الطرف الآخر'):'');
   details.append(title,sub);const action=button(status==='pending'?'تم الشراء':'تراجع',()=>transition(r));action.disabled=!online||busy.has(r.id);el.append(details,action);root.append(el);
  }
  if(!filtered.length)root.textContent=status==='pending'?'لا توجد أغراض متبقية':'لا توجد مشتريات مكتملة';
 }
 $('count').textContent=rows.filter(r=>r.status==='pending').length;
 $('loadArchive').disabled=!online;
 $('customForm').querySelector('button').disabled=!online;
 renderCatalog();
}
function renderCatalog(){
 const root=$('cards');root.replaceChildren();
 const term=$('search').value.trim(),category=$('category').value;
 for(const item of [...catalog,...rows.filter(r=>r.id.startsWith('custom-')).map(r=>({key:r.id,name:r.name,category:r.category}))].filter(i=>(!category||i.category===category)&&(!term||i.name.includes(term))&&(!$('favoritesOnly').checked||favorites.has(i.key)))){
  const exists=rows.some(r=>r.id===item.key&&r.status==='pending');
  const b=button((exists?'✓ ':'＋ ')+item.name,()=>choose(item));b.disabled=exists||busy.has(item.key)||!allowed||!online;const card=document.createElement('div');const star=button(favorites.has(item.key)?'★':'☆',()=>toggleFavorite(item.key));star.setAttribute('aria-label','المفضلة: '+item.name);star.setAttribute('aria-pressed',String(favorites.has(item.key)));star.disabled=!allowed;card.append(b,star);root.append(card);
 }
}
const outcomes = {
  'already-pending': 'الغرض موجود في قائمة المشتريات',
  conflict: 'غيّر الطرف الآخر هذا الغرض. راجع القائمة المحدثة.',
  added: 'تمت الإضافة', repeated: 'أُضيف الغرض مرة أخرى وحُفظت عملية الشراء السابقة',
  completed: 'تم تسجيل الشراء', undone: 'أُلغي تسجيل الشراء وأُعيد الغرض إلى القائمة',
};
async function changeItem(id, operation) {
  if (!allowed || !online || !current || busy.has(id)) return;
  const activeSession = session;
  busy.add(id);
  render();
  try {
    const result = await operation(doc(ref,id), current.uid);
    if (activeSession === session && allowed) notice(outcomes[result]);
  } catch {
    if (activeSession === session && allowed) notice('تعذر تحديث القائمة. تحقق من اتصال الإنترنت.');
  } finally {
    if (activeSession === session && allowed) {
      busy.delete(id);
      render();
    }
  }
}
function add(item, quantity, unit, expected) {
  if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 10000 || !unit) return;
  return changeItem(item.key, (target, uid) => saveShoppingItem(db,target,item,{quantity,unit},uid,expected));
}
function transition(item) {
  return changeItem(item.id, (target, uid) => transitionShoppingItem(db,target,uid,item));
}
$('category').onchange=renderCatalog;$('search').oninput=renderCatalog;
fetch('./catalog.json').then(r=>{if(!r.ok)throw Error();return r.json()}).then(data=>{catalog=data;for(const c of ['',...new Set(data.map(i=>i.category))]){const o=document.createElement('option');o.value=c;o.textContent=c||'الكل';$('category').append(o);}renderCatalog();}).catch(()=>notice('تعذر تحميل دليل الأغراض'));
onAuthStateChanged(auth,user=>{
 const activeSession=++session;
 stop?.();stop=null;current=user;rows=[];allowed=false;online=false;busy.clear();$('home').hidden=true;$('login').hidden=!!user;$('logout').hidden=!user;$('pending').replaceChildren();$('completed').replaceChildren();
 $('archive').replaceChildren();$('cards').replaceChildren();$('search').value='';$('customName').value='';$('email').value='';$('favoritesOnly').checked=false;tab('shopping');if($('quantityDialog').open)$('quantityDialog').close();chosen=null;favorites=new Set();
 if(!user){notice('');return;}
 try{favorites=new Set(JSON.parse(localStorage.getItem('manzil-favorites-'+user.uid)||'[]'));}catch{}
 notice('جارٍ التحقق من صلاحية الحساب...');
 stop=onSnapshot(ref,{includeMetadataChanges:true},snapshot=>{
  if(activeSession!==session||snapshot.metadata.hasPendingWrites)return;
  if(snapshot.metadata.fromCache&&!allowed){notice('يلزم الاتصال للتحقق من الحساب أولاً');return;}
  const firstVerified=!allowed;allowed=true;online=!snapshot.metadata.fromCache;$('home').hidden=false;rows=snapshot.docs.map(d=>({id:d.id,...d.data()}));render();
  $('connection').textContent=online?'متصل — القائمة محدثة':'انقطع الاتصال — القائمة للعرض فقط';
  if(firstVerified)notice('');
 },()=>{if(activeSession!==session)return;allowed=false;online=false;rows=[];busy.clear();$('home').hidden=true;$('pending').replaceChildren();$('completed').replaceChildren();$('archive').replaceChildren();$('cards').replaceChildren();if($('quantityDialog').open)$('quantityDialog').close();notice('هذا الحساب غير مصرح له أو تعذر الاتصال بالخادم.');});
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./service-worker.js').catch(() => {
    // The online app remains usable if the browser declines offline storage.
  });
}
