import type { Buffer } from 'node:buffer';
export type UploadUiKind = 'invoice' | 'expense' | 'auto';
export type FinalRecordKind = 'invoice' | 'expense';
export type ScanJobStatus =
  | 'pending'          // legacy — normalize to 'queued'
  | 'queued'           // canonical: waiting for AI processing
  | 'uploaded'
  | 'processing'
  | 'processed'        // legacy — normalize to 'ready_for_user_approval'
  | 'needs_review'
  | 'ready_for_user_approval'  // canonical: AI done, awaiting user approve
  | 'approved'
  | 'persisted'
  | 'rejected'
  | 'failed'
  | 'duplicate'
  | 'transient_failure';

/** Document-level pipeline status (persisted in pipelineMeta). */
export type DocumentPipelineStatus =
  | 'RECEIVED'
  | 'DRIVE_PENDING'
  | 'STORED'
  | 'TEXT_EXTRACTION'
  | 'EXTRACTION_PENDING'
  | 'EXTRACTION_PRIMARY_SUCCESS'
  | 'EXTRACTION_PRIMARY_FAILED'
  | 'SUMMARIZING'
  | 'SEMANTIC_VERIFY'
  | 'OPENAI_FALLBACK_PENDING'
  | 'OPENAI_VERIFIED'
  | 'ACCOUNTING_PENDING'
  | 'COMPLETED'
  | 'NEEDS_MANUAL_REVIEW'
  | 'FAILED_RETRYABLE'
  | 'FAILED_FINAL';

export type DriveStageStatus =
  | 'PENDING'
  | 'STORED'
  | 'FAILED_RETRYABLE'
  | 'SKIPPED_NO_TOKEN'
  | 'NONE';

export type ExtractionStageStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'TIMEOUT';

export type VerificationStageStatus = 'NOT_NEEDED' | 'PENDING' | 'DONE' | 'FAILED';

export type AccountingStageStatus = 'PENDING' | 'DONE' | 'BLOCKED';

export type ExtractionQualityDecision =
  | 'ACCEPTED'
  | 'NEEDS_VERIFICATION'
  | 'FALLBACK_TO_OPENAI'
  | 'NEEDS_MANUAL_REVIEW';

export type ProcessingErrorCategory =
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'RATE_LIMIT'
  | 'AUTH_ERROR'
  | 'SERVICE_UNAVAILABLE'
  | 'INVALID_RESPONSE'
  | 'VALIDATION_ERROR'
  | 'BUSINESS_RULE_FAILURE';

export interface ProcessingStageError {
  category: ProcessingErrorCategory;
  code: string;
  safeMessage: string;
  provider: string;
  stage: string;
  retryCount: number;
  lastFailureAt: string;
}

export interface PipelineMetadata {
  correlationId: string;
  documentStatus?: DocumentPipelineStatus;
  driveStatus?: DriveStageStatus;
  driveFolderPath?: string | null;
  extractionStatus?: ExtractionStageStatus;
  verificationStatus?: VerificationStageStatus;
  accountingStatus?: AccountingStageStatus;
  extractionQuality?: ExtractionQualityDecision | null;
  extractionQualityReasons?: string[];
  processingErrors?: ProcessingStageError[];
  openAiFallbackUsed?: boolean;
  primaryRawResult?: RawProcessingResult | null;
  openAiRawResult?: RawProcessingResult | null;
  gmailMessageId?: string;
  gmailThreadId?: string;
  gmailAttachmentId?: string;
  gmailTriageHint?: any;
}
export type ScanJobSource = 'upload' | 'gmail' | 'telegram';
export type ValidationStatus = 'approved' | 'needs_review' | 'rejected';
export type StorageProvider = 'google_drive' | 'firebase_storage' | 'none';
export type DocumentLanguage = 'he' | 'en' | 'mixed' | 'unknown';
export type DocumentType = 'tax_invoice' | 'invoice' | 'receipt' | 'tax_invoice_receipt' | 'credit_note' | 'other';

export interface UploadManualOverrides {
  forceSave?: boolean;
  manualTotalAmount?: number | null;
  manualInvoiceNumber?: string | null;
  invoiceNumberSkipped?: boolean;
}

export interface UploadRequestContext {
  userId: string;
  userName?: string | null;
  accessToken?: string;
}

