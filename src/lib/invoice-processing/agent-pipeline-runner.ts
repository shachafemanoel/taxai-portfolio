/**
 * Agent Pipeline Runner
 *
 * Bridges the Router-Worker-Critic multi-agent pipeline into the
 * existing scan-orchestrator infrastructure.
 *
 * Called from processInitializedUpload when AGENT_PIPELINE_ENABLED=true,
 * after the primary OCR step has produced rawResult.rawText.
 * Handles all ScanJob state transitions, Firestore persistence,
 * embedding updates, and API response building.
 */

import { processFinancialDocument, mapExtractedToFirestore } from '@/lib/ai-agents';
import type { AgentPipelineInput, ExtractedFinancialData } from '@/lib/ai-agents';
import { createInvoiceFirebase, createExpenseFirebase } from '@/lib/firebase/app-data';
import { buildEmbeddingText, updateInvoiceEmbedding, updateExpenseEmbedding } from '@/lib/ai/rag';
import { logInvoiceProcessing } from './logger';
import { redactSensitiveText } from './redaction';
import type { ScanJobRepository } from './repositories/scan-job-repository';
import type { InvoicePersistenceService } from './invoice-persistence-service';
import type {
  FinalRecordKind,
  PipelineMetadata,
  ScanJobRecord,
  StoredFileReference,
  UploadAiPreview,
  UploadApiFailedResponse,
  UploadApiRejectedResponse,
  UploadApiResponse,
  UploadApiSuccessResponse,
  UploadRequest,
  ValidationResult,
  DocumentLanguage,
  DocumentType,
  PaymentDetails,
  NormalizedInvoice,
} from './types';
import type { CriticValidationResult } from '@/lib/ai-agents/types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function makeValidationResult(
  status: ValidationResult['status'],
  messages: string[],
): ValidationResult {
  return {
    status,
    issues: messages.map((message) => ({ code: 'AI_PIPELINE', message })),
    warnings: [],
  };
}

function makeAiPreview(extracted: ExtractedFinancialData): UploadAiPreview {
  return {
    senderName: extracted.issuerName ?? undefined,
    totalAmount: extracted.totalAmount ?? undefined,
    vat: extracted.taxAmount ?? undefined,
    date: extracted.invoiceDate ?? undefined,
    category: extracted.category ?? undefined,
    invoiceNumber: extracted.invoiceNumber,
  };
}

function mapExtractedToNormalized(
  extracted: ExtractedFinancialData,
  routerDocType: string,
): NormalizedInvoice {
  const docTypeMap: Record<string, DocumentType> = {
    invoice: 'invoice',
    receipt: 'receipt',
    credit_note: 'credit_note',
    tax_invoice: 'tax_invoice',
    tax_invoice_receipt: 'tax_invoice_receipt',
  };

  const documentType = docTypeMap[extracted.documentType] || docTypeMap[routerDocType] || 'invoice';

  return {
    documentType,
    language: 'mixed', // Default for Israeli market
    supplierName: extracted.issuerName,
    issuerName: extracted.issuerName,
    recipientName: extracted.recipientName,
    recipientTaxId: extracted.recipientTaxId,
    invoiceNumber: extracted.invoiceNumber,
    invoiceDate: extracted.invoiceDate,
    currency: extracted.currency || 'ILS',
    subtotal: extracted.subtotal,
    taxAmount: extracted.taxAmount,
    totalAmount: extracted.totalAmount,
    withholdingTax: extracted.withholdingTax,
    issuerTaxId: extracted.issuerTaxId,
    category: extracted.category,
    branch: null,
    address: null,
    lineItems: [],
    serviceDescription: extracted.serviceDescription,
    paymentDetails: null, // paymentDetails not yet supported by new agents

    confidence: {
      ocr: 0.9,
      postProcess: extracted.extractionConfidence,
    },
    issues: [],
    isIncome: extracted.category === 'income',
  };
}

