import { NextResponse } from 'next/server';
import { getExpenseFirebase, getInvoiceFirebase } from '@/lib/firebase/app-data';
import { createUploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import { findReviewQueueFieldSuggestions } from '@/lib/review-queue/intelligent-suggestions';
import { buildReviewProvenance, findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import {
  applyReviewRecordPatch,
  createRecordSnapshotFromExpenseRecord,
  createRecordSnapshotFromInvoiceRecord,
  reviewPatchFromSuggestion,
  validateReviewRecord,
} from '@/lib/review-queue/validation';

function parseItemId(itemId: string) {
  const [kind, entityId] = itemId.split(':');
  if (!kind || !entityId) return null;
  if (kind !== 'invoice' && kind !== 'expense' && kind !== 'scanJob') return null;
  return { kind, entityId };
}

export async function performReviewRescan(
  input: {
    userId: string;
    userName?: string | null;
    accessToken?: string;
    itemId: string;
    mode?: 'agent' | 'legacy';
  },
) {
  const parsed = parseItemId(input.itemId);
  if (!parsed) {
    return NextResponse.json({ error: 'Invalid item id' }, { status: 400 });
  }

  if (parsed.kind === 'scanJob') {
    const orchestrator = createUploadScanOrchestrator();
    const result = await orchestrator.rerunExisting({
      scanJobId: parsed.entityId,
      forceAgentPipeline: input.mode === 'agent',
      context: {
        userId: input.userId,
        userName: input.userName ?? undefined,
        accessToken: input.accessToken ?? undefined,
      },
    });
    return NextResponse.json(result);
  }

  if (parsed.kind === 'invoice') {
    const invoice = await getInvoiceFirebase(input.userId, parsed.entityId);
    if (!invoice) {
      return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    }

    const record = invoice as Record<string, unknown>;
    const linkedScanJob = await findLinkedScanJobForRecord(input.userId, 'invoice', parsed.entityId);
    const current = createRecordSnapshotFromInvoiceRecord(record);
    const currentValidation = validateReviewRecord(current, {
      provenance: buildReviewProvenance({
        linkedScanJobId: linkedScanJob?.id || null,
        gmailMessageId: (record.gmailMessageId as string | null) || null,
        contentRaw: (record.contentRaw as string | null) || null,
        driveFileId: (record.driveFileId as string | null) || null,
      }),
    });

    const suggestion = await findReviewQueueFieldSuggestions({
      userId: input.userId,
      accessToken: input.accessToken,
      kind: 'invoice',
      current: {
        invoiceNumber: current.invoiceNumber,
        amount: current.amount || 0,
        vat: current.vat || 0,
        totalAmount: current.totalAmount || 0,
        taxId: current.taxId,
      },
      contentRaw: (record.contentRaw as string | null) || null,
      gmailMessageId: (record.gmailMessageId as string | null) || null,
      driveFileId: (record.driveFileId as string | null) || null,
      senderEmail: (record.senderEmail as string | null) || null,
      title: (record.senderName as string | null) || null,
      recordDate: current.date,
      linkedScanJob,
      validationFindings: currentValidation.findings,
    });

    const suggestedPatch = reviewPatchFromSuggestion(suggestion.suggested as Record<string, unknown>);
    const patched = applyReviewRecordPatch(current, suggestedPatch);
    const validation = validateReviewRecord(patched, {
      provenance: currentValidation.provenance,
    });

    return NextResponse.json({
      mode: 'record_repair',
      suggestedPatch,
      currentValidation,
      validation,
      meta: {
        ...suggestion.meta,
        linkedScanJobId: linkedScanJob?.id || null,
      },
    });
  }

  const expense = await getExpenseFirebase(input.userId, parsed.entityId);
  if (!expense) {
    return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
  }

  const record = expense as Record<string, unknown>;
  const linkedScanJob = await findLinkedScanJobForRecord(input.userId, 'expense', parsed.entityId);
  const current = createRecordSnapshotFromExpenseRecord(record);
  const currentValidation = validateReviewRecord(current, {
    provenance: buildReviewProvenance({
      linkedScanJobId: linkedScanJob?.id || null,
      gmailMessageId: (record.gmailMessageId as string | null) || null,
      contentRaw: (record.contentRaw as string | null) || null,
      driveFileId: (record.driveFileId as string | null) || null,
    }),
  });

  const suggestion = await findReviewQueueFieldSuggestions({
    userId: input.userId,
    accessToken: input.accessToken,
    kind: 'expense',
    current: {
      invoiceNumber: current.invoiceNumber,
      amount: current.amount || 0,
      vat: current.vat || 0,
      totalAmount: current.totalAmount || 0,
      taxId: current.taxId,
    },
    contentRaw: (record.contentRaw as string | null) || null,
    gmailMessageId: (record.gmailMessageId as string | null) || null,
    driveFileId: (record.driveFileId as string | null) || null,
    senderEmail: (record.senderEmail as string | null) || null,
    title: (record.description as string | null) || null,
    recordDate: current.date,
    linkedScanJob,
    validationFindings: currentValidation.findings,
  });

  const suggestedPatch = reviewPatchFromSuggestion(suggestion.suggested as Record<string, unknown>);
  const patched = applyReviewRecordPatch(current, suggestedPatch);
  const validation = validateReviewRecord(patched, {
    provenance: currentValidation.provenance,
  });

  return NextResponse.json({
    mode: 'record_repair',
    suggestedPatch,
    currentValidation,
    validation,
    meta: {
      ...suggestion.meta,
      linkedScanJobId: linkedScanJob?.id || null,
    },
  });
}
