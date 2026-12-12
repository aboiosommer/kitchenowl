import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("manzil_catalog", ROOT / "backend/app/manzil_catalog.py")
catalog = importlib.util.module_from_spec(spec)
spec.loader.exec_module(catalog)

class CatalogTests(unittest.TestCase):
    def test_templates(self):
        base = ROOT / "backend/templates"
        ar = json.loads((base / "l10n/ar.json").read_text(encoding="utf-8"))
        en = json.loads((base / "l10n/en.json").read_text(encoding="utf-8"))
        attrs = json.loads((base / "attributes.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(ar["items"]), 179)
        for key, name in ar["items"].items():
            self.assertTrue(name.strip())
            self.assertIn(key, en["items"])
            self.assertIn(key, attrs["items"])
        for key in ("manzil_meat", "manzil_seafood", "manzil_cleaning", "manzil_baby"):
            self.assertIn(key, ar["categories"])
            self.assertIn(key, en["categories"])

    def test_local_matching(self):
        for name, category in {
            "بندورة": "fruits_vegetables", "بَطَاطِس": "fruits_vegetables",
            "  حليب  ": "dairy", "روب": "dairy", "دجاج": "manzil_meat",
            "هامور": "manzil_seafood", "زيت زيتون": "canned",
            "بامبرز": "manzil_baby", "سائل غسيل الصحون": "manzil_cleaning",
            "رز": "grain",
        }.items():
            with self.subTest(name=name):
                self.assertEqual(catalog.suggest_category_key(name), category)
        self.assertIsNone(catalog.suggest_category_key("غرض غير معروف"))
        self.assertIsNone(catalog.suggest_category_key(""))

if __name__ == "__main__":
    unittest.main()
