# API Contract

Canonical contract for API responses consumed by the iOS app. Check this file before changing any mobile-consumed response shape.

## Rules

- JSON fields must be snake_case.
- Swift DTO properties must be camelCase with `CodingKeys` for snake_case fields.
- Endpoint changes must update this file and the matching Swift DTO under `ios/VEGA/Core/Network/DTOs/`.
- Required iOS fields must remain present or explicitly nullable.
- Keep historical mismatch notes so fixed bugs are not reintroduced.
- VEGA sends `X-VEGA-Request-ID` on every authenticated API request. Backend mobile routes echo it in the response header and include it in structured mobile logs.

## Responsibility Boundary

- VEGA owns Firebase Auth token retrieval through `AuthStore`, HTTP request construction through `APIClient`, local SwiftData cache, UI state, sync triggers, and user-visible error states.
- Auto-invoice backend owns Firebase ID token verification, user/session authorization, Firestore persistence, Gmail import, document processing, VAT/accounting logic, duplicate detection, file serving, and `/api/v1/**` response contracts.
- VEGA must not call Firestore or Gmail APIs directly. Backend routes consumed by VEGA must return JSON/mobile envelopes or raw file bytes; they must not return web redirects or HTML error pages.

## SERVER_LEGACY

Local-first VEGA flows compute sessions, review queues, tax summaries, and
accountant packages on device when `FeatureFlags.localFirstMode` is enabled.
The server routes below remain deployed for production compatibility and
legacy clients; do not delete Firestore-backed routes until all clients are
migrated and the route inventory is explicitly retired.

## Connector API (local-first adjunct)

Google Gmail/Drive connector routes live under `/api/connector/**` and are
documented in `contracts/connector-contract.md`. They use the same
`ApiEnvelope<T>` shape as `/api/v1/**`. VEGA calls them only when
`FeatureFlags.connectorDriveExportEnabled` or connector ingestion is active;
production server-sync builds do not require them.

## VEGA v1 API Surface

VEGA targets `/api/v1/**` for production API calls. Legacy `/api/mobile/**` routes remain deployed as compatibility adapters during migration, but Swift endpoint construction must not point to them.

