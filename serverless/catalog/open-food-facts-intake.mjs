import { readFile, writeFile } from 'node:fs/promises';
import { barcodeKey } from '../public/barcode.js';

const fields = 'code,product_name,product_name_ar,product_name_en,brands,quantity,countries_tags';
const format = /^[0-9]{8}$|^[0-9]{12,14}$/;

export function normalizeOpenFoodFactsRecord(gtin, response) {
  if (response.status !== 1 || barcodeKey(String(response.product?.code))?.id !== gtin) return null;
  const {product_name: name, product_name_ar: nameAr, product_name_en: nameEn,
    brands, quantity, countries_tags: countries} = response.product;
  const keep = value => typeof value === 'string' ? value.trim().slice(0, 250) : '';
  return {
    gtin, source: 'Open Food Facts', status: 'unverified-source-lead',
    name: keep(name), nameAr: keep(nameAr), nameEn: keep(nameEn),
    brands: keep(brands), quantity: keep(quantity),
    kuwaitReported: Array.isArray(countries) && countries.includes('en:kuwait'),
    sourceUrl: 'https://world.openfoodfacts.org/product/' + response.product.code,
    dataLicense: 'https://opendatacommons.org/licenses/odbl/1-0/',
  };
}

async function main(inputFile, outputFile, fetchAllowed) {
  if (!inputFile || !outputFile || fetchAllowed !== '--fetch') {
    throw new Error('Usage: node catalog/open-food-facts-intake.mjs <public-gtins.json> <private-review-output.json> --fetch');
  }
  const gtins = JSON.parse(await readFile(inputFile, 'utf8'));
  if (!Array.isArray(gtins) || !gtins.length || gtins.length > 20 ||
      gtins.some(value => typeof value !== 'string' || !format.test(value) || !barcodeKey(value)) ||
      new Set(gtins.map(raw => barcodeKey(raw).id)).size !== gtins.length) {
    throw new Error('Expected one to twenty distinct public GTINs');
  }
  const results = [];
  for (const raw of gtins) {
    const {id} = barcodeKey(raw);
    const url = new URL('https://world.openfoodfacts.org/api/v2/product/' + raw + '.json');
    url.searchParams.set('fields', fields);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(7000), redirect: 'error',
      headers: {'User-Agent':'MANZIL/2.6 (https://github.com/aboiosommer/kitchenowl)'},
    });
    if (response.status === 404) {
      results.push({gtin:id, status:'not-found'});
      continue;
    }
    if (!response.ok) throw new Error('Open Food Facts request failed with HTTP ' + response.status);
    const record = normalizeOpenFoodFactsRecord(id, await response.json());
    results.push(record ?? {gtin:id, status:'identity-mismatch'});
  }
  await writeFile(outputFile, JSON.stringify(results, null, 2) + '\n', {flag:'wx'});
}

if (process.argv[1] && process.argv[1].replaceAll('\\','/').endsWith('/open-food-facts-intake.mjs')) {
  await main(...process.argv.slice(2));
}
