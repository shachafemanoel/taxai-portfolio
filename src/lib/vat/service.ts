/**
 * VAT Service — Firestore-backed
 */

import {
  getInvoicesFromFirebase,
  getExpensesFromFirebase,
  getSettingsFirebase,
  listInvoicesFirebase,
  listExpensesFirebase,
} from '@/lib/firebase/app-data';
import { findOldestInvoiceDate } from '@/lib/firebase/firestore-repository';
import {
  VATTransaction,
  VATReport,
  VATSummary,
  VATConfiguration,
  ReportingPeriod,
  VAT_DEDUCTION_RULES,
} from './types';
import {
  prepareVatReport,
  calculateDeadline,
  getBimonthlyPeriod,
  validateTransactions,
} from './calculator';
import { normalizeIsraeliVatLine } from './normalize-vat-amounts';
import { coerceStoredExpenseVatAssessment, summarizeExpenseVatReadiness } from './expense-vat-assessment';
import { isVatReportEligible } from './report-eligibility';
import { getDeductionConfig } from './deduction-config-repository';
import { toCalculatorRules } from './category-types';
import type { DeductionRule } from './types';

async function loadDeductionRulesOrDefaults(
  userId: string,
): Promise<Record<string, DeductionRule> | undefined> {
  try {
    return toCalculatorRules(await getDeductionConfig(userId));
  } catch (error) {
    console.warn('[vat-service] failed to load deduction config, using defaults:', error);
    return undefined;
  }
}

export async function getVatConfiguration(userId: string): Promise<VATConfiguration | null> {
  const settings = (await getSettingsFirebase(userId)) as Record<string, unknown> | null;
  if (!settings) return null;

  return {
    businessType: (settings.businessType as VATConfiguration['businessType']) || 'osek_morsheh',
    reportingPeriod: (settings.reportingPeriod as ReportingPeriod) || 'bimonthly',
    annualTurnover: Number(settings.annualTurnover || 0),
    taxId: String(settings.taxId || ''),
    businessName: String(settings.businessName || ''),
    vatRate: Number(settings.defaultVatRate ?? 0.18),
    driveFolderId: settings.driveFolderId ? String(settings.driveFolderId) : undefined,
    spreadsheetId: settings.spreadsheetId ? String(settings.spreadsheetId) : undefined,
  };
}

function resolveAmounts(
  amount: number,
  vat: number,
  totalAmount: number,
  currency: string | null | undefined,
) {
  const isConsistent = totalAmount > 0 && Math.abs(amount + vat - totalAmount) <= 0.1;
  if (isConsistent) {
    return { amount, vat, totalAmount };
  }
  const norm = normalizeIsraeliVatLine({ amount, vat, totalAmount, currency });
  return { amount: norm.amount, vat: norm.vat, totalAmount: norm.totalAmount };
}

function toDateVal(d: unknown): Date {
  if (d instanceof Date) return d;
  return new Date(String(d));
}

function invoiceToVatTransaction(invoice: Record<string, unknown>): VATTransaction {
  const { amount, vat, totalAmount } = resolveAmounts(
    Number(invoice.amount || 0),
    Number(invoice.vat || 0),
    Number(invoice.totalAmount || 0),
    invoice.currency as string | null,
  );
  return {
    id: String(invoice.id),
    date: toDateVal(invoice.date),
    amount,
    vat,
    totalAmount,
    type: 'standard',
    category: (invoice.category as string) || undefined,
    description: String(invoice.senderName || ''),
    invoiceNumber: invoice.gmailMessageId ? String(invoice.gmailMessageId) : undefined,
    taxId: undefined,
    isDeductible: false,
    withholdingTax:
      invoice.withholdingTax != null && invoice.withholdingTax !== ''
        ? Number(invoice.withholdingTax)
        : undefined,
  };
}

