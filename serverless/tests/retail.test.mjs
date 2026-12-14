import test from 'node:test';
import assert from 'node:assert/strict';
import { gtin14, matchVariant, unitPriceFils } from '../retail/matching.mjs';
import { compareExact, currentPrice, prepareSnapshot, validateSnapshot } from '../retail/snapshots.mjs';
import { compareBaskets } from '../retail/baskets.mjs';

const product = {id:'sample',genericId:'generic', nameAr:'اختبار',nameEn:'Test Fixture',
  brand:'QA',variant:'Full Cream',netQuantity:1,netUnit:'l',packCount:1,attributes:{fat:'3%'},isBundle:false,gtin:'4006381333931'};
const second = {...product,id:'other',genericId:'another',gtin:undefined};
const time = Date.parse('2026-11-01T12:00:00Z');
const observedAt = '2026-11-01T11:00:00Z';
const source = id => ({retailerId:id,reuseEvidence:'Synthetic test fixture',method:'authorized-feed',
  hosts:[id+'.example.test'],freshHours:24,staleHours:72,reviewedMatches:new Map([['["other","other"]','fixture']])});
const registry = new Map([['a-feed',source('a')],['b-feed',source('b')],['c-feed',source('c')]]);
function offer(id, variant = product, regularFils = 100) {
  return {variantId:variant.id, observedProduct:variant, matchReviewId:'fixture', retailerId:id, retailerProductId:variant.id,
    sourceId:id+'-feed',locationId:'zone',channel:'delivery',currency:'KWD',verification:'verified',availability:'available',
    regularFils,sourceUrl:'https://'+id+'.example.test/item',observedAt,verifiedAt:observedAt};
}
const snapshot = (...offers) => ({version:1,variants:[product,second],offers,observedThrough:observedAt});

test('validate GTIN, exact packaging, brand and formulation',()=>{
  assert.equal(gtin14('4006381333931'),'04006381333931');
  assert.equal(gtin14('4006381333932'),null);
  assert.deepEqual(unitPriceFils(1001,{...product,netQuantity:1.001}),{unit:'l',fils:1000});
  assert.equal(matchVariant(product,{...product,netQuantity:1000,netUnit:'ml'}),'verified-exact');
  for(const patch of [{brand:'Other'},{netQuantity:2},{packCount:2},{isBundle:true},{attributes:{fat:'1%'}}])
    assert.equal(matchVariant(product,{...product,...patch}),'unmatched');
  assert.equal(matchVariant(second,second),'candidate');
  assert.equal(matchVariant(second,second,true),'verified-exact');
  assert.deepEqual(unitPriceFils(1001,{...product,netQuantity:3}),{unit:'l',fils:334});
});

test('validate sources, ordering, promotions, inactive products and failed collection recovery',()=>{
  const first=offer('a',product,301), cheap=offer('b',product,300), unavailable={...offer('c'),availability:'unavailable'};
  const input=snapshot(first,cheap,unavailable);
  assert.equal(validateSnapshot(input,registry,time),input);
  assert.deepEqual(compareExact(input,registry,'sample','zone','delivery',{now:time}).map(row=>row.fils),[300,301,null]);
  assert.equal(compareExact(input,registry,'absent','zone','delivery',{now:time}).length,0);
  const promotion={priceFils:150,validFrom:'2026-11-01T11:00:00Z',validUntil:'2026-11-01T13:00:00Z',
    condition:'minimum-quantity',minPackages:2};
  assert.equal(currentPrice({...cheap,promotion},source('b'),{now:time,packages:2}).fils,150);
  assert.equal(currentPrice({...cheap,promotion},source('b'),{now:time,packages:1}).fils,300);
  assert.equal(currentPrice({...cheap,promotion},source('b'),{now:time+3600000,packages:2}).fils,300);
  assert.equal(currentPrice(cheap,source('b'),{now:time+24*3600000}).state,'last-known');
  assert.equal(currentPrice(cheap,source('b'),{now:time+72*3600000}).state,'outdated');
  const valid=prepareSnapshot(input,registry,null,time);
  assert.equal(valid.state,'ready');
  assert.equal(prepareSnapshot(input,registry,valid.artifact,time).state,'unchanged');
  for(const bad of [
    snapshot(first,first),snapshot({...offer('a',second),matchReviewId:'unapproved'}),snapshot({...first,sourceUrl:'javascript:alert(1)'}),
    snapshot({...first,sourceUrl:'https://a.example.test.evil.test/item'}),snapshot({...first,regularFils:2.3}),snapshot(),
  ]) {
    const result=prepareSnapshot(bad,registry,valid.artifact,time);
    assert.equal(result.state,'rejected');
    assert.equal(result.artifact,valid.artifact);
  }
});

test('basket ranks complete comparable combinations and reports incomplete coverage',()=>{
  const policy=(id,feeFils,minimumFils=0)=>({id,retailerId:id,locationId:'zone',channel:'delivery',feeFils,minimumFils});
  const lines=[{id:'first',variantId:'sample',packages:2},{id:'second',variantId:'other',packages:1}];
  const input=snapshot(offer('a',product,150),offer('a',second,280),offer('b',second,90),offer('c',product,300));
  const results=compareBaskets({ lines,policies:[policy('a',100),policy('b',50),policy('c',0,700)],snapshot:input,registry,now:time });
  assert.equal(results.complete[0].totalFils,540);
  assert.equal(results.complete[0].allocations.length,2);
  assert.equal(results.savingsFils,140);
  assert.deepEqual(results.incomplete[0].coverage,[1,2]);
  assert.equal(results.incomplete.find(row=>row.policyId==='c').reason,'missing-offers');
  const feesUnknown=compareBaskets({lines,policies:[policy('a',null)],snapshot:input,registry,now:time});
  assert.equal(feesUnknown.complete.length,0);
  assert.equal(feesUnknown.incomplete[0].reason,'unknown-charges');
  const minimum=compareBaskets({lines,policies:[policy('a',0,800)],snapshot:input,registry,now:time});
  assert.equal(minimum.incomplete[0].reason,'below-minimum');
});

test('different package sizes apply only to explicitly approved alternatives',()=>{
  const alternative={...product,id:'larger',netQuantity:2,gtin:undefined};
  const input={...snapshot(offer('a',alternative,300)),variants:[product,alternative]};
  const lines=[{id:'first',variantId:'sample',packages:3,approvedAlternativeIds:['larger']}];
  const policies=[{id:'a',retailerId:'a',locationId:'zone',channel:'delivery',feeFils:0,minimumFils:0}];
  const result=mode=>compareBaskets({lines,policies,snapshot:input,registry,now:time,alternativeMode:mode});
  assert.equal(result(false).complete.length,0);
  assert.equal(result(true).complete[0].totalFils,600);
  assert.equal(result(true).complete[0].allocations[0].items[0].packages,2);
});
