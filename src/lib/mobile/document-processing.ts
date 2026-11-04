import { after } from 'next/server';
import { createUploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import { InvoicePersistenceService } from '@/lib/invoice-processing/invoice-persistence-service';
import { persistUploadedRecord } from '@/lib/invoice-processing/persist-uploaded-record';
import { InvoiceValidationService } from '@/lib/invoice-processing/invoice-validation-service';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { resolveExistingAccountingRecord } from '@/lib/mobile/identity-resolver';
import { toCanonicalScanJobStatus, toMobileDocumentStatus } from '@/lib/documents/document-status';
import type {
  FinalRecordKind,
  NormalizedInvoice,
  ScanJobRecord,
  StoredFileReference,
  UploadRequest,
} from '@/lib/invoice-processing/types';
import type {
  MobileDocumentApproveInput,
  MobileDocumentPreview,
  MobileDocumentProcessMetadata,
  MobileDocumentSourceType,
} from '@/lib/mobile/document-processing-schemas';

function toScanJobSource(sourceType: MobileDocumentSourceType): UploadRequest['source'] {
  if (sourceType === 'gmail_attachment' || sourceType === 'gmail_body') return 'gmail';
  if (sourceType === 'ios_scan') return 'telegram';
  return 'upload';
}

function defined<T>(value: T | null | undefined): T | undefined {
  return value == null ? undefined : value;
}

function mapExtracted(invoice: NormalizedInvoice | null, kind: FinalRecordKind | null): MobileDocumentPreview['extracted'] {
  if (!invoice) return {};
  return {
    supplierName: defined(invoice.issuerName || invoice.supplierName),
    supplierTaxId: defined(invoice.issuerTaxId),
    customerName: defined(invoice.recipientName),
    customerTaxId: defined(invoice.recipientTaxId),
    invoiceNumber: defined(invoice.invoiceNumber),
    documentDate: defined(invoice.invoiceDate),
    subtotalAmount: defined(invoice.subtotal),
    vatAmount: defined(invoice.taxAmount),
    totalAmount: defined(invoice.totalAmount),
    withholdingTaxAmount: defined(invoice.withholdingTax),
    currency: defined(invoice.currency),
    category: defined(invoice.category),
    incomeOrExpense: kind === 'invoice' ? 'income' : kind === 'expense' ? 'expense' : 'unknown',
  };
}

function confidence(invoice: NormalizedInvoice | null): Record<string, number> {
  return {
    ocr: invoice?.confidence.ocr ?? 0,
    extraction: invoice?.confidence.postProcess ?? 0,
  };
}

function reviewReasons(job: ScanJobRecord): string[] {
  return [
    ...(job.validationResult?.issues ?? []).map((issue) => issue.message),
    ...(job.validationResult?.warnings ?? []).map((warning) => warning.message),
    ...(job.normalizedInvoice?.issues ?? []),
    ...(job.pipelineMeta?.extractionQualityReasons ?? []),
  ].filter(Boolean);
}

function duplicateCandidates(job: ScanJobRecord): MobileDocumentPreview['duplicateCandidates'] {
  const warnings = job.validationResult?.warnings ?? [];
  return warnings
    .filter((warning) => warning.code === 'duplicate_invoice_number' || warning.code === 'near_duplicate')
    .map((warning) => ({
      documentId: job.linkedRecordId || job.id,
      reason: warning.message,
      similarityScore: warning.code === 'near_duplicate' ? 0.94 : 1,
    }));
}

function statusForJob(job: ScanJobRecord): MobileDocumentPreview['status'] {
  const canonical = toCanonicalScanJobStatus(job.status);
  const hasDuplicates = duplicateCandidates(job).length > 0;
  const validationApproved = job.validationResult?.status === 'approved' && job.normalizedInvoice != null;
  return toMobileDocumentStatus(canonical, { hasDuplicates, validationApproved });
}

export function mapScanJobToMobilePreview(job: ScanJobRecord): MobileDocumentPreview {
  const sourceFile =
    job.fileChecksum || job.storageRef || job.sourceFileUrl
      ? {
          fileId: job.storageRef || job.id,
          storagePath: job.storageRef || '',
          checksum: job.fileChecksum || '',
          url: job.sourceFileUrl ?? null,
        }
      : undefined;

  return {
    ok: statusForJob(job) !== 'failed',
    documentId: job.id,
    scanJobId: job.id,
    status: statusForJob(job),
    extracted: mapExtracted(job.normalizedInvoice, job.resolvedKind),
    confidence: confidence(job.normalizedInvoice),
    reviewReasons: reviewReasons(job),
    duplicateCandidates: duplicateCandidates(job),
    sourceFile,
    rawExtractionRef: job.rawProcessingResult || job.rawText ? `scanJobs/${job.id}/raw` : undefined,
    linkedRecordId: job.linkedRecordId || undefined,
    linkedRecordType: job.linkedRecordType || undefined,
  };
}

export async function startMobileDocumentProcessing(params: {
  userId: string;
  userName?: string | null;
  accessToken?: string;
  file: File;
  metadata: MobileDocumentProcessMetadata;
}) {
  const orchestrator = createUploadScanOrchestrator({
    scheduleBackground: (fn) => {
      after(() => fn());
    },
  });
  const sourceRef =
    params.metadata.sourceExternalId ||
    (params.metadata.gmailMessageId && params.metadata.gmailAttachmentId
      ? `gmail:${params.metadata.gmailMessageId}:${params.metadata.gmailAttachmentId}`
      : undefined);

  return orchestrator.start({
    type: params.metadata.documentTypeHint === 'invoice' || params.metadata.documentTypeHint === 'expense'
      ? params.metadata.documentTypeHint
      : 'auto',
    file: params.file,
    source: toScanJobSource(params.metadata.sourceType),
    sourceRef,
    taxSessionId: params.metadata.taxSessionId,
    deferPersistenceUntilApproval: true,
    pipelineMeta: {
      gmailMessageId: params.metadata.gmailMessageId,
      gmailThreadId: params.metadata.gmailThreadId,
      gmailAttachmentId: params.metadata.gmailAttachmentId,
    },
    context: {
      userId: params.userId,
      userName: params.userName,
      accessToken: params.accessToken,
    },
  });
}

function applyApprovalPatch(invoice: NormalizedInvoice, input: MobileDocumentApproveInput): NormalizedInvoice {
  const extracted = input.extracted ?? {};
  return {
    ...invoice,
    supplierName: extracted.supplierName ?? invoice.supplierName,
    issuerName: extracted.supplierName ?? invoice.issuerName,
    issuerTaxId: extracted.supplierTaxId ?? invoice.issuerTaxId,
    recipientName: extracted.customerName ?? invoice.recipientName,
    recipientTaxId: extracted.customerTaxId ?? invoice.recipientTaxId,
    invoiceNumber: extracted.invoiceNumber ?? invoice.invoiceNumber,
    invoiceDate: extracted.documentDate ?? invoice.invoiceDate,
    subtotal: extracted.subtotalAmount ?? invoice.subtotal,
    taxAmount: extracted.vatAmount ?? invoice.taxAmount,
    totalAmount: extracted.totalAmount ?? invoice.totalAmount,
    withholdingTax: extracted.withholdingTaxAmount ?? invoice.withholdingTax,
    currency: extracted.currency ?? invoice.currency,
    category: extracted.category ?? invoice.category,
  };
}

function kindFromApproval(input: MobileDocumentApproveInput, fallback: FinalRecordKind): FinalRecordKind {
  const requested = input.extracted?.incomeOrExpense;
  if (requested === 'income') return 'invoice';
  if (requested === 'expense') return 'expense';
  return fallback;
}

export async function approveMobileDocument(params: {
  userId: string;
  documentId: string;
  input: MobileDocumentApproveInput;
}) {
  const scanJobs = new ScanJobRepository();
  const existing = await scanJobs.getById(params.userId, params.documentId);
  if (!existing) return null;
  if (existing.linkedRecordId && existing.linkedRecordType) return existing;
  if (!existing.normalizedInvoice || !existing.resolvedKind) {
    throw new Error('Document is not ready for approval');
  }
  if (params.input.markDuplicate || params.input.markPersonal) {
    return scanJobs.update(params.userId, existing.id, {
      status: 'rejected',
      completedAt: new Date(),
      validationResult: {
        status: 'rejected',
        issues: [{ code: params.input.markDuplicate ? 'marked_duplicate' : 'marked_personal', message: 'User rejected this document' }],
        warnings: existing.validationResult?.warnings ?? [],
      },
    });
  }

  const invoice = applyApprovalPatch(existing.normalizedInvoice, params.input);
  const effectiveKind = kindFromApproval(params.input, existing.resolvedKind);

  // Pre-persist dedup check using unified identity resolver (covers driveFileId, gmailMessageId,
  // invoiceNumber+taxId combos not handled by InvoiceValidationService alone).
  const preflightMatch = await resolveExistingAccountingRecord({
    userId: params.userId,
    kind: effectiveKind as 'invoice' | 'expense' | undefined,
    fileChecksum: existing.fileChecksum,
    gmailMessageId: existing.pipelineMeta?.gmailMessageId,
    gmailAttachmentId: existing.pipelineMeta?.gmailAttachmentId,
    driveFileId: (existing.pipelineMeta as unknown as Record<string, unknown> | null)?.driveFileId as string | undefined,
    invoiceNumber: invoice.invoiceNumber,
    supplierTaxId: invoice.issuerTaxId,
    supplierName: invoice.issuerName || invoice.supplierName,
    totalAmount: invoice.totalAmount,
  });
  if (preflightMatch.found && preflightMatch.recordId && !existing.linkedRecordId) {
    // Record already exists — link this scanJob to it without creating a duplicate.
    return scanJobs.update(params.userId, existing.id, {
      status: 'needs_review',
      linkedRecordId: preflightMatch.recordId,
      linkedRecordType: preflightMatch.recordType,
      completedAt: new Date(),
      validationResult: {
        status: 'needs_review',
        issues: [{
          code: 'pre_persist_duplicate',
          message: `Duplicate detected via ${preflightMatch.matchReason} (confidence ${Math.round((preflightMatch.confidence ?? 0) * 100)}%)`,
        }],
        warnings: existing.validationResult?.warnings ?? [],
      },
    });
  }

  const validation = await new InvoiceValidationService().validate({
    userId: params.userId,
    invoice,
    kind: effectiveKind,
    invoiceNumberSkipped: false,
  });
  const storedFile: StoredFileReference = {
    provider: existing.storageProvider || 'none',
    fileName: existing.originalFileName || 'upload',
    mimeType: existing.mimeType || 'application/octet-stream',
    storageRef: existing.storageRef,
    sourceFileUrl: existing.sourceFileUrl,
  };
  const persisted = await persistUploadedRecord({
    userId: params.userId,
    kind: effectiveKind,
    invoice,
    rawText: existing.rawText || '',
    summary: existing.summary,
    storedFile,
    validation: validation.validation.status === 'approved'
      ? validation.validation
      : { ...validation.validation, status: 'needs_review' },
    taxSessionId: existing.taxSessionId,
    fileChecksum: existing.fileChecksum,
    gmailMessageId: existing.pipelineMeta?.gmailMessageId,
    gmailAttachmentId: existing.pipelineMeta?.gmailAttachmentId,
  }, new InvoicePersistenceService());

  // Determine final scan job status after persistence.
  // - 'approved' validation → record is fully persisted, scanJob is done.
  // - anything else → still needs review (maybe VAT math is off, etc.)
  // We never set scanJob to 'rejected' here; rejection happens via markDuplicate/markPersonal above.
  const finalScanJobStatus = validation.validation.status === 'approved' ? 'persisted' : 'needs_review';

  console.info(
    `[approveMobileDocument] userId=${params.userId} docId=${params.documentId} ` +
    `validationStatus=${validation.validation.status} finalStatus=${finalScanJobStatus} ` +
    `linkedRecordId=${persisted.data.id}`,
  );

  return scanJobs.update(params.userId, existing.id, {
    status: finalScanJobStatus,
    normalizedInvoice: invoice,
    validationResult: validation.validation.status === 'approved'
      ? validation.validation
      : { ...validation.validation, status: 'needs_review' },
    resolvedKind: effectiveKind,
    linkedRecordType: persisted.type,
    linkedRecordId: String(persisted.data.id || ''),
    completedAt: new Date(),
  });
}
