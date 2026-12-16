import { createHash } from 'node:crypto';
import { matchVariant, packageSize, unitPriceFils } from './matching.mjs';

const keyed = value => typeof value === 'string' && /^[a-z0-9][a-z0-9_-]{0,95}$/.test(value);
const label = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 200;
const fils = value => Number.isSafeInteger(value) && value > 0 && value <= 999_999_999;
const millis = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) ? Date.parse(value) : NaN;
const conditions = ['none','member','minimum-quantity'];
const channels = ['online','store','delivery'];

function verifiedSource(row, registry) {
  const source = registry.get(row.sourceId);
  if (!source || source.retailerId !== row.retailerId || !label(source.reuseEvidence) ||
    !['authorized-feed','permitted-manual'].includes(source.method) || !Number.isSafeInteger(source.freshHours) ||
    !Number.isSafeInteger(source.staleHours) || source.freshHours < 1 || source.staleHours <= source.freshHours || source.staleHours > 720) return null;
  try {
    const url = new URL(row.sourceUrl);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      source.hosts.includes(url.hostname) && !url.hash) return source;
  } catch {}
  return null;
}

function promotionValid(promo, regular) {
  return promo == null || (fils(promo.priceFils) && promo.priceFils < regular &&
    millis(promo.validFrom) < millis(promo.validUntil) && conditions.includes(promo.condition) &&
    (promo.condition === 'minimum-quantity' ? Number.isInteger(promo.minPackages) && promo.minPackages > 1 : promo.minPackages == null));
}

export function validateSnapshot(input, registry, now = Date.now()) {
  if (input?.version !== 1 || !Array.isArray(input.variants) || !Array.isArray(input.offers) ||
    input.variants.length > 300 || input.offers.length > 6000 || !input.offers.length ||
    !Number.isFinite(millis(input.observedThrough)) || millis(input.observedThrough) > now) throw new Error('Invalid or empty pilot snapshot');
  const variants = new Map();
  for (const product of input.variants) {
    if (!keyed(product.id) || !keyed(product.genericId) || variants.has(product.id) || !label(product.nameAr) ||
      !label(product.nameEn) || !label(product.brand) || !label(product.variant) || !packageSize(product) ||
      matchVariant(product, product, true) !== 'verified-exact') throw new Error('Invalid commercial variant');
    variants.set(product.id, product);
  }
  const identities = new Set();
  for (const row of input.offers) {
    const product = variants.get(row.variantId);
    const source = verifiedSource(row, registry);
    const reviewed = label(row.matchReviewId) && source?.reviewedMatches instanceof Map &&
      source.reviewedMatches.get(JSON.stringify([row.variantId,row.retailerProductId])) === row.matchReviewId;
    const observed = millis(row.observedAt), verified = millis(row.verifiedAt);
    if (!product || !source || !keyed(row.retailerId) || !label(row.retailerProductId) ||
      !keyed(row.locationId) || !channels.includes(row.channel) || row.currency !== 'KWD' ||
      row.verification !== 'verified' || matchVariant(product,row.observedProduct,reviewed) !== 'verified-exact' ||
      !['available','unavailable','unknown'].includes(row.availability) || !fils(row.regularFils) ||
      !promotionValid(row.promotion,row.regularFils) || !(observed <= verified && verified <= now && observed <= millis(input.observedThrough)) ||
      verified - observed > source.freshHours * 3_600_000 || !unitPriceFils(row.regularFils,product)) throw new Error('Invalid or unverified offer');
    const key = JSON.stringify([row.variantId,row.retailerId,row.retailerProductId,row.channel,row.locationId]);
    if (identities.has(key)) throw new Error('Duplicate offer');
    identities.add(key);
  }
  return input;
}

export function currentPrice(offer, source, { now = Date.now(), packages = 1, member = false } = {}) {
  if (offer.availability !== 'available') return { state:'unavailable', fils:null };
  const age = now - Math.min(millis(offer.verifiedAt), millis(offer.observedAt));
  if (!Number.isFinite(age) || age < 0 || age > source.staleHours * 3_600_000) return { state:'outdated', fils:null };
  if (age > source.freshHours * 3_600_000) return { state:'last-known', fils:null };
  const promo = offer.promotion;
  const promoActive = promo && now >= millis(promo.validFrom) && now < millis(promo.validUntil) &&
    (promo.condition === 'none' || (promo.condition === 'member' && member) ||
     (promo.condition === 'minimum-quantity' && packages >= promo.minPackages));
  return { state:'recently-verified', fils:promoActive ? promo.priceFils : offer.regularFils };
}

export function compareExact(snapshot, registry, variantId, locationId, channel, options) {
  return snapshot.offers.filter(offer => offer.variantId === variantId && offer.locationId === locationId && offer.channel === channel)
    .map(offer => ({ offer, ...currentPrice(offer, registry.get(offer.sourceId), options) }))
    .sort((a, b) => (a.fils ?? Infinity) - (b.fils ?? Infinity) || a.offer.retailerId.localeCompare(b.offer.retailerId));
}

// A failed or identical collection produces no replacement. A caller may publish the
// returned artifact under its hash, then atomically point the public manifest to it.
export function prepareSnapshot(input, registry, published, now) {
  try {
    const snapshot = validateSnapshot(input, registry, now);
    const bytes = JSON.stringify(snapshot);
    const version = createHash('sha256').update(bytes).digest('hex');
    if (published?.version === version) return { state:'unchanged', artifact:published };
    if (published && millis(snapshot.observedThrough) <= millis(published.snapshot.observedThrough))
      return { state:'rejected', artifact:published };
    return { state:'ready', artifact:{ version, bytes, snapshot } };
  } catch {
    return { state:'rejected', artifact:published ?? null };
  }
}
