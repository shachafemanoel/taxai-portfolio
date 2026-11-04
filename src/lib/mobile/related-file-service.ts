import {
  getExpenseFirebase,
  getInvoiceFirebase,
  updateExpenseFirebase,
  updateInvoiceFirebase,
} from '@/lib/firebase/app-data';
import { downloadBufferFromFirebaseStorage, uploadBufferToFirebaseStorage } from '@/lib/firebase/storage';
import {
  ensureOnePrimary,
  makeRelatedFile,
  relatedFilesFromRecord,
  toRelatedFileRole,
  type RelatedFile,
} from '@/lib/documents/related-files';

export type DocumentRef = { kind: 'invoice' | 'expense'; id: string };

export function parseDocumentRef(documentId: string): DocumentRef | null {
  const decoded = decodeURIComponent(documentId);
  const separator = decoded.indexOf(':');
  if (separator > 0) {
    const kind = decoded.slice(0, separator);
    const id = decoded.slice(separator + 1);
    if ((kind === 'invoice' || kind === 'expense') && id) return { kind, id };
    return null;
  }
  return null;
}

export async function resolveDocumentRef(
  userId: string,
  documentId: string,
): Promise<{ ref: DocumentRef; record: Record<string, unknown> } | null> {
  const parsed = parseDocumentRef(documentId);
  if (parsed) {
    const record = parsed.kind === 'invoice'
      ? await getInvoiceFirebase(userId, parsed.id)
      : await getExpenseFirebase(userId, parsed.id);
    return record ? { ref: parsed, record: record as Record<string, unknown> } : null;
  }
  const [invoice, expense] = await Promise.all([
    getInvoiceFirebase(userId, documentId).catch(() => null),
    getExpenseFirebase(userId, documentId).catch(() => null),
  ]);
  if (invoice) return { ref: { kind: 'invoice', id: documentId }, record: invoice as Record<string, unknown> };
  if (expense) return { ref: { kind: 'expense', id: documentId }, record: expense as Record<string, unknown> };
  return null;
}

export async function saveRelatedFiles(
  userId: string,
  ref: DocumentRef,
  files: RelatedFile[],
  extra: Record<string, unknown> = {},
) {
  const normalized = ensureOnePrimary(files);
  const primary = normalized.find((file) => file.isPrimary) ?? normalized[0];
  const patch = {
    relatedFiles: normalized,
    ...(primary ? {
      storageUrl: primary.storageUrl,
      storagePath: primary.storagePath,
      driveFileId: primary.driveFileId,
      driveFileUrl: primary.driveFileUrl,
      originalFileName: primary.originalFileName,
      mimeType: primary.mimeType,
      fileChecksum: primary.checksum,
    } : {}),
    ...extra,
  };
  return ref.kind === 'invoice'
    ? updateInvoiceFirebase(userId, ref.id, patch)
    : updateExpenseFirebase(userId, ref.id, patch);
}

export async function addRelatedFile(params: {
  userId: string;
  documentId: string;
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  role?: string | null;
  scanJobId?: string | null;
  storagePath?: string | null;
  storageUrl?: string | null;
}) {
  const resolved = await resolveDocumentRef(params.userId, params.documentId);
  if (!resolved) return null;
  const existing = relatedFilesFromRecord(resolved.record);
  const stored = params.storagePath || params.storageUrl ? null : await uploadBufferToFirebaseStorage({
    userId: params.userId,
    folder: 'uploads',
    fileName: params.fileName,
    buffer: params.buffer,
    contentType: params.mimeType,
    subPath: `related/${resolved.ref.kind}/${resolved.ref.id}/${Date.now()}-${params.fileName}`,
  });
  const file = makeRelatedFile({
    buffer: params.buffer,
    fileName: params.fileName,
    mimeType: params.mimeType,
    role: toRelatedFileRole(params.role),
    source: 'vega',
    storagePath: params.storagePath ?? stored?.path ?? null,
    storageUrl: params.storageUrl ?? stored?.publicUrl ?? stored?.gsUrl ?? null,
    scanJobId: params.scanJobId,
    isPrimary: existing.length === 0,
  });
  const files = ensureOnePrimary([...existing, file]);
  await saveRelatedFiles(params.userId, resolved.ref, files, {
    needsReview: true,
    reviewReasons: ['new_related_file_requires_review'],
  });
  return { ref: resolved.ref, file, files };
}

export async function updateRelatedFile(params: {
  userId: string;
  documentId: string;
  fileId: string;
  role?: string | null;
  isPrimary?: boolean;
}) {
  const resolved = await resolveDocumentRef(params.userId, params.documentId);
  if (!resolved) return null;
  const existing = relatedFilesFromRecord(resolved.record);
  if (!existing.some((file) => file.id === params.fileId)) return null;
  let files = existing.map((file) => file.id === params.fileId ? {
    ...file,
    role: params.role == null ? file.role : toRelatedFileRole(params.role),
    isPrimary: params.isPrimary === true ? true : file.isPrimary,
  } : file);
  if (params.isPrimary === true) files = ensureOnePrimary(files, params.fileId);
  await saveRelatedFiles(params.userId, resolved.ref, files, {
    needsReview: true,
    reviewReasons: ['related_file_role_changed'],
    ...(params.isPrimary === true ? { evidenceConflictResolvedAt: new Date() } : {}),
  });
  return files.find((file) => file.id === params.fileId) ?? null;
}

export async function loadRelatedFile(params: {
  userId: string;
  documentId: string;
  fileId: string;
}) {
  const resolved = await resolveDocumentRef(params.userId, params.documentId);
  if (!resolved) return null;
  const file = relatedFilesFromRecord(resolved.record).find((row) => row.id === params.fileId);
  if (!file) return null;
  if (file.storageProvider === 'firebase_storage' && file.storagePath) {
    const buffer = await downloadBufferFromFirebaseStorage(file.storagePath);
    return buffer ? { file, buffer } : null;
  }
  return null;
}
