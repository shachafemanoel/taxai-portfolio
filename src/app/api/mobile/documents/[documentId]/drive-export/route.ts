import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { exportDocumentToDrive } from '@/lib/mobile/document-drive-export-service';
import { toMobileRelatedFile } from '@/lib/documents/related-files';

export const POST = withMobileApiAuth(async (_req, user, ctx) => {
  const params = await ctx?.params;
  const documentId = typeof params?.documentId === 'string' ? decodeURIComponent(params.documentId) : '';
  if (!documentId) return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
  const result = await exportDocumentToDrive(user.id, documentId);
  if (result.outcome === 'not_found') return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);
  if (result.outcome === 'not_approved') return errorResponse('VALIDATION_FAILED', 'Approve the transaction before Drive export', undefined, 409);
  if (result.outcome === 'no_files') return errorResponse('VALIDATION_FAILED', 'Document has no related files', undefined, 409);
  return successResponse({ folderId: result.folderId, relatedFiles: result.files.map((file) => toMobileRelatedFile(file, documentId)) });
});
