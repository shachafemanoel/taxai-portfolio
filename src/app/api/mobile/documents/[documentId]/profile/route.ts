import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { getMobileDocumentProfile } from '@/lib/mobile/document-profile-service';

export const GET = withMobileApiAuth(async (_req, user, ctx) => {
  try {
    const params = await ctx?.params;
    const rawDocumentId = typeof params?.documentId === 'string' ? params.documentId : '';
    const documentId = decodeURIComponent(rawDocumentId);
    if (!documentId) {
      return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
    }

    const profile = await getMobileDocumentProfile(user.id, documentId);
    if (!profile) {
      return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);
    }

    return successResponse(profile);
  } catch (error) {
    const clientError = toClientErrorPayload(error, 'Failed to load document profile');
    if (clientError.status >= 500) {
      logInternalError('GET /api/mobile/documents/[documentId]/profile', error);
    }
    return errorResponse(
      clientError.status === 400 ? 'VALIDATION_FAILED' : 'INTERNAL_ERROR',
      clientError.message,
      undefined,
      clientError.status,
    );
  }
});
