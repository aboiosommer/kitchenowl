import { collection, doc, getDocFromServer, getDocsFromServer, limit, query, where } from 'firebase/firestore';
import { barcodeKey } from './barcode.js';
import { normalizeSearch } from './catalog-search.js';

export const packagePageSize = 25;
const units = new Set(['غرام', 'كغ', 'مل', 'لتر', 'حبة']);
const identifier = /^[a-z0-9_-]{1,128}$/;
const manualSource = 'household-manual';
const decimal = new Intl.NumberFormat('ar-KW', { maximumFractionDigits: 3 });
const plain = value => value.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/[٫,]/g, '.');
const clean = (value, max) => typeof value === 'string' && value.length <= max &&
  !/[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069]/u.test(value);

function validSize(netQuantity, netUnit, packCount) {
  return Number.isFinite(netQuantity) && netQuantity >= .001 && netQuantity <= 100000 &&
    units.has(netUnit) && Number.isInteger(packCount) && packCount >= 1 && packCount <= 100;
}

export function asHouseholdPackage(id, record, genericId) {
  if (!record || record.schema !== 1 || record.source !== manualSource || record.genericId !== genericId ||
    typeof genericId !== 'string' || !identifier.test(genericId) ||
    !clean(record.nameAr, 128) || !record.nameAr.trim() || !clean(record.nameEn, 128) ||
    !clean(record.brand, 80) || !normalizeSearch(record.brand) || !clean(record.variant, 80) ||
    !validSize(record.netQuantity, record.netUnit, record.packCount) || !clean(record.value, 48)) return null;
  const validCode = record.format === 'GTIN'
    ? barcodeKey(record.value)?.id === id || barcodeKey(record.value, 'UPC_E')?.id === id
    : record.format === 'CODE_128' && barcodeKey(record.value, 'CODE_128')?.id === id;
  if (!validCode || typeof id !== 'string') return null;
  return {
    id, genericId, nameAr: record.nameAr, nameEn: record.nameEn,
    brand: record.brand.trim(), brandId: normalizeSearch(record.brand), variant: record.variant.trim(),
    netQuantity: record.netQuantity, netUnit: record.netUnit, packCount: record.packCount,
    format: record.format, value: record.value, source: manualSource,
  };
}

export function packageSizeLabel({ netQuantity, netUnit, packCount }) {
  const single = decimal.format(netQuantity) + ' ' + netUnit;
  return packCount > 1 ? decimal.format(packCount) + ' × ' + single : single;
}

function sizeIdentity({ netQuantity, netUnit, packCount }) {
  const canonical = netUnit === 'كغ' ? 'غرام' : netUnit === 'لتر' ? 'مل' : netUnit;
  const scale = canonical === netUnit ? 1 : 1000;
  return JSON.stringify([Number((netQuantity * scale).toPrecision(14)), canonical, packCount]);
}

export function searchHouseholdPackages(packages, term) {
  const words = normalizeSearch(plain(term)).split(' ').filter(Boolean);
  const barcode = plain(term).trim();
  if (!words.length) return packages;
  return packages.filter(item => {
    if (item.value.toLowerCase() === barcode.toLowerCase() || item.id === barcode) return true;
    const search = normalizeSearch([
      item.brand, item.nameAr, item.nameEn, item.variant, item.value, item.id,
      item.netQuantity, item.netUnit, item.packCount, plain(packageSizeLabel(item))
    ].join(' '));
    return words.every(word => search.includes(word));
  });
}

export function makePackagePreference(mode, item, acceptsAlternatives = true) {
  if (mode === 'any') return { mode: 'any', acceptsAlternatives: true };
  if (!item || typeof acceptsAlternatives !== 'boolean') return null;
  if (mode === 'brand') return { mode, acceptsAlternatives, brand: item.brand };
  if (mode === 'size') return {
    mode, acceptsAlternatives, netQuantity: item.netQuantity, netUnit: item.netUnit, packCount: item.packCount,
  };
  if (mode === 'exact') return { mode, acceptsAlternatives, packageId: item.id };
  return null;
}

