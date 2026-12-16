import { gtin14 } from '../retail/matching.mjs';

const asciiDigits = text => text.replace(/[٠-٩۰-۹]/g, digit=>String(digit.charCodeAt(0)%16));
function expandUpce(raw) {
  const [n,a,b,c,d,e,last,check]=raw;
  if (!['0','1'].includes(n)) return '';
  if (last<='2') return n+a+b+last+'0000'+c+d+e+check;
  if (last==='3') return n+a+b+c+'00000'+d+e+check;
  if (last==='4') return n+a+b+c+d+'00000'+e+check;
  return n+a+b+c+d+e+'0000'+last+check;
}
export function barcodeKey(text, format='auto') {
  const value=asciiDigits(text.trim());
  if (format==='CODE_128') {
    return /^[A-Za-z0-9_-][A-Za-z0-9._ -]{0,47}$/.test(value)
      ? {id:'c128-'+[...value].map(letter=>letter.charCodeAt(0).toString(16).padStart(2,'0')).join(''),value,format} : null;
  }
  if (!/^\d+$/.test(value)) return null;
  const expected={EAN_13:13,EAN_8:8,UPC_A:12,UPC_E:8}[format];
  if (expected && value.length!==expected) return null;
  const id=gtin14(format==='UPC_E'?expandUpce(value):value);
  return id ? {id,value,format:'GTIN'} : null;
}
