import { runCriticAgent } from '@/lib/ai-agents/critic-agent';
import type { NormalizedInvoice, ValidationResult } from '@/lib/invoice-processing/types';
import type {
  ReviewRecordPatch,
  ReviewRecordSnapshot,
  ReviewValidationFinding,
  ReviewValidationFixability,
  ReviewValidationReport,
  ReviewValidationSeverity,
} from '@/lib/review-queue/types';
import { VAT_TRIPLE_LENIENT_ABS_TOLERANCE, isVatTripleConsistent } from '@/lib/vat/vat-math';

const SUPPORTED_CURRENCIES = new Set(['ILS', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'JPY', 'NIS']);
const ILS_CURRENCIES = new Set(['ILS', 'NIS']);
const VAT_RATE_MIN = 0.1;
const VAT_RATE_MAX = 0.22;
const MAX_DOCUMENT_AGE_YEARS = 7;

function asString(value: unknown) {
  const normalized = typeof value === 'string' ? value.trim() : '';
  return normalized || null;
}

function asNumber(value: unknown) {
  const numeric = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function normalizeDate(value: string | null | undefined) {
  const raw = asString(value);
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toISOString().slice(0, 10);
}

function normalizeTaxId(value: string | null | undefined) {
  const raw = asString(value);
  if (!raw) return null;
  return raw.replace(/\s+/g, '');
}

function normalizeCurrency(value: string | null | undefined) {
  const raw = asString(value);
  return raw ? raw.toUpperCase() : null;
}

function normalizeDocumentType(value: string | null | undefined) {
  return asString(value);
}

function normalizeCardLastFour(value: string | null | undefined) {
  const raw = asString(value);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  return digits ? digits.slice(-4) : raw;
}

function normalizeSnapshot(snapshot: ReviewRecordSnapshot): ReviewRecordSnapshot {
  return {
    ...snapshot,
    counterpartyName: asString(snapshot.counterpartyName),
    invoiceNumber: asString(snapshot.invoiceNumber),
    amount: asNumber(snapshot.amount),
    vat: asNumber(snapshot.vat),
    totalAmount: asNumber(snapshot.totalAmount),
    date: normalizeDate(snapshot.date),
    taxId: normalizeTaxId(snapshot.taxId),
    currency: normalizeCurrency(snapshot.currency),
    documentType: normalizeDocumentType(snapshot.documentType),
    category: asString(snapshot.category),
    branch: asString(snapshot.branch),
    address: asString(snapshot.address),
    paymentMethod: asString(snapshot.paymentMethod),
    cardLastFour: normalizeCardLastFour(snapshot.cardLastFour),
    installments: asNumber(snapshot.installments),
  };
}

function createFinding(params: {
  code: string;
  message: string;
  field?: string | null;
  severity: ReviewValidationSeverity;
  fixability: ReviewValidationFixability;
  source: ReviewValidationFinding['source'];
}): ReviewValidationFinding {
  return {
    code: params.code,
    message: params.message,
    field: params.field ?? null,
    severity: params.severity,
    fixability: params.fixability,
    source: params.source,
  };
}

function dedupeFindings(findings: ReviewValidationFinding[]) {
  const seen = new Set<string>();
  const output: ReviewValidationFinding[] = [];
  for (const finding of findings) {
    const key = [finding.code, finding.field, finding.message].join(':');
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(finding);
  }
  return output;
}

function buildSummary(report: Omit<ReviewValidationReport, 'summary'>) {
  if (report.findings.length === 0) return 'עבר ולידציה';

  const parts: string[] = [];
  if (report.blockingCount > 0) parts.push(`${report.blockingCount} חסימות`);
  if (report.autoFixableCount > 0) parts.push(`${report.autoFixableCount} ניתנות לתיקון`);
  if (report.manualReviewCount > 0) parts.push(`${report.manualReviewCount} לבדיקה ידנית`);
  if (report.duplicateWarningCount > 0) parts.push(`${report.duplicateWarningCount} אזהרות כפילות`);
  if (parts.length === 0) parts.push(`${report.findings.length} ממצאים`);
  return parts.join(' • ');
}

export function buildReviewValidationReport(
  findings: ReviewValidationFinding[],
  provenance: string[] = [],
): ReviewValidationReport {
  const deduped = dedupeFindings(findings);
  const blockingCount = deduped.filter((finding) => finding.fixability === 'blocking').length;
  const autoFixableCount = deduped.filter((finding) => finding.fixability === 'auto_fixable').length;
  const manualReviewCount = deduped.filter((finding) => finding.fixability === 'manual_review').length;
  const warningCount = deduped.filter((finding) => finding.severity === 'warning').length;
  const duplicateWarningCount = deduped.filter((finding) =>
    finding.code === 'duplicate_invoice_number' || finding.code === 'near_duplicate',
  ).length;

  const verdict =
    blockingCount > 0
      ? 'blocked'
      : deduped.length > 0
        ? 'needs_review'
        : 'approved';

  const report: Omit<ReviewValidationReport, 'summary'> = {
    verdict,
    findings: deduped,
    blockingCount,
    autoFixableCount,
    manualReviewCount,
    warningCount,
    duplicateWarningCount,
    provenance,
  };

  return {
    ...report,
    summary: buildSummary(report),
  };
}

function getFixabilityForLegacyCode(code: string): ReviewValidationFixability {
  if (code === 'unsupported_document_type' || code === 'unsupported_currency') return 'blocking';
  if (code === 'duplicate_invoice_number' || code === 'near_duplicate') return 'manual_review';
  if (code === 'low_ocr_confidence' || code === 'low_post_process_confidence') return 'manual_review';
  return 'auto_fixable';
}

function getSeverityForLegacyCode(code: string): ReviewValidationSeverity {
  if (code === 'duplicate_invoice_number' || code === 'near_duplicate') return 'warning';
  if (code === 'low_post_process_confidence') return 'warning';
  return 'error';
}

function mapLegacyValidation(validation: ValidationResult | null | undefined) {
  if (!validation) return [] as ReviewValidationFinding[];
  return [
    ...validation.issues.map((issue) =>
      createFinding({
        code: issue.code,
        message: issue.message,
        severity: getSeverityForLegacyCode(issue.code),
        fixability: getFixabilityForLegacyCode(issue.code),
        source: 'scan_validation',
      }),
    ),
    ...validation.warnings.map((warning) =>
      createFinding({
        code: warning.code,
        message: warning.message,
        severity: getSeverityForLegacyCode(warning.code),
        fixability: getFixabilityForLegacyCode(warning.code),
        source: 'scan_validation',
      }),
    ),
  ];
}

function mapCriticFindings(snapshot: ReviewRecordSnapshot) {
  const critic = runCriticAgent({
    issuerName: snapshot.counterpartyName,
    issuerTaxId: snapshot.taxId,
    recipientName: null,
    recipientTaxId: null,
    documentType:
      snapshot.documentType === 'credit_note' || snapshot.documentType === 'receipt' || snapshot.documentType === 'other'
        ? snapshot.documentType
        : 'invoice',
    invoiceNumber: snapshot.invoiceNumber,
    invoiceDate: snapshot.date,
    currency: snapshot.currency || 'ILS',
    subtotal: snapshot.amount,
    taxAmount: snapshot.vat,
    totalAmount: snapshot.totalAmount,
    withholdingTax: null,
    category: snapshot.category,
    serviceDescription: null,
    extractionConfidence: 1,
  });

  return critic.issues.map((issue) => {
    const fixability: ReviewValidationFixability =
      issue.code === 'NEGATIVE_AMOUNT' || issue.code === 'UNKNOWN_CURRENCY'
        ? 'blocking'
        : 'auto_fixable';
    const severity: ReviewValidationSeverity =
      issue.code === 'MISSING_ISSUER' ? 'warning' : 'error';
    return createFinding({
      code: issue.code.toLowerCase(),
      message: issue.message,
      field: String(issue.field),
      severity,
      fixability,
      source: 'critic',
    });
  });
}

export function validateReviewRecord(
  snapshotInput: ReviewRecordSnapshot,
  options?: {
    legacyValidation?: ValidationResult | null;
    provenance?: string[];
  },
) {
  const snapshot = normalizeSnapshot(snapshotInput);
  const findings: ReviewValidationFinding[] = [];

  if (!snapshot.invoiceNumber) {
    findings.push(
      createFinding({
        code: 'missing_invoice_number',
        message: 'חסר מספר חשבונית או אסמכתא',
        field: 'invoiceNumber',
        severity: 'warning',
        fixability: 'auto_fixable',
        source: 'review_validator',
      }),
    );
  }

  if (!snapshot.totalAmount || snapshot.totalAmount <= 0) {
    findings.push(
      createFinding({
        code: 'missing_total_amount',
        message: 'חסר סכום כולל תקין',
        field: 'totalAmount',
        severity: 'error',
        fixability: 'auto_fixable',
        source: 'review_validator',
      }),
    );
  }

  const negativeField = (
    [
      ['amount', snapshot.amount],
      ['vat', snapshot.vat],
      ['totalAmount', snapshot.totalAmount],
    ] as const
  ).find(([, value]) => value != null && value < 0);
  if (negativeField) {
    findings.push(
      createFinding({
        code: 'negative_amount',
        message: 'נמצא סכום שלילי. למסמך זיכוי יש לשמור סכומים חיוביים עם סוג מסמך מתאים.',
        field: negativeField[0],
        severity: 'error',
        fixability: 'blocking',
        source: 'review_validator',
      }),
    );
  }

  if (
    snapshot.amount != null &&
    snapshot.vat != null &&
    snapshot.totalAmount != null &&
    snapshot.amount > 0 &&
    snapshot.totalAmount > 0 &&
    !isVatTripleConsistent(snapshot.amount, snapshot.vat, snapshot.totalAmount, VAT_TRIPLE_LENIENT_ABS_TOLERANCE)
  ) {
    findings.push(
      createFinding({
        code: 'totals_mismatch',
        message: 'סכום לפני מע"מ + מע"מ לא תואם לסכום הכולל',
        field: 'totalAmount',
        severity: 'error',
        fixability: 'auto_fixable',
        source: 'review_validator',
      }),
    );
  }

  if (
    snapshot.currency &&
    ILS_CURRENCIES.has(snapshot.currency) &&
    snapshot.amount != null &&
    snapshot.amount > 0 &&
    snapshot.vat != null &&
    snapshot.vat > 0
  ) {
    const rate = snapshot.vat / snapshot.amount;
    if (rate < VAT_RATE_MIN || rate > VAT_RATE_MAX) {
      findings.push(
        createFinding({
          code: 'invalid_vat_rate',
          message: 'שיעור המע"מ מחושב בצורה חשודה למסמך בש"ח',
          field: 'vat',
          severity: 'warning',
          fixability: 'auto_fixable',
          source: 'review_validator',
        }),
      );
    }
  }

  if (!snapshot.counterpartyName) {
    findings.push(
      createFinding({
        code: 'missing_counterparty',
        message: 'חסר שם מנפיק או צד נגדי',
        field: 'counterpartyName',
        severity: 'warning',
        fixability: 'auto_fixable',
        source: 'review_validator',
      }),
    );
  }

  if (!snapshot.date) {
    findings.push(
      createFinding({
        code: 'missing_document_date',
        message: 'חסר תאריך מסמך',
        field: 'date',
        severity: 'error',
        fixability: 'auto_fixable',
        source: 'review_validator',
      }),
    );
  } else {
    const parsed = new Date(snapshot.date);
    if (Number.isNaN(parsed.getTime())) {
      findings.push(
        createFinding({
          code: 'invalid_document_date',
          message: 'תאריך המסמך אינו תקין',
          field: 'date',
          severity: 'error',
          fixability: 'auto_fixable',
          source: 'review_validator',
        }),
      );
    } else {
      const now = new Date();
      if (parsed.getTime() > now.getTime()) {
        findings.push(
          createFinding({
            code: 'date_in_future',
            message: 'תאריך המסמך בעתיד',
            field: 'date',
            severity: 'error',
            fixability: 'auto_fixable',
            source: 'review_validator',
          }),
        );
      }
      const oldestAllowed = new Date();
      oldestAllowed.setFullYear(oldestAllowed.getFullYear() - MAX_DOCUMENT_AGE_YEARS);
      if (parsed.getTime() < oldestAllowed.getTime()) {
        findings.push(
          createFinding({
            code: 'date_too_old',
            message: 'תאריך המסמך ישן בצורה חריגה',
            field: 'date',
            severity: 'warning',
            fixability: 'auto_fixable',
            source: 'review_validator',
          }),
        );
      }
    }
  }

  if (snapshot.taxId) {
    const digits = snapshot.taxId.replace(/\D/g, '');
    if (digits.length < 8 || digits.length > 10) {
      findings.push(
        createFinding({
          code: 'invalid_tax_id',
          message: 'מספר העוסק/ח.פ לא בפורמט תקין',
          field: 'taxId',
          severity: 'warning',
          fixability: 'auto_fixable',
          source: 'review_validator',
        }),
      );
    }
  }

  if (snapshot.currency && !SUPPORTED_CURRENCIES.has(snapshot.currency)) {
    findings.push(
      createFinding({
        code: 'unsupported_currency',
        message: `מטבע לא נתמך: ${snapshot.currency}`,
        field: 'currency',
        severity: 'error',
        fixability: 'blocking',
        source: 'review_validator',
      }),
    );
  }

  if (snapshot.documentType && snapshot.documentType === 'other') {
    findings.push(
      createFinding({
        code: 'unsupported_document_type',
        message: 'סוג המסמך אינו חשבונית, קבלה או זיכוי נתמכים',
        field: 'documentType',
        severity: 'error',
        fixability: 'blocking',
        source: 'review_validator',
      }),
    );
  }

  findings.push(...mapLegacyValidation(options?.legacyValidation));
  findings.push(...mapCriticFindings(snapshot));

  return buildReviewValidationReport(findings, options?.provenance || []);
}

export function canAutoApplyReviewValidation(report: ReviewValidationReport) {
  if (report.blockingCount > 0) return false;
  if (report.duplicateWarningCount > 0) return false;
  return report.findings.every((finding) => finding.severity !== 'error');
}

export function createRecordSnapshotFromInvoiceRecord(record: Record<string, unknown>): ReviewRecordSnapshot {
  return normalizeSnapshot({
    kind: 'invoice',
    counterpartyName: asString(record.senderName),
    invoiceNumber: asString(record.invoiceNumber),
    amount: asNumber(record.amount),
    vat: asNumber(record.vat),
    totalAmount: asNumber(record.totalAmount),
    date: asString(record.date),
    taxId: asString(record.senderTaxId),
    currency: asString(record.currency || 'ILS'),
    documentType: asString(record.documentType),
    category: asString(record.category),
    branch: asString(record.branch),
    address: asString(record.address),
    paymentMethod: null,
    cardLastFour: null,
    installments: null,
  });
}

export function createRecordSnapshotFromExpenseRecord(record: Record<string, unknown>): ReviewRecordSnapshot {
  return normalizeSnapshot({
    kind: 'expense',
    counterpartyName: asString(record.description),
    invoiceNumber: asString(record.invoiceNumber),
    amount: asNumber(record.amount),
    vat: asNumber(record.vat),
    totalAmount: asNumber(record.totalAmount),
    date: asString(record.date),
    taxId: asString(record.supplierTaxId),
    currency: asString(record.currency || 'ILS'),
    documentType: asString(record.documentType),
    category: asString(record.category),
    branch: asString(record.branch),
    address: asString(record.address),
    paymentMethod: asString(record.paymentMethod),
    cardLastFour: asString(record.cardLastFour),
    installments: asNumber(record.installments),
  });
}

export function createRecordSnapshotFromNormalizedInvoice(
  kind: 'invoice' | 'expense',
  invoice: NormalizedInvoice,
): ReviewRecordSnapshot {
  return normalizeSnapshot({
    kind,
    counterpartyName: invoice.supplierName,
    invoiceNumber: invoice.invoiceNumber,
    amount: invoice.subtotal,
    vat: invoice.taxAmount,
    totalAmount: invoice.totalAmount,
    date: invoice.invoiceDate,
    taxId: invoice.issuerTaxId,
    currency: invoice.currency || 'ILS',
    documentType: invoice.documentType,
    category: invoice.category,
    branch: invoice.branch,
    address: invoice.address,
    paymentMethod: invoice.paymentDetails?.method || null,
    cardLastFour: invoice.paymentDetails?.cardLastFour || null,
    installments: invoice.paymentDetails?.installments ?? null,
  });
}

export function applyReviewRecordPatch(
  snapshot: ReviewRecordSnapshot,
  patch: ReviewRecordPatch,
): ReviewRecordSnapshot {
  return normalizeSnapshot({
    ...snapshot,
    ...patch,
  });
}

export function reviewPatchFromSuggestion(suggestion: Record<string, unknown>) {
  const patch: ReviewRecordPatch = {};

  if ('merchantName' in suggestion) patch.counterpartyName = asString(suggestion.merchantName);
  if ('invoiceNumber' in suggestion) patch.invoiceNumber = asString(suggestion.invoiceNumber);
  if ('amount' in suggestion) patch.amount = asNumber(suggestion.amount);
  if ('vat' in suggestion) patch.vat = asNumber(suggestion.vat);
  if ('totalAmount' in suggestion) patch.totalAmount = asNumber(suggestion.totalAmount);
  if ('date' in suggestion) patch.date = normalizeDate(asString(suggestion.date));
  if ('taxId' in suggestion) patch.taxId = normalizeTaxId(asString(suggestion.taxId));
  if ('currency' in suggestion) patch.currency = normalizeCurrency(asString(suggestion.currency));
  if ('documentType' in suggestion) patch.documentType = asString(suggestion.documentType);
  if ('category' in suggestion) patch.category = asString(suggestion.category);
  if ('branch' in suggestion) patch.branch = asString(suggestion.branch);
  if ('address' in suggestion) patch.address = asString(suggestion.address);
  if ('paymentMethod' in suggestion) patch.paymentMethod = asString(suggestion.paymentMethod);
  if ('cardLastFour' in suggestion) patch.cardLastFour = normalizeCardLastFour(asString(suggestion.cardLastFour));
  if ('installments' in suggestion) patch.installments = asNumber(suggestion.installments);

  return patch;
}

export function reviewPatchToRecordUpdatePayload(
  kind: 'invoice' | 'expense',
  patch: ReviewRecordPatch,
) {
  const payload: Record<string, unknown> = {};

  if (patch.counterpartyName !== undefined) {
    if (kind === 'invoice') payload.senderName = patch.counterpartyName;
    else payload.description = patch.counterpartyName;
  }
  if (patch.invoiceNumber !== undefined) payload.invoiceNumber = patch.invoiceNumber;
  if (patch.amount !== undefined) payload.amount = patch.amount;
  if (patch.vat !== undefined) payload.vat = patch.vat;
  if (patch.totalAmount !== undefined) payload.totalAmount = patch.totalAmount;
  if (patch.date !== undefined) payload.date = patch.date;
  if (patch.taxId !== undefined) {
    if (kind === 'invoice') payload.senderTaxId = patch.taxId;
    else payload.supplierTaxId = patch.taxId;
  }
  if (patch.currency !== undefined) payload.currency = patch.currency;
  if (patch.documentType !== undefined) payload.documentType = patch.documentType;
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.branch !== undefined) payload.branch = patch.branch;
  if (patch.address !== undefined) payload.address = patch.address;
  if (kind === 'expense') {
    if (patch.paymentMethod !== undefined) payload.paymentMethod = patch.paymentMethod;
    if (patch.cardLastFour !== undefined) payload.cardLastFour = patch.cardLastFour;
    if (patch.installments !== undefined) payload.installments = patch.installments;
  }

  return payload;
}

