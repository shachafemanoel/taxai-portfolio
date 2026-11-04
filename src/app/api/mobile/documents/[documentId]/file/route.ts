import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { getMobileDocumentFile } from '@/lib/mobile/document-file-service';
import { errorResponse } from '@/lib/middleware/mobile-response';
import { logInternalError } from '@/lib/services/error-service';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

function contentDisposition(filename: string) {
  const fallback = filename.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '').trim() || 'document.pdf';
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export const GET = withMobileApiAuth(async (req, user, ctx) => {
  const requestId = getMobileRequestId(req);
  try {
    const params = await ctx?.params;
    const rawDocumentId = typeof params?.documentId === 'string' ? params.documentId : '';
    if (!rawDocumentId) {
      logMobileApiEvent('warn', 'document_file_missing_id', {
        requestId,
        user: hashUserId(user.id),
      });
      return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
    }

    const file = await getMobileDocumentFile(user, rawDocumentId);
    if (!file) {
      logMobileApiEvent('warn', 'document_file_not_found', {
        requestId,
        user: hashUserId(user.id),
        documentId: rawDocumentId,
      });
      return errorResponse('NOT_FOUND', 'Document file was not found', undefined, 404);
    }

    const body = file.buffer.buffer.slice(
      file.buffer.byteOffset,
      file.buffer.byteOffset + file.buffer.byteLength,
    ) as ArrayBuffer;
    logMobileApiEvent('info', 'document_file_loaded', {
      requestId,
      user: hashUserId(user.id),
      documentId: rawDocumentId,
      mimeType: file.mimeType,
      size: file.buffer.byteLength,
    });

    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Length': String(file.buffer.byteLength),
        'Content-Disposition': contentDisposition(file.fileName),
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    logInternalError('GET /api/mobile/documents/[documentId]/file', error);
    logMobileApiEvent('error', 'document_file_failed', {
      requestId,
      user: hashUserId(user.id),
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse('DOCUMENT_FILE_FAILED', 'Failed to load document file', undefined, 500);
  }
});
