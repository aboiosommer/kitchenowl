import { initializeApp } from 'firebase/app';
import { initializeAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, browserSessionPersistence, connectAuthEmulator, sendPasswordResetEmail } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, collection, doc, onSnapshot, getDocsFromServer, connectFirestoreEmulator } from 'firebase/firestore';
import { createCatalogIndex, exactCatalogMatch, searchCatalog } from './catalog-search.js';
import { firebaseConfig } from './firebase-config.js';
import { saveShoppingItem, transitionShoppingItem } from './purchases.js';

const $ = id => document.getElementById(id);
const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: browserSessionPersistence });
const db = initializeFirestore(app, { localCache: memoryLocalCache() });
if (MANZIL_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

const itemRef = collection(db, 'households/home/items');
const tabs = ['shopping', 'catalog', 'history', 'account'];
const number = new Intl.NumberFormat('ar-KW', { maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('ar-KW', { day: 'numeric', month: 'long', year: 'numeric' });
const normalize = name => name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const categoryLabel = category => category.replace(/^[^\p{L}\p{N}]+/u, '');
const busy = new Set();
let current = null, session = 0, stop = null, allowed = false, online = false;
let rows = [], catalogState = 'idle', favorites = new Set();
let chosen = null, quantity = 1, archiveRequest = 0, currentTab = 'shopping';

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

function selectHistory(archive) {
  $('completedView').hidden = archive;
  $('archiveView').hidden = !archive;
  $('showCompleted').setAttribute('aria-pressed', String(!archive));
  $('loadArchive').setAttribute('aria-pressed', String(archive));
}
$('showCompleted').onclick = () => selectHistory(false);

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
  try { localStorage.setItem('manzil-favorites-' + current.uid, JSON.stringify([...favorites])); } catch {}
  renderCatalog();
  [...$('cards').querySelectorAll('[data-favorite]')].find(control => control.dataset.favorite === key)?.focus({ preventScroll: true });
}

const pageSize = 28;
let activeCategory = '', catalogView = 'browse', catalogPage = 0;
let catalogIndex = [], categoryById = new Map(), productByKey = new Map();
let archiveCache = null, archiveTask = null;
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

function catalogCard(item, pending, count) {
  const card = element('div','product');
  const addDetails = button('',()=>choose(item),'product-main',iconFor(item));
  addDetails.append(element('span','product-name',item.nameAr));
  if (item.nameEn && item.nameEn !== item.nameAr) {
    const secondary = element('bdi','product-en',item.nameEn);
    secondary.lang='en';
    addDetails.append(secondary);
  }
  addDetails.setAttribute('aria-label',item.nameAr);
  addDetails.disabled = pending || busy.has(item.key) || !online;
  const footer = element('div','product-footer');
  const star = button('',()=>updateFavorites(item.key),'icon-button','star');
  star.setAttribute('aria-label','المفضلة: '+item.nameAr);
  star.setAttribute('aria-pressed',String(favorites.has(item.key)));
  star.dataset.favorite = item.key;
  footer.append(star);
  if (pending) {
    const flag = element('span','already-listed','في القائمة');
    flag.prepend(icon('check'));
    footer.append(flag);
  } else {
    const add = button('',()=>quickAdd(item),'icon-button quick-add','plus');
    add.setAttribute('aria-label','إضافة سريعة: '+item.nameAr);
    add.disabled = busy.has(item.key) || !online;
    footer.append(add);
  }
  if (count) card.append(element('p','product-frequency','مرات الشراء: '+number.format(count)));
  card.prepend(addDetails);
  card.append(footer);
  return card;
}

function renderCatalog() {
  if (currentTab!=='catalog' || !allowed) return;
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
  const subgroup = $('subcategory').value;
  const starred = $('favoritesOnly').checked;
  const custom = customCatalogItems();
  const pending = new Set(rows.filter(row=>row.status==='pending').map(row=>row.id));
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
    root.replaceChildren(state(...detail));
    return;
  }
  $('catalogCount').textContent = 'الأغراض: '+number.format(products.length);
  root.replaceChildren(...items.map(item=>catalogCard(item,pending.has(item.key),catalogView==='frequent'?stats.get(item.key)?.count:null)));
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
  $('quantityDialog').close();
  if (selected && unit) changeItem(selected.item.key, (target, uid) =>
    saveShoppingItem(db, target, shoppingProduct(selected.item), { quantity, unit }, uid, selected.expected));
};
function choose(item) {
  if (!allowed || !online) return;
  const previous = rows.find(row => row.id === item.key);
  if (previous?.status === 'pending') {
    notice('الغرض موجود في قائمة المشتريات');
    return;
  }
  chosen = { item, expected: previous };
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
  return changeItem(item.key,(target,uid)=>saveShoppingItem(db,target,shoppingProduct(item),{quantity:1,unit:item.defaultUnit ?? 'حبة'},uid,previous));
}

function rowElement(item, view) {
  const purchased = item.completedBy === current.uid ? 'اشتريته أنت' : 'اشتراه الطرف الآخر';
  const row = element('article', 'item-row');
  const mark = element('span', 'round-icon');
  mark.append(icon(view === 'pending' ? 'bag' : (view === 'archive' ? 'clock' : 'check')));
  const details = element('div', 'item-details');
  const title = element('strong', null, item.name);
  title.dir = 'auto';
  const labels = [number.format(item.quantity) + ' ' + item.unit];
  if (item.completedBy) labels.push(purchased);
  else labels.push(categoryLabel(item.category));
  if (view === 'archive' && item.updatedAt) labels.push(date.format(item.updatedAt.toDate()));
  details.append(title, element('small', null, labels.join(' · ')));
  row.append(mark, details);
  if (view !== 'archive') {
    const action = button(view === 'pending' ? 'تم الشراء' : 'تراجع', () => changeItem(item.id, (target, uid) => transitionShoppingItem(db, target, uid, item)), 'item-action', view === 'pending' ? 'check' : 'undo');
    action.disabled = !online || busy.has(item.id);
    row.append(action);
  }
  return row;
}

$('loadArchive').onclick = async () => {
  selectHistory(true);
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
  const sorted = [...rows].sort((a, b) => a.category.localeCompare(b.category, 'ar') || a.name.localeCompare(b.name, 'ar'));
  const pending = sorted.filter(item => item.status === 'pending');
  const completed = sorted.filter(item => item.status === 'completed');
  $('pending').replaceChildren(...(pending.length ? pending.map(item => rowElement(item, 'pending')) :
    [state('bag', 'لا توجد أغراض متبقية', 'اختر ما تحتاجه من دليل الأغراض.', button('تصفّح الدليل', () => selectTab('catalog', true), 'secondary', 'arrow'))]));
  $('completed').replaceChildren(...(completed.length ? completed.map(item => rowElement(item, 'completed')) :
    [state('check', 'لا توجد مشتريات مكتملة', 'تظهر هنا الأغراض التي تحددها كمشتراة.')]));
  $('count').textContent = number.format(pending.length);
  $('completedCount').textContent = number.format(completed.length);
  $('progressBar').max = Math.max(rows.length, 1);
  $('progressBar').value = completed.length;
  $('progressCopy').textContent = online ? (rows.length ? 'تُحدّث لكما مباشرة' : 'ابدأ بإضافة احتياجات البيت') : 'القائمة للعرض فقط حتى يعود الاتصال';
  $('openCustom').disabled = !online;
  renderCatalog();
}

const outcomes = {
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
    }
  }
}

