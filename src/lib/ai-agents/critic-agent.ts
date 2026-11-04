/**
 * Critic Agent — deterministic TypeScript validation (NO AI)
 *
 * Validates the Worker's extraction result using pure math and business rules.
 * This stage is intentionally free of any Gemini / LLM calls.
 *
 * Verdicts:
 *   APPROVED    — all checks passed; data is Firestore-ready.
 *   CORRECTABLE — specific fields are wrong but fixable by a targeted Flash call.
 *   REJECTED    — hard failure; the record must go to manual review.
 *
 * Tolerances are kept consistent with extraction-quality-gate.ts so that
 * the two validation layers make compatible decisions.
 */

import { normalizeIsraeliVatLine } from '@/lib/vat/normalize-vat-amounts';
import type {
  CriticIssue,
  CriticIssueCode,
  CriticValidationResult,
  CriticVerdict,
  ExtractedFinancialData,
} from './types';
import { VAT_TRIPLE_LENIENT_ABS_TOLERANCE, isVatTripleConsistent } from '@/lib/vat/vat-math';

// ─── Constants ────────────────────────────────────────────────────────────────

/** Maximum allowed discrepancy between subtotal+taxAmount and totalAmount (ILS). */
const TOTALS_TOLERANCE = VAT_TRIPLE_LENIENT_ABS_TOLERANCE;

/** Valid VAT rate band for ILS documents (allows rounding, partial exemptions). */
const VAT_RATE_MIN = 0.10; // 10% — lower bound accounting for partial deductions
const VAT_RATE_MAX = 0.22; // 22% — upper bound

/** Documents older than this many years are flagged (likely date entry error). */
const MAX_DOCUMENT_AGE_YEARS = 7;

/** Known-safe ISO 4217 currency codes. */
const KNOWN_CURRENCIES = new Set([
  'ILS', 'USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'JPY', 'NIS',
]);

// ─── Hard-block codes — always produce REJECTED verdict ───────────────────────

const HARD_BLOCK_CODES = new Set<CriticIssueCode>([
  'MISSING_TOTAL',
  'NEGATIVE_AMOUNT',
]);

// ─── Individual checks ────────────────────────────────────────────────────────

function checkMissingIssuer(data: ExtractedFinancialData): CriticIssue | null {
  if (data.issuerName && data.issuerName.trim().length > 0) return null;
  return {
    code: 'MISSING_ISSUER',
    field: 'issuerName',
    expected: 'Non-empty issuer name',
    actual: String(data.issuerName),
    message: 'Issuer name is missing or empty. Re-examine the document header / logo area.',
  };
}

function checkMissingTotal(data: ExtractedFinancialData): CriticIssue | null {
  if (data.totalAmount !== null && data.totalAmount > 0) return null;
  return {
    code: 'MISSING_TOTAL',
    field: 'totalAmount',
    expected: 'Positive number',
    actual: String(data.totalAmount),
    message: 'Total amount is missing or zero. Look for "סה"כ לתשלום", "total amount due", or "grand total".',
  };
}

function checkMissingDate(data: ExtractedFinancialData): CriticIssue | null {
  if (data.invoiceDate && data.invoiceDate.trim().length >= 8) return null;
  return {
    code: 'MISSING_DATE',
    field: 'invoiceDate',
    expected: 'YYYY-MM-DD',
    actual: String(data.invoiceDate),
    message: 'Invoice date is missing. Look for "תאריך", "date", "issued on".',
  };
}

function checkNegativeAmounts(data: ExtractedFinancialData): CriticIssue | null {
  const negativeField = (
    [
      ['subtotal', data.subtotal],
      ['taxAmount', data.taxAmount],
      ['totalAmount', data.totalAmount],
    ] as const
  ).find(([, v]) => v !== null && v < 0);

  if (!negativeField) return null;
  const [field, value] = negativeField;
  return {
    code: 'NEGATIVE_AMOUNT',
    field: field as keyof ExtractedFinancialData,
    expected: '>= 0',
    actual: String(value),
    message: `${field} is negative (${value}). Credit notes should still have positive amounts with document type "credit_note".`,
  };
}

function checkUnknownCurrency(data: ExtractedFinancialData): CriticIssue | null {
  const cur = (data.currency || '').toUpperCase();
  if (KNOWN_CURRENCIES.has(cur)) return null;
  return {
    code: 'UNKNOWN_CURRENCY',
    field: 'currency',
    expected: `One of: ${[...KNOWN_CURRENCIES].join(', ')}`,
    actual: data.currency,
    message: `Currency "${data.currency}" is not recognised. Common values: ILS (₪), USD ($), EUR (€).`,
  };
}

