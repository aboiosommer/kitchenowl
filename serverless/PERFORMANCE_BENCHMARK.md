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

## Matched photo and bilingual comparison

Node 24 and both browser engines used the same synthetic 160-row fixture, two independent sessions, 393 px viewport and loopback Auth and Firestore. WebKit alternated typography, bilingual and photo builds in mirrored order with 24 quick-add observations per build per pass. Chromium had one eight-observation run per build. Confirmation is the independent Firestore listener's visibility. All runs checked a single persisted event after duplicate or concurrent add attempts. Measurements are local and exclude production network latency.

| Browser and build | Samples | Immediate feedback p50 / p95 / p99 (ms) | Firestore confirmation p50 / p95 / p99 (ms) |
| --- | ---: | ---: | ---: |
| WebKit typography | 48 | 1 / 3 / 6 | 249 / 720 / 861 |
| WebKit bilingual | 48 | 2 / 6 / 9 | 243 / 322 / 381 |
| WebKit photo | 48 | 2 / 18 / 117 | 198 / 607 / 1,585 |
| Chromium bilingual | 8 | 1.2 / 2.9 / 2.9 | 255 / 283 / 283 |
| Chromium photo | 8 | 1.1 / 6.4 / 6.4 | 247 / 392 / 392 |

| Browser and build | Catalog entry including fonts (ms across sessions) | Image bytes over two sessions | Scroll p95 frame gap (ms) | Search p95 (ms) |
| --- | ---: | ---: | ---: | ---: |
| WebKit bilingual | 163–193 | 20,195 | 63–81 | 33–34 |
| WebKit photo | 200–380 | 112,348 | 117–124 | 30–43 |
| Chromium bilingual | 319–368 | 21,224 | 16.8 | 27.7 |
| Chromium photo | 215–216 | 124,533 | 16.8 | 16.4 |

Chromium used 14.85 MB of JS heap in the bilingual run and 12.57 MB in the photo run at the metric snapshot. These values exclude native image memory. WebKit memory was unavailable. The reported 809 ms to 1,104 ms bilingual confirmation regression did not recur across the larger paired runs. WebKit photo confirmation p95 was 204 ms in one pass and 1,096 ms in the other. The photo shell adds transfer and has higher measured WebKit frame-gap and confirmation tails. Keep image-loading work separate from the shopping path and repeat on physical hardware before broadening photo coverage.

## Separate variety follow-up

The same synthetic fixture compared the photo-only and optional-variety builds again. This was one run per build and engine. The opening catalog screen and script exercised the same image assets in each build. Direct searches for the four added onion varieties will fetch their own images.

