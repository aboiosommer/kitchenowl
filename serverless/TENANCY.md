# MANZIL household boundaries and migration

The original household stays at `households/home`. Production authority switched to the verified two-member roster on 16 December 2026. Existing Firebase Authentication accounts and household record revisions were verified after the switch. The [activation record](V24_TENANT_ACTIVATION.md) lists the release scope and checks.

## Data and authorization

| Scope | Paths and authority |
| --- | --- |
| Public | Hosting serves the generic catalog and reviewed public commercial references. |
| Household identity | `households/{id}/access/roster` grants owner, admin and member roles. `settings/profile` holds the household name and is member-readable and operator-written. The root document is operator-only. |
| Access requests | `invitations/{id}` is restricted to managers and the verified matching recipient. Expiration and atomic approval are checked by Rules. |
| User profile | `profiles/{uid}` holds presentation fields. Members update their own profile. Names and usernames grant no permissions. |
| Shared activity | `items`, nested `purchases`, and `activity` are tenant-scoped. Rules resolve profiles and event evidence within the same household. |
| Financial and commercial candidates | `receipts`, line/block/part documents, reconciliation markers, `spendingLinks`, `budgets`, `barcodes` and nested `history` use the same household boundary in the separate development increments. |
| Notifications | Activity-derived notifications and owned read state are scoped to each household in production. Background delivery remains gated. |

New household IDs are opaque operator-assigned identifiers. One Firebase Auth UID can belong to different household rosters and have a different display profile in each. For this foundation the complete link `/?household={id}` selects the household for that page load. An absent parameter selects `home`. Invalid or repeated parameters show a closed gate. The app only renders data after a server-authorized subscription, clears the household view on authentication changes, and retains the legacy home favorites key while namespacing favorites in other households. The V2.4 selector uses operator-managed directory hints and verifies every shown household against its server-authorized settings path.

An ordinary application account has no global administrator access. Control-plane creation, immutable owner recovery and quota monitoring stay with narrowly assigned Firebase/GCP operators. Operator IAM is distinct from application access and can bypass Firestore Rules. Require individual operator identity, record approval and target household in a restricted operational log, and grant only the permissions needed for each operation. No shared admin credentials go in Hosting or GitHub.

## Controlled onboarding and revocation

1. Obtain explicit approval for the new household and initial owner. Privately match the approved account to a Firebase Auth UID. If account creation is authorized, an operator uses the existing email/password Auth service with self-service signup still disabled. The operator creates only that account and uses the existing password-establishment flow. The owner verifies email separately.
2. Provision the operator-only tenant root, private display settings and its initial roster. Use create-only preconditions for the new ID and a single transaction. Existing household memberships are independent. Initialize the owner as an active roster entry with `invitationId: null`.
3. Verify the owner can open the exact link and a separate account is denied. Share the link and invitation code privately with the approved recipient. The recipient signs in, verifies email, refreshes the token and requests membership. Match the pending request to the currently verified account before manager approval. Approval binds the request to an ordinary member in one transaction. Promote administrators only through the owner role.
4. Revocation removes the UID from the roster, immediately denying future server requests under that household. Preserve sealed audit events and name snapshots. The app should clear visible data after server denial. An offline device can retain information it previously received until the session is cleared or reconnects.

## Original household migration and recovery

1. Inventory the current live release, Rules, enabled indexes, root fields, private roster and existing UID mapping. Obtain owner approval for the cutover. Confirm the original two accepted roles and keep the existing Authentication UIDs and emails.
2. Create a restricted, encrypted recovery snapshot with read-only operator credentials and paginated Firestore document reads. Record document paths, typed field values, counts and integrity hashes privately. Capture the prior Hosting version and Firestore rules/index definitions. Use a quiet window and verify document revisions before accepting the snapshot. Rehearse restoration against a synthetic fixture with the same schema. Managed backup, point-in-time recovery and managed export require billing and are outside this plan.
3. Release only a tested Rules version with the original pre-cutover behavior. Where it is absent, stage a roster containing exactly the verified original two UIDs with `invitationId: null`. When replacing an existing roster, compare its exact authorized keys and roles first. Set the operator-only `accessMode: 'roster-required'` on `households/home` with a conditional transaction that also verifies or creates the same roster. A missing roster then denies access instead of reviving the old allowlist.
4. Verify both existing users can open the original household and that an unauthorized user remains denied. Compare pre/post counts and spot-check existing profiles, history, receipts, purchases and preferences. Verify the activity composite index remains ready and confirm a real tenant-scoped query. Client releases can then proceed in stages.
5. If Hosting rolls back, keep schema-compatible Rules, indexes and roster in place. Recover a missing roster from the latest independently approved membership snapshot. Keep `accessMode: 'roster-required'` and never restore the obsolete original allowlist after membership changes.

The recovery procedure and physical sessions require operator verification before production. Firestore Emulator does not enforce compound index availability. Keep existing indexes when configuring the shared collection-scoped activity index. [Firestore indexes](https://firebase.google.com/docs/firestore/query-data/indexing) · [Firestore emulator](https://firebase.google.com/docs/emulator-suite/connect_firestore) · [Managed export requirements](https://firebase.google.com/docs/firestore/manage-data/export-import)

## Project-level free-tier capacity projection

Assume two active members per household, 16 shopping changes a day, one 15-line receipt a day, a 30-item listener refreshed twice per member daily, two activity pages and roughly two configuration writes. Budget 56 writes and 450 reads per household-day for shopping, staged receipt writes, transaction reads, listener results and rules dependency reads. Price-history page loads, repeated receipt staging, heavy churn and notification read updates can raise this. Model 50 KiB per household-day for documents and indexes and 23 MB per household-month for Hosting traffic with reusable caches. Hosting assumes two cold English OCR downloads a month per household and modest image browsing. All figures are planning estimates.

| Households | Firestore reads/day | Firestore writes/day | New stored data/month | Hosting transfer/month |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 450 | 56 | 1.5 MiB | 23 MB |
| 5 | 2,250 | 280 | 7.3 MiB | 115 MB |
| 10 | 4,500 | 560 | 14.6 MiB | 230 MB |
| 25 | 11,250 | 1,400 | 36.6 MiB | 575 MB |
| 50 | 22,500 | 2,800 | 73.2 MiB | 1,150 MB |
| 100 | 45,000 | 5,600 | 146.5 MiB | 2,300 MB |

Spark Standard quotas are shared by the project, including 50,000 reads and 20,000 writes daily, 1 GiB of stored database data, and 10 GiB monthly database outbound traffic. Hosting and Authentication have independent limits. Start with a limited cohort, measure actual workloads and transfer, and pause onboarding before sustained consumption reaches 70% of any applicable cap. A projected 100-household cohort is already near the read cap before burst usage. [Firestore quota](https://firebase.google.com/docs/firestore/quotas) · [Hosting quota](https://firebase.google.com/docs/hosting/usage-quotas-pricing) · [Authentication limits](https://firebase.google.com/docs/auth/limits)
