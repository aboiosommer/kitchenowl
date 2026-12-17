# MANZIL V2.5 tracker

| Work | Current status |
| --- | --- |
| V2.4 household acceptance | Both members verified shared shopping and history on separate physical devices. Owner and Member roles confirmed. |
| Typography and Favorites | Live on Hosting release `1797439776099000`. Four local Tajawal subsets and the revised native Favorites checkbox passed registration-free, keyboard and visual validation. |
| Bilingual UI | Live as Hosting release `1797468634313000`. Arabic and English passed the browser workflows and the 1,056-check visual matrix. [Localization matrix](LOCALIZATION_MATRIX.md) |
| Taxonomy | Live in Hosting release `1797488031089000`. 86 variant descriptors across 22 families, optional bilingual picker and separate variant IDs. |
| Photography | Reviewed 111 Commons and two USDA candidates. The initial batch published 18. The variant release added red, white, yellow and pearl onion photos for 22 total. [Provenance](IMAGE_PROVENANCE.md) |
| Barcode | [Isolated scanner candidate](https://github.com/aboiosommer/kitchenowl/commit/1e513aa9fb7d7d4979c792c00fff6eabb3e9bc3c) integrates camera, manual entry, exact lookup, private registration and canonical checksum validation. Chromium, WebKit and 48 layout checks passed. Physical iPhone camera acceptance remains open. [Procedure](https://github.com/aboiosommer/kitchenowl/blob/1e513aa9fb7d7d4979c792c00fff6eabb3e9bc3c/serverless/BARCODE_ACCEPTANCE.md) |
| Manual finance | Six receipt checks pass in local candidate `9e238d3`, including invalid manual rows, decimal arithmetic and duplicate receipts. Keep receipt screens and rules staged until end-to-end release validation. |
| Push and OCR | Push remains a prototype requiring separate approval and physical validation. Arabic OCR remains disabled pending acceptance. |

[Release gates](RELEASE_READINESS.md) · [QA](V25_QA_REPORT.md) · [Performance](PERFORMANCE_BENCHMARK.md)

The Kuwait visual increment brought live photo coverage to 28 and corrected English subcategory labels. The exact photo provenance, before-and-after screenshots and market evidence are in the [Kuwait rollout report](catalog/KUWAIT_VISUAL_ROLLOUT.md). Manual finance candidate `d0bad85` passed a targeted Firestore check that an approved receipt supersedes a manual purchase across month boundaries while voiding restores the manual expense.

The second Kuwait photo increment is live with 30 photos. Barcode remains gated on physical iPhone acceptance. The separate push candidate `c50de04` rechecks notice expiry after asynchronous membership verification and passed nine synthetic tests. The local OCR challenge reconciled one of two English cases and zero of two Arabic or bilingual cases on skew and uneven lighting. Arabic OCR remains experimental.