function checkTotalsMismatch(data: ExtractedFinancialData): CriticIssue | null {
  const { subtotal, taxAmount, totalAmount } = data;
  if (subtotal === null || taxAmount === null || totalAmount === null) return null;
  if (subtotal <= 0 || totalAmount <= 0) return null;

  const sum = subtotal + taxAmount;
  if (isVatTripleConsistent(subtotal, taxAmount, totalAmount, TOTALS_TOLERANCE)) return null;

  return {
    code: 'TOTALS_MISMATCH',
    field: 'totalAmount',
    expected: `subtotal (${subtotal}) + taxAmount (${taxAmount}) = ${(subtotal + taxAmount).toFixed(2)}`,
    actual: String(totalAmount),
    message:
      `Math check failed: ${subtotal} + ${taxAmount} = ${(subtotal + taxAmount).toFixed(2)} ` +
      `but totalAmount is ${totalAmount}. ` +
      'Re-read the document carefully — check which line is "סה"כ לפני מע"מ" vs "סה"כ כולל מע"מ".',
  };
}

function checkInvalidVatRate(data: ExtractedFinancialData): CriticIssue | null {
  const { subtotal, taxAmount, totalAmount, currency } = data;
  if ((currency || 'ILS').toUpperCase() !== 'ILS') return null;
  if (subtotal === null || taxAmount === null || totalAmount === null) return null;
  if (subtotal <= 0) return null;
  if (taxAmount === 0) return null; // VAT-exempt is allowed (e.g. osek patur)

  const impliedRate = taxAmount / subtotal;
  if (impliedRate >= VAT_RATE_MIN && impliedRate <= VAT_RATE_MAX) return null;

  // Try the Israeli gross-from-total interpretation before flagging.
  const corrected = normalizeIsraeliVatLine({ amount: subtotal, vat: taxAmount, totalAmount, currency: 'ILS' });
  const correctedRate = corrected.vat / corrected.amount;
  if (correctedRate >= VAT_RATE_MIN && correctedRate <= VAT_RATE_MAX) {
    // The model got the VAT direction wrong; correctable by normalization.
    return {
      code: 'INVALID_VAT_RATE',
      field: 'taxAmount',
      expected: `VAT rate ${(VAT_RATE_MIN * 100).toFixed(0)}–${(VAT_RATE_MAX * 100).toFixed(0)}% of subtotal`,
      actual: `${(impliedRate * 100).toFixed(1)}% (taxAmount=${taxAmount}, subtotal=${subtotal})`,
      message:
        `Implied VAT rate ${(impliedRate * 100).toFixed(1)}% is outside the valid band. ` +
        `It appears the VAT was calculated on the gross total instead of the net. ` +
        `Correct subtotal: ${corrected.amount}, correct VAT: ${corrected.vat}.`,
    };
  }

  return {
    code: 'INVALID_VAT_RATE',
    field: 'taxAmount',
    expected: `${(VAT_RATE_MIN * 100).toFixed(0)}–${(VAT_RATE_MAX * 100).toFixed(0)}% of subtotal`,
    actual: `${(impliedRate * 100).toFixed(1)}%`,
    message:
      `Implied VAT rate ${(impliedRate * 100).toFixed(1)}% is outside the valid Israeli band. ` +
      `Re-read the VAT line on the document.`,
  };
}

function checkDateBounds(data: ExtractedFinancialData): CriticIssue | null {
  if (!data.invoiceDate) return null;
  const parsed = new Date(data.invoiceDate);
  if (isNaN(parsed.getTime())) {
    return {
      code: 'MISSING_DATE',
      field: 'invoiceDate',
      expected: 'Valid YYYY-MM-DD',
      actual: data.invoiceDate,
      message: `"${data.invoiceDate}" is not a valid date. Convert to ISO 8601 (YYYY-MM-DD).`,
    };
  }

  const now = new Date();
  if (parsed > now) {
    return {
      code: 'DATE_IN_FUTURE',
      field: 'invoiceDate',
      expected: `<= ${now.toISOString().slice(0, 10)}`,
      actual: data.invoiceDate,
      message: `Invoice date ${data.invoiceDate} is in the future. Check for year typos (e.g. 2026 vs 2025).`,
    };
  }

  const oldestAllowed = new Date();
  oldestAllowed.setFullYear(oldestAllowed.getFullYear() - MAX_DOCUMENT_AGE_YEARS);
  if (parsed < oldestAllowed) {
    return {
      code: 'DATE_TOO_OLD',
      field: 'invoiceDate',
      expected: `>= ${oldestAllowed.toISOString().slice(0, 10)}`,
      actual: data.invoiceDate,
      message: `Invoice date ${data.invoiceDate} is more than ${MAX_DOCUMENT_AGE_YEARS} years ago. Likely a date extraction error.`,
    };
  }

  return null;
}

