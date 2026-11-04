import {
  getExpenseFirebase,
  getInvoiceFirebase,
  updateExpenseFirebase,
  updateInvoiceFirebase,
} from '@/lib/firebase/app-data';
import { getDocumentCapabilities } from '@/lib/invoice-processing/document-capabilities';
import { getScanJobById } from '@/lib/firebase/firestore-repository';
import { findLinkedScanJobForRecord } from '@/lib/review-queue/source-resolution';
import {
  createRecordSnapshotFromExpenseRecord,
  createRecordSnapshotFromInvoiceRecord,
  validateReviewRecord,
} from '@/lib/review-queue/validation';
import { isSoftDeletedRecord } from '@/lib/records/soft-delete';
import { VAT_TRIPLE_LENIENT_ABS_TOLERANCE, isVatTripleConsistent } from '@/lib/vat/vat-math';
import {
  buildFieldEvidence,
  evidenceConflictsForRecord,
  relatedFilesFromRecord,
  toMobileRelatedFile,
} from '@/lib/documents/related-files';

type SupportedKind = 'invoice' | 'expense';

type DocumentRef = {
  kind: SupportedKind;
  entityId: string;
};

type EditableFieldsInput = {
  supplierName?: string | null;
  supplierTaxId?: string | null;
  customerName?: string | null;
  customerTaxId?: string | null;
  invoiceNumber?: string | null;
  documentDate?: string | null;
  subtotalAmount?: number | null;
  vatAmount?: number | null;
  totalAmount?: number | null;
  withholdingTax?: number | null;
  documentType?: string | null;
  transactionType?: string | null;
  category?: string | null;
  allocationNumber?: string | null;
  currency?: string | null;
  originalAmount?: number | null;
  exchangeRate?: number | null;
  amountIls?: number | null;
};

const DUPLICATE_REASONS = new Set([
  'duplicate_invoice_number',
  'near_duplicate',
  'pre_persist_duplicate',
  'marked_duplicate',
]);

const ALLOWED_EDIT_FIELDS = new Set<keyof EditableFieldsInput>([
  'supplierName',
  'supplierTaxId',
  'customerName',
  'customerTaxId',
  'invoiceNumber',
  'documentDate',
  'subtotalAmount',
  'vatAmount',
  'totalAmount',
  'withholdingTax',
  'documentType',
  'transactionType',
  'category',
  'allocationNumber',
  'currency',
  'originalAmount',
  'exchangeRate',
  'amountIls',
]);

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function normalizeText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseDocumentRef(documentId: string): DocumentRef | null {
  const [kind, ...rest] = documentId.split(':');
  const entityId = rest.join(':').trim();
  if (!entityId) return null;
  if (kind === 'invoice' || kind === 'expense') {
    return { kind, entityId };
  }
  return null;
}

function deriveStage(data: Record<string, unknown>): 'needs_review' | 'ready_to_approve' | 'approved' | 'failed' | 'duplicate' {
  const reviewReasons = Array.isArray(data.reviewReasons) ? data.reviewReasons.map((item) => String(item)) : [];
  if (reviewReasons.some((item) => DUPLICATE_REASONS.has(item))) return 'duplicate';
  const status = String(data.aiStatus || data.status || '').toLowerCase();
  if (status === 'failed' || status === 'rejected' || status === 'transient_failure') return 'failed';
  if (data.needsReview === true) return 'needs_review';
  if (status === 'processed' || status === 'approved') return 'approved';
  return 'ready_to_approve';
}

function buildCorrections(
  existingCorrections: unknown,
  patch: Record<string, unknown>,
  previous: Record<string, unknown>,
) {
  const prior = Array.isArray(existingCorrections) ? existingCorrections : [];
  const timestamp = new Date().toISOString();
  const updates = Object.entries(patch)
    .map(([field, value]) => {
      const oldValue = previous[field] ?? null;
      return { field, oldValue, newValue: value };
    })
    .filter((item) => item.newValue !== item.oldValue)
    .map((item) => ({
      field: item.field,
      oldValue: item.oldValue,
      newValue: item.newValue,
      source: 'user',
      updatedAt: timestamp,
    }));

  return [...prior, ...updates];
}

