import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {reviewPartnerBatch} from '../catalog/review-partner-packages.mjs';

const catalog={items:[{key:'milk',categoryId:'dairy',subcategoryId:'dairy/milk-yogurt'}]};
const pack={
  id:'fixture_milk_250',genericId:'milk',gtin:'06271002107989',nameAr:'حليب',nameEn:'Milk',
  manufacturer:'Synthetic Manufacturer',brand:'Synthetic Brand',variantAr:'كامل الدسم',variantEn:'Full cream',
  netQuantity:250,netUnit:'مل',packCount:1,
  identityEvidence:[{url:'https://maker.example.test/pack',reviewedOn:'2026-12-18',exactPack:true},
    {url:'https://retailer.example.test/pack',reviewedOn:'2026-12-18',exactPack:true}],
  marketEvidence:{market:'KW',retailer:'Fixture Store',observedOn:'2026-12-18',url:'https://retailer.example.test/pack'},
};
const fakeImage=Buffer.from('synthetic review fingerprint');
const image={grantId:'test_grant',file:'approved.webp',author:'Test Author',sourceUrl:'https://maker.example.test/image',
  identityReviewed:true,visualReviewed:true,sha256:createHash('sha256').update(fakeImage).digest('hex')};
const grant={id:'test_grant',packId:pack.id,mayPublish:true,packArtCovered:true,
  terms:'https://maker.example.test/license',reviewedOn:'2026-12-18'};
const run=(packages,imageGrants=[])=>reviewPartnerBatch({batch:{packages,imageGrants},catalog,readImage:async()=>fakeImage});

test('package keeps the generic family, taxonomy and independent photo grant',async()=>{
  const result=await run([{...pack,image}],[grant]);
  assert.deepEqual(result.held,[]);
  assert.equal(result.ready[0].categoryId,'dairy');
  assert.equal(result.ready[0].subcategoryId,'dairy/milk-yogurt');
  assert.equal(result.ready[0].genericId,'milk');
  assert.equal((await run([pack])).ready.length,1);
});

test('exact product evidence alone cannot approve a commercial photo',async()=>{
  assert.deepEqual((await run([{...pack,image}])).held[0].issues,['image permission or review']);
  assert.deepEqual((await run([{...pack,image}], [ {...grant,packArtCovered:false} ])).held[0].issues,['image permission or review']);
  assert.deepEqual((await run([{...pack,image:{...image,sha256:'0'.repeat(64)}}],[grant])).held[0].issues,['image fingerprint']);
});

test('duplicate GTINs and price data outside integer Kuwaiti fils are rejected',async()=>{
  await assert.rejects(()=>run([pack,{...pack,id:'fixture_conflicting_pack'}]),/Duplicate/);
  assert.deepEqual((await run([{...pack,prices:[{currency:'KWD',fils:1.5,retailer:'Fixture',
    observedOn:'2026-12-18',url:'https://retailer.example.test/price'}]}])).held[0].issues,['price evidence']);
  assert.deepEqual((await run([{...pack,marketEvidence:{...pack.marketEvidence,observedOn:'2026-02-29'}}])).held[0].issues,['Kuwait observation']);
});
