import * as crypto from 'crypto';
import { Buffer } from 'node:buffer';
import { canonicalClassifyRecord } from '@/lib/ai/classify-record';
import { getUploadAnalysisContext, issuerLooksLikeOwner } from '@/lib/ai/upload-classification';
import { saveSupplierInvoiceHint } from '@/lib/ai/upload-hints';
import { evaluateExtractionQuality, HARD_BLOCK_REASONS } from '@/lib/invoice-processing/extraction-quality-gate';
import { InvoiceNormalizationService } from '@/lib/invoice-processing/invoice-normalization-service';
import { InvoicePersistenceService } from '@/lib/invoice-processing/invoice-persistence-service';
import { persistUploadedRecord } from '@/lib/invoice-processing/persist-uploaded-record';
import { updateInvoiceFirebase, updateExpenseFirebase, getSettingsFirebase } from '@/lib/firebase/app-data';
import { InvoiceValidationService } from '@/lib/invoice-processing/invoice-validation-service';
import { logInvoiceProcessing } from '@/lib/invoice-processing/logger';
import { PrimaryInvoiceExtractionService } from '@/lib/invoice-processing/primary-invoice-extraction';
import {
  appendProcessingError,
  classifyProcessingFailure,
  isRetryableCategory,
} from '@/lib/invoice-processing/processing-errors';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { StorageService } from '@/lib/invoice-processing/storage-service';
import {
  getStoredFileReferenceFromScanJob,
  loadValidatedUploadFileFromScanJob,
} from '@/lib/invoice-processing/stored-file-loader';
import { UploadService } from '@/lib/invoice-processing/upload-service';
import { getInvoiceProcessingConfig } from '@/lib/invoice-processing/config';
import {
  InvoiceProcessingError,
  ScanJobResumeError,
  UploadValidationError,
} from '@/lib/invoice-processing/errors';
import { redactSensitiveText } from '@/lib/invoice-processing/redaction';
import { attemptAutoRepairNormalizedInvoice } from '@/lib/review-queue/repair';
import type {
  DocumentPipelineStatus,
  FinalRecordKind,
  NormalizedInvoice,
  PipelineMetadata,
  RawProcessingResult,
  ScanJobRecord,
  StoredFileReference,
  UploadAiPreview,
  UploadApiDuplicateResponse,
  UploadApiFailedResponse,
  UploadApiNeedsInputResponse,
  UploadApiProcessingResponse,
  UploadApiRejectedResponse,
  UploadApiResponse,
  UploadApiSuccessResponse,
  UploadRequest,
} from '@/lib/invoice-processing/types';
import { toUploadAiPreview } from '@/lib/invoice-processing/utils';
import { runWithAgentPipeline } from '@/lib/invoice-processing/agent-pipeline-runner';
import { documentInvoiceExtractionFlow } from '@/lib/ai/workflows/document-extraction.flow';
import { documentSummaryFlow } from '@/lib/ai/workflows/document-summary.flow';
import { documentSemanticVerifyFlow, SEMANTIC_VERIFY_APPLY_THRESHOLD } from '@/lib/ai/workflows/document-semantic-verify.flow';

function recordIdFromPersistedData(data: Record<string, unknown>): string {
  const id = data.id;
  if (typeof id === 'string' && id.length > 0) return id;
  if (typeof id === 'number' && Number.isFinite(id)) return String(id);
  return '';
}

function classificationHint(
  requestedKind: UploadRequest['type'],
  kind: FinalRecordKind,
  issuerIsUser: boolean,
): string | undefined {
  if (kind === 'invoice' && requestedKind === 'expense') {
    if (issuerIsUser) {
      return 'סווג אוטומטית כהכנסה: שם/עוסק המנפיק תואמים לעסק שלך — מסמך יציאה, לא הוצאה.';
    }
    return 'סווג אוטומטית כהכנסה לפי ניתוח המסמך.';
  }
  if (kind === 'invoice' && requestedKind === 'auto') return 'זוהתה חשבונית הכנסה (יציאה).';
  if (kind === 'expense' && requestedKind === 'auto') return 'זוהתה הוצאה / רכישה מספק.';
  return undefined;
}

type AiPreviewOpts = Parameters<typeof toUploadAiPreview>[1];

function buildNeedsInputResponse(params: {
  scanJobId: string;
  request: UploadRequest;
  invoice: NormalizedInvoice;
  resolvedKind: FinalRecordKind;
  validation: ScanJobRecord['validationResult'];
  missing: UploadApiNeedsInputResponse['missing'];
  hintInvoiceNumber: string | null;
  classificationHint?: string;
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  aiPreviewOpts?: AiPreviewOpts;
}): UploadApiNeedsInputResponse {
  return {
    scanJobId: params.scanJobId,
    status: 'needs_input',
    sourceFileUrl: params.sourceFileUrl ?? null,
    originalFileName: params.originalFileName ?? null,
    mimeType: params.mimeType ?? null,
    saved: false,
    missing: params.missing,
    hintInvoiceNumber: params.hintInvoiceNumber,
    aiData: toUploadAiPreview(params.invoice, params.aiPreviewOpts),
    uiType: params.request.type,
    resolvedKind: params.resolvedKind,
    classificationHint: params.classificationHint,
    validation: params.validation!,
  };
}

function buildDuplicateResponse(params: {
  scanJobId: string;
  request: UploadRequest;
  invoice: NormalizedInvoice;
  resolvedKind: FinalRecordKind;
  duplicateWarning: string;
  validation: ScanJobRecord['validationResult'];
  classificationHint?: string;
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  aiPreviewOpts?: AiPreviewOpts;
}): UploadApiDuplicateResponse {
  return {
    scanJobId: params.scanJobId,
    status: 'duplicate',
    sourceFileUrl: params.sourceFileUrl ?? null,
    originalFileName: params.originalFileName ?? null,
    mimeType: params.mimeType ?? null,
    saved: false,
    duplicateWarning: params.duplicateWarning,
    aiData: toUploadAiPreview(params.invoice, params.aiPreviewOpts),
    uiType: params.request.type,
    resolvedKind: params.resolvedKind,
    classificationHint: params.classificationHint,
    validation: params.validation!,
  };
}

function buildRejectedResponse(params: {
  scanJobId: string;
  request: UploadRequest;
  invoice: NormalizedInvoice;
  resolvedKind: FinalRecordKind;
  validation: ScanJobRecord['validationResult'];
  classificationHint?: string;
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  aiPreviewOpts?: AiPreviewOpts;
}): UploadApiRejectedResponse {
  const firstIssue = params.validation?.issues?.[0]?.message || 'The uploaded document was rejected';
  return {
    scanJobId: params.scanJobId,
    status: 'rejected',
    sourceFileUrl: params.sourceFileUrl ?? null,
    originalFileName: params.originalFileName ?? null,
    mimeType: params.mimeType ?? null,
    saved: false,
    error: firstIssue,
    aiData: toUploadAiPreview(params.invoice, params.aiPreviewOpts),
    uiType: params.request.type,
    resolvedKind: params.resolvedKind,
    classificationHint: params.classificationHint,
    validation: params.validation!,
  };
}

