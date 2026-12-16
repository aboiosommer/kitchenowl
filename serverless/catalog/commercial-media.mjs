import { createHash } from 'node:crypto';
import { lstat, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCatalog } from './generate.mjs';
import { gtin14, packageSize } from '../retail/matching.mjs';

const maxBytes = 25 * 1024;
const maxDimension = 640;
const rightsTypes = new Set(['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'CC-BY-SA-3.0', 'written-permission']);
const evidenceKinds = new Set(['brand-owner', 'physical-package']);
const text = (input, max = 128) => typeof input === 'string' && input === input.trim() &&
  input.length > 0 && input.length <= max && !/[\p{Cc}\p{Cs}\u202A-\u202E\u2066-\u2069]/u.test(input);
const normalized = value => value.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/gu, ' ');
const exact = (a, b) => text(a) && text(b) && normalized(a) === normalized(b);

function publicSource(value) {
  if (!text(value, 700)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password &&
      /\.[a-z][a-z0-9-]+$/i.test(url.hostname) && !/\.(local|localhost|internal|test|invalid)$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function evidenceReference(value) {
  return publicSource(value) || (typeof value === 'string' && /^evidence:[a-zA-Z0-9][a-zA-Z0-9_-]{2,100}$/.test(value));
}

function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value = new Date(date);
  return Number.isFinite(value.valueOf()) && value.toISOString().slice(0, 10) === date && value <= new Date();
}

function validRights(rights) {
  return rights && text(rights.holder) && rightsTypes.has(rights.license) && evidenceReference(rights.evidence) &&
    rights.publicHosting === true && rights.repositoryRedistribution === true && rights.thumbnailAdaptation === true;
}

function samePackage(first, second) {
  if (!second || second.market !== 'KW' || gtin14(second.gtin) !== first.gtin ||
    !exact(first.brand, second.brand) || !exact(first.packageType, second.packageType) ||
    !(first.variant === '' && second.variant === '' || exact(first.variant, second.variant))) return false;
  const a = packageSize(first), b = packageSize(second);
  return a && b && a.unit === b.unit && a.amount === b.amount && a.packCount === b.packCount;
}

function imageChunkSize(bytes, type, offset, length) {
  if (type === 'VP8L' && length >= 5 && bytes[offset] === 0x2f) {
    const dimensions = bytes.readUInt32LE(offset + 1);
    if (dimensions >>> 29) return null;
    return { width: (dimensions & 0x3fff) + 1, height: ((dimensions >>> 14) & 0x3fff) + 1 };
  }
  if (type === 'VP8 ' && length >= 10 && (bytes[offset] & 1) === 0 &&
    bytes.readUIntBE(offset + 3, 3) === 0x9d012a) {
    return { width: bytes.readUInt16LE(offset + 6) & 0x3fff, height: bytes.readUInt16LE(offset + 8) & 0x3fff };
  }
  return null;
}

const sameDimensions = (a, b) => a && b && a.width === b.width && a.height === b.height;
const acceptedChunks = new Set(['VP8 ', 'VP8L', 'VP8X,VP8 ', 'VP8X,VP8L', 'VP8X,ALPH,VP8 ']);

export function inspectWebp(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 20 || bytes.length > maxBytes ||
    bytes.toString('latin1', 0, 4) !== 'RIFF' || bytes.toString('latin1', 8, 12) !== 'WEBP' ||
    bytes.readUInt32LE(4) + 8 !== bytes.length) return null;
  const types = [];
  let canvas = null, frame = null;
  for (let offset = 12; offset < bytes.length;) {
    if (offset + 8 > bytes.length) return null;
    const type = bytes.toString('latin1', offset, offset + 4);
    const length = bytes.readUInt32LE(offset + 4), start = offset + 8, end = start + length;
    const next = end + (length % 2);
    if (next > bytes.length || (next !== end && bytes[end] !== 0)) return null;
    types.push(type);
    if (type === 'VP8X') {
      if (length !== 10 || (bytes[start] & ~0x10) !== 0 || bytes.readUIntBE(start + 1, 3) !== 0) return null;
      canvas = { width: bytes.readUIntLE(start + 4, 3) + 1, height: bytes.readUIntLE(start + 7, 3) + 1 };
    } else if (type === 'VP8 ' || type === 'VP8L') {
      frame = imageChunkSize(bytes, type, start, length);
    } else if (type !== 'ALPH' || length === 0) {
      return null;
    }
    offset = next;
  }
  if (!acceptedChunks.has(types.join(',')) || !frame || canvas && !sameDimensions(canvas, frame) ||
    frame.width < 64 || frame.width > maxDimension || frame.height < 64 || frame.height > maxDimension) return null;
  return frame;
}

function validateMetadata(record, genericIds) {
  const { genericId, product, productEvidence, photo, packagingRights, reviewDate, thumbnail } = record ?? {};
  if (!genericIds.has(genericId)) throw new Error('Unknown generic catalog ID');
  if (!product || !/^[0-9]{14}$/.test(product.gtin) || gtin14(product.gtin) !== product.gtin ||
    product.market !== 'KW' || !text(product.brand) || !text(product.nameAr) || !text(product.nameEn) ||
    !(product.variant === '' || text(product.variant)) || !text(product.packageType) || !packageSize(product) ||
    product.packCount > 100) throw new Error('Invalid exact Kuwait product identity');
  if (!productEvidence || !evidenceKinds.has(productEvidence.kind) || !evidenceReference(productEvidence.source) ||
    !samePackage(product, productEvidence)) throw new Error('Missing or mismatched exact Kuwait package evidence');
  if (!photo || !samePackage(product, photo.package) || !evidenceReference(photo.original) || !text(photo.creator)) {
    throw new Error('Missing or mismatched original photograph provenance');
  }
  if (!validRights(photo.rights) || !validRights(packagingRights)) throw new Error('Missing photo or packaging reuse rights');
  if (!validDate(reviewDate)) throw new Error('Invalid review date');
  if (!thumbnail || !/^[0-9a-f]{64}$/.test(thumbnail.sha256) || !Number.isSafeInteger(thumbnail.bytes) ||
    thumbnail.bytes < 20 || thumbnail.bytes > maxBytes || !Number.isInteger(thumbnail.width) || !Number.isInteger(thumbnail.height) ||
    thumbnail.file !== `gtin-${product.gtin}-${thumbnail.sha256.slice(0, 16)}.webp`) {
    throw new Error('Invalid content-addressed WebP thumbnail metadata');
  }
}

async function createWebpDecoder() {
  const { chromium } = await import('playwright');
  const executablePath = process.env.MANZIL_CHROME;
  const browser = await chromium.launch(executablePath ? { executablePath } : {});
  try {
    const page = await browser.newPage({ offline: true });
    return {
      decode: bytes => page.evaluate(async data => {
        const file = new Blob([new Uint8Array(data)], { type: 'image/webp' });
        const image = await createImageBitmap(file);
        const { width, height } = image;
        image.close();
        return { width, height };
      }, Array.from(bytes)),
      close: () => browser.close(),
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

export async function buildCommercialMediaManifest(records, { readThumbnail, decodeThumbnail } = {}) {
  if (!Array.isArray(records)) throw new Error('Expected an array of individually reviewed assets');
  const images = [], usedGtins = new Set(), usedHashes = new Set();
  if (!records.length) return { version: 1, market: 'KW', commercialImages: 0, images };
  if (typeof readThumbnail !== 'function') throw new Error('A local thumbnail reader is required');
  const { items } = await buildCatalog();
  const genericIds = new Set(items.map(item => item.key));
  let decoder = null;
  try {
    for (const [index, record] of records.entries()) {
      try {
        validateMetadata(record, genericIds);
        const { product, genericId, photo, packagingRights, reviewDate, thumbnail } = record;
        if (usedGtins.has(product.gtin) || usedHashes.has(thumbnail.sha256)) {
          throw new Error('Duplicate GTIN or thumbnail content');
        }
        const bytes = await readThumbnail(thumbnail.file);
        if (!sameDimensions(inspectWebp(bytes), thumbnail) || bytes.length !== thumbnail.bytes ||
          createHash('sha256').update(bytes).digest('hex') !== thumbnail.sha256) {
          throw new Error('WebP bytes, dimensions or hash do not match');
        }
        decoder ??= decodeThumbnail ? null : await createWebpDecoder();
        let decoded;
        try {
          decoded = await (decodeThumbnail ?? decoder.decode)(bytes);
        } catch {
          throw new Error('WebP thumbnail could not be decoded');
        }
        if (!sameDimensions(decoded, thumbnail)) throw new Error('Decoded thumbnail dimensions do not match');
        usedGtins.add(product.gtin);
        usedHashes.add(thumbnail.sha256);
        const { gtin, brand, nameAr, nameEn, variant, netQuantity, netUnit, packCount, packageType } = product;
        images.push({
          gtin, genericId, brand, nameAr, nameEn, variant, netQuantity, netUnit, packCount, packageType,
          path: 'commercial-media/' + thumbnail.file,
          bytes: thumbnail.bytes, width: thumbnail.width, height: thumbnail.height, sha256: thumbnail.sha256,
          attribution: photo.creator, photoLicense: photo.rights.license, packagingLicense: packagingRights.license,
          ...(publicSource(photo.original) ? { originalPhoto: photo.original } : {}),
          reviewDate,
        });
      } catch (error) {
        throw new Error(`Commercial image record ${index + 1}: ${error.message}`, { cause: error });
      }
    }
  } finally {
    await decoder?.close();
  }
  images.sort((a, b) => a.gtin.localeCompare(b.gtin));
  return { version: 1, market: 'KW', commercialImages: images.length, images };
}

async function boundedLocalRead(path, max) {
  const info = await lstat(path);
  if (!info.isFile() || info.size > max) throw new Error('Expected a bounded local file');
  const bytes = await readFile(path);
  if (bytes.length > max) throw new Error('Local file exceeds the size limit');
  return bytes;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv.length > 3) throw new Error('Usage: node catalog/commercial-media.mjs [local-intake.json]');
  const intake = process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : null;
  const records = intake ? JSON.parse(await boundedLocalRead(intake, 2 * 1024 * 1024)) : [];
  const manifest = await buildCommercialMediaManifest(records, {
    readThumbnail: name => boundedLocalRead(new URL(name, intake), maxBytes),
  });
  process.stdout.write(JSON.stringify(manifest, null, 2) + '\n');
}
