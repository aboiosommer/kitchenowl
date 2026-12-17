# Product image provenance

The production baseline has 14 original category SVG illustrations and zero product photographs. Illustration coverage and distinct asset count are different measures. The existing commercial research register contains 13 package candidates and zero cleared commercial images. The 14 illustrations cover 1,251 existing products. The other 604 use category icon fallbacks. The separate [candidate register](https://github.com/aboiosommer/kitchenowl/blob/manzil/v25-catalog-photo-intake/serverless/catalog/commons-photo-candidates-v25.json) has 111 metadata-reviewed leads for 20 generic products. Each still needs visual identity and rights clearance.

For each accepted asset, record the generic or exact commercial package ID, source file page, author, license and attribution requirements, identity evidence, any transformations, SHA-256, thumbnail bytes and derivative URL. Use a generic photograph only when the actual variety is identified. A manufacturer or retailer listing can confirm Kuwait-market package identity. Review photo, packaging and attribution rights separately. Distinct red, white and yellow onion photos require visibly correct specimens and separate source checks.

Publish only local, content-addressed WebP thumbnails. Lazy load below-the-fold images with a stable original illustration fallback. Keep search and quick-add independent of image downloads. Report published commercial photography, generic photography, illustration coverage and placeholders separately.

[Wikimedia Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia) · [Red onion candidates](https://commons.wikimedia.org/wiki/Category:Red_onions) · [Open Food Facts licensing](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/) · [Existing package evidence](catalog/COMMERCIAL_EVIDENCE.md)

## First onion file leads

Wikimedia Commons lists distinct red, white, and yellow onion photographs and their licenses. These are source leads for the next increment. No copy or derivative is served by the current Hosting release.

- Red onion, attributed to the source author with CC BY-SA 4.0 conditions. [Three whole red onions](https://commons.wikimedia.org/wiki/File:Three_whole_red_onions.jpg)
- White onion, attributed to the source author under CC BY 2.0. [White onions](https://commons.wikimedia.org/wiki/File:White_onions.jpg)
- Yellow onion, identified in the source description and designated CC0 for non-US reuse. [YellowOnions](https://commons.wikimedia.org/wiki/File:YellowOnions.jpg)

## Independently scoped photograph batch

The first batch was selected after visual inspection of all 111 Commons candidates and two original USDA Agricultural Research Service files. Eighteen generic or legacy-variety product IDs have approved photographs. Sixteen were sourced through Commons and two directly through USDA ARS. The approved set represents grocery products and contains zero branded package matches.

The manifest records titles, credits, source pages, licenses, source revisions where available, the downloaded input digest, and both responsive derivative hashes. The app has a bilingual entry point to published credits. Each derivative retains the rights terms of its source. Image cropping, framing and encoding are disclosed there.

[Candidate dispositions](catalog/PHOTO_REVIEW_V25.md) · [Approved provenance manifest](public/catalog-media/product-photos.json) · [USDA ARS usage policy](https://www.ars.usda.gov/oc/images/copyright/) · [Wikimedia Commons reuse guidance](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia)

## Verified production coverage

Hosting release `1797471442796000` publishes 18 generic grocery photos (16 Commons, two USDA) and 36 local WebP derivatives. Their combined asset weight is 122,486 bytes. All derived file bodies matched the reviewed build over HTTPS, with immutable caching. The original 14 category illustrations still cover unpictured products and provide fallbacks for failed requests. The catalog continues to use the same 1,855 original product IDs. The release contains zero exact commercial package photographs. [Public credits](https://manzil-bdcbf.web.app/photo-credits.html) · [Review ledger](catalog/PHOTO_REVIEW_V25.md)

The independent varieties release `1797488031089000` added four visually verified onion photos, covering red, white, yellow and pearl. It serves 22 photos across 18 generic products and four additive variants, and 44 responsive derivatives totaling 143,246 bytes. All photo files have immutable caching and their provenance is available in the public credit page. Commercial package coverage remains zero. [Production credits](https://manzil-bdcbf.web.app/photo-credits.html)