function buildSuccessResponse(params: {
  scanJobId: string;
  request: UploadRequest;
  invoice: NormalizedInvoice;
  resolvedKind: FinalRecordKind;
  data: UploadApiSuccessResponse['data'];
  validation: ScanJobRecord['validationResult'];
  classificationHint?: string;
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  aiPreviewOpts?: AiPreviewOpts;
}): UploadApiSuccessResponse {
  return {
    scanJobId: params.scanJobId,
    status: params.validation?.status === 'needs_review' ? 'needs_review' : 'approved',
    sourceFileUrl: params.sourceFileUrl ?? null,
    originalFileName: params.originalFileName ?? null,
    mimeType: params.mimeType ?? null,
    type: params.resolvedKind,
    data: params.data,
    aiData: toUploadAiPreview(params.invoice, params.aiPreviewOpts),
    uiType: params.request.type,
    resolvedKind: params.resolvedKind,
    classificationHint: params.classificationHint,
    validation: params.validation!,
  };
}

function buildProcessingResponse(params: {
  scanJobId: string;
  requestType: UploadRequest['type'];
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  message?: string;
}): UploadApiProcessingResponse {
  return {
    scanJobId: params.scanJobId,
    status: 'processing',
    sourceFileUrl: params.sourceFileUrl ?? null,
    originalFileName: params.originalFileName ?? null,
    mimeType: params.mimeType ?? null,
    saved: false,
    uiType: params.requestType,
    message: params.message,
  };
}

function buildFailedResponse(params: {
  scanJobId: string;
  error: string;
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
}): UploadApiFailedResponse {
  return {
    scanJobId: params.scanJobId,
    status: 'failed',
    sourceFileUrl: params.sourceFileUrl ?? null,
    originalFileName: params.originalFileName ?? null,
    mimeType: params.mimeType ?? null,
    saved: false,
    error: params.error,
  };
}

function getClassificationSignal(params: {
  request: UploadRequest;
  rawResult: { provider: string };
  invoice: NormalizedInvoice;
  ownerContext: Awaited<ReturnType<typeof getUploadAnalysisContext>>;
}) {
  if (params.request.type === 'expense') {
    return undefined;
  }

  if (params.rawResult.provider === 'invoice_data_extraction') {
    if (params.invoice.isIncome === false) {
      return false;
    }

    const issuerIsUser = issuerLooksLikeOwner(
      params.invoice.supplierName || '',
      params.invoice.issuerTaxId || undefined,
      params.ownerContext,
    );

    return issuerIsUser ? true : undefined;
  }

  return params.invoice.isIncome ?? undefined;
}

export interface UploadScanOrchestratorDeps {
  uploadService: UploadService;
  storageService: StorageService;
  scanJobs: ScanJobRepository;
  primaryExtraction: PrimaryInvoiceExtractionService;
  normalizationService: InvoiceNormalizationService;
  validationService: InvoiceValidationService;
  persistenceService: InvoicePersistenceService;
  getOwnerContext: typeof getUploadAnalysisContext;
  classifyRecord: typeof canonicalClassifyRecord;
  saveInvoiceHint: typeof saveSupplierInvoiceHint;
  agentPipelineRunner?: typeof runWithAgentPipeline;
  /** Run OCR/persistence after the HTTP response (e.g. Next.js `after` on serverless). Defaults to queueMicrotask. */
  scheduleBackground: (fn: () => void | Promise<void>) => void;
}

export class UploadScanOrchestrator {
  constructor(private readonly deps: UploadScanOrchestratorDeps) {}

  async process(request: UploadRequest): Promise<UploadApiResponse> {
    request = this.withRequestDefaults(request);
    const ownerContext = await this.getOwnerContext(request);

    if (request.scanJobId) {
      return this.resumeScanJob(request, ownerContext);
    }

    const initialized = await this.initializeNewUpload(request, ownerContext);
    if ('response' in initialized) {
      return initialized.response;
    }

    return this.processInitializedUpload(initialized.request, initialized.ownerContext, initialized.prepared, initialized.scanJob);
  }

  async start(request: UploadRequest): Promise<UploadApiResponse> {
    request = this.withRequestDefaults(request);
    const ownerContext = await this.getOwnerContext(request);

    if (request.scanJobId) {
      return this.resumeScanJob(request, ownerContext);
    }

    const initialized = await this.initializeNewUpload(request, ownerContext);
    if ('response' in initialized) {
      return initialized.response;
    }

    this.deps.scheduleBackground(async () => {
      try {
        await this.processInitializedUpload(
          initialized.request,
          initialized.ownerContext,
          initialized.prepared,
          initialized.scanJob,
        );
      } catch (err) {
        logInvoiceProcessing('error', 'background_upload_failed', {
          userId: initialized.request.context.userId,
          scanJobId: initialized.scanJob.id,
          correlationId: initialized.scanJob.pipelineMeta?.correlationId,
          error: redactSensitiveText(err instanceof Error ? err.message : 'Unknown error'),
        });
        await this
          .persistFailureState({
            userId: initialized.request.context.userId,
            scanJobId: initialized.scanJob.id,
            jobSnapshot: initialized.scanJob,
            error: err,
            documentStatus: 'FAILED_FINAL',
            driveStored: Boolean(initialized.scanJob.storageRef),
          })
          .catch((persistErr) => {
            // If this also fails, the job is stuck at its last status forever with
            // no failure marker — log loudly so the stuck-scan sweep (cron) and
            // alerting can catch it instead of it silently vanishing.
            logInvoiceProcessing('error', 'background_upload_failure_state_persist_failed', {
              userId: initialized.request.context.userId,
              scanJobId: initialized.scanJob.id,
              correlationId: initialized.scanJob.pipelineMeta?.correlationId,
              error: redactSensitiveText(
                persistErr instanceof Error ? persistErr.message : 'Unknown error',
              ),
            });
          });
      }
    });

    return buildProcessingResponse({
      scanJobId: initialized.scanJob.id,
      requestType: request.type,
      message: 'Upload accepted. Processing continues in the background.',
    });
  }

