import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { performReviewAction } from '@/lib/review-queue/review-actions';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { getInvoiceFirebase, getExpenseFirebase } from '@/lib/firebase/app-data';
import { onDocumentChange } from '@/lib/documents/document-change-handler';
import { revalidatePath } from 'next/cache';
import { evidenceConflictsForRecord } from '@/lib/documents/related-files';

const BodySchema = z.object({
  action: z.string().min(1),
  counterpartyName: z.string().optional().nullable(),
  senderName: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  amount: z.number().optional().nullable(),
  vat: z.number().optional().nullable(),
  totalAmount: z.number().optional().nullable(),
  invoiceNumber: z.string().optional().nullable(),
  taxId: z.string().optional().nullable(),
  senderTaxId: z.string().optional().nullable(),
  supplierTaxId: z.string().optional().nullable(),
  recipientTaxId: z.string().optional().nullable(),
  issuerTaxId: z.string().optional().nullable(),
  date: z.string().optional().nullable(),
  currency: z.string().optional().nullable(),
  documentType: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  withholdingTax: z.number().optional().nullable(),
  allocationNumber: z.string().optional().nullable(),
  kind: z.enum(['invoice', 'expense']).optional().nullable(),
  correctionReason: z.string().optional().nullable(),
  exclusionReason: z.enum(['personal', 'duplicate', 'not_tax_relevant', 'wrong_business', 'other']).optional().nullable(),
  exclusionNote: z.string().max(500).optional().nullable(),
});

/**
 * Resolves a raw Firestore document ID to "kind:id" format expected by performReviewAction.
 * Mobile clients send the bare Firestore ID; the review action layer needs the kind prefix.
 * Priority: body.kind → Firestore lookup → fallback to invoice
 */
async function resolveItemId(
  userId: string,
  documentId: string,
  bodyKind?: 'invoice' | 'expense' | null,
): Promise<{ itemId: string; kind: 'invoice' | 'expense'; date?: string }> {
  // Already has kind prefix — pass through unchanged (web clients, legacy mobile)
  if (documentId.includes(':')) {
    const colonIdx = documentId.indexOf(':');
    const kind = documentId.slice(0, colonIdx) as 'invoice' | 'expense';
    return { itemId: documentId, kind };
  }

  // Kind provided in body — no lookup needed
  if (bodyKind === 'invoice' || bodyKind === 'expense') {
    return { itemId: `${bodyKind}:${documentId}`, kind: bodyKind };
  }

  // Resolve by looking up both collections — invoice first (more common)
  const [invoice, expense] = await Promise.all([
    getInvoiceFirebase(userId, documentId).catch(() => null),
    getExpenseFirebase(userId, documentId).catch(() => null),
  ]);

  if (invoice) {
    const date = invoice.date ? String(invoice.date) : undefined;
    return { itemId: `invoice:${documentId}`, kind: 'invoice', date };
  }
  if (expense) {
    const date = expense.date ? String(expense.date) : undefined;
    return { itemId: `expense:${documentId}`, kind: 'expense', date };
  }

  // Document not found in either collection — let performReviewAction handle the 404
  return { itemId: `invoice:${documentId}`, kind: 'invoice' };
}

