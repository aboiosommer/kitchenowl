import json
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[2] / "kitchenowl"

class LocalizationTests(unittest.TestCase):
    def test_arabic_coverage_and_placeholders(self):
        en, ar = [json.loads((ROOT / "lib/l10n" / f"app_{lang}.arb").read_text(encoding="utf-8")) for lang in ("en", "ar")]
        for key, value in en.items():
            if key.startswith("@"):
                continue
            with self.subTest(key=key):
                self.assertTrue(ar.get(key))
                for placeholder in en.get("@" + key, {}).get("placeholders", {}):
                    self.assertRegex(ar[key], r"\{" + re.escape(placeholder) + r"(?:\s*[,}])")
        self.assertEqual(ar["appTitle"], "منزل")
        self.assertEqual(en["appTitle"], "Manzil")

    def test_web_identity(self):
        manifest = json.loads((ROOT / "web/manifest.json").read_text(encoding="utf-8"))
        self.assertEqual(manifest["short_name"], "منزل")
        self.assertEqual(manifest["display"], "standalone")
        self.assertEqual(manifest["theme_color"], "#173E37")
        self.assertIn("Manzil | منزل", (ROOT / "web/index.html").read_text(encoding="utf-8"))

if __name__ == "__main__":
    unittest.main()
