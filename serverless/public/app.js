import { initializeApp } from 'firebase/app';
import { initializeAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, browserSessionPersistence, connectAuthEmulator, sendPasswordResetEmail } from 'firebase/auth';
import { initializeFirestore, memoryLocalCache, collection, doc, onSnapshot, getDocsFromServer, connectFirestoreEmulator } from 'firebase/firestore';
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
let rows = [], catalog = [], catalogState = 'loading', favorites = new Set();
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

function renderCatalog() {
  const root = $('cards');
  const search = normalize($('search').value);
  const category = $('category').value;
  const starred = $('favoritesOnly').checked;
  const custom = rows.filter(item => item.id.startsWith('custom-')).map(item => ({ key: item.id, name: item.name, category: item.category }));
  const items = [...catalog, ...custom].filter(item => (!category || item.category === category) &&
    (!search || normalize(item.name).includes(search)) && (!starred || favorites.has(item.key)));
  const fragment = document.createDocumentFragment();
  const pending = new Set(rows.filter(item => item.status === 'pending').map(item => item.id));
  for (const item of items) {
    const card = element('div', 'product');
    const add = button(item.name, () => choose(item), 'product-main', pending.has(item.key) ? 'check' : 'plus');
    add.disabled = pending.has(item.key) || busy.has(item.key) || !allowed || !online;
    const star = button('', () => updateFavorites(item.key), 'icon-button', 'star');
    star.setAttribute('aria-label', 'المفضلة: ' + item.name);
    star.setAttribute('aria-pressed', String(favorites.has(item.key)));
    star.dataset.favorite = item.key;
    star.disabled = !allowed;
    card.append(add, star);
    fragment.append(card);
  }
  if (!items.length) {
    if (catalogState === 'loading') fragment.append(state('grid', 'جارٍ تحميل الدليل…', ''));
    else if (catalogState === 'error') fragment.append(state('offline', 'تعذر تحميل الدليل', 'تحقق من الاتصال وحاول مجدداً.', button('إعادة المحاولة', loadCatalog, 'secondary')));
    else if (starred) fragment.append(state('star', 'لا توجد نتائج في المفضلة', 'يمكنك حفظ الأغراض بالضغط على أيقونة النجمة.'));
    else fragment.append(state('search', 'لم نعثر على أغراض مطابقة', 'جرّب كلمة أخرى أو أضف غرضاً جديداً.'));
  }
  root.replaceChildren(fragment);
}

async function loadCatalog() {
  catalogState = 'loading';
  renderCatalog();
  try {
    const response = await fetch('./catalog.json');
    if (!response.ok) throw new Error('Catalog unavailable');
    catalog = await response.json();
    for (const value of new Set([...catalog.map(item => item.category), 'أخرى'])) {
      const option = element('option', null, categoryLabel(value));
      option.value = value;
      $('category').append(option);
    }
    catalogState = 'ready';
  } catch {
    catalogState = 'error';
  }
  renderCatalog();
}
$('search').oninput = renderCatalog;
$('category').onchange = renderCatalog;
$('favoritesOnly').onchange = renderCatalog;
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
  const existing = catalog.find(item => normalize(item.name) === normalized);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized));
  if (active !== session || !allowed || !online || !$('customDialog').open) return;
  const key = 'custom-' + Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
  const old = rows.find(item => item.id === key);
  $('customDialog').close();
  choose(existing ?? { key, name: old?.name ?? name, category: 'أخرى' });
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
    saveShoppingItem(db, target, selected.item, { quantity, unit }, uid, selected.expected));
};
function choose(item) {
  if (!allowed || !online) return;
  const previous = rows.find(row => row.id === item.key);
  if (previous?.status === 'pending') {
    notice('الغرض موجود في قائمة المشتريات');
    return;
  }
  chosen = { item, expected: previous };
  $('chosenName').textContent = item.name;
  setQuantity(previous?.quantity ?? 1);
  $('unit').value = previous?.unit ?? 'حبة';
  if (!$('unit').value) $('unit').value = 'حبة';
  openDialog($('quantityDialog'));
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
    const results = await Promise.all(rows.map(item => getDocsFromServer(collection(doc(itemRef, item.id), 'purchases'))));
    if (active !== session || view !== archiveRequest || !allowed) return;
    const history = results.flatMap(result => result.docs.map(snapshot => snapshot.data()))
      .sort((a, b) => (b.updatedAt?.toMillis() ?? 0) - (a.updatedAt?.toMillis() ?? 0));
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
  $('category').value = '';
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
loadCatalog();

if ('serviceWorker' in navigator) {
  const wasControlled = Boolean(navigator.serviceWorker.controller);
  if (wasControlled) navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
  navigator.serviceWorker.register('./service-worker.js', { updateViaCache: 'none' }).then(registration => {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => {});
    });
  }).catch(() => {});
}
