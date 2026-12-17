# MANZIL V2.5 QA

## Confirmed production acceptance

The project owner confirmed the existing V2.4 Owner and Member accounts on separate physical devices. Both saw the same shopping list and purchase history. The migration is accepted. [Activation record](V24_TENANT_ACTIVATION.md)

## Typography and Favorites test scope

The six mobile widths are 320, 375, 390, 393, 430 and 440 px. Run Chromium and WebKit in light and dark mode on loopback emulators. The visual suite captures the prior catalog filter, keyboard activation and selected state in the new build. Test checkout, data isolation, guest gate, favorites persistence, catalog IDs, inputs, and offline worker update. Browser viewport simulation is separate from physical iPhone acceptance.

30 automated tests and four browser workflows passed on Node 24. The visual run passed 22 screens × six widths × two themes × two browser engines (528 screen checks). The Favorites chip also passed keyboard selection and an LTR geometry check at each width and theme. Both engines loaded Tajawal after an offline reload following the service-worker upgrade. Rules tests covered tenant isolation and concurrent adds produced one persistent event.

Synthetic screenshot comparisons

| Browser sample | Before | After |
| --- | --- | --- |
| WebKit light at 393 px | [Original checkbox](docs/v25/favorites-before-webkit-light-393.png) | [Tajawal and Favorites chip](docs/v25/favorites-after-webkit-light-393.png) |
| Chromium dark at 320 px | [Original checkbox](docs/v25/favorites-before-chromium-dark-320.png) | [Tajawal and Favorites chip](docs/v25/favorites-after-chromium-dark-320.png) |

