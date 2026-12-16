# MANZIL V2.4 controlled rollout

The validated integrated candidate is [a772b2e](https://github.com/aboiosommer/kitchenowl/commit/a772b2e467ba510af3c87a5d4888de7f4ee395af). The branch audit found 18 commits ahead, zero behind and 87 changed files against [cf90f46](https://github.com/aboiosommer/kitchenowl/commit/cf90f468e80c0a60c1dbe400da09c27814d878cb). The first production increment selects only the public original illustrations and catalog rendering changes.

| Increment | Authority and release prerequisites |
| --- | --- |
| Original category illustrations | Hosting only. Existing Auth, indexes, Rules and production household paths. Validate file hashes, image fallbacks, lazy loading and quick-add. |
| Barcode and manual registration | Separate client, same-household private mapping Rules and tests. Require physical camera acceptance before widening reach. |
| Manual receipts and reconciliation | Separate additive receipt Rules and integer-fils validation. Exercise duplicate, correction, reconciliation and interrupted import. Manual receipts can move independently of experimental OCR. |
| Monthly spending, history and budgets | Requires validated receipts, compatible indexes, reconciliation and operator budget permissions. |
| Tenant switching and migration | Stage compatible Rules and capability in a separate branch. Obtain explicit approval for `home` roster activation. |
| Background push | Isolated synthetic push development until a provider, sender permissions, subscription custody and real-device acceptance are approved. |
| Exact commercial images | Keep the rights-reviewed intake independent. Current cleared photos are zero. Continue sourcing by category without changing catalog IDs. |

## Migration approval checklist

1. Record the exact Hosting release, Ruleset and indexes, and capture secured, redacted fingerprints of accounts, household, profiles, shopping records, purchases and notification state. Rehearse the cutover with synthetic two-member, parent/child and overlapping-member households.
2. Obtain explicit approval for the two retained member roles and cutover time. Verify the two unchanged Auth UIDs out of band. Keep project IAM and application roles separate.
3. Stage a roster with those two verified UIDs using conditional writes. Compare the staged roster to the existing allowlist. While the marker is absent, the legacy allowlist remains authoritative and the staged roster stays private.
4. In a conditional transaction reverify the staged roster and set `accessMode: roster-required`. Verify both authorized sessions, third-party denial, preserved document fingerprints and existing notification preferences. Use a private operator recovery snapshot if needed. Keep the marker active if recovering a missing roster. [Candidate tenant design](https://github.com/aboiosommer/kitchenowl/blob/a772b2e467ba510af3c87a5d4888de7f4ee395af/serverless/TENANCY.md)

## iPhone acceptance

Use the approved HTTPS pilot on a physical iPhone. Add the site to the Home Screen from Safari and open it from the icon. Sign in with a synthetic approved pilot account. Allow the camera when prompted and scan a known package. Confirm the camera fallback with an image or manual entry. In another authorized session add and complete a test product, then verify attribution and synchronization. Switch between the authorized houses, accept a test invitation with the verified recipient, and verify that a removed member gets a closed gate on reconnect.

A future iOS 16.4+ push pilot should take less than ten minutes after the two synthetic accounts and sender are ready. Enable notifications using the in-app control, lock the phone with the app closed, and have the other test account add an item. Confirm one generic lock-screen alert, open it, and verify authorized navigation. Disable permission and repeat to check in-app fallback. Record provider acceptance, worker receipt and OS display separately. [WebKit Home Screen push requirements](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Safety and recovery

The catalog increment requires a Hosting-only deploy. Restore release `1797390894210000` from the same live Hosting site's history if comparison or behavior fails. Test cache transitions locally in both browser engines. No Firestore change is needed for this rollback. Preserve the tested artifact and affected-case evidence. Records and identity fingerprints stay private.

Catalog media contains 14 original illustrations covering 1,251 of 1,855 existing generic entries, plus fallback icons. Exact package identity and merchandising assets remain separate. [Catalog provenance](catalog/MEDIA-SOURCES.md) · [Candidate commercial register](https://github.com/aboiosommer/kitchenowl/blob/a772b2e467ba510af3c87a5d4888de7f4ee395af/serverless/catalog/COMMERCIAL_EVIDENCE.md)

## Verified production increment

The catalog illustration increment is live on [MANZIL](https://manzil-bdcbf.web.app) as Hosting release `1797429525905000`, version `bebbc5aafec8f212`, from [0e0c55b](https://github.com/aboiosommer/kitchenowl/commit/0e0c55b2a95bba10b01ff8bebd0f69ca41db9a6a). The prior live rollback version is `fa63ab21f1ff8f88`. All three release workflows passed. [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49810889904) · [Web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49810889903) · [Security checks](https://github.com/aboiosommer/kitchenowl/actions/runs/49810889953)

Independent HTTPS verification matched all 28 artifact hashes. Fourteen SVG responses supported immutable caching and transferred 6,934 Brotli body bytes across a cold fetch of all categories. The uncompressed illustration total is 14,693 bytes. All 1,855 generic catalog IDs remain stable. The new worker activated over HTTPS. Chromium and WebKit upgraded to the new shell and rolled back to the prior shell in loopback rehearsals, including offline reloads.

The existing Dammam Standard database still has its activity index in READY state. Spark and disabled, unlinked Cloud Billing were verified before and after. Both Auth identities and the allowlist matched their prior fingerprints. A private hash over document paths and update times matched for items, purchases, activity, profiles and notification state. Anonymous reads of household items, profiles and notification state returned 403. Ruleset `0a3c3950-496a-4ad7-a5b3-d8e177865e3d` remained active and public signup stayed disabled. Production changes were limited to Hosting assets and headers.

## QA and responsiveness

Twenty views passed at 320, 375, 390, 393, 430 and 440 px in both themes in Chromium and WebKit. The release passed 27 automated checks and two browser workflows. A fresh emulator run recovered a WebKit visual-session timeout. The separate WebKit timing harness timed out signing in to the prior production build. Quick-add percentiles use Chromium with 24 samples per build in A/B/B/A order, two independent synthetic sessions and localhost emulators. All repeated and simultaneous additions retained one event. The small sample and variable baseline limit inference about production latency.

| Quick-add duration | Prior p50 | Prior p95 | Prior p99 | Catalog p50 | Catalog p95 | Catalog p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Optimistic feedback | 1.1 ms | 2.4 ms | 4.9 ms | 1.0 ms | 2.2 ms | 2.6 ms |
| Server-confirmed visibility | 564 ms | 1,182 ms | 1,784 ms | 453 ms | 759 ms | 800 ms |

Runtime dependency audit reported zero advisories. The full audit reported fourteen moderate development-toolchain entries and zero high or critical. The affected paths were `@google-cloud/pubsub`, `@opentelemetry/core`, `archiver`, `archiver-utils`, `exegesis`, `firebase-tools`, `gaxios`, `gcp-metadata`, `glob`, `google-gax`, `minimatch`, `rimraf`, `uuid` and `zip-stream`. The tested lockfile was retained. Local services bound to 127.0.0.1.

## Independently staged work

- Tenant rehearsal passed with partners, a parent/child household and an overlapping member. The owner of A accessed their authorized shared household and received denials for B's documents and collection queries. Verified invitation approval, separate preferences, revocation and stale directory hints were exercised. Roster activation requires approval of the two roles and controlled cutover.
- [Isolated Web Push 3149abe](https://github.com/aboiosommer/kitchenowl/commit/3149abe34f7a55343789012b8ed63214ad132791) passed nine local tests and three GitHub workflows. Coverage includes offline VAPID signing and payload decryption, enrollment, renewal, sign-out revocation, restart-safe SQLite claims, app-level authorization, due projections and duplicate suppression. Real delivery still requires scoped provider credentials, approved subscription custody and physical acceptance. [Push feasibility workflow](https://github.com/aboiosommer/kitchenowl/actions/runs/49813012507)
- Commercial intake has a target of 100 packages across six categories. The existing register tracks 13 package identity candidates and zero cleared photos. KDD’s Kuwait catalog identifies nine juice variants. LuLu’s Kuwait assortment adds candidate dairy, pantry and personal care packages. Exact GTIN matching and separate photograph and packaging rights remain accession gates. [KDD Kuwait](https://eshop.kddc.com/en/Juices/100-per--Juice) · [LuLu Kuwait](https://gcc.luluhypermarket.com/en-kw/special-page/1662/) · [Open Food Facts licensing](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/)
- Barcode and manual finance remain on the integrated candidate. The next release sequence is standalone scanner and private barcode mapping, then manual receipt approval and reconciliation with their sealed integer-fils Rules. Manual finance has an independent gate and can exclude OCR assets. [Financial QA](https://github.com/aboiosommer/kitchenowl/blob/a772b2e467ba510af3c87a5d4888de7f4ee395af/serverless/V24_QA_REPORT.md)

## Local alternative Arabic OCR benchmark

EasyOCR 1.7.2 ran offline on CPU with its Arabic recognition model, after downloading it from the official project release and recording SHA-256 `2a9afd42c374de98aed0b53c9b77d75e1d00d4e0501f3b0276c54190c89b1a8`. The test used five synthetic Arabic and five mixed receipts, four independently labeled monetary crops each, including Arabic-Indic digits and separators normalized to integer fils. Pre-annotated bounding boxes supplied the lines. It measures amount recognition with known crops and excludes automatic layout detection, item matching and full receipt reconciliation.

| Samples | Exact fields, raw | Exact fields, contrast | Receipts with all four fields exact |
| --- | ---: | ---: | ---: |
| Arabic | 1/20 | 1/20 | 0/5 |
| Arabic and English | 11/20 | 11/20 | 0/5 |

Contrast adjustment gave no improvement on this corpus. Upstream PaddleOCR also documents an Arabic-and-English recognition model for the next controlled comparison. Arabic and bilingual automation stay experimental. [EasyOCR](https://github.com/JaidedAI/EasyOCR) · [PaddleOCR Arabic and multilingual models](https://github.com/PaddlePaddle/PaddleOCR/blob/main/docs/version3.x/algorithm/PP-OCRv5/PP-OCRv5_multi_languages.en.md)
