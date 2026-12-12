# MANZIL — deployment readiness
Status: not approved for production.
Verified on commit 58a71b68: Flutter web build and security checks passed; container built and PostgreSQL started; runtime test stopped at catalog assertion.
Arabic catalog contains 179 keys and 175 distinct trimmed names. Updated runtime assertion checks all distinct names, not a reduced arbitrary threshold. Re-run must pass.
## Release gates
1. Pass runtime CI with synthetic accounts and verify catalog, shared list, outsider denial and repeated removal.
2. Verify simultaneous removals and real-time events in two independent browser sessions; verify reconnect and token/membership revocation.
3. Complete private identity provider setup restricted to exactly approved users, MFA and recovery; verify public signup, onboarding, password and long-lived token creation denied.
4. Select supported hosting and explicit budget approval before provisioning; deploy an isolated staging instance first. Use reviewed image digests, HTTPS reverse proxy, private database, secure secret storage and encrypted backups. Test restoration.
5. Scan container and dependencies; resolve unacceptable findings. No production data during testing.
6. Verify actual iPhone home-screen installation, Arabic RTL, KWD display and accessibility.
7. Confirm purchaser attribution and undo requirements; removal history alone is not confirmed purchase history.
No cloud resources, public endpoint or paid services have been provisioned. Keep all credentials out of public GitHub.
