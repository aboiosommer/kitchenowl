"""Review and prepare generic catalog photographs without touching the live site."""
from argparse import ArgumentParser
from hashlib import sha256
from html import escape, unescape
from io import BytesIO
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler
import json
import re
import shutil
import time

from PIL import Image, ImageFilter, ImageOps, ImageStat, __version__ as pillow_version

SOURCE_HOSTS = {'commons.wikimedia.org', 'www.ars.usda.gov', 'creativecommons.org'}
ASSET_HOSTS = {'upload.wikimedia.org', 'thumb.wikimedia.org', 'www.ars.usda.gov'}
LICENSE = re.compile(r'CC BY(?:-SA)? [234]\.0|CC0 1\.0|Public domain')
KEY = re.compile(r'[a-z0-9_]+')
LIMIT = 15_000_000
Image.MAX_IMAGE_PIXELS = 24_000_000
ENCODER = f'pillow-{pillow_version}-webp-v1'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def save(path, value):
    temp = path.with_suffix(path.suffix + '.tmp')
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    temp.replace(path)


def digest(data):
    return sha256(data).hexdigest()


def official(url, hosts):
    parsed = urlsplit(url)
    return parsed.scheme == 'https' and parsed.hostname in hosts and not (
        parsed.username or parsed.password or parsed.port not in (None, 443))


class ApprovedRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not official(newurl, ASSET_HOSTS):
            raise ValueError('Unapproved redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def inventory(catalog_path, variant_path, photos):
    catalog = read(catalog_path)
    extra = read(variant_path)
    rows = [*catalog['items'], *extra['roots']]
    rows.extend({**record, 'key': record['id']} for record in extra['variants']
                if record['id'] == record['shoppingKey'])
    return {row['key']: {'key': row['key'], 'nameAr': row['nameAr'], 'nameEn': row['nameEn'],
                         'category': row['categoryId'], 'queries': [row['nameAr'], row['nameEn']],
                         'covered': row['key'] in photos} for row in rows}


def discover(keys, work, rows):
    """Find bounded Commons leads; grants and identity remain unreviewed."""
    cache_path = work / 'discovered.json'
    cache = read(cache_path) if cache_path.exists() else {}
    for key in keys:
        if key not in rows:
            raise ValueError(f'Unknown catalog ID {key}')
        if key in cache:
            continue
        found = {}
        for term in rows[key]['queries']:
            params = {'action': 'query', 'format': 'json', 'formatversion': 2,
                      'generator': 'search', 'gsrnamespace': 6, 'gsrlimit': 3,
                      'gsrsearch': term + ' filetype:bitmap',
                      'prop': 'imageinfo', 'iiprop': 'url|timestamp|extmetadata',
                      'iiurlwidth': 320,
                      'iiextmetadatafilter': 'Artist|LicenseShortName|LicenseUrl'}
            request = Request('https://commons.wikimedia.org/w/api.php?' + urlencode(params),
                              headers={'User-Agent': 'MANZIL catalog photo review'})
            with build_opener(ApprovedRedirects()).open(request, timeout=15) as result:
                response = json.loads(result.read(750_000))
            if 'error' in response:
                code = response['error'].get('code', 'unknown')
                raise ValueError(f'Commons reported {code}; previously cached discovery retained')
            for page in response.get('query', {}).get('pages', []):
                if not page.get('imageinfo'):
                    continue
                info = page['imageinfo'][0]
                attrs = info.get('extmetadata', {})
                found[page['pageid']] = {
                    'id': f'commons_{key}_{page["pageid"]}', 'key': key,
                    'title': page['title'].removeprefix('File:'),
                    'author': unescape(re.sub('<[^>]*>', '', attrs.get('Artist', {}).get('value', ''))),
                    'license': attrs.get('LicenseShortName', {}).get('value', ''),
                    'licenseUrl': attrs.get('LicenseUrl', {}).get('value') or info.get('descriptionurl'),
                    'sourceRevision': info.get('timestamp'), 'sourceUrl': info.get('descriptionurl'),
                    'assetUrl': info.get('thumburl'), 'downloadAllowed': False,
                }
            time.sleep(1)
        cache[key] = list(found.values())
        save(cache_path, cache)
    print(f'{sum(len(values) for values in cache.values())} unapproved Wikimedia leads in the local cache')


def fingerprint(image):
    gray = image.convert('L').resize((9, 8), Image.Resampling.LANCZOS)
    pixels = list(gray.getdata())
    return sum((pixels[y*9+x] > pixels[y*9+x+1]) << (y*8+x)
               for y in range(8) for x in range(8))


def acquire(candidate, target, work, allow_download):
    if target.exists():
        if target.stat().st_size > LIMIT:
            raise ValueError("Oversized cached image")
        return target.read_bytes()
    if candidate.get('localFile'):
        item = (work / candidate['localFile']).resolve()
        if not item.is_relative_to(work) or item.stat().st_size > LIMIT:
            raise ValueError('Local file outside batch folder or oversized')
        data = item.read_bytes()
    elif allow_download and candidate.get('downloadAllowed') is True:
        url = candidate.get('assetUrl', '')
        if not official(url, ASSET_HOSTS):
            raise ValueError('Asset host needs separate approval')
        request = Request(url, headers={'User-Agent': 'MANZIL catalog photo review'})
        with build_opener(ApprovedRedirects()).open(request, timeout=20) as response:
            data = response.read(LIMIT + 1)
    else:
        return None
    if len(data) > LIMIT:
        raise ValueError('Oversized image')
    with Image.open(BytesIO(data)) as proof:
        if proof.format not in {'JPEG', 'PNG', 'WEBP'} or getattr(proof, 'n_frames', 1) != 1:
            raise ValueError('Unsupported or animated image')
        proof.verify()
    temp = target.with_suffix('.tmp')
    temp.write_bytes(data)
    temp.replace(target)
    return data


def reviewed(candidate):
    review = candidate.get('review', {})
    return all(review.get(key) is True for key in ('identity', 'visual', 'reuse')) and (
        isinstance(review.get('evidence'), str) and bool(review['evidence'].strip())
        and re.fullmatch(r'\d{4}-\d{2}-\d{2}', review.get('date', ''))
        and all(isinstance(candidate.get(k), str) and candidate[k].strip()
                for k in ('title', 'author', 'subject', 'sourceRevision'))
        and LICENSE.fullmatch(candidate.get('license', ''))
        and all(official(candidate.get(k, ''), SOURCE_HOSTS) for k in ('sourceUrl', 'licenseUrl')))


def derivatives(image, key, assets, cached, input_hash):
    if cached.get('encoder') == ENCODER and cached.get('inputSha256') == input_hash:
        rows = cached.get('sizes', [])
        if len(rows) == 2 and all((assets / Path(r['path']).name).is_file() and
            digest((assets / Path(r['path']).name).read_bytes()) == r['sha256'] for r in rows):
            return rows
    results = []
    for width, height in ((120, 80), (240, 160)):
        thumb = ImageOps.fit(image, (width, height), method=Image.Resampling.LANCZOS)
        buffer = BytesIO()
        thumb.save(buffer, 'WEBP', quality=84, method=6)
        data = buffer.getvalue()
        if len(data) > 21_000:
            raise ValueError('Thumbnail exceeds build budget')
        checksum = digest(data)
        name = f'photo-{key}-{width}-{checksum[:16]}.webp'
        (assets / name).write_bytes(data)
        results.append({'path': 'catalog-media/' + name, 'width': width,
                        'height': height, 'bytes': len(data), 'sha256': checksum})
    return results


def process(batch, work, catalog, public, allow_download):
    media = public / 'catalog-media'
    existing = read(media / 'product-photos.json')
    originals = work / 'originals'
    previews = work / 'previews'
    assets = work / 'optimized'
    for directory in (originals, previews, assets):
        directory.mkdir(exist_ok=True)
    state_file = work / 'state.json'
    previous = read(state_file) if state_file.exists() else {}
    state, approved = {}, {}
    known = {value['inputSha256']: key for key, value in existing.items()}
    similar = {}
    for key, value in existing.items():
        with Image.open(public / value['sizes'][1]['path']) as image:
            similar[key] = fingerprint(image)
    cards = []
    for candidate in read(batch):
        key, identifier = candidate.get('key', ''), candidate.get('id', '')
        if not KEY.fullmatch(key) or not KEY.fullmatch(identifier) or identifier in state:
            raise ValueError('Invalid or duplicate candidate ID')
        row = state[identifier] = {'key': key, 'status': 'discovered'}
        if key not in catalog or key in existing or candidate.get('rejected'):
            row.update(status='rejected', reason='Unavailable catalog ID or rejected in review')
        else:
            try:
                asset_id = digest(json.dumps([candidate.get('assetUrl'), candidate.get('localFile'),
                                             candidate.get('sourceRevision')]).encode())
                data = acquire(candidate, originals / asset_id, work, allow_download)
                if data:
                    checksum = digest(data)
                    row.update(status='downloaded', inputSha256=checksum)
                    with Image.open(BytesIO(data)) as source:
                        image = ImageOps.exif_transpose(source).convert('RGB')
                    preview = ImageOps.fit(image, (240, 160), method=Image.Resampling.LANCZOS)
                    preview.save(previews / (identifier+'.jpg'), quality=83)
                    phash = fingerprint(preview)
                    near = [p for p, value in similar.items() if (phash ^ value).bit_count() <= 4]
                    low_detail = ImageStat.Stat(preview.convert('L').filter(ImageFilter.FIND_EDGES)).stddev[0] < 11
                    row.update(width=image.width, height=image.height, perceptualHash=f'{phash:016x}',
                               nearDuplicates=near, lowDetail=low_detail, status='requires manual review')
                    if checksum in known or key in approved:
                        row.update(status='rejected', reason='Duplicate source or product')
                    elif (image.width >= 240 and image.height >= 160 and reviewed(candidate)
                          and candidate.get('expectedSha256') == checksum
                          and (not (near or low_detail) or candidate['review'].get('qualityNote'))):
                        sizes = derivatives(image, key, assets, previous.get(identifier, {}), checksum)
                        row.update(status='optimized', sizes=sizes, encoder=ENCODER)
                        keys = ('title', 'author', 'subject', 'sourceUrl', 'sourceRevision', 'license', 'licenseUrl')
                        approved[key] = {k: candidate[k] for k in keys}
                        approved[key].update(kind='generic-photo', sizes=sizes, inputSha256=checksum,
                            sourceAssetUrl=candidate.get('assetUrl'), reviewedAt=candidate['review']['date'],
                            identityEvidence=candidate['review']['evidence'],
                            changes='Cropped, resized and re-encoded as WebP')
                        known[checksum] = key
                        similar[key] = phash
            except HTTPError as error:
                row.update(status='requires manual review', reason=f'HTTP {error.code}')
                if error.code in (403, 429):
                    allow_download = False
            except (OSError, ValueError, Image.DecompressionBombError) as error:
                row.update(status='rejected', reason=str(error))
        preview_path = previews / (identifier+'.jpg')
        preview_tag = f'<img src="previews/{identifier}.jpg" alt="">' if preview_path.exists() else ''
        cards.append(f'<article>{preview_tag}<h2>{escape(key)}</h2><p>{escape(row["status"])}</p>'
                     f'<pre>{escape(json.dumps(row, ensure_ascii=False, indent=2))}</pre></article>')
        save(state_file, {**previous, **state})
    save(work / 'approved.json', approved)
    (work / 'review.html').write_text('<!doctype html><meta charset=utf-8><title>MANZIL photo review</title>'
        '<style>body{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:12px}'
        'article{padding:12px;background:#f2efe7}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style>'
        + '\n'.join(cards), encoding='utf-8')
    return approved


def integrate(approved, work, public, inventory_rows):
    manifest = public / 'catalog-media/product-photos.json'
    current = read(manifest)
    for key, value in approved.items():
        if key in current and current[key] == value:
            continue
        if key in current or key not in inventory_rows:
            raise ValueError(f'Cannot replace published product {key}')
        for row in value['sizes']:
            original = work / 'optimized' / Path(row['path']).name
            assert digest(original.read_bytes()) == row['sha256']
            shutil.copyfile(original, public / row['path'])
        current[key] = value
    save(manifest, current)
    mapping = {key: [row['path'] for row in value['sizes']] for key, value in current.items()}
    index = public / 'catalog-photo-index.js'
    temp = index.with_suffix('.tmp')
    temp.write_text('export const productPhotoPaths = Object.freeze('
                    + json.dumps(mapping, indent=2) + ');\n', encoding='utf-8')
    temp.replace(index)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--work', type=Path, required=True)
    parser.add_argument('--catalog', type=Path, default=Path('dist/catalog-v3.json'))
    parser.add_argument('--variants', type=Path, default=Path('dist/catalog-variants-v1.json'))
    parser.add_argument('--public', type=Path, default=Path('public'))
    parser.add_argument('--batch', type=Path)
    parser.add_argument('--fetch', action='store_true')
    parser.add_argument('--discover', nargs='+', metavar='KEY')
    parser.add_argument('--integrate', action='store_true')
    args = parser.parse_args()
    work = args.work.resolve()
    work.mkdir(parents=True, exist_ok=True)
    rows = inventory(args.catalog, args.variants, read(args.public / 'catalog-media/product-photos.json'))
    save(work / 'inventory.json', list(rows.values()))
    if args.discover:
        if len(args.discover)>5:
            parser.error('Select at most five products per discovery run')
        discover(args.discover, work, rows)
    if args.batch:
        approved = process(args.batch, work, rows, args.public, args.fetch)
        if args.integrate:
            integrate(approved, work, args.public, rows)
        print(f'{len(approved)} distinct photographs prepared from this batch')
    else:
        print(f'{len(rows)} catalog records inventoried')


if __name__ == '__main__':
    main()
