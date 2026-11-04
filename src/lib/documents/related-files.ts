import { createHash, randomUUID } from 'node:crypto';

export const RELATED_FILE_ROLES = [
  'tax_document',
  'payment_receipt',
  'withholding_certificate',
  'supporting',
  'unknown',
] as const;

export type RelatedFileRole = (typeof RELATED_FILE_ROLES)[number];

export type RelatedFile = {
  id: string;
  role: RelatedFileRole;
  originalFileName: string;
  mimeType: string;
  size: number;
  checksum: string;
  source: string;
  storageProvider: 'firebase_storage' | 'google_drive' | 'none';
  storagePath: string | null;
  storageUrl: string | null;
  scanJobId: string | null;
  driveFileId: string | null;
  driveFileUrl: string | null;
  gmailMessageId: string | null;
  gmailThreadId: string | null;
  gmailAttachmentId: string | null;
  processingStatus: string;
  isPrimary: boolean;
  createdAt: string;
};

export type FieldEvidence = {
  field: string;
  value: string;
  confidence: number | null;
  fileId: string;
  page: number | null;
  snippet: string | null;
};

const ROLE_ALIASES: Record<string, RelatedFileRole> = {
  invoice: 'tax_document',
  tax_invoice: 'tax_document',
  receipt: 'payment_receipt',
  withholding_tax: 'withholding_certificate',
  supporting_report: 'supporting',
  tax_archive: 'supporting',
};

export function toRelatedFileRole(value: unknown): RelatedFileRole {
  const raw = String(value || '').trim().toLowerCase();
  if ((RELATED_FILE_ROLES as readonly string[]).includes(raw)) return raw as RelatedFileRole;
  return ROLE_ALIASES[raw] ?? 'unknown';
}

export function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

export function normalizeRelatedFile(value: unknown): RelatedFile | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const id = String(row.id || '').trim();
  const originalFileName = String(row.originalFileName || row.original_file_name || '').trim();
  if (!id || !originalFileName) return null;
  return {
    id,
    role: toRelatedFileRole(row.role),
    originalFileName,
    mimeType: String(row.mimeType || row.mime_type || 'application/octet-stream'),
    size: Number(row.size || 0),
    checksum: String(row.checksum || ''),
    source: String(row.source || 'upload'),
    storageProvider: (row.storageProvider || row.storage_provider) === 'google_drive'
      ? 'google_drive'
      : (row.storageProvider || row.storage_provider) === 'firebase_storage'
        ? 'firebase_storage'
        : 'none',
    storagePath: text(row.storagePath ?? row.storage_path),
    storageUrl: text(row.storageUrl ?? row.storage_url),
    scanJobId: text(row.scanJobId ?? row.scan_job_id),
    driveFileId: text(row.driveFileId ?? row.drive_file_id),
    driveFileUrl: text(row.driveFileUrl ?? row.drive_file_url),
    gmailMessageId: text(row.gmailMessageId ?? row.gmail_message_id),
    gmailThreadId: text(row.gmailThreadId ?? row.gmail_thread_id),
    gmailAttachmentId: text(row.gmailAttachmentId ?? row.gmail_attachment_id),
    processingStatus: String(row.processingStatus || row.processing_status || 'stored'),
    isPrimary: row.isPrimary === true || row.is_primary === true,
    createdAt: String(row.createdAt || row.created_at || new Date().toISOString()),
  };
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export function relatedFilesFromRecord(record: Record<string, unknown>): RelatedFile[] {
  const rows = Array.isArray(record.relatedFiles) ? record.relatedFiles : [];
  const normalized = rows.map(normalizeRelatedFile).filter((row): row is RelatedFile => Boolean(row));
  if (normalized.length > 0) return ensureOnePrimary(normalized);

  const storagePath = text(record.storagePath) ?? text(record.driveFileId);
  const storageUrl = text(record.storageUrl) ?? text(record.driveFileUrl) ?? text(record.imageUrl);
  if (!storagePath && !storageUrl) return [];
  const fileName = text(record.originalFileName) ?? text(record.invoiceNumber) ?? 'document.pdf';
  return [{
    id: `legacy-${String(record.id || randomUUID())}`,
    role: 'tax_document',
    originalFileName: fileName,
    mimeType: text(record.mimeType) ?? 'application/pdf',
    size: 0,
    checksum: text(record.fileChecksum) ?? '',
    source: text(record.gmailMessageId) ? 'gmail' : text(record.driveFileId) ? 'google_drive' : 'legacy',
    storageProvider: storagePath?.startsWith('users/') ? 'firebase_storage' : text(record.driveFileId) ? 'google_drive' : 'none',
    storagePath,
    storageUrl,
    scanJobId: null,
    driveFileId: text(record.driveFileId),
    driveFileUrl: text(record.driveFileUrl),
    gmailMessageId: text(record.gmailMessageId),
    gmailThreadId: text(record.gmailThreadId),
    gmailAttachmentId: text(record.gmailAttachmentId),
    processingStatus: 'legacy',
    isPrimary: true,
    createdAt: String(record.createdAt || new Date().toISOString()),
  }];
}

export function ensureOnePrimary(files: RelatedFile[], preferredId?: string): RelatedFile[] {
  if (files.length === 0) return files;
  const preferred = files.find((file) => file.id === preferredId)
    ?? files.find((file) => file.isPrimary)
    ?? files.find((file) => file.role === 'tax_document')
    ?? files[0];
  return files.map((file) => ({ ...file, isPrimary: file.id === preferred.id }));
}

