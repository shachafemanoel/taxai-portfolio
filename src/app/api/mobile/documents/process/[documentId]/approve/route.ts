import { withMobileApiAuth } from '@/lib/api/with-mobile-api-auth';
import { errorResponse, successResponse } from '@/lib/middleware/mobile-response';
import { approveMobileDocument, mapScanJobToMobilePreview } from '@/lib/mobile/document-processing';
import { mobileDocumentApproveSchema } from '@/lib/mobile/document-processing-schemas';
import { getMobileRequestId, hashUserId, logMobileApiEvent } from '@/lib/mobile/mobile-api-logger';

export const POST = withMobileApiAuth(async (req, user, ctx) => {
  const requestId = getMobileRequestId(req);
  const params = await ctx?.params;
  const documentId = typeof params?.documentId === 'string' ? params.documentId : '';
  if (!documentId) {
    logMobileApiEvent('warn', 'document_approve_missing_id', {
      requestId,
      user: hashUserId(user.id),
    });
    return errorResponse('INVALID_REQUEST', 'Missing document id', undefined, 400);
  }

  const body = await req.json().catch(() => ({}));
  const parsed = mobileDocumentApproveSchema.safeParse(body);
  if (!parsed.success) {
    logMobileApiEvent('warn', 'document_approve_invalid_payload', {
      requestId,
      user: hashUserId(user.id),
      documentId,
    });
    return errorResponse('INVALID_REQUEST', 'Invalid approval payload', parsed.error.flatten(), 422);
  }

  const job = await approveMobileDocument({ userId: user.id, documentId, input: parsed.data });
  if (!job) {
    logMobileApiEvent('warn', 'document_approve_not_found', {
      requestId,
      user: hashUserId(user.id),
      documentId,
    });
    return errorResponse('NOT_FOUND', 'Document was not found', undefined, 404);
  }
  logMobileApiEvent('info', 'document_approve_completed', {
    requestId,
    user: hashUserId(user.id),
    documentId,
    status: job.status,
    linkedRecordId: job.linkedRecordId,
    linkedRecordType: job.linkedRecordType,
  });

  return successResponse(mapScanJobToMobilePreview(job));
});
