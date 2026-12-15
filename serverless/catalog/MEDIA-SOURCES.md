# MANZIL catalog media source and licensing register

The priority change starts with 14 original, reusable **category illustrations**. These illustrations cover 1,251 of the 1,855 existing generic catalog entries by category. The other 604 retain their category icon. No exact commercial package or household photo is carried in this release, and the illustrations never identify a brand or barcode.

## Source register

| Source | Scope and rights | Release treatment |
| --- | --- | --- |
| MANZIL original artwork | Original SVG illustrations authored for this repository. Track attribution and the repository AGPL-3.0 license in the generated manifest. | Included. No external image requests. |
| Open Food Facts | Database exports are licensed separately from individual database contents. Product images are offered under CC BY-SA 3.0 and may depict artwork with separate rights. The API asks for an app-identifying User-Agent and currently documents 15 product reads and 10 search requests per minute per IP. Its documentation advises against search-as-you-type. | No imports. A future image must be checked individually for exact GTIN, provenance, packaging rights, attribution and treatment of adaptations. Keep any licensed public database extract separate from private household data. Kuwait coverage has not been measured. |
| Open Beauty Facts and Open Products Facts | These related projects are described as experimental or specific APIs, distinct from the core food database. | No imports. Non-food product coverage and applicable rights remain to be measured. |
| Verified by GS1 | Public verification service offers 30 individual queries per day and can return brand, net content, country and image links when available. Access to the result does not grant image redistribution rights. | Use for metadata corroboration only if appropriate. No integration or image ingestion. |
| KDD and other manufacturer media | Official KDD pages establish a Kuwait-market product range. No redistribution grant for the reviewed product images was identified. Almarai terms restrict copying, derivative works and automated collection and require permission for trademark use where stated. | Commercial photographs are deferred until scope and reuse permission are documented for a specific image and market package. |
| Retailer catalog photos | A product page or price listing does not establish a redistribution license. | No scraping or hotlinks. Ingest only if explicit reuse terms, exact package match and source are recorded. |
| Icon libraries | Lucide documents ISC for most icons and MIT for its Feather-derived icons. Both require their copyright and permission notices on redistribution. | Neither collection is bundled for this change. Existing MANZIL category icons are reused as fallbacks. |
| Household private photos | A separate access-controlled image store would be needed for secure multi-device delivery. Cloud Storage for Firebase requires Blaze under the current provider policy. | No upload or promotion into the shipped image catalog. No image bytes in Firestore. |

Official sources for the register

- [Open Food Facts API, license and request limits](https://openfoodfacts.github.io/openfoodfacts-server/api/)
- [Open Food Facts license guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/)
- [Creative Commons Attribution-ShareAlike 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
- [Open Food Facts related product databases](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/scanning-cosmetics-pet-food-and-other-products/)
- [Verified by GS1 query limits](https://support.gs1.org/support/solutions/articles/43000734070/)
- [GS1 GTIN management standard](https://ref.gs1.org/standards/gtin-management/)
- [KDD official product range](https://kddc.com/)
- [Almarai website terms](https://www.almarai.com/en/terms-and-conditions)
- [Lucide license and notices](https://lucide.dev/license)
- [Firebase Storage billing requirements](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)

## Asset and performance record

Every illustrated category uses its stable catalog category ID. The file name includes the first 16 characters of its SHA-256 content hash. The full hash, dimensions, byte size, attribution, local source, verification date, version and fallback reference are recorded in `public/catalog-media/manifest.json`. Its `productId` is explicitly empty because the relationship is to a category. The art is 160 × 104 SVG and totals 14,693 bytes across all 14 images. The same vector scales to mobile and desktop densities, so no larger raster or responsive variant is required. Each image falls below the 10–25 KB raster budget.

A catalog card reserves space for the image and category icon. Native lazy loading and async decoding keep the actual image off startup. The icon remains visible until successful load and remains in place if delivery fails. The files are same-origin and should be copied into Hosting output separately from the offline-shell precache. The hosting cache can treat hashed paths as immutable while the shell and manifests retain their normal update behavior. The 14,693-byte figure is a cold asset budget before compression and request overhead. It excludes the rest of the site. These SVGs use only internal paint references, with no scripts, external references, or installed image package.

For comparison, an optional commercial archive of 100 individually verified 20 KB thumbnails would use about 2 MB of static Hosting storage. A fully cold 28-image page at that size would transfer about 560 KB before other requests. Firebase Hosting currently gives Spark 10 GB storage and 10 GB per month of data transfer. Both CDN cache hits and misses count for transfer. Browser-cached images that do not require a new request avoid that transfer. Keep commercial coverage separate from generic illustration coverage. [Firebase Hosting quotas](https://firebase.google.com/docs/hosting/usage-quotas-pricing) · [Cache behavior](https://firebase.google.com/docs/hosting/manage-cache)

## Rebuild and verify

Run from the MANZIL `serverless` directory.

```powershell
node catalog/media.mjs
node --test tests/catalog-media.test.mjs
```

When a commercial photo is eventually approved, associate its asset with a verified exact commercial package and barcode rather than replacing this category illustration. Record the creator and rights holder, source and license URLs, derivative status, verification date, dimensions, bytes and both content hash and asset version. Check product size, pack count and region against the physical package. Keep the generic visual when there is any mismatch.
