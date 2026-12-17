import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { validateProductPhotos } from '../catalog/photos.mjs';
import { productPhotoPaths } from '../public/catalog-photo-index.js';
import { readVariants } from '../catalog/variants.mjs';
import { getIllustrationFiles } from '../catalog/media.mjs';
import { buildCatalog } from '../catalog/generate.mjs';
import { catalogImagePath, createCatalogThumbnail } from '../public/catalog-media.js';

const publicFolder = new URL('../public/', import.meta.url);
test('original media bytes, dimensions, source register and manifest agree', async () => {
  const manifest = JSON.parse(await readFile(new URL('catalog-media/manifest.json', publicFolder), 'utf8'));
  assert.equal(manifest.images.length, 14);
  assert.equal(manifest.commercialImages, 0);
  assert.equal(manifest.householdPrivateImages, 0);
  assert.deepEqual(manifest.images, getIllustrationFiles().map(asset => asset.metadata));
  const paths = new Set();
  for (const media of manifest.images) {
    assert.match(media.path, /^catalog-media\/[a-z]+-[a-f\d]{16}\.svg$/);
    assert.ok(!paths.has(media.path), media.path);
    paths.add(media.path);
    const contents = await readFile(new URL(media.path, publicFolder), 'utf8');
    assert.equal(createHash('sha256').update(contents).digest('hex'), media.sha256);
    assert.match(media.path, new RegExp(media.sha256.slice(0, 16) + '\\.svg$'));
    assert.equal(media.bytes, Buffer.byteLength(contents));
    assert.ok(media.bytes < 2500, media.path);
    assert.match(contents, new RegExp(`width="${media.width}" height="${media.height}"`));
    assert.doesNotMatch(contents, /<script|<foreignObject|\bhref\s*=|\bon[a-z]+\s*=/i);
    assert.equal(media.license, 'AGPL-3.0-only');
    assert.equal(media.sourceUrl, null);
    assert.equal(catalogImagePath(media.categoryId), './' + media.path);
  }
});

test('product coverage remains generic and the original 1,855 item IDs remain unique', async () => {
  const { categories, items } = await buildCatalog();
  assert.equal(categories.length, 23);
  assert.equal(items.length, 1855);
  assert.equal(new Set(items.map(item => item.key)).size, 1855);
  const known = new Set(categories.map(category => category.id));
  for (const { metadata } of getIllustrationFiles()) assert.ok(known.has(metadata.categoryId));
  for (const key of ['unmapped', '__proto__', 'constructor', 'https://example.invalid/x']) {
    assert.equal(catalogImagePath(key), null);
  }
});

test('images wait for a native lazy load and a failed image keeps its icon', () => {
  const previousDocument = globalThis.document;
  class TestNode {
    constructor(tag) { this.tag = tag; this.events = new Map(); this.attributes = new Map(); this.children = []; this.style = {}; }
    setAttribute(key, value) { this.attributes.set(key, value); }
    append(child) { this.children.push(child); child.parent = this; }
    addEventListener(name, fn) { this.events.set(name, fn); }
    remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  }
  globalThis.document = { createElement: tag => new TestNode(tag) };
  try {
    const icon = new TestNode('svg');
    const box = createCatalogThumbnail({ categoryId: 'dairy' }, icon);
    const image = box.children[1];
    assert.equal(image.loading, 'lazy');
    assert.equal(image.decoding, 'async');
    assert.equal(image.fetchPriority, 'low');
    assert.equal(image.style.visibility, 'hidden');
    assert.ok(!icon.attributes.has('hidden'));
    image.events.get('load')();
    assert.equal(image.style.visibility, 'visible');
    assert.ok(icon.attributes.has('hidden'));

    const actualIcon = new TestNode('svg');
    const actualBox = createCatalogThumbnail({ key:'milk', categoryId:'dairy' }, actualIcon);
    const actualImage = actualBox.children[1];
    assert.match(actualImage.src, /photo-milk-120-/);
    assert.match(actualImage.srcset, /photo-milk-240-/);
    actualImage.events.get('error')();
    const illustration = actualBox.children[1];
    assert.equal(illustration.src, catalogImagePath('dairy'));
    assert.ok(!actualIcon.attributes.has('hidden'));
    illustration.events.get('error')();
    assert.deepEqual(actualBox.children, [actualIcon]);

    const otherIcon = new TestNode('svg');
    const otherBox = createCatalogThumbnail({ categoryId: 'fruit' }, otherIcon);
    otherBox.children[1].events.get('error')();
    assert.deepEqual(otherBox.children, [otherIcon]);
    assert.ok(!otherIcon.attributes.has('hidden'));
    assert.equal(createCatalogThumbnail({ categoryId: 'unmapped' }, otherIcon), otherIcon);
    assert.equal(createCatalogThumbnail({ categoryId: 'unmapped' }), null);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('responsive photographs have verified rights, matching paths and real pixel sizes', async () => {
  const catalog=await buildCatalog();
  const {roots,variants}=await readVariants(catalog);
  const variantProducts=variants.filter(item=>item.shoppingKey===item.id).map(item=>({...item,key:item.shoppingKey}));
  const {photos}=await validateProductPhotos({...catalog,items:[...catalog.items,...roots,...variantProducts]});
  assert.equal(Object.keys(photos).length,36);
  assert.ok(photos.variant_onion_red && photos.variant_onion_white && photos.variant_onion_yellow && photos.variant_onion_pearl);
  assert.deepEqual(productPhotoPaths, Object.fromEntries(Object.entries(photos).map(
    ([key, asset]) => [key, asset.sizes.map(size => size.path)]
  )));
  for (const asset of Object.values(photos)) {
    for (const item of asset.sizes) {
      const payload = await readFile(new URL(item.path,publicFolder));
      assert.equal(payload.toString('ascii',12,16),'VP8 ');
      assert.equal(payload.readUInt16LE(26)&0x3fff,item.width);
      assert.equal(payload.readUInt16LE(28)&0x3fff,item.height);
    }
  }
});
