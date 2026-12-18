import { authPersistenceFor, authPersistenceOrder } from './auth-persistence.js';
import { initializeCommercialCatalog } from './commercial-catalog.js';
import { englishUi,localFormatter,mountLocalization,readLanguage,saveLanguage,tr,unitLabel } from './localization.js';
import { mergeCatalogVariants } from './catalog-variants.js';
import { initializeBarcode } from './scanner.js';
import { createCatalogThumbnail } from './catalog-media.js';
import { categoryOriginals } from './category-originals.js';
import { readHouseholdRoute, favoriteStorageKey } from './tenant-context.js';
import { discoverHouseholds } from './household-directory.js';
import { createHousehold, initializeFamily } from './family.js';
import { initializeNotifications } from './notifications.js';
import { initializeHouseholdProfiles } from './profiles.js';
import { createQuickAddQueue } from './quick-add-queue.js';
import { initializeApp } from 'firebase/app';
import { initializeAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, setPersistence, connectAuthEmulator, sendPasswordResetEmail } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, collection, doc, onSnapshot, getDocFromServer, getDocsFromServer, query, orderBy, limit, where, startAfter, Timestamp, connectFirestoreEmulator } from 'firebase/firestore';
import { createCatalogIndex, exactCatalogMatch, searchCatalog } from './catalog-search.js';
import { firebaseConfig } from './firebase-config.js';
import { actOnShoppingItem, cancellationReasons, dueDate, isDue, kuwaitDate, kuwaitDay, parseFils, saveShoppingItem, transitionShoppingItem } from './purchases.js';

const $ = id => document.getElementById(id);
const applyLanguage=mountLocalization(document);
applyLanguage(readLanguage(localStorage));
const app = initializeApp(firebaseConfig);
const auth = initializeAuth(app, { persistence: authPersistenceOrder });
auth.languageCode=document.documentElement.lang;
const db = initializeFirestore(app, { localCache: memoryLocalCache() });
if (MANZIL_EMULATOR) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

const householdId = readHouseholdRoute(location.search);
const household = 'households/' + (householdId ?? '_invalid');
const itemRef = collection(db, household+'/items');
const tabs = ['shopping', 'catalog', 'history', 'account'];
const number = localFormatter(Intl.NumberFormat, { maximumFractionDigits: 2 });
const date = localFormatter(Intl.DateTimeFormat, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kuwait' });
const normalize = name => name.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
const categoryLabel = category => tr(category.replace(/^[^\p{L}\p{N}]+/u, ''));
const displayName = item => englishUi() ? item.nameEn || item.nameAr : item.nameAr;
const busy = new Set();
let waitingForReload=false, protectedNavigation=false, authSubmissionPending=false;
let authInitialized=false;
let guestLanguageChoice=null;
let householdDisplayName=null;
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
    copy.append(name,element('small',null,tr(addMessages[entry.state])));
    line.append(copy);
    if (['failed','waiting'].includes(entry.state) && (!entry.running || entry.recheck)){
      const retry=button(entry.state==='waiting'?tr('تحقق وأعد المحاولة'):tr('إعادة المحاولة'),()=>addQueue.retry(entry.id),'text-button');
      retry.disabled=!online;
      line.append(retry);
    }
    if(!entry.running && ['failed','conflict','restore'].includes(entry.state)){
      const hide=button('',()=>addQueue.dismiss(entry.id),'icon-button','close');
      hide.setAttribute('aria-label',tr('إغلاق حالة ')+entry.product.name);
      line.append(hide);
    }
    root.append(line);
    if(['saving','waiting','failed'].includes(entry.state) && !purchased.has(entry.id)){
      const provisional=element('article','item-row item-provisional');
      provisional.dataset.pendingAdd='true';
      provisional.dataset.addState=entry.state;
      const summary=element('div','item-details');
      summary.append(element('strong',null,entry.product.name),
        element('small',null,number.format(entry.selection.quantity)+' '+entry.selection.unit+' · '+tr(addMessages[entry.state])));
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
  if(waitingForReload && !authSubmissionPending && !busy.size && !addQueue.values().length){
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

let resetMode = 'setup';
function updateResetCopy() {
  const recovering = resetMode === 'recover';
  $('resetHeading').textContent = tr(recovering ? 'استعادة كلمة المرور' : 'تعيين كلمة المرور لأول مرة');
  $('resetHelp').textContent = tr(recovering ? 'أدخل بريدك لطلب رابط استعادة كلمة المرور.' : 'أدخل البريد المعتمد ليصلك رابط تعيين كلمة المرور.');
}

function selectAuth(reset, focus = false) {
  $('login').hidden = reset;
  $('resetForm').hidden = !reset;
  if (focus) (reset ? $('resetHeading') : $('email')).focus();
}
function openPasswordForm(mode) {
  resetMode = mode;
  updateResetCopy();
  $('resetEmail').value = $('email').value.trim();
  $('password').value = '';
  notice();
  selectAuth(true, true);
}
$('resetPassword').onclick = () => openPasswordForm('setup');
$('forgotPassword').onclick = () => openPasswordForm('recover');
$('backLogin').onclick = () => {
  $('email').value = $('resetEmail').value.trim();
  notice();
  selectAuth(false, true);
};
$('showPassword').onclick = () => {
  const visible = $('password').type === 'password';
  $('password').type = visible ? 'text' : 'password';
  $('showPassword').setAttribute('aria-pressed', String(visible));
  $('showPassword').setAttribute('aria-label', visible ? tr('إخفاء كلمة المرور') : tr('إظهار كلمة المرور'));
};
$('login').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type=submit]');
  if (submit.disabled) return;
  const label = submit.firstChild;
  const email = $('email').value.trim();
  const password = $('password').value;
  const remember = $('rememberMe').checked;
  const passwordActions = [$('forgotPassword'), $('resetPassword')];
  authSubmissionPending = true;
  submit.disabled = true;
  $('guestLanguage').disabled = true;
  passwordActions.forEach(button => { button.disabled = true; });
  form.setAttribute('aria-busy', 'true');
  label.textContent = tr('جارٍ تسجيل الدخول…');
  notice();
  try {
    await setPersistence(auth, await authPersistenceFor(remember));
    await signInWithEmailAndPassword(auth, email, password);
  } catch {
    notice(tr('تعذر تسجيل الدخول. تحقق من بيانات الحساب والاتصال.'), true);
  } finally {
    $('password').value = '';
    label.textContent = tr('تسجيل الدخول');
    submit.disabled = false;
    $('guestLanguage').disabled = false;
    form.removeAttribute('aria-busy');
    authSubmissionPending = false;
    reloadWhenIdle();
    passwordActions.forEach(button => { button.disabled = false; });
  }
};
$('resetForm').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('[type=submit]');
  if (submit.disabled) return;
  const label = submit.firstChild;
  const active = session;
  authSubmissionPending = true;
  submit.disabled = true;
  $('guestLanguage').disabled = true;
  $('backLogin').disabled = true;
  form.setAttribute('aria-busy', 'true');
  label.textContent = tr('جارٍ الإرسال…');
  notice();
  const sent = () => notice(tr('إذا كان البريد مرتبطاً بحساب، سيصلك رابط تعيين كلمة المرور.'));
  try {
    await sendPasswordResetEmail(auth, $('resetEmail').value.trim());
    if (active === session) sent();
  } catch (error) {
    if (active !== session) return;
    if (error.code === 'auth/network-request-failed') notice(tr('تعذر الاتصال. أعد المحاولة عند عودة الإنترنت.'), true);
    else sent();
  } finally {
    submit.disabled = false;
    $('guestLanguage').disabled = false;
    $('backLogin').disabled = false;
    form.removeAttribute('aria-busy');
    authSubmissionPending = false;
    reloadWhenIdle();
    label.textContent = tr('إرسال الرابط');
  }
};

