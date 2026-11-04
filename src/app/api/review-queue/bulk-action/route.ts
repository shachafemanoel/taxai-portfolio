import { NextResponse } from 'next/server';
import {
  getInvoiceFirebase,
  getExpenseFirebase,
  updateInvoiceFirebase,
  updateExpenseFirebase,
} from '@/lib/firebase/app-data';
import { updateScanJobFields } from '@/lib/firebase/firestore-repository';
import { z } from 'zod';
import { withTaxContext } from '@/lib/gateway/tax-context';
import { toErrorResponse } from '@/lib/api/route-errors';
import { canApproveRawRecord } from '@/lib/invoice-processing/document-capabilities';

const bulkActionSchema = z.object({
  items: z.array(z.string()).optional(),
  itemIds: z.array(z.string()).optional(),
  action: z.enum(['approve', 'reject']),
}).superRefine((value, ctx) => {
  const items = value.items || value.itemIds;
  if (!items || items.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'items must be a non-empty array',
      path: ['items'],
    });
  }
  if (items && items.length > 100) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Maximum 100 items per request',
      path: ['items'],
    });
  }
});

function parseItemId(itemId: string) {
  const colonIdx = itemId.indexOf(':');
  if (colonIdx === -1) return null;
  const kind = itemId.slice(0, colonIdx);
  const entityId = itemId.slice(colonIdx + 1);
  if (!kind || !entityId) return null;
  return { kind, entityId };
}

export const POST = withTaxContext(async (taxContext, req) => {
  try {
    const body = await req.json();
    const parsedBody = bulkActionSchema.parse(body);
    const items = parsedBody.items || parsedBody.itemIds || [];
    const action = parsedBody.action;

    let success = 0;
    let failed = 0;
    let skipped = 0;

    for (const raw of items) {
      const itemId = typeof raw === 'string' ? raw : '';
      const parsed = parseItemId(itemId);
      if (!parsed) { failed++; continue; }

      try {
        if (parsed.kind === 'invoice') {
          if (action === 'approve') {
            const current = await getInvoiceFirebase(taxContext.userId, parsed.entityId);
            if (!current) { failed++; continue; }
            const { ready } = canApproveRawRecord(current as Record<string, unknown>, 'invoice');
            if (!ready) { skipped++; continue; }
            await updateInvoiceFirebase(taxContext.userId, parsed.entityId, {
              aiStatus: 'PROCESSED',
              needsReview: false,
              updatedAt: new Date(),
            });
          } else {
            await updateInvoiceFirebase(taxContext.userId, parsed.entityId, { aiStatus: 'FLAGGED' });
          }
          success++;
        } else if (parsed.kind === 'expense') {
          if (action === 'approve') {
            const current = await getExpenseFirebase(taxContext.userId, parsed.entityId);
            if (!current) { failed++; continue; }
            const { ready } = canApproveRawRecord(current as Record<string, unknown>, 'expense');
            if (!ready) { skipped++; continue; }
            await updateExpenseFirebase(taxContext.userId, parsed.entityId, {
              aiStatus: 'PROCESSED',
              needsReview: false,
              updatedAt: new Date(),
            });
          } else {
            await updateExpenseFirebase(taxContext.userId, parsed.entityId, { aiStatus: 'FLAGGED' });
          }
          success++;
        } else if (parsed.kind === 'scanJob') {
          await updateScanJobFields(taxContext.userId, parsed.entityId, {
            status: action === 'approve' ? 'persisted' : 'rejected',
            completedAt: new Date(),
          });
          success++;
        } else {
          failed++;
        }
      } catch {
        failed++;
      }
    }

    return NextResponse.json({ success, failed, skipped });
  } catch (error) {
    return toErrorResponse(error, 'Failed to process bulk action');
  }
});