function mapCriticToValidation(critic: CriticValidationResult | null): ValidationResult {
  if (!critic) {
    return { status: 'approved', issues: [], warnings: [] };
  }

  const statusMap: Record<string, ValidationResult['status']> = {
    APPROVED: 'approved',
    CORRECTABLE: 'needs_review',
    REJECTED: 'needs_review', // Map hard rejection to review queue in legacy terms
  };

  return {
    status: statusMap[critic.verdict] || 'needs_review',
    issues: critic.issues.map((i) => ({
      code: i.code,
      message: i.message,
    })),
    warnings: [],
  };
}

function mergeMeta(job: ScanJobRecord, patch: Partial<PipelineMetadata>): PipelineMetadata {
  return { ...(job.pipelineMeta ?? { correlationId: job.id }), ...patch };
}

async function tryUpdateEmbedding(
  kind: FinalRecordKind,
  recordId: string,
  extracted: ExtractedFinancialData,
  userId: string,
): Promise<void> {
  try {
    const period = extracted.invoiceDate
      ? new Date(extracted.invoiceDate).toISOString().slice(0, 7)
      : '';
    const text = buildEmbeddingText({
      senderName: extracted.issuerName || '',
      taxId: extracted.issuerTaxId || '',
      isIncome: kind === 'invoice',
      category: extracted.category || '',
      totalAmount: extracted.totalAmount || 0,
      currency: extracted.currency || 'ILS',
      period,
      invoiceNumber: extracted.invoiceNumber || '',
    });
    if (kind === 'invoice') {
      await updateInvoiceEmbedding(recordId, text, userId);
    } else {
      await updateExpenseEmbedding(recordId, text, userId);
    }
  } catch {
    /* non-fatal */
  }
}

// ─── Main entry point ─────────────────────────────────────────────────────────

/**
 * Run the Router-Worker-Critic pipeline for a single uploaded document.
 *
 * @param params.rawText      - Raw OCR text from the primary extraction pass.
 * @param params.buffer       - Original file bytes (for multimodal Vision input).
 * @param params.mimeType     - MIME type of the file ('application/pdf' or 'image/*').
 * @param params.storedFile   - Storage reference (already uploaded before this call).
 */
