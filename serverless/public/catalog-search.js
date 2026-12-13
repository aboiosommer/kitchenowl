// Shared by the versioned catalog builder, browser and verification suite.
export function normalizeSearch(value) {
  return value.normalize('NFKD').toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/[ىی]/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}

const words = value => value.split(' ').filter(Boolean);
export function createCatalogIndex(items) {
  return items.map(item => {
    const arabic = normalizeSearch(item.nameAr);
    const english = normalizeSearch(item.nameEn);
    const alternateNames = new Set(Object.values(item.aliases ?? {}).flat().map(normalizeSearch));
    const field = [arabic,english,...alternateNames].join(' ');
    return {item,arabic,english,alternateNames,field,tokens:words(field)};
  });
}

export function searchCatalog(index, query, filter = () => true) {
  const normalized = normalizeSearch(query);
  const terms = words(normalized);
  if (!terms.length) return index.filter(entry=>filter(entry.item)).map(entry=>entry.item);
  const results = [];
  for (const entry of index) {
    if (!filter(entry.item)) continue;
    const {arabic,english,alternateNames,tokens,field} = entry;
    let score = 0;
    if (arabic === normalized || english === normalized) score = 100;
    else if (alternateNames.has(normalized)) score = 95;
    else if (arabic.startsWith(normalized) || english.startsWith(normalized)) score = 85;
    else if (terms.every(term=>tokens.some(token=>token.startsWith(term)))) score = 70;
    else if (terms.every(term=>field.includes(term))) score = 45;
    if (score) results.push({score,item:entry.item});
  }
  return results.sort((a,b)=>b.score-a.score).map(result=>result.item);
}

export function exactCatalogMatch(items, query) {
  const key = normalizeSearch(query);
  return items.find(item=>normalizeSearch(item.nameAr)===key || normalizeSearch(item.nameEn)===key ||
    Object.values(item.aliases ?? {}).some(aliases=>aliases.some(alias=>normalizeSearch(alias)===key)));
}
