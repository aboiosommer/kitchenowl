# MANZIL V2.6 development tracker

| Workstream | Current evidence |
| --- | --- |
| Barcode | Live as Hosting release `1797521766069000`. Owner-reported physical acceptance passed. [Acceptance](BARCODE_ACCEPTANCE.md) |
| Photo pipeline | [Independent candidate](https://github.com/aboiosommer/kitchenowl/commit/05b99cbfc2a67b2c587ef1deed772ec8ec2f2ef1) implements local inventory, bilingual Commons discovery, opt-in acquisition, review, duplicate screening, responsive optimization and catalog integration. A synthetic regression passed the approval gate, exact duplicate check, resumable encoding and idempotent integration. The real inventory contains 1,880 selectable generic and additive records. Commons returned a search-busy status during the pilot. The pipeline retains incomplete work for a later run. |
| Catalog | Live baseline 30 real photos, 25 generic products and five additive varieties photographed. The milestone of 75 needs another 45 distinct visuals. [Catalog rollout](catalog/KUWAIT_VISUAL_ROLLOUT.md) |
| Commercial packages and pricing | Exact public commercial photos remain gated on package identity and rights. The private user-entered barcode registry is live. [Commercial source evidence](catalog/COMMERCIAL_EVIDENCE.md) |
| Manual finance and OCR | Manual receipt reconciliation remains isolated. Arabic OCR remains experimental after the skew-and-shadow results. [Prior release evidence](RELEASE_READINESS.md) |
| Background push | The prototype remains isolated pending the provider authorization and real closed-app delivery gate. In-app notifications remain available. [Feasibility](PUSH_FEASIBILITY.md) |
| Performance | [Benchmarks](PERFORMANCE_BENCHMARK.md) distinguish local timings, payload size and published assets. |

## Smart product recognition

The independent recognition candidate checks the private household mapping first. It checks a same-origin catalog only after a valid GTIN misses the household mapping. Two Kuwait packages have exact barcode and pack-size evidence in catalog/verified-packages.json. Verified results are read-only and display their origin. Unknown items support a private mapping with Arabic and English package names, brand, quantity, unit, count, linked generic catalog product and explicit packaging confirmation. The existing create-only transaction and Firestore Rules enforce household boundaries.

The Open Food Facts lookup for the public yoghurt barcode returned product-not-found. Public-source imports remain subject to exact-identity review. Browser scans stay on the application origin and its existing Firebase services. Exact commercial photographs remain subject to separate publication rights. Private original photo storage is pending.

For a Hosting rollback, restore release 1797521766069000 or the verified Hosting release immediately preceding the increment. Existing private barcode documents use the original schema.
