import test from 'node:test';
import assert from 'node:assert/strict';
import { barcodeKey } from '../public/barcode.js';
import { scaledDecimal, multiplyFils, parseReceiptText, validateReceipt, receiptFingerprint, summarizeReceipts } from '../public/receipt-data.js';

test('EAN-13, EAN-8, UPC-A, UPC-E and Code 128 preserve canonical identity',()=>{
  assert.equal(barcodeKey('4006381333931').id,'04006381333931');
  assert.equal(barcodeKey('٤٠٠٦٣٨١٣٣٣٩٣١').id,'04006381333931');
  assert.equal(barcodeKey('96385074','EAN_8').id,'00000096385074');
  assert.equal(barcodeKey('042100005264','UPC_A').id,barcodeKey('04252614','UPC_E').id);
  assert.equal(barcodeKey('4006381333932'),null);
  assert.equal(barcodeKey('AL-17','CODE_128').id,'c128-414c2d3137');
  assert.equal(barcodeKey('<script>','CODE_128'),null);
});

test('bilingual OCR candidates require explicit line structure and hide identifiers',()=>{
  const input=parseReceiptText('2026-12-01\nحليب | ٢ pc × ١٫٢٥٠ | ٢٫٥٠٠\nموز | 0.450 kg × 1.100 | 0.495\nUnknown product 1.080\nCARD 4545123412341234\nالإجمالي: ٢٫٩٩٥');
  assert.equal(input.lines.length,2);
  assert.deepEqual(input.unparsed,['Unknown product 1.080']);
  assert.equal(input.paid,'2٫995');
  const validated=validateReceipt({...input,retailer:'متجر اختبار'},'2026-12-31');
  assert.deepEqual(validated.issues,[]);
  assert.equal(validated.record.totalFils,2995);
  assert.equal(validated.record.lines[1].quantityMilli,450);
  assert.equal(multiplyFils(450,1100),495);
  assert.equal(scaledDecimal('1.2345'),null);
});

test('returns, discounts, missing information and arithmetic discrepancies',()=>{
  const input={retailer:'QA',day:'2026-12-01',paid:'1.100',fees:'0.100',discounts:'0.500',lines:[
    {label:'Milk',quantity:'2',unit:'حبة',unitPrice:'1.000',total:'2.000'},
    {label:'Return',quantity:'-1',unit:'حبة',unitPrice:'0.500',total:'-0.500'},
  ]};
  assert.equal(validateReceipt(input,'2026-12-31').record.totalFils,1100);
  const errors=validateReceipt({...input,paid:'1.101',lines:[{...input.lines[0],total:'2.003'},input.lines[1]]},'2026-12-31').issues;
  assert.deepEqual(errors,['arithmetic-1','total']);
  assert.ok(validateReceipt({...input,day:'2026-02-30'},'2026-12-31').issues.includes('date'));
});

test('deduplicate reordered receipts, distinguish separate references and count returns in monthly spending', async()=>{
  const row={label:'First',quantityMilli:1000,unit:'حبة',unitFils:500,discountFils:0,totalFils:500};
  const document={retailer:'Retail A',day:'2026-12-01',totalFils:800,discountFils:0,feeFils:0,
    lines:[row,{...row,label:'Second',totalFils:300}]};
  assert.equal(await receiptFingerprint(document),await receiptFingerprint({...document,lines:[...document.lines].reverse()}));
  assert.notEqual(await receiptFingerprint(document,'one'),await receiptFingerprint(document,'two'));
  assert.deepEqual(summarizeReceipts([document,{...document,totalFils:-500},{...document,day:'2026-11-13'}],'2026-12'),
    {paidFils:300,count:2,retailers:[['Retail A',300]]});
});
