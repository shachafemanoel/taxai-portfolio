import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { ScanJobRepository } from '@/lib/invoice-processing/repositories/scan-job-repository';
import { startMobileDocumentProcessing } from '@/lib/mobile/document-processing';
import {
  addRelatedFile,
  resolveDocumentRef,
} from '@/lib/mobile/related-file-service';
import { relatedFilesFromRecord, toMobileRelatedFile } from '@/lib/documents/related-files';

const MAX_FILE_SIZE = 20 * 1024 * 1024;
const SAFE_REVIEW_ONLY_TYPES = new Set(['text/html', 'application/octet-stream']);
const SUPPORTED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/heic', 'image/heif', ...SAFE_REVIEW_ONLY_TYPES]);
const RoleSchema = z.enum(['tax_document', 'payment_receipt', 'withholding_certificate', 'supporting', 'unknown']);

async function documentIdFromContext(ctx?: { params: Promise<Record<string, string | string[]>> }) {
  const params = await ctx?.params;
  return typeof params?.documentId === 'string' ? decodeURIComponent(params.documentId) : '';
}

export const GET = withMobileApiAuth(async (_req, user, ctx) => {
  const documentId = await documentIdFromContext(ctx);
  if (!documentId) return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
  const resolved = await resolveDocumentRef(user.id, documentId);
  if (!resolved) return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);
  return successResponse({ relatedFiles: relatedFilesFromRecord(resolved.record).map((file) => toMobileRelatedFile(file, documentId)) });
});

export const POST = withMobileApiAuth(async (req, user, ctx) => {
  const documentId = await documentIdFromContext(ctx);
  if (!documentId) return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
  const resolved = await resolveDocumentRef(user.id, documentId);
  if (!resolved) return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);

  const formData = await req.formData().catch(() => null);
  const entry = formData?.get('file');
  if (!(entry instanceof File)) return errorResponse('INVALID_REQUEST', 'A document file is required', undefined, 400);
  if (!SUPPORTED_TYPES.has(entry.type)) return errorResponse('UNSUPPORTED_FILE', 'Unsupported file type', undefined, 415);
  if (entry.size <= 0 || entry.size > MAX_FILE_SIZE) return errorResponse('FILE_TOO_LARGE', 'File must be 20 MB or smaller', undefined, 413);
  const parsedRole = RoleSchema.safeParse(formData?.get('role') || 'unknown');
  if (!parsedRole.success) return errorResponse('INVALID_REQUEST', 'Invalid file role', undefined, 422);

  if (SAFE_REVIEW_ONLY_TYPES.has(entry.type)) {
    const added = await addRelatedFile({
      userId: user.id,
      documentId,
      buffer: Buffer.from(await entry.arrayBuffer()),
      fileName: entry.name,
      mimeType: entry.type,
      role: parsedRole.data === 'unknown' ? 'supporting' : parsedRole.data,
    });
    if (!added) return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);
    return successResponse({
      documentId,
      scanJobId: null,
      status: 'needs_review',
      safePreview: false,
      file: toMobileRelatedFile(added.file, documentId),
    }, 201);
  }

  const processing = await startMobileDocumentProcessing({
    userId: user.id,
    userName: user.name,
    accessToken: user.accessToken,
    file: entry,
    metadata: { sourceType: 'ios_upload' },
  });
  const scanJobs = new ScanJobRepository();
  const scanJob = await scanJobs.getById(user.id, processing.scanJobId);
  await scanJobs.update(user.id, processing.scanJobId, {
    linkedRecordId: resolved.ref.id,
    linkedRecordType: resolved.ref.kind,
  });
  const added = await addRelatedFile({
    userId: user.id,
    documentId,
    buffer: Buffer.from(await entry.arrayBuffer()),
    fileName: entry.name,
    mimeType: entry.type,
    role: parsedRole.data,
    scanJobId: processing.scanJobId,
    storagePath: scanJob?.storageRef,
    storageUrl: scanJob?.sourceFileUrl,
  });
  if (!added) return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);
  return successResponse({
    documentId,
    scanJobId: processing.scanJobId,
    status: 'draft',
    file: toMobileRelatedFile(added.file, documentId),
  }, 201);
});
