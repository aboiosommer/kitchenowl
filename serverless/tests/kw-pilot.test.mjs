import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {mergeCatalogVariants} from '../public/catalog-variants.js';
import {attachPacks,photoControl} from '../public/kw-packs.js';
import {createCatalogIndex,searchCatalog} from '../public/catalog-search.js';
import {createQuickAddQueue} from '../public/quick-add-queue.js';

const read=async file=>JSON.parse(await readFile(new URL('../'+file,import.meta.url),'utf8'));
const packs=await read('catalog/kw-pilot.json');
const parents=(await read('public/catalog.json')).map(x=>({key:x.key,nameAr:x.name,nameEn:x.key,categoryId:x.category}));
const base=()=>mergeCatalogVariants(parents,{schema:1,roots:[],variants:[]});
const catalog=attachPacks(base(),packs);
const index=createCatalogIndex([...catalog.products.values()]);
test('50 distinct pack identities correspond to 8 real parents and original review records',async()=>{
  assert.equal(catalog.variantKeys.size,50);
  assert.equal(catalog.families.size,8);
  const leads=await read('catalog/kuwait-photos.json');
  for(const f of await readdir(new URL('../catalog/retail/',import.meta.url))){
    if(/^kw-\d+.json$/.test(f)) leads.push(...await read('catalog/retail/'+f));
  }
  const csp=(await read('firebase.json')).hosting.headers.flatMap(r=>r.headers).find(h=>h.key==='Content-Security-Policy').value;
  const allowed=csp.match(/img-src ([^;]+)/)[1].split(' ');
  for(const p of packs){
    assert.equal('kw_'+createHash('sha256').update(p.page).digest('hex').slice(0,16),p.id);
    assert.ok(leads.some(r=>r.page===p.page&&r.image===p.image&&r.nameEn===p.nameEn&&r.store===p.store));
    assert.ok(allowed.some(url=>url===p.image||(url.endsWith('/')&&p.image.startsWith(url))));
    assert.equal(catalog.products.get(p.id).defaultUnit,'عبوة');
    assert.ok(catalog.families.get(p.parentId).includes(p.id));
  }
});
test('Arabic and English searches distinguish the two Almarai sizes',()=>{
  for(const query of ['المراعي حليب','Almarai milk']){
    const found=searchCatalog(index,query).map(o=>o.nameAr);
    for(const size of [1,2])assert.ok(found.includes('حليب المراعي طازج كامل الدسم '+size+' لتر'));
  }
});
test('two pack sizes queue independently, double tap suppressed',async()=>{
  const sent=[];
  const q=createQuickAddQueue({submit:async entry=>{sent.push(entry);return 'added'},active:()=>true,online:()=>true,
    identifier:()=>String(sent.length),changed:()=>{}});
  try {
    for(const size of [1,1,2]){
      const item=[...catalog.products.values()].find(o=>o.nameAr==='حليب المراعي طازج كامل الدسم '+size+' لتر');
      q.add({id:item.key,product:{name:item.nameAr},selection:{quantity:1,unit:item.defaultUnit}});
    }
    assert.equal(sent.length,2);
    assert.notEqual(sent[0].id,sent[1].id);
    assert.notEqual(sent[0].product.name,sent[1].product.name);
  } finally {q.reset()}
});
test('malformed pack cannot partially replace variants',()=>{
  const initial=base();
  assert.throws(()=>attachPacks(initial,[packs[0],{...packs[1],image:'https://example.invalid/test.jpg'}]));
  assert.equal(initial.products.size,parents.length);
});
test('retailer image requires click and fails back to the store page',t=>{
  class Node {
    children=[];
    append(...children){this.children.push(...children)}
    get childElementCount(){return this.children.length}
    setAttribute(k,v){this[k]=v}
    remove(){this.removed=true}
  }
  globalThis.document={createElement:()=>new Node()};
  t.after(()=>delete globalThis.document);
  const p=catalog.products.get(packs[0].id);
  const [control,panel]=photoControl(p,false).children;
  assert.equal(panel.childElementCount,0);
  control.onclick();
  const [img,link]=panel.children;
  assert.equal(img.src,p.pack.image);
  assert.equal(img.referrerPolicy,'no-referrer');
  img.onerror();
  assert.equal(img.removed,true);
  assert.equal(link.href,p.pack.page);
  control.onclick();
  assert.equal(panel.hidden,true);
});
