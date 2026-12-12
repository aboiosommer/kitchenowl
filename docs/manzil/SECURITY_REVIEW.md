# MANZIL — Initial security review
Status: static review only; production blocked. Reviewed development branch configuration, Dockerfile, compose files, Python/Flutter manifests, entrypoint and upstream self-hosting/OIDC docs.

| ID | Observation | Required remediation |
|---|---|---|
| SEC-001 | JWT fallback and compose placeholder | Fail closed in production; random secret via secret store; test missing/weak values |
| SEC-002 | Sample HTTP port mapping | Loopback binding behind TLS proxy; HSTS after HTTPS validation; test websocket |
| SEC-003 | Sample database credentials | Unique generated secret; no DB published port |
| SEC-004 | Mutable image tags and build tooling | Pin reviewed image digests, toolchain and lockfiles; scan SBOM |
| SEC-005 | 15 minute access, 30 day refresh defaults | Evaluate 7 day refresh and verify rotation/revocation |
| SEC-006 | OIDC can auto-provision users | Restrict IdP app assignment to two identities, require MFA, test deny and revocation |
| SEC-007 | Socket origin trusts forwarded headers | Strip untrusted headers at proxy; test origin and household isolation |
| SEC-008 | Optional MCP, metrics, AI and external integrations | Disable or leave unconfigured unless needed; test outbound data flows |

Positive controls: registration defaults closed, bcrypt integration, secret-file support, database URL construction, container entrypoint drops privileges, Arabic locale declared. None independently establishes security assurance.

Release gates: review auth controllers, token revocation, object-level access, websocket membership, upload handling, SSRF and recovery. Run dependency and container scans, integration tests and backup restore. No real data until approval. Public repository: no credentials or personal data. Upstream alpha status remains a risk.
