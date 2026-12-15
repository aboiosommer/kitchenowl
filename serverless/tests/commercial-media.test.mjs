import { createHash } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { buildCatalog } from '../catalog/generate.mjs';
import { buildCommercialMediaManifest, inspectWebp } from '../catalog/commercial-media.mjs';

// Synthetic 96 x 64 solid-color artwork generated for this test. It depicts no actual product.
const sample = Buffer.from('UklGRpAAAABXRUJQVlA4IIQAAADwBgCdASpgAEAAPm00lUekIyIhKV24AIANiWUA1bWhfleqW8aogGz/zAABo4kOymYiDfdorom6zwFSSAIO1CSwAP7kAKMITt7y9mjCl5y4iDm1Kj6VtmxqtH3HjwxlL8Gvnbu8fm91qJ+S3ShjswojlwIgzQ4en8FZmDbuKKPEXAAAAAA=', 'base64');
const dimensions = { width: 96, height: 64 };
const gtin = '00000000000017';
const syntheticSource = 'https://catalog.example.org/kuwait/package';
const rights = { holder: 'Fixture rights holder', license: 'written-permission', evidence: 'evidence:fixture-grant',
  publicHosting: true, repositoryRedistribution: true, thumbnailAdaptation: true };

function fixture(bytes = sample) {
  const identity = { gtin, brand: 'Fixture Brand', variant: '', netQuantity: 1, netUnit: 'l', packCount: 1,
    packageType: 'carton', market: 'KW' };
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {
    genericId: 'milk',
    product: { ...identity, nameAr: 'عبوة تجريبية', nameEn: 'Test package' },
    productEvidence: { ...identity, source: syntheticSource, kind: 'brand-owner' },
    photo: { package: { ...identity, netQuantity: 1000, netUnit: 'ml' },
      original: 'evidence:fixture-original', creator: 'Fixture photographer', rights: { ...rights } },
    packagingRights: { ...rights },
    reviewDate: '2026-01-01',
    thumbnail: { ...dimensions, file: `gtin-${gtin}-${sha256.slice(0, 16)}.webp`, bytes: bytes.length, sha256 },
  };
}
const localOptions = { readThumbnail: async () => sample, decodeThumbnail: async () => dimensions };

test('empty pilot requires no image I/O and the original 1,855 catalog IDs stay distinct', async () => {
  assert.deepEqual(await buildCommercialMediaManifest([]), { version: 1, market: 'KW', commercialImages: 0, images: [] });
  const { items } = await buildCatalog();
  assert.equal(items.length, 1855);
  assert.equal(new Set(items.map(item => item.key)).size, 1855);
});

test('publishes only matched and approved package and thumbnail fields', async () => {
  const record = fixture();
  const result = await buildCommercialMediaManifest([record], localOptions);
  assert.equal(result.commercialImages, 1);
  assert.equal(result.images[0].gtin, gtin);
  assert.equal(result.images[0].path, 'commercial-media/' + record.thumbnail.file);
  assert.equal(result.images[0].attribution, 'Fixture photographer');
  assert.equal(result.images[0].originalPhoto, undefined);
  assert.equal(result.images[0].rightsEvidence, undefined);
  assert.equal(result.images[0].photoLicense, 'written-permission');
});

test('rejects a broken catalog link, invalid GTIN and mismatched markets or packages', async () => {
  for (const [alter, message] of [
    [r => { r.genericId = 'unlisted-example'; }, /generic catalog ID/],
    [r => { r.product.gtin = '00000000000018'; }, /product identity/],
    [r => { r.productEvidence.market = 'AE'; }, /package evidence/],
    [r => { r.photo.package.market = 'AE'; }, /photograph provenance/],
    [r => { r.photo.package.packCount = 2; }, /photograph provenance/],
    [r => { r.photo.package.gtin = '00000000000024'; }, /photograph provenance/],
    [r => { r.productEvidence.packageType = 'bottle'; }, /package evidence/],
  ]) {
    const record = fixture();
    alter(record);
    await assert.rejects(buildCommercialMediaManifest([record], localOptions), message);
  }
});

test('rejects missing source, independent rights, or the intended reproduction permissions', async () => {
  for (const [alter, message] of [
    [r => { r.photo.original = 'javascript:example'; }, /photograph provenance/],
    [r => { r.photo.creator = ''; }, /photograph provenance/],
    [r => { r.photo.rights = null; }, /reuse rights/],
    [r => { r.packagingRights = null; }, /reuse rights/],
    [r => { r.packagingRights.evidence = ''; }, /reuse rights/],
    [r => { r.photo.rights.thumbnailAdaptation = false; }, /reuse rights/],
    [r => { r.packagingRights.repositoryRedistribution = false; }, /reuse rights/],
  ]) {
    const record = fixture();
    alter(record);
    await assert.rejects(buildCommercialMediaManifest([record], localOptions), message);
  }
});

test('rejects paths, changed bytes, mismatched dimensions, malformed WebP and duplicates', async () => {
  assert.deepEqual(inspectWebp(sample), dimensions);
  assert.equal(inspectWebp(Buffer.concat([sample, Buffer.alloc(2)])), null);
  assert.equal(inspectWebp(sample.subarray(0, -2)), null);
  const path = fixture();
  path.thumbnail.file = '../' + path.thumbnail.file;
  await assert.rejects(buildCommercialMediaManifest([path], localOptions), /content-addressed/);
  const altered = fixture();
  altered.thumbnail.width++;
  await assert.rejects(buildCommercialMediaManifest([altered], localOptions), /dimensions or hash/);
  const tampered = Buffer.from(sample);
  tampered[tampered.length - 2] ^= 1;
  await assert.rejects(buildCommercialMediaManifest([fixture()], { ...localOptions, readThumbnail: async () => tampered }), /dimensions or hash/);
  await assert.rejects(buildCommercialMediaManifest([fixture(), fixture()], localOptions), /Duplicate GTIN/);
});

test('real browser decodes static thumbnail and rejects a header with no pixel payload',
  { skip: !process.env.MANZIL_CHROME && !process.env.CI }, async () => {
    assert.equal((await buildCommercialMediaManifest([fixture()], { readThumbnail: async () => sample })).commercialImages, 1);
    const invalid = Buffer.from(sample.subarray(0, 30));
    invalid.writeUInt32LE(invalid.length - 8, 4);
    invalid.writeUInt32LE(10, 16);
    assert.deepEqual(inspectWebp(invalid), dimensions);
    await assert.rejects(buildCommercialMediaManifest([fixture(invalid)], { readThumbnail: async () => invalid }), /could not be decoded/);
  });
