# Commercial catalog architecture and release gates

The generic catalog is the stable identity layer. A package belongs to a generic family and derives its category and subcategory IDs from that family. An independently reviewed GTIN, when available, identifies the package for scanner lookup. Keep bilingual names, manufacturer, brand, variant, quantity, unit and pack count with the package. Keep market and price observations and photo grants in separate evidence records. Use integer fils and explicit retailer, market and observation date for any price.

The private household mapping has lookup priority. Verified lookup uses a lazy same-origin request. Generic quick-add, favorites and the 1,855 IDs retain their existing paths. For future browse views, fetch only the current category shard and render one page at a time. For scanner growth, partition the registry by a stable subset of the normalized GTIN. Validate partitions and public byte counts at build time. The 250, 1,000 and 5,000 milestones track approved package identities.

Use a square pack-shot presentation with a neutral frame, natural orientation and package edges in view. Offer 120 and 240 pixel thumbnails according to context and reserve space before lazy loading. Use a neutral icon when image rights are pending. Category visuals should represent the whole section. Show a price only with dated evidence and permitted publication. Keep package filters and generic quick-add independently usable.

Run node catalog/review-partner-packages.mjs intake.json catalog-v3.json review.json in a review workspace. Supply imageGrants separately from packages. Family, bilingual identity, exact evidence, market, date, size, price and rights validation determine a staging decision. An operator reviews publication separately. The intake produces no network or Firestore writes.

Run tests/catalog-worker-upgrade.mjs with MANZIL_WORKER_BASELINE pointing at the verified previous Hosting build. It checks mixed asset rejection, candidate takeover, network loss with a fresh tab and rollback. The update waits for the controller's release identifier and exact cached bytes. Installation validates SHA-256 digests without eagerly caching catalogs or photos.

## Current discovery implementation

The shipped dialog requests the small registry on opening and renders at most 12 results per page. It features category and brand selectors and bilingual search including variety, size and barcode. Package facts are displayed separately from the generic quick-add and generic favorite actions. With no licensed commercial pack shots in the registry, package cards use neutral icons. The category preview uses one existing licensed thumbnail on selection. Keep these independent from bulk supplier onboarding, exact pack photography and verified price history. [Coverage](KUWAIT_CATALOG_COVERAGE.md)
