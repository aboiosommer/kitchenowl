import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const width = 160;
const height = 104;
const version = 1;

const illustrations = {
  vegetables: {
    paper: '#e6ece1',
    light: '#b7c9a8',
    dark: '#496b4c',
    art: `<path d="M64 65c-12-3-22-13-20-31 14 1 27 10 27 28z" fill="#6a8c63"/>
<path d="M67 67C51 56 52 34 65 24c12 13 14 28 8 43z" fill="url(#paint)"/>
<path d="M73 69c-1-24 16-36 29-30-2 20-12 30-29 30z" fill="#85a672"/>
<path d="M68 36c-2 14 2 23 5 30m16-19-15 18m-25-22 16 16" fill="none" stroke="#e5efd9" stroke-width="1.5" stroke-linecap="round"/>
<path d="M86 34c3-6 7-7 14-8m-10 11c8-5 14-5 20-1" fill="none" stroke="#587750" stroke-width="3" stroke-linecap="round"/>
<path d="M84 42c7-7 18-4 20 2 7 12-14 31-32 41-2 1-4-1-3-3 3-13 7-31 15-40z" fill="#d98253"/>
<path d="m84 52 6 4m-11 7 5 3" stroke="#f5bb86" stroke-linecap="round" stroke-width="2"/>`,
  },
  fruit: {
    paper: '#f2e4dc',
    light: '#db8677',
    dark: '#ae5051',
    art: `<path d="M61 40c-8-10-2-20 7-23 0 6-1 17-7 23z" fill="#567455"/>
<path d="M64 38c-2-5-3-10-2-16" stroke="#6b563d" stroke-linecap="round" stroke-width="3"/>
<path d="M63 43c12-11 29-3 28 13-1 16-12 28-21 24-3-1-5-2-8 0-9 4-20-9-21-23-2-16 12-24 22-14z" fill="url(#paint)"/>
<path d="M51 52c3-4 6-5 9-5" fill="none" stroke="#f5b2a6" stroke-width="2" stroke-linecap="round"/>
<circle cx="103" cy="62" r="20" fill="#d9974e"/>
<path d="M101 42c-5-8 2-12 13-13-3 9-6 13-13 13z" fill="#688258"/>
<path d="M90 60c1-4 4-7 8-8" fill="none" stroke="#f4c78d" stroke-width="2" stroke-linecap="round"/>`,
  },
  dairy: {
    paper: '#e8edef',
    light: '#c1d4da',
    dark: '#729ba7',
    art: `<path d="M55 27h28l10 18v35H49V43z" fill="#edf6f7" stroke="#aec3cc" stroke-width="2"/>
<path d="M55 27h28l-7 17H49z" fill="#c6dae0"/>
<path d="M83 27l10 18v35H76V44z" fill="url(#paint)"/>
<path d="M49 61c9-6 17 8 27 0v19H49z" fill="#9abcc6"/>
<path d="M53 26v-6h31v7" fill="#b9cdd5" stroke="#a0bac5" stroke-width="2" stroke-linejoin="round"/>
<path d="M114 43c-9 0-19 15-19 25 0 9 7 15 16 15s16-6 16-15c0-10-6-25-13-25z" fill="#f2dfca" stroke="#d4bba0" stroke-width="1.5"/>
<path d="M107 54c-3 4-5 8-5 12" fill="none" stroke="#fff2e3" stroke-width="2.5" stroke-linecap="round"/>`,
  },
  meat: {
    paper: '#f1e5dc',
    light: '#d58978',
    dark: '#9b544c',
    art: `<path d="M43 45c5-14 20-21 36-19 10 2 16 8 23 8 14 0 23 9 21 21-2 13-12 20-25 21-13 1-19 9-32 6-18-6-31-20-23-37z" fill="#e9cbb6"/>
<path d="M48 47c4-11 18-17 30-15 10 2 17 8 25 8 10 0 17 6 15 15-2 10-10 16-21 16-14 0-20 9-30 5-15-5-25-16-19-29z" fill="url(#paint)"/>
<path d="M56 53c7-12 15-12 24-7 8 5 12 6 17 5m-33 14c6 0 11-8 22-5m16 3c4-1 7-4 8-7" stroke="#efb4a0" stroke-width="2" stroke-linecap="round" fill="none"/>
<path d="M108 77c5-5 11-6 17-4m-9 3c3 1 5 2 6 5" fill="none" stroke="#77906a" stroke-linecap="round" stroke-width="2"/>`,
  },
  bakery: {
    paper: '#f4ebd8',
    light: '#dfa768',
    dark: '#ad6b39',
    art: `<g transform="rotate(-12 80 55)">
<path d="M46 53c7-17 25-24 50-19 18 4 27 14 25 26-4 18-21 21-51 18-16-1-29-7-24-25z" fill="url(#paint)" stroke="#aa713c" stroke-width="1.5"/>
<path d="M47 62c13 9 39 15 66 6-7 12-26 15-47 11-11-2-17-7-19-17z" fill="#ad703c"/>
<path d="M67 45c-3 4-4 8-4 13m20-15c-2 4-4 8-4 14m20-11c-2 4-4 9-4 13" fill="none" stroke="#f7d3aa" stroke-width="4" stroke-linecap="round"/>
<path d="M53 59l3 1m45-22 2 1m10 12 2 2" fill="none" stroke="#f3c38f" stroke-width="2" stroke-linecap="round"/></g>`,
  },
  grains: {
    paper: '#ede7d6',
    light: '#d7bd87',
    dark: '#aa8452',
    art: `<path d="M46 63c3-14 15-25 35-25 19 0 32 10 35 24z" fill="#f7edd4"/>
<path d="M41 62h80l-8 15c-2 4-7 7-12 7H60c-5 0-10-3-12-7z" fill="url(#paint)"/>
<path d="M42 63h78" stroke="#7e633f" stroke-width="1.9" stroke-linecap="round"/>
<g fill="none" stroke="#c9ac72" stroke-width="1.6" stroke-linecap="round"><path d="m52 55 3-3m4 5 5-1m4-9 4 3m7-6 3-1m0 10 5 2m3-7 3 1m5 6 2-1m7 3 3 1m-38-1 4-3m18 3 3 2"/></g>
<path d="M51 46c-7-14-4-20 1-26m-1 12c-2-6-6-7-8-9m7 14c4-5 7-6 10-7" fill="none" stroke="#9d7545" stroke-linecap="round" stroke-width="2"/>`,
  },
  baking: {
    paper: '#efe8dd',
    light: '#caa886',
    dark: '#ab7d55',
    art: `<path d="M50 28h44l6 15 1 39H44l2-39z" fill="#ead8bd" stroke="#c7ab88" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M50 28h44l-3 14H48z" fill="url(#paint)"/>
<path d="M48 44h51v28H46z" fill="#f7ebd8"/>
<path d="M72 65V50m0 8c-3-5-6-4-8-3m8 6c4-6 7-7 10-7" fill="none" stroke="#b88759" stroke-width="1.5" stroke-linecap="round"/>
<path d="M106 78l20-29m-12 18c-7-8-1-26 8-29 8-2 15 8 8 17-4 6-9 11-16 12zm10-28c-5 6-8 16-10 26m13-23-12 22" fill="none" stroke="#8d9b8d" stroke-width="2.5" stroke-linecap="round"/>`,
  },
  condiments: {
    paper: '#eee9d7',
    light: '#dac26d',
    dark: '#a98d47',
    art: `<path d="M60 23h15v13l9 12v30c0 3-2 5-5 5H55c-3 0-5-2-5-5V48l10-12z" fill="url(#paint)" stroke="#a59159" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M59 21h17v9H59z" rx="2" fill="#677754"/>
<path d="M50 54h34v17H50z" fill="#f1e7bf"/>
<path d="M67 57c5 6 4 10 0 10-4 0-5-4 0-10z" fill="#b0a05b"/>
<rect x="93" y="48" width="25" height="35" rx="5" fill="#c7906c"/>
<path d="M93 49h25v-5c0-2-2-4-4-4H97c-2 0-4 2-4 4z" fill="#e1bc9e"/>
<path d="M99 62h13" stroke="#f7e6d7" stroke-width="2" stroke-linecap="round"/>`,
  },
  beverages: {
    paper: '#dfece9',
    light: '#98c6c2',
    dark: '#669f9e',
    art: `<path d="M46 44h53v20c0 10-8 17-18 17H64c-10 0-18-7-18-17z" fill="#f5f6ef" stroke="#9dbab2" stroke-width="2"/>
<path d="M99 51h8a8 8 0 0 1 0 16h-9" fill="none" stroke="#9dbab2" stroke-width="3"/>
<path d="M48 45c0-5 11-7 25-7 15 0 25 2 25 7s-10 7-25 7c-14 0-25-2-25-7z" fill="url(#paint)" stroke="#a4b5a4" stroke-width="1.4"/>
<path d="M64 37c-5-5 3-8-1-12m12 10c-5-6 3-9 0-13m13 14c-5-5 2-6 0-11" fill="none" stroke="#85998a" stroke-width="2" stroke-linecap="round"/>
<path d="M47 81h55" fill="none" stroke="#b5c7b8" stroke-width="3" stroke-linecap="round"/>`,
  },
  cleaning: {
    paper: '#e2eee9',
    light: '#9ccdc2',
    dark: '#5c9a8e',
    art: `<path d="M47 26h33v7H65l-3 9H52l2-9h-7z" fill="#6e9e90" stroke="#618e80" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M53 42h11c0 8 10 16 10 24v12c0 3-2 5-5 5H46c-3 0-5-2-5-5V65c0-8 12-14 12-23z" fill="url(#paint)" stroke="#689e90" stroke-width="1.5"/>
<path d="M46 65h22v9H46z" fill="#dbebe2"/>
<rect x="85" y="47" width="32" height="35" rx="7" fill="#d2ad70"/>
<path d="M85 60h32v17c0 3-2 5-5 5H90c-3 0-5-2-5-5z" fill="#e5ca89"/>
<path d="M91 57c3-4 11-5 17-4m-13 13 2-1m7 5 3-1m3 6 2-1" stroke="#f5e4bc" stroke-linecap="round" stroke-width="2" fill="none"/>`,
  },
  care: {
    paper: '#eee4e7',
    light: '#d6a9b5',
    dark: '#a27991',
    art: `<rect x="88" y="65" width="36" height="18" rx="9" fill="#dac0ab" stroke="#c3a28c" stroke-width="1.4"/>
<path d="M96 67h21" stroke="#efddca" stroke-width="2" stroke-linecap="round"/>
<path d="M48 41l6-8h19l7 8v37c0 3-2 5-6 5H54c-3 0-6-2-6-5z" fill="url(#paint)" stroke="#9f8093" stroke-width="1.5"/>
<path d="M59 33V20h17v5H64v8" fill="none" stroke="#8e7486" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
<path d="M55 55h17v13H55z" fill="#eee1e3"/>
<path d="M61 61h5" stroke="#aa8697" stroke-width="1.6" stroke-linecap="round"/>`,
  },
  baby: {
    paper: '#eeecdf',
    light: '#d6dabb',
    dark: '#a0ad87',
    art: `<rect x="73" y="55" width="45" height="26" rx="7" fill="#d4c5aa"/>
<path d="M73 65c13 4 29 4 45 0v10c0 4-2 6-6 6H79c-4 0-6-2-6-6z" fill="#eadac0"/>
<path d="M88 60c4-6 9-6 15 0" fill="none" stroke="#f5ead5" stroke-width="2" stroke-linecap="round"/>
<path d="M48 43h27v32c0 5-4 8-8 8H55c-4 0-7-3-7-8z" fill="url(#paint)" stroke="#98a684" stroke-width="1.5"/>
<path d="M51 43v-8h21v8M55 35c0-3 3-5 4-8s0-7 3-7c3 0 3 4 3 7 1 3 4 5 4 8" fill="#e4c7a8" stroke="#c6ab90" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M52 52h9m-9 8h6m-6 7h9" stroke="#f0f2de" stroke-width="1.5" stroke-linecap="round"/>`,
  },
  kitchen: {
    paper: '#eee7dc',
    light: '#d0aa8a',
    dark: '#a27b5f',
    art: `<path d="M42 57c0-8 31-14 62-10 6 1 9 5 9 9 0 17-11 26-36 26S42 72 42 57z" fill="url(#paint)" stroke="#a27b60" stroke-width="1.5"/>
<ellipse cx="77" cy="55" rx="34" ry="8" fill="#e6d3bd" stroke="#aa896c" stroke-width="1.5"/>
<path d="M54 69c8 5 17 6 25 6" fill="none" stroke="#dbbda1" stroke-width="2" stroke-linecap="round"/>
<path d="M104 45l12-18m-8 12c-6-2-14-5-11-10s12-4 16 0l-5 10zm11-10 3-5m-22 7 9 3" fill="none" stroke="#899684" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  disposables: {
    paper: '#eae8ef',
    light: '#c8bfd4',
    dark: '#9288a6',
    art: `<path d="M44 56l17-13h54L98 56z" fill="#c0b0c9" stroke="#a395ae" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M44 56h54v25H44z" rx="2" fill="url(#paint)" stroke="#a395ae" stroke-width="1.5"/>
<path d="M98 56l17-13v23L98 81z" fill="#9c90ad" stroke="#a395ae" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M65 52l26-2" stroke="#766980" stroke-width="2" stroke-linecap="round"/>
<path d="M68 52c-5-5-10-18-4-27 8 4 17 4 29 1-1 9-2 16-9 25z" fill="#fbf9f7" stroke="#c7c0cb" stroke-width="1.5" stroke-linejoin="round"/>
<path d="M70 31c4 4 13 4 17 1m-6 36h-15" stroke="#e2d9e8" fill="none" stroke-width="2" stroke-linecap="round"/>`,
  },
};

function renderIllustration({ paper, light, dark, art }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs><linearGradient id="paint" x2="0.88" y2="1"><stop stop-color="${light}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
<rect width="160" height="104" rx="14" fill="${paper}"/>
<path d="M0 12c17 5 26 15 29 30 5 17-5 30-29 35zM160 18c-19-15-44-12-41 7 3 13 28 16 41 12z" fill="#fff" opacity=".28"/>
<ellipse cx="80" cy="84" rx="50" ry="6" fill="${dark}" opacity=".16"/>
${art}
</svg>
`;
}

export function getIllustrationFiles() {
  const result = [];
  for (const [categoryId, design] of Object.entries(illustrations)) {
    const image = renderIllustration(design);
    const sha256 = createHash('sha256').update(image).digest('hex');
    const filename = `${categoryId}-${sha256.slice(0, 16)}.svg`;
    const path = `catalog-media/${filename}`;
    result.push({
      filename, image,
      metadata: {
        id: `category:${categoryId}`,
        type: 'generic-category',
        categoryId,
        productId: null,
        sourceUrl: null,
        source: 'catalog/media.mjs',
        license: 'AGPL-3.0-only',
        attribution: 'Original MANZIL catalog illustrations',
        width,
        height,
        sha256,
        verification: 'original-art',
        verifiedDate: '2026-12-14',
        version,
        fallback: 'catalog-category-icon',
        bytes: Buffer.byteLength(image),
        path,
      },
    });
  }
  return result;
}

export async function buildCatalogMedia(publicDirectory = new URL('../public/', import.meta.url)) {
  const target = new URL('./catalog-media/', publicDirectory);
  await mkdir(target, { recursive: true });
  const assets = getIllustrationFiles();
  await Promise.all(assets.map(({ filename, image }) => writeFile(new URL(filename, target), image)));
  const manifest = {
    version,
    imageScope: 'Original generic category illustrations only',
    commercialImages: 0,
    householdPrivateImages: 0,
    images: assets.map(({ metadata }) => metadata),
  };
  await writeFile(new URL('manifest.json', target), JSON.stringify(manifest, null, 2) + '\n');
  const paths = Object.fromEntries(assets.map(({ metadata }) => [metadata.categoryId, metadata.path]));
  await writeFile(new URL('catalog-media-index.js', publicDirectory),
    '// Generated by catalog/media.mjs from the original illustrations.\n' +
    `export const catalogImageDimensions = { width: ${width}, height: ${height} };\n` +
    'export const catalogImagePaths = ' + JSON.stringify(paths, null, 2) + ';\n');
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const manifest = await buildCatalogMedia();
  const bytes = manifest.images.reduce((total, image) => total + image.bytes, 0);
  process.stdout.write(`${manifest.images.length} original category illustrations, ${bytes} bytes\n`);
}
