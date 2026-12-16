# MANZIL V2.4 QA report

Synthetic Firebase Auth and Firestore tests used `127.0.0.1` only. The verified initial merge passed 65 automated tests and four browser workflows on 16 December 2026. The browser run included authorized household switching, denied routes, two independent sessions, shopping synchronization, quick-add, concurrent purchase, notification preferences, receipt workflows and PWA checks. Chromium and WebKit each passed the tenant-route and full household scenarios.

The tests caught two permission-budget regressions and a legacy spending-screen regression. Exact field-set equality restored valid legacy receipts. Removing a redundant lookup preserved authorization while fitting the larger receipt approval within Rule-access limits. The spending screen now treats an unavailable roster as a disabled administration control and still loads independently authorized receipt totals. The visual fixture opts into roster mode explicitly for rename and invitation tests.

| Area | Evidence |
| --- | --- |
| Shopping and purchase integrity | Immutable attribution, concurrent completion and cancellation, replayed adds, archived cycles, restored and postponed items, compatibility with cached clients. |
| Tenant authorization | Denied cross-tenant reads and writes, role changes, expired or unverified invitations, revocation, directory hint manipulation and isolated per-tenant notification state. |
| Financial data | Tests cover 1, 10, 25, 50 and 100 receipt lines, interrupted staging, duplicate prevention, exact-price evidence, reconciliation, correction, signed amounts and KWD precision. |
| Prototype push | Four unit tests pass for synthetic delivery, recipient verification, quiet hours, retries, revocation, duplicate claims and worker display/click contracts. |
| Dependency audit | Production-only audit found zero advisories. The full dependency audit found fourteen moderate development toolchain entries and zero high or critical. No forced downgrade was applied. |
| Production baseline | Verified unchanged two Auth identities, household allowlist, signup disabled, exact published Rules, active Hosting release, unlinked/disabled Cloud Billing, HTTPS 200 for the shell, service worker and manifest, and anonymous 403 for shopping, profiles and notification state. |

## OCR experiment

Five independently scored synthetic receipts per language. Matched monetary fields use exact integer-fils value equality against 33 annotated fields per language. Full reconciliation requires all lines and total to match.

| Language | Exact monetary fields | Fully reconciled | Prior parser on same OCR output |
| --- | ---: | ---: | ---: |
| English | 33/33 | 5/5 | 1/5 |
| Arabic | 0/33 | 0/5 | 0/5 |
| Arabic + English | 0/33 | 0/5 | 0/5 |

The samples establish a substantial failure for Arabic/bilingual but are too small to qualify any language for broader acceptance. Preserve manual review. Keep Arabic and bilingual OCR gated to a local emulator build. No cloud OCR is enabled.

Physical iPhone foreground and closed-app testing, Android operating-system delivery, live provider acceptance and actual push transport are pending.
