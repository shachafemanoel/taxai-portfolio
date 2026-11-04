import { isSoftDeletedRecord } from '@/lib/records/soft-delete';
import { isVatTripleConsistent } from './vat-math';

export type VatReportRecord = Record<string, unknown>;

export type VatReportEligibilityContext = {
  kind: 'invoice' | 'expense';
  scanJob?: VatReportRecord | null;
};

const BLOCKED_AI_STATUSES = new Set([
  'REJECTED',
  'DUPLICATE',
  'NEEDS_REVIEW',
  'FLAGGED',
  'MANUAL_REVIEW',
]);

const DUPLICATE_WARNING_CODES = new Set([
  'duplicate_invoice_number',
  'near_duplicate',
  'DUPLICATE_SUSPECTED',
  'marked_duplicate',
  'pre_persist_duplicate',
]);

function stringValue(value: unknown): string {
  return value == null ? '' : String(value);
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function numberValue(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function hasDuplicateWarning(record: VatReportRecord, scanJob?: VatReportRecord | null): boolean {
  if (record.duplicateWarning === true || record.isDuplicate === true || record.markDuplicate === true) return true;
  if (scanJob?.duplicateWarning === true) return true;

  const warningSources = [
    record.reviewReasons,
    record.validationWarnings,
    (record.validationResult as VatReportRecord | null | undefined)?.warnings,
    (record.reviewMeta as VatReportRecord | null | undefined)?.warnings,
    scanJob?.validationWarnings,
    (scanJob?.validationResult as VatReportRecord | null | undefined)?.warnings,
  ];

  return warningSources.some((source) =>
    arrayValue(source).some((warning) => {
      if (typeof warning === 'string') return DUPLICATE_WARNING_CODES.has(warning);
      if (!warning || typeof warning !== 'object') return false;
      const code = (warning as VatReportRecord).code;
      return code != null && DUPLICATE_WARNING_CODES.has(String(code));
    }),
  );
}

function hasUnresolvedValidationProblem(record: VatReportRecord): boolean {
  const validationResult = record.validationResult as VatReportRecord | null | undefined;
  if (validationResult?.status && String(validationResult.status) !== 'approved') return true;
  if (arrayValue(validationResult?.issues).length > 0) return true;
  if (arrayValue(record.validationIssues).length > 0) return true;
  if (arrayValue(record.reviewReasons).length > 0) return true;
  const validationStatus = stringValue(record.validationStatus);
  return validationStatus !== '' && validationStatus !== 'valid' && validationStatus !== 'approved';
}

function hasInvalidVatMath(record: VatReportRecord): boolean {
  const validationMeta = record.validationResult || record.validationMeta || record.reviewMeta || record.vatMeta;
  if (!validationMeta) return false;
  const amount = numberValue(record.amount);
  const vat = numberValue(record.vat ?? record.vatAmount);
  const totalAmount = numberValue(record.totalAmount);
  if (totalAmount <= 0) return true;
  return !isVatTripleConsistent(amount, vat, totalAmount);
}

export function isVatReportEligible(record: VatReportRecord, context: VatReportEligibilityContext): boolean {
  if (isSoftDeletedRecord(record)) return false;
  if (record.needsReview === true) return false;

  const aiStatus = stringValue(record.aiStatus).toUpperCase();
  if (BLOCKED_AI_STATUSES.has(aiStatus)) return false;

  const businessRelevance = stringValue(record.businessRelevance).toLowerCase();
  if (businessRelevance === 'personal' || businessRelevance === 'not_business') return false;
  if (record.isTaxRelevant === false || record.taxRelevant === false || record.unsafe === true) return false;

  if (hasDuplicateWarning(record, context.scanJob)) return false;
  if (hasUnresolvedValidationProblem(record)) return false;
  if (hasInvalidVatMath(record)) return false;

  if (numberValue(record.totalAmount) <= 0) return false;
  if (!record.date) return false;

  if (context.kind === 'invoice' && !stringValue(record.invoiceNumber).trim()) return false;
  if (context.kind === 'expense') {
    const claimEligibility = stringValue((record.vatMeta as VatReportRecord | undefined)?.claimEligibility);
    if (claimEligibility === 'needs_review' || claimEligibility === 'not_claimable') return false;
  }

  return true;
}
