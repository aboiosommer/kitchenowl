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

The server and layout tails rose in this run. Subsequent physical and network timing is open. The generated catalog was byte-identical to the prior deployment. Its image payload is unchanged at 14,693 raw bytes across 14 static illustration files. Initial catalog load timing and actual transfer under production conditions were not measured in this increment. The last measured production read/write rolling sample is recorded in the V2.4 activation runbook.
