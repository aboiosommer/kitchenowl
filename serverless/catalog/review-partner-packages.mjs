import {createHash} from 'node:crypto';
import {readFile, stat, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {barcodeKey} from '../public/barcode.js';

const units=new Set(['غرام','كغ','مل','لتر','حبة']);
const recordKey=value=>typeof value==='string' && /^[a-z0-9][a-z0-9_-]{0,127}$/.test(value);
const sha256=/^[a-f0-9]{64}$/;
const isHttps=value=>{
  if(typeof value!=='string')return false;
  try { const url=new URL(value);return url.protocol==='https:' && !url.username && !url.password; } catch { return false; }
};
const date=value=>typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(value+'T00:00:00Z').getTime()===Date.parse(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
const label=value=>typeof value==='string' && Boolean(value.trim()) && value.length<=128;

export async function reviewPartnerBatch({batch,catalog,readImage}) {
  if (!Array.isArray(batch?.packages) || !Array.isArray(batch?.imageGrants)) throw Error('Expected package and grant arrays');
  const families=new Map(catalog.items.map(item=>[item.key,item]));
  const grants=new Map();
  for (const grant of batch.imageGrants) {
    if (!recordKey(grant.id) || grants.has(grant.id)) throw Error('Invalid or duplicate image grant identifier');
    grants.set(grant.id,grant);
  }
  const keys=new Set(), codes=new Set(), ready=[], held=[];
  for (const pack of batch.packages) {
    const {id,genericId,gtin,nameAr,nameEn,manufacturer,brand,variantAr,variantEn,netQuantity,netUnit,packCount,
      identityEvidence,marketEvidence,image,prices=[]}=pack;
    const family=families.get(genericId);
    const code=barcodeKey(gtin);
    if (!recordKey(id) || keys.has(id) || (code && codes.has(code.id))) throw Error('Duplicate or invalid package identity: '+id);
    keys.add(id);
    if(code)codes.add(code.id);
    const issues=[];
    if (!family || ![nameAr,nameEn,manufacturer,brand,variantAr,variantEn].every(label) ||
      !/\p{Script=Arabic}/u.test(nameAr) || !/\p{Script=Latin}/u.test(nameEn) || !units.has(netUnit) ||
      !Number.isFinite(netQuantity) || netQuantity<0.001 || netQuantity>100000 ||
      !Number.isSafeInteger(packCount) || packCount<1 || packCount>100) issues.push('pack details');
    if (gtin!=null && (!code || gtin!==code.id)) issues.push('canonical GTIN');
    if (!Array.isArray(identityEvidence) || identityEvidence.length<2 ||
      !identityEvidence.every(source=>isHttps(source.url) && date(source.reviewedOn) && source.exactPack===true) ||
      new Set(identityEvidence.map(source=>new URL(source.url).hostname)).size<2) issues.push('independent exact package evidence');
    if (marketEvidence?.market!=='KW' || !date(marketEvidence.observedOn) || !isHttps(marketEvidence.url) ||
      !label(marketEvidence.retailer)) issues.push('Kuwait observation');
    if (!Array.isArray(prices) || prices.length>32 || prices.some(row=>row.currency!=='KWD' ||
      !Number.isSafeInteger(row.fils) || row.fils<=0 || row.fils>100000000 || !date(row.observedOn) ||
      !label(row.retailer) || !isHttps(row.url))) issues.push('price evidence');
    if (image) {
      const grant=grants.get(image.grantId);
      if (!grant || grant.packId!==id || grant.mayPublish!==true || grant.packArtCovered!==true ||
        !isHttps(grant.terms) || !isHttps(image.sourceUrl) || !label(image.author) ||
        !date(grant.reviewedOn) || !sha256.test(image.sha256) || !/^[a-z0-9_-]+\.(jpg|png|webp)$/i.test(image.file) ||
        image.identityReviewed!==true || image.visualReviewed!==true) issues.push('image permission or review');
      else {
        const bytes=await readImage(image.file);
        if (!bytes?.length || createHash('sha256').update(bytes).digest('hex')!==image.sha256) issues.push('image fingerprint');
      }
    }
    if (issues.length) held.push({id,issues});
    else ready.push({...pack,categoryId:family.categoryId,subcategoryId:family.subcategoryId});
  }
  return {ready,held};
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [intake,productCatalog,out]=process.argv.slice(2);
  if(!intake || !productCatalog || !out) throw Error('Usage: node catalog/review-partner-packages.mjs intake.json catalog-v3.json review.json');
  const readJson=async path=>JSON.parse(await readFile(path,'utf8'));
  const batch=await reviewPartnerBatch({batch:await readJson(intake),catalog:await readJson(productCatalog),
    readImage:async file=>{
      const path=resolve(dirname(intake),file);
      const metadata=await stat(path).catch(()=>null);
      return metadata?.isFile() && metadata.size<=15000000 ? readFile(path) : null;
    }});
  await writeFile(out,JSON.stringify(batch,null,2)+'\n',{flag:'wx'});
  process.stdout.write(JSON.stringify({ready:batch.ready.length,held:batch.held.length})+'\n');
}
