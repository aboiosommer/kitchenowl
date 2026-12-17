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

Use --discover KEY with up to five uncovered IDs for bounded Commons metadata lookup and cached bilingual results. Each lead starts with download disabled. Save reviewed candidates into the batch array and verify the actual license disclosure on the source page. [Commons API](https://commons.wikimedia.org/wiki/Commons:API)
