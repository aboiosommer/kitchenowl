import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw
from catalog.photo_pipeline import digest, integrate, process, read, save


class PhotoPipelineCase(unittest.TestCase):
    def test_review_duplicate_resume_and_integration(self):
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            public = work / 'public'
            media = public / 'catalog-media'
            media.mkdir(parents=True)
            save(media / 'product-photos.json', {})
            rows = {'fixture_peach': {}, 'fixture_berry': {}}
            source = work / 'synthetic.png'
            image = Image.new('RGB', (320, 230), '#eee8dc')
            draw = ImageDraw.Draw(image)
            draw.rectangle((10, 20, 310, 220), fill='darkgreen')
            draw.ellipse((70, 40, 245, 192), fill='salmon')
            image.save(source)
            item = dict(id='synthetic_peach', key='fixture_peach', localFile=source.name,
                        title='Synthetic test', author='Synthetic test', subject='Synthetic test',
                        sourceRevision='test', license='Public domain',
                        sourceUrl='https://www.ars.usda.gov/oc/images/image-gallery/',
                        licenseUrl='https://www.ars.usda.gov/oc/images/copyright/')
            batch = work / 'batch.json'
            save(batch, [item])
            self.assertEqual(process(batch, work, rows, public, False), {})
            self.assertEqual(read(work / 'state.json')[item['id']]['status'], 'requires manual review')
            item.update(expectedSha256=digest(source.read_bytes()), review=dict(
                identity=True, visual=True, reuse=True, date='2026-12-17',
                evidence='Synthetic positive test', qualityNote='Synthetic shape'))
            other = {**item, 'key': 'fixture_berry', 'id': 'copy'}
            save(batch, [item, other])
            approved = process(batch, work, rows, public, False)
            self.assertEqual(set(approved), {'fixture_peach'})
            self.assertEqual(read(work / 'state.json')['copy']['status'], 'rejected')
            files = list((work / 'optimized').iterdir())
            times = [file.stat().st_mtime_ns for file in files]
            self.assertEqual(process(batch, work, rows, public, False), approved)
            self.assertEqual([file.stat().st_mtime_ns for file in files], times)
            integrate(approved, work, public, rows)
            index = (public / 'catalog-photo-index.js').read_bytes()
            integrate(approved, work, public, rows)
            self.assertEqual((public / 'catalog-photo-index.js').read_bytes(), index)
            self.assertEqual(read(media / 'product-photos.json'), approved)


if __name__ == '__main__':
    unittest.main()
