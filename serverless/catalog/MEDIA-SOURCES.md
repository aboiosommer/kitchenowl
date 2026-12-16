# MANZIL catalog media source and licensing register

The priority change starts with 14 original, reusable **category illustrations**. These illustrations cover 1,251 of the 1,855 existing generic catalog entries by category. The other 604 retain their category icon. No exact commercial package or household photo is carried in this release, and the illustrations never identify a brand or barcode.

## Source register

| Source | Scope and rights | Release treatment |
| --- | --- | --- |
| MANZIL original artwork | Original SVG illustrations authored for this repository. Track attribution and the repository AGPL-3.0 license in the generated manifest. | Included. No external image requests. |
| Open Food Facts | Database exports are licensed separately from individual database contents. Product images are offered under CC BY-SA 3.0 and may depict artwork with separate rights. The API asks for an app-identifying User-Agent and currently documents 15 product reads and 10 search requests per minute per IP. Its documentation advises against search-as-you-type. | No imports. A future image must be checked individually for exact GTIN, provenance, packaging rights, attribution and treatment of adaptations. Keep any licensed public database extract separate from private household data. Kuwait coverage has not been measured. |
| Open Beauty Facts and Open Products Facts | These related projects are described as experimental or specific APIs, distinct from the core food database. | No imports. Non-food product coverage and applicable rights remain to be measured. |
| Verified by GS1 | The public verification service can return brand, net content, country and image links when provided. Public terms allow up to 30 individual queries per 24 hours for internal use. | Corroborate internally. Public redistribution of query results is prohibited. |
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

## Kuwait commercial image pilot

Review date 2026-12-15. The reviewed sources yielded **zero approved Kuwait-market commercial photos**. The target remains 100–300 variants, subject to exact package and rights evidence. These results describe the reviewed examples, and underlying source coverage remains unmeasured. The generic artwork count is separate from the commercial pilot.