// ─── Correction prompt builder ─────────────────────────────────────────────────

/**
 * Build a targeted prompt for the Flash self-correction call.
 * Only includes the failing fields — Flash doesn't re-run the full extraction.
 */
function buildCorrectionPrompt(issues: CriticIssue[], data: ExtractedFinancialData): string {
  const lines: string[] = [
    'The following fields in a financial document extraction failed validation.',
    'Re-read the original document and return ONLY the corrected values as JSON.',
    'Do not change any fields not listed below.',
    '',
    '## Failing fields and what to look for:',
  ];

  for (const issue of issues) {
    lines.push(`- ${issue.field}: ${issue.message}`);
    if (issue.expected) lines.push(`  Expected: ${issue.expected}`);
    if (issue.actual) lines.push(`  Current value: ${issue.actual}`);
  }

  lines.push(
    '',
    '## Current extraction (for context):',
    `issuerName: ${data.issuerName}`,
    `invoiceDate: ${data.invoiceDate}`,
    `currency: ${data.currency}`,
    `subtotal: ${data.subtotal}`,
    `taxAmount: ${data.taxAmount}`,
    `totalAmount: ${data.totalAmount}`,
    '',
    'Return JSON with ONLY the corrected fields. Example: {"invoiceDate": "2025-01-15", "totalAmount": 590}',
  );

  return lines.join('\n');
}

// ─── Main entry point ─────────────────────────────────────────────────────────

/**
 * Run the Critic Agent on Worker output.
 *
 * Pure TypeScript — no network calls, no Gemini API.
 * Executes all checks in one synchronous pass.
 */
export function runCriticAgent(data: ExtractedFinancialData): CriticValidationResult {
  const issues: CriticIssue[] = [];

  // Run all checks — collect every issue, not just the first.
  const checks = [
    checkMissingTotal(data),
    checkNegativeAmounts(data),
    checkMissingIssuer(data),
    checkMissingDate(data),
    checkUnknownCurrency(data),
    checkTotalsMismatch(data),
    checkInvalidVatRate(data),
    checkDateBounds(data),
  ];

  for (const issue of checks) {
    if (issue) issues.push(issue);
  }

  if (issues.length === 0) {
    return { verdict: 'APPROVED', issues: [] };
  }

  // Hard-block: any hard issue → REJECTED.
  const hasHardBlock = issues.some((i) => HARD_BLOCK_CODES.has(i.code));
  if (hasHardBlock) {
    return { verdict: 'REJECTED', issues };
  }

  // Correctable: no hard blocks — build a targeted correction prompt.
  const correctionPrompt = buildCorrectionPrompt(issues, data);
  return {
    verdict: 'CORRECTABLE',
    issues,
    correctionPrompt,
  };
}

// ─── Correction merge helper ──────────────────────────────────────────────────

/**
 * Merge fields returned by the Flash self-correction call back into
 * the original Worker extraction. Only updates fields that are present
 * in the correction response (partial update, not full replacement).
 */
export function applyCorrectionPatch(
  original: ExtractedFinancialData,
  patch: Partial<ExtractedFinancialData>,
): ExtractedFinancialData {
  return {
    ...original,
    // Overwrite only the fields the correction supplied.
    ...(patch.issuerName !== undefined ? { issuerName: patch.issuerName } : {}),
    ...(patch.issuerTaxId !== undefined ? { issuerTaxId: patch.issuerTaxId } : {}),
    ...(patch.invoiceNumber !== undefined ? { invoiceNumber: patch.invoiceNumber } : {}),
    ...(patch.invoiceDate !== undefined ? { invoiceDate: patch.invoiceDate } : {}),
    ...(patch.currency !== undefined ? { currency: patch.currency } : {}),
    ...(patch.subtotal !== undefined ? { subtotal: patch.subtotal } : {}),
    ...(patch.taxAmount !== undefined ? { taxAmount: patch.taxAmount } : {}),
    ...(patch.totalAmount !== undefined ? { totalAmount: patch.totalAmount } : {}),
    ...(patch.withholdingTax !== undefined ? { withholdingTax: patch.withholdingTax } : {}),
  };
}