| Browser and build | Samples | Quick-add p50 / p95 / p99 (ms) | Confirmation p50 / p95 / p99 (ms) | Catalog entry (ms) | Search p95 (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| WebKit photo-only | 24 | 15 / 127 / 154 | 1,033 / 1,480 / 1,616 | 129–137 | 29 |
| WebKit varieties | 24 | 14 / 47 / 76 | 870 / 1,448 / 2,408 | 417–478 | 90 |
| Chromium photo-only | 8 | 1 / 2.2 / 2.2 | 207 / 249 / 249 | 150–188 | 13.2 |
| Chromium varieties | 8 | 1.1 / 2.5 / 2.5 | 187 / 252 / 252 | 203–236 | 14.3 |

The two WebKit sessions transferred 112,348 image bytes for each build. The two Chromium sessions transferred 124,533 image bytes for each build. Chromium scroll frame p95 was 16.7 ms then 16.8 ms; its JS heap snapshot was 15.11 MB then 11.35 MB. WebKit frame-gap p95 was 863 ms then 467 ms, well above the earlier runs for the same photo build. These runs show substantial host variability and slower variety catalog entry and search in WebKit. Physical-device performance remains unmeasured.

## Kuwait photo increment

The WebKit repeat alternated candidate and baseline build order, using 24 product additions per build and the same two-session, 160-row loopback fixture. Quick-add feedback p50/p95 was 5/43 ms before and 2/18 ms after. Authoritative Firestore confirmation p50/p95 was 449/1,763 ms before and 464/1,468 ms after. The two-session image transfer was 112,348 bytes before and 121,568 after. Search p95 ranged from 38 to 104 ms before and 38 to 71 ms after. The repeat showed slower catalog entry in the candidate, with 232–841 ms before and 390–1,142 ms after. WebKit scrolling p95 frame gaps varied across runs, at 119–182 ms before and 147–173 ms after.

The separate targeted WebKit viewport test measured the first catalog entry and a same-session return. English first/warm was 292/137 ms before and 208/149 ms after. Arabic was 196/166 ms before and 154/69 ms after. The mandarin thumbnail had already decoded when requested by the probe, so decode wait rounded to 0 ms. These are small synthetic samples, with the repeat benchmark providing the broader quick-add comparison. The full photo library is 209,878 source bytes across 56 derivative files.

Read-only Cloud Monitoring returned two monthly transfer series of 33,165,314 and 32,791,707 bytes against a reported 10,737,418,240-byte limit. The values are existing sampled series rather than a measured effect of this rollout. The tested page transfer figures come from the local fixture. [Firebase Hosting metric definitions](https://docs.cloud.google.com/monitoring/api/metrics_gcp_d_h#firebasehosting)

## V2.6 barcode increment

The initial catalog test was followed by a reversed-order WebKit repeat using the same two loopback sessions, 160 synthetic shopping rows and 24 additions per build. The matching Chromium pilot used eight additions per build.

| Browser and build | Feedback p50 / p95 / p99 (ms) | Firestore confirmation p50 / p95 / p99 (ms) | Catalog entry (ms) | Image bytes per two sessions |
| --- | ---: | ---: | ---: | ---: |
| WebKit before | 1 / 4 / 6 | 235 / 360 / 1,190 | 135–182 | 121,568 |
| WebKit barcode | 1 / 2 / 4 | 266 / 791 / 1,025 | 124–174 | 121,568 |
| Chromium before | 0.8 / 1.8 / 1.8 | 152 / 177 / 177 | 221–244 | 133,753 |
| Chromium barcode | 0.8 / 1.5 / 1.5 | 146 / 223 / 223 | 207–217 | 133,753 |

In the WebKit repeat, search p95 ranged from 20–48 ms before and 23–34 ms after. Scroll p95 frame gaps ranged from 63–78 ms before and 54–76 ms after. Chromium maintained a 16.8 ms scroll p95 and its one-time JS heap snapshot changed from 11.71 MB to 15.11 MB. The initial WebKit pass had higher tails in both builds and the repeated comparison still showed longer p95 Firestore confirmation for the barcode build. These are synthetic timings. Physical acceptance measured camera behavior.

The main bundle grew from 215,605 to 219,492 gzip bytes. The separate decoder is 485,300 raw bytes and 126,318 gzip bytes. The decoder is explicitly excluded from the worker precache and the live sign-in startup and offline reload made zero decoder requests. The live decoder and the physical acceptance decoder matched by SHA-256.

## V2.6 quick-add timing follow-up on 17 December

Matched WebKit profile at 393 × 852 with 160 synthetic seed rows. Forty-eight operations per build in 24-operation blocks. The baseline is the prior photo build and the comparison is the previously deployed barcode build `beed41c`. The final baseline block was rerun after a separate race check lost its output. The machine was also performing browser validation during portions of testing, and acknowledgement timings varied by block.

| Timing to or within stage in ms | Prior photo p50 / p95 / p99 | Barcode p50 / p95 / p99 |
| --- | --- | --- |
| Optimistic click feedback | 8 / 30 / 42 | 2 / 7 / 141 |
| Firestore transaction acknowledgement | 931 / 2,073 / 3,476 | 238 / 546 / 1,331 |
| Independent Firestore listener after tap | 781 / 1,893 / 3,420 | 224 / 506 / 1,306 |
| Listener receipt relative to transaction resolution | −60 / 12 / 19 | −15 / 11 / 13 |
| Initiating device catalogue badge | 1,005 / 2,532 / 3,437 | 279 / 570 / 1,330 |

The earlier 360 → 791 ms listener p95 increase did not reproduce in this larger loopback sample. Listener receipt can precede the client's transaction acknowledgement under the instrumented clocks. These timings include localhost browser and emulator behavior. They do not establish the cause of the earlier result or the production-network transaction distribution. The production read-only probe took 12 HTTPS measurements per asset. Shell TTFB p50/p95 was 429/2,645 ms and catalogue TTFB was 437/650 ms. Production Firestore write latency was not measured because the live household was kept free of benchmark writes.

## V2.7 authentication increment

An A–B–B–A loopback comparison used 24 matched WebKit operations per build, split into four 12-operation blocks with 160 seed records. A was the live V2.6 recognition build. B was the V2.7 authentication release. The test fixture instrumented the existing transaction acknowledgement and measured a separate Firestore listener.

| Milliseconds | Before p50 / p95 / p99 | After p50 / p95 / p99 |
| --- | --- | --- |
| Optimistic feedback | 2 / 15 / 22 | 7 / 16 / 17 |
| Transaction acknowledgement | 291 / 1379 / 1562 | 261 / 380 / 475 |
| Independent listener after tap | 302 / 1376 / 1528 | 261 / 371 / 498 |

The one-millisecond change in feedback p95 is descriptive. The transaction spread includes emulator and workstation behavior. Real production write timers remain unavailable from this rollout.

## Kuwait catalog cache and discovery increments on 18 December

Matched WebKit loopback runs used 24 taps per build, 160 seed records and four 12-operation A–B–B–A blocks. The baseline was the authentication release. The comparison was the cache and catalogue release before discovery navigation was added. Transaction and independent listener durations were kept separate.

| Milliseconds | Baseline p50 / p95 / p99 | Catalogue p50 / p95 / p99 |
| --- | --- | --- |
| Optimistic feedback | 6 / 43 / 117 | 5 / 7 / 7 |
| Firestore transaction acknowledgement | 372 / 993 / 1144 | 236 / 360 / 429 |
| Independent listener after tap | 351 / 952 / 1163 | 217 / 360 / 377 |

These are emulator timings with normal workstation and loopback variation. The discovery build added 2,237 gzipped application bytes relative to the catalogue cache release. Its guest shell made zero requests for photos or the package registry before sign-in in live Chromium and WebKit. Physical-device and production-network Firestore write latency remain separate verification items.

Twenty local synthetic intake runs each yielded p95 validation durations of 8.99 ms for 250 packages, 17.45 ms for 1,000 and 97.79 ms for 5,000. These timings measure schema and evidence checks on generated fixtures without media decoding. They provide intake capacity evidence. Production counts and licenses are tracked in the catalogue coverage register.
