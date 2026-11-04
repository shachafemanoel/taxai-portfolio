import { getDriveClientForUser, downloadDriveFileBuffer, getDriveFileMetadata } from '@/lib/drive/client';
import { getExpenseFirebase, getInvoiceFirebase } from '@/lib/firebase/app-data';
import { findLatestScanJobForLinkedRecord } from '@/lib/firebase/firestore-repository';
import { downloadBufferFromFirebaseStorage } from '@/lib/firebase/storage';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import type { ScanJobRecord, StorageProvider } from '@/lib/invoice-processing/types';
import type { AuthedUser } from '@/lib/api/with-mobile-api-auth';

type StoredDocumentFileRef = {
  provider: StorageProvider;
  storageRef: string;
  sourceFileUrl: string | null;
  fileName: string | null;
  mimeType: string | null;
};

export type MobileDocumentFile = {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  sourceFileUrl: string | null;
};

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isStorageProvider(value: unknown): value is StorageProvider {
  return value === 'google_drive' || value === 'firebase_storage' || value === 'none';
}

function inferProvider(storageRef: string | null, sourceFileUrl: string | null): StorageProvider | null {
  if (!storageRef) return null;
  if (storageRef.startsWith('users/') || sourceFileUrl?.startsWith('gs://')) return 'firebase_storage';
  return 'google_drive';
}

function extensionFromMime(mimeType: string | null) {
  if (mimeType === 'application/pdf') return 'pdf';
  if (mimeType === 'image/png') return 'png';
  if (mimeType === 'image/webp') return 'webp';
  return 'jpg';
}

function refFromScanJob(job: Partial<ScanJobRecord>): StoredDocumentFileRef | null {
  const storageRef = text(job.storageRef);
  if (!storageRef) return null;

  const sourceFileUrl = text(job.sourceFileUrl);
  const explicitProvider = isStorageProvider(job.storageProvider) ? job.storageProvider : null;
  const provider = explicitProvider && explicitProvider !== 'none'
    ? explicitProvider
    : inferProvider(storageRef, sourceFileUrl);
  if (!provider || provider === 'none') return null;

  return {
    provider,
    storageRef,
    sourceFileUrl,
    fileName: text(job.originalFileName),
    mimeType: text(job.mimeType),
  };
}

function refFromAccountingRecord(record: Record<string, unknown> | null, fallbackName: string): StoredDocumentFileRef | null {
  if (!record) return null;

  const storageRef = text(record.driveFileId);
  const sourceFileUrl = text(record.driveFileUrl) ?? text(record.imageUrl);
  if (!storageRef) return null;

  const provider = inferProvider(storageRef, sourceFileUrl);
  if (!provider || provider === 'none') return null;

  const fileName =
    text(record.originalFileName) ??
    text(record.invoiceNumber) ??
    text(record.senderName) ??
    text(record.description) ??
    fallbackName;
  const mimeType = text(record.mimeType);

  return {
    provider,
    storageRef,
    sourceFileUrl,
    fileName,
    mimeType,
  };
}

function splitWorkspaceId(documentId: string): { kind: 'invoice' | 'expense' | 'scanJob'; id: string } | null {
  const decoded = decodeURIComponent(documentId);
  const separator = decoded.indexOf(':');
  if (separator === -1) {
    return { kind: 'scanJob', id: decoded };
  }

  const kind = decoded.slice(0, separator);
  const id = decoded.slice(separator + 1);
  if ((kind === 'invoice' || kind === 'expense' || kind === 'scanJob') && id) {
    return { kind, id };
  }
  return null;
}

async function resolveDocumentFileRef(user: AuthedUser, documentId: string): Promise<StoredDocumentFileRef | null> {
  const parsed = splitWorkspaceId(documentId);
  if (!parsed) return null;

  if (parsed.kind === 'scanJob') {
    const job = await new ScanJobRepository().getById(user.id, parsed.id);
    return job ? refFromScanJob(job) : null;
  }

  const latestScanJob = await findLatestScanJobForLinkedRecord(user.id, parsed.kind, parsed.id);
  const scanJobRef = latestScanJob ? refFromScanJob(latestScanJob as Partial<ScanJobRecord>) : null;
  if (scanJobRef) return scanJobRef;

  if (parsed.kind === 'invoice') {
    return refFromAccountingRecord(
      await getInvoiceFirebase(user.id, parsed.id) as Record<string, unknown> | null,
      `${parsed.id}.pdf`,
    );
  }

  return refFromAccountingRecord(
    await getExpenseFirebase(user.id, parsed.id) as Record<string, unknown> | null,
    `${parsed.id}.pdf`,
  );
}

async function loadDriveFile(user: AuthedUser, ref: StoredDocumentFileRef) {
  const drive = user.accessToken ?? await getDriveClientForUser(user.id).catch(() => null);
  if (!drive) return null;

  const [buffer, metadata] = await Promise.all([
    downloadDriveFileBuffer(drive, ref.storageRef),
    getDriveFileMetadata(drive, ref.storageRef).catch(() => null),
  ]);

  return {
    buffer,
    fileName: ref.fileName ?? metadata?.name ?? `document.${extensionFromMime(ref.mimeType ?? metadata?.mimeType ?? null)}`,
    mimeType: ref.mimeType ?? metadata?.mimeType ?? 'application/pdf',
  };
}

export async function getMobileDocumentFile(user: AuthedUser, documentId: string): Promise<MobileDocumentFile | null> {
  const ref = await resolveDocumentFileRef(user, documentId);
  if (!ref) return null;

  if (ref.provider === 'firebase_storage') {
    const buffer = await downloadBufferFromFirebaseStorage(ref.storageRef);
    if (!buffer) return null;
    return {
      buffer,
      fileName: ref.fileName ?? `document.${extensionFromMime(ref.mimeType)}`,
      mimeType: ref.mimeType ?? 'application/pdf',
      sourceFileUrl: ref.sourceFileUrl,
    };
  }

  if (ref.provider === 'google_drive') {
    const loaded = await loadDriveFile(user, ref);
    if (!loaded) return null;
    return {
      ...loaded,
      sourceFileUrl: ref.sourceFileUrl,
    };
  }

  return null;
}
