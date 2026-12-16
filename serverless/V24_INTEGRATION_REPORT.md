# V2.4 integration report

GitHub compared production `cf90f468e80c0a60c1dbe400da09c27814d878cb` against tenant foundations `87e0c6ab2925e952e6728391f4dfd3e748e6e397`. The tenant branch was 15 commits ahead and 5 behind. V2.3 `8c9864723fa45ead08b9ff86d24d1fdc7d7d8096` was 14 ahead and 5 behind production. The merge base was `0fd43c27967bafc173ea2c82d4ac89e5460564d9`. V2.4 has a dedicated branch and incorporates V2.3 through the tenant parent.

| Feature | Integration |
| --- | --- |
| In-app notifications | Preserved UI, pagination and read-state format. Scoped listeners, own-state documents and preferences to the selected tenant. |
| Profiles and username | Kept sealed actor attribution and tenant-private profiles, including the legacy event compatibility test. |
| Quick-add and purchases | Retained idempotent operation IDs and authoritative race recovery. Reconciled package and receipt evidence with purchase revision checks. |
| Members and invitations | Preserved verified-email request and manager approval. The explicit marker controls original-household migration. |
| Household switching | Private operator-managed UID directory. Every choice requires an online read authorized in that household. |
| Barcode, receipts and private history | Retained the V2.3 scanner, exact package mapping, integer-fils accounting, receipt approval/void and reconciliation. |
| Auth, indexes and worker | Kept session Auth, the activity index and static cache versioning. Emulator configuration is loopback-only. Free-plan production migration stays gated. |

Eight overlapping files required explicit conflict resolution. The merge retained both feature branches in history. A legacy receipt regression exposed the Rules evaluator expression ceiling. The exact field-set check now compares set equality while retaining the same schema constraints. Use the QA report for executed checks and remaining release gates.