export function applyPatchToNormalizedInvoice(invoice: NormalizedInvoice, patch: ReviewRecordPatch) {
  return {
    ...invoice,
    supplierName: patch.counterpartyName !== undefined ? patch.counterpartyName : invoice.supplierName,
    invoiceNumber: patch.invoiceNumber !== undefined ? patch.invoiceNumber : invoice.invoiceNumber,
    subtotal: patch.amount !== undefined ? patch.amount : invoice.subtotal,
    taxAmount: patch.vat !== undefined ? patch.vat : invoice.taxAmount,
    totalAmount: patch.totalAmount !== undefined ? patch.totalAmount : invoice.totalAmount,
    invoiceDate: patch.date !== undefined ? patch.date : invoice.invoiceDate,
    issuerTaxId: patch.taxId !== undefined ? patch.taxId : invoice.issuerTaxId,
    currency: patch.currency !== undefined ? patch.currency : invoice.currency,
    documentType:
      patch.documentType !== undefined && patch.documentType
        ? (patch.documentType as NormalizedInvoice['documentType'])
        : invoice.documentType,
    category: patch.category !== undefined ? patch.category : invoice.category,
    branch: patch.branch !== undefined ? patch.branch : invoice.branch,
    address: patch.address !== undefined ? patch.address : invoice.address,
    paymentDetails:
      patch.paymentMethod !== undefined ||
      patch.cardLastFour !== undefined ||
      patch.installments !== undefined
        ? {
            method:
              patch.paymentMethod !== undefined && patch.paymentMethod
                ? (patch.paymentMethod as NonNullable<NormalizedInvoice['paymentDetails']>['method'])
                : invoice.paymentDetails?.method || null,
            cardLastFour:
              patch.cardLastFour !== undefined ? patch.cardLastFour : invoice.paymentDetails?.cardLastFour || null,
            installments:
              patch.installments !== undefined ? patch.installments : invoice.paymentDetails?.installments || null,
            bankName: invoice.paymentDetails?.bankName || null,
            bankBranch: invoice.paymentDetails?.bankBranch || null,
            bankAccount: invoice.paymentDetails?.bankAccount || null,
            bankIban: invoice.paymentDetails?.bankIban || null,
            paymentReference: invoice.paymentDetails?.paymentReference || null,
          }
        : invoice.paymentDetails,
  } satisfies NormalizedInvoice;
}
