export function mergeCatalogVariants(items, registry) {
  if (registry.schema!==1 || !Array.isArray(registry.roots) || !Array.isArray(registry.variants)) {
    throw Error('Incompatible catalog variant format');
  }
  const products=new Map(items.map(item=>[item.key,item]));
  const variantKeys=new Set();
  const families=new Map();
  for (const root of registry.roots) {
    if (products.has(root.key)) throw Error('Duplicate catalog family');
    products.set(root.key,root);
  }
  for (const variant of registry.variants) {
    if (!products.has(variant.parentId)) throw Error('Missing catalog family');
    const key=variant.shoppingKey;
    const existing=products.get(key);
    const names=existing ?? {key,nameAr:variant.nameAr,nameEn:variant.nameEn,
      categoryId:variant.categoryId,subcategoryId:variant.subcategoryId,
      units:variant.units,defaultUnit:variant.defaultUnit};
    const aliases=Object.fromEntries(['ar','en'].map(language=>[
      language,[...new Set([...(names.aliases?.[language]??[]),...(variant.aliases?.[language]??[])])],
    ]));
    if (!existing) variantKeys.add(key);
    products.set(key,{...names,aliases});
    if (!families.has(variant.parentId)) families.set(variant.parentId,[]);
    families.get(variant.parentId).push(key);
  }
  return {products,families,variantKeys};
}
