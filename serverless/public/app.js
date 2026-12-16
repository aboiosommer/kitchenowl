import { initializeNotifications } from './notifications.js';
import { createCatalogThumbnail } from './catalog-media.js';
import { asHouseholdPackage, createCommercialPackagePicker, packageSizeLabel, searchHouseholdPackages } from './commercial-packages.js';
import { initializeHouseholdProfiles } from './profiles.js';
import { outstandingManualExpenses } from './receipt-store.js';
import { initializePriceHistory } from './price-history.js';
import { initializeReconciliation } from './receipt-reconcile.js';
import { initializeReceipts } from './receipts.js';
import { initializeScanner } from './scanner.js';
import { initializeFamily } from './family.js';
import { readHouseholdRoute, favoriteStorageKey } from './tenant-context.js';
import { discoverHouseholds } from './household-directory.js';
import { createQuickAddQueue } from './quick-add-queue.js';
import { initializeApp } from 'firebase/app';
import { initializeAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, browserSessionPersistence, connectAuthEmulator, sendPasswordResetEmail } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, collection, doc, onSnapshot, getDocFromServer, getDocsFromServer, query, orderBy, limit, where, startAfter, Timestamp, connectFirestoreEmulator } from 'firebase/firestore';
import { createCatalogIndex, exactCatalogMatch, searchCatalog } from './catalog-search.js';
import { firebaseConfig } from './firebase-config.js';
import { actOnShoppingItem, cancellationReasons, dueDate, isDue, kuwaitDate, kuwaitDay, parseFils, saveShoppingItem, transitionShoppingItem } from './purchases.js';

const $ = id => document.getElementById(id);
const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: browserSessionPersistence });
const db = initializeFirestore(app, { localCache: memoryLocalCache() });
if (MANZIL_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:'+MANZIL_AUTH_EMULATOR_PORT, { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', MANZIL_FIRESTORE_EMULATOR_PORT);
}

const householdId = readHouseholdRoute(location.search);
const household = 'households/' + (householdId ?? '_invalid');
const itemRef = collection(db, household+'/items');
const tabs = ['shopping', 'catalog', 'history', 'account'];
const number = new Intl.NumberFormat('ar-KW', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('ar-KW', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuwait' });
const normalize = name => name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const categoryLabel = category => category.replace(/^[^\p{L}\p{N}]+/u, '');
const busy = new Set();
let waitingForReload=false, protectedNavigation=false;
let current = null, session = 0, stop = null, stopRoster = null, allowed = false, online = false;
let rows = [], catalogState = 'idle', favorites = new Set();
let chosen = null, quantity = 1, archiveRequest = 0, currentTab = 'shopping';
const addQueue=createQuickAddQueue({
  identifier:()=>doc(collection(db,household+'/activity')).id,
  online:()=>online,
  active:owner=>allowed && owner===session && Boolean(current),
  submit:(entry,replay)=>saveShoppingItem(db,doc(itemRef,entry.id),entry.product,entry.selection,entry.uid,entry.expected,
    {operationId:entry.operationId,replay}),
  changed:entry=>{renderAddStatus();patchCatalogMembership(entry.id);checkPendingNavigation();reloadWhenIdle();},
  measure:(kind,started)=>{if(MANZIL_EMULATOR)performance.measure('manzil:add:'+kind,{start:started});},
});

function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
}

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('icon');
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(svg.namespaceURI, 'use');
  use.setAttribute('href', '#i-' + name);
  svg.append(use);
  return svg;
}

function state(iconName, title, description, action) {
  const card = element('div', 'state-card');
  const mark = element('span', 'round-icon');
  mark.append(icon(iconName));
  card.append(mark, element('h3', null, title), element('p', 'muted', description));
  if (action) card.append(action);
  return card;
}

function button(text, onClick, className, iconName) {
  const control = element('button', className);
  control.type = 'button';
  if (iconName) control.append(icon(iconName));
  if (text) control.append(document.createTextNode(text));
  control.addEventListener('click', onClick);
  return control;
}

function notice(text = '', error = false) {
  $('notice').textContent = text;
  $('notice').toggleAttribute('data-error', error);
}

const householdProfiles=initializeHouseholdProfiles({
  db,auth,household,canWrite:()=>allowed && online && Boolean(current),
  onChange:()=>{ if (allowed) render(); },announce:notice,
});
const notifications=initializeNotifications({
  db,household:householdId ?? '_invalid',allowed:()=>allowed,online:()=>online,open:openDialog,
  goToHistory:(id,name)=>{
    selectTab('history',true);
    showActivity(id ? {id,name} : undefined);
    $(id ? 'activityScope' : 'showActivity').focus({preventScroll:true});
  },
  element,button,icon,
});

const addMessages={
  saving:'جارٍ الحفظ',waiting:'بانتظار المزامنة',failed:'تعذر التأكد من الحفظ',
  synced:'تم الحفظ',present:'موجود بالفعل في القائمة',
  conflict:'تغيّر الغرض. راجع القائمة قبل المحاولة.',restore:'أعد الغرض إلى القائمة من إجراءات الغرض.',
};
function renderAddStatus() {
  const root=$('addStatus'), draft=$('pendingAdds');
  const entries=addQueue.values();
  root.hidden=!entries.length;
  draft.hidden=true;
  root.replaceChildren();
  draft.replaceChildren();
  const purchased=new Set(rows.filter(item=>item.status==='pending').map(item=>item.id));
  for (const entry of entries) {
    const line=element('div','add-status-row');
    line.dataset.addState=entry.state;
    const copy=element('div','item-details');
    const name=element('strong',null,entry.product.name);
    name.dir='auto';
    copy.append(name,element('small',null,addMessages[entry.state]));
    line.append(copy);
    if (['failed','waiting'].includes(entry.state) && (!entry.running || entry.recheck)){
      const retry=button(entry.state==='waiting'?'تحقق وأعد المحاولة':'إعادة المحاولة',()=>addQueue.retry(entry.id),'text-button');
      retry.disabled=!online;
      line.append(retry);
    }
    if(!entry.running && ['failed','conflict','restore'].includes(entry.state)){
      const hide=button('',()=>addQueue.dismiss(entry.id),'icon-button','close');
      hide.setAttribute('aria-label','إغلاق حالة '+entry.product.name);
      line.append(hide);
    }
    root.append(line);
    if(['saving','waiting','failed'].includes(entry.state) && !purchased.has(entry.id)){
      const provisional=element('article','item-row item-provisional');
      provisional.dataset.pendingAdd='true';
      provisional.dataset.addState=entry.state;
      const summary=element('div','item-details');
      summary.append(element('strong',null,entry.product.name),
        element('small',null,number.format(entry.selection.quantity)+' '+entry.selection.unit+' · '+addMessages[entry.state]));
      provisional.append(summary);
      draft.append(provisional);
      draft.hidden=false;
    }
  }
}
function warnBeforeNavigation(event) {
  event.preventDefault();
  event.returnValue='';
}
function checkPendingNavigation() {
  const pending=addQueue.values().some(entry=>['saving','waiting','failed'].includes(entry.state));
  if(pending===protectedNavigation)return;
  protectedNavigation=pending;
  if(pending)window.addEventListener('beforeunload',warnBeforeNavigation);
  else window.removeEventListener('beforeunload',warnBeforeNavigation);
}
function reloadWhenIdle(){
  if(waitingForReload && !busy.size && !addQueue.values().length){
    waitingForReload=false;
    window.location.reload();
  }
}
function queueShoppingItem(item, selection, expected) {
  if (!allowed || !online || !current || busy.has(item.key)) return;
  return addQueue.add({id:item.key,session,uid:current.uid,product:shoppingProduct(item),selection,expected});
}