| Method | v1 path | Legacy/source route | iOS file |
| --- | --- | --- | --- |
| GET | `/api/v1/sync/pull?entity=...` | `/api/mobile/sync/pull-v2` | `SyncEngine.swift` |
| POST | `/api/v1/sync/push` | `/api/mobile/sync/push` | `SyncEngine.swift` |
| GET | `/api/v1/documents/workspace` | `/api/mobile/documents/workspace` | `DocumentsView.swift` |
| GET | `/api/v1/documents/pending` | `/api/mobile/documents/pending` | `DocumentsPendingService.swift` |
| POST | `/api/v1/documents/process` | `/api/mobile/documents/process` | scanner/extraction flow |
| GET | `/api/v1/documents/process/[document_id]` | `/api/mobile/documents/process/[document_id]` | scanner/extraction flow |
| POST | `/api/v1/documents/process/[document_id]/approve` | `/api/mobile/documents/process/[document_id]/approve` | scanner/extraction flow |
| GET | `/api/v1/documents/[document_id]/file` | `/api/mobile/documents/[document_id]/file` | `PDFDocumentViewer.swift` |
| POST/DELETE | `/api/v1/documents/[document_id]/action` | `/api/mobile/documents/[document_id]/action` | document/VAT views |
| GET | `/api/v1/documents/[document_id]/profile` | `/api/mobile/documents/[document_id]/profile` | `DocumentProfileView.swift` |
| PATCH | `/api/v1/documents/[document_id]/fields` | `/api/mobile/documents/[document_id]/fields` | `DocumentProfileView.swift` |
| GET/POST | `/api/v1/documents/[document_id]/files` | `/api/mobile/documents/[document_id]/files` | `DocumentProfileView.swift` |
| GET/PATCH | `/api/v1/documents/[document_id]/files/[file_id]` | `/api/mobile/documents/[document_id]/files/[file_id]` | related-file viewer/editor |
| POST | `/api/v1/documents/[document_id]/drive-export` | `/api/mobile/documents/[document_id]/drive-export` | `DocumentProfileView.swift` |
| POST | `/api/v1/gmail/import` | `/api/mobile/gmail/import` | `GmailImportService.swift` |
| GET/PUT | `/api/v1/freelancer-ops/profile` | `/api/mobile/freelancer-ops/profile` | `BusinessProfileView.swift` |
| GET | `/api/v1/freelancer-ops/summary` | `/api/mobile/freelancer-ops/summary` | settings/export views |
| GET | `/api/v1/freelancer-ops/accountant-package?period=YYYY-MM` | `/api/mobile/freelancer-ops/accountant-package` | accountant package views |
| GET | `/api/v1/vat/session?period=YYYY-MM/YYYY-MM` | `/api/mobile/vat/session` | `VATSessionStore.swift` |
| POST | `/api/v1/vat/session/recalculate?period=YYYY-MM/YYYY-MM` | `/api/mobile/vat/session/recalculate` | `VATSessionStore.swift` |
| GET | `/api/v1/dashboard/summary` | `/api/dashboard/summary` | `DashboardStore.swift` |
| GET | `/api/v1/sessions/current` | `/api/sessions/current` | session/VAT stores |
| GET | `/api/v1/sessions/[id]/summary` | `/api/sessions/[id]/summary` | `SessionStore.swift` |
| GET | `/api/v1/sessions/[id]/document-workspace` | `/api/sessions/[id]/document-workspace` | session summary views |
| POST | `/api/v1/sessions/[id]/approve` | `/api/sessions/[id]/approve` | report approval |
| POST | `/api/v1/sessions/[id]/reopen` | `/api/sessions/[id]/reopen` | report approval |
| POST/DELETE | `/api/v1/sessions/[id]/share` | `/api/sessions/[id]/share` | report share |
| POST | `/api/v1/sessions/[id]/share/email` | `/api/sessions/[id]/share/email` | report share |
| POST | `/api/v1/bank-statements/import` | new v1 route | `BankImportStore.swift` |
| GET | `/api/v1/bank-statements/imports/[import_id]` | new v1 route | bank import status |
| GET | `/api/v1/bank-transactions` | new v1 route | reconciliation views |
| POST | `/api/v1/bank-transactions/[transaction_id]/match` | new v1 route | reconciliation approval |
| POST | `/api/v1/accounting-agent/propose` | private Cloud Run advisor | accounting proposal UI |

Response shapes are intentionally preserved from the source routes for this migration. Mobile-origin routes keep `{ success, data, error }`; shared routes keep their existing raw or `ApiEnvelope` shapes until a later contract-normalization pass.

## Osek local-first adjunct

Osek uses the same Firebase bearer token and `/api/v1/**` boundary while keeping
SwiftData and original sandbox files as its source of truth. It never writes
directly to Firestore or Firebase Storage. `X-Firebase-AppCheck` is accepted on
all authenticated mobile routes and becomes mandatory when
`MOBILE_APP_CHECK_ENFORCED=true`.

Cloud capabilities are rollout-gated and disabled by default. A remote document
is a draft/merge candidate; approved local values are not overwritten. Source
bytes are immutable, AI suggestions never auto-approve, and tombstones are
applied only after an authenticated sync acknowledgement.

### Source and sync fields

Document contracts may include:

```json
{
  "source_file": {
    "file_name": "invoice.pdf",
    "mime_type": "application/pdf",
    "checksum": "sha256",
    "source": "files|photos|camera|gmail",
    "page_count": 1,
    "gmail_message_id": null,
    "gmail_thread_id": null,
    "gmail_attachment_id": null
  },
  "stored_file_reference": {
    "provider": "firebase_storage|google_drive",
    "storage_path": null,
    "drive_file_id": null,
    "download_path": "/api/v1/documents/id/file"
  },
  "sync_revision": 1,
  "processing_status": "stored|extracting|needs_input|needs_review|approved|retryable_failure|permanent_failure",
  "field_evidence": [],
  "review_reasons": []
}
```

### Bank statement import

