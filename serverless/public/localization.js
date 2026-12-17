import { english } from './ui-copy.js';

const keyPrefix = 'manzil:language:';
const languageCode = value => value === 'en' || value === 'ar' ? value : null;
let activeLanguage = 'ar';

export function readLanguage(storage, uid) {
  try { return languageCode(storage.getItem(keyPrefix + (uid ? 'user:' + uid : 'guest'))); }
  catch { return null; }
}

export function saveLanguage(storage, uid, language) {
  if (!languageCode(language)) return false;
  try {
    storage.setItem(keyPrefix + (uid ? 'user:' + uid : 'guest'), language);
    return true;
  } catch { return false; }
}

export const englishUi = () => activeLanguage === 'en';

export function tr(copy) {
  if (copy == null) return '';
  return englishUi() && Object.hasOwn(english, copy) ? english[copy] : copy;
}

export function localFormatter(Formatter, options) {
  const formats = {
    ar: new Formatter('ar-KW', options),
    en: new Formatter('en-KW', options),
  };
  return {format: value => formats[activeLanguage].format(value)};
}

export function unitLabel(unit, quantity = 1) {
  const label = tr(unit);
  if (!englishUi() || quantity === 1) return label;
  const plurals={piece:'pieces',pack:'packs',can:'cans',carton:'cartons',bundle:'bundles'};
  return Object.hasOwn(plurals,label) ? plurals[label] : label;
}

const unreadNumbers = localFormatter(Intl.NumberFormat);
const arabicPlural = new Intl.PluralRules('ar-KW');
export function unreadLabel(count, capped) {
  if (!count) return tr('الإشعارات');
  const amount = unreadNumbers.format(count) + (capped ? '+' : '');
  if (englishUi()) return 'Notifications, ' + amount + (count === 1 ? ' unread notification' : ' unread notifications');
  if (capped) return 'الإشعارات، ' + amount + ' إشعاراً غير مقروء';
  const form = arabicPlural.select(count);
  if (form === 'one') return 'الإشعارات، إشعار واحد غير مقروء';
  if (form === 'two') return 'الإشعارات، إشعاران غير مقروءين';
  return 'الإشعارات، ' + amount + (form === 'few' ? ' إشعارات غير مقروءة' : ' إشعاراً غير مقروء');
}

// Capture only text and attributes declared in the initial template. Runtime
// user content is rendered independently and never passed to this capture.
export function mountLocalization(document) {
  const texts = [];
  const walker = document.createTreeWalker(document.documentElement, 4);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const owner=node.parentElement;
    if (owner?.closest('script,style') || owner?.closest('[lang]')!==document.documentElement) continue;
    const copy = node.data.trim();
    if (!copy || !Object.hasOwn(english, copy)) continue;
    const padding = /^\s*/.exec(node.data)[0];
    const tail = /\s*$/.exec(node.data)[0];
    texts.push({node, copy, padding, tail});
  }
  const attributes = [];
  for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt]')) {
    for (const name of ['aria-label','placeholder','title','alt']) {
      const copy = el.getAttribute(name);
      if (copy && Object.hasOwn(english, copy)) attributes.push({el, name, copy});
    }
  }
  return language => {
    activeLanguage = languageCode(language) ?? 'ar';
    document.documentElement.lang = activeLanguage;
    document.documentElement.dir = englishUi() ? 'ltr' : 'rtl';
    for (const {node, copy, padding, tail} of texts) if (node.isConnected) node.data = padding + tr(copy) + tail;
    for (const {el, name, copy} of attributes) if (el.isConnected) el.setAttribute(name, tr(copy));
  };
}