function openDialog(dialog) {
  if (!dialog.open) {
    dialog.returnValue = '';
    dialog.showModal();
    document.body.classList.add('dialog-open');
  }
}

for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('close', () => {
    document.body.classList.toggle('dialog-open', Boolean(document.querySelector('dialog[open]')));
  });
}

function syncViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
  const keyboard = viewport.scale === 1 && inset > 110 &&
    document.activeElement.matches('input:not([type="checkbox"]),textarea');
  document.body.classList.toggle('keyboard-open', keyboard);
  document.documentElement.style.setProperty('--visible-height', Math.floor(viewport.height) + 'px');
  document.documentElement.style.setProperty('--keyboard-inset', keyboard ? Math.floor(inset) + 'px' : '0px');
}

window.visualViewport?.addEventListener('resize', syncViewport, { passive: true });
window.visualViewport?.addEventListener('scroll', syncViewport, { passive: true });
document.addEventListener('focusin', syncViewport);
document.addEventListener('focusout', () => requestAnimationFrame(syncViewport));

function selectTab(id, focus = false) {
  const changed = currentTab !== id;
  currentTab = id;
  for (const key of tabs) $(key).hidden = key !== id;
  document.querySelectorAll('[data-tab]').forEach(control => {
    if (control.dataset.tab === id) control.setAttribute('aria-current', 'page');
    else control.removeAttribute('aria-current');
  });
  if (id === 'catalog') {
    if (catalogState === 'idle') loadCatalog();
    else renderCatalog();
  }
  if (focus && changed) {
    window.scrollTo(0, 0);
    $(id).querySelector('h2').focus({ preventScroll: true });
  }
}
for (const control of document.querySelectorAll('[data-tab], [data-go]')) {
  control.addEventListener('click', () => selectTab(control.dataset.tab ?? control.dataset.go, true));
}

function selectHistory(view) {
  for (const [name,control] of [['completed','showCompleted'],['archive','loadArchive'],['activity','showActivity']]) {
    $(name+'View').hidden=name!==view;
    $(control).setAttribute('aria-pressed',String(name===view));
  }
}
$('showCompleted').onclick = () => selectHistory('completed');

function selectAuth(reset, focus = false) {
  $('login').hidden = reset;
  $('resetForm').hidden = !reset;
  if (focus) (reset ? $('resetHeading') : $('email')).focus();
}
$('resetPassword').onclick = () => {
  $('resetEmail').value = $('email').value.trim();
  notice();
  selectAuth(true, true);
};
$('backLogin').onclick = () => {
  $('email').value = $('resetEmail').value.trim();
  notice();
  selectAuth(false, true);
};
$('showPassword').onclick = () => {
  const visible = $('password').type === 'password';
  $('password').type = visible ? 'text' : 'password';
  $('showPassword').setAttribute('aria-pressed', String(visible));
  $('showPassword').setAttribute('aria-label', visible ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور');
};
$('login').onsubmit = async event => {
  event.preventDefault();
  const submit = event.currentTarget.querySelector('[type=submit]');
  submit.disabled = true;
  const label = submit.firstChild;
  const text = label.textContent;
  label.textContent = 'جارٍ تسجيل الدخول… ';
  notice();
  try {
    await signInWithEmailAndPassword(auth, $('email').value.trim(), $('password').value);
  } catch {
    notice('تعذر تسجيل الدخول. تحقق من بيانات الحساب والاتصال.', true);
  } finally {
    $('password').value = '';
    label.textContent = text;
    submit.disabled = false;
  }
};
$('resetForm').onsubmit = async event => {
  event.preventDefault();
  const active = session;
  const submit = event.currentTarget.querySelector('[type=submit]');
  submit.disabled = true;
  submit.textContent = 'جارٍ الإرسال…';
  notice();
  try {
    await sendPasswordResetEmail(auth, $('resetEmail').value.trim());
    if (active === session) notice('إذا كان البريد مرتبطاً بحساب، سيصلك رابط تعيين كلمة المرور.');
  } catch (error) {
    if (active !== session) return;
    if (error.code === 'auth/network-request-failed') notice('تعذر الاتصال. أعد المحاولة عند عودة الإنترنت.', true);
    else notice('إذا كان البريد مرتبطاً بحساب، سيصلك رابط تعيين كلمة المرور.');
  } finally {
    submit.disabled = false;
    submit.textContent = 'إرسال الرابط';
  }
};

$('openLogout').onclick = () => openDialog($('logoutDialog'));
$('logoutDialog').addEventListener('close', () => {
  if ($('logoutDialog').returnValue === 'logout') signOut(auth).catch(() => notice('تعذر تسجيل الخروج. أعد المحاولة.', true));
});
$('gateLogout').onclick = () => signOut(auth).catch(() => notice('تعذر تسجيل الخروج. أعد المحاولة.', true));

function setConnection(connected) {
  online = connected;
  householdProfiles.sync();
  notifications.sync();
  const badge = $('connection');
  badge.hidden = !allowed;
  badge.toggleAttribute('data-offline', !connected);
  badge.replaceChildren();
  if (!connected) badge.append(icon('offline'));
  badge.append(document.createTextNode(connected ? 'متصل' : 'انقطع الاتصال'));
  badge.title = connected ? 'القائمة محدثة' : 'القائمة للعرض فقط حتى يعود الاتصال';
}

function updateFavorites(key) {
  if (!allowed || !current) return;
  if (favorites.has(key)) favorites.delete(key);
  else favorites.add(key);
  try { localStorage.setItem(favoriteStorageKey(householdId,current.uid), JSON.stringify([...favorites])); } catch {}
  renderCatalog();
  [...$('cards').querySelectorAll('[data-favorite]')].find(control => control.dataset.favorite === key)?.focus({ preventScroll: true });
}

const browsePageSize = 28;
const searchPageSize = 10;
let activeCategory = '', catalogView = 'browse', catalogPage = 0;
let catalogIndex = [], categoryById = new Map(), productByKey = new Map();
let archiveCache = null, archiveTask = null;
let displayedCatalogRevision='';
const displayedCatalogCards=new Map();
const archiveByCycle = new Map();

function clearCatalogView() {
  activeCategory = '';
  catalogView = 'browse';
  catalogPage = 0;
  archiveCache = null;
  archiveTask = null;
  archiveByCycle.clear();
  $('subcategory').value = '';
  syncCatalogControls();
}

function iconFor(item) {
  return categoryById.get(item.categoryId)?.icon ?? 'bag';
}

function syncCatalogControls() {
  $('catalogViews').querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.catalogView === catalogView));
  });
  $('categories').querySelectorAll('button').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.category === activeCategory));
  });
  const browsing = catalogView === 'browse';
  $('categories').hidden = !browsing;
  $('subcategoryField').hidden = !activeCategory || !browsing;
}

function renderCategories() {
  const controls = [button('الكل', () => selectCategory(''), 'category-chip', 'grid')];
  controls[0].dataset.category = '';
  for (const category of categoryById.values()) {
    const control = button(category.nameAr, () => selectCategory(category.id), 'category-chip', category.icon);
    control.dataset.category = category.id;
    controls.push(control);
  }
  $('categories').replaceChildren(...controls);
  syncCatalogControls();
}

