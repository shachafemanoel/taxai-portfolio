import type { DocumentAnalysisAgentOutput } from '@/agents/document-analysis/document-analysis.agent';
import { attachEntityToTaxSession } from '@/lib/session/tax-session-service';
import { updateScanJobFields } from '@/lib/firebase/firestore-repository';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { InvoicePersistenceService } from '@/lib/invoice-processing/invoice-persistence-service';
import type { NormalizedInvoice, ValidationResult } from '@/lib/invoice-processing/types';

export interface PersistAnalyzedDocumentInput {
  userId: string;
  scanJobId: string;
  analysis: DocumentAnalysisAgentOutput;
}

export interface PersistAnalyzedDocumentOutput {
  taxSessionId: string;
  invoiceId?: string;
  expenseId?: string;
}

function stringifyContent(value: unknown) {
  return JSON.stringify(value ?? {});
}

function resolvePeriod(issueDate: string | null | undefined) {
  if (!issueDate) {
    return new Date().toISOString().slice(0, 7);
  }

  const normalized = new Date(issueDate);
  if (Number.isNaN(normalized.getTime())) {
    return new Date().toISOString().slice(0, 7);
  }

  return normalized.toISOString().slice(0, 7);
}

export async function persistAnalyzedDocument(
  input: PersistAnalyzedDocumentInput,
): Promise<PersistAnalyzedDocumentOutput> {
  const { userId, scanJobId, analysis } = input;
  const { classification, extracted, taxSessionId, requiresReview } = analysis;
  const normalized = extracted.normalizedInvoice;
  const documentDate = normalized.issueDate ? new Date(normalized.issueDate) : new Date();
  const safeDate = Number.isNaN(documentDate.getTime()) ? new Date() : documentDate;
  const aiStatus = requiresReview ? 'MANUAL_REVIEW' : 'PROCESSED';

  const repo = new ScanJobRepository();
  const scanJob = await repo.getById(userId, scanJobId);
  const persistenceService = new InvoicePersistenceService();

  const validation: ValidationResult = {
    status: requiresReview ? 'needs_review' : 'approved',
    issues: [],
    warnings: [],
  };

  const persistResult = await persistenceService.persist({
    userId,
    kind: classification.type as any,
    invoice: normalized as unknown as NormalizedInvoice,
    rawText: scanJob?.rawText ?? '',
    storedFile: scanJob?.storageRef ? {
      provider: scanJob.storageProvider ?? 'none',
      fileName: scanJob.originalFileName ?? '',
      mimeType: scanJob.mimeType ?? '',
      storageRef: scanJob.storageRef,
      sourceFileUrl: scanJob.sourceFileUrl ?? null,
    } : null,
    taxSessionId,
    fileChecksum: scanJob?.fileChecksum ?? null,
    validation,
    summary: extracted.classificationHint ?? null,
  });

  const recordId = typeof persistResult.data.id === 'string' ? persistResult.data.id : undefined;
  const invoiceId = classification.type === 'invoice' ? recordId : undefined;
  const expenseId = classification.type === 'expense' ? recordId : undefined;

  if (recordId) {
    await attachEntityToTaxSession({
      entityType: classification.type as any,
      entityId: recordId,
      taxSessionId,
      userId,
    });
  }

  await updateScanJobFields(userId, scanJobId, {
    taxSessionId,
    resolvedKind: classification.type,
    normalizedInvoice: JSON.parse(JSON.stringify(normalized ?? null)),
    summary: extracted.classificationHint ?? null,
    status: requiresReview ? 'needs_review' : 'processed',
    linkedRecordType: invoiceId ? 'invoice' : expenseId ? 'expense' : null,
    linkedRecordId: invoiceId ?? expenseId ?? null,
    completedAt: new Date(),
  });

  await attachEntityToTaxSession({
    entityType: 'scanJob',
    entityId: scanJobId,
    taxSessionId,
    userId,
  });

  return {
    taxSessionId,
    invoiceId,
    expenseId,
  };
}
