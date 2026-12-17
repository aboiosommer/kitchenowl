import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { buildCatalog } from '../catalog/generate.mjs';
import { createCatalogIndex, exactCatalogMatch, normalizeSearch, searchCatalog } from '../public/catalog-search.js';

const catalog = await buildCatalog();
const legacy = JSON.parse(await readFile(new URL('../public/catalog.json', import.meta.url),'utf8'));
const index = createCatalogIndex(catalog.items);

test('reference coverage, taxonomy, units, and backward compatibility', () => {
  assert.ok(catalog.items.length >= 1500);
  assert.equal(catalog.categories.length,23);
  assert.match(catalog.version,/^\d+\.\d+\.\d+$/);
  const categories = new Map(catalog.categories.map(category=>[category.id,category]));
  const groups=catalog.categories.flatMap(category=>category.subcategories);
  assert.equal(groups.length,79);
  for(const group of groups){
    assert.match(group.nameAr,/\p{Script=Arabic}/u,group.id);
    assert.match(group.nameEn,/[a-z]/i,group.id);
    assert.doesNotMatch(group.nameEn,/\p{Script=Arabic}/u,group.id);
  }
  const byId = new Map(catalog.items.map(item=>[item.key,item]));
  assert.equal(byId.size,catalog.items.length,'Duplicate product keys');
  for(const original of legacy) {
    const saved = byId.get(original.key);
    assert.deepEqual(saved?.legacy,{name:original.name,category:original.category},original.key);
  }
  for(const item of catalog.items) {
    assert.match(item.nameAr,/\p{Script=Arabic}/u,item.key);
    assert.match(item.nameEn,/[a-z]/i,item.key);
    const category = categories.get(item.categoryId);
    const subgroup = category?.subcategories.find(group=>group.id===item.subcategoryId);
    assert.ok(category?.icon && (item.units ?? subgroup?.units)?.includes(item.defaultUnit),item.key);
  }
  const bytes = Buffer.from(JSON.stringify(catalog));
  assert.ok(gzipSync(bytes).length < 150_000,'Compressed catalog budget');
});

test('canonical names and aliases have no cross-product exact collisions', () => {
  const tokens = new Map();
  for(const item of catalog.items) {
    for(const label of [item.nameAr,item.nameEn,...Object.values(item.aliases ?? {}).flat()]) {
      const token = normalizeSearch(label);
      const owner = tokens.get(token);
      assert.ok(!owner || owner===item.key, 'Collision: '+label+' '+owner+' vs '+item.key);
      tokens.set(token,item.key);
    }
  }
  for(const [key,queries] of Object.entries({
    tomatoes:['طَمَاطِم','بندورة','Tomato'], potatoes:['بطاطس','بطاط','potato'],
    cauliflower:['قرنبيط','زهرة','CAULIFLOWER'], watermelon:['رقي','حبحب','Watermelon'],
    beetroot:['شمندر','بنجر','beetroot'], manzil_tissues:['مناديل','محارم','كلينكس','Tissues'],
  })) {
    for(const query of queries) {
      assert.equal(searchCatalog(index,query)[0]?.key,key,query);
      assert.equal(exactCatalogMatch(catalog.items,query)?.key,key,query);
    }
  }
  assert.equal(searchCatalog(index,'كويا خيار غير موجود 123').length,0);
  assert.ok(searchCatalog(index,'بذو الكز').some(item=>item.key==='m3_coriander_seeds'));
});

test('instant search latency over representative Arabic and English queries', () => {
  const samples=[];
  const queries=['بندورة','fruit','دقيق','garlic','ماء','أرز','سمك','مرطب','laundry','طحين','حفاظات','طماطم','minced beef','خبز','أكياس','شع'];
  for(let i=0;i<240;i++) {
    const start=performance.now();
    searchCatalog(index,queries[i%queries.length]);
    if(i>=16) samples.push(performance.now()-start);
  }
  samples.sort((a,b)=>a-b);
  const p50=samples[Math.floor(samples.length*.5)];
  const p95=samples[Math.floor(samples.length*.95)];
  const compressed=gzipSync(JSON.stringify(catalog)).length;
  console.log('Catalog: '+catalog.items.length+' products; '+catalog.categories.length+' categories; '+catalog.categories.reduce((sum,group)=>sum+group.subcategories.length,0)+' subcategories; '+compressed+' gzip bytes; p50 '+p50.toFixed(2)+' ms; p95 '+p95.toFixed(2)+' ms.');
  assert.ok(p95 < 30, 'p95 search exceeds development benchmark');
});
