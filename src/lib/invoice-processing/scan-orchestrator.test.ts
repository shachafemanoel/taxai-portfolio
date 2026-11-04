import test from 'node:test';
import assert from 'node:assert/strict';
import { UploadScanOrchestrator } from '@/lib/invoice-processing/scan-orchestrator';
import { OcrProviderError, ProviderConfigurationError } from '@/lib/invoice-processing/errors';
import type {
  FinalRecordKind,
  NormalizedInvoice,
  RawProcessingResult,
  ScanJobRecord,
  ScanJobStatus,
  StoredFileReference,
  UploadApiResponse,
  UploadRequest,
  ValidationMessage,
  ValidationResult,
} from '@/lib/invoice-processing/types';

function clone<T>(value: T): T {
  return structuredClone(value);
}

function makeFile(name = 'invoice.pdf', type = 'application/pdf') {
  return new File([Buffer.from('invoice-binary')], name, { type });
}

function createPreparedFile(overrides: Partial<{
  originalFileName: string;
  mimeType: string;
  size: number;
  checksum: string;
}> = {}) {
  return {
    buffer: Buffer.from('prepared-file'),
    mimeType: overrides.mimeType || 'application/pdf',
    originalFileName: overrides.originalFileName || 'invoice.pdf',
    normalizedFileName: 'invoice-abcdef123456.pdf',
    extension: 'pdf',
    size: overrides.size || 1024,
    checksum: overrides.checksum || 'checksum-1',
  };
}

function createStoredFile(): StoredFileReference {
  return {
    provider: 'firebase_storage',
    fileName: 'invoice-abcdef123456.pdf',
    mimeType: 'application/pdf',
    storageRef: 'uploads/invoice-abcdef123456.pdf',
    sourceFileUrl: 'https://storage.example/invoice-abcdef123456.pdf',
  };
}

function createRawResult(): RawProcessingResult {
  return {
    rawText: 'Invoice text',
    provider: 'invoice_data_extraction',
    detectedDocumentType: 'invoice',
    extractedFields: { supplier_name: 'Acme Ltd' },
    tables: [],
    confidence: 0.92,
    sourceFileUrl: 'https://storage.example/invoice-abcdef123456.pdf',
  };
}

function createInvoice(overrides: Partial<NormalizedInvoice> = {}): NormalizedInvoice {
  return {
    documentType: 'invoice',
    language: 'he',
    supplierName: 'Acme Ltd',
    issuerName: null,
    recipientName: null,
    recipientTaxId: null,
    invoiceNumber: 'INV-1',
    invoiceDate: '2026-03-01',
    currency: 'ILS',
    subtotal: 100,
    taxAmount: 18,
    totalAmount: 118,
    withholdingTax: null,
    issuerTaxId: '512345678',
    category: 'office',
    serviceDescription: null,
    paymentDetails: null,
    lineItems: [],
    branch: null,
    address: null,
    confidence: {
      ocr: 0.91,
      postProcess: 0.88,
    },
    issues: [],
    isIncome: true,
    ...overrides,
  };
}

function createValidationOutcome(
  invoice: NormalizedInvoice,
  invoiceNumberSkipped = false,
): {
  validation: ValidationResult;
  missing: { totalAmount: boolean; invoiceNumber: boolean };
  duplicateWarning: string | null;
  hintInvoiceNumber: string | null;
} {
  const issues: ValidationMessage[] = [];
  const warnings: ValidationMessage[] = [];

  const missing = {
    totalAmount: !invoice.totalAmount || invoice.totalAmount <= 0,
    invoiceNumber: !invoice.invoiceNumber && !invoiceNumberSkipped,
  };

  if (missing.totalAmount) {
    issues.push({ code: 'missing_total_amount', message: 'Missing or invalid total amount' });
  }
  if (missing.invoiceNumber) {
    issues.push({ code: 'missing_invoice_number', message: 'Missing invoice number' });
  }
  if (invoice.documentType === 'other') {
    issues.push({
      code: 'unsupported_document_type',
      message: 'The uploaded document is not an invoice, receipt, or credit note',
    });
  }
  if (invoice.currency === 'GBP') {
    issues.push({ code: 'unsupported_currency', message: 'Unsupported currency: GBP' });
  }
  if (typeof invoice.confidence.ocr === 'number' && invoice.confidence.ocr < 0.55) {
    issues.push({ code: 'low_ocr_confidence', message: 'OCR confidence is low' });
  }
  if (invoice.invoiceNumber === 'DUP-1') {
    warnings.push({
      code: 'duplicate_invoice_number',
      message: `חשבונית מספר ${invoice.invoiceNumber} של ${invoice.supplierName} כבר קיימת`,
    });
  }

  let status: ValidationResult['status'] = 'approved';
  if (issues.some((issue) => issue.code === 'unsupported_document_type' || issue.code === 'unsupported_currency')) {
    status = 'rejected';
  } else if (issues.length > 0 || warnings.length > 0) {
    status = 'needs_review';
  }

  return {
    validation: {
      status,
      issues,
      warnings,
    },
    missing,
    duplicateWarning:
      warnings.find((warning) => warning.code === 'duplicate_invoice_number')?.message || null,
    hintInvoiceNumber: 'HINT-1001',
  };
}

