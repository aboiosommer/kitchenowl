import { createHash } from 'node:crypto';
import { mkdir, cp, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { relative } from 'node:path';
import { buildCatalog } from './catalog/generate.mjs';

const emulator = process.argv.includes('--emulator');
function emulatorPort(variable, fallback) {
  const port = emulator ? Number(process.env[variable] ?? fallback) : fallback;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid emulator port: '+variable);
  return String(port);
}
const experimentalArabicOcr = process.argv.includes('--experimental-arabic-ocr');
if (experimentalArabicOcr && !emulator) throw new Error('Experimental Arabic OCR requires an emulator build');
const output = emulator ? '.test-dist' : 'dist';
const staticFiles = [
  'index.html', 'style.css', 'catalog.json', 'catalog-v3.json', 'manifest.webmanifest', 'manzil.svg',
  'manzil-180.png', 'manzil-192.png', 'manzil-512.png', 'noto-sans-arabic.woff2',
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

await mkdir(output, { recursive: true });
await Promise.all(staticFiles.map(file => file === 'catalog-v3.json'
  ? buildCatalog().then(catalog => writeFile(output + '/' + file, JSON.stringify(catalog)))
  : cp('public/' + file, output + '/' + file)));
await cp('public/OFL-noto-sans-arabic.txt', output + '/OFL-noto-sans-arabic.txt');
await cp('public/catalog-media',output+'/catalog-media',{recursive:true});
const optionalAssets = {
  'ocr-worker.js':'node_modules/tesseract.js/dist/worker.min.js',
  'tesseract-core-lstm.wasm.js':'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  'tesseract-core-lstm.wasm':'node_modules/tesseract.js-core/tesseract-core-lstm.wasm',
  'eng.traineddata.gz':'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  'LICENSE-tesseract.txt':'node_modules/tesseract.js/LICENSE.md',
  'LICENSE-tesseract-core.txt':'node_modules/tesseract.js-core/LICENSE',
};
if (experimentalArabicOcr) optionalAssets['ara.traineddata.gz']='node_modules/@tesseract.js-data/ara/4.0.0_best_int/ara.traineddata.gz';
const ocrHash=createHash('sha256');
for(const [name,source] of Object.entries(optionalAssets)) {
  ocrHash.update(name);
  ocrHash.update(await readFile(source));
}
const ocrDirectory='ocr-'+ocrHash.digest('hex').slice(0,16);
await mkdir(output+'/'+ocrDirectory,{recursive:true});
await Promise.all(Object.entries(optionalAssets).map(([target,source])=>cp(source,output+'/'+ocrDirectory+'/'+target)));
const bundled = await build({
  entryPoints: ['public/app.js'], bundle: true, format: 'esm', minify: !emulator,
  outdir: output, splitting: true, chunkNames: '[name]-[hash]', metafile:true, define: {
    MANZIL_EMULATOR: String(emulator), MANZIL_EXPERIMENTAL_ARABIC_OCR: String(experimentalArabicOcr), MANZIL_OCR_PATH: JSON.stringify(ocrDirectory+'/'),
    MANZIL_AUTH_EMULATOR_PORT: emulatorPort('MANZIL_AUTH_EMULATOR_PORT',9099),
    MANZIL_FIRESTORE_EMULATOR_PORT: emulatorPort('MANZIL_FIRESTORE_EMULATOR_PORT',8080),
  },
  plugins: [{
    name: 'firebase-config',
    setup(builder) {
      builder.onResolve({ filter: /^\.\/firebase-config\.js$/ }, () => ({ path: 'config', namespace: 'manzil' }));
      builder.onLoad({ filter: /.*/, namespace: 'manzil' }, () => ({ contents: 'export const firebaseConfig = ' + JSON.stringify(config) }));
    },
  }],
});

const worker = await readFile('public/service-worker.js', 'utf8');
const incoming = bundled.metafile.outputs;
const visited = new Set();
function preload(file) {
  if (visited.has(file)) return;
  visited.add(file);
  for (const imported of incoming[file]?.imports ?? []) {
    if (!imported.external && imported.kind !== 'dynamic-import') preload(imported.path);
  }
}
preload(Object.keys(incoming).find(file=>incoming[file].entryPoint==='public/app.js'));
const cached = [...staticFiles, ...[...visited].map(file=>relative(output,file).replaceAll('\\','/'))];
const hash = createHash('sha256').update(worker);
for (const file of cached) hash.update(await readFile(output + '/' + file));
await writeFile(output + '/service-worker.js', worker
  .replace('MANZIL_CACHE_VERSION', hash.digest('hex').slice(0, 16))
  .replace('MANZIL_ASSETS', JSON.stringify(cached)));
