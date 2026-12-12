# MANZIL staging deployment
Not authorized for production. Recommended initial x86_64 VPS: 2 vCPU, 4 GB RAM, Ubuntu 24.04 LTS. Validate load and storage before launch.
1. Provision only after owner approves provider, costs and region. Restrict SSH to authorized keys and firewall access; expose only HTTPS/HTTP for Caddy and necessary administrative access.
2. Build the reviewed commit in trusted CI or on a separate builder; publish the reviewed image to an authorized registry and record its digest. Pin a supported PostgreSQL 15 image digest and scan both.
3. Create a dedicated OIDC application with two approved subjects, enforced MFA, verified issuer and recovery. Configure the exact redirect URI from upstream OIDC documentation. Do not share credentials in chat or public GitHub.
4. Keep deployment configuration outside the checkout. Populate the example environment variables with image digests and HTTPS origin. Generate JWT and database secrets locally using a cryptographic RNG. Ensure secret files are readable by the relevant container UID only; verify ownership and access before startup. Docker Compose file secrets are host files, not automatically encrypted.
5. Validate using docker compose --env-file /secure/path/manzil.env -f deployment/manzil/compose.staging.yml config --quiet. Start behind a firewall in isolated staging. Configure Caddy on the host with the supplied template and MANZIL_HOST; validate config and DNS/TLS before exposure.
6. Verify health, closed registration, approved OIDC logins, denial of third identity, session revocation, two-device sync, backup/restore and iOS installation. Keep production data out until acceptance.
7. Back up PostgreSQL and application /data consistently, encrypt backups off-host, restrict access and perform a restore drill.
No server or registry has been provisioned. No purchase or cloud account access is implied.
