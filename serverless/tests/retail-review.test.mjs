import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {barcodeKey} from '../public/barcode.js';
const dir = new URL('../catalog/retail/',import.meta.url);
const hosts = new Map([
 ['City Hypermarket',['www.cityhyper.com','ed0f1e.cdn.akinoncloud.com']],
 ['Salwa Co-op',['salwacoop.app','api.salwacoop.app']],
 ['LuLu Kuwait',['gcc.luluhypermarket.com','bf1af2.akinoncloudcdn.com']]
]);

test('Kuwait retail review stays separate from approved package links',async()=>{
 const original=JSON.parse(await readFile(new URL('../kuwait-photos.json',dir)));
 const rows=[];
 for (const file of (await readdir(dir)).filter(f=>/^kw-\d+\.json$/.test(f)))
   rows.push(...JSON.parse(await readFile(new URL(file,dir))));
 const all=original.concat(rows);
 assert.equal(all.length,500);
 for (const key of ['page','image','nameEn'])
   assert.equal(new Set(all.map(o=>o[key].toLowerCase())).size,all.length);
 for(const o of rows){
   const [shop,cdn]=hosts.get(o.store);
   assert.equal(new URL(o.page).origin,'https://'+shop);
   assert.equal(new URL(o.image).origin,'https://'+cdn);
   assert.equal(o.publish,false);
   assert.equal(o.reuse,'unconfirmed');
   assert.equal(o.match,o.gtin14?'retailer_only':'unverified');
   if(o.gtin14){
     assert.equal(barcodeKey(o.gtin14)?.id,o.gtin14);
     assert.ok(o.page.endsWith(o.itemCode)&&o.image.includes(o.itemCode));
   }
 }
});
