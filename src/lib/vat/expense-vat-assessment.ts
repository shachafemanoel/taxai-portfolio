import {
  type ExpenseVatAssessment,
  type ExpenseVatSplitAllocation,
  type VatBlockedExpenseSummary,
  type ClaimEligibility,
} from './types';
import { VAT_DEDUCTION_RULES as deductionRules } from './types';

const CATEGORY_LABELS_HE: Record<string, string> = {
  office: 'ציוד משרדי',
  fuel: 'דלק',
  food: 'ארוחות ואירוח',
  software: 'תוכנה ושירותי ענן',
  transport: 'תחבורה',
  electricity: 'חשמל',
  water: 'מים',
  telecom: 'תקשורת',
  insurance: 'ביטוח',
  rent: 'שכירות',
  accounting: 'הנהלת חשבונות',
  marketing: 'שיווק',
  professional_services: 'שירותים מקצועיים',
  vehicle: 'רכב',
  entertainment: 'אירוח ובידור',
  gifts: 'מתנות',
  other: 'הוצאות כלליות',
};

type SplitInput = {
  category: string;
  categoryHe?: string | null;
  amount: number;
};

export interface ExpenseAssessmentInput {
  date: Date;
  totalAmount: number;
  vat: number;
  category?: string | null;
  categoryHe?: string | null;
  documentType?: string | null;
  supplierTaxId?: string | null;
  currency?: string | null;
  allocationNumber?: string | null;
  splitAllocations?: SplitInput[];
  reviewReasons?: string[];
  warnings?: string[];
  isConfidenceLow?: boolean;
  vatExemptSupplier?: boolean;
  exchangeRate?: number;
  amountIls?: number;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeDigits(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}

function isValidIsraeliIdChecksum(raw: string): boolean {
  const digits = normalizeDigits(raw);
  if (digits.length !== 9) return false;
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let num = Number(digits[i]) * ((i % 2) + 1);
    if (num > 9) num -= 9;
    sum += num;
  }
  return sum % 10 === 0;
}

export function getAllocationNumberThreshold(date: Date): number | null {
  if (Number.isNaN(date.getTime())) return null;
  const jun2026 = new Date('2026-06-01T00:00:00.000Z');
  const jan2026 = new Date('2026-01-01T00:00:00.000Z');
  if (date >= jun2026) return 5000;
  if (date >= jan2026) return 10000;
  return null;
}

export function isAllocationNumberRequired(date: Date, totalAmount: number): boolean {
  const threshold = getAllocationNumberThreshold(date);
  return threshold != null && totalAmount >= threshold;
}

function getCategoryLabelHe(category: string, fallback?: string | null): string {
  return fallback?.trim() || CATEGORY_LABELS_HE[category] || CATEGORY_LABELS_HE.other;
}

function isRecognizedTaxInvoice(documentType?: string | null): boolean {
  return documentType === 'tax_invoice' || documentType === 'tax_invoice_receipt';
}

function normalizeSplitAllocations(
  splitAllocations: SplitInput[] | undefined,
  fallbackCategory: string,
  fallbackCategoryHe: string,
  totalAmount: number,
): SplitInput[] {
  if (!splitAllocations?.length) {
    return [{ category: fallbackCategory, categoryHe: fallbackCategoryHe, amount: totalAmount }];
  }

  const valid = splitAllocations.filter((row) => row.amount > 0);
  if (!valid.length) {
    return [{ category: fallbackCategory, categoryHe: fallbackCategoryHe, amount: totalAmount }];
  }
  return valid;
}

