import type { ExtractionQualityDecision, NormalizedInvoice } from '@/lib/invoice-processing/types';
import { validateIsraeliTaxId } from '@/lib/validation/israeli-tax-id';

/** Hard-block reasons that should never be auto-approved. */
export const HARD_BLOCK_REASONS = new Set([
  'unknown_currency',
  'inconsistent_totals',
  'suspicious_vat',
]);

/** Optional image quality metadata from the client. */
export interface ImageQualityMeta {
  blur?: number;       // 0-1, higher = more blur
  rotation?: number;   // degrees off from straight
  exposure?: number;   // 0-1, deviation from optimal
  completeness?: number; // 0-1, how much of the document is visible
}

/** Calculate a 0–100 confidence score from quality-gate reasons. */
function calcConfidenceScore(reasons: string[]): number {
  let score = 100;
  for (const reason of reasons) {
    switch (reason) {
      case 'missing_party_name': score -= 25; break;
      case 'missing_invoice_number': score -= 10; break;
      case 'missing_invoice_date': score -= 20; break;
      case 'missing_or_invalid_subtotal': score -= 25; break;
      case 'missing_or_invalid_vat': score -= 10; break;
      case 'missing_or_invalid_total': score -= 30; break;
      case 'inconsistent_totals': score -= 50; break;
      case 'suspicious_vat': score -= 40; break;
      case 'unknown_currency': score -= 30; break;
      case 'low_confidence': score -= 20; break;
      case 'low_postprocess_confidence': score -= 15; break;
      case 'invalid_tax_id': score -= 5; break;
      case 'low_image_quality_blur': score -= 10; break;
      case 'low_image_quality_rotation': score -= 10; break;
      case 'partial_document_crop': score -= 15; break;
      default: score -= 5; break;
    }
  }
  return Math.max(0, score);
}

const KNOWN_CURRENCIES = new Set([
  'ILS',
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'CHF',
  'JPY',
  'NIS',
]);

const OCR_CONFIDENCE_THRESHOLD = 0.55;
const TOTAL_TOLERANCE = 1.5;

function hasPartyName(invoice: NormalizedInvoice): boolean {
  return Boolean(invoice.supplierName?.trim());
}

function totalsInconsistent(invoice: NormalizedInvoice): boolean {
  const sub = invoice.subtotal;
  const vat = invoice.taxAmount;
  const total = invoice.totalAmount;
  if (sub == null || vat == null || total == null) return false;
  if (sub <= 0 || total <= 0) return false;
  const sum = sub + vat;
  return Math.abs(sum - total) > TOTAL_TOLERANCE;
}

function getExpectedVatRate(invoiceDate: string | null | undefined): number {
  if (!invoiceDate) return 0.18;
  const year = new Date(invoiceDate).getFullYear();
  return year >= 2025 ? 0.18 : 0.17;
}

function vatSuspiciousIls(invoice: NormalizedInvoice): boolean {
  if (invoice.currency !== 'ILS') return false;
  const sub = invoice.subtotal;
  const vat = invoice.taxAmount;
  const total = invoice.totalAmount;
  if (sub == null || vat == null || total == null) return false;
  if (sub <= 0 || vat < 0) return false;

  // Zero VAT is valid for exempt/export transactions
  if (vat === 0) return false;

  const impliedRate = vat / sub;
  const expectedRate = getExpectedVatRate(invoice.invoiceDate);
  const lowerBound = expectedRate - 0.05;
  const upperBound = expectedRate + 0.05;

  if (impliedRate > upperBound || (impliedRate > 0 && impliedRate < lowerBound)) {
    return true;
  }
  return false;
}

/**
 * Deterministic quality gate after primary normalization.
 * OpenAI should only run when the result is not ACCEPTED.
 */
export function evaluateExtractionQuality(
  invoice: NormalizedInvoice,
  imageQuality?: ImageQualityMeta | null,
): {
  decision: ExtractionQualityDecision;
  reasons: string[];
  confidenceScore: number;
} {
  const reasons: string[] = [];

  if (!hasPartyName(invoice)) {
    reasons.push('missing_party_name');
  }
  if (!invoice.invoiceNumber?.trim()) {
    reasons.push('missing_invoice_number');
  }
  if (!invoice.invoiceDate?.trim()) {
    reasons.push('missing_invoice_date');
  }
  if (invoice.subtotal == null || invoice.subtotal <= 0) {
    reasons.push('missing_or_invalid_subtotal');
  }
  if (invoice.taxAmount == null || invoice.taxAmount < 0) {
    reasons.push('missing_or_invalid_vat');
  }
  if (!invoice.totalAmount || invoice.totalAmount <= 0) {
    reasons.push('missing_or_invalid_total');
  }

  if (invoice.currency && !KNOWN_CURRENCIES.has(invoice.currency)) {
    reasons.push('unknown_currency');
  }

  if (totalsInconsistent(invoice)) {
    reasons.push('inconsistent_totals');
  }

  if (vatSuspiciousIls(invoice)) {
    reasons.push('suspicious_vat');
  }

  // Israeli tax ID validation (non-blocking)
  const taxIdResult = validateIsraeliTaxId(
    (invoice as unknown as Record<string, unknown>).senderTaxId as string | null | undefined,
  );
  if (taxIdResult.normalized && !taxIdResult.valid) {
    reasons.push('invalid_tax_id');
  }

  // Image quality penalties
  if (imageQuality) {
    if (typeof imageQuality.blur === 'number' && imageQuality.blur > 0.5) {
      reasons.push('low_image_quality_blur');
    }
    if (typeof imageQuality.rotation === 'number' && Math.abs(imageQuality.rotation) > 5) {
      reasons.push('low_image_quality_rotation');
    }
    if (typeof imageQuality.completeness === 'number' && imageQuality.completeness < 0.8) {
      reasons.push('partial_document_crop');
    }
  }

  const ocrConf = invoice.confidence?.ocr;
  if (typeof ocrConf === 'number' && ocrConf < OCR_CONFIDENCE_THRESHOLD) {
    reasons.push('low_confidence');
  }

  const postConf = invoice.confidence?.postProcess;
  if (typeof postConf === 'number' && postConf < OCR_CONFIDENCE_THRESHOLD) {
    reasons.push('low_postprocess_confidence');
  }

  for (const issue of invoice.issues || []) {
    if (
      issue === 'missing_supplier_name' ||
      issue === 'missing_total_amount' ||
      issue === 'missing_invoice_date'
    ) {
      if (!reasons.includes(issue)) reasons.push(issue);
    }
  }

  if (reasons.length === 0) {
    return { decision: 'ACCEPTED', reasons: [], confidenceScore: 100 };
  }

  const confidenceScore = calcConfidenceScore(reasons);

  const hardBlock = reasons.some((r) => HARD_BLOCK_REASONS.has(r));
  if (hardBlock) {
    return { decision: 'FALLBACK_TO_OPENAI', reasons, confidenceScore };
  }

  const needsOpenAi = reasons.some((r) =>
    [
      'missing_party_name',
      'missing_invoice_number',
      'missing_invoice_date',
      'missing_or_invalid_subtotal',
      'missing_or_invalid_vat',
      'missing_or_invalid_total',
      'low_confidence',
      'low_postprocess_confidence',
    ].includes(r),
  );

  if (needsOpenAi) {
    return { decision: 'FALLBACK_TO_OPENAI', reasons, confidenceScore };
  }

  return { decision: 'NEEDS_VERIFICATION', reasons, confidenceScore };
}