  async rerunExisting(params: {
    scanJobId: string;
    type?: UploadRequest['type'];
    context: UploadRequest['context'];
    forceAgentPipeline?: boolean;
  }): Promise<UploadApiResponse> {
    const existing = await this.deps.scanJobs.getById(params.context.userId, params.scanJobId);
    if (!existing) {
      throw new ScanJobResumeError('Scan job not found', 404);
    }

    const prepared = await loadValidatedUploadFileFromScanJob({
      scanJob: existing,
      accessToken: params.context.accessToken,
    });
    if (!prepared) {
      throw new ScanJobResumeError('Original file is unavailable for rescan');
    }

    const ownerContext = await this.getOwnerContext({ context: params.context });
    const storedFileOverride = getStoredFileReferenceFromScanJob(existing);
    const resetJob = await this.deps.scanJobs.update(params.context.userId, existing.id, {
      status: 'uploaded',
      resolvedKind: null,
      providerUsed: {
        ocr: 'pending',
      },
      rawText: null,
      rawProcessingResult: null,
      normalizedInvoice: null,
      validationResult: null,
      errorCode: null,
      errorMessage: null,
      startedAt: new Date(),
      completedAt: null,
      pipelineMeta: this.mergePipelineMeta(existing, {
        documentStatus: 'RECEIVED',
        driveStatus: storedFileOverride?.storageRef ? 'STORED' : 'PENDING',
        extractionStatus: 'PENDING',
        verificationStatus: 'NOT_NEEDED',
        accountingStatus: 'PENDING',
        extractionQuality: null,
        extractionQualityReasons: [],
        processingErrors: [],
        primaryRawResult: null,
        openAiRawResult: null,
        openAiFallbackUsed: false,
      }),
    });

    return this.processInitializedUpload(
      {
        type: params.type || existing.requestedKind || 'auto',
        scanJobId: existing.id,
        overrides: {},
        context: params.context,
      },
      ownerContext,
      prepared,
      resetJob,
      { storedFileOverride, forceAgentPipeline: params.forceAgentPipeline },
    );
  }

  async getStatus(
    context: UploadRequest['context'],
    scanJobId: string,
  ): Promise<UploadApiResponse> {
    const job = await this.deps.scanJobs.getById(context.userId, scanJobId);
    if (!job) {
      throw new ScanJobResumeError('Scan job not found', 404);
    }

    if (job.status === 'pending' || job.status === 'uploaded' || job.status === 'processing' || job.status === 'processed') {
      return buildProcessingResponse({
        scanJobId: job.id,
        requestType: job.requestedKind || 'auto',
        sourceFileUrl: job.sourceFileUrl,
        originalFileName: job.originalFileName,
        mimeType: job.mimeType,
      });
    }

    if (job.status === 'failed' || job.status === 'transient_failure') {
      return buildFailedResponse({
        scanJobId: job.id,
        error: job.errorMessage || 'Document processing failed',
        sourceFileUrl: job.sourceFileUrl,
        originalFileName: job.originalFileName,
        mimeType: job.mimeType,
      });
    }

    const ownerContext = await this.getOwnerContext({ context });

    return this.buildReviewResponseFromJob(
      {
        type: job.requestedKind || 'auto',
        scanJobId: job.id,
        overrides: {},
        context,
      },
      ownerContext,
      job,
    );
  }

  private withRequestDefaults(request: UploadRequest): UploadRequest {
    return {
      ...request,
      overrides: {
        ...request.overrides,
      },
    };
  }

  private async getOwnerContext(request: Pick<UploadRequest, 'context'>) {
    return this.deps.getOwnerContext(request.context.userId, request.context.userName);
  }

  private async initializeNewUpload(
    request: UploadRequest,
    ownerContext: Awaited<ReturnType<typeof getUploadAnalysisContext>>,
  ): Promise<
    | {
        request: UploadRequest;
        ownerContext: Awaited<ReturnType<typeof getUploadAnalysisContext>>;
        prepared: Awaited<ReturnType<UploadService['validateAndPrepare']>>;
        scanJob: ScanJobRecord;
      }
    | { response: UploadApiResponse }
  > {
    if (!request.file && !request.buffer) {
      throw new UploadValidationError('No file or buffer provided');
    }

    logInvoiceProcessing('info', 'upload_received', {
      userId: request.context.userId,
      requestedKind: request.type,
      fileName: request.file?.name || request.fileName || 'unknown',
      fileSize: request.file?.size || request.buffer?.length || 0,
      mimeType: request.file?.type || request.mimeType || 'application/octet-stream',
    });

    const prepared = request.file 
      ? await this.deps.uploadService.validateAndPrepare(request.file)
      : await this.deps.uploadService.validateAndPrepareFromBuffer(
          request.buffer!,
          request.fileName || 'upload',
          request.mimeType || 'application/octet-stream'
        );
    const reusable = await this.deps.scanJobs.findReusableByChecksum(request.context.userId, prepared.checksum);
    if (reusable) {
      if (reusable.status === 'needs_review' && reusable.normalizedInvoice && reusable.validationResult && reusable.resolvedKind) {
        return { response: await this.buildReviewResponseFromJob(request, ownerContext, reusable) };
      }

      if ((reusable.status === 'approved' || reusable.status === 'persisted') && reusable.linkedRecordType && reusable.linkedRecordId) {
        return { response: await this.buildReviewResponseFromJob(request, ownerContext, reusable) };
      }

      throw new UploadValidationError('This file is already being processed');
    }

    this.deps.primaryExtraction.assertConfigured?.();

    const correlationId = crypto.randomUUID();
    const scanJob = await this.deps.scanJobs.create(request.context.userId, {
      source: request.source || 'upload',
      sourceRef: request.sourceRef || null,
      status: 'uploaded',
      requestedKind: request.type,
      originalFileName: prepared.originalFileName,
      mimeType: prepared.mimeType,
      fileSize: prepared.size,
      fileChecksum: prepared.checksum,
      providerUsed: {
        ocr: 'pending',
      },
      taxSessionId: request.taxSessionId,
      pipelineMeta: {
        correlationId,
        documentStatus: 'RECEIVED',
        driveStatus: 'PENDING',
        extractionStatus: 'PENDING',
        verificationStatus: 'NOT_NEEDED',
        accountingStatus: 'PENDING',
        ...request.pipelineMeta,
      },
      startedAt: new Date(),
    });
    logInvoiceProcessing('info', 'scan_job_created', {
      userId: request.context.userId,
      scanJobId: scanJob.id,
      correlationId,
    });

    return { request, ownerContext, prepared, scanJob };
  }

  private mergePipelineMeta(
    job: ScanJobRecord,
    patch: Partial<PipelineMetadata>,
  ): PipelineMetadata {
    const base = job.pipelineMeta || { correlationId: job.id };
    return { ...base, ...patch };
  }

  private async persistFailureState(params: {
    userId: string;
    scanJobId: string;
    jobSnapshot: ScanJobRecord;
    error: unknown;
    documentStatus: DocumentPipelineStatus;
    driveStored: boolean;
  }) {
    const classified = classifyProcessingFailure(params.error);
    const errors = appendProcessingError(params.jobSnapshot.pipelineMeta?.processingErrors, {
      category: classified.category,
      code: classified.code,
      safeMessage: classified.safeMessage,
      provider: 'pipeline',
      stage: 'processing',
    });
    const pipelineMeta = this.mergePipelineMeta(params.jobSnapshot, {
      documentStatus: params.documentStatus,
      processingErrors: errors,
    });
    const retryable = isRetryableCategory(classified.category);
    const status = retryable ? 'transient_failure' : 'failed';
    const sanitizedErrorMessage = redactSensitiveText(
      params.error instanceof Error ? params.error.message : classified.safeMessage,
    );
    await this.deps.scanJobs.update(params.userId, params.scanJobId, {
      status,
      errorCode: classified.code,
      errorMessage: sanitizedErrorMessage,
      completedAt: new Date(),
      pipelineMeta: {
        ...pipelineMeta,
        extractionStatus: 'FAILED',
      },
    });
    logInvoiceProcessing('error', 'failure_reason', {
      userId: params.userId,
      scanJobId: params.scanJobId,
      correlationId: pipelineMeta.correlationId,
      category: classified.category,
      retryable,
      driveStored: params.driveStored,
      error: sanitizedErrorMessage,
    });
  }

