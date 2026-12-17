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