function selectCategory(id) {
  activeCategory = id;
  catalogPage = 0;
  const options = [element('option',null,'كل الأقسام الفرعية')];
  options[0].value = '';
  for (const subgroup of categoryById.get(id)?.subcategories ?? []) {
    const option = element('option',null,subgroup.nameAr);
    option.value = subgroup.id;
    options.push(option);
  }
  $('subcategory').replaceChildren(...options);
  syncCatalogControls();
  renderCatalog();
}

function customCatalogItems() {
  return rows.filter(row => row.id.startsWith('custom-')).map(row => ({
    key:row.id, nameAr:row.name, nameEn:row.name, defaultUnit:'حبة',
  }));
}

function archiveRevision() {
  return rows.map(row => row.id + ':' + (row.cycle ?? 'legacy')).sort().join('|');
}

async function getArchive() {
  const revision = archiveRevision();
  if (archiveCache?.revision === revision) return archiveCache.history;
  if (archiveTask?.revision === revision) return archiveTask.promise;
  if (!online) throw new Error('Offline');
  const active = session;
  const source = rows.map(row => ({key:row.id,cycle:row.cycle ?? 'legacy'}));
  const promise = (async () => {
    const history = [];
    for (let offset=0; offset<source.length; offset+=8) {
      if (active!==session || !allowed) throw new Error('Household changed');
      const results = await Promise.all(source.slice(offset,offset+8).map(async ({key,cycle}) => {
        const cacheKey = key + ':' + cycle;
        if (archiveByCycle.has(cacheKey)) return archiveByCycle.get(cacheKey);
        const snapshots = await getDocsFromServer(collection(doc(itemRef,key),'purchases'));
        const purchases = snapshots.docs.map(snapshot => ({key,...snapshot.data()}));
        if (active===session && allowed) archiveByCycle.set(cacheKey,purchases);
        return purchases;
      }));
      history.push(...results.flat());
    }
    if (active!==session || !allowed) throw new Error('Household changed');
    history.sort((a,b)=>(b.updatedAt?.toMillis() ?? 0)-(a.updatedAt?.toMillis() ?? 0));
    if (archiveRevision() === revision) archiveCache = {revision,history};
    return history;
  })();
  archiveTask = {revision,promise};
  try { return await promise; }
  finally { if (archiveTask?.promise===promise) archiveTask=null; }
}

function historyRank(view) {
  const stats = new Map();
  const completed = rows.filter(row=>row.status==='completed').map(row=>({key:row.id,...row}));
  for (const entry of [...completed,...(archiveCache?.history ?? [])]) {
    const stat = stats.get(entry.key) ?? {key:entry.key,count:0,last:0,nameAr:entry.name};
    stat.count++;
    stat.last = Math.max(stat.last,entry.updatedAt?.toMillis() ?? 0);
    stats.set(stat.key,stat);
  }
  return [...stats.values()].filter(stat=>view==='recent' || stat.count>1)
    .sort((a,b)=>(view==='frequent' ? b.count-a.count : 0) || b.last-a.last);
}

function catalogCard(item, count) {
  const card = element('div','product');
  const addDetails = button('',()=>choose(item),'product-main');
  addDetails.append(createCatalogThumbnail(item,icon(iconFor(item))));
  addDetails.append(element('span','product-name',item.nameAr));
  if (item.nameEn && item.nameEn !== item.nameAr) {
    const secondary = element('bdi','product-en',item.nameEn);
    secondary.lang='en';
    addDetails.append(secondary);
  }
  addDetails.setAttribute('aria-label',item.nameAr);

  const footer = element('div','product-footer');
  const star = button('',()=>updateFavorites(item.key),'icon-button','star');
  star.setAttribute('aria-label','المفضلة: '+item.nameAr);
  star.setAttribute('aria-pressed',String(favorites.has(item.key)));
  star.dataset.favorite = item.key;
  footer.append(star);
  const flag=element('span','already-listed','في القائمة');
  flag.prepend(icon('check'));
  const add=button('',()=>quickAdd(item),'icon-button quick-add','plus');
  add.setAttribute('aria-label','إضافة سريعة: '+item.nameAr);
  footer.append(flag,add);
  displayedCatalogCards.set(item.key,{card,addDetails,flag,add});
  if (count) card.append(element('p','product-frequency','مرات الشراء: '+number.format(count)));
  card.prepend(addDetails);
  card.append(footer);
  return card;
}

async function findRegisteredPackages(phrase){
  const active=session;
  const root=$('cards');
  const unchanged=()=>active===session&&allowed&&currentTab==='catalog'&&$('search').value.trim()===phrase;
  root.replaceChildren(state('search','جارٍ البحث في العبوات المسجّلة…',''));
  try {
    const snapshot=await getDocsFromServer(query(collection(db,household+'/barcodes'),limit(25)));
    if(!unchanged())return;
    const packages=snapshot.docs.map(row=>asHouseholdPackage(row.id,row.data(),row.data().genericId)).filter(Boolean);
    const results=searchHouseholdPackages(packages,phrase);
    root.replaceChildren(...(results.length?results.map(product=>{
      const generic=productByKey.get(product.genericId)??customCatalogItems().find(item=>item.key===product.genericId);
      const card=element('article','registered-package');
      const title=element('strong',null,product.nameAr);
      const detail=element('small',null,[product.brand,product.variant,packageSizeLabel(product)].filter(Boolean).join(' · '));
      const open=button('اختيار العبوة',()=>{if(generic)choose(generic,{mapping:{id:product.id,data:snapshot.docs.find(doc=>doc.id===product.id).data()}});},'secondary');
      open.disabled=!generic;
      card.append(title,detail,open);
      return card;
    }):[state('search','لم نعثر على عبوات مسجّلة مطابقة','يمكنك البحث باسم الغرض العام أو تسجيل الباركود يدوياً.')]));
  } catch {if(unchanged())root.replaceChildren(state('offline','تعذر تحميل العبوات المسجّلة','حاول مجدداً عند عودة الاتصال.'));}
}
function catalogDataRevision(){
  const values=[];
  for(const row of rows){
    if(row.id.startsWith('custom-'))values.push([row.id,row.name]);
    if(catalogView!=='browse' && row.status==='completed')values.push([row.id,row.updatedAt?.toMillis()]);
  }
  if(catalogView!=='browse')values.push(archiveCache?.revision,Boolean(archiveTask));
  return JSON.stringify(values);
}
function patchCatalogMembership(productId) {
  if (currentTab!=='catalog' || !allowed || !displayedCatalogCards.size) return;
  const pending = new Set(rows.filter(row=>row.status==='pending').map(row=>row.id));
  const touched=productId ? (displayedCatalogCards.has(productId)?[[productId,displayedCatalogCards.get(productId)]]:[]) : displayedCatalogCards;
  for(const [key,{card,addDetails,flag,add}] of touched){
    const present=pending.has(key), queued=addQueue.blocks(key), blocked=queued||busy.has(key)||!online;
    addDetails.disabled=present||blocked;
    add.disabled=present||blocked;
    add.hidden=present;
    flag.hidden=!present;
    if(queued)card.setAttribute('aria-busy','true');
    else card.removeAttribute('aria-busy');
  }
}

