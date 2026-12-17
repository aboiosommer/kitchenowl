import { readFile } from 'node:fs/promises';
import { barcodeKey } from '../public/barcode.js';

export async function loadVerifiedPackages(catalog) {
  const rows = JSON.parse(await readFile(new URL('./verified-packages.json', import.meta.url), 'utf8'));
  const photos = JSON.parse(await readFile(new URL('./kuwait-photos.json', import.meta.url), 'utf8'));
  const sources = retailerSources(photos, rows);
  const catalogIds = new Set(catalog.items.map(item => item.key));
  const packages = Object.create(null);
  for (const {gtin, evidence, ...row} of rows) {
    const accepted = barcodeKey(gtin)?.id === gtin && !packages[gtin] && row.market === 'KW' &&
      catalogIds.has(row.genericId) && /\p{Script=Arabic}/u.test(row.nameAr) &&
      /\p{Script=Latin}/u.test(row.nameEn) && row.brand && row.variantAr && row.variantEn &&
      Number.isFinite(row.netQuantity) && row.netQuantity >= 0.001 && row.netQuantity <= 100000 &&
      ['غرام', 'كغ', 'مل', 'لتر', 'حبة'].includes(row.netUnit) &&
      Number.isInteger(row.packCount) && row.packCount >= 1 && row.packCount <= 100 &&
      Array.isArray(evidence) && evidence.every(link => new URL(link).protocol === 'https:') &&
      new Set(evidence.map(link => new URL(link).hostname)).size >= 2;
    if (!accepted) throw new Error('Invalid or duplicate verified catalogue package: ' + gtin);
    if (sources.has(gtin)) row.retailerPhoto = sources.get(gtin);
    packages[gtin] = row;
  }
  return packages;
}

const stores = new Map([
  ['LuLu Kuwait', ['gcc.luluhypermarket.com', 'bf1af2.akinoncloudcdn.com']],
  ['eBaqala', ['ebaqala.com', 'ebaqala.com']]
]);

function approvedUrl(value, host) {
  const url = new URL(value);
  return url.origin === 'https://' + host && !url.username && !url.password;
}

// Only reviewed retailer links leave the build. Never substitute a generic SKU image.
export function retailerSources(photos, packages) {
  const result = new Map();
  for (const {store, page, image, gtin14, match} of photos) {
    const hosts = stores.get(store);
    if (!hosts || !approvedUrl(page, hosts[0]) || !approvedUrl(image, hosts[1]) ||
        (gtin14 !== null && barcodeKey(gtin14)?.id !== gtin14))
      throw new Error('Invalid Kuwait photo source');
    if (match !== 'manzil_package') continue;
    const item = packages.find(p => p.gtin === gtin14);
    if (!item?.evidence.includes(page) || result.has(gtin14))
      throw new Error('Missing or ambiguous package evidence: ' + gtin14);
    result.set(gtin14, {store, image});
  }
  return result;
}