$('openLogout').onclick = () => openDialog($('logoutDialog'));
$('logoutDialog').addEventListener('close', () => {
  if ($('logoutDialog').returnValue === 'logout') signOut(auth).catch(() => notice(tr('تعذر تسجيل الخروج. أعد المحاولة.'), true));
});
$('gateLogout').onclick = () => signOut(auth).catch(() => notice(tr('تعذر تسجيل الخروج. أعد المحاولة.'), true));

function setConnection(connected) {
  online = connected;
  householdProfiles.sync();
  notifications.sync();
  const badge = $('connection');
  badge.hidden = !allowed;
  badge.toggleAttribute('data-offline', !connected);
  badge.replaceChildren();
  if (!connected) badge.append(icon('offline'));
  badge.append(document.createTextNode(connected ? tr('متصل') : tr('انقطع الاتصال')));
  badge.title = connected ? tr('القائمة محدثة') : tr('القائمة للعرض فقط حتى يعود الاتصال');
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
let variantsByParent=new Map(), additiveVariantKeys=new Set();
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
  showCategoryVisual();
}

function renderCategories() {
  const controls = [button(tr('الكل'), () => selectCategory(''), 'category-chip', 'grid')];
  controls[0].dataset.category = '';
  for (const category of categoryById.values()) {
    const control = button(displayName(category), () => selectCategory(category.id), 'category-chip', category.icon);
    control.dataset.category = category.id;
    controls.push(control);
  }
  $('categories').replaceChildren(...controls);
  syncCatalogControls();
}

function renderSubcategories(id, selected = '') {
  const options = [element('option',null,tr('كل الأقسام الفرعية'))];
  options[0].value = '';
  for (const subgroup of categoryById.get(id)?.subcategories ?? []) {
    const option = element('option',null,displayName(subgroup));
    option.value = subgroup.id;
    options.push(option);
  }
  $('subcategory').replaceChildren(...options);
  $('subcategory').value=selected;
}