export function buildExpenseVatAssessment(input: ExpenseAssessmentInput): ExpenseVatAssessment {
  const category = input.category || 'other';
  const categoryHe = getCategoryLabelHe(category, input.categoryHe);
  const recognizedTaxInvoice = isRecognizedTaxInvoice(input.documentType);
  const isCreditNote = input.documentType === 'credit_note';
  const allocationNumberRequired = recognizedTaxInvoice
    ? isAllocationNumberRequired(input.date, input.totalAmount)
    : false;
  const allocationNumberPresent = Boolean(String(input.allocationNumber ?? '').trim());

  // Use ILS converted amounts if provided for foreign currency
  const isForeign = input.currency && input.currency !== 'ILS' && input.currency !== '₪';
  let effectiveTotal = isForeign && input.amountIls != null ? input.amountIls : input.totalAmount;
  let effectiveVat = input.vat;
  
  if (isForeign && input.exchangeRate) {
    effectiveVat = roundMoney(input.vat * input.exchangeRate);
    // If no VAT was extracted, assume reverse charge (self-assessed 18%) for imported services,
    // but only if it's a recognized business expense. For now, we just convert the extracted VAT.
  }

  if (isCreditNote) {
    effectiveTotal = -Math.abs(effectiveTotal);
    effectiveVat = -Math.abs(effectiveVat);
  }

  const normalizedSplits = normalizeSplitAllocations(
    input.splitAllocations,
    category,
    categoryHe,
    effectiveTotal,
  );

  const baseTotal = normalizedSplits.reduce((sum, row) => sum + row.amount, 0) || effectiveTotal || (isCreditNote ? -1 : 1);
  const splitAssessments: ExpenseVatSplitAllocation[] = normalizedSplits.map((row) => {
    const rule = deductionRules[row.category] || deductionRules.other;
    const vatShare = baseTotal !== 0 ? effectiveVat * (row.amount / baseTotal) : 0;
    return {
      category: row.category,
      categoryHe: getCategoryLabelHe(row.category, row.categoryHe),
      amount: roundMoney(row.amount),
      deductibleRatio: rule.deductibleRatio,
      deductibleVat: roundMoney(vatShare * rule.deductibleRatio),
      blockedVat: 0,
    };
  });

  const potentialDeductibleVat = roundMoney(
    splitAssessments.reduce((sum, row) => sum + row.deductibleVat, 0),
  );
  const weightedRatio =
    effectiveVat !== 0 ? roundMoney(potentialDeductibleVat / effectiveVat) : 0;

  const reasons = new Set<string>([
    ...(input.reviewReasons ?? []),
    ...(input.warnings ?? []),
  ]);

  if (isForeign && !input.exchangeRate) {
    reasons.add('שער חליפין לא נמצא — יש לספק סכום בש"ח');
  }

  if (input.vatExemptSupplier) {
    reasons.add('ספק עוסק פטור — אין מע"מ לניכוי');
  }

  if (!recognizedTaxInvoice && !isCreditNote && !input.vatExemptSupplier) {
    reasons.add('המסמך אינו חשבונית מס תקפה לניכוי מע"מ');
  }

  if (recognizedTaxInvoice && !normalizeDigits(input.supplierTaxId).length) {
    reasons.add('חסר מספר עוסק/ח.פ. של הספק');
  } else if (recognizedTaxInvoice && !isValidIsraeliIdChecksum(input.supplierTaxId || '')) {
    reasons.add('מספר עוסק/ח.פ. אינו תקין');
  }

  if (allocationNumberRequired && !allocationNumberPresent) {
    reasons.add('נדרש מספר הקצאה לצורך ניכוי מע"מ תשומות');
  }

  if (input.isConfidenceLow) {
    reasons.add('רמת הביטחון של חילוץ הנתונים נמוכה');
  }

  // Credit notes have negative VAT, which is valid. Osek Patur has 0 VAT.
  const isVatInvalid = !isCreditNote && !input.vatExemptSupplier && effectiveVat <= 0;
  const hardBlock = !recognizedTaxInvoice || (isForeign && !input.exchangeRate) || isVatInvalid || input.vatExemptSupplier;
  
  const claimEligibility: ClaimEligibility = hardBlock
    ? 'not_claimable'
    : reasons.size > 0
      ? 'needs_review'
      : 'claimable';

  const deductibleVat = claimEligibility === 'claimable' ? potentialDeductibleVat : 0;
  const blockedVat =
    claimEligibility === 'claimable' ? 0 : potentialDeductibleVat;

  const splitAllocations = splitAssessments.map((row) => {
    const ratio = potentialDeductibleVat !== 0 ? row.deductibleVat / potentialDeductibleVat : 0;
    return {
      ...row,
      deductibleVat: claimEligibility === 'claimable' ? row.deductibleVat : 0,
      blockedVat: roundMoney(blockedVat * ratio),
    };
  });

  const rule = deductionRules[category] || deductionRules.other;
  const { getILCategoryCode } = require('./types');

  return {
    claimEligibility,
    deductibilityRatio: weightedRatio,
    deductibleVat: roundMoney(deductibleVat),
    blockedVat: roundMoney(blockedVat),
    isRecognizedTaxInvoice: recognizedTaxInvoice,
    allocationNumber: input.allocationNumber ?? null,
    allocationNumberRequired,
    allocationNumberPresent,
    deductionRule: rule.notes,
    reviewReasons: Array.from(reasons),
    splitAllocations,
    categoryCode: getILCategoryCode(category).code,
    foreignCurrency: isForeign ? input.currency! : undefined,
    exchangeRate: input.exchangeRate,
    amountIls: input.amountIls,
    vatExemptSupplier: input.vatExemptSupplier,
  };
}