class InMemoryScanJobs {
  private seq = 1;
  readonly jobs = new Map<string, ScanJobRecord>();

  seed(job: ScanJobRecord) {
    this.jobs.set(job.id, clone(job));
  }

  async create(userId: string, data: Partial<ScanJobRecord>): Promise<ScanJobRecord> {
    const id = `job_${this.seq++}`;
    const now = new Date();
    const record: ScanJobRecord = {
      id,
      userId,
      source: 'upload',
      sourceRef: null,
      status: (data.status as ScanJobStatus) || 'pending',
      requestedKind: data.requestedKind || null,
      resolvedKind: data.resolvedKind || null,
      originalFileName: data.originalFileName || null,
      mimeType: data.mimeType || null,
      fileSize: data.fileSize || null,
      fileChecksum: data.fileChecksum || null,
      storageProvider: data.storageProvider || null,
      storageRef: data.storageRef || null,
      sourceFileUrl: data.sourceFileUrl || null,
      providerUsed: data.providerUsed || null,
      rawText: data.rawText || null,
      rawProcessingResult: data.rawProcessingResult || null,
      normalizedInvoice: data.normalizedInvoice || null,
      validationResult: data.validationResult || null,
      linkedRecordType: data.linkedRecordType || null,
      linkedRecordId: data.linkedRecordId || null,
      errorCode: data.errorCode || null,
      errorMessage: data.errorMessage || null,
      pipelineMeta: data.pipelineMeta ?? null,
      summary: data.summary ?? null,
      startedAt: data.startedAt || null,
      completedAt: data.completedAt || null,
      createdAt: now,
      updatedAt: now,
    };

    this.jobs.set(id, clone(record));
    return clone(record);
  }

  async getById(userId: string, scanJobId: string): Promise<ScanJobRecord | null> {
    const record = this.jobs.get(scanJobId);
    if (!record || record.userId !== userId) return null;
    return clone(record);
  }

  async update(
    userId: string,
    scanJobId: string,
    patch: Partial<ScanJobRecord>,
  ): Promise<ScanJobRecord> {
    const existing = this.jobs.get(scanJobId);
    if (!existing || existing.userId !== userId) {
      throw new Error('Scan job not found');
    }

    const updated = {
      ...existing,
      ...patch,
      updatedAt: new Date(),
    };
    this.jobs.set(scanJobId, clone(updated));
    return clone(updated);
  }

  async findReusableByChecksum(userId: string, checksum: string): Promise<ScanJobRecord | null> {
    const matching = [...this.jobs.values()]
      .filter(
        (job) =>
          job.userId === userId &&
          job.fileChecksum === checksum &&
          ['uploaded', 'processing', 'needs_review', 'transient_failure'].includes(job.status),
      )
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    return matching[0] ? clone(matching[0]) : null;
  }
}

