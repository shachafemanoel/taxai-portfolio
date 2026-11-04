/**
 * Mobile sync DTO builders.
 *
 * Key convention: all output keys are snake_case to match iOS CodingKeys
 * (MobileSyncInvoiceDTO / MobileSyncExpenseDTO use explicit CodingKeys that
 * map Swift camelCase properties to snake_case wire names).
 * The JSONDecoder in APIClient.swift does NOT use .convertFromSnakeCase, so
 * the server MUST emit snake_case for iOS to decode the fields correctly.
 */

type AnyRecord = Record<string, unknown>;
import { relatedFilesFromRecord, toMobileRelatedFile } from '@/lib/documents/related-files';

function isoDate(value: unknown): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof (value as { toDate?: unknown })?.toDate === 'function') {
    return ((value as { toDate: () => Date }).toDate()).toISOString();
  }
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function stringOrNull(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value);
  return text.length > 0 ? text : null;
}

export function mobileUpdatedAt(row: AnyRecord): string {
  return isoDate(row.updatedAt) ?? isoDate(row.createdAt) ?? isoDate(row.date) ?? new Date(0).toISOString();
}

export function toMobileTaxSession(row: AnyRecord) {
  return {
    id: String(row.id),
    tax_year: numberOrNull(row.taxYear ?? row.year),
    period_start: isoDate(row.periodStart ?? row.startDate),
    period_end: isoDate(row.periodEnd ?? row.endDate),
    status: stringOrNull(row.status),
    draft_snapshot_id: stringOrNull(row.draftSnapshotId ?? row.draft_snapshot_id),
    approved_snapshot_id: stringOrNull(row.approvedSnapshotId ?? row.approved_snapshot_id),
    approved_at: isoDate(row.approvedAt ?? row.approved_at),
  };
}

export function toMobileInvoice(row: AnyRecord) {
  const amount = numberOrNull(row.amount);
  const vat = numberOrNull(row.vat ?? row.vatAmount);
  return {
    id: String(row.id),
    // snake_case — matches MobileSyncInvoiceDTO CodingKeys
    counterparty_name: stringOrNull(row.senderName ?? row.vendorName ?? row.counterpartyName),
    sender_name: stringOrNull(row.senderName ?? row.vendorName),
    customer_name: stringOrNull(row.customerName ?? row.senderName ?? row.vendorName),
    amount,
    vat,
    vat_amount: vat,
    total_amount: numberOrNull(row.totalAmount) ?? ((amount ?? 0) + (vat ?? 0)),
    withholding_tax: numberOrNull(row.withholdingTax),
    date: isoDate(row.date ?? row.invoiceDate),
    category: stringOrNull(row.category),
    invoice_number: stringOrNull(row.invoiceNumber),
    currency: stringOrNull(row.currency) ?? 'ILS',
    tax_session_id: stringOrNull(row.taxSessionId),
    file_checksum: stringOrNull(row.fileChecksum),
    document_type: stringOrNull(row.documentType),
    business_relevance: stringOrNull(row.businessRelevance),
    extraction_version: stringOrNull(row.extractionVersion),
    is_deleted: Boolean(row.isDeleted),
    needs_review: Boolean(row.needsReview),
    review_reasons: Array.isArray(row.reviewReasons) ? row.reviewReasons.map(String) : [],
    validation_notes: stringOrNull(row.validationNotes),
    vat_period: stringOrNull(row.vatPeriod),
    reporting_period: stringOrNull(row.reportingPeriod) ?? 'bimonthly',
    updated_at: isoDate(row.updatedAt ?? row.updated_at),
    vat_exempt_supplier: row.vatExemptSupplier === true ? true : null,
    allocation_number: stringOrNull(row.allocationNumber),
    supplier_tax_id: stringOrNull(row.supplierTaxId ?? row.senderTaxId ?? row.taxId ?? row.issuerTaxId),
    customer_tax_id: stringOrNull(row.customerTaxId ?? row.recipientTaxId),
    category_history: Array.isArray(row.category_history) ? row.category_history : [],
    approved_at: isoDate(row.approvedAt ?? row.approved_at),
    related_files: relatedFilesFromRecord(row).map((file) => toMobileRelatedFile(file, String(row.id))),
    is_excluded: row.notTaxRelevant === true,
    exclusion_reason: stringOrNull(row.exclusionReason),
    exclusion_note: stringOrNull(row.exclusionNote),
    excluded_at: isoDate(row.excludedAt),
  };
}

export function toMobileExpense(row: AnyRecord) {
  const amount = numberOrNull(row.amount);
  const vat = numberOrNull(row.vat ?? row.vatAmount);
  return {
    id: String(row.id),
    // snake_case — matches MobileSyncExpenseDTO CodingKeys
    counterparty_name: stringOrNull(row.vendorName ?? row.description ?? row.senderName ?? row.counterpartyName),
    vendor_name: stringOrNull(row.vendorName ?? row.description ?? row.senderName),
    description: stringOrNull(row.description ?? row.vendorName),
    amount,
    vat,
    vat_amount: vat,
    total_amount: numberOrNull(row.totalAmount) ?? ((amount ?? 0) + (vat ?? 0)),
    date: isoDate(row.date),
    category: stringOrNull(row.category),
    invoice_number: stringOrNull(row.invoiceNumber),
    currency: stringOrNull(row.currency) ?? 'ILS',
    tax_session_id: stringOrNull(row.taxSessionId),
    file_checksum: stringOrNull(row.fileChecksum),
    document_type: stringOrNull(row.documentType),
    business_relevance: stringOrNull(row.businessRelevance),
    extraction_version: stringOrNull(row.extractionVersion),
    is_deleted: Boolean(row.isDeleted),
    needs_review: Boolean(row.needsReview),
    review_reasons: Array.isArray(row.reviewReasons) ? row.reviewReasons.map(String) : [],
    validation_notes: stringOrNull(row.validationNotes),
    vat_period: stringOrNull(row.vatPeriod),
    reporting_period: stringOrNull(row.reportingPeriod) ?? 'bimonthly',
    updated_at: isoDate(row.updatedAt ?? row.updated_at),
    vat_exempt_supplier: row.vatExemptSupplier === true ? true : null,
    allocation_number: stringOrNull(row.allocationNumber),
    supplier_tax_id: stringOrNull(row.supplierTaxId ?? row.senderTaxId ?? row.taxId ?? row.issuerTaxId),
    customer_tax_id: stringOrNull(row.customerTaxId ?? row.recipientTaxId),
    category_history: Array.isArray(row.category_history) ? row.category_history : [],
    approved_at: isoDate(row.approvedAt ?? row.approved_at),
    related_files: relatedFilesFromRecord(row).map((file) => toMobileRelatedFile(file, String(row.id))),
    is_excluded: row.notTaxRelevant === true,
    exclusion_reason: stringOrNull(row.exclusionReason),
    exclusion_note: stringOrNull(row.exclusionNote),
    excluded_at: isoDate(row.excludedAt),
  };
}