function expenseToVatTransaction(expense: Record<string, unknown>): VATTransaction {
  const { amount, vat, totalAmount } = resolveAmounts(
    Number(expense.amount || 0),
    Number(expense.vat || 0),
    Number(expense.totalAmount || 0),
    expense.currency as string | null,
  );
  const assessment = coerceStoredExpenseVatAssessment({
    ...expense,
    amount,
    vat,
    totalAmount,
  });
  return {
    id: String(expense.id),
    date: toDateVal(expense.date),
    amount,
    vat,
    totalAmount,
    type: 'standard',
    category: (expense.category as string) || undefined,
    description: String(expense.description || ''),
    invoiceNumber: undefined,
    taxId: undefined,
    isDeductible: assessment.claimEligibility === 'claimable',
    claimEligibility: assessment.claimEligibility,
    deductibleVat: assessment.deductibleVat,
    blockedVat: assessment.blockedVat,
    allocationNumberRequired: assessment.allocationNumberRequired,
    allocationNumberPresent: assessment.allocationNumberPresent,
    reviewReasons: assessment.reviewReasons,
    withholdingTax:
      expense.withholdingTax != null && expense.withholdingTax !== ''
        ? Number(expense.withholdingTax)
        : undefined,
  };
}

export async function getWithholdingTaxTotal(userId: string, period: string): Promise<number> {
  const [invoices, expenses] = await Promise.all([
    getInvoicesFromFirebase(userId, period),
    getExpensesFromFirebase(userId, period),
  ]);
  const fromInv = (invoices as Record<string, unknown>[]).reduce(
    (sum, inv) => sum + (isVatReportEligible(inv, { kind: 'invoice' }) ? Number(inv.withholdingTax || 0) : 0),
    0,
  );
  const fromExp = (expenses as Record<string, unknown>[]).reduce(
    (sum, exp) => sum + (isVatReportEligible(exp, { kind: 'expense' }) ? Number(exp.withholdingTax || 0) : 0),
    0,
  );
  return fromInv + fromExp;
}

export async function getVatTransactions(
  userId: string,
  period: string,
  options?: { taxSessionId?: string },
): Promise<{ sales: VATTransaction[]; purchases: VATTransaction[] }> {
  const [invoices, expenses] = options?.taxSessionId
    ? await Promise.all([
        // Session filter pushed into the indexed Firestore query
        // ([isDeleted, taxSessionId, date]) instead of loading 10k rows.
        listInvoicesFirebase(userId, { period, page: 1, limit: 10000, taxSessionId: options.taxSessionId })
          .then(({ invoices }) => invoices),
        listExpensesFirebase(userId, { period, page: 1, limit: 10000, taxSessionId: options.taxSessionId })
          .then(({ expenses }) => expenses),
      ])
    : await Promise.all([
        getInvoicesFromFirebase(userId, period),
        getExpensesFromFirebase(userId, period),
      ]);

  return {
    sales: (invoices as Record<string, unknown>[])
      .filter((invoice) => isVatReportEligible(invoice, { kind: 'invoice' }))
      .map(invoiceToVatTransaction),
    purchases: (expenses as Record<string, unknown>[])
      .filter((expense) => isVatReportEligible(expense, { kind: 'expense' }))
      .map(expenseToVatTransaction),
  };
}

export async function generateVatReport(
  userId: string,
  period: string,
  adjustments: number = 0,
  options?: { taxSessionId?: string; periodStart?: string; periodEnd?: string },
): Promise<{ report: VATReport; validation: { valid: boolean; errors: string[] }; snapshotId: string }> {
  const { sales, purchases } = await getVatTransactions(userId, period, options);
  const validation = validateTransactions([...sales, ...purchases]);
  const deductionRules = await loadDeductionRulesOrDefaults(userId);
  const report = prepareVatReport(period, sales, purchases, adjustments, deductionRules);
  const claimReadyInputVat = purchases.reduce(
    (sum, purchase) => sum + Number(purchase.deductibleVat ?? 0),
    0,
  );
  report.inputVatClaimed = Math.round(claimReadyInputVat * 100) / 100;
  report.netVat = Math.round((report.outputVat - report.inputVatClaimed + adjustments) * 100) / 100;
  report.amountDue = report.netVat;

  // Persist an immutable snapshot of the documents included in this report
  const { saveVatReportSnapshot } = await import('./snapshot-service');
  const snapshotId = await saveVatReportSnapshot({
    userId,
    taxSessionId: options?.taxSessionId ?? null,
    period,
    periodStart: options?.periodStart ?? period,
    periodEnd: options?.periodEnd ?? period,
    includedInvoiceIds: sales.map(s => String(s.id)),
    includedExpenseIds: purchases.map(p => String(p.id)),
    outputVat: report.outputVat,
    inputVat: report.inputVatClaimed,
    netVat: report.netVat,
    totalIncome: sales.reduce((sum, s) => sum + s.totalAmount, 0),
    totalExpenses: purchases.reduce((sum, p) => sum + p.totalAmount, 0),
  });

  return { report, validation, snapshotId };
}