function createDependencies(options: Partial<{
  preparedFile: ReturnType<typeof createPreparedFile>;
  storedFile: StoredFileReference;
  rawResult: RawProcessingResult;
  normalizedInvoice: NormalizedInvoice;
  persistenceKind: FinalRecordKind;
  documentAiConfigError: Error;
  documentAiError: Error;
  agentPipelineError: Error;
  classifyRecord: (input: { isIncome?: boolean }) => Promise<'income' | 'expense'>;
}> = {}) {
  const preparedFile = options.preparedFile || createPreparedFile();
  const storedFile = options.storedFile || createStoredFile();
  const rawResult = options.rawResult || createRawResult();
  const normalizedInvoice = options.normalizedInvoice || createInvoice();
  const persistenceKind = options.persistenceKind || 'invoice';
  const scanJobs = new InMemoryScanJobs();
  const deletedFiles: StoredFileReference[] = [];
  const persistedRecords = new Map<string, Record<string, unknown>>();
  let persistedSeq = 1;
  let documentAiCalls = 0;
  let storageCalls = 0;
  let saveHintCalls = 0;

  const deps = {
    uploadService: {
      async validateAndPrepare() {
        return clone(preparedFile);
      },
    },
    storageService: {
      async storeUpload() {
        storageCalls += 1;
        return clone(storedFile);
      },
      async deleteStoredFile(_: UploadRequest['context'], file: StoredFileReference | null) {
        if (file) {
          deletedFiles.push(clone(file));
        }
      },
    },
    scanJobs,
    primaryExtraction: {
      assertConfigured() {
        if (options.documentAiConfigError) {
          throw options.documentAiConfigError;
        }
      },
      async extract() {
        documentAiCalls += 1;
        if (options.documentAiError) {
          throw options.documentAiError;
        }
        return clone(rawResult);
      },
    },
    openAiInvoice: {
      assertConfigured() {},
      async extract() {
        throw new Error('OpenAI not used in this test');
      },
    },
    geminiInvoice: {
      assertConfigured() {},
      async extract() {
        throw new Error('Gemini invoice not used in this test');
      },
    },
    gemmaInvoice: {
      assertConfigured() {},
      async extract() {
        throw new Error('Gemma invoice not used in this test');
      },
    },
    gemma: {
      async postProcess() {
        return null;
      },
    },
    normalizationService: {
      normalize() {
        return clone(normalizedInvoice);
      },
    },
    validationService: {
      async validate(params: {
        invoice: NormalizedInvoice;
        invoiceNumberSkipped?: boolean;
      }) {
        return createValidationOutcome(params.invoice, params.invoiceNumberSkipped);
      },
    },
    persistenceService: {
      async persist(params: {
        kind: FinalRecordKind;
        invoice: NormalizedInvoice;
        rawText: string;
        storedFile: StoredFileReference | null;
        validation: ValidationResult;
      }) {
        const id = `${params.kind}_${persistedSeq++}`;
        const record = {
          id,
          kind: params.kind,
          supplierName: params.invoice.supplierName,
          totalAmount: params.invoice.totalAmount,
          rawText: params.rawText,
          storageRef: params.storedFile?.storageRef || null,
          status: params.validation.status,
        };
        persistedRecords.set(`${params.kind}:${id}`, record);
        return {
          type: params.kind,
          data: record,
        };
      },
      async getPersistedRecord(
        _userId: string,
        kind: FinalRecordKind,
        recordId: string,
      ): Promise<Record<string, unknown> | null> {
        return persistedRecords.get(`${kind}:${recordId}`) || null;
      },
    },
    agentPipelineRunner: async (params: {
      job: ScanJobRecord;
      request: UploadRequest;
      rawText: string;
      storedFile: StoredFileReference;
      persistenceService: {
        persist: (input: {
          kind: FinalRecordKind;
          invoice: NormalizedInvoice;
          rawText: string;
          storedFile: StoredFileReference | null;
          validation: ValidationResult;
        }) => Promise<{ type: FinalRecordKind; data: Record<string, unknown> }>;
      };
    }): Promise<UploadApiResponse> => {
      if (options.agentPipelineError) {
        throw options.agentPipelineError;
      }
      const validation = createValidationOutcome(normalizedInvoice).validation;
      const persisted = await params.persistenceService.persist({
        kind: persistenceKind,
        invoice: clone(normalizedInvoice),
        rawText: params.rawText,
        storedFile: params.storedFile,
        validation,
      });
      await scanJobs.update('user_1', params.job.id, {
        status: validation.status === 'approved' ? 'processed' : 'needs_review',
        resolvedKind: persistenceKind,
        linkedRecordType: persistenceKind,
        linkedRecordId: String(persisted.data.id || ''),
        normalizedInvoice: clone(normalizedInvoice),
        validationResult: validation,
      });
      return {
        scanJobId: params.job.id,
        status: validation.status,
        type: persistenceKind,
        data: persisted.data,
        aiData: {},
        uiType: params.request.type,
        resolvedKind: persistenceKind,
        validation,
      } as UploadApiResponse;
    },
    getOwnerContext: async () => ({
      userNames: ['Owner Ltd'],
      ownerTaxId: '512345678',
    }),
    classifyRecord: async (input: { isIncome?: boolean }) =>
      options.classifyRecord
        ? options.classifyRecord(input)
        : persistenceKind === 'invoice'
          ? 'income'
          : 'expense',
    saveInvoiceHint: async () => {
      saveHintCalls += 1;
    },
    scheduleBackground: (fn: () => void | Promise<void>) => {
      queueMicrotask(() => {
        void Promise.resolve(fn()).catch(() => {});
      });
    },
  };

  return {
    orchestrator: new UploadScanOrchestrator(deps as never),
    scanJobs,
    deletedFiles,
    persistedRecords,
    get documentAiCalls() {
      return documentAiCalls;
    },
    get storageCalls() {
      return storageCalls;
    },
    get saveHintCalls() {
      return saveHintCalls;
    },
    preparedFile,
    storedFile,
    normalizedInvoice,
  };
}

