# Localization matrix

Arabic remains the default. The deployed interface uses a shared English dictionary with Arabic source copy. The sign-in selector stores the guest preference. Account preferences are stored locally under the authenticated UID on that device. Switching accounts resolves the correct preference and selecting a language from Account redraws the active view with no Firestore write or listener restart. Authentication action emails use the current UI locale.

| Surface | Static text | Runtime and formatting | Evidence needed |
| --- | --- | --- | --- |
| Authentication and password establishment | Headings, field labels, reset, language | Auth errors, status, accessible visibility label | Both languages, offline and password reset |
| Dashboard and purchases | Navigation, sections, dialogs | Counts, pluralization, dates, messages, statuses, KWD, quantities | Cross-language sessions, unchanged concurrent purchase and undo |
| Catalog and favorites | Filters, search, empty states | Bilingual visible catalog names, category labels, aliases and units | Existing IDs and favorites, both layout directions |
| History and activity | Tabs, detail headings, empty states | Localized templates and timestamp rendering | Preserve item names, notes and actor snapshots |
| Account and family | Language control, settings, invitation fields | Roles, feedback, validation and notifications | Mixed preferences, sign-out, invitations and revocation |
| Barcode and finance candidates | Scanner, receipts, budget and reports | Permission failures, validation, currency, totals | Independently gated localized releases |

Translate unit and status labels at render time while preserving their stored values. Resolve app-generated text by explicit keys. Treat user-entered text, item snapshots and actor labels as data. Test key parity and accessibility, directional icons and mixed-language rendering in Chromium and WebKit.

The current sign-in, lists, catalog, item actions, purchase history, activity, notifications and family screens passed both layout directions. Stored item names, profile names, usernames, purchase snapshots and notes stay in their original form. Search continues to use both Arabic and English catalog labels and aliases. Barcode and manual finance candidates require this localization coverage when separately integrated. [QA report](V25_QA_REPORT.md)