  private async processInitializedUpload(
    request: UploadRequest,
    ownerContext: Awaited<ReturnType<typeof getUploadAnalysisContext>>,
    prepared: Awaited<ReturnType<UploadService['validateAndPrepare']>>,
    scanJob: ScanJobRecord,
    options?: {
      storedFileOverride?: StoredFileReference | null;
      forceAgentPipeline?: boolean;
    },
  ): Promise<UploadApiResponse> {
    let job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      status: 'processing',
      pipelineMeta: this.mergePipelineMeta(scanJob, { documentStatus: 'DRIVE_PENDING' }),
    });

    const storedFile = options?.storedFileOverride || await this.deps.storageService.storeUpload(request.context, prepared);

    const driveStored =
      storedFile.provider === 'google_drive' &&
      Boolean(storedFile.storageRef);
    const stagingStored =
      Boolean(storedFile.storageRef) &&
      storedFile.provider !== 'google_drive' &&
      storedFile.provider !== 'none';
    const driveStatus = options?.storedFileOverride
      ? storedFile.storageRef
        ? 'STORED'
        : 'FAILED_RETRYABLE'
      : !request.context.accessToken
      ? 'SKIPPED_NO_TOKEN'
      : driveStored
        ? 'STORED'
        : stagingStored
          ? 'STORED'
          : 'FAILED_RETRYABLE';

    job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      storageProvider: storedFile.provider,
      storageRef: storedFile.storageRef,
      sourceFileUrl: storedFile.sourceFileUrl,
      pipelineMeta: this.mergePipelineMeta(job, {
        driveStatus,
        driveFolderPath: storedFile.driveFolderPath ?? null,
        documentStatus: driveStored || stagingStored ? 'STORED' : 'DRIVE_PENDING',
      }),
    });
    logInvoiceProcessing('info', 'file_stored', {
      userId: request.context.userId,
      scanJobId: scanJob.id,
      correlationId: job.pipelineMeta?.correlationId,
      provider: storedFile.provider,
      storageRef: storedFile.storageRef,
    });

    // ── Agent pipeline override ──────────────────────────────────────────────
    if (options?.forceAgentPipeline) {
      logInvoiceProcessing('info', 'agent_pipeline_forced', {
        userId: request.context.userId,
        scanJobId: scanJob.id,
      });
      return this.runAgentPipeline({
        userId: request.context.userId,
        job,
        request,
        ownerContext,
        rawText: '',
        buffer: prepared.buffer,
        mimeType: prepared.mimeType,
        storedFile,
        scanJobs: this.deps.scanJobs,
        persistenceService: this.deps.persistenceService,
      });
    }

    logInvoiceProcessing('info', 'ocr_started', {
      userId: request.context.userId,
      scanJobId: scanJob.id,
      correlationId: job.pipelineMeta?.correlationId,
    });

    job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      pipelineMeta: this.mergePipelineMeta(job, {
        extractionStatus: 'PENDING',
        documentStatus: 'EXTRACTION_PENDING',
      }),
    });

    let rawResult: RawProcessingResult;
    try {
      rawResult = await this.deps.primaryExtraction.extract({
        buffer: prepared.buffer,
        mimeType: prepared.mimeType,
        fileName: prepared.originalFileName,
        sourceFileUrl: storedFile.sourceFileUrl,
        userName: request.context.userName ?? undefined,
        ownerTaxId: ownerContext.ownerTaxId ?? null,
        ownerNames: ownerContext.userNames,
      });
    } catch (primaryErr) {
      logInvoiceProcessing('warn', 'primary_extraction_failed_trying_agent_fallback', {
        userId: request.context.userId,
        scanJobId: scanJob.id,
        error: primaryErr instanceof Error ? primaryErr.message : 'unknown',
      });

      // Automatic fallback to Agent Pipeline if primary extraction fails
      try {
        return await this.runAgentPipeline({
          userId: request.context.userId,
          job,
          request,
          ownerContext,
          rawText: '',
          buffer: prepared.buffer,
          mimeType: prepared.mimeType,
          storedFile,
          scanJobs: this.deps.scanJobs,
          persistenceService: this.deps.persistenceService,
        });
      } catch (agentErr) {
        await this.persistFailureState({
          userId: request.context.userId,
          scanJobId: scanJob.id,
          jobSnapshot: job,
          error: primaryErr, // Report the original error
          documentStatus: 'EXTRACTION_PRIMARY_FAILED',
          driveStored,
        });
        throw primaryErr;
      }
    }

    logInvoiceProcessing('info', 'ocr_completed', {
      userId: request.context.userId,
      scanJobId: scanJob.id,
      correlationId: job.pipelineMeta?.correlationId,
      confidence: rawResult.confidence,
    });

    job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      // Save rawText immediately after OCR so it survives any downstream failure
      rawText: rawResult.rawText,
      pipelineMeta: this.mergePipelineMeta(job, {
        extractionStatus: 'SUCCESS',
        documentStatus: 'EXTRACTION_PRIMARY_SUCCESS',
        primaryRawResult: rawResult,
      }),
    });

    // ── Agent pipeline (feature-flagged) ──────────────────────────────────────
    // When AGENT_PIPELINE_ENABLED=true, skip the legacy Gemma/normalization/
    // quality-gate flow and run the Router-Worker-Critic pipeline instead.
    if (process.env.AGENT_PIPELINE_ENABLED === 'true') {
      return runWithAgentPipeline({
        userId: request.context.userId,
        job,
        request,
        ownerContext,
        rawText: rawResult.rawText,
        buffer: prepared.buffer,
        mimeType: prepared.mimeType,
        storedFile,
        scanJobs: this.deps.scanJobs,
        persistenceService: this.deps.persistenceService,
      });
    }

    let workingRaw = rawResult;
    let normalized = this.deps.normalizationService.normalize({
      rawResult: workingRaw,
      draft: null, // Gemma removed
      overrides: request.overrides,
    });

    // ── Semantic verification pass ─────────────────────────────────────────────
    // Re-reads raw OCR text to independently confirm/correct key tax fields.
    // High-confidence corrections (>= SEMANTIC_VERIFY_APPLY_THRESHOLD) are applied.
    let verificationCorrections: UploadAiPreview['verificationCorrections'] = undefined;
    try {
      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        pipelineMeta: this.mergePipelineMeta(job, { documentStatus: 'SEMANTIC_VERIFY' }),
      });
      const verifyOut = await documentSemanticVerifyFlow({
        rawText: workingRaw.rawText || '',
        extractedTotalAmount: normalized.totalAmount ?? undefined,
        extractedSupplierName: normalized.supplierName ?? undefined,
        extractedInvoiceNumber: normalized.invoiceNumber ?? undefined,
        extractedVatAmount: normalized.taxAmount ?? undefined,
        extractedWithholdingTax: normalized.withholdingTax ?? undefined,
        extractedSubtotal: normalized.subtotal ?? undefined,
        currency: normalized.currency ?? 'ILS',
      });

      // Apply high-confidence corrections to the normalized invoice
      const applied: UploadAiPreview['verificationCorrections'] = [];
      for (const correction of verifyOut.corrections) {
        if (correction.confidence >= SEMANTIC_VERIFY_APPLY_THRESHOLD) {
          if (correction.field === 'totalAmount' && typeof correction.corrected === 'number') {
            normalized = { ...normalized, totalAmount: correction.corrected };
          } else if (correction.field === 'supplierName' && typeof correction.corrected === 'string') {
            normalized = { ...normalized, supplierName: correction.corrected };
          } else if (correction.field === 'invoiceNumber' && typeof correction.corrected === 'string') {
            normalized = { ...normalized, invoiceNumber: correction.corrected };
          } else if (correction.field === 'vatAmount' && typeof correction.corrected === 'number') {
            normalized = { ...normalized, taxAmount: correction.corrected };
          } else if (correction.field === 'withholdingTax' && typeof correction.corrected === 'number') {
            normalized = { ...normalized, withholdingTax: correction.corrected };
          } else if (correction.field === 'subtotal' && typeof correction.corrected === 'number') {
            normalized = { ...normalized, subtotal: correction.corrected };
          }
          applied.push({
            field: correction.field,
            original: correction.original ?? null,
            corrected: correction.corrected,
            confidence: correction.confidence,
            reason: correction.reason
          });
        }
      }
      if (applied.length > 0) verificationCorrections = applied;
    } catch (verifyErr) {
      logInvoiceProcessing('warn', 'semantic_verify_failed', {
        userId: request.context.userId,
        scanJobId: scanJob.id,
        error: verifyErr instanceof Error ? verifyErr.message : 'unknown',
      });
    }

    const quality = evaluateExtractionQuality(normalized);
    const extractionQuality = quality.decision;
    const finalConfidenceScore = quality.confidenceScore;
    const finalQualityReasons = quality.reasons;

    job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      pipelineMeta: this.mergePipelineMeta(job, {
        extractionQuality,
        extractionQualityReasons: quality.reasons,
        verificationStatus: extractionQuality === 'ACCEPTED' ? 'NOT_NEEDED' : 'PENDING',
      }),
    });

    job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      pipelineMeta: this.mergePipelineMeta(job, { accountingStatus: 'PENDING', documentStatus: 'ACCOUNTING_PENDING' }),
    });

    const resolvedKind = await this.resolveRecordKind(
      request,
      ownerContext,
      workingRaw,
      workingRaw.rawText,
      normalized,
    );
    const issuerIsUser = issuerLooksLikeOwner(
      normalized.supplierName || '',
      normalized.issuerTaxId || undefined,
      ownerContext,
    );
    const hint = classificationHint(request.type, resolvedKind, issuerIsUser);
    const overrides = request.overrides ?? {};

    const initialValidationOutcome = await this.deps.validationService.validate({
      userId: request.context.userId,
      invoice: normalized,
      kind: resolvedKind,
      invoiceNumberSkipped: overrides.invoiceNumberSkipped,
    });
    const autoRepair = await attemptAutoRepairNormalizedInvoice({
      kind: resolvedKind,
      invoice: normalized,
      contentRaw: workingRaw.rawText,
      legacyValidation: initialValidationOutcome.validation,
      recordHints: {
        title: normalized.supplierName,
        recordDate: normalized.invoiceDate,
      },
      provenance: [
        storedFile.provider === 'google_drive'
          ? 'Google Drive source'
          : storedFile.provider === 'firebase_storage'
            ? 'Firebase Storage source'
            : 'Uploaded file',
        ...(workingRaw.rawText ? ['OCR text'] : []),
      ],
    });
    if (autoRepair.autoApplied) {
      normalized = autoRepair.invoice;
    }
    const validationOutcome = autoRepair.autoApplied
      ? await this.deps.validationService.validate({
          userId: request.context.userId,
          invoice: normalized,
          kind: resolvedKind,
          invoiceNumberSkipped: overrides.invoiceNumberSkipped,
        })
      : initialValidationOutcome;

    // ── Document summary generation ────────────────────────────────────────────
    // Generate a Hebrew/English tax summary for display and export.
    // Non-fatal: pipeline continues even if summary fails.
    let documentSummary: string | null = null;
    try {
      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        pipelineMeta: this.mergePipelineMeta(job, { documentStatus: 'SUMMARIZING' }),
      });
      const summaryOut = await documentSummaryFlow({
        rawText: workingRaw.rawText || '',
        supplierName: normalized.supplierName ?? undefined,
        documentType: normalized.documentType ?? undefined,
        totalAmount: normalized.totalAmount ?? undefined,
        vatAmount: normalized.taxAmount ?? undefined,
        subtotal: normalized.subtotal ?? undefined,
        withholdingTax: normalized.withholdingTax ?? undefined,
        invoiceNumber: normalized.invoiceNumber ?? undefined,
        invoiceDate: normalized.invoiceDate ?? undefined,
        currency: normalized.currency ?? undefined,
        supplierTaxId: normalized.issuerTaxId ?? undefined,
        category: normalized.category ?? undefined,
        isIncome: resolvedKind === 'invoice',
      });
      documentSummary = summaryOut.summaryHe;
    } catch (summaryErr) {
      logInvoiceProcessing('warn', 'summary_generation_failed', {
        userId: request.context.userId,
        scanJobId: scanJob.id,
        error: summaryErr instanceof Error ? summaryErr.message : 'unknown',
      });
    }

    const ocrLabel = workingRaw.provider;
    job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      status: 'processed',
      resolvedKind,
      rawText: workingRaw.rawText,
      rawProcessingResult: workingRaw,
      normalizedInvoice: normalized,
      validationResult: validationOutcome.validation,
      summary: documentSummary,
      providerUsed: {
        ocr: ocrLabel,
        postProcess: 'none',
      },
    });
    logInvoiceProcessing('info', 'validation_completed', {
      userId: request.context.userId,
      scanJobId: scanJob.id,
      validationStatus: validationOutcome.validation.status,
    });

    if (job.pipelineMeta?.documentStatus === 'NEEDS_MANUAL_REVIEW') {
      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        status: 'needs_review',
      });
      return buildNeedsInputResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind,
        validation: job.validationResult,
        missing: validationOutcome.missing,
        hintInvoiceNumber: validationOutcome.hintInvoiceNumber,
        classificationHint: hint,
        aiPreviewOpts: { summary: documentSummary, verificationCorrections },
      });
    }

    if (validationOutcome.missing.totalAmount || validationOutcome.missing.invoiceNumber) {
      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        status: 'needs_review',
        pipelineMeta: this.mergePipelineMeta(job, { documentStatus: 'NEEDS_MANUAL_REVIEW' }),
      });
      return buildNeedsInputResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind,
        validation: job.validationResult,
        missing: validationOutcome.missing,
        hintInvoiceNumber: validationOutcome.hintInvoiceNumber,
        classificationHint: hint,
        aiPreviewOpts: { summary: documentSummary, verificationCorrections },
      });
    }

    if (validationOutcome.duplicateWarning && !overrides.forceSave) {
      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        status: 'needs_review',
      });
      return buildDuplicateResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind,
        duplicateWarning: validationOutcome.duplicateWarning,
        validation: job.validationResult,
        classificationHint: hint,
        aiPreviewOpts: { summary: documentSummary, verificationCorrections },
      });
    }

    if (validationOutcome.validation.status === 'rejected') {
      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        status: 'rejected',
        completedAt: new Date(),
        pipelineMeta: this.mergePipelineMeta(job, {
          documentStatus: 'FAILED_FINAL',
          accountingStatus: 'BLOCKED',
        }),
      });
      logInvoiceProcessing('warn', 'final_status_assigned', {
        userId: request.context.userId,
        scanJobId: scanJob.id,
        status: 'rejected',
      });
      return buildRejectedResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind,
        validation: job.validationResult,
        classificationHint: hint,
        aiPreviewOpts: { summary: documentSummary, verificationCorrections },
      });
    }

    if (request.deferPersistenceUntilApproval) {
      const candidateStatus = validationOutcome.validation.status === 'approved'
        ? 'ready_for_user_approval'
        : validationOutcome.validation.status;
      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        status: candidateStatus,
        completedAt: new Date(),
        pipelineMeta: this.mergePipelineMeta(job, {
          documentStatus: validationOutcome.validation.status === 'approved' ? 'COMPLETED' : 'NEEDS_MANUAL_REVIEW',
          accountingStatus: 'BLOCKED',
        }),
      });
      return buildSuccessResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind,
        data: {},
        validation: job.validationResult,
        classificationHint: hint,
        sourceFileUrl: job.sourceFileUrl,
        originalFileName: job.originalFileName,
        mimeType: job.mimeType,
        aiPreviewOpts: { summary: documentSummary, verificationCorrections },
      });
    }

    let persistError: unknown = null;
    try {
      const persisted = await persistUploadedRecord(
        {
          userId: request.context.userId,
          kind: resolvedKind,
          invoice: normalized,
          rawText: workingRaw.rawText,
          summary: documentSummary,
          storedFile,
          validation: validationOutcome.validation,
          existingRecordId:
            scanJob.linkedRecordType === resolvedKind
              ? scanJob.linkedRecordId
              : null,
          taxSessionId: job.taxSessionId,
          fileChecksum: prepared.checksum || null,
          gmailMessageId: job.pipelineMeta?.gmailMessageId,
          gmailAttachmentId: job.pipelineMeta?.gmailAttachmentId,
        },
        this.deps.persistenceService,
      );

      if (overrides.manualInvoiceNumber?.trim()) {
        await this.deps.saveInvoiceHint(
          request.context.userId,
          normalized.supplierName,
          normalized.issuerTaxId,
          overrides.manualInvoiceNumber.trim(),
        );
      }

      // Auto-approval: if enabled and document scores high enough, approve without manual review
      if (validationOutcome.validation.status !== 'approved') {
        try {
          const settings = (await getSettingsFirebase(request.context.userId)) as Record<string, unknown> | null;
          const autoApprovalEnabled = Boolean(settings?.autoApprovalEnabled);
          const threshold = typeof settings?.autoApprovalThreshold === 'number'
            ? settings.autoApprovalThreshold
            : 90;
          const hasHardBlock = finalQualityReasons.some((r) => HARD_BLOCK_REASONS.has(r));

          if (autoApprovalEnabled && !hasHardBlock && finalConfidenceScore >= threshold) {
            const recordId = recordIdFromPersistedData(persisted.data);
            if (recordId) {
              if (resolvedKind === 'invoice') {
                await updateInvoiceFirebase(request.context.userId, recordId, { aiStatus: 'PROCESSED' });
              } else {
                await updateExpenseFirebase(request.context.userId, recordId, { aiStatus: 'PROCESSED' });
              }
              logInvoiceProcessing('info', 'auto_approved', {
                userId: request.context.userId,
                scanJobId: scanJob.id,
                recordId,
                confidenceScore: finalConfidenceScore,
                threshold,
              });
            }
          }
        } catch (autoApproveErr) {
          // Non-critical — don't fail the whole pipeline
          logInvoiceProcessing('warn', 'auto_approval_failed', {
            userId: request.context.userId,
            scanJobId: scanJob.id,
            error: redactSensitiveText(autoApproveErr instanceof Error ? autoApproveErr.message : 'unknown'),
          });
        }
      }

      job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
        status: validationOutcome.validation.status === 'approved' ? 'persisted' : validationOutcome.validation.status,
        linkedRecordType: persisted.type,
        linkedRecordId: recordIdFromPersistedData(persisted.data),
        completedAt: new Date(),
        pipelineMeta: this.mergePipelineMeta(job, {
          documentStatus: 'COMPLETED',
          accountingStatus: 'DONE',
        }),
      });
      logInvoiceProcessing('info', 'final_status_assigned', {
        userId: request.context.userId,
        scanJobId: scanJob.id,
        status: job.status,
        recordType: persisted.type,
        recordId: job.linkedRecordId,
      });

      // Additive: fire-and-forget VAT recalculation after successful document persistence
      void (async () => {
        try {
          const { onDocumentChange } = await import('@/lib/documents/document-change-handler');
          const persistedId = recordIdFromPersistedData(persisted.data);
          const persistedDate = String(normalized.invoiceDate || new Date().toISOString());
          await onDocumentChange({
            type: 'created',
            kind: persisted.type === 'invoice' ? 'invoice' : 'expense',
            userId: request.context.userId,
            entityId: persistedId,
            date: persistedDate,
          });
        } catch {
          // Non-critical — document is already saved
        }
      })();

      return buildSuccessResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind,
        data: persisted.data,
        validation: job.validationResult,
        classificationHint: hint,
        aiPreviewOpts: { summary: documentSummary, verificationCorrections },
      });
    } catch (err) {
      persistError = err;
    }

    const classified = classifyProcessingFailure(persistError);
    const errors = appendProcessingError(job.pipelineMeta?.processingErrors, {
      category: classified.category,
      code: classified.code,
      safeMessage: classified.safeMessage,
      provider: 'persistence',
      stage: 'accounting',
    });
    const retryable = isRetryableCategory(classified.category);
    const status = retryable ? 'transient_failure' : 'failed';
    const sanitizedErrorMessage = redactSensitiveText(
      persistError instanceof Error ? persistError.message : classified.safeMessage,
    );
    job = await this.deps.scanJobs.update(request.context.userId, scanJob.id, {
      status,
      errorCode: classified.code,
      errorMessage: sanitizedErrorMessage,
      pipelineMeta: this.mergePipelineMeta(job, {
        documentStatus: retryable ? 'FAILED_RETRYABLE' : 'FAILED_FINAL',
        accountingStatus: 'BLOCKED',
        processingErrors: errors,
      }),
    });
    logInvoiceProcessing('error', 'persistence_failed', {
      userId: request.context.userId,
      scanJobId: scanJob.id,
      correlationId: job.pipelineMeta?.correlationId,
      retryable,
    });
    throw persistError instanceof Error ? persistError : new InvoiceProcessingError(
      classified.code,
      classified.safeMessage,
      500,
    );
  }

  private runAgentPipeline(params: Parameters<typeof runWithAgentPipeline>[0]) {
    return (this.deps.agentPipelineRunner ?? runWithAgentPipeline)(params);
  }

  private async resumeScanJob(
    request: UploadRequest,
    ownerContext: Awaited<ReturnType<typeof getUploadAnalysisContext>>,
  ): Promise<UploadApiResponse> {
    const existing = await this.deps.scanJobs.getById(request.context.userId, request.scanJobId!);
    if (!existing) {
      throw new ScanJobResumeError('Scan job not found', 404);
    }

    if (!existing.normalizedInvoice || !existing.validationResult || !existing.resolvedKind) {
      throw new ScanJobResumeError('Scan job cannot be resumed');
    }

    if (existing.status !== 'needs_review') {
      throw new ScanJobResumeError('Only review jobs can be resumed');
    }

    const normalized = {
      ...existing.normalizedInvoice,
    };
    const overrides = request.overrides ?? {};
    if (overrides.manualTotalAmount != null && overrides.manualTotalAmount > 0) {
      normalized.totalAmount = overrides.manualTotalAmount;
    }
    if (overrides.manualInvoiceNumber?.trim()) {
      normalized.invoiceNumber = overrides.manualInvoiceNumber.trim();
    } else if (overrides.invoiceNumberSkipped) {
      normalized.invoiceNumber = null;
    }

    const hint = classificationHint(
      request.type,
      existing.resolvedKind,
      issuerLooksLikeOwner(
        normalized.supplierName || '',
        normalized.issuerTaxId || undefined,
        ownerContext,
      ),
    );

    const validationOutcome = await this.deps.validationService.validate({
      userId: request.context.userId,
      invoice: normalized,
      kind: existing.resolvedKind,
      invoiceNumberSkipped: overrides.invoiceNumberSkipped,
    });

    let job = await this.deps.scanJobs.update(request.context.userId, existing.id, {
      normalizedInvoice: normalized,
      validationResult: validationOutcome.validation,
    });

    if (validationOutcome.missing.totalAmount || validationOutcome.missing.invoiceNumber) {
      return buildNeedsInputResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind: existing.resolvedKind,
        validation: job.validationResult,
        missing: validationOutcome.missing,
        hintInvoiceNumber: validationOutcome.hintInvoiceNumber,
        classificationHint: hint,
      });
    }

    if (validationOutcome.duplicateWarning && !overrides.forceSave) {
      return buildDuplicateResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind: existing.resolvedKind,
        duplicateWarning: validationOutcome.duplicateWarning,
        validation: job.validationResult,
        classificationHint: hint,
      });
    }

    if (validationOutcome.validation.status === 'rejected') {
      job = await this.deps.scanJobs.update(request.context.userId, existing.id, {
        status: 'rejected',
        completedAt: new Date(),
      });
      return buildRejectedResponse({
        scanJobId: job.id,
        request,
        invoice: normalized,
        resolvedKind: existing.resolvedKind,
        validation: job.validationResult,
        classificationHint: hint,
      });
    }

    const persisted = await persistUploadedRecord(
      {
        userId: request.context.userId,
        kind: existing.resolvedKind,
        invoice: normalized,
        rawText: existing.rawText || '',
        storedFile: {
          provider: existing.storageProvider || 'none',
          fileName: existing.originalFileName || 'upload',
          mimeType: existing.mimeType || 'application/pdf',
          storageRef: existing.storageRef,
          sourceFileUrl: existing.sourceFileUrl,
        } satisfies StoredFileReference,
        validation: validationOutcome.validation,
        existingRecordId:
          existing.linkedRecordType === existing.resolvedKind
            ? existing.linkedRecordId
            : null,
      },
      this.deps.persistenceService,
    );

    if (overrides.manualInvoiceNumber?.trim()) {
      await this.deps.saveInvoiceHint(
        request.context.userId,
        normalized.supplierName,
        normalized.issuerTaxId,
        overrides.manualInvoiceNumber.trim(),
      );
    }

    job = await this.deps.scanJobs.update(request.context.userId, existing.id, {
      status: validationOutcome.validation.status,
      linkedRecordType: persisted.type,
      linkedRecordId: recordIdFromPersistedData(persisted.data),
      completedAt: new Date(),
    });

    // Additive: fire-and-forget VAT recalculation after re-persisting an existing job
    void (async () => {
      try {
        const { onDocumentChange } = await import('@/lib/documents/document-change-handler');
        const persistedId = recordIdFromPersistedData(persisted.data);
        const persistedDate = String(normalized.invoiceDate || new Date().toISOString());
        await onDocumentChange({
          type: 'updated',
          kind: persisted.type === 'invoice' ? 'invoice' : 'expense',
          userId: request.context.userId,
          entityId: persistedId,
          date: persistedDate,
        });
      } catch {
        // Non-critical — document is already saved
      }
    })();

    return buildSuccessResponse({
      scanJobId: job.id,
      request,
      invoice: normalized,
      resolvedKind: existing.resolvedKind,
      data: persisted.data,
      validation: job.validationResult,
      classificationHint: hint,
    });
  }

  private async resolveRecordKind(
    request: UploadRequest,
    ownerContext: Awaited<ReturnType<typeof getUploadAnalysisContext>>,
    rawResult: { provider: string },
    rawText: string,
    normalized: NormalizedInvoice,
  ): Promise<FinalRecordKind> {
    if (request.type === 'invoice') {
      return 'invoice';
    }

    const classifyResult = await this.deps.classifyRecord({
      senderName: normalized.supplierName || '',
      senderTaxId: normalized.issuerTaxId || undefined,
      issuerName: normalized.issuerName ?? undefined,
      recipientName: normalized.recipientName ?? undefined,
      recipientTaxId: normalized.recipientTaxId ?? undefined,
      isIncome: getClassificationSignal({
        request,
        rawResult,
        invoice: normalized,
        ownerContext,
      }),
      rawText,
      ctx: ownerContext,
      userId: request.context.userId,
      expenseUiSelected: request.type === 'expense',
    });

    return classifyResult === 'income' ? 'invoice' : 'expense';
  }

  private async buildReviewResponseFromJob(
    request: UploadRequest,
    ownerContext: Awaited<ReturnType<typeof getUploadAnalysisContext>>,
    job: ScanJobRecord,
  ): Promise<UploadApiResponse> {
    const invoice = job.normalizedInvoice;

    if (!invoice) {
      // If we have a linked record, we can still return success if the data is there
      if (job.linkedRecordType && job.linkedRecordId) {
        const persistedRecord = await this.deps.persistenceService.getPersistedRecord(
          request.context.userId,
          job.linkedRecordType,
          job.linkedRecordId,
        );

        if (persistedRecord) {
          // Attempt to reconstruct a minimal invoice for the UI response
          const minimalInvoice: NormalizedInvoice = {
            documentType: 'invoice',
            language: 'mixed',
            supplierName: (persistedRecord.senderName as string) || (persistedRecord.description as string) || null,
            issuerName: (persistedRecord.senderName as string) || null,
            recipientName: (persistedRecord.recipientName as string) || null,
            recipientTaxId: (persistedRecord.recipientTaxId as string) || null,
            invoiceNumber: (persistedRecord.invoiceNumber as string) || null,
            invoiceDate: (persistedRecord.date as string) || null,
            currency: (persistedRecord.currency as string) || 'ILS',
            subtotal: (persistedRecord.amount as number) || null,
            taxAmount: (persistedRecord.vat as number) || null,
            totalAmount: (persistedRecord.totalAmount as number) || null,
            withholdingTax: (persistedRecord.withholdingTax as number) || null,
            issuerTaxId: (persistedRecord.senderTaxId as string) || (persistedRecord.supplierTaxId as string) || null,
            category: (persistedRecord.category as string) || null,
            branch: (persistedRecord.branch as string) || null,
            address: (persistedRecord.address as string) || null,
            lineItems: [],
            serviceDescription: (persistedRecord.serviceDescription as string) || null,
            paymentDetails: null,
            confidence: { ocr: 0.9, postProcess: 0.9 },
            issues: [],
            isIncome: job.linkedRecordType === 'invoice',
          };

          return buildSuccessResponse({
            scanJobId: job.id,
            request,
            invoice: minimalInvoice,
            resolvedKind: job.linkedRecordType,
            data: persistedRecord,
            validation: job.validationResult,
            classificationHint: undefined,
          });
        }
      }

      // If no data is available at all, return a failed response instead of crashing
      return {
        scanJobId: job.id,
        status: 'failed',
        saved: false,
        error: 'Scan job data is missing or corrupted. Please try uploading again.',
      } satisfies UploadApiFailedResponse;
    }

    const hint = classificationHint(
      request.type,
      job.resolvedKind!,
      issuerLooksLikeOwner(
        invoice.supplierName || '',
        invoice.issuerTaxId || undefined,
        ownerContext,
      ),
    );

    // Row already persisted: status polling must return success, not pre-save duplicate/missing gates.
    if (job.linkedRecordType && job.linkedRecordId) {
      const persistedRecord = await this.deps.persistenceService.getPersistedRecord(
        request.context.userId,
        job.linkedRecordType,
        job.linkedRecordId,
      );

      if (persistedRecord) {
        return buildSuccessResponse({
          scanJobId: job.id,
          request,
          invoice,
          resolvedKind: job.linkedRecordType,
          data: persistedRecord,
          validation: job.validationResult,
          classificationHint: hint,
          sourceFileUrl: job.sourceFileUrl,
          originalFileName: job.originalFileName,
          mimeType: job.mimeType,
        });
      }
    }

    const missing = {
      totalAmount: Boolean(job.validationResult?.issues?.some((issue) => issue.code === 'missing_total_amount')),
      invoiceNumber: Boolean(job.validationResult?.issues?.some((issue) => issue.code === 'missing_invoice_number')),
    };

    if (missing.totalAmount || missing.invoiceNumber) {
      return buildNeedsInputResponse({
        scanJobId: job.id,
        request,
        invoice,
        resolvedKind: job.resolvedKind!,
        validation: job.validationResult,
        missing,
        hintInvoiceNumber: null,
        classificationHint: hint,
        sourceFileUrl: job.sourceFileUrl,
        originalFileName: job.originalFileName,
        mimeType: job.mimeType,
      });
    }

    const duplicateWarning =
      job.validationResult?.warnings?.find((warning) => warning.code === 'duplicate_invoice_number' || warning.code === 'near_duplicate')
        ?.message || null;
    if (duplicateWarning) {
      return buildDuplicateResponse({
        scanJobId: job.id,
        request,
        invoice,
        resolvedKind: job.resolvedKind!,
        duplicateWarning,
        validation: job.validationResult,
        classificationHint: hint,
        sourceFileUrl: job.sourceFileUrl,
        originalFileName: job.originalFileName,
        mimeType: job.mimeType,
      });
    }

    return buildRejectedResponse({
      scanJobId: job.id,
      request,
      invoice,
      resolvedKind: job.resolvedKind!,
      validation: job.validationResult,
      classificationHint: hint,
      sourceFileUrl: job.sourceFileUrl,
      originalFileName: job.originalFileName,
      mimeType: job.mimeType,
    });
  }
}

