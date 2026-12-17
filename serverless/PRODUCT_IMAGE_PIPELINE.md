# Product image pipeline

Run this tool from `serverless` with local Python and Pillow after `npm run build`. Use a batch workspace outside the repository for source files and review decisions.

```powershell
python catalog/photo_pipeline.py --work C:/Temp/manzil-media
python catalog/photo_pipeline.py --work C:/Temp/manzil-media --batch C:/Temp/manzil-media/batch.json
```

The first command exports uncovered IDs and separate Arabic and English discovery queries. Enter source observations in the batch file as an array. Each entry needs a stable `id`, catalog `key`, and either a `localFile` relative to the batch workspace or an `assetUrl`. `--fetch` is opt-in. It requires `downloadAllowed: true` for each trusted publisher source. A denied or rate-limited response stops network acquisition for that run.

The run opens only bounded JPEG, PNG and WebP input and creates a local `review.html` with review crops, cryptographic hashes, near-duplicate hints and detail flags. Reuse the same workspace to resume. The state uses an atomic checkpoint and retains acquired input files. Perceptual similarity indicates possible duplicates. Product identity, mixed products, packaging, overlays and the grant require manual review.

After review, fill `expectedSha256` from the inspected bytes plus `title`, `author`, `subject`, `license`, `licenseUrl`, `sourceUrl` and `sourceRevision`. Set `review.identity`, `review.visual` and `review.reuse` to true only after checking each gate. Include `review.evidence` and an ISO `review.date`. Supply `review.qualityNote` for a documented interpretation of a similarity or detail flag. You can explicitly set `rejected: true`. Exact duplicates and existing product assignments are held. No commercial packaging is eligible in this command.

Re-run with `--integrate` on the reviewed batch to install WebP assets, provenance and the photo index into an isolated checkout. Run the existing catalog-media checks and normal Hosting gates before release. Production publication is verified separately.

## Kuwait retail sources

Run `python catalog/photo_pipeline.py --work /tmp/manzil-review --discover '*'` for all packs or supply a brand, Arabic or English text, GTIN or verified generic ID. This replaces Commons discovery. The local source list in catalog/kuwait-photos.json contains the original 25 leads. The separate retail/kw-*.json review files add 475 leads from LuLu Kuwait, City Hypermarket and Salwa Co-op. Search by category in Arabic or product name in English. Store item codes remain provisional. Run node --test tests/retail-review.test.mjs to check the combined inventory. Only the original registry enters the application build. The output kuwait-discovered.json is for review only. No query is sent to a retailer. Keep legacy licensed generic media and their credits separate.

A matching GTIN and an exact retailer page in verified-packages.json are required before marking a row manzil_package. Check size, variant and count manually. The scanner offers an external photo link on verified public matches only. Opening it contacts the retailer image host. No automatic request, hosting copy or offline caching of retailer images is enabled. Run node --test tests/kuwait-photos.test.mjs and python -m unittest discover -s tests -p photo_pipeline_test.py before release.