export async function runWithAgentPipeline(params: {
  userId: string;
  job: ScanJobRecord;
  request: UploadRequest;
  ownerContext: { userNames: string[] };
  rawText: string;
  buffer: Buffer;
  mimeType: string;
  storedFile: StoredFileReference;
  scanJobs: ScanJobRepository;
  persistenceService: InvoicePersistenceService;
}): Promise<UploadApiResponse> {
  const { userId, request, ownerContext, rawText, buffer, mimeType, storedFile, scanJobs, persistenceService } = params;
  let job = params.job;
  const scanJobId = job.id;

  // ── Build multimodal input ────────────────────────────────────────────────
  let pdfDataUrl: string | undefined;
  let base64Image: string | undefined;
  let imageMimeType: string | undefined;

  if (mimeType === 'application/pdf') {
    pdfDataUrl = `data:application/pdf;base64,${buffer.toString('base64')}`;
  } else if (mimeType.startsWith('image/')) {
    base64Image = buffer.toString('base64');
    imageMimeType = mimeType;
  }

  const agentInput: AgentPipelineInput = {
    rawText,
    pdfDataUrl,
    base64Image,
    imageMimeType,
    ownerContext: { userNames: ownerContext.userNames },
    userId,
  };

  logInvoiceProcessing('info', 'agent_pipeline_started', {
    userId,
    scanJobId,
    correlationId: job.pipelineMeta?.correlationId,
  });

  const result = await processFinancialDocument(agentInput);

  logInvoiceProcessing('info', 'agent_pipeline_completed', {
    userId,
    scanJobId,
    success: result.success,
    routerCategory: result.router?.category,
    criticVerdict: result.critic?.verdict ?? null,
    selfCorrectionUsed: result.selfCorrectionUsed,
  });

  // ── Router rejected or Worker hard-failed (no extraction at all) ──────────
  if (!result.extracted) {
    const errorMsg = result.error || 'Document rejected by AI pipeline';
    job = await scanJobs.update(userId, scanJobId, {
      status: 'rejected',
      completedAt: new Date(),
      errorMessage: redactSensitiveText(errorMsg),
      pipelineMeta: mergeMeta(job, {
        documentStatus: 'FAILED_FINAL',
        accountingStatus: 'BLOCKED',
      }),
    });
    return {
      scanJobId,
      status: 'rejected',
      saved: false,
      error: errorMsg,
      aiData: {},
      uiType: request.type,
      resolvedKind: 'expense',
      validation: makeValidationResult('rejected', [errorMsg]),
    } satisfies UploadApiRejectedResponse;
  }

  // ── Critic REJECTED (hard block — data extracted but math/rules failed) ───
  if (!result.success) {
    const errorMsg = result.error || 'Document failed AI validation';
    const resolvedKind: FinalRecordKind = result.router.category === 'income' ? 'invoice' : 'expense';
    job = await scanJobs.update(userId, scanJobId, {
      status: 'rejected',
      resolvedKind,
      completedAt: new Date(),
      errorMessage: redactSensitiveText(errorMsg),
      pipelineMeta: mergeMeta(job, {
        documentStatus: 'FAILED_FINAL',
        accountingStatus: 'BLOCKED',
      }),
    });
    return {
      scanJobId,
      status: 'rejected',
      saved: false,
      error: errorMsg,
      aiData: makeAiPreview(result.extracted),
      uiType: request.type,
      resolvedKind,
      validation: makeValidationResult(
        'rejected',
        result.critic?.issues.map((i) => i.message) ?? [errorMsg],
      ),
    } satisfies UploadApiRejectedResponse;
  }

  // ── APPROVED or CORRECTABLE — persist to Firestore ────────────────────────
  const { extracted, router, critic } = result;
  const resolvedKind: FinalRecordKind = router.category === 'income' ? 'invoice' : 'expense';

  const normalizedInvoice = result.extracted
    ? mapExtractedToNormalized(result.extracted, result.router.documentType)
    : null;
  const validationResult = mapCriticToValidation(result.critic);
  const validationStatus = validationResult.status;

  let persistedData: Record<string, unknown>;
  try {
    const persistResult = await persistenceService.persist({
      userId,
      kind: resolvedKind,
      invoice: normalizedInvoice!,
      rawText,
      storedFile,
      taxSessionId: job.taxSessionId ?? null,
      fileChecksum: job.fileChecksum ?? null,
      validation: validationResult,
    });
    persistedData = persistResult.data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Persistence failed';
    await scanJobs.update(userId, scanJobId, {
      status: 'failed',
      completedAt: new Date(),
      errorCode: 'PERSISTENCE_ERROR',
      errorMessage: redactSensitiveText(msg),
      pipelineMeta: mergeMeta(job, {
        documentStatus: 'FAILED_FINAL',
        accountingStatus: 'BLOCKED',
      }),
    });
    logInvoiceProcessing('error', 'agent_pipeline_persistence_failed', {
      userId,
      scanJobId,
    });
    return {
      scanJobId,
      status: 'failed',
      saved: false,
      error: 'Failed to save document',
    } satisfies UploadApiFailedResponse;
  }

  const recordId = typeof persistedData.id === 'string' ? persistedData.id : '';
  
  // 3. Finalize Job
  const status: ScanJobRecord['status'] = result.success ? 'persisted' : 'needs_review';

  job = await scanJobs.update(userId, scanJobId, {
    status,
    resolvedKind,
    linkedRecordType: resolvedKind,
    linkedRecordId: recordId,
    normalizedInvoice,
    validationResult,
    pipelineMeta: mergeMeta(job, {
      accountingStatus: 'DONE',
    }),
  });

  logInvoiceProcessing('info', 'agent_pipeline_saved', {
    userId,
    scanJobId,
    resolvedKind,
    recordId,
    criticVerdict: critic?.verdict,
  });

  // Non-fatal embedding update — runs after response is dispatched.
  if (recordId) {
    void tryUpdateEmbedding(resolvedKind, recordId, extracted, userId);
  }

  return {
    scanJobId,
    status: validationStatus as 'approved' | 'needs_review',
    type: resolvedKind,
    data: persistedData,
    aiData: makeAiPreview(extracted),
    uiType: request.type,
    resolvedKind,
    validation: validationResult,
  } satisfies UploadApiSuccessResponse;
}

// ─── Formatting & Mapping ─────────────────────────────────────────────────────
