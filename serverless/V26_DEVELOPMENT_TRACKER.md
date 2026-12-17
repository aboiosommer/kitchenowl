# MANZIL V2.6 development tracker

| Workstream | Current evidence |
| --- | --- |
| Barcode | Live as Hosting release `1797521766069000`. Owner-reported physical acceptance passed. [Acceptance](BARCODE_ACCEPTANCE.md) |
| Photo pipeline | [Independent candidate](https://github.com/aboiosommer/kitchenowl/commit/05b99cbfc2a67b2c587ef1deed772ec8ec2f1) implements local inventory, bilingual Commons discovery, opt-in acquisition, review, duplicate screening, responsive optimization and catalog integration. A synthetic regression passed the approval gate, exact duplicate check, resumable encoding and idempotent integration. The real inventory contains 1,880 selectable generic and additive records. Commons returned a search-busy status during the pilot. The pipeline retains incomplete work for a later run. |
| Catalog | Live total 35 distinct photographs. The milestone of 75 needs another 40 distinct visuals. [Catalog rollout](catalog/KUWAIT_VISUAL_ROLLOUT.md) |
| Commercial packages and pricing | Exact public commercial photos remain gated on package identity and rights. The private user-entered barcode registry is live. [Commercial source evidence](catalog/COMMERCIAL_EVIDENCE.md) |
| Manual finance and OCR | Manual receipt reconciliation remains isolated. Arabic OCR remains experimental after the skew-and-shadow results. [Prior release evidence](RELEASE_READINESS.md) |
| Background push | The prototype remains isolated pending the provider authorization and real closed-app delivery gate. In-app notifications remain available. [Feasibility](PUSH_FEASIBILITY.md) |
| Performance | [Benchmarks](PERFORMANCE_BENCHMARK.md) distinguish local timings, payload size and published assets. |

## Kuwait photo batch 3

The production baseline has 30 photographs. The independent candidate integrates five credited USDA ARS photographs for mixed grapes, Asian pears, red bell peppers, walnuts and blackberries. Each has two immutable WebP derivatives and source provenance. The review held a wild black raspberry image because its color and on-plant presentation could misidentify the generic raspberry. The approved count in this candidate is 35. Production publication is verified. The next milestone requires 40 more distinct visuals.

The earlier pipeline reference resolves to [05b99cb](https://github.com/aboiosommer/kitchenowl/commit/05b99cbfc2a67b2c587ef1deed772ec8ec2f1). The batch ran against 1,880 selectable records with the pipeline from that commit.

For a Hosting rollback, restore release 1797521766069000 or the verified Hosting release immediately preceding the batch. Retain existing Rules, account and roster state.

## Smart product recognition

The independent recognition candidate checks the private household mapping first. It checks a same-origin catalog only after a valid GTIN misses the household mapping. Two Kuwait packages have exact barcode and pack-size evidence in catalog/verified-packages.json. Verified results are read-only and display their origin. Unknown items support a private mapping with Arabic and English package names, brand, quantity, unit, count, linked generic catalog product and explicit packaging confirmation. The existing create-only transaction and Firestore Rules enforce household boundaries.

The Open Food Facts lookup for the public yoghurt barcode returned product-not-found. Public-source imports remain subject to exact-identity review. Browser scans stay on the application origin and its existing Firebase services. Exact commercial photographs remain subject to separate publication rights. Private original photo storage is pending.

For a Hosting rollback, restore release 1797521766069000 or the verified Hosting release immediately preceding the increment. Existing private barcode documents use the original schema.

## 17 December production evidence

- Photo batch 3 is live as Hosting release `1797524709977000` from [d53877e](https://github.com/aboiosommer/kitchenowl/commit/d53877e130dd0ba5345215c330c255b96bae98b1). Five reviewed visuals entered production from six acquired options. Wild black raspberries were held. The next milestone needs another 40 distinct visuals. Commercial package photography is still awaiting grants and market proof. [Photo credits](https://manzil-bdcbf.web.app/photo-credits.html)
- Smart recognition is live as Hosting release `1797525032447000` from [2275ea9](https://github.com/aboiosommer/kitchenowl/commit/2275ea9161e822093d61bccc35ad6794903c2d7c). The open-data adapter is a separate [candidate](https://github.com/aboiosommer/kitchenowl/commit/1f27b3c07d0799d99e66460af39ef12b1fd1707d). It retrieved two unverified leads from three public codes and keeps them out of the verified registry. Private photo storage and verified commercial photos are pending.
- Manual finance candidate `60e1727a6ae93c175390caba53a2606516c7611c` built without any OCR worker, model or decoder. Sixteen synthetic finance/domain checks passed. The candidate still needs a forward port to current bilingual production with an additive tenant rule review. Verify real calendar-date constraints at the Rules boundary and a durable reference from a correction to its voided original before promotion. The prior source currently records void reason, actor and time.
- Background push remains isolated. Nine synthetic checks passed and the published provider quotas were rechecked. Provider provisioning and real subscription data still require separate authorization. A restricted projection identity and physical closed-and-locked iPhone delivery still require verification. [Provider limits](https://developers.cloudflare.com/workers/platform/limits/) [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/)
- The photo rollback point is `1797521766069000`. The recognition rollback point is `1797524709977000`. Use the existing Hosting site's release history, then verify the restored index and application assets and confirm the active Rules remain `087e1ef7-590d-44ab-9d39-0671f4136c58`.
