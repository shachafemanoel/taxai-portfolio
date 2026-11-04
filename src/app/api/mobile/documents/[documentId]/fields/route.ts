import { z } from 'zod';
import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { logInternalError, toClientErrorPayload } from '@/lib/services/error-service';
import { hasOnlyAllowedEditableFields, updateMobileDocumentFields } from '@/lib/mobile/document-profile-service';

const BodySchema = z.object({
  confirmed: z.literal(true),
  fields: z.record(z.string(), z.unknown()),
});

export const PATCH = withMobileApiAuth(async (req, user, ctx) => {
  try {
    const params = await ctx?.params;
    const rawDocumentId = typeof params?.documentId === 'string' ? params.documentId : '';
    const documentId = decodeURIComponent(rawDocumentId);
    if (!documentId) {
      return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
    }

    const parsed = BodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return errorResponse('INVALID_REQUEST', 'Invalid update payload', parsed.error.flatten(), 422);
    }
    if (!hasOnlyAllowedEditableFields(parsed.data.fields)) {
      return errorResponse('INVALID_REQUEST', 'Contains unsupported editable fields', undefined, 422);
    }

    const profile = await updateMobileDocumentFields({
      userId: user.id,
      documentId,
      fields: parsed.data.fields as Record<string, unknown>,
    });
    if (!profile) {
      return errorResponse('NOT_FOUND', 'Document not found', undefined, 404);
    }
    return successResponse(profile);
  } catch (error) {
    const clientError = toClientErrorPayload(error, 'Failed to update document fields');
    if (clientError.status >= 500) {
      logInternalError('PATCH /api/mobile/documents/[documentId]/fields', error);
    }
    const code = clientError.status === 400 || clientError.status === 422 ? 'VALIDATION_FAILED' : 'INTERNAL_ERROR';
    return errorResponse(code, clientError.message, undefined, clientError.status);
  }
});
