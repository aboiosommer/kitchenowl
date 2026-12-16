# MANZIL V2.4 controlled rollout

The validated integrated candidate is [a772b2e](https://github.com/aboiosommer/kitchenowl/commit/a772b2e467ba510af3c87a5d4888de7f4ee395af). The branch audit found 18 commits ahead, zero behind and 87 changed files against [cf90f46](https://github.com/aboiosommer/kitchenowl/commit/cf90f468e80c0a60c1dbe400da09c27814d878cb). The first production increment selects only the public original illustrations and catalog rendering changes.

| Increment | Authority and release prerequisites |
| --- | --- |
| Original category illustrations | Hosting only. Existing Auth, indexes, Rules and production household paths. Validate file hashes, image fallbacks, lazy loading and quick-add. |
| Barcode and manual registration | Separate client, same-household private mapping Rules and tests. Require physical camera acceptance before widening reach. |
| Manual receipts and reconciliation | Separate additive receipt Rules and integer-fils validation. Exercise duplicate, correction, reconciliation and interrupted import. Manual receipts can move independently of experimental OCR. |
| Monthly spending, history and budgets | Requires validated receipts, compatible indexes, reconciliation and operator budget permissions. |
| Tenant switching and migration | Stage compatible Rules and capability in a separate branch. Obtain explicit approval for `home` roster activation. |
| Background push | Isolated synthetic push development until a provider, sender permissions, subscription custody and real-device acceptance are approved. |
| Exact commercial images | Keep the rights-reviewed intake independent. Current cleared photos are zero. Continue sourcing by category without changing catalog IDs. |

## Migration approval checklist

1. Record the exact Hosting release, Ruleset and indexes, and capture secured, redacted fingerprints of accounts, household, profiles, shopping records, purchases and notification state. Rehearse the cutover with synthetic two-member, parent/child and overlapping-member households.
2. Obtain explicit approval for the two retained member roles and cutover time. Verify the two unchanged Auth UIDs out of band. Keep project IAM and application roles separate.
3. Stage a roster with those two verified UIDs using conditional writes. Compare the staged roster to the existing allowlist. While the marker is absent, the legacy allowlist remains authoritative and the staged roster stays private.
4. In a conditional transaction reverify the staged roster and set `accessMode: roster-required`. Verify both authorized sessions, third-party denial, preserved document fingerprints and existing notification preferences. Use a private operator recovery snapshot if needed. Keep the marker active if recovering a missing roster. [Candidate tenant design](https://github.com/aboiosommer/kitchenowl/blob/a772b2e467ba510af3c87a5d4888de7f4ee395af/serverless/TENANCY.md)

## iPhone acceptance

Use the approved HTTPS pilot on a physical iPhone. Add the site to the Home Screen from Safari and open it from the icon. Sign in with a synthetic approved pilot account. Allow the camera when prompted and scan a known package. Confirm the camera fallback with an image or manual entry. In another authorized session add and complete a test product, then verify attribution and synchronization. Switch between the authorized houses, accept a test invitation with the verified recipient, and verify that a removed member gets a closed gate on reconnect.

A future iOS 16.4+ push pilot should take less than ten minutes after the two synthetic accounts and sender are ready. Enable notifications using the in-app control, lock the phone with the app closed, and have the other test account add an item. Confirm one generic lock-screen alert, open it, and verify authorized navigation. Disable permission and repeat to check in-app fallback. Record provider acceptance, worker receipt and OS display separately. [WebKit Home Screen push requirements](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

## Safety and recovery

The catalog increment requires a Hosting-only deploy. Restore release `1797390894210000` from the same live Hosting site's history if comparison or behavior fails. Test cache transitions locally in both browser engines. No Firestore change is needed for this rollback. Preserve the tested artifact and affected-case evidence. Records and identity fingerprints stay private.

Catalog media contains 14 original illustrations covering 1,251 of 1,855 existing generic entries, plus fallback icons. Exact package identity and merchandising assets remain separate. [Catalog provenance](catalog/MEDIA-SOURCES.md) · [Candidate commercial register](https://github.com/aboiosommer/kitchenowl/blob/a772b2e467ba510af3c87a5d4888de7f4ee395af/serverless/catalog/COMMERCIAL_EVIDENCE.md)
