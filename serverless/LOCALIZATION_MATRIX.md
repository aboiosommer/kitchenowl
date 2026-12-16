# Localization matrix

Arabic remains the default. A bilingual release needs a shared dictionary for static HTML and runtime strings. UI language is per authenticated user, separate from household authority and shared purchase data. The signed-out choice applies before sign-in. A signed-in preference must rehydrate on account switching without exposing another account's preference.

| Surface | Static text | Runtime and formatting | Evidence needed |
| --- | --- | --- | --- |
| Authentication and password establishment | Headings, field labels, reset, language | Auth errors, status, accessible visibility label | Both languages, offline and password reset |
| Dashboard and purchases | Navigation, sections, dialogs | Counts, pluralization, dates, messages, statuses, KWD, quantities | Cross-language sessions, unchanged concurrent purchase and undo |
| Catalog and favorites | Filters, search, empty states | Bilingual visible catalog names, category labels, aliases and units | Existing IDs and favorites, both layout directions |
| History and activity | Tabs, detail headings, empty states | Localized templates and timestamp rendering | Preserve item names, notes and actor snapshots |
| Account and family | Language control, settings, invitation fields | Roles, feedback, validation and notifications | Mixed preferences, sign-out, invitations and revocation |
| Barcode and finance candidates | Scanner, receipts, budget and reports | Permission failures, validation, currency, totals | Independently gated localized releases |

Translate unit and status labels at render time while preserving their stored values. Resolve app-generated text by explicit keys. Treat user-entered text, item snapshots and actor labels as data. Test key parity and accessibility, directional icons and mixed-language rendering in Chromium and WebKit.
