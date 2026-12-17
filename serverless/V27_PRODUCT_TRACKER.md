# V2.7 product assessment and release tracker

The application already provides synchronized shopping, purchase history, bilingual catalog search, private barcode mappings and a household notification center. Invitation-only access and read-only offline behavior are central product guarantees. The sign-in screen is the first improvement because it is the entry point on every device. The preceding screen repeated branding, placed the language control below a tall illustration, and used one password action for two distinct needs.

| Priority | Increment | Gate |
| --- | --- | --- |
| P0 | Authentication and brand | Bilingual compact guest screen, responsive controls, recovery, session defaults, persistent opt-in and rollback |
| P0 | Photography | Production has 35 verified distinct visuals. Review 40 additional identities and reuse grants toward 75. |
| P0 | Kuwait package intelligence | Production has two verified packages. Confirm additional retail pack sizes and exact barcode evidence. Continue the open-data intake separately. |
| P1 | Manual finance | Forward-port the OCR-free candidate, verify tenant and calendar constraints, preserve corrections and exact integer-fils calculations. |
| P1 | Background push | Approve a free pilot separately. Verify restricted projection access, subscription custody and closed, locked iPhone delivery. |

## Interface review

| Area | Assessment and independent follow-up |
| --- | --- |
| Shopping and quick-add | Preserve immediate feedback and marked pending operations. Existing mobile tests cover the progress and state controls. Continue checking p99 under isolated load. |
| Catalog and favorites | Retain the stable favorite focus styling and bilingual search. Continue reviewing image crops and localized product labels by batch. |
| Barcode and variants | Preserve scanner placement beside search and the private and verified origin labels. Verify unknown-package actions on compact screens after any dialog change. |
| History and activity | Keep attribution and consistent empty states visible when filtering. Use existing list and dialog patterns. |
| Notifications and household | Preserve permission-gated actions and activity visibility. Keep the notification shell independent of push enrollment. |
| Account and preferences | Preserve language choice and explicit sign-out. Review tablet alignment in a separate signed-in polish increment. |

## Authentication security review

Email/password continues through the existing Firebase provider and hosted action handler. Both password actions use Firebase recovery for an approved address and share uniform confirmation copy. Session-scoped Firebase persistence is the default. Selecting Remember me uses Firebase local persistence for future visits on that browser profile. Explicit sign-out removes the current Firebase login, and the option resets before another person can sign in. The application handles transient password input in memory. Household membership still comes from live Firestore Rules and the authoritative roster.

Passkeys require a separate trusted WebAuthn relying party or a vetted identity provider. Mapping any new credential to an existing UID needs enrollment controls, recovery, revocation and assurance testing. Face ID is an authenticator interaction exposed by iOS for compatible passkeys. Browser support alone is insufficient to offer a working MANZIL Face ID sign-in. [Firebase custom auth](https://firebase.google.com/docs/auth/web/custom-auth) [Apple passkeys](https://support.apple.com/en-mide/guide/iphone/iph37306ae67/ios)

The rollback anchor for the authentication candidate is Hosting release 1797525032447000. Restore that release from the primary site's release history. The earlier interface uses session-only initialization, so remembered users may need to sign in again on the restored build. Keep the current Rules and household roster during rollback.

## Candidate verification

The loopback suite passed 42 automated and Rules checks and 12 Chromium and WebKit workflows. Synthetic persistence checks cover session restoration on reload, a new tab staying signed out in session mode, remembered access after tab closure, and explicit sign-out clearing both storage modes. The existing suite also verifies tenant revocation, invitation-gated household routes and recovery link request feedback.

The initial visual matrix passed 96 assertions across 320 px, 393 px, 768 px and 1280 px in both languages, themes and engines for sign-in, first-time setup and password recovery. Native iPhone Home Screen relaunch behavior and actual mailbox delivery remain device and provider checks.

## Verified release and remaining increments

- Authentication is live as Hosting release `1797527097140000`. All three GitHub workflows, 42 automated tests, 12 browser workflows, 96 visual checks, both exact-build offline upgrade and rollback runs, and both synthetic password-action completion paths passed. Password-manager and Home Screen termination or relaunch behavior on a physical iPhone remain an owner acceptance check.
- The [catalogue candidate](https://github.com/aboiosommer/kitchenowl/commit/5b4d3c4dee631c213fec9f6c489d450914e17e77) has a credited Kuwait Khalal dates image and exact KFMB 5 kg flour evidence. Ten catalogue tests and both targeted browser workflows passed. During an offline transition the new cache contained the expected bundle but a fresh tab read old credits and recreated the earlier cache. Publication remains gated on that test. Production coverage is 35 photos and two verified packages. [Photo provenance](https://commons.wikimedia.org/wiki/File:Dates_ripe.JPG) [Retail pack evidence](https://gcc.luluhypermarket.com/en-kw/kfmb-patent-flour-5-kg/p/301134/)
- The isolated finance prototype `9a56b97531f44351fc81d40cc01cfa4e6e41df4e` validates real calendar dates within the Rules evaluation budget. Seventeen loopback tests passed. Forward integration, durable correction linkage and independent review remain required before a finance release.
- Arabic OCR remains experimental. Background push remains an isolated prototype and requires external pilot approval and physical-device acceptance. Spark stays active.