`POST /api/v1/bank-statements/import` requires `Idempotency-Key` and a
user-reviewed CSV/XLSX mapping. Values are stored in minor units.

```json
{
  "source_file": {
    "file_name": "account.xlsx",
    "mime_type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "checksum": "64-char-sha256"
  },
  "institution_name": "Bank",
  "account_last_four": "1234",
  "rows": [{
    "source_row_hash": "64-char-sha256",
    "booking_date": "2026-07-01T00:00:00.000Z",
    "description": "Merchant",
    "reference": "ref",
    "amount_minor": -12345,
    "currency": "ILS",
    "account_last_four": "1234"
  }]
}
```

The response is `{ success, data }`; `data` contains `id`, `status`,
`row_count`, `imported_count`, `duplicate_count`, `checksum`, `created_at`, and
`replayed`. Import IDs and row hashes are idempotent per user.

`GET /api/v1/bank-transactions?status=unmatched&import_id=...&limit=100`
returns `data.transactions`. Each transaction contains signed `amount_minor`,
source row hash, dates, match status, optional matched document identity, score,
and explanation.

`POST /api/v1/bank-transactions/[transaction_id]/match` accepts:

```json
{
  "action": "match|unmatch",
  "document_id": "required for match",
  "document_kind": "invoice|expense",
  "approved_by_user": true,
  "score": 0.95,
  "explanation": "optional"
}
```

`approved_by_user` must be literal `true`; the server checks that the target
belongs to the authenticated user and writes an audit event.

### Accounting agent proposal

`POST /api/v1/accounting-agent/propose` is available only when
`ACCOUNTING_AGENT_ENABLED=true`. Auto-invoice calls the private Cloud Run
service with a service-identity ID token. The Python service has no Firebase
credentials and returns an `AccountingProposal` only:

```json
{
  "status": "proposal|needs_input|typed_failure",
  "summary_he": "...",
  "proposed_fields": [{
    "field_name": "total_amount",
    "proposed_value": "123.45",
    "evidence_labels": ["page-1"],
    "confidence": 0.91
  }],
  "conflicts": [],
  "proposed_actions": [{
    "action": "review_field|match_transaction|request_document|review_period",
    "target_id": null,
    "explanation": "...",
    "confidence": 0.8
  }],
  "error_code": null
}
```

No proposal writes, approves, reports, exports, or changes tax values. Those
actions remain in TypeScript deterministic services and require a separate
authenticated user-confirmed request.

## Auth

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| POST | `/api/auth/sync` | Firebase Bearer token | `AuthStore.swift` |
| POST | `/api/auth/mobile-connect` | Firebase Bearer token | `AuthStore.swift` |

`/api/auth/sync` response:

```json
{ "ok": true, "user_id": "...", "synced_at": "ISO8601", "has_refresh_token": true }
```

`/api/auth/mobile-connect` response:

```json
{ "ok": true, "user_id": "...", "has_refresh_token": true, "has_access_token": true, "expires_at": "ISO8601" }
```

Required by iOS: `ok`, `user_id`.

