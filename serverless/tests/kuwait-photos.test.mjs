import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {loadVerifiedPackages, retailerSources} from '../catalog/verified-packages.mjs';

const data = async file => JSON.parse(await readFile(new URL('../catalog/'+file,import.meta.url),'utf8'));
const rows = await data('verified-packages.json');
const photos = await data('kuwait-photos.json');

test('only reviewed Kuwait pack matches receive outbound links', async () => {
  const built = await loadVerifiedPackages({items:rows.map(row=>({key:row.genericId}))});
  assert.equal(built['06271002107989'].retailerPhoto.store,'LuLu Kuwait');
  assert.equal(built['06271003014019'].retailerPhoto.store,'eBaqala');
  const links = Object.values(built).map(p=>p.retailerPhoto?.image).filter(Boolean);
  assert.equal(links.length,2);
  assert.equal(photos.length,25);
  for (const p of photos) assert.equal(links.includes(p.image), p.match==='manzil_package');
});

test('rejects spoofed origins, duplicate and conflicting evidence', () => {
  const first = photos[0];
  assert.throws(()=>retailerSources([first,first],rows));
  for (const override of [{image:'https://ebaqala.com.invalid/a.jpg'}, {page:first.page+'other'}, {gtin14:photos[1].gtin14}])
    assert.throws(()=>retailerSources([{...first,...override}],rows));
});