export async function getVatSummary(
  userId: string,
  periodOverride?: string | null,
  options?: { taxSessionId?: string },
): Promise<VATSummary> {
  const config = await getVatConfiguration(userId);
  const reportingPeriod: ReportingPeriod = config?.reportingPeriod || 'bimonthly';

  const now = new Date();
  const trimmed = periodOverride?.trim();
  const period = (() => {
    if (trimmed) {
      if (reportingPeriod === 'bimonthly' && /^\d{4}-\d{2}$/.test(trimmed)) {
        const [year, month] = trimmed.split('-').map(Number);
        return getBimonthlyPeriod(new Date(year, month - 1, 1));
      }
      return trimmed;
    }

    return reportingPeriod === 'monthly'
      ? `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
      : getBimonthlyPeriod(now);
  })();

  const { sales, purchases } = await getVatTransactions(userId, period, options);

  const totalIncome = sales.reduce((sum, s) => sum + s.totalAmount, 0);
  const totalExpenses = purchases.reduce((sum, p) => sum + p.totalAmount, 0);
  const outputVat = sales.reduce((sum, s) => sum + s.vat, 0);
  const inputVat = purchases.reduce((sum, p) => sum + Number(p.deductibleVat ?? 0), 0);
  const readiness = summarizeExpenseVatReadiness(
    purchases.map((purchase) => ({
      id: purchase.id,
      description: purchase.description,
      vatMeta: {
        claimEligibility: purchase.claimEligibility,
        deductibilityRatio: purchase.vat ? Number(purchase.deductibleVat ?? 0) / purchase.vat : 0,
        deductibleVat: purchase.deductibleVat ?? 0,
        blockedVat: purchase.blockedVat ?? 0,
        allocationNumberRequired: purchase.allocationNumberRequired ?? false,
        allocationNumberPresent: purchase.allocationNumberPresent ?? false,
        reviewReasons: purchase.reviewReasons ?? [],
        isRecognizedTaxInvoice: true,
        deductionRule:
          VAT_DEDUCTION_RULES[purchase.category || 'other']?.notes ?? VAT_DEDUCTION_RULES.other.notes,
        splitAllocations: [],
      },
    })),
  );

  const withholdingTax =
    sales.reduce((sum, sale) => sum + Number(sale.withholdingTax || 0), 0) +
    purchases.reduce((sum, purchase) => sum + Number(purchase.withholdingTax || 0), 0);

  const deadline = calculateDeadline(period);
  const isDue = now >= deadline;

  return {
    period,
    totalIncome,
    totalExpenses,
    outputVat,
    inputVat,
    netVat: outputVat - inputVat,
    withholdingTax,
    nextDeadline: deadline,
    reportingPeriod,
    isDue,
    blockedInputVat: readiness.blockedInputVat,
    blockedExpenseCount: readiness.blockedExpenseCount,
    claimReadyInputVat: readiness.claimReadyInputVat,
  };
}

export async function getPendingVatPeriods(
  userId: string,
  reportingPeriod: ReportingPeriod = 'bimonthly',
): Promise<string[]> {
  const now = new Date();
  const periods: string[] = [];

  let startDate: Date | null = null;
  try {
    startDate = await findOldestInvoiceDate(userId);
  } catch {
    startDate = null;
  }
  if (!startDate) return [];

  let currentDate = new Date(startDate.getFullYear(), startDate.getMonth(), 1);

  while (currentDate <= now) {
    if (reportingPeriod === 'monthly') {
      const period = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}`;
      periods.push(period);
      currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1);
    } else {
      const period = getBimonthlyPeriod(currentDate);
      if (!periods.includes(period)) {
        periods.push(period);
      }
      currentDate = new Date(currentDate.getFullYear(), currentDate.getMonth() + 2, 1);
    }
  }

  return periods;
}
