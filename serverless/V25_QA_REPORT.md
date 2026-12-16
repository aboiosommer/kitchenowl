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
