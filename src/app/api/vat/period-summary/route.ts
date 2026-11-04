import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { listDocuments } from '@/lib/documents/document-repository';
import type { DocumentRecord } from '@/lib/documents/document-record';

/**
 * GET /api/vat/period-summary?period=YYYY-MM
 *
 * Authoritative server-side VAT period summary. Uses the `documents` Firestore
 * collection (approved docs only). Called by iOS TaxSessionStore before export.
 */
export const GET = withTaxContextEnvelope(async (taxContext, req) => {
  const url = new URL(req.url);
  const period = url.searchParams.get('period') ?? currentPeriod();

  const docs = await listDocuments(taxContext.userId, period);
  const approved = docs.filter((d) => d.status === 'approved');

  const income = approved.filter((d) => d.documentType === 'income_invoice');
  const expenses = approved.filter((d) => d.documentType === 'expense_invoice');
  const payments = approved.filter((d) => d.documentType === 'payment_report');

  const incomeTotal = sum(income, 'total');
  const expenseTotal = sum(expenses, 'total');
  const outputVat = sum(income, 'vatAmount');
  const inputVat = expenses.reduce((acc, doc) => {
    const vat = doc.vatAmount ?? 0;
    const ratio = deductionRatio(doc.documentType);
    return acc + vat * ratio;
  }, 0);
  const withholdingTax = sum(payments, 'withholdingTaxAmount');

  return {
    period,
    income_total: round2(incomeTotal),
    expense_total: round2(expenseTotal),
    output_vat: round2(outputVat),
    input_vat: round2(inputVat),
    net_vat: round2(outputVat - inputVat),
    withholding_tax: round2(withholdingTax),
    document_count: approved.length,
    needs_review_count: docs.filter((d) => d.status === 'needs_review').length,
    pending_count: docs.filter((d) => d.status === 'imported').length,
  };
});

// MARK: - Helpers

function sum(docs: DocumentRecord[], field: keyof DocumentRecord): number {
  return docs.reduce((acc, d) => acc + ((d[field] as number | undefined) ?? 0), 0);
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Israeli VAT deduction ratios:
 *  - Vehicles: 2/3
 *  - Entertainment / meals: 0
 *  - Everything else: 1 (full)
 */
function deductionRatio(category?: string): number {
  switch (category?.toLowerCase()) {
    case 'vehicle':
    case 'car':
      return 2 / 3;
    case 'entertainment':
    case 'hospitality':
    case 'meals':
    case 'food':
      return 0;
    default:
      return 1;
  }
}

function currentPeriod(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}
