# MANZIL V2.5 release readiness

The V2.4 roster deployment is accepted. Retain both users, their roles, existing records and signed-in tenant boundaries. The first V2.5 increment is Hosting-only. Firestore Rules and indexes, Auth, IAM and Cloud Billing are outside that deployment.

Before promotion, obtain the exact tested build, verify its GitHub workflows and confirm the current release and security configuration. After Hosting deploy, match every live asset, verify a newly active service worker, and recheck anonymous denial, account and membership metadata, data preservation, and unlinked Spark billing. If the shell fails, restore Hosting release `1797431870620000`. Retain roster-required authority and current Firestore Rules.

The bilingual, taxonomy, photography, barcode, finance and push increments each require their own evidence. Keep physical camera verification and external push provisioning independent. Experimental Arabic OCR remains disabled.

## Verified production increment

Hosting-only release `1797439776099000`, version `23f859fc3f5aac49`, deploys [8370ce4](https://github.com/aboiosommer/kitchenowl/commit/8370ce47ffda31c1d929f1ba87c17fd3a05beaed). The release passed CI and live HTTPS, worker, access, billing and record checks. Continued release work starts from the independently gated V2.5 sequence. The preceding version `e7652b6e23845ff0` remains the Hosting rollback anchor.

## Verified bilingual increment

Hosting release `1797468634313000`, version `b8fa1b3505ed6344`, deploys [1d85f00](https://github.com/aboiosommer/kitchenowl/commit/1d85f00f0dd17a01217add03342d118ea93d7951). Restore Hosting release `1797439776099000`, version `23f859fc3f5aac49`, if the language shell needs rollback. Retain roster-required authority and the existing Rules, Auth, indexes, and billing state. The English shell, Arabic fallback, and offline preference were verified on the production HTTPS address.
