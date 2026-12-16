# Multi-tenancy security

`households/{id}/access/roster` assigns owner, administrator and member only within its tenant. The owner is protected from application role changes. Managers cannot grant themselves access. Verified email binds invitation requests and the approval transaction verifies the original request and expiry. Creation and recovery remain operator-controlled. Project IAM remains separate from household roles.

The original `home` household uses `roster-required` authority in production. During staging, the roster had no effect on access or roles and its contents remained private. The marker requires a live roster and prevents resurrection of former access after the roster disappears. See [TENANCY.md](TENANCY.md) for the staged migration and recovery.

`householdDirectories/{uid}` is get-only for that Auth UID. It stores at most ten candidate IDs consumed by the client. Discovery verifies each candidate with a fresh server-backed settings read. A stale hint grants no access, and an unauthorized label is never displayed. Controlled onboarding currently requires the operator to add directory hints. Remove revoked hints through the controlled operator workflow. Household managers may update their own display name with constrained fields and a server timestamp.

Production shopping, activity, per-recipient notifications and profiles enforce the same household membership boundary. Candidate barcode evidence, receipts and price paths are independently gated. Switching performs a full navigation and clears ephemeral Firestore state. Local favorites use tenant and UID in their storage key. After revocation previously received offline data can remain visible until reconnection or session clear. Firestore Rules prevent subsequent server access.
