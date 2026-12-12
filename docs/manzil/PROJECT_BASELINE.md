# MANZIL | منزل

Status: development only; not approved for production.

## Scope
Two separate accounts in one private household. Arabic-first RTL and English, KWD, categorized shopping checklist, quantities, notes, real-time synchronization and purchase history. Preserve upstream AGPL-3.0 license and attribution.

## Architecture
Retain upstream Flutter and Flask architecture. Evaluate supported PostgreSQL deployment and OIDC identity provider with MFA. Prefer mobile web/PWA for custom branding without app-store distribution; verify iOS installation and behavior.

## Security release gates
- Disable public registration; verify invitation and recovery controls.
- Require HTTPS, secure sessions, MFA at identity provider, least privilege.
- Test cross-household authorization on all APIs and realtime channels.
- Keep secrets and personal data outside public repository. No production credentials in commits or logs.
- Pin reviewed release and dependencies; scan dependencies and container images; resolve critical/high findings before launch.
- Verify encrypted storage and backups, restore procedure, rate limits and log redaction.
- Validate iOS two-account synchronization, offline behavior, RTL, accessibility and KWD formatting.
- Obtain explicit approval of hosting costs and deployment before production.

## Delivery
1. Inventory upstream code and security controls.
2. Implement localization and branding in isolated branch.
3. Test and review changes before merge.
4. Deploy private instance with public registration disabled only after security gates pass.

Upstream README identifies project as public alpha. Treat this as a risk and do not assume production readiness or security certification.
