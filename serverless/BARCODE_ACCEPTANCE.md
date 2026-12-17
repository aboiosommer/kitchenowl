# Barcode physical acceptance

The barcode branch is an independent candidate. Complete its automated gates, then use an approved HTTPS staging build with isolated synthetic accounts and synthetic household data. Configure camera permission for the staging origin only. Keep camera frames and chosen photos on the device. Record the iOS version, mode, outcome and commit. Record no household identifiers or package photos with personal details.

1. Test in Safari and after adding the app to the Home Screen. Allow the rear camera and scan a clearly labeled Kuwait retail package. Compare the read digits and check digit with the printed code, then check the recorded brand, variety, net quantity, unit and pack count. A household-entered mapping is a private label, pending separate commercial verification.
2. Deny camera permission, retry after changing it and verify manual entry stays available. Repeat with poor lighting, no camera and offline. Verify leaving or backgrounding the scanner stops the camera, and cancel leaves the shopping list untouched.
3. Enter a valid code manually in Arabic and English. Test an invalid check digit and a new package. Save concurrently from both synthetic members, reopen it from each and confirm one shared mapping, with one original creator and timestamp.
4. Verify the exact package's linked generic or variant can open its quantity dialog. Confirm generic quick-add, original history references and unrelated household access retain their expected behaviors.
5. Review the independent rules, visual and browser CI before promoting. If the scanner must be rolled back, restore the prior Hosting build. Preserve already saved private mappings and disable new candidate use while reviewing.

WebKit emulation can validate layout, manual entry and failure handling. Physical iPhone evidence is required for camera behavior before any production promotion.

## Candidate build and tested boundary

Run the development build with `npm run build -- --emulator` on the demo project. The Chromium and WebKit workflow denies camera permission on purpose, checks the manual fallback and invalid checksum, registers a synthetic package against a catalog variety, and confirms another household session sees the same mapping. A synthetic camera frame independently exercises the pinned ZXing decoder. Camera frames stay in browser memory, and the decoder downloads only when a shopper requests the camera.

The production build includes the same lazily loaded decoder in the Hosting artifacts. The separately verified camera-only preview supplied the hardware acceptance evidence.

## Physical iPhone acceptance

The project owner reported iOS 27.2.1 (24B156). Safari and Home Screen PWA camera scanning both passed. Printed barcode matching and GTIN validation passed. This is owner-reported hardware evidence from the camera-only HTTPS acceptance page. The synthetic browser and Rules gates separately exercise household mapping, registration and duplicate prevention.

## Production rollout

The tested build [beed41c](https://github.com/aboiosommer/kitchenowl/commit/beed41cdde54f058fbacbe8846419a167b3257ef) made the scanner available beside product search. The Arabic control sits at the left of the search input and its English counterpart sits at the right. The build preserves the camera-only acceptance evidence above and the attended manual lookup, registration and duplicate-prevention test evidence.

Hosting release `1797521766069000` and Firestore ruleset `087e1ef7-590d-44ab-9d39-0671f4136c58` were verified independently. During rollout, anonymous barcode lookup returned 403, the primary worker activated and an offline reload retained the selected language. The decoder stays out of the initial request and service-worker precache. The earlier Hosting release `1797501193473000` remains the rollback for the interface. The prior access baseline used ruleset `b9c30c9a-2097-45b1-9bc2-db65cd9e7c51`.

The production decoder file and the physical acceptance preview decoder matched by SHA-256 (`58a84b36cfc4524d6a791b2acb8f1a3a518e4cf83f22a38b4971e970b5233cd3`).