The candidate passed [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49849989177), [web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49849989220), and [security checks](https://github.com/aboiosommer/kitchenowl/actions/runs/49849989084).

The V2.5 increment was deployed to [MANZIL](https://manzil-bdcbf.web.app) as Hosting release `1797439776099000`. All 31 production HTTPS assets matched the verified build. The live worker activated and the Arabic and Latin font subsets loaded. Guest reads remained denied. Both Auth identities and all 152 protected record revisions matched before and after. The approved Owner and Administrator roster revision matched. Cloud Billing remained disabled and unlinked. Physical device acceptance above applies to V2.4; the V2.5 layout checks use browser simulation.

## Bilingual Hosting release

[1d85f00](https://github.com/aboiosommer/kitchenowl/commit/1d85f00f0dd17a01217add03342d118ea93d7951) deployed as Hosting release `1797468634313000`, version `b8fa1b3505ed6344`. All 31 HTTPS assets matched the verified build. Chrome confirmed Arabic as default, English LTR after selection, and an offline reload with the guest's selected language. The worker activated. Live authenticated account access in this increment is covered by synthetic signed-in regression, with the historical two-device V2.4 acceptance recorded above.

33 automated tests and six browser workflows passed, including two-member independent language preferences and byte-equivalent stored household document values. Both applications passed 22 visual screen checks × six widths × two themes × two browser engines × two languages, for 1,056 checks. Visual review isolated the family-management layout issue and confirmed the corrected name width. [Arabic sign-in](docs/v25/bilingual-ar-sign-in.png) · [English sign-in](docs/v25/bilingual-en-sign-in.png) · [English family management at 320 px](docs/v25/bilingual-en-household-320.png)

Both production Auth identities, the approved Owner and Administrator roster revision, the exact Rules, and 152 protected document revisions matched before and after release. The activity index stayed ready. Guest household reads returned HTTP 403, registration stayed closed, and Spark billing remained disabled and unlinked. [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49943720880) · [Web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49943720694) · [Security checks](https://github.com/aboiosommer/kitchenowl/actions/runs/49943720683)

## First production photography release

The synthetic matrix passed 22 screens at 320, 375, 390, 393, 430 and 440 px in Arabic and English, light and dark, and Chromium and WebKit. Total checks were 1,056. It exercised a decoded photo and a controlled HTTP 404 to verify the category illustration fallback. Inspect the [Arabic dark catalog](docs/v25/photo-catalog-ar-dark.png) and [English light catalog](docs/v25/photo-catalog-en-light.png). Some catalog taxonomy labels retain their Arabic fallback in English mode.

The [source commit](https://github.com/aboiosommer/kitchenowl/commit/f57a950faff776939e3b25cabeaf736dd09df7d1) passed [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49950758417), [web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49950758404), and [security checks](https://github.com/aboiosommer/kitchenowl/actions/runs/49950758403). The synthetic functional run passed 34 Node tests and six browser workflows. Offline rollback to the bilingual shell and upgrade to the photo shell passed in both engines.

Production Hosting release `1797471442796000` matched 69 assets byte for byte over HTTPS. Guest sign-in startup, the active service worker and an offline language reload passed. Guest household, profile and notification reads returned 403. Before and after the deploy, both Auth identities, 152 protected record revisions, the approved Owner and Administrator roster revision, Firestore Rules and index readiness matched. Cloud Billing was disabled and unlinked. Browser simulation supplies the photo evidence. Physical iPhone camera acceptance is a barcode gate.

## Optional varieties production release

The independent source commit [07682bc](https://github.com/aboiosommer/kitchenowl/commit/07682bc57b9201f2a0456709cfef91cd6a925052) passed [Firebase feasibility](https://github.com/aboiosommer/kitchenowl/actions/runs/49988721914), [web build](https://github.com/aboiosommer/kitchenowl/actions/runs/49988721998) and [security checks](https://github.com/aboiosommer/kitchenowl/actions/runs/49988721894). Local checks covered 37 automated tests and eight end-to-end workflows. In Chromium and WebKit, a household member added generic onion and red onion separately, and another session verified both persisted records. Search returned generic and Roma tomatoes for the Kuwaiti alias.

The 1,056-check mobile matrix passed in Arabic and English, in both themes and engines across six widths. The dedicated variety picker fit at 320 and 393 px in both themes and engines. [WebKit dark 320 px picker](docs/v25/variety-picker-webkit-dark-320.png). The exact photo-only and variety shells rolled back and upgraded successfully while preserving offline startup in both engines.

Hosting release `1797488031089000` matched all 78 HTTPS assets. It serves all 1,855 original generic IDs, 86 variant descriptors and 22 photographs. The active worker, guest gate and offline language setting passed. Both existing Auth identities, Owner and Administrator roles, Firestore Rules and the fingerprints of 152 protected records matched before and after. Billing remained disabled and unlinked.

## Staged barcode acceptance

Source [1e513aa](https://github.com/aboiosommer/kitchenowl/commit/1e513aa9fb7d7d4979c792c00fff6eabb3e9bc3c) passed the focused browser checks in Chromium and WebKit. The prior full candidate run passed ten end-to-end workflows. The decoder read a synthetic EAN-13 frame and the package-integrity values matched the prior tested lock. The runtime npm audit reported zero vulnerabilities.

The 48-view synthetic scan sheet matrix covered two engines, two languages, two themes and six widths. Manual entry rejected an invalid check digit, normalized Arabic-Indic digits, displayed the canonical code before mapping, and shared one private package mapping across two authorized sessions. The camera permission failure fell back to manual entry. [Arabic WebKit screenshot](docs/v25/barcode-ar-webkit-dark-320.png) · [Physical iPhone procedure](https://github.com/aboiosommer/kitchenowl/blob/1e513aa9fb7d7d4979c792c00fff6eabb3e9bc3c/serverless/BARCODE_ACCEPTANCE.md)

The temporary camera-only preview matched all 12 served assets to the local build and passed the no-external-request check. It contains no household data or authentication flow. Firebase still serves the same primary Hosting version, Rules, two accounts, approved roles and record fingerprints. Spark billing remains disabled and unlinked. Browser testing and the synthetic frame do not satisfy the physical iPhone gate.