function renderCatalog() {
  if (currentTab!=='catalog' || !allowed) return;
  displayedCatalogCards.clear();
  displayedCatalogRevision=catalogDataRevision();
  const root=$('cards');
  $('catalogMore').hidden = true;
  $('catalogPrevious').hidden = true;
  $('catalogCount').textContent = '';
  if (catalogState==='idle' || catalogState==='loading') {
    root.replaceChildren(state('grid','جارٍ تحميل الدليل…',''));
    return;
  }
  if (catalogState==='error') {
    root.replaceChildren(state('offline','تعذر تحميل الدليل','تحقق من الاتصال وحاول مجدداً.',button('إعادة المحاولة',loadCatalog,'secondary')));
    return;
  }
  const query = $('search').value.trim();
  const pageSize = query ? searchPageSize : browsePageSize;
  const subgroup = $('subcategory').value;
  const starred = $('favoritesOnly').checked;
  const custom = customCatalogItems();
  const baseFilter = item => (!starred || favorites.has(item.key));
  let products, stats;
  if (catalogView==='browse') {
    products = searchCatalog([...createCatalogIndex(custom),...catalogIndex],query,item =>
      baseFilter(item) && (!activeCategory || item.categoryId===activeCategory) && (!subgroup || item.subcategoryId===subgroup));
  } else {
    const ranked = historyRank(catalogView);
    stats = new Map(ranked.map(stat=>[stat.key,stat]));
    const customByKey = new Map(custom.map(item=>[item.key,item]));
    const historyItems = ranked.map(stat=>productByKey.get(stat.key) ?? customByKey.get(stat.key) ?? {
      key:stat.key,nameAr:stat.nameAr,nameEn:stat.nameAr,defaultUnit:'حبة',
    });
    const matching = new Set(searchCatalog(createCatalogIndex(historyItems),query,baseFilter).map(item=>item.key));
    products = historyItems.filter(item=>matching.has(item.key));
  }
  catalogPage = Math.min(catalogPage, Math.max(0,Math.ceil(products.length/pageSize)-1));
  const offset = catalogPage * pageSize;
  const items = products.slice(offset, offset + pageSize);
  if (!items.length) {
    const historyLoading = catalogView!=='browse' && archiveTask;
    const detail = historyLoading ? ['clock','جارٍ تحميل المشتريات السابقة…',''] :
      starred ? ['star','لا توجد نتائج في المفضلة','اضغط على النجمة لحفظ الأغراض.'] :
      catalogView==='frequent' ? ['clock','لا توجد مشتريات متكررة','ستظهر الأغراض التي اشتريتموها أكثر من مرة.'] :
      catalogView==='recent' ? ['clock','لا توجد مشتريات حديثة','ستظهر الأغراض بعد إتمام الشراء.'] :
      ['search','لم نعثر على أغراض مطابقة','جرّب كلمة أخرى أو أضف غرضاً جديداً.'];
    const searchPackages=query && !starred && catalogView==='browse'
      ? button('البحث في العبوات المسجّلة',()=>findRegisteredPackages(query),'secondary','search') : undefined;
    root.replaceChildren(state(...detail,searchPackages));
    return;
  }
  $('catalogCount').textContent = 'الأغراض: '+number.format(products.length);
  root.replaceChildren(...items.map(item=>catalogCard(item,catalogView==='frequent'?stats.get(item.key)?.count:null)));
  patchCatalogMembership();
  $('catalogMore').hidden = offset+pageSize>=products.length;
  $('catalogPrevious').hidden = catalogPage===0;
}

async function loadCatalog() {
  if (catalogState==='loading' || catalogState==='ready') return;
  catalogState='loading';
  renderCatalog();
  try {
    const response=await fetch('./catalog-v3.json');
    if (!response.ok) throw new Error('Catalog unavailable');
    const catalog=await response.json();
    categoryById=new Map(catalog.categories.map(category=>[category.id,category]));
    productByKey=new Map(catalog.items.map(item=>[item.key,item]));
    catalogIndex=createCatalogIndex(catalog.items);
    catalogState='ready';
    renderCategories();
  } catch {
    catalogState='error';
  }
  renderCatalog();
}
for (const control of $('catalogViews').querySelectorAll('button')) {
  control.addEventListener('click',async()=>{
    catalogView=control.dataset.catalogView;
    catalogPage=0;
    syncCatalogControls();
    if (catalogView==='browse') {renderCatalog();return;}
    const active=session;
    try {
      const loading=getArchive();
      renderCatalog();
      await loading;
    } catch {
      if (active===session && allowed && catalogView!=='browse') notice('تعذر تحديث المشتريات السابقة.',true);
    }
    if (active===session) renderCatalog();
  });
}
function filterCatalog() {catalogPage=0;renderCatalog();}
$('search').oninput=filterCatalog;
$('subcategory').onchange=filterCatalog;
$('favoritesOnly').onchange=filterCatalog;
function changeCatalogPage(step) {
  catalogPage += step;
  renderCatalog();
  $('catalogCount').focus({preventScroll:true});
  $('catalogCount').scrollIntoView({block:'center'});
}
$('catalogMore').onclick=()=>changeCatalogPage(1);
$('catalogPrevious').onclick=()=>changeCatalogPage(-1);
$('openCustom').onclick = () => {
  if (!online || !allowed) return;
  $('customName').value = '';
  openDialog($('customDialog'));
  $('customName').focus();
};
$('cancelCustom').onclick = () => $('customDialog').close();
$('customForm').onsubmit = async event => {
  event.preventDefault();
  const name = $('customName').value.trim();
  if (!name || !allowed || !online) return;
  const active = session;
  const normalized = normalize(name);
  const existing = exactCatalogMatch([...productByKey.values()], name);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  if (active !== session || !allowed || !online || !$('customDialog').open) return;
  const key = 'custom-' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  const old = rows.find(item => item.id === key);
  $('customDialog').close();
  choose(existing ?? { key, nameAr: old?.name ?? name, defaultUnit: 'حبة' });
};

const presets = [.5, 1, 2, 5, 10];
function setQuantity(value) {
  quantity = Math.max(.5, Math.min(10000, value));
  $('qty').textContent = number.format(quantity);
  [...$('presets').children].forEach((control, i) => control.setAttribute('aria-pressed', String(quantity === presets[i])));
}
for (const value of presets) $('presets').append(button(number.format(value), () => setQuantity(value)));
$('minus').onclick = () => setQuantity(quantity - 1);
$('plus').onclick = () => setQuantity(quantity + 1);
$('cancelQty').onclick = () => $('quantityDialog').close();
$('quantityForm').onsubmit = event => {
  event.preventDefault();
  const selected = chosen;
  const unit = $('unit').value;
  const commercialPreference=packagePicker.selection();
  if (!commercialPreference) { notice('اختر العبوة أو الماركة من سجل الأسرة.',true);return; }
  $('quantityDialog').close();
  if (selected && unit) queueShoppingItem(selected.item,{quantity,unit,commercialPreference},selected.expected);
};
function choose(item,{mapping,preference}={}) {
  if (!allowed || !online) return;
  const previous = rows.find(row => row.id === item.key);
  if (previous?.status === 'pending') {
    notice('الغرض موجود في قائمة المشتريات');
    return;
  }
  if (['postponed','cancelled'].includes(previous?.status)) {
    openItemActions(previous);
    return;
  }
  chosen = { item, expected: previous };
  packagePicker.start(item,{mapping,preference:preference??previous?.commercialPreference});
  $('chosenName').textContent = item.nameAr;
  setQuantity(previous?.quantity ?? 1);
  const subgroup = categoryById.get(item.categoryId)?.subcategories.find(row=>row.id===item.subcategoryId);
  const legacyUnits = ['حبة','كغ','غرام','لتر','عبوة','علبة','كرتون','ربطة'];
  const units = new Set([...(item.units ?? subgroup?.units ?? legacyUnits), ...(item.legacy || previous ? legacyUnits : [])]);
  $('unit').replaceChildren(...[...units].map(value=>element('option',null,value)));
  $('unit').value = previous?.unit ?? item.defaultUnit ?? 'حبة';
  if (!$('unit').value) $('unit').selectedIndex = 0;
  openDialog($('quantityDialog'));
}