export function describesSamePreference(preference, item) {
  if (!preference || !item) return false;
  if (preference.mode === 'brand') return clean(preference.brand, 80) && normalizeSearch(preference.brand) === item.brandId;
  if (preference.mode === 'size') return sizeIdentity(preference) === sizeIdentity(item);
  return preference.mode === 'exact' && preference.packageId === item.id;
}

const modes = [['any', 'أي ماركة'], ['brand', 'الماركة المفضلة'], ['size', 'حجم العبوة'], ['exact', 'اختر المنتج والعبوة']];
const create = (tag, text) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};

function labelControl(id, text, control) {
  const wrapper = create('div');
  const label = create('label', text);
  label.htmlFor = control.id = id;
  wrapper.append(label, control);
  return wrapper;
}

export function createCommercialPackagePicker({ db, auth, household, available, showPrices }) {
  const element = create('details');
  element.className = 'commercial-package-picker';
  const summary = create('summary', 'تفضيلات الماركة والعبوة');
  const status = create('p');
  status.setAttribute('role', 'status');
  const mode = create('select');
  for (const [value, text] of modes) {
    const option = create('option', text);
    option.value = value;
    mode.append(option);
  }
  const search = create('input');
  search.type = 'search';
  search.maxLength = 100;
  search.autocomplete = 'off';
  search.setAttribute('dir', 'auto');
  const choice = create('select');
  choice.setAttribute('dir', 'auto');
  const alternatives = create('input');
  alternatives.type = 'checkbox';
  const details = create('div');
  details.className = 'commercial-package-details';
  const price = create('button', 'أسعار الفواتير السابقة');
  price.type = 'button';
  price.className = 'secondary';
  const retry = create('button', 'إعادة تحميل العبوات');
  retry.type = 'button';
  retry.className = 'secondary';
  const modeField = labelControl('commercialMode', 'تفضيل الشراء', mode);
  const searchField = labelControl('commercialSearch', 'ابحث بالماركة أو العبوة أو الباركود', search);
  const choiceField = labelControl('commercialChoice', 'العبوة أو الماركة المسجّلة', choice);
  const alternativesField = labelControl('commercialAlternatives', 'أقبل البدائل', alternatives);
  element.append(summary, modeField, searchField, choiceField, alternativesField, details, status, price, retry);

  let product = null, owner = null, generation = 0, options = [], state = 'idle', selected = null, initial = null;
  const enabled = () => Boolean(owner && auth.currentUser?.uid === owner && available());
  function paint() {
    const advanced = mode.value !== 'any';
    searchField.hidden = choiceField.hidden = alternativesField.hidden = !advanced;
    details.replaceChildren();
    const matches = searchHouseholdPackages(options, search.value);
    const unique = new Map();
    for (const item of matches) {
      const key = mode.value === 'brand' ? item.brandId : mode.value === 'size' ? sizeIdentity(item) : item.id;
      if (!unique.has(key)) unique.set(key, item);
    }
    const prompt = create('option', matches.length ? 'اختر من السجل' : 'لا توجد نتائج مطابقة');
    prompt.value = '';
    choice.replaceChildren(prompt);
    for (const item of unique.values()) {
      const title = mode.value === 'brand' ? item.brand :
        mode.value === 'size' ? packageSizeLabel(item) : [item.brand, item.variant, packageSizeLabel(item), item.value].filter(Boolean).join(' · ');
      const option = create('option', title);
      option.value = item.id;
      choice.append(option);
    }
    const match = selected && [...unique.values()].find(item =>
      describesSamePreference(makePackagePreference(mode.value, selected), item));
    choice.value = match?.id ?? '';
    if (advanced && selected) {
      if (mode.value !== 'exact') {
        const caption = mode.value === 'brand' ? selected.brand : packageSizeLabel(selected);
        details.append(create('p', 'اختيارك: ' + caption));
      } else {
        details.append(create('p', [selected.nameAr, selected.brand, selected.variant, packageSizeLabel(selected)].filter(Boolean).join(' · ')));
        const barcode = create('bdi', selected.value);
        barcode.dir = 'ltr';
        const source = create('small', 'سجلّه أفراد الأسرة · الباركود: ');
        source.append(barcode);
        details.append(source);
      }
    }
    price.hidden = !showPrices || mode.value !== 'exact' || !selected;
    retry.hidden = state !== 'error';
  }
  async function discover() {
    if (state !== 'idle' && state !== 'error') return;
    if (!enabled() || !product) return;
    const token = generation;
    state = 'loading';
    retry.hidden = true;
    status.textContent = 'جارٍ تحميل العبوات المسجّلة…';
    try {
      const source = collection(db, household+'/barcodes');
      const snapshot = await getDocsFromServer(query(source, where('genericId', '==', product.key), limit(packagePageSize)));
      if (token !== generation || !enabled()) return;
      const byId = new Map(options.map(item => [item.id, item]));
      for (const entry of snapshot.docs) {
        const item = asHouseholdPackage(entry.id, entry.data(), product.key);
        if (item) byId.set(item.id, item);
      }
      const exactId = initial?.mode === 'exact' ? initial.packageId : null;
      if (typeof exactId === 'string' && /^(?:[0-9]{14}|c128-(?:[0-9a-f]{2}){1,48})$/.test(exactId) && !byId.has(exactId)) {
        const entry = await getDocFromServer(doc(source, exactId));
        if (token !== generation || !enabled()) return;
        const item = asHouseholdPackage(entry.id, entry.data(), product.key);
        if (item) byId.set(item.id, item);
      }
      options = [...byId.values()];
      if (initial && !selected) selected = options.find(item => describesSamePreference(initial, item)) ?? null;
      state = 'ready';
      status.textContent = snapshot.size === packagePageSize
        ? 'يعرض البحث أول ٢٥ عبوة مسجّلة لهذا الغرض.'
        : options.length ? 'خيارات من سجل الباركود الخاص بالأسرة.' : 'لا توجد عبوات مسجّلة. يمكنك الشراء دون تفضيل أو تسجيل باركود.';
    } catch {
      if (token !== generation || !enabled()) return;
      state = 'error';
      status.textContent = 'تعذر تحميل سجل العبوات. تحقّق من الاتصال وحاول مجدداً.';
    }
    paint();
  }
  element.addEventListener('toggle', () => { if (element.open) void discover(); });
  retry.addEventListener('click', () => void discover());
  mode.addEventListener('change', () => {
    search.value = '';
    selected = null;
    initial = null;
    alternatives.checked = mode.value !== 'exact';
    paint();
  });
  search.addEventListener('input', paint);
  choice.addEventListener('change', () => {
    selected = options.find(item => item.id === choice.value) ?? null;
    initial = null;
    paint();
  });
  price.addEventListener('click', () => {
    if (enabled() && selected && mode.value === 'exact') showPrices?.({ id: selected.id }, selected);
  });

  function clear() {
    generation++;
    choice.setCustomValidity('');
    product = owner = selected = initial = null;
    state = 'idle';
    options = [];
    status.textContent = search.value = '';
    alternatives.checked = true;
    mode.value = 'any';
    element.open = false;
    paint();
  }
  element.addEventListener('input', () => choice.setCustomValidity(''));
  function start(item, { mapping, preference } = {}) {
    clear();
    if (!item || typeof item.key !== 'string' || !identifier.test(item.key) || !available()) return;
    product = item;
    owner = auth.currentUser?.uid ?? null;
    if (!owner) return;
    if (mapping) {
      selected = asHouseholdPackage(mapping.id, mapping.data, item.key);
      if (selected) {
        options = [selected];
        preference = makePackagePreference('exact', selected, false);
      }
    }
    if (!modes.some(([name]) => name === preference?.mode) || preference.mode === 'any') return;
    initial = preference;
    mode.value = preference.mode;
    alternatives.checked = preference.acceptsAlternatives === true;
    element.open = true;
    paint();
  }
  function selection() {
    if (!enabled() || !product) return null;
    const preference = makePackagePreference(mode.value, selected, alternatives.checked);
    if (preference) return preference;
    choice.setCustomValidity('اختر عبوة أو ماركة مسجّلة، أو اختر أي ماركة.');
    choice.reportValidity();
    choice.setCustomValidity('');
    return null;
  }

  clear();
  return { element, start, clear, selection };
}
