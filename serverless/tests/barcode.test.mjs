import {BarcodeFormat, BinaryBitmap, DecodeHintType, GlobalHistogramBinarizer, MultiFormatReader, RGBLuminanceSource} from '@zxing/library';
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

test('pinned decoder reads a synthetic EAN-13 frame',()=>{
 const leftZero='0001101', alternateZero='0100111', rightZero='1110010', rightEight='1001000';
 const left=leftZero+leftZero+alternateZero+alternateZero+leftZero+alternateZero;
 const pattern='101'+left+'01010'+rightZero.repeat(5)+rightEight+'101';
 const width=pattern.length*4+80, height=80;
 const pixels=new Uint8ClampedArray(width*height).fill(255);
 for(let y=4;y<height-4;y++){
  for(let module=0;module<pattern.length;module++){
   if(pattern[module]==='1')pixels.fill(0,y*width+40+module*4,y*width+44+module*4);
  }
 }
 const image=new BinaryBitmap(new GlobalHistogramBinarizer(new RGBLuminanceSource(pixels,width,height)));
 const decoder=new MultiFormatReader();
 const result=decoder.decode(image,new Map([[DecodeHintType.POSSIBLE_FORMATS,[BarcodeFormat.EAN_13]]]));
 assert.deepEqual(barcodeKey(result.getText(),'EAN_13'),{id:'02000000000008',value:'02000000000008',format:'GTIN'});
});