export function coerceStoredExpenseVatAssessment(
  expense: Record<string, unknown>,
): ExpenseVatAssessment {
  const vatMeta = expense.vatMeta;
  if (vatMeta && typeof vatMeta === 'object') {
    const raw = vatMeta as Record<string, unknown>;
    return {
      claimEligibility:
        raw.claimEligibility === 'claimable' ||
        raw.claimEligibility === 'needs_review' ||
        raw.claimEligibility === 'not_claimable'
          ? raw.claimEligibility
          : 'needs_review',
      deductibilityRatio: Number(raw.deductibilityRatio ?? 0),
      deductibleVat: Number(raw.deductibleVat ?? 0),
      blockedVat: Number(raw.blockedVat ?? 0),
      isRecognizedTaxInvoice: Boolean(raw.isRecognizedTaxInvoice),
      allocationNumber:
        raw.allocationNumber == null ? null : String(raw.allocationNumber),
      allocationNumberRequired: Boolean(raw.allocationNumberRequired),
      allocationNumberPresent: Boolean(raw.allocationNumberPresent),
      deductionRule: String(raw.deductionRule ?? ''),
      reviewReasons: Array.isArray(raw.reviewReasons)
        ? raw.reviewReasons.map(String)
        : [],
      splitAllocations: Array.isArray(raw.splitAllocations)
        ? raw.splitAllocations.map((row) => {
            const item = row as Record<string, unknown>;
            return {
              category: String(item.category ?? 'other'),
              categoryHe: String(item.categoryHe ?? CATEGORY_LABELS_HE.other),
              amount: Number(item.amount ?? 0),
              deductibleRatio: Number(item.deductibleRatio ?? 0),
              deductibleVat: Number(item.deductibleVat ?? 0),
              blockedVat: Number(item.blockedVat ?? 0),
            };
          })
        : [],
      categoryCode: raw.categoryCode != null ? Number(raw.categoryCode) : undefined,
      foreignCurrency: raw.foreignCurrency != null ? String(raw.foreignCurrency) : undefined,
      exchangeRate: raw.exchangeRate != null ? Number(raw.exchangeRate) : undefined,
      amountIls: raw.amountIls != null ? Number(raw.amountIls) : undefined,
      vatExemptSupplier: raw.vatExemptSupplier != null ? Boolean(raw.vatExemptSupplier) : undefined,
    };
  }

  const date = expense.date instanceof Date ? expense.date : new Date(String(expense.date ?? ''));
  return buildExpenseVatAssessment({
    date,
    totalAmount: Number(expense.totalAmount ?? 0),
    vat: Number(expense.vat ?? 0),
    category: String(expense.category ?? 'other'),
    documentType:
      Number(expense.vat ?? 0) > 0 && expense.supplierTaxId ? 'tax_invoice' : 'receipt',
    supplierTaxId: expense.supplierTaxId ? String(expense.supplierTaxId) : null,
    currency: expense.currency ? String(expense.currency) : 'ILS',
    allocationNumber:
      expense.extractionMeta &&
      typeof expense.extractionMeta === 'object' &&
      (expense.extractionMeta as Record<string, unknown>).allocationNumber != null
        ? String((expense.extractionMeta as Record<string, unknown>).allocationNumber)
        : null,
    warnings:
      expense.reviewMeta &&
      typeof expense.reviewMeta === 'object' &&
      Array.isArray((expense.reviewMeta as Record<string, unknown>).warnings)
        ? ((expense.reviewMeta as Record<string, unknown>).warnings as unknown[]).map(String)
        : [],
    reviewReasons:
      expense.reviewMeta &&
      typeof expense.reviewMeta === 'object' &&
      Array.isArray((expense.reviewMeta as Record<string, unknown>).reviewReasons)
        ? ((expense.reviewMeta as Record<string, unknown>).reviewReasons as unknown[]).map(String)
        : [],
    vatExemptSupplier: Boolean(expense.vatExemptSupplier),
    exchangeRate: expense.exchangeRate ? Number(expense.exchangeRate) : undefined,
    amountIls: expense.amountIls ? Number(expense.amountIls) : undefined,
  });
}

export function summarizeExpenseVatReadiness(expenses: Record<string, unknown>[]): {
  claimReadyInputVat: number;
  blockedInputVat: number;
  blockedExpenseCount: number;
  blockedExpenses: VatBlockedExpenseSummary[];
} {
  let claimReadyInputVat = 0;
  let blockedInputVat = 0;
  const blockedExpenses: VatBlockedExpenseSummary[] = [];

  for (const expense of expenses) {
    const assessment = coerceStoredExpenseVatAssessment(expense);
    claimReadyInputVat += assessment.deductibleVat;
    blockedInputVat += assessment.blockedVat;

    if (assessment.blockedVat > 0) {
      blockedExpenses.push({
        expenseId: String(expense.id ?? ''),
        description: String(expense.description ?? ''),
        vat: roundMoney(assessment.blockedVat),
        claimEligibility: assessment.claimEligibility,
        reviewReasons: assessment.reviewReasons,
        allocationNumberRequired: assessment.allocationNumberRequired,
        allocationNumberPresent: assessment.allocationNumberPresent,
      });
    }
  }

  return {
    claimReadyInputVat: roundMoney(claimReadyInputVat),
    blockedInputVat: roundMoney(blockedInputVat),
    blockedExpenseCount: blockedExpenses.length,
    blockedExpenses,
  };
}
