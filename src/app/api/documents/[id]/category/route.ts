/**
 * PATCH /api/documents/[id]/category — recategorize an invoice or expense
 * with an audit-trail entry. Body: { to_category, reason? }.
 *
 * Responses use the unified ApiEnvelope.
 */

import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { httpError } from '@/lib/api/respond';
import { KNOWN_DEDUCTION_CATEGORIES, type CategoryHistoryEntry } from '@/lib/vat/category-types';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';
import { updateInvoiceCategoryFirebase } from '@/lib/firebase/invoice-repository';
import { updateExpenseCategoryFirebase } from '@/lib/firebase/expense-repository';

const bodySchema = z
  .object({
    to_category: z
      .string()
      .refine((c) => KNOWN_DEDUCTION_CATEGORIES.includes(c), { message: 'Unknown category' }),
    reason: z.string().max(500).nullish(),
  })
  .strict();

export const PATCH = withTaxContextEnvelope(async (context, req, routeContext) => {
  const { id } = await routeContext!.params;
  const { to_category, reason } = bodySchema.parse(await req.json());

  // Resolve whether the id is an invoice or an expense.
  const invoice = (await getInvoiceFirebase(context.userId, id)) as Record<string, unknown> | null;
  const expense = invoice
    ? null
    : ((await getExpenseFirebase(context.userId, id)) as Record<string, unknown> | null);

  if (!invoice && !expense) {
    throw httpError('not_found', 'Document not found', 404);
  }

  const record = (invoice ?? expense)!;
  const entry: CategoryHistoryEntry = {
    from_category: String(record.category ?? ''),
    to_category,
    changed_by: 'user',
    changed_at: new Date().toISOString(),
    reason: reason ?? null,
  };

  const updated = invoice
    ? await updateInvoiceCategoryFirebase(context.userId, id, to_category, entry)
    : await updateExpenseCategoryFirebase(context.userId, id, to_category, entry);

  const history = ((updated as Record<string, unknown> | null)?.category_history ??
    []) as CategoryHistoryEntry[];

  return {
    document_id: id,
    doc_type: invoice ? 'invoice' : 'expense',
    category: to_category,
    category_history: history,
  };
});
