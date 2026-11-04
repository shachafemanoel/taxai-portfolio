import * as crypto from 'crypto';
import { Buffer } from 'node:buffer';
import { getInvoiceProcessingConfig } from '@/lib/invoice-processing/config';
import { UploadValidationError } from '@/lib/invoice-processing/errors';
import type { ValidatedUploadFile } from '@/lib/invoice-processing/types';

const SUPPORTED_UPLOAD_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
]);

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

export class UploadService {
  async validateAndPrepare(file: File): Promise<ValidatedUploadFile> {
    if (!file) {
      throw new UploadValidationError('No file provided');
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    return this.validateAndPrepareFromBuffer(
      buffer,
      file.name || 'upload',
      file.type || 'application/octet-stream'
    );
  }

  async validateAndPrepareFromBuffer(
    buffer: Buffer,
    originalName: string,
    mimeType: string
  ): Promise<ValidatedUploadFile> {
    const { maxUploadBytes } = getInvoiceProcessingConfig();
    const normalizedMime = mimeType.toLowerCase();
    
    if (!SUPPORTED_UPLOAD_MIME_TYPES.has(normalizedMime)) {
      throw new UploadValidationError('Only PDF, JPEG, and PNG files are supported');
    }

    if (buffer.length <= 0) {
      throw new UploadValidationError('The uploaded file is empty');
    }

    if (buffer.length > maxUploadBytes) {
      throw new UploadValidationError('The uploaded file exceeds the 10 MB limit');
    }

    const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
    const extension = inferExtension(normalizedMime);
    const fileName = originalName.trim() || `upload.${extension}`;

    return {
      buffer,
      mimeType: normalizedMime,
      originalFileName: fileName,
      normalizedFileName: normalizeFileName(fileName, checksum, extension),
      extension,
      size: buffer.length,
      checksum,
    };
  }
}
