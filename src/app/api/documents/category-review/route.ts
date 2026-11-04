/**
 * GET  /api/documents/category-review?period=2026-01/2026-02
 *      — all VAT-eligible documents in the period with their categories,
 *        for review before approving the VAT report.
 * POST /api/documents/category-review/bulk is in ./bulk/route.ts.
 *
 * Responses use the unified ApiEnvelope.
 */

import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { getInvoicesFromFirebase, getExpensesFromFirebase } from '@/lib/firebase/app-data';
import { isVatReportEligible } from '@/lib/vat/report-eligibility';
import type { CategoryHistoryEntry } from '@/lib/vat/category-types';

interface CategoryReviewItem {
  document_id: string;
  doc_type: 'invoice' | 'expense';
  vendor: string;
  date: string;
  amount: number;
  vat: number;
  category: string | null;
  category_history_count: number;
}

function toItem(
  docType: 'invoice' | 'expense',
  record: Record<string, unknown>,
): CategoryReviewItem {
  const history = Array.isArray(record.category_history)
    ? (record.category_history as CategoryHistoryEntry[])
    : [];
  return {
    document_id: String(record.id ?? ''),
    doc_type: docType,
    vendor: String(
      (docType === 'invoice' ? record.senderName : record.description) ?? '',
    ),
    date: String(record.date ?? ''),
    amount: Number(record.totalAmount ?? 0),
    vat: Number(record.vat ?? 0),
    category: (record.category as string | null) ?? null,
    category_history_count: history.length,
  };
}

export const GET = withTaxContextEnvelope(async (context, req) => {
  const url = new URL(req.url);
  const period = url.searchParams.get('period');
  if (!period) {
    throw httpError('validation_error', 'period query parameter is required', 400);
  }

  const [invoices, expenses] = await Promise.all([
    getInvoicesFromFirebase(context.userId, period),
    getExpensesFromFirebase(context.userId, period),
  ]);

  const items = [
    ...(invoices as Record<string, unknown>[])
      .filter((inv) => isVatReportEligible(inv, { kind: 'invoice' }))
      .map((inv) => toItem('invoice', inv)),
    ...(expenses as Record<string, unknown>[])
      .filter((exp) => isVatReportEligible(exp, { kind: 'expense' }))
      .map((exp) => toItem('expense', exp)),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return { items, total: items.length };
});