const defaultScheduleBackground: UploadScanOrchestratorDeps['scheduleBackground'] = (fn) => {
  queueMicrotask(() => {
    void Promise.resolve(fn()).catch((e) => {
      console.error('[upload] background task error:', e);
    });
  });
};

export type CreateUploadScanOrchestratorOptions = {
  scheduleBackground?: UploadScanOrchestratorDeps['scheduleBackground'];
};

export function createUploadScanOrchestrator(options?: CreateUploadScanOrchestratorOptions) {
  return new UploadScanOrchestrator({
    uploadService: new UploadService(),
    storageService: new StorageService(),
    scanJobs: new ScanJobRepository(),
    primaryExtraction: new PrimaryInvoiceExtractionService(),
    normalizationService: new InvoiceNormalizationService(),
    validationService: new InvoiceValidationService(),
    persistenceService: new InvoicePersistenceService(),
    getOwnerContext: getUploadAnalysisContext,
    classifyRecord: canonicalClassifyRecord,
    saveInvoiceHint: saveSupplierInvoiceHint,
    scheduleBackground: options?.scheduleBackground ?? defaultScheduleBackground,
  });
}

export async function processGmailAttachmentAsScanJob(params: {
  userId: string;
  taxSessionId?: string;
  messageId: string;
  attachmentId: string;
  filename: string;
  mimeType: string;
  data: Buffer;
  metadata?: {
    gmailMessageId: string;
    gmailThreadId: string;
    subject?: string;
    from?: string;
    date?: string;
    triageHint?: any;
  };
  context?: {
    userId: string;
    userName?: string | null;
    accessToken?: string;
  };
  orchestrator: UploadScanOrchestrator;
}): Promise<UploadApiResponse> {
  return params.orchestrator.start({
    type: 'auto',
    buffer: params.data,
    fileName: params.filename,
    mimeType: params.mimeType,
    source: 'gmail',
    sourceRef: `gmail:${params.messageId}:${params.attachmentId}`,
    taxSessionId: params.taxSessionId,
    pipelineMeta: {
      gmailMessageId: params.metadata?.gmailMessageId,
      gmailThreadId: params.metadata?.gmailThreadId,
      gmailAttachmentId: params.attachmentId,
      gmailTriageHint: params.metadata?.triageHint,
    },
    context: {
      userId: params.userId,
      userName: params.context?.userName,
      accessToken: params.context?.accessToken,
    },
  });
}
