"""Fail-closed configuration validation for MANZIL deployments."""
import re
from urllib.parse import urlsplit


def validate_secret(value: str | None, name: str) -> None:
    if not value or len(value) < 32 or len(set(value)) < 12:
        raise RuntimeError(f"{name} must be a strong generated secret")
    if value.lower() in {"please_change_me", "super-secret"}:
        raise RuntimeError(f"{name} must not use a default")


def validate_origin(value: str | None) -> None:
    if not value or any(c.isspace() for c in value):
        raise RuntimeError("FRONT_URL must be an HTTPS origin")
    try:
        parsed = urlsplit(value)
        valid = (parsed.scheme == "https" and parsed.hostname
                 and not parsed.username and not parsed.password
                 and not parsed.query and not parsed.fragment
                 and parsed.path == "" and parsed.port != 0
                 and bool(re.fullmatch(r"[A-Za-z0-9.:-]+", parsed.hostname)))
    except ValueError:
        valid = False
    if not valid:
        raise RuntimeError("FRONT_URL must be an HTTPS origin")


def validate_private_mode(*, secret, origin, registration, onboarding_disabled,
                          password_login_disabled, issuer, client_id, client_secret,
                          refresh_days, metrics, mcp_enabled, debug):
    validate_secret(secret, "JWT_SECRET_KEY")
    validate_origin(origin)
    if registration or not onboarding_disabled or not password_login_disabled:
        raise RuntimeError("MANZIL requires closed registration and OIDC-only login")
    if not issuer or urlsplit(issuer).scheme != "https" or not urlsplit(issuer).hostname:
        raise RuntimeError("MANZIL requires an HTTPS OIDC issuer")
    if not client_id or not client_secret:
        raise RuntimeError("MANZIL requires OIDC credentials")
    if not 1 <= refresh_days <= 7:
        raise RuntimeError("MANZIL refresh lifetime must be 1–7 days")
    if metrics or mcp_enabled or debug:
        raise RuntimeError("MANZIL requires metrics, MCP and debug disabled")


def private_origin_allowed(origin: str | None, expected: str) -> bool:
    return origin == expected