export interface UploadRequest {
  type: UploadUiKind;
  /** Browser-originated file. If missing, buffer + fileName + mimeType must be provided. */
  file?: File;
  /** Raw file data for server-side or non-browser uploads (e.g. Gmail attachments). */
  buffer?: Buffer;
  fileName?: string;
  mimeType?: string;
  source?: ScanJobSource;
  sourceRef?: string;
  scanJobId?: string;
  taxSessionId?: string;
  pipelineMeta?: Partial<PipelineMetadata>;
  overrides?: UploadManualOverrides;
  deferPersistenceUntilApproval?: boolean;
  context: UploadRequestContext;
}

export interface ValidatedUploadFile {
  buffer: Buffer;
  mimeType: string;
  originalFileName: string;
  normalizedFileName: string;
  extension: string;
  size: number;
  checksum: string;
}

export interface StoredFileReference {
  provider: StorageProvider;
  fileName: string;
  mimeType: string;
  storageRef: string | null;
  sourceFileUrl: string | null;
  /** Relative path segment under user Drive root, e.g. 2026/2026-01_02 */
  driveFolderPath?: string | null;
}

export interface RawProcessingResult {
  rawText: string;
  provider: 'invoice_data_extraction' | 'openai' | 'gemini' | 'gemma' | 'genkit_multimodal';
  rawJson?: unknown;
  extractionMeta?: Record<string, unknown>;
  detectedDocumentType?: string | null;
  extractedFields?: Record<string, unknown>;
  tables?: unknown[];
  confidence?: number | null;
  sourceFileUrl?: string | null;
}

export interface NormalizedLineItem {
  description: string | null;
  quantity: number | null;
  unitPrice: number | null;
  amount: number | null;
}

export interface PaymentDetails {
  method: 'bank_transfer' | 'check' | 'cash' | 'credit_card' | 'digital_wallet' | 'other' | null;
  cardLastFour: string | null;
  installments: number | null;
  bankName: string | null;
  bankBranch: string | null;
  bankAccount: string | null;
  bankIban: string | null;
  paymentReference: string | null;
}

export interface PostProcessedInvoiceDraft {
  documentType: DocumentType | null;
  language: DocumentLanguage | null;
  /** Name of the external counterparty stored on the record (backward compat) */
  supplierName: string | null;
  /** Explicit issuer — the business/person at the top of the document who issued it */
  issuerName: string | null;
  /** Explicit recipient — the customer/client named under לכבוד / Bill To */
  recipientName: string | null;
  /** Tax ID of the recipient/customer (if shown on the document) */
  recipientTaxId: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  currency: string | null;
  subtotal: number | null;
  taxAmount: number | null;
  totalAmount: number | null;
  withholdingTax: number | null;
  issuerTaxId: string | null;
  category: string | null;
  branch: string | null;
  address: string | null;
  lineItems: NormalizedLineItem[];
  /** Overall description of service/work provided (beyond individual line items) */
  serviceDescription: string | null;
  paymentDetails: PaymentDetails | null;
  postProcessConfidence: number | null;
  issues: string[];
  isIncome: boolean | null;
}

export interface NormalizedInvoice {
  documentType: DocumentType;
  language: DocumentLanguage;
  /** Name of the external counterparty stored on the record (backward compat) */
  supplierName: string | null;
  /** Explicit issuer — the business/person who issued the document */
  issuerName: string | null;
  /** Explicit recipient — the customer/client named under לכבוד / Bill To */
  recipientName: string | null;
  /** Tax ID of the recipient/customer (if shown on the document) */
  recipientTaxId: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  currency: string | null;
  subtotal: number | null;
  taxAmount: number | null;
  totalAmount: number | null;
  withholdingTax: number | null;
  issuerTaxId: string | null;
  category: string | null;
  branch: string | null;
  address: string | null;
  lineItems: NormalizedLineItem[];
  /** Overall description of service/work provided (beyond individual line items) */
  serviceDescription: string | null;
  paymentDetails: PaymentDetails | null;
  confidence: {
    ocr: number | null;
    postProcess: number | null;
  };
  issues: string[];
  isIncome: boolean | null;
}

export interface ValidationMessage {
  code: string;
  message: string;
}

export interface ValidationResult {
  status: ValidationStatus;
  issues: ValidationMessage[];
  warnings: ValidationMessage[];
}

export interface UploadNeedsInputPayload {
  missing: {
    totalAmount: boolean;
    invoiceNumber: boolean;
  };
  hintInvoiceNumber: string | null;
}

