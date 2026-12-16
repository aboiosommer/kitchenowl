# MANZIL project context

## Current production and development

MANZIL is an Arabic-first household PWA in `aboiosommer/kitchenowl/serverless`. The production branch is `manzil/serverless-firebase`, the existing Hosting site is `manzil-bdcbf`, and the Standard Firestore database is in Dammam (`me-central2`). The catalog retains 1,855 generic IDs. Two existing Firebase Auth UIDs own the production household allowlist. Public signup is disabled.

The prior verified production baseline is `5f2975d13cc9e9a715e802c5781621063a722586`. Identity is additive and holds the same two-member authority under `households/home.memberUids`. Existing events retain their sealed UID and, when captured, their display-name snapshot. V2.3 receipt, imagery, historical price, budget and roster work is maintained on `manzil/smart-household-intelligence-v23`. Keep that development branch separate from production until its applicable release gates pass.

## Architecture decisions and traceability

| Work | Implementation and authority | Evidence and release gate |
| --- | --- | --- |
| A. In-app notifications | Derive activity cards from immutable shopping events. Keep read marker, a capped list of individually read IDs and category settings in one owner-only document per UID under the same household. | Rules tests for other recipients, nonmembers, cross-household operations and revocation. Browser tests for actor name, badge, mark-read, preferences and deep links. |
| B. Background push | Requires a trusted sender, per-device registration, authenticated recipient selection and physical iPhone delivery tests. | No sender or subscription provisioning in Release A. Verify credentials, financial terms and disabled Cloud Billing before approval. |
| C. Commercial imagery | Keep the static generic catalog separate from private package mappings. Only publish exact package imagery with recorded product evidence and rights. | V2.3 intake validator checks barcode, market, dimensions, WebP decode, content hash and provenance. Source evidence alone does not confer image reuse rights. |
| D/E. Tenant and household management | Keep the production legacy authority until an explicit, tested single-authority roster migration. Scope every tenant path and require authorized server-side membership. | Simulate host migration, archive retention and denial after revocation. Tenant selection in the browser confers no access. |
| F. Receipt and financial intelligence | Keep existing manual approval, correction and reconciliation separate from experimental OCR. | Preserve prior receipts and integer-fils arithmetic. Arabic and bilingual OCR acceptance remains open. |
| Performance and PWA | Optimistic quick-add and idempotent commit remain independent from notification listeners. | Capture local feedback, authoritative confirmation and browser state separately. Use the exact artifacts for service-worker upgrade checks. |

Source research is recorded in [PUSH_FEASIBILITY.md](PUSH_FEASIBILITY.md) and [catalog/COMMERCIAL_EVIDENCE.md](catalog/COMMERCIAL_EVIDENCE.md).

## Notification release design

The in-app feed uses one newest-page listener on the existing timestamp-ordered activity collection. Older pages are fetched on demand and cleared when the center closes. The badge counts matching unread events in the newest 21 records. Other-member activity is the default. Preferences, individual read status and mark-all state are shared across the same member's devices. The optional individual read set is capped at 100 entries. Mark-all advances a server-time cutoff and clears that set. No scheduled tasks, sender tokens, personal notification document copies or push payloads are part of this release.

The current event feed includes adds, repeats, quantity or unit changes, edits, cancellation, postponement, restore, purchase and undo. Due reminders and events belonging to future receipt, budget, family and price increments require separate evidence and integration. Opening a notification navigates to the relevant item-history query. The client stops subscriptions and clears memory on sign-out or denial. Existing Firestore activity rules provide recipient membership; a recipient can only fetch or mutate their own notification state. Firebase project IAM operators retain separate infrastructure access.

## Verification and recovery

- Use the lockfile and cached tooling. Security and mobile workflows run against a synthetic demo project using the loopback-only emulator config. Inspect both Chromium and WebKit mobile layouts.
- Before deployment confirm the source SHA, applicable CI, exact rules, required index state, existing account count, membership and Cloud Billing. Upload only the reviewed Hosting assets and additive rules.
- Independently match HTTPS asset hashes, confirm the worker activates and verify anonymous household denial after deployment. Compare private metadata only using a fingerprint. Signed-in public production smoke tests require the authorized members.
- Roll back Hosting to the verified preceding release if the interface fails. Keep compatible Firestore rules for saved profiles and notification state. No shopping, purchase or profile rewrite is required.
- Keep actual household data out of tests, logs, report examples and GitHub. Do not activate new infrastructure before an independent approval gate.

## Responsibilities

Research owns source and provider evidence. Architecture owns schema and migration decisions. Development owns scoped implementation. Security reviews tenant and recipient checks. Performance records synthetic before-and-after timings. Mobile QA verifies browser and eventual physical-device evidence. The release manager verifies the GitHub tree, cloud state, rollback target and post-deployment checks.
