# MANZIL V2.4 tenant activation

This increment independently adds household roles, invitations, discovery and switching to the verified production catalog and shopping application. The existing profile, activity, quick-add and purchase document formats are retained. Barcode and receipt Rules, OCR, and background push stay in their separate development increments. The activity composite index is unchanged.

## Verified migration prerequisites

- The owner gave explicit approval for the existing two-member cutover. The proposed roles are Owner for the existing primary account and Member for the other existing authorized account. A fresh Member sign-in matched the sole other enabled Auth record on the production allowlist. The exact addresses and UIDs are held in the operator's encrypted recovery file.
- The recovery capture reads the documented operation, archive, activity, notification, profile and household collections at one Firestore read time. It is encrypted with Windows DPAPI for the operator and decrypted in memory to verify recovery. User passwords, keys and remotely usable tokens are excluded.
- Legacy authority remains in force before the transactional marker. Staged role data stays private. The owner and member both retain their Auth identity and existing household document paths.

## Cutover sequence

1. Verify the exact GitHub commit and CI, local browser and emulator evidence, and production guest and billing checks. Save the active Hosting version and Ruleset privately alongside the backup. Both existing members should be available on separate devices in a quiet window.
2. Deploy the backward-compatible Rules and tenant Hosting increment. Verify live assets, current Rules, index readiness, guest denial, existing authorities and unlinked billing. The pre-existing Hosting build can still use the same legacy document paths under these Rules.
3. Read the existing root and its roster in a Firestore read/write transaction. Apply the create-only writes from `ops/roster-plan.mjs` using the confirmed two UIDs and roles. If a roster already exists, check every UID and role and do not overwrite differences. Report the staged roles without account identifiers. The legacy access marker stays untouched.
4. In a separate read/write transaction, re-read the root and roster, verify the same pair, and apply only the `accessMode: roster-required` marker with the root revision precondition. Recheck billing, indexes, anonymous denial, account fingerprints and document revisions. The synthetic test confirms access fails closed on missing roster and changes to membership do not resurrect old grants.
5. Ask both members to refresh their separate MANZIL sessions. Confirm each sees the same shopping list and history. From the Account screen open Family management and confirm Owner and Member roles. Inspect work using an existing item without changing any records during the fingerprint window. Confirm notification preferences remain visible and private to each member.

## Recovery

The pre-cutover Hosting anchor is release `1797429525905000`, version `bebbc5aafec8f212`. If the new shell fails, restore this Hosting version and retain the backward-compatible tenant Rules. Once the marker is set, keep `roster-required` active. Recover a failed or missing roster only from the most recent approved membership state. Never restore the obsolete allowlist or roll Rules back to a release that treats it as authority after cutover. Use the encrypted backup to investigate unexpected drift. A restore of actual household records is a separate controlled operation.

## Onboard another household

Use the existing Firebase project and an approved operator identity. Privately verify the approved Auth UID and email. Provision a new opaque household ID, create its private settings and initial owner-only roster using create-only preconditions, and update the owner's private discovery document. Public registration stays disabled. Confirm the new owner can sign in and separate accounts receive denial. Additional members receive an invitation code privately, verify email, request membership, and are approved by an eligible household manager. Maintain private directory hints using live membership as the final discovery check. No source-code change or Firebase project IAM grant is required for household roles. See [tenancy](TENANCY.md) and [tenant boundaries](MULTI_TENANCY_SECURITY.md).

## Production activation record

The existing household switched to `roster-required` on 16 December 2026 at 17:39:42 Kuwait time (14:39:42 UTC). The operator staged the verified Owner and Member accounts first and then committed only the root access-mode field in a guarded transaction. The verified sign-in resolved the Member identity discrepancy. Both accounts retain their existing Auth identities. The rollback anchor above remains available.

