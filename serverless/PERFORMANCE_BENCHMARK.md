# MANZIL V2.4 performance benchmark

Quick-add tracks immediate optimistic feedback separately from authoritative Firestore observation. Use the existing synthetic benchmark with two independent sessions, 160 seeded rows, a 393 × 852 viewport, a warmed catalog and no injected network latency. Each run also validates a concurrent add and repeated taps create one event per item. Compare the verified in-app-notification baseline and the V2.4 integration candidate in alternating order. Browser times are local observations and vary with process scheduling and warm caches.

## Mock dispatch scale

The following samples ran the isolated sender logic with in-memory dependencies, 30 committed events per household and alternating one/two devices per recipient. They measure local dispatch iteration, hashing and authorization-call counts. They exclude VAPID, encryption, network, Worker runtime, Firestore billing and D1.

| Households | Events | Authorization checks and sends | Local elapsed ms |
| ---: | ---: | ---: | ---: |
| 1 | 30 | 45 | 4.4 |
| 5 | 150 | 225 | 6.5 |
| 10 | 300 | 450 | 12.1 |
| 25 | 750 | 1,125 | 15.9 |
| 50 | 1,500 | 2,250 | 31.9 |
| 100 | 3,000 | 4,500 | 61.0 |

The mock issued 13,500 total source calls at 100 households. The broader forecast models Firestore dependency/reconnect reads, storage, image and OCR transfer and Free quotas. Worker CPU and paid-cloud avoidance require independent acceptance before live delivery. [Free-tier capacity](FREE_TIER_CAPACITY.md)

## Matched quick-add result

Chromium 158.0.8127.37, 24 additions per build across A1/B1/B2/A2, localhost Firestore, synthetic accounts and 160 baseline rows. A is production Release A code. B is the V2.4 candidate.

| Measure | A p50 | A p95 | B p50 | B p95 |
| --- | ---: | ---: | ---: | ---: |
| Optimistic feedback | 1.00 ms | 2.50 ms | 1.10 ms | 2.30 ms |
| Next UI frame | 11.30 ms | 22.70 ms | 10.80 ms | 23.20 ms |
| Authoritative visibility | 291 ms | 841 ms | 237 ms | 376 ms |
| Initiator’s confirmed catalog badge | 310 ms | 870 ms | 265 ms | 408 ms |

A1 and A2 confirmation p95 differed markedly (1,218 ms and 315 ms). Report the pooled comparison as a local observation. Neither build missed a confirmed badge within 2.5 seconds. All four runs preserved one event per simultaneous or rapid add.

## Firestore emulator cohort check

A separate loopback-only demo project preseeded 100 authorized two-member rosters. For each cohort, up to four households ran in parallel. A member in an independent synthetic session loaded the current shopping list, the owner added one item, and the member performed a fresh server read to verify attribution and committed visibility. Larger cohorts included earlier samples in the returned lists. The cohort run shared the local emulator with visual validation and its elapsed times include that contention. Transaction document reads and writes count application operations. They exclude Rule-dependent reads, retries, delivered listener snapshots and charges.

| Households | Committed / observed | List query RPCs | Documents returned by queries | Transaction document reads | Shopping and event writes | Elapsed ms |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1 / 1 | 2 | 1 | 2 | 2 | 543 |
| 5 | 5 / 5 | 10 | 7 | 10 | 10 | 1,765 |
| 10 | 10 / 10 | 20 | 22 | 20 | 20 | 4,812 |
| 25 | 25 / 25 | 50 | 57 | 50 | 50 | 11,844 |
| 50 | 50 / 50 | 100 | 132 | 100 | 100 | 37,939 |
| 100 | 100 / 100 | 200 | 282 | 200 | 200 | 101,677 |

A cold local production-format build produced 38 files and 11,804,680 bytes. Eleven files enter the initial service-worker cache. The 343,356-byte expanded catalog is fetched on demand. Category SVGs total 14,693 bytes, and optional English OCR files total 9,838,740 bytes on disk. These are raw artifact bytes. Compressed over-the-wire sizes, reconnect and long-lived listener load at cohort scale, and provider CPU remain separate measurements.
