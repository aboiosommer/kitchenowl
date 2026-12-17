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

The explicit `--barcode-preview` build writes `.barcode-preview-dist/`. Ordinary Hosting uses `dist/` and excludes the decoder. Use a separate, approved HTTPS acceptance environment with synthetic accounts and rules before opening the physical acceptance window. Verify the supplied staging configuration, membership and network path first. Keep the primary Hosting site and its Rules outside the acceptance exercise.