function selectCategory(id) {
  activeCategory = id;
  catalogPage = 0;
  renderSubcategories(id);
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
  addDetails.append(element('span','product-name',displayName(item)));
  if (!englishUi() && item.nameEn && item.nameEn !== item.nameAr) {
    const secondary = element('bdi','product-en',item.nameEn);
    secondary.lang='en';
    addDetails.append(secondary);
  }
  addDetails.setAttribute('aria-label',displayName(item));

  const footer = element('div','product-footer');
  const star = button('',()=>updateFavorites(item.key),'icon-button','star');
  star.setAttribute('aria-label',tr('المفضلة: ')+displayName(item));
  star.setAttribute('aria-pressed',String(favorites.has(item.key)));
  star.dataset.favorite = item.key;
  footer.append(star);
  const flag=element('span','already-listed',tr('في القائمة'));
  flag.prepend(icon('check'));
  const add=button('',()=>quickAdd(item),'icon-button quick-add','plus');
  add.setAttribute('aria-label',tr('إضافة سريعة: ')+displayName(item));
  footer.append(flag,add);
  displayedCatalogCards.set(item.key,{card,addDetails,flag,add});
  if (count) card.append(element('p','product-frequency',tr('مرات الشراء: ')+number.format(count)));
  card.prepend(addDetails);
  card.append(footer);
  return card;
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
    root.replaceChildren(state('grid',tr('جارٍ تحميل الدليل…'),''));
    return;
  }
  if (catalogState==='error') {
    root.replaceChildren(state('offline',tr('تعذر تحميل الدليل'),tr('تحقق من الاتصال وحاول مجدداً.'),button(tr('إعادة المحاولة'),loadCatalog,'secondary')));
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
      baseFilter(item) && (query || starred || !additiveVariantKeys.has(item.key)) && (!activeCategory || item.categoryId===activeCategory) && (!subgroup || item.subcategoryId===subgroup));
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
    const detail = historyLoading ? ['clock',tr('جارٍ تحميل المشتريات السابقة…'),''] :
      starred ? ['star',tr('لا توجد نتائج في المفضلة'),tr('اضغط على النجمة لحفظ الأغراض.')] :
      catalogView==='frequent' ? ['clock',tr('لا توجد مشتريات متكررة'),tr('ستظهر الأغراض التي اشتريتموها أكثر من مرة.')] :
      catalogView==='recent' ? ['clock',tr('لا توجد مشتريات حديثة'),tr('ستظهر الأغراض بعد إتمام الشراء.')] :
      ['search',tr('لم نعثر على أغراض مطابقة'),tr('جرّب كلمة أخرى أو أضف غرضاً جديداً.')];
    root.replaceChildren(state(...detail));
    return;
  }
  $('catalogCount').textContent = tr('الأغراض: ')+number.format(products.length);
  root.replaceChildren(...items.map(item=>catalogCard(item,catalogView==='frequent'?stats.get(item.key)?.count:null)));
  patchCatalogMembership();
  $('catalogMore').hidden = offset+pageSize>=products.length;
  $('catalogPrevious').hidden = catalogPage===0;
}

