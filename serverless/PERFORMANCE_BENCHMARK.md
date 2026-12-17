# MANZIL V2.5 performance benchmark

The retired Noto Sans Arabic WOFF2 was 165,960 bytes. The four Tajawal WOFF2 subsets total 38,208 bytes, a 127,752-byte (77.0%) reduction in raw font assets. Early offline cache warming uses two weights for Arabic and Latin. The earlier font excluded Latin and relied on device fonts. These byte totals are asset size comparisons and do not measure browser download timing. [Google Fonts Tajawal](https://fonts.google.com/specimen/Tajawal)

The existing catalog assets and quick-add code remain the same in the typography increment. Compare p50, p95 and p99 for interaction feedback, server-confirmed visibility, search and first catalog render, using fixed synthetic fixtures. Measure transferred bytes separately for initial catalog load and scroll. Label browser-engine tests, local transport and physical or production measurements. [V2.4 reference](V24_TENANT_ACTIVATION.md)

## V2.5 Hosting release measurements

WebKit 27.2, localhost emulators, 393 × 852 viewport, 160 seeded rows and the full catalog. Before and after used eight quick-add observations and 33 search samples per build. The race and repeated-tap fixtures persisted one add event and showed no missing catalog badges. With eight samples, p95 and p99 both select the largest observed sample.

| Metric | Prior p50 | Prior p95 | Prior p99 | V2.5 p50 | V2.5 p95 | V2.5 p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Immediate feedback | 2 ms | 9 ms | 9 ms | 2 ms | 5 ms | 5 ms |
| Server-confirmed visibility | 271 ms | 542 ms | 542 ms | 256 ms | 639 ms | 639 ms |
| Search including layout | 19 ms | 27 ms | 40 ms | 24 ms | 41 ms | 97 ms |
| Next animation frame | 34 ms | 147 ms | 147 ms | 45 ms | 272 ms | 272 ms |

The server and layout tails rose in this run. Subsequent physical and network timing is open. The generated catalog was byte-identical to the prior deployment. Its image payload is unchanged at 14,693 raw bytes across 14 static illustration files. A separate Chromium run measured catalog opening in synthetic sessions. Actual transfer under production conditions remains unmeasured. The last measured production read/write rolling sample is recorded in the V2.4 activation runbook.

Chromium first catalog page and fonts were ready in 364 and 393 ms on the prior build and 114 and 264 ms on V2.5, with two local sessions per build. Both used the same 343,356-byte decoded expanded catalog. Resource Timing reported zero transferred bytes for catalog and illustrations in these worker-mediated observations. The raw illustration budget remains 14,693 bytes. These small samples do not identify a production-network improvement.

Chromium four-sample quick-add feedback p50/p95/p99 was 1.0/2.2/2.2 ms before and 1.2/2.4/2.4 ms after. Server-confirmed visibility was 888/1,007/1,007 ms before and 263/359/359 ms after. Use the displayed values as local observations.

## Bilingual increment

WebKit localhost benchmark at 393 × 852 with eight quick-add observations and 33 warm catalog searches per build. Each build retained one persistent event under the concurrent and repeated-tap tests. Both had zero catalog badges missing after 2.5 seconds. With eight quick-add samples, p95 and p99 both select the largest observation.

| Measurement | Prior p50 / p95 / p99 | Bilingual p50 / p95 / p99 |
| --- | --- | --- |
| Click feedback | 2 / 15 / 15 ms | 1 / 3 / 3 ms |
| Server-confirmed visibility | 421 / 809 / 809 ms | 234 / 1,104 / 1,104 ms |
| Search plus layout | 21 / 41 / 45 ms | 13 / 26 / 30 ms |

The server-confirmation tail rose while median confirmation fell. These local samples provide no production-network latency claim. The exact catalog and 14,693-byte illustration payload matched the previous release. The bilingual JavaScript is 793,757 bytes raw and 180,360 bytes in a local Brotli compression check, up 6,343 compressed bytes from typography-only.

The 24-hour Cloud Monitoring sample ending 03:45 Kuwait time on 17 December recorded 2,429 successful reads, 11 writes and 0 deletes. Reads and writes were 4.86% and 0.055% of their nominal free daily quotas. This rolling sample includes project operator activity and differs from Firebase's quota window. Language switching sends no Firestore writes. [Cloud Monitoring metrics](https://docs.cloud.google.com/monitoring/api/metrics_gcp_d_h) · [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)
