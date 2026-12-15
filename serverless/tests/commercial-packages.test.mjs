import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { asHouseholdPackage, describesSamePreference, makePackagePreference, packageSizeLabel, searchHouseholdPackages } from '../public/commercial-packages.js';
import { barcodeKey } from '../public/barcode.js';

const base = {
  schema: 1, genericId: 'milk', nameAr: 'حليب كامل الدسم', nameEn: 'Full cream milk',
  brand: 'مثال', variant: 'كامل الدسم', format: 'GTIN', value: '4006381333931',
  netQuantity: 1, netUnit: 'لتر', packCount: 1, source: 'household-manual',
};
const first = asHouseholdPackage('04006381333931', base, 'milk');
const secondCode = barcodeKey('4006381333924').id;
const second = asHouseholdPackage(secondCode, { ...base, value: secondCode, netQuantity: 500, netUnit: 'مل', packCount: 2 }, 'milk');
const equivalent = asHouseholdPackage(secondCode, { ...base, value: secondCode, netQuantity: 1000, netUnit: 'مل', brand: 'نمونة' }, 'milk');

test('reads only manual mappings for the requested generic product with a matching canonical ID', () => {
  assert.equal(first.id, '04006381333931');
  assert.equal(second.id, secondCode);
  assert.notEqual(first.id, second.id);
  assert.equal(asHouseholdPackage(first.id, base, 'rice'), null);
  assert.equal(asHouseholdPackage(secondCode, base, 'milk'), null);
  assert.equal(asHouseholdPackage(first.id, { ...base, source: 'verified' }, 'milk'), null);
  assert.equal(asHouseholdPackage(first.id, { ...base, brand: '\u202esample' }, 'milk'), null);
  assert.equal(asHouseholdPackage(first.id, { ...base, packCount: 0 }, 'milk'), null);
  const code128 = barcodeKey('TEST-128', 'CODE_128');
  assert.equal(asHouseholdPackage(code128.id, { ...base, ...code128 }, 'milk').id, code128.id);
  const compressed = barcodeKey('04252614', 'UPC_E');
  assert.ok(compressed);
  assert.equal(asHouseholdPackage(compressed.id, { ...base, ...compressed }, 'milk').id, compressed.id);
});

test('searches Arabic, English, exact identifiers and package size while retaining distinct variants', () => {
  const packages = [first, second, equivalent];
  assert.deepEqual(searchHouseholdPackages(packages, 'مِثال ٥٠٠'), [second]);
  assert.deepEqual(searchHouseholdPackages(packages, 'full cream'), packages);
  assert.deepEqual(searchHouseholdPackages(packages, first.value), [first]);
  assert.deepEqual(searchHouseholdPackages(packages, '0000 absent'), []);
  assert.match(packageSizeLabel(second), /×/);
  assert.doesNotMatch(packageSizeLabel(first), /×/);
});

test('differentiates any brand, preferred brand, package size and exact package', () => {
  assert.deepEqual(makePackagePreference('any', null, false), { mode: 'any', acceptsAlternatives: true });
  assert.equal(makePackagePreference('exact', null), null);
  assert.equal(makePackagePreference('unsupported', first, true), null);
  const brand = makePackagePreference('brand', first, true);
  assert.equal(describesSamePreference(brand, second), true);
  assert.equal(describesSamePreference(brand, equivalent), false);
  const size = makePackagePreference('size', first, true);
  assert.equal(describesSamePreference(size, second), false, 'a two-pack is distinct');
  assert.equal(describesSamePreference(size, equivalent), true, '1000 mL and 1 L are equivalent');
  const exact = makePackagePreference('exact', first, false);
  assert.deepEqual(exact, { mode: 'exact', packageId: first.id, acceptsAlternatives: false });
  assert.equal(describesSamePreference(exact, equivalent), false);
  assert.equal(describesSamePreference(exact, first), true);
});
