import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const publicRoot=new URL('../public/',import.meta.url);
export async function buildCategoryPhotos(catalog) {
  const manifest=JSON.parse(await readFile(new URL('catalog-media/category-originals.json',publicRoot),'utf8'));
  const ids=new Set(catalog.categories.flatMap(group=>[group.id,...group.subcategories.map(sub=>sub.id)]));
  const unique=new Set(),paths={};
  for (const [id, entry] of Object.entries(manifest)) {
    if (!ids.has(id) || entry.kind!=='original-generated-category' ||
        !entry.subject || !/^[a-f0-9]{64}$/.test(entry.originalSha256) ||
        unique.has(entry.originalSha256) || entry.sources?.length!==2) throw Error('Invalid category photo provenance: '+id);
    unique.add(entry.originalSha256);
    paths[id]=[];
    for (const [index,source] of entry.sources.entries()) {
      const width=index===0?120:240;
      const slug=id.replaceAll('/','-');
      const filePattern=new RegExp('^catalog-media/category-'+slug+'-'+width+'-[a-f0-9]{16}\\.webp$');
      if (!filePattern.test(source.path)) throw Error('Invalid category photo filename: '+id);
      const bytes=await readFile(new URL(source.path,publicRoot));
      const digest=createHash('sha256').update(bytes).digest('hex');
      if (bytes.length>22000 || !source.path.endsWith(digest.slice(0,16)+'.webp') ||
          source.sha256!==digest || bytes.toString('ascii',0,4)!=='RIFF' ||
          bytes.toString('ascii',8,12)!=='WEBP') throw Error('Invalid category photo bytes: '+id);
      paths[id].push(source.path);
    }
  }
  return paths;
}
