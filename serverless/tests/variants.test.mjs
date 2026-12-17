import { createCatalogIndex, searchCatalog } from '../public/catalog-search.js';
import { mergeCatalogVariants } from '../public/catalog-variants.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCatalog } from '../catalog/generate.mjs';
import { compileVariants, readVariants } from '../catalog/variants.mjs';

test('variants preserve all legacy IDs and reuse linked shopping keys', async()=>{
  const catalog=await buildCatalog();
  const snapshot=structuredClone(catalog);
  const compiled=await readVariants(catalog);
  assert.equal(catalog.items.length,1855);
  assert.deepEqual(catalog,snapshot);
  assert.equal(compiled.variants.length,86);
  assert.equal(Object.keys(compiled.byParent).length,22);
  assert.equal(compiled.byParent.onion.length,6);
  assert.equal(compiled.byParent.milk.length,6);
  assert.equal(compiled.roots[0].key,'generic_bell_pepper');
  assert.equal(compiled.byParent.generic_bell_pepper.length,4);
  assert.equal(compiled.byParent.tomatoes.find(entry=>entry.facets.variety==='cherry').shoppingKey,'m3_cherry_tomato');
  const search=createCatalogIndex(compiled.variants);
  assert.equal(searchCatalog(search,'purple onion')[0].id,'variant_onion_red');
  assert.equal(searchCatalog(search,'حليب منزوع الدسم')[0].id,'variant_milk_skimmed');
  assert.equal(compiled.byParent.onion.find(entry=>entry.facets.form==='spring').shoppingKey,'m3_spring_onions');
  assert.equal(compiled.byParent.milk.find(entry=>entry.facets.dietary==='lactose-free').shoppingKey,'m3_lactose_free_milk');
});

test('variant intake rejects duplicate identities and foreign category links',async()=>{
  const catalog=await buildCatalog();
  assert.throws(()=>compileVariants(catalog,[{
    id:'variant_onion_duplicate',parent:'onion',facets:{color:'yellow'},nameAr:'بصل',nameEn:'Onion',
  }]),/duplicate catalog identity/);
  assert.throws(()=>compileVariants(catalog,[{
    id:'variant_onion_foreign',parent:'onion',facets:{form:'fresh'},existingId:'milk',
  }]),/Invalid or duplicate linked product/);
});


test('the optional UI catalog keeps linked IDs and indexes both languages',async()=>{
  const catalog=await buildCatalog();
  const snapshot=structuredClone(catalog);
  const registry=await readVariants(catalog);
  const merged=mergeCatalogVariants(catalog.items,registry);
  assert.equal(merged.families.get('onion').length,6);
  assert.ok(merged.families.get('onion').includes('m3_spring_onions'));
  assert.ok(merged.variantKeys.has('variant_onion_yellow'));
  assert.ok(!merged.variantKeys.has('m3_spring_onions'));
  const index=createCatalogIndex([...merged.products.values()]);
  assert.equal(searchCatalog(index,'purple onion')[0].key,'variant_onion_red');
  assert.equal(searchCatalog(index,'خبز عربي')[0].key,'pita_bread');
  assert.deepEqual(catalog,snapshot);
});
