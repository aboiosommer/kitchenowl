# MANZIL V2.4 QA report

Synthetic Firebase Auth and Firestore tests used `127.0.0.1` only. The verified initial merge passed 65 automated tests and four browser workflows on 16 December 2026. The browser run included authorized household switching, denied routes, two independent sessions, shopping synchronization, quick-add, concurrent purchase, notification preferences, receipt workflows and PWA checks. Chromium and WebKit each passed the tenant-route and full household scenarios.

The tests caught two permission-budget regressions and a legacy spending-screen regression. Exact field-set equality restored valid legacy receipts. Removing a redundant lookup preserved authorization while fitting the larger receipt approval within Rule-access limits. The spending screen now treats an unavailable roster as a disabled administration control and still loads independently authorized receipt totals. The visual fixture opts into roster mode explicitly for rename and invitation tests.

| Area | Evidence |
| --- | --- |
| Shopping and purchase integrity | Immutable attribution, concurrent completion and cancellation, replayed adds, archived cycles, restored and postponed items, compatibility with cached clients. |
| Tenant authorization | Denied cross-tenant reads and writes, role changes, expired or unverified invitations, revocation, directory hint manipulation and isolated per-tenant notification state. |
| Financial data | Tests cover 1, 10, 25, 50 and 100 receipt lines, interrupted staging, duplicate prevention, exact-price evidence, reconciliation, correction, signed amounts and KWD precision. |
| Prototype push | Four unit tests pass for synthetic delivery, recipient verification, quiet hours, retries, revocation, duplicate claims and worker display/click contracts. A localhost Chromium browser probe verified one generic browser notification from duplicate synthetic push events after the app tab closed. |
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

## Visual and service worker verification

![Synthetic Chromium baseline and V2.4 candidate in light and dark modes at 393 px](qa/v24-before-after-393.webp)

Chromium and WebKit recorded 36 candidate views apiece per theme at 393 px. The Chromium reconstruction of production Release A contributed 18 before screenshots, for 162 screenshots total. The geometry and interaction matrix passed at 320, 375, 390, 393, 430 and 440 px in both browsers and both themes. Visual checks cover changed dialogs, Arabic RTL, touch targets, input zoom sizing, horizontal overflow and offline state. A baseline worker upgraded in place and the candidate shell reloaded offline in both engines. Summary sheets are named `before-after-393.webp`, `after-chromium-light-contact.webp`, `after-chromium-dark-contact.webp`, `after-webkit-light-contact.webp` and `after-webkit-dark-contact.webp` in the local synthetic evidence folder.

All three workflows passed for [candidate 4f5bee3](https://github.com/aboiosommer/kitchenowl/commit/4f5bee3bbe447ac20509ce883c71fd662b4d2276). [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49714972076) · [web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49714972018) · [security checks](https://github.com/aboiosommer/kitchenowl/actions/runs/49714972103)
