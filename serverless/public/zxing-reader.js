import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

const formats = [BarcodeFormat.EAN_13,BarcodeFormat.EAN_8,BarcodeFormat.UPC_A,BarcodeFormat.UPC_E,BarcodeFormat.CODE_128];
const hints=new Map([[DecodeHintType.POSSIBLE_FORMATS,formats]]);
const decoder=()=>new BrowserMultiFormatReader(hints);
export const formatName=id=>BarcodeFormat[id];
export function scanVideo(video, callback) {
  return decoder().decodeFromConstraints({audio:false,video:{facingMode:{ideal:'environment'}}},video,callback);
}
export function scanImage(url) {
  return decoder().decodeFromImageUrl(url);
}