function shoppingProduct(item) {
  return { name:item.nameAr, category:categoryById.get(item.categoryId)?.nameAr ?? 'أخرى' };
}
function quickAdd(item) {
  const previous=rows.find(row=>row.id===item.key);
  if (previous?.status==='pending') return;
  if (['postponed','cancelled'].includes(previous?.status)) return openItemActions(previous);
  return queueShoppingItem(item,{quantity:1,unit:item.defaultUnit ?? 'حبة'},previous);
}

const activeActions = { edited:'تعديل الغرض', postponed:'تأجيل', cancelled:'إلغاء الغرض', completed:'تسجيل الشراء والتكلفة' };
const priorityLabels = {urgent:'عاجلة',normal:'عادية',low:'منخفضة'};
const lifecycleLabels = {added:'إضافة', edited:'تعديل', postponed:'تأجيل', cancelled:'إلغاء', restored:'إعادة إلى القائمة', completed:'شراء', undone:'تراجع عن الشراء', repeated:'شراء جديد'};
const unitsForEdit = ['حبة','كغ','غرام','لتر','عبوة','علبة','كرتون','ربطة'];
let itemAction = null;
let activityRequest = 0;
let activityPage = null;
let renderedKuwaitDay = '';
const currency = new Intl.NumberFormat('ar-KW',{style:'currency',currency:'KWD'});
const eventTime = new Intl.DateTimeFormat('ar-KW',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuwait'});

for (const [value,label] of Object.entries(cancellationReasons)) {
  const option=element('option',null,label);
  option.value=value;
  $('cancelReason').append(option);
}
function applyAction(item,action,details) {
  return changeItem(item.id,(target,uid)=>actOnShoppingItem(db,target,uid,item,action,details));
}
function selectShoppingView(view) {
  for (const control of document.querySelectorAll('[data-list-view]'))
    control.setAttribute('aria-pressed',String(control.dataset.listView===view));
  for (const name of ['pending','postponed','cancelled']) $(name).hidden = view!==name;
  $('priorityField').hidden=view!=='pending';
  $('shoppingHeading').textContent={pending:'المشتريات المتبقية',postponed:'المشتريات المؤجلة',cancelled:'المشتريات الملغاة'}[view];
}
for (const control of document.querySelectorAll('[data-list-view]'))
  control.onclick=()=>selectShoppingView(control.dataset.listView);
$('priorityFilter').onchange=render;
function syncPostponeDate() {
  const custom=$('postponeWhen').value==='custom';
  $('postponeDateField').hidden=!custom;
  $('postponeDate').required=custom;
}
$('postponeWhen').onchange=syncPostponeDate;
function showItemMenu() {
  $('itemActionForm').reset();
  $('itemActionForm').hidden=true;
  $('itemActionMenu').hidden=false;
}
function showActionForm(action) {
  const item=itemAction.item;
  itemAction.action=action;
  $('itemActionMenu').hidden=true;
  $('itemActionForm').hidden=false;
  $('itemActionHeading').textContent=activeActions[action];
  $('saveItemAction').textContent={edited:'حفظ التعديل',postponed:'تأكيد التأجيل',cancelled:'إلغاء الغرض',completed:'تسجيل الشراء'}[action];
  $('itemActionError').textContent='';
  for (const group of document.querySelectorAll('[data-action-fields]')) {
    group.hidden=group.dataset.actionFields!==action;
    group.disabled=group.hidden;
  }
  if (action==='edited') {
    $('editQuantity').value=item.quantity;
    const catalogItem=productByKey.get(item.id);
    const unitOptions=new Set([item.unit,...(catalogItem?.units ?? unitsForEdit)]);
    $('editUnit').replaceChildren(...[...unitOptions].map(unit=>element('option',null,unit)));
    $('editPriority').value=item.priority ?? 'normal';
    $('editNotes').value=item.notes ?? '';
  }
  if (action==='postponed') {
    $('postponeDate').min=kuwaitDate(dueDate('tomorrow'));
    $('postponeDate').max=kuwaitDate(Date.now()+365*86400000);
    $('postponeReason').value=item.postponement?.reason ?? '';
    syncPostponeDate();
  }
  if (action==='completed') $('expenseDate').max=kuwaitDate();
  document.querySelector('[data-action-fields="'+action+'"] select,[data-action-fields="'+action+'"] input').focus();
}
function openItemActions(item) {
  itemAction={item,action:null};
  $('itemActionTitle').textContent=item.name;
  showItemMenu();
  const actions=[];
  if (['pending','postponed'].includes(item.status)) {
    actions.push(button('تم الشراء',()=>{$('itemActions').close();applyAction(item,'completed');},'secondary','check'));
    for (const action of ['edited','postponed','cancelled','completed'])
      actions.push(button(activeActions[action],()=>showActionForm(action),'secondary'));
  }
  if (['postponed','cancelled'].includes(item.status))
    actions.unshift(button('إعادة إلى القائمة',()=>{$('itemActions').close();applyAction(item,'restored');},'secondary','undo'));
  actions.push(button('نشاط الغرض',()=>{
    $('itemActions').close();
    selectTab('history',true);
    showActivity(item);
  },'secondary','clock'));
  $('itemActionMenu').replaceChildren(...actions);
  openDialog($('itemActions'));
}
$('closeItemActions').onclick=()=>$('itemActions').close();
$('backItemActions').onclick=()=>{ showItemMenu(); $('itemActionMenu').querySelector('button').focus(); };
$('itemActions').addEventListener('close',()=>{itemAction=null;$('itemActionForm').reset();});
$('itemActionForm').onsubmit=event=>{
  event.preventDefault();
  if (!itemAction) return;
  const {item,action}=itemAction;
  let details={};
  if (action==='edited') {
    details={quantity:$('editQuantity').valueAsNumber,unit:$('editUnit').value,priority:$('editPriority').value,notes:$('editNotes').value.trim()};
    if (!Number.isFinite(details.quantity)) { $('itemActionError').textContent='أدخل كمية صالحة.'; return; }
  }
  if (action==='postponed') {
    const option=$('postponeWhen').value;
    details={due:dueDate(option,$('postponeDate').value),reason:$('postponeReason').value.trim()};
    if (option!=='none' && (!details.due || +details.due<=Date.now())) {
      $('itemActionError').textContent='اختر تاريخاً قادماً بتوقيت الكويت.'; return;
    }
  }
  if (action==='cancelled') details={reason:$('cancelReason').value,explanation:$('cancelExplanation').value.trim()};
  if (action==='completed') {
    const totalFils=parseFils($('expenseTotal').value);
    const purchasedOn=kuwaitDay($('expenseDate').value);
    if (totalFils===null) { $('itemActionError').textContent='أدخل مبلغاً صالحاً، حتى ثلاثة أرقام بعد الفاصلة.'; return; }
    details.spending={totalFils,retailer:$('expenseRetailer').value.trim(),date:purchasedOn ? Timestamp.fromDate(purchasedOn) : null};
  }
  $('itemActions').close();
  applyAction(item,action,details);
};
$('showActivity').onclick=() => showActivity();
$('resetActivityScope').onclick=() => showActivity();
$('loadMoreActivity').onclick=() => {
  if (activityPage?.cursor) loadActivityPage(activityPage);
};

function namedLine(label, name, className=null) {
  const line=element('small',className);
  const identity=element('bdi',null,name);
  identity.dir='auto';
  line.append(document.createTextNode(label+' '),identity);
  return line;
}

function eventCard(event) {
  const card=element('article','item-row');
  const details=element('div','item-details');
  const actor=event.actorName || (event.actorUid===current.uid?'أنت':event.actorUid?'أحد أفراد البيت':'الفاعل غير مسجل');
  const headline=element('strong',null,(lifecycleLabels[event.kind] ?? 'تحديث')+' · '+event.itemName);
  headline.dir='auto';
  const stamp=namedLine('بواسطة',actor);
  if (event.at) stamp.append(document.createTextNode(' · '+eventTime.format(event.at.toDate())));
  details.append(headline,stamp);
  if (event.kind === 'edited' && event.previousQuantity != null &&
      (event.previousQuantity!==event.quantity || event.previousUnit!==event.unit)) {
    details.append(element('small',null,'الكمية والوحدة: '+number.format(event.previousQuantity)+' '+event.previousUnit+
      ' ← '+number.format(event.quantity)+' '+event.unit));
  }
  if (event.changes?.previousPriority!==event.changes?.priority) {
    details.append(element('small',null,'الأولوية: '+priorityLabels[event.changes.previousPriority]+
      ' ← '+priorityLabels[event.changes.priority]));
  }
  if (event.changes?.previousNote!==event.changes?.note) {
    details.append(namedLine('الملاحظة السابقة:',event.changes.previousNote || 'بلا ملاحظة'),
      namedLine('الملاحظة الجديدة:',event.changes.note || 'بلا ملاحظة'));
  }
  const reason=event.cancellation ? [cancellationReasons[event.cancellation.reason],event.cancellation.explanation].filter(Boolean).join(' · ') : event.postponement?.reason;
  if (reason) {
    const description=element('small',null,reason);
    description.dir='auto';
    details.append(description);
  }
  card.append(details);
  return card;
}

function showActivity(item) {
  selectHistory('activity');
  if (!allowed || !current) return;
  const root=$('activity');
  const itemId=item?.id ?? item?.key;
  activityPage={session, request:++activityRequest, itemId, cursor:null, first:true, loading:false};
  $('activityScope').hidden=!itemId;
  $('resetActivityScope').hidden=!itemId;
  $('activityScope').replaceChildren();
  if (itemId) $('activityScope').append(document.createTextNode('نشاط '),element('bdi',null,item.name));
  $('loadMoreActivity').hidden=true;
  if (!online) {
    root.replaceChildren(state('offline','النشاط غير متاح دون اتصال','حاول مجدداً عند عودة الإنترنت.'));
    return;
  }
  root.replaceChildren(state('clock','جارٍ تحميل النشاط…',''));
  loadActivityPage(activityPage);
}

async function loadActivityPage(page) {
  if (page.loading || !online || page!==activityPage) return;
  const control=$('loadMoreActivity');
  const root=$('activity');
  const currentPage=()=>page===activityPage && page.session===session && page.request===activityRequest && allowed;
  page.loading=true;
  control.disabled=true;
  try {
    const scope=page.itemId ? [where('itemId','==',page.itemId)] : [];
    const after=page.cursor ? [startAfter(page.cursor)] : [];
    const snapshot=await getDocsFromServer(query(collection(db,household+'/activity'),
      ...scope,orderBy('at','desc'),...after,limit(20)));
    if (!currentPage()) return;
    const cards=snapshot.docs.map(document=>eventCard(document.data()));
    if (page.first) {
      root.replaceChildren(...(cards.length ? cards :
        [state('clock','لا يوجد نشاط حديث','تظهر هنا تغييرات قائمة البيت.')]));
      page.first=false;
    } else root.append(...cards);
    page.cursor=snapshot.size===20 ? snapshot.docs.at(-1) : null;
    control.hidden=!page.cursor;
  } catch {
    if (currentPage()) {
      if (page.first) root.replaceChildren(state('offline','تعذر تحميل النشاط','تحقق من الاتصال ثم حاول مجدداً.'));
      else notice('تعذر تحميل النشاط الأقدم. أعد المحاولة.',true);
    }
  } finally {
    page.loading=false;
    if (currentPage()) control.disabled=false;
  }
}
document.addEventListener('visibilitychange',()=>{
  if (document.visibilityState==='visible' && allowed && renderedKuwaitDay!==kuwaitDate()) render();
});

function rowElement(item, view) {
  const row = element('article', 'item-row');
  const mark = element('span', 'round-icon');
  mark.append(icon(({pending:'bag',postponed:'clock',cancelled:'close',archive:'clock',completed:'check'})[view]));
  const details = element('div', 'item-details');
  const title = element('strong', null, item.name);
  title.dir = 'auto';
  const labels = [number.format(item.quantity) + ' ' + item.unit];
  const actor=item.lastChange?.revision===item.revision ? item.lastChange : null;
  const actorName=uid=>actor?.uid===uid && actor.name ? actor.name : householdProfiles.nameFor(uid);
  if (!item.completedBy) labels.push(categoryLabel(item.category));
  if (view === 'archive' && item.updatedAt) labels.push(date.format(item.updatedAt.toDate()));
  if (item.priority && item.priority!=='normal') labels.push(priorityLabels[item.priority]);
  if (item.spending) labels.push(currency.format(item.spending.totalFils/1000));
  if(item.commercialPreference?.mode==='brand')labels.push('الماركة المفضلة: '+item.commercialPreference.brand);
  if(item.commercialPreference?.mode==='size')labels.push('حجم العبوة: '+packageSizeLabel(item.commercialPreference));
  if(item.commercialPreference?.mode==='exact')labels.push(item.commercialPreference.acceptsAlternatives?'عبوة مفضلة':'العبوة المحددة فقط');
  details.append(title, element('small', null, labels.join(' · ')));
  if (item.completedBy) {
    const purchaser=actorName(item.completedBy);
    details.append(purchaser ? namedLine('تم الشراء بواسطة',purchaser,'item-attribution') :
      element('small','item-attribution',item.completedBy===current.uid?'اشتريته أنت':'اشتراه الطرف الآخر'));
  } else {
    const changedBy=item.postponement?.actorUid ?? item.cancellation?.actorUid ?? actor?.uid ?? item.addedBy;
    if (changedBy) {
      const actorLabel=item.postponement ? 'تم التأجيل بواسطة' : item.cancellation ? 'تم الإلغاء بواسطة' :
        ({edited:'آخر تعديل بواسطة',restored:'تمت الاستعادة بواسطة',undone:'أُلغي الشراء بواسطة',repeated:'أُعيدت الإضافة بواسطة'}[actor?.kind] ?? 'أُضيف بواسطة');
      details.append(namedLine(actorLabel,actorName(changedBy) || (changedBy===current.uid?'أنت':'أحد أفراد البيت'),'item-attribution'));
    }
  }
  if (item.postponement) {
    const due=item.postponement.dueAt?.toDate();
    const label=due ? (isDue(item)?'حان الموعد · ':'مؤجل حتى ')+date.format(due) : 'مؤجل بلا موعد';
    details.append(element('small','lifecycle-label',label));
    if (item.postponement.reason) details.append(element('small',null,item.postponement.reason));
  }
  if (item.cancellation) {
    const reason=[cancellationReasons[item.cancellation.reason],item.cancellation.explanation].filter(Boolean).join(' · ');
    if (reason) details.append(element('small',null,reason));
  }
  if (item.notes && view!=='archive') details.append(element('small',null,item.notes));
  row.append(mark, details);
  if (view==='pending' || view==='completed') {
    const action=button(view==='pending'?'تم الشراء':'تراجع',()=>changeItem(item.id,(target,uid)=>transitionShoppingItem(db,target,uid,item)),'item-action',view==='pending'?'check':'undo');
    action.disabled=!online || busy.has(item.id);
    row.append(action);
  }
  if (['pending','postponed','cancelled','completed','archive'].includes(view)) {
    const action=button('',()=>openItemActions(item),'icon-button item-more','more');
    action.setAttribute('aria-label','إجراءات '+item.name);
    action.disabled=!online || busy.has(item.id);
    row.append(action);
  }
  return row;
}

$('loadArchive').onclick = async () => {
  selectHistory('archive');
  if (!allowed || !current) return;
  const active = session;
  const view = ++archiveRequest;
  const root = $('archive');
  if (!online) {
    if (!root.querySelector('article')) root.replaceChildren(state('offline', 'السجل غير متاح دون اتصال', 'يمكنك فتحه عند عودة الإنترنت.'));
    return;
  }
  root.replaceChildren(state('clock', 'جارٍ تحميل السجل…', ''));
  try {
    const history = await getArchive();
    if (active !== session || view !== archiveRequest || !allowed) return;
    root.replaceChildren(...(history.length ? history.map(item => rowElement(item, 'archive')) :
      [state('clock', 'لا توجد سجلات سابقة', 'يظهر الشراء السابق هنا عند إعادة إضافة الغرض.')]));
  } catch {
    if (active === session && view === archiveRequest && allowed) root.replaceChildren(state('offline', 'تعذر تحميل السجل', 'تحقق من الاتصال ثم افتح السجل مجدداً.'));
  }
};

function render() {
  renderedKuwaitDay=kuwaitDate();
  const rank={urgent:0,normal:1,low:2};
  const sorted = [...rows].sort((a, b) => (rank[a.priority ?? 'normal']-rank[b.priority ?? 'normal']) || a.category.localeCompare(b.category, 'ar') || a.name.localeCompare(b.name, 'ar'));
  const pending = sorted.filter(item => item.status === 'pending' || isDue(item));
  const postponed = sorted.filter(item => item.status === 'postponed');
  const cancelled = sorted.filter(item => item.status === 'cancelled');
  const completed = sorted.filter(item => item.status === 'completed');
  const priority=$('priorityFilter').value;
  const displayed=pending.filter(item=>!priority || (item.priority ?? 'normal')===priority);
  const emptyPending=priority ? state('bag','لا توجد أغراض بهذه الأولوية','غيّر الأولوية لعرض أغراض أخرى.') :
    state('bag','لا توجد أغراض متبقية','اختر ما تحتاجه من دليل الأغراض.',button('تصفّح الدليل',()=>selectTab('catalog',true),'secondary','arrow'));
  $('pending').replaceChildren(...(displayed.length ? displayed.map(item=>rowElement(item,'pending')) : [emptyPending]));
  $('postponed').replaceChildren(...(postponed.length ? postponed.map(item=>rowElement(item,'postponed')) :
    [state('clock','لا توجد أغراض مؤجلة','يمكنك تأجيل غرض من قائمة المشتريات.')]));
  $('cancelled').replaceChildren(...(cancelled.length ? cancelled.map(item=>rowElement(item,'cancelled')) :
    [state('close','لا توجد أغراض ملغاة','يمكنك إعادة أي غرض ملغى إلى القائمة.')]));
  $('completed').replaceChildren(...(completed.length ? completed.map(item => rowElement(item, 'completed')) :
    [state('check', 'لا توجد مشتريات مكتملة', 'تظهر هنا الأغراض التي تحددها كمشتراة.')]));
  $('count').textContent = number.format(pending.length);
  $('completedCount').textContent = number.format(completed.length);
  $('progressBar').max = Math.max(pending.length+completed.length, 1);
  $('progressBar').value = completed.length;
  $('progressCopy').textContent = online ? (rows.length ? 'تُحدّث لكما مباشرة' : 'ابدأ بإضافة احتياجات البيت') : 'القائمة للعرض فقط حتى يعود الاتصال';
  $('openCustom').disabled = !online;
  if(currentTab==='catalog'){
    if(displayedCatalogRevision!==catalogDataRevision())renderCatalog();
    else patchCatalogMembership();
  }
  renderAddStatus();
}

const outcomes = {
  edited:'تم حفظ التعديل', unchanged:'لا توجد تغييرات', postponed:'تم تأجيل الغرض',
  cancelled:'تم إلغاء الغرض', restored:'أُعيد الغرض إلى القائمة',
  'restore-required':'أعد الغرض إلى القائمة من الإجراءات',
  'already-pending': 'الغرض موجود في قائمة المشتريات',
  conflict: 'غيّر الطرف الآخر هذا الغرض. راجع القائمة المحدثة.',
  added: 'تمت الإضافة', repeated: 'أُضيف الغرض مرة أخرى وحُفظت عملية الشراء السابقة',
  completed: 'تم تسجيل الشراء', undone: 'أُلغي تسجيل الشراء وأُعيد الغرض إلى القائمة',
};
async function changeItem(id, operation) {
  if (!allowed || !online || !current || busy.has(id)) return;
  const active = session;
  busy.add(id);
  render();
  try {
    const result = await operation(doc(itemRef, id), current.uid);
    if (active === session && allowed) notice(outcomes[result]);
  } catch {
    if (active === session && allowed) notice('تعذر تحديث القائمة. تحقق من اتصال الإنترنت.', true);
  } finally {
    if (active === session && allowed) {
      busy.delete(id);
      render();
      reloadWhenIdle();
    }
  }
}

function showGate(title, description, retry = false) {
  $('gateHeading').textContent = title;
  $('gateCopy').textContent = description;
  $('retryGate').hidden = !retry;
  $('sessionGate').hidden = false;
}

const householdPicker = $('householdPicker');
let householdPickerRequest = 0;
async function openHouseholdPicker() {
  if (!current) return;
  const user = current, active = session, request = ++householdPickerRequest;
  const choices = $('householdChoices'), status = $('householdPickerStatus');
  choices.replaceChildren();
  status.textContent = 'جارٍ التحقق من البيوت المتاحة…';
  openDialog(householdPicker);
  const stillOpen = () => request === householdPickerRequest && active === session &&
    user === current && householdPicker.open;
  try {
    const households = await discoverHouseholds(db, user.uid);
    if (!stillOpen()) return;
    status.textContent = households.length ? '' : 'لا توجد بيوت متاحة لهذا الحساب.';
    for (const { id, name } of households) {
      const link = element('a', 'secondary', name);
      link.dir = 'auto';
      const route = new URLSearchParams(id === 'home' ? {} : {household:id});
      link.href = location.pathname + (route.size ? '?' + route.toString() : '');
      if (allowed && id === householdId) link.setAttribute('aria-current', 'true');
      choices.append(link);
    }
  } catch {
    if (stillOpen()) status.textContent = 'تعذّر التحقق. اتصل بالإنترنت وحاول مجدداً.';
  }
}

$('openHouseholdPicker').onclick = openHouseholdPicker;
$('gateHouseholdPicker').onclick = openHouseholdPicker;
$('closeHouseholdPicker').onclick = () => householdPicker.close();
householdPicker.addEventListener('close', () => {
  ++householdPickerRequest;
  $('householdChoices').replaceChildren();
});

function clearHousehold() {
  allowed = false;
  $('householdLabel').textContent = 'المشتريات المشتركة';
  householdProfiles.clear();
  notifications.clear();
  activityPage=null;
  $('loadMoreActivity').hidden=true;
  rows = [];
  archiveCache = null;
  archiveTask = null;
  archiveByCycle.clear();
  busy.clear();
  addQueue.reset();
  checkPendingNavigation();
  reloadWhenIdle();
  displayedCatalogCards.clear();
  renderAddStatus();
  $('home').hidden = true;
  document.body.classList.remove('signed-in');
  $('activityScope').textContent='';
  $('priorityFilter').value='';
  for (const id of ['pending', 'postponed', 'cancelled', 'completed', 'archive', 'activity', 'cards']) $(id).replaceChildren();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  chosen = null;
  packagePicker.clear();
  setConnection(false);
}

function subscribe(user) {
  const active = ++session;
  stop?.();
  stopRoster?.();
  stop = null;
  stopRoster = null;
  current = user;
  clearHousehold();
  $('authShell').hidden = Boolean(user);
  $('sessionGate').hidden = !user;
  $('openFamilyRedeem').hidden = !householdId;
  $('search').value = '';
  $('customName').value = '';
  $('email').value = '';
  $('resetEmail').value = '';
  clearCatalogView();
  $('favoritesOnly').checked = false;
  $('password').type = 'password';
  $('showPassword').setAttribute('aria-pressed', 'false');
  $('showPassword').setAttribute('aria-label', 'إظهار كلمة المرور');
  selectAuth(false);
  selectTab('shopping');
  selectHistory('completed');
  selectShoppingView('pending');
  favorites = new Set();
  notice();
  if (!user) return;
  if (!householdId) {
    showGate('رابط البيت غير صالح','افتح رابطاً صالحاً من مسؤول البيت.');
    return;
  }
  showGate('جارٍ التحقق من الحساب…', 'نفتح قائمة البيت بعد التحقق من صلاحية الحساب.');
  try { favorites = new Set(JSON.parse(localStorage.getItem(favoriteStorageKey(householdId,user.uid)) ?? '[]')); } catch {}
  stopRoster = onSnapshot(doc(db,household+'/access/roster'),{includeMetadataChanges:true},snapshot=>{
    if (active!==session || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    householdProfiles.setRole(snapshot.data()?.members?.[user.uid]?.role ?? 'member');
  },()=>{
    if (active===session) householdProfiles.setRole('member');
  });
  stop = onSnapshot(itemRef, { includeMetadataChanges: true }, snapshot => {
    if (active !== session || snapshot.metadata.hasPendingWrites) return;
    if (snapshot.metadata.fromCache && !allowed) {
      showGate('يلزم الاتصال أولاً', 'اتصل بالإنترنت للتحقق من صلاحية الحساب.', true);
      return;
    }
    const first=!allowed;
    const connected=!snapshot.metadata.fromCache && navigator.onLine;
    const connectionChanged=online!==connected;
    const contentChanged=first || snapshot.docChanges().length>0;
    if(first){
      allowed = true;
      $('sessionGate').hidden = true;
      $('home').hidden = false;
      document.body.classList.add('signed-in');
      if (householdId !== 'home') $('householdLabel').textContent = householdId;
      getDocFromServer(doc(db,household,'settings','profile')).then(profile=>{
        const name=profile.data()?.name;
        if (active===session && allowed && typeof name==='string' && name.length<=80) $('householdLabel').textContent=name;
      }).catch(()=>{});
    }
    if(contentChanged){
      rows = snapshot.docs.map(snapshot => ({ id: snapshot.id, ...snapshot.data() }));
    }
    if(first||connectionChanged) {
      setConnection(connected);
      addQueue.connectionChanged();
    }
    if(!snapshot.metadata.fromCache) {
      addQueue.confirm(rows);
      householdProfiles.start(user.uid);
      if(first)queueMicrotask(()=>{if(active===session && allowed)notifications.start(user.uid);});
    }
    if(contentChanged||first||connectionChanged)render();
  }, error => {
    if (active !== session) return;
    clearHousehold();
    if (error.code === 'permission-denied') {
      showGate('الحساب غير مصرح له', 'قائمة البيت متاحة لأفراده المعتمدين.');
      notice('هذا الحساب غير مصرح له بفتح قائمة البيت.', true);
    } else {
      showGate('تعذر الاتصال بالخادم', 'حاول مجدداً عند عودة الاتصال.', true);
    }
  });
}
$('retryGate').onclick = () => subscribe(current);
window.addEventListener('offline', () => {
  if (!allowed) return;
  setConnection(false);
  addQueue.connectionChanged();
  for (const dialog of [$('quantityDialog'), $('customDialog'), $('itemActions')]) if (dialog.open) dialog.close();
  render();
});
window.addEventListener('online', async () => {
  if (!allowed || online) return;
  const active = session;
  try {
    const snapshot = await getDocsFromServer(itemRef);
    if (active !== session || !allowed || snapshot.metadata.hasPendingWrites) return;
    rows = snapshot.docs.map(snapshot => ({ id: snapshot.id, ...snapshot.data() }));
    setConnection(true);
    addQueue.connectionChanged();
    addQueue.confirm(rows);
    render();
  } catch {
    // Wait for the live listener to reconnect before enabling writes.
  }
});
const spendingDay=entry=>kuwaitDate(entry.spending.date?.toDate()??entry.updatedAt.toDate());
async function manualEntries(month) {
  const archive=await getArchive();
  const source=[...rows.filter(row=>row.status==='completed'),
    ...archive.map(entry=>({...entry,id:entry.key}))].filter(row=>row.spending&&row.updatedAt);
  return outstandingManualExpenses(db,source,month,spendingDay,household);
}
const reconcile=initializeReconciliation({db,auth,household,open:openDialog,manualEntries,items:()=>allowed&&online?rows:[]});
async function manualSpending(month) {
  const actual=await manualEntries(month);
  return {count:actual.length,fils:actual.reduce((sum,row)=>sum+row.spending.totalFils,0)};
}
async function spendingCategories(){
  if(catalogState==='idle')await loadCatalog();
  return key=>categoryById.get(productByKey.get(key)?.categoryId)?.nameAr;
}
initializeReceipts({db,auth,household,open:openDialog,reconcile,manualSpending,categoryLookup:spendingCategories,available:()=>allowed&&online});
const showPrices=initializePriceHistory({db,auth,household,open:openDialog});
const packagePicker=createCommercialPackagePicker({db,auth,household,available:()=>allowed&&online,showPrices});
$('quantityForm').querySelector('[type=submit]').before(packagePicker.element);
initializeScanner({db,auth,household,open:openDialog,available:()=>allowed&&online,choose,showPrices,catalog:async()=>{
  if (catalogState==='idle') await loadCatalog();
  return [...productByKey.values(),...customCatalogItems()];
}});
initializeFamily({db,auth,household,open:openDialog,allowed:()=>allowed&&online,onNameChange:name=>{$('householdLabel').textContent=name;}});
onAuthStateChanged(auth, subscribe);
// A restored page may predate a household switch, sign-out, or revocation.
window.addEventListener('pagehide', event => {
  if (event.persisted) $('home').hidden = true;
});
window.addEventListener('pageshow', event => {
  if (event.persisted) location.reload();
});

if ('serviceWorker' in navigator) {
  const wasControlled = Boolean(navigator.serviceWorker.controller);
  if (wasControlled) navigator.serviceWorker.addEventListener('controllerchange', () => {
    waitingForReload=true;
    reloadWhenIdle();
  }, { once: true });
  navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' }).then(registration => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {});
    });
  }).catch(() => {});
}
