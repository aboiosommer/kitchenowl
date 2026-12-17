import assert from 'node:assert/strict';
import {test} from 'node:test';
import {barcodeKey} from '../public/barcode.js';

test('normalizes equivalent GTIN representations and manual Arabic digits',()=>{
 const expected={id:'02000000000008',value:'02000000000008',format:'GTIN'};
 assert.deepEqual(barcodeKey('2000000000008','EAN_13'),expected);
 assert.deepEqual(barcodeKey('٠٢٠٠٠٠٠٠٠٠٠٠٠٨'),expected);
 assert.equal(barcodeKey('2000000000009'),null);
 assert.equal(barcodeKey('00000000'),null);
 assert.equal(barcodeKey('2000000000008','UPC_A'),null);
});
test('retains the existing canonical Code 128 identity',()=>{
 assert.deepEqual(barcodeKey('Test A','CODE_128'),
  {id:'c128-546573742041',value:'Test A',format:'CODE_128'});
 assert.equal(barcodeKey('', 'CODE_128'),null);
});
