import { readFile } from 'node:fs/promises';
import { normalizeSearch } from '../public/catalog-search.js';

const idPattern = /^[a-z][a-z0-9_]+$/;
const valuePattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const allowedFacets = new Set(['color','form','fat','processing','dietary','cut','variety','formula','use']);

export async function readVariants(catalog) {
  const manifest=JSON.parse(await readFile(new URL('./variants-v1.json',import.meta.url),'utf8'));
  return compileVariants(catalog,manifest);
}

// Variant descriptors are an additive index. A link keeps the existing shopping ID
// and can be searched through its parent without creating a duplicate product.
export function compileVariants(catalog, manifests) {
  const byId=new Map(catalog.items.map(item=>[item.key,item]));
  const existingArabic=new Set(catalog.items.map(item=>normalizeSearch(item.nameAr)));
  const existingEnglish=new Set(catalog.items.map(item=>normalizeSearch(item.nameEn)));
  const variantIds=new Set();
  const linkedIds=new Set();
  const result=manifests.map(entry=>{
    const parent=byId.get(entry.parent);
    if (!parent || !idPattern.test(entry.id) || !entry.id.startsWith('variant_') || byId.has(entry.id) || variantIds.has(entry.id)) {
      throw new Error('Invalid or duplicate variant ID: '+entry.id);
    }
    variantIds.add(entry.id);
    const fields=Object.entries(entry.facets??{});
    if (!fields.length || fields.some(([key,value])=>!allowedFacets.has(key)||typeof value!=='string'||!valuePattern.test(value))) {
      throw new Error('Invalid variant facets: '+entry.id);
    }
    const linked=entry.existingId ? byId.get(entry.existingId) : null;
    if (entry.existingId && (!linked || linked.key===parent.key || linked.categoryId!==parent.categoryId || linkedIds.has(linked.key))) {
      throw new Error('Invalid or duplicate linked product: '+entry.existingId);
    }
    if (linked) linkedIds.add(linked.key);
    const nameAr=linked?.nameAr ?? entry.nameAr;
    const nameEn=linked?.nameEn ?? entry.nameEn;
    if (!linked) {
      if (typeof nameAr!=='string'||typeof nameEn!=='string'||!nameAr.trim()||!nameEn.trim() ||
          existingArabic.has(normalizeSearch(nameAr))||existingEnglish.has(normalizeSearch(nameEn))) {
        throw new Error('Missing names or duplicate catalog identity: '+entry.id);
      }
      existingArabic.add(normalizeSearch(nameAr));
      existingEnglish.add(normalizeSearch(nameEn));
    }
    const aliases=Object.fromEntries(['ar','en'].map(lang=>{
      const extra=entry.aliases?.[lang]??[];
      if (!Array.isArray(extra)||extra.some(name=>typeof name!=='string'||!name.trim()||name.length>120)) {
        throw new Error('Invalid variant search aliases: '+entry.id);
      }
      return [lang,[...new Set([...(linked?.aliases?.[lang]??[]),...extra])]];
    }));
    return {id:entry.id,parentId:parent.key,shoppingKey:linked?.key??entry.id,
      categoryId:linked?.categoryId??parent.categoryId,subcategoryId:linked?.subcategoryId??parent.subcategoryId,
      nameAr,nameEn,aliases,units:linked?.units??parent.units,defaultUnit:linked?.defaultUnit??parent.defaultUnit,
      facets:Object.fromEntries(fields.sort(([left],[right])=>left.localeCompare(right)))};
  });
  const byParent=Object.groupBy(result,entry=>entry.parentId);
  return {schema:1,variants:result,byParent};
}
