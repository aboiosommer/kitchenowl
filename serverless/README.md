# MANZIL | منزل

Arabic, RTL household shopping app built with Firebase Authentication, Cloud Firestore and classic Firebase Hosting. Favorites stay on the device under each UID. The shopping list is held in memory and requires fresh server authorization on each sign-in. An already verified session can read its current list during an interruption. Changes require a connection.

## Build and verify

Use Node.js 24.12 or later and Java 21 or later. From this directory:

1. Run `npm ci`.
2. Run `npx playwright install chromium webkit`.
3. Run `npm audit` and `npm run test:emulator`.
4. Run `npm run build` to create the production `dist/`.

The test suite uses the local `demo-manzil` project and synthetic users. The emulator build never writes to `dist/`. The original catalog and code are covered by the repository's AGPL license.

Arabic and mixed-language receipt OCR remain gated. The default build ships English OCR and manual receipt entry. To test Arabic OCR with synthetic fixtures, run `npm run build -- --emulator --experimental-arabic-ocr`.

### Local network isolation

The Firebase test commands select the `demo-manzil` project explicitly and use synthetic household data. Keep the development listeners on `127.0.0.1`. Authentication uses port 9099 and Firestore uses port 8080. Firestore's WebSocket and the Emulator Hub normally use ports 9150 and 4400. Local Hosting and emulator logging, when started, also use loopback. The Emulator Suite UI is disabled.

On Windows, select a verified JDK for the test shell with `JAVA_HOME` and put its `bin` directory first on that shell's `PATH`. If Windows Firewall asks to allow Java on a network, decline the request. The local tests need no inbound exception. Use cached, verified tools for offline runs. Initial dependency downloads and an explicit dependency audit need outbound HTTPS (TCP 443).

## Firebase and household access

Use `manzil-bdcbf` on Spark. The primary Hosting site is `manzil-bdcbf`. Firestore uses the Standard default database in Dammam (`me-central2`). A repeat archives the exact completed snapshot and starts a new cycle with the new selection. Undo returns the same cycle to pending. Old items without cycle IDs use `legacy` for their first repeat.

To approve the two household members:

1. Confirm both email addresses privately. In Firebase Console → Authentication → Users, add one user for each address with a unique, locally generated random password. Discard the temporary passwords. Each member sets their own password using the **تعيين كلمة المرور** option in MANZIL and the reset email sent directly to them.
2. Copy both UIDs from Authentication. In Firestore, save the document `households/home` with one array field named `memberUids` holding exactly two distinct UID strings. Keep the document absent until both identifiers are confirmed. Client sign-in alone grants no access. Client writes to membership are denied.
3. Verify both sign-ins on separate devices. Keep household identifiers and credentials out of shared logs and GitHub. To revoke access, update the allowlist in Firestore and disable the removed account in Authentication.

## Household profiles and activity

Display names and optional usernames are stored in the private household profile directory. A username is a label and may be shared by more than one household member. It does not identify an account for sign-in. The verified Firebase UID governs all access, ownership and attribution.

New activity entries snapshot a validated display name at the time of the operation. Existing events continue to show an unlabeled household member when no display name was recorded. Renames do not rewrite old events or purchase snapshots.

Deploy the additive activity index and wait for its READY status before releasing the Hosting build. The current household allowlist is the only membership authority. No profile documents or historical records need to be backfilled. To roll back the interface after profiles or actor snapshots are written, restore the previous Hosting release and retain the Rules that support both document formats.

## iPhone installation

Open [MANZIL](https://manzil-bdcbf.web.app) in Safari. Tap **Share → Add to Home Screen**, enable **Open as Web App** if offered, then tap **Add**. Open the منزل icon and sign in after household approval.
