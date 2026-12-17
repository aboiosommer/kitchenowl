import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const dir = new URL('../public/', import.meta.url);
const assetPattern = /^catalog-media\/photo-[a-z0-9_]+-(120|240)-[a-f0-9]{16}\.webp$/;
const publicTerms = new Set(['commons.wikimedia.org','www.ars.usda.gov','creativecommons.org']);
const normalized = val => String(val).replace(/[&<>"']/g, text=>({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[text]);

function safeUrl(url) {
  const accepted = new URL(url);
  return accepted.protocol==='https:' && publicTerms.has(accepted.hostname) && !accepted.username && !accepted.password;
}

export async function validateProductPhotos(catalog) {
  const photos = JSON.parse(await readFile(new URL('catalog-media/product-photos.json',dir),'utf8'));
  const items = new Map(catalog.items.map(row=>[row.key,row]));
  for (const [key, entry] of Object.entries(photos)) {
    if (!items.has(key) || entry.kind!=='generic-photo' || !entry.title || !entry.author || !entry.subject ||
        !entry.changes || !safeUrl(entry.sourceUrl) || !safeUrl(entry.licenseUrl) ||
        !/^(CC BY(?:-SA)? [234]\.0|CC0 1\.0|Public domain)$/.test(entry.license) ||
        !/^[a-f\d]{64}$/.test(entry.inputSha256) || entry.sizes?.length!==2) {
      throw Error('Invalid product photo provenance: '+key);
    }
    const [small,large] = entry.sizes;
    if (small.width!==120 || small.height!==80 || large.width!==240 || large.height!==160) {
      throw Error('Invalid WebP sizes for '+key);
    }
    for (const variant of entry.sizes) {
      if (!assetPattern.test(variant.path) || !variant.path.startsWith('catalog-media/photo-'+key+'-'+variant.width+'-')) {
        throw Error('Unexpected product thumbnail path: '+variant.path);
      }
      const bytes=await readFile(new URL(variant.path,dir));
      const digest=createHash('sha256').update(bytes).digest('hex');
      if (bytes.length!==variant.bytes || bytes.length>21000 || digest!==variant.sha256 ||
          !variant.path.endsWith(digest.slice(0,16)+'.webp') || bytes.toString('ascii',0,4)!=='RIFF' ||
          bytes.toString('ascii',8,12)!=='WEBP') {
        throw Error('Invalid product thumbnail: '+variant.path);
      }
    }
  }
  return {photos,items};
}

export async function buildPhotoCredits(output, catalog) {
  const {photos,items}=await validateProductPhotos(catalog);
  const rows = Object.entries(photos).map(([id,entry])=>{
    const item=items.get(id);
    return '<li><strong lang="ar">'+normalized(item.nameAr)+'</strong> <bdi lang="en">'+normalized(item.nameEn)+'</bdi>'+
      '<p dir="ltr" lang="en"><a href="'+normalized(entry.sourceUrl)+'">'+normalized(entry.title)+'</a> · '+
      normalized(entry.author)+' · <a href="'+normalized(entry.licenseUrl)+'">'+normalized(entry.license)+'</a></p>'+
      '<p lang="ar">عُدّلت الصورة لتناسب العرض في الدليل.</p></li>';
  }).join('\n');
  await writeFile(output+'/photo-credits.html','<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>مصادر الصور · Photo credits</title>'+
    '<link rel="stylesheet" href="./style.css"></head><body><main class="photo-credits">'+
    '<h1>مصادر الصور <bdi lang="en">Photo credits</bdi></h1>'+
    '<ul>'+rows+'</ul><p lang="en" dir="ltr">Thumbnails were cropped or letterboxed, resized and re-encoded. Each derivative retains the source license.</p>'+
    '<p><a href="./">منزل <bdi lang="en">MANZIL</bdi></a></p></main></body></html>');
}