async function loadOptionalVariants(items) {
  try {
    const response=await fetch('./catalog-variants-v1.json');
    if (!response.ok) return;
    const variantCatalog=mergeCatalogVariants(items,await response.json());
    productByKey=variantCatalog.products;
    variantsByParent=variantCatalog.families;
    additiveVariantKeys=variantCatalog.variantKeys;
    catalogIndex=createCatalogIndex([...productByKey.values()]);
    scanner.refresh();
    if (chosen && $('quantityDialog').open) $('browseVariants').hidden=!variantsByParent.has(chosen.item.key);
    renderCatalog();
  } catch {
    // The original catalog remains available if optional variants cannot load.
  }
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
    void loadOptionalVariants(catalog.items);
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
      if (active===session && allowed && catalogView!=='browse') notice(tr('تعذر تحديث المشتريات السابقة.'),true);
    }
    if (active===session) renderCatalog();
  });
}
const categoryPhotoKeys = Object.freeze({
  vegetables:'cucumber',fruit:'grapes',dairy:'milk',seafood:'shrimp',bakery:'pita_bread',snacks:'m3_walnuts',
  'vegetables/fruiting':'cucumber','fruit/orchard':'grapes','fruit/berries-dates':'m3_khalal_dates',
  'dairy/eggs-chilled':'eggs','dairy/milk-yogurt':'milk','seafood/shellfish':'shrimp',
  'bakery/flatbread':'pita_bread','snacks/nuts':'m3_walnuts',
});
function showCategoryVisual() {
  const section = $('categoryVisual');
  const category = categoryById.get(activeCategory);
  const subgroup = category?.subcategories.find(row=>row.id===$('subcategory').value);
  const group = subgroup ?? category;
  const key = group && categoryPhotoKeys[group.id];
  const product = key && productByKey.get(key);
  const original = group && categoryOriginals[group.id];
  section.hidden = (!product && !original) || catalogView!=='browse' || Boolean($('search').value.trim());
  if (section.hidden) return;
  const label = displayName(group);
  const imageKey=original?.[0] ?? key;
  if (section.dataset.imageKey===imageKey && section.dataset.label===label) return;
  section.dataset.imageKey=imageKey;
  section.dataset.label=label;
  section.replaceChildren(createCatalogThumbnail(product || {categoryId:category.id},icon(group.icon ?? category.icon),original),
    element('strong',null,label));
}
function filterCatalog() {catalogPage=0;renderCatalog();showCategoryVisual();}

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
initializeCommercialCatalog({
  element:$,open:openDialog,tr,displayName,icon,category:id=>categoryById.get(id),
  product:key=>productByKey.get(key),starred:key=>favorites.has(key),toggleFavorite:updateFavorites,quickAdd,
  canAccess:()=>allowed && Boolean(current),canAdd:()=>allowed && online && Boolean(current),
});
const scanner=initializeBarcode({
  db,householdId,tr,open:openDialog,displayName,
  session:()=>allowed && online && current ? {uid:current.uid,generation:session} : null,
  product:key=>productByKey.get(key),
  search:value=>searchCatalog(catalogIndex,value),
  choose,
});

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
  [...$('presets').children].forEach((control, i) => {
    control.textContent=number.format(presets[i]);
    control.setAttribute('aria-pressed',String(quantity===presets[i]));
  });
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
  if (selected && unit) queueShoppingItem(selected.item,{quantity,unit},selected.expected);
};
$('browseVariants').onclick=()=>{
  if (!chosen || !allowed || !online) return;
  const variantKeys=variantsByParent.get(chosen.item.key);
  if (!variantKeys?.length) return;
  const choices=variantKeys.map(key=>{
    const item=productByKey.get(key);
    return button(displayName(item),()=>{
      $('variantDialog').close();
      choose(item);
    },'secondary');
  });
  $('variantChoices').replaceChildren(...choices);
  $('quantityDialog').close();
  openDialog($('variantDialog'));
};
$('closeVariants').onclick=()=>$('variantDialog').close();
$('variantDialog').addEventListener('close',()=>$('variantChoices').replaceChildren());

