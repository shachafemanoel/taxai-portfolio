import * as crypto from 'crypto';
import { Buffer } from 'node:buffer';
import { preprocessDocumentForAnalysis } from '@/lib/ai/document-preprocess';
import { downloadDriveFileBuffer } from '@/lib/drive/client';
import { downloadBufferFromFirebaseStorage } from '@/lib/firebase/storage';
import type { ScanJobRecord, StoredFileReference, ValidatedUploadFile } from '@/lib/invoice-processing/types';

function inferExtension(mimeType: string) {
  switch (mimeType) {
    case 'application/pdf':
      return 'pdf';
    case 'image/png':
      return 'png';
    default:
      return 'jpg';
  }
}

function normalizeFileName(originalName: string, checksum: string, extension: string) {
  const safeBase = originalName
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9\-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();

  const prefix = safeBase || 'upload';
  return `${prefix}-${checksum.slice(0, 12)}.${extension}`;
}

function buildStoredFileReference(scanJob: ScanJobRecord): StoredFileReference | null {
  if (!scanJob.storageProvider || scanJob.storageProvider === 'none') return null;
  return {
    provider: scanJob.storageProvider,
    fileName: scanJob.originalFileName || 'upload',
    mimeType: scanJob.mimeType || 'application/pdf',
    storageRef: scanJob.storageRef,
    sourceFileUrl: scanJob.sourceFileUrl,
    driveFolderPath: scanJob.pipelineMeta?.driveFolderPath || null,
  };
}

export async function loadValidatedUploadFileFromScanJob(params: {
  scanJob: ScanJobRecord;
  accessToken?: string;
}): Promise<ValidatedUploadFile | null> {
  const { scanJob, accessToken } = params;
  const reference = buildStoredFileReference(scanJob);
  if (!reference?.storageRef) return null;

  let buffer: Buffer | null = null;
  if (reference.provider === 'google_drive') {
    if (!accessToken) return null;
    buffer = await downloadDriveFileBuffer(accessToken, reference.storageRef);
  } else if (reference.provider === 'firebase_storage') {
    buffer = await downloadBufferFromFirebaseStorage(reference.storageRef);
  }

  if (!buffer) return null;

  const checksum = scanJob.fileChecksum || crypto.createHash('sha256').update(buffer).digest('hex');
  const mimeType = reference.mimeType || 'application/pdf';
  const extension = inferExtension(mimeType);
  const originalFileName = reference.fileName || scanJob.originalFileName || `upload.${extension}`;

  return {
    buffer,
    mimeType,
    originalFileName,
    normalizedFileName: normalizeFileName(originalFileName, checksum, extension),
    extension,
    size: scanJob.fileSize || buffer.length,
    checksum,
  };
}

export async function extractStoredFileEvidence(params: {
  scanJob: ScanJobRecord;
  accessToken?: string;
}) {
  const prepared = await loadValidatedUploadFileFromScanJob(params);
  if (!prepared) return null;

  const processed = await preprocessDocumentForAnalysis({
    buffer: prepared.buffer,
    mimeType: prepared.mimeType,
    filename: prepared.originalFileName,
  });
  const text = processed.rawText?.trim() || '';
  if (!text) return null;

  return {
    label: prepared.originalFileName,
    mimeType: prepared.mimeType,
    text,
    chars: text.length,
  };
}

export function getStoredFileReferenceFromScanJob(scanJob: ScanJobRecord) {
  return buildStoredFileReference(scanJob);
}