function showGate(title, description, retry = false) {
  $('gateHeading').textContent = title;
  $('gateCopy').textContent = description;
  $('retryGate').hidden = !retry;
  $('sessionGate').hidden = false;
}

function clearHousehold() {
  allowed = false;
  rows = [];
  archiveCache = null;
  archiveTask = null;
  archiveByCycle.clear();
  busy.clear();
  $('home').hidden = true;
  document.body.classList.remove('signed-in');
  $('accountEmail').textContent = '';
  for (const id of ['pending', 'completed', 'archive', 'cards']) $(id).replaceChildren();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  chosen = null;
  setConnection(false);
}

function subscribe(user) {
  const active = ++session;
  stop?.();
  stop = null;
  current = user;
  clearHousehold();
  $('authShell').hidden = Boolean(user);
  $('sessionGate').hidden = !user;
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
  selectHistory(false);
  favorites = new Set();
  notice();
  if (!user) return;
  showGate('جارٍ التحقق من الحساب…', 'نفتح قائمة البيت بعد التحقق من صلاحية الحساب.');
  try { favorites = new Set(JSON.parse(localStorage.getItem('manzil-favorites-' + user.uid) ?? '[]')); } catch {}
  stop = onSnapshot(itemRef, { includeMetadataChanges: true }, snapshot => {
    if (active !== session || snapshot.metadata.hasPendingWrites) return;
    if (snapshot.metadata.fromCache && !allowed) {
      showGate('يلزم الاتصال أولاً', 'اتصل بالإنترنت للتحقق من صلاحية الحساب.', true);
      return;
    }
    allowed = true;
    $('sessionGate').hidden = true;
    $('home').hidden = false;
    document.body.classList.add('signed-in');
    $('accountEmail').textContent = user.email ?? '';
    rows = snapshot.docs.map(snapshot => ({ id: snapshot.id, ...snapshot.data() }));
    setConnection(!snapshot.metadata.fromCache && navigator.onLine);
    render();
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
  for (const dialog of [$('quantityDialog'), $('customDialog')]) if (dialog.open) dialog.close();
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
    render();
  } catch {
    // Wait for the live listener to reconnect before enabling writes.
  }
});
onAuthStateChanged(auth, subscribe);

if ('serviceWorker' in navigator) {
  const wasControlled = Boolean(navigator.serviceWorker.controller);
  if (wasControlled) navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
  navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' }).then(registration => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {});
    });
  }).catch(() => {});
}
