const normalized = value => typeof value === 'string'
  ? value.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ') : '';
const units = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], each: ['each', 1] };

export function gtin14(raw) {
  if (typeof raw !== 'string' || !/^(?:\d{8}|\d{12,14})$/.test(raw) || /^0+$/.test(raw)) return null;
  const digits = raw.padStart(14, '0');
  const sum = [...digits.slice(0, -1)].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - sum % 10) % 10 === Number(digits.at(-1)) ? digits : null;
}

export function packageSize(product) {
  const unit = product && Object.hasOwn(units, product.netUnit) ? units[product.netUnit] : null;
  if (!unit || !Number.isInteger(product.packCount) || product.packCount < 1 || product.packCount > 1000) return null;
  if (typeof product.netQuantity !== 'number' || !/^\d{1,10}(?:\.\d{1,3})?$/.test(String(product.netQuantity))) return null;
  const [whole, fraction = ''] = String(product.netQuantity).split('.');
  const numerator = BigInt(whole + fraction) * BigInt(unit[1]);
  const denominator = 10n ** BigInt(fraction.length);
  const amount = Number(numerator / denominator);
  if (numerator % denominator !== 0n || amount < 1 || amount > 1_000_000_000) return null;
  return { unit: unit[0], amount, packCount: product.packCount };
}

function attributes(product) {
  if (!product.attributes || typeof product.attributes !== 'object' || Array.isArray(product.attributes)) return null;
  if (Object.values(product.attributes).some(value => !normalized(value))) return null;
  return JSON.stringify(Object.entries(product.attributes).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => [key, normalized(value)]));
}

export function matchVariant(canonical, observation, reviewed = false) {
  const first = packageSize(canonical), second = packageSize(observation);
  const name = normalized(canonical.variant);
  const brand = normalized(canonical.brand);
  const genericId = normalized(canonical.genericId);
  const material = attributes(canonical);
  if (!first || !second || !name || !brand || !genericId || !material ||
    name !== normalized(observation.variant) || brand !== normalized(observation.brand) ||
    genericId !== normalized(observation.genericId) || material !== attributes(observation) ||
    first.unit !== second.unit || first.amount !== second.amount || first.packCount !== second.packCount ||
    canonical.isBundle !== false || observation.isBundle !== false) return 'unmatched';
  const expectedBarcode = canonical.gtin ? gtin14(canonical.gtin) : null;
  const barcode = observation.gtin ? gtin14(observation.gtin) : null;
  if ((canonical.gtin && !expectedBarcode) || (observation.gtin && !barcode) ||
    (expectedBarcode && barcode && expectedBarcode !== barcode)) return 'unmatched';
  const expectedMpn = normalized(canonical.manufacturerProductId);
  const mpn = normalized(observation.manufacturerProductId);
  if (expectedMpn && mpn && expectedMpn !== mpn) return 'unmatched';
  const manufacturer = normalized(canonical.manufacturer);
  const sameManufacturerId = manufacturer && normalized(observation.manufacturer) === manufacturer && expectedMpn && expectedMpn === mpn;
  return ((barcode && barcode === expectedBarcode) || sameManufacturerId || reviewed) ? 'verified-exact' : 'candidate';
}

export function unitPriceFils(priceFils, product) {
  const size = packageSize(product);
  if (!size || !Number.isSafeInteger(priceFils) || priceFils < 0) return null;
  const numerator = BigInt(priceFils) * (size.unit === 'each' ? 1n : 1000n);
  const denominator = BigInt(size.amount) * BigInt(size.packCount);
  const rounded = Number((numerator + denominator / 2n) / denominator);
  return Number.isSafeInteger(rounded) ? { fils: rounded, unit: ({g:'kg',ml:'l',each:'each'})[size.unit] } : null;
}
