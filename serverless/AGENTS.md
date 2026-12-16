# MANZIL engineering instructions

Read [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md) before changing the application. It records the verified release, open work, deployment gates and recovery procedures. Use [README.md](README.md) for commands and household access, and [catalog/SOURCES.md](catalog/SOURCES.md) for generic catalog provenance.

- Keep MANZIL worktrees separate from Smart Exam Studio. Keep emulators on `127.0.0.1` and use synthetic data for tests.
- Target the existing `manzil-bdcbf` project on Spark. Keep Cloud Billing disabled and unlinked.
- Treat Firebase UIDs and verified membership as the authority. Do not commit credentials, real household information or unredacted receipts.
- Use one Git branch per deployable increment. Publish the exact tested Git tree and require all applicable GitHub workflows before promoting it.
- Verify production assets, rules, membership, billing, data preservation and rollback after every promotion.
- Record the scope, current evidence, migrations and open defects in PROJECT_CONTEXT.md when changing release status.