export const POST = withMobileApiAuth(async (req, user, ctx) => {
  try {
    const params = await ctx?.params;
    const rawDocumentId = typeof params?.documentId === 'string' ? params.documentId : '';
    const documentId = decodeURIComponent(rawDocumentId);
    if (!documentId) {
      return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
    }

    const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return errorResponse('INVALID_REQUEST', 'Invalid document action payload', parsed.error.flatten(), 422);
    }

    const { itemId, kind, date: resolvedDate } = await resolveItemId(user.id, documentId, parsed.data.kind);

    if (parsed.data.action === 'approve') {
      const id = itemId.slice(itemId.indexOf(':') + 1);
      const current = kind === 'invoice'
        ? await getInvoiceFirebase(user.id, id)
        : await getExpenseFirebase(user.id, id);
      const conflicts = current ? evidenceConflictsForRecord(current as Record<string, unknown>) : [];
      if (conflicts.length > 0) {
        return errorResponse('CONFLICTING_EVIDENCE', 'Resolve conflicting file evidence before approval', { fields: conflicts }, 409);
      }
    }

    if (parsed.data.action === 'exclude_from_accounting' || parsed.data.action === 'restore_to_review') {
      const reason = parsed.data.exclusionReason;
      if (parsed.data.action === 'exclude_from_accounting') {
        if (!reason || (reason === 'other' && !parsed.data.exclusionNote?.trim())) {
          return errorResponse('VALIDATION_FAILED', 'Exclusion reason is required', undefined, 422);
        }
      }
      const id = itemId.slice(itemId.indexOf(':') + 1);
      const current = kind === 'invoice'
        ? await getInvoiceFirebase(user.id, id)
        : await getExpenseFirebase(user.id, id);
      const priorAuditEvents = Array.isArray((current as Record<string, unknown> | null)?.auditEvents)
        ? (current as Record<string, unknown>).auditEvents as unknown[]
        : [];
      const update = parsed.data.action === 'exclude_from_accounting'
        ? {
            notTaxRelevant: true,
            businessRelevance: 'excluded',
            exclusionReason: reason,
            exclusionNote: parsed.data.exclusionNote?.trim() || null,
            excludedAt: new Date(),
            needsReview: false,
            auditEvents: [...priorAuditEvents, {
              type: 'excluded_from_accounting',
              source: 'user',
              timestamp: new Date().toISOString(),
              reason,
            }],
          }
        : {
            notTaxRelevant: false,
            businessRelevance: null,
            exclusionReason: null,
            exclusionNote: null,
            excludedAt: null,
            needsReview: true,
            reviewReasons: ['restored_to_review'],
            auditEvents: [...priorAuditEvents, {
              type: 'restored_to_review',
              source: 'user',
              timestamp: new Date().toISOString(),
            }],
          };
      const updated = kind === 'invoice'
        ? await import('@/lib/firebase/app-data').then((module) => module.updateInvoiceFirebase(user.id, id, update))
        : await import('@/lib/firebase/app-data').then((module) => module.updateExpenseFirebase(user.id, id, update));
      if (!updated) return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);
      const docDate = parsed.data.date || resolvedDate;
      if (docDate) {
        void onDocumentChange({ type: 'updated', kind, userId: user.id, entityId: id, date: docDate });
      }
      revalidatePath('/dashboard');
      return successResponse({ ok: true, action: parsed.data.action });
    }

    const response = await performReviewAction({
      userId: user.id,
      itemId,
      body: parsed.data,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      return errorResponse(
        'DOCUMENT_ACTION_FAILED',
        typeof body?.error === 'string' ? body.error : 'Document action failed',
        body,
        response.status,
      );
    }

    // Trigger VAT chain for mutations that change financial totals
    const action = parsed.data.action;
    const isFinancialMutation = ['delete', 'reject', 'soft_delete', 'mark_not_tax_relevant',
      'approve', 'update_fields'].includes(action);
    if (isFinancialMutation) {
      const docDate = parsed.data.date || resolvedDate;
      if (docDate) {
        const changeType = ['delete', 'reject', 'soft_delete', 'mark_not_tax_relevant'].includes(action)
          ? 'soft_deleted' as const
          : action === 'created'
            ? 'created' as const
            : 'updated' as const;
        void onDocumentChange({ type: changeType, kind, userId: user.id, entityId: documentId, date: docDate });
      }
      revalidatePath('/dashboard');
    }

    return successResponse(body);
  } catch (error) {
    const clientError = toClientErrorPayload(error, 'Document action failed');
    if (clientError.status >= 500) {
      logInternalError('POST /api/mobile/documents/[documentId]/action', error);
    }
    return errorResponse(
      clientError.status === 400 ? 'VALIDATION_FAILED' : 'INTERNAL_ERROR',
      clientError.message,
      undefined,
      clientError.status,
    );
  }
});

// DELETE /api/mobile/documents/[documentId]/action — soft-delete a document
export const DELETE = withMobileApiAuth(async (req, user, ctx) => {
  try {
    const params = await ctx?.params;
    const rawDocumentId = typeof params?.documentId === 'string' ? params.documentId : '';
    const documentId = decodeURIComponent(rawDocumentId);
    if (!documentId) {
      return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
    }

    const { itemId, kind, date: resolvedDate } = await resolveItemId(user.id, documentId);

    const response = await performReviewAction({
      userId: user.id,
      itemId,
      body: { action: 'delete' },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      return errorResponse('DELETE_FAILED', typeof body?.error === 'string' ? body.error : 'Delete failed', body, response.status);
    }

    // Trigger VAT chain and cache invalidation
    if (resolvedDate) {
      void onDocumentChange({ type: 'soft_deleted', kind, userId: user.id, entityId: documentId, date: resolvedDate });
    }
    revalidatePath('/dashboard');

    return successResponse({ deleted: true, documentId });
  } catch (error) {
    const clientError = toClientErrorPayload(error, 'Document delete failed');
    if (clientError.status >= 500) {
      logInternalError('DELETE /api/mobile/documents/[documentId]/action', error);
    }
    return errorResponse('INTERNAL_ERROR', clientError.message, undefined, clientError.status);
  }
});
