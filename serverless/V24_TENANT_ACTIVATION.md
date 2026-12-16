# MANZIL V2.4 tenant activation

This increment independently adds household roles, invitations, discovery and switching to the verified production catalog and shopping application. The existing profile, activity, quick-add and purchase document formats are retained. Barcode and receipt Rules, OCR, and background push stay in their separate development increments. The activity composite index is unchanged.

## Verified migration prerequisites

- The owner gave explicit approval for the existing two-member cutover. The proposed roles are Owner for the existing primary account and Member for the other existing authorized account. A fresh Member sign-in matched the sole other enabled Auth record on the production allowlist. The exact addresses and UIDs are held in the operator's encrypted recovery file.
- The recovery capture reads the documented operation, archive, activity, notification, profile and household collections at one Firestore read time. It is encrypted with Windows DPAPI for the operator and decrypted in memory to verify recovery. User passwords, keys and remotely usable tokens are excluded.
- Legacy authority remains in force before the transactional marker. Staged role data stays private. The owner and member both retain their Auth identity and existing household document paths.

## Cutover sequence

1. Verify the exact GitHub commit and CI, local browser and emulator evidence, and production guest and billing checks. Save the active Hosting version and Ruleset privately alongside the backup. Both existing members should be available on separate devices in a quiet window.
2. Deploy the backward-compatible Rules and tenant Hosting increment. Verify live assets, current Rules, index readiness, guest denial, existing authorities and unlinked billing. The pre-existing Hosting build can still use the same legacy document paths under these Rules.
3. Read the existing root and its roster in a Firestore read/write transaction. Apply the create-only writes from `ops/roster-plan.mjs` using the confirmed two UIDs and roles. If a roster already exists, check every UID and role and do not overwrite differences. Report the staged roles without account identifiers. The legacy access marker stays untouched.
4. In a separate read/write transaction, re-read the root and roster, verify the same pair, and apply only the `accessMode: roster-required` marker with the root revision precondition. Recheck billing, indexes, anonymous denial, account fingerprints and document revisions. The synthetic test confirms access fails closed on missing roster and changes to membership do not resurrect old grants.
5. Ask both members to refresh their separate MANZIL sessions. Confirm each sees the same shopping list and history. From the Account screen open Family management and confirm Owner and Member roles. Inspect work using an existing item without changing any records during the fingerprint window. Confirm notification preferences remain visible and private to each member.

## Recovery

The pre-cutover Hosting anchor is release `1797429525905000`, version `bebbc5aafec8f212`. If the new shell fails, restore this Hosting version and retain the backward-compatible tenant Rules. Once the marker is set, keep `roster-required` active. Recover a failed or missing roster only from the most recent approved membership state. Never restore the obsolete allowlist or roll Rules back to a release that treats it as authority after cutover. Use the encrypted backup to investigate unexpected drift. A restore of actual household records is a separate controlled operation.

## Onboard another household

Use the existing Firebase project and an approved operator identity. Privately verify the approved Auth UID and email. Provision a new opaque household ID, create its private settings and initial owner-only roster using create-only preconditions, and update the owner's private discovery document. Public registration stays disabled. Confirm the new owner can sign in and separate accounts receive denial. Additional members receive an invitation code privately, verify email, request membership, and are approved by an eligible household manager. Maintain private directory hints using live membership as the final discovery check. No source-code change or Firebase project IAM grant is required for household roles. See [tenancy](TENANCY.md) and [tenant boundaries](MULTI_TENANCY_SECURITY.md).
