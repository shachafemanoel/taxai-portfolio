import { isVatReportEligible } from '@/lib/vat/report-eligibility';

const VALID_AI_STATUSES = new Set(['PROCESSED', 'REGEX_PARSED']);
const INVALID_SCAN_STATUSES = new Set(['rejected', 'failed', 'transient_failure']);

export type FinancialDocument = {
  id: string;
  kind: 'invoice' | 'expense';
  amount: number;
  vat: number;
  totalAmount: number;
  createdAt: Date;
  date: Date;
  aiStatus?: string | null;
  currency?: string | null;
  taxSessionId?: string | null;
  invoiceNumber?: string | null;
  deletedAt?: Date | null;
  isDeleted?: boolean;
  needsReview?: boolean;
  businessRelevance?: string | null;
  validationResult?: unknown;
  reviewReasons?: string[];
  scanStatus?: string | null;
  duplicateWarning?: boolean;
};

function asNumber(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function isDocumentIncluded(document: FinancialDocument) {
  if (!isVatReportEligible(document as unknown as Record<string, unknown>, { kind: document.kind })) return false;
  if (document.deletedAt) return false;
  if (document.duplicateWarning) return false;
  if (document.scanStatus && INVALID_SCAN_STATUSES.has(document.scanStatus)) return false;

  if (document.aiStatus == null) {
    return true;
  }

  return VALID_AI_STATUSES.has(document.aiStatus);
}

export function calculateSessionTotals(documents: FinancialDocument[]) {
  const validDocs = documents.filter(isDocumentIncluded);
  const incomeDocs = validDocs.filter((d) => d.kind === 'invoice');
  const expenseDocs = validDocs.filter((d) => d.kind === 'expense');

  const income = incomeDocs.reduce((sum, doc) => sum + asNumber(doc.totalAmount), 0);
  const expenses = expenseDocs.reduce((sum, doc) => sum + asNumber(doc.totalAmount), 0);
  const estimatedVatOut = incomeDocs.reduce((sum, doc) => sum + asNumber(doc.vat), 0);
  const estimatedVatIn = expenseDocs.reduce((sum, doc) => sum + asNumber(doc.vat), 0);
  const deductibleExpenses = expenses;

  return {
    income,
    expenses,
    deductibleExpenses,
    estimatedVatIn,
    estimatedVatOut,
    estimatedBalance: estimatedVatOut - estimatedVatIn,
    documentCount: validDocs.length,
  };
}

export function buildReportCsv(report: {
  periodStart: string;
  periodEnd: string;
  currency: string;
  totals: {
    income: number;
    expenses: number;
    deductibleExpenses: number;
    estimatedVatIn: number;
    estimatedVatOut: number;
    estimatedBalance: number;
  };
}) {
  const rows = [
    ['metric', 'value', 'currency'],
    ['periodStart', report.periodStart, report.currency],
    ['periodEnd', report.periodEnd, report.currency],
    ['income', report.totals.income.toFixed(2), report.currency],
    ['expenses', report.totals.expenses.toFixed(2), report.currency],
    ['deductibleExpenses', report.totals.deductibleExpenses.toFixed(2), report.currency],
    ['estimatedVatIn', report.totals.estimatedVatIn.toFixed(2), report.currency],
    ['estimatedVatOut', report.totals.estimatedVatOut.toFixed(2), report.currency],
    ['estimatedBalance', report.totals.estimatedBalance.toFixed(2), report.currency],
  ];

  return rows.map((row) => row.join(',')).join('\n');
}