function buildAuditEvents(existing: unknown, fields: EditableFieldsInput) {
  const prior = Array.isArray(existing) ? existing : [];
  const changedFields = Object.keys(fields).filter((key) => ALLOWED_EDIT_FIELDS.has(key as keyof EditableFieldsInput));
  if (changedFields.length === 0) return prior;
  return [
    ...prior,
    {
      type: 'document_fields_updated',
      source: 'user',
      timestamp: new Date().toISOString(),
      fields: changedFields,
    },
  ];
}

function mapEditableFields(kind: SupportedKind, fields: EditableFieldsInput): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (fields.supplierName !== undefined) {
    payload[kind === 'invoice' ? 'senderName' : 'description'] = normalizeText(fields.supplierName);
  }
  if (fields.supplierTaxId !== undefined) {
    payload[kind === 'invoice' ? 'senderTaxId' : 'supplierTaxId'] = normalizeText(fields.supplierTaxId);
  }
  if (fields.customerName !== undefined) payload.customerName = normalizeText(fields.customerName);
  if (fields.customerTaxId !== undefined) payload.customerTaxId = normalizeText(fields.customerTaxId);
  if (fields.invoiceNumber !== undefined) payload.invoiceNumber = normalizeText(fields.invoiceNumber);
  if (fields.documentDate !== undefined) payload.date = fields.documentDate ? new Date(fields.documentDate) : null;
  if (fields.subtotalAmount !== undefined) payload.amount = toNumberOrNull(fields.subtotalAmount);
  if (fields.vatAmount !== undefined) payload.vat = toNumberOrNull(fields.vatAmount);
  if (fields.totalAmount !== undefined) payload.totalAmount = toNumberOrNull(fields.totalAmount);
  if (fields.withholdingTax !== undefined) payload.withholdingTax = toNumberOrNull(fields.withholdingTax);
  if (fields.documentType !== undefined) payload.documentType = normalizeText(fields.documentType);
  if (fields.transactionType !== undefined) payload.transactionType = normalizeText(fields.transactionType);
  if (fields.category !== undefined) payload.category = normalizeText(fields.category);
  if (fields.allocationNumber !== undefined) payload.allocationNumber = normalizeText(fields.allocationNumber);
  if (fields.currency !== undefined) payload.currency = normalizeText(fields.currency)?.toUpperCase() ?? null;
  if (fields.originalAmount !== undefined) payload.originalAmount = toNumberOrNull(fields.originalAmount);
  if (fields.exchangeRate !== undefined) payload.exchangeRate = toNumberOrNull(fields.exchangeRate);
  if (fields.amountIls !== undefined) payload.amountIls = toNumberOrNull(fields.amountIls);
  return payload;
}

function assertTotalsConsistency(record: Record<string, unknown>) {
  const amount = toNumberOrNull(record.amount);
  const vat = toNumberOrNull(record.vat);
  const total = toNumberOrNull(record.totalAmount);
  if (total !== null && total <= 0) {
    throw new Error('totalAmount must be greater than zero');
  }
  if (amount !== null && vat !== null && total !== null) {
    if (!isVatTripleConsistent(amount, vat, total, VAT_TRIPLE_LENIENT_ABS_TOLERANCE)) {
      throw new Error('subtotalAmount + vatAmount must equal totalAmount');
    }
  }
}

async function loadDocument(ref: DocumentRef, userId: string): Promise<Record<string, unknown> | null> {
  if (ref.kind === 'invoice') {
    return (await getInvoiceFirebase(userId, ref.entityId)) as Record<string, unknown> | null;
  }
  return (await getExpenseFirebase(userId, ref.entityId)) as Record<string, unknown> | null;
}

