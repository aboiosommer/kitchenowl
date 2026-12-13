# MANZIL catalog 3.0 source register

## Public Kuwait market references

Pages were inspected on 13 December 2026. These are references for assortment and category coverage. Catalog records are editorial, generic and independently worded. An entry does not imply any retailer carries it, currently stocks it, or offers it at a particular price. The app downloads no retailer data.

| Public page inspected | Coverage that informed the taxonomy |
| --- | --- |
| [Talabat Mart Kuwait categories](https://www.talabat.com/kuwait/fresh-direct/categories) and [public department navigation](https://www.talabat.com/kuwait/meat/ready-to-eat/ready-meals) | Produce, leafy greens, dates, bakery formats, meat and poultry, dairy, pantry, cleaning, disposables, baby, pets and stationery. |
| [LuLu Hypermarket Kuwait grocery](https://gcc.luluhypermarket.com/en-kw/grocery/) and [Kuwait department index](https://gcc.luluhypermarket.com/en-kw/categories/) | Fresh seafood, meat, dairy, baked goods, rice and pulses, spices, frozen foods, cooking, personal care, pets, baby and household goods. |
| [The Sultan Center Kuwait storefront](https://www.sultan-center.com/) and [seasonal assortment](https://www.sultan-center.com/seasonal) | Pantry staples, preserved food, deli, fresh produce, tissues and seasonal assortment. |
| [City Hypermarket Kuwait grocery](https://www.cityhyper.com/grocery/) | Food cupboard, breakfast, beverages, frozen goods, baby, home care, personal care, health essentials and pets. |

## Editorial coverage and inclusion rules

- The `.types` files contain internally curated Arabic and English labels, including GCC produce and seafood, Ramadan and Eid essentials, internationally common ingredients, stationery, durable kitchen supplies and basic household first-aid equipment. Seasonal suitability and dialect spellings reflect editorial selection.
- Entries represent a product type, species, material, preparation or intended use that makes a real shopping difference. A package size or alternate spelling belongs in quantity controls or aliases. Retailer SKUs, descriptions, links, photographs, brands and pricing are outside the reference dataset. A colloquial trademark may be a search alias for a generic type.
- Editorial staple flags identify common household basics for ordering. They do not represent retail market share. Recent and frequent views count this household’s actual completed and archived purchases and use Firestore only when those views or the archive are requested.
- Existing IDs and their original names and categories remain in the legacy mapping. The UI can correct a display label, such as `beetroot` → شمندر, while preserving the underlying ID and historical records. Generic fallback entries from the previous release remain available alongside more specific types where meaningful.

## Fields and maintenance

Each source record pins its stable ID before the English and Arabic names. The generated `catalog-v3.json` carries a version, category icon and unit defaults, product-specific unit overrides, legacy mappings and optional aliases. Keep the pinned ID when editing terminology. Add aliases to the same product for regional synonyms. Register unambiguous Kuwaiti, Levantine, Egyptian, general Arabic and English variants in `generate.mjs`. Preserve each existing legacy key.

Run `npm run test:catalog` for the minimum count, stable IDs, unique normalized names and aliases, bilingual fields, unit membership, compression budget and search timing. The browser emulator tests also cover search, category navigation, lazy rendering, quick-add, favorites, and recent/frequent purchases. The small legacy `catalog.json` remains available to V2.1 clients during service-worker transitions.