export function makeRelatedFile(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  role?: RelatedFileRole;
  source: string;
  storagePath: string | null;
  storageUrl: string | null;
  scanJobId?: string | null;
  gmailMessageId?: string | null;
  gmailThreadId?: string | null;
  gmailAttachmentId?: string | null;
  isPrimary?: boolean;
}): RelatedFile {
  return {
    id: randomUUID(),
    role: params.role ?? 'unknown',
    originalFileName: params.fileName,
    mimeType: params.mimeType,
    size: params.buffer.byteLength,
    checksum: sha256(params.buffer),
    source: params.source,
    storageProvider: params.storagePath ? 'firebase_storage' : 'none',
    storagePath: params.storagePath,
    storageUrl: params.storageUrl,
    scanJobId: params.scanJobId ?? null,
    driveFileId: null,
    driveFileUrl: null,
    gmailMessageId: params.gmailMessageId ?? null,
    gmailThreadId: params.gmailThreadId ?? null,
    gmailAttachmentId: params.gmailAttachmentId ?? null,
    processingStatus: params.scanJobId ? 'processing' : 'stored',
    isPrimary: params.isPrimary ?? false,
    createdAt: new Date().toISOString(),
  };
}

export function toMobileRelatedFile(file: RelatedFile, documentId: string) {
  return {
    id: file.id,
    role: file.role,
    original_file_name: file.originalFileName,
    mime_type: file.mimeType,
    size: file.size,
    checksum: file.checksum,
    source: file.source,
    storage_provider: file.storageProvider,
    storage_path: file.storagePath,
    storage_url: file.storageUrl,
    scan_job_id: file.scanJobId,
    drive_file_id: file.driveFileId,
    drive_file_url: file.driveFileUrl,
    gmail_message_id: file.gmailMessageId,
    gmail_thread_id: file.gmailThreadId,
    gmail_attachment_id: file.gmailAttachmentId,
    processing_status: file.processingStatus,
    is_primary: file.isPrimary,
    download_path: `/api/v1/documents/${encodeURIComponent(documentId)}/files/${encodeURIComponent(file.id)}`,
    created_at: file.createdAt,
  };
}

export function buildFieldEvidence(
  files: RelatedFile[],
  record: Record<string, unknown>,
): FieldEvidence[] {
  const primary = files.find((file) => file.isPrimary) ?? files[0];
  if (!primary) return [];
  const fields: Array<[string, unknown]> = [
    ['invoice_number', record.invoiceNumber],
    ['supplier_tax_id', record.senderTaxId ?? record.supplierTaxId],
    ['document_date', record.date],
    ['subtotal_amount', record.amount],
    ['vat_amount', record.vat],
    ['total_amount', record.totalAmount],
    ['withholding_tax', record.withholdingTax],
  ];
  return fields
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([field, value]) => ({
      field,
      value: String(value),
      confidence: typeof record.confidence === 'number' ? record.confidence : null,
      fileId: field === 'withholding_tax'
        ? files.find((file) => file.role === 'withholding_certificate')?.id ?? primary.id
        : primary.id,
      page: null,
      snippet: null,
    }));
}

const PRIMARY_FINANCIAL_FIELDS = new Set([
  'invoice_number', 'supplier_tax_id', 'document_date', 'subtotal_amount', 'vat_amount', 'total_amount',
]);

export function reconcileFieldEvidence(files: RelatedFile[], evidence: FieldEvidence[]) {
  const primary = files.find((file) => file.isPrimary && file.role === 'tax_document')
    ?? files.find((file) => file.role === 'tax_document')
    ?? files.find((file) => file.isPrimary)
    ?? files[0];
  const values = new Map<string, string>();
  const conflicts = new Set<string>();
  if (!primary) return { values, conflicts: [] as string[] };

  for (const candidate of evidence) {
    const file = files.find((item) => item.id === candidate.fileId);
    if (!file) continue;
    const canSupply = PRIMARY_FINANCIAL_FIELDS.has(candidate.field)
      ? file.id === primary.id && file.role === 'tax_document'
      : candidate.field === 'withholding_tax'
        ? file.role === 'withholding_certificate' || file.id === primary.id
        : file.id === primary.id;
    if (!canSupply) continue;
    const existing = values.get(candidate.field);
    if (existing != null && existing !== candidate.value) conflicts.add(candidate.field);
    else values.set(candidate.field, candidate.value);
  }
  return { values, conflicts: Array.from(conflicts) };
}

export function evidenceConflictsForRecord(record: Record<string, unknown>) {
  if (record.evidenceConflictResolvedAt) return [];
  const evidence = Array.isArray(record.fieldEvidence) ? record.fieldEvidence.flatMap((value) => {
    if (!value || typeof value !== 'object') return [];
    const row = value as Record<string, unknown>;
    const field = text(row.field);
    const fileId = text(row.fileId) ?? text(row.file_id);
    if (!field || !fileId || row.value == null) return [];
    return [{
      field,
      value: String(row.value),
      confidence: typeof row.confidence === 'number' ? row.confidence : null,
      fileId,
      page: typeof row.page === 'number' ? row.page : null,
      snippet: text(row.snippet),
    } satisfies FieldEvidence];
  }) : [];
  return reconcileFieldEvidence(relatedFilesFromRecord(record), evidence).conflicts;
}

export function classifyRole(params: { fileName: string; rawText?: string | null }): RelatedFileRole {
  const haystack = `${params.fileName} ${params.rawText || ''}`.toLowerCase();
  if (/withholding|ניכוי|867/.test(haystack)) return 'withholding_certificate';
  if (/receipt|קבלה|תשלום/.test(haystack) && !/invoice|חשבונית מס/.test(haystack)) return 'payment_receipt';
  if (/invoice|חשבונית|credit note|זיכוי/.test(haystack)) return 'tax_document';
  if (/report|דוח|פירוט/.test(haystack)) return 'supporting';
  return 'unknown';
}
