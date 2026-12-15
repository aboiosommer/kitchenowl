# Household commercial packages

Commercial package discovery reads existing household-manual barcode mappings when a member opens the advanced quantity panel. A canonical GTIN or encoded Code 128 document ID identifies each exact package. Generic product IDs and shopping quantities retain their existing meanings.

The panel reads at most 25 mapping documents for the selected generic product. Search covers those results and accepts Arabic or English names, brand, recorded variant, package size and barcode. Exact package choices display the original barcode, size and pack count. Equivalently sized packs can share a size preference while barcode choices stay separate. Receipt history opens the existing approved history view. Missing brand details, commercial images and prices are omitted. Household registrations carry household provenance.

## Integration

Mount the picker in the quantity form above its submit button. Use its returned selection inside the existing item add transaction. A scanner-confirmed result can initialize the panel using `{ mapping: { id, data } }`. On account transition, clear the picker together with the quantity dialog. Keep ordinary quick-add free of barcode reads and preselect the previous cycle preference in the quantity panel.

A member-only Rules list allowance with a limit of 25 enables discovery without changing mapping creation privileges. Firestore Rules cannot inspect the equality filter directly. A member can read any bounded page of the mapping collection within their household. Explicit server reads and session generation checks prevent late responses from a previous account from being rendered.

The optional `commercialPreference` item field should use an exact-key map and always include a strict boolean `acceptsAlternatives`.

| Mode | Additional required keys | Validation |
| --- | --- | --- |
| `any` | None | `acceptsAlternatives` is true. Omitting the field describes the same behavior for legacy records. |
| `brand` | `brand` | Nonempty text of at most 80 characters. |
| `size` | `netQuantity`, `netUnit`, `packCount` | Apply existing barcode range, unit and pack count constraints. |
| `exact` | `packageId` | Canonical barcode document ID referencing the same household and generic product. |

Write the preference in the item creation or repeat transaction. Within an existing cycle, retain it when transitioning status, reconciling or editing unrelated fields. If adding preference edits, validate and record the previous and next values as part of the same activity event. Exact package lookups in Rules should run only when the choice changes. The archive retains the previous completed cycle document as-is. Firestore Rules tests should cover missing exact references, cross-product references, nonmembers, invalid preference maps and the 25-document listing bound.

Approved receipt history remains the source of prices. Live retailer feeds, automatic verification and public catalog imports are outside this implementation. Suggestions based on prior purchases require an approved receipt that contains an exact linked barcode, along with its date and source.
