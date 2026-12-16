import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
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