function createRequest(
  overrides: Partial<UploadRequest> & {
    overrideValues?: UploadRequest['overrides'];
  } = {},
): UploadRequest {
  return {
    type: overrides.type || 'invoice',
    file: overrides.file || makeFile(),
    scanJobId: overrides.scanJobId,
    overrides: overrides.overrideValues || {},
    context: {
      userId: 'user_1',
      userName: 'Owner Ltd',
      accessToken: 'token',
    },
  };
}

test('UploadScanOrchestrator stores audit fields and approves a clean upload', async () => {
  const harness = createDependencies();

  const result = await harness.orchestrator.process(createRequest());

  assert.equal(result.status, 'approved');
  assert.equal(result.type, 'invoice');
  assert.equal(harness.documentAiCalls, 1);
  assert.equal(harness.storageCalls, 1);

  const job = await harness.scanJobs.getById('user_1', result.scanJobId);
  assert.ok(job);
  assert.equal(job.status, 'persisted');
  assert.equal(job.rawText, 'Invoice text');
  assert.equal(job.rawProcessingResult?.provider, 'invoice_data_extraction');
  assert.equal(job.normalizedInvoice?.supplierName, 'Acme Ltd');
  assert.equal(job.validationResult?.status, 'approved');
  assert.deepEqual(job.providerUsed, {
    ocr: 'invoice_data_extraction',
    postProcess: 'none',
  });
  assert.ok(job.completedAt instanceof Date);
});

test('UploadScanOrchestrator start returns processing immediately and resolves via getStatus', async () => {
  const harness = createDependencies();

  const started = await harness.orchestrator.start(createRequest());
  assert.equal(started.status, 'processing');

  const initialStatus = await harness.orchestrator.getStatus(createRequest().context, started.scanJobId);
  assert.equal(initialStatus.status, 'processing');

  await new Promise((resolve) => setTimeout(resolve, 0));

  const finalStatus = await harness.orchestrator.getStatus(createRequest().context, started.scanJobId);
  assert.equal(finalStatus.status, 'approved');
  assert.equal(finalStatus.type, 'invoice');
});