function choose(item) {
  if (!allowed || !online) return;
  const previous = rows.find(row => row.id === item.key);
  if (previous?.status === 'pending') {
    notice(tr('الغرض موجود في قائمة المشتريات'));
    return;
  }
  if (['postponed','cancelled'].includes(previous?.status)) {
    openItemActions(previous);
    return;
  }
  chosen = { item, expected: previous };
  $('chosenName').textContent = displayName(item);
  $('browseVariants').hidden=!variantsByParent.has(item.key);
  setQuantity(previous?.quantity ?? 1);
  const subgroup = categoryById.get(item.categoryId)?.subcategories.find(row=>row.id===item.subcategoryId);
  const legacyUnits = ['حبة','كغ','غرام','لتر','عبوة','علبة','كرتون','ربطة'];
  const units = new Set([...(item.units ?? subgroup?.units ?? legacyUnits), ...(item.legacy || previous ? legacyUnits : [])]);
  $('unit').replaceChildren(...[...units].map(unitOption));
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
let activityPage=null;
let renderedKuwaitDay = '';
const currency = localFormatter(Intl.NumberFormat,{style:'currency',currency:'KWD'});
const eventTime = localFormatter(Intl.DateTimeFormat,{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kuwait'});

for (const [value,label] of Object.entries(cancellationReasons)) {
  const option=element('option',null,tr(label));
  option.value=value;
  $('cancelReason').append(option);
}
function unitOption(value) {
  const option=element('option',null,unitLabel(value));
  option.value=value;
  return option;
}
function applyAction(item,action,details) {
  return changeItem(item.id,(target,uid)=>actOnShoppingItem(db,target,uid,item,action,details));
}
function selectShoppingView(view) {
  for (const control of document.querySelectorAll('[data-list-view]'))
    control.setAttribute('aria-pressed',String(control.dataset.listView===view));
  for (const name of ['pending','postponed','cancelled']) $(name).hidden = view!==name;
  $('priorityField').hidden=view!=='pending';
  $('shoppingHeading').textContent={pending:tr('المشتريات المتبقية'),postponed:tr('المشتريات المؤجلة'),cancelled:tr('المشتريات الملغاة')}[view];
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
  $('itemActionHeading').textContent=tr(activeActions[action]);
  $('saveItemAction').textContent={edited:tr('حفظ التعديل'),postponed:tr('تأكيد التأجيل'),cancelled:tr('إلغاء الغرض'),completed:tr('تسجيل الشراء')}[action];
  $('itemActionError').textContent='';
  for (const group of document.querySelectorAll('[data-action-fields]')) {
    group.hidden=group.dataset.actionFields!==action;
    group.disabled=group.hidden;
  }
  if (action==='edited') {
    $('editQuantity').value=item.quantity;
    const catalogItem=productByKey.get(item.id);
    const unitOptions=new Set([item.unit,...(catalogItem?.units ?? unitsForEdit)]);
    $('editUnit').replaceChildren(...[...unitOptions].map(unitOption));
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
    actions.push(button(tr('تم الشراء'),()=>{$('itemActions').close();applyAction(item,'completed');},'secondary','check'));
    for (const action of ['edited','postponed','cancelled','completed'])
      actions.push(button(tr(activeActions[action]),()=>showActionForm(action),'secondary'));
  }
  if (['postponed','cancelled'].includes(item.status))
    actions.unshift(button(tr('إعادة إلى القائمة'),()=>{$('itemActions').close();applyAction(item,'restored');},'secondary','undo'));
  actions.push(button(tr('نشاط الغرض'),()=>{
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
    if (!Number.isFinite(details.quantity)) { $('itemActionError').textContent=tr('أدخل كمية صالحة.'); return; }
  }
  if (action==='postponed') {
    const option=$('postponeWhen').value;
    details={due:dueDate(option,$('postponeDate').value),reason:$('postponeReason').value.trim()};
    if (option!=='none' && (!details.due || +details.due<=Date.now())) {
      $('itemActionError').textContent=tr('اختر تاريخاً قادماً بتوقيت الكويت.'); return;
    }
  }
  if (action==='cancelled') details={reason:$('cancelReason').value,explanation:$('cancelExplanation').value.trim()};
  if (action==='completed') {
    const totalFils=parseFils($('expenseTotal').value);
    const purchasedOn=kuwaitDay($('expenseDate').value);
    if (totalFils===null) { $('itemActionError').textContent=tr('أدخل مبلغاً صالحاً، حتى ثلاثة أرقام بعد الفاصلة.'); return; }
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
  const actor=event.actorName || (event.actorUid===current.uid?tr('أنت'):event.actorUid?tr('أحد أفراد البيت'):tr('الفاعل غير مسجل'));
  const headline=element('strong',null,tr(lifecycleLabels[event.kind] ?? 'تحديث')+' · '+event.itemName);
  headline.dir='auto';
  const stamp=namedLine(tr('بواسطة'),actor);
  if (event.at) stamp.append(document.createTextNode(' · '+eventTime.format(event.at.toDate())));
  details.append(headline,stamp);
  if (event.kind === 'edited' && event.previousQuantity != null &&
      (event.previousQuantity!==event.quantity || event.previousUnit!==event.unit)) {
    details.append(element('small',null,tr('الكمية والوحدة: ')+number.format(event.previousQuantity)+' '+unitLabel(event.previousUnit,event.previousQuantity)+
      (englishUi()?' → ':' ← ')+number.format(event.quantity)+' '+unitLabel(event.unit,event.quantity)));
  }
  if (event.changes?.previousPriority!==event.changes?.priority) {
    details.append(element('small',null,tr('الأولوية: ')+tr(priorityLabels[event.changes.previousPriority])+
      (englishUi()?' → ':' ← ')+tr(priorityLabels[event.changes.priority])));
  }
  if (event.changes?.previousNote!==event.changes?.note) {
    details.append(namedLine(tr('الملاحظة السابقة:'),event.changes.previousNote || tr('بلا ملاحظة')),
      namedLine(tr('الملاحظة الجديدة:'),event.changes.note || tr('بلا ملاحظة')));
  }
  const reason=event.cancellation ? [tr(cancellationReasons[event.cancellation.reason]),event.cancellation.explanation].filter(Boolean).join(' · ') : event.postponement?.reason;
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
  if (itemId) $('activityScope').append(document.createTextNode(tr('نشاط ')),element('bdi',null,item.name));
  $('loadMoreActivity').hidden=true;
  if (!online) {
    root.replaceChildren(state('offline',tr('النشاط غير متاح دون اتصال'),tr('حاول مجدداً عند عودة الإنترنت.')));
    return;
  }
  root.replaceChildren(state('clock',tr('جارٍ تحميل النشاط…'),''));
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
        [state('clock',tr('لا يوجد نشاط حديث'),tr('تظهر هنا تغييرات قائمة البيت.'))]));
      page.first=false;
    } else root.append(...cards);
    page.cursor=snapshot.size===20 ? snapshot.docs.at(-1) : null;
    control.hidden=!page.cursor;
  } catch {
    if (currentPage()) {
      if (page.first) root.replaceChildren(state('offline',tr('تعذر تحميل النشاط'),tr('تحقق من الاتصال ثم حاول مجدداً.')));
      else notice(tr('تعذر تحميل النشاط الأقدم. أعد المحاولة.'),true);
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
  const labels = [number.format(item.quantity) + ' ' + unitLabel(item.unit,item.quantity)];
  const actor=item.lastChange?.revision===item.revision ? item.lastChange : null;
  const actorName=uid=>actor?.uid===uid && actor.name ? actor.name : householdProfiles.nameFor(uid);
  if (!item.completedBy) labels.push(categoryLabel(item.category));
  if (view === 'archive' && item.updatedAt) labels.push(date.format(item.updatedAt.toDate()));
  if (item.priority && item.priority!=='normal') labels.push(tr(priorityLabels[item.priority]));
  if (item.spending) labels.push(currency.format(item.spending.totalFils/1000));
  details.append(title, element('small', null, labels.join(' · ')));
  if (item.completedBy) {
    const purchaser=actorName(item.completedBy);
    details.append(purchaser ? namedLine(tr('تم الشراء بواسطة'),purchaser,'item-attribution') :
      element('small','item-attribution',item.completedBy===current.uid?tr('اشتريته أنت'):tr('اشتراه الطرف الآخر')));
  } else {
    const changedBy=item.postponement?.actorUid ?? item.cancellation?.actorUid ?? actor?.uid ?? item.addedBy;
    if (changedBy) {
      const actorLabel=item.postponement ? tr('تم التأجيل بواسطة') : item.cancellation ? tr('تم الإلغاء بواسطة') :
        ({edited:tr('آخر تعديل بواسطة'),restored:tr('تمت الاستعادة بواسطة'),undone:tr('أُلغي الشراء بواسطة'),repeated:tr('أُعيدت الإضافة بواسطة')}[actor?.kind] ?? tr('أُضيف بواسطة'));
      details.append(namedLine(actorLabel,actorName(changedBy) || (changedBy===current.uid?tr('أنت'):tr('أحد أفراد البيت')),'item-attribution'));
    }
  }
  if (item.postponement) {
    const due=item.postponement.dueAt?.toDate();
    const label=due ? (isDue(item)?tr('حان الموعد · '):tr('مؤجل حتى '))+date.format(due) : tr('مؤجل بلا موعد');
    details.append(element('small','lifecycle-label',label));
    if (item.postponement.reason) details.append(element('small',null,item.postponement.reason));
  }
  if (item.cancellation) {
    const reason=[tr(cancellationReasons[item.cancellation.reason]),item.cancellation.explanation].filter(Boolean).join(' · ');
    if (reason) details.append(element('small',null,reason));
  }
  if (item.notes && view!=='archive') details.append(element('small',null,item.notes));
  row.append(mark, details);
  if (view==='pending' || view==='completed') {
    const action=button(view==='pending'?tr('تم الشراء'):tr('تراجع'),()=>changeItem(item.id,(target,uid)=>transitionShoppingItem(db,target,uid,item)),'item-action',view==='pending'?'check':'undo');
    action.disabled=!online || busy.has(item.id);
    row.append(action);
  }
  if (['pending','postponed','cancelled'].includes(view)) {
    const action=button('',()=>openItemActions(item),'icon-button item-more','more');
    action.setAttribute('aria-label',tr('إجراءات ')+item.name);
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
    if (!root.querySelector('article')) root.replaceChildren(state('offline', tr('السجل غير متاح دون اتصال'), tr('يمكنك فتحه عند عودة الإنترنت.')));
    return;
  }
  root.replaceChildren(state('clock', tr('جارٍ تحميل السجل…'), ''));
  try {
    const history = await getArchive();
    if (active !== session || view !== archiveRequest || !allowed) return;
    root.replaceChildren(...(history.length ? history.map(item => rowElement(item, 'archive')) :
      [state('clock', tr('لا توجد سجلات سابقة'), tr('يظهر الشراء السابق هنا عند إعادة إضافة الغرض.'))]));
  } catch {
    if (active === session && view === archiveRequest && allowed) root.replaceChildren(state('offline', tr('تعذر تحميل السجل'), tr('تحقق من الاتصال ثم افتح السجل مجدداً.')));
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
  const emptyPending=priority ? state('bag',tr('لا توجد أغراض بهذه الأولوية'),tr('غيّر الأولوية لعرض أغراض أخرى.')) :
    state('bag',tr('لا توجد أغراض متبقية'),tr('اختر ما تحتاجه من دليل الأغراض.'),button(tr('تصفّح الدليل'),()=>selectTab('catalog',true),'secondary','arrow'));
  $('pending').replaceChildren(...(displayed.length ? displayed.map(item=>rowElement(item,'pending')) : [emptyPending]));
  $('postponed').replaceChildren(...(postponed.length ? postponed.map(item=>rowElement(item,'postponed')) :
    [state('clock',tr('لا توجد أغراض مؤجلة'),tr('يمكنك تأجيل غرض من قائمة المشتريات.'))]));
  $('cancelled').replaceChildren(...(cancelled.length ? cancelled.map(item=>rowElement(item,'cancelled')) :
    [state('close',tr('لا توجد أغراض ملغاة'),tr('يمكنك إعادة أي غرض ملغى إلى القائمة.'))]));
  $('completed').replaceChildren(...(completed.length ? completed.map(item => rowElement(item, 'completed')) :
    [state('check', tr('لا توجد مشتريات مكتملة'), tr('تظهر هنا الأغراض التي تحددها كمشتراة.'))]));
  $('count').textContent = number.format(pending.length);
  $('completedCount').textContent = number.format(completed.length);
  $('progressBar').max = Math.max(pending.length+completed.length, 1);
  $('progressBar').value = completed.length;
  $('progressCopy').textContent = online ? (rows.length ? tr('تُحدّث لكما مباشرة') : tr('ابدأ بإضافة احتياجات البيت')) : tr('القائمة للعرض فقط حتى يعود الاتصال');
  $('openCustom').disabled = !online;
  $('openBarcode').disabled = !online;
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
    if (active === session && allowed) notice(tr(outcomes[result]));
  } catch {
    if (active === session && allowed) notice(tr('تعذر تحديث القائمة. تحقق من اتصال الإنترنت.'), true);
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
  status.textContent = tr('جارٍ التحقق من البيوت المتاحة…');
  openDialog(householdPicker);
  const stillOpen = () => request === householdPickerRequest && active === session &&
    user === current && householdPicker.open;
  try {
    const households = await discoverHouseholds(db, user.uid);
    if (!stillOpen()) return;
    status.textContent = households.length ? '' : tr('لا توجد بيوت متاحة لهذا الحساب.');
    for (const { id, name } of households) {
      const link = element('a', 'secondary', name);
      link.dir = 'auto';
      const route = new URLSearchParams(id === 'home' ? {} : {household:id});
      link.href = location.pathname + (route.size ? '?' + route.toString() : '');
      if (allowed && id === householdId) link.setAttribute('aria-current', 'true');
      choices.append(link);
    }
  } catch {
    if (stillOpen()) status.textContent = tr('تعذّر التحقق. اتصل بالإنترنت وحاول مجدداً.');
  }
}

$('openHouseholdPicker').onclick = openHouseholdPicker;
$('gateHouseholdPicker').onclick = openHouseholdPicker;
$('closeHouseholdPicker').onclick = () => householdPicker.close();
$('createHouseholdForm').onsubmit = async event => {
  event.preventDefault();
  const user = current;
  if (!user) return;
  const status = $('createHouseholdStatus');
  const hName = $('newHouseholdName').value.trim();
  const oName = $('newHouseholdOwnerName').value.trim();
  if (!hName || !oName) return;
  status.textContent = tr('جارٍ إنشاء البيت…');
  try {
    const newId = await createHousehold(db, auth, hName, oName);
    if (current === user) location.assign(location.pathname + '?household=' + encodeURIComponent(newId));
  } catch {
    if (current === user) status.textContent = tr('تعذر إنشاء البيت. يجب تأكيد البريد وموافقة مسؤول النظام.');
  }
};
householdPicker.addEventListener('close', () => {
  ++householdPickerRequest;
  $('householdChoices').replaceChildren();
  $('createHouseholdForm').reset();
  $('createHouseholdStatus').textContent = '';
});

function clearHousehold() {
  scanner.close();
  householdDisplayName=null;
  $('householdLabel').textContent = tr('المشتريات المشتركة');
  allowed = false;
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
  householdProfiles.clear();
  notifications.clear();
  activityPage=null;
  $('loadMoreActivity').hidden=true;
  $('activityScope').textContent='';
  $('priorityFilter').value='';
  for (const id of ['pending', 'postponed', 'cancelled', 'completed', 'archive', 'activity', 'cards']) $(id).replaceChildren();
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  chosen = null;
  setConnection(false);
}

function stopHouseholdSubscriptions() {
  stop?.();
  stopRoster?.();
  stop = null;
  stopRoster = null;
}

function rejectHousehold() {
  ++session;
  stopHouseholdSubscriptions();
  clearHousehold();
  showGate(tr('الحساب غير مصرح له'), tr('قائمة البيت متاحة لأفراده المعتمدين.'));
  notice(tr('هذا الحساب غير مصرح له بفتح قائمة البيت.'), true);
}

function subscribe(user) {
  const active = ++session;
  stopHouseholdSubscriptions();
  current = user;
  clearHousehold();
  if (user && guestLanguageChoice) {
    saveLanguage(localStorage,user.uid,guestLanguageChoice);
    guestLanguageChoice=null;
  }
  const language=user ? readLanguage(localStorage,user.uid) : readLanguage(localStorage);
  applyLanguage(language);
  auth.languageCode=document.documentElement.lang;
  $('householdLabel').textContent=tr('المشتريات المشتركة');
  syncGuestLanguage();
  $('accountLanguage').value=document.documentElement.lang;
  for (const option of $('cancelReason').options) {
    if (option.value) option.textContent=tr(cancellationReasons[option.value]);
  }
  $('authShell').hidden = Boolean(user);
  $('sessionGate').hidden = !user;
  $('openFamilyRedeem').hidden = !householdId;
  $('search').value = '';
  $('customName').value = '';
  if (authInitialized || user) {
    $('email').value = '';
    $('resetEmail').value = '';
    $('password').value = '';
    $('rememberMe').checked = false;
    $('password').type = 'password';
    $('showPassword').setAttribute('aria-pressed', 'false');
    $('showPassword').setAttribute('aria-label', tr('إظهار كلمة المرور'));
    selectAuth(false);
  }
  clearCatalogView();
  if (catalogState==='ready') renderCategories();
  $('favoritesOnly').checked = false;
  selectTab('shopping');
  selectHistory('completed');
  selectShoppingView('pending');
  favorites = new Set();
  notice();
  if (!user) return;
  if (!householdId) {
    showGate(tr('رابط البيت غير صالح'),tr('افتح رابطاً صالحاً من مسؤول البيت.'));
    return;
  }
  showGate(tr('جارٍ التحقق من الحساب…'), tr('نفتح قائمة البيت بعد التحقق من صلاحية الحساب.'));
  try { favorites = new Set(JSON.parse(localStorage.getItem(favoriteStorageKey(householdId,user.uid)) ?? '[]')); } catch {}
  let checkedRoster = false;
  let observedRole;
  stopRoster = onSnapshot(doc(db,household+'/access/roster'),{includeMetadataChanges:true},snapshot=>{
    if (active!==session || snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) return;
    const role = snapshot.data()?.members?.[user.uid]?.role;
    if (['owner','admin','member'].includes(role)) {
      if (observedRole && observedRole !== role && $('familyDialog').open) $('familyDialog').close();
      observedRole = role;
      checkedRoster = true;
      householdProfiles.setRole(role);
    } else if (checkedRoster) {
      rejectHousehold();
    } else {
      householdProfiles.setRole('member');
    }
  },error=>{
    if (active!==session) return;
    if (checkedRoster && error.code==='permission-denied') rejectHousehold();
  });
  stop = onSnapshot(itemRef, { includeMetadataChanges: true }, snapshot => {
    if (active !== session || snapshot.metadata.hasPendingWrites) return;
    if (snapshot.metadata.fromCache && !allowed) {
      showGate(tr('يلزم الاتصال أولاً'), tr('اتصل بالإنترنت للتحقق من صلاحية الحساب.'), true);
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
    if (error.code === 'permission-denied') {
      rejectHousehold();
    } else {
      ++session;
      stopHouseholdSubscriptions();
      clearHousehold();
      showGate(tr('تعذر الاتصال بالخادم'), tr('حاول مجدداً عند عودة الاتصال.'), true);
    }
  });
}
$('retryGate').onclick = () => subscribe(current);
window.addEventListener('offline', () => {
  if (!allowed) return;
  setConnection(false);
  addQueue.connectionChanged();
  for (const dialog of [$('quantityDialog'), $('customDialog'), $('itemActions'), $('variantDialog')]) if (dialog.open) dialog.close();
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
  } catch (error) {
    if (active===session && error.code==='permission-denied') rejectHousehold();
  }
});
initializeFamily({db,auth,household,open:openDialog,allowed:()=>allowed&&online,onNameChange:name=>{householdDisplayName=name;$('householdLabel').textContent=name;}});
function syncGuestLanguage() {
  const english = document.documentElement.lang === 'en';
  const caption = $('guestLanguageLabel');
  caption.lang = english ? 'ar' : 'en';
  caption.textContent = english ? 'العربية' : 'English';
  $('guestLanguage').setAttribute('aria-label', english ? 'Switch language to Arabic' : 'تغيير اللغة إلى الإنجليزية');
}
syncGuestLanguage();
$('guestLanguage').onclick = () => {
  const language = document.documentElement.lang === 'en' ? 'ar' : 'en';
  guestLanguageChoice=language;
  saveLanguage(localStorage,null,language);
  applyLanguage(language);
  auth.languageCode=document.documentElement.lang;
  syncGuestLanguage();
  updateResetCopy();
  $('showPassword').setAttribute('aria-label',tr($('password').type==='password'?'إظهار كلمة المرور':'إخفاء كلمة المرور'));
  notice();
};
$('accountLanguage').onchange = event => {
  if (!current || !allowed) return;
  const language=event.currentTarget.value;
  saveLanguage(localStorage,current.uid,language);
  applyLanguage(language);
  auth.languageCode=language;
  $('householdLabel').textContent=householdDisplayName ?? tr('المشتريات المشتركة');
  for (const option of $('cancelReason').options) {
    if (option.value) option.textContent=tr(cancellationReasons[option.value]);
  }
  const shoppingView=document.querySelector('[data-list-view][aria-pressed=true]').dataset.listView;
  selectShoppingView(shoppingView);
  selectHistory('completed');
  renderCategories();
  renderSubcategories(activeCategory,$('subcategory').value);
  setConnection(online);
  renderCatalog();
  render();
  notice();
};
onAuthStateChanged(auth, user=>{
  subscribe(user);
  if (!authInitialized) {
    authInitialized=true;
    $('login').querySelector('[type=submit]').disabled=false;
  }
});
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
