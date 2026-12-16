# MANZIL V2.5 QA

## Confirmed production acceptance

The project owner confirmed the existing V2.4 Owner and Member accounts on separate physical devices. Both saw the same shopping list and purchase history. The migration is accepted. [Activation record](V24_TENANT_ACTIVATION.md)

## Typography and Favorites test scope

The six mobile widths are 320, 375, 390, 393, 430 and 440 px. Run Chromium and WebKit in light and dark mode on loopback emulators. The visual suite captures the prior catalog filter, keyboard activation and selected state in the new build. Test checkout, data isolation, guest gate, favorites persistence, catalog IDs, inputs, and offline worker update. Browser viewport simulation is separate from physical iPhone acceptance.

Final test counts and release evidence go in the release record once verified.