test('UploadScanOrchestrator resumes a needs_input job by scanJobId without rerunning OCR', async () => {
  const harness = createDependencies({
    normalizedInvoice: createInvoice({
      totalAmount: null,
      subtotal: null,
      taxAmount: null,
      invoiceNumber: null,
    }),
  });

  const initial = await harness.orchestrator.process(createRequest());
  assert.equal(initial.status, 'needs_input');
  assert.equal(initial.missing.totalAmount, true);
  assert.equal(initial.missing.invoiceNumber, true);
  assert.equal(harness.documentAiCalls, 1);

  const resumed = await harness.orchestrator.process(
    createRequest({
      file: undefined,
      scanJobId: initial.scanJobId,
      overrideValues: {
        manualTotalAmount: 118,
        manualInvoiceNumber: 'INV-RESUMED',
      },
    }),
  );

  assert.equal(resumed.status, 'approved');
  assert.equal(harness.documentAiCalls, 1);

  const job = await harness.scanJobs.getById('user_1', initial.scanJobId);
  assert.ok(job);
  assert.equal(job.status, 'approved');
  assert.equal(job.normalizedInvoice?.totalAmount, 118);
  assert.equal(job.normalizedInvoice?.invoiceNumber, 'INV-RESUMED');
});

test('UploadScanOrchestrator returns duplicate, then forceSave persists the same review job', async () => {
  const harness = createDependencies({
    normalizedInvoice: createInvoice({
      invoiceNumber: 'DUP-1',
    }),
  });

  const initial = await harness.orchestrator.process(createRequest());
  assert.equal(initial.status, 'duplicate');
  assert.equal(harness.documentAiCalls, 1);

  const resumed = await harness.orchestrator.process(
    createRequest({
      file: undefined,
      scanJobId: initial.scanJobId,
      overrideValues: {
        forceSave: true,
      },
    }),
  );

  assert.equal(resumed.status, 'needs_review');
  assert.equal(resumed.type, 'invoice');
  assert.equal(harness.documentAiCalls, 1);

  const job = await harness.scanJobs.getById('user_1', initial.scanJobId);
  assert.ok(job);
  assert.equal(job.status, 'needs_review');
  assert.equal(job.linkedRecordType, 'invoice');
  assert.ok(job.linkedRecordId);
});

test('UploadScanOrchestrator persists low-confidence documents as needs_review without interrupting upload', async () => {
  const harness = createDependencies({
    normalizedInvoice: createInvoice({
      confidence: {
        ocr: 0.4,
        postProcess: 0.88,
      },
    }),
  });

  const result = await harness.orchestrator.process(createRequest());

  assert.equal(result.status, 'needs_review');
  assert.equal(result.type, 'invoice');

  const job = await harness.scanJobs.getById('user_1', result.scanJobId);
  assert.ok(job);
  assert.equal(job.status, 'needs_review');
  assert.equal(job.validationResult?.issues[0]?.code, 'low_ocr_confidence');
});

test('UploadScanOrchestrator rejects unsupported documents without persisting a record', async () => {
  const harness = createDependencies({
    normalizedInvoice: createInvoice({
      documentType: 'other',
      isIncome: null,
    }),
  });

  const result = await harness.orchestrator.process(createRequest());

  assert.equal(result.status, 'rejected');
  assert.equal(harness.persistedRecords.size, 0);

  const job = await harness.scanJobs.getById('user_1', result.scanJobId);
  assert.ok(job);
  assert.equal(job.status, 'rejected');
});

test('UploadScanOrchestrator does not trust positive income hints from extraction API without owner match', async () => {
  const harness = createDependencies({
    normalizedInvoice: createInvoice({
      supplierName: 'Pumpi Ltd',
      isIncome: true,
    }),
    classifyRecord: async (input) => (input.isIncome === false ? 'expense' : 'expense'),
  });

  const result = await harness.orchestrator.process(createRequest({ type: 'auto' }));

  assert.equal(result.status, 'approved');
  assert.equal(result.type, 'expense');
  const job = await harness.scanJobs.getById('user_1', result.scanJobId);
  assert.ok(job);
  assert.equal(job.resolvedKind, 'expense');
});

test('UploadScanOrchestrator falls back to the agent pipeline on primary OCR failures', async () => {
  const harness = createDependencies({
    documentAiError: new OcrProviderError('document ai failed'),
  });

  const result = await harness.orchestrator.process(createRequest());

  assert.equal(result.status, 'approved');
  const job = [...harness.scanJobs.jobs.values()][0];
  assert.ok(job);
  assert.equal(job.status, 'processed');
  assert.equal(harness.deletedFiles.length, 0);
});

