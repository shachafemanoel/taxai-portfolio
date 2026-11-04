/**
 * POST /api/documents/category-review/bulk
 * Body: { changes: [{ document_id, to_category }] } (max 100)
 *
 * Applies all valid changes; per-item failures are reported without aborting
 * the batch. Responses use the unified ApiEnvelope.
 */

import { z } from 'zod';
import { withTaxContextEnvelope } from '@/lib/gateway/tax-context';
import { KNOWN_DEDUCTION_CATEGORIES, type CategoryHistoryEntry } from '@/lib/vat/category-types';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';
import { updateInvoiceCategoryFirebase } from '@/lib/firebase/invoice-repository';
import { updateExpenseCategoryFirebase } from '@/lib/firebase/expense-repository';

const bodySchema = z
  .object({
    changes: z
      .array(
        z
          .object({
            document_id: z.string().min(1),
            to_category: z
              .string()
              .refine((c) => KNOWN_DEDUCTION_CATEGORIES.includes(c), {
                message: 'Unknown category',
              }),
            reason: z.string().max(500).nullish(),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export const POST = withTaxContextEnvelope(async (context, req) => {
  const { changes } = bodySchema.parse(await req.json());

  const results: Array<{ document_id: string; ok: boolean; error: string | null }> = [];

  for (const change of changes) {
    try {
      const invoice = (await getInvoiceFirebase(context.userId, change.document_id)) as
        | Record<string, unknown>
        | null;
      const expense = invoice
        ? null
        : ((await getExpenseFirebase(context.userId, change.document_id)) as
            | Record<string, unknown>
            | null);

      if (!invoice && !expense) {
        results.push({ document_id: change.document_id, ok: false, error: 'not_found' });
        continue;
      }

      const record = (invoice ?? expense)!;
      const entry: CategoryHistoryEntry = {
        from_category: String(record.category ?? ''),
        to_category: change.to_category,
        changed_by: 'user',
        changed_at: new Date().toISOString(),
        reason: change.reason ?? null,
      };

      if (invoice) {
        await updateInvoiceCategoryFirebase(
          context.userId, change.document_id, change.to_category, entry,
        );
      } else {
        await updateExpenseCategoryFirebase(
          context.userId, change.document_id, change.to_category, entry,
        );
      }
      results.push({ document_id: change.document_id, ok: true, error: null });
    } catch (error) {
      results.push({
        document_id: change.document_id,
        ok: false,
        error: error instanceof Error ? error.message : 'update_failed',
      });
    }
  }

  return {
    results,
    applied: results.filter((r) => r.ok).length,
    failed: results.filter((r) => !r.ok).length,
  };
});
