# MANZIL V2.3 readiness remediation

## Release position

The changes are on `manzil/smart-household-intelligence-v23`. The live application remains V2.2. The earlier email update and its existing account identifier are outside this change. No paid service or release is needed to run these tests.

## Receipt imports and arithmetic

The legacy small receipt shape remains readable and retains its validation rules. New receipts use a schema 2 approval protocol under the existing household receipt collection.

1. The importer confirms the reviewed receipt. A deterministic private fingerprint reserves a draft header. The header fixes the importer, approved household purchaser, date, expected line count, charges and expected total. The client resumes only the same draft contents.
2. Write one immutable document per line. Firestore Security Rules verify allowed fields, integer thousandths and fils, signed rounding, discount, actor and line index. Progress is saved incrementally. An interrupted attempt can resume with the same corrected data.
3. Write immutable block summaries of up to four lines. Write part summaries of up to four blocks. Rules calculate each subtotal from existing child records. The final update must independently reconcile up to seven part summaries before approval. Thus all expected lines must be present, and the header must satisfy `subtotal - discount + fees = total`. The numeric verification is performed by Firestore, including the final receipt transition.
4. A draft or void receipt contributes zero to spending and visible price history. Approval and void status changes retain the underlying audit record. An unplanned receipt line stays in spending without creating a shopping item.

The hierarchy permits 112 lines and uses Firestore's bounded rule lookups. Emulator cases exercise 1, 10, 25, 50 and 100 lines. This design uses approximately `2 + n + ceil(n/4) + ceil(n/16)` direct writes for one approved receipt, excluding historical price projections. At 100 lines, that is 134 writes before projections. Rules, transaction reads and reporting are additional usage. A receipt with corrected financial fields needs a new reviewed draft; retaining a voided or cancelled chain preserves the audit record. Server-side duplicate protection prevents a retry with the same approved receipt identity. It does not attest to what was printed on a physical receipt.

## Reconciliation, spending and price history

The approved receipt stores the purchaser separately from the importer. The importer previews a line against a pending or postponed item and confirms the change. Exact catalog links are preselected. Generic matches require confirmation. The transaction checks the revision and uses one immutable application marker per receipt line. It completes the purchase with the recorded purchaser or subtracts the compatible quantity and preserves the existing cycle. Weight conversions support kilograms and grams. An unsupported conversion leaves the shopping item untouched.

Spending paginates all result pages for the selected and previous month, excluding drafts and voids. Category totals are computed on demand from approved lines and preserve a separate label for receipt-level discounts and fees. The owners and administrators of a migrated roster can set a monthly receipt budget. Manually recorded V2.2 spending is reported separately until linked to an approved receipt line with the same paid amount. The link is validated in both directions, preventing duplicate use of either source. If a linked receipt is voided, its manual cost reappears for review. Category budgets and a fully unified spend total for unlinked expenses are deferred.

A reviewed barcode on a receipt line links it to an existing immutable package mapping. The household price index accepts only observations verified against an approved receipt, with a whole number of packages. History excludes voided receipts and shows paid package and standardized unit price, retailer, date, discounts, recent trends, and recorded minimum and maximum. The latest offers per retailer are sorted by paid package price. These are historical household payments. Receipt-level discounts are excluded from comparison while their allocation to individual products is unknown. Line-level discounts are retained. The importer can retry indexing from the spending view if the post-approval index write was interrupted.

## OCR remediation

The installed open-source engine remains Tesseract.js. The browser uses the Arabic, English or bilingual model selected in the image controls. Its readout supplies word geometry to a parser that groups local words into lines, recognizes the order of the amount columns and accepts an arithmetic interpretation only if it is unique. If two total values are recognized, review requires a user-entered total. Number normalization accepts Arabic-Indic and Western numerals and common decimal separators. Missing or uncertain monetary fields require correction. Up to four images can be processed sequentially on-device with bounded image dimensions, optional crop and contrast, manual rotation, and vertical keystone correction. The worker, model data and runtime assets are lazy and served from a content-hashed directory. Receipt images and raw OCR text are temporary on-device data.

The 60 synthetic fixtures include 20 English, 20 Arabic and 20 bilingual receipts with synthetic Kuwait-style supermarket columns, variable font size, faded image text and digital noise. Baseline and new parser scores use the same Tesseract readout for each fixture. Outputs and definitions appear in the QA report. No redacted real receipt corpus was supplied. Tesseract's diagnostic Arabic captures often misrecognized a numeric column as Arabic letters or omitted the decimal mark before parsing. This is an engine-side numeric recognition problem as well as a layout problem. Fixing layout alone did not recover the measured Arabic monetary fields.

PaddleOCR PP-OCRv5 has an Arabic recognizer, and ONNX Runtime Web supports local WebAssembly inference. Neither was exercised with this candidate or a physical iPhone, so the build adds no alternative engine or dataset dependency. [PaddleOCR multilingual recognizers](https://www.paddleocr.ai/main/en/version3.x/algorithm/PP-OCRv5/PP-OCRv5_multi_languages.html) · [ONNX Runtime Web](https://onnxruntime.ai/docs/get-started/with-javascript/web.html)

## Commercial data, roles and recovery

Barcode input remains private and uses the existing ZXing fallback and manual registration. No external lookup is enabled. Open Food Facts has documented API, attribution, licensing and request requirements, and candidate Kuwait product coverage is unvalidated. [Open Food Facts API documentation](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/)

The roster permits ten members, with immutable final ownership, delegated administrators and email-bound expiring single-use invitations. An operator creates any new Firebase Auth account separately; public registration stays disabled. Before migrating the two existing people, record a restricted backup of the legacy membership and current production release and compare the existing identities with the intended owner and member. Use a conditional authoritative roster create under the existing household path. Check both physical member sessions immediately. Before any new member approval, the previous authorized roster can be restored if both still match the legacy list. After new approvals or schema 2 writes, preserve the new rules and recover the frontend without deleting the roster, receipts, records or history.

The independent production gates remain closed pending household acceptance and live migration verification, physical iPhone camera verification, Arabic and bilingual OCR remediation on redacted representative receipts, and end-to-end financial acceptance. Only browser-engine and emulator findings are reported as verified.