test('UploadScanOrchestrator marks scan jobs transient_failure and keeps stored files when primary and fallback extraction fail', async () => {
  const harness = createDependencies({
    documentAiError: new OcrProviderError('document ai failed'),
    agentPipelineError: new Error('agent failed'),
  });

  await assert.rejects(
    harness.orchestrator.process(createRequest()),
    (error: unknown) => error instanceof OcrProviderError,
  );

  const job = [...harness.scanJobs.jobs.values()][0];
  assert.ok(job);
  assert.equal(job.status, 'transient_failure');
  assert.equal(job.errorCode, 'ocr_provider_failed');
  assert.equal(harness.deletedFiles.length, 0);
  assert.ok(job.pipelineMeta?.processingErrors?.length);
});

test('UploadScanOrchestrator getStatus returns failed jobs with sanitized messages', async () => {
  const harness = createDependencies({
    documentAiError: new OcrProviderError('Authorization: Bearer ide_secret'),
    agentPipelineError: new Error('agent failed with Authorization: Bearer ide_secret'),
  });

  const started = await harness.orchestrator.start(createRequest());
  await new Promise((resolve) => setTimeout(resolve, 0));

  const status = await harness.orchestrator.getStatus(createRequest().context, started.scanJobId);
  assert.equal(status.status, 'failed');
  assert.doesNotMatch(status.error, /ide_secret/);
});

test('UploadScanOrchestrator fails before storage when extraction API is not configured', async () => {
  const harness = createDependencies({
    documentAiConfigError: new ProviderConfigurationError('Invoice Data Extraction API is not fully configured'),
  });

  await assert.rejects(
    harness.orchestrator.process(createRequest()),
    (error: unknown) => error instanceof ProviderConfigurationError,
  );

  assert.equal(harness.storageCalls, 0);
  assert.equal(harness.documentAiCalls, 0);
  assert.equal(harness.scanJobs.jobs.size, 0);
});

test('UploadScanOrchestrator reuses persisted needs_review jobs by checksum without treating them as rejected', async () => {
  const harness = createDependencies({
    normalizedInvoice: createInvoice({
      confidence: {
        ocr: 0.4,
        postProcess: 0.88,
      },
    }),
  });

  const persistedRecord = {
    id: 'invoice_existing',
    supplierName: 'Acme Ltd',
    totalAmount: 118,
    status: 'needs_review',
  };
  harness.persistedRecords.set('invoice:invoice_existing', persistedRecord);

  harness.scanJobs.seed({
    id: 'job_existing',
    userId: 'user_1',
    source: 'upload',
    sourceRef: null,
    status: 'needs_review',
    requestedKind: 'invoice',
    resolvedKind: 'invoice',
    originalFileName: 'invoice.pdf',
    mimeType: 'application/pdf',
    fileSize: 1024,
    fileChecksum: harness.preparedFile.checksum,
    storageProvider: 'firebase_storage',
    storageRef: 'uploads/invoice-abcdef123456.pdf',
    sourceFileUrl: 'https://storage.example/invoice-abcdef123456.pdf',
    providerUsed: { ocr: 'invoice_data_extraction', postProcess: 'none' },
    rawText: 'Invoice text',
    rawProcessingResult: createRawResult(),
    normalizedInvoice: harness.normalizedInvoice,
    validationResult: createValidationOutcome(harness.normalizedInvoice).validation,
    linkedRecordType: 'invoice',
    linkedRecordId: 'invoice_existing',
    errorCode: null,
    errorMessage: null,
    pipelineMeta: null,
    summary: null,
    startedAt: new Date('2026-03-01T10:00:00Z'),
    completedAt: new Date('2026-03-01T10:01:00Z'),
    createdAt: new Date('2026-03-01T10:00:00Z'),
    updatedAt: new Date('2026-03-01T10:01:00Z'),
  });

  const result = await harness.orchestrator.process(createRequest());

  assert.equal(result.status, 'needs_review');
  assert.equal(result.type, 'invoice');
  assert.equal(result.data.id, 'invoice_existing');
  assert.equal(harness.documentAiCalls, 0);
  assert.equal(harness.storageCalls, 0);
});
