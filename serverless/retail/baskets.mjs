import { currentPrice } from './snapshots.mjs';
import { packageSize } from './matching.mjs';

const validFils = value => Number.isSafeInteger(value) && value >= 0 && value <= 999_999_999;
const validCount = value => Number.isSafeInteger(value) && value > 0 && value <= 1000;

// A policy represents one fulfillment location. Fees include mandatory charges;
// minimum order excludes fees. Unknown charges cannot form a comparable basket.
export function compareBaskets({ lines, policies, snapshot, registry, now = Date.now(), maxStores = 3, alternativeMode = false }) {
  if (![1,2,3].includes(maxStores) || !lines.length || lines.length > 25 || policies.length > 12 ||
    new Set(lines.map(line => line.id)).size !== lines.length ||
    new Set(policies.map(policy => policy.id)).size !== policies.length) throw new RangeError('Invalid basket limits');
  const variants = new Map(snapshot.variants.map(variant => [variant.id, variant]));
  const entries = policies.map(policy => ({
    policy,
    options: lines.map(line => {
      if (!validCount(line.packages)) throw new RangeError('Invalid package count');
      const requested = variants.get(line.variantId);
      if (!requested) return null;
      const allowed = new Set([line.variantId, ...(alternativeMode ? line.approvedAlternativeIds ?? [] : [])]);
      const original = packageSize(requested);
      let best = null;
      for (const offer of snapshot.offers) {
        if (!allowed.has(offer.variantId) || offer.channel !== policy.channel ||
          offer.retailerId !== policy.retailerId || offer.locationId !== policy.locationId) continue;
        const candidate = variants.get(offer.variantId);
        const size = candidate && packageSize(candidate);
        if (!size || size.unit !== original.unit || candidate.genericId !== requested.genericId) continue;
        const requiredUnits = original.amount * original.packCount * line.packages;
        const packages = Math.ceil(requiredUnits / (size.amount * size.packCount));
        if (!validCount(packages)) continue;
        const { fils } = currentPrice(offer,registry.get(offer.sourceId),{ now,packages,member:policy.member === true });
        if (fils === null) continue;
        const option = { lineId:line.id, variantId:offer.variantId, packages, subtotalFils:fils * packages, sourceUrl:offer.sourceUrl };
        if (!best || option.subtotalFils < best.subtotalFils) best = option;
      }
      return best;
    }),
  }));
  const complete = [];
  const incomplete = [];
  for (const { policy, options } of entries) {
    const matched = options.filter(Boolean);
    const missing = lines.filter((_, index) => !options[index]).map(line => line.id);
    const subtotalFils = matched.reduce((sum, option) => sum + option.subtotalFils, 0);
    const knownPolicy = validFils(policy.feeFils) && validFils(policy.minimumFils) &&
      (policy.travelFils == null || validFils(policy.travelFils));
    if (missing.length || !knownPolicy || subtotalFils < policy.minimumFils) {
      incomplete.push({ policyId:policy.id, matched, missing, subtotalFils, coverage:[matched.length,lines.length],
        reason:missing.length ? 'missing-offers' : !knownPolicy ? 'unknown-charges' : 'below-minimum' });
    } else {
      const totalFils = subtotalFils + policy.feeFils + (policy.travelFils ?? 0);
      complete.push({ allocations:[{ policyId:policy.id, items:matched }], subtotalFils, totalFils });
    }
  }
  let visits = 0;
  let truncated = false;
  const bestByStoreCount = new Map();
  const eligible = entries.filter(({policy}) => validFils(policy.feeFils) && validFils(policy.minimumFils) &&
    (policy.travelFils == null || validFils(policy.travelFils)));
  const choices = lines.map((_, index) => eligible.flatMap(({ policy, options }) => options[index] ? [[policy,options[index]]] : []));
  const groups = new Map();
  function allocate(index, running) {
    if (++visits > 100000) { truncated = true; return; }
    if (index === lines.length) {
      if (groups.size < 2 || [...groups.values()].some(group => group.subtotal < group.policy.minimumFils)) return;
      const totalFils = running + [...groups.values()].reduce((sum, {policy}) => sum + policy.feeFils + (policy.travelFils ?? 0), 0);
      if (totalFils >= (bestByStoreCount.get(groups.size)?.totalFils ?? Infinity)) return;
      bestByStoreCount.set(groups.size,{ totalFils, subtotalFils:running,
        allocations:[...groups.values()].map(({policy,items}) => ({policyId:policy.id,items:[...items]})) });
      return;
    }
    for (const [policy, option] of choices[index]) {
      const existing = groups.get(policy.id);
      if (!existing && groups.size >= maxStores) continue;
      const group = existing ?? { policy, subtotal:0, items:[] };
      groups.set(policy.id,group);
      group.items.push(option);
      group.subtotal += option.subtotalFils;
      allocate(index+1,running+option.subtotalFils);
      group.items.pop();
      group.subtotal -= option.subtotalFils;
      if (!existing) groups.delete(policy.id);
      if (truncated) return;
    }
  }
  if (maxStores > 1 && choices.every(options => options.length)) allocate(0,0);
  const perItem = choices.map(options => options.reduce((best, [,option]) =>
    !best || option.subtotalFils < best.subtotalFils ? option : best,null));
  const single = complete.sort((a,b) => a.totalFils-b.totalFils);
  if (!truncated) complete.push(...bestByStoreCount.values());
  complete.sort((a,b) => a.totalFils-b.totalFils);
  const baseline = single.find(result => result.allocations.length===1)?.totalFils;
  return { complete, incomplete, perItem, splitSearchComplete:!truncated, alternativeMode,
    savingsFils:baseline == null || !complete.length || truncated ? null : baseline-complete[0].totalFils };
}
