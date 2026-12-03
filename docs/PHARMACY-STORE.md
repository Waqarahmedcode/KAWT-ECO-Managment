# Independent Khidmat-e-Alam Pharmacy

Implemented 3 December 2026. The store is separate from the **Camp project** pharmacy ledger. Existing ERP billing remains external; this portal records supplied statements and inventory sources, rather than connecting to that ERP automatically.

## Entry and access

- `/pharmacy/login`: dedicated signup and sign-in. Email confirmation and administrator approval are required; signup grants no permissions.
- `/pharmacy/access`: own request/status. Administrators approve verified dedicated accounts as operators or aggregate-only viewers through the pharmacy Access tab.
- `/pharmacy`: Stock, Finance & performance, and Access. Dedicated pharmacy accounts return here from the main workspace link; they do not gain clinical or organization-wide finance access.
- Existing administrators and pharmacists retain their authorized store access. Database policies enforce access, including immediate revocation; hiding navigation is not the access control.

## Inventory and sources

Medicines retain supplied generic, brand, medicine name, strength, unit, batch, expiry and supplier. No generic is inferred from a brand. Opening stock, receipts, issues, returns, wastage, signed adjustments and physical counts are distinct. Counts compare with book stock without silently changing it. Historical negative balances and concurrent overselling are rejected. Corrections use revisions and an audit trail; cancellation is reversible.

Manual entry and CSV/XLSX/PDF/image extraction are available. Extraction produces editable drafts only; the user reviews and explicitly saves up to 200 rows per batch. Missing generic names, units and ambiguous dates need manual correction. OCR quality depends on the supplied document. Extraction accepts up to 4 MB; original private attachments accept up to 8 MB. PDF extraction handles up to twelve pages and uses first-page OCR for a scanned source. Larger/complex sources should be split or entered manually. Import hashes and row references prevent the same source row being counted twice.

Originals are stored in `private-pharmacy-sources`; source downloads require operator access and use short-lived signed links. Viewers receive aggregates without original documents, notes or editable ledger rows.

## Finance and central reporting

Record actual daily, calendar-month or custom source periods. Net sales, cash collections, purchases, cost of sales and operating expenses are separate PKR amounts. Blank means unknown. Purchases are not treated as cost of sales; profit is shown only with the necessary known costs.

A containing monthly statement supersedes contained daily statements for combined totals. Crossing source periods withhold totals until resolved. Partial periods are excluded instead of fabricating daily values from monthly statements. The screen explains source coverage, exclusions and conflicts. CSV exports, charts and browser Print / Save as PDF are provided. Inventory quantities keep their units; unlike units are not summed into a misleading total.

Central Dashboard receives the store summary and Lab shift counts. Central and Lab views refresh every fifteen seconds and on focus. Lab administrators also receive staff/date/shift test performance with CSV and print support. Reference test values are explicitly separate from actual cash collections; names identify the current account, not independently verified historical attendance.

## Validation

`npm run test:unit` includes pharmacy calculation/import contracts. `node tests/pharmacy-workflow.mjs` uses guarded loopback Auth/storage and a disposable SQL database: stock concurrency, corrections, idempotency, source overlap, scoped access and revocation, real XLSX/PDF extraction, reviewed CSV upload/save, duplicate rejection, mobile layout, exports and Lab staff/shift integration. Signup is stubbed; it sends no email and creates no live staff accounts. `npm run test:initialization` checks repeatable migrations; `npm run build` and `npm run lint` remain required.

Migration `202612030023_pharmacy_store.sql` is included in the existing guarded Netlify database initialization. No historical ERP files, patient records, real staff approvals or source reports are fabricated by deployment.
