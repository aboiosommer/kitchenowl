# MANZIL V2.5 release readiness

The V2.4 roster deployment is accepted. Retain both users, their roles, existing records and signed-in tenant boundaries. The first V2.5 increment is Hosting-only. Firestore Rules and indexes, Auth, IAM and Cloud Billing are outside that deployment.

Before promotion, obtain the exact tested build, verify its GitHub workflows and confirm the current release and security configuration. After Hosting deploy, match every live asset, verify a newly active service worker, and recheck anonymous denial, account and membership metadata, data preservation, and unlinked Spark billing. If the shell fails, restore Hosting release `1797431870620000`. Retain roster-required authority and current Firestore Rules.

The bilingual, taxonomy, photography, barcode, finance and push increments each require their own evidence. Keep physical camera verification and external push provisioning independent. Experimental Arabic OCR remains disabled.

## Verified production increment

Hosting-only release `1797439776099000`, version `23f859fc3f5aac49`, deploys [8370ce4](https://github.com/aboiosommer/kitchenowl/commit/8370ce47ffda31c1d929f1ba87c17fd3a05beaed). The release passed CI and live HTTPS, worker, access, billing and record checks. Continued release work starts from the independently gated V2.5 sequence. The preceding version `e7652b6e23845ff0` remains the Hosting rollback anchor.

## Verified bilingual increment

Hosting release `1797468634313000`, version `b8fa1b3505ed6344`, deploys [1d85f00](https://github.com/aboiosommer/kitchenowl/commit/1d85f00f0dd17a01217add03342d118ea93d7951). Restore Hosting release `1797439776099000`, version `23f859fc3f5aac49`, if the language shell needs rollback. Retain roster-required authority and the existing Rules, Auth, indexes, and billing state. The English shell, Arabic fallback, and offline preference were verified on the production HTTPS address.

## Product photography release gate

The first photograph batch is Hosting-only. The catalog ID file must match the bilingual release byte-for-byte. Verify the exact live assets and credit page, anonymous Firestore denial, the approved roster revision, both account identities, household record revisions, and unlinked billing. Rehearse changing the worker between the photo shell and its predecessor.

If the photo shell needs rollback, restore primary Hosting release `1797468634313000`, version `b8fa1b3505ed6344`. Retain the existing Firestore Rules and roster-required authority. Photograph asset paths include their derivative content hashes. Future brand and package mapping requires its own verified commercial data.

Hosting-only release `1797471442796000`, version `4e83e4fcffcdae2e`, is live. HTTPS matched all 69 assets to [f57a950](https://github.com/aboiosommer/kitchenowl/commit/f57a950faff776939e3b25cabeaf736dd09df7d1). The preceding shell and the photo shell exchanged offline successfully in Chromium and WebKit. Guest reads returned 403. Both Auth identities, the approved Owner and Administrator roster, 152 protected record revisions, Firestore Rules and index readiness matched the prior checks. Cloud Billing is disabled and unlinked. [QA evidence](V25_QA_REPORT.md)

## Verified variant release

Hosting release `1797488031089000`, version `6fbbfb6c52742d73`, serves [07682bc](https://github.com/aboiosommer/kitchenowl/commit/07682bc57b9201f2a0456709cfef91cd6a925052). Roll back the Hosting shell to `1797471442796000`, version `4e83e4fcffcdae2e`, from the primary site's release history. Keep Firestore Rules and the existing roster. The worker rollback and re-upgrade passed in Chromium and WebKit with the exact static builds.

## Staged features

- The [barcode scanner candidate](https://github.com/aboiosommer/kitchenowl/commit/1e513aa9fb7d7d4979c792c00fff6eabb3e9bc3c) includes the lazily loaded ZXing decoder, manual lookup and an immutable, private mapping transaction. Its standard Hosting build excludes the decoder. Physical iPhone camera acceptance is required before production promotion. The camera-only HTTPS preview has an explicit expiry and no Auth or Firestore client. The existing live Hosting release and billing passed independent checks after preview deployment. [Procedure](https://github.com/aboiosommer/kitchenowl/blob/1e513aa9fb7d7d4979c792c00fff6eabb3e9bc3c/serverless/BARCODE_ACCEPTANCE.md)
- The local manual-finance candidate `9e238d3` validates malformed receipt rows. Release gates include independent Auth and Rules testing, monthly and per-store integer-fils totals, void and correction attribution, deduplication, and exact-package price reconciliation. Arabic OCR remains experimental.
- Eight synthetic Web Push prototype checks passed for enrollment, dispatch, retries, revocation, quiet hours and the worker. An approved provider and scoped notification projection, synthetic endpoint verification and physical Home Screen delivery remain release dependencies. [Push feasibility](PUSH_FEASIBILITY.md)

## Verified Kuwait photo increment

The [Kuwait candidate](https://github.com/aboiosommer/kitchenowl/commit/ae4be92fb7a7bb051825b89be07318b441a67879) passed all applicable workflows, 37 automated tests, eight browser workflows and 1,056 mobile checks. The exact prior and current shells passed offline rollback and upgrade in Chromium and WebKit. Production release `1797500320362000` matched 90 HTTPS assets and verified all 28 photo records, 86 varieties and 79 English subcategory names. Both Auth identities, the approved roster, the protected record fingerprints, Firestore Rules and disabled, unlinked billing retained their verified values. The rollback anchor is `1797488031089000`. [QA and market evidence](catalog/KUWAIT_VISUAL_ROLLOUT.md)

## Verified second Kuwait photo increment

Hosting release `1797501193473000`, version `cea46b25439d5176`, matched 94 HTTPS assets to [7c794e0](https://github.com/aboiosommer/kitchenowl/commit/7c794e01961fb79e7b91f6639942ba0d64338346). Roll back only the Hosting site to release `1797500320362000`, version `17a9a2065537ebb9`. Chromium and WebKit both passed exact-shell rollback and offline re-upgrade. The roster fingerprints, two Auth identities, protected record revisions, Rules, signup control and billing state matched before and after.

## Verified V2.6 barcode rollout

The owner confirmed Safari and Home Screen camera acceptance on iOS 27.2.1 (24B156), printed digit matching and GTIN validation. The independent candidate passed 42 automated tests, ten browser workflows and 1,056 screen checks. GitHub feasibility, build and security workflows passed. The staged rules release was verified before Hosting deployment. After Hosting release `1797521766069000`, all 99 HTTPS artifacts, guest denial, worker activation, offline loading, account identities, roster roles, 152 protected record revisions and disabled, unlinked Spark billing were rechecked.

In Hosting history, restore `1797501193473000` for an interface rollback. Keep compatible additive rules and any private barcode mappings. Chromium and WebKit passed the offline rollback and upgrade rehearsal. [Acceptance](BARCODE_ACCEPTANCE.md) · [QA](V26_QA_REPORT.md)
