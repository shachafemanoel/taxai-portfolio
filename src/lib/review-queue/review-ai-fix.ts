import { NextResponse } from 'next/server';
import { getExpenseFirebase, getInvoiceFirebase } from '@/lib/firebase/app-data';
import { findReviewQueueFieldSuggestions } from '@/lib/review-queue/intelligent-suggestions';
import { findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import {
  createRecordSnapshotFromExpenseRecord,
  createRecordSnapshotFromInvoiceRecord,
  validateReviewRecord,
} from '@/lib/review-queue/validation';

function parseItemId(itemId: string) {
  const [kind, entityId] = itemId.split(':');
  if (!kind || !entityId) return null;
  return { kind, entityId };
}

export async function performReviewAiFix(input: {
  userId: string;
  accessToken?: string;
  itemId: string;
}) {
  const parsed = parseItemId(input.itemId);
  if (!parsed) {
    return NextResponse.json({ error: 'Invalid item id' }, { status: 400 });
  }

  let contentRaw = '';
  let gmailMessageId: string | null = null;
  let driveFileId: string | null = null;
  let senderEmail: string | null = null;
  let title: string | null = null;
  let recordDate: string | null = null;
  let validationFindings = [] as ReturnType<typeof validateReviewRecord>['findings'];
  let current = {
    invoiceNumber: null as string | null,
    amount: 0,
    vat: 0,
    totalAmount: 0,
    taxId: null as string | null,
  };

  if (parsed.kind === 'invoice') {
    const invoice = await getInvoiceFirebase(input.userId, parsed.entityId);
    if (!invoice) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
    const record = invoice as Record<string, unknown>;
    contentRaw = (record.contentRaw as string) || '';
    gmailMessageId = (record.gmailMessageId as string) || null;
    driveFileId = (record.driveFileId as string) || null;
    senderEmail = (record.senderEmail as string) || null;
    title = (record.senderName as string) || null;
    recordDate = (record.date as string) || null;
    current = {
      invoiceNumber: (record.invoiceNumber as string) || null,
      amount: Number(record.amount || 0),
      vat: Number(record.vat || 0),
      totalAmount: Number(record.totalAmount || 0),
      taxId: (record.senderTaxId as string) || null,
    };
    validationFindings = validateReviewRecord(createRecordSnapshotFromInvoiceRecord(record)).findings;
  } else if (parsed.kind === 'expense') {
    const expense = await getExpenseFirebase(input.userId, parsed.entityId);
    if (!expense) return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
    const record = expense as Record<string, unknown>;
    contentRaw = (record.contentRaw as string) || '';
    gmailMessageId = (record.gmailMessageId as string) || null;
    driveFileId = (record.driveFileId as string) || null;
    senderEmail = (record.senderEmail as string) || null;
    title = (record.description as string) || null;
    recordDate = (record.date as string) || null;
    current = {
      invoiceNumber: (record.invoiceNumber as string) || null,
      amount: Number(record.amount || 0),
      vat: Number(record.vat || 0),
      totalAmount: Number(record.totalAmount || 0),
      taxId: (record.supplierTaxId as string) || null,
    };
    validationFindings = validateReviewRecord(createRecordSnapshotFromExpenseRecord(record)).findings;
  } else {
    return NextResponse.json({ error: 'Unsupported kind' }, { status: 400 });
  }

  const linkedScanJob = await findLinkedScanJobForRecord(
    input.userId,
    parsed.kind as 'invoice' | 'expense',
    parsed.entityId,
  );
  const suggestion = await findReviewQueueFieldSuggestions({
    userId: input.userId,
    accessToken: input.accessToken,
    kind: parsed.kind as 'invoice' | 'expense',
    current,
    contentRaw,
    gmailMessageId,
    driveFileId,
    senderEmail,
    title,
    recordDate,
    linkedScanJob,
    validationFindings,
  });

  if (suggestion.meta.sourceCount === 0) {
    return NextResponse.json({ error: 'No Gmail or file evidence available to analyze.' }, { status: 400 });
  }

  return NextResponse.json({
    success: true,
    result: suggestion.suggested,
    fillsGaps: suggestion.fillsGaps,
    meta: suggestion.meta,
  });
}