function buildProfileData(
  ref: DocumentRef,
  entityIdWithKind: string,
  data: Record<string, unknown>,
  linkedScanJob: Record<string, unknown> | null,
) {
  const stage = deriveStage(data);
  const capabilities = getDocumentCapabilities({
    kind: ref.kind,
    stage,
    status: String(data.aiStatus || data.status || ''),
    totalAmount: toNumberOrNull(data.totalAmount),
    documentDate: normalizeText(data.date),
    title: normalizeText(ref.kind === 'invoice' ? data.senderName : data.description) || 'Unknown',
    amount: toNumberOrNull(data.amount),
    vat: toNumberOrNull(data.vat),
    isDeleted: isSoftDeletedRecord(data),
    reviewIssues: Array.isArray(data.reviewReasons) ? data.reviewReasons.map((item) => String(item)) : [],
    linkedScanJobId: linkedScanJob ? String(linkedScanJob.id || '') : null,
  });

  const rawLlmJsonValue = data.extractionMeta ?? null;
  const relatedFiles = relatedFilesFromRecord({
    ...data,
    storageUrl: data.storageUrl ?? linkedScanJob?.sourceFileUrl,
    storagePath: data.storagePath ?? linkedScanJob?.storageRef,
    originalFileName: data.originalFileName ?? linkedScanJob?.originalFileName,
    mimeType: data.mimeType ?? linkedScanJob?.mimeType,
  });
  const fieldEvidence = Array.isArray(data.fieldEvidence)
    ? data.fieldEvidence
    : buildFieldEvidence(relatedFiles, data);
  const evidenceConflicts = evidenceConflictsForRecord({ ...data, relatedFiles, fieldEvidence });
  const rawLlmJson =
    rawLlmJsonValue == null
      ? null
      : typeof rawLlmJsonValue === 'string'
        ? rawLlmJsonValue
        : JSON.stringify(rawLlmJsonValue);

  return {
    id: entityIdWithKind,
    recordType: ref.kind,
    sourceType: linkedScanJob?.source ? String(linkedScanJob.source) : 'manual',
    storageUrl: (data.storageUrl as string | undefined) ?? (linkedScanJob?.sourceFileUrl as string | undefined) ?? null,
    storagePath: (data.storagePath as string | undefined) ?? (linkedScanJob?.storageRef as string | undefined) ?? null,
    driveFileId: (data.driveFileId as string | undefined) ?? null,
    supplierName: normalizeText(ref.kind === 'invoice' ? data.senderName : data.description),
    supplierTaxId: normalizeText(ref.kind === 'invoice' ? data.senderTaxId : data.supplierTaxId),
    customerName: normalizeText(data.customerName),
    customerTaxId: normalizeText(data.customerTaxId),
    documentType: normalizeText(data.documentType) ?? 'unknown',
    transactionType: normalizeText(data.transactionType) ?? (ref.kind === 'invoice' ? 'outgoing' : 'incoming'),
    invoiceNumber: normalizeText(data.invoiceNumber),
    documentDate: normalizeText(data.date),
    subtotalAmount: toNumberOrNull(data.amount),
    vatAmount: toNumberOrNull(data.vat),
    totalAmount: toNumberOrNull(data.totalAmount),
    withholdingTax: toNumberOrNull(data.withholdingTax),
    currency: normalizeText(data.currency) ?? 'ILS',
    originalAmount: toNumberOrNull(data.originalAmount),
    exchangeRate: toNumberOrNull(data.exchangeRate),
    amountIls: toNumberOrNull(data.amountIls) ?? toNumberOrNull(data.totalAmount),
    category: normalizeText(data.category),
    allocationNumber: normalizeText(data.allocationNumber),
    needsReview: data.needsReview === true,
    reviewReasons: Array.from(new Set([
      ...(Array.isArray(data.reviewReasons) ? data.reviewReasons.map((item) => String(item)) : []),
      ...evidenceConflicts.map((field) => `conflicting_evidence:${field}`),
    ])),
    confidence: toNumberOrNull(data.confidence),
    status: normalizeText(data.aiStatus || data.status),
    rawOcrText: normalizeText(data.contentRaw),
    rawLlmJson,
    corrections: Array.isArray(data.corrections) ? data.corrections : [],
    auditEvents: Array.isArray(data.auditEvents) ? data.auditEvents : [],
    relatedFiles: relatedFiles.map((file) => toMobileRelatedFile(file, entityIdWithKind)),
    fieldEvidence: fieldEvidence.map((item) => {
      const evidence = item as Record<string, unknown>;
      return {
        field: String(evidence.field || ''),
        value: String(evidence.value || ''),
        confidence: toNumberOrNull(evidence.confidence),
        file_id: normalizeText(evidence.fileId ?? evidence.file_id) ?? relatedFiles[0]?.id ?? '',
        page: toNumberOrNull(evidence.page),
        snippet: normalizeText(evidence.snippet),
      };
    }),
    isExcluded: data.notTaxRelevant === true || data.businessRelevance === 'excluded',
    exclusionReason: normalizeText(data.exclusionReason),
    exclusionNote: normalizeText(data.exclusionNote),
    excludedAt: data.excludedAt ? String(data.excludedAt) : null,
    driveFolderId: normalizeText(data.driveFolderId),
    capabilities: {
      canApprove: capabilities.canApprove && evidenceConflicts.length === 0,
      canEdit: capabilities.canEdit,
      canReject: true,
      canSoftDelete: capabilities.canDelete,
      canMarkNotRelevant: capabilities.canDelete,
      canReprocess: capabilities.canRetry,
      blockingReasons: [...capabilities.blockingReasons, ...evidenceConflicts.map((field) => `conflicting_evidence:${field}`)],
    },
  };
}

