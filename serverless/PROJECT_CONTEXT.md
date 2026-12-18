# MANZIL project context

## 18 December catalog and iPhone releases

The iPhone authentication increment ran from [5408ee3](https://github.com/aboiosommer/kitchenowl/commit/5408ee3c185ae910768dc7732359a30a323f029a) on Hosting release `1797578071477000`. The owner confirmed that a remembered session survived dismissal and relaunch from the same Home Screen icon and ended after explicit sign-out. Native Passwords autofill styling still awaits physical Safari verification. See [iPhone acceptance](IPHONE_AUTH_ACCEPTANCE.md).

The current Hosting release is `1797579572847000`, version `ef1bf57b4d5ce47a`, from [7949112](https://github.com/aboiosommer/kitchenowl/commit/79491129017a676a4a4b957d5e73de11af065ee2). It adds 35 generated original category compositions and eight confirmed Kuwait dairy and bakery packages. Coverage is 23 of 23 main categories and 26 of 79 subcategories. The 36 licensed generic product photos are distinct from category images. There are 11 commercial registry entries overall, and zero approved exact pack shots. [Coverage](catalog/KUWAIT_CATALOG_COVERAGE.md) [Pilot](catalog/KUWAIT_DAIRY_BAKERY_PILOT.md)

The catalog candidate passed 45 automated checks, 12 browser workflows and both browser worker upgrade and rollback tests. All 183 deployed files matched via HTTPS. Public Chromium and WebKit guest startup and offline reload passed. The release changed Hosting only. Protected records, Auth fingerprint, role assignments, Rules release, and disabled and unlinked billing were verified. The separate manual finance candidate passed 21 synthetic Rules and finance tests and remains outside this release. Push and Arabic OCR remain gated.

To roll back the catalog, restore release `1797578071477000` in the existing Hosting site's release history. For an authentication rollback, restore `1797576451031000`. Check both browsers again for the expected active service worker, offline sign-in shell, and guest denial on protected data. Preserve production Rules, accounts and roster.

## Current production and development

MANZIL is an Arabic-first household PWA in `aboiosommer/kitchenowl/serverless`. The production branch is `manzil/serverless-firebase`, the existing Hosting site is `manzil-bdcbf`, and the Standard Firestore database is in Dammam (`me-central2`). The catalog retains 1,855 generic IDs. The two existing Firebase Auth identities currently have Owner and Administrator roles in the production household roster. Public signup is disabled.

The production tenant increment is [a5b18b8](https://github.com/aboiosommer/kitchenowl/commit/a5b18b8a48f3de9fd1ed45d129cd41f0ad8e6475). The same identities are authorized under `households/home/access/roster`. The active marker is `roster-required`. The project owner accepted the activation after both existing members verified access on separate physical devices. Both saw the same shopping list and history, and the interface showed the expected Owner and Member roles. Existing events retain their sealed UID and, when captured, their display-name snapshot. V2.3 receipt, imagery, historical price, budget and roster work is maintained on `manzil/smart-household-intelligence-v23`. Keep that development branch separate from production until its applicable release gates pass.

## V2.5 incremental releases

The [V2.5 requirements](V25_REQUIREMENTS.md) and [development tracker](V25_DEVELOPMENT_TRACKER.md) record the release ordering. The first increment serves local Tajawal and the revised Favorites chip on Hosting release `1797439776099000`, version `23f859fc3f5aac49`. The previous Hosting release `1797431870620000` is its rollback anchor. The project owner confirmed a later Administrator role change for the second existing account. The Hosting-only deployment preserved that approved roster revision. The bilingual increment runs on Hosting release `1797468634313000`, version `b8fa1b3505ed6344`. Arabic is the default, and the app applies English layout and copy through the sign-in or Account selector. The first photo batch is live as Hosting release `1797471442796000`, version `4e83e4fcffcdae2e`, from [f57a950](https://github.com/aboiosommer/kitchenowl/commit/f57a950faff776939e3b25cabeaf736dd09df7d1). It adds 18 credited photos with existing illustrations as fallbacks. Restore `1797468634313000` for a photo shell rollback. The separate varieties increment is live as Hosting release `1797488031089000`, version `6fbbfb6c52742d73`, from [07682bc](https://github.com/aboiosommer/kitchenowl/commit/07682bc57b9201f2a0456709cfef91cd6a925052). It adds optional variety selection, 86 records across 22 families and four credited onion photos. The prior photo-only release `1797471442796000` is its rollback anchor. Barcode, manual finance and push have independent gates. [Release readiness](RELEASE_READINESS.md)

## Controlled V2.4 rollout

The first increment deployed original catalog illustrations as Hosting release `1797429525905000` from [0e0c55b](https://github.com/aboiosommer/kitchenowl/commit/0e0c55b2a95bba10b01ff8bebd0f69ca41db9a6a). Production then activated the approved roster under Hosting release `1797431870620000` and Firestore ruleset `b9c30c9a-2097-45b1-9bc2-db65cd9e7c51`. The preceding catalog Hosting release `1797429525905000` is the current shell rollback anchor. Retain the active roster-required marker and tenant Rules during Hosting rollback. Spark remains active with Cloud Billing disabled and unlinked. See [tenant activation](V24_TENANT_ACTIVATION.md) and [controlled rollout](V24_CONTROLLED_ROLLOUT.md).

## Verified Release A

On 16 December 2026 the in-app notification center went live at [MANZIL](https://manzil-bdcbf.web.app). Hosting release `1797390894210000` serves commit [cf90f46](https://github.com/aboiosommer/kitchenowl/commit/cf90f468e80c0a60c1dbe400da09c27814d878cb). The active Rules release uses ruleset `0a3c3950-496a-4ad7-a5b3-d8e177865e3d`. It preserves the existing access authority, profile schema, and activity index. No new index was needed.

The release passed 24 automated checks, Chromium and WebKit mobile workflows, and the offline worker upgrade in both engines. The GitHub release checks were [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49707514774), [web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49707514781), and [security checks](https://github.com/aboiosommer/kitchenowl/actions/runs/49707514780). Independent HTTPS verification matched all 13 assets to the tested build. Anonymous profile, notification-state and shopping reads returned 403. The two existing Auth identities and email fields, membership, shopping and archived purchase fingerprints matched before and after. Billing stayed disabled and unlinked.

If the interface needs rollback, restore Hosting release `1797335669801000` from the same site's history and retain the compatible additive Rules. The tenant candidate is published independently at [87e0c6a](https://github.com/aboiosommer/kitchenowl/commit/87e0c6ab2925e952e6728391f4dfd3e748e6e397). It passed 55 synthetic checks and four browser workflows. Those candidate runs preceded the isolated production activation.

## Architecture decisions and traceability

| Work | Implementation and authority | Evidence and release gate |
| --- | --- | --- |
| A. In-app notifications | Derive activity cards from immutable shopping events. Keep read marker, a capped list of individually read IDs and category settings in one owner-only document per UID under the same household. | Rules tests for other recipients, nonmembers, cross-household operations and revocation. Browser tests for actor name, badge, mark-read, preferences and deep links. |
| B. Background push | Requires a trusted sender, per-device registration, authenticated recipient selection and physical iPhone delivery tests. | No sender or subscription provisioning in Release A. Verify credentials, financial terms and disabled Cloud Billing before approval. |
| C. Commercial imagery | Keep the static generic catalog separate from private package mappings. Only publish exact package imagery with recorded product evidence and rights. | V2.3 intake validator checks barcode, market, dimensions, WebP decode, content hash and provenance. Source evidence alone does not confer image reuse rights. |
| D/E. Tenant and household management | Production uses the verified roster as its sole household authority. Scope every tenant path and require authorized server-side membership. | Simulate host migration, archive retention and denial after revocation. Tenant selection in the browser confers no access. |
| F. Receipt and financial intelligence | Keep existing manual approval, correction and reconciliation separate from experimental OCR. | Preserve prior receipts and integer-fils arithmetic. Arabic and bilingual OCR acceptance remains open. |
| Performance and PWA | Optimistic quick-add and idempotent commit remain independent from notification listeners. | Capture local feedback, authoritative confirmation and browser state separately. Use the exact artifacts for service-worker upgrade checks. |

Source research is recorded in [PUSH_FEASIBILITY.md](PUSH_FEASIBILITY.md) and [catalog/COMMERCIAL_EVIDENCE.md](catalog/COMMERCIAL_EVIDENCE.md).

## Notification release design

The in-app feed uses one newest-page listener on the existing timestamp-ordered activity collection. Older pages are fetched on demand and cleared when the center closes. The badge counts matching unread events in the newest 21 records. Other-member activity is the default. Preferences, individual read status and mark-all state are shared across the same member's devices. The optional individual read set is capped at 100 entries. Mark-all advances a server-time cutoff and clears that set. No scheduled tasks, sender tokens, personal notification document copies or push payloads are part of this release.

The current event feed includes adds, repeats, quantity or unit changes, edits, cancellation, postponement, restore, purchase and undo. Due reminders and events belonging to future receipt, budget, family and price increments require separate evidence and integration. Opening a notification navigates to the relevant item-history query. The client stops subscriptions and clears memory on sign-out or denial. Existing Firestore activity rules provide recipient membership; a recipient can only fetch or mutate their own notification state. Firebase project IAM operators retain separate infrastructure access.

## Verification and recovery

- Use the lockfile and cached tooling. Security and mobile workflows run against a synthetic demo project using the loopback-only emulator config. Inspect both Chromium and WebKit mobile layouts.
- Before deployment confirm the source SHA, applicable CI, exact rules, required index state, existing account count, membership and Cloud Billing. Upload only the reviewed Hosting assets and additive rules.
- Independently match HTTPS asset hashes, confirm the worker activates and verify anonymous household denial after deployment. Compare private metadata only using a fingerprint. Signed-in public production smoke tests require the authorized members.
- Roll back Hosting to the verified preceding release if the interface fails. Keep compatible Firestore rules for saved profiles and notification state. No shopping, purchase or profile rewrite is required.
- Keep actual household data out of tests, logs, report examples and GitHub. Do not activate new infrastructure before an independent approval gate.

## Responsibilities

Research owns source and provider evidence. Architecture owns schema and migration decisions. Development owns scoped implementation. Security reviews tenant and recipient checks. Performance records synthetic before-and-after timings. Mobile QA verifies browser and eventual physical-device evidence. The release manager verifies the GitHub tree, cloud state, rollback target and post-deployment checks.

## Kuwait photo increment

Hosting release `1797500320362000`, version `17a9a2065537ebb9`, serves [ae4be92](https://github.com/aboiosommer/kitchenowl/commit/ae4be92fb7a7bb051825b89be07318b441a67879). The catalog has 28 photographs, 86 variants and all 1,855 original generic product records. English and Arabic labels are present for all 79 subcategories. Restore Hosting release `1797488031089000`, version `6fbbfb6c52742d73`, for rollback. Barcode activation, manual finance, Arabic OCR and background push remain independent. [Rollout evidence](catalog/KUWAIT_VISUAL_ROLLOUT.md)

The second Kuwait photography release `1797501193473000`, version `cea46b25439d5176`, adds pecans and button mushrooms and serves [7c794e0](https://github.com/aboiosommer/kitchenowl/commit/7c794e01961fb79e7b91f6639942ba0d64338346). Production totals 30 photographs. The existing 86 varieties and the bilingual taxonomy are unchanged. Its Hosting rollback anchor is the first Kuwait photo release `1797500320362000`.

## V2.6 barcode production release

Hosting release `1797521766069000`, version `2136c73b281c6f1d`, serves [beed41c](https://github.com/aboiosommer/kitchenowl/commit/beed41cdde54f058fbacbe8846419a167b3257ef). The catalog search row includes a camera and manual barcode entry control in Arabic and English. Household mappings are create-only and scoped to current members. Firestore ruleset `087e1ef7-590d-44ab-9d39-0671f4136c58` adds the barcode path. Restore Hosting release `1797501193473000` for an interface rollback and retain the compatible barcode rules for any saved mappings. See [physical acceptance](BARCODE_ACCEPTANCE.md), [QA](V26_QA_REPORT.md) and the [development tracker](V26_DEVELOPMENT_TRACKER.md).

## V2.6 Kuwait photos and smart recognition

On 17 December 2026, [d53877e](https://github.com/aboiosommer/kitchenowl/commit/d53877e130dd0ba5345215c330c255b96bae98b1) went live on [MANZIL](https://manzil-bdcbf.web.app) as Hosting release `1797524709977000`, version `29411cfda139fe9a`. The independently verified count reached 35 distinct visuals and 70 WebP derivatives. All 109 public files matched the tested build. The release passed all three GitHub workflows, 1,056 mobile screen checks and offline worker upgrade and rollback on Chromium and WebKit. Roll the photo release back to `1797521766069000` if required.

[2275ea9](https://github.com/aboiosommer/kitchenowl/commit/2275ea9161e822093d61bccc35ad6794903c2d7c) subsequently went live as Hosting release `1797525032447000`, version `ef52f8f5b8ce7f1e`. Both private and verified public matches have clear origins in Arabic and English. The first two verified read-only Kuwait packages are KDD yoghurt and KFMB flour. New private mappings retain the original schema and create-only transaction. All 110 live HTTPS files matched the tested build. The three GitHub workflows passed and the targeted bilingual mobile and exact-build service-worker checks passed on Chromium and WebKit. Roll back recognition to photo release `1797524709977000` in Hosting release history. Retain the existing Firestore Rules and roster.

Before and after both Hosting deployments, the same 152 protected records, two identities, Owner and Administrator roles, roster, active Rules and index state matched. Anonymous household reads returned HTTP 403. Public registration stayed disabled. Firebase remained on Spark with Cloud Billing disabled and unlinked. No synthetic records were written to production.

The [V2.7 product tracker](V27_PRODUCT_TRACKER.md) and [design system](DESIGN_SYSTEM.md) record the independent authentication, photography, package intelligence, finance and push increments.

## V2.7 authentication release

On 17 December 2026, [274755f](https://github.com/aboiosommer/kitchenowl/commit/274755f7e3a7e5c814e6cb70aec173f9283b9ad7) went live on [MANZIL](https://manzil-bdcbf.web.app) as Hosting release `1797527097140000`, version `3f6277f18f199e38`. The official bilingual slogan, compact form, visible password toggle, separate password actions and opt-in remembered authentication are live. The release changed Hosting assets only.

All 110 live HTTPS assets matched the tested build. The protected record fingerprint covered the same 152 records before and after. Two accounts, the approved Owner and Administrator roles, the same active Rules, anonymous household HTTP 403, and disabled, unlinked billing were verified. Roll back to `1797525032447000`, the verified V2.6 recognition release, and retain the production Rules and roster. The previous interface initializes session persistence only, so remembered users may need to sign in again.

The [product tracker](V27_PRODUCT_TRACKER.md), [design system](DESIGN_SYSTEM.md) and [benchmark](PERFORMANCE_BENCHMARK.md) describe the release evidence and independent workstreams.

The [Kuwait catalogue feasibility and intake plan](catalog/KUWAIT_SOURCE_FEASIBILITY.md) covers exact package evidence, source permissions, media rights and the independent catalog release. Run the browser worker gate in tests/catalog-worker-upgrade.mjs against the previously verified Hosting build.

## Kuwait catalogue and discovery release on 18 December 2026

[3295bf5](https://github.com/aboiosommer/kitchenowl/commit/3295bf5f70fee16eced829cae7d9b3f023bb1e84) deployed the reviewed Khalal dates photo, the verified 5 kg KFMB pack and stricter worker coherence in Hosting release 1797576044172000, version e312cfa64ee905ab. It retains all 1,855 generic catalog IDs. [47e8cca](https://github.com/aboiosommer/kitchenowl/commit/47e8cca3d2c9a6c5e2236c26fe2609a7dd73cfe0) then deployed Arabic and English verified package discovery and the first category photo slots as the independent Hosting release 1797576451031000, version e19df20e57ae14a8. It filters packages by category and brand and searches across variety, pack size and exact barcode. The plus and favorite actions target the linked generic item.

Both releases matched all 112 public HTTPS files against the tested builds. The second rollout retained the same 153 protected records, two accounts, approved roles, Rules and billing state. Firestore guest access remained 403. Spark remained active with Cloud Billing disabled and unlinked. The active worker passed a live Chromium and WebKit offline guest probe with no image or verified-package requests at startup.

For discovery-only rollback restore Hosting release 1797576044172000. To restore the last authentication-only shell restore 1797527097140000. Verify worker and static hashes and retain the existing Rules and membership. See the [coverage register](catalog/KUWAIT_CATALOG_COVERAGE.md), [source feasibility](catalog/KUWAIT_SOURCE_FEASIBILITY.md) and [catalog benchmark](PERFORMANCE_BENCHMARK.md).