- Production code [a5b18b8](https://github.com/aboiosommer/kitchenowl/commit/a5b18b8a48f3de9fd1ed45d129cd41f0ad8e6475) served all 28 verified HTTPS assets at [MANZIL](https://manzil-bdcbf.web.app) from Hosting release `1797431870620000`, version `e7652b6e23845ff0`. The service worker activated on the live site. Active Rules matched the tested source under ruleset `b9c30c9a-2097-45b1-9bc2-db65cd9e7c51`. The existing activity index reported READY.
- The encrypted operator recovery snapshot held 152 original documents, including the household root. After the marker transaction, 151 protected records matched their pre-cutover paths and update times, including shopping, archive, activity, profiles and notification preferences. The two Auth records and original allowlist matched privately. Anonymous shopping, profile and notification reads returned HTTP 403. Public self-service registration remains disabled.
- Local verification passed 30 automated tests, four browser workflows and 528 visual checks across 22 mobile views, six widths, both themes and both Chromium and WebKit. This included independent tenant denial, authorized switching, invitation and revocation, preservation of attribution, and offline cached-shell upgrade and rollback. Production GitHub Actions all passed. [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49822290309) · [web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49822290475) · [security](https://github.com/aboiosommer/kitchenowl/actions/runs/49822290417)
- The project owner confirmed signed-in acceptance on two separate physical devices. Both existing accounts saw the same shopping list and purchase history. Account → Family management showed Owner for the primary account and Member for the second account. The owner accepted the V2.4 production roster migration.
- Spark was verified with Cloud Billing disabled and unlinked. The existing Standard database is in Dammam. A read-only Cloud Monitoring sample for the 24 hours ending at 17:26 Kuwait time recorded 1,423 successful reads, 154 writes and 11 deletes. Reads and writes were 2.85% and 0.77% of the respective nominal daily free quotas. The rolling monitoring sample differs from Firestore's daily quota counter. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas)

## Quick-add and catalog performance

The WebKit 27.2 timing harness now waits for sign-in and list readiness. The prior live catalog build and the tenant build each completed eight synthetic quick-add samples on localhost at 393 × 852 px with 160 seeded rows and the warm catalog. Search used 33 samples per build. Both builds produced one persistent event for repeated taps and concurrent submissions. These results measure the desktop-hosted browser and loopback emulators. The small sample limits interpretation of p95 and provides no physical-device or production-network latency measurement.

| Measurement | Previous p50 | Tenant p50 | Previous p95 | Tenant p95 |
| --- | ---: | ---: | ---: | ---: |
| Click feedback | 2 ms | 2 ms | 14 ms | 3 ms |
| Server-confirmed visibility | 796 ms | 368 ms | 1,336 ms | 1,185 ms |
| Search including layout | 24 ms | 12 ms | 44 ms | 19 ms |
| Next animation frame | 20 ms | 19 ms | 73 ms | 85 ms |

The deployed catalog preserves 1,855 generic IDs and 14 original illustrations totaling 14,693 bytes. The npm audit found zero runtime advisories and 14 moderate development-only findings with zero high or critical findings. Emulators used only 127.0.0.1.

## Independent release gates

- Barcode and manual finance are still staged on the integrated candidate. The barcode increment needs independent private Rules coverage and physical iPhone and Android camera checks. The current public catalog uses generic illustrations. Exact product photography requires a verified Kuwait-market package match and evidence of reuse rights.
- Manual receipt entry, reconciliation, attribution and integer-fils calculations retain a separate release gate. Experimental Arabic OCR remains disabled while it misses the acceptance criteria. See the benchmark in [controlled rollout](V24_CONTROLLED_ROLLOUT.md).
- The isolated push prototype and free Cloudflare Workers pilot review are recorded in [controlled rollout](V24_CONTROLLED_ROLLOUT.md) and [push feasibility](PUSH_FEASIBILITY.md). A controlled pilot requires independent approval for provider provisioning, handling device subscriptions and scoped credentials. Physical iPhone delivery remains unverified.
