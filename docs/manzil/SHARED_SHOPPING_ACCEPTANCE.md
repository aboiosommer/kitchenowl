# MANZIL release acceptance — shared shopping
Status: not released. All checks below require a running isolated staging instance unless marked static.
- Two independent accounts A/B assigned to one household; third test account C outside it.
- A opens catalog, selects category, taps item without typing; B sees it.
- B adds a different item; A sees it. Both remove different items concurrently; both converge.
- Both remove the same item concurrently: one logical completion, no duplicate history, no error.
- Verify reconnect, stale catalog selections, offline queue and failed request indication.
- Verify quantity and notes; distinguish removed items from confirmed purchases. Purchaser identity, explicit completion status and undo remain implementation requirements.
- C cannot list, add, remove, subscribe or receive household data even with known IDs.
- Revoke membership and tokens while socket is connected; verify no further access.
- Verify browser same-origin polling and socket behavior with production TLS and private mode.
- Verify KWD three decimals, RTL, touch targets, iPhone home-screen installation and dark mode.
- Review Docker image, scan dependencies and container, test backup/restore, verify restricted OIDC and MFA.
- Do not deploy real data before acceptance. No secrets in repository.
