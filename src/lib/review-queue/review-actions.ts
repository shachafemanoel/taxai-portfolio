import { NextResponse } from 'next/server';
import {
  getExpenseFirebase,
  getInvoiceFirebase,
  softDeleteExpenseFirebase,
  softDeleteInvoiceFirebase,
  updateExpenseFirebase,
  updateInvoiceFirebase,
} from '@/lib/firebase/app-data';
import { canApproveRawRecord } from '@/lib/invoice-processing/document-capabilities';
import { updateScanJobFields } from '@/lib/firebase/firestore-repository';
import { revokeReportShare } from '@/lib/firebase/report-shares';
import { deleteFromFirebaseStorage } from '@/lib/firebase/storage';
import { reclassifyUserRecord } from '@/lib/records/reclassify';
import { findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import {
  createRecordSnapshotFromInvoiceRecord,
  createRecordSnapshotFromExpenseRecord,
  reviewPatchToRecordUpdatePayload,
  validateReviewRecord,
} from '@/lib/review-queue/validation';
import { performReviewRescan } from '@/lib/review-queue/review-rescan';
import { isDestructiveScanJobAction } from '@/lib/review-queue/review-action-types';
import { onDocumentChange } from '@/lib/documents/document-change-handler';

export interface ReviewActionBody {
  action?: string | null;
  counterpartyName?: string | null;
  senderName?: string | null;
  description?: string | null;
  amount?: number | null;
  vat?: number | null;
  totalAmount?: number | null;
  invoiceNumber?: string | null;
  taxId?: string | null;
  senderTaxId?: string | null;
  supplierTaxId?: string | null;
  recipientTaxId?: string | null;
  issuerTaxId?: string | null;
  date?: string | null;
  currency?: string | null;
  documentType?: string | null;
  category?: string | null;
  branch?: string | null;
  address?: string | null;
  paymentMethod?: string | null;
  cardLastFour?: string | null;
  installments?: number | null;
  withholdingTax?: number | null;
  allocationNumber?: string | null;
  kind?: 'invoice' | 'expense' | null;
  // reason is required for update_fields corrections
  correctionReason?: string | null;
}

function buildCorrectionMeta(
  oldData: Record<string, unknown>,
  newFields: Record<string, unknown>,
  reason: string,
) {
  const corrections: Array<{ field: string; oldValue: unknown; newValue: unknown; reason: string; source: 'user' }> = [];
  for (const [field, newValue] of Object.entries(newFields)) {
    const oldValue = oldData[field];
    if (newValue !== undefined && newValue !== oldValue) {
      corrections.push({ field, oldValue: oldValue ?? null, newValue, reason, source: 'user' });
    }
  }
  return {
    source: 'user',
    timestamp: new Date().toISOString(),
    corrections,
  };
}

function parseItemId(itemId: string) {
  const [kind, entityId] = itemId.split(':');
  if (!kind || !entityId) return null;
  return { kind, entityId };
}

export function parseReviewItemId(itemId: string) {
  return parseItemId(itemId);
}

export async function performReviewAction(input: {
  userId: string;
  itemId: string;
  body: ReviewActionBody;
}) {
  const parsed = parseItemId(input.itemId);
  if (!parsed) {
    return NextResponse.json({ error: 'Invalid item id' }, { status: 400 });
  }

  const action = String(input.body.action || '');

  if (parsed.kind === 'reportShare') {
    if (action !== 'revoke') {
      return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
    }
    const revoked = await revokeReportShare(parsed.entityId);
    return NextResponse.json({ success: revoked });
  }

  if (parsed.kind === 'scanJob' && (action === 're_run_extraction' || action === 're_run_extraction_agent')) {
    const result = await performReviewRescan({
      userId: input.userId,
      itemId: input.itemId,
      mode: action === 're_run_extraction_agent' ? 'agent' : 'legacy',
    });
    return result;
  }

  if (parsed.kind === 'scanJob') {
    if (isDestructiveScanJobAction(action)) {
      const now = new Date();
      const ok = await updateScanJobFields(input.userId, parsed.entityId, {
        status: 'rejected',
        notTaxRelevant: true,
        isDeleted: true,
        needsReview: false,
        deletedAt: now,
        completedAt: now,
      });
      return NextResponse.json({ success: ok });
    }

    const ok = await updateScanJobFields(input.userId, parsed.entityId, {
      status: 'persisted',
      completedAt: new Date(),
    });
    return NextResponse.json({ success: ok });
  }

  if (action === 'delete') {
    if (parsed.kind === 'invoice') {
      const [linkedScanJob, invoice] = await Promise.all([
        findLinkedScanJobForRecord(input.userId, 'invoice', parsed.entityId).catch(() => null),
        getInvoiceFirebase(input.userId, parsed.entityId).catch(() => null),
      ]);
      if (linkedScanJob?.storageRef) {
        await deleteFromFirebaseStorage(String(linkedScanJob.storageRef)).catch(() => null);
      }
      const ok = await softDeleteInvoiceFirebase(input.userId, parsed.entityId);
      if (ok && invoice?.date) {
        void onDocumentChange({ type: 'soft_deleted', kind: 'invoice', userId: input.userId, entityId: parsed.entityId, date: String(invoice.date) });
      }
      return NextResponse.json({ success: ok });
    }
    if (parsed.kind === 'expense') {
      const [linkedScanJob, expense] = await Promise.all([
        findLinkedScanJobForRecord(input.userId, 'expense', parsed.entityId).catch(() => null),
        getExpenseFirebase(input.userId, parsed.entityId).catch(() => null),
      ]);
      if (linkedScanJob?.storageRef) {
        await deleteFromFirebaseStorage(String(linkedScanJob.storageRef)).catch(() => null);
      }
      const ok = await softDeleteExpenseFirebase(input.userId, parsed.entityId);
      if (ok && expense?.date) {
        void onDocumentChange({ type: 'soft_deleted', kind: 'expense', userId: input.userId, entityId: parsed.entityId, date: String(expense.date) });
      }
      return NextResponse.json({ success: ok });
    }
  }

  if (action === 'reclassify') {
    const from = parsed.kind === 'invoice' ? 'invoice' : 'expense';
    const result = await reclassifyUserRecord(input.userId, from, parsed.entityId);
    return NextResponse.json({ success: true, result });
  }

  // Re-run extraction (full pipeline rescan) — returns suggested patch for user confirmation, does NOT auto-apply
  if (action === 're_run_extraction') {
    const result = await performReviewRescan({
      userId: input.userId,
      itemId: input.itemId,
    });
    return result;
  }

  // "reject" and "soft_delete" are iOS-friendly aliases for the "delete" action.
  if (action === 'reject' || action === 'soft_delete') {
    if (parsed.kind === 'invoice') {
      const invoice = await getInvoiceFirebase(input.userId, parsed.entityId).catch(() => null);
      const ok = await softDeleteInvoiceFirebase(input.userId, parsed.entityId);
      if (ok && invoice?.date) {
        void onDocumentChange({ type: 'soft_deleted', kind: 'invoice', userId: input.userId, entityId: parsed.entityId, date: String(invoice.date) });
      }
      return NextResponse.json({ success: ok });
    }
    if (parsed.kind === 'expense') {
      const expense = await getExpenseFirebase(input.userId, parsed.entityId).catch(() => null);
      const ok = await softDeleteExpenseFirebase(input.userId, parsed.entityId);
      if (ok && expense?.date) {
        void onDocumentChange({ type: 'soft_deleted', kind: 'expense', userId: input.userId, entityId: parsed.entityId, date: String(expense.date) });
      }
      return NextResponse.json({ success: ok });
    }
  }

  if (action === 'mark_not_tax_relevant') {
    const now = new Date();
    if (parsed.kind === 'invoice') {
      const ok = await updateInvoiceFirebase(input.userId, parsed.entityId, {
        status: 'NOT_TAX_RELEVANT',
        notTaxRelevant: true,
        isDeleted: true,
        needsReview: false,
        aiStatus: 'REJECTED',
        deletedAt: now,
        updatedAt: now,
      });
      return NextResponse.json({ success: Boolean(ok) });
    }
    if (parsed.kind === 'expense') {
      const ok = await updateExpenseFirebase(input.userId, parsed.entityId, {
        status: 'NOT_TAX_RELEVANT',
        notTaxRelevant: true,
        isDeleted: true,
        needsReview: false,
        aiStatus: 'REJECTED',
        deletedAt: now,
        updatedAt: now,
      });
      return NextResponse.json({ success: Boolean(ok) });
    }
  }

  if (parsed.kind === 'invoice') {
    if (action === 'approve') {
      const current = await getInvoiceFirebase(input.userId, parsed.entityId);
      if (!current) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
      const { ready, reasons } = canApproveRawRecord(current as Record<string, unknown>, 'invoice');
      if (!ready) {
        return NextResponse.json({ error: 'Approval blocked', reasons }, { status: 422 });
      }
      const updated = await updateInvoiceFirebase(input.userId, parsed.entityId, {
        aiStatus: 'PROCESSED',
        needsReview: false,
        updatedAt: new Date(),
      });
      if (updated && current?.date) {
        void onDocumentChange({ type: 'updated', kind: 'invoice', userId: input.userId, entityId: parsed.entityId, date: String(current.date) });
      }
      return NextResponse.json({ success: Boolean(updated) });
    }

    if (action === 'mark_duplicate') {
      const now = new Date();
      const updated = await updateInvoiceFirebase(input.userId, parsed.entityId, {
        aiStatus: 'REJECTED',
        needsReview: false,
        isDeleted: true,
        deletedAt: now,
        updatedAt: now,
      });
      return NextResponse.json({ success: Boolean(updated) });
    }

    if (action === 'send_to_manual_review') {
      const updated = await updateInvoiceFirebase(input.userId, parsed.entityId, {
        aiStatus: 'MANUAL_REVIEW',
        needsReview: true,
        updatedAt: new Date(),
      });
      return NextResponse.json({ success: Boolean(updated) });
    }

    if (action === 're_run_validation') {
      const current = await getInvoiceFirebase(input.userId, parsed.entityId);
      if (!current) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
      const snapshot = createRecordSnapshotFromInvoiceRecord(current as Record<string, unknown>);
      const validation = await validateReviewRecord(snapshot);
      const needsReview = validation.verdict !== 'approved';
      const aiStatus = needsReview ? 'FLAGGED' : 'PROCESSED';
      const updated = await updateInvoiceFirebase(input.userId, parsed.entityId, {
        needsReview,
        aiStatus,
        validationNotes: validation.findings.map(f => f.message).join('; ') || null,
        updatedAt: new Date(),
      });
      return NextResponse.json({ success: Boolean(updated), validation, needsReview, aiStatus });
    }

    if (action === 'update_fields') {
      const current = await getInvoiceFirebase(input.userId, parsed.entityId);
      if (!current) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
      const currentData = current as Record<string, unknown>;

      const patchFields = reviewPatchToRecordUpdatePayload('invoice', {
        counterpartyName: input.body.counterpartyName ?? input.body.senderName ?? null,
        amount: input.body.amount,
        vat: input.body.vat,
        totalAmount: input.body.totalAmount,
        invoiceNumber: input.body.invoiceNumber,
        taxId: input.body.taxId ?? input.body.senderTaxId ?? input.body.issuerTaxId,
        date: input.body.date,
        currency: input.body.currency,
        documentType: input.body.documentType,
        category: input.body.category,
        branch: input.body.branch,
        address: input.body.address,
      });

      // Re-run validation after user edits
      const mergedSnapshot = createRecordSnapshotFromInvoiceRecord({ ...currentData, ...patchFields });
      const validation = await validateReviewRecord(mergedSnapshot);
      const needsReview = validation.verdict !== 'approved';
      const aiStatus = needsReview ? 'FLAGGED' : 'PROCESSED';

      const correctionMeta = buildCorrectionMeta(
        currentData,
        patchFields,
        input.body.correctionReason || 'user_edit',
      );

      const changedFields = correctionMeta.corrections.map(c => c.field).join(', ');
      const validationNoteAppend = changedFields ? `; USER_CORRECTION: ${changedFields}` : '';

      const payload = {
        ...patchFields,
        withholdingTax: input.body.withholdingTax,
        allocationNumber: input.body.allocationNumber,
        needsReview,
        aiStatus,
        correctionMeta,
        validationNotes: String(currentData.validationNotes || '') + validationNoteAppend,
        updatedAt: new Date(),
      };

      const updated = await updateInvoiceFirebase(input.userId, parsed.entityId, payload);
      const dateForChain = input.body.date || String(currentData.date || '');
      if (updated && dateForChain) {
        void onDocumentChange({ type: 'updated', kind: 'invoice', userId: input.userId, entityId: parsed.entityId, date: dateForChain });
      }
      return NextResponse.json({ success: Boolean(updated), updated, validation, needsReview, aiStatus });
    }
  }

  if (parsed.kind === 'expense') {
    if (action === 'approve') {
      const current = await getExpenseFirebase(input.userId, parsed.entityId);
      if (!current) return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
      const { ready, reasons } = canApproveRawRecord(current as Record<string, unknown>, 'expense');
      if (!ready) {
        return NextResponse.json({ error: 'Approval blocked', reasons }, { status: 422 });
      }
      const updated = await updateExpenseFirebase(input.userId, parsed.entityId, {
        aiStatus: 'PROCESSED',
        needsReview: false,
        updatedAt: new Date(),
      });
      if (updated && current?.date) {
        void onDocumentChange({ type: 'updated', kind: 'expense', userId: input.userId, entityId: parsed.entityId, date: String(current.date) });
      }
      return NextResponse.json({ success: Boolean(updated) });
    }

    if (action === 'mark_duplicate') {
      const now = new Date();
      const updated = await updateExpenseFirebase(input.userId, parsed.entityId, {
        aiStatus: 'REJECTED',
        needsReview: false,
        isDeleted: true,
        deletedAt: now,
        updatedAt: now,
      });
      return NextResponse.json({ success: Boolean(updated) });
    }

    if (action === 'send_to_manual_review') {
      const updated = await updateExpenseFirebase(input.userId, parsed.entityId, {
        aiStatus: 'MANUAL_REVIEW',
        needsReview: true,
        updatedAt: new Date(),
      });
      return NextResponse.json({ success: Boolean(updated) });
    }

    if (action === 're_run_validation') {
      const current = await getExpenseFirebase(input.userId, parsed.entityId);
      if (!current) return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
      const snapshot = createRecordSnapshotFromExpenseRecord(current as Record<string, unknown>);
      const validation = await validateReviewRecord(snapshot);
      const needsReview = validation.verdict !== 'approved';
      const aiStatus = needsReview ? 'FLAGGED' : 'PROCESSED';
      const updated = await updateExpenseFirebase(input.userId, parsed.entityId, {
        needsReview,
        aiStatus,
        validationNotes: validation.findings.map(f => f.message).join('; ') || null,
        updatedAt: new Date(),
      });
      return NextResponse.json({ success: Boolean(updated), validation, needsReview, aiStatus });
    }

    if (action === 'update_fields') {
      const current = await getExpenseFirebase(input.userId, parsed.entityId);
      if (!current) return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
      const currentData = current as Record<string, unknown>;

      const patchFields = reviewPatchToRecordUpdatePayload('expense', {
        counterpartyName: input.body.counterpartyName ?? input.body.description ?? null,
        amount: input.body.amount,
        vat: input.body.vat,
        totalAmount: input.body.totalAmount,
        invoiceNumber: input.body.invoiceNumber,
        taxId: input.body.taxId ?? input.body.supplierTaxId ?? input.body.issuerTaxId,
        date: input.body.date,
        currency: input.body.currency,
        documentType: input.body.documentType,
        category: input.body.category,
        branch: input.body.branch,
        address: input.body.address,
        paymentMethod: input.body.paymentMethod,
        cardLastFour: input.body.cardLastFour,
        installments: input.body.installments,
      });

      const mergedSnapshot = createRecordSnapshotFromExpenseRecord({ ...currentData, ...patchFields });
      const validation = await validateReviewRecord(mergedSnapshot);
      const needsReview = validation.verdict !== 'approved';
      const aiStatus = needsReview ? 'FLAGGED' : 'PROCESSED';

      const correctionMeta = buildCorrectionMeta(
        currentData,
        patchFields,
        input.body.correctionReason || 'user_edit',
      );

      const changedFields = correctionMeta.corrections.map(c => c.field).join(', ');
      const validationNoteAppend = changedFields ? `; USER_CORRECTION: ${changedFields}` : '';

      const payload = {
        ...patchFields,
        withholdingTax: input.body.withholdingTax,
        allocationNumber: input.body.allocationNumber,
        recipientTaxId: input.body.recipientTaxId,
        needsReview,
        aiStatus,
        correctionMeta,
        validationNotes: String(currentData.validationNotes || '') + validationNoteAppend,
        updatedAt: new Date(),
      };

      const updated = await updateExpenseFirebase(input.userId, parsed.entityId, payload);
      const expenseDateForChain = input.body.date || String(currentData.date || '');
      if (updated && expenseDateForChain) {
        void onDocumentChange({ type: 'updated', kind: 'expense', userId: input.userId, entityId: parsed.entityId, date: expenseDateForChain });
      }
      return NextResponse.json({ success: Boolean(updated), updated, validation, needsReview, aiStatus });
    }
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
}
