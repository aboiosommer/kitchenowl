import { readFile } from 'node:fs/promises';
import { barcodeKey } from '../public/barcode.js';

export async function loadVerifiedPackages(catalog) {
  const rows = JSON.parse(await readFile(new URL('./verified-packages.json', import.meta.url), 'utf8'));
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
    packages[gtin] = row;
  }
  return packages;
}
