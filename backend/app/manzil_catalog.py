"""Local, deterministic category suggestions; no external calls."""
import json
from functools import lru_cache
from pathlib import Path
import unicodedata

ROOT = Path(__file__).resolve().parents[1] / "templates"

def normalize(value: str) -> str:
    value = unicodedata.normalize("NFKC", value).casefold()
    value = "".join(c for c in value if not unicodedata.combining(c) and c != "ـ")
    return " ".join(value.translate(str.maketrans("أإآٱى", "ااااي")).split())

@lru_cache(maxsize=1)
def category_index() -> dict[str, str | None]:
    data = json.loads((ROOT / "l10n/ar.json").read_text(encoding="utf-8"))
    attrs = json.loads((ROOT / "attributes.json").read_text(encoding="utf-8"))
    index = {}
    for key, name in data["items"].items():
        category = attrs["items"].get(key, {}).get("category")
        if category not in data["categories"]:
            continue
        name = normalize(name)
        if name in index and index[name] != category:
            index[name] = None
        else:
            index[name] = category
    aliases = {
        "بندورة": "tomatoes", "بطاطس": "potatoes", "روب": "manzil_yogurt",
        "زبيدي": "manzil_zubaidi", "هامور": "manzil_hamour",
        "رز": "rice", "عيش": "rice", "كلينكس": "manzil_tissues",
        "بامبرز": "manzil_diapers", "لبن زبادي": "manzil_yogurt",
    }
    for name, key in aliases.items():
        category = attrs["items"].get(key, {}).get("category")
        if category in data["categories"] and normalize(name) not in index:
            index[normalize(name)] = category
    return index

def suggest_category_key(name: str) -> str | None:
    return category_index().get(normalize(name))