## Dashboard

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/dashboard/summary` | `withTaxContext` | `DashboardStore.swift` |
| GET | `/api/copilot/briefing` | session/mobile auth | `DashboardStore.swift` |
| GET | `/api/copilot/suggestions` | session/mobile auth | DTOs only |

Summary response (camelCase — endpoint is shared with the web app via `withTaxContext`, returns raw `NextResponse.json(summary)` without the mobile snake_case middleware):

```json
{
  "generatedAt": "ISO8601",
  "periodStart": "ISO8601",
  "periodEnd": "ISO8601",
  "currency": "ILS",
  "incomeMonth": 12450,
  "expenseMonth": 3200,
  "vatEstimated": 1656,
  "reviewPending": 3,
  "documentsThisMonth": 18,
  "processedToday": 2,
  "failedToday": 0
}
```

Swift DTO `DashboardSummaryDTO` decodes camelCase directly (no `CodingKeys` needed). Convenience computed properties `totalIncome`, `totalExpenses`, `vatBalance`, `pendingReviewCount` are kept for the UI.

> **Exception to the snake_case rule above.** All `/api/mobile/**` endpoints must use snake_case via `successResponse()`. Endpoints that are shared with the web app (`/api/dashboard/**`, `/api/vat/**`, `/api/gmail/**`, `/api/sessions/**`) return whatever shape the web app expects (typically camelCase) — iOS DTOs for those endpoints must match the actual shape, not the canonical rule.

## Copilot Chat

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| POST | `/api/copilot/chat` | session/mobile auth | dashboard/copilot DTOs |

Request:

```json
{ "message": "מה המע\"מ שלי?", "period": "2026-01" }
```

Response:

```json
{
  "intent": "vat_estimate",
  "answer": {
    "text": "answer text",
    "time_range": "ינואר 2026",
    "confidence": "high",
    "is_estimate": true,
    "source_metrics": [{ "name": "vat_estimated", "value": 1656 }],
    "disclaimer": ""
  },
  "preferences": { "preferred_language": "he" }
}
```

Historical mismatch fixed: iOS sent unsupported `context` and `sessionId`, and expected top-level `text`.

## Invoices

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/invoices` | `withAuth` or context resolver | document views |
| PUT | `/api/invoices/[id]` | context resolver | detail/edit views |

Required iOS fields: `id`, `sender_name`, `amount`, `vat`, `total_amount`, `date`, `created_at`, `updated_at`, `is_deleted`, `needs_review`, `review_reasons`, `reporting_period`, `tax_session_id`.

Extended fields (present on records created after May 2026):
- `transaction_type`: `"incoming"` for invoices (money received), `"outgoing"` for expenses (money paid)
- `storage_url`: Signed Firebase Storage URL for the original attachment (PDF or image). Valid for 7 days; re-fetch if expired.
- `storage_path`: Internal Firebase Storage path (`gs://…`) for server-side re-download.
- `allocation_number`: Israeli Tax Authority allocation number (`mispar haktza'a`) if present on the document.
- `exchange_rate`: The FX exchange rate applied if the transaction was in a foreign currency.
- `amount_ils`: The total amount converted to ILS using the BOI exchange rate.
- `vat_exempt_supplier`: Boolean indicating if the supplier is an Osek Patur (exempt from charging VAT).

Historical mismatch fixed: iOS used `PATCH`; backend accepts `PUT`.

## Expenses

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/expenses` | `withAuth` or context resolver | expense views |
| PUT | `/api/expenses/[id]` | context resolver | detail/edit views |

Extended fields (same as Invoices above):
- `transaction_type`: Always `"outgoing"` for expenses.
- `storage_url`, `storage_path`, `allocation_number`, `exchange_rate`, `amount_ils`, `vat_exempt_supplier`: same semantics as Invoices.

Use `PUT`, not `PATCH`, for updates.

## Upload and Scan

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| POST | `/api/upload` | session/mobile auth | scanner/upload views |
| GET | `/api/upload/[scanJobId]/status` | session/mobile auth | scanner/upload views |
| POST | `/api/receipt/scan` | session/mobile auth | `ExtractionPipeline.swift` |

Upload response:

```json
{ "success": true, "scan_job_id": "...", "linked_record_id": "...", "linked_record_type": "invoice" }
```

## Review Queue

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/review-queue` | `withTaxContext` | `ReviewQueueView.swift` |
| POST | `/api/review-queue/[id]/action` | session/mobile auth | `ReviewQueueView.swift` |
| POST | `/api/review-queue/[id]/ai-fix` | session/mobile auth | DTOs only |
| POST | `/api/review-queue/[id]/rescan` | session/mobile auth | DTOs only |
| POST | `/api/review-queue/bulk-action` | `withTaxContext` | DTOs only |

Item shape:

```json
{
  "id": "...",
  "kind": "invoice",
  "entity_id": "...",
  "title": "Supplier Name",
  "current_counterparty_name": "...",
  "current_amount": 500,
  "current_vat": 90,
  "current_total_amount": 590,
  "source_file_url": "https://...",
  "original_file_name": "invoice.pdf",
  "mime_type": "application/pdf",
  "ai_status": "needs_review",
  "issues": ["missing_invoice_number"],
  "created_at": "ISO8601"
}
```

Gemini repair response:

```json
{
  "success": true,
  "result": {
    "invoiceNumber": "12345",
    "totalAmount": 590,
    "amount": 500,
    "vat": 90,
    "confidence": 0.92,
    "evidenceSummary": "Matched the stored OCR text and original PDF.",
    "sourceLabels": ["Original uploaded file"]
  },
  "fillsGaps": {
    "invoiceNumber": "12345",
    "totalAmount": 590
  },
  "meta": {
    "sourceCount": 1,
    "textChars": 3400,
    "attachmentsScanned": 0,
    "sourceLabels": ["Original uploaded file"]
  }
}
```

`POST /api/review-queue/[id]/rescan?mode=agent` forces the Gemini agent pipeline for `scanJob` items. For invoice and expense records it returns `mode: "record_repair"` with `suggestedPatch`, `currentValidation`, `validation`, and `meta.sourceLabels`; clients must stage the patch for user confirmation rather than applying it automatically.

Historical mismatch fixed: iOS DTOs were too simplified and did not match backend review item fields.

## VAT Report

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/vat/report?period=YYYY-MM` | session/mobile auth | `VATReportView.swift` |
| GET | `/api/vat/insights` | session/mobile auth | DTOs only |
| GET | `/api/mobile/vat/session/[period]` | `withMobileApiAuth` | `VATSessionStore.swift` |
| POST | `/api/mobile/vat/session/[period]/recalculate` | `withMobileApiAuth` | `VATSessionStore.swift` |

VAT Session response:

```json
{
  "success": true,
  "data": {
    "session": {
      "period": "2026-03-04",
      "total_income": 125000,
      "total_output_vat": 22500,
      "total_input_vat": 15000,
      "net_vat_to_pay": 7500,
      "total_withholding_tax": 0,
      "exempt_income": 0,
      "income_count": 15,
      "expense_count": 32,
      "updated_at": "ISO8601"
    }
  }
}
```

Historical mismatch fixed: `APIEndpoint.vatReport(period:)` must build the query string with URL components.

## Mobile Sync

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/mobile/sync/pull` | `withMobileApiAuth` | `SyncEngine.swift` |
| POST | `/api/mobile/sync/push` | `withMobileApiAuth` | `SyncEngine.swift` |
| GET | `/api/mobile/sync/pull-v2` | `withMobileApiAuth` | `SyncEngine.swift` |

Pull response:

```json
{
  "success": true,
  "data": {
    "invoices": [],
    "expenses": [],
    "deleted_ids": {
      "invoices": [],
      "expenses": []
    }
  }
}
```

Pull-v2 response:

```json
{
  "success": true,
  "data": {
    "entity": "invoices",
    "data": [],
    "next_cursor": null,
    "has_more": false,
    "total_count": 0,
    "pulled_at": "ISO8601"
  }
}
```

`pulled_at` is generated by the backend and is the trusted next incremental
pull watermark for the entity after the page sequence completes. For paginated
pulls, `pulled_at` is a fixed server-side boundary for the whole page sequence:
the first page establishes the boundary, `next_cursor` carries it forward, and
later pages reuse it while returning only rows with `updated_at` greater than
the previous stored watermark and less than or equal to that boundary. Clients
must not advance incremental sync watermarks from device-local time.

Push request:

```json
{
  "schema_version": 2,
  "records": [
    {
      "local_id": "...",
      "kind": "invoice",
      "subtotal": 100,
      "vat_amount": 18,
      "total_amount": 118,
      "tax_session_id": "...",
      "file_checksum": "...",
      "supplier_tax_id": "...",
      "document_type": "tax_invoice",
      "needs_review": true,
      "review_reasons": ["missing_supplier_tax_id"],
      "validation_notes": "Missing supplier tax ID",
      "is_deleted": false,
      "vat_period": "2026-05/2026-06",
      "reporting_period": "2026-05/2026-06",
      "updated_at": "ISO8601"
    }
  ]
}
```

Push response statuses include `synced`, `deleted_synced`, `skipped_deleted_on_server`, `skipped_older_than_server`, `skipped_checksum_conflict`, and `failed`.

Historical mismatches fixed:

- Pull response is wrapped in `{ success, data }`.
- Deleted records are grouped as `deleted_ids`, not flat `deletions`.
- Push request is record-based, not `{ invoices, expenses, deletions }`.
- `SyncEngine.swift` uses `MobileSyncPullResponse` / `MobileSyncPullData`.

## Mobile Document Workspace

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/mobile/documents/workspace` | `withMobileApiAuth` | `DocumentsView.swift` |
| POST | `/api/mobile/documents/[document_id]/action` | `withMobileApiAuth` | `DocumentsView.swift` |
| GET | `/api/mobile/documents/[document_id]/file` | `withMobileApiAuth` | `PDFDocumentViewer.swift` |
| GET | `/api/mobile/documents/[document_id]/profile` | `withMobileApiAuth` | `DocumentProfileView.swift` |
| PATCH | `/api/mobile/documents/[document_id]/fields` | `withMobileApiAuth` | `DocumentProfileView.swift` |
| GET/POST | `/api/mobile/documents/[document_id]/files` | `withMobileApiAuth` | `DocumentProfileView.swift` |
| GET/PATCH | `/api/mobile/documents/[document_id]/files/[file_id]` | `withMobileApiAuth` | related-file viewer/editor |
| POST | `/api/mobile/documents/[document_id]/drive-export` | `withMobileApiAuth` | `DocumentProfileView.swift` |

Workspace returns invoices, expenses, and scan jobs for the current open tax session in the mobile `{ success, data }` envelope. Scan jobs are display/control items only and must not be inserted into local accounting records until the backend creates an invoice or expense.

Action IDs are composite workspace IDs such as `invoice:abc`, `expense:def`, or `scanJob:ghi`. Supported actions reuse the review action service: `approve`, `delete`, `mark_duplicate`, `send_to_manual_review`, `re_run_validation`, `re_run_extraction`, and `update_fields`. Transaction records also support `exclude_from_accounting` and `restore_to_review`; the legacy `reject` action remains deletion-compatible and is not an exclusion alias. Exclusion requires `exclusion_reason` (`personal`, `duplicate`, `not_tax_relevant`, `wrong_business`, or `other`), and `other` also requires `exclusion_note`.

Each workspace document includes `source.file_download_path` when the original stored file can be loaded through the authenticated mobile API, plus `source.is_pdf` for native PDFKit rendering. File responses are raw bytes, not a `{ success, data }` envelope, and use `Content-Disposition: inline`.

Profile response (`GET /api/mobile/documents/[document_id]/profile`) uses the mobile envelope and contains canonical accounting fields:
`subtotal_amount`, `vat_amount`, `total_amount`, `withholding_tax`, `currency`, `original_amount`, `exchange_rate`, `amount_ils`,
review status (`needs_review`, `review_reasons`), source pointers, correction history, audit history, capability flags, `related_files`, `field_evidence`, and exclusion state (`is_excluded`, `exclusion_reason`, `exclusion_note`, `excluded_at`). Legacy records with only `storage_url`/`storage_path` are exposed as one synthetic primary related file.

Each `related_files` entry contains `id`, `role`, `original_file_name`, `mime_type`, `size`, `checksum`, `source`, `storage_provider`, Firebase `storage_path`/`storage_url`, optional `scan_job_id`, Drive/Gmail identifiers, `processing_status`, `is_primary`, and authenticated `download_path`. Roles are `tax_document`, `payment_receipt`, `withholding_certificate`, `supporting`, and `unknown`; credit notes use role `tax_document` with document-level `document_type = credit_note`.

`POST /files` accepts multipart `file` plus optional `role`, supports PDF/JPEG/PNG/HEIC/HEIF up to 20 MB, retains the file in Firebase Storage, and starts a ScanJob linked to the existing transaction. `PATCH /files/[file_id]` accepts `role` and/or `is_primary`. Changing role or primary status returns the transaction to review.

`POST /drive-export` is allowed only after transaction approval and is idempotent by checksum/file ID. It exports every related file below the configured Drive root (or `VEGA`), then VAT-period and transaction folders. Drive remains export-only and is never an ingestion source for this workflow.

Edit request (`PATCH /api/mobile/documents/[document_id]/fields`) requires:

```json
{
  "confirmed": true,
  "fields": {
    "supplier_name": "string|null",
    "supplier_tax_id": "string|null",
    "customer_name": "string|null",
    "customer_tax_id": "string|null",
    "invoice_number": "string|null",
    "document_date": "YYYY-MM-DD|null",
    "subtotal_amount": 0,
    "vat_amount": 0,
    "total_amount": 0,
    "withholding_tax": 0,
    "document_type": "string|null",
    "transaction_type": "incoming|outgoing|unknown",
    "category": "string|null",
    "allocation_number": "string|null",
    "currency": "ILS|USD|...",
    "original_amount": 0,
    "exchange_rate": 0,
    "amount_ils": 0
  }
}
```

The edit endpoint re-runs deterministic validation, returns an updated profile payload, and never auto-approves.

## Settings

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/settings` | session/mobile auth | settings views |
| POST | `/api/settings` | session/mobile auth | `BusinessProfileView.swift` |

## Freelancer Ops

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/mobile/freelancer-ops/summary` | `withMobileApiAuth` | settings/dashboard ops views |
| GET | `/api/mobile/freelancer-ops/profile` | `withMobileApiAuth` | `BusinessProfileView.swift` |
| PUT | `/api/mobile/freelancer-ops/profile` | `withMobileApiAuth` | `BusinessProfileView.swift` |
| GET | `/api/mobile/freelancer-ops/accountant-package?period=YYYY-MM` | `withMobileApiAuth` | accountant package views |

All freelancer ops mobile responses use the standard `{ "success": true, "data": ... }` envelope and snake_case keys.

Profile response:

```json
{
  "success": true,
  "data": {
    "business_type": "osek_murshe",
    "is_esek_zair": false,
    "vat_filing_frequency": "bimonthly",
    "annual_turnover_estimate": 185000,
    "accountant_name": "Accountant",
    "accountant_email": "cpa@example.com",
    "accountant_package_cadence": "bimonthly",
    "deadline_alerts_enabled": true,
    "invoice_reminders_enabled": true,
    "utility_bill_tracking_enabled": true
  }
}
```

Summary response includes `profile`, `annual_revenue`, `detailed_vat_required`, `threshold_monitor`, `deadlines`, `invoice_aging`, `utility_bills`, and `accountant_package`.

Accountant package response includes `period`, `cover_sheet`, `missing_documents`, and `source_links`.

## Accountant Package Export

| Method | Path | Auth | iOS file |
| --- | --- | --- | --- |
| GET | `/api/v1/exports/accountant-package/preview?period=YYYY-MM/YYYY-MM&tax_session_id=...` | `withTaxContext` | `ExportStore.swift` |
| POST | `/api/v1/exports/accountant-package` | `withTaxContext` | `ExportStore.swift` |
| GET | `/api/v1/exports/[export_id]` | session/mobile auth | `ExportStore.swift` |

The preview is deterministic and read-only. It returns `ready_for_final`, `blockers`, `warnings`, counts for income, expenses, supporting documents, review, duplicates, outside-period records and missing expected documents, plus net/VAT/gross totals. Documents outside the requested period are reported but excluded from all totals.

Create request:

```json
{
  "period": "2026-05/2026-06",
  "tax_session_id": "session-id",
  "mode": "draft",
  "destinations": ["google_drive", "zip"]
}
```

`mode` defaults to `draft`; `destinations` defaults to both values. For backward compatibility, `{ "period": "..." }` remains valid. A `final` request returns `409 PACKAGE_NOT_READY` while critical blockers exist. Draft Drive files are replaced only when tagged with the same app-managed package key; untagged user files are never removed. Final folders are immutable snapshots.

`ExportJob` keeps the existing fields and adds these snake_case fields:

```json
{
  "mode": "draft|final",
  "tax_session_id": "session-id|null",
  "readiness": {
    "ready_for_final": false,
    "blockers": [{ "code": "source_missing", "message": "...", "document_id": "invoice:id" }],
    "warnings": [],
    "counts": {},
    "totals": {}
  },
  "drive_folder_id": "...",
  "drive_folder_url": "https://drive.google.com/drive/folders/...",
  "summary_document_url": "https://docs.google.com/document/d/...",
  "zip_download_url": "https://...",
  "artifact_manifest": [{ "path": "01 הכנסות/invoice.pdf", "checksum": "sha256", "size": 123 }],
  "warnings": []
}
```

The ZIP and Drive folder contain `01 הכנסות`, `02 הוצאות`, `03 מסמכי תמיכה`, the original source bytes, a Hebrew summary PDF, and an accountant CSV. `text/html` and `application/octet-stream` attachments are stored as review-only sources, served with `Content-Disposition: attachment`, `nosniff`, and a sandbox CSP; VEGA must never render them as trusted HTML.

## Threshold Notifications (Firestore)

Threshold alerts for Osek Patur revenue ceiling breaches are written directly to Firestore
under `users/{userId}/notifications/{notificationId}`. iOS should listen to this collection
and surface relevant alerts in the dashboard.

Notification document shape:

```json
{
  "type": "threshold_alert",
  "band": "warning_85",
  "severity": "warning",
  "message": "הכנסותיך הגיעו ל-85% מתקרת עוסק פטור...",
  "annual_revenue": 104500,
  "ceiling": 122833,
  "percentage": 85.1,
  "projected_annual_revenue": 126000,
  "business_type": "osek_patur",
  "dedupe_key": "threshold:warning_85:2026",
  "read": false,
  "created_at": "ISO8601",
  "year": 2026
}
```

Band values: `info_70` (70% threshold), `warning_85` (85%), `urgent_95` (95%), `exceeded` (over ceiling).

## Adding a New Endpoint


1. Add or update the backend route and keep auth/context at the route boundary.
2. Return snake_case JSON for mobile-consumed fields.
3. Add request and response examples here.
4. Mark fields required by iOS.
5. Add or update the Swift `APIEndpoint` case.
6. Add or update Swift DTOs with `CodingKeys`.
7. Run `npx tsc --noEmit`.
8. Run the iOS build command from `ios/AGENTS.md`.
9. Add focused tests for changed behavior.

## Review Reason Codes

`reviewReasons` (wire: `review_reasons`) on invoices, expenses, and sync payloads carries **machine-readable snake_case codes only** — never free-text sentences. Human copy is a client concern (`DocumentReviewReason.swift` maps codes to Hebrew; unknown codes render as-is).

Canonical source: backend `src/lib/review/review-reason-codes.ts` · device validator `VEGA/Core/Documents/DocumentReviewValidation.swift`.

| Code | Meaning | Emitted by |
| --- | --- | --- |
| `missing_total_amount` | Total missing or ≤ 0 | server (sync), review validator |
| `missing_total` | Device-side alias of the above | iOS validator (legacy) |
| `missing_invoice_number` | No invoice/reference number | server, iOS |
| `missing_source_file` | No file checksum — document bytes unverified | server (sync) |
| `missing_tax_id` | No supplier or customer tax id | server (sync) |
| `missing_supplier_tax_id` | Supplier tax id missing | iOS validator, review validator |
| `vat_total_mismatch` | subtotal + VAT ≠ total beyond tolerance | server, iOS |
| `totals_mismatch` | Review-queue validator alias of the above | review validator |
| `personal_expense` | Marked personal / not business-relevant | server (sync) |
| `uncertain_classification` | Income/expense kind unresolved | server (sync), iOS |

VAT tolerance is identical on both sides: `|subtotal + vat − total| ≤ max(0.10 ILS, total × 1.5%)` (`src/lib/vat/vat-math.ts` ↔ `DocumentReviewValidation.swift`).

Historical note: backend builds before 2026-07 wrote English sentences (e.g. `"Missing invoice number"`) into `reviewReasons`. The server canonicalizes them on sync push (`canonicalReviewReason`); clients must still pass unknown strings through rather than crash.
