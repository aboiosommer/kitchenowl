import { doc, getDocFromServer, runTransaction, serverTimestamp } from 'firebase/firestore';
import { barcodeKey } from './barcode.js';

const units = new Set(['غرام','كغ','مل','لتر','حبة']);

function details(product, fields) {
  const { key } = product;
  const {nameAr: suppliedAr, nameEn: suppliedEn} = fields;
  const nameAr = suppliedAr === undefined ? product.nameAr : String(suppliedAr ?? '').trim();
  const nameEn = suppliedEn === undefined ? product.nameEn ?? '' : String(suppliedEn ?? '').trim();
  const { brand, variant = '', netQuantity, netUnit, packCount } = fields;
  if (typeof key !== 'string' || !/^[\p{L}\p{N}_-]{1,128}$/u.test(key) ||
      typeof nameAr !== 'string' || !nameAr.trim() || nameAr.length > 128 ||
      (suppliedAr !== undefined && !/\p{Script=Arabic}/u.test(nameAr)) ||
      typeof nameEn !== 'string' || nameEn.length > 128 ||
      (suppliedEn !== undefined && !/\p{Script=Latin}/u.test(nameEn)) ||
      typeof brand !== 'string' || !brand.trim() || brand.length > 80 ||
      typeof variant !== 'string' || variant.length > 80 ||
      !Number.isFinite(netQuantity) || netQuantity < 0.001 || netQuantity > 100000 ||
      !units.has(netUnit) || !Number.isInteger(packCount) || packCount < 1 || packCount > 100) {
    throw new TypeError('Invalid barcode package details');
  }
  return {genericId:key,nameAr,nameEn,brand:brand.trim(),variant:variant.trim(),netQuantity,netUnit,packCount};
}

export function createBarcodeMappings(db, householdId) {
  const reference = code => doc(db, 'households', householdId, 'barcodes', code.id);
  return {
    async lookup(value, format) {
      const code = barcodeKey(value, format);
      if (!code) return {state:'invalid'};
      const mapping = (await getDocFromServer(reference(code))).data();
      return mapping ? {state:'known',code,mapping} : {state:'unknown',code};
    },
    async register(value, format, product, fields, uid) {
      const code = barcodeKey(value, format);
      if (!code) return {state:'invalid'};
      const packageDetails = details(product,fields);
      const target = reference(code);
      return runTransaction(db,async transaction => {
        const existing = await transaction.get(target);
        if (existing.exists()) return {state:'known',code,mapping:existing.data()};
        transaction.set(target,{
          schema:1,...packageDetails,format:code.format,value:code.value,
          source:'household-manual',createdBy:uid,createdAt:serverTimestamp(),
        });
        return {state:'created',code};
      });
    },
  };
}