export async function getMobileDocumentProfile(userId: string, documentId: string) {
  const ref = parseDocumentRef(documentId);

  // scanJob IDs: if the job has a linked record, forward to its profile;
  // otherwise return a minimal "processing" profile so the iOS app gets
  // a 200 instead of a 500.
  if (!ref) {
    const [kind, ...rest] = documentId.split(':');
    if (kind === 'scanJob') {
      const scanJobId = rest.join(':').trim();
      if (!scanJobId) return null;
      const job = await getScanJobById(userId, scanJobId).catch(() => null) as Record<string, unknown> | null;
      if (!job) return null;
      // If the job produced a linked record, delegate to the real profile.
      const linkedKind = String(job.linkedRecordType || '');
      const linkedId   = String(job.linkedRecordId   || '');
      if ((linkedKind === 'invoice' || linkedKind === 'expense') && linkedId) {
        return getMobileDocumentProfile(userId, `${linkedKind}:${linkedId}`);
      }
      // Still processing or failed — return a minimal profile.
      const status = String(job.status || 'processing');
      const stage: string = status === 'failed' || status === 'rejected' ? 'failed'
        : status === 'needs_review' || status === 'ready_for_user_approval' ? 'needs_review'
        : 'processing';
      return {
        id: documentId,
        record_type: 'scanJob',
        stage,
        status,
        supplier_name: null,
        supplier_tax_id: null,
        invoice_number: null,
        document_date: null,
        subtotal_amount: null,
        vat_amount: null,
        total_amount: null,
        withholding_tax: null,
        review_reasons: [],
        capabilities: { canApprove: false, canEdit: false, canSoftDelete: true, canMarkNotRelevant: false },
      };
    }
    throw new Error('Invalid document id');
  }

  const data = await loadDocument(ref, userId);
  if (!data) {
    return null;
  }
  const linkedScanJob = (await findLinkedScanJobForRecord(userId, ref.kind, ref.entityId).catch(() => null)) as Record<
    string,
    unknown
  > | null;
  return buildProfileData(ref, documentId, data, linkedScanJob);
}

export async function updateMobileDocumentFields(params: {
  userId: string;
  documentId: string;
  fields: Record<string, unknown>;
}) {
  const ref = parseDocumentRef(params.documentId);
  if (!ref) throw new Error('Invalid document id');
  const current = await loadDocument(ref, params.userId);
  if (!current) return null;

  const editableFields = params.fields as EditableFieldsInput;
  const patch = mapEditableFields(ref.kind, editableFields);
  const mergedForValidation = { ...current, ...patch };
  assertTotalsConsistency(mergedForValidation);

  const validation = ref.kind === 'invoice'
    ? validateReviewRecord(createRecordSnapshotFromInvoiceRecord(mergedForValidation))
    : validateReviewRecord(createRecordSnapshotFromExpenseRecord(mergedForValidation));

  const needsReview = validation.verdict !== 'approved';
  const reviewReasons = Array.from(new Set(validation.findings.map((finding) => finding.code)));
  const corrections = buildCorrections(current.corrections, patch, current);
  const auditEvents = buildAuditEvents(current.auditEvents, editableFields);

  const payload = {
    ...patch,
    reviewReasons,
    needsReview,
    aiStatus: needsReview ? 'FLAGGED' : 'PROCESSED',
    corrections,
    auditEvents,
    evidenceConflictResolvedAt: new Date(),
    updatedAt: new Date(),
  };

  if (ref.kind === 'invoice') {
    await updateInvoiceFirebase(params.userId, ref.entityId, payload);
  } else {
    await updateExpenseFirebase(params.userId, ref.entityId, payload);
  }

  return getMobileDocumentProfile(params.userId, params.documentId);
}

export function hasOnlyAllowedEditableFields(fields: Record<string, unknown>) {
  return Object.keys(fields).every((field) => ALLOWED_EDIT_FIELDS.has(field as keyof EditableFieldsInput));
}