| Source or example | Verified finding | Pilot disposition |
| --- | --- | --- |
| Open Food Facts publisher export | The free Parquet export includes GTIN, brand, country tags, quantity, package information and per-image metadata. Its country tags are useful for triage. The photo license is separate from the data licenses and may leave packaging rights unresolved. The exact-product endpoint could not be independently retrieved from this environment. [Publisher export](https://huggingface.co/datasets/openfoodfacts/product-database) · [Photo rights](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/) | Candidate discovery. Any extract selected for publication requires applicable data license compliance, plus per-photo verification and rights review. |
| KDD Kuwait eShop | The manufacturer lists product names and package sizes on its Kuwait storefront. No media reuse grant was identified for the reviewed storefront images. [Manufacturer storefront](https://eshop.kddc.com/) | Useful market evidence. Request rights-cleared pack shots and brand-owner GTINs from the manufacturer. |
| Manufacturer press libraries | Nestlé links a separate Creative Commons media collection and restricts incorporating ordinary website content. Kraft Heinz limits downloads to accredited media or prior written approval. PepsiCo Foodservice specifies authorized customers and distributors. [Nestlé image library](https://www.nestle.com/media/images-video) · [Nestlé copyright terms](https://www.nestle.com/info/copyright) · [Kraft Heinz downloads](https://www.kraftheinzcompany.com/pressroom/downloads.html) · [PepsiCo asset library](https://www.pepsicomarketinghub.com/asset-library) | No cleared Kuwait SKU. Check the individual item and intended use independently even when an image is downloadable. |
| Unilever press assets | The owner permits use of images on the specific media page without permission. Reviewed product images are group and lifestyle shots. The page does not establish an exact Kuwait-market GTIN for an individual package. [Unilever media assets](https://www.unilever.com/news/press-and-media/media-assets/) | Consider only an asset that can be matched to an exact package and whose grant covers the intended thumbnail and distribution. |
| Wikimedia Commons Almarai example | Challiyan released a photograph of a Dubai juice shelf under CC BY-SA 4.0. The file does not establish an exact Kuwait package. Wikimedia also documents separate restrictions related to depicted packaging. [Photograph and license](https://commons.wikimedia.org/wiki/File:Fruit_juices_in_bottles.jpg) · [Commons packaging policy](https://commons.wikimedia.org/wiki/Template:Packaging) | Exclude this image. File-specific licenses can provide a starting point for review. |
| Open Prices | The publisher offers ODbL observations and CC BY-SA 4.0 proof images. Receipts and price-tag images document a dated observation and can help corroborate location when a barcode is attached. [Publisher dataset card](https://huggingface.co/datasets/openfoodfacts/open-prices) · [Proof and location model](https://openfoodfacts.github.io/open-prices/topics/core/) | Potential market evidence only. No receipt, shelf or price-tag images are treated as publishable pack shots. |

### Acceptance for each published photograph

1. Capture or obtain the manufacturer-provided GTIN for the exact unit of sale. Validate the checksum and normalize to GTIN-14. Keep the original printed value and verify brand, product variant, formulation where relevant, net content, unit, pack count and package configuration against the physical package or a brand-owner record. Treat each new configuration independently. A valid checksum and prefix alone cannot establish the product or its Kuwait availability. For internal corroboration, the free Verified by GS1 service allows up to 30 individual queries per 24 hours and its terms prohibit redistribution of the query results. [GS1 GTIN standard](https://ref.gs1.org/standards/gtin-management/) · [GS1 prefix guidance](https://support.gs1.org/support/solutions/articles/43000734188) · [Verified by GS1 terms](https://www.gs1.org/docs/verified-by-gs1/public-verified-by-gs1-tou.pdf#page=1)
2. Record Kuwait distribution evidence, such as a dated local shelf observation or manufacturer listing for the same package. An official local listing without the exact barcode can corroborate market presence when independent package evidence connects the listing to the barcode.
3. Save the original asset source, named image rights holder, creator credit, granted use, date and any mandatory notices. Rights must cover the entire visual including relevant packaging artwork, public Hosting and redistribution in the repository if the asset is checked in. Document thumbnail edits and preserve the photo license, including ShareAlike obligations when applicable. For commissioned or self-captured shots, establish the photographer's grant and review depicted packaging rights separately. [Open Food Facts rights guidance](https://openfoodfacts.github.io/openfoodfacts-server/api/tutorials/license-be-on-the-legal-side/) · [Creative Commons 3.0 deed](https://creativecommons.org/licenses/by-sa/3.0/)
4. Publish only the approved product-specific thumbnail. Retain the original evidence separately from access-controlled household data. Use a content-hashed same-origin WebP thumbnail with fixed layout dimensions, native lazy loading and async decoding. Track approval and rejection counts separately from generic illustration coverage. At 20 KB per approved file, 100–300 thumbnails would use about 2–6 MB of static storage.

### Local intake validation

Run `node catalog/commercial-media.mjs` for the current empty pilot manifest. For a reviewed local batch, run `node catalog/commercial-media.mjs path/to/intake.json`. The command writes the validated manifest to standard output only. A rejected record fails the entire batch. The validator uses the generated generic catalog as the reference for linked IDs and keeps category artwork separate.

The intake JSON is an array. Each record contains the following keys.

| Key | Required contents |
| --- | --- |
| `genericId` | Existing MANZIL catalog key. |
| `product` | Canonical 14-digit `gtin`, `market: "KW"`, `brand`, `nameAr`, `nameEn`, `variant` (empty when there is none), `netQuantity`, `netUnit` (`g`, `kg`, `ml`, `l` or `each`), `packCount`, and `packageType`. |
| `productEvidence` | The same package identity fields as `product`, without the names, plus `kind: "brand-owner"` or `"physical-package"` and a `source` reference. |
| `photo` | `original` provenance reference, `creator` attribution, `package` containing the same package identity fields as `product` without the names, and its independent `rights` grant. |
| `packagingRights` | Independent rights grant for the packaging shown in that photo. |
| `reviewDate` | Review date in ISO `YYYY-MM-DD` form. |
| `thumbnail` | `file`, `width`, `height`, `bytes` and lowercase `sha256`. |

Each grant records `holder`, `license` and an `evidence` reference, with `publicHosting`, `repositoryRedistribution` and `thumbnailAdaptation` all `true`. Accepted licenses are CC0 1.0, CC BY 4.0, CC BY-SA 3.0, CC BY-SA 4.0 and `written-permission`. Use the SPDX spelling for CC licenses. A reference is an HTTPS source or an opaque `evidence:...` identifier for a separately maintained review record. Private evidence references are omitted from the generated manifest. The validator checks the completeness and consistency of a reviewed intake record. The reviewer must substantiate the original photograph, license scope and package claims before recording them.

Place each approved thumbnail beside the intake JSON. Name it `gtin-<GTIN-14>-<first-16-SHA-256-characters>.webp`. Use static WebP, 64–640 pixels on each side, with a maximum encoded size of 25 KiB. Strip embedded metadata and color profiles before calculating SHA-256. The validator checks the container and frame, and decodes the whole image offline with installed Playwright Chromium. Set `MANZIL_CHROME` to the path to a local Chrome executable when using that installation. [WebP container specification](https://developers.google.com/speed/webp/docs/riff_container)

The intake creates neither new catalog IDs nor published files. The generated paths use the `commercial-media/` prefix for a future reviewed publish step.
