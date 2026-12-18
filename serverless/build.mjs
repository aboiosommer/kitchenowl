import { createHash } from 'node:crypto';
import { mkdir, cp, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { buildCatalog } from './catalog/generate.mjs';
import { readVariants } from './catalog/variants.mjs';
import { loadVerifiedPackages } from './catalog/verified-packages.mjs';
import { buildCategoryPhotos } from './catalog/category-originals.mjs';
import { buildPhotoCredits } from './catalog/photos.mjs';

const emulator = process.argv.includes('--emulator');
const output = emulator ? '.test-dist' : 'dist';
const staticFiles = [
  'index.html', 'style.css', 'catalog.json', 'catalog-v3.json', 'manifest.webmanifest', 'manzil.svg',
  'manzil-180.png', 'manzil-192.png', 'manzil-512.png',
  'tajawal-v12-arabic-400.woff2', 'tajawal-v12-latin-400.woff2',
  'tajawal-v12-arabic-700.woff2', 'tajawal-v12-latin-700.woff2',
];
const keys = ['apiKey', 'authDomain', 'projectId', 'appId'];
const existingConfig = emulator ? {
  apiKey: 'demo-manzil-api-key', authDomain: 'demo-manzil.firebaseapp.com',
  projectId: 'demo-manzil', appId: '1:1:web:demo-manzil',
} : JSON.parse(process.env.MANZIL_FIREBASE_CONFIG ?? await readFile('firebase.web.json', 'utf8'));
const config = Object.fromEntries(keys.map(key => {
  const value = existingConfig[key];
  if (typeof value !== 'string' || !value) throw new Error('Missing Firebase config field ' + key);
  return [key, value];
}));
if (!emulator && config.projectId !== 'manzil-bdcbf') throw new Error('Unexpected production project');

const catalog=await buildCatalog();
await mkdir(output, { recursive: true });
const categoryPhotoPaths=await buildCategoryPhotos(catalog);
await writeFile(output+'/verified-packages-v1.json',JSON.stringify(await loadVerifiedPackages(catalog)));
const {schema,roots,variants}=await readVariants(catalog);
const variantProducts=variants.filter(item=>item.shoppingKey===item.id).map(item=>({...item,key:item.shoppingKey}));
await buildPhotoCredits(output,{...catalog,items:[...catalog.items,...roots,...variantProducts]});
await writeFile(output+'/catalog-variants-v1.json',JSON.stringify({schema,roots,variants}));
await Promise.all(staticFiles.map(file => file === 'catalog-v3.json'
  ? writeFile(output + '/' + file, JSON.stringify(catalog))
  : cp('public/' + file, output + '/' + file)));
await cp('public/OFL-tajawal.txt', output + '/OFL-tajawal.txt');
await cp('public/catalog-media', output + '/catalog-media', {
  recursive:true, filter:source=>!source.endsWith('.gitattributes'),
});
await build({
  entryPoints: ['public/app.js'], bundle: true, format: 'esm', minify: !emulator,
  outfile: output + '/app.js', external: ['./zxing-reader.js'],
  define: { MANZIL_EMULATOR: String(emulator) },
  plugins: [{
    name: 'firebase-config',
    setup(builder) {
      builder.onResolve({filter:/^\.\/category-originals\.js$/},()=>({path:'category-originals',namespace:'manzil-category-originals'}));
      builder.onLoad({filter:/.*/,namespace:'manzil-category-originals'},()=>({
        contents:'export const categoryOriginals='+JSON.stringify(categoryPhotoPaths),
      }));

      builder.onResolve({ filter: /^\.\/firebase-config\.js$/ }, () => ({ path: 'config', namespace: 'manzil' }));
      builder.onLoad({ filter: /.*/, namespace: 'manzil' }, () => ({ contents: 'export const firebaseConfig = ' + JSON.stringify(config) }));
    },
  }],
});

{
  await build({entryPoints:['public/zxing-reader.js'],bundle:true,format:'esm',minify:!emulator,
    outfile:output+'/zxing-reader.js'});
  const licenses={
    'zxing-browser':'@zxing/browser/LICENSE',
    'zxing-library':'@zxing/library/LICENSE',
    'zxing-text-encoding':'@zxing/text-encoding/LICENSE.md',
    'ts-custom-error':'ts-custom-error/LICENSE',
  };
  await Promise.all(Object.entries(licenses).map(([name,source])=>
    cp('node_modules/'+source,output+'/LICENSE-'+name+'.txt')));
}

const worker = await readFile('public/service-worker.js', 'utf8');
const cached = [...staticFiles, 'app.js', 'photo-credits.html', 'catalog-variants-v1.json', 'verified-packages-v1.json'];
const hash = createHash('sha256').update(worker);
const assetDigests = Object.fromEntries(await Promise.all(cached.map(async file => [
  file, createHash('sha256').update(await readFile(output + '/' + file)).digest('hex'),
])));
hash.update(JSON.stringify(assetDigests));
await writeFile(output + '/service-worker.js', worker
  .replace('MANZIL_CACHE_VERSION', hash.digest('hex').slice(0, 16))
  .replace('MANZIL_ASSETS', JSON.stringify(assetDigests)));