export interface UploadAiPreview {
  senderName?: string;
  totalAmount?: number;
  amount?: number;            // subtotal before VAT
  vat?: number;
  withholdingTax?: number | null;
  date?: string;
  category?: string;
  invoiceNumber?: string | null;
  documentType?: string | null;
  senderTaxId?: string | null;
  paymentMethod?: string | null;
  cardLastFour?: string | null;
  installments?: number | null;
  isIncome?: boolean | null;
  summary?: string | null;
  lineItems?: Array<{ description?: string | null; quantity?: number | null; unitPrice?: number | null; amount?: number | null }>;
  verificationCorrections?: Array<{ field: string; original: string | number | null; corrected: string | number; confidence: number; reason: string }>;
}

export interface UploadClassificationInfo {
  requestedKind: UploadUiKind;
  resolvedKind: FinalRecordKind;
  classificationHint?: string;
}

export interface PersistedRecordInfo {
  type: FinalRecordKind;
  data: Record<string, unknown>;
}

/** Payload from the extraction/normalization pipeline into the accounting DB layer. */
export interface PersistUploadedRecordParams {
  userId: string;
  kind: FinalRecordKind;
  invoice: NormalizedInvoice;
  rawText: string;
  /** AI-generated Hebrew/English tax summary for display and export */
  summary?: string | null;
  storedFile: StoredFileReference | null;
  validation: ValidationResult;
  existingRecordId?: string | null;
  taxSessionId?: string | null;
  /** SHA-256 hex digest of the original uploaded file. Used for idempotency. */
  fileChecksum?: string | null;
  gmailMessageId?: string | null;
  gmailAttachmentId?: string | null;
}

export interface ScanJobRecord {
  id: string;
  userId: string;
  source: ScanJobSource;
  sourceRef: string | null;
  status: ScanJobStatus;
  requestedKind: UploadUiKind | null;
  resolvedKind: FinalRecordKind | null;
  originalFileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  fileChecksum: string | null;
  storageProvider: StorageProvider | null;
  storageRef: string | null;
  sourceFileUrl: string | null;
  providerUsed: Record<string, unknown> | null;
  rawText: string | null;
  rawProcessingResult: RawProcessingResult | null;
  normalizedInvoice: NormalizedInvoice | null;
  validationResult: ValidationResult | null;
  linkedRecordType: FinalRecordKind | null;
  linkedRecordId: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  pipelineMeta: PipelineMetadata | null;
  summary: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  taxSessionId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type UploadApiSuccessResponse = {
  scanJobId: string;
  status: 'approved' | 'needs_review';
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  type: FinalRecordKind;
  data: Record<string, unknown>;
  aiData: UploadAiPreview;
  uiType: UploadUiKind;
  resolvedKind: FinalRecordKind;
  classificationHint?: string;
  validation: ValidationResult;
};

export type UploadApiProcessingResponse = {
  scanJobId: string;
  status: 'processing';
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  saved: false;
  uiType: UploadUiKind;
  message?: string;
};

export type UploadApiFailedResponse = {
  scanJobId: string;
  status: 'failed';
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  saved: false;
  error: string;
};

export type UploadApiNeedsInputResponse = {
  scanJobId: string;
  status: 'needs_input';
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  saved: false;
  missing: UploadNeedsInputPayload['missing'];
  hintInvoiceNumber: string | null;
  aiData: UploadAiPreview;
  uiType: UploadUiKind;
  resolvedKind: FinalRecordKind;
  classificationHint?: string;
  validation: ValidationResult;
};

export type UploadApiDuplicateResponse = {
  scanJobId: string;
  status: 'duplicate';
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  saved: false;
  duplicateWarning: string;
  aiData: UploadAiPreview;
  uiType: UploadUiKind;
  resolvedKind: FinalRecordKind;
  classificationHint?: string;
  validation: ValidationResult;
};

export type UploadApiRejectedResponse = {
  scanJobId: string;
  status: 'rejected';
  sourceFileUrl?: string | null;
  originalFileName?: string | null;
  mimeType?: string | null;
  saved: false;
  error: string;
  aiData: UploadAiPreview;
  uiType: UploadUiKind;
  resolvedKind: FinalRecordKind;
  classificationHint?: string;
  validation: ValidationResult;
};

export type UploadApiResponse =
  | UploadApiSuccessResponse
  | UploadApiProcessingResponse
  | UploadApiFailedResponse
  | UploadApiNeedsInputResponse
  | UploadApiDuplicateResponse
  | UploadApiRejectedResponse;
