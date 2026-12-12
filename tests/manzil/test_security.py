"""Standalone tests for private-mode guards, without starting Flask."""
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location(
    "manzil_security", Path(__file__).resolve().parents[2] / "backend/app/manzil_security.py"
)
security = importlib.util.module_from_spec(spec)
spec.loader.exec_module(security)


class PrivateModeTests(unittest.TestCase):
    def settings(self):
        return dict(secret="0123456789abcdef" * 4,
                    origin="https://manzil.example.org", registration=False,
                    onboarding_disabled=True, password_login_disabled=True,
                    issuer="https://id.example.org", client_id="test",
                    client_secret="test-only", refresh_days=7,
                    metrics=False, mcp_enabled=False, debug=False)

    def test_valid_configuration(self):
        security.validate_private_mode(**self.settings())

    def test_reject_invalid_settings(self):
        for key, values in {
            "secret": [None, "", "super-secret", "PLEASE_CHANGE_ME", "a"*64],
            "origin": [None, "http://example.org", "https://example.org/path",
                       "https://user@example.org", "https://example.org:99999",
                       "https://example.org?x=1", "https://example.org/"],
            "registration": [True], "onboarding_disabled": [False],
            "password_login_disabled": [False], "issuer": [None, "http://id.example.org"],
            "client_id": [None, ""], "client_secret": [None, ""],
            "refresh_days": [0, 8, -1], "metrics": [True], "mcp_enabled": [True],
            "debug": [True],
        }.items():
            for value in values:
                with self.subTest(key=key, value=value):
                    settings = self.settings()
                    settings[key] = value
                    with self.assertRaises(RuntimeError):
                        security.validate_private_mode(**settings)

    def test_origin_exact_match(self):
        expected = "https://manzil.example.org"
        self.assertTrue(security.private_origin_allowed(expected, expected))
        for origin in [None, "null", "http://manzil.example.org",
                       "https://manzil.example.org.evil.example",
                       "https://other.example.org"]:
            self.assertFalse(security.private_origin_allowed(origin, expected))


if __name__ == "__main__":
    unittest.main()
